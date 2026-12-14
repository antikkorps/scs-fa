import { isDefaultVariant } from "@armurier/shared"
import type { AdminProductVariant } from "~/types/admin-catalogue"
import { variantDescription } from "~/utils/cart"

/**
 * Story 12.16s: the variants the form lists. A lone « Standard » variant is how
 * a product without a choice to offer is sold: the form shows it as the
 * product's stock, not as a variant to manage.
 */
export function namedVariants(variants: AdminProductVariant[]): AdminProductVariant[] {
  const [only] = variants
  return variants.length === 1 && only && isDefaultVariant(only) ? [] : variants
}

/** The product's stock once it has variants: theirs, added up. */
export function variantsStock(variants: Array<{ stockQty: number | null }>): number {
  return variants.reduce((total, variant) => total + (Number(variant.stockQty) || 0), 0)
}

type NamedVariant = Parameters<typeof variantDescription>[0] & { skuVariant: string }

/** How a variant is offered to a buyer: every attribute it has, else its SKU. */
export function variantName(variant: NamedVariant): string {
  return variantDescription(variant) || variant.skuVariant
}
