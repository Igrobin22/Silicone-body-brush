const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, readdirSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const read = file => readFileSync(path.join(root, file), 'utf8');
const context = { window: {} };
vm.runInNewContext(read('assets/pureform-site-images.js'), context);
const slots = context.window.PUREFORM_SITE_IMAGES;
const ids = new Set(slots.map(slot => slot.id));

test('every photo on a public page is editable, through a page position or its listing', () => {
  const pages = readdirSync(root).filter(file => file.endsWith('.html') && file !== 'floating-studio-preview.html');
  const used = new Set();
  for (const page of pages) {
    const html = read(page);
    for (const [tag] of html.matchAll(/<(?:img|image|source)\b[^>]*>/g)) {
      if (tag.includes('rf-brand-image') || tag.includes('id="productZoomImage"') || tag.includes('data-pf-tool=')) continue;
      const key = tag.match(/data-pf-image="([^"]+)"/)?.[1];
      // Product cards are redrawn from the listing's main photo.
      if (!key) { assert.match(tag, /res\.cloudinary\.com\/dqjilscgl\/image\/upload\/f_auto,q_auto,w_1200\/silicone_set_(grey|black|pink_hot)" data-pf-listing-photo="pureform-4pc-set-(grey|black|pink)"/, page + ': ' + tag); assert.match(html, /data-pf-catalog-grid/); continue; }
      assert.ok(ids.has(key), page + ': ' + key);
      used.add(key);
      assert.match(html, /pureform-site-images\.js/, page);
      assert.match(html, /pureform-image-overrides\.js/, page);
    }
  }
  for (const id of ids) assert.ok(used.has(id) || /^(hero-(black|pink)|(grey|black|pink)-tool)-(back|body|scalp|face)$/.test(id), 'Unused position ' + id);
  assert.equal(ids.size, slots.length);
  assert.equal(new Set(slots.map(slot => slot.label)).size, slots.length);
});

test('the image editor lists galleries and saved page photos, ignoring hidden listings and unsafe links', () => {
  const window = { location: { href: 'https://store.example.test/admin/dashboard.html?view=images' } };
  const c = vm.createContext({ document: { addEventListener() {}, getElementById() { return null; } }, window, URL });
  new vm.Script(read('assets/pureform-admin.js').replace(/\}\)\(\);\s*$/, 'globalThis.groups = getWebsiteImageGroups; })();')).runInContext(c);
  const groups = c.groups([
    { id: 'g', name: 'Grey', visible: true, photo_urls: ['https://example.test/1.webp', 'https://example.test/2.webp'] },
    { id: 'h', name: 'Hidden', visible: false, photo_urls: ['https://example.test/3.webp'] }
  ], [{ id: 'a', label: 'A', src: 'assets/a.webp' }, { id: 'b', label: 'B', src: 'assets/b.webp' }], [
    { key: 'image.a', value: 'https://example.test/saved.webp' }, { key: 'image.b', value: 'javascript:alert(1)' }
  ]);
  assert.equal(groups.map(group => group.name).join(), 'Grey,Website pages');
  assert.equal(groups[0].items.map(item => item.target.index + ':' + Boolean(item.add)).join(), '0:false,1:false,2:true');
  assert.equal(groups[1].items.map(item => item.value).join(), 'https://example.test/saved.webp,assets/b.webp');
});
