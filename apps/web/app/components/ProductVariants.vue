<script setup lang="ts">
import type { ProductVariant } from "~/types/product"
import { inStock } from "~/utils/product"

// The variant picker of a product page: the variant drives price, stock and the cart.
defineProps<{ variants: ProductVariant[] }>()
const selected = defineModel<string | null>({ required: true })

const variantLabel = (variant: ProductVariant) =>
  variant.finition ?? variant.munition ?? variant.couleur ?? variant.skuVariant
</script>

<template>
  <fieldset class="variants">
    <legend class="variants__legend">Variante</legend>
    <div class="variants__opts">
      <button
        v-for="variant in variants"
        :key="variant.id"
        type="button"
        class="variants__opt"
        :class="{ 'is-selected': variant.id === selected, 'is-out': !inStock(variant.stockQty) }"
        :aria-pressed="variant.id === selected"
        @click="selected = variant.id"
      >
        {{ variantLabel(variant) }}
      </button>
    </div>
  </fieldset>
</template>

<style scoped>
.variants {
  border: none;
  margin: 0 0 1.25rem;
  padding: 0;
}
.variants__legend {
  font-size: var(--fs-xs);
  letter-spacing: var(--ls-eyebrow);
  text-transform: uppercase;
  color: var(--brass);
  margin-bottom: 0.6rem;
  padding: 0;
}
.variants__opts {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
}
.variants__opt {
  padding: 0.55rem 1rem;
  font-size: var(--fs-base);
  color: var(--paper);
  background: var(--ink-soft);
  border: 1px solid var(--ink-line);
  border-radius: var(--radius);
  cursor: pointer;
  transition:
    border-color 0.3s var(--ease),
    color 0.3s var(--ease);
}
.variants__opt:hover {
  border-color: var(--brass);
}
.variants__opt.is-selected {
  border-color: var(--brass);
  color: var(--brass);
}
.variants__opt.is-out {
  opacity: 0.5;
}
</style>
