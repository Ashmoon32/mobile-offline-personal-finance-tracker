// ============================================================
// app.js — UI logic (multi-view shell + hash router)
// Depends on: database.js (addTransaction, getAllTransactions, deleteTransaction)
// ============================================================

// ---------- DOM refs ----------
const form          = document.getElementById('transaction-form');
const amountInput   = document.getElementById('amount');
const categoryInput = document.getElementById('category');
const dateInput     = document.getElementById('date');
const noteInput     = document.getElementById('note');
const formError     = document.getElementById('form-error');

const balanceEl = document.getElementById('balance');
const incomeEl  = document.getElementById('total-income');
const expenseEl = document.getElementById('total-expense');

const recentList  = document.getElementById('recent-list');
const recentEmpty = document.getElementById('recent-empty');

const historyList    = document.getElementById('history-list');
const historyEmpty   = document.getElementById('history-empty');
const historyType    = document.getElementById('history-type');
const historySortBtn = document.getElementById('history-sort');

const statsList  = document.getElementById('stats-list');
const statsEmpty = document.getElementById('stats-empty');

const pageTitle = document.getElementById('page-title');
const views = {
  dashboard: document.getElementById('view-dashboard'),
  history:   document.getElementById('view-history'),
  stats:     document.getElementById('view-stats'),
};
const navLinks = document.querySelectorAll('[data-nav]');

// ---------- state ----------
let historySort = 'desc';   // 'desc' = newest first
let historyFilter = 'all';  // 'all' | 'expense' | 'income'

// ---------- formatting (MMK with commas) ----------
const numberFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
function formatNumber(value) {
  return numberFormat.format(Math.abs(Number(value) || 0));
}
function money(value) {
  const n = Number(value) || 0;
  const sign = n < 0 ? '−' : '';
  return `${sign}Ks ${formatNumber(n)}`;
}
function signedMoney(value, type) {
  const sign = type === 'income' ? '+' : '−';
  return `${sign}Ks ${formatNumber(value)}`;
}

// ---------- date helpers ----------
// Use local date, not UTC — avoids off-by-one near midnight.
function localToday() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}
function prettyDate(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}
function monthLabel(key) {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}
function setToday() {
  const today = localToday();
  dateInput.max = today;   // block future dates in the native picker
  dateInput.value = today;
}

// ---------- shared row builder ----------
function buildRow(tx) {
  const li = document.createElement('li');
  li.className = 'flex items-center justify-between gap-2 p-3 rounded-lg border border-slate-200 bg-white';

  const left = document.createElement('div');
  left.className = 'min-w-0';

  const top = document.createElement('p');
  top.className = 'text-sm font-medium text-slate-800 truncate';
  top.textContent = tx.category;

  const bottom = document.createElement('p');
  bottom.className = 'text-xs text-slate-500 truncate';
  bottom.textContent = prettyDate(tx.date) + (tx.note ? ' · ' + tx.note : '');

  left.append(top, bottom);

  const right = document.createElement('div');
  right.className = 'flex items-center gap-2 shrink-0';

  const amount = document.createElement('span');
  amount.className = 'text-sm font-semibold ' +
    (tx.type === 'income' ? 'text-green-600' : 'text-red-600');
  amount.textContent = signedMoney(tx.amount, tx.type);

  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'text-slate-400 hover:text-red-500 text-lg leading-none px-1';
  del.textContent = '×';
  del.setAttribute('aria-label', 'Delete transaction');
  del.addEventListener('click', async () => {
    await deleteTransaction(tx.id);
    refreshCurrentView();
  });

  right.append(amount, del);
  li.append(left, right);
  return li;
}

function sortByDate(list, dir) {
  return list.sort((a, b) => {
    if (a.date !== b.date) {
      return dir === 'desc'
        ? b.date.localeCompare(a.date)
        : a.date.localeCompare(b.date);
    }
    return dir === 'desc' ? b.id - a.id : a.id - b.id;
  });
}

// ============================================================
// DASHBOARD
// ============================================================
async function renderDashboard() {
  const transactions = await getAllTransactions();

  let income = 0;
  let expense = 0;
  for (const tx of transactions) {
    if (tx.type === 'income') income += tx.amount;
    else expense += tx.amount;
  }

  balanceEl.textContent = money(income - expense);
  incomeEl.textContent  = money(income);
  expenseEl.textContent = money(expense);

  const latest = sortByDate([...transactions], 'desc').slice(0, 5);
  recentList.innerHTML = '';

  if (latest.length === 0) {
    recentEmpty.classList.remove('hidden');
    return;
  }
  recentEmpty.classList.add('hidden');
  for (const tx of latest) recentList.appendChild(buildRow(tx));
}

// ============================================================
// HISTORY
// ============================================================
async function renderHistory() {
  let transactions = await getAllTransactions();

  if (historyFilter !== 'all') {
    transactions = transactions.filter((tx) => tx.type === historyFilter);
  }
  sortByDate(transactions, historySort);

  historyList.innerHTML = '';

  if (transactions.length === 0) {
    historyEmpty.classList.remove('hidden');
    return;
  }
  historyEmpty.classList.add('hidden');
  for (const tx of transactions) historyList.appendChild(buildRow(tx));
}

historyType.addEventListener('change', () => {
  historyFilter = historyType.value;
  renderHistory();
});

historySortBtn.addEventListener('click', () => {
  historySort = historySort === 'desc' ? 'asc' : 'desc';
  historySortBtn.textContent = historySort === 'desc' ? 'Newest first' : 'Oldest first';
  renderHistory();
});

// ============================================================
// STATS — per-month income / expense / net + category breakdown
// ============================================================
async function renderStats() {
  const transactions = await getAllTransactions();

  const map = new Map();
  for (const tx of transactions) {
    const key = tx.date.slice(0, 7); // YYYY-MM

    if (!map.has(key)) {
      map.set(key, { key, income: 0, expense: 0, count: 0, categories: {} });
    }
    const m = map.get(key);
    m.count++;

    if (tx.type === 'income') {
      m.income += tx.amount;
    } else {
      m.expense += tx.amount;
      m.categories[tx.category] = (m.categories[tx.category] || 0) + tx.amount;
    }
  }

  const months = [...map.values()].sort((a, b) => b.key.localeCompare(a.key));
  statsList.innerHTML = '';

  if (months.length === 0) {
    statsEmpty.classList.remove('hidden');
    return;
  }
  statsEmpty.classList.add('hidden');

  for (const m of months) {
    const net = m.income - m.expense;

    const card = document.createElement('article');
    card.className = 'rounded-xl border border-slate-200 bg-white p-4';

    // Header
    const head = document.createElement('div');
    head.className = 'flex items-center justify-between';

    const title = document.createElement('h3');
    title.className = 'text-sm font-semibold text-slate-800';
    title.textContent = monthLabel(m.key);

    const netEl = document.createElement('span');
    netEl.className = 'text-sm font-semibold ' + (net >= 0 ? 'text-green-600' : 'text-red-600');
    netEl.textContent = (net >= 0 ? '+' : '−') + 'Ks ' + formatNumber(net);

    head.append(title, netEl);

    // Totals row
    const totals = document.createElement('div');
    totals.className = 'flex gap-4 mt-2 text-xs';
    totals.innerHTML = `
      <span class="text-slate-500">Income: <span class="font-semibold text-green-600">Ks ${formatNumber(m.income)}</span></span>
      <span class="text-slate-500">Expense: <span class="font-semibold text-red-600">Ks ${formatNumber(m.expense)}</span></span>
      <span class="text-slate-500">${m.count} tx</span>
    `;

    card.append(head, totals);

    // Category breakdown
    const cats = Object.entries(m.categories).sort((a, b) => b[1] - a[1]);
    if (cats.length > 0) {
      const details = document.createElement('details');
      details.className = 'mt-3';

      const summary = document.createElement('summary');
      summary.className = 'text-xs text-slate-500 cursor-pointer';
      summary.textContent = 'Spending by category';
      details.appendChild(summary);

      const ul = document.createElement('ul');
      ul.className = 'mt-2 space-y-1';

      for (const [cat, amt] of cats) {
        const li = document.createElement('li');
        li.className = 'flex justify-between text-xs';

        const c = document.createElement('span');
        c.className = 'text-slate-600';
        c.textContent = cat;

        const a = document.createElement('span');
        a.className = 'font-medium text-slate-800';
        a.textContent = 'Ks ' + formatNumber(amt);

        li.append(c, a);
        ul.appendChild(li);
      }

      details.appendChild(ul);
      card.appendChild(details);
    }

    statsList.appendChild(card);
  }
}

// ============================================================
// ROUTER
// ============================================================
const routeNames = {
  '#/dashboard': 'dashboard',
  '#/history': 'history',
  '#/stats': 'stats',
};

function currentRoute() {
  return routeNames[location.hash] || 'dashboard';
}

function showView(name) {
  for (const [key, el] of Object.entries(views)) {
    el.classList.toggle('hidden', key !== name);
  }

  navLinks.forEach((link) => {
    const active = link.dataset.nav === name;
    if (active) {
      link.classList.add('text-slate-900', 'font-semibold');
      link.classList.remove('text-slate-400');
    } else {
      link.classList.remove('text-slate-900', 'font-semibold');
      link.classList.add('text-slate-400');
    }
  });

  pageTitle.textContent = name.charAt(0).toUpperCase() + name.slice(1);
}

function refreshCurrentView() {
  const name = currentRoute();
  if (name === 'dashboard') return renderDashboard();
  if (name === 'history') return renderHistory();
  return renderStats();
}

function route() {
  const name = currentRoute();
  showView(name);
  refreshCurrentView();
}

window.addEventListener('hashchange', route);

// ============================================================
// FORM SUBMIT
// ============================================================
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  formError.classList.add('hidden');

  const type     = form.querySelector('input[name="type"]:checked').value;
  const amount   = parseFloat(amountInput.value);
  const category = categoryInput.value;
  const date     = dateInput.value;
  const note     = noteInput.value.trim();

  if (!amount || amount <= 0 || !date) {
    showFormError('Please enter a valid amount and date.');
    return;
  }

  // Business rule: no future dates for an actual-spending log.
  // If you later add scheduled/planned transactions, remove this check
  // AND the dateInput.max in setToday().
  if (date > localToday()) {
    showFormError('Future date is not allowed.');
    return;
  }

  await addTransaction({ type, amount, category, date, note });

  form.reset();
  setToday();
  amountInput.focus();

  await refreshCurrentView();
});

function showFormError(message) {
  formError.textContent = message;
  formError.classList.remove('hidden');
}

// ============================================================
// BOOT
// ============================================================
if (!location.hash) {
  history.replaceState(null, '', '#/dashboard');
}
setToday();
route();

// ============================================================
// LAUNCH SPLASH: 1% -> 100% over ~2.4 seconds, then fade out
// ============================================================
(function runSplash() {
  const splash = document.getElementById('splash-screen');
  const fill   = document.getElementById('splash-fill');
  const pctEl  = document.getElementById('splash-percent');

  if (!splash) return;

  const DURATION = 2400; // milliseconds (2.4 seconds)
  const start = performance.now();

  function tick(now) {
    const elapsed = now - start;
    const progress = Math.min(1, elapsed / DURATION);

    // Start at 1% so it never shows 0%
    const pct = Math.max(1, Math.round(progress * 100));

    fill.style.width = pct + '%';
    pctEl.textContent = pct + '%';

    if (progress < 1) {
      requestAnimationFrame(tick);
    } else {
      // Hold 100% briefly, then fade out
      setTimeout(() => {
        splash.classList.add('is-hidden');
        setTimeout(() => splash.remove(), 500);
      }, 250);
    }
  }

  requestAnimationFrame(tick);
})();

// ============================================================
// PWA: register the Service Worker
// ============================================================
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./service-worker.js')
      .then((registration) => {
        console.log('SW registered, scope:', registration.scope);
      })
      .catch((error) => {
        console.error('SW registration failed:', error);
      });
  });
}