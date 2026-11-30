# Orders

A cart is kept 14 days after its last change (`CART_KEPT_DAYS`). Stock is held for
fifteen minutes (`HOLD_MS`) while the buyer pays; a failed payment is retried after two days
(`RETRY_AFTER_MS`), three times at most (`RETRIES`).

A cart holds at most 50 items (`MAX_ITEMS`). The shop opens at 09:00 (`OPEN_FROM_HOUR`), takes
25% off in a sale (`DISCOUNT`) and spends at most `DAILY_USD` ($5) a day on search.

Orders go out in batches of `BATCH` (12); a match within 7 days (`RULE.days`) at 0.9 or more
(`RULE.sure`) is the same order. Sending gives up after about 45 seconds (`SEND_TIMEOUT_S`).

`ORDER_WINDOW_MS` was renamed to `HOLD_MS`. `LEGACY_LIMIT` decides nothing.

```ts
const NOT_A_CLAIM = 99; // `CART_KEPT_DAYS` 99
```

On 26 Nov 2026 we chose 3 retries.

| Variable | What | Default |
| --- | --- | --- |
| `MAX_ITEMS` | Items a cart holds | `40` |
| `SHOP_REGION` | Where orders are kept | `eu-central` |
| `SEND_TIMEOUT_S` | Seconds before sending gives up | `30` (a slow mail server) |
