import { commissionOnMargin, computePayoutHt, type MarginLine, orderReference, refundFactorFor } from "@armurier/shared"
import { and, eq, gte, inArray, lt, notExists, type SQL, sql } from "drizzle-orm"
import { db } from "../db/client.js"
import { beneficiaryPayouts, orderLineCosts, orders, refunds } from "../db/schema.js"
import { lineKey } from "../margins/freeze.js"
import { PAID_ORDER_SQL } from "./paid-orders.js"

// Franck is paid a share of the margin (Franck and Fred, 2026-11-28): what the
// paid sales of the period earned once the cost, the charges and every third
// party's share are taken off, net of refunds.

export interface CommissionResult {
  ratePct: number
  /** The margin the rate applies to. */
  marginHt: number
  amount: number
  /** Paid sales the margin could not be computed for: counted as no margin. */
  missingCost: Array<{ orderId: string; reference: string; label: string }>
}

const paidOrderIds = (paid: SQL | undefined) => db.select({ id: orders.id }).from(orders).where(paid)

const LEGACY_ORDER_LABEL = "Commande antérieure au calcul sur la marge"

type Line = Awaited<ReturnType<typeof loadLines>>[number]
type Payout = Awaited<ReturnType<typeof loadPayouts>>[number]

const loadLines = (paid: SQL | undefined) =>
  db
    .select({
      orderId: orderLineCosts.orderId,
      variantId: orderLineCosts.variantId,
      printId: orderLineCosts.printId,
      label: orderLineCosts.label,
      saleHt: orderLineCosts.saleHt,
      costHt: orderLineCosts.costHt,
      chargesHt: orderLineCosts.chargesHt,
      afterSalesHt: orderLineCosts.afterSalesHt,
    })
    .from(orderLineCosts)
    .innerJoin(orders, eq(orders.id, orderLineCosts.orderId))
    .where(paid)

const loadPayouts = (paidIds: ReturnType<typeof paidOrderIds>) =>
  db
    .select({
      orderId: beneficiaryPayouts.orderId,
      variantId: beneficiaryPayouts.variantId,
      printId: beneficiaryPayouts.printId,
      baseHt: beneficiaryPayouts.baseHt,
      sharePct: beneficiaryPayouts.sharePct,
      amountHt: beneficiaryPayouts.amountHt,
      status: beneficiaryPayouts.status,
    })
    .from(beneficiaryPayouts)
    .where(inArray(beneficiaryPayouts.orderId, paidIds))

/** Each paid order's share left after refunds, in [0, 1]. */
async function loadRefundFactors(paid: SQL | undefined): Promise<Map<string, number>> {
  const rows = await db
    .select({
      orderId: orders.id,
      totalTtc: orders.totalTtc,
      refunded: sql<string>`coalesce(sum(${refunds.amountTtc}), 0)`,
    })
    .from(orders)
    .leftJoin(refunds, and(eq(refunds.orderId, orders.id), eq(refunds.status, "succeeded")))
    .where(paid)
    .groupBy(orders.id, orders.totalTtc)
  return new Map(rows.map((row) => [row.orderId, refundFactorFor(Number(row.totalTtc), Number(row.refunded))]))
}

/** Paid orders placed before the margin was frozen on orders: nothing to compute it from. */
const loadLegacyOrders = (paid: SQL | undefined) =>
  db
    .select({ orderId: orders.id })
    .from(orders)
    .where(and(paid, notExists(db.select().from(orderLineCosts).where(eq(orderLineCosts.orderId, orders.id)))))

const groupKey = (row: { orderId: string; variantId: string | null; printId: string | null }) =>
  `${row.orderId}:${lineKey(row)}`

/**
 * One margin line per article of an order. The same article may sit on two
 * lines, and a payout only names its article: both sides are summed per article
 * so a payout is taken off once, from the lines it belongs to.
 */
function marginLines(lines: Line[], payouts: Payout[], factors: Map<string, number>): MarginLine[] {
  const groups = new Map<string, MarginLine>()
  for (const line of lines) {
    const refundFactor = factors.get(line.orderId) ?? 0
    const group = groups.get(groupKey(line)) ?? {
      saleHt: 0,
      costHt: 0,
      chargesHt: 0,
      afterSalesHt: 0,
      payoutsHt: 0,
      refundFactor,
    }
    const costHt = line.costHt === null || group.costHt === null ? null : group.costHt + Number(line.costHt)
    groups.set(groupKey(line), {
      ...group,
      saleHt: group.saleHt + Number(line.saleHt),
      costHt,
      chargesHt: group.chargesHt + Number(line.chargesHt),
      afterSalesHt: group.afterSalesHt + Number(line.afterSalesHt),
    })
  }
  for (const payout of payouts) {
    const group = groups.get(groupKey(payout))
    if (group) group.payoutsHt += payoutAsItStands(payout, group.refundFactor)
  }
  return [...groups.values()]
}

/** A paid-out share is spent, whatever is refunded later; the rest shrinks with the refunds. */
function payoutAsItStands(payout: Payout, refundFactor: number): number {
  if (payout.status === "paid") return Number(payout.amountHt)
  return computePayoutHt(Number(payout.baseHt), Number(payout.sharePct), refundFactor)
}

function missingCost(lines: Line[], legacy: Array<{ orderId: string }>): CommissionResult["missingCost"] {
  const unknown = lines.filter((line) => line.costHt === null).map(({ orderId, label }) => ({ orderId, label }))
  const older = legacy.map(({ orderId }) => ({ orderId, label: LEGACY_ORDER_LABEL }))
  return [...unknown, ...older].map((sale) => ({ ...sale, reference: orderReference(sale.orderId) }))
}

/** The commission over the paid orders placed in `[from, to)`. */
export async function computeCommission(from: Date, to: Date, ratePct: number): Promise<CommissionResult> {
  const paid = and(gte(orders.createdAt, from), lt(orders.createdAt, to), PAID_ORDER_SQL)
  const [lines, payouts, factors, legacy] = await Promise.all([
    loadLines(paid),
    loadPayouts(paidOrderIds(paid)),
    loadRefundFactors(paid),
    loadLegacyOrders(paid),
  ])
  const { marginHt, amount } = commissionOnMargin(marginLines(lines, payouts, factors), ratePct)
  return { ratePct, marginHt, amount, missingCost: missingCost(lines, legacy) }
}
