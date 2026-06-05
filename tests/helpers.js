const request = require('supertest');

// Use an in-memory SQLite database for all tests so the file on disk is never touched.
process.env.DB_PATH = ':memory:';

const app = require('../src/app');
const { tokens, orders, idempotencyCache } = require('../src/store');
const { clearAll } = require('../src/db');

function resetState() {
  tokens.clear();
  orders.clear();
  idempotencyCache.clear();
  clearAll();
}

async function getToken(clientId = 'test-client', secret = 'test-secret') {
  const credentials = Buffer.from(`${clientId}:${secret}`).toString('base64');
  const res = await request(app)
    .post('/v1/oauth2/token')
    .set('Authorization', `Basic ${credentials}`)
    .set('Content-Type', 'application/x-www-form-urlencoded')
    .send('grant_type=client_credentials');
  return res.body.access_token;
}

async function createOrder(token, amount = '10.00', currency = 'USD', intent = 'CAPTURE') {
  const res = await request(app)
    .post('/v2/checkout/orders')
    .set('Authorization', `Bearer ${token}`)
    .send({
      intent,
      purchase_units: [{ amount: { currency_code: currency, value: amount } }],
    });
  return res;
}

module.exports = { app, request, resetState, getToken, createOrder };
