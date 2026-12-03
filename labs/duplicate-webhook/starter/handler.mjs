import {db} from './schema.mjs';
export async function applyPayment({eventId, orderId, amountCents}) {
  const result = await db.query('UPDATE webhook_orders SET total_cents = total_cents + $1 WHERE id = $2 RETURNING id, total_cents', [amountCents, orderId]);
  if (!result.rowCount) throw Object.assign(new Error('Order not found'), {status: 404});
  return {accepted: true, orderId, totalCents: result.rows[0].total_cents};
}
