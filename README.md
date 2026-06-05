# PayPal Mock API

A local Express.js server that mimics the PayPal REST API. Intended for integration testing without needing a PayPal sandbox account. Other applications point their PayPal base URL at this server and receive functionally equivalent responses — successful payments, card declines, refunds, and more.

## Requirements

- Node.js 18+
- npm 9+

## Installation

```bash
git clone <repo-url>
cd paypal-mock
npm install
```

## Running

**Development** (auto-restarts on file changes):
```bash
npm run dev
```

**Production / CI**:
```bash
npm start
```

The server starts on port `3000` by default. Override with the `PORT` environment variable:
```bash
PORT=8080 npm start
```

## Quick start — manual curl walkthrough

These commands let you exercise the full payment lifecycle from a terminal with no application code required. Run them in order — each step captures an ID from the previous response and reuses it.

### 1. Get a bearer token

```bash
TOKEN=$(curl -s -X POST http://localhost:3000/v1/oauth2/token \
  -H "Authorization: Basic $(echo -n 'my-client-id:my-secret' | base64)" \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "grant_type=client_credentials" | jq -r '.access_token')

echo $TOKEN   # confirm a token was issued
```

> Any `client_id:secret` pair is accepted. `jq` is used throughout to extract fields — install it with `brew install jq` or `apt install jq`.

---

### 2. Create an order

```bash
ORDER_ID=$(curl -s -X POST http://localhost:3000/v2/checkout/orders \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "intent": "CAPTURE",
    "purchase_units": [{
      "amount": { "currency_code": "USD", "value": "49.99" },
      "description": "Test order"
    }]
  }' | jq -r '.id')

echo $ORDER_ID   # e.g. A8E813481DDF4EFC8
```

---

### 3a. Capture — successful payment

```bash
curl -s -X POST http://localhost:3000/v2/checkout/orders/$ORDER_ID/capture \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "payment_source": { "card": { "number": "4111111111111111" } } }' \
  | jq '{ status, capture_status: .purchase_units[0].payments.captures[0].status }'
```

Expected output:
```json
{
  "status": "COMPLETED",
  "capture_status": "COMPLETED"
}
```

---

### 3b. Capture — declined card

Create a fresh order first, then attempt capture with a decline card:

```bash
ORDER_ID=$(curl -s -X POST http://localhost:3000/v2/checkout/orders \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "intent": "CAPTURE", "purchase_units": [{ "amount": { "currency_code": "USD", "value": "49.99" } }] }' \
  | jq -r '.id')

curl -s -X POST http://localhost:3000/v2/checkout/orders/$ORDER_ID/capture \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "payment_source": { "card": { "number": "4000000000000002" } } }' \
  | jq '{ name, issue: .details[0].issue }'
```

Expected output:
```json
{
  "name": "UNPROCESSABLE_ENTITY",
  "issue": "INSTRUMENT_DECLINED"
}
```

Try `4000000000009995` for insufficient funds, `4000000000000069` for expired card, or `4000000000000127` for CVV failure.

---

### 4. Refund a captured payment

Extract the capture ID from a completed order and issue a refund:

```bash
# First capture a fresh order (success card)
ORDER_ID=$(curl -s -X POST http://localhost:3000/v2/checkout/orders \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "intent": "CAPTURE", "purchase_units": [{ "amount": { "currency_code": "USD", "value": "25.00" } }] }' \
  | jq -r '.id')

CAPTURE_ID=$(curl -s -X POST http://localhost:3000/v2/checkout/orders/$ORDER_ID/capture \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "payment_source": { "card": { "number": "4111111111111111" } } }' \
  | jq -r '.purchase_units[0].payments.captures[0].id')

echo "Capture ID: $CAPTURE_ID"

# Now refund it
curl -s -X POST http://localhost:3000/v2/payments/captures/$CAPTURE_ID/refund \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "amount": { "currency_code": "USD", "value": "25.00" }, "note_to_payer": "Full refund" }' \
  | jq '{ id, status }'
```

Expected output:
```json
{
  "id": "...",
  "status": "COMPLETED"
}
```

---

### 5. Authorize then capture (two-step flow)

```bash
ORDER_ID=$(curl -s -X POST http://localhost:3000/v2/checkout/orders \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "intent": "AUTHORIZE", "purchase_units": [{ "amount": { "currency_code": "USD", "value": "100.00" } }] }' \
  | jq -r '.id')

# Step 1 — authorize
AUTH_ID=$(curl -s -X POST http://localhost:3000/v2/checkout/orders/$ORDER_ID/authorize \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "payment_source": { "card": { "number": "4111111111111111" } } }' \
  | jq -r '.purchase_units[0].payments.authorizations[0].id')

echo "Authorization ID: $AUTH_ID"

# Step 2 — capture the authorization
curl -s -X POST http://localhost:3000/v2/payments/authorizations/$AUTH_ID/capture \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "amount": { "currency_code": "USD", "value": "100.00" }, "final_capture": true }' \
  | jq '{ id, status }'
```

---

### 6. Void an authorization

```bash
# Reuse $AUTH_ID from step 5, or create a new authorization
curl -s -o /dev/null -w "%{http_code}" \
  -X POST http://localhost:3000/v2/payments/authorizations/$AUTH_ID/void \
  -H "Authorization: Bearer $TOKEN"
# Expect: 204
```

---

### 7. Idempotency — safe retries

Sending the same `PayPal-Request-Id` on repeated requests returns the original response instead of creating a duplicate:

```bash
curl -s -X POST http://localhost:3000/v2/checkout/orders \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -H "PayPal-Request-Id: unique-order-ref-001" \
  -d '{ "intent": "CAPTURE", "purchase_units": [{ "amount": { "currency_code": "USD", "value": "10.00" } }] }' \
  | jq '.id'

# Run the same command again — the same order ID is returned, no duplicate created
curl -s -X POST http://localhost:3000/v2/checkout/orders \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -H "PayPal-Request-Id: unique-order-ref-001" \
  -d '{ "intent": "CAPTURE", "purchase_units": [{ "amount": { "currency_code": "USD", "value": "10.00" } }] }' \
  | jq '.id'
```

---

### 8. Inspect and reset state

```bash
# View all orders currently in memory
curl -s http://localhost:3000/_mock/orders | jq 'keys'

# Force an order to APPROVED status (simulates buyer completing PayPal redirect)
curl -s -X PATCH http://localhost:3000/_mock/orders/$ORDER_ID/status \
  -H "Content-Type: application/json" \
  -d '{ "status": "APPROVED" }' | jq '.'

# Wipe all state and transaction history for a clean slate
curl -s -X POST http://localhost:3000/_mock/reset | jq '.'
```

---

## Pointing your application at the mock

Set the PayPal base URL in your application to `http://localhost:3000` instead of `https://api-m.sandbox.paypal.com`. No other changes are needed — the mock accepts any `client_id` and `secret` and issues real-looking bearer tokens.

For example, if your app reads the base URL from an environment variable:
```bash
PAYPAL_BASE_URL=http://localhost:3000 npm start
```

---

## API Reference

### Authentication

#### `POST /v1/oauth2/token`

Issues a bearer token. Accepts any `client_id:secret` pair via HTTP Basic auth.

**Request**
```bash
curl -X POST http://localhost:3000/v1/oauth2/token \
  -H "Authorization: Basic $(echo -n 'YOUR_CLIENT_ID:YOUR_SECRET' | base64)" \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "grant_type=client_credentials"
```

**Response `200`**
```json
{
  "access_token": "6df36ea34baa4929...",
  "token_type": "Bearer",
  "expires_in": 32400
}
```

---

### Orders

All order endpoints require an `Authorization: Bearer <token>` header.

#### `POST /v2/checkout/orders`

Creates an order in `CREATED` status.

```bash
curl -X POST http://localhost:3000/v2/checkout/orders \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "intent": "CAPTURE",
    "purchase_units": [{
      "amount": { "currency_code": "USD", "value": "99.99" }
    }]
  }'
```

#### `GET /v2/checkout/orders/:id`

Retrieves an order by ID.

#### `PATCH /v2/checkout/orders/:id`

Updates an order using JSON Patch operations (`replace` and `add` supported). Order must be in `CREATED` status.

#### `POST /v2/checkout/orders/:id/capture`

Captures payment for an order. The outcome is determined by the card number supplied (see [Test Cards](#test-cards) below).

```bash
curl -X POST http://localhost:3000/v2/checkout/orders/$ORDER_ID/capture \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "payment_source": {
      "card": { "number": "4111111111111111" }
    }
  }'
```

A successful capture returns status `COMPLETED` with a full `payments.captures` breakdown including `seller_receivable_breakdown` (gross amount, PayPal fee, net amount).

#### `POST /v2/checkout/orders/:id/authorize`

Authorizes (but does not capture) an order. Returns an authorization ID that can be used with `/v2/payments/authorizations/:id/capture`.

---

### Payments

#### `GET /v2/payments/captures/:id`

Retrieves a capture record.

#### `POST /v2/payments/captures/:id/refund`

Issues a refund against a capture.

```bash
curl -X POST http://localhost:3000/v2/payments/captures/$CAPTURE_ID/refund \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "amount": { "currency_code": "USD", "value": "99.99" },
    "note_to_payer": "Full refund"
  }'
```

#### `GET /v2/payments/refunds/:id`

Retrieves a refund record.

#### `GET /v2/payments/authorizations/:id`

Retrieves an authorization record.

#### `POST /v2/payments/authorizations/:id/capture`

Captures a previously authorized payment.

#### `POST /v2/payments/authorizations/:id/void`

Voids an authorization.

#### `POST /v2/payments/authorizations/:id/reauthorize`

Re-authorizes an existing authorization.

---

### Admin (test control)

These endpoints are not part of the PayPal API. They exist to make automated testing easier.

#### `POST /_mock/reset`

Clears all in-memory state — tokens, orders, idempotency cache. Call this between test cases to ensure a clean slate.

```bash
curl -X POST http://localhost:3000/_mock/reset
```

#### `GET /_mock/orders`

Returns all currently stored orders. Useful for assertions in tests.

#### `PATCH /_mock/orders/:id/status`

Forces an order into a specific status. Use this to simulate a buyer completing the PayPal redirect/approval step without a browser.

```bash
curl -X PATCH http://localhost:3000/_mock/orders/$ORDER_ID/status \
  -H "Content-Type: application/json" \
  -d '{ "status": "APPROVED" }'
```

---

## Test Cards

Pass the card number in the `payment_source.card.number` field of a capture or authorize request. The server returns the corresponding PayPal error envelope for declines.

| Card Number | Outcome |
|---|---|
| `4111111111111111` | Success — `COMPLETED` |
| `4000000000000002` | `INSTRUMENT_DECLINED` — card declined by processor |
| `4000000000009995` | `INSTRUMENT_DECLINED` — insufficient funds |
| `4000000000000069` | `CARD_EXPIRED` |
| `4000000000000127` | `CVV_FAILURE` |
| `4000000000003220` | `PAYER_ACTION_REQUIRED` — 3D Secure required |
| Any other number | Success — treated as `4111111111111111` |

These numbers mirror the [PayPal sandbox test card numbers](https://developer.paypal.com/tools/sandbox/card-testing/) so that you can switch between the mock and the real sandbox without changing your test data.

---

## Idempotency

The mock honours the `PayPal-Request-Id` header. If you send the same header value on a second request, the original response is replayed verbatim. This matches PayPal's production behaviour and allows you to test retry logic safely.

```bash
curl -X POST http://localhost:3000/v2/checkout/orders \
  -H "Authorization: Bearer $TOKEN" \
  -H "PayPal-Request-Id: my-unique-request-id-001" \
  -H "Content-Type: application/json" \
  -d '{ "intent": "CAPTURE", "purchase_units": [{ "amount": { "currency_code": "USD", "value": "10.00" } }] }'
```

Repeating the request with the same `PayPal-Request-Id` returns the same order ID and status.

---

## Transaction Dashboard

A built-in web dashboard is available at `/_dashboard`. It shows every recorded transaction in reverse-chronological order — including successful payments, declines, refunds, authorizations, and voids — with the time, order ID, transaction type, amount, and status.

![Dashboard showing transaction history with type and status badges]

### What is recorded

| Event | Type recorded |
|---|---|
| Order created | `order.created` |
| Order patched | `order.updated` |
| Capture succeeded | `capture.completed` |
| Capture declined | `capture.declined` |
| Authorization succeeded | `authorize.completed` |
| Authorization declined | `authorize.declined` |
| Refund issued | `refund.completed` |
| Authorization voided | `authorization.voided` |
| Authorization re-authorized | `authorization.reauthorized` |

### Pagination

The dashboard paginates at 20 rows per page. Use the **Prev / Next** and **first / last** buttons at the bottom to navigate. The current page can also be set via the `?page=` query parameter.

### Clearing records

Click **Clear all records** on the dashboard, or call `POST /_mock/reset` from your test suite. Both wipe the transaction database and all in-memory state simultaneously.

### Storage

Transactions are persisted to a SQLite database at `data/transactions.db` (created automatically on first start). The path can be overridden with the `DB_PATH` environment variable:

```bash
DB_PATH=/tmp/test-transactions.db npm start
```

The `data/` directory is excluded from version control. The database survives server restarts — use `/_mock/reset` or `/_dashboard/clear` to wipe it between test runs if a clean slate is needed.

---

## Logging

Every request is logged to stdout in the format:

```
[2026-06-05T19:09:32.784Z] POST /v1/oauth2/token → 200 (1.0ms)
[2026-06-05T19:09:32.793Z] POST /v2/checkout/orders → 201 (0.4ms)
[2026-06-05T19:09:32.807Z] GET /nonexistent → 404 (0.3ms)
```

Each line includes the UTC timestamp, HTTP method, path, response status code, and latency in milliseconds. The logger fires on the response `finish` event, so the status code and timing are always accurate.

By default all output goes to the terminal. To persist logs to a file, redirect stdout when starting the server:

```bash
npm start >> logs/app.log 2>&1
```

The logger is a single middleware function in `src/app.js` — if you want to extend it (e.g. log request bodies, add colour output, or swap in a library like [morgan](https://github.com/expressjs/morgan) or [pino](https://github.com/pinojs/pino)), that is the place to do it.

---

## Project Structure

```
paypal-mock/
├── server.js                   # Entry point — starts the HTTP server
├── data/
│   └── transactions.db         # SQLite database (auto-created, git-ignored)
└── src/
    ├── app.js                  # Express app setup, middleware (including logger), route mounting
    ├── db.js                   # SQLite connection, schema, record() / getPage() / clearAll()
    ├── store/
    │   └── index.js            # In-memory state: tokens, orders, idempotency cache
    ├── middleware/
    │   ├── auth.js             # Bearer token validation
    │   └── idempotency.js      # PayPal-Request-Id replay handling
    ├── utils/
    │   ├── testCards.js        # Maps card numbers to test scenarios
    │   └── paypalResponses.js  # Builds PayPal-shaped decline error envelopes
    └── routes/
        ├── oauth.js            # POST /v1/oauth2/token
        ├── orders.js           # /v2/checkout/orders — create, get, patch, capture, authorize
        ├── payments.js         # /v2/payments — captures, refunds, authorizations
        ├── admin.js            # /_mock/* — test control endpoints
        └── dashboard.js        # /_dashboard — transaction history UI
```

---

## Limitations

- **Order and token state is in-memory only.** Active orders, bearer tokens, and the idempotency cache are held in memory and lost on server restart. Transaction history is the exception — it is persisted to `data/transactions.db` and survives restarts. Use `/_mock/reset` to clear both in one call between test runs.
- **No webhook delivery.** PayPal webhooks (e.g. `PAYMENT.CAPTURE.COMPLETED`) are not emitted. If your application depends on webhooks, you will need to trigger those events manually or extend the mock.
- **No buyer redirect flow.** The mock does not serve a PayPal checkout UI. For redirect-based integrations (standard checkout), use `PATCH /_mock/orders/:id/status` with `{ "status": "APPROVED" }` to simulate the buyer completing the approval step.
- **Partial PayPal surface area.** Subscriptions, invoicing, disputes, and the Payouts API are not implemented.
