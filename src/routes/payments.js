// /v2/payments — captures, refunds, authorizations
const { Router } = require('express');
const { v4: uuidv4 } = require('uuid');
const { requireBearerToken } = require('../middleware/auth');
const { idempotencyCheck } = require('../middleware/idempotency');
const { record, callerFromReq } = require('../db');

const router = Router();

// In-memory stores local to this module
const captures = new Map();
const refunds = new Map();
const authorizations = new Map();

// GET /v2/payments/captures/:id
router.get('/captures/:id', requireBearerToken, (req, res) => {
  const capture = captures.get(req.params.id);
  if (!capture) return res.status(404).json({ name: 'RESOURCE_NOT_FOUND', message: 'Capture not found.' });
  res.json(capture);
});

// POST /v2/payments/captures/:id/refund
router.post('/captures/:id/refund', requireBearerToken, idempotencyCheck, (req, res) => {
  const captureId = req.params.id;
  const { amount, note_to_payer, invoice_id } = req.body || {};
  const now = new Date().toISOString();
  const refundId = uuidv4().replace(/-/g, '').toUpperCase().slice(0, 17);

  const refund = {
    id: refundId,
    status: 'COMPLETED',
    amount: amount || { currency_code: 'USD', value: '0.00' },
    note_to_payer: note_to_payer || '',
    invoice_id: invoice_id || '',
    seller_payable_breakdown: {
      gross_amount: amount,
      paypal_fee_in_receivable_currency: { currency_code: amount?.currency_code || 'USD', value: '0.00' },
      net_amount_breakdown: [],
      net_amount: amount,
      total_refunded_amount: amount,
    },
    create_time: now,
    update_time: now,
    links: [
      { href: `http://localhost:${process.env.PORT || 3000}/v2/payments/refunds/${refundId}`, rel: 'self', method: 'GET' },
      { href: `http://localhost:${process.env.PORT || 3000}/v2/payments/captures/${captureId}`, rel: 'up', method: 'GET' },
    ],
  };

  refunds.set(refundId, refund);
  record({ order_id: captureId, type: 'refund.completed', amount: amount?.value, currency: amount?.currency_code, status: 'REFUNDED', ...callerFromReq(req) });
  res.status(201).json(refund);
});

// GET /v2/payments/refunds/:id
router.get('/refunds/:id', requireBearerToken, (req, res) => {
  const refund = refunds.get(req.params.id);
  if (!refund) return res.status(404).json({ name: 'RESOURCE_NOT_FOUND', message: 'Refund not found.' });
  res.json(refund);
});

// GET /v2/payments/authorizations/:id
router.get('/authorizations/:id', requireBearerToken, (req, res) => {
  const auth = authorizations.get(req.params.id);
  if (!auth) return res.status(404).json({ name: 'RESOURCE_NOT_FOUND', message: 'Authorization not found.' });
  res.json(auth);
});

// POST /v2/payments/authorizations/:id/capture
router.post('/authorizations/:id/capture', requireBearerToken, idempotencyCheck, (req, res) => {
  const authId = req.params.id;
  const { amount, invoice_id, note_to_payer, final_capture = true } = req.body || {};
  const now = new Date().toISOString();
  const captureId = uuidv4().replace(/-/g, '').toUpperCase().slice(0, 17);

  const capture = {
    id: captureId,
    status: 'COMPLETED',
    amount,
    invoice_id,
    note_to_payer,
    final_capture,
    create_time: now,
    update_time: now,
    links: [{ href: `http://localhost:${process.env.PORT || 3000}/v2/payments/captures/${captureId}`, rel: 'self', method: 'GET' }],
  };

  captures.set(captureId, capture);
  record({ order_id: authId, type: 'capture.completed', amount: amount?.value, currency: amount?.currency_code, status: 'COMPLETED', ...callerFromReq(req) });
  res.status(201).json(capture);
});

// POST /v2/payments/authorizations/:id/void
router.post('/authorizations/:id/void', requireBearerToken, (req, res) => {
  record({ order_id: req.params.id, type: 'authorization.voided', status: 'VOIDED', ...callerFromReq(req) });
  res.status(204).end();
});

// POST /v2/payments/authorizations/:id/reauthorize
router.post('/authorizations/:id/reauthorize', requireBearerToken, idempotencyCheck, (req, res) => {
  const authId = uuidv4().replace(/-/g, '').toUpperCase().slice(0, 17);
  const now = new Date().toISOString();
  const reauth = { id: authId, status: 'CREATED', amount: req.body?.amount, expiration_time: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(), create_time: now, update_time: now };
  record({ order_id: req.params.id, type: 'authorization.reauthorized', amount: req.body?.amount?.value, currency: req.body?.amount?.currency_code, status: 'CREATED', ...callerFromReq(req) });
  res.status(201).json(reauth);
});

module.exports = router;
