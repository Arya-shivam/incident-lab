import {db} from './schema.mjs';
export async function applyPayment({eventId, orderId, amountCents}) {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    // The receipt and its side effect commit together; unique event IDs arbitrate concurrent deliveries.
    const order = await client.query('SELECT id FROM webhook_orders WHERE id = $1 FOR UPDATE', [orderId]);
    if (!order.rowCount) throw Object.assign(new Error('Order not found'), {status: 404});
    const receipt = await client.query('INSERT INTO webhook_receipts(event_id, order_id, amount_cents) VALUES ($1,$2,$3) ON CONFLICT (event_id) DO NOTHING RETURNING event_id', [eventId, orderId, amountCents]);
    if (receipt.rowCount) await client.query('UPDATE webhook_orders SET total_cents = total_cents + $1 WHERE id = $2', [amountCents, orderId]);
    const result = await client.query('SELECT total_cents FROM webhook_orders WHERE id = $1', [orderId]);
    await client.query('COMMIT');
    return {accepted: true, orderId, totalCents: result.rows[0].total_cents};
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}
