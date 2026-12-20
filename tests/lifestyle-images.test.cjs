const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, statSync } = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = file => readFileSync(path.join(root, file), 'utf8');
const html = read('index.html');
const css = read('assets/pureform-home.css');
const section = html.slice(html.indexOf('<section class="home-section home-lifestyle"'), html.indexOf('<section class="home-section home-reviews"'));

test('lifestyle scenes are a distinct homepage section, not hero or customer review replacements', () => {
  assert.match(section, /id="daily-ritual" aria-labelledby="lifestyleTitle"/);
  assert.equal((section.match(/<figure class="home-lifestyle-shot">/g) || []).length, 3);
  for (const page of [html, read('about.html')]) assert.doesNotMatch(page, /digitally|AI[- ](styled|generated)|computer[- ]generated/i);
  assert.doesNotMatch(section, /blockquote|rating|Verified|sold this week/);
  assert.doesNotMatch(html.slice(html.indexOf('id="hero"'), html.indexOf('class="home-promises"')), /assets\/lifestyle\//);
  assert.doesNotMatch(html.slice(html.indexOf('<section class="home-section home-reviews"')), /assets\/lifestyle\//);
});

test('each lifestyle image has responsive, lazy-loaded, square assets and useful alt text', () => {
  const images = [...section.matchAll(/<img\s[^>]+>/g)].map(match => match[0]);
  assert.equal(images.length, 3);
  for (const image of images) {
    assert.match(image, /width="1200" height="1200" loading="lazy" decoding="async"/);
    assert.match(image, /alt="[^"]{30,}"/);
    assert.match(image, /sizes="[^"]+"/);
    assert.doesNotMatch(image, /fetchpriority="high"|\.png/);
    const source = image.match(/src="([^"]+)"/)[1];
    // Exact renders hosted on Cloudinary are cropped square and optimised there.
    if (source.startsWith('https://res.cloudinary.com/dqjilscgl/image/upload/')) {
      assert.match(source, /\/c_fill,ar_1:1,g_auto,f_auto,q_auto,w_1400\/[A-Za-z0-9_]+$/);
      assert.ok(image.includes(source.replace('w_1400', 'w_700') + ' 700w, ' + source + ' 1400w'));
      continue;
    }
    assert.match(image, new RegExp(source.replace(/\.webp$/, '-600.webp') + ' 600w, ' + source + ' 1200w'));
    for (const file of [source, source.replace(/\.webp$/, '-600.webp')]) {
      const bytes = readFileSync(path.join(root, file));
      assert.equal(bytes.subarray(0, 4).toString(), 'RIFF');
      assert.equal(bytes.subarray(8, 12).toString(), 'WEBP');
      assert.ok(statSync(path.join(root, file)).size < (file.includes('-600') ? 80000 : 180000), file);
    }
  }
});

test('lifestyle captions open only the corresponding product color', () => {
  const captions = [...section.matchAll(/<figcaption>(.*?)<\/figcaption>/g)].map(match => match[1]);
  assert.match(captions[0], /product=pureform-4pc-set-grey/);
  assert.match(captions[1], /product=pureform-4pc-set-grey/);
  assert.match(captions[2], /product=pureform-4pc-set-pink/);
});

test('lifestyle photos stay uncropped and support native mobile and keyboard scrolling', () => {
  assert.match(css, /\.home-lifestyle-grid\s*\{[^}]*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);/);
  assert.match(css, /\.home-lifestyle-shot img\s*\{[^}]*aspect-ratio: 1;[^}]*object-fit: contain;/);
  assert.match(css, /\.home-lifestyle-grid\s*\{[^}]*overflow-x: auto;[^}]*scroll-snap-type: x proximity;/);
  assert.match(css, /\.home-lifestyle-shot\s*\{[^}]*flex: 0 0 min\(360px, calc\(100% - 28px\)\);/);
  assert.match(section, /role="group" aria-label="RinseForm lifestyle images" tabindex="0"/);
});

test('image provenance and final prompts are documented without modifying catalog sources', () => {
  const notes = read('assets/lifestyle/README.md');
  assert.match(notes, /built-in image_gen/);
  assert.match(notes, /not customer photographs/);
  for (const prompt of ['Grey Vanity', 'Pink Shower', 'Grey Rinse']) assert.ok(notes.includes('### ' + prompt));
  assert.doesNotMatch(read('assets/pureform-public-catalog.js'), /assets\/lifestyle\//);
});

test('campaign bands stay replaceable in admin and keep the care anchor', () => {
  const bands = [...html.matchAll(/<section class="home-campaign[\s\S]*?<\/section>/g)].map(match => match[0]);
  const slots = read('assets/pureform-site-images.js');
  assert.equal(bands.length, 2);
  assert.match(bands[1], /id="features"/);
  for (const band of bands) {
    assert.match(band, /loading="lazy" decoding="async"/);
    assert.ok(slots.includes('"id": "' + band.match(/data-pf-image="([^"]+)"/)[1] + '"'));
    for (const [file] of band.matchAll(/assets\/lifestyle\/[\w-]+\.webp/g)) assert.ok(statSync(path.join(root, file)).size < 190000, file);
  }
});

test('the phone photo loop can be paused and respects touch, visibility and reduced motion', () => {
  const loop = read('assets/rinseform-photo-loop.js');
  assert.match(section, /<button type="button" data-photo-loop-toggle aria-label="Pause moving photos" hidden>Pause<\/button>/);
  assert.match(html, /rinseform-photo-loop\.js\?v=/);
  assert.match(loop, /phone\.matches && !reduced\.matches && !paused && !touching && onScreen/);
  assert.match(loop, /copy\.setAttribute\('aria-hidden', 'true'\);\s*copy\.inert = true;/);
  assert.match(css, /@media \(min-width: 761px\) \{\s*\.home-lifestyle-shot\.is-loop-copy \{ display: none; \}/);
});
