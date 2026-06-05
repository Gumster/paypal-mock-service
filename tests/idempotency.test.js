const { app, request, resetState, getToken } = require('./helpers');

let token;

beforeEach(async () => {
  resetState();
  token = await getToken();
});

describe('Idempotency via PayPal-Request-Id', () => {
  it('returns the same order ID on duplicate create requests', async () => {
    const body = {
      intent: 'CAPTURE',
      purchase_units: [{ amount: { currency_code: 'USD', value: '10.00' } }],
    };

    const first = await request(app)
      .post('/v2/checkout/orders')
      .set('Authorization', `Bearer ${token}`)
      .set('PayPal-Request-Id', 'idem-test-001')
      .send(body);

    const second = await request(app)
      .post('/v2/checkout/orders')
      .set('Authorization', `Bearer ${token}`)
      .set('PayPal-Request-Id', 'idem-test-001')
      .send(body);

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(first.body.id).toBe(second.body.id);
  });

  it('creates distinct orders when request IDs differ', async () => {
    const body = {
      intent: 'CAPTURE',
      purchase_units: [{ amount: { currency_code: 'USD', value: '10.00' } }],
    };

    const first = await request(app)
      .post('/v2/checkout/orders')
      .set('Authorization', `Bearer ${token}`)
      .set('PayPal-Request-Id', 'idem-test-A')
      .send(body);

    const second = await request(app)
      .post('/v2/checkout/orders')
      .set('Authorization', `Bearer ${token}`)
      .set('PayPal-Request-Id', 'idem-test-B')
      .send(body);

    expect(first.body.id).not.toBe(second.body.id);
  });

  it('replays the same capture response on duplicate capture requests', async () => {
    const { body: { id: orderId } } = await request(app)
      .post('/v2/checkout/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({
        intent: 'CAPTURE',
        purchase_units: [{ amount: { currency_code: 'USD', value: '20.00' } }],
      });

    const captureBody = { payment_source: { card: { number: '4111111111111111' } } };

    const first = await request(app)
      .post(`/v2/checkout/orders/${orderId}/capture`)
      .set('Authorization', `Bearer ${token}`)
      .set('PayPal-Request-Id', 'capture-idem-001')
      .send(captureBody);

    const second = await request(app)
      .post(`/v2/checkout/orders/${orderId}/capture`)
      .set('Authorization', `Bearer ${token}`)
      .set('PayPal-Request-Id', 'capture-idem-001')
      .send(captureBody);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(first.body).toEqual(second.body);
  });
});
