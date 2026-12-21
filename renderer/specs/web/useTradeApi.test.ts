import { beforeEach, describe, expect, it, vi } from "vitest";
import { ItemFilters } from "@/web/price-check/filters/interfaces";
import { ParsedItem } from "@/parser";
import { useTradeApi } from "@/web/price-check/trade/trade-api";
import {
  createTradeRequest,
  PricingResult,
  requestResults,
  requestTradeResultList,
} from "@/web/price-check/trade/pathofexile-trade";
import { setupTests } from "@specs/vitest.setup";
import { init } from "@/assets/data";

vi.mock("@/web/price-check/trade/pathofexile-trade", () => {
  return {
    createTradeRequest: vi.fn(),
    requestTradeResultList: vi.fn(),
    requestResults: vi.fn(),
  };
});

describe("useTradeApi", () => {
  let composableResult: ReturnType<typeof useTradeApi>;

  beforeEach(async () => {
    setupTests();
    await init("en");
    composableResult = useTradeApi();
    vi.clearAllMocks();
  });

  it("initializes error and results as empty", () => {
    expect(composableResult.error.value).toBeNull();
    expect(composableResult.searchResult.value).toBeNull();
  });

  it("when trade request throws, error is set", async () => {
    vi.mocked(createTradeRequest).mockImplementation(() => {
      throw new Error("test");
    });

    expect(composableResult.error.value).toBeNull();
    await composableResult.search({} as ItemFilters, [], {} as ParsedItem);
    expect(composableResult.error.value).toBe("test");
    expect(createTradeRequest).toHaveBeenCalled();
  });

  it.each([
    [1, 1],
    [10, 1],
    [11, 2],
    [20, 2],
    [21, 3],
  ])(
    "%#. when result list has %i result(s), requestResults is called %i time(s)",
    async (resultCount, expectedCalls) => {
      vi.mocked(createTradeRequest).mockReturnValue(
        {} as ReturnType<typeof createTradeRequest>,
      );
      vi.mocked(requestTradeResultList).mockResolvedValue({
        id: "test",
        result: Array.from({ length: resultCount }, (_, i) => `test-${i}`),
        total: resultCount,
        inexact: false,
      });
      vi.mocked(requestResults).mockResolvedValue([
        {} as unknown as PricingResult,
      ]);

      expect(composableResult.error.value).toBeNull();
      await composableResult.search(
        { trade: { league: "test" } } as ItemFilters,
        [],
        {} as ParsedItem,
      );
      expect(composableResult.error.value).toBeNull();
      expect(requestResults).toHaveBeenCalledTimes(expectedCalls);
    },
  );

  it("never publishes a stale batch or a stale error after a new search", async () => {
    vi.mocked(createTradeRequest).mockReturnValue(
      {} as ReturnType<typeof createTradeRequest>,
    );
    const first =
      Promise.withResolvers<
        Awaited<ReturnType<typeof requestTradeResultList>>
      >();
    const second =
      Promise.withResolvers<
        Awaited<ReturnType<typeof requestTradeResultList>>
      >();
    vi.mocked(requestTradeResultList)
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
      .mockResolvedValueOnce({
        id: "active",
        total: 0,
        inexact: false,
        result: [],
      });
    const search = () =>
      composableResult.search(
        { trade: { league: "Standard" } } as ItemFilters,
        [],
        {} as ParsedItem,
      );
    const old = search();
    const late = search();
    expect(composableResult.completed.value).toBeNull();
    await search();
    first.reject(new Error("old error"));
    second.resolve({ id: "late", total: 1, inexact: false, result: ["old"] });
    await Promise.all([old, late]);
    expect(composableResult.error.value).toBeNull();
    expect(composableResult.searchResult.value?.id).toBe("active");
    expect(composableResult.completed.value?.results).toEqual([]);
  });
});
