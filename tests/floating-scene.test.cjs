const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = readFileSync(path.join(__dirname, '../assets/pureform-floating-scene.js'), 'utf8');

function element() {
  const classes = new Set(), attributes = new Map(), events = {};
  return { dataset: {}, style: {}, classes, attributes, events,
    classList: { add: (...names) => names.forEach(name => classes.add(name)), remove: (...names) => names.forEach(name => classes.delete(name)), contains: name => classes.has(name) },
    getAttribute: name => attributes.get(name), setAttribute: (name, value) => attributes.set(name, String(value)),
    addEventListener: (name, fn) => { events[name] = fn; }, focus() {}, click() { events.click?.(); }
  };
}

function fixture({ reduced = false, decode } = {}) {
  const frames = [], timers = new Map(), changes = [], documentEvents = {}, windowEvents = {};
  let timerId = 0;
  const root = Object.assign(element(), { id: 'hero' });
  root.dataset.color = 'grey';
  const stage = element(), options = element(), colorName = element(), status = element(), motion = element(), motionLabel = element();
  const preference = { matches: reduced, addEventListener(name, fn) { this[name] = fn; } };
  const buttons = ['grey', 'black', 'pink'].map(color => {
    const button = element(); button.dataset.floatColor = color;
    button.setAttribute('aria-pressed', String(color === 'grey'));
    return button;
  });
  class Image {
    constructor() {
      Object.assign(this, element());
      this.complete = true; this.naturalWidth = 341;
    }
    decode() { return decode ? decode(this.dataset.colorLayer, this.part) : Promise.resolve(); }
    remove() { this.parent.children.splice(this.parent.children.indexOf(this), 1); }
  }
  const parts = ['back', 'body', 'scalp', 'face'].map(name => {
    const part = element(); part.dataset.floatPart = name;
    part.children = [];
    part.appendChild = image => { image.parent = part; image.part = name; part.children.push(image); };
    part.querySelector = selector => selector === 'img' ? part.children[0] : part.children.find(image => image.dataset.colorLayer === selector.match(/"(.+)"/)[1]);
    part.querySelectorAll = () => part.children;
    const image = new Image(); image.dataset.colorLayer = 'grey'; image.classList.add('is-visible');
    image.setAttribute('width', '341'); image.setAttribute('height', '613'); part.appendChild(image);
    return part;
  });
  const selectors = { '[data-float-stage]': stage, '.float-color-options': options, '[data-float-color-name]': colorName,
    '[data-float-status]': status, '[data-float-motion]': motion, '[data-float-motion-label]': motionLabel };
  root.querySelector = selector => selectors[selector] || null;
  root.querySelectorAll = selector => selector === '[data-float-color]' ? buttons : parts;
  root.dispatchEvent = event => changes.push(event.detail.color);
  const document = { hidden: false, documentElement: element(), querySelector: () => root, addEventListener(name, fn) { documentEvents[name] = fn; } };
  const window = { matchMedia: () => preference, IntersectionObserver: true, addEventListener(name, fn) { windowEvents[name] = fn; } };
  new vm.Script(source).runInNewContext({ window, document, Image,
    CustomEvent: class { constructor(type, settings) { this.type = type; Object.assign(this, settings); } },
    IntersectionObserver: class { constructor(fn) { this.fn = fn; } observe() { this.fn([{ isIntersecting: true }]); } unobserve() {} },
    setTimeout(fn, delay) { timers.set(++timerId, { fn, delay }); return timerId; }, clearTimeout(id) { timers.delete(id); },
    requestAnimationFrame(fn) { frames.push(fn); return frames.length; }
  });
  return { root, parts, options, status, motion, preference, changes,
    choose: color => buttons.find(button => button.dataset.floatColor === color).click(),
    async settle() {
      for (let i = 0; i < 12; i++) {
        await Promise.resolve();
        frames.splice(0).forEach(fn => fn());
      }
    },
    async finishFade() {
      const fadeTimers = [...timers].filter(([, timer]) => timer.delay < 15000);
      fadeTimers.forEach(([id, timer]) => { timers.delete(id); timer.fn(); });
      await this.settle();
    },
    visibleColors: () => parts.map(part => part.children.filter(image => image.classes.has('is-visible')).map(image => image.dataset.colorLayer))
  };
}

test('rapid return to the previous color waits for the current fade instead of promoting an opaque layer', async () => {
  const page = fixture();
  const wrappers = [...page.parts];
  page.choose('black'); await page.settle();
  assert.equal(page.root.dataset.color, 'black');
  page.choose('grey'); await page.settle();
  assert.equal(page.root.dataset.color, 'black');
  assert.equal(page.options.getAttribute('aria-busy'), 'true');
  await page.finishFade();
  assert.equal(page.root.dataset.color, 'grey');
  await page.finishFade();
  assert.deepEqual(page.visibleColors(), Array.from({ length: 4 }, () => ['grey']));
  assert.equal(page.options.getAttribute('aria-busy'), 'false');
  assert.deepEqual(page.parts, wrappers);
  assert.equal(page.root.dataset.motion, 'running');
});

test('only the latest queued color is shown after repeated taps', async () => {
  const page = fixture();
  page.choose('black'); await page.settle();
  page.choose('pink'); await page.settle();
  page.choose('grey'); await page.settle();
  assert.deepEqual(page.changes, ['black']);
  await page.finishFade();
  assert.deepEqual(page.changes, ['black', 'grey']);
  await page.finishFade();
  assert.deepEqual(page.visibleColors(), Array.from({ length: 4 }, () => ['grey']));
});

test('reselecting the current incoming color cancels a queued selection', async () => {
  const page = fixture();
  page.choose('black'); await page.settle();
  page.choose('pink'); await page.settle();
  page.choose('black'); await page.settle();
  await page.finishFade();
  assert.deepEqual(page.changes, ['black']);
  assert.deepEqual(page.visibleColors(), Array.from({ length: 4 }, () => ['black']));
  assert.equal(page.options.getAttribute('aria-busy'), 'false');
});

test('failed image decoding retains the selected set and a retry can recover', async () => {
  let failed = true;
  const page = fixture({ decode: (color, part) => failed && color === 'pink' && part === 'face' ? Promise.reject(Error('Offline')) : Promise.resolve() });
  page.choose('pink'); await page.settle();
  assert.equal(page.root.dataset.color, 'grey');
  assert.deepEqual(page.visibleColors(), Array.from({ length: 4 }, () => ['grey']));
  assert.equal(page.status.dataset.error, 'true');
  failed = false;
  page.choose('pink'); await page.settle(); await page.finishFade();
  assert.deepEqual(page.visibleColors(), Array.from({ length: 4 }, () => ['pink']));
});

test('reduced motion switches directly without leaving old color layers visible', async () => {
  const page = fixture({ reduced: true });
  page.choose('pink'); await page.settle();
  assert.equal(page.root.dataset.color, 'pink');
  assert.deepEqual(page.visibleColors(), Array.from({ length: 4 }, () => ['pink']));
  assert.equal(page.options.getAttribute('aria-busy'), 'false');
  assert.equal(page.root.dataset.motion, 'paused');
});

test('switching colors does not resume motion that the shopper paused', async () => {
  const page = fixture();
  page.motion.click();
  page.choose('black'); await page.settle(); await page.finishFade();
  assert.equal(page.root.dataset.motion, 'paused');
  assert.equal(page.motion.getAttribute('aria-pressed'), 'true');
});

test('an older slow-loading color cannot replace the latest selection', async () => {
  let release;
  const slowImage = new Promise(resolve => { release = resolve; });
  const page = fixture({ decode: (color, part) => color === 'black' && part === 'face' ? slowImage : Promise.resolve() });
  page.choose('black'); await page.settle();
  assert.equal(page.root.dataset.color, 'grey', 'Wait for all four images before changing the scene');
  page.choose('pink'); await page.settle();
  assert.equal(page.root.dataset.color, 'pink');
  release(); await page.settle(); await page.finishFade();
  assert.deepEqual(page.changes, ['pink']);
  assert.deepEqual(page.visibleColors(), Array.from({ length: 4 }, () => ['pink']));
});

test('enabling reduced motion mid-fade immediately settles the latest ready selection', async () => {
  const page = fixture();
  page.choose('black'); await page.settle();
  page.choose('pink'); await page.settle();
  page.preference.matches = true;
  page.preference.change();
  assert.equal(page.root.dataset.color, 'pink');
  assert.deepEqual(page.visibleColors(), Array.from({ length: 4 }, () => ['pink']));
  assert.equal(page.options.getAttribute('aria-busy'), 'false');
  assert.equal(page.root.dataset.motion, 'paused');
  await page.finishFade();
  assert.deepEqual(page.visibleColors(), Array.from({ length: 4 }, () => ['pink']));
});
