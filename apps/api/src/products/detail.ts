import { computePriceTtc, isDefaultVariant, productIdParamSchema } from "@armurier/shared"
import { and, asc, eq, ne, type SQL, sql } from "drizzle-orm"
import type { FastifyPluginAsync } from "fastify"
import { db } from "../db/client.js"
import {
  ancientWeapons,
  legalCategories,
  productCategories,
  productSubcategories,
  products,
  productVariants,
} from "../db/schema.js"
import { publicGallery } from "../media/gallery.js"
import { publicCrossSellsFor } from "./cross-sell.js"
import { productTagsJson } from "./tag-filter.js"
import { publiclyVisible } from "./visibility.js"

// Shared lookup for a single published product (by id or by slug), under the
// visibility the caller sets: the public one by default, or the pro
// catalogue's (story 12.8c). Returns the detail shape, or null when not found.
export async function fetchPublishedProduct(match: SQL, visibility: SQL = publiclyVisible()) {
  const [row] = await db
    .select({
      id: products.id,
      sku: products.sku,
      slug: products.slug,
      name: products.name,
      description: products.description,
      longDescription: products.longDescription,
      priceHt: products.priceHt,
      vatPct: products.vatPct,
      stockQty: products.stockQty,
      featured: products.featured,
      requiresLegalVerification: products.requiresLegalVerification,
      ageMinRequired: products.ageMinRequired,
      hasAccessoryRestrictions: products.hasAccessoryRestrictions,
      accessoryRestrictionNotes: products.accessoryRestrictionNotes,
      featuredImageUrl: products.featuredImageUrl,
      brand: products.brand,
      ean: products.ean,
      metaTitle: products.metaTitle,
      metaDescription: products.metaDescription,
      keywords: products.keywords,
      categorySlug: productCategories.slug,
      categoryName: productCategories.name,
      subcategorySlug: productSubcategories.slug,
      subcategoryName: productSubcategories.name,
      legalCategoryCode: legalCategories.category,
      legalCategoryName: legalCategories.name,
      legalCategoryDescription: legalCategories.description,
      legalCategoryRequiresVerification: legalCategories.requiresVerification,
      legalCategoryMinAge: legalCategories.minAge,
      legalCategoryRequiredDocTypes: legalCategories.requiredDocTypes,
      tags: productTagsJson,
      // Historical block — present only on collection weapons (story 11.2).
      ancientPeriod: ancientWeapons.period,
      ancientPeriodStartYear: ancientWeapons.periodStartYear,
      ancientPeriodEndYear: ancientWeapons.periodEndYear,
      ancientProvenance: ancientWeapons.provenance,
      ancientMakerName: ancientWeapons.makerName,
      ancientMakerLocation: ancientWeapons.makerLocation,
      ancientCondition: ancientWeapons.condition,
      ancientConditionDescription: ancientWeapons.conditionDescription,
      ancientRestorationInfo: ancientWeapons.restorationInfo,
      ancientIsAuthentic: ancientWeapons.isAuthentic,
      ancientExpertName: ancientWeapons.expertName,
      ancientExpertDate: ancientWeapons.expertDate,
      ancientHistoricalInfo: ancientWeapons.historicalInfo,
      ancientIsUnique: ancientWeapons.isUnique,
      audience: products.audience,
      createdAt: products.createdAt,
      updatedAt: products.updatedAt,
    })
    .from(products)
    .innerJoin(productCategories, eq(products.categoryId, productCategories.id))
    .leftJoin(productSubcategories, eq(products.subcategoryId, productSubcategories.id))
    .leftJoin(legalCategories, eq(products.legalCategoryId, legalCategories.id))
    .leftJoin(ancientWeapons, eq(ancientWeapons.productId, products.id))
    .where(and(match, visibility))
    .limit(1)

  if (!row) return null

  const priceHt = Number(row.priceHt)
  const vatPct = Number(row.vatPct ?? 0)

  // Buyable variants (the cart adds by variantId). Each variant's price is the
  // base HT plus its delta, then TTC.
  const variantRows = await db
    .select({
      id: productVariants.id,
      skuVariant: productVariants.skuVariant,
      finition: productVariants.finition,
      munition: productVariants.munition,
      couleur: productVariants.couleur,
      stockQty: productVariants.stockQty,
      priceDeltaHt: productVariants.priceDeltaHt,
      // A unique piece held by another shopper is momentarily unbuyable. The
      // expiry is compared here rather than swept, so a lapsed hold frees the
      // piece the instant it runs out.
      heldByOther: sql<boolean>`(
        ${productVariants.reservedBy} is not null
        and ${productVariants.reservedUntil} >= now()
      )`,
    })
    .from(productVariants)
    .where(eq(productVariants.productId, row.id))
    .orderBy(asc(productVariants.skuVariant))

  // Story 12.16s: a « Standard » variant kept out of sale beside named ones
  // (it is on an old order) is not a choice to offer.
  const outOfSale = (variant: (typeof variantRows)[number]) =>
    isDefaultVariant(variant) && (variant.stockQty ?? 0) === 0
  const offered = variantRows.length > 1 ? variantRows.filter((variant) => !outOfSale(variant)) : variantRows
  const variants = offered.map((v) => {
    const variantHt = priceHt + Number(v.priceDeltaHt ?? 0)
    return {
      id: v.id,
      skuVariant: v.skuVariant,
      finition: v.finition,
      munition: v.munition,
      couleur: v.couleur,
      stockQty: v.stockQty,
      heldByOther: v.heldByOther,
      priceDeltaHt: Number(v.priceDeltaHt ?? 0),
      priceHt: variantHt,
      priceTtc: computePriceTtc(variantHt, vatPct),
    }
  })

  // Story 11.8 — suggestions d'accessoires. Liste vide tant que le bloc n'est
  // pas activé, et filtrée par les mêmes règles qu'à la saisie : l'arme a pu
  // changer de catégorie légale depuis.
  const crossSells = await publicCrossSellsFor(row.id, vatPct)
  const images = await publicGallery("product", row.id)

  return {
    id: row.id,
    sku: row.sku,
    slug: row.slug,
    name: row.name,
    description: row.description,
    longDescription: row.longDescription,
    priceHt,
    vatPct,
    priceTtc: computePriceTtc(priceHt, vatPct),
    stockQty: row.stockQty,
    variants,
    featured: row.featured,
    requiresLegalVerification: row.requiresLegalVerification,
    ageMinRequired: row.ageMinRequired,
    hasAccessoryRestrictions: row.hasAccessoryRestrictions,
    accessoryRestrictionNotes: row.accessoryRestrictionNotes,
    featuredImageUrl: row.featuredImageUrl,
    // Story 12.16o: the whole gallery; empty for a product whose only visual
    // is a legacy `featuredImageUrl`, which the page then shows alone.
    images,
    // Brand and barcode, for the page's structured data (SEO audit 2026-11-15).
    brand: row.brand,
    ean: row.ean,
    audience: row.audience,
    seo: {
      metaTitle: row.metaTitle,
      metaDescription: row.metaDescription,
      keywords: row.keywords,
    },
    category: { slug: row.categorySlug, name: row.categoryName },
    subcategory: row.subcategorySlug ? { slug: row.subcategorySlug, name: row.subcategoryName } : null,
    crossSells,
    tags: row.tags,
    // Null for an ordinary product; the whole historical dossier for a
    // collection weapon, which the front renders as its story section.
    ancientWeapon: row.ancientCondition
      ? {
          period: row.ancientPeriod,
          periodStartYear: row.ancientPeriodStartYear,
          periodEndYear: row.ancientPeriodEndYear,
          provenance: row.ancientProvenance,
          makerName: row.ancientMakerName,
          makerLocation: row.ancientMakerLocation,
          condition: row.ancientCondition,
          conditionDescription: row.ancientConditionDescription,
          restorationInfo: row.ancientRestorationInfo,
          isAuthentic: row.ancientIsAuthentic,
          expertName: row.ancientExpertName,
          expertDate: row.ancientExpertDate,
          historicalInfo: row.ancientHistoricalInfo,
          isUnique: row.ancientIsUnique,
        }
      : null,
    legalCategory: row.legalCategoryCode
      ? {
          category: row.legalCategoryCode,
          name: row.legalCategoryName,
          description: row.legalCategoryDescription,
          requiresVerification: row.legalCategoryRequiresVerification,
          minAge: row.legalCategoryMinAge,
          requiredDocTypes: row.legalCategoryRequiredDocTypes,
        }
      : null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export const getProductRoute: FastifyPluginAsync = async (fastify) => {
  fastify.get("/:id", async (request, reply) => {
    const parsed = productIdParamSchema.safeParse(request.params)
    if (!parsed.success) {
      return reply.code(400).send({
        error: "ValidationError",
        issues: parsed.error.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      })
    }

    const product = await fetchPublishedProduct(eq(products.id, parsed.data.id))
    if (!product) {
      return reply.code(404).send({ error: "NotFound", message: "Product not found" })
    }
    return reply.code(200).send(product)
  })
}

// Public, SEO-friendly lookup by slug (mirrors GET /api/artworks/:slug). The
// storefront catalogue links to /boutique/:slug, so the detail page resolves by
// slug. Registered before the `/:id` route so the static `/slug/` prefix wins.
export const getProductBySlugRoute: FastifyPluginAsync = async (fastify) => {
  fastify.get("/slug/:slug", async (request, reply) => {
    const slug = (request.params as { slug: string }).slug
    if (typeof slug !== "string" || slug.length === 0 || slug.length > 255) {
      return reply.code(400).send({ error: "ValidationError", message: "Invalid slug" })
    }

    // An artwork's product is reached through /gun-art, never as a shop page
    // (SEO audit 2026-11-15, finding 10), as the list, search and sitemap already do.
    // `and` of two conditions is never undefined; Drizzle's type allows it for an empty list.
    const notAnArtwork = and(eq(products.slug, slug), ne(productCategories.category, "gun_art")) as SQL
    const product = await fetchPublishedProduct(notAnArtwork)
    if (!product) {
      return reply.code(404).send({ error: "NotFound", message: "Product not found" })
    }
    return reply.code(200).send(product)
  })
}
