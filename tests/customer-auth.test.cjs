const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = readFileSync(path.join(__dirname, '../assets/pureform-customer-auth.js'), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));

async function fixture(options = {}) {
  const calls = [], redirects = [], timers = [];
  const local = new Map([['sb-project-auth-token', 'admin-session-kept']]);
  const storage = new Map();
  const checkoutEmail = { value: options.checkoutEmail || '' };
  const label = { textContent: '' };
  const link = { setAttribute() {}, querySelector() { return label; } };
  let session = options.session || null, callback;
  const user = { id: 'fixture-customer', email: 'customer@example.test', app_metadata: { provider: 'email' } };
  const sdkAuth = {
    onAuthStateChange(listener) { callback = listener; return { data: { subscription: { unsubscribe() {} } } }; },
    async initialize() { return { error: null }; },
    async getSession() { return { data: { session }, error: null }; },
    async getUser() { calls.push(['user']); return options.getUser ? options.getUser() : { data: { user: session ? user : null }, error: options.userError || null }; },
    async signInWithPassword(payload) { calls.push(['signIn', payload]); session = { user }; callback('SIGNED_IN', session); return { data: { session }, error: null }; },
    async signUp(payload) { calls.push(['signUp', payload]); return { data: { user, session: null }, error: null }; },
    async resetPasswordForEmail(...args) { calls.push(['reset', ...args]); return { error: null }; },
    async updateUser(payload) { calls.push(['update', payload]); return { error: null }; },
    async exchangeCodeForSession(code) {
      calls.push(['exchange', code]);
      if (options.callbackError) return { error: options.callbackError };
      session = { user }; callback(options.recovery ? 'PASSWORD_RECOVERY' : 'SIGNED_IN', session);
      return { data: { session }, error: null };
    },
    async signInWithOAuth(payload) { calls.push(['google', payload]); return { data: { url: options.oauthUrl || 'https://backend.example.test/auth/v1/authorize?provider=google' }, error: null }; },
    async signOut(payload) { calls.push(['signOut', payload]); session = null; callback('SIGNED_OUT', null); return { error: null }; }
  };
  const window = {
    PUREFORM_SUPABASE_CONFIG: { url: 'https://backend.example.test', anonKey: 'public-fixture-key' },
    location: { origin: 'https://shop.example.test', pathname: options.pathname || '/account.html', protocol: 'https:', assign(url) { redirects.push(url); } },
    setTimeout(fn) { timers.push(fn); }
  };
  const context = vm.createContext({
    window, URL, AbortSignal,
    document: { activeElement: null, querySelectorAll() { return [link]; }, getElementById(id) { return id === 'checkout-contact' ? checkoutEmail : null; } },
    localStorage: { getItem: key => local.get(key) || null },
    sessionStorage: { getItem: key => storage.get(key) || null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
    fetch: async () => ({ ok: true, json: async () => ({ external: { google: options.googleEnabled !== false } }) })
  });
  const sdk = new vm.SyntheticModule(['createClient'], function () {
    this.setExport('createClient', (_url, _key, settings) => { calls.push(['client', settings]); return { auth: sdkAuth }; });
  }, { context });
  await sdk.link(() => {}); await sdk.evaluate();
  new vm.Script(source, { importModuleDynamically: async specifier => {
    assert.match(specifier, /@supabase\/supabase-js@\d+\.\d+\.\d+\//); return sdk;
  } }).runInContext(context);
  return { api: window.PureFormCustomerAuth, calls, redirects, label, local, checkoutEmail, user };
}

test('guest storefronts do not load an auth client or read the admin session', async () => {
  const f = await fixture({ pathname: '/products.html' });
  assert.equal(f.calls.length, 0); assert.equal(f.local.get('sb-project-auth-token'), 'admin-session-kept');
});
test('customer sessions use isolated storage and PKCE without implicit URL detection', async () => {
  const f = await fixture(); assert.equal(await f.api.ready(), null);
  const settings = f.calls.find(([name]) => name === 'client')[1];
  assert.equal(settings.auth.storageKey, 'pureform.customer-auth.v1');
  assert.equal(settings.auth.flowType, 'pkce'); assert.equal(settings.auth.detectSessionInUrl, false);
});
test('email login verifies the user and preserves an entered delivery email', async () => {
  const f = await fixture({ checkoutEmail: 'delivery@example.test' });
  assert.equal((await f.api.signIn(' customer@example.test ', 'fixture-only-password')).email, 'customer@example.test');
  assert.equal(f.calls.find(([name]) => name === 'signIn')[1].email, 'customer@example.test');
  assert.ok(f.calls.some(([name]) => name === 'user'));
  assert.equal(f.checkoutEmail.value, 'delivery@example.test'); assert.equal(f.label.textContent, 'My account');
});
test('a verified email fills only an empty checkout field', async () => {
  const f = await fixture(); await f.api.signIn('customer@example.test', 'fixture-only-password');
  assert.equal(f.checkoutEmail.value, 'customer@example.test');
});
test('forged stored identities cannot display customer details', async () => {
  const f = await fixture({ session: { user: { email: 'forged@example.test' } }, userError: new Error('invalid-token') });
  await assert.rejects(f.api.ready(), /invalid-token/);
  assert.equal(f.checkoutEmail.value, ''); assert.equal(f.label.textContent, 'Sign in');
});

test('a rejected saved session returns to guest sign-in without exposing its identity', async () => {
  const f = await fixture({ session: { user: { email: 'unverified@example.test' } }, userError: { status: 401, code: 'bad_jwt' } });
  assert.equal(await f.api.ready(), null); assert.equal(f.checkoutEmail.value, ''); assert.equal(f.label.textContent, 'Sign in');
});
test('unconfirmed signup records do not establish a signed-in customer', async () => {
  const f = await fixture(); assert.equal(await f.api.signUp('customer@example.test', 'fixture-only-password'), null);
  assert.equal(f.calls.find(([name]) => name === 'signUp')[1].options.emailRedirectTo, 'https://shop.example.test/account.html');
  assert.equal(f.calls.filter(([name]) => name === 'user').length, 0);
});
test('only known relative storefront destinations can be restored', async () => {
  const f = await fixture(); assert.equal(f.api.safeNext('checkout.html'), '/checkout.html');
  for (const next of ['https://evil.example/checkout.html', '//evil.example', '\\evil.example', 'javascript:alert(1)', '/admin/dashboard.html', '/account.html', '/%2f%2fevil.example', 'https://shop.example.test/checkout.html', 'cart.html\n']) assert.equal(f.api.safeNext(next), '', next);
  f.api.rememberReturn('checkout.html'); assert.equal(f.api.takeReturn(), '/checkout.html'); assert.equal(f.api.takeReturn(), '');
});
test('reset emails use this origin and ordinary sessions cannot update recovery passwords', async () => {
  const f = await fixture({ session: { user: {} } }); await f.api.sendReset(' customer@example.test ');
  const reset = f.calls.find(([name]) => name === 'reset');
  assert.equal(reset[1], 'customer@example.test'); assert.equal(reset[2].redirectTo, 'https://shop.example.test/account.html?view=reset');
  await assert.rejects(f.api.savePassword('fixture-only-new-password'), /recovery_required/);
  assert.equal(f.calls.filter(([name]) => name === 'update').length, 0);
});
test('password updates require a verified PKCE recovery session', async () => {
  const f = await fixture({ recovery: true }); await f.api.completeCallback('fixture-code'); assert.equal(f.api.isRecovery(), true);
  await f.api.savePassword('fixture-only-new-password');
  assert.equal(f.calls.filter(([name]) => name === 'update').length, 1); assert.equal(f.api.isRecovery(), false);
});
test('invalid callbacks never establish a recovery session', async () => {
  const f = await fixture({ callbackError: new Error('invalid-code') });
  await assert.rejects(f.api.completeCallback('fixture-code'), /invalid-code/);
  assert.equal(f.api.isRecovery(), false); await assert.rejects(f.api.savePassword('fixture-only-new-password'), /recovery_required/);
});

test('Cloudflare extensionless account callbacks exchange the code on the account page', async () => {
  const f = await fixture({ pathname: '/account' });
  await f.api.completeCallback('fixture-code');
  assert.equal((await f.api.ready()).email, 'customer@example.test');
  assert.equal(f.api.safeNext('/checkout'), '/checkout'); assert.equal(f.api.safeNext('/'), '/');
  assert.equal(f.api.safeNext('/admin'), ''); assert.equal(f.api.safeNext('/account'), '');
});
test('disabled Google configuration stays on the form', async () => {
  const f = await fixture({ googleEnabled: false }); await assert.rejects(f.api.google(), /google_not_configured/);
  assert.deepEqual(f.redirects, []); assert.equal(f.calls.filter(([name]) => name === 'google').length, 0);
});
test('Google sign-in uses the project callback without requesting extra Google access', async () => {
  const f = await fixture(); await f.api.google(); const request = f.calls.find(([name]) => name === 'google')[1];
  assert.equal(request.provider, 'google'); assert.equal(request.options.redirectTo, 'https://shop.example.test/account.html');
  assert.ok(!request.options.scopes && !request.options.queryParams.access_type);
  assert.equal(f.redirects[0], 'https://backend.example.test/auth/v1/authorize?provider=google');
});
test('untrusted OAuth redirects are rejected', async () => {
  for (const oauthUrl of ['https://evil.example/auth/v1/authorize', 'http://backend.example.test/auth/v1/authorize', 'https://backend.example.test/other', 'https://name:secret@backend.example.test/auth/v1/authorize']) {
    const f = await fixture({ oauthUrl }); await assert.rejects(f.api.google(), /auth_unavailable/); assert.deepEqual(f.redirects, []);
  }
});
test('local customer logout leaves the independent admin session intact', async () => {
  const f = await fixture({ session: { user: {} } }); await f.api.ready(); await f.api.signOut();
  assert.equal(f.calls.find(([name]) => name === 'signOut')[1].scope, 'local');
  assert.equal(f.local.get('sb-project-auth-token'), 'admin-session-kept'); assert.equal(f.label.textContent, 'Sign in');
});
test('logout invalidates an older in-flight user check', async () => {
  let resolve; const f = await fixture({ session: { user: {} }, getUser: () => new Promise(done => { resolve = done; }) });
  const pending = f.api.ready(); await settle(); await f.api.signOut();
  resolve({ data: { user: f.user }, error: null }); assert.equal(await pending, null); assert.equal(f.label.textContent, 'Sign in');
});

test('a stale failed user check cannot clear a newer sign-in', async () => {
  let resolve, count = 0;
  const fresh = { id: 'fixture-customer', email: 'customer@example.test' };
  const f = await fixture({ session: { user: fresh }, getUser: () => ++count === 1
    ? new Promise(done => { resolve = done; }) : Promise.resolve({ data: { user: fresh }, error: null }) });
  const pending = f.api.ready(); await settle();
  await f.api.signIn('customer@example.test', 'fixture-only-password');
  resolve({ data: { user: null }, error: new Error('stale-token') });
  assert.equal((await pending).email, fresh.email); assert.equal(f.label.textContent, 'My account');
});

async function accountFixture(options = {}) {
  const ids = ['customerAccount', 'accountStatus', 'accountTitle', 'accountIntro', 'accountGuest', 'accountProfile',
    'accountGoogle', 'accountSocial', 'accountLoginForm', 'accountSignupForm', 'accountForgotForm', 'accountResetForm',
    'accountEmail', 'accountMethod', 'accountSignOut', 'login-password', 'signup-password', 'reset-password'];
  const elements = Object.fromEntries(ids.map(id => [id, {
    id, hidden: false, disabled: true, value: '', textContent: '', attributes: {}, listeners: {},
    addEventListener(event, listener) { this.listeners[event] = listener; },
    setAttribute(key, value) { this.attributes[key] = value; },
    querySelectorAll() { return []; }, reset() {}, focus() {}
  }]));
  const controls = [elements.accountGoogle, elements.accountSignOut, elements['login-password']];
  elements.customerAccount.querySelectorAll = selector => selector === 'button, input' ? controls : [];
  let cleaned;
  const location = new URL('https://shop.example.test/account.html' + (options.suffix || ''));
  const auth = {
    safeNext: () => '', isRecovery: () => Boolean(options.recovery), subscribe() {},
    async completeCallback() { if (options.callbackError) throw new Error('invalid-code'); },
    async ready() { if (options.unavailable) throw new Error('offline'); return options.user || null; },
    takeReturn: () => '', rememberReturn() {}
  };
  vm.runInNewContext(readFileSync(path.join(__dirname, '../assets/pureform-account.js'), 'utf8'), {
    window: { PureFormCustomerAuth: auth, location, history: { replaceState(_state, _title, url) { cleaned = url; } } },
    document: { getElementById: id => elements[id] }, URL, URLSearchParams, setTimeout: () => 0, clearTimeout() {}
  });
  await settle();
  return { elements, controls, cleaned };
}

test('expired callback links leave sign-in usable and remove the rejected code', async () => {
  const f = await accountFixture({ suffix: '?code=fixture-expired', callbackError: true });
  assert.match(f.elements.accountStatus.textContent, /could not be verified/);
  assert.equal(f.elements.accountLoginForm.hidden, false);
  assert.ok(f.controls.every(control => !control.disabled)); assert.equal(f.cleaned, '/account.html');
});

test('a reset query alone never unlocks the new-password form', async () => {
  const f = await accountFixture({ suffix: '?view=reset' });
  assert.equal(f.elements.accountResetForm.hidden, true); assert.equal(f.elements.accountForgotForm.hidden, false);
});

test('implicit token fragments are rejected and scrubbed from the address bar', async () => {
  const f = await accountFixture({ suffix: '#access_token=fixture-token&refresh_token=fixture-refresh&type=recovery' });
  assert.match(f.elements.accountStatus.textContent, /could not be verified/);
  assert.equal(f.elements.accountResetForm.hidden, true); assert.equal(f.cleaned, '/account.html');
});

test('an unavailable auth service keeps native POST controls disabled', async () => {
  const f = await accountFixture({ unavailable: true });
  assert.ok(f.controls.every(control => control.disabled)); assert.match(f.elements.accountStatus.textContent, /could not be reached/);
});

test('linked Google identities appear alongside the original email sign-in method', async () => {
  for (const user of [
    { email: 'customer@example.test', app_metadata: { provider: 'email', providers: ['email', 'google'] } },
    { email: 'customer@example.test', app_metadata: { provider: 'email' }, identities: [{ provider: 'email' }, { provider: 'google' }] }
  ]) {
    const f = await accountFixture({ user });
    assert.equal(f.elements.accountMethod.textContent, 'Email and Google');
    assert.equal(f.elements.accountProfile.hidden, false);
  }
});
