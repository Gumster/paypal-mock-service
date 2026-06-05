const { app, request, resetState, getToken, createOrder } = require('./helpers');

let token;

beforeEach(async () => {
  resetState();
  token = await getToken();
});

describe('GET /_dashboard', () => {
  it('returns HTML with the correct page title', async () => {
    const res = await request(app).get('/_dashboard');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.text).toContain('Transaction Dashboard');
  });

  it('shows a no-records message when the database is empty', async () => {
    const res = await request(app).get('/_dashboard');
    expect(res.text).toContain('No transactions recorded yet.');
  });

  it('displays recorded transactions after an order is created', async () => {
    await createOrder(token, '29.99', 'EUR');
    const res = await request(app).get('/_dashboard');
    expect(res.text).toContain('order.created');
    expect(res.text).toContain('29.99');
    expect(res.text).toContain('EUR');
  });

  it('displays a declined capture transaction', async () => {
    const { body: { id } } = await createOrder(token);
    await request(app)
      .post(`/v2/checkout/orders/${id}/capture`)
      .set('Authorization', `Bearer ${token}`)
      .send({ payment_source: { card: { number: '4000000000000002' } } });

    const res = await request(app).get('/_dashboard');
    expect(res.text).toContain('capture.declined');
    expect(res.text).toContain('INSTRUMENT_DECLINED');
  });

  it('accepts a page query parameter without error', async () => {
    const res = await request(app).get('/_dashboard?page=1');
    expect(res.status).toBe(200);
  });

  it('handles an out-of-range page number gracefully', async () => {
    const res = await request(app).get('/_dashboard?page=999');
    expect(res.status).toBe(200);
    expect(res.text).toContain('No transactions recorded yet.');
  });
});

describe('POST /_dashboard/clear', () => {
  it('clears all transactions and redirects to the dashboard', async () => {
    await createOrder(token);

    const res = await request(app).post('/_dashboard/clear');
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/_dashboard');

    const dashRes = await request(app).get('/_dashboard');
    expect(dashRes.text).toContain('No transactions recorded yet.');
  });
});
