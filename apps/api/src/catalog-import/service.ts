// Supplier catalogue import (story 12.2) — planning and committing a batch.
//
// The same plan backs both steps: the preview shows it, the commit executes it.
// Recomputing it at commit time (rather than trusting a plan stored between two
// requests) means what gets written is always checked against the database as
// it is NOW, and the file hash proves it is the file the admin reviewed.
//
// Story 12.4 turns it into a round trip: the catalogue export writes the same
// sheet, "Actif" puts products online or takes them off, and — only when the
// admin asks — products of the file's suppliers that the file no longer lists
// are archived (never deleted).

import {
  type CatalogImportRow,
  DEFAULT_VARIANT_LABEL,
  defaultParcelCount,
  defaultVariantSku,
  type LegalCategory,
  normaliseHeader,
  normaliseSupplierRef,
  type ProductAudience,
  parseCatalogImportTable,
} from "@armurier/shared"
import { and, eq, inArray, isNull, or, sql } from "drizzle-orm"
import { recordAuditEvents } from "../audit/record.js"
import { db } from "../db/client.js"
import {
  ancientWeapons,
  artworks,
  catalogImportImages,
  catalogImports,
  legalCategories,
  media,
  productCategories,
  products,
  productVariants,
  suppliers,
} from "../db/schema.js"
import { replaceProductTags } from "../products/product-tags.js"
import { sanitizeRichTextHtml } from "../sanitize.js"
import { resolveImportSubcategories } from "./subcategories.js"
import { resolveImportTags } from "./tags.js"

export class ImportFileError extends Error {}

export type ImportAction = "create" | "update" | "invalid" | "skipped"

interface ExistingProduct {
  id: string
  categoryId: string
  supplierSku: string
  name: string
  description: string | null
  longDescription: string | null
  brand: string | null
  ean: string | null
  sourceUrl: string | null
  costPrice: string | null
  legalCategory: LegalCategory | null
  published: boolean
  audience: ProductAudience
  archivedAt: Date | null
  updatedAt: Date | null
  mediaCount: number
  managedElsewhere: boolean
}

/** A product the file no longer lists, archived at commit when the admin asked for it. */
export interface ArchivePlanRow {
  id: string
  supplier: string
  supplierSku: string
  sku: string
  name: string
}

export interface PlanOptions {
  /** Let the file overwrite what a human may have edited. */
  overwrite: boolean
  /** Archive the products of the file's suppliers that the file does not list. */
  archiveMissing: boolean
}

export interface ImportPlanRow {
  line: number
  action: ImportAction
  errors: string[]
  warnings: string[]
  supplier: string | null
  supplierSku: string | null
  name: string | null
  sku: string | null
  /** Images that will be queued for download by this row. */
  images: number
  data: CatalogImportRow | null
  categoryId: string | null
  categorySlug: string | null
  existing: ExistingProduct | null
  /** Story 12.13: the tags the row sets, or null when its « Tags » cell is blank (left as they are). */
  tagIds: string[] | null
  /** Story 12.15a: the subcategory the row sets, null to take it off, undefined to leave it. */
  subcategoryId?: string | null
}

export interface ImportPlan {
  rows: ImportPlanRow[]
  toArchive: ArchivePlanRow[]
  summary: {
    create: number
    update: number
    invalid: number
    skipped: number
    images: number
    /** Rows marked « oui » that Excel hides (a filter): read all the same. */
    hidden: number
    /** Rows whose "Actif" puts the product online / takes it off. */
    publish: number
    unpublish: number
    archive: number
  }
}

/** Categories that have their own editor and must never be fed by a bulk import. */
const EXCLUDED_CATEGORY_SLUGS = new Set(["gun-art"])

const supplierKey = (name: string) => name.trim().toLowerCase()
const productKey = (supplierId: string, ref: string) => `${supplierId}|${normaliseSupplierRef(ref)}`

/**
 * Validate a triage sheet against the database and decide what each row does.
 * Nothing is written. Without `overwrite`, an existing product keeps
 * everything a human may have edited.
 */
export async function planCatalogImport(
  table: string[][],
  { overwrite, archiveMissing }: PlanOptions,
  hiddenLines: readonly number[] = [],
): Promise<ImportPlan> {
  const { rows: parsed, missingColumns } = parseCatalogImportTable(table)
  if (missingColumns.length > 0) {
    throw new ImportFileError(`Colonnes obligatoires absentes : ${missingColumns.join(", ")}`)
  }

  const rows: ImportPlanRow[] = parsed.map((p) => ({
    line: p.line,
    action: p.status === "valid" ? "create" : p.status,
    errors: [...p.errors],
    warnings: [],
    supplier: p.data?.supplier ?? p.label.supplier,
    supplierSku: p.data?.supplierSku ?? p.label.supplierSku,
    name: p.data?.name ?? p.label.name,
    sku: p.data?.sku ?? null,
    images: 0,
    data: p.data,
    categoryId: null,
    categorySlug: null,
    existing: null,
    tagIds: null,
  }))
  const active = () => rows.filter((r) => r.data && r.action !== "invalid")
  const invalidate = (row: ImportPlanRow, message: string) => {
    row.action = "invalid"
    row.errors.push(message)
  }

  // Categories: by slug, or by the display name the drop-down offers.
  const categories = await db
    .select({ id: productCategories.id, slug: productCategories.slug, name: productCategories.name })
    .from(productCategories)
  const categoryByKey = new Map<string, { id: string; slug: string }>()
  for (const c of categories) {
    categoryByKey.set(c.slug, c)
    categoryByKey.set(normaliseHeader(c.name), c)
  }
  for (const row of active()) {
    const raw = row.data?.category ?? ""
    const cat = categoryByKey.get(raw) ?? categoryByKey.get(normaliseHeader(raw))
    if (!cat) invalidate(row, `Catégorie inconnue : « ${raw} »`)
    else if (EXCLUDED_CATEGORY_SLUGS.has(cat.slug)) invalidate(row, `La catégorie « ${raw} » a son propre écran`)
    else {
      row.categoryId = cat.id
      row.categorySlug = cat.slug
    }
  }

  await resolveImportTags(active(), invalidate)

  // Suppliers: only those declared in the back office (story 12.5). The import
  // used to create any unknown name, and a typo ("BGM Winfeld") made a twin.
  const supplierRows = await db.select({ id: suppliers.id, name: suppliers.name }).from(suppliers)
  const supplierIdByKey = new Map(supplierRows.map((supplier) => [supplierKey(supplier.name), supplier.id]))
  for (const row of active()) {
    const name = row.data?.supplier ?? ""
    if (!supplierIdByKey.has(supplierKey(name))) {
      invalidate(row, `Fournisseur inconnu : « ${name} ». Créez-le d'abord dans Catalogue → Fournisseurs.`)
    }
  }

  // Existing products of the known suppliers, keyed on the normalised reference.
  const knownSupplierIds = [...new Set(supplierIdByKey.values())]
  const existingByKey = new Map<string, ExistingProduct>()
  if (knownSupplierIds.length > 0) {
    const existing = await db
      .select({
        id: products.id,
        categoryId: products.categoryId,
        supplierId: products.supplierId,
        supplierSku: products.supplierSku,
        name: products.name,
        description: products.description,
        longDescription: products.longDescription,
        brand: products.brand,
        ean: products.ean,
        sourceUrl: products.sourceUrl,
        costPrice: products.costPrice,
        legalCategory: legalCategories.category,
        published: sql<boolean>`coalesce(${products.published}, false)`,
        audience: products.audience,
        archivedAt: products.archivedAt,
        updatedAt: products.updatedAt,
        mediaCount: sql<number>`(select count(*)::int from ${media} where ${media.ownerType} = 'product' and ${media.ownerId} = ${products.id})`,
        managedElsewhere: sql<boolean>`exists (select 1 from ${artworks} where ${artworks.productId} = ${products.id})
          or exists (select 1 from ${ancientWeapons} where ${ancientWeapons.productId} = ${products.id})`,
      })
      .from(products)
      .leftJoin(legalCategories, eq(legalCategories.id, products.legalCategoryId))
      .where(and(inArray(products.supplierId, knownSupplierIds), sql`${products.supplierSku} is not null`))
    for (const p of existing) {
      if (p.supplierId && p.supplierSku)
        existingByKey.set(productKey(p.supplierId, p.supplierSku), p as ExistingProduct)
    }
  }

  for (const row of active()) {
    const data = row.data as CatalogImportRow
    const supplierId = supplierIdByKey.get(supplierKey(data.supplier))
    const existing = supplierId ? existingByKey.get(productKey(supplierId, data.supplierSku)) : undefined
    if (!existing) continue
    if (existing.managedElsewhere) {
      invalidate(row, "Ce produit est une œuvre ou une arme de collection : il se modifie depuis son propre écran")
      continue
    }
    if (existing.archivedAt) {
      invalidate(row, "Produit archivé : réactivez-le dans « Produits » avant de le modifier par fichier")
      continue
    }
    // The sheet is older than an edit made in the back-office since: with
    // "overwrite" it would silently undo that edit.
    if (data.version && existing.updatedAt && existing.updatedAt.getTime() > data.version.getTime()) {
      const when = existing.updatedAt.toLocaleString("fr-FR", { timeZone: "Europe/Paris" })
      if (overwrite) {
        invalidate(row, `Fiche modifiée dans l'administration le ${when}, après cet export : ré-exportez le catalogue`)
        continue
      }
      row.warnings.push(`Fiche modifiée dans l'administration le ${when}, après cet export`)
      // Tags are replaced whatever the overwrite option: from a stale sheet
      // that would undo a tag edit made in the back-office.
      if (row.tagIds) {
        row.tagIds = null
        row.warnings.push("Tags conservés : la fiche a changé depuis l'export")
      }
      if (data.subcategory !== null) {
        row.data = { ...data, subcategory: null }
        row.warnings.push("Sous-catégorie conservée : la fiche a changé depuis l'export")
      }
    }
    row.action = "update"
    row.existing = existing
    row.sku = null
    if (data.active !== null && data.active !== existing.published) {
      row.warnings.push(data.active ? "Mis en ligne" : "Retiré de la vente")
    }
    if (data.proOnly !== null && data.proOnly !== (existing.audience === "pro")) {
      row.warnings.push(data.proOnly ? "Réservé aux pros" : "Ouvert au public")
    }
    if (existing.legalCategory !== data.legalCategory) {
      row.warnings.push(
        overwrite
          ? `Catégorie légale modifiée : ${existing.legalCategory ?? "—"} → ${data.legalCategory}`
          : `Catégorie légale en base (${existing.legalCategory ?? "—"}) différente du fichier (${data.legalCategory}) : conservée`,
      )
    }
  }

  await resolveImportSubcategories(active(), overwrite, invalidate)

  // A new product must not collide with another one's SKU or page address —
  // neither in the database nor elsewhere in the file.
  const creates = rows.filter((r) => r.action === "create" && r.data)
  if (creates.length > 0) {
    const skus = creates.map((r) => r.data?.sku as string)
    const slugs = creates.map((r) => r.data?.slug as string)
    const taken = await db
      .select({ sku: products.sku, slug: products.slug })
      .from(products)
      .where(or(inArray(products.sku, skus), inArray(products.slug, slugs)))
    const takenSkus = new Set(taken.map((t) => t.sku))
    const takenSlugs = new Set(taken.map((t) => t.slug))
    const fileSkus = new Map<string, number>()
    const fileSlugs = new Map<string, number>()
    for (const row of creates) {
      const { sku, slug } = row.data as CatalogImportRow
      if (takenSkus.has(sku)) invalidate(row, `SKU déjà utilisé par un autre produit : ${sku}`)
      else if (takenSlugs.has(slug)) invalidate(row, `Adresse de page déjà utilisée : ${slug}`)
      else if (fileSkus.has(sku)) invalidate(row, `SKU identique à la ligne ${fileSkus.get(sku)}`)
      else if (fileSlugs.has(slug)) invalidate(row, `Adresse de page identique à la ligne ${fileSlugs.get(slug)}`)
      else {
        fileSkus.set(sku, row.line)
        fileSlugs.set(slug, row.line)
      }
    }
  }

  for (const row of rows) {
    // Images are fetched for a new product, or for an existing one still
    // without a gallery — never piled onto a gallery someone has curated.
    if (row.action === "create" || (row.action === "update" && row.existing?.mediaCount === 0)) {
      row.images = row.data?.imageUrls.length ?? 0
    }
  }

  // Archiving what the file no longer lists — only on request, and only among
  // the suppliers the file is about: a BGM sheet never touches Cor Caroli.
  // Every line counts as "listed", even a skipped or refused one: a typo must
  // not archive the product it was meant to update.
  const toArchive: ArchivePlanRow[] = []
  if (archiveMissing) {
    const listed = new Set<string>()
    const fileSupplierIds = new Set<string>()
    for (const p of parsed) {
      const sid = p.label.supplier ? supplierIdByKey.get(supplierKey(p.label.supplier)) : undefined
      if (!sid) continue
      fileSupplierIds.add(sid)
      if (p.label.supplierSku) listed.add(productKey(sid, p.label.supplierSku))
    }
    if (fileSupplierIds.size > 0) {
      const candidates = await db
        .select({
          id: products.id,
          supplierId: products.supplierId,
          supplierSku: products.supplierSku,
          sku: products.sku,
          name: products.name,
          supplier: suppliers.name,
        })
        .from(products)
        .innerJoin(suppliers, eq(suppliers.id, products.supplierId))
        .innerJoin(productCategories, eq(productCategories.id, products.categoryId))
        .where(
          and(
            inArray(products.supplierId, [...fileSupplierIds]),
            sql`${products.supplierSku} is not null`,
            isNull(products.archivedAt),
            sql`${productCategories.slug} not in (${sql.join(
              [...EXCLUDED_CATEGORY_SLUGS].map((slug) => sql`${slug}`),
              sql`, `,
            )})`,
            sql`not exists (select 1 from ${artworks} where ${artworks.productId} = ${products.id})`,
            sql`not exists (select 1 from ${ancientWeapons} where ${ancientWeapons.productId} = ${products.id})`,
          ),
        )
      for (const c of candidates) {
        if (!c.supplierId || !c.supplierSku || listed.has(productKey(c.supplierId, c.supplierSku))) continue
        toArchive.push({ id: c.id, supplier: c.supplier, supplierSku: c.supplierSku, sku: c.sku, name: c.name })
      }
      toArchive.sort((a, b) => a.supplier.localeCompare(b.supplier, "fr") || a.name.localeCompare(b.name, "fr"))
    }
  }

  const hidden = flagHiddenRows(rows, hiddenLines)
  const count = (a: ImportAction) => rows.filter((r) => r.action === a).length
  const publishing = rows.filter((r) => r.action === "create" || r.action === "update")
  return {
    rows,
    toArchive,
    summary: {
      create: count("create"),
      update: count("update"),
      invalid: count("invalid"),
      skipped: count("skipped"),
      images: rows.reduce((n, r) => n + r.images, 0),
      publish: publishing.filter((r) => r.data?.active === true && !(r.existing?.published ?? false)).length,
      unpublish: publishing.filter((r) => r.data?.active === false && r.existing?.published === true).length,
      archive: toArchive.length,
      hidden,
    },
  }
}

/**
 * Fred, 2026-11-29: an Excel filter only hides rows, it does not take them out
 * of the file. A row marked « oui » that the admin cannot see is read all the
 * same, and imported unless it is in error: say so on the row, and count them
 * for the warning at the top.
 */
function flagHiddenRows(rows: ImportPlanRow[], hiddenLines: readonly number[]): number {
  const hidden = new Set(hiddenLines)
  const flagged = rows.filter((row) => row.action !== "skipped" && hidden.has(row.line))
  for (const row of flagged) {
    row.warnings.push(
      row.action === "invalid"
        ? "Ligne masquée dans Excel (filtre ou ligne masquée) : lue quand même, écartée pour ses erreurs"
        : "Ligne masquée dans Excel (filtre ou ligne masquée) : elle sera importée quand même",
    )
  }
  return flagged.length
}

export interface CommitResult {
  importId: string
  created: number
  updated: number
  archived: number
  skipped: number
  invalid: number
  imagesQueued: number
}

const money = (n: number | null) => (n === null ? null : n.toFixed(2))
const html = (s: string | null) => (s ? sanitizeRichTextHtml(s) : null)

/**
 * Execute a plan in one transaction: either the whole batch lands or none of
 * it does. Invalid rows are left out — the preview showed them, and holding a
 * 2 000-line batch hostage to one typo would help no one; fixing the line and
 * re-importing is safe because the import is idempotent.
 */
export async function commitCatalogImport(
  plan: ImportPlan,
  meta: { fileName: string; fileSha256: string; overwrite: boolean; userId: string | null },
): Promise<CommitResult> {
  return db.transaction(async (tx) => {
    const legal = await tx.select({ id: legalCategories.id, category: legalCategories.category }).from(legalCategories)
    const legalId = new Map(legal.map((l) => [l.category, l.id]))

    const supplierRows = await tx.select({ id: suppliers.id, name: suppliers.name }).from(suppliers)
    const supplierId = new Map(supplierRows.map((s) => [supplierKey(s.name), s.id]))

    const [imp] = await tx
      .insert(catalogImports)
      .values({
        fileName: meta.fileName.slice(0, 255),
        fileSha256: meta.fileSha256,
        overwrite: meta.overwrite,
        createdBy: meta.userId,
      })
      .returning({ id: catalogImports.id })
    if (!imp) throw new Error("Catalogue import insert returned no row")

    const queue: { productId: string; urls: string[] }[] = []
    let created = 0
    let updated = 0

    for (const row of plan.rows) {
      const data = row.data
      if (!data || !row.categoryId || !row.categorySlug) continue
      const sid = supplierId.get(supplierKey(data.supplier))
      const lid = legalId.get(data.legalCategory)
      if (!sid || !lid) throw new Error(`Unresolved supplier or legal category on line ${row.line}`)

      if (row.action === "create") {
        const [product] = await tx
          .insert(products)
          .values({
            sku: data.sku,
            slug: data.slug,
            name: data.name,
            description: data.description,
            longDescription: html(data.longDescription),
            categoryId: row.categoryId,
            subcategoryId: row.subcategoryId ?? null,
            legalCategoryId: lid,
            supplierId: sid,
            supplierSku: data.supplierSku,
            supplierPrice: money(data.costPriceHt),
            costPrice: money(data.costPriceHt),
            brand: data.brand,
            ean: data.ean,
            sourceUrl: data.sourceUrl,
            priceHt: data.priceHt.toFixed(2),
            vatPct: (data.vatPct ?? 20).toFixed(2),
            // Derived, never read from the sheet: a category B firearm needs
            // paperwork whatever a cell says.
            requiresLegalVerification: data.legalCategory !== "none",
            parcelCount: defaultParcelCount(data.legalCategory, row.categorySlug),
            // Going live stays a human gesture: a "oui" typed in "Actif", or later.
            published: data.active ?? false,
            audience: data.proOnly ? "pro" : "public",
          })
          .returning({ id: products.id })
        if (!product) throw new Error("Product insert returned no row")
        // Story 12.16s: the cart buys a variant; the product's stock is their sum.
        await tx.insert(productVariants).values({
          productId: product.id,
          skuVariant: defaultVariantSku(data.sku),
          finition: DEFAULT_VARIANT_LABEL,
          stockQty: data.stockQty ?? 0,
          priceDeltaHt: "0",
        })
        created++
        if (row.tagIds) await replaceProductTags(product.id, row.tagIds, tx)
        if (row.images > 0) queue.push({ productId: product.id, urls: data.imageUrls })
      } else if (row.action === "update" && row.existing) {
        const ex = row.existing
        // Supplier facts always follow the supplier; everything a human may
        // have edited is only filled when empty — unless overwrite is asked.
        const fill = <T>(current: T | null, next: T | null) => (meta.overwrite ? (next ?? current) : (current ?? next))
        await tx
          .update(products)
          .set({
            supplierPrice: money(data.costPriceHt) ?? undefined,
            costPrice: fill(ex.costPrice, money(data.costPriceHt)),
            description: fill(ex.description, data.description),
            longDescription: fill(ex.longDescription, html(data.longDescription)),
            brand: fill(ex.brand, data.brand),
            ean: fill(ex.ean, data.ean),
            sourceUrl: fill(ex.sourceUrl, data.sourceUrl),
            ...(meta.overwrite
              ? {
                  name: data.name,
                  categoryId: row.categoryId,
                  legalCategoryId: lid,
                  requiresLegalVerification: data.legalCategory !== "none",
                  // Derived from the category pair, as on creation.
                  parcelCount: defaultParcelCount(data.legalCategory, row.categorySlug),
                  priceHt: data.priceHt.toFixed(2),
                  // A blank cell means "not given", never 20 %.
                  ...(data.vatPct === null ? {} : { vatPct: data.vatPct.toFixed(2) }),
                  // Stock is never taken from a re-import (story 12.4): sales
                  // move it while a sheet sits in someone's inbox.
                }
              : {}),
            // "Actif" is an explicit instruction, overwrite or not; blank = unchanged.
            ...(data.active === null ? {} : { published: data.active }),
            // Same for "Réservé pro".
            ...(data.proOnly === null ? {} : { audience: data.proOnly ? "pro" : "public" }),
            // Settled by the plan: filled, « Aucune », or dropped with a category it left.
            ...(row.subcategoryId === undefined ? {} : { subcategoryId: row.subcategoryId }),
            updatedAt: new Date(),
          })
          .where(eq(products.id, ex.id))
        updated++
        if (row.tagIds) await replaceProductTags(ex.id, row.tagIds, tx)
        if (row.images > 0) queue.push({ productId: ex.id, urls: data.imageUrls })
      }
    }

    let archived = 0
    if (plan.toArchive.length > 0) {
      const now = new Date()
      const rowsArchived = await tx
        .update(products)
        .set({ archivedAt: now, published: false, updatedAt: now })
        .where(
          and(
            inArray(
              products.id,
              plan.toArchive.map((a) => a.id),
            ),
            isNull(products.archivedAt),
          ),
        )
        .returning({ id: products.id, sku: products.sku })
      archived = rowsArchived.length
      if (rowsArchived.length > 0) {
        await recordAuditEvents(
          rowsArchived.map((r) => ({
            userId: meta.userId,
            userRole: "admin",
            entityType: "product",
            entityId: r.id,
            action: "product.archived",
            newValue: { sku: r.sku, source: "catalog_import", importId: imp.id },
          })),
          tx,
        )
      }
    }

    let imagesQueued = 0
    for (const { productId, urls } of queue) {
      const inserted = await tx
        .insert(catalogImportImages)
        .values(urls.map((url, position) => ({ importId: imp.id, productId, url, position })))
        .onConflictDoNothing()
        .returning({ id: catalogImportImages.id })
      imagesQueued += inserted.length
    }

    const result = {
      importId: imp.id,
      created,
      updated,
      archived,
      skipped: plan.summary.skipped,
      invalid: plan.summary.invalid,
      imagesQueued,
    }
    await tx
      .update(catalogImports)
      .set({
        createdCount: created,
        updatedCount: updated,
        archivedCount: archived,
        skippedCount: result.skipped,
      })
      .where(eq(catalogImports.id, imp.id))
    return result
  })
}
