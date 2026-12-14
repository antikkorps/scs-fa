// @vitest-environment nuxt
import { mountSuspended } from "@nuxt/test-utils/runtime"
import { describe, expect, it } from "vitest"
import type { ProductVariant } from "~/types/product"
import ProductVariants from "./ProductVariants.vue"

const variant = (id: string, finition: string, munition: string): ProductVariant => ({
  id,
  skuVariant: `SKU-${id}`,
  finition,
  munition,
  couleur: "NOIR",
  stockQty: 1,
  priceDeltaHt: 0,
  priceHt: 1000,
  priceTtc: 1200,
})

describe("ProductVariants", () => {
  it("shows every attribute on each choice: two 57 cm barrels in two calibres read apart", async () => {
    const wrapper = await mountSuspended(ProductVariants, {
      props: {
        variants: [variant("a", "Canon 57 cm", "30-06 SPR"), variant("b", "Canon 57 cm", "308 WIN")],
        modelValue: "a",
      },
    })
    const labels = wrapper.findAll(".variants__opt").map((button) => button.text())
    expect(labels).toEqual(["Canon 57 cm · 30-06 SPR · NOIR", "Canon 57 cm · 308 WIN · NOIR"])
  })
})
