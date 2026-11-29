import { describe, expect, it } from "vitest"
import type { CatalogImportPreviewRow } from "~/types/admin"
import { errorKinds, exportSupplierLabel, filterPreviewRows, previewFilterCounts } from "./catalogImport"

const row = (over: Partial<CatalogImportPreviewRow>): CatalogImportPreviewRow => ({
  line: 2,
  action: "create",
  errors: [],
  warnings: [],
  supplier: "BGM",
  supplierSku: "A",
  name: "x",
  sku: "BGM-A",
  images: 0,
  ...over,
})

const rows = [
  row({ line: 2 }),
  row({ line: 3, action: "invalid", errors: ["Nom manquant"] }),
  row({ line: 4, action: "update", warnings: ["Catégorie légale en base (none)…"] }),
  row({ line: 5, action: "update" }),
]

describe("filterPreviewRows", () => {
  it("filters on the action, and on the presence of warnings", () => {
    expect(filterPreviewRows(rows, "all")).toHaveLength(4)
    expect(filterPreviewRows(rows, "invalid").map((r) => r.line)).toEqual([3])
    expect(filterPreviewRows(rows, "update").map((r) => r.line)).toEqual([4, 5])
    expect(filterPreviewRows(rows, "warnings").map((r) => r.line)).toEqual([4])
  })

  it("counts every filter at once", () => {
    expect(previewFilterCounts(rows)).toEqual({ all: 4, invalid: 1, warnings: 1, create: 1, update: 2 })
  })
})

describe("exportSupplierLabel (story 12.5)", () => {
  it("counts a supplier's products, and calls an empty one's file what it is: blank", () => {
    expect(exportSupplierLabel({ id: "s1", name: "BGM", products: 1200 })).toBe("BGM (1\u202f200 produits)")
    expect(exportSupplierLabel({ id: "s2", name: "Toro", products: 0 })).toBe("Toro (fichier vierge)")
  })
})

// Fred, 2026-11-29: 89 rows in error read one by one hid that they all had the same problem.
describe("errorKinds", () => {
  it("counts the rows per kind of error, the most frequent first", () => {
    const rows = [
      row({ line: 2, action: "invalid", errors: ["Catégorie légale obligatoire : elle n'est jamais déduite"] }),
      row({ line: 3, action: "invalid", errors: ["Catégorie inconnue : « Fusils »"] }),
      row({ line: 4, action: "invalid", errors: ["Catégorie légale obligatoire : elle n'est jamais déduite"] }),
      row({
        line: 5,
        action: "invalid",
        errors: ["Catégorie inconnue : « Optiques »", "Catégorie légale obligatoire : elle n'est jamais déduite"],
      }),
    ]
    expect(errorKinds(rows)).toEqual([
      { kind: "Catégorie légale obligatoire : elle n'est jamais déduite", count: 3, firstLine: 2 },
      { kind: "Catégorie inconnue : « … »", count: 2, firstLine: 3 },
    ])
  })

  it("puts together what only the line number tells apart", () => {
    const rows = [
      row({ line: 7, action: "invalid", errors: ["Doublon de la ligne 3 (même fournisseur et même référence)"] }),
      row({ line: 9, action: "invalid", errors: ["Doublon de la ligne 4 (même fournisseur et même référence)"] }),
    ]
    expect(errorKinds(rows)).toEqual([
      { kind: "Doublon de la ligne … (même fournisseur et même référence)", count: 2, firstLine: 7 },
    ])
  })

  // Each kind is the message with the row's own values taken out.
  it.each([
    ["Catégorie inconnue : « Fusils »", "Catégorie inconnue : « … »"],
    ["La catégorie « gun-art » a son propre écran", "La catégorie « … » a son propre écran"],
    ["« Importer » doit valoir oui ou non (lu : « peut-être »)", "« Importer » doit valoir oui ou non"],
    ["Nom : formule non évaluée « =A1&B1 »", "Nom : formule non évaluée « … »"],
    ["Nom : 255 caractères au plus", "Nom : 255 caractères au plus"],
    ["SKU déjà utilisé par un autre produit : BGM-00123", "SKU déjà utilisé par un autre produit : …"],
    [
      "Fiche modifiée dans l'administration le 29/11/2026 14:05:03, après cet export : ré-exportez le catalogue",
      "Fiche modifiée dans l'administration le …, après cet export : ré-exportez le catalogue",
    ],
    [
      "Catégorie légale obligatoire : elle n'est jamais déduite automatiquement",
      "Catégorie légale obligatoire : elle n'est jamais déduite automatiquement",
    ],
  ])("reads « %s » as « %s »", (message, kind) => {
    expect(errorKinds([row({ action: "invalid", errors: [message] })])[0]?.kind).toBe(kind)
  })

  it("is empty without an error", () => {
    expect(errorKinds([row({})])).toEqual([])
  })
})
