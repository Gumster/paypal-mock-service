const { app, request, resetState, getToken, createOrder } = require('./helpers');

let token;

beforeEach(async () => {
  resetState();
  token = await getToken();
});

describe('POST /v2/checkout/orders', () => {
  it('creates an order and returns CREATED status', async () => {
    const res = await createOrder(token, '49.99', 'USD');

    expect(res.status).toBe(201);
    expect(res.body.id).toBeDefined();
    expect(res.body.status).toBe('CREATED');
    expect(res.body.intent).toBe('CAPTURE');
    expect(res.body.purchase_units[0].amount).toEqual({ currency_code: 'USD', value: '49.99' });
  });

  it('includes self, approve, and capture links', async () => {
    const res = await createOrder(token);
    const rels = res.body.links.map(l => l.rel);
    expect(rels).toContain('self');
    expect(rels).toContain('approve');
    expect(rels).toContain('capture');
  });

  it('returns 400 when intent is missing', async () => {
    const res = await request(app)
      .post('/v2/checkout/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ purchase_units: [{ amount: { currency_code: 'USD', value: '10.00' } }] });

    expect(res.status).toBe(400);
    expect(res.body.name).toBe('INVALID_REQUEST');
  });

  it('returns 400 when purchase_units is missing', async () => {
    const res = await request(app)
      .post('/v2/checkout/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ intent: 'CAPTURE' });

    expect(res.status).toBe(400);
  });
});

describe('GET /v2/checkout/orders/:id', () => {
  it('retrieves a created order by ID', async () => {
    const created = await createOrder(token, '20.00');
    const orderId = created.body.id;

    const res = await request(app)
      .get(`/v2/checkout/orders/${orderId}`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.id).toBe(orderId);
    expect(res.body.status).toBe('CREATED');
  });

  it('returns 404 for an unknown order ID', async () => {
    const res = await request(app)
      .get('/v2/checkout/orders/DOESNOTEXIST')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(404);
    expect(res.body.name).toBe('RESOURCE_NOT_FOUND');
  });
});

describe('PATCH /v2/checkout/orders/:id', () => {
  it('applies a JSON Patch replace operation', async () => {
    const { body: { id } } = await createOrder(token, '10.00');

    const res = await request(app)
      .patch(`/v2/checkout/orders/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .send([{ op: 'replace', path: '/purchase_units/0/amount/value', value: '15.00' }]);

    expect(res.status).toBe(204);
  });

  it('returns 404 for an unknown order', async () => {
    const res = await request(app)
      .patch('/v2/checkout/orders/UNKNOWN')
      .set('Authorization', `Bearer ${token}`)
      .send([{ op: 'replace', path: '/purchase_units/0/amount/value', value: '5.00' }]);

    expect(res.status).toBe(404);
  });
});
