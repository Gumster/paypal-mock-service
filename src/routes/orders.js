const { Router } = require('express');
const { v4: uuidv4 } = require('uuid');
const { orders } = require('../store');
const { requireBearerToken } = require('../middleware/auth');
const { idempotencyCheck } = require('../middleware/idempotency');
const { resolveCardScenario } = require('../utils/testCards');
const { buildDeclineResponse } = require('../utils/paypalResponses');
const { record, callerFromReq } = require('../db');

const router = Router();

function orderLinks(orderId, status) {
  const base = `http://localhost:${process.env.PORT || 3000}`;
  const links = [
    { href: `${base}/v2/checkout/orders/${orderId}`, rel: 'self', method: 'GET' },
  ];
  if (status === 'CREATED' || status === 'PAYER_ACTION_REQUIRED') {
    links.push({ href: `https://www.sandbox.paypal.com/checkoutnow?token=${orderId}`, rel: 'approve', method: 'GET' });
    links.push({ href: `${base}/v2/checkout/orders/${orderId}/capture`, rel: 'capture', method: 'POST' });
  }
  return links;
}

// POST /v2/checkout/orders
router.post('/', requireBearerToken, idempotencyCheck, (req, res) => {
  const { intent, purchase_units, payment_source } = req.body || {};

  if (!intent || !purchase_units?.length) {
    return res.status(400).json({
      name: 'INVALID_REQUEST',
      message: 'Request is not well-formed, syntactically incorrect, or violates schema.',
      details: [{ field: '/intent', issue: 'MISSING_REQUIRED_PARAMETER', description: 'intent and purchase_units are required.' }],
    });
  }

  const orderId = uuidv4().replace(/-/g, '').toUpperCase().slice(0, 17);
  const now = new Date().toISOString();

  const order = {
    id: orderId,
    intent: intent.toUpperCase(),
    status: 'CREATED',
    purchase_units: purchase_units.map((pu, i) => ({
      reference_id: pu.reference_id || `default_${i}`,
      amount: pu.amount,
      payee: pu.payee || { merchant_id: 'MOCK_MERCHANT_ID' },
      description: pu.description,
      soft_descriptor: pu.soft_descriptor,
      items: pu.items,
      shipping: pu.shipping,
    })),
    payment_source: payment_source || null,
    create_time: now,
    update_time: now,
    // Store card info internally for capture-time scenario resolution
    _cardNumber: payment_source?.card?.number || null,
  };

  orders.set(orderId, order);

  const pu0 = purchase_units[0];
  record({ order_id: orderId, type: 'order.created', amount: pu0?.amount?.value, currency: pu0?.amount?.currency_code, status: 'CREATED', ...callerFromReq(req) });

  const { _cardNumber, ...publicOrder } = order;
  res.status(201).json({ ...publicOrder, links: orderLinks(orderId, 'CREATED') });
});

// GET /v2/checkout/orders/:id
router.get('/:id', requireBearerToken, (req, res) => {
  const order = orders.get(req.params.id);
  if (!order) {
    return res.status(404).json({ name: 'RESOURCE_NOT_FOUND', message: 'The specified resource does not exist.', details: [{ issue: 'INVALID_RESOURCE_ID' }] });
  }
  const { _cardNumber, ...publicOrder } = order;
  res.json({ ...publicOrder, links: orderLinks(order.id, order.status) });
});

// POST /v2/checkout/orders/:id/capture
router.post('/:id/capture', requireBearerToken, idempotencyCheck, (req, res) => {
  const order = orders.get(req.params.id);
  if (!order) {
    return res.status(404).json({ name: 'RESOURCE_NOT_FOUND', message: 'The specified resource does not exist.', details: [{ issue: 'INVALID_RESOURCE_ID' }] });
  }

  if (order.status === 'COMPLETED') {
    return res.status(422).json({ name: 'UNPROCESSABLE_ENTITY', message: 'Order already captured.', details: [{ issue: 'ORDER_ALREADY_CAPTURED' }] });
  }

  if (order.status !== 'CREATED' && order.status !== 'APPROVED') {
    return res.status(422).json({ name: 'UNPROCESSABLE_ENTITY', message: `Cannot capture order in ${order.status} state.`, details: [{ issue: 'ORDER_NOT_APPROVED' }] });
  }

  // Resolve scenario from stored card number or body card number
  const cardNumber = req.body?.payment_source?.card?.number || order._cardNumber;
  const scenario = resolveCardScenario(cardNumber);

  if (scenario !== 'success') {
    const decline = buildDeclineResponse(scenario);
    const pu = order.purchase_units[0];
    record({ order_id: order.id, type: 'capture.declined', amount: pu?.amount?.value, currency: pu?.amount?.currency_code, status: 'DECLINED', error_issue: decline.details[0]?.issue, ...callerFromReq(req) });
    return res.status(decline.httpStatus).json({
      name: decline.name,
      message: decline.message,
      details: decline.details,
      ...(decline.links ? { links: decline.links } : {}),
    });
  }

  const now = new Date().toISOString();
  const captureId = uuidv4().replace(/-/g, '').toUpperCase().slice(0, 17);

  order.status = 'COMPLETED';
  order.update_time = now;
  const capturePu = order.purchase_units[0];
  record({ order_id: order.id, type: 'capture.completed', amount: capturePu?.amount?.value, currency: capturePu?.amount?.currency_code, status: 'COMPLETED', ...callerFromReq(req) });

  const captured = {
    id: order.id,
    status: 'COMPLETED',
    intent: order.intent,
    purchase_units: order.purchase_units.map((pu) => ({
      ...pu,
      payments: {
        captures: [{
          id: captureId,
          status: 'COMPLETED',
          amount: pu.amount,
          final_capture: true,
          seller_protection: { status: 'ELIGIBLE', dispute_categories: ['ITEM_NOT_RECEIVED', 'UNAUTHORIZED_TRANSACTION'] },
          seller_receivable_breakdown: {
            gross_amount: pu.amount,
            paypal_fee: { currency_code: pu.amount?.currency_code || 'USD', value: (parseFloat(pu.amount?.value || 0) * 0.029 + 0.30).toFixed(2) },
            net_amount: { currency_code: pu.amount?.currency_code || 'USD', value: (parseFloat(pu.amount?.value || 0) * 0.971 - 0.30).toFixed(2) },
          },
          create_time: now,
          update_time: now,
          links: [{ href: `http://localhost:${process.env.PORT || 3000}/v2/payments/captures/${captureId}`, rel: 'self', method: 'GET' }],
        }],
      },
    })),
    payer: { name: { given_name: 'Test', surname: 'Buyer' }, email_address: 'buyer@example.com', payer_id: 'MOCKPAYERID' },
    create_time: order.create_time,
    update_time: now,
    links: [{ href: `http://localhost:${process.env.PORT || 3000}/v2/checkout/orders/${order.id}`, rel: 'self', method: 'GET' }],
  };

  res.json(captured);
});

// POST /v2/checkout/orders/:id/authorize
router.post('/:id/authorize', requireBearerToken, idempotencyCheck, (req, res) => {
  const order = orders.get(req.params.id);
  if (!order) {
    return res.status(404).json({ name: 'RESOURCE_NOT_FOUND', message: 'The specified resource does not exist.', details: [{ issue: 'INVALID_RESOURCE_ID' }] });
  }

  if (order.status === 'COMPLETED') {
    return res.status(422).json({ name: 'UNPROCESSABLE_ENTITY', message: 'Order already authorized.', details: [{ issue: 'ORDER_ALREADY_AUTHORIZED' }] });
  }

  const cardNumber = req.body?.payment_source?.card?.number || order._cardNumber;
  const scenario = resolveCardScenario(cardNumber);

  if (scenario !== 'success') {
    const decline = buildDeclineResponse(scenario);
    const pu = order.purchase_units[0];
    record({ order_id: order.id, type: 'authorize.declined', amount: pu?.amount?.value, currency: pu?.amount?.currency_code, status: 'DECLINED', error_issue: decline.details[0]?.issue, ...callerFromReq(req) });
    return res.status(decline.httpStatus).json({ name: decline.name, message: decline.message, details: decline.details });
  }

  const now = new Date().toISOString();
  const authId = uuidv4().replace(/-/g, '').toUpperCase().slice(0, 17);

  order.status = 'COMPLETED';
  order.update_time = now;
  const authPu = order.purchase_units[0];
  record({ order_id: order.id, type: 'authorize.completed', amount: authPu?.amount?.value, currency: authPu?.amount?.currency_code, status: 'COMPLETED', ...callerFromReq(req) });

  res.json({
    id: order.id,
    status: 'COMPLETED',
    purchase_units: order.purchase_units.map((pu) => ({
      ...pu,
      payments: {
        authorizations: [{
          id: authId,
          status: 'CREATED',
          amount: pu.amount,
          expiration_time: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
          create_time: now,
          update_time: now,
          links: [
            { href: `http://localhost:${process.env.PORT || 3000}/v2/payments/authorizations/${authId}`, rel: 'self', method: 'GET' },
            { href: `http://localhost:${process.env.PORT || 3000}/v2/payments/authorizations/${authId}/capture`, rel: 'capture', method: 'POST' },
          ],
        }],
      },
    })),
    create_time: order.create_time,
    update_time: now,
  });
});

// PATCH /v2/checkout/orders/:id  (update order)
router.patch('/:id', requireBearerToken, (req, res) => {
  const order = orders.get(req.params.id);
  if (!order) {
    return res.status(404).json({ name: 'RESOURCE_NOT_FOUND', message: 'The specified resource does not exist.' });
  }
  if (order.status !== 'CREATED') {
    return res.status(422).json({ name: 'UNPROCESSABLE_ENTITY', message: 'Order cannot be patched in its current state.' });
  }

  // Apply JSON Patch operations (op: replace/add supported)
  const patches = Array.isArray(req.body) ? req.body : [];
  for (const patch of patches) {
    if (patch.op === 'replace' || patch.op === 'add') {
      const parts = patch.path.replace(/^\//, '').split('/');
      let target = order;
      for (let i = 0; i < parts.length - 1; i++) {
        target = target[parts[i]];
        if (!target) break;
      }
      if (target) target[parts[parts.length - 1]] = patch.value;
    }
  }
  order.update_time = new Date().toISOString();
  record({ order_id: order.id, type: 'order.updated', status: 'CREATED', ...callerFromReq(req) });

  res.status(204).end();
});

module.exports = router;
