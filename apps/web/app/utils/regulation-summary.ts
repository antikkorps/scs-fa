import type { LegalCategoryCode } from "~/types/product"
import { isRegulated, legalCategoryLabel } from "./product"

interface RegulationFacts {
  category: LegalCategoryCode | null
  minAge: number | null
  /** Whether the buyer sends documents (not a pro, whose organisation was checked). */
  asksDocuments: boolean
}

/**
 * Story 12.16p: the rules of a regulated product in one line under the purchase
 * (« Catégorie C · 18 ans · pièces requises »); the detail sits further down.
 */
export function regulationSummary({ category, minAge, asksDocuments }: RegulationFacts): string | null {
  if (!isRegulated(category)) return null
  const parts = [legalCategoryLabel(category)]
  if (minAge) parts.push(`${minAge} ans`)
  if (asksDocuments) parts.push("pièces requises")
  return parts.join(" · ")
}
