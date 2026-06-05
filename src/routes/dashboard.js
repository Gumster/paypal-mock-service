const { Router } = require('express');
const { getPage, clearAll } = require('../db');

const router = Router();

function statusBadge(status, errorIssue) {
  if (!status) return '';
  const map = {
    COMPLETED: 'badge-success',
    CREATED:   'badge-neutral',
    APPROVED:  'badge-neutral',
    DECLINED:  'badge-danger',
    REFUNDED:  'badge-warning',
    VOIDED:    'badge-warning',
  };
  const cls = map[status] || 'badge-neutral';
  const label = errorIssue ? `${status}: ${errorIssue}` : status;
  return `<span class="badge ${cls}">${escHtml(label)}</span>`;
}

function typeBadge(type) {
  const map = {
    'order.created':        'badge-info',
    'order.updated':        'badge-info',
    'capture.completed':    'badge-success',
    'capture.declined':     'badge-danger',
    'authorize.completed':  'badge-success',
    'authorize.declined':   'badge-danger',
    'refund.completed':     'badge-warning',
    'authorization.voided': 'badge-warning',
    'authorization.reauthorized': 'badge-info',
  };
  return `<span class="badge ${map[type] || 'badge-neutral'}">${escHtml(type)}</span>`;
}

function escHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatAmount(amount, currency) {
  if (!amount) return '—';
  return currency ? `${currency} ${amount}` : amount;
}

function formatDate(iso) {
  if (!iso) return '—';
  // e.g. "2026-06-05T19:09:32.784Z" → "2026-06-05 19:09:32"
  return iso.replace('T', ' ').replace(/\.\d+Z$/, ' UTC');
}

function formatCaller(r) {
  if (!r.user_agent && !r.ip && !r.origin) return '<span class="caller-sub">—</span>';
  const parts = [];
  if (r.user_agent) parts.push(`<span class="caller-ua">${escHtml(r.user_agent)}</span>`);
  const sub = [r.ip, r.origin].filter(Boolean).map(escHtml).join(' · ');
  if (sub) parts.push(`<span class="caller-sub">${sub}</span>`);
  return parts.join('<br>');
}

function pagerLink(page, current, totalPages, label) {
  const disabled = page < 1 || page > totalPages || page === current;
  if (disabled) return `<span class="pager-btn pager-disabled">${label}</span>`;
  return `<a class="pager-btn" href="/_dashboard?page=${page}">${label}</a>`;
}

// GET /_dashboard
router.get('/', (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const { rows, total, totalPages, pageSize } = getPage({ page });

  const tableRows = rows.length === 0
    ? `<tr><td colspan="6" class="empty">No transactions recorded yet.</td></tr>`
    : rows.map(r => `
        <tr>
          <td class="mono">${escHtml(formatDate(r.created_at))}</td>
          <td class="mono">${escHtml(r.order_id || '—')}</td>
          <td>${typeBadge(r.type)}</td>
          <td class="amount">${escHtml(formatAmount(r.amount, r.currency))}</td>
          <td>${statusBadge(r.status, r.error_issue)}</td>
          <td class="caller">${formatCaller(r)}</td>
        </tr>`).join('');

  const start = (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, total);
  const pagerInfo = total === 0 ? 'No records' : `Showing ${start}–${end} of ${total}`;

  res.setHeader('Content-Type', 'text/html');
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
  <title>Transaction Dashboard — PayPal Mock</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #f5f7fa;
      color: #1a1a2e;
      min-height: 100vh;
      display: flex;
      flex-direction: column;
    }

    header {
      background: #003087;
      color: #fff;
      padding: 1.25rem 2rem;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
    }

    .header-left { display: flex; align-items: center; gap: 0.75rem; }

    header h1 { font-size: 1.2rem; font-weight: 700; }
    header p  { font-size: 0.82rem; opacity: 0.75; margin-top: 0.15rem; }

    .header-right a {
      color: rgba(255,255,255,0.75);
      font-size: 0.82rem;
      text-decoration: none;
    }
    .header-right a:hover { color: #fff; }

    main {
      max-width: 1400px;
      width: 100%;
      margin: 2rem auto;
      padding: 0 1.5rem;
      flex: 1;
    }

    .toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 1rem;
      flex-wrap: wrap;
      gap: 0.75rem;
    }

    .toolbar-info {
      font-size: 0.88rem;
      color: #666;
    }

    form.clear-form button {
      background: #c0392b;
      color: #fff;
      border: none;
      padding: 0.45rem 1rem;
      border-radius: 6px;
      font-size: 0.85rem;
      font-weight: 600;
      cursor: pointer;
      transition: background 0.15s;
    }
    form.clear-form button:hover { background: #a93226; }

    table {
      width: 100%;
      border-collapse: collapse;
      background: #fff;
      border-radius: 10px;
      overflow: hidden;
      box-shadow: 0 1px 4px rgba(0,0,0,0.07);
      font-size: 0.875rem;
    }

    thead tr { background: #003087; color: #fff; text-align: left; }
    thead th { padding: 0.7rem 1rem; font-size: 0.78rem; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; }

    tbody tr { border-bottom: 1px solid #eef2f7; }
    tbody tr:last-child { border-bottom: none; }
    tbody tr:hover { background: #f9fbff; }

    td { padding: 0.65rem 1rem; vertical-align: middle; }

    .mono { font-family: "SF Mono", "Fira Code", monospace; font-size: 0.8rem; }
    .amount { font-family: "SF Mono", "Fira Code", monospace; text-align: right; }
    .empty { text-align: center; color: #999; padding: 2.5rem 1rem; }

    .caller { font-size: 0.78rem; line-height: 1.55; color: #555; }
    .caller-ua { color: #1a1a2e; font-weight: 500; }
    .caller-sub { color: #888; }

    .badge {
      display: inline-block;
      font-size: 0.72rem;
      font-weight: 700;
      padding: 0.2rem 0.55rem;
      border-radius: 99px;
      white-space: nowrap;
    }
    .badge-success { background: #e6f4ea; color: #1e7e34; }
    .badge-danger   { background: #fdecea; color: #c0392b; }
    .badge-warning  { background: #fff3cd; color: #856404; }
    .badge-info     { background: #e3f2fd; color: #0d6efd; }
    .badge-neutral  { background: #eef2f7; color: #555; }

    .pager {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.5rem;
      margin-top: 1.5rem;
      font-size: 0.875rem;
    }

    .pager-btn {
      display: inline-block;
      padding: 0.4rem 0.85rem;
      border-radius: 6px;
      background: #fff;
      border: 1px solid #dde3ec;
      color: #003087;
      text-decoration: none;
      font-weight: 600;
      transition: background 0.15s;
    }
    .pager-btn:hover { background: #eef2f7; }
    .pager-disabled { color: #bbb; border-color: #eee; pointer-events: none; }
    .pager-current {
      display: inline-block;
      padding: 0.4rem 0.85rem;
      border-radius: 6px;
      background: #003087;
      color: #fff;
      font-weight: 700;
      border: 1px solid #003087;
    }

    footer {
      text-align: center;
      padding: 1.25rem;
      font-size: 0.78rem;
      color: #aaa;
    }
  </style>
</head>
<body>

<header>
  <div class="header-left">
    <svg width="36" height="36" viewBox="0 0 44 44" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect width="44" height="44" rx="10" fill="#009cde"/>
      <path d="M28.5 12H18.3C17.6 12 17 12.5 16.9 13.2L13 33.2C12.9 33.7 13.3 34.2 13.8 34.2H18.5C19.2 34.2 19.8 33.7 19.9 33L20.9 27.2C21 26.5 21.6 26 22.3 26H25C29.4 26 32.5 24 33.4 19.7C34.3 15.7 31.7 12 28.5 12Z" fill="white"/>
      <path d="M30.3 20C29.4 24 26.3 26 22.3 26H20.9L19.6 33.2C19.5 33.7 19 34.2 18.4 34.2H14.2C13.7 34.2 13.3 33.8 13.4 33.3L16.9 14.5C17 13.8 17.6 13.3 18.3 13.3H26.2C28.6 13.3 30.3 14.5 30.8 16.5C31 17.6 30.7 18.9 30.3 20Z" fill="white" opacity="0.6"/>
    </svg>
    <div>
      <h1>Transaction Dashboard</h1>
      <p>PayPal Mock API — local transactions</p>
    </div>
  </div>
  <div class="header-right"><a href="/">← Back to API index</a></div>
</header>

<main>
  <div class="toolbar">
    <span class="toolbar-info">${escHtml(pagerInfo)}</span>
    <form class="clear-form" method="POST" action="/_dashboard/clear"
          onsubmit="return confirm('Clear all transaction records? This cannot be undone.')">
      <button type="submit">Clear all records</button>
    </form>
  </div>

  <table>
    <thead>
      <tr>
        <th>Time (UTC)</th>
        <th>Order ID</th>
        <th>Type</th>
        <th style="text-align:right">Amount</th>
        <th>Status</th>
        <th>Caller</th>
      </tr>
    </thead>
    <tbody>${tableRows}</tbody>
  </table>

  <div class="pager">
    ${pagerLink(1, page, totalPages, '««')}
    ${pagerLink(page - 1, page, totalPages, '‹ Prev')}
    <span class="pager-current">Page ${page} of ${Math.max(1, totalPages)}</span>
    ${pagerLink(page + 1, page, totalPages, 'Next ›')}
    ${pagerLink(totalPages, page, totalPages, '»»')}
  </div>
</main>

<footer>PayPal Mock API — local development only — not affiliated with PayPal, Inc.</footer>

</body>
</html>`);
});

// POST /_dashboard/clear
router.post('/clear', (req, res) => {
  clearAll();
  res.redirect('/_dashboard');
});

module.exports = router;
