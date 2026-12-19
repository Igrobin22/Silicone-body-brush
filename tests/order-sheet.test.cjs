const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const read = file => readFileSync(path.join(__dirname, '..', file), 'utf8');
const context = vm.createContext({ window: {}, TextEncoder });
new vm.Script(read('assets/rinseform-order-sheet.js')).runInContext(context);
const sheet = context.window.RinseFormOrderSheet;
const at = (row, name) => row[sheet.columns.findIndex(column => column[0] === name)];

const order = {
  id: 'one', order_number: 'PF-TEST0001', source: 'website', status: 'new', payment_status: 'paid', fulfillment_status: 'reserved',
  first_name: 'Sample', last_name: 'Customer', contact: 'sample@example.test', phone: '+971500000000',
  address: '1 Test Street & "Tower" <A>', apartment: '12', city: 'Dubai', emirate: 'Dubai', country: 'United Arab Emirates',
  line_items: [{ id: 'pureform-4pc-set-grey', name: 'RinseForm Grey set', quantity: 2, price: 80 }, { id: 'pureform-4pc-set-pink', name: 'RinseForm Pink set', quantity: 1, price: 80 }],
  subtotal: 240, shipping_total: 0, total: 240, customer_notes: '=HYPERLINK("x")\nCall first 👋', created_at: '2026-12-19T21:30:00Z', paid_at: '2026-12-19T21:31:00Z'
};

test('each order becomes one complete row with packs, UAE time and shipping state', () => {
  const row = sheet.orderRow(order, null);
  assert.equal(row.length, sheet.columns.length);
  assert.equal(at(row, 'Order date (UAE)'), '2026-12-20 01:30');
  assert.equal(at(row, 'Customer name'), 'Sample Customer');
  assert.equal(at(row, 'Phone'), '+971500000000');
  assert.equal(at(row, 'What they ordered'), '2 x RinseForm Grey set, 1 x RinseForm Pink set');
  assert.deepEqual(['Grey sets', 'Black sets', 'Pink sets', 'Total sets'].map(name => at(row, name)), [2, 0, 1, 3]);
  assert.equal(at(row, 'Total (AED)'), 240);
});

test('only paid, real, unshipped and unrefunded orders say ship now', () => {
  const ship = (change, job) => at(sheet.orderRow({ ...order, ...change }, job), 'Ship now?');
  assert.equal(ship({}), 'YES');
  for (const change of [{ payment_status: 'requires_payment' }, { source: 'stripe_sandbox' }, { status: 'cancelled' }, { status: 'shipped' }, { fulfillment_status: 'delivered' }]) assert.equal(ship(change), 'No');
  assert.equal(ship({ refunded_total: 10 }), 'Check refund');
  assert.equal(ship({}, { shipment_id: 'SM12345' }), 'Booked');
});

test('missing details do not break the sheet, and a phone-only contact stays a phone', () => {
  const row = sheet.orderRow({ order_number: 'PF-EMPTY', contact: '+971511111111' }, undefined);
  assert.equal(at(row, 'Phone'), '+971511111111');
  assert.equal(at(row, 'Email'), '');
  assert.equal(at(row, 'Total sets'), 0);
});

test('the workbook stores customer text as text, never as a formula', () => {
  const file = new TextDecoder().decode(sheet.workbook([order], {}));
  assert.ok(file.startsWith('PK'));
  assert.doesNotMatch(file, /<f>/);
  assert.ok(file.includes('=HYPERLINK(&quot;x&quot;)'));
  assert.ok(file.includes('1 Test Street &amp; &quot;Tower&quot; &lt;A&gt;'));
  assert.ok(file.includes('👋'));
});

test('copied Shiplifier text is labelled, cash on delivery is No and blanks are left out', () => {
  const copied = sheet.shippingText({ ...order, apartment: '' });
  assert.match(copied, /^Reference: PF-TEST0001\nName: Sample Customer\nPhone: \+971500000000$/m);
  assert.match(copied, /Cash on delivery: No/);
  assert.doesNotMatch(copied, /Address 2/);
});

test('both admin routes offer the sheet and copy buttons and load the helper first', () => {
  for (const file of ['admin/index.html', 'admin/dashboard.html']) {
    const html = read(file);
    for (const id of ['downloadOrdersButton', 'copyShippingButton']) assert.equal(html.split('id="' + id + '"').length, 2);
    assert.ok(html.indexOf('rinseform-order-sheet.js') < html.indexOf('assets/pureform-admin.js'));
  }
  assert.doesNotMatch(read('assets/rinseform-order-sheet.js'), /fetch\(|XMLHttpRequest|localStorage|sendBeacon/);
});
