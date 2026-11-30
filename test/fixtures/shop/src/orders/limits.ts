import { DAY, MINUTE } from '../time';

/** docs/orders.md */
export const CART_KEPT_DAYS = 14;
export const HOLD_MS = 15 * MINUTE;
export const RETRY_AFTER_MS = 2 * DAY;
export const MAX_ITEMS = Number(process.env.MAX_ITEMS ?? 40);
export const OPEN_FROM_HOUR = 9;
export const DISCOUNT = 0.25;
export const DAILY_USD = 5;
export const BATCH = 12;
export const RULE = { days: 7, sure: 0.85 } as const;
export const REGION = process.env.SHOP_REGION?.trim() || 'eu-west';
export const RETRIES = 3;
export const REFUND_WAIT_DAYS = 30;
export const PAGE_SIZE = 30;
