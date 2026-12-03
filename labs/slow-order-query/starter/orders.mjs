export function buildOrderQuery({customerId, limit = 20}) {
  return {
    text: 'SELECT id, customer_id AS "customerId", status, total_cents AS "totalCents", created_at AS "createdAt" FROM orders WHERE customer_id::text = $1 ORDER BY created_at DESC, id DESC LIMIT $2',
    values: [String(customerId), limit]
  };
}
