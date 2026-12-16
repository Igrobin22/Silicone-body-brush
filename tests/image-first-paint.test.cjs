// Photos saved in Admin > Image editor must be in the first paint: no original photo
// may flash before the saved one. functions/_middleware.js writes them into the HTML;
// the browser script uses the embedded list and only covers photos added later.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, readdirSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const read = file => readFileSync(path.join(root, file), 'utf8');
const imageUrl = require('../assets/pureform-image-url.js');

function runOverrides({ embedded, fetchImpl, elements, htmlState = 'server' }) {
  const attributes = { 'data-pf-images': htmlState };
  const documentElement = { getAttribute: name => attributes[name], setAttribute: (name, value) => { attributes[name] = value; } };
  const probes = [];
  const fetchCalls = [];
  vm.runInNewContext(read('assets/pureform-image-overrides.js'), {
    window: { PUREFORM_SITE_IMAGES: [{ id: 'home-tool-face' }, { id: 'review-1' }], PUREFORM_SUPABASE_CONFIG: { url: 'https://db.test', anonKey: 'public' }, PUREFORM_IMAGE_URL: imageUrl },
    document: {
      nodeType: 9, baseURI: 'https://shop.test/', body: {}, documentElement,
      getElementById: id => (id === 'pf-image-overrides' && embedded ? { textContent: JSON.stringify(embedded) } : null),
      querySelectorAll: () => elements
    },
    URL, AbortSignal, setTimeout, clearTimeout, MutationObserver: class { observe() {} },
    Image: class { set src(value) { probes.push(value); } },
    fetch: async (...args) => { fetchCalls.push(args); return fetchImpl(); }
  });
  return { attributes, probes, fetchCalls };
}

function img(key, src, complete) {
  const attrs = { src, srcset: 'old-600.webp 600w' };
  return {
    dataset: { pfImage: key }, localName: 'img', complete, isConnected: true,
    getAttribute: name => attrs[name], setAttribute: (name, value) => { attrs[name] = value; },
    removeAttribute: name => { delete attrs[name]; }, attrs
  };
}

test('server and browser build identical, bounded photo URLs and ignore unsafe rows', () => {
  const rows = [
    { key: 'image.home-tool-face', value: 'https://res.cloudinary.com/demo/image/upload/v1/tool.png' },
    { key: 'image.review-1', value: 'assets/reviews/new.webp' },
    { key: 'image.hero-background', value: 'https://res.cloudinary.com/demo/image/upload/v2/bg.png' },
    { key: 'image.review-2', value: 'javascript:alert(1)' },
    { key: 'image.review-3', value: 'http://insecure.test/a.webp' },
    { key: 'image.Bad Key', value: 'https://ok.test/a.webp' },
    { key: 'website.design.v1', value: '{}' }
  ];
  assert.deepEqual(imageUrl.overridesFromRows(rows, 'https://shop.test/'), {
    'home-tool-face': 'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,c_limit,w_1400/v1/tool.png',
    'review-1': 'https://shop.test/assets/reviews/new.webp',
    'hero-background': 'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,c_limit,w_2400/v2/bg.png'
  });
  assert.deepEqual(imageUrl.overridesFromRows(rows, 'https://shop.test/', new Set(['review-1'])), { 'review-1': 'https://shop.test/assets/reviews/new.webp' });
});

test('with the server-embedded list the browser makes no request and swaps unpainted photos at once', async () => {
  const unpainted = img('review-1', 'assets/reviews/old.webp', false);
  const { probes, fetchCalls } = runOverrides({
    embedded: { 'review-1': 'https://shop.test/assets/reviews/new.webp' },
    fetchImpl: async () => { throw new Error('must not fetch'); },
    elements: [unpainted]
  });
  await new Promise(setImmediate);
  assert.equal(fetchCalls.length, 0);
  assert.equal(probes.length, 0);
  assert.equal(unpainted.attrs.src, 'https://shop.test/assets/reviews/new.webp');
  assert.equal(unpainted.attrs.srcset, undefined);
  assert.equal(unpainted.dataset.pfFallback, 'assets/reviews/old.webp');
});

test('photos already rendered with the saved URL are left alone', async () => {
  const done = img('review-1', 'https://shop.test/assets/reviews/new.webp', true);
  const { probes } = runOverrides({ embedded: { 'review-1': 'https://shop.test/assets/reviews/new.webp' }, fetchImpl: async () => ({}), elements: [done] });
  await new Promise(setImmediate);
  assert.equal(probes.length, 0);
  assert.equal(done.attrs.srcset, 'old-600.webp 600w');
});

test('without the embedded list, hidden photo slots are revealed once the list loads or fails', async () => {
  const loaded = runOverrides({ fetchImpl: async () => ({ ok: true, json: async () => [] }), elements: [], htmlState: 'pending' });
  await new Promise(setImmediate);
  assert.equal(loaded.fetchCalls.length, 1);
  assert.equal(loaded.attributes['data-pf-images'], 'client');

  const failed = runOverrides({ fetchImpl: async () => { throw new Error('offline'); }, elements: [], htmlState: 'pending' });
  await new Promise(setImmediate);
  assert.equal(failed.attributes['data-pf-images'], 'client');
});

test('a photo loaded behind the hidden placeholder is swapped before it is revealed', async () => {
  const loadedButHidden = img('review-1', 'assets/reviews/old.webp', true);
  const { probes, attributes } = runOverrides({
    fetchImpl: async () => ({ ok: true, json: async () => [{ key: 'image.review-1', value: 'assets/reviews/new.webp' }] }),
    elements: [loadedButHidden],
    htmlState: 'pending'
  });
  await new Promise(setImmediate);
  assert.equal(probes.length, 0);
  assert.equal(loadedButHidden.attrs.src, 'https://shop.test/assets/reviews/new.webp');
  assert.equal(attributes['data-pf-images'], 'client');
});

test('every page with editable photos runs the middleware and loads the shared URL rules first', () => {
  const routes = JSON.parse(read('_routes.json'));
  const middleware = read('functions/_middleware.js');
  assert.match(middleware, /from '\.\.\/assets\/pureform-image-url\.js'/);
  assert.match(middleware, /delete\('If-None-Match'\)/);
  assert.match(middleware, /delete\('ETag'\)/);
  const pages = readdirSync(root).filter(file => file.endsWith('.html') && file !== 'floating-studio-preview.html');
  for (const page of pages) {
    const html = read(page);
    const hasPhotos = /data-pf-image=|pureform-image-overrides\.js|data-pf-listing-photo=/.test(html);
    const name = page.replace(/\.html$/, '');
    if (!hasPhotos) {
      assert.ok(!routes.include.includes('/' + page), page + ' should not run the middleware');
      continue;
    }
    for (const route of name === 'index' ? ['/', '/index', '/index.html'] : ['/' + name, '/' + page]) assert.ok(routes.include.includes(route), page + ' missing route ' + route);
    if (!html.includes('pureform-image-overrides.js')) continue;
    const helper = html.indexOf('assets/pureform-image-url.js');
    const overrides = html.indexOf('assets/pureform-image-overrides.js');
    assert.ok(helper > 0 && helper < overrides, page + ' must load pureform-image-url.js before the overrides script');
  }
  assert.ok(!routes.include.some(route => route.startsWith('/admin') || route.startsWith('/assets')));
});

test('built-in product card photos are tagged so the server can draw the listing photo', () => {
  for (const page of ['index.html', 'products.html', 'cart.html']) {
    const html = read(page);
    for (const [tag] of html.matchAll(/<img[^>]*assets\/products\/(?:grey|black|pink)-main\.webp[^>]*>/g)) {
      const color = tag.match(/(grey|black|pink)-main/)[1];
      assert.match(tag, new RegExp('data-pf-listing-photo="pureform-4pc-set-' + color + '"'), page);
    }
  }
  const middleware = read('functions/_middleware.js');
  assert.match(middleware, /img\[data-pf-listing-photo\]/);
  assert.match(middleware, /pf-catalog-data/);
});
