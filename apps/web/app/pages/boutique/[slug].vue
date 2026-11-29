<script setup lang="ts">
import type { ProductDetail } from "~/types/product"
import { availabilityLongLabel, availabilityState, isPurchasable } from "~/utils/availability"
import { formatEuros } from "~/utils/format"
import { galleryPhotos } from "~/utils/gallery"
import { legalCategoryLabel, stockLabel } from "~/utils/product"
import { regulationSummary } from "~/utils/regulation-summary"

const route = useRoute()
const slug = route.params.slug as string

const { data, error } = await useApiFetch<ProductDetail>(`/products/slug/${slug}`, {
  key: `product-${slug}`,
})

if (error.value || !data.value) {
  throw missingPageError(error.value, "Article introuvable")
}

// Story 12.16j: the shop's booking page, for the « Parlons-en » invite.
const identity = await loadShopIdentity()
const product = computed(() => data.value as ProductDetail)
const buyBox = ref<HTMLElement | null>(null)
const photos = computed(() => galleryPhotos(product.value))
const legal = computed(() => product.value.legalCategory)
const minAge = computed(() => product.value.ageMinRequired ?? legal.value?.minAge ?? null)
// Collection weapons carry a historical dossier; ordinary products don't.
const ancient = computed(() => product.value.ancientWeapon)

// Variants drive price/stock and the cart (the cart adds by variantId).
const variants = computed(() => product.value.variants ?? [])
const selectedVariantId = ref<string | null>(variants.value[0]?.id ?? null)
const selectedVariant = computed(
  () => variants.value.find((variant) => variant.id === selectedVariantId.value) ?? variants.value[0] ?? null,
)
const hasChoice = computed(() => variants.value.length > 1)
// Story 12.16j: the product in the booking's note, the chosen variant when there is a choice.
const bookingNote = computed(
  () => `Fiche : ${product.value.name} (${hasChoice.value ? selectedVariant.value?.skuVariant : product.value.sku})`,
)
const displayPriceTtc = computed(() => selectedVariant.value?.priceTtc ?? product.value.priceTtc)
// In stock AND not held by another shopper: a unique piece sitting in someone
// else's cart is momentarily unbuyable, and saying so up front is the whole
// point of the hold (story 11.2).
const heldByOther = computed(() => selectedVariant.value?.heldByOther === true)

// Sold vs out of stock (story 11.3). A sold one-off stays online — it keeps its
// editorial and SEO value and shows the house is active — but it is no longer
// purchasable and is marked SoldOut rather than OutOfStock.
const state = computed(() =>
  availabilityState({
    stockQty: selectedVariant.value?.stockQty ?? product.value.stockQty,
    isUnique: product.value.ancientWeapon?.isUnique ?? false,
  }),
)
const isSold = computed(() => state.value === "sold")
const available = computed(() => isPurchasable(state.value) && !heldByOther.value)

const { isAuthenticated } = useAuth()
const { salesOpen } = useLaunch()
const cart = useCart()
// Story 12.8c: an approved pro asks for a quote on the armurerie instead of
// buying; a collection piece stays an ordinary purchase, for them too.
const proAccess = useProAccess()
onMounted(() => proAccess.load())
const asksForQuote = computed(() => proAccess.isApprovedPro.value && !ancient.value)
// Story 12.16p: the rules in one line under the purchase, the detail below.
const rulesSummary = computed(() =>
  regulationSummary({
    category: legal.value?.category ?? null,
    minAge: minAge.value,
    asksDocuments: (legal.value?.requiredDocTypes.length ?? 0) > 0 && !asksForQuote.value,
  }),
)
// One source for what the purchase slot shows: closed before the opening, a quote
// for an approved pro, the cart otherwise. Only there, an unavailable article
// offers the stock alert below.
const purchaseMode = computed(() => {
  if (!salesOpen.value) return "closed"
  if (asksForQuote.value && selectedVariant.value) return "quote"
  return "buy"
})
const offersAlert = computed(() => purchaseMode.value === "buy" && !available.value)
const adding = ref(false)
const added = ref(false)
const addError = ref("")
const buyLabel = computed(() => {
  if (adding.value) return "Ajout…"
  if (available.value) return "Ajouter au panier"
  if (heldByOther.value) return "Momentanément réservée"
  return availabilityLongLabel(state.value)
})

// Without an account, the chosen variant waits in the way back and is added on return (I3).
const cartIntent = useCartIntent("ajouter", async (variantId) => {
  const variant = variants.value.find((candidate) => candidate.id === variantId)
  if (!variant || !inStock(variant.stockQty)) {
    addError.value = "Cet article n'est plus disponible dans la variante choisie."
    return
  }
  selectedVariantId.value = variant.id
  await addToCart()
})

async function addToCart() {
  if (!selectedVariant.value) return
  if (!isAuthenticated.value) {
    await navigateTo(cartIntent.loginPath(selectedVariant.value.id))
    return
  }
  adding.value = true
  addError.value = ""
  try {
    await cart.addVariant(selectedVariant.value.id, 1)
    added.value = true
  } catch (err) {
    addError.value =
      authErrorStatus(err) === 400 ? "Stock insuffisant pour cette quantité." : "Impossible d'ajouter au panier."
  } finally {
    adding.value = false
  }
}

// Boutique › category › product: the category is the page a visitor (and a
// crawler) climbs back to.
const { categoryPath } = useShopMenu()
const crumbs = computed(() => [
  { name: "Boutique", to: "/boutique" },
  ...(product.value.category.slug && product.value.category.name
    ? [{ name: product.value.category.name, to: categoryPath(product.value.category.slug) }]
    : []),
  { name: product.value.name },
])

// Meta tags and the Product structured data.
useProductSeo(product, slug)
</script>

<template>
  <article class="detail">
    <div class="container">
      <AppBreadcrumbs class="detail__crumbs" :items="crumbs" />

      <!-- Story 12.16p: the product on one screen. The title and the purchase come
           first in reading order (keyboard, screen readers); the grid shows the
           photos on the left. -->
      <div class="detail__grid">
        <div ref="buyBox" class="detail__info">
          <p v-if="product.category.name" class="eyebrow">{{ product.category.name }}</p>
          <h1 class="detail__title">{{ product.name }}</h1>

          <div class="detail__tags">
            <span class="badge" :class="legal && legal.category !== 'none' ? 'badge-legal' : 'badge-free'">
              {{ legalCategoryLabel(legal?.category ?? null) }}
            </span>
            <AvailabilityBadge :state="state" :label="state === 'available' ? stockLabel(product.stockQty) : undefined" />
          </div>

          <p class="detail__price">{{ formatEuros(displayPriceTtc) }} <span>TTC</span></p>

          <p v-if="isSold" class="detail__avail-note">
            Cette pièce a trouvé preneur. Elle reste présentée ici pour mémoire.
          </p>

          <ProductVariants v-if="hasChoice" v-model="selectedVariantId" :variants="variants" />

          <!-- Story 12.10: before the opening, neither a purchase nor a quote. -->
          <SalesClosedNotice
            v-if="purchaseMode === 'closed'"
            class="detail__cta"
            :segments="[ancient ? 'collection' : 'armurerie']"
          />
          <div v-else-if="purchaseMode === 'quote' && selectedVariant" class="detail__cta">
            <ProQuoteButton :variant-id="selectedVariant.id" />
          </div>
          <div v-else class="detail__cta">
            <button type="button" class="btn btn-primary buy" :disabled="!available || adding" @click="addToCart">
              {{ buyLabel }}
            </button>
            <p v-if="heldByOther" class="detail__held">
              Un autre client a cette pièce dans son panier. Elle redeviendra disponible s'il ne finalise pas.
            </p>
            <p v-if="added" class="detail__added" role="status">
              Ajouté au panier. <NuxtLink to="/panier">Voir le panier</NuxtLink>
            </p>
            <p v-if="addError" class="detail__error" role="alert">{{ addError }}</p>
            <a v-if="offersAlert" href="#alerte" class="detail__notify">Être prévenu des arrivées</a>
          </div>

          <a v-if="rulesSummary" href="#reglementation" class="detail__rules">
            {{ rulesSummary }} <span aria-hidden="true">↓</span>
          </a>
        </div>

        <ProductGallery class="detail__gallery" :photos="photos" />
      </div>

      <!-- Below the screen: plain sections, no tabs, all of it in the page for search engines. -->
      <div class="detail__more">
        <ProductDescription :description="product.description" :long-description="product.longDescription" />
        <ProductRegulation
          v-if="legal"
          :legal="legal"
          :min-age="minAge"
          :pro="asksForQuote"
          :accessory-notes="product.hasAccessoryRestrictions ? product.accessoryRestrictionNotes : null"
        />
        <ProductHistory v-if="ancient" :ancient="ancient" />

        <!-- Story 11.4: an unavailable piece is the moment a visitor most wants to
             be told about the next one. Pre-ticks the universe this product
             belongs to, never the whole set. -->
        <div v-if="offersAlert" id="alerte" class="detail__alert">
          <NewsletterSignup
            class="detail__news"
            :default-segments="[ancient ? 'collection' : 'armurerie']"
            source="/boutique"
            title="Se tenir informé des arrivées"
            :description="
              isSold
                ? 'Cette pièce est vendue. Prévenez-moi lorsqu\'une pièce comparable rejoint le catalogue.'
                : 'Prévenez-moi du retour de cet article et des prochaines arrivées.'
            "
          />
        </div>

        <div v-if="product.tags.length > 0" class="detail__taglinks">
          <ProductTagLinks :tags="product.tags" />
        </div>
      </div>

      <!-- Story 11.8 : accessoires suggérés. La liste arrive vide tant que le
           bloc n'est pas activé, et le composant ne rend alors rien. -->
      <ProductCrossSell :items="product.crossSells ?? []" :weapon-name="product.name" />

      <BookingInvite
        :url="identity.bookingUrl"
        :note="bookingNote"
        :watched="buyBox"
      />
    </div>
  </article>
</template>

<style scoped>
.detail {
  padding-top: 1rem;
}
.detail .detail__crumbs {
  margin-bottom: 1rem;
}
.detail__grid {
  display: grid;
  gap: 1.25rem;
  grid-template-areas: "gallery" "info";
  align-items: start;
}
.detail__info {
  grid-area: info;
}
.detail__gallery {
  grid-area: gallery;
}
.detail__title {
  font-size: var(--fs-xl);
  margin: 0.4rem 0 0.75rem;
}
.detail__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
  margin-bottom: 1rem;
}
.badge-legal {
  color: var(--brass);
  border-color: rgba(200, 163, 91, 0.4);
}
.badge-free {
  color: var(--paper-dim);
}
.detail__price {
  /* An amount, an edition number or a transfer reference is read, compared
     and copied out: Inter, with lining tabular figures. The display face
     serves oldstyle figures, which are unusable here. */
  font-family: var(--font-body);
  font-variant-numeric: var(--nums);
  font-size: var(--fs-xl);
  margin: 0 0 1rem;
}
.detail__price span {
  font-family: var(--font-body);
  font-size: var(--fs-sm);
  color: var(--paper-faint);
  letter-spacing: var(--ls-wide);
}
.detail__avail-note,
.detail__held {
  color: var(--paper-dim);
  font-size: var(--fs-sm);
  margin: 0 0 1rem;
}
.detail__held {
  margin: 0.6rem 0 0;
}
.detail__cta {
  margin-top: 1.25rem;
}
.buy {
  width: 100%;
  justify-content: center;
}
.buy:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.detail__added,
.detail__error {
  margin: 0.85rem 0 0;
  font-size: var(--fs-sm);
}
.detail__added,
.detail__added a {
  color: var(--brass);
}
.detail__added a {
  text-decoration: underline;
}
.detail__error {
  color: var(--danger);
}
.detail__notify,
.detail__rules {
  display: inline-block;
  margin-top: 0.85rem;
  font-size: var(--fs-sm);
  text-underline-offset: 3px;
}
.detail__notify {
  color: var(--brass);
  text-decoration: underline;
}
.detail__rules {
  color: var(--paper-dim);
  text-decoration: underline;
  text-decoration-color: var(--ink-line);
}
.detail__rules:hover {
  color: var(--brass);
}
.detail__more {
  display: grid;
  gap: clamp(2rem, 5vw, 3rem);
  margin-top: clamp(2.5rem, 6vw, 4rem);
}
.detail__alert {
  scroll-margin-top: calc(var(--header-h) + 1rem);
}

/* Phones: the breadcrumbs keep to one line, the product's own name is cut short. */
@media (max-width: 979px) {
  .detail .detail__crumbs :deep(.crumbs__list) {
    flex-wrap: nowrap;
    overflow: hidden;
  }
  .detail .detail__crumbs :deep(.crumbs__item) {
    flex-shrink: 0;
    white-space: nowrap;
  }
  .detail .detail__crumbs :deep(.crumbs__item:last-child) {
    flex-shrink: 1;
  }
  .detail .detail__crumbs :deep(.crumbs__current) {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}

/* The same breakpoint as the header's (story 12.16p). */
@media (min-width: 980px) {
  .detail__grid {
    grid-template-columns: minmax(0, 55fr) minmax(0, 45fr);
    grid-template-areas: "gallery info";
    gap: 3rem;
  }
  .buy {
    width: auto;
  }
}
</style>
