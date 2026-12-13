import { adminOrderQuerySchema, orderReferenceIdPrefix, uuidParamSchema } from "@armurier/shared"
import { and, count, desc, eq, ilike, inArray, ne, sql } from "drizzle-orm"
import type { FastifyPluginAsync } from "fastify"
import { orderHistory } from "../audit/history.js"
import { recordAuditEvent } from "../audit/record.js"
import { authenticate } from "../auth/authenticate.js"
import { requireBackOffice } from "../auth/require-role.js"
import { db } from "../db/client.js"
import { orders, paymentCarte, paymentVirement, refunds, users } from "../db/schema.js"
import {
  countDocumentsNeedingAttention,
  henrriDocumentsOfOrder,
  ordersNeedingAttention,
  retryOrderDocuments,
} from "../henrri/admin.js"
import { processHenrriDocument } from "../henrri/queue.js"
import { validationError } from "../http.js"
import { adminShippingView } from "../shipments/service.js"
import { paymentOverdue } from "./expiry.js"

// Row shape for the admin orders list: enough to triage without the full detail.
const LIST_FIELDS = {
  id: orders.id,
  createdAt: orders.createdAt,
  updatedAt: orders.updatedAt,
  legalVerificationStatus: orders.legalVerificationStatus,
  paymentStatus: orders.paymentStatus,
  shippingStatus: orders.shippingStatus,
  totalTtc: orders.totalTtc,
  itemsJson: orders.itemsJson,
  user: {
    id: users.id,
    email: users.email,
    firstname: users.firstname,
    lastname: users.lastname,
  },
} as const

// Admin orders dashboard API. Mounted under /api/admin/orders.
/** An order reference (`0B7D1F3E`) finds that order; any other text searches the customer's e-mail. */
function searchCondition(search: string) {
  const idPrefix = orderReferenceIdPrefix(search)
  if (idPrefix) return sql`${orders.id}::text LIKE ${`${idPrefix}%`}`
  return ilike(users.email, `%${search}%`)
}

export const adminOrderRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.addHook("preHandler", authenticate)
  fastify.addHook("preHandler", requireBackOffice)

  // GET /api/admin/orders/summary — headline counts for the dashboard overview.
  // Declared before `/:id` so "summary" is never parsed as an order id.
  fastify.get("/summary", async (_request, reply) => {
    const [[{ total }], byPayment, byLegal, invoicesNeedingAttention, [{ overduePayments }]] = await Promise.all([
      db.select({ total: count() }).from(orders),
      db.select({ status: orders.paymentStatus, n: count() }).from(orders).groupBy(orders.paymentStatus),
      // A cancelled order waits for nothing, documents included (story 12.9a).
      db
        .select({ status: orders.legalVerificationStatus, n: count() })
        .from(orders)
        .where(ne(orders.paymentStatus, "cancelled"))
        .groupBy(orders.legalVerificationStatus),
      countDocumentsNeedingAttention(),
      db.select({ overduePayments: count() }).from(orders).where(paymentOverdue()),
    ])

    const countWhere = (rows: Array<{ status: string; n: number }>, statuses: string[]) =>
      rows.filter((r) => statuses.includes(r.status)).reduce((sum, r) => sum + r.n, 0)

    return reply.code(200).send({
      data: {
        totalOrders: total,
        awaitingPayment: countWhere(byPayment, ["pending", "awaiting_transfer", "transfer_claimed"]),
        paid: countWhere(byPayment, ["received", "reconciled", "partially_refunded"]),
        refunded: countWhere(byPayment, ["refunded"]),
        docsToReview: countWhere(byLegal, ["pending", "docs_verifying"]),
        docsRejected: countWhere(byLegal, ["docs_rejected"]),
        invoicesNeedingAttention,
        overduePayments,
        byPaymentStatus: Object.fromEntries(byPayment.map((r) => [r.status, r.n])),
        byLegalStatus: Object.fromEntries(byLegal.map((r) => [r.status, r.n])),
      },
    })
  })

  // GET /api/admin/orders — all orders, newest first, filterable by status / customer email
  fastify.get("/", async (request, reply) => {
    const parsed = adminOrderQuerySchema.safeParse(request.query)
    if (!parsed.success) {
      return reply.code(400).send(validationError(parsed.error.issues))
    }
    const { paymentStatus, legalStatus, shippingStatus, invoices, payments, search, page, limit } = parsed.data

    const conditions = [
      paymentStatus ? eq(orders.paymentStatus, paymentStatus) : undefined,
      legalStatus ? eq(orders.legalVerificationStatus, legalStatus) : undefined,
      shippingStatus ? eq(orders.shippingStatus, shippingStatus) : undefined,
      invoices === "attention" ? inArray(orders.id, ordersNeedingAttention()) : undefined,
      payments === "overdue" ? paymentOverdue() : undefined,
      search ? searchCondition(search) : undefined,
    ].filter(Boolean)
    const where = conditions.length ? and(...conditions) : undefined

    const [{ total }] = await db
      .select({ total: count() })
      .from(orders)
      .innerJoin(users, eq(users.id, orders.userId))
      .where(where)

    const rows = await db
      .select(LIST_FIELDS)
      .from(orders)
      .innerJoin(users, eq(users.id, orders.userId))
      .where(where)
      .orderBy(desc(orders.createdAt))
      .limit(limit)
      .offset((page - 1) * limit)

    const data = rows.map(({ itemsJson, ...r }) => ({
      ...r,
      totalTtc: Number(r.totalTtc),
      itemCount: itemsJson.reduce((sum, i) => sum + i.qty, 0),
    }))

    return reply.code(200).send({
      data,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit), hasMore: page * limit < total },
    })
  })

  // GET /api/admin/orders/:id — full order detail with customer, payment buckets and refunds
  fastify.get("/:id", async (request, reply) => {
    const params = uuidParamSchema.safeParse(request.params)
    if (!params.success) {
      return reply.code(400).send(validationError(params.error.issues))
    }

    const [order] = await db
      .select({
        id: orders.id,
        createdAt: orders.createdAt,
        updatedAt: orders.updatedAt,
        legalVerificationStatus: orders.legalVerificationStatus,
        legalRejectionReason: orders.legalRejectionReason,
        paymentStatus: orders.paymentStatus,
        shippingStatus: orders.shippingStatus,
        shippingMethod: orders.shippingMethod,
        subtotalHt: orders.subtotalHt,
        vatAmount: orders.vatAmount,
        totalTtc: orders.totalTtc,
        vipDiscountAmount: orders.vipDiscountAmount,
        shippingCost: orders.shippingCost,
        shippingHt: orders.shippingHt,
        items: orders.itemsJson,
        shippingAddress: orders.shippingAddress,
        billingAddress: orders.billingAddress,
        // Story 12.8d — an order born of a pro quote.
        quoteRequestId: orders.quoteRequestId,
        paymentTerms: orders.paymentTerms,
        paymentDueAt: orders.paymentDueAt,
        chorusServiceCode: orders.chorusServiceCode,
        chorusCommitmentNumber: orders.chorusCommitmentNumber,
        // The customer's commitments, proof SCS may need (CGV, story 12.13c).
        termsVersion: orders.termsVersion,
        termsAcceptedAt: orders.termsAcceptedAt,
        adultDeclaredAt: orders.adultDeclaredAt,
        user: { id: users.id, email: users.email, firstname: users.firstname, lastname: users.lastname },
      })
      .from(orders)
      .innerJoin(users, eq(users.id, orders.userId))
      .where(eq(orders.id, params.data.id))
      .limit(1)
    if (!order) {
      return reply.code(404).send({ error: "NotFound", message: "Order not found" })
    }

    const [carte] = await db.select().from(paymentCarte).where(eq(paymentCarte.orderId, order.id)).limit(1)
    const [virement] = await db.select().from(paymentVirement).where(eq(paymentVirement.orderId, order.id)).limit(1)
    const orderRefunds = await db
      .select()
      .from(refunds)
      .where(eq(refunds.orderId, order.id))
      .orderBy(sql`${refunds.createdAt} DESC`)
    const shipping = await adminShippingView(order)
    // Story 12.8d — an order on invoice past its due date, still unpaid: SCS follows it up.
    const paymentLate =
      order.paymentTerms === "net30" &&
      order.paymentStatus === "pending" &&
      order.paymentDueAt !== null &&
      order.paymentDueAt.getTime() < Date.now()

    return reply.code(200).send({
      data: {
        ...order,
        paymentLate,
        subtotalHt: Number(order.subtotalHt),
        vatAmount: Number(order.vatAmount),
        totalTtc: Number(order.totalTtc),
        vipDiscountAmount: Number(order.vipDiscountAmount),
        shippingCost: Number(order.shippingCost),
        shippingHt: Number(order.shippingHt),
        payment: { carte: carte ?? null, virement: virement ?? null, refunds: orderRefunds },
        henrri: await henrriDocumentsOfOrder(order.id),
        ...shipping,
      },
    })
  })

  // GET /api/admin/orders/:id/history — the order's story, oldest first (story 12.7b).
  fastify.get("/:id/history", async (request, reply) => {
    const params = uuidParamSchema.safeParse(request.params)
    if (!params.success) {
      return reply.code(400).send(validationError(params.error.issues))
    }
    const [order] = await db.select({ id: orders.id }).from(orders).where(eq(orders.id, params.data.id)).limit(1)
    if (!order) {
      return reply.code(404).send({ error: "NotFound", message: "Order not found" })
    }
    return reply.code(200).send({ data: await orderHistory(order.id) })
  })

  // POST /api/admin/orders/:id/henrri/retry — put the order's blocked invoice or
  // credit notes back in the Henrri queue (story 12.6), and run them now when
  // Henrri is configured, so the admin sees the outcome straight away.
  fastify.post("/:id/henrri/retry", async (request, reply) => {
    const params = uuidParamSchema.safeParse(request.params)
    if (!params.success) {
      return reply.code(400).send(validationError(params.error.issues))
    }
    const [order] = await db.select({ id: orders.id }).from(orders).where(eq(orders.id, params.data.id)).limit(1)
    if (!order) {
      return reply.code(404).send({ error: "NotFound", message: "Order not found" })
    }

    const reset = await retryOrderDocuments(order.id)
    await recordAuditEvent({
      userId: request.user.sub,
      userRole: request.user.role,
      entityType: "order",
      entityId: order.id,
      orderId: order.id,
      action: "henrri.retry",
      newValue: { reset },
    })

    const client = fastify.henrri
    if (client) {
      for (const document of await henrriDocumentsOfOrder(order.id)) {
        await processHenrriDocument(client, document.id, request.log)
      }
    }
    return reply.code(200).send({ data: await henrriDocumentsOfOrder(order.id) })
  })
}
