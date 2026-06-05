const Database = require('better-sqlite3');
const path = require('path');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'transactions.db');

// Ensure the data directory exists
const fs = require('fs');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new Database(DB_PATH);

db.exec(`
  CREATE TABLE IF NOT EXISTS transactions (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id    TEXT,
    type        TEXT NOT NULL,
    amount      TEXT,
    currency    TEXT,
    status      TEXT,
    error_issue TEXT,
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  )
`);

const insertStmt = db.prepare(`
  INSERT INTO transactions (order_id, type, amount, currency, status, error_issue)
  VALUES (@order_id, @type, @amount, @currency, @status, @error_issue)
`);

function record({ order_id = null, type, amount = null, currency = null, status = null, error_issue = null }) {
  insertStmt.run({ order_id, type, amount, currency, status, error_issue });
}

function getPage({ page = 1, pageSize = 20 } = {}) {
  const offset = (page - 1) * pageSize;
  const rows = db.prepare('SELECT * FROM transactions ORDER BY id DESC LIMIT ? OFFSET ?').all(pageSize, offset);
  const { total } = db.prepare('SELECT COUNT(*) AS total FROM transactions').get();
  return { rows, total, page, pageSize, totalPages: Math.ceil(total / pageSize) };
}

function clearAll() {
  db.prepare('DELETE FROM transactions').run();
}

module.exports = { record, getPage, clearAll };
