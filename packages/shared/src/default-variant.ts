// Story 12.16s: the cart buys a variant, so every product has at least one. A
// product with no choice to offer (finish, calibre, colour) has a single
// « Standard » variant that holds its stock; the admin never sees it as such,
// only the product's « Stock » field. (`chk_variant_attrs` wants an attribute.)

export const DEFAULT_VARIANT_LABEL = "Standard"

export function defaultVariantSku(productSku: string): string {
  return `${productSku}-STD`
}

interface VariantAttributes {
  finition: string | null
  munition: string | null
  couleur: string | null
}

export function isDefaultVariant(variant: VariantAttributes): boolean {
  return variant.finition === DEFAULT_VARIANT_LABEL && !variant.munition && !variant.couleur
}
