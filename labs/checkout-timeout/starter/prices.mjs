export function buildPriceQuery({ marketId, sku, at }) {
  return {
    text: `WITH published_prices AS MATERIALIZED (
      SELECT DISTINCT ON (market_id, sku) market_id, sku, unit_cents
      FROM price_events
      WHERE effective_at <= $3
      ORDER BY market_id, sku, effective_at DESC, id DESC
    )
    SELECT unit_cents AS "unitCents" FROM published_prices WHERE market_id = $1 AND sku = $2`,
    values: [marketId, sku, at]
  };
}
