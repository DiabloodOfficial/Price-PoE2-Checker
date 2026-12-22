import { ACCESSORY, ARMOUR, WEAPON } from "@/parser/meta";
import { ParsedItem, ItemRarity, ItemCategory } from "@/parser";
import { TRADE_TAG_TO_REF } from "@/assets/data";

export function getCurrencyDetailsId(id: string) {
  if (!TRADE_TAG_TO_REF.has(id)) {
    // setting to not a value to get correct type
    return { ns: "nan ns", name: "nan item", variant: undefined };
  }
  const refName = TRADE_TAG_TO_REF.get(id)!;
  return {
    ns: "ITEM",
    name: refName,
    variant: undefined,
  };
}

export function isValuableBasetype(item: ParsedItem): boolean {
  if (
    !(
      item.rarity === ItemRarity.Normal ||
      item.rarity === ItemRarity.Magic ||
      item.rarity === ItemRarity.Rare
    ) ||
    !item.category
  )
    return false;

  return (
    ACCESSORY.has(item.category) ||
    ARMOUR.has(item.category) ||
    WEAPON.has(item.category) ||
    item.category === ItemCategory.Quiver
  );
}

export function getDetailsId(item: ParsedItem) {
  if (item.rarity === ItemRarity.Unique && !item.info.unique) return;
  return {
    ns: item.info.namespace,
    name: item.info.refName,
    variant:
      item.info.unique?.base ??
      (item.category === ItemCategory.Tablet ? item.rarity : undefined),
  };
}
