export function buildPriceQuery({ marketId, sku, at }) {
  return {
    text: `SELECT unit_cents AS "unitCents"
      FROM price_events
      WHERE market_id = $1 AND sku = $2 AND effective_at <= $3
      ORDER BY effective_at DESC, id DESC
      LIMIT 1`,
    values: [marketId, sku, at]
  };
}
