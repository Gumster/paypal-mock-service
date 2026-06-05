const { tokens } = require('../store');

function requireBearerToken(req, res, next) {
  const header = req.headers['authorization'] || '';
  const token = header.replace(/^Bearer\s+/i, '');

  if (!token) {
    return res.status(401).json({
      error: 'invalid_token',
      error_description: 'Authorization header missing or malformed.',
    });
  }

  const record = tokens.get(token);
  if (!record || Date.now() > record.expiresAt) {
    tokens.delete(token);
    return res.status(401).json({
      error: 'invalid_token',
      error_description: 'Access token is expired or invalid.',
    });
  }

  req.tokenRecord = record;
  next();
}

module.exports = { requireBearerToken };
