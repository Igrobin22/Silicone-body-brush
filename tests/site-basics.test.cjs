// Missing pages, search-engine files, social links and private project files.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { readFileSync, existsSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const read = file => readFileSync(path.join(root, file), 'utf8');
const site = 'https://silicone-body-brush.pages.dev/';

test('the 404 page works from any folder and stays out of search results', () => {
  const html = read('404.html');
  assert.match(html, /<meta name="robots" content="noindex">/);
  for (const [, url] of html.matchAll(/\s(?:href|src)="([^"]+)"/g)) assert.match(url, /^(?:https:|mailto:|\/|#)/, url);
  for (const [, url] of html.matchAll(/\s(?:href|src)="\/([^"?#]+)/g)) assert.ok(existsSync(path.join(root, url)), url);
});

test('the sitemap lists existing pages that name themselves as the main address', () => {
  assert.match(read('robots.txt'), new RegExp('Sitemap: ' + site + 'sitemap.xml'));
  const urls = [...read('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => new URL(match[1]));
  assert.equal(urls.length, 9);
  for (const url of urls) {
    const html = read((url.pathname.slice(1) || 'index') + '.html');
    assert.ok(html.includes('<link rel="canonical" href="' + url.origin + url.pathname + '">'), url.href);
    assert.doesNotMatch(html, /content="noindex/);
  }
});

test('shop pages link to the RinseForm Instagram and Facebook pages', () => {
  for (const page of ['index', 'products', 'pureform-product-detail', 'cart', 'account', 'about', 'reviews', 'contact', 'policy', '404']) {
    const footer = read(page + '.html').match(/<footer class="retail-footer">[\s\S]*?<\/footer>/)[0];
    assert.ok(footer.includes('https://www.instagram.com/rinseform.ae/') && footer.includes('facebook.com/profile.php?id=61597508682724'), page);
  }
});

async function middleware() {
  const context = vm.createContext({ URL, Headers, Request, Response, AbortSignal, fetch: async () => { throw new Error('offline'); } });
  const module = new vm.SourceTextModule(read('functions/_middleware.js'), { context });
  await module.link(() => new vm.SyntheticModule(['default'], function () { this.setExport('default', require('../assets/pureform-image-url.js')); }, { context }));
  await module.evaluate();
  return module.namespace.onRequest;
}

test('project notes, tests and scripts are not served as website files', async () => {
  const onRequest = await middleware();
  const include = JSON.parse(read('_routes.json')).include;
  const routed = file => include.some(rule => (rule.endsWith('*') ? ('/' + file).startsWith(rule.slice(0, -1)) : rule === '/' + file));
  const tracked = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).trim().split('\n');
  const isPrivate = file => /^(?:tests|supabase|tools|\.vscode)\//.test(file) || file === '.gitignore' || /^[^/]+\.(?:md|bat|vbs)$/.test(file);
  for (const file of tracked.filter(isPrivate)) assert.ok(routed(file), file);
  for (const file of ['DESIGN.md', 'tests/visitors.test.cjs', 'supabase/SETUP.md', 'start-website.bat']) {
    for (const method of ['GET', 'HEAD']) {
      const response = await onRequest({ request: new Request(site + file, { method }), env: { ASSETS: { fetch: async () => new Response('missing') } }, next: () => assert.fail(file) });
      assert.equal(response.status, 404);
    }
  }
  // Real pages still reach the static files.
  let passed = 0;
  await onRequest({ request: new Request(site + 'products', { method: 'HEAD' }), env: {}, next: async () => { passed += 1; return new Response(''); } });
  assert.equal(passed, 1);
});
