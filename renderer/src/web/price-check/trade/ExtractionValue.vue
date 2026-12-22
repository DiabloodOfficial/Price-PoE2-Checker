<template>
  <div
    v-if="extractionProfits"
    class="mt-2 flex items-center gap-1 rounded border-2 p-2"
    :class="{
      'border border-red-500': extractionProfits,
      'border-dashed border-gray-600': !extractionProfits,
    }"
  >
    <div class="text-2xl">Σ</div>
    <item-quick-price
      :price="augmentPrice"
      :item-img="'/images/augments/rune.png'"
      :currency-text="false"
      :show-arrow="false"
    />
    <i class="fa-solid fa-minus mr-2" />
    <item-quick-price
      :price="extractionOrb"
      :item-img="'/images/extractor.png'"
      :currency-text="false"
      :show-arrow="false"
    />
    <i class="fa-solid fa-equals mr-2" />
    <item-quick-price
      :price="profitValue"
      :currency-text="false"
      :show-img="false"
      :show-arrow="false"
    />
  </div>
</template>
<script lang="ts">
import { ParsedItem } from "@/parser";
import { computed, defineComponent, PropType } from "vue";
import { PricingResult } from "./pathofexile-trade";
import { useI18nNs } from "@/web/i18n";
import { getCurrencyDetailsId } from "../trends/getDetailsId";
import { usePoeninja } from "@/web/background/Prices";
import ItemQuickPrice from "@/web/ui/ItemQuickPrice.vue";

export default defineComponent({
  components: {
    ItemQuickPrice,
  },
  props: {
    item: {
      type: Object as PropType<ParsedItem>,
      required: true,
    },
    league: { type: String, required: true },
    firstResult: {
      type: Object as PropType<PricingResult>,
      required: false,
    },
  },
  setup(props) {
    const {
      findPriceByQuery,
      autoCurrency,
      comparePrice,
      subtractPrice,
      quote,
    } = usePoeninja();

    const extractionOrb = computed(() => {
      const price = findPriceByQuery({
        ns: "ITEM",
        name: "Orb of Extraction",
      });

      return price ? autoCurrency(price.primaryValue) : undefined;
    });

    const augmentPrice = computed(() => {
      if (!props.item.augmentSockets) return autoCurrency(0);

      let sum = 0;
      for (const augment of props.item.augmentSockets.augments) {
        if (!augment || !augment.existing) continue;
        const price = findPriceByQuery({ ns: "ITEM", name: augment.refName });
        if (!price) return;
        sum += price.primaryValue;
      }
      return autoCurrency(sum);
    });

    const profitValue = computed(() => {
      if (augmentPrice.value && extractionOrb.value)
        return subtractPrice(augmentPrice.value, extractionOrb.value);
    });

    const firstResultValue = computed(() => {
      const row = props.firstResult;
      if (row)
        return quote(
          getCurrencyDetailsId(row.currencyTag ?? row.priceCurrency),
          row.priceAmount,
          props.league,
        );
    });

    const { t } = useI18nNs("trade_result");
    return {
      t,
      extractionOrb,
      augmentPrice,
      profitValue,
      extractionProfits: computed(() => {
        if (!firstResultValue.value || !profitValue.value) return false;
        return comparePrice(firstResultValue.value, "<", profitValue.value);
      }),
    };
  },
});
</script>
