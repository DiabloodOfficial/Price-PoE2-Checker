import type { ItemFilters } from "./interfaces";
import { ParsedItem, ItemCategory, ItemRarity } from "@/parser";
import { tradeTag } from "../trade/common";
import { ModifierType } from "@/parser/modifiers";
import { BaseType, ITEM_BY_REF } from "@/assets/data";
import { CATEGORY_TO_TRADE_ID } from "../trade/pathofexile-trade";
import {
  ARMOUR,
  CONSUMABLE_CRAFTABLE_ITEM,
  GEM,
  MAGIC_ONLY_OR_UNIQUE_ITEM,
  WEAPON,
} from "@/parser/meta";
import { maxUsefulItemLevel } from "./common";

const CATEGORIES_WITH_USEFUL_QUALITY = new Set([
  ItemCategory.Flask,
  ItemCategory.Charm,
  ...WEAPON,
  ...ARMOUR,
]);

export interface CreateOptions {
  league: string;
  currency: string | null;
  listingType:
    "securable" | "any" | "online" | "available" | "onlineleague" | undefined;
  collapseListings: "app" | "api";
  activateStockFilter: boolean;
  exact: boolean;
  useEn: boolean;
}

export function createFilters(
  item: ParsedItem,
  opts: CreateOptions,
): ItemFilters {
  performance.mark("create-item-filters-start");
  const filters: ItemFilters = {
    searchExact: {},
    trade: {
      offline: false,
      onlineInLeague: false,
      listingType: opts.listingType ?? "securable",
      listed: null,
      currency: opts.currency,
      league: opts.league,
      collapseListings: opts.collapseListings,
    },
  };

  if (item.category && GEM.has(item.category) && !tradeTag(item)) {
    return createGemFilters(item, filters, opts);
  }
  if (item.category === ItemCategory.UncutGem) {
    return createUncutGemFilters(item, filters, opts);
  }
  if (item.category === ItemCategory.Currency && item.trials) {
    return createTrialsFilters(item, filters, opts);
  }
  if (item.stackSize || tradeTag(item)) {
    filters.stackSize = {
      value: item.stackSize?.value || 1,
      disabled: !(
        item.stackSize &&
        item.stackSize.value > 1 &&
        opts.activateStockFilter
      ),
    };
  }
  if (item.category === ItemCategory.Currency) {
    filters.searchExact = {
      baseType: item.info.name,
      baseTypeTrade: t(opts, item.info),
    };
    return filters;
  }

  // "endgame" items (map-like items) (also uniques??)
  if (item.category === ItemCategory.Map) {
    if (item.rarity === ItemRarity.Unique && item.info.unique) {
      filters.searchExact = {
        name: item.info.name,
        nameTrade: t(opts, item.info),
        baseTypeTrade: t(opts, ITEM_BY_REF("ITEM", item.info.unique.base)![0]),
      };
    } else {
      filters.searchExact = {
        baseType: item.info.name,
        baseTypeTrade: t(opts, item.info),
      };
      filters.searchRelaxed = {
        category: item.category,
        disabled: false,
      };
    }

    filters.mapTier = {
      value: item.mapTier!,
      disabled: false,
    };
  } else if (item.info.refName === "Expedition Logbook") {
    filters.searchExact = {
      baseType: item.info.name,
      baseTypeTrade: t(opts, item.info),
    };
    filters.areaLevel = {
      // Seems like flooring area level doesn't quite matter for poe2
      // value: floorToBracket(item.areaLevel!, [1, 68, 73, 79, 83]),
      value: item.areaLevel!,
      disabled: false,
    };
  } else if (item.rarity === ItemRarity.Unique && item.info.unique) {
    filters.searchExact = {
      name: item.info.name,
      nameTrade: t(opts, item.info),
      baseTypeTrade: t(opts, ITEM_BY_REF("ITEM", item.info.unique.base)![0]),
    };
  } else {
    filters.searchExact = {
      baseType: item.info.name,
      baseTypeTrade: t(opts, item.info),
    };

    let disabled = opts.exact;
    if (item.info.refName === "Trarthan Cannon") {
      filters.searchRelaxed = {
        baseType: item.info.name,
        baseTypeTrade: t(opts, item.info),
        disabled,
      };
    } else if (item.category && CATEGORY_TO_TRADE_ID.has(item.category)) {
      if (
        item.category === ItemCategory.Charm ||
        item.category === ItemCategory.SanctumRelic
      ) {
        disabled = true;
      }
      filters.searchRelaxed = {
        category: item.category,
        disabled,
      };
    }
  }

  if (item.quality) {
    if (item.quality >= 20 && item.category === ItemCategory.Flask) {
      // show if 20 but only enable if greater than 20
      filters.quality = {
        value: item.quality,
        disabled: item.quality <= 20,
      };
    } else if (
      // Require Exceptional quality for non-flasks (most will be 20 anyways so can be ignored)
      item.quality > 20 &&
      item.category &&
      CATEGORIES_WITH_USEFUL_QUALITY.has(item.category)
    ) {
      filters.quality = {
        value: item.quality,
        // Not by default if rare, since most of craft is likely already done (and don't care about it on finished items)
        disabled: item.rarity === ItemRarity.Rare,
      };
    } else if (item.category === ItemCategory.Charm) {
      filters.quality = {
        value: item.quality,
        disabled: item.quality < 10,
      };
    }
  }

  if (item.gemSockets?.linked) {
    filters.linkedSockets = {
      value: item.gemSockets.linked,
      disabled: false,
    };
  }

  if (item.gemSockets?.white) {
    filters.whiteSockets = {
      value: item.gemSockets.white,
      disabled: false,
    };
  }

  if (item.augmentSockets) {
    if (item.augmentSockets.available) {
      filters.augmentSockets = {
        value: item.augmentSockets.available,
        disabled:
          item.augmentSockets.current <= item.augmentSockets.normal &&
          !item.isCorrupted,
      };
    }
  }
  if (!filters.itemEditorSelection) {
    filters.itemEditorSelection = {
      disabled: true,
      editing: false,
      value: "None",
    };
  }

  if (item.requires && item.rarity === ItemRarity.Rare && !opts.exact) {
    if (
      item.requires.level &&
      item.requires.level <= 75 &&
      item.itemLevel &&
      item.itemLevel <= 75
    ) {
      filters.requires = {
        level: {
          value: item.requires.level,
          disabled: true,
        },
      };
    }
  }

  const forAdornedJewel =
    item.rarity === ItemRarity.Magic &&
    // item.isCorrupted && -- let the buyer corrupt
    item.category === ItemCategory.Jewel;

  if (
    !item.isUnmodifiable &&
    // Ignore waystones now(prev tablets) since if  there is one that is corrupted with right mods buyer wont care
    item.category !== ItemCategory.Map &&
    (item.rarity === ItemRarity.Normal ||
      item.rarity === ItemRarity.Magic ||
      item.rarity === ItemRarity.Rare ||
      item.rarity === ItemRarity.Unique)
  ) {
    filters.corrupted = {
      value: Boolean(item.isCorrupted),
      twice: Boolean(item.isCorrupted?.twice),
      exact: forAdornedJewel,
    };
  }

  if (forAdornedJewel) {
    filters.rarity = {
      value: "magic",
      disabled: false,
    };
  } else if (
    opts.exact &&
    item.rarity === ItemRarity.Magic &&
    !CONSUMABLE_CRAFTABLE_ITEM.has(item.category!) &&
    !MAGIC_ONLY_OR_UNIQUE_ITEM.has(item.category!)
  ) {
    filters.rarity = {
      value: "magic",
      disabled: false,
    };
  } else if (
    item.rarity === ItemRarity.Normal &&
    item.info.refName !== "Idol of Estazunti" &&
    opts.exact
  ) {
    // Since chance orbs only work on normal items
    filters.rarity = {
      value: "normal",
      disabled: false,
    };
  } else if (
    item.rarity === ItemRarity.Normal ||
    item.rarity === ItemRarity.Magic ||
    item.rarity === ItemRarity.Rare
  ) {
    filters.rarity = {
      value: "nonunique",
      disabled: false,
    };
  }

  if (item.isMirrored) {
    filters.mirrored = { disabled: false };
  }

  if (item.isSanctified) {
    filters.sanctified = { disabled: false };
  }

  if (!item.isFractured && opts.exact) {
    filters.fractured = { value: false };
  }

  if (item.isFoil) {
    filters.foil = { disabled: true };
  }

  if (item.itemLevel) {
    if (
      maxUsefulItemLevel(item.category) !== 1 &&
      item.rarity !== ItemRarity.Unique &&
      item.category !== ItemCategory.Map &&
      item.info.refName !== "Expedition Logbook"
    ) {
      // TODO limit level by item type
      filters.itemLevel = {
        value: Math.min(item.itemLevel, maxUsefulItemLevel(item.category)),
        disabled:
          !opts.exact ||
          item.category === ItemCategory.Flask ||
          item.category === ItemCategory.Charm,
      };
    }
  }

  if (item.isUnidentified) {
    if (item.unidentifiedTier) {
      filters.unidentifiedTier = {
        value: item.unidentifiedTier,
        disabled: item.unidentifiedTier < 5,
      };
    } else {
      filters.unidentified = {
        value: true,
        disabled: item.rarity !== ItemRarity.Unique,
      };
    }
  }

  if (item.isVeiled) {
    filters.veiled = {
      statRefs: item.statsByType
        .filter((calc) => calc.type === ModifierType.Veiled)
        .map((calc) => calc.stat.ref),
      value: item.newMods.filter((m) => m.info.type === ModifierType.Veiled)
        .length,
      disabled: item.rarity !== ItemRarity.Unique,
    };

    if (item.rarity !== ItemRarity.Unique) {
      if (filters.itemLevel) {
        filters.itemLevel.disabled = false;
      }
    }
  }

  if (
    (item.rarity === ItemRarity.Normal ||
      item.rarity === ItemRarity.Magic ||
      item.rarity === ItemRarity.Rare ||
      item.rarity === ItemRarity.Unique) &&
    item.augmentSockets &&
    item.augmentSockets.empty > 0
  ) {
    filters.tempAugmentStorage = [];
  }

  return filters;
}

function createGemFilters(
  item: ParsedItem,
  filters: ItemFilters,
  opts: CreateOptions,
) {
  if (!item.info.gem!.transfigured) {
    filters.searchExact = {
      baseType: item.info.name,
      baseTypeTrade: t(opts, item.info),
    };
  } else {
    const normalGem = ITEM_BY_REF("GEM", item.info.gem!.normalVariant!)![0];
    filters.searchExact = {
      baseType: item.info.name,
      baseTypeTrade: t(opts, normalGem),
    };
    filters.discriminator = {
      trade: item.info.tradeDisc!,
    };
  }

  filters.corrupted = {
    value: Boolean(item.isCorrupted),
    twice: Boolean(item.isCorrupted?.twice),
  };

  if (item.info.gem!.awakened) {
    filters.gemLevel = {
      value: item.gemLevel!,
      disabled: item.gemLevel! < 5,
    };

    if (item.isCorrupted && item.quality) {
      filters.quality = {
        value: item.quality,
        disabled: item.quality < 20,
      };
    }

    return filters;
  }

  if (item.gemSockets!) {
    filters.socketNumber = {
      value: item.gemSockets.number,
      disabled: item.gemSockets.number < 3,
    };
  }

  if (item.quality) {
    filters.quality = {
      value: item.quality,
      disabled: item.quality < 16,
    };
  }

  filters.gemLevel = {
    value: item.gemLevel!,
    disabled: item.gemLevel! < 19,
  };

  return filters;
}

export function createUncutGemFilters(
  item: ParsedItem,
  filters: ItemFilters,
  opts: CreateOptions,
) {
  const normalGem = ITEM_BY_REF("ITEM", item.info.refName)![0];
  filters.searchExact = {
    baseType: item.info.name,
    baseTypeTrade: t(opts, normalGem),
  };
  const range =
    item.gemLevel! < 18 && item.info.refName !== "Uncut Support Gem" ? 1 : 0;

  filters.gemLevel = {
    value: item.gemLevel! - range,
    disabled: false,
  };
  if (range) {
    filters.gemLevel.max = item.gemLevel! + range;
  }

  return filters;
}

export function createTrialsFilters(
  item: ParsedItem,
  filters: ItemFilters,
  opts: CreateOptions,
) {
  const refName = item.info.refName;
  filters.searchExact = {
    baseType: item.info.name,
    baseTypeTrade: t(opts, item.info),
  };
  const fixedAreaLevel = ascendancyPointsByAreaLevel(refName, item.areaLevel!);

  filters.awardedAscendancyPoints = {
    value: fixedAreaLevel,
    disabled: false,
  };

  filters.areaLevel = {
    value: item.areaLevel!,
    disabled: false,
  };

  if (refName === "Inscribed Ultimatum" && item.trials?.ultimatumHint) {
    filters.ultimatumHint = {
      value: item.trials.ultimatumHint,
      disabled: true,
    };
  }

  return filters;
}

const ASCENDANCY_POINTS: Record<string, Record<number, number>> = {
  "Inscribed Ultimatum": {
    1: 1,
    2: 60,
    3: 75,
  },
  "Djinn Barya": {
    1: 1,
    2: 45,
    3: 60,
    4: 75,
  },
};

export function areaLevelByAscendancyPoints(refName: string, points: number) {
  if (!(refName in ASCENDANCY_POINTS)) {
    return 0;
  }

  const maxPossiblePoints = refName === "Inscribed Ultimatum" ? 3 : 4;
  // cases not possible
  if (points < 1) {
    return 1;
  } else if (points > maxPossiblePoints) {
    return 75;
  }

  const trialLevels = ASCENDANCY_POINTS[refName];

  return trialLevels[points];
}

export function ascendancyPointsByAreaLevel(
  refName: string,
  areaLevel: number,
) {
  if (!(refName in ASCENDANCY_POINTS)) {
    return 0;
  }

  const maxPossiblePoints = refName === "Inscribed Ultimatum" ? 3 : 4;

  // cases not possible
  if (areaLevel < 1) {
    return 1;
  } else if (areaLevel > 80) {
    return maxPossiblePoints;
  }

  for (let i = maxPossiblePoints; i >= 1; i--) {
    if (areaLevel >= ASCENDANCY_POINTS[refName][i]) {
      return i;
    }
  }

  return 1;
}

function t(opts: CreateOptions, info: BaseType) {
  return opts.useEn ? info.refName : info.name;
}

export function floorToBracket(value: number, brackets: readonly number[]) {
  let prev = brackets[0];
  for (const num of brackets) {
    if (num > value) {
      return prev;
    } else {
      prev = num;
    }
  }
  return prev;
}
