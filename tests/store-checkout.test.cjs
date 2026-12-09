const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = readFileSync(path.join(__dirname, '../checkout.html'), 'utf8');
const checkoutSource = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const cartSource = readFileSync(path.join(__dirname, '../assets/pureform-cart.js'), 'utf8');
const cartPageSource = Array.from(readFileSync(path.join(__dirname, '../cart.html'), 'utf8').matchAll(/<script>([\s\S]*?)<\/script>/g))
  .map(match => match[1]).find(script => script.includes('var emptyState'));
const grey = 'pureform-4pc-set-grey';
const order = 'PF-261017-ABC123';
const session = 'cs_test_12345678901234567890';
const successQuery = `?payment=success&order=${order}&session_id=${session}`;
const copy = value => JSON.parse(JSON.stringify(value));
const settle = () => new Promise(resolve => setImmediate(resolve));

function element(tagName = 'div') {
  return {
    tagName: tagName.toUpperCase(),
    value: '', textContent: '', disabled: false, hidden: false, children: [], attributes: {}, listeners: {}, dataset: {},
    classList: { toggle() {} },
    addEventListener(name, callback) { this.listeners[name] = callback; },
    setAttribute(name, value) { this.attributes[name] = value; },
    getAttribute(name) { return this.attributes[name]; },
    removeAttribute(name) { delete this.attributes[name]; },
    appendChild(child) { this.children.push(child); },
    removeChild(child) { this.children.splice(this.children.indexOf(child), 1); },
    replaceChildren() { this.children = []; },
    closest() { return this; },
    querySelector(selector) {
      const all = root => root.children.flatMap(child => [child, ...all(child)]);
      return all(this).find(child => {
        if (selector[0] === '.') return child.className === selector.slice(1);
        const action = selector.match(/^\[data-cart-action="(.+)"\]$/);
        if (action) return child.dataset.cartAction === action[1];
        if (selector === '[data-cart-quantity]') return Boolean(child.dataset.cartQuantity);
        return child.tagName === selector.toUpperCase();
      }) || null;
    },
    checkValidity() { return true; },
    focus() { this.focused = true; },
    reset() { this.resets = (this.resets || 0) + 1; }
  };
}

function fixture({ search = '', fetch = async () => ({ ok: true, json: async () => ({}) }), config = true,
  setup = { configured: true, shipping_total: 10, free_shipping_min_sets: 2, currency: 'AED' },
  pendingCheckout = search === successQuery ? { order_number: order, items: [{ id: grey, quantity: 2 }] } : null,
  unavailableSessionStorage = false, initialCatalog } = {}) {
  const ids = {};
  const events = {};
  const calls = [];
  const setupCalls = [];
  const redirects = [];
  const history = [];
  const formValues = { contact: 'shopper@example.test', phone: '+971500000000', first_name: 'Test', last_name: 'Shopper', country: 'United Arab Emirates', address: 'Test building', city: 'Business Bay', emirate: 'Dubai' };
  const storage = new Map([['pureform.cart.v1', JSON.stringify([{ id: grey, quantity: 2 }])]]);
  const checkoutStorage = new Map(pendingCheckout ? [['pureform.checkout.v1', JSON.stringify(pendingCheckout)]] : []);
  const catalog = {
    [grey]: { id: grey, name: 'Grey set', price: 43.89, image: 'grey.png', meta: '4 tools', inventory_quantity: 24, inventory_status: 'in_stock' }
  };
  const document = {
    readyState: 'complete', title: 'Checkout', body: element(),
    getElementById(id) { return ids[id] || (ids[id] = element()); },
    querySelector() { return element(); }, querySelectorAll() { return []; }, createElement: element
  };
  const window = {
    PUREFORM_SUPABASE_CONFIG: config ? { url: 'https://backend.example.test', anonKey: 'public-fixture-key' } : {},
    PureFormCatalog: { getCatalogSync: () => initialCatalog || catalog },
    location: { search, pathname: '/checkout.html', assign(url) { redirects.push(url); } },
    history: { replaceState(...args) { history.push(args); window.location.search = ''; } },
    addEventListener(name, callback) { (events[name] ||= []).push(callback); },
    dispatchEvent(event) { for (const callback of events[event.type] || []) callback(event); }
  };
  const context = vm.createContext({
    window, document, URL, URLSearchParams, AbortSignal,
    localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
    sessionStorage: {
      getItem(key) { if (unavailableSessionStorage) throw Error('Storage unavailable'); return checkoutStorage.get(key); },
      setItem(key, value) { if (unavailableSessionStorage) throw Error('Storage unavailable'); checkoutStorage.set(key, value); },
      removeItem(key) { if (unavailableSessionStorage) throw Error('Storage unavailable'); checkoutStorage.delete(key); }
    },
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } },
    FormData: class { get(name) { return formValues[name] || ''; } },
    fetch: async (...args) => {
      if (args[1]?.method === 'GET') {
        setupCalls.push(args);
        return { ok: true, json: async () => setup };
      }
      calls.push(args);
      return fetch(...args);
    }
  });
  document.getElementById('checkout-country').value = 'United Arab Emirates';
  document.getElementById('checkout-emirate').value = 'Dubai';
  document.getElementById('checkoutVerifyPayment').hidden = true;
  new vm.Script(cartSource).runInContext(context);
  new vm.Script(checkoutSource).runInContext(context);
  return { ids, calls, setupCalls, redirects, history, window, checkoutStorage, storage, formValues, cart: window.PureFormCart,
    submit: () => ids.checkoutForm.listeners.submit({ preventDefault() {} }),
    retry: () => ids.checkoutVerifyPayment.listeners.click(),
    runCart: () => new vm.Script(cartPageSource).runInContext(context) };
}

test('forged success links never clear the cart or start another payment', async () => {
  const page = fixture({ search: '?payment=success' });
  await settle();
  assert.equal(page.cart.getCount(), 2);
  assert.equal(page.calls.length, 0);
  assert.equal(page.ids.checkoutSubmit.disabled, true);
  assert.equal(page.ids.checkoutVerifyPayment.hidden, true);
  await page.submit();
  assert.equal(page.calls.length, 0);
});

for (const [name, reply] of [
  ['unpaid', async () => ({ ok: true, json: async () => ({ paid: false, order_number: order }) })],
  ['mismatched order', async () => ({ ok: true, json: async () => ({ paid: true, order_number: 'PF-WRONG' }) })],
  ['server failure', async () => ({ ok: false, json: async () => ({ paid: true, order_number: order }) })],
  ['invalid JSON', async () => ({ ok: true, json: async () => { throw Error('Invalid response'); } })],
  ['network failure', async () => { throw Error('Private gateway diagnostics'); }]
]) {
  test(`${name} keeps the cart and offers verification without a second charge`, async () => {
    const page = fixture({ search: successQuery, fetch: reply });
    await settle();
    assert.equal(page.cart.getCount(), 2);
    assert.equal(page.ids.checkoutSubmit.disabled, true);
    assert.equal(page.ids.checkoutVerifyPayment.hidden, false);
    assert.match(page.ids.checkoutStatus.textContent, /contact support before paying again/);
    assert.doesNotMatch(page.ids.checkoutStatus.textContent, /Private gateway diagnostics/);
    assert.equal(page.history.length, 0);
    assert.ok(page.calls.every(([url]) => url.endsWith('/checkout-status')));
  });
}

test('a verified retry clears the cart once and removes callback parameters', async () => {
  let verified = false;
  const page = fixture({ search: successQuery, fetch: async () => ({ ok: true, json: async () => ({ paid: verified, order_number: order }) }) });
  await settle();
  verified = true;
  await page.retry();
  assert.equal(page.cart.getCount(), 0);
  assert.equal(page.ids.checkoutForm.resets, 1);
  assert.equal(page.ids.checkoutVerifyPayment.hidden, true);
  assert.equal(page.ids.checkoutSubmit.disabled, true);
  assert.match(page.ids.checkoutStatus.textContent, /Payment confirmed for PF-261017-ABC123/);
  assert.equal(page.history[0][2], '/checkout.html');
  assert.deepEqual(JSON.parse(page.calls[1][1].body), { session_id: session, order_number: order });
  await page.retry();
  assert.equal(page.calls.length, 2);
  assert.equal(page.ids.checkoutForm.resets, 1);
});

test('an old paid return without a matching checkout cannot clear a newer cart', async () => {
  for (const pendingCheckout of [null, { order_number: 'PF-NEW-ORDER', items: [{ id: grey, quantity: 2 }] }]) {
    const page = fixture({ search: successQuery, pendingCheckout, fetch: async () => ({ ok: true, json: async () => ({ paid: true, order_number: order }) }) });
    await settle();
    assert.equal(page.cart.getCount(), 2);
    assert.match(page.ids.checkoutStatus.textContent, /Payment confirmed/);
    assert.match(page.ids.checkoutStatus.textContent, /current cart was kept/);
    if (pendingCheckout) assert.equal(JSON.parse(page.checkoutStorage.get('pureform.checkout.v1')).order_number, 'PF-NEW-ORDER');
  }
});

test('cart changes made during payment verification are preserved', async () => {
  let resolve;
  const page = fixture({ search: successQuery, fetch: () => new Promise(done => { resolve = done; }) });
  page.cart.setQuantity(grey, 3);
  resolve({ ok: true, json: async () => ({ paid: true, order_number: order }) });
  await settle();
  assert.equal(page.cart.getCount(), 3);
  assert.equal(page.checkoutStorage.has('pureform.checkout.v1'), false);
});

test('paid callback replay after cart clearing cannot erase a later cart', async () => {
  const page = fixture({ search: successQuery, fetch: async () => ({ ok: true, json: async () => ({ paid: true, order_number: order }) }) });
  await settle();
  assert.equal(page.cart.getCount(), 0);
  assert.equal(page.checkoutStorage.has('pureform.checkout.v1'), false);
  page.cart.addItem(grey, 2);
  const replay = fixture({ search: successQuery, pendingCheckout: null, fetch: async () => ({ ok: true, json: async () => ({ paid: true, order_number: order }) }) });
  await settle();
  assert.equal(replay.cart.getCount(), 2);
});

test('unavailable browser storage does not prevent payment confirmation or erase the cart', async () => {
  const page = fixture({ search: successQuery, unavailableSessionStorage: true, fetch: async () => ({ ok: true, json: async () => ({ paid: true, order_number: order }) }) });
  await settle();
  assert.equal(page.cart.getCount(), 2);
  assert.match(page.ids.checkoutStatus.textContent, /Payment confirmed/);
});

test('a damaged checkout snapshot keeps the cart without hiding verified payment', async () => {
  for (const items of [null, [], [{ id: grey, quantity: '2' }], [null]]) {
    const page = fixture({ search: successQuery, pendingCheckout: { order_number: order, items }, fetch: async () => ({ ok: true, json: async () => ({ paid: true, order_number: order }) }) });
    await settle();
    assert.equal(page.cart.getCount(), 2);
    assert.match(page.ids.checkoutStatus.textContent, /Payment confirmed/);
  }
});

test('payment confirmation remains visible when the changed cart is unavailable', async () => {
  let resolve;
  const page = fixture({ search: successQuery, fetch: () => new Promise(done => { resolve = done; }) });
  page.cart.setCatalog({ [grey]: { ...page.cart.catalog[grey], inventory_quantity: 0, inventory_status: 'out_of_stock' } });
  page.cart.setQuantity(grey, 1);
  resolve({ ok: true, json: async () => ({ paid: true, order_number: order }) });
  await settle();
  assert.equal(page.cart.getCount(), 1);
  assert.match(page.ids.checkoutStatus.textContent, /Payment confirmed/);
  assert.equal(page.ids.checkoutSubmit.disabled, true);
});

test('verification stays single-flight while cart or catalog events fire', async () => {
  let resolve;
  const response = new Promise(done => { resolve = done; });
  const page = fixture({ search: successQuery, fetch: () => response });
  await page.retry();
  page.window.dispatchEvent({ type: 'pureform:cart-change' });
  assert.equal(page.ids.checkoutSubmit.disabled, true);
  assert.equal(page.calls.length, 1);
  resolve({ ok: true, json: async () => ({ paid: true, order_number: order }) });
  await settle();
  assert.equal(page.cart.getCount(), 0);
});

test('cancelled payment leaves cart intact without verifying or claiming success', () => {
  const page = fixture({ search: '?payment=cancelled&order=' + order });
  assert.equal(page.cart.getCount(), 2);
  assert.equal(page.calls.length, 0);
  assert.match(page.ids.checkoutStatus.textContent, /cancelled/);
  assert.equal(page.history[0][2], '/checkout.html');
});

test('only sandbox checkout announces test mode before customers enter their details', async () => {
  for (const payment_mode of ['sandbox', 'live', undefined]) {
    const page = fixture({ setup: { configured: true, shipping_total: 10, free_shipping_min_sets: 2, currency: 'AED', payment_mode } });
    await settle();
    assert.equal(page.setupCalls.length, 1);
    assert.equal(page.calls.length, 0);
    assert.equal(page.ids.checkoutMode.hidden, false);
    if (payment_mode === 'sandbox') {
      assert.match(page.ids.checkoutMode.textContent, /Test checkout is active/);
    } else {
      assert.equal(page.ids.checkoutMode.textContent, '');
    }
  }
});

test('delivery continues to an accurate review without creating an order or payment session', async () => {
  const page = fixture();
  page.formValues.notes = 'Call at the building entrance.';
  assert.equal(page.ids.checkoutReview.hidden, true);
  await page.submit();
  assert.equal(page.ids.checkoutDelivery.hidden, true);
  assert.equal(page.ids.checkoutReview.hidden, false);
  assert.equal(page.ids.checkoutReviewTitle.focused, true);
  assert.match(page.ids.checkoutReviewContact.textContent, /Test Shopper\nshopper@example.test\n\+971500000000/);
  assert.equal(page.ids.checkoutReviewAddress.textContent, 'Test building, Business Bay, Dubai, United Arab Emirates');
  assert.match(page.ids.checkoutReviewShipping.textContent, /Free UAE delivery/);
  assert.equal(page.ids.checkoutReviewTotal.textContent, 'AED 87.78');
  assert.equal(page.ids.checkoutReviewNotesRow.hidden, false);
  assert.equal(page.ids.checkoutReviewNotes.textContent, page.formValues.notes);
  assert.equal(page.ids.checkoutPaymentProgress.getAttribute('aria-current'), 'step');
  assert.equal(page.ids.checkoutDeliveryProgress.getAttribute('aria-current'), undefined);
  assert.equal(page.calls.length, 0);
  assert.equal(page.setupCalls.length, 1);
  assert.equal(page.checkoutStorage.size, 0);
  assert.deepEqual(page.redirects, []);
});

test('editing retains delivery details and requires another review before payment', async () => {
  const page = fixture();
  await page.submit();
  page.ids.checkoutEditDelivery.listeners.click();
  assert.equal(page.ids.checkoutDelivery.hidden, false);
  assert.equal(page.ids.checkoutReview.hidden, true);
  assert.equal(page.formValues.address, 'Test building');
  page.formValues.address = 'Updated building';
  await page.submit();
  assert.match(page.ids.checkoutReviewAddress.textContent, /^Updated building/);
  assert.equal(page.ids.checkoutReviewNotesRow.hidden, true);
  assert.equal(page.calls.length, 0);
});

test('a changed cart or price invalidates its review and refreshes the total', async () => {
  const page = fixture();
  await page.submit();
  page.cart.setQuantity(grey, 1);
  assert.equal(page.ids.checkoutReview.hidden, true);
  assert.equal(page.ids.checkoutReviewTotal.textContent, 'AED 53.89');
  assert.match(page.ids.checkoutStatus.textContent, /order changed/);
  await page.submit();
  assert.match(page.ids.checkoutReviewShipping.textContent, /AED 10 UAE delivery/);
  page.cart.setCatalog({ [grey]: { ...page.cart.catalog[grey], price: 30 } });
  assert.equal(page.ids.checkoutReview.hidden, true);
  assert.equal(page.ids.checkoutReviewTotal.textContent, 'AED 40.00');
  await page.submit();
  assert.equal(page.ids.checkoutReview.hidden, false);
  assert.equal(page.calls.length, 0);
});

test('changed contact data or discount codes must be reviewed again before a session starts', async () => {
  const page = fixture();
  await page.submit();
  page.formValues.phone = '+971500000001';
  await page.submit();
  assert.match(page.ids.checkoutReviewContact.textContent, /\+971500000001/);
  page.ids.discountCode.value = 'EXAMPLE';
  await page.submit();
  assert.equal(page.calls.length, 0);
  assert.equal(page.setupCalls.length, 1);
});

test('invalid delivery fields remain editable and cannot start a payment session', async () => {
  const page = fixture();
  page.ids.checkoutForm.checkValidity = () => false;
  await page.submit();
  assert.equal(page.ids.checkoutReview.hidden, true);
  assert.equal(page.calls.length, 0);
  page.ids.checkoutForm.checkValidity = () => true;
  await page.submit();
  page.ids.checkoutForm.listeners.invalid();
  assert.equal(page.ids.checkoutDelivery.hidden, false);
  assert.equal(page.ids.checkoutReview.hidden, true);
});

test('the mobile cart keeps its total and checkout available while choosing a second set', () => {
  const page = fixture();
  page.runCart();
  page.ids.cartDeliveryChoices = element('details');
  page.ids.cartDeliveryChoices.hidden = false;
  page.ids.cartDeliveryChoices.open = true;
  page.cart.setQuantity(grey, 1);
  assert.equal(page.ids.cartStickyCheckout.hidden, false);
  assert.equal(page.ids.cartStickyTotal.textContent, 'AED 53.89');
  page.cart.clearCart();
  assert.equal(page.ids.cartStickyCheckout.hidden, true);
});

test('checkout sends only canonical quantities and blocks duplicate submissions', async () => {
  let resolve;
  const response = new Promise(done => { resolve = done; });
  const page = fixture({ fetch: () => response });
  await page.submit(); // Delivery review never starts a session.
  const pending = page.submit();
  await page.submit();
  await settle();
  page.window.dispatchEvent({ type: 'pageshow', persisted: true });
  page.window.dispatchEvent({ type: 'pureform:cart-change' });
  assert.equal(page.ids.checkoutSubmit.disabled, true);
  assert.equal(page.calls.length, 1);
  assert.equal(page.setupCalls.length, 2);
  const payload = JSON.parse(page.calls[0][1].body);
  assert.deepEqual(payload.line_items, [{ id: grey, quantity: 2 }]);
  assert.equal(payload.country, 'United Arab Emirates');
  assert.ok(!('total' in payload) && !('card_number' in payload));
  resolve({ ok: true, json: async () => ({ checkout_url: 'https://checkout.stripe.com/c/pay/fixture', order_number: order }) });
  await pending;
  assert.deepEqual(page.redirects, ['https://checkout.stripe.com/c/pay/fixture']);
  assert.equal(page.cart.getCount(), 2);
  assert.deepEqual(JSON.parse(page.checkoutStorage.get('pureform.checkout.v1')), { order_number: order, items: [{ id: grey, quantity: 2 }] });
});

test('blocked tab storage does not prevent redirect to a valid checkout', async () => {
  const page = fixture({ unavailableSessionStorage: true, fetch: async () => ({ ok: true, json: async () => ({ checkout_url: 'https://checkout.stripe.com/c/pay/fixture', order_number: order }) }) });
  await page.submit();
  await page.submit();
  assert.deepEqual(page.redirects, ['https://checkout.stripe.com/c/pay/fixture']);
  assert.equal(page.cart.getCount(), 2);
});

test('Back from hosted payment restores checkout and reopens the same session without a duplicate order', async () => {
  const page = fixture({ fetch: async () => ({ ok: true, json: async () => ({ checkout_url: 'https://checkout.stripe.com/c/pay/fixture', order_number: order }) }) });
  await page.submit();
  await page.submit();
  assert.equal(page.ids.checkoutSubmit.disabled, true);
  page.window.dispatchEvent({ type: 'pageshow', persisted: true });
  assert.equal(page.ids.checkoutSubmit.disabled, false);
  assert.equal(page.ids.checkoutEditDelivery.disabled, false);
  assert.doesNotMatch(page.ids.checkoutStatus.textContent, /Opening payment/);
  assert.equal(page.calls.length, 1);
  assert.equal(page.redirects.length, 1);
  await page.submit();
  assert.equal(page.calls.length, 1);
  assert.equal(page.setupCalls.length, 2);
  assert.deepEqual(page.redirects, ['https://checkout.stripe.com/c/pay/fixture', 'https://checkout.stripe.com/c/pay/fixture']);
});

test('stock reserved by the existing payment does not block resuming that session', async () => {
  const page = fixture({ fetch: async () => ({ ok: true, json: async () => ({ checkout_url: 'https://checkout.stripe.com/c/pay/fixture', order_number: order }) }) });
  await page.submit();
  await page.submit();
  page.cart.setCatalog({ [grey]: { ...page.cart.catalog[grey], inventory_quantity: 0, inventory_status: 'out_of_stock' } });
  page.window.dispatchEvent({ type: 'pageshow', persisted: true });
  assert.equal(page.ids.checkoutSubmit.disabled, false);
  await page.submit();
  assert.equal(page.calls.length, 1);
  assert.equal(page.redirects.length, 2);
});

test('changed carts after Back require a fresh review instead of reopening the previous payment', async () => {
  const page = fixture({ fetch: async () => ({ ok: true, json: async () => ({ checkout_url: 'https://checkout.stripe.com/c/pay/fixture', order_number: order }) }) });
  await page.submit();
  await page.submit();
  page.storage.set('pureform.cart.v1', JSON.stringify([{ id: grey, quantity: 1 }]));
  page.window.dispatchEvent({ type: 'pageshow', persisted: true });
  assert.equal(page.ids.checkoutSubmit.disabled, false);
  assert.equal(page.ids.checkoutReview.hidden, true);
  await page.submit();
  assert.equal(page.ids.checkoutReview.hidden, false);
  assert.equal(page.calls.length, 1);
  assert.equal(page.redirects.length, 1);
});

for (const url of ['http://checkout.stripe.com/pay', 'https://checkout.stripe.com.attacker.test/pay', 'https://checkout.stripe.com@attacker.test/pay', 'javascript:alert(1)', 'https://checkout.stripe.com:8443/pay']) {
  test(`rejects an untrusted gateway redirect: ${url}`, async () => {
    const page = fixture({ fetch: async () => ({ ok: true, json: async () => ({ checkout_url: url }) }) });
    await page.submit();
    await page.submit();
    assert.equal(page.redirects.length, 0);
    assert.equal(page.cart.getCount(), 2);
    assert.equal(page.ids.checkoutSubmit.disabled, false);
    assert.match(page.ids.checkoutStatus.textContent, /untrusted payment URL/);
  });
}

test('stock reservations do not erase the cart; new additions obey current stock', () => {
  const page = fixture();
  const product = { ...page.cart.catalog[grey], inventory_quantity: 0, inventory_status: 'out_of_stock' };
  page.cart.setCatalog({ [grey]: product });
  assert.deepEqual(copy(page.cart.getCart()), [{ id: grey, quantity: 2 }]);
  page.cart.addItem(grey, 1);
  assert.equal(page.cart.getCount(), 2);
  page.cart.setQuantity(grey, 3);
  assert.equal(page.cart.getCount(), 2);
  page.cart.setQuantity(grey, 0);
  assert.equal(page.cart.getCount(), 0);
});

test('adding a set never reduces an existing cart when availability falls', () => {
  const page = fixture();
  const product = { ...page.cart.catalog[grey], inventory_quantity: 1, inventory_status: 'low_stock' };
  page.cart.setCatalog({ [grey]: product });
  page.cart.addItem(grey, 1);
  assert.equal(page.cart.getCount(), 2);
  page.cart.setQuantity(grey, 3);
  assert.equal(page.cart.getCount(), 2);
  page.cart.setQuantity(grey, 2);
  assert.equal(page.cart.getCount(), 2);
});

test('shoppers can reduce or remove saved quantities while all stock is reserved', () => {
  const page = fixture();
  page.cart.setQuantity(grey, 5);
  page.cart.setCatalog({ [grey]: { ...page.cart.catalog[grey], inventory_quantity: 0, inventory_status: 'out_of_stock' } });
  page.cart.setQuantity(grey, 4);
  assert.equal(page.cart.getCount(), 4);
  page.cart.setQuantity(grey, 6);
  assert.equal(page.cart.getCount(), 4);
  page.cart.setQuantity(grey, 1);
  assert.equal(page.cart.getCount(), 1);
  page.cart.setQuantity(grey, 0);
  assert.equal(page.cart.getCount(), 0);
});

test('cart controls permit reductions but block increases when a stock hold exceeds availability', () => {
  const page = fixture();
  page.runCart();
  for (const stock of [0, 1]) {
    page.cart.setCatalog({ [grey]: { ...page.cart.catalog[grey], inventory_quantity: stock, inventory_status: stock ? 'low_stock' : 'out_of_stock' } });
    const all = root => [root, ...root.children.flatMap(all)];
    const controls = all(page.ids.cartItemsList);
    const input = controls.find(el => el.dataset.cartQuantity === grey);
    assert.equal(input.max, '2');
    assert.equal(input.min, '1');
    assert.equal(controls.find(el => el.dataset.cartAction === 'increase').disabled, true);
    assert.equal(page.ids.checkoutSubmit.disabled, true);
  }
});

test('known stock shortages block forced checkout submissions and recover after a reduction', async () => {
  const page = fixture();
  page.cart.setCatalog({ [grey]: { ...page.cart.catalog[grey], inventory_quantity: 1, inventory_status: 'low_stock' } });
  assert.match(page.ids.checkoutStatus.textContent, /no longer available/);
  await page.submit();
  assert.equal(page.calls.length, 0);
  assert.equal(page.setupCalls.length, 1);
  page.cart.setQuantity(grey, 1);
  assert.equal(page.ids.checkoutSubmit.disabled, false);
  assert.equal(page.ids.checkoutStatus.textContent, '');
});

test('a stock hold does not block verification of its existing paid session', async () => {
  let paid = false;
  const page = fixture({ search: successQuery, fetch: async () => ({ ok: true, json: async () => ({ paid, order_number: order }) }) });
  page.cart.setCatalog({ [grey]: { ...page.cart.catalog[grey], inventory_quantity: 0, inventory_status: 'out_of_stock' } });
  await settle();
  assert.match(page.ids.checkoutStatus.textContent, /contact support before paying again/);
  assert.equal(page.ids.checkoutVerifyPayment.hidden, false);
  paid = true;
  await page.retry();
  assert.equal(page.cart.getCount(), 0);
  assert.ok(page.calls.every(([url]) => url.endsWith('/checkout-status')));
});

test('cart quantities are capped at the server limit while admin prices drive totals', () => {
  const page = fixture();
  page.cart.addItem(grey, 500);
  assert.equal(page.cart.getCount(), 20);
  page.cart.setCatalog({ [grey]: { ...page.cart.catalog[grey], price: 12.34 } });
  assert.equal(page.cart.formatAED(page.cart.getSubtotal()), 'AED 246.80');
});

test('two or more sets waive AED 10 delivery in both checkout totals; one set still pays delivery', () => {
  const page = fixture();
  assert.equal(page.cart.getShippingTotal(), 0);
  assert.equal(page.cart.formatAED(page.cart.getTotal()), 'AED 87.78');
  assert.equal(page.ids.checkoutShipping.textContent, 'Free');
  assert.equal(page.ids.checkoutTotal.textContent, 'AED 87.78');
  assert.equal(page.ids.checkoutMobileTotal.textContent, 'AED 87.78');
  page.cart.setQuantity(grey,1);
  assert.equal(page.cart.getShippingTotal(),10);
  assert.equal(page.ids.checkoutTotal.textContent,'AED 53.89');
  assert.equal(page.ids.checkoutShipping.textContent,'AED 10.00');
  page.cart.clearCart();
  assert.equal(page.cart.getShippingTotal(), 0);
  assert.equal(page.cart.getTotal(), 0);
  assert.equal(page.ids.checkoutShipping.textContent, 'AED 0.00');
});

test('checkout fails closed when deployed delivery configuration is missing or different', async () => {
  for (const setup of [{ configured: true }, { configured:true,currency:'AED',shipping_total:10 }, { configured:true,currency:'AED',shipping_total:10,free_shipping_min_sets:3 }, { configured: true, currency: 'AED', shipping_total: 0 }, { configured: false, currency: 'AED', shipping_total: 10 }]) {
    const page = fixture({ setup });
    await page.submit();
    await page.submit();
    assert.equal(page.calls.length, 0);
    assert.equal(page.redirects.length, 0);
    assert.equal(page.cart.getCount(), 2);
    assert.match(page.ids.checkoutStatus.textContent, /Delivery settings are being updated/);
  }
});

test('cart controls honor the 20-set limit and sticky totals apply free combo delivery', () => {
  const page = fixture();
  page.runCart();
  page.cart.setQuantity(grey, 20);
  const all = root => [root, ...root.children.flatMap(all)];
  const controls = all(page.ids.cartItemsList);
  assert.equal(controls.find(el => el.dataset.cartQuantity === grey).max, '20');
  assert.equal(controls.find(el => el.dataset.cartAction === 'increase').disabled, true);
  assert.equal(page.ids.cartShipping.textContent, 'Free');
  assert.equal(page.ids.cartTotal.textContent, 'AED 877.80');
  assert.equal(page.ids.cartStickyTotal.textContent, 'AED 877.80');
});

test('combo additions are atomic and count matching or mixed colors toward free delivery',()=>{
  const page=fixture();page.cart.clearCart();
  const pink='pureform-4pc-set-pink';
  assert.equal(page.cart.addItems([null]), false);
  assert.equal(page.cart.getCount(), 0);
  page.cart.setCatalog({[grey]:{...page.cart.catalog[grey],inventory_quantity:1},[pink]:{id:pink,name:'Pink',price:37.8,inventory_quantity:1}});
  assert.equal(page.cart.addItems([{id:grey,quantity:1},{id:grey,quantity:1}]),false);
  assert.equal(page.cart.getCount(),0);
  assert.equal(page.cart.addItems([{id:grey,quantity:1},{id:pink,quantity:2}]),false);
  assert.equal(page.cart.getCount(),0);
  assert.equal(page.cart.addItems([{id:grey,quantity:1},{id:pink,quantity:1}]),true);
  assert.equal(page.cart.getCount(),2);
  assert.equal(page.cart.getShippingTotal(),0);
  assert.equal(page.cart.addItems([{id:pink,quantity:1}]),false);
  assert.equal(page.cart.getCount(),2);
  page.cart.removeItem(pink);
  assert.equal(page.cart.getShippingTotal(),10);
});

test('cart storage changes refresh checkout totals without writing back to storage', () => {
  const page = fixture();
  page.runCart();
  page.storage.set('pureform.cart.v1', JSON.stringify([{ id: grey, quantity: 1 }]));
  let writes = 0;
  const set = page.storage.set.bind(page.storage);
  page.storage.set = (...args) => { writes++; return set(...args); };
  page.window.dispatchEvent({ type: 'storage', key: 'pureform.cart.v1' });
  assert.equal(page.ids.checkoutTotal.textContent, 'AED 53.89');
  assert.equal(page.ids.cartTotal.textContent, 'AED 53.89');
  assert.equal(page.ids.checkoutShipping.textContent, 'AED 10.00');
  assert.equal(page.ids.cartSummaryCount.textContent, '1 item');
  assert.equal(writes, 0);
});

test('clearing storage in another tab empties both summaries and disables payment', () => {
  const page = fixture();
  page.runCart();
  page.storage.clear();
  page.window.dispatchEvent({ type: 'storage', key: null });
  assert.equal(page.cart.getCount(), 0);
  assert.equal(page.ids.checkoutTotal.textContent, 'AED 0.00');
  assert.equal(page.ids.cartTotal.textContent, 'AED 0.00');
  assert.equal(page.ids.checkoutSubmit.disabled, true);
  assert.equal(page.ids.cartItemsList.children.length, 0);
});

test('unrelated storage events are ignored and a restored page refreshes its summary', () => {
  const page = fixture();
  page.storage.set('pureform.cart.v1', JSON.stringify([{ id: grey, quantity: 1 }]));
  page.window.dispatchEvent({ type: 'storage', key: 'unrelated' });
  page.window.dispatchEvent({ type: 'storage', key: 'pureform.cart.v1', storageArea: {} });
  assert.equal(page.ids.checkoutTotal.textContent, 'AED 87.78');
  page.window.dispatchEvent({ type: 'pageshow', persisted: true });
  assert.equal(page.ids.checkoutTotal.textContent, 'AED 53.89');
});

test('an empty admin catalog keeps saved items but never restores purchasable fallback stock', async () => {
  const page = fixture();
  const product = { ...page.cart.catalog[grey] };
  page.cart.setCatalog({});
  assert.equal(page.cart.getCount(), 2);
  assert.equal(page.cart.getLineItems()[0].inventoryStatus, 'out_of_stock');
  assert.equal(page.cart.getLineItems()[0].inventoryQuantity, 0);
  assert.equal(page.cart.catalog[grey].visible, false);
  page.cart.addItem(grey, 1);
  assert.equal(page.cart.getCount(), 2);
  await page.submit();
  assert.equal(page.calls.length, 0);
  assert.equal(page.ids.checkoutSubmit.disabled, true);
  page.cart.setCatalog({ [grey]: product });
  assert.equal(page.cart.catalog[grey].inventory_quantity, 24);
  assert.equal(page.ids.checkoutSubmit.disabled, false);
});

test('hidden saved colors stay reviewable and removable when other products remain available', () => {
  const page = fixture();
  const pink = 'pureform-4pc-set-pink';
  const product = { ...page.cart.catalog[grey] };
  page.cart.setCatalog({ [grey]: product, [pink]: { name: 'Pink admin title', price: 30, inventory_quantity: 12 } });
  page.cart.addItem(pink, 1);
  page.cart.setCatalog({ [grey]: product });
  assert.equal(page.cart.getLineItems().length, 2);
  assert.equal(page.cart.getLineItems()[1].name, 'Pink admin title');
  assert.equal(page.cart.getLineItems()[1].inventoryStatus, 'out_of_stock');
  assert.equal(page.ids.checkoutSubmit.disabled, true);
  page.cart.removeItem(pink);
  assert.equal(page.ids.checkoutSubmit.disabled, false);
});

test('initial empty catalogs and explicitly hidden listings fail closed', () => {
  const page = fixture({ initialCatalog: {} });
  assert.equal(page.cart.getCount(), 2);
  assert.equal(page.ids.checkoutSubmit.disabled, true);
  page.cart.setCatalog({ [grey]: { price: 12, inventory_quantity: 24, inventory_status: 'in_stock', visible: false } });
  page.cart.addItem(grey, 1);
  assert.equal(page.cart.getCount(), 2);
  assert.equal(page.cart.getLineItems()[0].inventoryQuantity, 0);
  assert.equal(page.ids.checkoutSubmit.disabled, true);
});

test('saved cart data cannot create inherited or unknown products', () => {
  const page = fixture();
  page.storage.set('pureform.cart.v1', JSON.stringify([
    { id: 'constructor', quantity: 1 }, { id: '__proto__', quantity: 1 }, { id: 'toString', quantity: 1 },
    { id: 'missing', quantity: 1 }, null, { id: grey, quantity: 1 }
  ]));
  assert.deepEqual(copy(page.cart.getCart()), [{ id: grey, quantity: 1 }]);
  assert.equal(page.cart.getLineItems().length, 1);
});

test('quantity and catalog changes update existing cart controls instead of replacing them', () => {
  const page = fixture();
  page.runCart();
  const row = page.ids.cartItemsList.children[0];
  const input = row.querySelector('input');
  page.cart.setQuantity(grey, 3);
  assert.equal(page.ids.cartItemsList.children[0], row);
  assert.equal(row.querySelector('input'), input);
  assert.equal(input.value, 3);
  page.cart.setCatalog({ [grey]: { ...page.cart.catalog[grey], price: 15 } });
  assert.equal(page.ids.cartItemsList.children[0], row);
  assert.equal(row.querySelector('input'), input);
  assert.equal(row.querySelector('.cart-item-total').textContent, 'AED 45.00');
});

test('changes from another tab during payment verification preserve the newer cart', async () => {
  let resolve;
  const page = fixture({ search: successQuery, fetch: () => new Promise(done => { resolve = done; }) });
  page.storage.set('pureform.cart.v1', JSON.stringify([{ id: grey, quantity: 1 }]));
  page.window.dispatchEvent({ type: 'storage', key: 'pureform.cart.v1' });
  assert.equal(page.ids.checkoutSubmit.disabled, true);
  resolve({ ok: true, json: async () => ({ paid: true, order_number: order }) });
  await settle();
  assert.equal(page.cart.getCount(), 1);
  assert.equal(page.ids.checkoutTotal.textContent, 'AED 53.89');
  assert.match(page.ids.checkoutStatus.textContent, /current cart was kept/);
});
