import { describe, expect, it } from "vitest"
import { SIGNATURES } from "./signatures"

describe("SIGNATURES", () => {
  it("lists the collection, then Gun Art, each leading to its own section", () => {
    expect(SIGNATURES.map((signature) => [signature.key, signature.to])).toEqual([
      ["collection", "/armes-historiques"],
      ["gunart", "/gun-art"],
    ])
  })

  // Story 12.16g (Franck, 2026-12-06): « Armes de collection » became « Armes historiques ».
  it("names the collection firearms « Armes historiques »", () => {
    const collection = SIGNATURES.find((signature) => signature.key === "collection")
    expect([collection?.label, collection?.shortLabel]).toEqual(["Armes historiques", "Historiques"])
  })

  it("gives each a pitch and two ways in, so both panels behave alike", () => {
    for (const signature of SIGNATURES) {
      expect(signature.lede.length).toBeGreaterThan(0)
      expect(signature.ctas).toHaveLength(2)
    }
  })

  it("leads Gun Art to the artist before the gallery", () => {
    const gunArt = SIGNATURES.find((signature) => signature.key === "gunart")
    expect(gunArt?.ctas.map((cta) => cta.to)).toEqual(["/gun-art/artiste", "/gun-art"])
  })
})
