import { describe, expect, it } from "vitest"
import { regulationSummary } from "./regulation-summary.js"

// Story 12.16p: one line under the purchase, pointing to the rules below.
describe("regulationSummary", () => {
  it("names the category, the age and the documents of a regulated weapon", () => {
    expect(regulationSummary({ category: "C", minAge: 18, asksDocuments: true })).toBe(
      "Catégorie C · 18 ans · pièces requises",
    )
  })

  it("leaves out what the category does not ask", () => {
    expect(regulationSummary({ category: "D", minAge: null, asksDocuments: false })).toBe("Catégorie D")
  })

  it("says nothing for a product in free sale", () => {
    expect(regulationSummary({ category: "none", minAge: 18, asksDocuments: false })).toBeNull()
  })
})
