const { app, request, resetState, getToken, createOrder } = require('./helpers');

let token;

beforeEach(async () => {
  resetState();
  token = await getToken();
});

async function captureOrder(amount = '50.00') {
  const { body: { id } } = await createOrder(token, amount);
  const res = await request(app)
    .post(`/v2/checkout/orders/${id}/capture`)
    .set('Authorization', `Bearer ${token}`)
    .send({ payment_source: { card: { number: '4111111111111111' } } });
  return res.body.purchase_units[0].payments.captures[0].id;
}

describe('GET /v2/payments/captures/:id', () => {
  it('returns 404 for an unknown capture ID', async () => {
    const res = await request(app)
      .get('/v2/payments/captures/UNKNOWN')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(404);
  });
});

describe('POST /v2/payments/captures/:id/refund', () => {
  it('issues a full refund and returns COMPLETED status', async () => {
    const captureId = await captureOrder('50.00');

    const res = await request(app)
      .post(`/v2/payments/captures/${captureId}/refund`)
      .set('Authorization', `Bearer ${token}`)
      .send({ amount: { currency_code: 'USD', value: '50.00' }, note_to_payer: 'Full refund' });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe('COMPLETED');
    expect(res.body.id).toBeDefined();
    expect(res.body.amount).toEqual({ currency_code: 'USD', value: '50.00' });
  });

  it('includes self and up links in the refund response', async () => {
    const captureId = await captureOrder();
    const res = await request(app)
      .post(`/v2/payments/captures/${captureId}/refund`)
      .set('Authorization', `Bearer ${token}`)
      .send({ amount: { currency_code: 'USD', value: '50.00' } });

    const rels = res.body.links.map(l => l.rel);
    expect(rels).toContain('self');
    expect(rels).toContain('up');
  });
});

describe('GET /v2/payments/refunds/:id', () => {
  it('retrieves a refund record by ID', async () => {
    const captureId = await captureOrder();
    const refundRes = await request(app)
      .post(`/v2/payments/captures/${captureId}/refund`)
      .set('Authorization', `Bearer ${token}`)
      .send({ amount: { currency_code: 'USD', value: '50.00' } });

    const refundId = refundRes.body.id;
    const res = await request(app)
      .get(`/v2/payments/refunds/${refundId}`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.id).toBe(refundId);
    expect(res.body.status).toBe('COMPLETED');
  });

  it('returns 404 for an unknown refund ID', async () => {
    const res = await request(app)
      .get('/v2/payments/refunds/UNKNOWN')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(404);
  });
});
