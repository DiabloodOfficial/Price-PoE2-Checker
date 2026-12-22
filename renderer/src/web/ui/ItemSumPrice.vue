<template>
  <div class="overflow-hidden whitespace-nowrap">
    <span :class="{ [$style.golden]: isValuable, 'px-1': minText === '?' }">{{
      minText
    }}</span>
    <span v-if="isRange" class="font-sans text-gray-600"> ~ </span>
    <span v-if="isRange" :class="{ [$style.golden]: isValuable }">{{
      maxText
    }}</span>
    <span
      v-if="currency && !currencyText"
      class="font-sans"
      :class="{ [$style.golden]: isValuable }"
    >
      ×</span
    >
    <span v-else-if="currency" :class="{ [$style.golden]: isValuable }"
      >&nbsp;{{ currency }}</span
    >
  </div>
  <div
    class="flex h-8 w-8 shrink-0 items-center justify-center"
    v-if="currency && !currencyText"
  >
    <img
      v-if="currency === 'div'"
      src="/images/divine.png"
      class="max-h-full max-w-full"
    />
    <img
      v-else-if="currency === 'chaos'"
      src="/images/chaos.png"
      class="max-h-full max-w-full"
    />
    <!-- <img
        v-else-if="currency === 'annul'"
        src="/images/annul.png"
        class="max-w-full max-h-full"
      /> -->
    <img v-else src="/images/exa.png" class="max-h-full max-w-full" />
  </div>
</template>

<script lang="ts">
import { defineComponent, computed, PropType } from "vue";
import { displayRounding, usePoeninja } from "@/web/background/Prices";
import { BaseType } from "@/assets/data";

export default defineComponent({
  props: {
    currencyText: {
      type: Boolean,
      default: false,
    },
    items: {
      type: Object as PropType<Array<BaseType | null>>,
      required: true,
    },
    items2: {
      type: Object as PropType<Array<BaseType | null>>,
      default: undefined,
    },
  },
  setup(props) {
    const { findPriceByQuery, autoCurrency } = usePoeninja();
    function total(items: Array<BaseType | null>) {
      let sum = 0;
      for (const item of items) {
        if (!item) continue;
        const price = findPriceByQuery({ ns: "ITEM", name: item.refName });
        if (!price) return;
        sum += price.primaryValue;
      }
      return sum;
    }
    const value = computed(() => {
      const low = total(props.items);
      const high = props.items2 ? total(props.items2) : low;
      if (low === undefined || high === undefined) return;
      return autoCurrency([Math.min(low, high), Math.max(low, high)]);
    });
    const minText = computed(() =>
      value.value ? displayRounding(value.value.min, false, true) : "?",
    );
    const maxText = computed(() =>
      value.value ? displayRounding(value.value.max, false, true) : "?",
    );
    return {
      currency: computed(() => value.value?.currency),
      minText,
      maxText,
      isRange: computed(() => minText.value !== maxText.value),
      isValuable: computed(() => value.value?.currency === "div"),
    };
  },
});
</script>

<style module>
.golden {
  color: #e4c29a;
}
</style>
