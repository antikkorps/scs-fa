import { type DbExecutor, db } from "../db/client.js"
import { createPayoutsForOrder } from "../payouts/service.js"
import { freezeOrderLineCosts, type SoldLine } from "./freeze.js"

/**
 * Everything the money side needs from a freshly placed order, in its
 * transaction: what each line cost the shop, then what each third party will be
 * owed — the advisor's share is computed on that margin.
 */
export async function recordOrderFinancials(orderId: string, lines: SoldLine[], tx: DbExecutor = db): Promise<void> {
  const costs = await freezeOrderLineCosts(orderId, lines, tx)
  await createPayoutsForOrder(orderId, lines, costs, tx)
}
