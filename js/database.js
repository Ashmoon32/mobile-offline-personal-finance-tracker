// ============================================================
// database.js — The IndexedDB layer
// This file knows NOTHING about HTML or the DOM.
// It only knows how to open the database and run CRUD operations.
// ============================================================

const DB_NAME = 'finance-tracker';
const DB_VERSION = 1;
const STORE_NAME = 'transactions';

// We cache the open database connection so we don't reopen it on every call.
let dbPromise = null;

/**
 * Opens (or creates) the database.
 * Returns a Promise that resolves with the db instance.
 */
function openDB() {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    // indexedDB.open(name, version)
    // If the DB doesn't exist or the version is higher than stored, onupgradeneeded fires.
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    // Runs only on first creation or when DB_VERSION is bumped.
    request.onupgradeneeded = (event) => {
      const db = event.target.result;

      if (!db.objectStoreNames.contains(STORE_NAME)) {
        // Create the "table". keyPath: 'id' means each record must have an id field.
        // autoIncrement: true means IndexedDB generates the id for us.
        const store = db.createObjectStore(STORE_NAME, {
          keyPath: 'id',
          autoIncrement: true,
        });

        // Indexes make queries like "filter by date" fast.
        // They don't change the data — they're lookup shortcuts.
        store.createIndex('date', 'date');       // e.g. '2026-12-13'
        store.createIndex('category', 'category'); // e.g. 'Food'
        store.createIndex('type', 'type');        // e.g. 'expense' | 'income'
      }
    };

    request.onsuccess = (event) => resolve(event.target.result);
    request.onerror = (event) => reject(event.target.error);
  });

  return dbPromise;
}

/**
 * Adds a new transaction. Returns the generated id.
 * transaction shape: { type, amount, category, date, note }
 */
async function addTransaction(tx) {
  const db = await openDB();

  return new Promise((resolve, reject) => {
    // 'readwrite' = this transaction can modify data.
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    const store = transaction.objectStore(STORE_NAME);

    const record = {
      ...tx,
      amount: Number(tx.amount),          // ensure number, not string
      createdAt: new Date().toISOString(),
    };

    const request = store.add(record);

    request.onsuccess = () => resolve(request.result); // request.result = new id
    request.onerror = () => reject(request.error);
  });
}

/**
 * Returns all transactions as an array.
 */
async function getAllTransactions() {
  const db = await openDB();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readonly');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.getAll();

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Deletes a transaction by id.
 */
async function deleteTransaction(id) {
  const db = await openDB();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.delete(id);

    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

/**
 * Wipes all transactions. Useful for testing.
 */
async function clearAllTransactions() {
  const db = await openDB();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.clear();

    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}