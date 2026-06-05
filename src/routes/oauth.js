const { Router } = require('express');
const { v4: uuidv4 } = require('uuid');
const { tokens } = require('../store');

const router = Router();

const TTL_MS = 32400 * 1000; // 9 hours — matches PayPal's default

// POST /v1/oauth2/token
// Accepts Basic auth with any client_id:secret and returns a bearer token.
router.post('/token', (req, res) => {
  const authHeader = req.headers['authorization'] || '';
  if (!authHeader.toLowerCase().startsWith('basic ')) {
    return res.status(401).json({ error: 'invalid_client', error_description: 'Client authentication failed.' });
  }

  const grantType = req.body?.grant_type;
  if (grantType && grantType !== 'client_credentials') {
    return res.status(400).json({ error: 'unsupported_grant_type', error_description: `Grant type '${grantType}' not supported.` });
  }

  const token = uuidv4().replace(/-/g, '') + uuidv4().replace(/-/g, '');
  const expiresAt = Date.now() + TTL_MS;

  const encoded = authHeader.slice(6);
  const decoded = Buffer.from(encoded, 'base64').toString('utf8');
  const clientId = decoded.split(':')[0] || 'unknown';

  tokens.set(token, { clientId, expiresAt });

  res.json({
    scope: 'https://uri.paypal.com/services/payments/payment openid',
    access_token: token,
    token_type: 'Bearer',
    app_id: 'APP-MOCK' + clientId.slice(0, 8).toUpperCase(),
    expires_in: TTL_MS / 1000,
    nonce: uuidv4(),
  });
});

module.exports = router;
