import type { ParsedItem } from "@/parser/ParsedItem";
import type { PricingResult } from "./pathofexile-trade";

const MIN_SELLERS = 5;
const EXPLICIT_TYPES = [
  "explicit",
  "crafted",
  "fractured",
  "desecrated",
  "mutated",
] as const;

type ModLine = string | { hash?: string };
type TradeMods = Partial<
  Record<`${(typeof EXPLICIT_TYPES)[number]}Mods`, ModLine[]>
> & {
  extended?: { hashes?: Record<string, [string, unknown][]> };
};

// Match by trade IDs, never by translated text. Support both trade response formats.
function statId(hash: string) {
  return hash.match(/^(?:\w+\.)?(stat_\d+)$/)?.[1];
}

export function listingStats(item: TradeMods): string[] {
  const ids = new Set<string>();
  for (const type of EXPLICIT_TYPES) {
    for (const [hash] of item.extended?.hashes?.[type] ?? []) {
      const id = statId(hash);
      if (id) ids.add(id);
    }
    for (const line of item[`${type}Mods`] ?? []) {
      if (typeof line !== "string" && line.hash) {
        const id = statId(line.hash);
        if (id) ids.add(id);
      }
    }
  }
  return [...ids];
}

export function itemStats(item: Pick<ParsedItem, "statsByType">): string[] {
  const ids = new Set<string>();
  for (const { type, stat } of item.statsByType) {
    if (!EXPLICIT_TYPES.some((key) => key === type)) continue;
    const hashes = stat.trade.ids[type] ?? stat.trade.ids.explicit ?? [];
    // Multiple alternatives do not identify a single characteristic.
    if (hashes.length !== 1) continue;
    const id = statId(hashes[0]);
    if (id) ids.add(id);
  }
  return [...ids].sort();
}

// Sørensen–Dice overlap of stat types. This does not compare the numeric rolls.
export function similarity(target: string[], other?: string[]) {
  if (target.length < 2 || !other?.length) return undefined;
  const shared = target.filter((id) => other.includes(id)).length;
  return (2 * shared) / (target.length + other.length);
}

type Listing = Pick<
  PricingResult,
  | "accountName"
  | "isMine"
  | "gone"
  | "priceAmount"
  | "priceCurrency"
  | "normalBase"
  | "rareStats"
  | "accountStatus"
  | "isInstantBuyout"
>;
type Quote = { price: number; score?: number };

function percentile(sorted: number[], p: number) {
  // Use observed asking prices so percentile boundaries are valid listings.
  return sorted[Math.round((sorted.length - 1) * p)];
}

export function summarize(prices: number[]) {
  if (prices.length < MIN_SELLERS) return;
  const sorted = [...prices].sort((a, b) => a - b);
  const low = percentile(sorted, 0.25);
  const high = percentile(sorted, 0.75);
  // Multiplicative fences tolerate both fractional and very high prices.
  const factor = Math.max(2, (high / low) ** 1.5);
  const floor = low / factor;
  const ceiling = high * factor;
  const kept = sorted.filter((n) => n >= floor && n <= ceiling);
  const q1 = percentile(kept, 0.25);
  const q3 = percentile(kept, 0.75);
  const mid = Math.floor(kept.length / 2);
  const median = kept.length % 2 ? kept[mid] : (kept[mid - 1] + kept[mid]) / 2;
  return {
    lowOutliers: sorted.filter((n) => n < floor).length,
    highOutliers: sorted.filter((n) => n > ceiling).length,
    used: kept.length,
    range:
      kept.length < MIN_SELLERS || q3 / q1 > 3
        ? undefined
        : { low: q1, high: q3, median, quick: percentile(kept, 0.1) },
  };
}

function analyzeCurrency(currency: string, quotes: Map<string, Quote>) {
  const all = [...quotes.values()];
  const close = all.filter((q) => (q.score ?? 0) >= 0.6);
  const matched = close.length >= MIN_SELLERS;
  const sample = matched ? close : all;
  return {
    currency,
    sellers: all.length,
    matched,
    sample: sample.length,
    summary: summarize(sample.map((q) => q.price)),
  };
}

export function analyzeListings(
  results: Listing[],
  target: string[],
  normalBase = false,
) {
  const groups = new Map<string, Map<string, Quote>>();
  for (const row of results) {
    if (
      (normalBase ? !row.normalBase : row.rareStats === undefined) ||
      row.gone ||
      row.isMine ||
      (!row.isInstantBuyout && row.accountStatus === "offline") ||
      !row.accountName?.trim() ||
      !row.priceCurrency ||
      row.priceCurrency === "no price" ||
      !Number.isFinite(row.priceAmount) ||
      row.priceAmount <= 0
    )
      continue;

    const currency = row.priceCurrency;
    const account = row.accountName.trim().toLowerCase();
    const sellers = groups.get(currency) ?? new Map<string, Quote>();
    groups.set(currency, sellers);
    const previous = sellers.get(account);
    const price = row.priceAmount;
    const score = similarity(target, row.rareStats);
    // Keep a seller's closest match, choosing the lower price for ties.
    if (
      !previous ||
      (score ?? 0) > (previous.score ?? 0) ||
      ((score ?? 0) === (previous.score ?? 0) && price < previous.price)
    ) {
      sellers.set(account, { price, score });
    }
  }
  return [...groups]
    .map(([currency, sellers]) => analyzeCurrency(currency, sellers))
    .sort(
      (a, b) =>
        Number(!!b.summary?.range) - Number(!!a.summary?.range) ||
        Number(b.matched) - Number(a.matched) ||
        b.sellers - a.sellers,
    );
}

export type Market = ReturnType<typeof analyzeCurrency>;

// Keep only the last 100 comparable searches in this renderer session.
// No seller names, clipboard contents or price history are sent or persisted.
const recent = new Map<string, number>();
export function rememberPrice(query: string, target: string[], market: Market) {
  const median = market.summary?.range?.median;
  if (!median) return;
  const key = JSON.stringify([query, target, market.currency, market.matched]);
  const previous = recent.get(key);
  recent.delete(key);
  recent.set(key, median);
  if (recent.size > 100) recent.delete(recent.keys().next().value!);
  if (previous) return Math.round((median / previous - 1) * 100);
}

// Both samples use the same seller, currency and outlier rules. No overlap
// selection here: it would make the two populations depend on different rules.
export function compareMedians(before: Market[], after: Market[]) {
  return before.flatMap((group) => {
    const withFilter = group.summary?.range?.median;
    const without = after.find((g) => g.currency === group.currency)?.summary
      ?.range?.median;
    return withFilter && without
      ? [
          {
            currency: group.currency,
            with: withFilter,
            without,
            delta: Math.round((withFilter / without - 1) * 1000) / 10,
          },
        ]
      : [];
  });
}
