const app = require('./src/app');

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`PayPal Mock API running on http://localhost:${PORT}`);
  console.log(`Admin endpoints: http://localhost:${PORT}/_mock`);
});
