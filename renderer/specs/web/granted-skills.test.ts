import { describe, it, expect, beforeAll, vi } from "vitest";
import { init, ITEM_BY_REF, ITEM_BY_TRANSLATED } from "@/assets/data";
import { setupTests } from "@specs/vitest.setup";
import { parseClipboard, ItemCategory } from "@/parser";
import { ModifierType } from "@/parser/modifiers";
import { tryParseTranslation } from "@/parser/stat-translations";
import { createTestCreateOptions } from "@specs/helper";
import { createPresets } from "@/web/price-check/filters/create-presets";
import { createTradeRequest } from "@/web/price-check/trade/pathofexile-trade";
import {
  equipmentSnapshot,
  inspectGear,
} from "@/web/price-check/gear/equipment";
import { useTradeData } from "@/web/background/TradeData";
import { Host } from "@/web/background/IPC";

const belt = `Класс предмета: Пояса
Редкость: Редкий
Трупная ловушка
Практичный ремень
--------
Требуется: Уровень 55
--------
Уровень предмета: 65
--------
Дарует умение: Спасение от молний 14 уровня
--------
{ Собственное свойство }
Имеет 2 ячейки для оберегов (implicit)
{ Собственное свойство }
20% восстановления от флакона применяется мгновенно (implicit)
--------
{ Префикс "Бури" }
Дарует умение: Спасени от молнии — Неизменяемое значение
{ Префикс "Жизни" (Уровень: 1) }
+167 к максимуму здоровья
{ Префикс "Маны" }
+65 к максимуму маны
{ Суффикс "Флакона" }
27% повышение скорости восстановления маны от флакона
{ Суффикс "Огня" }
+22% к сопротивлению огню
{ Суффикс "Холода" }
+34% к сопротивлению холоду
`;
function parse(text: string, type = ModifierType.Explicit) {
  return tryParseTranslation({ string: text, unscalable: true }, type);
}
beforeAll(async () => {
  setupTests();
  await init("ru");
});
describe("PoE 2 Russian clipboard", () => {
  it("keeps the fixed affix and the actual skill level distinct on Utility Belt", () => {
    const item = parseClipboard(belt)._unsafeUnwrap();
    expect(item.unknownModifiers).toEqual([]);
    expect(item.category).toBe(ItemCategory.Belt);
    const presets = createPresets(item, createTestCreateOptions());
    const { stats, filters } = presets.presets.find(
      (p) => p.id === presets.active,
    )!;
    const fixed = stats.find(
      (s) => s.tradeId[0] === "explicit.stat_3215540405",
    )!;
    expect(fixed.text).toBe("Дарует умение: Спасение от молний");
    expect(fixed.roll).toBeUndefined();
    expect(
      stats.find((s) => s.tradeId[0] === "skill.purity_of_lightning")?.roll
        ?.value,
    ).toBe(14);
    expect(
      stats.find((s) => s.statRef === "#% total Elemental Resistance")?.roll
        ?.value,
    ).toBe(56);
    const query = createTradeRequest(
      filters,
      [{ ...fixed, disabled: false }],
      item,
    );
    expect(
      JSON.parse(JSON.stringify(query.query.stats))[0].filters,
    ).toContainEqual({
      id: "explicit.stat_3215540405",
      disabled: false,
      value: {},
    });
    const analysis = inspectGear(item, stats);
    expect(
      analysis.details
        .filter((d) => d.text.startsWith("Дарует умение:"))
        .map((d) => d.text),
    ).toEqual(["Дарует умение: Спасение от молний 14 уровня"]);
    expect(analysis.slots).toEqual({ prefix: 0, suffix: 0 });
    expect(
      equipmentSnapshot(item)
        .metrics.filter((m) => m.id.includes("Purity of Lightning"))
        .map((m) => m.amount),
    ).toEqual([14]);
  });
  it("recognizes the fixed grant in an ordinary clipboard section with no tier header", () => {
    const item = parseClipboard(
      belt.replace(/^\{.*\}\n/gm, ""),
    )._unsafeUnwrap();
    expect(item.unknownModifiers).toEqual([]);
    const p = createPresets(item, createTestCreateOptions()).presets[0];
    expect(p.stats.every((s) => s.tradeId?.length)).toBe(true);
    expect(
      p.stats.some((s) => s.tradeId.includes("explicit.stat_3215540405")),
    ).toBe(true);
  });
  it("finds localized uncut gems in the item directory and preserves the exact exchange tier", () => {
    for (const rarity of ["Камень", "Валюта"]) {
      const gem = parseClipboard(
        "Класс предмета: Камни\nРедкость: " +
          rarity +
          "\nНеогранённый камень духа (уровень 14)\n",
      )._unsafeUnwrap();
      expect(gem.info.tradeTag).toBe("uncut-spirit-gem-14");
      expect(gem.category).toBe(ItemCategory.Currency);
      expect(gem.gemLevel).toBeUndefined();
    }
  });
  it("recognizes a unique even when its base has several Russian translations", () => {
    const s = parseClipboard(
      "Класс предмета: Скипетры\nРедкость: Уникальный\nДлань Спящего\nСкипетр святыни\n",
    )._unsafeUnwrap();
    expect(s.info.refName).toBe("Palm of the Dreamer");
  });
  it.each([
    "Разложение",
    "Ледяное сердце",
    "Спасение от хаоса",
    "Спасение от огня",
    "Спасение от холода",
    "Спасение от молний",
    "Печать силы",
    "Чароплёт",
    "Высвобождение",
    "Истощающее присутствие",
  ])("recognizes %s with and without a level", (name) => {
    const text = "Дарует умение: " + name;
    const normal = parse(text)!;
    const fractured = parse(text, ModifierType.Fractured)!;
    expect(normal.stat.trade.ids.explicit[0]).toMatch(/^explicit\.stat_/);
    expect(fractured.stat.trade.ids.fractured[0]).toBe(
      normal.stat.trade.ids.explicit[0].replace("explicit", "fractured"),
    );
    expect(parse(text + " 14 уровня", ModifierType.Skill)?.roll?.value).toBe(
      14,
    );
  });
  it("does not suppress the warning for unknown affixes", () => {
    const item = parseClipboard(
      belt.replace("Спасени от молнии", "Неизвестный талант"),
    )._unsafeUnwrap();
    expect(item.unknownModifiers).toHaveLength(1);
    expect(inspectGear(item, []).slots).toBeNull();
  });
  it("recognizes new rune, skill and forged modifiers", () => {
    expect(
      parse("Связаны: 18% увеличение урона Парирования", ModifierType.Augment)
        ?.stat.trade.ids.rune,
    ).toEqual(["rune.stat_2140782379"]);
    expect(
      parse(
        "Дарует умение: Кинетическая перегрузка 17 уровня",
        ModifierType.Skill,
      )?.roll?.value,
    ).toBe(17);
    expect(parse("Кровавая метка Комаки")?.stat.trade.ids.explicit).toEqual([
      "explicit.forgemarked|11",
    ]);
    expect(
      parse("Кровавая метка Комаки", ModifierType.Fractured)?.stat.trade.ids
        .fractured,
    ).toEqual(["fractured.forgemarked|11"]);
  });
  it("uses the right localized base and exchange tag", () => {
    expect(ITEM_BY_TRANSLATED("ITEM", "Малая руна заряда")?.[0].tradeTag).toBe(
      "lesser-charging-rune",
    );
    expect(ITEM_BY_REF("ITEM", "Sanguar Thread")?.[0].tradeTag).toBe(
      "sanguar-thread",
    );
    for (const [type, base] of [
      ["Прочный самострел", "Sturdy Crossbow"],
      ["Руннокованый прочный самострел", "Runeforged Sturdy Crossbow"],
    ]) {
      const item = parseClipboard(
        "Класс предмета: Самострелы\nРедкость: Уникальный\nНезваный гость\n" +
          type +
          "\n",
      )._unsafeUnwrap();
      expect(item.info.unique?.base).toBe(base);
      expect(item.category).toBe(ItemCategory.Crossbow);
    }
  });
  it("refreshes translated stats even when the item and stat counts stay the same", async () => {
    const trade = useTradeData();
    const mock = vi.mocked(Host.proxy);
    let name = "Первый тест";
    const load = () => {
      mock
        .mockImplementationOnce(async (url) => {
          expect(url).toBe("www.pathofexile.com/api/trade2/data/items");
          return Response.json({
            result: [{ entries: [{ type: "Utility Belt" }] }],
          });
        })
        .mockImplementationOnce(async (url) => {
          expect(url).toBe("ru.pathofexile.com/api/trade2/data/stats");
          return Response.json({
            result: [
              {
                id: "explicit",
                entries: [{ text: name, id: "explicit.test" }],
              },
            ],
          });
        });
      return trade.load(true, "ru");
    };
    await load();
    name = "Второй тест";
    expect(await load()).toMatchObject({ foundStats: 1, foundItems: 0 });
    expect(parse(name)?.stat.trade.ids.explicit).toEqual(["explicit.test"]);
    expect(parse(name, ModifierType.Augment)).toBeUndefined();
    expect(parse("Первый тест")).toBeUndefined();
  });
});
