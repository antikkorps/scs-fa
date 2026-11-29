import type { ComputedRef } from "vue"
import type { ProductDetail } from "~/types/product"
import { availabilityState } from "~/utils/availability"
import { jsonLdImages } from "~/utils/format"
import { productJsonLd } from "~/utils/structuredData"

/** The product page's meta tags and its Product structured data (SEO audit 2026-11-15). */
export function useProductSeo(product: ComputedRef<ProductDetail>, slug: string) {
  const siteUrl = useRuntimeConfig().public.siteUrl as string
  const { salesOpen } = useLaunch()
  const description = computed(() => metaDescription(product.value))

  usePageSeo({
    title: () => product.value.seo.metaTitle || product.value.name,
    socialTitle: () => `${product.value.name} — SCS Firearms`,
    description,
    path: `/boutique/${slug}`,
    image: () => product.value.featuredImageUrl,
    imageAlt: () => product.value.name,
  })

  const structured = computed(() =>
    productLd(product.value, { siteUrl, pageUrl: `${siteUrl}/boutique/${slug}`, salesOpen: salesOpen.value }),
  )
  useHead({
    script: [{ type: "application/ld+json", innerHTML: computed(() => serializeJsonLd(structured.value)) }],
  })
}

function metaDescription(product: ProductDetail): string {
  return product.seo.metaDescription || product.description || `${product.name} — SCS Firearms`
}

// What search engines are told is about the PRODUCT, not the variant the
// visitor happens to have selected: it is available if any variant is.
function productState(product: ProductDetail) {
  const stocks = product.variants.map((variant) => variant.stockQty ?? 0)
  return availabilityState({
    stockQty: stocks.length > 0 ? Math.max(...stocks) : product.stockQty,
    isUnique: product.ancientWeapon?.isUnique ?? false,
  })
}

// One price per variant, or the product's own when it has none.
function pricesTtc(product: ProductDetail): [number, ...number[]] {
  const [first, ...others] = product.variants
  return [first?.priceTtc ?? product.priceTtc, ...others.map((variant) => variant.priceTtc)]
}

interface PageFacts {
  siteUrl: string
  pageUrl: string
  salesOpen: boolean
}

function productLd(product: ProductDetail, { siteUrl, pageUrl, salesOpen }: PageFacts) {
  return productJsonLd({
    siteUrl,
    pageUrl,
    name: product.name,
    description: metaDescription(product),
    sku: product.sku,
    image: jsonLdImages(
      product.featuredImageUrl,
      siteUrl,
      product.images.map((photo) => photo.url),
    ),
    categoryName: product.category.name,
    legalCategory: product.legalCategory?.category ?? null,
    state: productState(product),
    pricesTtc: pricesTtc(product),
    used: Boolean(product.ancientWeapon) || product.tags.some((tag) => tag.slug === "occasion"),
    makerName: product.ancientWeapon?.makerName ?? null,
    brand: product.brand ?? null,
    gtin: product.ean ?? null,
    salesOpen,
  })
}
