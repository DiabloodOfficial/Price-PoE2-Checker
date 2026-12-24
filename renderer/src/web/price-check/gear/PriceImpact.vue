<template>
  <details v-if="choices.length && base.length" class="mt-1 text-xs">
    <summary class="cursor-pointer text-blue-300">
      {{ t("gear.impact") }}
    </summary>
    <select
      v-model="index"
      class="my-1 w-full rounded bg-gray-700 p-1"
      :aria-label="t('gear.impact')"
    >
      <option v-for="(s, i) in choices" :key="i" :value="i">
        {{ label(s) }}
      </option>
    </select>
    <button
      class="btn"
      :title="busy ? t('market.wait') : ''"
      :disabled="running || busy"
      @click="measure"
    >
      {{ t(running ? "gear.measuring" : "gear.measure") }}
    </button>
    <p v-if="error" class="text-orange-400">{{ error }}</p>
    <template v-else-if="completed && measured === index">
      <p v-for="row in comparisons" :key="row.currency" class="text-yellow-400">
        {{
          t("gear.effect", [
            row.with + " " + row.currency,
            row.without + " " + row.currency,
          ])
        }}
        ({{ row.delta > 0 ? "+" : "" }}{{ row.delta }}%)
      </p>
      <p v-if="!comparisons.length" class="text-yellow-400">
        {{ t("gear.sellers") }}
      </p>
    </template>
    <p class="mt-1 text-gray-400">{{ t("gear.sample") }}</p>
  </details>
</template>
<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { tradeBusy } from "../trade/common";
import { useTradeApi } from "../trade/trade-api";
import { analyzeListings, compareMedians } from "../trade/market";
import type { PricingResult } from "../trade/pathofexile-trade";
import type { ParsedItem } from "@/parser";
import type { ItemFilters, StatFilter } from "../filters/interfaces";
import { isComparable } from "../filters/smart-search";
const props = defineProps<{
  stats: StatFilter[];
  filters: ItemFilters;
  item: ParsedItem;
  results: PricingResult[];
}>();
const { t } = useI18n();
const choices = computed(() => {
  const selected = props.stats.filter((s) => !s.disabled && isComparable(s));
  return selected.length >= 2 ? selected : [];
});
const index = ref(0);
const measured = ref(-1);
const running = ref(false);
const { completed, search, error } = useTradeApi();
const busy = computed(tradeBusy);
const base = analyzeListings(props.results, []).filter((g) => g.summary?.range);
const comparisons = computed(() =>
  compareMedians(base, analyzeListings(completed.value?.results ?? [], [])),
);
function label(s: StatFilter) {
  return s.tradeId[0].startsWith("item.")
    ? t(s.tradeId[0], [s.roll?.value])
    : /#.*#/.test(s.text)
      ? s.text + " · " + t("gear.average", [s.roll?.value])
      : s.text.replace(/#/g, String(s.roll?.value));
}
async function measure() {
  if (running.value || busy.value) return;
  const omit = choices.value[index.value];
  if (!omit) return;
  measured.value = index.value;
  running.value = true;
  try {
    await search(
      props.filters,
      props.stats.filter((s) => s !== omit),
      props.item,
    );
  } finally {
    running.value = false;
  }
}
</script>
