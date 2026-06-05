// Non-PayPal admin endpoints for test control
const { Router } = require('express');
const { orders, tokens, idempotencyCache } = require('../store');
const { clearAll } = require('../db');

const router = Router();

// Reset all in-memory state and transaction history — useful between test runs
router.post('/reset', (req, res) => {
  orders.clear();
  tokens.clear();
  idempotencyCache.clear();
  clearAll();
  res.json({ message: 'Mock store cleared.' });
});

// Inspect current orders
router.get('/orders', (req, res) => {
  res.json(Object.fromEntries(orders));
});

// Force an order into a specific status (e.g. APPROVED for redirect-based flows)
router.patch('/orders/:id/status', (req, res) => {
  const order = orders.get(req.params.id);
  if (!order) return res.status(404).json({ message: 'Order not found.' });
  const { status } = req.body;
  if (!status) return res.status(400).json({ message: 'status is required.' });
  order.status = status.toUpperCase();
  order.update_time = new Date().toISOString();
  res.json({ id: order.id, status: order.status });
});

module.exports = router;
