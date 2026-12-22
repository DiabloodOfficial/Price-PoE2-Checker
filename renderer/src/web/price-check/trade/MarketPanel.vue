<template>
  <section class="market mb-2 shrink-0 rounded px-2 py-1 text-sm">
    <div class="flex flex-wrap items-baseline justify-between gap-x-2">
      <span class="mr-3 text-gray-300">{{ t("market.title") }}</span>
      <div
        v-if="range && market"
        class="ml-auto flex items-center gap-1 text-base font-semibold tabular-nums text-yellow-400"
      >
        <span
          >{{ fmt(range.low)
          }}<template v-if="range.low !== range.high"
            >–{{ fmt(range.high) }}</template
          >
          {{ currency(market.currency) }}</span
        >
        <span
          v-if="market.change"
          class="text-xs"
          :class="market.change > 0 ? 'text-green-400' : 'text-red-400'"
          :title="t('market.change')"
        >
          {{ market.change > 0 ? "+" : "" }}{{ market.change }}%
        </span>
      </div>
      <button
        class="text-gray-400 hover:text-white"
        :aria-expanded="expanded"
        :aria-label="t('market.about')"
        :title="t('market.about')"
        @click="expanded = !expanded"
      >
        <i class="fas fa-circle-info" />
      </button>
    </div>
    <div v-if="range" class="flex flex-wrap gap-x-4 tabular-nums">
      <span
        >{{ t("market.median") }} <b>{{ fmt(range.median) }}</b></span
      >
      <span
        >{{ t("market.quick") }}
        <b class="text-green-400">{{ fmt(range.quick) }}</b></span
      >
    </div>
    <div v-else class="text-yellow-400">{{ reason }}</div>

    <div class="flex flex-wrap items-center gap-x-2 text-xs text-gray-400">
      <span v-if="market">
        {{
          t(market.matched ? "market.similar" : "market.filtered", [
            market.summary?.used ?? market.sample,
            market.sellers,
          ])
        }}
      </span>
      <button
        v-if="markets.length > 1"
        class="text-blue-400 hover:underline"
        :title="t('market.switch')"
        @click="index = (index + 1) % markets.length"
      >
        {{ currency(market.currency) }} <i class="fas fa-exchange-alt" />
      </button>
      <span v-else-if="market && !range">{{ currency(market.currency) }}</span>
    </div>
    <div
      v-if="market?.summary?.lowOutliers || market?.summary?.highOutliers"
      class="text-xs text-orange-400"
    >
      <i class="fas fa-exclamation-triangle" />
      {{
        t("market.outliers", [
          market.summary.lowOutliers,
          market.summary.highOutliers,
        ])
      }}
    </div>
    <div v-if="unknown" class="text-xs text-orange-400">
      {{ t("market.unknown", [unknown]) }}
    </div>
    <div
      v-if="expanded"
      class="my-1 border-t border-gray-700 pt-1 text-xs leading-snug text-gray-300"
    >
      <p>{{ t("market.method") }}</p>
      <p v-if="!normalBase" class="mt-1">
        {{ t("market.overlap") }} {{ t("market.matching") }}
      </p>
      <p class="mt-1">{{ t("market.change") }}</p>
    </div>
    <button
      v-if="!normalBase && !range && !spread && plan.relax"
      class="mt-1 block w-full text-left text-xs text-blue-400 hover:underline disabled:text-gray-500"
      :disabled="busy"
      :title="busy ? t('market.wait') : relaxText"
      @click="emit('refine', [plan.relax], true)"
    >
      <i v-if="busy" class="fas fa-spinner fa-spin" /><i
        v-else
        class="fas fa-minus-circle"
      />
      {{ relaxText }}
    </button>
    <button
      v-else-if="!normalBase && !range && plan.add.length && plan.selected < 2"
      class="mt-1 block text-xs text-blue-400 hover:underline disabled:text-gray-500"
      :disabled="busy"
      :title="busy ? t('market.wait') : t('market.smart_hint')"
      @click="emit('refine', plan.add, false)"
    >
      <i v-if="busy" class="fas fa-spinner fa-spin" /><i
        v-else
        class="fas fa-wand-magic-sparkles"
      />
      {{ t("market.smart") }}
    </button>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import type { StatFilter } from "../filters/interfaces";
import { tradeBusy } from "./common";
import { planSearch } from "../filters/smart-search";
import type { PricingResult } from "./pathofexile-trade";
import { analyzeListings, rememberPrice } from "./market";

const props = defineProps<{
  batch: { query: string; results: PricingResult[] };
  target: string[];
  normalBase?: boolean;
  stats: StatFilter[];
  unknown: number;
}>();
const emit = defineEmits<{
  (event: "refine", changes: StatFilter[], disabled: boolean): void;
}>();
const { t, locale } = useI18n();
const busy = computed(tradeBusy);
const index = ref(0);
const expanded = ref(false);
const plan = computed(() => planSearch(props.stats));
// One component per completed request. Partial pages never enter the history.
const comparable = computed(() => props.normalBase || plan.value.selected >= 2);
const markets = analyzeListings(
  props.batch.results,
  props.target,
  props.normalBase,
).map((group) => ({
  ...group,
  change: comparable.value
    ? rememberPrice(props.batch.query, props.target, group)
    : undefined,
}));
const market = computed(() => markets[index.value]);
const range = computed(() =>
  comparable.value ? market.value?.summary?.range : undefined,
);
const spread = computed(
  () =>
    (market.value?.summary?.used ?? 0) >= 5 && !market.value?.summary?.range,
);
const reason = computed(() => {
  if (!comparable.value) return t("market.filters");
  if (spread.value) return t("market.spread");
  return t("market.insufficient");
});
const relaxText = computed(() => {
  const stat = plan.value.relax;
  if (!stat) return "";
  const name = stat.tradeId[0].startsWith("item.")
    ? t(stat.tradeId[0], ["#", "#"])
    : stat.text;
  return t("market.relax", [name.replace(/#/, String(stat.roll?.value))]);
});
const formatter = computed(
  () => new Intl.NumberFormat(locale.value, { maximumSignificantDigits: 4 }),
);
function fmt(n: number) {
  return formatter.value.format(n);
}
function currency(id: string) {
  if (id === "divine") return "div";
  if (id === "exalted") return "ex";
  return id;
}
</script>

<style scoped>
.market {
  background: #161a20;
  border: 1px solid #494335;
  border-left: 2px solid #c6a463;
}
</style>
