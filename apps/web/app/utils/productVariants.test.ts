import { describe, expect, it } from "vitest"
import { variantName } from "./productVariants.js"

describe("variantName", () => {
  it("names a variant by every attribute it has, so two barrels of one length stay apart", () => {
    const variant = { skuVariant: "HUMBERT-1-4", finition: "Canon 51 cm", munition: "308 WIN", couleur: "NOIR" }
    expect(variantName(variant)).toBe("Canon 51 cm · 308 WIN · NOIR")
  })

  it("skips the attributes left empty", () => {
    expect(variantName({ skuVariant: "X-1", finition: null, munition: ".22 LR", couleur: null })).toBe(".22 LR")
  })

  it("falls back on the variant's SKU when it has no attribute", () => {
    expect(variantName({ skuVariant: "X-1", finition: null, munition: null, couleur: null })).toBe("X-1")
  })
})
