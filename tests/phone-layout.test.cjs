const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const css = read('assets/rinseform-mobile.css');
const pages = ['index', 'products', 'pureform-product-detail', 'cart', 'checkout', 'account', 'about', 'reviews', 'contact', 'policy', '404'];

test('every shop page loads the phone styles after the brand styles', () => {
  for (const page of pages) {
    const html = read(page + '.html');
    assert.ok(html.indexOf('rinseform-mobile.css') > html.indexOf('rinseform-brand.css'), page);
  }
});

test('blocks are only hidden inside phone rules, apart from the empty cart badge', () => {
  const shared = css.slice(0, css.indexOf('@media'));
  assert.deepEqual(shared.match(/[^}]*\{[^}]*display: none[^}]*\}/g).map(rule => rule.includes('nav-cart-count') || rule.includes('details-marker')), [true, true]);
});

test('the cart badge follows the real cart count', () => {
  assert.match(read('assets/pureform-cart.js'), /setAttribute\('data-count', String\(count\)\)/);
  assert.match(css, /\[data-count="0"\]/);
});

test('a lone last product fills its row on phones', () => {
  assert.match(css, /\.collection-grid > \.pf-product-card:last-child:nth-child\(odd\)/);
  assert.match(css, /grid-column: 1 \/ -1/);
});
