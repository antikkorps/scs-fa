<script setup lang="ts">
import type { ProductCardItem } from "~/types/product"
import { availabilityState, isPurchasable } from "~/utils/availability"
import { artworkImage, CARD_GEOMETRY, formatEuros, IMAGE_SIZES } from "~/utils/format"
import { isRegulated, legalCategoryLabel } from "~/utils/product"

const props = defineProps<{
  product: ProductCardItem
  /** LCP optimisation: eager-load the first cards above the fold. */
  priority?: boolean
}>()

const img = computed(() =>
  artworkImage(props.product.featuredImageUrl, props.product.slug, CARD_GEOMETRY.width, CARD_GEOMETRY.height),
)
// "Vendu" for a one-off that is gone, "Rupture" for a product that will
// restock — the card must not promise a return that can never happen.
const state = computed(() => availabilityState(props.product))
const available = computed(() => isPurchasable(state.value))
const regulated = computed(() => isRegulated(props.product.legalCategory))
</script>

<template>
  <article class="card" :class="{ 'is-out': !available }">
    <NuxtLink :to="`/boutique/${product.slug}`" class="card__link">
      <div class="card__media">
        <ResponsiveImage
          :image="img"
          :sizes="IMAGE_SIZES.card"
          :alt="product.name"
          :width="CARD_GEOMETRY.width"
          :height="CARD_GEOMETRY.height"
          :loading="priority ? 'eager' : 'lazy'"
          :fetchpriority="priority ? 'high' : 'auto'"
        />
        <span class="card__badge badge badge-over-photo" :class="regulated ? 'badge-legal' : 'badge-free'">
          {{ legalCategoryLabel(product.legalCategory) }}
        </span>
        <AvailabilityBadge v-if="!available" :state="state" size="sm" class="card__badge card__badge--stock" />
      </div>

      <div class="card__body">
        <p v-if="product.category.name" class="eyebrow">{{ product.category.name }}</p>
        <h3 class="card__title">{{ product.name }}</h3>
        <p v-if="product.requiresLegalVerification" class="card__legalnote">Contrôle légal requis</p>
        <p class="card__price">
          {{ formatEuros(product.priceTtc) }} <span class="card__vat">TTC</span>
        </p>
      </div>
    </NuxtLink>
  </article>
</template>

<style scoped>
.card__link {
  display: block;
}
.card__media {
  position: relative;
  aspect-ratio: 4 / 5;
  overflow: hidden;
  border-radius: var(--radius);
  background: var(--ink-soft);
  border: 1px solid var(--ink-line);
}
.card__media :deep(img) {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition:
    transform 0.9s var(--ease),
    filter 0.6s var(--ease);
}
.card:hover .card__media :deep(img) {
  transform: scale(1.045);
}
.is-out .card__media :deep(img) {
  filter: grayscale(0.5) brightness(0.78);
}
.card__badge {
  position: absolute;
  top: 0.85rem;
  left: 0.85rem;
}
.card__badge--stock {
  top: auto;
  bottom: 0.85rem;
  left: 0.85rem;
}
.badge-legal {
  color: var(--brass);
  border-color: rgba(200, 163, 91, 0.4);
}
.badge-free {
  color: var(--paper-dim);
}
.card__body {
  padding: 1.1rem 0.15rem 0;
}
.card__title {
  font-size: var(--fs-lg);
  margin: 0.5rem 0 0.35rem;
  transition: color 0.3s var(--ease);
}
.card:hover .card__title {
  color: var(--brass);
}
.card__legalnote {
  /* A statement, not a label: it sits under an uppercase eyebrow and next to
     an uppercase badge, and a third run of capitals in the same card is what
     the audit called tiring. Sentence case keeps it readable. */
  font-size: var(--fs-sm);
  letter-spacing: var(--ls-normal);
  color: var(--paper-faint);
  margin: 0 0 0.6rem;
}
.card__price {
  font-size: var(--fs-md);
  color: var(--paper);
  margin: 0;
}
.card__vat {
  color: var(--paper-faint);
  font-size: var(--fs-sm);
  letter-spacing: var(--ls-wide);
}
</style>
