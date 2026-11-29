// Story 12.16m — search the admin product list as one types.
import { slugify } from "@armurier/shared"

export interface SearchableProduct {
  name: string
  sku: string
  brand: string | null
  supplierSku: string | null
}

/** Ligatures NFD leaves whole, and the "×" of "3-9×40", as people type them. */
const TYPED_AS = [
  [/œ/gi, "oe"],
  [/æ/gi, "ae"],
  [/×/g, "x"],
] as const

/** Case- and accent-free words, never cut short (slugify caps at 255 by default). */
function words(text: string): string[] {
  const typed = TYPED_AS.reduce((value, [pattern, plain]) => value.replace(pattern, plain), text)
  return slugify(typed, Number.POSITIVE_INFINITY).split("-").filter(Boolean)
}

/** Each field's words, plus the field run together so "bgm00123" finds "BGM-00123". */
function fieldText(field: string): string {
  const fieldWords = words(field)
  return `${fieldWords.join(" ")} ${fieldWords.join("")}`
}

// Built once per row: the list re-filters ~1 880 rows on every keystroke.
const haystacks = new WeakMap<SearchableProduct, string>()

function haystack(row: SearchableProduct): string {
  const known = haystacks.get(row)
  if (known !== undefined) return known
  const text = [row.name, row.sku, row.brand ?? "", row.supplierSku ?? ""].map(fieldText).join(" ")
  haystacks.set(row, text)
  return text
}

/** Rows holding every typed word, each anywhere in the name, SKU, brand or supplier reference. */
export function matchingSearch<Row extends SearchableProduct>(rows: readonly Row[], query: string): Row[] {
  const wanted = words(query)
  if (wanted.length === 0) return [...rows]
  return rows.filter((row) => {
    const text = haystack(row)
    return wanted.every((word) => text.includes(word))
  })
}
