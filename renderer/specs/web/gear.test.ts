import { beforeAll, describe, expect, it } from "vitest";
import { init } from "@/assets/data";
import { setupTests } from "@specs/vitest.setup";
import { parseClipboard } from "@/parser";
import { ModifierType } from "@/parser/modifiers";
import { RareWithImplicit, NormalItem } from "@specs/Parser/items";
import { createTestCreateOptions } from "@specs/helper";
import { createPresets } from "@/web/price-check/filters/create-presets";
import { prepareGearSearch } from "@/web/price-check/filters/smart-search";
import {
  gearKey,
  compareGear,
  equipmentSnapshot,
  inspectGear,
  upgradeOptions,
  upgradeQuery,
} from "@/web/price-check/gear/equipment";
import {
  analyzeListings,
  compareMedians,
} from "@/web/price-check/trade/market";
import { categoryFor } from "@/web/background/price-categories";
beforeAll(async () => {
  setupTests();
  await init("en");
});
function setupRing() {
  const item = parseClipboard(RareWithImplicit.rawText)._unsafeUnwrap();
  const presets = createPresets(item, createTestCreateOptions());
  const { filters, stats } = presets.presets.find(
    (p) => p.id === presets.active,
  )!;
  prepareGearSearch(item, filters, stats);
  return { item, stats, filters };
}
describe("equipment", () => {
  it("keeps slots separate by league, realm, language and category", () => {
    const { item } = setupRing();
    const helmet = parseClipboard(NormalItem.rawText)._unsafeUnwrap();
    const key = gearKey(item, "A", "pc-ggg", "en");
    expect(key).toBeTruthy();
    expect(
      new Set([
        key,
        gearKey(helmet, "A", "pc-ggg", "en"),
        gearKey(item, "B", "pc-ggg", "en"),
        gearKey(item, "A", "other", "en"),
        gearKey(item, "A", "pc-ggg", "ru"),
      ]).size,
    ).toBe(5);
    expect(
      gearKey({ ...item, isUnidentified: true }, "A", "pc-ggg", "en"),
    ).toBeUndefined();
    expect(gearKey(item, "", "pc-ggg", "en")).toBeUndefined();
    expect(equipmentSnapshot(helmet).metrics).toContainEqual(
      expect.objectContaining({ id: "armour", amount: 174 }),
    );
  });
  it("measures gains, losses and removed properties without storing clipboard text", () => {
    const { item } = setupRing();
    const saved = equipmentSnapshot(item);
    const next = equipmentSnapshot(
      parseClipboard(
        item.rawText
          .replace("143(124-151)", "149(124-151)")
          .replace("+12(9-12)", "+10(9-12)"),
      )._unsafeUnwrap(),
    );
    expect(saved.name).toBe("Rune Loop · Prismatic Ring");
    expect(
      compareGear(saved, next)
        .map((r) => r.delta)
        .sort((a, b) => a - b),
    ).toEqual([-2, 6]);
    expect(compareGear(next, next)).toEqual([]);
    expect(compareGear(saved, { name: "", metrics: [] })[0].delta).toBe(
      -saved.metrics[0].amount,
    );
    expect(JSON.stringify(saved)).not.toContain("Item Class:");
  });
  it("keeps socketed contributions separate", () => {
    const { item } = setupRing();
    const [stat] = item.statsByType;
    const metrics = equipmentSnapshot({
      ...item,
      statsByType: [stat, { ...stat, type: ModifierType.Augment }],
    }).metrics;
    expect(metrics.map((m) => m.id.slice(0, 2))).toEqual(["m:", "r:"]);
    expect(metrics[0].amount).toBe(metrics[1].amount);
  });
  it("counts affixes, including multi-line suffixes, and suppresses unsafe estimates", () => {
    const { item, stats } = setupRing();
    const { slots, details } = inspectGear(item, stats);
    expect(slots).toEqual({ prefix: 2, suffix: 0 });
    expect(details.some((d) => d.pct === 100 && d.tier === 7)).toBe(true);
    expect(
      inspectGear(
        {
          ...item,
          unknownModifiers: [{ text: "unknown", type: ModifierType.Explicit }],
        },
        stats,
      ).slots,
    ).toBeNull();
    expect(inspectGear({ ...item, isCorrupted: {} }, stats).slots).toBeNull();
  });
  it("builds a stricter, capped search without mutating the original filters", () => {
    const { item, stats, filters } = setupRing();
    const [target] = upgradeOptions(stats);
    const before = JSON.stringify([stats, filters]);
    const result = upgradeQuery(item, filters, target, [], 2.5, "exalted")!;
    expect(result.query.filters.trade_filters?.filters.price).toMatchObject({
      max: 2.5,
      option: "exalted",
    });
    expect(JSON.stringify(result.query)).toContain(
      '"min":' + (target.roll!.value + 1),
    );
    for (const budget of [0, -1, Infinity, NaN])
      expect(
        upgradeQuery(item, filters, target, [], budget, "divine"),
      ).toBeUndefined();
    expect(
      upgradeQuery(item, filters, target, [], 2, "unknown"),
    ).toBeUndefined();
    expect(JSON.stringify([stats, filters])).toBe(before);
  });
  it("only compares adequate, same-currency samples", () => {
    function group(amount: number, priceCurrency: string, n = 5) {
      return analyzeListings(
        Array.from({ length: n }, (_, i) => ({
          priceAmount: amount,
          priceCurrency,
          accountName: "a" + i,
          isMine: false,
          gone: false,
          isInstantBuyout: true,
          accountStatus: "online" as const,
          rareStats: ["a"],
        })),
        [],
      );
    }
    const base = group(5, "divine");
    expect(compareMedians(base, group(2.5, "divine"))).toEqual([
      { currency: "divine", with: 5, without: 2.5, delta: 100 },
    ]);
    expect(compareMedians(base, group(2.5, "chaos"))).toEqual([]);
    expect(compareMedians(base, group(2.5, "divine", 4))).toEqual([]);
  });
  it("resolves new unique accessories using their base type", () => {
    expect(categoryFor("UNIQUE", "Test name", "Prismatic Ring")).toBe(
      "UniqueAccessories",
    );
  });
});
