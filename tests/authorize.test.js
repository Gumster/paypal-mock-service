const { app, request, resetState, getToken, createOrder } = require('./helpers');

let token;

beforeEach(async () => {
  resetState();
  token = await getToken();
});

async function authorize(orderId, cardNumber) {
  return request(app)
    .post(`/v2/checkout/orders/${orderId}/authorize`)
    .set('Authorization', `Bearer ${token}`)
    .send({ payment_source: { card: { number: cardNumber } } });
}

describe('POST /v2/checkout/orders/:id/authorize', () => {
  it('authorizes successfully and returns an authorization ID', async () => {
    const { body: { id } } = await createOrder(token, '50.00', 'USD', 'AUTHORIZE');
    const res = await authorize(id, '4111111111111111');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('COMPLETED');

    const auth = res.body.purchase_units[0].payments.authorizations[0];
    expect(auth.id).toBeDefined();
    expect(auth.status).toBe('CREATED');
    expect(auth.expiration_time).toBeDefined();
  });

  it('returns INSTRUMENT_DECLINED for the decline card', async () => {
    const { body: { id } } = await createOrder(token, '50.00', 'USD', 'AUTHORIZE');
    const res = await authorize(id, '4000000000000002');

    expect(res.status).toBe(422);
    expect(res.body.details[0].issue).toBe('INSTRUMENT_DECLINED');
  });

  it('returns CARD_EXPIRED for the expired card', async () => {
    const { body: { id } } = await createOrder(token, '50.00', 'USD', 'AUTHORIZE');
    const res = await authorize(id, '4000000000000069');

    expect(res.status).toBe(422);
    expect(res.body.details[0].issue).toBe('CARD_EXPIRED');
  });

  it('returns 422 when trying to authorize an already-authorized order', async () => {
    const { body: { id } } = await createOrder(token, '50.00', 'USD', 'AUTHORIZE');
    await authorize(id, '4111111111111111');
    const res = await authorize(id, '4111111111111111');

    expect(res.status).toBe(422);
    expect(res.body.details[0].issue).toBe('ORDER_ALREADY_AUTHORIZED');
  });

  it('returns 404 for an unknown order ID', async () => {
    const res = await authorize('UNKNOWNORDERID', '4111111111111111');
    expect(res.status).toBe(404);
  });
});

describe('POST /v2/payments/authorizations/:id/capture', () => {
  it('captures a prior authorization successfully', async () => {
    const { body: { id: orderId } } = await createOrder(token, '75.00', 'USD', 'AUTHORIZE');
    const authRes = await authorize(orderId, '4111111111111111');
    const authId = authRes.body.purchase_units[0].payments.authorizations[0].id;

    const res = await request(app)
      .post(`/v2/payments/authorizations/${authId}/capture`)
      .set('Authorization', `Bearer ${token}`)
      .send({ amount: { currency_code: 'USD', value: '75.00' }, final_capture: true });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe('COMPLETED');
    expect(res.body.id).toBeDefined();
  });
});

describe('POST /v2/payments/authorizations/:id/void', () => {
  it('voids an authorization with 204', async () => {
    const { body: { id: orderId } } = await createOrder(token, '30.00', 'USD', 'AUTHORIZE');
    const authRes = await authorize(orderId, '4111111111111111');
    const authId = authRes.body.purchase_units[0].payments.authorizations[0].id;

    const res = await request(app)
      .post(`/v2/payments/authorizations/${authId}/void`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(204);
  });
});
