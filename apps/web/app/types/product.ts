// Shapes for the armurerie catalogue (mirror the API responses).

export type LegalCategoryCode = "A" | "B" | "C" | "D" | "none"

export interface ProductListItem {
  id: string
  sku: string
  slug: string
  name: string
  description: string | null
  priceHt: number
  vatPct: number
  priceTtc: number
  stockQty: number | null
  featured: boolean | null
  requiresLegalVerification: boolean | null
  featuredImageUrl: string | null
  category: { slug: string | null; name: string | null }
  tags: ProductTag[]
  isUnique: boolean
  legalCategory: LegalCategoryCode | null
  createdAt: string
}

// The minimal shape ProductCard renders — satisfied by both ProductListItem
// (catalogue) and SearchProductItem (global search), so the card is reused in both.
export interface ProductCardItem {
  slug: string
  name: string
  priceTtc: number
  stockQty: number | null
  /** True for a collection piece: once sold it never comes back (story 11.3). */
  isUnique?: boolean
  requiresLegalVerification: boolean | null
  featuredImageUrl: string | null
  category: { name: string | null }
  legalCategory: LegalCategoryCode | null
}

// Facets group tags in the filter panel. Mirrors TAG_FACETS in @armurier/shared.
export type TagFacet = "etat" | "epoque" | "caracteristique" | "usage" | "calibre"

export interface ProductTag {
  slug: string
  name: string
  facet: TagFacet
}

export interface TagRef extends ProductTag {
  description: string | null
  productCount: number
}

export interface TagFacetGroup {
  facet: TagFacet
  tags: TagRef[]
}

export interface ProductSubcategoryRef {
  slug: string
  name: string
}

export interface ProductCategoryRef {
  slug: string
  name: string
  category: string
  displayOrder: number | null
  description: string | null
  /** Story 12.15a — in display order; empty for a category without any. */
  subcategories: ProductSubcategoryRef[]
}

export interface LegalCategoryRef {
  category: LegalCategoryCode
  name: string
  description: string | null
  requiresVerification: boolean | null
  minAge: number | null
  /** Each entry a type, or a group of alternatives (I7): read with parseRequiredDocEntries. */
  requiredDocTypes: Array<string | string[]>
}

export interface ProductVariant {
  id: string
  skuVariant: string
  finition: string | null
  munition: string | null
  couleur: string | null
  stockQty: number | null
  // True while another shopper holds this unique piece in their cart.
  heldByOther?: boolean
  priceDeltaHt: number
  priceHt: number
  priceTtc: number
}

// The historical dossier of a collection weapon (story 11.2). Null on an
// ordinary product.
export interface AncientWeaponDetail {
  period: string | null
  periodStartYear: number | null
  periodEndYear: number | null
  provenance: string | null
  makerName: string | null
  makerLocation: string | null
  condition: string
  conditionDescription: string | null
  restorationInfo: string | null
  isAuthentic: boolean | null
  expertName: string | null
  expertDate: string | null
  historicalInfo: { battles?: string[]; owners?: string[]; events?: string[]; notes?: string } | null
  isUnique: boolean | null
}

export interface AncientWeaponListItem {
  id: string
  slug: string
  name: string
  description: string | null
  priceHt: number
  vatPct: number
  priceTtc: number
  available: boolean
  featured: boolean | null
  featuredImageUrl: string | null
  category: { slug: string | null; name: string | null }
  legalCategory: LegalCategoryCode | null
  tags: ProductTag[]
  period: string | null
  periodStartYear: number | null
  makerName: string | null
  condition: string
  isAuthentic: boolean | null
  createdAt: string
}

export interface AncientWeaponListResponse {
  data: AncientWeaponListItem[]
  pagination: { page: number; limit: number; total: number; totalPages: number; hasMore: boolean }
}

/**
 * Une suggestion « fréquemment achetée ensemble » (story 11.8). L'API rend une
 * liste vide tant que le bloc n'est pas activé.
 */
export interface ProductCrossSellItem {
  id: string
  slug: string
  name: string
  description: string | null
  priceHt: number
  priceTtc: number
  featuredImageUrl: string | null
  category: { slug: string | null; name: string | null }
}

/** Story 12.16o: one photo of the gallery, the widest rendition's URL. */
export interface ProductImage {
  url: string
  alt: string
  width: number
  height: number
}

export interface ProductDetail {
  id: string
  sku: string
  slug: string
  name: string
  description: string | null
  longDescription: string | null
  priceHt: number
  vatPct: number
  priceTtc: number
  stockQty: number | null
  variants: ProductVariant[]
  featured: boolean | null
  requiresLegalVerification: boolean | null
  ageMinRequired: number | null
  hasAccessoryRestrictions: boolean | null
  accessoryRestrictionNotes: string | null
  featuredImageUrl: string | null
  /** Main photo first; empty when the only visual is a legacy `featuredImageUrl`. */
  images: ProductImage[]
  /** Brand and barcode, for the structured data (SEO audit 2026-11-15). */
  brand: string | null
  ean: string | null
  seo: { metaTitle: string | null; metaDescription: string | null; keywords: string | null }
  category: { slug: string | null; name: string | null }
  crossSells: ProductCrossSellItem[]
  tags: ProductTag[]
  ancientWeapon: AncientWeaponDetail | null
  legalCategory: {
    category: LegalCategoryCode
    name: string
    description: string | null
    requiresVerification: boolean | null
    minAge: number | null
    requiredDocTypes: Array<string | string[]>
  } | null
  createdAt: string
  updatedAt: string
}

export interface ProductListResponse {
  data: ProductListItem[]
  pagination: { page: number; limit: number; total: number; totalPages: number; hasMore: boolean }
}
