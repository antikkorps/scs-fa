// Spreadsheet reading for the imports (story 12.2): `.xlsx` or `.csv`, told
// apart by their bytes rather than by a file name the uploader controls. And
// the one catalogue sheet both the triage workbook (collection tool) and the
// catalogue export (story 12.4) write, so the two cannot drift.
//
// Exposed as the `@armurier/shared/spreadsheet` sub-path and deliberately NOT
// re-exported from the package index: it pulls in exceljs, which the web
// bundle must never carry.

import ExcelJS from "exceljs"
import {
  CATALOG_IMPORT_COLUMNS,
  type CatalogImportColumnKey,
  IMPORT_CHOICES,
  LEGAL_CATEGORY_CHOICES,
} from "./catalog-import.js"
import { fixC1, parseCsv } from "./csv.js"
import { assertZipWithinLimits, ZipLimitError } from "./zip-guard.js"

export class SpreadsheetError extends Error {}

export interface ReadSpreadsheetOptions {
  /** Worksheet to read in a workbook; the first one by default. */
  sheet?: string
  /** Refuse anything longer — an import is a bounded, reviewed batch. */
  maxRows?: number
  /** Refuse a workbook bigger than this once unzipped — the zip bomb guard. */
  maxUnzippedBytes?: number
}

const DEFAULT_MAX_ROWS = 20_000
// A 6 000-row supplier workbook unzips to ~12 MB: 20 000 rows fit with room.
const DEFAULT_MAX_UNZIPPED_BYTES = 100 * 1024 * 1024
const MAX_ZIP_ENTRIES = 1000
const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04]

const isZip = (bytes: Uint8Array) => ZIP_MAGIC.every((b, i) => bytes[i] === b)

/** One cell as the text a human reads in it. Formulas are never evaluated. */
function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return ""
  if (typeof value === "string") return value
  if (typeof value === "number") return String(value)
  if (typeof value === "boolean") return value ? "oui" : "non"
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  if ("richText" in value) return value.richText.map((r) => r.text).join("")
  if ("hyperlink" in value) return value.hyperlink
  // A formula: only the result Excel cached when it saved the file counts.
  if ("formula" in value || "sharedFormula" in value) {
    const result = (value as ExcelJS.CellFormulaValue).result
    return result === undefined || result === null || typeof result === "object"
      ? cellText(result as never)
      : String(result)
  }
  return ""
}

/** A sheet's cells as text, and the lines Excel hides (a filter, or a row hidden by hand). */
export interface SpreadsheetLayout {
  table: string[][]
  /** 1-based, the number Excel shows. Always empty for a CSV. */
  hiddenLines: number[]
}

async function loadWorksheet(bytes: Uint8Array, options: ReadSpreadsheetOptions): Promise<ExcelJS.Worksheet> {
  try {
    assertZipWithinLimits(bytes, {
      maxUnzippedBytes: options.maxUnzippedBytes ?? DEFAULT_MAX_UNZIPPED_BYTES,
      maxEntries: MAX_ZIP_ENTRIES,
    })
  } catch (err) {
    if (err instanceof ZipLimitError) throw new SpreadsheetError(err.message)
    throw err
  }
  const wb = new ExcelJS.Workbook()
  try {
    await wb.xlsx.load(bytes as unknown as ArrayBuffer)
  } catch {
    throw new SpreadsheetError("Unreadable workbook")
  }
  const ws = options.sheet ? wb.getWorksheet(options.sheet) : wb.worksheets[0]
  if (!ws) throw new SpreadsheetError(options.sheet ? `No sheet named "${options.sheet}"` : "Empty workbook")
  return ws
}

function rowCells(row: ExcelJS.Row): string[] {
  const cells: string[] = []
  for (let column = 1; column <= row.cellCount; column++) cells.push(cellText(row.getCell(column).value).trim())
  // Blank rows stay (as []) so a row's index is the number Excel shows.
  return cells.some((cell) => cell !== "") ? cells : []
}

async function readXlsx(bytes: Uint8Array, options: ReadSpreadsheetOptions): Promise<SpreadsheetLayout> {
  const ws = await loadWorksheet(bytes, options)
  const maxRows = options.maxRows ?? DEFAULT_MAX_ROWS
  if (ws.rowCount > maxRows) throw new SpreadsheetError(`Too many rows: ${maxRows} at most`)

  const table: string[][] = []
  const hidden: number[] = []
  for (let line = 1; line <= ws.rowCount; line++) {
    const row = ws.getRow(line)
    table.push(rowCells(row))
    if (row.hidden) hidden.push(line)
  }
  while (table.length > 0 && table.at(-1)?.length === 0) table.pop()
  return { table, hiddenLines: hidden.filter((line) => line <= table.length) }
}

function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes)
  } catch {
    // A CSV saved by a French Excel is Windows-1252, not UTF-8 — and Node
    // decodes its 0x80–0x9F range (’, €, œ…) as control characters.
    return fixC1(new TextDecoder("windows-1252").decode(bytes))
  }
}

/**
 * Read a spreadsheet upload into rows of text cells, with the lines Excel
 * hides. A zip is read as a workbook; anything else must be text and is read
 * as CSV.
 */
export async function readSpreadsheetLayout(
  bytes: Uint8Array,
  options: ReadSpreadsheetOptions = {},
): Promise<SpreadsheetLayout> {
  if (isZip(bytes)) return readXlsx(bytes, options)
  // NUL bytes do not occur in a CSV: this is some other binary format.
  if (bytes.includes(0)) throw new SpreadsheetError("Not a spreadsheet: expected .xlsx or .csv")
  const table = parseCsv(decodeText(bytes))
  const maxRows = options.maxRows ?? DEFAULT_MAX_ROWS
  if (table.length > maxRows) throw new SpreadsheetError(`Too many rows: ${maxRows} at most`)
  return { table, hiddenLines: [] }
}

/** Read a spreadsheet upload into rows of text cells. */
export async function readSpreadsheet(bytes: Uint8Array, options: ReadSpreadsheetOptions = {}): Promise<string[][]> {
  return (await readSpreadsheetLayout(bytes, options)).table
}

// --- Writing the catalogue sheet ----------------------------------------------

/** One row of the catalogue sheet, by column key; missing keys are blank. */
export type CatalogSheetRow = Partial<Record<CatalogImportColumnKey, string | number | null>>

const COLUMN_WIDTHS: Partial<Record<CatalogImportColumnKey, number>> = {
  import: 10,
  active: 8,
  proOnly: 11,
  supplier: 18,
  supplierSku: 16,
  ean: 15,
  name: 42,
  brand: 16,
  category: 24,
  legalCategory: 14,
  supplierLegalClass: 14,
  costPriceHt: 12,
  priceHt: 13,
  vatPct: 7,
  stockQty: 8,
  description: 40,
  longDescription: 30,
  imageUrls: 30,
  sourceCategory: 26,
  sourceUrl: 30,
  matchStatus: 16,
  sku: 14,
  duplicates: 30,
  version: 22,
}

/** Blank lines below the data that keep the drop-downs, for the products typed in by hand. */
const BLANK_ROWS_WITH_LISTS = 500

/** The choices the database knows, offered as drop-downs in the sheet. */
export interface CatalogSheetLists {
  categoryNames: string[]
  /** The declared suppliers (story 12.5); without it the column stays free text. */
  supplierNames?: string[]
  /** Story 12.15a — every category's subcategories, offered with « Aucune »; without it, free text. */
  subcategoryNames?: string[]
}

/**
 * Add the catalogue sheet to a workbook: every `CATALOG_IMPORT_COLUMNS` column,
 * frozen header, filters, money formats and the drop-downs (Importer, Actif,
 * Fournisseur, Catégorie légale, Catégorie). The lists taken from the database
 * live on a hidden sheet: they may exceed the 255 characters an inline list allows.
 */
export function addCatalogSheet(
  wb: ExcelJS.Workbook,
  name: string,
  rows: CatalogSheetRow[],
  { categoryNames, supplierNames = [], subcategoryNames = [] }: CatalogSheetLists,
): ExcelJS.Worksheet {
  const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1, xSplit: 6 }] })
  ws.columns = CATALOG_IMPORT_COLUMNS.map((c) => ({ header: c.header, key: c.key, width: COLUMN_WIDTHS[c.key] ?? 14 }))
  ws.getRow(1).font = { bold: true }
  for (const row of rows) ws.addRow(row)
  const last = rows.length + 1 + BLANK_ROWS_WITH_LISTS
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: CATALOG_IMPORT_COLUMNS.length } }

  const lists = wb.addWorksheet("Listes", { state: "veryHidden" })
  const fillListColumn = (column: number, values: string[]) => {
    values.forEach((value, index) => {
      lists.getCell(index + 1, column).value = value
    })
  }
  fillListColumn(1, categoryNames)
  fillListColumn(2, supplierNames)
  // Every category's together: Excel cannot narrow a list to the row's category
  // without formulas; the import refuses a subcategory of another category.
  const subcategoryChoices = subcategoryNames.length > 0 ? [...subcategoryNames, "Aucune"] : []
  fillListColumn(3, subcategoryChoices)
  const col = (key: CatalogImportColumnKey) => ws.getColumn(key).letter
  // exceljs supports range validations but its typings omit them.
  const validations = (ws as unknown as { dataValidations: { add(range: string, v: ExcelJS.DataValidation): void } })
    .dataValidations
  const list = (key: CatalogImportColumnKey, formula: string, prompt: string) => {
    validations.add(`${col(key)}2:${col(key)}${last}`, {
      type: "list",
      allowBlank: true,
      formulae: [formula],
      showErrorMessage: true,
      errorTitle: "Valeur non prévue",
      error: prompt,
    })
  }
  list("import", `"${IMPORT_CHOICES.join(",")}"`, "Répondez oui ou non.")
  list("active", `"${IMPORT_CHOICES.join(",")}"`, "Répondez oui, non, ou laissez vide.")
  list("proOnly", `"${IMPORT_CHOICES.join(",")}"`, "Oui : visible des seuls comptes pro validés. Vide : inchangé.")
  list("legalCategory", `"${LEGAL_CATEGORY_CHOICES.join(",")}"`, "Choisissez A, B, C, D ou Aucune.")
  if (supplierNames.length > 0)
    list(
      "supplier",
      `Listes!$B$1:$B$${supplierNames.length}`,
      "Choisissez un fournisseur de la liste. Un nouveau fournisseur se crée d'abord dans l'administration.",
    )
  if (categoryNames.length > 0)
    list("category", `Listes!$A$1:$A$${categoryNames.length}`, "Choisissez une catégorie de la liste.")
  if (subcategoryChoices.length > 0)
    list(
      "subcategory",
      `Listes!$C$1:$C$${subcategoryChoices.length}`,
      "Choisissez une sous-catégorie de la catégorie de la ligne, « Aucune », ou laissez vide.",
    )
  for (const key of ["costPriceHt", "priceHt"] as const) ws.getColumn(key).numFmt = "#,##0.00 €"
  return ws
}

/**
 * A complete catalogue workbook — the catalogue sheet plus a "Lisez-moi"
 * sheet — as `.xlsx` bytes, for callers that do not hold exceljs themselves.
 */
export async function writeCatalogWorkbook(options: {
  creator: string
  sheetName: string
  rows: CatalogSheetRow[]
  lists: CatalogSheetLists
  /** Lines of the read-me sheet; the first is its title. */
  readme: string[]
}): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  wb.creator = options.creator
  wb.created = new Date()
  addCatalogSheet(wb, options.sheetName, options.rows, options.lists)
  const readme = wb.addWorksheet("Lisez-moi")
  readme.getColumn(1).width = 130
  options.readme.forEach((line, i) => {
    readme.getCell(i + 1, 1).value = line
  })
  readme.getCell(1, 1).font = { bold: true, size: 14 }
  return Buffer.from(await wb.xlsx.writeBuffer())
}
