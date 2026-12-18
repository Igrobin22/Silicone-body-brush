// Shared links must show a RinseForm photo, and product links their own color.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, existsSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const read = file => readFileSync(path.join(root, file), 'utf8');
const site = 'https://silicone-body-brush.pages.dev/';
const pages = ['index.html', 'products.html', 'pureform-product-detail.html', 'about.html', 'reviews.html', 'contact.html', 'policy.html'];
const tags = html => Object.fromEntries([...html.matchAll(/<meta property="(og:[^"]+)" content="([^"]*)">/g)].map(match => [match[1], match[2]]));

function jpegSize(file) {
  const data = readFileSync(path.join(root, file));
  for (let at = 2; at < data.length; at += 2 + data.readUInt16BE(at + 2)) {
    if ([0xc0, 0xc1, 0xc2].includes(data[at + 1])) return [data.readUInt16BE(at + 7), data.readUInt16BE(at + 5)];
  }
}

test('public pages carry complete link preview tags with an existing image', () => {
  for (const page of pages) {
    const og = tags(read(page));
    for (const name of ['og:title', 'og:description', 'og:url', 'og:image', 'og:image:alt']) assert.ok(og[name], page + ' ' + name);
    assert.ok(og['og:image'].startsWith(site) && existsSync(path.join(root, og['og:image'].slice(site.length))), page);
    assert.match(read(page), /<meta name="twitter:card" content="summary_large_image">/);
  }
  for (const name of ['rinseform-sets', 'grey-set', 'black-set', 'pink-set']) assert.deepEqual(jpegSize('assets/share/' + name + '.jpg'), [1200, 630]);
});

async function preview(url) {
  const og = tags(read('pureform-product-detail.html'));
  const context = vm.createContext({
    URL, Headers, Request, Response, AbortSignal,
    fetch: async () => { throw new Error('offline'); },
    HTMLRewriter: class {
      on(selector, handler) {
        if (selector === 'meta[property^="og:"]') for (const name of Object.keys(og)) {
          handler.element({ getAttribute: key => (key === 'property' ? name : og[name]), setAttribute: (_key, value) => { og[name] = value; } });
        }
        return this;
      }
      transform(response) { return response; }
    }
  });
  const module = new vm.SourceTextModule(read('functions/_middleware.js'), { context });
  await module.link(() => new vm.SyntheticModule(['default'], function () { this.setExport('default', require('../assets/pureform-image-url.js')); }, { context }));
  await module.evaluate();
  await module.namespace.onRequest({
    request: new Request(url),
    env: { ASSETS: { fetch: async () => { throw new Error('offline'); } } },
    next: async () => new Response('<html></html>', { headers: { 'Content-Type': 'text/html' } })
  });
  return og;
}

test('a product link previews its own color, even when the database is offline', async () => {
  for (const [id, color] of [['pureform-4pc-set-grey', 'Grey'], ['black-4-piece-silicone-brush-set', 'Black'], ['pink', 'Pink']]) {
    const og = await preview(site + 'pureform-product-detail?product=' + id);
    assert.match(og['og:title'], new RegExp('^' + color));
    assert.equal(og['og:image'], site + 'assets/share/' + color.toLowerCase() + '-set.jpg');
    assert.equal(og['og:url'], site + 'pureform-product-detail?product=pureform-4pc-set-' + color.toLowerCase());
  }
});

test('unknown products and other pages keep the general preview', async () => {
  for (const url of ['pureform-product-detail?product=constructor', 'pureform-product-detail', 'about?product=pink']) {
    assert.equal((await preview(site + url))['og:image'], site + 'assets/share/rinseform-sets.jpg');
  }
});
