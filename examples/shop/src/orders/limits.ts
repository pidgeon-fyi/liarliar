const MINUTE = 60_000;

/** How long a cart lives (docs/orders.md). Raised from 14 days last week. */
export const CART_KEPT_DAYS = 21;
/** How long stock is held while the buyer pays. */
export const HOLD_MS = 15 * MINUTE;
/** Items a cart holds; MAX_ITEMS overrides it. */
export const MAX_ITEMS = Number(process.env.MAX_ITEMS ?? 40);
/** What search may cost a day. */
export const DAILY_USD = 5;
/** When the shop opens. */
export const OPEN_FROM_HOUR = 9;
/** How long a refund waits before it is paid. */
export const REFUND_WAIT_DAYS = 30;
