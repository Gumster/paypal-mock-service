const { idempotencyCache } = require('../store');

// Replays the cached response for duplicate requests sharing the same PayPal-Request-Id.
function idempotencyCheck(req, res, next) {
  const key = req.headers['paypal-request-id'];
  if (!key) return next();

  if (idempotencyCache.has(key)) {
    const cached = idempotencyCache.get(key);
    return res.status(cached.status).json(cached.body);
  }

  // Wrap res.json to cache the first response
  const originalJson = res.json.bind(res);
  res.json = (body) => {
    idempotencyCache.set(key, { status: res.statusCode, body });
    return originalJson(body);
  };

  next();
}

module.exports = { idempotencyCheck };
