const { app, request, resetState, getToken, createOrder } = require('./helpers');

let token;

beforeEach(async () => {
  resetState();
  token = await getToken();
});

describe('POST /_mock/reset', () => {
  it('clears all orders and returns a confirmation message', async () => {
    await createOrder(token);
    await createOrder(token);

    const resetRes = await request(app).post('/_mock/reset');
    expect(resetRes.status).toBe(200);
    expect(resetRes.body.message).toMatch(/cleared/i);

    const ordersRes = await request(app).get('/_mock/orders');
    expect(Object.keys(ordersRes.body)).toHaveLength(0);
  });

  it('invalidates tokens so subsequent API calls return 401', async () => {
    await request(app).post('/_mock/reset');

    const res = await request(app)
      .post('/v2/checkout/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ intent: 'CAPTURE', purchase_units: [{ amount: { currency_code: 'USD', value: '5.00' } }] });

    expect(res.status).toBe(401);
  });
});

describe('GET /_mock/orders', () => {
  it('returns all current orders keyed by ID', async () => {
    const { body: order1 } = await createOrder(token, '10.00');
    const { body: order2 } = await createOrder(token, '20.00');

    const res = await request(app).get('/_mock/orders');
    expect(res.status).toBe(200);
    expect(res.body[order1.id]).toBeDefined();
    expect(res.body[order2.id]).toBeDefined();
  });

  it('returns an empty object when no orders exist', async () => {
    const res = await request(app).get('/_mock/orders');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({});
  });
});

describe('PATCH /_mock/orders/:id/status', () => {
  it('forces an order into a given status', async () => {
    const { body: { id } } = await createOrder(token);

    const res = await request(app)
      .patch(`/_mock/orders/${id}/status`)
      .set('Content-Type', 'application/json')
      .send({ status: 'APPROVED' });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('APPROVED');
  });

  it('returns 404 for an unknown order ID', async () => {
    const res = await request(app)
      .patch('/_mock/orders/UNKNOWN/status')
      .send({ status: 'APPROVED' });

    expect(res.status).toBe(404);
  });

  it('returns 400 when status is missing from the body', async () => {
    const { body: { id } } = await createOrder(token);

    const res = await request(app)
      .patch(`/_mock/orders/${id}/status`)
      .send({});

    expect(res.status).toBe(400);
  });
});
