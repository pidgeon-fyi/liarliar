// docs/orders.md says how orders are sent.
export const SEND_TIMEOUT_S = Number(process.env.SEND_TIMEOUT_S) || 30;
export function send() {
  return process.env.MAIL_KEY;
}
