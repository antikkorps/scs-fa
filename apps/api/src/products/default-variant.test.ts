import { DEFAULT_VARIANT_LABEL } from "@armurier/shared"
import { asc, eq, like } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { buildApp } from "../app.js"
import { db } from "../db/client.js"
import { products, productVariants } from "../db/schema.js"
import { createAccount, deleteAccounts, type TestAccount } from "../test/account-fixtures.js"

const SUFFIX = "@default-variant.test"
const BASE = "/api/admin/products"
const PREFIX = "TESTDEFVAR-"

// Story 12.16s: Fred entered a quantity and the shop said « Rupture ». The cart
// buys a variant, the product's own stock was another figure: every product now
// has at least one variant, and the product's stock is the sum of its variants'.
describe("a product's stock lives in its variants", () => {
  let app: FastifyInstance
  let admin: TestAccount

  const send = (method: "POST" | "PATCH", url: string, payload: object) =>
    app.inject({ method, url, headers: { authorization: `Bearer ${admin.token}` }, payload })

  const create = (sku: string, extra: object = {}) =>
    send("POST", BASE, {
      sku: `${PREFIX}${sku}`,
      name: `Testdefvar ${sku}`,
      categorySlug: "aide-visee",
      legalCategory: "none",
      priceHt: 50,
      ...extra,
    })

  const variantsOf = (productId: string) =>
    db
      .select({ id: productVariants.id, finition: productVariants.finition, stockQty: productVariants.stockQty })
      .from(productVariants)
      .where(eq(productVariants.productId, productId))
      .orderBy(asc(productVariants.skuVariant))

  const productStock = async (productId: string) => {
    const [row] = await db.select({ stockQty: products.stockQty }).from(products).where(eq(products.id, productId))
    return row?.stockQty
  }

  const named = (suffix: string, finition: string, stockQty: number) => ({
    skuVariant: `${PREFIX}${suffix}`,
    finition,
    priceDeltaHt: 0,
    stockQty,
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

  it("gives a product created without variants one to buy, holding its stock", async () => {
    const res = await create("A", { stockQty: 7 })
    expect(res.statusCode, res.body).toBe(201)
    const id = res.json().data.id
    expect(await variantsOf(id)).toMatchObject([{ finition: DEFAULT_VARIANT_LABEL, stockQty: 7 }])
    expect(await productStock(id)).toBe(7)
  })

  it("moves that variant's stock when the form changes the product's", async () => {
    const id = (await create("B", { stockQty: 2 })).json().data.id
    const res = await send("PATCH", `${BASE}/${id}`, { stockQty: 12, variants: [] })
    expect(res.statusCode, res.body).toBe(200)
    expect(await variantsOf(id)).toMatchObject([{ finition: DEFAULT_VARIANT_LABEL, stockQty: 12 }])
    expect(await productStock(id)).toBe(12)
  })

  it("keeps the same variant, so a cart holding it stays valid", async () => {
    const id = (await create("C", { stockQty: 2 })).json().data.id
    const [before] = await variantsOf(id)
    await send("PATCH", `${BASE}/${id}`, { stockQty: 5, variants: [] })
    const [after] = await variantsOf(id)
    expect(after?.id).toBe(before?.id)
  })

  it("adds up the named variants, whatever stock the form sends for the product", async () => {
    const res = await create("D", { stockQty: 99, variants: [named("D-B", "Bronzée", 3), named("D-I", "Inox", 4)] })
    expect(res.statusCode, res.body).toBe(201)
    const id = res.json().data.id
    expect(await productStock(id)).toBe(7)
  })

  // A sale takes the stock off the variant: the product's figure, read by the
  // catalogue cards, must follow.
  it("follows a sale, and a cancelled one", async () => {
    const id = (await create("E", { stockQty: 4 })).json().data.id
    const [variant] = await variantsOf(id)
    await db
      .update(productVariants)
      .set({ stockQty: 3 })
      .where(eq(productVariants.id, variant?.id as string))
    expect(await productStock(id)).toBe(3)
    await db
      .update(productVariants)
      .set({ stockQty: 4 })
      .where(eq(productVariants.id, variant?.id as string))
    expect(await productStock(id)).toBe(4)
  })

  it("puts a default variant back when the form takes the last named one off", async () => {
    const id = (await create("F", { variants: [named("F-B", "Bronzée", 3)] })).json().data.id
    const res = await send("PATCH", `${BASE}/${id}`, { stockQty: 6, variants: [] })
    expect(res.statusCode, res.body).toBe(200)
    expect(await variantsOf(id)).toMatchObject([{ finition: DEFAULT_VARIANT_LABEL, stockQty: 6 }])
  })
})
