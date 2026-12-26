// ============================================================
// app.js — UI logic
// Depends on: db.js (addTransaction, getAllTransactions, deleteTransaction)
// Rule: this file never touches indexedDB directly.
// ============================================================

// ---- DOM references (grabbed once, reused) ----
const form          = document.getElementById('transaction-form');
const amountInput   = document.getElementById('amount');
const categoryInput = document.getElementById('category');
const dateInput     = document.getElementById('date');
const noteInput     = document.getElementById('note');
const listEl        = document.getElementById('transaction-list');
const emptyEl       = document.getElementById('empty-state');
const balanceEl     = document.getElementById('balance');
const incomeEl      = document.getElementById('total-income');
const expenseEl     = document.getElementById('total-expense');

// ---- Helper: format a number as currency ----
function money(value) {
  return '$' + Number(value).toFixed(2);
}

// ---- Helper: format date string 'YYYY-MM-DD' nicely ----
function prettyDate(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

// ---- Default date = today ----
function setToday() {
  const today = new Date().toISOString().slice(0, 10);
  dateInput.value = today;
}

// ============================================================
// RENDER: rebuild the whole UI from the database contents.
// Called after every add/delete. Simple and bug-proof:
// instead of patching the DOM piece by piece, we redraw it.
// ============================================================
async function render() {
  const transactions = await getAllTransactions();

  // Newest first
  transactions.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return b.id - a.id;
  });

  // ---- Summary totals ----
  let income = 0;
  let expense = 0;
  for (const tx of transactions) {
    if (tx.type === 'income') income += tx.amount;
    else expense += tx.amount;
  }
  balanceEl.textContent = money(income - expense);
  incomeEl.textContent  = money(income);
  expenseEl.textContent = money(expense);

  // ---- List ----
  listEl.innerHTML = '';

  if (transactions.length === 0) {
    emptyEl.classList.remove('hidden');
    return;
  }
  emptyEl.classList.add('hidden');

  for (const tx of transactions) {
    const li = document.createElement('li');
    li.className =
      'flex items-center justify-between gap-2 p-3 rounded-lg border border-slate-200';

    const isIncome = tx.type === 'income';
    const sign = isIncome ? '+' : '−';
    const color = isIncome ? 'text-green-600' : 'text-red-600';

    // We build the row with textContent (NOT innerHTML) for user input.
    // This prevents HTML injection if a note contains <script> etc.
    const left = document.createElement('div');
    left.className = 'min-w-0';

    const top = document.createElement('p');
    top.className = 'text-sm font-medium text-slate-800 truncate';
    top.textContent = tx.category;

    const bottom = document.createElement('p');
    bottom.className = 'text-xs text-slate-500';
    bottom.textContent = prettyDate(tx.date) + (tx.note ? ' · ' + tx.note : '');

    left.appendChild(top);
    left.appendChild(bottom);

    const right = document.createElement('div');
    right.className = 'flex items-center gap-2 shrink-0';

    const amount = document.createElement('span');
    amount.className = `text-sm font-semibold ${color}`;
    amount.textContent = `${sign}${money(tx.amount)}`;

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'text-slate-400 hover:text-red-500 text-lg leading-none px-1';
    del.textContent = '×';
    del.setAttribute('aria-label', 'Delete transaction');
    del.addEventListener('click', async () => {
      await deleteTransaction(tx.id);
      render(); // redraw after delete
    });

    right.appendChild(amount);
    right.appendChild(del);

    li.appendChild(left);
    li.appendChild(right);
    listEl.appendChild(li);
  }
}

// ============================================================
// SUBMIT: read the form, save to DB, then redraw.
// ============================================================
form.addEventListener('submit', async (event) => {
  event.preventDefault(); // stop the browser's default page reload

  const type     = form.querySelector('input[name="type"]:checked').value;
  const amount   = parseFloat(amountInput.value);
  const category = categoryInput.value;
  const date     = dateInput.value;
  const note     = noteInput.value.trim();

  // Defensive validation (browser already enforces most of this)
  if (!amount || amount <= 0 || !date) return;

  await addTransaction({ type, amount, category, date, note });

  // Reset the form, keep the date as today for fast repeated entry
  form.reset();
  setToday();
  amountInput.focus();

  await render();
});

// ============================================================
// BOOT: set default date, then draw whatever is already in the DB.
// ============================================================
setToday();
render();

// ============================================================
// PWA: register the Service Worker
// ============================================================
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./service-worker.js')
      .then((registration) => {
        console.log('SW registered, scope:', registration.scope);

        registration.addEventListener('updatefound', () => {
          const newWorker = registration.installing;
          newWorker.addEventListener('statechange', () => {
            if (newWorker.state === 'activated') {
              console.log('New SW activated — reload to get the latest version.');
            }
          });
        });
      })
      .catch((error) => {
        console.error('SW registration failed:', error);
      });
  });
}