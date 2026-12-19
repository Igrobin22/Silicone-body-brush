const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createHash } = require('node:crypto');
const path = require('node:path');
const model = require('../assets/rinseform-design-model.js');
const read = file => readFileSync(path.join(__dirname, '..', file), 'utf8');

test('old publications inherit Coastal blue without losing responsive or motion settings', () => {
  const original = model.edit(model.empty(), 'index.html', '#heroTitle', 'Title', 'mobile', 'styles', 'font-size', '30px');
  original.settings.floatingEnabled = false;
  const doc = model.normalize(JSON.stringify(original), true);
  assert.deepEqual(doc, original);
  assert.match(model.compile(doc), /--rf-logo-mark:#426B83/);
  assert.match(model.compile(doc), /--rf-action:#426B83/);
  assert.match(model.compile(doc), /--rf-accent:#E6EEF3/);
  assert.match(model.compile(doc), /--rf-background:#F7F9FA/);
  assert.match(model.compile(doc), /--rf-action-text:#FFFFFF/);
  assert.match(model.compile(doc), /font-size:30px!important/);
});

test('brand colors round-trip through backups and reject executable or malformed input', () => {
  const doc = model.empty();
  doc.settings = { ...model.brandPalettes[2].colors, logoWord: '#123abc', introEnabled: false };
  const saved = model.normalize(JSON.stringify(doc), true);
  assert.equal(saved.settings.logoWord, '#123ABC');
  assert.equal(saved.settings.introEnabled, false);
  assert.deepEqual(model.normalize(JSON.stringify(saved), true), saved);
  for (const value of ['red', '#fff', '#12345678', '#123456;display:none', 'url(https://example.com)', '"><script>alert(1)</script>', null, {}, 123456]) {
    for (const key of Object.keys(model.brandDefaults)) {
      const unsafe = model.empty(); unsafe.settings[key] = value;
      assert.throws(() => model.normalize(unsafe, true), /six-digit hex/);
      assert.equal(model.normalize(unsafe).settings[key], undefined);
    }
  }
});

test('recoloring preserves the approved four-tool mark and independently replaces mark and word colours', () => {
  const source = read('assets/brand/rinseform-logo.svg');
  const url = model.logoDataUrl(source, { logoMark: '#111111', logoWord: '#123ABC' });
  const output = decodeURIComponent(url.slice(url.indexOf(',') + 1));
  assert.match(output, /data-rf="mark" color="#111111"/);
  assert.match(output, /data-rf="word" color="#123ABC"/);
  assert.equal(output.replace(/color="#[0-9A-F]{6}"/g, 'color="c"'), source.replace(/color="#[0-9A-F]{6}"/g, 'color="c"'));
  // The mark file is drawn in currentColor so it takes the colour of where it is placed.
  const mark = read('assets/brand/rinseform-mark.svg');
  assert.match(mark, /fill="currentColor"/);
  assert.doesNotMatch(mark, /#[0-9A-Fa-f]{6}/);
  // Approved geometry fingerprints exclude colours and work in a source-only ZIP.
  const approved = {
    'assets/brand/rinseform-logo.svg': 'd4275f37eabd380415cc4d5ddb6ac05bdaa8a47d3dbafb479328e1373a53083a',
    'assets/brand/rinseform-mark.svg': '3e7f3100eab255f59035e595098586ad7dddbc231a7fcb9d44e54020703736d9'
  };
  for (const [file, expected] of Object.entries(approved)) {
    const geometry = read(file).replace(/color="#[0-9A-Fa-f]{6}"/g, 'color="color"');
    assert.equal(createHash('sha256').update(geometry).digest('hex'), expected, 'Only the logo colours may change');
  }
});

test('every page header, footer and menu uses the inline four-tool lockup', () => {
  const lockup = read('index.html').match(/<span class="rf-logo"[\s\S]*?<\/svg><\/span>/)[0];
  assert.match(lockup, /role="img" aria-label="RinseForm"/);
  assert.match(lockup, /<svg class="rf-logo-word" viewBox="0 0 354 64" aria-hidden="true" focusable="false">/);
  // The inlined word is the same drawing as the shareable master.
  assert.ok(read('assets/brand/rinseform-logo.svg').includes(lockup.match(/<svg class="rf-logo-word"[^>]*>([\s\S]*?)<\/svg>/)[1]));
  for (const page of ['index.html', 'products.html', 'pureform-product-detail.html', 'about.html', 'contact.html', 'cart.html', 'checkout.html', 'account.html', 'reviews.html', 'policy.html']) {
    const html = read(page);
    assert.ok(html.includes(lockup), page);
    assert.doesNotMatch(html, /rf-brand-image|#426B83/i, page);
    assert.match(html, /<link rel="icon" href="favicon\.svg\?v=coastal-2"/, page);
    assert.match(html, /<link rel="apple-touch-icon" href="apple-touch-icon\.png\?v=coastal-2">/, page);
  }
  assert.ok(read('assets/pureform-mobile-menu.js').includes(lockup));
});

test('button foreground keeps readable contrast for every preset and light custom colors', () => {
  for (const palette of model.brandPalettes) assert.equal(model.actionForeground(palette.colors.brandAction), '#FFFFFF');
  for (const color of ['#FFFFFF', '#E3ECE6', '#FFFF00']) assert.equal(model.actionForeground(color), '#000000');
  assert.equal(model.actionForeground('#000000'), '#FFFFFF');
});

test('global palette changes support grouped undo, redo and reset without modifying page edits', () => {
  const initial = model.edit(model.empty(), 'products.html', '#catalogTitle', 'Title', 'all', 'content', 'text', 'Choose your set.');
  const history = model.history(initial), draft = model.clone(initial);
  draft.settings = { ...model.brandPalettes[1].colors };
  history.push(draft, 'palette');
  assert.deepEqual(history.undo(), initial);
  assert.deepEqual(history.redo(), draft);
  const reset = model.clone(draft);
  Object.keys(model.brandDefaults).forEach(key => delete reset.settings[key]);
  assert.deepEqual(reset, initial);
  assert.deepEqual(model.brandValues(reset.settings), model.brandDefaults);
});
