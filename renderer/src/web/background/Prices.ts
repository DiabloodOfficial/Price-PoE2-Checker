import { shallowRef, watch, readonly, computed } from "vue";
import { createGlobalState } from "@vueuse/core";
import { Host } from "@/web/background/IPC";
import { useLeagues } from "./Leagues";
import { AppConfig } from "../Config";
import { PriceCheckWidget } from "../overlay/widgets";
import { categories, categoryFor } from "./price-categories";
import { ITEM_DROP as localDrops, ITEM_BY_REF } from "@/assets/data";

export type NinjaSchema = NinjaSchemaV1;
type NinjaSchemaV1 = {
  schemaVersion: 1;
  map: Array<{
    ns: "ITEM" | "GEM" | "UNIQUE";
    cx: boolean;
    url: string;
    type: string;
  }>;
};

interface NinjaDenseExchangeInfo {
  name: string;
  variant?: string;
  primaryValue: number;
  detailsId: string;
  id: string;
  volumePrimaryValue: number;
  maxVolumeCurrency: string;
  maxVolumeRate: number;
  sparkline: {
    totalChange: number;
    data: Array<number | null>;
  };
}

interface NinjaDenseStashInfo {
  name: string;
  variant?: string;
  primaryValue: number;
  detailsId: string;
  sparkline: {
    totalChange: number;
    data: Array<number | null>;
  };
}

interface NinjaXchgRates {
  rates: Record<string, number>;
  primary: string;
  secondary: string;
}

type Line = NinjaDenseExchangeInfo | NinjaDenseStashInfo;
type PriceDatabase = Array<{
  ns: string;
  cx: boolean;
  url: string;
  lines: Map<string, Line>;
}>;

interface Overview {
  core: NinjaXchgRates;
  itemOverviews: Array<{ type: string; lines: Line[] }>;
}

function key(name: string, variant?: string) {
  return JSON.stringify([name, variant || null]);
}

function positive(value: number) {
  return Number.isFinite(value) && value > 0;
}

// All stored prices are in divine orbs, even when the exchange quotes in exalts.
function indexPrices(data: Overview, schema: NinjaSchema) {
  if (schema.schemaVersion !== 1) throw new Error("Unsupported price schema");
  const { primary, rates } = data.core;
  const scale = primary === "divine" ? 1 : rates.divine;
  if (!positive(scale)) throw new Error("Missing divine rate");
  const perDivine = Object.fromEntries(
    Object.entries({ ...rates, [primary]: 1 })
      .filter(([, rate]) => positive(rate))
      .map(([id, rate]) => [id, rate / scale]),
  );
  const db: PriceDatabase = [];
  for (const section of data.itemOverviews) {
    const meta = schema.map.find((x) => x.type === section.type);
    if (!meta || !Array.isArray(section.lines)) continue;
    const lines = new Map<string, Line>();
    for (const entry of section.lines) {
      if (!entry?.name || !positive(entry.primaryValue)) continue;
      const line = { ...entry, primaryValue: entry.primaryValue * scale };
      if ("volumePrimaryValue" in line) line.volumePrimaryValue *= scale;
      lines.set(key(line.name, line.variant), line);
    }
    if (lines.size) db.push({ ...meta, lines });
  }
  if (!db.length) throw new Error("Empty price data");
  return { db, perDivine };
}

interface DirectOverview {
  core: NinjaXchgRates;
  items?: { id: string; name: string; detailsId: string }[];
  lines: Array<
    | Omit<NinjaDenseExchangeInfo, "name" | "detailsId">
    | (Omit<NinjaDenseStashInfo, "sparkline"> & {
        baseType?: string;
        sparkLine: NinjaDenseStashInfo["sparkline"];
      })
  >;
}
function directPrices(data: DirectOverview, type: string) {
  const meta = categories.find((c) => c.type === type);
  if (!meta) throw new Error("Unknown economy category");
  const items = new Map(data.items?.map((i) => [i.id, i]));
  const lines: Line[] = [];
  for (const row of data.lines) {
    if ("sparkLine" in row) {
      if (meta.cx) continue;
      lines.push({
        ...row,
        variant: meta.ns === "UNIQUE" ? row.baseType : row.variant,
        sparkline: row.sparkLine,
      });
    } else {
      const item = items.get(row.id);
      if (meta.cx && item)
        lines.push({ ...row, name: item.name, detailsId: item.detailsId });
    }
  }
  return indexPrices(
    { core: data.core, itemOverviews: [{ type, lines }] },
    { schemaVersion: 1, map: [meta] },
  );
}

const RETRY_INTERVAL_MS = 5 * 60 * 1000;
const UPDATE_INTERVAL_MS = 60 * 60 * 1000;
interface DbQuery {
  ns: string;
  name: string;
  variant?: string;
}

export interface CurrencyValue {
  min: number;
  max: number;
  currency: "chaos" | "exalted" | "div";
}

export interface CoreCurrency {
  id: "exalted" | "chaos" | "div";
  abbrev: string;
  ref: string;
  text: string;
  icon: string;
}

function getAvailableCoreCurrencies(): CoreCurrency[] {
  return [
    {
      id: "exalted",
      abbrev: "ex",
      ref: "Exalted Orb",
      text: "Exalted Orb",
      icon: "/images/exa.png",
    },
    {
      id: "chaos",
      abbrev: "c",
      ref: "Chaos Orb",
      text: "Chaos Orb",
      icon: "/images/chaos.png",
    },
  ];
}
export const DivCurrency: CoreCurrency = {
  id: "div",
  abbrev: "div",
  ref: "Divine Orb",
  text: "Divine Orb",
  icon: "/images/div.png",
};

export const usePoeninja = createGlobalState(() => {
  const leagues = useLeagues();

  const ITEM_DROP = computed(() => localDrops ?? []);

  const availableCoreCurrencies = shallowRef<CoreCurrency[]>([]);
  const selectedCoreCurrencyId = computed<"exalted" | "chaos">({
    get() {
      return availableCoreCurrencies.value.length
        ? AppConfig<PriceCheckWidget>("price-check")!.coreCurrency
        : "exalted";
    },
    set(id) {
      AppConfig<PriceCheckWidget>("price-check")!.coreCurrency = id;
    },
  });

  const selectedCoreCurrency = computed(() => {
    const { coreCurrency } = AppConfig<PriceCheckWidget>("price-check")!;
    if (!availableCoreCurrencies.value || !coreCurrency) return undefined;
    const listed = availableCoreCurrencies.value.find(
      (currency) => currency.id === coreCurrency,
    );
    return listed;
  });

  const database = shallowRef<PriceDatabase>([]);
  const rates = shallowRef<Record<string, number>>({});
  const xchgRate = computed<number | undefined>(
    () => rates.value[selectedCoreCurrencyId.value],
  );
  // Fetch only requested categories. Limit concurrent requests, coalesce duplicates
  // and discard all queued work and quotes on league changes.
  const loading = shallowRef(new Set<string>());
  const expires = new Map<string, number>();
  const wanted = new Map<string, number>();
  let controller = new AbortController();
  let running = 0;
  let queue: string[] = [];
  function schedule(type: string) {
    const league = leagues.selected.value;
    if (!league?.isPopular || league.realm !== "pc-ggg") return;
    wanted.set(type, Date.now());
    if ((expires.get(type) ?? 0) > Date.now() || loading.value.has(type))
      return;
    loading.value = new Set(loading.value).add(type);
    queue.push(type);
    pump();
  }
  function pump() {
    while (running < 2 && queue.length) {
      const type = queue.shift()!;
      running++;
      load(type, controller.signal).finally(() => {
        running--;
        pump();
      });
    }
  }
  async function load(type: string, signal: AbortSignal) {
    const meta = categories.find((c) => c.type === type)!;
    const league = leagues.selected.value!.id;
    const section = meta.cx ? "exchange/current" : "stash/current/item";
    try {
      const response = await Host.proxy(
        "poe.ninja/poe2/api/economy/" +
          section +
          "/overview?league=" +
          encodeURIComponent(league) +
          "&type=" +
          type,
        {
          signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
        },
      );
      if (!response.ok)
        throw new Error("Price service HTTP " + response.status);
      const snapshot = directPrices(await response.json(), type);
      if (signal.aborted) return;
      if (type === "Currency" || !Object.keys(rates.value).length)
        rates.value = snapshot.perDivine;
      database.value = [
        ...database.value.filter((d) => d.url !== meta.url),
        ...snapshot.db,
      ];
      expires.set(type, Date.now() + UPDATE_INTERVAL_MS);
    } catch (e) {
      if (signal.aborted) return;
      console.warn(e);
      database.value = database.value.filter((d) => d.url !== meta.url);
      if (type === "Currency" && !database.value.length) rates.value = {};
      expires.set(type, Date.now() + RETRY_INTERVAL_MS);
    } finally {
      if (!signal.aborted) {
        const active = new Set(loading.value);
        active.delete(type);
        loading.value = active;
      }
    }
  }
  function queuePricesFetch() {
    schedule("Currency");
    for (const [type, at] of wanted) {
      if (
        Date.now() - at < 10 * 60 * 1000 &&
        (expires.get(type) ?? 0) <= Date.now()
      )
        schedule(type);
    }
  }

  function selectedLeagueToUrl(): string {
    const league = leagues.selected.value!.id;
    switch (league) {
      case "Standard":
        return "standard";
      case "Hardcore":
        return "hardcore";
    }

    const ninjaLeague = league.toLowerCase().replaceAll(" ", "");
    if (ninjaLeague.startsWith("hc")) {
      return ninjaLeague.slice(2) + "hc";
    }
    return ninjaLeague;
  }

  function findPriceByQuery(query: DbQuery) {
    const type = categoryFor(query.ns, query.name, query.variant);
    if (type) schedule(type);
    for (const { ns, cx, url, lines } of database.value) {
      if (ns !== query.ns) continue;
      const info = lines.get(key(query.name, query.variant));
      if (info)
        return {
          ...info,
          cx,
          url: `https://poe.ninja/poe2/economy/${selectedLeagueToUrl()}/${url}/${info.detailsId}`,
        };
    }
    return null;
  }

  function autoCurrency(
    value: number | [number, number],
    coreOnly = false,
  ): CurrencyValue {
    const [min, max] = Array.isArray(value) ? value : [value, value];
    const rate = xchgRate.value;
    const currency = selectedCoreCurrency.value;
    if (!rate || !currency || (!coreOnly && min >= 1))
      return { min, max, currency: "div" };
    return { min: min * rate, max: max * rate, currency: currency.id };
  }

  function quote(query: DbQuery, count: number, league: string) {
    if (league !== leagues.selectedId.value || !positive(count)) return;
    const price = findPriceByQuery(query);
    if (price) return autoCurrency(price.primaryValue * count);
  }

  function toDivine(value: CurrencyValue): CurrencyValue {
    if (value.currency === "div") return value;
    const rate = rates.value[value.currency];
    if (!rate) throw new Error("Missing exchange rate for " + value.currency);
    return { min: value.min / rate, max: value.max / rate, currency: "div" };
  }

  function addPrice(
    addend1: CurrencyValue,
    addend2: CurrencyValue,
  ): CurrencyValue {
    const addend1Div = toDivine(addend1);
    const addend2Div = toDivine(addend2);

    return autoCurrency([
      addend1Div.min + addend2Div.min,
      addend1Div.max + addend2Div.max,
    ]);
  }

  function subtractPrice(
    minuend: CurrencyValue,
    subtrahend: CurrencyValue,
  ): CurrencyValue {
    const minuendDiv = toDivine(minuend);
    const subtrahendDiv = toDivine(subtrahend);

    return autoCurrency([
      minuendDiv.min - subtrahendDiv.max,
      minuendDiv.max - subtrahendDiv.min,
    ]);
  }

  function comparePrice(
    left: CurrencyValue,
    op: ">" | ">=" | "==" | "===" | "<=" | "<",
    right: CurrencyValue,
  ): boolean {
    const leftDiv = toDivine(left);
    const rightDiv = toDivine(right);

    switch (op) {
      case ">":
        return leftDiv.min > rightDiv.max;
      case ">=":
        return leftDiv.min >= rightDiv.max;
      case "==":
        return leftDiv.min === rightDiv.max && leftDiv.max === rightDiv.min;
      case "===":
        return (
          left.currency === right.currency &&
          leftDiv.min === rightDiv.max &&
          leftDiv.max === rightDiv.min
        );
      case "<=":
        return leftDiv.max <= rightDiv.min;
      case "<":
        return leftDiv.max < rightDiv.min;
    }
  }

  watch(
    [
      () => leagues.selected.value?.id,
      () => leagues.selected.value?.realm,
      () => leagues.selected.value?.isPopular,
    ],
    () => {
      controller.abort();
      controller = new AbortController();
      queue = [];
      loading.value = new Set();
      expires.clear();
      wanted.clear();
      rates.value = {};
      database.value = [];
      if (!leagues.selected.value) return;
      availableCoreCurrencies.value = getAvailableCoreCurrencies().map(
        (currency) => ({
          ...currency,
          text: ITEM_BY_REF("ITEM", currency.ref)?.[0]?.name ?? currency.ref,
        }),
      );
      if (!selectedCoreCurrency.value) selectedCoreCurrencyId.value = "exalted";
      schedule("Currency");
    },
    { immediate: true, flush: "sync" },
  );

  return {
    xchgRate: readonly(xchgRate),
    xchgRateCurrency: readonly(selectedCoreCurrency),
    findPriceByQuery,
    autoCurrency,
    queuePricesFetch,
    quote,
    initialLoading: (query?: DbQuery) =>
      loading.value.has(
        query
          ? (categoryFor(query.ns, query.name, query.variant) ?? "")
          : "Currency",
      ),
    availableCoreCurrencies: readonly(availableCoreCurrencies),
    ITEM_DROP,
    // math
    addPrice,
    subtractPrice,
    comparePrice,
  };
});

export function displayRounding(
  value: number,
  fraction: boolean = false,
  truncateLargeNumbers: boolean = false,
): string {
  if (!fraction && value && Math.abs(value) < 1)
    return Number(value.toPrecision(3)).toString();
  if (fraction && Math.abs(value) < 1) {
    if (value === 0) return "0";
    const r = `1\u200A/\u200A${displayRounding(1 / value)}`;
    return r === "1\u200A/\u200A1" ? "1" : r;
  }
  if (Math.abs(value) < 10) {
    return Number(value.toFixed(1)).toString().replace(".", "\u200A.\u200A");
  }
  if (truncateLargeNumbers && Math.abs(value) > 2250) {
    if (Math.abs(value) < 1_050_000) {
      // keep 1 decimal 12324 -> 12.3k
      return (
        Number((value / 1000).toFixed(1))
          .toString()
          .replace(".", "\u200A.\u200A") + "k"
      );
    }
    if (Math.abs(value) < 1_050_000_000) {
      return (
        Number((value / 1_000_000).toFixed(1))
          .toString()
          .replace(".", "\u200A.\u200A") + "m"
      );
    }
    if (Math.abs(value) < 1_050_000_000_000) {
      return (
        Number((value / 1_000_000_000).toFixed(1))
          .toString()
          .replace(".", "\u200A.\u200A") + "b"
      );
    }
    return (
      Number((value / 1_000_000_000_000).toFixed(1))
        .toString()
        .replace(".", "\u200A.\u200A") + "t"
    );
  }
  return Math.round(value).toString();
}

// Disable since this is export for tests
// eslint-disable-next-line @typescript-eslint/naming-convention
export const __testExports = {
  indexPrices,
  directPrices,
  key,
};
