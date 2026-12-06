import { describe, expect, it } from "vitest"
import { europarmProducts } from "./europarm.js"

// The real export's first columns, in its order; characteristics follow
// "Code RGA" and stop at "Date de modification".
const HEADER = [
  "ID produit",
  "Nom global",
  "Référence",
  "Marque",
  "Code barres",
  "poids",
  "Disponibilité",
  "Prix revendeur HT",
  "Prix public conseillé TTC",
  "Prix public Promo conseillé TTC",
  "Division",
  "Catégorie",
  "Sous catégorie",
  "Sous catégorie2",
  "Nom article",
  "Description",
  "Catégorie armes",
  "Type d'article",
  "Photo 1",
  "Photo 2",
  "Photo 3",
  "Code RGA",
  "Calibre",
  "Coloris",
  "Date de modification",
  "Déstockage",
]

const row = (over: Record<string, string> = {}): string[] => {
  const values: Record<string, string> = {
    "ID produit": "37",
    "Nom global": "ASG Pistolet airsoft CZ75D Compact",
    Référence: "PR1200",
    Marque: "CZ",
    "Code barres": "5707843030403",
    Disponibilité: "20",
    "Prix revendeur HT": "20,80",
    "Prix public conseillé TTC": "43,00",
    Catégorie: "Airsoft",
    "Sous catégorie": "Répliques armes de poing",
    "Sous catégorie2": "Répliques à ressort",
    Description: "<p>La <strong>réplique</strong> CZ75D</p>",
    "Catégorie armes": "Vente libre",
    "Photo 1": "PR1200-07.jpg",
    "Photo 2": "PR1200 06.jpg",
    Calibre: "6 mm airsoft",
    Coloris: "Noir",
    "Date de modification": "2026-01-07 15:16:42",
    Déstockage: "0",
    ...over,
  }
  return HEADER.map((name) => values[name] ?? "")
}

describe("europarmProducts", () => {
  it("turns an export row into a collected product", () => {
    const { products, issues } = europarmProducts([HEADER, row()])
    expect(issues).toEqual([])
    expect(products).toEqual([
      {
        supplier: "Europarm",
        supplierSku: "PR1200",
        ean: "5707843030403",
        name: "ASG Pistolet airsoft CZ75D Compact",
        brand: "CZ",
        longDescription: "<p>La <strong>réplique</strong> CZ75D</p>",
        specs: { Calibre: "6 mm airsoft", Coloris: "Noir" },
        imageUrls: [
          "https://europarm.fr/files/bibliotheque/photos-produits/PR1200-07.jpg",
          "https://europarm.fr/files/bibliotheque/photos-produits/PR1200%2006.jpg",
        ],
        sourceCategory: "Airsoft > Répliques armes de poing > Répliques à ressort",
        supplierLegalClass: "Vente libre",
        purchasePrice: 20.8,
        retailPriceTtc: 43,
        sourceUrl: "https://europarm.fr/fr/produit-37",
      },
    ])
  })

  it("leaves out what the export does not really know", () => {
    const { products } = europarmProducts([
      HEADER,
      row({ Marque: "sans marque", "Code barres": "123", "Prix public conseillé TTC": "", "Sous catégorie2": "" }),
    ])
    expect(products[0]?.brand).toBeUndefined()
    // A barcode whose check digit fails is no EAN.
    expect(products[0]?.ean).toBeUndefined()
    expect(products[0]?.retailPriceTtc).toBeUndefined()
    expect(products[0]?.sourceCategory).toBe("Airsoft > Répliques armes de poing")
  })

  it("reports a row it cannot use instead of dropping it silently", () => {
    const { products, issues } = europarmProducts([HEADER, row({ Référence: "" }), row({ "ID produit": "" })])
    expect(products).toEqual([])
    expect(issues.map((issue) => issue.line)).toEqual([2, 3])
  })

  it("reads headers Excel left padded with spaces", () => {
    const padded = HEADER.map((name) => (name === "Référence" ? " Référence " : name))
    expect(europarmProducts([padded, row()]).products[0]?.supplierSku).toBe("PR1200")
  })

  it("refuses a file that is not the Europarm export", () => {
    expect(() => europarmProducts([["Code", "Prix"]])).toThrow(/Référence/)
  })
})
