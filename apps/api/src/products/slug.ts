// Story 12.16n — a product's page address is made from its name: Fred and
// Stéphane would not know what to type in a slug field.
import { RESERVED_PRODUCT_SLUGS, slugify } from "@armurier/shared"
import { eq, like, or } from "drizzle-orm"
import { db } from "../db/client.js"
import { isUniqueViolation } from "../db/errors.js"
import { products } from "../db/schema.js"

/** Leaves room for a "-NNN" suffix within the column's 255 characters. */
const BASE_LENGTH = 240
/** For a name with no letter or digit to make an address from. */
const FALLBACK = "produit"

/** The name as an address, numbered -2, -3… past those already taken or reserved. */
export async function freeProductSlug(name: string): Promise<string> {
  const base = slugify(name, BASE_LENGTH) || FALLBACK
  // A slug holds only [a-z0-9-], so `base` carries no LIKE wildcard.
  const rows = await db
    .select({ slug: products.slug })
    .from(products)
    .where(or(eq(products.slug, base), like(products.slug, `${base}-%`)))
  const taken = new Set([...rows.map((row) => row.slug), ...RESERVED_PRODUCT_SLUGS])
  let candidate = base
  for (let number = 2; taken.has(candidate); number += 1) candidate = `${base}-${number}`
  return candidate
}

/**
 * For `.catch` on a creation: another admin took the SKU or the address between
 * the check and the insert (two people saving the same name at once). null
 * then, for a 409 rather than a 500; anything else is rethrown.
 */
export function lostCreationRace(error: unknown): null {
  if (isUniqueViolation(error)) return null
  throw error
}
