import { like } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { buildApp } from "../app.js"
import { db } from "../db/client.js"
import { products } from "../db/schema.js"
import { createAccount, deleteAccounts, type TestAccount } from "../test/account-fixtures.js"

const SUFFIX = "@auto-slug.test"
const BASE = "/api/admin/products"
const PREFIX = "TESTAUTOSLUG-"

// Story 12.16n: Fred and Stéphane would not know what to put in a slug, so the
// page address is made from the name, and kept free.
describe("a product's page address made from its name", () => {
  let app: FastifyInstance
  let admin: TestAccount

  const create = (sku: string, name: string, extra: object = {}) =>
    app.inject({
      method: "POST",
      url: BASE,
      headers: { authorization: `Bearer ${admin.token}` },
      payload: {
        sku: `${PREFIX}${sku}`,
        name,
        categorySlug: "aide-visee",
        legalCategory: "none",
        priceHt: 50,
        ...extra,
      },
    })

  const cleanup = async () => {
    await db.delete(products).where(like(products.sku, `${PREFIX}%`))
    await deleteAccounts(SUFFIX)
  }

  beforeAll(async () => {
    app = await buildApp()
    await app.ready()
    await cleanup()
    admin = await createAccount(app, SUFFIX, { role: "admin" })
  })

  afterAll(async () => {
    await cleanup()
    await app.close()
  })

  it("is the name, lower-cased and without accents", async () => {
    const res = await create("A", "Testautoslug Lunette Réglable 3-9×40")
    expect(res.statusCode, res.body).toBe(201)
    expect(res.json().data.slug).toBe("testautoslug-lunette-reglable-3-9-40")
  })

  it("takes the next free number when the name is already used", async () => {
    await create("B1", "Testautoslug Holster")
    const second = await create("B2", "Testautoslug Holster")
    const third = await create("B3", "Testautoslug Holster")
    expect(second.json().data.slug).toBe("testautoslug-holster-2")
    expect(third.json().data.slug).toBe("testautoslug-holster-3")
  })

  it("never takes an address a boutique page already uses", async () => {
    const res = await create("C", "Catégorie")
    expect(res.statusCode, res.body).toBe(201)
    expect(res.json().data.slug).toBe("categorie-2")
  })

  it("still refuses a slug given by hand that is already taken", async () => {
    await create("D1", "Testautoslug Bretelle")
    const res = await create("D2", "Autre", { slug: "testautoslug-bretelle" })
    expect(res.statusCode).toBe(409)
  })

  it("takes the address itself when only a numbered one exists", async () => {
    await create("E1", "Testautoslug Fourreau")
    await db
      .update(products)
      .set({ slug: "testautoslug-fourreau-2" })
      .where(like(products.sku, `${PREFIX}E1`))
    const res = await create("E2", "Testautoslug Fourreau")
    expect(res.json().data.slug).toBe("testautoslug-fourreau")
  })

  it("falls back on « produit » for a name with no letter or digit", async () => {
    const res = await create("F", "« … »")
    expect(res.statusCode, res.body).toBe(201)
    expect(res.json().data.slug).toMatch(/^produit(-\d+)?$/)
  })

  it("cuts a long name short, leaving room for a number", async () => {
    const res = await create("G", `Testautoslug ${"carabine ".repeat(26)}`)
    expect(res.json().data.slug.length).toBeLessThanOrEqual(240)
  })

  it("answers 409, never 500, when two people create the same name at once", async () => {
    const codes = await Promise.all(
      ["H1", "H2", "H3", "H4", "H5"].map((sku) => create(sku, "Testautoslug Course").then((res) => res.statusCode)),
    )
    expect(codes.filter((code) => code !== 201 && code !== 409)).toEqual([])
    expect(codes).toContain(201)
  })
})
