import { DEFAULT_VARIANT_LABEL, defaultVariantSku, isDefaultVariant, type ProductVariantInput } from "@armurier/shared"
import { and, eq, inArray, isNull, sql } from "drizzle-orm"
import { db } from "../db/client.js"
import { cartItems, orders, products, productVariants } from "../db/schema.js"

type DbExecutor = Parameters<Parameters<typeof db.transaction>[0]>[0] | typeof db

/**
 * The variants, among `variantIds`, that appear on an order. Checkout writes
 * its lines into `orders.items_json`, NOT into the `order_items` table — a
 * guard reading that table saw no order at all, and let an ordered product be
 * deleted.
 */
export async function orderedVariantIds(variantIds: string[], tx: DbExecutor = db): Promise<Set<string>> {
  if (variantIds.length === 0) return new Set()
  const result = await tx.execute<{ id: string }>(sql`
    select distinct line->>'variantId' as id
    from ${orders}, jsonb_array_elements(${orders.itemsJson}) as line
    where line->>'variantId' in (${sql.join(
      variantIds.map((id) => sql`${id}`),
      sql`, `,
    )})`)
  return new Set(result.rows.map((r) => r.id))
}

/**
 * Reconcile the variant list sent by the form with what is in the database.
 *
 * A variant is never blindly wiped and re-created: its id travels through carts
 * and order lines. Rows the form still carries are updated, new ones inserted,
 * and a removal is refused when the variant is referenced — the admin is told to
 * empty its stock instead.
 */
export async function syncVariants(productId: string, wanted: ProductVariantInput[], tx: DbExecutor) {
  const existing = await tx
    .select({ id: productVariants.id, skuVariant: productVariants.skuVariant })
    .from(productVariants)
    .where(eq(productVariants.productId, productId))
  const keptIds = new Set(wanted.flatMap((variant) => (variant.id ? [variant.id] : [])))
  await removeVariants(
    existing.filter((row) => !keptIds.has(row.id)),
    tx,
  )
  const existingIds = new Set(existing.map((row) => row.id))
  for (const variant of wanted) await saveVariant(productId, variant, existingIds, tx)
}

/** Drop the variants the form left out; one that is on an order cannot go. */
async function removeVariants(doomed: Array<{ id: string; skuVariant: string }>, tx: DbExecutor) {
  const ordered = await orderedVariantIds(
    doomed.map((row) => row.id),
    tx,
  )
  for (const row of doomed) {
    if (ordered.has(row.id)) throw new VariantInUseError(row.skuVariant)
    await tx.delete(cartItems).where(eq(cartItems.variantId, row.id))
    await tx.delete(productVariants).where(eq(productVariants.id, row.id))
  }
}

async function saveVariant(productId: string, variant: ProductVariantInput, existingIds: Set<string>, tx: DbExecutor) {
  const values = {
    productId,
    skuVariant: variant.skuVariant,
    finition: variant.finition,
    munition: variant.munition,
    couleur: variant.couleur,
    priceDeltaHt: variant.priceDeltaHt.toFixed(2),
    stockQty: variant.stockQty,
    updatedAt: new Date(),
  }
  if (variant.id && existingIds.has(variant.id)) {
    await tx.update(productVariants).set(values).where(eq(productVariants.id, variant.id))
  } else {
    await tx.insert(productVariants).values(values)
  }
}

export class VariantInUseError extends Error {
  constructor(readonly skuVariant: string) {
    super(`Variant ${skuVariant} is referenced by an order`)
  }
}

const DEFAULT_COLUMNS = {
  id: productVariants.id,
  skuVariant: productVariants.skuVariant,
  finition: productVariants.finition,
  munition: productVariants.munition,
  couleur: productVariants.couleur,
  stockQty: productVariants.stockQty,
}

/** The product's « Standard » variant, if it has one. */
async function defaultVariantOf(productId: string, tx: DbExecutor) {
  const rows = await tx.select(DEFAULT_COLUMNS).from(productVariants).where(eq(productVariants.productId, productId))
  return rows.find(isDefaultVariant) ?? null
}

const standard = (skuVariant: string, stockQty: number, id?: string): ProductVariantInput => ({
  id,
  skuVariant,
  finition: DEFAULT_VARIANT_LABEL,
  priceDeltaHt: 0,
  stockQty,
})

/**
 * Story 12.16s: the variants a form's save keeps. When it sends none, the
 * product's « Standard » variant — the same row, so a cart holding it stays
 * valid — carrying the product's stock. When it sends named ones, a
 * « Standard » variant already on an order stays, out of sale (stock 0): it
 * cannot be deleted, and Fred never sees it to empty it himself.
 */
export async function variantsToKeep(
  productId: string,
  productSku: string,
  sent: ProductVariantInput[],
  stockQty: number | undefined,
  tx: DbExecutor,
): Promise<ProductVariantInput[]> {
  const current = await defaultVariantOf(productId, tx)
  if (sent.length === 0) {
    return [
      standard(current?.skuVariant ?? defaultVariantSku(productSku), stockQty ?? current?.stockQty ?? 0, current?.id),
    ]
  }
  const sold = current && (await orderedVariantIds([current.id], tx)).has(current.id)
  return sold && current ? [...sent, standard(current.skuVariant, 0, current.id)] : sent
}

/** A stock sent without the variants: it is the default variant's, when the product has one. */
export async function setDefaultVariantStock(productId: string, stockQty: number, tx: DbExecutor): Promise<void> {
  await tx
    .update(productVariants)
    .set({ stockQty, updatedAt: new Date() })
    .where(
      and(
        eq(productVariants.productId, productId),
        eq(productVariants.finition, DEFAULT_VARIANT_LABEL),
        isNull(productVariants.munition),
        isNull(productVariants.couleur),
      ),
    )
}

/**
 * Story 12.16s: a variant's stock change updates its product's row (the
 * trigger keeps the product's stock as their sum). A sale or a cancellation
 * that moves several variants must take those product rows first, always in
 * the same order, or two of them crossing would deadlock (40P01, a 500 at
 * checkout). The admin's save takes the product row first too.
 */
export async function lockProductsOfVariants(tx: DbExecutor, variantIds: string[]): Promise<void> {
  if (variantIds.length === 0) return
  await tx.execute(sql`
    select ${products.id} from ${products}
    where ${products.id} in (
      select ${productVariants.productId} from ${productVariants} where ${inArray(productVariants.id, variantIds)}
    )
    order by ${products.id}
    for no key update`)
}
