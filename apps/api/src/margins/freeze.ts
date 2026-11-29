import { afterSalesHt, type FrozenLineCost, lineChargesHt, round2 } from "@armurier/shared"
import { eq, inArray } from "drizzle-orm"
import type { DbExecutor } from "../db/client.js"
import { artworkPrints, artworks, orderLineCosts, products, productVariants } from "../db/schema.js"
import { env } from "../env.js"

/** One order line, as it lives in the `orders.items_json` snapshot. */
export interface SoldLine {
  variantId?: string
  printId?: string
  qty: number
  /** Unit price, excl. VAT, before the VIP discount. */
  priceHt: number
  /** VIP discount on the whole line, excl. VAT. */
  discountHt?: number
  name: string
}

interface ArticleFigures {
  costHt: string | null
  chargesPct: string | null
  chargesAmountHt: string | null
}

/** Each line's frozen figures, in the order of the lines: one article may sit on two. */
export type FrozenCosts = FrozenLineCost[]

export function lineKey(line: { variantId?: string | null; printId?: string | null }): string {
  return line.variantId ?? line.printId ?? ""
}

const toNumber = (value: string | null) => (value === null ? null : Number(value))

const variantFigures = (ids: string[], tx: DbExecutor) =>
  tx
    .select({
      key: productVariants.id,
      costHt: products.costPrice,
      chargesPct: products.chargesPct,
      chargesAmountHt: products.chargesAmountHt,
    })
    .from(productVariants)
    .innerJoin(products, eq(productVariants.productId, products.id))
    .where(inArray(productVariants.id, ids))

const printFigures = (ids: string[], tx: DbExecutor) =>
  tx
    .select({
      key: artworkPrints.id,
      costHt: artworks.costPriceHt,
      chargesPct: artworks.chargesPct,
      chargesAmountHt: artworks.chargesAmountHt,
    })
    .from(artworkPrints)
    .innerJoin(artworks, eq(artworkPrints.artworkId, artworks.id))
    .where(inArray(artworkPrints.id, ids))

/**
 * The purchase price and charges of every article on the order, by line key.
 * One query after the other: both run on the order's transaction client.
 */
async function articleFigures(lines: SoldLine[], tx: DbExecutor): Promise<Map<string, ArticleFigures>> {
  const variantIds = lines.flatMap((line) => (line.variantId ? [line.variantId] : []))
  const printIds = lines.flatMap((line) => (line.printId ? [line.printId] : []))
  const variants = variantIds.length === 0 ? [] : await variantFigures(variantIds, tx)
  const prints = printIds.length === 0 ? [] : await printFigures(printIds, tx)
  return new Map([...variants, ...prints].map(({ key, ...rest }) => [key, rest]))
}

function frozenCost(line: SoldLine, figures: ArticleFigures | undefined): FrozenLineCost {
  const saleHt = round2(line.priceHt * line.qty - (line.discountHt ?? 0))
  const chargesHt = lineChargesHt(saleHt, line.qty, {
    chargesPct: toNumber(figures?.chargesPct ?? null),
    chargesAmountHt: toNumber(figures?.chargesAmountHt ?? null),
    defaultChargesPct: env.DEFAULT_CHARGES_PCT,
  })
  const unitCost = toNumber(figures?.costHt ?? null)
  const costHt = unitCost === null ? null : round2(unitCost * line.qty)
  return { saleHt, costHt, chargesHt, afterSalesHt: afterSalesHt(saleHt, env.AFTER_SALES_PROVISION_PCT) }
}

/**
 * Freeze what each line cost the shop, at the figures in force at the sale: a
 * purchase price corrected tomorrow must not rewrite what yesterday's sale earned.
 */
export async function freezeOrderLineCosts(orderId: string, lines: SoldLine[], tx: DbExecutor): Promise<FrozenCosts> {
  const figures = await articleFigures(lines, tx)
  const frozen = lines.map((line) => frozenCost(line, figures.get(lineKey(line))))
  if (lines.length === 0) return frozen
  await tx.insert(orderLineCosts).values(
    lines.map((line, index) => ({
      orderId,
      variantId: line.variantId ?? null,
      printId: line.printId ?? null,
      label: line.name.slice(0, 255),
      qty: line.qty,
      saleHt: frozen[index].saleHt.toFixed(2),
      costHt: frozen[index].costHt?.toFixed(2) ?? null,
      chargesHt: frozen[index].chargesHt.toFixed(2),
      afterSalesHt: frozen[index].afterSalesHt.toFixed(2),
    })),
  )
  return frozen
}
