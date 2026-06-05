const express = require('express');
const path = require('path');

const oauthRouter = require('./routes/oauth');
const ordersRouter = require('./routes/orders');
const paymentsRouter = require('./routes/payments');
const adminRouter = require('./routes/admin');
const dashboardRouter = require('./routes/dashboard');

const app = express();

app.use(express.json());
app.use(express.urlencoded({ extended: true })); // for token endpoint form posts

// Request logger
app.use((req, res, next) => {
  const start = process.hrtime.bigint();
  res.on('finish', () => {
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.path} → ${res.statusCode} (${ms.toFixed(1)}ms)`);
  });
  next();
});

app.get('/', (_req, res) => res.sendFile(path.join(__dirname, 'public/index.html')));

app.use('/v1/oauth2', oauthRouter);
app.use('/v2/checkout/orders', ordersRouter);
app.use('/v2/payments', paymentsRouter);
app.use('/_mock', adminRouter);
app.use('/_dashboard', dashboardRouter);

// Health check
app.get('/health', (_req, res) => res.json({ status: 'ok' }));

// 404 fallback — mimics PayPal's error envelope
app.use((req, res) => {
  res.status(404).json({
    name: 'RESOURCE_NOT_FOUND',
    message: `No route found for ${req.method} ${req.path}`,
  });
});

module.exports = app;
