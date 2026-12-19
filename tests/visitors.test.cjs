const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

function fixture(hostname = 'silicone-body-brush.pages.dev') {
  const sockets = [];
  const slot = { textContent: '', hidden: true };
  const store = new Map();
  class Socket {
    constructor(url) { this.url = url; this.readyState = 1; this.sent = []; sockets.push(this); }
    send(text) { this.sent.push(JSON.parse(text)); }
    close() { this.readyState = 3; }
  }
  const window = {
    PUREFORM_SUPABASE_CONFIG: { url: 'https://shop.test', anonKey: 'public' }, WebSocket: Socket, location: { hostname },
    localStorage: { getItem: key => store.get(key), setItem: (key, value) => store.set(key, value) },
    addEventListener() {}, setInterval() {}, clearInterval() {}, setTimeout() {}, clearTimeout() {}
  };
  const document = { readyState: 'complete', visibilityState: 'visible', addEventListener() {}, querySelectorAll: () => [slot] };
  new vm.Script(read('assets/rinseform-visitors.js')).runInContext(vm.createContext({ window, document, Map, Set }));
  const socket = sockets[0];
  socket.onopen();
  const topic = socket.sent[0].topic;
  const receive = (event, payload, ref = null) => socket.onmessage({ data: JSON.stringify({ topic, event, payload, ref }) });
  return { slot, socket, topic, receive };
}
const tab = ref => ({ metas: [{ phx_ref: ref }] });

test('visitor count is the number of connected browsers and hides small counts', () => {
  const page = fixture();
  page.receive('phx_reply', { status: 'ok' }, '1');
  assert.equal(page.socket.sent[1].payload.event, 'track');
  page.receive('presence_state', { a: tab('1'), b: tab('2') });
  assert.equal(page.slot.hidden, true);
  page.receive('presence_diff', { joins: { c: tab('3') }, leaves: {} });
  assert.equal(page.slot.textContent, '3 people on the website now');
  assert.equal(page.slot.hidden, false);
  page.receive('presence_diff', { joins: { c: tab('4') }, leaves: {} });
  assert.equal(page.slot.textContent, '3 people on the website now', 'a second tab is the same person');
  page.receive('presence_diff', { joins: {}, leaves: { c: tab('3') } });
  assert.equal(page.slot.hidden, false, 'one tab is still open');
  page.receive('presence_diff', { joins: {}, leaves: { c: tab('4') } });
  assert.equal(page.slot.hidden, true);
});

test('a lost connection hides the count instead of showing an old number', () => {
  const page = fixture();
  page.receive('presence_state', { a: tab('1'), b: tab('2'), c: tab('3') });
  assert.equal(page.slot.hidden, false);
  page.socket.onclose();
  assert.equal(page.slot.hidden, true);
});

test('local previews never add to the number customers see', () => {
  assert.equal(fixture().topic, 'realtime:visitors');
  assert.equal(fixture('127.0.0.1').topic, 'realtime:visitors-local');
});

test('the count appears only on browsing pages', () => {
  for (const file of ['index.html', 'products.html', 'pureform-product-detail.html']) {
    assert.match(read(file), /<p class="rf-visitors" data-rf-visitors hidden><\/p>/, file);
    assert.match(read(file), /rinseform-visitors\.js/, file);
  }
  for (const file of ['cart.html', 'checkout.html', 'admin/index.html']) assert.doesNotMatch(read(file), /rinseform-visitors/, file);
});
