const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, readdirSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assets = path.join(__dirname, '../assets');
const read = name => readFileSync(path.join(assets, name), 'utf8');

test('storefront stylesheets have balanced blocks so no rule is silently dropped', () => {
  for (const name of readdirSync(assets).filter(file => file.endsWith('.css'))) {
    const css = read(name).replace(/\/\*[\s\S]*?\*\//g, '').replace(/"[^"\n]*"|'[^'\n]*'/g, '');
    let depth = 0;
    for (const character of css) {
      if (character === '{') depth += 1;
      if (character === '}') depth -= 1;
      assert.ok(depth >= 0, name + ' has a stray closing brace');
    }
    assert.equal(depth, 0, name + ' has an unclosed block');
  }
});

function scrollFixture({ fine = true } = {}) {
  const frames = [];
  const instances = [];
  const classes = { contains: () => false };
  class Lenis {
    constructor(options) { this.options = options; this.isScrolling = false; this.time = 5; this.calls = []; instances.push(this); }
    on(type, handler) { this[type] = handler; }
    raf(time) { this.calls.push([time, this.time]); this.time = time; }
    destroy() {} start() {} stop() {}
  }
  const window = {
    Lenis, addEventListener() {},
    matchMedia: query => ({ matches: query.includes('any-pointer') ? fine : false, addEventListener() {} }),
    requestAnimationFrame: callback => frames.push(callback), cancelAnimationFrame() {}
  };
  const document = {
    documentElement: { classList: classes }, body: { classList: classes }, currentScript: { src: 'https://shop.test/assets/pureform-scroll.js' },
    querySelector: () => null, addEventListener() {}
  };
  vm.runInNewContext(read('pureform-scroll.js'), { window, document, URL, MutationObserver: class { observe() {} } });
  return { frames, instances };
}

test('smooth scrolling requests frames only while a wheel gesture is easing', async () => {
  const { frames, instances } = scrollFixture();
  await new Promise(setImmediate);
  const [scroll] = instances;
  assert.equal(scroll.options.autoRaf, false);
  assert.equal(frames.length, 0);
  scroll['virtual-scroll']();
  scroll['virtual-scroll']();
  assert.equal(frames.length, 1);
  scroll.isScrolling = 'smooth';
  frames.shift()(1000);
  assert.deepEqual(scroll.calls, [[1000, 0]]); // an idle gap cannot skip the easing
  assert.equal(frames.length, 1);
  scroll.isScrolling = false;
  frames.shift()(1016);
  assert.equal(frames.length, 0);
});

test('touch-only devices keep native scrolling without starting the library', async () => {
  const { instances } = scrollFixture({ fine: false });
  await new Promise(setImmediate);
  assert.equal(instances.length, 0);
});

test('saved website photos are delivered bounded instead of as multi-megabyte originals', async () => {
  const requested = [];
  const raw = 'https://res.cloudinary.com/demo/image/upload/v1/tool.png';
  // An on-screen (already loaded) photo is decoded before the swap.
  const element = { dataset: { pfImage: 'home-tool-face' }, localName: 'img', complete: true, isConnected: true, getAttribute: () => 'assets/old.webp' };
  const rows = [{ key: 'image.home-tool-face', value: raw }];
  vm.runInNewContext(read('pureform-image-overrides.js'), {
    window: { PUREFORM_SITE_IMAGES: [{ id: 'home-tool-face' }], PUREFORM_SUPABASE_CONFIG: { url: 'https://db.test', anonKey: 'public' }, PUREFORM_IMAGE_URL: require('../assets/pureform-image-url.js') },
    document: { nodeType: 9, baseURI: 'https://shop.test/', body: {}, documentElement: null, getElementById: () => null, querySelectorAll: () => [element] },
    URL, AbortSignal, setTimeout, clearTimeout, MutationObserver: class { observe() {} },
    Image: class { set src(value) { requested.push(value); } },
    fetch: async () => ({ ok: true, json: async () => rows })
  });
  await new Promise(setImmediate);
  assert.deepEqual(requested, ['https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,c_limit,w_1400/v1/tool.png']);
});

test('primary actions share the brand color without an inverting hover effect', () => {
  const brand = read('rinseform-brand.css');
  for (const selector of ['.pdp-order-button', '.cart-sticky-button', '.pf-mobile-sidebar-cta']) assert.ok(brand.includes(selector));
  assert.doesNotMatch(read('pureform-buy-pay-button.css'), /mix-blend-mode/);
});
