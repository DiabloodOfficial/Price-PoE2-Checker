<template>
  <div v-if="priceData" class="flex items-center pb-4" style="min-height: 3rem">
    <div
      v-if="!isValuableBasetype && !slowdown.isReady.value"
      class="flex flex-1 justify-center"
    >
      <div><i class="fas fa-dna fa-spin text-gray-600"></i></div>
      <i18n-t keypath="trade_result.getting_price" class="pl-2">
        <span class="text-gray-600">{{ t(":getting_price_from") }}</span>
      </i18n-t>
    </div>
    <template v-else>
      <div
        v-if="priceData.volume && volumeSetting !== 'none'"
        @click="openNinja"
        class="flex cursor-pointer flex-col items-center gap-y-1 rounded px-1 hover:bg-gray-700"
      >
        <!-- Currency per hour -->
        <div
          v-if="volumeSetting === 'value' || volumeSetting === 'both'"
          class="flex flex-row items-center"
        >
          {{ priceData.volume.primaryVolumePerHour }}
          <div class="flex h-6 w-6 shrink-0 items-center justify-center">
            <core-currency-img :currency="priceData.volume.currency" />
          </div>
          <div class="text-xs text-gray-500">/hr</div>
        </div>
        <!-- Items per hour -->
        <div
          v-if="volumeSetting === 'item' || volumeSetting === 'both'"
          class="flex flex-row items-center"
        >
          {{ priceData.volume.itemsPerHour }}
          <div class="flex h-6 w-6 shrink-0 items-center justify-center">
            <ui-item-img :icon="item.info.icon" overflow-hidden />
          </div>
          <div class="text-xs text-gray-500">/hr</div>
        </div>
      </div>
      <div class="flex flex-1 flex-col items-center">
        <span class="text-xs text-gray-400"
          >poe.ninja · {{ t("market.per_item") }}</span
        ><item-quick-price
          class="flex-1 justify-center text-base"
          :price="priceData.price"
          :fraction="false"
          :item-img="item.info.icon"
          :item-base="item.info"
        >
          <template #item v-if="isValuableBasetype">
            <span class="text-gray-400">{{ t(":base_item") }}</span>
          </template>
        </item-quick-price>
      </div>
      <div
        v-if="priceData.change || priceData.volume"
        class="flex flex-col items-center"
      >
        <div
          v-if="priceData.change"
          @click="openNinja"
          :class="$style['trend-btn']"
        >
          <div class="text-center">
            <div class="leading-tight">
              <i
                v-if="priceData.change.forecast === 'down'"
                class="fas fa-angle-double-down pr-1 text-red-600"
              ></i>
              <i
                v-if="priceData.change.forecast === 'up'"
                class="fas fa-angle-double-up pr-1 text-green-500"
              ></i>
              <span
                v-if="priceData.change.forecast === 'const'"
                class="pr-1 font-sans leading-none text-gray-600"
                >±</span
              >
              <span>{{ priceData.change.text }}</span>
            </div>
            <div class="text-xs leading-none text-gray-500">
              {{ t(":graph_7d") }}
            </div>
          </div>
          <div v-if="priceData.change" class="h-8 w-12">
            <vue-apexcharts
              type="area"
              :options="{
                chart: {
                  sparkline: { enabled: true },
                  animations: { enabled: false },
                },
                stroke: {
                  curve: 'smooth',
                  width: 1,
                  colors: ['#a0aec0' /* gray.500 */],
                },
                fill: { colors: ['#4a5568' /* gray.700 */], type: 'solid' },
                tooltip: { enabled: false },
                plotOptions: { area: { fillTo: 'end' } },
                yaxis: {
                  show: false,
                  min: priceData.change.graph.drawMin,
                  max: priceData.change.graph.drawMax,
                },
              }"
              :series="[
                {
                  data: priceData.change.graph.points,
                },
              ]"
            />
          </div>
        </div>
        <div v-if="priceData.volume" class="flex flex-row items-center">
          <div class="text-xs text-gray-500">{{ t(":highest_volume") }}</div>

          <div class="flex h-6 w-6 shrink-0 items-center justify-center">
            <core-currency-img
              :currency="priceData.volume.highestVolumeCurrency"
            />
          </div>
        </div>
      </div>
    </template>
  </div>
  <div
    v-else-if="item.info.tradeTag || item.info.unique"
    class="pb-2 text-center text-sm text-gray-400"
  >
    {{ t(loading() ? "market.loading" : "market.no_quote") }}
  </div>
  <div
    v-else-if="!item.info.craftable"
    class="flex items-center pb-4"
    style="min-height: 3rem"
  >
    <item-quick-price
      class="flex-1 justify-center text-base"
      currency-text
      :item-img="item.info.icon"
      :item-base="item.info"
    />
  </div>
</template>

<script lang="ts">
import { defineComponent, PropType, computed, watch } from "vue";
import { useI18nNs } from "@/web/i18n";
import {
  CurrencyValue,
  displayRounding,
  usePoeninja,
} from "@/web/background/Prices";
import { isValuableBasetype, getDetailsId } from "./getDetailsId";
import ItemQuickPrice from "@/web/ui/ItemQuickPrice.vue";
import VueApexcharts from "vue3-apexcharts";
import { ParsedItem } from "@/parser";
import { artificialSlowdown } from "../trade/artificial-slowdown";
import { ItemFilters } from "../filters/interfaces";
import { AppConfig } from "@/web/Config";
import { PriceCheckWidget } from "@/web/overlay/interfaces";
import UiItemImg from "@/web/ui/UiItemImg.vue";
import CoreCurrencyImg from "@/web/ui/CoreCurrencyImg.vue";

const slowdown = artificialSlowdown(800);

export default defineComponent({
  components: {
    ItemQuickPrice,
    VueApexcharts,
    UiItemImg,
    CoreCurrencyImg,
  },
  props: {
    item: {
      type: Object as PropType<ParsedItem>,
      required: true,
    },
    filters: {
      type: Object as PropType<ItemFilters>,
      required: true,
    },
  },
  setup(props) {
    const { t } = useI18nNs("trade_result");
    const {
      findPriceByQuery,
      autoCurrency,
      initialLoading: loading,
    } = usePoeninja();

    const volumeSetting = computed(
      () => AppConfig<PriceCheckWidget>("price-check")!.currencyVolume,
    );

    watch(
      () => props.item,
      (item) => {
        slowdown.reset(item);
      },
      { immediate: true },
    );

    const priceData = computed(() => {
      const detailsId = getDetailsId(props.item);
      const entry = detailsId && findPriceByQuery(detailsId);
      if (!entry) return;
      const price = autoCurrency(
        entry.primaryValue,
        props.item.info.refName === "Divine Orb",
      );

      const data: {
        price: CurrencyValue;
        change?: {
          graph: { points: number[]; drawMin: number; drawMax: number };
          forecast: string;
          text: string;
        } | null;
        url: string;
        volume?: {
          currency: string;
          primaryVolumePerHour: string;
          itemsPerHour: string;
          highestVolumeCurrency: string;
        };
      } = {
        price,
        change: entry.sparkline?.data
          ? deltaFromGraph(entry.sparkline.data, entry.sparkline.totalChange)
          : undefined,
        url: entry.url,
      };

      if ("volumePrimaryValue" in entry && entry.volumePrimaryValue > 0) {
        const perHour = autoCurrency(entry.volumePrimaryValue);

        const itemsPerHour = entry.volumePrimaryValue / entry.primaryValue;
        data.volume = {
          currency: perHour!.currency,
          primaryVolumePerHour: displayRounding(perHour!.min),
          itemsPerHour: displayRounding(itemsPerHour!, false, true),
          highestVolumeCurrency: entry.maxVolumeCurrency,
        };
      }

      return data;
    });

    return {
      t,
      loading: () => loading(getDetailsId(props.item)),
      priceData,
      openNinja() {
        window.open(priceData.value!.url);
      },
      isValuableBasetype: computed(() => {
        return isValuableBasetype(props.item);
      }),
      slowdown,
      volumeSetting,
    };
  },
});

function deltaFromGraph(graphPoints: Array<number | null>, total: number) {
  const points = graphPoints.filter((p) => p != null) as number[];
  if (points.length < 2) return null;

  if (!Number.isFinite(total)) return null;
  const forecast = total > 0 ? "up" : total < 0 ? "down" : "const";
  const padding = (Math.max(...points) - Math.min(...points)) / 5 || 1;
  return {
    graph: {
      points,
      drawMin: Math.min(...points) - padding,
      drawMax: Math.max(...points) + padding,
    },
    forecast,
    text: `${Math.round(Math.abs(total) * 10) / 10}\u2009%`,
  };
}
</script>

<style lang="postcss" module>
.trend-btn {
  display: flex;
  align-items: center;
  @apply gap-x-2;
  cursor: pointer;
  @apply rounded;
  @apply -my-0.5 py-0.5;
  @apply px-1;

  &:hover {
    @apply bg-gray-700;
  }
}
</style>
