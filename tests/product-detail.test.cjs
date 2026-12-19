const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = readFileSync(path.join(__dirname, '../pureform-product-detail.html'), 'utf8');
const css = readFileSync(path.join(__dirname, '../assets/pureform-product.css'), 'utf8');

function productFunction(name) {
  return html.match(new RegExp('      function ' + name + '\\([^]*?\\n      \\}'))[0];
}

function fixture() {
  const elements = new Map();
  const gallery = { frames: [], scrollLeft: 0, activeIndex: 0 };
  function element(id) {
    if (!elements.has(id)) elements.set(id, { textContent: '', hidden: false, setAttribute(name,value) { this[name]=value; }, classList: { toggle(name, value) { this[name] = value; } } });
    return elements.get(id);
  }
  const product = {
    id: 'pink', name: 'Owner product title', color: 'Pink', price: 37.8, priceText: 'AED 37.80',
    regularPrice: 42, regularPriceText: 'AED 42.00', discountActive: true, discountLabel: '10% off', fit: ['Owner detail'],
    images: ['pink-1.webp', 'pink-2.webp'],
  };
  const context = vm.createContext({
    products: { pink: product }, fallbackId: 'pink', activeProductId: '', selectedQuantity: 2, renderedGalleryKey: '',
    publicCatalog: { updateLiveStatus() {} },
    document: { getElementById: element, querySelector: element },
    productName: element('name'), productLead: element('lead'), productPrice: element('price'),
    productCare: element('care'),
    productPriceNote: element('payment'), availabilityLine: element('availability'),
    getPriceText: p => p.priceText, getProductDescription: () => 'Owner description',
    getAvailabilityText: p => p.available === false ? 'Out of stock' : 'In stock',
    isProductAvailable: p => p.available !== false && p.visible !== false && p.inventory_status !== 'out_of_stock',
    renderGallery(p) {
      gallery.frames = p.images.map(src => ({ src }));
      gallery.scrollLeft = 0;
      gallery.activeIndex = 0;
    },
    renderFitList() {}, renderToolPhotos() {}, renderRelatedProducts() {}, renderSetLinks() {},
    setQuantity() {}, updateStructuredData() {},
  });
  new vm.Script(['getProductImages', 'updatePricing', 'getStockText', 'renderProduct'].map(productFunction).join('\n')).runInContext(context);
  return { context, product, element, gallery, render: () => context.renderProduct('pink') };
}

function catalogFixture() {
  const f = fixture();
  const callbacks = {};
  const records = Object.fromEntries(['grey', 'black', 'pink'].map(color => {
    const id = 'pureform-4pc-set-' + color;
    return [id, { ...f.product, id, name: color + ' set', color, images: [color + '-1.webp', color + '-2.webp'], visible: true, inventory_quantity: 12, inventory_status: 'in_stock' }];
  }));
  Object.assign(f.context, {
    products: { ...records }, fallbackId: 'pureform-4pc-set-grey', activeProductId: 'pureform-4pc-set-grey', URLSearchParams,
    window: { location: { search: '?product=pureform-4pc-set-grey' }, addEventListener(name, callback) { callbacks[name] = callback; } },
  });
  const listeners = ['pureform:catalog-ready', 'pureform:catalog-refresh', 'popstate'].map(name =>
    html.match(new RegExp("      window.addEventListener\\('" + name + "',[^]*?\\n      \\}\\);"))[0]);
  new vm.Script(['getRequestedProduct', 'withCurrentProduct', 'syncCatalog'].map(productFunction).concat(listeners).join('\n')).runInContext(f.context);
  f.context.renderProduct(f.context.activeProductId);
  return {
    ...f, records,
    ready(catalog) { callbacks['pureform:catalog-ready']({ detail: { catalog } }); },
    refresh(catalog) { callbacks['pureform:catalog-refresh']({ detail: { catalog } }); },
    navigate(id) {
      f.context.window.location.search = '?product=' + id;
      callbacks.popstate();
    },
  };
}

test('purchase header, price, color and specifications use the same catalog record', () => {
  const f = fixture();
  f.render();
  assert.equal(f.element('name').textContent, 'Owner product title');
  assert.equal(f.element('price').textContent, 'AED 37.80');
  assert.equal(f.element('productColor').textContent, 'Pink');
  assert.equal(f.element('productSpecColor').textContent, 'Pink');
  assert.equal(f.element('productBreadcrumb').textContent, 'Pink set');
  assert.equal(f.element('lead').textContent, 'Owner description');
});

test('an ended discount changes the selling price without publishing a compare-at price', () => {
  const f = fixture();
  f.render();
  f.product.discountActive = false;
  f.product.priceText = 'AED 42.00';
  f.render();
  assert.equal(f.element('price').textContent, 'AED 42.00');
  assert.doesNotMatch(html, /id="product(?:Compare|Saving)"/);
});

test('stock changes update the visible status without inventing scarcity', () => {
  const f = fixture();
  f.product.available = false;
  f.render();
  assert.equal(f.element('.pdp-status').textContent, 'Out of stock');
  assert.equal(f.element('.pdp-status').classList['is-unavailable'], true);
  f.product.available = true;
  f.render();
  assert.equal(f.element('.pdp-status').textContent, 'In stock');
  assert.equal(f.element('.pdp-status').classList['is-unavailable'], false);
});

test('product sections, native image dialog and bounded photos remain accessible', () => {
  assert.match(html, /<dialog[^>]+id="productZoom"[^>]+aria-labelledby="productZoomTitle"/);
  assert.match(html, /productZoom\.showModal\(\)/);
  assert.match(html, /productZoom\.close\(\)/);
  assert.match(html, /zoom\.setAttribute\('aria-label', zoom.title\)/);
  assert.match(html, /thumbnail\.alt = ''/);
  assert.match(html, /image\.setAttribute\('fetchpriority', 'high'\)/);
  assert.match(html, /image\.width = 1000/);
  for (const id of ['productDetails', 'productRoutine', 'productSpecifications', 'productDelivery', 'productReviews']) {
    assert.equal((html.match(new RegExp('id="' + id + '"', 'g')) || []).length, 1);
    assert.ok(html.includes('href="#' + id + '"'));
  }
  assert.match(html, /target\.tagName === 'DETAILS'\) target\.open = true/);
  assert.match(html, /window.addEventListener\('hashchange', openProductSection\)/);
  assert.match(html, /openProductSection\(\);/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /scroll-snap-type: x mandatory/);
  assert.match(css, /\.pdp-quantity-input \{ font-size: 16px; \}/);
  assert.match(css, /\.pdp-gallery-frame img \{[^}]*object-fit: contain/);
});

test('catalog refresh updates price and discounts without recreating the gallery', () => {
  const f = fixture();
  f.render();
  const callbacks = {};
  f.context.window = { addEventListener(name, callback) { callbacks[name] = callback; } };
  f.context.renderGallery = () => assert.fail('A stock or price refresh must not reset the gallery');
  const preserve = html.match(/      function withCurrentProduct\(nextCatalog\) \{[\s\S]*?\n      \}/)[0];
  const refresh = html.match(/      window.addEventListener\('pureform:catalog-refresh',[\s\S]*?\n      \}\);/)[0];
  new vm.Script(preserve + '\n' + refresh).runInContext(f.context);
  callbacks['pureform:catalog-refresh']({ detail: { catalog: { pink: { ...f.product, price: 42, priceText: 'AED 42.00', discountActive: false } } } });
  assert.equal(f.element('price').textContent, 'AED 42.00');
  callbacks['pureform:catalog-refresh']({ detail: { catalog: {} } });
  assert.equal(f.context.products.pink.visible, false);
  assert.equal(f.context.products.pink.inventory_quantity, 0);
});

test('catalog-ready updates product details while preserving unchanged gallery frames and position', () => {
  const f = catalogFixture();
  const id = f.context.activeProductId;
  const frames = f.gallery.frames;
  f.gallery.scrollLeft = 400;
  f.gallery.activeIndex = 1;
  f.ready({ ...f.records, [id]: { ...f.records[id], name: 'Updated grey title', price: 42, priceText: 'AED 42.00', images: [...f.records[id].images] } });
  assert.equal(f.element('name').textContent, 'Updated grey title');
  assert.equal(f.element('price').textContent, 'AED 42.00');
  assert.equal(f.gallery.frames, frames);
  assert.equal(f.gallery.scrollLeft, 400);
  assert.equal(f.gallery.activeIndex, 1);
});

test('changed image order or selected color still rebuilds the gallery', () => {
  const f = catalogFixture();
  const id = f.context.activeProductId;
  const frames = f.gallery.frames;
  const images = [...f.records[id].images].reverse();
  f.gallery.scrollLeft = 400;
  f.ready({ ...f.records, [id]: { ...f.records[id], images } });
  assert.notEqual(f.gallery.frames, frames);
  assert.deepEqual(f.gallery.frames.map(frame => frame.src), images);
  assert.equal(f.gallery.scrollLeft, 0);
  const updatedFrames = f.gallery.frames;
  const black = 'pureform-4pc-set-black';
  f.ready({ ...f.records, [id]: { ...f.records[id], images }, [black]: { ...f.records[black], images } });
  f.navigate(black);
  assert.notEqual(f.gallery.frames, updatedFrames);
  assert.equal(f.context.activeProductId, black);
});

for (const color of ['grey', 'pink']) {
  test('history restores an unavailable ' + color + ' set after it disappears from the catalog', () => {
    const f = catalogFixture();
    const id = 'pureform-4pc-set-' + color;
    const black = 'pureform-4pc-set-black';
    f.navigate(id);
    f.navigate(black);
    const next = { ...f.records };
    delete next[id];
    f.ready(next);
    f.refresh(next);
    assert.doesNotThrow(() => f.navigate(id));
    assert.equal(f.context.activeProductId, id);
    assert.equal(f.element('name').textContent, f.records[id].name);
    assert.equal(f.element('.pdp-status').textContent, 'Out of stock');
    assert.equal(f.context.products[id].visible, false);
    assert.equal(f.context.products[id].inventory_quantity, 0);
    assert.equal(f.context.isProductAvailable(f.context.products[id]), false);
    f.navigate(black);
    f.navigate(id);
    assert.equal(f.element('.pdp-status').textContent, 'Out of stock');
    f.ready(f.records);
    assert.equal(f.context.activeProductId, id);
    assert.equal(f.element('.pdp-status').textContent, 'In stock');
  });
}

test('retained unavailable history records do not appear as related colors', () => {
  const f = catalogFixture();
  const black = 'pureform-4pc-set-black';
  const grey = 'pureform-4pc-set-grey';
  f.context.activeProductId = black;
  f.context.products = { [black]: f.records[black], [grey]: { ...f.records[grey], visible: false, inventory_quantity: 0, inventory_status: 'out_of_stock' } };
  f.context.relatedProductsSection = { hidden: false };
  f.context.relatedProductsGrid = { replaceChildren() {} };
  f.context.document.createElement = () => assert.fail('Hidden history must not create a related product card');
  new vm.Script(['getSortedProducts', 'renderRelatedProducts'].map(productFunction).join('\n')).runInContext(f.context);
  f.context.renderRelatedProducts();
  assert.equal(f.context.relatedProductsSection.hidden, true);
});

test('tool photographs match their labels and routine content makes no new product promises', () => {
  const sources = ['/06_Full_Face_On_Diagonal_j7kzo4"', '/body_pad_10_Curved_Edge_Oblique"', '/scalp_massager_10_Diagonal_Oblique_Hero"', '/hex_scrubber_10_Elevated_Diagonal_Hero"'];
  const labels = ['Back scrubber', 'Body brush', 'Scalp massager', 'Face brush'];
  const home = readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  for (const [index, label] of labels.entries()) {
    const figure = [...html.matchAll(/<figure><img ([\s\S]*?)<\/figure>/g)].find(match => match[0].includes('<strong>' + label + '</strong>'));
    const tile = [...home.matchAll(/<div><div class="home-tool-media">([\s\S]*?)<\/p><\/div>/g)].find(match => match[0].includes('<h3>' + label + '</h3>'));
    assert.ok(figure[0].includes('data-pf-tool='));
    assert.ok(tile[0].includes(sources[index]));
  }
  assert.match(html, /All four pieces come in your selected set color/);
  assert.match(html, /image.src = product.toolImages && product.toolImages\[index\]/);
  assert.equal((html.match(/<li><span aria-hidden="true">0[123]<\/span>/g) || []).length, 3);
  assert.match(html, /!window.PureFormCart.addItems\(\[\{ id: activeProductId, quantity: selectedQuantity \}\]\)/);
});
