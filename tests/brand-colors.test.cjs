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

test('recoloring preserves the approved paths and independently replaces both fills', () => {
  const source = read('assets/brand/rinseform-logo.svg');
  const url = model.logoDataUrl(source, { logoMark: '#202522', logoWord: '#123ABC' });
  const output = decodeURIComponent(url.slice(url.indexOf(',') + 1));
  assert.equal((output.match(/fill="#202522"/g) || []).length, (source.match(/fill="#426B83"/g) || []).length);
  assert.equal((output.match(/fill="#123ABC"/g) || []).length, (source.match(/fill="#202522"/g) || []).length);
  assert.equal(output.replace(/fill="#[0-9A-F]{6}"/g, 'fill="color"'), source.replace(/fill="#[0-9A-F]{6}"/g, 'fill="color"'));
  // Approved geometry fingerprints exclude fills and work in a source-only ZIP.
  const approved = {
    'assets/brand/rinseform-logo.svg': '46984508cdeb8389277ee7cc7c20f949175281c410c8f053d3419c02a1e28cb0',
    'assets/brand/rinseform-mark.svg': 'da8b36c4f42cedd45c88d17cb6380faa1202a7651941c3cbf1beec71c54cf0e8'
  };
  for (const [file, expected] of Object.entries(approved)) {
    const geometry = read(file).replace(/fill="#[0-9A-Fa-f]{6}"/g, 'fill="color"');
    assert.equal(createHash('sha256').update(geometry).digest('hex'), expected, 'Only the existing logo fills may change');
  }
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
