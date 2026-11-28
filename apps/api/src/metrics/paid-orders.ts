import { PAID_PAYMENT_STATUSES } from "@armurier/shared"
import { inArray } from "drizzle-orm"
import { orders } from "../db/schema.js"

type PaymentStatus = NonNullable<(typeof orders.$inferSelect)["paymentStatus"]>

/** Orders that count as a completed sale, filtered in SQL rather than pulled into JS. */
export const PAID_ORDER_SQL = inArray(orders.paymentStatus, PAID_PAYMENT_STATUSES as PaymentStatus[])
