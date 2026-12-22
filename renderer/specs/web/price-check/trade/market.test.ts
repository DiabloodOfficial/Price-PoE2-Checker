import { beforeAll, describe, expect, it } from "vitest";
import { init } from "@/assets/data";
import { ItemCategory, ItemRarity, parseClipboard } from "@/parser";
import { setupTests } from "@specs/vitest.setup";
import { createTestCreateOptions, createTestStatFilter } from "@specs/helper";
import {
  NormalItem,
  MagicItem,
  RareWithImplicit,
  RareItem,
  WandRareItem,
} from "@specs/Parser/items";
import { createPresets } from "@/web/price-check/filters/create-presets";
import { createTradeRequest } from "@/web/price-check/trade/pathofexile-trade";
import {
  isRareGear,
  planSearch,
  prepareGearSearch,
} from "@/web/price-check/filters/smart-search";
import {
  analyzeListings,
  itemStats,
  listingStats,
  rememberPrice,
  similarity,
  summarize,
} from "@/web/price-check/trade/market";

const target = ["stat_1", "stat_2", "stat_3"];
function listing(
  priceAmount: number,
  accountName: string,
  priceCurrency = "divine",
) {
  return {
    priceAmount,
    accountName,
    priceCurrency,
    isMine: false,
    gone: false,
    accountStatus: "online" as const,
    isInstantBuyout: false,
    rareStats: target,
  };
}
function quotes(...prices: number[]) {
  return prices.map((price, i) => listing(price, "seller" + i));
}

describe("rare gear market", () => {
  it("uses one price per account, keeping the best overlap and breaking ties by price", () => {
    const rows = [
      ...quotes(15, 4, 5, 6, 7),
      listing(8, " SELLER0 "),
      { ...listing(1, "seller0"), rareStats: ["stat_1"] },
    ];
    const [group] = analyzeListings(rows, target);
    expect(group.sellers).toBe(5);
    expect(group.summary?.range).toEqual({
      low: 5,
      high: 7,
      median: 6,
      quick: 4,
    });
    expect(analyzeListings(rows.reverse(), target)[0]).toEqual(group);
  });

  it("ignores gone, self, offline whisper, unidentified or non-rare, unpriced and invalid lots", () => {
    const row = listing(2, "one");
    expect(
      analyzeListings(
        [
          { ...row, isMine: true },
          { ...row, gone: true },
          { ...row, accountStatus: "offline" },
          { ...row, rareStats: undefined },
          listing(0, "a"),
          listing(-1, "b"),
          listing(NaN, "c"),
          listing(Infinity, "d"),
          listing(2, "e", "no price"),
          listing(5, " "),
        ],
        target,
      ),
    ).toEqual([]);
    expect(
      analyzeListings(
        [{ ...row, accountStatus: "offline", isInstantBuyout: true }],
        target,
      )[0].sellers,
    ).toBe(1);
  });

  it("never adds unlike currencies and does not invent a quote from a small sample", () => {
    const rows = [
      ...quotes(2, 3, 4, 5),
      listing(60, "ex1", "exalted"),
      listing(80, "ex2", "exalted"),
    ];
    const groups = analyzeListings(rows, target);
    expect(groups.map((g) => [g.currency, g.sellers, g.summary])).toEqual([
      ["divine", 4, undefined],
      ["exalted", 2, undefined],
    ]);
    expect(analyzeListings([], target)).toEqual([]);
  });

  it("trims unusually low and high quotes before computing price hints", () => {
    expect(summarize([40, 4, 5, 5, 1, 4, 6, 5])).toEqual({
      used: 6,
      lowOutliers: 1,
      highOutliers: 1,
      range: { low: 4, high: 5, median: 5, quick: 4 },
    });
    expect(summarize([0.1, 0.1, 0.1, 0.1, 0.1])?.range?.median).toBe(0.1);
    expect(summarize([2, 3, 4, 5, 6, 7])?.range?.median).toBe(4.5);
  });

  it("withholds the range after thinning or when prices are split", () => {
    expect(summarize([1, 4, 4, 4, 4])?.range).toBeUndefined();
    expect(summarize([1, 1, 1, 10, 10, 10])?.range).toBeUndefined();
  });

  it("uses only close matches once five are available, otherwise labels the fallback", () => {
    const other = {
      ...listing(1, "different"),
      rareStats: ["stat_4", "stat_5"],
    };
    const [group] = analyzeListings([other, ...quotes(3, 4, 5, 6, 7)], target);
    expect(group).toMatchObject({ matched: true, sellers: 6, sample: 5 });
    expect(group.summary?.range?.median).toBe(5);
    const [fallback] = analyzeListings([other, ...quotes(2, 2, 2, 2)], target);
    expect(fallback).toMatchObject({ matched: false, sellers: 5, sample: 5 });
  });

  it("combines legacy and new trade hashes without counting rune or implicit mods", () => {
    const keys = listingStats({
      extended: {
        hashes: {
          explicit: [
            ["explicit.stat_1", [0]],
            ["explicit.stat_2", null],
          ],
          rune: [["rune.stat_99", [0]]],
        },
      },
      fracturedMods: [{ hash: "fractured.stat_1" }],
      desecratedMods: [{ hash: "stat_3" }],
      explicitMods: ["ignored text", { hash: "unrecognised" }],
    });
    expect(keys).toEqual(target);
    expect(similarity(target, keys.slice(0, 2))).toBeCloseTo(0.8);
    expect(similarity(target, ["stat_7"])).toBe(0);
    expect(similarity(target, [])).toBeUndefined();
    expect(similarity(["stat_1"], keys)).toBeUndefined();
  });

  it("compares session medians only for matching searches, currencies and stat sets", () => {
    const [a] = analyzeListings(quotes(4, 4, 4, 4, 4), target);
    const [b] = analyzeListings(quotes(5, 5, 5, 5, 5), target);
    expect(rememberPrice("A", target, a)).toBeUndefined();
    expect(rememberPrice("B", target, b)).toBeUndefined();
    expect(
      rememberPrice("A", target, { ...b, currency: "chaos" }),
    ).toBeUndefined();
    expect(
      rememberPrice("A", target, { ...b, matched: false }),
    ).toBeUndefined();
    expect(rememberPrice("A", [], b)).toBeUndefined();
    expect(rememberPrice("A", target, b)).toBe(25);
    expect(rememberPrice("A", target, a)).toBe(-20);
  });
});

describe("gear search", () => {
  beforeAll(async () => {
    setupTests();
    await init("en");
  });
  it.each([
    [NormalItem, "normal", "Divine Crown"],
    [MagicItem, "magic", "Temple Maul"],
    [RareWithImplicit, "rare", undefined],
  ] as const)(
    "prepares gear searches with the correct rarity and base",
    (sample, rarity, type) => {
      const item = parseClipboard(sample.rawText)._unsafeUnwrap();
      const presets = createPresets(item, createTestCreateOptions());
      const { filters, stats } = presets.presets.find(
        (p) => p.id === presets.active,
      )!;
      expect(prepareGearSearch(item, filters, stats)).toBe(true);
      const { query } = createTradeRequest(filters, stats, item);
      expect(query.filters.type_filters?.filters.rarity?.option).toBe(rarity);
      expect(query.type).toBe(type);
      if (rarity === "normal")
        expect(query.filters.type_filters?.filters.ilvl?.min).toBe(81);
      if (rarity === "rare")
        expect(planSearch(stats).selected).toBeGreaterThanOrEqual(2);
    },
  );
  it("only counts ordinary bases for a normal item estimate", () => {
    const bases = quotes(2, 2, 2, 2, 2).map((row) => ({
      ...row,
      normalBase: true,
      rareStats: undefined,
    }));
    const [group] = analyzeListings(
      [...bases, listing(120, "unrelated")],
      [],
      true,
    );
    expect(group.sellers).toBe(5);
    expect(group.summary?.range?.median).toBe(2);
    expect(analyzeListings(bases, target)).toEqual([]);
  });
  it.each([RareWithImplicit, RareItem, WandRareItem])(
    "recognizes parsed gear and its trade IDs",
    (sample) => {
      const item = parseClipboard(sample.rawText)._unsafeUnwrap();
      expect(isRareGear(item)).toBe(true);
      expect(itemStats(item).length).toBeGreaterThanOrEqual(2);
      const presets = createPresets(item, createTestCreateOptions());
      const stats = presets.presets.find((p) => p.id === presets.active)!.stats;
      const plan = planSearch(stats);
      expect(plan.selected + plan.add.length).toBeGreaterThanOrEqual(2);
      expect(plan.add.every((f) => f.disabled && !f.hidden)).toBe(true);
    },
  );
  it("does not turn on the panel for currencies, maps, unidentified, veiled or unique items", () => {
    const ring = parseClipboard(RareWithImplicit.rawText)._unsafeUnwrap();
    for (const patch of [
      { rarity: ItemRarity.Unique },
      { category: ItemCategory.Currency },
      { category: ItemCategory.Waystone },
      { isUnidentified: true },
      { isVeiled: true },
    ]) {
      expect(isRareGear({ ...ring, ...patch })).toBe(false);
    }
  });
  it("keeps key stats, never changes manual ranges and suggests removing one filter at a time", () => {
    const stat = (statRef: string) => ({
      ...createTestStatFilter(),
      statRef,
      tradeId: ["explicit.stat_1"],
      roll: {
        value: 35,
        min: 30,
        max: undefined,
        default: { min: 30, max: 35 },
        dp: false,
        isNegated: false,
      },
    });
    const speed = stat("#% increased Movement Speed");
    const level = stat("# to Level of all Spell Skills");
    const life = stat("# to maximum Life");
    const light = stat("#% increased Light Radius");
    expect(planSearch([light, speed, level, life]).relax).toBe(light);
    expect(planSearch([speed, life]).relax).toBeUndefined();
    const dps = { ...stat("Total DPS: #"), tradeId: ["item.total_dps"] };
    expect(planSearch([speed, level, dps]).relax).toBeUndefined();
    light.disabled = true;
    expect(planSearch([speed, life, light]).add).toEqual([]);
    expect(speed.roll.min).toBe(30);
  });
});

it("matches Russian and English rings by trade ID and skips light radius", async () => {
  setupTests();
  await init("en");
  const original = parseClipboard(RareWithImplicit.rawText)._unsafeUnwrap();
  await init("ru");
  const ring = parseClipboard(`Класс предмета: Кольца
Редкость: Редкий
Рунная петля
Радужное кольцо
--------
Уровень предмета: 79
--------
{ Собственное свойство — Сопротивление }
+8(7-10)% к сопротивлению всем стихиям
--------
{ Префикс "Мгла" (Уровень: 3) — Защита }
+143(124-151) к уклонению
{ Суффикс "Борец" (Уровень: 7) — Характеристика }
+12(9-12) к силе
{ Суффикс "Тепло" (Уровень: 3) — Мана }
8(8-12)% повышение скорости регенерации маны
5% увеличение радиуса обзора
{ Суффикс "Пингвин" (Уровень: 7) — Сопротивление }
+15(11-15)% к сопротивлению холоду
`)._unsafeUnwrap();
  expect(isRareGear(ring)).toBe(true);
  expect(itemStats(ring)).toEqual(itemStats(original));
  const presets = createPresets(ring, createTestCreateOptions());
  const stats = presets.presets.find((p) => p.id === presets.active)!.stats;
  const { add, selected } = planSearch(stats);
  expect(add.length + selected).toBe(3);
  expect(add.map((f) => f.statRef)).not.toContain("#% increased Light Radius");
});
