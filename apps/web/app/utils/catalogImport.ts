// Presentation helpers of the catalogue import screen (story 12.2): labels and
// the filters of the preview table, kept out of the page so they can be tested.

import type { CatalogExportSupplier, CatalogImportAction, CatalogImportPreviewRow } from "~/types/admin"
import type { Severity } from "~/utils/status"

export const IMPORT_ACTION_META: Record<CatalogImportAction, { label: string; severity: Severity }> = {
  create: { label: "Création", severity: "ok" },
  update: { label: "Mise à jour", severity: "warn" },
  invalid: { label: "Erreur", severity: "bad" },
  skipped: { label: "Ignorée", severity: "muted" },
}

export const PREVIEW_FILTERS = [
  { key: "all", label: "Toutes" },
  { key: "invalid", label: "Erreurs" },
  { key: "warnings", label: "Avertissements" },
  { key: "create", label: "Créations" },
  { key: "update", label: "Mises à jour" },
] as const

export type PreviewFilter = (typeof PREVIEW_FILTERS)[number]["key"]

export function filterPreviewRows(rows: CatalogImportPreviewRow[], filter: PreviewFilter): CatalogImportPreviewRow[] {
  switch (filter) {
    case "all":
      return rows
    case "warnings":
      return rows.filter((r) => r.warnings.length > 0)
    default:
      return rows.filter((r) => r.action === filter)
  }
}

/** How many rows each filter would show — the counters on the filter chips. */
export function previewFilterCounts(rows: CatalogImportPreviewRow[]): Record<PreviewFilter, number> {
  return Object.fromEntries(PREVIEW_FILTERS.map((f) => [f.key, filterPreviewRows(rows, f.key).length])) as Record<
    PreviewFilter,
    number
  >
}

/** The per-supplier export choice: a supplier with no product yet gets a blank file to fill in. */
export function exportSupplierLabel(supplier: CatalogExportSupplier): string {
  if (supplier.products === 0) return `${supplier.name} (fichier vierge)`
  return `${supplier.name} (${plural(supplier.products, "produit")})`
}

/** The API's own message when it gives one (a refused file says why), else the fallback. */
export function apiErrorMessage(err: unknown, fallback: string): string {
  return (err as { data?: { message?: string } })?.data?.message ?? fallback
}

/** One kind of error of an import preview: how many rows have it, and one to look at. */
export interface ErrorKind {
  kind: string
  count: number
  firstLine: number
}

// The row's own values, taken out of a message so that rows with the same
// problem read as one kind. A quoted name that opens the message is the column.
const READ_VALUE = / \(lu : [^)]*\)/g
const DATE_TIME = /\d{2}\/\d{2}\/\d{4}[\s,à]*(\d{2}:\d{2}(:\d{2})?)?/g
const LINE_REFERENCE = /\bligne \d+/g
const QUOTED_VALUE = /(?<!^)« [^»]* »/g
const TRAILING_VALUE = / : \S+$/

function kindOf(message: string): string {
  return message
    .replace(READ_VALUE, "")
    .replace(DATE_TIME, "…")
    .replace(LINE_REFERENCE, "ligne …")
    .replace(QUOTED_VALUE, "« … »")
    .replace(TRAILING_VALUE, " : …")
}

/**
 * Fred, 2026-11-29: the errors of a preview counted by kind, most frequent first,
 * so 89 rows refused for the same reason read as one problem, not 89.
 */
export function errorKinds(rows: CatalogImportPreviewRow[]): ErrorKind[] {
  const kinds = new Map<string, ErrorKind>()
  for (const row of rows) {
    for (const kind of new Set(row.errors.map(kindOf))) {
      const known = kinds.get(kind)
      if (known) known.count += 1
      else kinds.set(kind, { kind, count: 1, firstLine: row.line })
    }
  }
  return [...kinds.values()].sort((left, right) => right.count - left.count || left.firstLine - right.firstLine)
}
