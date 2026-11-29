import { describe, expect, it } from "vitest"
import { advisorBaseHt, commissionOnMargin, grossMarginHt, lineChargesHt } from "./margin.js"

// A firearm sold 1 000 € HT, bought 750 € HT, with 50 € of charges.
const RIFLE = { saleHt: 1000, costHt: 750, chargesHt: 50, afterSalesHt: 0 }

describe("grossMarginHt", () => {
  it("takes the cost and the charges off the sale", () => {
    expect(grossMarginHt(RIFLE)).toBe(200)
  })

  // Fred, 2026-11-29: about 6 returns a year at 70 € HT, ~2 % of the turnover.
  it("takes the after-sales provision off too", () => {
    expect(grossMarginHt({ ...RIFLE, afterSalesHt: 20 })).toBe(180)
  })

  it("is unknown when nobody entered what the piece was bought for", () => {
    expect(grossMarginHt({ ...RIFLE, costHt: null })).toBeNull()
  })

  it("goes negative on a piece sold at a loss", () => {
    expect(grossMarginHt({ ...RIFLE, costHt: 1100 })).toBe(-150)
  })
})

// Florian advises the shop and is paid on what the sale earns, not on its price.
describe("advisorBaseHt", () => {
  it("is the margin of the line", () => {
    expect(advisorBaseHt(RIFLE)).toBe(200)
  })

  it("comes after the after-sales provision", () => {
    expect(advisorBaseHt({ ...RIFLE, afterSalesHt: 20 })).toBe(180)
  })

  it("is nothing on a loss, or while the cost is unknown", () => {
    expect(advisorBaseHt({ ...RIFLE, costHt: 1100 })).toBe(0)
    expect(advisorBaseHt({ ...RIFLE, costHt: null })).toBe(0)
  })
})

// Franck is paid 5 % of what is left once Florian and Sylvain have their share.
describe("commissionOnMargin", () => {
  const sold = { ...RIFLE, payoutsHt: 20, refundFactor: 1 }

  it("is the rate applied to the margin left after the payouts", () => {
    expect(commissionOnMargin([sold], 5)).toEqual({ marginHt: 180, amount: 9 })
  })

  it("counts a line of unknown cost as no margin", () => {
    expect(commissionOnMargin([sold, { ...sold, costHt: null }], 5)).toEqual({ marginHt: 180, amount: 9 })
  })

  it("shrinks a partly refunded sale in proportion, and drops a refunded one", () => {
    const half = { ...sold, payoutsHt: 10, refundFactor: 0.5 }
    const gone = { ...sold, payoutsHt: 0, refundFactor: 0 }
    expect(commissionOnMargin([half, gone], 5)).toEqual({ marginHt: 90, amount: 4.5 })
  })

  // Money already handed to Florian is gone, whatever the customer gets back later.
  it("takes off a payout as it stands, not shrunk again by the refund", () => {
    const paidThenHalfRefunded = { ...sold, payoutsHt: 20, refundFactor: 0.5 }
    expect(commissionOnMargin([paidThenHalfRefunded], 5)).toEqual({ marginHt: 80, amount: 4 })
  })

  it("lets a loss offset a gain, but never owes a negative commission", () => {
    const loss = { saleHt: 100, costHt: 400, chargesHt: 0, afterSalesHt: 0, payoutsHt: 0, refundFactor: 1 }
    expect(commissionOnMargin([sold, loss], 5)).toEqual({ marginHt: -120, amount: 0 })
  })

  it("is nothing over a period without sales", () => {
    expect(commissionOnMargin([], 5)).toEqual({ marginHt: 0, amount: 0 })
  })
})

// The article's charges, frozen on a sold line: the product form sets them per piece.
describe("lineChargesHt", () => {
  const none = { chargesPct: null, chargesAmountHt: null, defaultChargesPct: 4 }

  it("multiplies a flat amount by the quantity", () => {
    expect(lineChargesHt(1900, 2, { ...none, chargesAmountHt: 50 })).toBe(100)
  })

  it("takes a percentage of what the line sold for", () => {
    expect(lineChargesHt(1900, 2, { ...none, chargesPct: 10 })).toBe(190)
  })

  it("falls back to the default only when the article says nothing", () => {
    expect(lineChargesHt(1000, 1, none)).toBe(40)
    expect(lineChargesHt(1000, 1, { ...none, chargesPct: 0 })).toBe(0)
  })
})
