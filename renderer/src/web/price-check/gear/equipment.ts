import {
  ItemCategory,
  ItemRarity,
  type ParsedItem,
  itemIsModifiable,
} from "@/parser";
import { ARMOUR, WEAPON, ACCESSORY } from "@/parser/meta";
import {
  INTERNAL_AUGMENT_TYPES,
  EXPLICIT_MOD_TYPES,
  grantedSkillLevel,
  ModifierType,
} from "@/parser/modifiers";
import { explicitModifierCount } from "../filters/common";
import { itemMaxModifiersBySlot } from "../filters/create-stat-filters";
import {
  ItemHasEmptyModifier,
  type StatFilter,
  type ItemFilters,
} from "../filters/interfaces";
import { isComparable } from "../filters/smart-search";
import {
  createTradeRequest,
  CATEGORY_TO_TRADE_ID,
} from "../trade/pathofexile-trade";

export interface Metric {
  id: string;
  label: string;
  amount: number;
  direction: number;
}
export interface Snapshot {
  name: string;
  metrics: Metric[];
}
export const round = (n: number) => Math.round(n * 100) / 100;
export function gearKey(
  item: ParsedItem,
  league: string,
  realm: string,
  language: string,
) {
  const c = item.category;
  if (
    !league ||
    !item.rarity ||
    !c ||
    item.isUnidentified ||
    item.isVeiled ||
    !(
      ARMOUR.has(c) ||
      WEAPON.has(c) ||
      ACCESSORY.has(c) ||
      c === ItemCategory.Quiver ||
      c === ItemCategory.Jewel
    )
  )
    return;
  return JSON.stringify([realm, league, language, c]);
}
export function equipmentSnapshot(item: ParsedItem): Snapshot {
  const metrics = new Map<string, Metric>();
  const add = (
    id: string,
    amount: number | undefined,
    direction = 1,
    label = "",
  ) => {
    if (amount === undefined || !Number.isFinite(amount)) return;
    metrics.set(id, {
      id,
      label,
      amount: round((metrics.get(id)?.amount ?? 0) + amount),
      direction,
    });
  };
  add("armour", item.armourAR);
  add("evasion_rating", item.armourEV);
  add("energy_shield", item.armourES);
  add("runic_ward", item.armourRW);
  add("block", item.armourBLOCK);
  add("crit", item.weaponCRIT);
  add("aps", item.weaponAS);
  add("spirit", item.weaponSPIRIT);
  add("quality", item.quality, 0);
  add("augment_sockets", item.augmentSockets?.current, 0);
  if (item.weaponAS) {
    const phys = item.weaponPHYSICAL ?? 0;
    const ele = item.weaponELEMENTAL ?? 0;
    const chaos = item.weaponCHAOS ?? 0;
    if (phys || ele || chaos)
      add("total_dps", (phys + ele + chaos) * item.weaponAS);
    if (phys) add("physical_dps", phys * item.weaponAS);
    if (ele) add("elemental_dps", ele * item.weaponAS);
  }
  for (const calc of item.statsByType)
    for (const source of calc.sources) {
      const roll = source.contributes;
      if (
        !roll ||
        roll.option != null ||
        calc.stat.trade.option ||
        calc.type === ModifierType.Pseudo
      )
        continue;
      const rune = INTERNAL_AUGMENT_TYPES.has(calc.type);
      const raw = source.stat.translation.string;
      const label = /#.*#/.test(raw) ? raw : raw.replace(/\+?#/g, "").trim();
      const sign = source.stat.translation.negate ? -1 : 1;
      add(
        (rune ? "r:" : "m:") + calc.stat.ref + ":" + sign,
        roll.value * sign,
        calc.stat.better * sign,
        label,
      );
    }
  const name =
    item.rarity === ItemRarity.Rare
      ? [
          item.rawText.split(/\r?\n/)[2]?.replace(/<[^>]*>/g, ""),
          item.info.name,
        ]
          .filter(Boolean)
          .join(" · ")
      : item.info.name;
  return { name, metrics: [...metrics.values()] };
}
export function compareGear(saved: Snapshot, current: Snapshot) {
  const before = new Map(saved.metrics.map((m) => [m.id, m]));
  const after = new Map(current.metrics.map((m) => [m.id, m]));
  return [...new Set([...after.keys(), ...before.keys()])]
    .map((id) => {
      const a = before.get(id);
      const b = after.get(id);
      const delta = round((b?.amount ?? 0) - (a?.amount ?? 0));
      const metric = (b ?? a)!;
      return {
        ...metric,
        before: a?.amount,
        after: b?.amount,
        delta,
        score: delta * metric.direction,
      };
    })
    .filter((r) => r.delta !== 0);
}
export function inspectGear(item: ParsedItem, stats: StatFilter[]) {
  const details = item.newMods.flatMap((mod) =>
    mod.stats
      .filter(
        (s) => grantedSkillLevel(s.stat.ref, item.statsByType) === undefined,
      )
      .map((s) => {
        const r = s.roll;
        const label = s.stat.ref.startsWith("Grants Skill: ")
          ? s.stat.matchers[0].string
          : s.translation.string;
        const direction = s.stat.better;
        const pct =
          r &&
          r.min !== r.max &&
          r.option == null &&
          direction &&
          !r.legacy &&
          r.max &&
          r.min >= 0 &&
          direction > 0 &&
          r.value <= r.max &&
          r.value >= r.min
            ? Math.round((100 * r.value) / r.max)
            : undefined;
        return {
          tier: mod.info.tier,
          rune: INTERNAL_AUGMENT_TYPES.has(mod.info.type),
          average: r && /#.*#/.test(label) ? round(r.value) : undefined,
          text: /#.*#/.test(label)
            ? label
            : label.replace(
                /#/g,
                r
                  ? String(round(s.translation.negate ? -r.value : r.value))
                  : "#",
              ),
          pct,
          range: r && r.min !== r.max ? [r.min, r.max] : undefined,
        };
      }),
  );
  const refs = item.statsByType
    .filter((c) =>
      c.sources.some((s) => s.contributes && s.contributes.value > 0),
    )
    .map((c) => c.stat.ref);
  const life = refs.includes("# to maximum Life");
  const res = refs.some((s) => /Resistance[s]?$/.test(s));
  const combos: string[] = [];
  if (life && res) combos.push("lifeRes");
  if ((life || res) && refs.includes("#% increased Movement Speed"))
    combos.push("speedRes");
  if (
    item.weaponAS &&
    refs.includes("#% increased Attack Speed") &&
    refs.some((s) => s.includes("Physical Damage") || s.startsWith("Adds "))
  )
    combos.push("attack");
  if (
    refs.some((s) => s.includes("to Level of all ")) &&
    refs.some((s) => s.includes("Spell Damage") || s.includes("Cast Speed"))
  )
    combos.push("spell");
  const counts = explicitModifierCount(item);
  const max = itemMaxModifiersBySlot(item, stats);
  const canCraft =
    itemIsModifiable(item) &&
    (item.rarity === ItemRarity.Magic || item.rarity === ItemRarity.Rare);
  const complete =
    !item.unknownModifiers.length &&
    !item.newMods.some(
      (m) =>
        EXPLICIT_MOD_TYPES.has(m.info.type) &&
        m.info.generation !== "prefix" &&
        m.info.generation !== "suffix",
    );
  const slots =
    canCraft && complete
      ? {
          prefix: Math.max(
            0,
            max[ItemHasEmptyModifier.Prefix] - counts.prefixes,
          ),
          suffix: Math.max(
            0,
            max[ItemHasEmptyModifier.Suffix] - counts.suffixes,
          ),
        }
      : null;
  return { details, slots, combos, canCraft };
}
export function upgradeOptions(stats: StatFilter[]) {
  return stats.filter(
    (s) =>
      isComparable(s) &&
      !s.option &&
      !s.roll?.tradeInvert &&
      s.sources.every((src) => src.stat.stat.better !== -1) &&
      s.tradeId[0] !== "item.reload_time",
  );
}
export function upgradeQuery(
  item: ParsedItem,
  filters: ItemFilters,
  target: StatFilter,
  keep: StatFilter[],
  budget: number,
  currency: string,
) {
  if (
    !item.category ||
    !CATEGORY_TO_TRADE_ID.has(item.category) ||
    !Number.isFinite(budget) ||
    budget <= 0 ||
    !["divine", "exalted", "chaos"].includes(currency) ||
    !upgradeOptions([target]).length
  )
    return;
  const selected = [
    target,
    ...upgradeOptions(keep).filter((f) => f !== target),
  ].map((f) => {
    const roll = f.roll!;
    const min =
      f === target
        ? round(
            roll.value + (roll.dp || !Number.isInteger(roll.value) ? 0.01 : 1),
          )
        : roll.value;
    return { ...f, disabled: false, roll: { ...roll, min, max: undefined } };
  });
  const request = createTradeRequest(
    {
      searchExact: { category: item.category },
      trade: {
        ...filters.trade,
        currency,
        listingType: "available",
        listed: null,
      },
      rarity: { value: "nonunique", disabled: false },
    },
    selected,
    item,
  );
  const price = request.query.filters.trade_filters?.filters.price;
  if (!price) return;
  request.query.filters.trade_filters!.filters.price = {
    ...price,
    max: budget,
  };
  return request;
}
