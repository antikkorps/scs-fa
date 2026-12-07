import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { convert } from "./convert.js"

let dir: string
const silent = () => {}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "convert-"))
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe("convert", () => {
  it("writes the products and the unusable rows next to each other", async () => {
    const file = join(dir, "export.csv")
    await writeFile(
      file,
      "ID produit;Nom global;Référence;Prix revendeur HT\n37;Réplique CZ75D;PR1200;20,80\n38;Sans référence;;5,00\n",
    )
    await convert(["europarm", file], dir, silent)
    const products = (await readFile(join(dir, "europarm.jsonl"), "utf8"))
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l))
    const errors = (await readFile(join(dir, "europarm.errors.jsonl"), "utf8"))
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l))
    expect(products).toMatchObject([{ supplierSku: "PR1200", purchasePrice: 20.8 }])
    expect(errors).toMatchObject([{ line: 3 }])
  })

  it("names the suppliers it knows when asked for another one", async () => {
    await expect(convert(["toro", "x.xlsx"], dir, silent)).rejects.toThrow(/suppliers: europarm/)
  })
})
