import { describe, expect, it } from "vitest"
import { DEFAULT_VARIANT_LABEL, defaultVariantSku, isDefaultVariant } from "./default-variant.js"

// Story 12.16s: a product without a choice to offer still sells one variant.
describe("the default variant", () => {
  it("is named after the product's SKU", () => {
    expect(defaultVariantSku("BGM-00123")).toBe("BGM-00123-STD")
  })

  it("is the one labelled « Standard », and nothing else", () => {
    expect(isDefaultVariant({ finition: DEFAULT_VARIANT_LABEL, munition: null, couleur: null })).toBe(true)
    expect(isDefaultVariant({ finition: DEFAULT_VARIANT_LABEL, munition: "9 mm", couleur: null })).toBe(false)
    expect(isDefaultVariant({ finition: "Bronzée", munition: null, couleur: null })).toBe(false)
  })
})
