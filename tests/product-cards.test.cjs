const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('first-paint product cards show only photo, name, price and one action', () => {
  for (const file of ['index.html', 'products.html']) {
    const cards = read(file).match(/<article class="pf-product-card[\s\S]*?<\/article>/g);
    assert.equal(cards.length, 3, file);
    for (const card of cards) {
      const text = card.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      assert.match(text, /^(Grey|Black|Pink) 4-Piece Silicone Brush Set AED \d+ View set$/, file);
    }
  }
});

test('catalog cards do not bring back labels, feature lines or delivery terms', () => {
  const js = read('assets/pureform-public-catalog.js');
  const cards = js.slice(js.indexOf('function renderListingCards'), js.indexOf('function renderShadeCards'));
  assert.doesNotMatch(cards, /New arrival|In stock|pf-listing-features|pf-listing-delivery|item\.description/);
  assert.match(cards, /badge\.hidden = !badge\.textContent/);
});

test('product grids keep one standard size: three columns on desktop and two on phones', () => {
  const css = read('assets/pureform-retail.css');
  assert.match(css, /\.home-page \.pgrid,\s*\.retail-page \.collection-grid \{ max-width: 960px;/);
  assert.match(css, /@media \(max-width: 600px\) \{\s*\.home-page \.pgrid,\s*\.retail-page \.collection-listing \.collection-grid \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
});
