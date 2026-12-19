const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = readFileSync(path.join(__dirname, '../assets/pureform-public-catalog.js'), 'utf8');

async function fixture() {
  const window = { dispatchEvent() {}, addEventListener() {} };
  const context = vm.createContext({
    window, URL, document: { readyState: 'loading', addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; } },
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } }
  });
  const instrumented = source.replace(/\}\)\(\);\s*$/, 'window.catalogTest = { normalizeListing, normalizeListings }; })();');
  new vm.Script(instrumented).runInContext(context);
  await window.PureFormCatalog.ready;
  return window.catalogTest;
}

test('public product copy never uses admin inventory notes', async () => {
  const catalog = await fixture();
  const product = catalog.normalizeListing({
    slug: 'pureform-4pc-set-pink', name: 'Owner product title', description: 'Owner public description',
    inventory_note: 'INTERNAL: Dedicated product photography and shipment tracking',
    price: 42, discount: 10, inventory_quantity: 12, inventory_status: 'low_stock', visible: true
  });
  assert.equal(product.name, 'Owner product title');
  assert.equal(product.description, 'Owner public description');
  assert.equal(product.meta, 'Pink set / 4 tools');
  assert.equal(product.inventory_note, undefined);
  assert.ok(!JSON.stringify(product).includes('INTERNAL:'));
  assert.equal(product.priceText, 'AED 37.80');
  assert.ok(product.fit.includes('Free UAE delivery with 2+ sets. One set: AED 10 delivery.'));
});

test('catalog follows admin discount dates and stock, keeping only the three canonical colors', async () => {
  const catalog = await fixture();
  const grey = {
    slug: 'pureform-4pc-set-grey', name: 'Grey', price: 100, discount: 25, discount_mode: 'fixed',
    discount_starts_at: new Date(Date.now() + 86400000).toISOString(), inventory_quantity: 0, inventory_status: 'in_stock'
  };
  assert.equal(catalog.normalizeListing(grey).priceText, 'AED 100.00');
  assert.equal(catalog.normalizeListing(grey).inventoryStatusText, 'Out of stock');
  assert.equal(catalog.normalizeListing({ ...grey, discount_starts_at: null, discount_ends_at: new Date(Date.now() - 86400000).toISOString() }).priceText, 'AED 100.00');
  assert.equal(catalog.normalizeListing({ ...grey, discount_mode: 'ongoing' }).priceText, 'AED 75.00');
  const listings = catalog.normalizeListings([grey, { slug: 'unknown-product', price: 1 }]);
  assert.equal(listings.length, 1);
  assert.equal(listings[0].id, 'pureform-4pc-set-grey');
});

test('scarcity copy follows actual available quantity, not a stale low-stock flag', async () => {
  const catalog = await fixture();
  const listing = { slug: 'pureform-4pc-set-pink', price: 42, inventory_status: 'low_stock' };
  assert.equal(catalog.normalizeListing({ ...listing, inventory_quantity: 12 }).inventoryStatusText, 'In stock');
  assert.equal(catalog.normalizeListing({ ...listing, inventory_quantity: 6 }).inventoryStatusText, 'In stock');
  assert.equal(catalog.normalizeListing({ ...listing, inventory_quantity: 5, inventory_status: 'in_stock' }).inventoryStatusText, 'Only 5 left');
  assert.equal(catalog.normalizeListing({ ...listing, inventory_quantity: 1 }).inventoryStatusText, 'Only 1 left');
  assert.equal(catalog.normalizeListing({ ...listing, inventory_quantity: 0 }).inventoryStatusText, 'Out of stock');
  assert.equal(catalog.normalizeListing({ ...listing, inventory_quantity: 12, inventory_status: 'out_of_stock' }).inventoryStatusText, 'Out of stock');
});

test('raw versioned Cloudinary photos use bounded delivery without modifying admin originals', async () => {
  const catalog = await fixture();
  const original = 'https://res.cloudinary.com/dqjilscgl/image/upload/v1779553535/grey_Head_h1duwj.png';
  const record = { slug: 'pureform-4pc-set-grey', photo_urls: [original], price: 100 };
  const product = catalog.normalizeListing(record);
  assert.equal(product.image, 'https://res.cloudinary.com/dqjilscgl/image/upload/f_auto,q_auto,c_limit,w_1400/v1779553535/grey_Head_h1duwj.png');
  assert.equal(product.images[0], product.image);
  assert.equal(record.photo_urls[0], original);
  assert.equal(catalog.normalizeListing({ ...record, photo_urls: product.images }).image, product.image);
});

test('every gallery, tool detail and local fallback stays in its selected color; admin order wins', async () => {
  const catalog = await fixture();
  for (const [color, count] of Object.entries({ grey: 9, black: 7, pink: 9 })) {
    const row = { slug: 'pureform-4pc-set-' + color, price: 40 };
    const product = catalog.normalizeListing(row);
    assert.equal(product.images.length, count);
    assert.equal(product.imageFallback, 'assets/products/' + color + '-main.webp');
    assert.equal(product.toolImages.length, 4);
    if (color === 'grey') {
      const tools = ['03_Front_Right_Quarter_jefcxf', 'body_pad_01_Front_Hero', 'scalp_massager_03_Front_Low', 'hex_scrubber_06_Face_On_Inspection'];
      product.toolImages.forEach((url, index) => assert.ok(url.includes('/f_auto,q_auto,w_800/') && url.endsWith('/' + tools[index])));
    } else {
      for (const url of product.toolImages) assert.ok(product.images.includes(url));
    }
    const admin = catalog.normalizeListing({ ...row, photo_urls: ['https://example.test/new-main.webp', product.images[0]] });
    assert.equal(admin.image, 'https://example.test/new-main.webp');
    assert.equal(admin.images.length, 2);
    assert.equal(admin.images[1], product.images[0]);
  }
});

test('existing crops, signed URLs, local files and other image hosts stay untouched', async () => {
  const catalog = await fixture();
  const images = [
    'https://res.cloudinary.com/demo/image/upload/c_crop,w_500,h_500/v123/photo.png',
    'https://res.cloudinary.com/demo/image/upload/s--signature--/v123/photo.png',
    'https://res.cloudinary.com/demo/image/upload/v123/photo.png?__cld_token__=fixture',
    'https://res.cloudinary.com/demo/image/upload/v123/photo.png#original',
    'https://res.cloudinary.com.attacker.test/demo/image/upload/v123/photo.png',
    'https://images.example.test/photo.png',
    'assets/pureform-body-brush.png'
  ];
  for (const image of images) {
    assert.equal(catalog.normalizeListing({ slug: 'pureform-4pc-set-grey', photo_urls: [image] }).image, image);
  }
});

async function liveFixture() {
  let rows = [{ slug: 'pureform-4pc-set-grey', name: 'Grey', price: 50, inventory_quantity: 24, visible: true }];
  let sales = [{ slug: rows[0].slug, total_sold: 7, sold_this_week: 2 }];
  let error = null;
  let requests = 0;
  const events = [];
  const status = { textContent: '', hidden: false, getAttribute() { return 'pureform-4pc-set-grey'; } };
  const announcement = { textContent: 'Free UAE delivery with 2+ sets' };
  const document = {
    readyState: 'loading', visibilityState: 'visible', addEventListener() {}, querySelector() { return null; },
    querySelectorAll(selector) { return selector === '[data-pf-live-status]' ? [status] : selector === '.promo-message' ? [announcement] : []; }
  };
  const urls = [];
  // The catalog reads Supabase REST directly (no supabase-js library).
  const fetch = async (href, options = {}) => {
    const url = new URL(href);
    urls.push({ url, options });
    if (url.pathname === '/rest/v1/site_listings') {
      requests++;
      return error ? { ok: false, status: 503, json: async () => ({}) } : { ok: true, status: 200, json: async () => rows };
    }
    if (url.pathname === '/rest/v1/rpc/get_public_sales_totals') return { ok: true, status: 200, json: async () => sales };
    throw new Error('Unexpected request ' + href);
  };
  const window = {
    PUREFORM_SUPABASE_CONFIG: { url: 'https://catalog.test', anonKey: 'public-test-key' },
    dispatchEvent(event) { events.push(event.type); }, addEventListener() {}, setInterval() {}
  };
  const context = vm.createContext({
    window, document, URL, fetch,
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } }
  });
  new vm.Script(source).runInContext(context);
  await window.PureFormCatalog.ready;
  window.PureFormCatalog.updateLiveStatus();
  return {
    catalog: window.PureFormCatalog, status, announcement, document, events,
    setRows(value) { rows = value; }, setSales(value) { sales = value; }, setError(value) { error = value; },
    requests() { return requests; }, urls
  };
}

test('real stock and sales refresh in place without rebuilding unchanged product grids', async () => {
  const live = await liveFixture();
  assert.equal(live.status.textContent, '7 sold / 2 this week');
  live.setRows([{ slug: 'pureform-4pc-set-grey', name: 'Grey', price: 50, inventory_quantity: 23, visible: true }]);
  live.setSales([{ slug: 'pureform-4pc-set-grey', total_sold: 8, sold_this_week: 3 }]);
  const before = live.events.filter(type => type === 'pureform:catalog-ready').length;
  await live.catalog.refresh();
  assert.equal(live.status.textContent, '8 sold / 3 this week');
  assert.equal(live.events.filter(type => type === 'pureform:catalog-ready').length, before);
  assert.ok(live.events.includes('pureform:catalog-refresh'));
  await live.catalog.refresh();
  assert.equal(live.status.textContent, '8 sold / 3 this week');
});

test('catalog prices still apply configured discounts without advertising percentages', async () => {
  const live = await liveFixture();
  live.setRows([{ slug: 'pureform-4pc-set-pink', price: 42, discount: 10, inventory_quantity: 12, visible: true }]);
  await live.catalog.refresh();
  assert.equal(live.catalog.getProduct('pureform-4pc-set-pink').priceText, 'AED 37.80');
  assert.equal(live.announcement.textContent, 'Free UAE delivery with 2+ sets');
});

test('discounted unit prices round to fils before cart quantities, matching hosted checkout', async () => {
  const catalog = await fixture();
  const product = catalog.normalizeListing({ slug: 'pureform-4pc-set-grey', price: 79.99, discount: 25, inventory_quantity: 24 });
  assert.equal(product.price, 59.99);
  assert.equal(product.priceText, 'AED 59.99');
  const storage = new Map();
  const window = { PureFormCatalog: { getCatalogSync: () => ({ [product.id]: product }) }, addEventListener() {}, dispatchEvent() {} };
  const context = vm.createContext({ window, document: { readyState: 'loading', addEventListener() {}, querySelectorAll() { return []; } },
    localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } }
  });
  new vm.Script(readFileSync(path.join(__dirname, '../assets/pureform-cart.js'), 'utf8')).runInContext(context);
  window.PureFormCart.addItem(product.id, 3);
  assert.equal(window.PureFormCart.formatAED(window.PureFormCart.getSubtotal()), 'AED 179.97');
  assert.equal(window.PureFormCart.formatAED(window.PureFormCart.getLineItems()[0].lineTotal), 'AED 179.97');
});

test('public stock only calls out genuine low inventory and omits zero sales', async () => {
  const live = await liveFixture();
  const slug = 'pureform-4pc-set-grey';
  const row = { slug, price: 50, visible: true };
  live.setSales([{ slug, total_sold: 0, sold_this_week: 0 }]);
  for (const [quantity, text] of [[15, 'Only 15 left'], [4, 'Only 4 left'], [16, ''], [0, '']]) {
    live.setRows([{ ...row, inventory_quantity: quantity }]);
    await live.catalog.refresh();
    live.catalog.updateLiveStatus();
    assert.equal(live.catalog.getLowStockText(slug), text);
  }
  assert.equal(live.status.hidden, true);
  live.setSales([{ slug, total_sold: 8, sold_this_week: 0 }]);
  await live.catalog.refresh();
  assert.equal(live.status.textContent, '8 sold');
});

test('the shared catalog loads before the cart and storefront headers show the delivery message', () => {
  for (const file of ['index.html', 'products.html', 'pureform-product-detail.html', 'cart.html', 'checkout.html', 'about.html', 'reviews.html', 'contact.html', 'policy.html']) {
    const html = readFileSync(path.join(__dirname, '..', file), 'utf8');
    const catalogScripts = [...html.matchAll(/src="assets\/pureform-public-catalog\.js(?:\?v=[\w-]+)?"/g)];
    assert.equal(catalogScripts.length, 1, file);
    const catalogScript = catalogScripts[0].index;
    assert.ok(html.indexOf('src="assets/pureform-supabase-config.js"') < catalogScript, file);
    const cartScript = html.match(/src="assets\/pureform-cart\.js(?:\?v=[\w-]+)?"/);
    assert.ok(cartScript && catalogScript < cartScript.index, file);
    if (file !== 'checkout.html') assert.match(html, /class="promo-message">Free UAE delivery with 2\+ sets<\/div>/, file);
  }
});

test('empty public catalog stays empty, and failed refresh hides stale claims until recovery', async () => {
  const live = await liveFixture();
  live.setError(new Error('Offline'));
  await live.catalog.refresh();
  assert.equal(live.catalog.isFresh(), false);
  assert.equal(live.status.hidden, true);
  live.setError(null);
  live.setRows([]);
  await live.catalog.refresh();
  assert.equal(live.catalog.isFresh(), true);
  assert.equal(live.catalog.getListingsSync().length, 0);
  live.catalog.updateLiveStatus();
  assert.equal(live.status.hidden, true);
});

test('hidden pages do not poll and simultaneous refreshes share one request', async () => {
  const live = await liveFixture();
  const before = live.requests();
  live.document.visibilityState = 'hidden';
  await live.catalog.refresh();
  assert.equal(live.requests(), before);
  live.document.visibilityState = 'visible';
  const first = live.catalog.refresh();
  assert.equal(live.catalog.refresh(), first);
  await first;
  assert.equal(live.requests(), before + 1);
});

test('invalid aggregate sales do not create fake sold counts', async () => {
  const live = await liveFixture();
  live.setSales([{ slug: 'pureform-4pc-set-grey', total_sold: 1, sold_this_week: 9 }]);
  await live.catalog.refresh();
  assert.equal(live.status.textContent, '');
  assert.equal(live.status.hidden, true);
});

test('listings are read with one REST query and no third-party library', async () => {
  assert.doesNotMatch(source, /cdn\.jsdelivr|createClient|import\(['"]https/);
  const live = await liveFixture();
  const listing = live.urls.find(entry => entry.url.pathname === '/rest/v1/site_listings');
  assert.equal(listing.url.searchParams.get('visible'), 'eq.true');
  assert.equal(listing.url.searchParams.get('order'), 'sort_order.asc,name.asc');
  assert.match(listing.url.searchParams.get('slug'), /^in\.\(pureform-4pc-set-grey,pureform-4pc-set-black,pureform-4pc-set-pink,/);
  assert.equal(listing.options.headers.apikey, 'public-test-key');
  const sales = live.urls.find(entry => entry.url.pathname === '/rest/v1/rpc/get_public_sales_totals');
  assert.equal(sales.options.method, 'POST');
});

test('listings embedded by the server are drawn at once without a request', async () => {
  const rows = [{ slug: 'pureform-4pc-set-black', name: 'Black', price: 70, inventory_quantity: 9, visible: true, photo_urls: ['https://res.cloudinary.com/demo/image/upload/v9/black.png'] }];
  const attributes = { 'data-pf-catalog': 'server' };
  let requested = 0;
  const window = { PUREFORM_SUPABASE_CONFIG: { url: 'https://catalog.test', anonKey: 'k' }, dispatchEvent() {}, addEventListener() {} };
  const document = {
    readyState: 'loading', visibilityState: 'visible', addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; },
    documentElement: { getAttribute: name => attributes[name], setAttribute: (name, value) => { attributes[name] = value; } },
    getElementById: id => (id === 'pf-catalog-data' ? { textContent: JSON.stringify({ listings: rows, sales: [{ slug: 'pureform-4pc-set-black', total_sold: 3, sold_this_week: 1 }] }) } : null)
  };
  const context = vm.createContext({ window, document, URL, fetch: async () => { requested++; throw new Error('must not fetch'); },
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } } });
  new vm.Script(source).runInContext(context);
  // Available synchronously, before the first paint.
  const listings = window.PureFormCatalog.getListingsSync();
  assert.deepEqual(Array.from(listings, item => item.id), ['pureform-4pc-set-black']);
  assert.equal(listings[0].image, 'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,c_limit,w_1400/v9/black.png');
  await window.PureFormCatalog.ready;
  assert.equal(requested, 0);
  assert.equal(window.PureFormCatalog.isFresh(), true);
});

test('the server delivers listing photos with exactly the catalog URL rules', async () => {
  const shared = require('../assets/pureform-image-url.js');
  const catalog = await fixture();
  for (const photo of [
    'https://res.cloudinary.com/demo/image/upload/v123/photo.png',
    'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,w_1600/silicone_set_grey',
    'https://res.cloudinary.com/demo/image/upload/v123/photo.png?x=1',
    'https://images.example.test/photo.png',
    'assets/products/grey-main.webp'
  ]) {
    assert.equal(shared.listingPhotoUrl(photo), catalog.normalizeListing({ slug: 'pureform-4pc-set-grey', photo_urls: [photo] }).image, photo);
  }
  const middleware = readFileSync(path.join(__dirname, '../functions/_middleware.js'), 'utf8');
  const fields = /LISTING_FIELDS = '([^']+)'/;
  assert.equal(middleware.match(fields)[1], source.match(fields)[1]);
});
