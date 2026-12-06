// Europarm publishes its whole catalogue to resellers as one export (Excel, from
// its distributor area): product sheets, both prices, photos and the legal
// class are all in it, so nothing is crawled. This turns its rows into the
// collection's pivot format; the triage then works as for any supplier.
//
// Photos are public files on europarm.fr named in the export; product pages
// are reachable by the export's product id.

import { type CollectedProduct, collectedProductSchema, normaliseEan, parseBankAmount } from "@armurier/shared"

const SUPPLIER = "Europarm"
const ORIGIN = "https://europarm.fr"
const PHOTO_BASE = `${ORIGIN}/files/bibliotheque/photos-produits/`
const REQUIRED = ["ID produit", "Nom global", "Référence"] as const
const CATEGORY_LEVELS = ["Catégorie", "Sous catégorie", "Sous catégorie2"]
// The characteristics (calibre, energy…) sit between these two columns.
const FIRST_SPEC = "Code RGA"
const AFTER_SPECS = "Date de modification"
// Europarm's word for an article with no brand.
const NO_BRAND = "sans marque"

export interface ExportIssue {
  /** 1-based line in the export, as the client sees it in Excel. */
  line: number
  message: string
}

type Cell = (name: string) => string

function amount(raw: string): number | undefined {
  const value = parseBankAmount(raw)
  return Number.isFinite(value) && value > 0 ? value : undefined
}

function photos(cell: Cell, headers: string[]): string[] {
  return headers
    .filter((name) => /^Photo \d+$/.test(name))
    .map(cell)
    .filter(Boolean)
    .map((file) => PHOTO_BASE + encodeURIComponent(file))
}

function specs(cell: Cell, headers: string[]): Record<string, string> {
  const first = headers.indexOf(FIRST_SPEC)
  const end = headers.indexOf(AFTER_SPECS)
  if (first === -1 || end <= first) return {}
  const names = headers.slice(first, end)
  return Object.fromEntries(names.flatMap((name) => (cell(name) ? [[name, cell(name)]] : [])))
}

function toProduct(cell: Cell, headers: string[]): unknown {
  const brand = cell("Marque")
  return {
    supplier: SUPPLIER,
    supplierSku: cell("Référence"),
    ean: normaliseEan(cell("Code barres")) ?? undefined,
    name: cell("Nom global"),
    brand: brand && brand.toLowerCase() !== NO_BRAND ? brand : undefined,
    longDescription: cell("Description") || undefined,
    specs: specs(cell, headers),
    imageUrls: photos(cell, headers),
    sourceCategory: CATEGORY_LEVELS.map(cell).filter(Boolean).join(" > ") || undefined,
    supplierLegalClass: cell("Catégorie armes") || undefined,
    purchasePrice: amount(cell("Prix revendeur HT")),
    retailPriceTtc: amount(cell("Prix public conseillé TTC")),
    sourceUrl: cell("ID produit") ? `${ORIGIN}/fr/produit-${cell("ID produit")}` : "",
  }
}

/** The export's products, and the rows that could not become one. */
export function europarmProducts(table: string[][]): { products: CollectedProduct[]; issues: ExportIssue[] } {
  const headers = (table[0] ?? []).map((name) => name.trim())
  const missing = REQUIRED.filter((name) => !headers.includes(name))
  if (missing.length > 0) throw new Error(`Not the Europarm export: missing columns ${missing.join(", ")}`)

  const products: CollectedProduct[] = []
  const issues: ExportIssue[] = []
  table.slice(1).forEach((cells, index) => {
    const line = index + 2
    if (cells.every((value) => !value.trim())) return
    const cell: Cell = (name) => cells[headers.indexOf(name)]?.trim() ?? ""
    const parsed = collectedProductSchema.safeParse(toProduct(cell, headers))
    if (parsed.success) products.push(parsed.data)
    else issues.push({ line, message: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") })
  })
  return { products, issues }
}
