import { DEFAULT_VARIANT_LABEL } from "@armurier/shared"
import { asc, eq, like } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { buildApp } from "../app.js"
import { db } from "../db/client.js"
import { orders, products, productVariants } from "../db/schema.js"
import { releaseOrderInventory } from "../orders/inventory.js"
import { decrementVariantStock } from "../orders/placement.js"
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
    if (admin) await db.delete(orders).where(eq(orders.userId, admin.id))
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

  // The trigger locks the product's row behind each variant a sale moves. Two
  // sales taking variants of one product in opposite orders must queue, not
  // deadlock (Postgres would abort one of them: a 500 at checkout).
  it("lets two sales on variants of one product queue instead of deadlocking", async () => {
    const res = await create("G", { variants: [named("G-A", "Bronzée", 5), named("G-B", "Inox", 5)] })
    const [first, second] = await variantsOf(res.json().data.id)
    const line = (variant: { id: string } | undefined) => ({ variantId: variant?.id as string, qty: 1, sku: "x" })
    const userId = admin.id
    let release: () => void = () => {}
    const holding = new Promise<void>((resolve) => {
      release = resolve
    })

    const saleOne = db.transaction(async (tx) => {
      await decrementVariantStock(tx, [line(first)], userId)
      await holding
      await decrementVariantStock(tx, [line(second)], userId)
    })
    await new Promise((resolve) => setTimeout(resolve, 100))
    const saleTwo = db.transaction(async (tx) => {
      await decrementVariantStock(tx, [line(second), line(first)], userId)
    })
    await new Promise((resolve) => setTimeout(resolve, 200))
    release()

    await expect(Promise.all([saleOne, saleTwo])).resolves.toBeDefined()
    expect(await productStock(res.json().data.id)).toBe(6)
  })

  it("gives the stock back on a cancellation, in the same order", async () => {
    const res = await create("H", { variants: [named("H-A", "Bronzée", 1), named("H-B", "Inox", 1)] })
    const [first, second] = await variantsOf(res.json().data.id)
    const lines = [
      { variantId: second?.id as string, qty: 1, name: "x", priceHt: 1, sku: "x" },
      { variantId: first?.id as string, qty: 1, name: "x", priceHt: 1, sku: "x" },
    ]
    await db.transaction((tx) => releaseOrderInventory(tx, "00000000-0000-0000-0000-000000000000", lines as never))
    expect(await productStock(res.json().data.id)).toBe(4)
  })

  // Once sold, the « Standard » variant is on an order and cannot be deleted;
  // Fred never sees it, so he could neither zero nor remove it.
  it("lets a sold product get named variants, keeping its « Standard » one out of sale", async () => {
    const res = await create("I", { stockQty: 3 })
    const { id, slug } = res.json().data
    const [standard] = await variantsOf(id)
    await db.insert(orders).values({
      userId: admin.id,
      itemsJson: [{ variantId: standard?.id, qty: 1, priceHt: 50, name: "Testdefvar I" }] as never,
      subtotalHt: "50.00",
      vatAmount: "0.00",
      totalTtc: "60.00",
    })

    const patched = await send("PATCH", `${BASE}/${id}`, { published: true, variants: [named("I-B", "Bronzée", 2)] })
    expect(patched.statusCode, patched.body).toBe(200)
    expect(await variantsOf(id)).toMatchObject([
      { finition: "Bronzée", stockQty: 2 },
      { finition: DEFAULT_VARIANT_LABEL, stockQty: 0 },
    ])
    expect(await productStock(id)).toBe(2)

    // The shop offers the named variants only.
    const page = await app.inject({ method: "GET", url: `/api/products/slug/${slug}` })
    expect(page.json().variants.map((variant: { finition: string }) => variant.finition)).toEqual(["Bronzée"])
  })
})
