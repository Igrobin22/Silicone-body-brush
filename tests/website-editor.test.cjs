const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const model = require('../assets/rinseform-design-model.js');
const { create } = require('../assets/rinseform-design-store.js');
const read = name => readFileSync(path.join(__dirname, '..', name), 'utf8');

test('screen-specific edits inherit base settings and support any custom width range', () => {
  let doc = model.edit(model.empty(), 'index.html', '#heroTitle', 'Hero title', 'all', 'styles', 'font-size', '48px');
  doc = model.edit(doc, 'index.html', '#heroTitle', 'Hero title', 'mobile', 'styles', 'font-size', '30px');
  doc.ranges.push({ id: 'small-laptop', label: 'Small laptop', min: 1001, max: 1280 });
  doc = model.edit(doc, 'index.html', '#heroTitle', 'Hero title', 'small-laptop', 'styles', 'padding-left', '20px');
  const css = model.compile(doc);
  assert.match(css, /font-size:48px!important/);
  assert.match(css, /@media\(min-width:0px\) and \(max-width:600px\)\{[^}]*font-size:30px!important/);
  assert.match(css, /@media\(min-width:1001px\) and \(max-width:1280px\)\{[^}]*padding-left:20px!important/);
  assert.equal(doc.rules[0].styles.desktop, undefined);
  assert.equal(model.empty().rules.length, 0, 'Editing never mutates the original document');
});

test('responsive photos and text resolve in range order and reset to inherited values', () => {
  let doc = model.edit(model.empty(), 'index.html', '[data-pf-image="hero-background"]', 'Photo', 'all', 'content', 'src', 'assets/products/grey-main.webp');
  doc = model.edit(doc, 'index.html', '[data-pf-image="hero-background"]', 'Photo', 'mobile', 'content', 'src', 'assets/products/pink-main.webp');
  assert.equal(model.contentAt(doc, doc.rules[0], 390).src, 'assets/products/pink-main.webp');
  assert.equal(model.contentAt(doc, doc.rules[0], 1366).src, 'assets/products/grey-main.webp');
  doc = model.edit(doc, 'index.html', '[data-pf-image="hero-background"]', 'Photo', 'mobile', 'content', 'src', null);
  assert.equal(model.contentAt(doc, doc.rules[0], 390).src, 'assets/products/grey-main.webp');
  doc = model.edit(doc, 'index.html', '#heroTitle', 'Title', 'all', 'content', 'text', '');
  assert.equal(model.ruleFor(doc, 'index.html', '#heroTitle').content.all.text, '');
});

test('invalid CSS, script URLs, malformed selectors and unsupported pages cannot be published', () => {
  const selectors = ['body{color:red}/*', '#hero,body', 'script', 'div[', ':has(*)', 'img[src="x"]{display:none}', 'body > > div', '#hero:nth-of-type(-1)'];
  for (const selector of selectors) assert.equal(model.validSelector(selector), false, selector);
  for (const selector of ['#heroTitle', '.site-header > div:nth-of-type(1)', '[data-pf-image="hero-grey-back"]', '#products > div:nth-of-type(2) > article:nth-of-type(1)']) assert.equal(model.validSelector(selector), true, selector);
  for (const value of ['javascript:alert(1)', 'data:image/svg+xml,<svg/>', '//attacker.test/photo', 'https://user:pass@attacker.test/image.png', 'assets/../private/image.png']) assert.equal(model.safeUrl(value, true), '', value);
  assert.equal(model.validStyle('constructor', 'x'), false);
  assert.equal(model.validStyle('background-image', 'url(https://attacker.test)'), false);
  assert.equal(model.validStyle('font-size', '16px;display:none'), false);
  assert.throws(() => model.edit(model.empty(), 'admin/dashboard.html', '#adminApp', 'Admin', 'all', 'styles', 'display', 'none'));
  assert.throws(() => model.normalize({ version: 1, ranges: [{ id: 'oops', min: 900, max: 400 }], rules: [] }, true));
});

test('text remains plain data and animation overrides respect reduced motion', () => {
  let doc = model.edit(model.empty(), 'about.html', '#aboutTitle', 'Title', 'all', 'content', 'text', '<img src=x onerror=alert(1)>');
  doc = model.edit(doc, 'about.html', '#aboutTitle', 'Title', 'mobile', 'motion', null, { preset: 'rise', duration: 1.2, delay: .2, distance: 24, loop: false });
  assert.equal(doc.rules[0].content.all.text, '<img src=x onerror=alert(1)>');
  const css = model.compile(doc);
  assert.match(css, /animation-name:rf-design-rise!important/);
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)/);
  assert.doesNotMatch(css, /onerror|<img/);
  const runtime = read('assets/rinseform-design-runtime.js');
  assert.match(runtime, /element\.textContent = content\.text/);
  assert.doesNotMatch(runtime, /innerHTML/);
  assert.equal(model.validSelector('#checkout-address'), true, 'Form fields can be styled without editing their values');
  const still = model.edit(model.empty(), 'about.html', '#aboutTitle', 'Title', 'all', 'motion', null, { preset: 'rise', duration: .7, delay: 0, distance: 0 });
  assert.equal(still.rules[0].motion.all.distance, 0, 'Zero travel distance is an intentional setting');
});

test('editor sample carts stay in memory and never read or overwrite the real shopping cart', () => {
  const storage = new Map([['pureform.cart.v1', JSON.stringify([{ id: 'pureform-4pc-set-pink', quantity: 2 }])]]), before = storage.get('pureform.cart.v1');
  let reads = 0, writes = 0;
  const window = { location: { search: '?pf_editor=aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' }, parent: {}, addEventListener() {}, dispatchEvent() {} };
  const document = { readyState: 'complete', querySelectorAll: () => [] };
  vm.runInNewContext(read('assets/pureform-cart.js'), { window, document, CustomEvent: class {}, localStorage: {
    getItem(key) { reads++; return storage.get(key); }, setItem(key, value) { writes++; storage.set(key, value); }
  } });
  const cart = window.PureFormCart;
  assert.equal(cart.getCart()[0].id, 'pureform-4pc-set-grey');
  cart.setQuantity('grey', 2); cart.clearCart();
  assert.equal(reads, 0); assert.equal(writes, 0); assert.equal(storage.get('pureform.cart.v1'), before);
});

test('undo and redo retain full documents and a new edit discards only the redo branch', () => {
  const initial = model.empty(), a = model.edit(initial, 'index.html', '#heroTitle', 'Title', 'all', 'styles', 'font-size', '40px');
  const b = model.edit(a, 'index.html', '#heroTitle', 'Title', 'all', 'styles', 'font-size', '44px');
  const history = model.history(initial); history.push(a); history.push(b);
  assert.deepEqual(history.undo(), a); assert.deepEqual(history.redo(), b);
  history.undo(); history.push(model.edit(a, 'index.html', '#heroTitle', 'Title', 'all', 'styles', 'font-size', '46px'));
  assert.equal(history.canRedo(), false); assert.deepEqual(history.undo(), a); assert.deepEqual(history.undo(), initial);
});

test('typing is undoable immediately while repeated keystrokes coalesce into one field edit', () => {
  const initial = model.empty(), history = model.history(initial);
  let doc = initial;
  for (const size of ['2px', '24px', '240px']) {
    doc = model.edit(doc, 'index.html', '#heroTitle', 'Title', 'all', 'styles', 'font-size', size);
    history.push(doc, 'title-size');
    assert.equal(history.canUndo(), true);
  }
  assert.deepEqual(history.undo(), initial);
  assert.deepEqual(history.redo(), doc);
  const next = model.edit(doc, 'index.html', '#heroTitle', 'Title', 'all', 'styles', 'padding-top', '20px');
  history.push(next, 'title-padding');
  assert.deepEqual(history.undo(), doc);
});

function storeFixture({ row = null, conflict = false, fail = false } = {}) {
  const writes = [], filters = [];
  const client = { from(table) {
    assert.equal(table, 'site_content_blocks');
    const query = { select() { return query; }, eq(...args) { filters.push(args); return query; },
      maybeSingle: async () => ({ data: row, error: null }),
      single: async () => fail ? { data: null, error: { code: '42501' } } : conflict ? { data: null, error: { code: row ? 'PGRST116' : '23505' } } : { data: { id: 'row-id', updated_at: 'new-version', ...writes[0][1] }, error: null },
      insert(payload) { writes.push(['insert', payload]); return query; }, update(payload) { writes.push(['update', payload]); return query; }
    }; return query;
  } };
  return { store: create(client, model), writes, filters };
}

test('an absent design loads original styles and the first publication inserts one atomic document', async () => {
  const f = storeFixture(); assert.deepEqual((await f.store.load()).document, model.empty());
  const document = model.edit(model.empty(), 'index.html', '#heroTitle', 'Title', 'all', 'styles', 'font-size', '38px');
  const result = await f.store.publish(document, null);
  assert.equal(f.writes.length, 1); assert.equal(f.writes[0][0], 'insert');
  assert.equal(f.writes[0][1].key, model.key); assert.deepEqual(JSON.parse(f.writes[0][1].value), document);
  assert.deepEqual(result.document, document);
});

test('publishing checks the original version and never overwrites another admin silently', async () => {
  const baseline = { id: 'row-id', updated_at: 'old-version', value: JSON.stringify(model.empty()) };
  const f = storeFixture({ row: baseline, conflict: true });
  await assert.rejects(f.store.publish(model.empty(), baseline), /Another admin or tab/);
  assert.deepEqual(f.filters, [['id', 'row-id'], ['updated_at', 'old-version']]);
  assert.equal(f.writes.length, 1, 'Never retry an overwrite after a conflict');
  await assert.rejects(storeFixture({ conflict: true }).store.publish(model.empty(), null), /Another admin or tab/);
  await assert.rejects(storeFixture({ fail: true }).store.publish(model.empty(), null), /draft has been kept/);
});

test('a damaged saved design can be repaired without locking the owner out of the editor', async () => {
  const row = { id: 'damaged-row', updated_at: 'old-version', value: '{broken' };
  const result = await storeFixture({ row }).store.load();
  assert.equal(result.invalid, true); assert.deepEqual(result.document, model.empty());
  assert.equal(result.row.id, 'damaged-row', 'Keep the concurrency token for an explicit repair');
});

test('the editor has its own admin route; photos and image replacements stay separate', () => {
  for (const file of ['admin/dashboard.html', 'admin/index.html']) {
    const html = read(file);
    assert.match(html, /data-view="editor" href="dashboard.html\?view=editor"/);
    assert.match(html, /id="websiteEditorPanel"/);
    assert.match(html, /rinseform-admin-editor\.js/);
  }
  const admin = read('assets/pureform-admin.js');
  assert.match(admin, /state\.profile\.role !== 'admin'/);
  assert.match(admin, /type: 'website-editor', onSelect: callback/);
  assert.match(admin, /if \(target\.type === 'website-editor'\)/);
  assert.match(read('admin/dashboard.html'), /data-view="photos"/);
  assert.match(read('admin/dashboard.html'), /data-view="images"/);
});

test('all public pages load the runtime; frame messages are origin- and source-bound', () => {
  for (const file of [...new Set(model.pages.map(entry => entry[0].split('?')[0]))]) {
    const html = read(file); assert.match(html, /rinseform-design-model\.js/); assert.match(html, /rinseform-design-runtime\.js/);
  }
  for (const file of ['assets/rinseform-admin-editor.js', 'assets/rinseform-design-runtime.js']) {
    const source = read(file); assert.match(source, /event\.origin !== location\.origin/); assert.match(source, /event\.source !== /); assert.match(source, /data\.channel !== channel/);
  }
  const editor = read('assets/rinseform-admin-editor.js');
  assert.match(editor, /sandbox="allow-scripts allow-same-origin"/);
  assert.match(editor, /Draft saved in this browser · not published/);
  assert.match(read('assets/rinseform-design-runtime.js'), /event\.stopImmediatePropagation/);
});
