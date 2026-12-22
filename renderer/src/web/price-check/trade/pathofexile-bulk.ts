import { DateTime } from "luxon";
import { Host } from "@/web/background/IPC";
import {
  TradeResponse,
  Account,
  getTradeEndpoint,
  RATE_LIMIT_RULES,
  adjustRateLimits,
  tradeTag,
  preventQueueCreation,
} from "./common";
import { RateLimiter } from "./RateLimiter";
import { ItemFilters } from "../filters/interfaces";
import { ParsedItem } from "@/parser";
import { Cache } from "./Cache";

interface TradeRequest {
  engine: "new";
  query: {
    status: { option: "online" | "onlineleague" | "any" };
    have: string[];
    want: string[];
    minimum?: number;
    fulfillable?: null;
  };
  sort: { have: "asc" };
}

interface SearchResult {
  id: string;
  result: Record<string, FetchResult>;
  total: number;
}

interface FetchResult {
  id: string;
  listing: {
    indexed: string;
    offers: Array<{
      exchange: {
        currency: string;
        amount: number;
      };
      item: {
        currency?: string;
        amount: number;
        stock: number;
      };
    }>;
    account: Account;
  };
}

export interface PricingResult {
  id: string;
  relativeDate: string;
  exchangeAmount: number;
  itemAmount: number;
  stock: number;
  accountStatus: "offline" | "online" | "afk";
  isMine: boolean;
  accountName: string;
  ign: string;
}

const cache = new Cache();

async function requestTradeResultList(
  body: TradeRequest,
  leagueId: string,
): Promise<SearchResult> {
  let data = cache.get<SearchResult>([body, leagueId]);

  if (!data) {
    preventQueueCreation([{ count: 1, limiters: RATE_LIMIT_RULES.EXCHANGE }]);

    await RateLimiter.waitMulti(RATE_LIMIT_RULES.EXCHANGE);

    const response = await Host.proxy(
      `${getTradeEndpoint()}/api/trade2/exchange/${encodeURIComponent(leagueId)}`,
      {
        method: "POST",
        headers: {
          "Accept": "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      },
    );
    adjustRateLimits(RATE_LIMIT_RULES.EXCHANGE, response.headers);

    const _data = (await response.json()) as TradeResponse<SearchResult>;
    if (_data.error) {
      throw new Error(_data.error.message);
    } else {
      data = _data;
    }

    cache.set<SearchResult>([body, leagueId], data, 60);
  }

  return data;
}

function toPricingResult(
  result: FetchResult,
  opts: { accountName: string },
  offer: number,
): PricingResult {
  return {
    id: result.id,
    relativeDate:
      DateTime.fromISO(result.listing.indexed).toRelative({ style: "short" }) ??
      "",
    exchangeAmount: result.listing.offers[offer].exchange.amount,
    itemAmount: result.listing.offers[offer].item.amount,
    stock: result.listing.offers[offer].item.stock,
    isMine: result.listing.account.name === opts.accountName,
    ign: result.listing.account.lastCharacterName,
    accountName: result.listing.account.name,
    accountStatus: result.listing.account.online
      ? result.listing.account.online.status === "afk"
        ? "afk"
        : "online"
      : "offline",
  };
}

export interface BulkSearch {
  queryId: string;
  haveTag: string;
  total: number;
  listed: PricingResult[];
}

export function createTradeRequest(
  filters: ItemFilters,
  item: ParsedItem,
  have: string[],
): TradeRequest {
  if (
    filters.trade.listingType === "securable" ||
    filters.trade.listingType === "available"
  ) {
    console.error(
      "securable and available are not supported for bulk, you shouldn't ever see this",
    );
    filters.trade.listingType = "online";
  }
  return {
    engine: "new",
    query: {
      have,
      want: [tradeTag(item)!],
      status: {
        option: filters.trade.listingType,
      },
      minimum:
        filters.stackSize && !filters.stackSize.disabled
          ? filters.stackSize.value
          : undefined,
      // fulfillable: null
    },
    sort: { have: "asc" },
  };
}

const SHOW_RESULTS = 8;

export async function execBulkSearch(
  item: ParsedItem,
  filters: ItemFilters,
  have: string[],
  opts: { accountName: string },
): Promise<Array<BulkSearch | null>> {
  const query = await requestTradeResultList(
    createTradeRequest(filters, item, have),
    filters.trade.league,
  );

  return splitOffers(query, have, tradeTag(item)!, opts);
}

export function splitOffers(
  query: SearchResult,
  have: string[],
  want: string,
  opts: { accountName: string },
) {
  const results = Object.values(query.result);
  const partial = query.total > results.length;
  const resultByHave = have.map((haveTag) => {
    const offers: PricingResult[] = [];
    for (const result of results) {
      for (const [
        index,
        { exchange, item },
      ] of result.listing.offers.entries()) {
        if (
          exchange.currency !== haveTag ||
          (item.currency && item.currency !== want) ||
          !Number.isFinite(exchange.amount) ||
          exchange.amount <= 0 ||
          !Number.isFinite(item.amount) ||
          item.amount <= 0 ||
          !Number.isFinite(item.stock) ||
          item.stock < item.amount
        )
          continue;
        const row = toPricingResult(result, opts, index);
        row.id += "-" + index;
        offers.push(row);
      }
    }
    // A mixed query can fill its first page with just one currency.
    if (have.length > 1 && partial && !offers.length) return null;
    offers.sort(
      (a, b) =>
        a.exchangeAmount / a.itemAmount - b.exchangeAmount / b.itemAmount,
    );
    return {
      queryId: query.id,
      haveTag,
      total: offers.length,
      listed: offers.slice(0, SHOW_RESULTS),
    };
  });
  return resultByHave;
}
