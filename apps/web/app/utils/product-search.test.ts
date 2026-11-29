import { describe, expect, it } from "vitest"
import { matchingSearch } from "./product-search"

const ROWS = [
  { id: "1", name: "92 FS Inox", sku: "BER-92FS", brand: "Beretta", supplierSku: "BGM-00123" },
  { id: "2", name: "Lunette Réglable 3-9×40", sku: "LUN-39", brand: null, supplierSku: null },
  { id: "3", name: "Holster cuir", sku: "HOL-1", brand: "Radar", supplierSku: "CC-778" },
]

const ids = (rows: readonly { id: string }[]) => rows.map((row) => row.id)

// Story 12.16m: find a product among 1 880 without scrolling the whole list.
describe("matchingSearch", () => {
  it("keeps every row while nothing is typed", () => {
    expect(ids(matchingSearch(ROWS, "  "))).toEqual(["1", "2", "3"])
  })

  it("ignores case and accents", () => {
    expect(ids(matchingSearch(ROWS, "LUNETTE reglable"))).toEqual(["2"])
  })

  it("wants every word, each in any of the name, SKU, brand or supplier reference", () => {
    expect(ids(matchingSearch(ROWS, "beretta inox"))).toEqual(["1"])
    expect(ids(matchingSearch(ROWS, "beretta cuir"))).toEqual([])
  })

  it("finds a product by part of its SKU or supplier reference", () => {
    expect(ids(matchingSearch(ROWS, "92fs"))).toEqual(["1"])
    expect(ids(matchingSearch(ROWS, "00123"))).toEqual(["1"])
    expect(ids(matchingSearch(ROWS, "cc-778"))).toEqual(["3"])
  })

  it("reads 3-9×40 and 3-9x40 alike", () => {
    expect(ids(matchingSearch(ROWS, "3-9x40"))).toEqual(["2"])
  })

  it("still finds the supplier reference behind a very long name", () => {
    const long = { id: "9", name: "Carabine ".repeat(40), sku: "CAR-1", brand: "Sako", supplierSku: "BGM-99999" }
    expect(ids(matchingSearch([long], "99999"))).toEqual(["9"])
  })

  it("finds a reference typed without its dash", () => {
    expect(ids(matchingSearch(ROWS, "bgm00123"))).toEqual(["1"])
  })

  it("reads œ and æ as the oe and ae people type", () => {
    const eye = { id: "7", name: "Œilleton Cæsar", sku: "OE-1", brand: null, supplierSku: null }
    expect(ids(matchingSearch([eye], "oeilleton caesar"))).toEqual(["7"])
  })
})
