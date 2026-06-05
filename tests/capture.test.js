const { app, request, resetState, getToken, createOrder } = require('./helpers');

let token;

beforeEach(async () => {
  resetState();
  token = await getToken();
});

async function capture(orderId, cardNumber) {
  return request(app)
    .post(`/v2/checkout/orders/${orderId}/capture`)
    .set('Authorization', `Bearer ${token}`)
    .send({ payment_source: { card: { number: cardNumber } } });
}

describe('POST /v2/checkout/orders/:id/capture', () => {
  it('completes successfully with the success card', async () => {
    const { body: { id } } = await createOrder(token, '99.99', 'GBP');
    const res = await capture(id, '4111111111111111');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('COMPLETED');

    const cap = res.body.purchase_units[0].payments.captures[0];
    expect(cap.status).toBe('COMPLETED');
    expect(cap.amount).toEqual({ currency_code: 'GBP', value: '99.99' });
    expect(cap.seller_receivable_breakdown).toBeDefined();
    expect(cap.id).toBeDefined();
  });

  it('calculates PayPal fee and net amount correctly', async () => {
    const { body: { id } } = await createOrder(token, '100.00');
    const res = await capture(id, '4111111111111111');

    const breakdown = res.body.purchase_units[0].payments.captures[0].seller_receivable_breakdown;
    expect(parseFloat(breakdown.paypal_fee.value)).toBeCloseTo(3.20, 1);
    expect(parseFloat(breakdown.net_amount.value)).toBeCloseTo(96.80, 1);
  });

  it('marks the order as COMPLETED after capture', async () => {
    const { body: { id } } = await createOrder(token);
    await capture(id, '4111111111111111');

    const res = await request(app)
      .get(`/v2/checkout/orders/${id}`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.body.status).toBe('COMPLETED');
  });

  it('returns 422 on a second capture of the same order', async () => {
    const { body: { id } } = await createOrder(token);
    await capture(id, '4111111111111111');
    const res = await capture(id, '4111111111111111');

    expect(res.status).toBe(422);
    expect(res.body.details[0].issue).toBe('ORDER_ALREADY_CAPTURED');
  });

  it('returns INSTRUMENT_DECLINED for the decline card', async () => {
    const { body: { id } } = await createOrder(token);
    const res = await capture(id, '4000000000000002');

    expect(res.status).toBe(422);
    expect(res.body.details[0].issue).toBe('INSTRUMENT_DECLINED');
  });

  it('returns INSTRUMENT_DECLINED for insufficient funds', async () => {
    const { body: { id } } = await createOrder(token);
    const res = await capture(id, '4000000000009995');

    expect(res.status).toBe(422);
    expect(res.body.details[0].issue).toBe('INSTRUMENT_DECLINED');
  });

  it('returns CARD_EXPIRED for the expired card', async () => {
    const { body: { id } } = await createOrder(token);
    const res = await capture(id, '4000000000000069');

    expect(res.status).toBe(422);
    expect(res.body.details[0].issue).toBe('CARD_EXPIRED');
  });

  it('returns CVV_FAILURE for the CVV mismatch card', async () => {
    const { body: { id } } = await createOrder(token);
    const res = await capture(id, '4000000000000127');

    expect(res.status).toBe(422);
    expect(res.body.details[0].issue).toBe('CVV_FAILURE');
  });

  it('returns PAYER_ACTION_REQUIRED for the 3DS card', async () => {
    const { body: { id } } = await createOrder(token);
    const res = await capture(id, '4000000000003220');

    expect(res.status).toBe(422);
    expect(res.body.details[0].issue).toBe('PAYER_ACTION_REQUIRED');
  });

  it('treats an unrecognised card number as a success', async () => {
    const { body: { id } } = await createOrder(token);
    const res = await capture(id, '4999999999999999');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('COMPLETED');
  });

  it('returns 404 for an unknown order ID', async () => {
    const res = await capture('UNKNOWNORDERID', '4111111111111111');
    expect(res.status).toBe(404);
  });
});
