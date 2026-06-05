const { app, request, resetState } = require('./helpers');

beforeEach(resetState);

describe('POST /v1/oauth2/token', () => {
  const validAuth = `Basic ${Buffer.from('client:secret').toString('base64')}`;

  it('issues a bearer token for valid Basic credentials', async () => {
    const res = await request(app)
      .post('/v1/oauth2/token')
      .set('Authorization', validAuth)
      .set('Content-Type', 'application/x-www-form-urlencoded')
      .send('grant_type=client_credentials');

    expect(res.status).toBe(200);
    expect(res.body.access_token).toBeDefined();
    expect(res.body.token_type).toBe('Bearer');
    expect(res.body.expires_in).toBe(32400);
  });

  it('defaults to client_credentials when grant_type is omitted', async () => {
    const res = await request(app)
      .post('/v1/oauth2/token')
      .set('Authorization', validAuth)
      .set('Content-Type', 'application/x-www-form-urlencoded')
      .send('');

    expect(res.status).toBe(200);
    expect(res.body.access_token).toBeDefined();
  });

  it('rejects an unsupported grant_type', async () => {
    const res = await request(app)
      .post('/v1/oauth2/token')
      .set('Authorization', validAuth)
      .set('Content-Type', 'application/x-www-form-urlencoded')
      .send('grant_type=password');

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('unsupported_grant_type');
  });

  it('rejects a request with no Authorization header', async () => {
    const res = await request(app)
      .post('/v1/oauth2/token')
      .set('Content-Type', 'application/x-www-form-urlencoded')
      .send('grant_type=client_credentials');

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('invalid_client');
  });

  it('rejects API calls made with an invalid bearer token', async () => {
    const res = await request(app)
      .post('/v2/checkout/orders')
      .set('Authorization', 'Bearer not-a-real-token')
      .send({ intent: 'CAPTURE', purchase_units: [{ amount: { currency_code: 'USD', value: '1.00' } }] });

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('invalid_token');
  });

  it('rejects API calls made with no Authorization header', async () => {
    const res = await request(app)
      .post('/v2/checkout/orders')
      .send({ intent: 'CAPTURE', purchase_units: [{ amount: { currency_code: 'USD', value: '1.00' } }] });

    expect(res.status).toBe(401);
  });
});
