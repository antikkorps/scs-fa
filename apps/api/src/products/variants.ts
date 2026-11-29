import { DEFAULT_VARIANT_LABEL, defaultVariantSku, isDefaultVariant, type ProductVariantInput } from "@armurier/shared"
import { and, eq, isNull, sql } from "drizzle-orm"
import { db } from "../db/client.js"
import { cartItems, orders, productVariants } from "../db/schema.js"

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

  const keptIds = new Set(wanted.map((v) => v.id).filter((id): id is string => Boolean(id)))
  const doomed = existing.filter((row) => !keptIds.has(row.id))

  const ordered = await orderedVariantIds(
    doomed.map((row) => row.id),
    tx,
  )
  for (const row of doomed) {
    if (ordered.has(row.id)) {
      throw new VariantInUseError(row.skuVariant)
    }
    await tx.delete(cartItems).where(eq(cartItems.variantId, row.id))
    await tx.delete(productVariants).where(eq(productVariants.id, row.id))
  }

  for (const v of wanted) {
    const values = {
      productId,
      skuVariant: v.skuVariant,
      finition: v.finition,
      munition: v.munition,
      couleur: v.couleur,
      priceDeltaHt: v.priceDeltaHt.toFixed(2),
      stockQty: v.stockQty,
      updatedAt: new Date(),
    }
    if (v.id && existing.some((row) => row.id === v.id)) {
      await tx.update(productVariants).set(values).where(eq(productVariants.id, v.id))
    } else {
      await tx.insert(productVariants).values(values)
    }
  }
}

export class VariantInUseError extends Error {
  constructor(readonly skuVariant: string) {
    super(`Variant ${skuVariant} is referenced by an order`)
  }
}

/**
 * Story 12.16s: the variants a form's save keeps. The ones it sends; or, when it
 * sends none, the product's single « Standard » variant — the same row, so a
 * cart holding it stays valid — carrying the product's stock.
 */
export async function variantsToKeep(
  productId: string,
  productSku: string,
  sent: ProductVariantInput[],
  stockQty: number | undefined,
  tx: DbExecutor,
): Promise<ProductVariantInput[]> {
  if (sent.length > 0) return sent
  const existing = await tx
    .select({
      id: productVariants.id,
      skuVariant: productVariants.skuVariant,
      finition: productVariants.finition,
      munition: productVariants.munition,
      couleur: productVariants.couleur,
      stockQty: productVariants.stockQty,
    })
    .from(productVariants)
    .where(eq(productVariants.productId, productId))
  const [only] = existing
  const kept = existing.length === 1 && only && isDefaultVariant(only) ? only : null
  return [
    {
      id: kept?.id,
      skuVariant: kept?.skuVariant ?? defaultVariantSku(productSku),
      finition: DEFAULT_VARIANT_LABEL,
      priceDeltaHt: 0,
      stockQty: stockQty ?? kept?.stockQty ?? 0,
    },
  ]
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
