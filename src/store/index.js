// In-memory stores — reset on server restart
const tokens = new Map();     // token → { clientId, expiresAt }
const orders = new Map();     // orderId → order object
const idempotencyCache = new Map(); // key → response body

module.exports = { tokens, orders, idempotencyCache };
