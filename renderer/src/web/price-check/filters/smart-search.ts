import { ItemRarity, type ParsedItem } from "@/parser/ParsedItem";
import { isValuableBasetype } from "../trends/getDetailsId";
import { FilterTag, type ItemFilters, type StatFilter } from "./interfaces";

export function isRareGear(item: ParsedItem) {
  return (
    item.rarity === ItemRarity.Rare &&
    !item.isUnidentified &&
    !item.isVeiled &&
    isValuableBasetype(item)
  );
}

const manualOnly = new Set([
  "#% increased Light Radius",
  "#% increased Attribute Requirements",
]);

function priority(filter: StatFilter) {
  const ref = filter.statRef;
  if (manualOnly.has(ref)) return 0;
  if (
    ref === "#% increased Movement Speed" ||
    ref.startsWith("# to Level of all ") ||
    filter.tradeId[0] === "item.total_dps"
  )
    return 100;
  if (ref === "# to Spirit" || filter.tradeId[0] === "item.spirit") return 90;
  if (ref === "+# total maximum Life" || ref === "# to maximum Life") return 80;
  if (ref === "#% total Elemental Resistance") return 70;
  if (filter.sources.some((src) => src.modifier.info.tier === 1)) return 60;
  if (filter.tag === FilterTag.Property) return 20;
  return 30 + (filter.roll?.goodness ?? 0);
}

export function isComparable(f: StatFilter) {
  return (
    !!f.tradeId?.length &&
    !f.not &&
    !f.hidden &&
    (f.tag === FilterTag.Pseudo ||
      f.tag === FilterTag.Property ||
      f.tag === FilterTag.Explicit) &&
    !!f.roll &&
    f.roll.value > 0 &&
    !f.roll.isNegated &&
    f.tradeId[0] !== "item.has_empty_modifier"
  );
}

export function planSearch(stats: StatFilter[]) {
  const candidates = stats
    .filter(isComparable)
    .sort((a, b) => priority(b) - priority(a));
  const selected = candidates.filter((f) => !f.disabled);
  const add = candidates
    .filter((f) => f.disabled && !manualOnly.has(f.statRef))
    .slice(0, Math.max(0, 3 - selected.length));
  // Never remove speed, skill levels or total DPS, or leave fewer than two filters.
  const last = selected.at(-1);
  const relax =
    selected.length > 2 && last && priority(last) < 100 ? last : undefined;
  return { selected: selected.length, add, relax };
}

// Only run on a newly created preset. Never change filters edited by the user.
export function prepareGearSearch(
  item: ParsedItem,
  filters: ItemFilters,
  stats: StatFilter[],
) {
  if (item.rarity === ItemRarity.Normal) return true;
  if (!isValuableBasetype(item) || item.isUnidentified || item.isVeiled)
    return false;
  const plan = planSearch(stats);
  for (const candidate of plan.add) candidate.disabled = false;
  filters.rarity = {
    value: item.rarity === ItemRarity.Magic ? "magic" : "rare",
    disabled: false,
  };
  // With few comparable properties a whole category would mix unrelated bases.
  if (
    filters.searchRelaxed &&
    (item.rarity === ItemRarity.Magic || plan.selected + plan.add.length < 2)
  ) {
    filters.searchRelaxed.disabled = true;
  }
  return true;
}
