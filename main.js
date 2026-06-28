import './style.css';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { CapacitorSQLite, SQLiteConnection } from '@capacitor-community/sqlite';

let sqlite;
let db;
let customers = [];
let transactions = [];

const $ = (id) => document.getElementById(id);
const today = () => new Date().toISOString().slice(0, 10);
const money = (n) => (Number(n) || 0).toFixed(3);
const parseAmount = (v) => Number(String(v || '').replace(',', '.')) || 0;

async function initDB() {
  sqlite = new SQLiteConnection(CapacitorSQLite);

  try {
    db = await sqlite.createConnection('debts_db', false, 'no-encryption', 1, false);
  } catch (e) {
    db = await sqlite.retrieveConnection('debts_db', false);
  }

  await db.open();

  await db.execute(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT,
      notes TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('debt','pay')),
      tx_date TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      description TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(customer_id) REFERENCES customers(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_transactions_customer ON transactions(customer_id);
    CREATE INDEX IF NOT EXISTS idx_transactions_date ON transactions(tx_date);
    CREATE INDEX IF NOT EXISTS idx_customers_name ON customers(name);
  `);
}

async function reloadData() {
  const c = await db.query('SELECT * FROM customers ORDER BY name');
  const t = await db.query('SELECT * FROM transactions ORDER BY tx_date, id');
  customers = c.values || [];
  transactions = t.values || [];
}

async function saveCustomer() {
  const id = $('customer_id').value;
  const name = $('customer_name').value.trim();
  const phone = $('customer_phone').value.trim();
  const notes = $('customer_notes').value.trim();

  if (!name) {
    alert('اكتب اسم العميل');
    return;
  }

  if (id) {
    await db.run(
      'UPDATE customers SET name=?, phone=?, notes=?, updated_at=CURRENT_TIMESTAMP WHERE id=?',
      [name, phone, notes, Number(id)]
    );
  } else {
    await db.run(
      'INSERT INTO customers (name, phone, notes) VALUES (?, ?, ?)',
      [name, phone, notes]
    );
  }

  clearCustomerForm();
  await refreshAll();
  alert('تم الحفظ');
}

function clearCustomerForm() {
  $('customer_id').value = '';
  $('customer_name').value = '';
  $('customer_phone').value = '';
  $('customer_notes').value = '';
}

function editCustomer(id) {
  const c = customers.find(x => Number(x.id) === Number(id));
  if (!c) return;
  $('customer_id').value = c.id;
  $('customer_name').value = c.name || '';
  $('customer_phone').value = c.phone || '';
  $('customer_notes').value = c.notes || '';
  showTab('customers');
}

async function deleteCustomer(id) {
  if (!confirm('حذف العميل وكل حركاته؟')) return;
  await db.run('DELETE FROM customers WHERE id=?', [Number(id)]);
  await refreshAll();
}

async function addTransaction(type) {
  const prefix = type === 'debt' ? 'debt' : 'pay';
  const customerId = $(prefix + '_customer').value;
  const date = $(prefix + '_date').value || today();
  const amount = parseAmount($(prefix + '_amount').value);
  const desc = $(prefix + '_desc').value.trim();

  if (!customerId) {
    alert('اختر العميل');
    return;
  }
  if (amount <= 0) {
    alert('اكتب مبلغ صحيح');
    return;
  }

  await db.run(
    'INSERT INTO transactions (customer_id, type, tx_date, amount, description) VALUES (?, ?, ?, ?, ?)',
    [Number(customerId), type, date, amount, desc]
  );

  $(prefix + '_amount').value = '';
  $(prefix + '_desc').value = '';

  await refreshAll();
  alert('تم الحفظ');
}

async function deleteTransaction(id) {
  if (!confirm('حذف الحركة؟')) return;
  await db.run('DELETE FROM transactions WHERE id=?', [Number(id)]);
  await refreshAll();
}

function fillCustomerSelects() {
  const opts = '<option value="">اختر العميل</option>' + customers
    .map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`)
    .join('');

  ['debt_customer', 'pay_customer', 'statement_customer'].forEach(id => {
    const el = $(id);
    const old = el.value;
    el.innerHTML = opts;
    el.value = old;
  });
}

function renderCustomers() {
  const q = ($('customer_search').value || '').trim();
  const rows = customers.filter(c =>
    !q || String(c.name || '').includes(q) || String(c.phone || '').includes(q)
  );

  $('customers_list').innerHTML = rows.map(c => {
    const t = transactions.filter(x => Number(x.customer_id) === Number(c.id));
    const debt = t.filter(x => x.type === 'debt').reduce((s, x) => s + Number(x.amount || 0), 0);
    const pay = t.filter(x => x.type === 'pay').reduce((s, x) => s + Number(x.amount || 0), 0);

    return `
      <div class="customer-card">
        <div class="name">${escapeHtml(c.name)}</div>
        <div class="small">${escapeHtml(c.phone || '')} ${c.notes ? ' - ' + escapeHtml(c.notes) : ''}</div>
        <div>الرصيد: <b>${money(debt - pay)}</b></div>
        <div class="actions">
          <button data-edit-customer="${c.id}">تعديل</button>
          <button class="danger" data-delete-customer="${c.id}">حذف</button>
        </div>
      </div>
    `;
  }).join('') || '<p>لا يوجد عملاء</p>';

  document.querySelectorAll('[data-edit-customer]').forEach(b => {
    b.onclick = () => editCustomer(b.dataset.editCustomer);
  });
  document.querySelectorAll('[data-delete-customer]').forEach(b => {
    b.onclick = () => deleteCustomer(b.dataset.deleteCustomer);
  });
}

function renderStatement() {
  const cid = $('statement_customer').value;
  const q = ($('statement_search').value || '').trim();

  let rows = transactions.filter(x =>
    (!cid || Number(x.customer_id) === Number(cid)) &&
    (!q || String(x.description || '').includes(q))
  );

  rows.sort((a, b) => String(a.tx_date).localeCompare(String(b.tx_date)) || Number(a.id) - Number(b.id));

  let debt = 0;
  let pay = 0;
  let balance = 0;

  let html = `
    <table>
      <thead>
        <tr>
          <th>التاريخ</th>
          <th>البيان</th>
          <th>دين</th>
          <th>سداد</th>
          <th>الرصيد</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
  `;

  rows.forEach(x => {
    const amount = Number(x.amount || 0);
    if (x.type === 'debt') {
      debt += amount;
      balance += amount;
    } else {
      pay += amount;
      balance -= amount;
    }

    html += `
      <tr>
        <td>${escapeHtml(x.tx_date)}</td>
        <td>${escapeHtml(x.description || '')}</td>
        <td>${x.type === 'debt' ? money(amount) : ''}</td>
        <td>${x.type === 'pay' ? money(amount) : ''}</td>
        <td>${money(balance)}</td>
        <td><button class="danger" data-delete-tx="${x.id}">حذف</button></td>
      </tr>
    `;
  });

  html += '</tbody></table>';

  $('sum_debt').textContent = money(debt);
  $('sum_pay').textContent = money(pay);
  $('sum_balance').textContent = money(debt - pay);
  $('statement_table').innerHTML = rows.length ? html : '<p>لا توجد حركات</p>';

  document.querySelectorAll('[data-delete-tx]').forEach(b => {
    b.onclick = () => deleteTransaction(b.dataset.deleteTx);
  });
}

async function exportJSON() {
  await reloadData();
  const payload = {
    app: 'AhmadSoft Debt Book',
    version: 1,
    exported_at: new Date().toISOString(),
    customers,
    transactions
  };

  const fileName = `debt_backup_${today()}.json`;

  await Filesystem.writeFile({
    path: fileName,
    data: JSON.stringify(payload, null, 2),
    directory: Directory.Documents,
    encoding: Encoding.UTF8
  });

  alert('تم تصدير النسخة إلى Documents باسم: ' + fileName);
}

async function importJSON(event) {
  const file = event.target.files[0];
  if (!file) return;

  const text = await file.text();
  let payload;

  try {
    payload = JSON.parse(text);
    if (!Array.isArray(payload.customers) || !Array.isArray(payload.transactions)) {
      throw new Error('bad file');
    }
  } catch (e) {
    alert('ملف JSON غير صحيح');
    return;
  }

  if (!confirm('سيتم استيراد البيانات فوق البيانات الحالية. متابعة؟')) return;

  await db.execute('DELETE FROM transactions; DELETE FROM customers;');

  for (const c of payload.customers) {
    await db.run(
      'INSERT INTO customers (id, name, phone, notes) VALUES (?, ?, ?, ?)',
      [Number(c.id), c.name || '', c.phone || '', c.notes || '']
    );
  }

  for (const t of payload.transactions) {
    await db.run(
      'INSERT INTO transactions (id, customer_id, type, tx_date, amount, description) VALUES (?, ?, ?, ?, ?, ?)',
      [
        Number(t.id),
        Number(t.customer_id),
        t.type === 'pay' ? 'pay' : 'debt',
        t.tx_date || t.date || today(),
        Number(t.amount || 0),
        t.description || t.desc || ''
      ]
    );
  }

  await refreshAll();
  alert('تم الاستيراد');
}

async function wipeAll() {
  if (!confirm('متأكد حذف كل البيانات؟')) return;
  await db.execute('DELETE FROM transactions; DELETE FROM customers;');
  await refreshAll();
}

function showTab(id) {
  document.querySelectorAll('section.card').forEach(s => s.classList.add('hidden'));
  $(id).classList.remove('hidden');
  renderStatement();
}

async function refreshAll() {
  await reloadData();
  fillCustomerSelects();
  renderCustomers();
  renderStatement();

  if (!$('debt_date').value) $('debt_date').value = today();
  if (!$('pay_date').value) $('pay_date').value = today();
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function bindEvents() {
  document.querySelectorAll('[data-tab]').forEach(btn => {
    btn.onclick = () => showTab(btn.dataset.tab);
  });

  $('btn_save_customer').onclick = saveCustomer;
  $('btn_clear_customer').onclick = clearCustomerForm;
  $('btn_add_debt').onclick = () => addTransaction('debt');
  $('btn_add_pay').onclick = () => addTransaction('pay');
  $('btn_export_json').onclick = exportJSON;
  $('btn_wipe_all').onclick = wipeAll;
  $('import_file').onchange = importJSON;
  $('customer_search').oninput = renderCustomers;
  $('statement_customer').onchange = renderStatement;
  $('statement_search').oninput = renderStatement;
}

async function start() {
  bindEvents();

  if (!Capacitor.isNativePlatform()) {
    alert('هذه النسخة مخصصة للعمل داخل APK عبر Capacitor. للتجربة داخل المتصفح تحتاج نسخة LocalStorage.');
    return;
  }

  try {
    await initDB();
    await refreshAll();
  } catch (e) {
    console.error(e);
    alert('خطأ في تشغيل SQLite: ' + (e.message || e));
  }
}

start();
