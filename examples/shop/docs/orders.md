# Orders

A cart is kept 14 days after its last change (`CART_KEPT_DAYS`), and stock is held for
fifteen minutes (`HOLD_MS`) while the buyer pays. A cart holds at most 50 items (`MAX_ITEMS`).

The shop opens at 09:00 (`OPEN_FROM_HOUR`) and spends at most $5 a day on search (`DAILY_USD`).
A payment that hasn't arrived within `ORDER_WINDOW_MS` is cancelled.

| Variable | What | Default |
| --- | --- | --- |
| `MAX_ITEMS` | Items a cart holds | `40` |
