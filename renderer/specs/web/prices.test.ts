import {
  __testExports,
  displayRounding,
  type NinjaSchema,
} from "@/web/background/Prices";
import { challengeLeague } from "@/web/background/Leagues";
import { splitOffers } from "@/web/price-check/trade/pathofexile-bulk";
import { getDetailsId } from "@/web/price-check/trends/getDetailsId";
import { init } from "@/assets/data";
import { parseClipboard } from "@/parser/Parser";
import { describe, expect, it } from "vitest";
import { setupTests } from "@specs/vitest.setup";

const { indexPrices, key, directPrices } = __testExports;
const schema: NinjaSchema = {
  schemaVersion: 1,
  map: [
    { type: "Runes", url: "runes", ns: "ITEM", cx: true },
    { type: "UniqueWeapons", url: "unique-weapons", ns: "UNIQUE", cx: false },
  ],
};
const core = {
  rates: { exalted: 300, chaos: 24 },
  primary: "divine",
  secondary: "chaos",
};
const line = {
  detailsId: "iron-rune",
  name: "Iron Rune",
  sparkline: { totalChange: 0, data: [] },
  primaryValue: 0.01,
};
describe("PoE 2 prices", () => {
  it("selects the trade challenge regardless of the order and language", () => {
    const l = ["Standard", "HC Example", "Example", "Hardcore"].map((id) => ({
      id,
      text: "Лига",
    }));
    expect(challengeLeague(l)?.id).toBe("Example");
    expect(challengeLeague(l.reverse())?.id).toBe("Example");
    expect(
      challengeLeague(l.filter((x) => x.id !== "Example")),
    ).toBeUndefined();
  });
  it("indexes numeric prices independent of key order and keeps item bases apart", () => {
    const result = indexPrices(
      {
        core,
        itemOverviews: [
          {
            type: "Runes",
            lines: [line, { ...line, name: "Unknown", primaryValue: 0 }],
          },
          {
            type: "UniqueWeapons",
            lines: [
              { ...line, name: "Runeseeker's Call", variant: "Runic Fork" },
              {
                ...line,
                name: "Runeseeker's Call",
                variant: "Runemastered Runic Fork",
                primaryValue: 2,
              },
            ],
          },
        ],
      },
      schema,
    );
    expect(result.perDivine.exalted).toBe(300);
    expect(result.db[0].lines.get(key("Iron Rune"))?.primaryValue).toBe(0.01);
    expect(result.db[0].lines.has(key("Unknown"))).toBe(false);
    expect(
      result.db[1].lines.get(key("Runeseeker's Call", "Runic Fork"))
        ?.primaryValue,
    ).toBe(0.01);
    expect(
      result.db[1].lines.get(
        key("Runeseeker's Call", "Runemastered Runic Fork"),
      )?.primaryValue,
    ).toBe(2);
    expect(result.db[1].lines.has(key("Runeseeker's Call"))).toBe(false);
  });
  it("indexes direct unique prices by base and keeps the original trend", () => {
    const sparkLine = { totalChange: 15, data: [0, null, 15] };
    const row = {
      name: "Test unique",
      baseType: "Runic Fork",
      detailsId: "test-a",
      primaryValue: 2,
      sparkLine,
    };
    const data = directPrices(
      {
        core,
        lines: [
          row,
          {
            ...row,
            baseType: "Other base",
            detailsId: "test-b",
            primaryValue: 8,
          },
        ],
      },
      "UniqueWeapons",
    );
    const prices = data.db[0].lines;
    expect(prices.get(key(row.name, row.baseType))).toMatchObject({
      primaryValue: 2,
      sparkline: sparkLine,
    });
    expect(prices.get(key(row.name, "Other base"))?.primaryValue).toBe(8);
    expect(prices.get(key(row.name))).toBeUndefined();
  });
  it("joins direct exchange prices by id and normalizes a non-divine quote", () => {
    const data = directPrices(
      {
        core: {
          primary: "exalted",
          secondary: "divine",
          rates: { divine: 0.04, chaos: 2 },
        },
        items: [{ ...line, id: "iron-rune" }],
        lines: [
          {
            ...line,
            id: "iron-rune",
            primaryValue: 3,
            maxVolumeCurrency: "exalted",
            maxVolumeRate: 1 / 3,
            volumePrimaryValue: 30,
          },
        ],
      },
      "Runes",
    );
    expect(data.db[0].lines.get(key("Iron Rune"))?.primaryValue).toBeCloseTo(
      0.12,
    );
    expect(data.perDivine).toMatchObject({ exalted: 25, chaos: 50 });
    expect(displayRounding(0.0003)).not.toBe("0");
  });
  it("separates all fulfillable offers and sorts prices per unit", () => {
    const offer = (currency: string, amount: number, stock = 10) => ({
      exchange: { currency, amount },
      item: { currency: "iron-rune", amount: 5, stock },
    });
    const response = {
      id: "query",
      total: 1,
      result: {
        a: {
          id: "a",
          listing: {
            indexed: "2026-01-01",
            account: { name: "account", lastCharacterName: "a" },
            offers: [
              offer("chaos", 5),
              offer("exalted", 8),
              offer("exalted", 1, 2),
              offer("exalted", 6),
            ],
          },
        },
      },
    };
    const [ex, c, div] = splitOffers(
      response,
      ["exalted", "chaos", "divine"],
      "iron-rune",
      { accountName: "" },
    );
    expect(ex?.listed.map((o) => o.exchangeAmount / o.itemAmount)).toEqual([
      1.2, 1.6,
    ]);
    expect(c?.total).toBe(1);
    expect(div?.total).toBe(0);
  });
  it("preserves the grade and trade ID of a Russian rune", async () => {
    setupTests({ language: "ru" });
    await init("ru");
    const item = parseClipboard(
      "Класс предмета: Руны\nРедкость: Валюта\nБольшая руна железа\n--------\nРазмер стопки: 2/10\n",
    )._unsafeUnwrap();
    expect(item.info.tradeTag).toBe("greater-iron-rune");
    expect(getDetailsId(item)).toEqual({
      ns: "ITEM",
      name: "Greater Iron Rune",
      variant: undefined,
    });
  });
  it.each([
    [
      "Ответ Ако",
      "Барьерный боевой посох",
      "Ako's Answer",
      "Barrier Quarterstaff",
    ],
    ["Грёза", "Наряд шамана", "Reverie", "Shaman Mantle"],
  ])(
    "matches the Russian unique %s to its exact base",
    async (name, base, ref, variant) => {
      setupTests({ language: "ru" });
      await init("ru");
      const item = parseClipboard(
        `Класс предмета: Предметы\nРедкость: Уникальный\n${name}\n${base}\n--------\nУровень предмета: 75\n`,
      )._unsafeUnwrap();
      expect(getDetailsId(item)).toEqual({ ns: "UNIQUE", name: ref, variant });
    },
  );
  it.each([
    ["Наряд аскета", "Ascetic Garb"],
    ["Скипетр святыни", "Shrine Sceptre"],
    ["Руннокованый колющий баклер", "Runeforged Array Buckler"],
  ])("recognizes the localized normal base %s", async (name, ref) => {
    setupTests({ language: "ru" });
    await init("ru");
    const item = parseClipboard(
      `Класс предмета: Предметы\nРедкость: Обычный\n${name}\n--------\nУровень предмета: 80\n`,
    )._unsafeUnwrap();
    expect(item.info.name).toBe(name);
    expect(item.info.refName).toBe(ref);
  });
});
