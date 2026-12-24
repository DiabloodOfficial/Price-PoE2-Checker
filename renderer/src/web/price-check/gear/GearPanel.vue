<template>
  <section v-if="slot" class="gear shrink-0">
    <div class="bar">
      <button @click="save" :title="widget.gearKey || t('gear.save')">
        <i class="fas fa-thumbtack" />
        {{ t(pinned ? "gear.pinned" : saved ? "gear.replace" : "gear.save") }}
      </button>
      <button :class="{ active: tab === 'compare' }" @click="toggle('compare')">
        {{ t("gear.compare") }}<span v-if="saved"> · {{ changes.length }}</span>
      </button>
      <button :class="{ active: tab === 'mods' }" @click="toggle('mods')">
        {{ t("gear.mods") }}
      </button>
      <button
        v-if="options.length"
        :class="{ active: tab === 'upgrade' }"
        @click="toggle('upgrade')"
      >
        {{ t("gear.upgrade") }}
      </button>
    </div>
    <div v-if="tab" class="body">
      <template v-if="tab === 'compare'">
        <div v-if="!saved">
          {{ t("gear.help", [widget.gearKey || t("gear.save")]) }}
        </div>
        <template v-else>
          <div class="flex items-center justify-between gap-2">
            <b class="truncate" :title="saved.name">{{ saved.name }}</b><button
              @click="clear"
              class="text-blue-300"
            >
              {{ t("gear.clear") }}
            </button>
          </div>
          <div v-if="!changes.length" class="muted">{{ t("gear.same") }}</div>
          <table v-else>
            <thead>
              <tr>
                <th>{{ t("gear.stat") }}</th>
                <th>{{ t("gear.was") }}</th>
                <th>{{ t("gear.now") }}</th>
                <th>Δ</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in changes" :key="row.id">
                <td>
                  <span v-if="row.id.startsWith('r:')" class="rune"
                    >{{ t("gear.rune") }} · </span
                  >{{
                    (row.label.includes("#")
                      ? t("gear.average", [row.label])
                      : row.label) ||
                    t("item." + row.id, [""]).replace(/[:% ]+$/, "")
                  }}
                </td>
                <td>{{ row.before ?? "—" }}</td>
                <td>{{ row.after ?? "—" }}</td>
                <td
                  :class="row.score > 0 ? 'plus' : row.score < 0 ? 'minus' : ''"
                >
                  {{ row.delta > 0 ? "+" : "" }}{{ row.delta }}
                </td>
              </tr>
            </tbody>
          </table>
          <div class="muted">{{ t("gear.numeric") }}</div>
        </template>
      </template>
      <template v-if="tab === 'mods'">
        <div v-if="analysis.slots" class="gold">
          {{ t("gear.slots", [analysis.slots.prefix, analysis.slots.suffix]) }}
        </div>
        <div v-else-if="analysis.canCraft" class="muted">
          {{ t("gear.uncertain") }}
        </div>
        <div
          v-if="
            analysis.slots && (analysis.slots.prefix || analysis.slots.suffix)
          "
          class="muted"
        >
          {{ t("gear.craft") }}
        </div>
        <div v-for="key in analysis.combos" :key="key" class="gold">
          ◆ {{ t("gear." + key) }}
        </div>
        <div v-if="!analysis.details.length" class="muted">
          {{ t("gear.empty") }}
        </div>
        <template v-for="rune in [false, true]" :key="String(rune)">
          <template v-if="analysis.details.some((d) => d.rune === rune)">
            <div class="muted flex justify-between">
              <span>{{ t(rune ? "gear.runes" : "gear.base") }}</span><span>{{
                t("gear.max")
              }}</span>
            </div>
            <div
              v-for="(d, i) in analysis.details.filter((d) => d.rune === rune)"
              :key="i"
              class="mod"
            >
              <span :class="d.tier === 1 ? 'gold' : 'muted'">{{
                d.tier ? "T" + d.tier : "·"
              }}</span>
              <span
                >{{ d.text
                }}<template v-if="d.average != null">
                  · {{ t("gear.average", [d.average]) }}</template
                >
                <small v-if="d.range" class="muted"
                  >({{ d.range.join("–") }})</small
                ></span
              >
              <span :class="d.pct && d.pct >= 95 ? 'gold' : ''">{{
                d.pct == null ? "—" : d.pct + "%"
              }}</span>
            </div>
          </template>
        </template>
        <p v-if="item.unknownModifiers.length" class="gold">
          {{ t("market.unknown", [item.unknownModifiers.length]) }}
        </p>
      </template>
      <template v-if="tab === 'upgrade'">
        <label>{{ t("gear.improve") }}</label>
        <select v-model="index" class="w-full" :aria-label="t('gear.improve')">
          <option v-for="(s, i) in options" :key="i" :value="i">
            {{ label(s) }}
          </option>
        </select>
        <label v-if="other.length" class="my-1 flex gap-2"
          ><input type="checkbox" v-model="retain" />{{
            t("gear.retain", [other.length])
          }}</label
        >
        <div class="mt-2 flex items-center gap-2">
          <label>{{ t("gear.budget") }}</label>
          <input
            v-model="budget"
            :aria-label="t('gear.budget')"
            class="w-16"
            inputmode="decimal"
            maxlength="10"
          />
          <select v-model="currency" aria-label="Currency">
            <option value="exalted">ex</option>
            <option value="divine">div</option>
            <option value="chaos">chaos</option>
          </select>
          <trade-links
            v-if="request"
            :get-link="tradeLink"
            text="gear.search"
          />
        </div>
        <p class="muted">{{ t(request ? "gear.bound" : "gear.invalid") }}</p>
      </template>
    </div>
  </section>
</template>
<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import type { ParsedItem } from "@/parser";
import { AppConfig } from "@/web/Config";
import type { PriceCheckWidget } from "@/web/overlay/widgets";
import type { ItemFilters, StatFilter } from "../filters/interfaces";
import {
  gearKey,
  compareGear,
  equipmentSnapshot,
  inspectGear,
  upgradeQuery,
  upgradeOptions,
} from "./equipment";
import { getTradeEndpoint } from "../trade/common";
import TradeLinks from "../trade/TradeLinks.vue";
const props = defineProps<{
  item: ParsedItem;
  filters: ItemFilters;
  stats: StatFilter[];
}>();
const { t } = useI18n();
const widget = computed(() => AppConfig<PriceCheckWidget>("price-check")!);
const slot = computed(() =>
  gearKey(
    props.item,
    props.filters.trade.league,
    AppConfig().realm,
    AppConfig().language,
  ),
);
const saved = computed(() =>
  slot.value ? widget.value.gear?.[slot.value] : undefined,
);
const current = computed(() => equipmentSnapshot(props.item));
const changes = computed(() =>
  saved.value ? compareGear(saved.value, current.value) : [],
);
const pinned = computed(
  () =>
    !!saved.value &&
    JSON.stringify(saved.value) === JSON.stringify(current.value),
);
const tab = ref("");
function toggle(value: string) {
  tab.value = tab.value === value ? "" : value;
}
function save() {
  if (!slot.value) return;
  widget.value.gear ??= {};
  widget.value.gear[slot.value] = current.value;
  tab.value = "compare";
}
function clear() {
  if (slot.value && widget.value.gear)
    Reflect.deleteProperty(widget.value.gear, slot.value);
}
const analysis = computed(() => inspectGear(props.item, props.stats));
const options = computed(() => upgradeOptions(props.stats));
const index = ref(0);
const budget = ref("10");
const currency = ref("exalted");
const retain = ref(true);
watch(
  () => props.item,
  () => {
    tab.value = saved.value ? "compare" : "";
  },
  { immediate: true },
);
watch(
  () => props.stats,
  () => {
    index.value = 0;
    if (tab.value === "upgrade") tab.value = "";
  },
);
const other = computed(() =>
  options.value.filter((s, i) => i !== index.value && !s.disabled),
);
function label(s: StatFilter) {
  const value = String(s.roll?.value);
  return s.tradeId[0].startsWith("item.")
    ? t(s.tradeId[0], [value])
    : /#.*#/.test(s.text)
      ? s.text + " · " + t("gear.average", [value])
      : s.text.replace(/#/g, value);
}
const request = computed(() => {
  const s = options.value[index.value];
  if (tab.value !== "upgrade" || !s || !/^\d+([.,]\d+)?$/.test(budget.value))
    return;
  return upgradeQuery(
    props.item,
    props.filters,
    s,
    retain.value ? other.value : [],
    Number(budget.value.replace(",", ".")),
    currency.value,
  );
});
function tradeLink() {
  return (
    "https://" +
    getTradeEndpoint() +
    "/trade2/search/poe2/" +
    encodeURIComponent(props.filters.trade.league) +
    "?q=" +
    encodeURIComponent(JSON.stringify(request.value))
  );
}
</script>
<style scoped>
.gear {
  margin: 0 0 0.45rem;
  border: 1px solid #455264;
  border-radius: 4px;
  background: #171e29;
  font-size: 0.86rem;
}
.bar {
  display: flex;
  align-items: stretch;
}
.bar button {
  flex: 1;
  padding: 0.28rem 0.12rem;
  white-space: nowrap;
  color: #c2d2e4;
}
.bar button:first-child {
  color: #e6c482;
}
.bar button.active,
.bar button:hover {
  color: white;
  background: #34445a;
}
.body {
  padding: 0.45rem 0.55rem;
  max-height: 26vh;
  overflow: auto;
  line-height: 1.28rem;
  border-top: 1px solid #455264;
}
.muted,
th {
  color: #a1aec1;
  font-size: 0.8rem;
}
.gold {
  color: #efd48c;
}
.plus {
  color: #8fdbab;
}
.minus {
  color: #ff9797;
}
.rune {
  color: #93c5fc;
}
table {
  width: 100%;
  font-variant-numeric: tabular-nums;
}
th,
td {
  text-align: right;
  padding-left: 0.5rem;
}
th:first-child,
td:first-child {
  text-align: left;
  padding-left: 0;
}
td {
  border-top: 1px solid #303947;
}
.mod {
  display: grid;
  grid-template-columns: 1.85rem 1fr auto;
  gap: 0.22rem;
}
select,
input:not([type="checkbox"]) {
  background: #29384b;
  color: white;
  padding: 0.16rem 0.35rem;
  border-radius: 3px;
}
</style>
