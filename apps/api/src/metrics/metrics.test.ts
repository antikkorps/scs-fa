import { randomUUID } from "node:crypto"
import { CURRENT_RGPD_CONSENT_VERSION, orderReference } from "@armurier/shared"
import { hash } from "@node-rs/argon2"
import { inArray, like } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { buildApp } from "../app.js"
import { db } from "../db/client.js"
import {
  auditLogs,
  beneficiaries,
  beneficiaryPayouts,
  legalDocuments,
  orderLineCosts,
  orders,
  refunds,
  users,
} from "../db/schema.js"
import { signIn } from "../test/sign-in.js"

// Test data lives in a historical window (March 2025) so the period filter
// isolates it from every other suite's `now`-dated rows on the shared database.
const PREFIX = "metrics-test"
const PASSWORD = "MotDePasseTresLong123!"
const ADMIN_EMAIL = `${PREFIX}-admin@${PREFIX}.local`
const CUSTOMER_EMAIL = `${PREFIX}-cust@${PREFIX}.local`
const FROM = "2025-03-01"
const TO = "2025-03-31"

type ItemsJson = (typeof orders.$inferInsert)["itemsJson"]
const ITEMS: ItemsJson = [
  {
    qty: 1,
    priceHt: 100,
    name: "X",
    sku: `${PREFIX}-x`,
    category: "arme-longue",
    legalCategory: "B",
    requiresPaymentVirement: true,
  },
]

describe("admin metrics API (Story 7.3)", () => {
  let app: FastifyInstance
  let adminToken: string
  let customerToken: string
  let customerId: string
  let unknownCostOrder: string
  let advisorId: string

  async function cleanup() {
    const userIds = db
      .select({ id: users.id })
      .from(users)
      .where(like(users.email, `${PREFIX}%`))
    const orderIds = db.select({ id: orders.id }).from(orders).where(inArray(orders.userId, userIds))
    await db.delete(refunds).where(inArray(refunds.orderId, orderIds))
    await db.delete(legalDocuments).where(inArray(legalDocuments.userId, userIds))
    await db.delete(auditLogs).where(inArray(auditLogs.userId, userIds))
    await db.delete(orders).where(inArray(orders.userId, userIds))
    await db.delete(users).where(like(users.email, `${PREFIX}%`))
    await db.delete(beneficiaries).where(like(beneficiaries.slug, `${PREFIX}%`))
  }

  /** The figures frozen on an order's only line when it was placed. */
  async function freezeLine(
    orderId: string,
    line: { saleHt: string; costHt: string | null; chargesHt: string; afterSalesHt?: string; variantId?: string },
  ) {
    await db.insert(orderLineCosts).values({ orderId, label: `Article ${orderId.slice(0, 4)}`, qty: 1, ...line })
  }

  /** What the advisor is owed on one line of an order. */
  async function payout(
    orderId: string,
    line: { variantId?: string; baseHt: string; amountHt: string; paid?: boolean },
  ) {
    await db.insert(beneficiaryPayouts).values({
      orderId,
      beneficiaryId: advisorId,
      variantId: line.variantId ?? null,
      label: "Article",
      sharePct: "10.00",
      baseHt: line.baseHt,
      amountHt: line.amountHt,
      status: line.paid ? "paid" : "due",
    })
  }

  async function makeUser(email: string, role: "customer" | "admin") {
    const passwordHash = await hash(PASSWORD, { memoryCost: 19_456, timeCost: 2, parallelism: 1 })
    const [u] = await db
      .insert(users)
      .values({
        email,
        passwordHash,
        role,
        firstname: "Test",
        lastname: role,
        rgpdConsentAt: new Date(),
        rgpdConsentVersion: CURRENT_RGPD_CONSENT_VERSION,
      })
      .returning({ id: users.id })
    const login = await signIn(app, { email, password: PASSWORD })
    return { id: u.id, token: login.json().accessToken as string }
  }

  async function insertOrder(totalTtc: string, paymentStatus: string, isoDate: string) {
    const [o] = await db
      .insert(orders)
      .values({
        userId: customerId,
        itemsJson: ITEMS,
        subtotalHt: totalTtc,
        vatAmount: "0.00",
        totalTtc,
        // biome-ignore lint/suspicious/noExplicitAny: enum string injected directly in tests
        paymentStatus: paymentStatus as any,
        createdAt: new Date(`${isoDate}T12:00:00.000Z`),
      })
      .returning({ id: orders.id })
    return o.id
  }

  async function insertRefund(orderId: string, amountTtc: string, status: "succeeded" | "failed") {
    await db.insert(refunds).values({ orderId, channel: "carte", amountTtc, status, currency: "EUR" })
  }

  async function insertDoc(opts: {
    status: "approved" | "rejected" | "pending"
    uploadedAt: string
    verifiedAt?: string
    deadline: string
  }) {
    await db.insert(legalDocuments).values({
      userId: customerId,
      docType: "cni",
      s3Key: `legal-documents/${customerId}/${opts.uploadedAt}.pdf`,
      s3Url: `memory://x`,
      mimeType: "application/pdf",
      fileSize: 100,
      scanStatus: "clean",
      verificationStatus: opts.status,
      uploadedAt: new Date(`${opts.uploadedAt}T00:00:00.000Z`),
      verifiedAt: opts.verifiedAt ? new Date(opts.verifiedAt) : null,
      verificationDeadline: new Date(`${opts.deadline}T00:00:00.000Z`),
    } as typeof legalDocuments.$inferInsert)
  }

  beforeAll(async () => {
    app = await buildApp()
    await app.ready()
    await cleanup()
    const admin = await makeUser(ADMIN_EMAIL, "admin")
    adminToken = admin.token
    const customer = await makeUser(CUSTOMER_EMAIL, "customer")
    customerId = customer.id
    customerToken = customer.token

    // Revenue / funnel orders (March 2025) + one outside the window
    const a = await insertOrder("240.00", "received", "2025-03-10")
    const b = await insertOrder("100.00", "reconciled", "2025-03-12")
    const f = await insertOrder("200.00", "partially_refunded", "2025-03-11")
    const pending = await insertOrder("60.00", "pending", "2025-03-15")
    const refunded = await insertOrder("500.00", "refunded", "2025-03-20")
    const outside = await insertOrder("1000.00", "received", "2025-01-05") // outside the period
    unknownCostOrder = b

    // Margins: a earns 96 (4 of after-sales provision), f earns 80 of which the
    // advisor takes 10 %, b's cost is unknown. The unpaid, refunded and
    // out-of-period sales count for nothing.
    await freezeLine(a, { saleHt: "200.00", costHt: "100.00", chargesHt: "0.00", afterSalesHt: "4.00" })
    await freezeLine(b, { saleHt: "100.00", costHt: null, chargesHt: "0.00" })
    await freezeLine(f, { saleHt: "160.00", costHt: "60.00", chargesHt: "20.00" })
    for (const id of [pending, refunded, outside]) {
      await freezeLine(id, { saleHt: "50.00", costHt: "0.00", chargesHt: "0.00" })
    }
    const [advisor] = await db
      .insert(beneficiaries)
      .values({ slug: `${PREFIX}-flo`, name: "Florian", kind: "advisor", defaultSharePct: "10.00" })
      .returning({ id: beneficiaries.id })
    advisorId = advisor.id
    // Settled after the refund: the amount is shrunk, the base and rate are not.
    await payout(f, { baseHt: "80.00", amountHt: "6.00" })

    await insertRefund(a, "40.00", "succeeded")
    await insertRefund(f, "50.00", "succeeded")
    await insertRefund(b, "20.00", "failed") // ignored

    // Legal SLA: one decided within deadline, one late, one pending+overdue
    await insertDoc({
      status: "approved",
      uploadedAt: "2025-03-05",
      verifiedAt: "2025-03-05T10:00:00.000Z",
      deadline: "2025-03-07",
    })
    await insertDoc({
      status: "rejected",
      uploadedAt: "2025-03-06",
      verifiedAt: "2025-03-10T00:00:00.000Z",
      deadline: "2025-03-08",
    })
    await insertDoc({ status: "pending", uploadedAt: "2025-03-01", deadline: "2025-03-03" })
  })

  afterAll(async () => {
    await cleanup()
    await app.close()
  })

  const get = (url: string, token = adminToken) =>
    app.inject({ method: "GET", url, headers: { authorization: `Bearer ${token}` } })

  it("requires the admin role (403 customer, 401 anonymous)", async () => {
    expect((await get("/api/admin/metrics", customerToken)).statusCode).toBe(403)
    expect((await app.inject({ method: "GET", url: "/api/admin/metrics" })).statusCode).toBe(401)
  })

  it("computes the net revenue over the period", async () => {
    const { data } = (await get(`/api/admin/metrics?from=${FROM}&to=${TO}`)).json()
    expect(data.revenue).toMatchObject({ grossTtc: 540, refundedTtc: 90, netTtc: 450, paidOrders: 3 })
  })

  // Franck and Fred, 2026-11-28: Franck is paid 5 % of the margin, once the
  // advisor has his share — not 5 % of the takings.
  it("computes the 5 % commission on the margin left after the advisor, net of refunds", async () => {
    const { data } = (await get(`/api/admin/metrics?from=${FROM}&to=${TO}`)).json()
    // a: (100 − 4 of after-sales) × 200/240 left = 80 ; f: (80 − 8) × 150/200 left = 54.
    expect(data.commission).toMatchObject({ ratePct: 5, marginHt: 134, amount: 6.7 })
  })

  it("lists the paid sales whose purchase price was unknown, counted as no margin", async () => {
    const { data } = (await get(`/api/admin/metrics?from=${FROM}&to=${TO}`)).json()
    expect(data.commission.missingCost).toEqual([
      {
        orderId: unknownCostOrder,
        reference: orderReference(unknownCostOrder),
        label: `Article ${unknownCostOrder.slice(0, 4)}`,
      },
    ])
  })

  // April 2025, a window of its own: the cases the March figures do not cover.
  describe("commission edge cases", () => {
    const APRIL = "from=2025-04-01&to=2025-04-30"
    const [rifle, scope, knife] = [randomUUID(), randomUUID(), randomUUID()]
    let legacy: string

    beforeAll(async () => {
      // The same rifle on two lines, each with its own payout; a scope nobody is owed on.
      const twice = await insertOrder("600.00", "received", "2025-04-02")
      await freezeLine(twice, { variantId: rifle, saleHt: "200.00", costHt: "100.00", chargesHt: "0.00" })
      await freezeLine(twice, { variantId: rifle, saleHt: "100.00", costHt: "50.00", chargesHt: "0.00" })
      await freezeLine(twice, { variantId: scope, saleHt: "200.00", costHt: "100.00", chargesHt: "0.00" })
      await payout(twice, { variantId: rifle, baseHt: "100.00", amountHt: "10.00" })
      await payout(twice, { variantId: rifle, baseHt: "50.00", amountHt: "5.00" })
      // Florian was paid 10, then the customer got half the order back.
      const refundedAfter = await insertOrder("120.00", "partially_refunded", "2025-04-03")
      await freezeLine(refundedAfter, { variantId: knife, saleHt: "100.00", costHt: "0.00", chargesHt: "0.00" })
      await payout(refundedAfter, { variantId: knife, baseHt: "100.00", amountHt: "10.00", paid: true })
      await insertRefund(refundedAfter, "60.00", "succeeded")
      // Placed before the margin was frozen on orders: nothing to compute it from.
      legacy = await insertOrder("240.00", "received", "2025-04-04")
    })

    it("matches each payout to its own line, even with the same article twice", async () => {
      const { data } = (await get(`/api/admin/metrics?${APRIL}`)).json()
      // (100 − 10) + (50 − 5) + 100 = 235 ; then 100 × ½ − 10 already paid = 40.
      expect(data.commission).toMatchObject({ marginHt: 275, amount: 13.75 })
    })

    it("lists a paid order placed before the margin was frozen, rather than dropping it", async () => {
      const { data } = (await get(`/api/admin/metrics?${APRIL}`)).json()
      expect(data.commission.missingCost).toEqual([
        { orderId: legacy, reference: orderReference(legacy), label: "Commande antérieure au calcul sur la marge" },
      ])
    })
  })

  it("computes the order funnel and conversion", async () => {
    const { data } = (await get(`/api/admin/metrics?from=${FROM}&to=${TO}`)).json()
    expect(data.funnel).toMatchObject({
      totalOrders: 5,
      paidOrders: 3,
      pendingOrders: 1,
      refundedOrders: 1,
      failedOrders: 0,
      conversionPct: 60,
    })
  })

  it("computes legal SLA performance", async () => {
    const { data } = (await get(`/api/admin/metrics?from=${FROM}&to=${TO}`)).json()
    expect(data.legalSla).toMatchObject({ reviewed: 2, withinSla: 1, withinSlaPct: 50, avgReviewHours: 53 })
    expect(data.legalSla.pendingOverdue).toBeGreaterThanOrEqual(1)
  })

  it("returns a daily revenue timeseries (paid gross, oldest first)", async () => {
    const { data } = (await get(`/api/admin/metrics?from=${FROM}&to=${TO}`)).json()
    expect(data.timeseries).toEqual([
      { date: "2025-03-10", grossTtc: 240 },
      { date: "2025-03-11", grossTtc: 200 },
      { date: "2025-03-12", grossTtc: 100 },
    ])
  })

  it("defaults to a trailing window when no dates are given (200)", async () => {
    const res = await get("/api/admin/metrics")
    expect(res.statusCode).toBe(200)
    expect(res.json().data).toHaveProperty("revenue")
  })

  it("rejects an inverted period (400)", async () => {
    expect((await get("/api/admin/metrics?from=2025-03-31&to=2025-03-01")).statusCode).toBe(400)
  })
})
