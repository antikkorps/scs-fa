import { round2 } from "./pricing.js"
import { resolveChargesHt } from "./profitability.js"

// What a sale actually earned, line by line, from the figures frozen when it was
// placed. Two people are paid on it (Franck and Fred, 2026-11-28):
//   - the advisor (Florian) on the line's margin;
//   - Franck, 5 % of the margin left once every third party has its share.
// The artist's share (Sylvain) stays on the selling price: the shop sells his
// prints on his behalf.

/** A sold line's figures, frozen at the sale (whole line, excl. VAT). */
export interface FrozenLineCost {
  /** What the customer paid for the line, VIP discount taken off. */
  saleHt: number
  /** Null when nobody had entered what the piece was bought for. */
  costHt: number | null
  chargesHt: number
  /** The after-sales provision taken on the line (Fred, 2026-11-29). */
  afterSalesHt: number
}

export interface ArticleCharges {
  chargesPct: number | null
  /** Per piece: a line of two carries it twice. */
  chargesAmountHt: number | null
  defaultChargesPct: number
}

/** The charges of a sold line, from its article's settings (story 11.10 rules). */
export function lineChargesHt(saleHt: number, qty: number, charges: ArticleCharges): number {
  if (charges.chargesAmountHt !== null) return round2(Math.max(charges.chargesAmountHt, 0) * qty)
  return resolveChargesHt(saleHt, { priceHt: saleHt, ...charges, chargesAmountHt: null })
}

/** Sale − cost − charges − after-sales provision; null while the cost is unknown. Negative on a loss. */
export function grossMarginHt(line: FrozenLineCost): number | null {
  if (line.costHt === null) return null
  return round2(line.saleHt - line.costHt - line.chargesHt - line.afterSalesHt)
}

/** What the advisor's share is computed on: the margin, never below zero. */
export function advisorBaseHt(line: FrozenLineCost): number {
  return Math.max(grossMarginHt(line) ?? 0, 0)
}

export interface MarginLine extends FrozenLineCost {
  /**
   * What the third parties are owed on the line as it stands: shrunk by the
   * refunds, except what was already handed over, which stays spent.
   */
  payoutsHt: number
  /** Share of the order that survived refunds, in [0, 1]. */
  refundFactor: number
}

export interface CommissionOnMargin {
  marginHt: number
  amount: number
}

/**
 * The commission over a set of sold lines. A line of unknown cost counts as no
 * margin. Losses offset gains over the period, but a commission is never negative.
 */
export function commissionOnMargin(lines: MarginLine[], ratePct: number): CommissionOnMargin {
  let marginHt = 0
  for (const line of lines) {
    const gross = grossMarginHt(line)
    if (gross !== null) marginHt += gross * line.refundFactor - line.payoutsHt
  }
  marginHt = round2(marginHt)
  return { marginHt, amount: round2((Math.max(marginHt, 0) * ratePct) / 100) }
}
