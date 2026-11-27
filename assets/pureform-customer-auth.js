(function () {
  'use strict';

  var SUPABASE_CDN = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/+esm';
  var STORAGE_KEY = 'pureform.customer-auth.v1';
  var RETURN_KEY = 'pureform.customer-return.v1';
  var config = window.PUREFORM_SUPABASE_CONFIG || {};
  var accountPage = /^\/account(?:\.html)?\/?$/.test(window.location.pathname);
  var clientPromise;
  var verifiedUser = null;
  var recovery = false;
  var revision = 0;
  var listeners = [];
  var allowedPages = ['index.html', 'products.html', 'pureform-product-detail.html', 'cart.html', 'checkout.html', 'about.html', 'reviews.html', 'policy.html', 'contact.html'];

  function safeNext(value) {
    if (typeof value !== 'string' || !value || value.length > 2048 || /[\\\r\n]/.test(value) || /^[a-z][a-z\d+.-]*:/i.test(value) || value.indexOf('//') === 0) return '';
    try {
      var url = new URL(value, window.location.origin + '/');
      var page = url.pathname === '/' ? 'index.html' : url.pathname.slice(1).replace(/\/$/, '');
      if (!/\.html$/.test(page)) page += '.html';
      return url.origin === window.location.origin && !url.username && !url.password && allowedPages.indexOf(page) !== -1
        ? url.pathname + url.search + url.hash : '';
    } catch (_error) { return ''; }
  }

  function callbackUrl(reset) {
    var url = new URL('/account.html', window.location.origin);
    if (reset) url.searchParams.set('view', 'reset');
    return url.href;
  }

  function rememberReturn(value) {
    try {
      var next = safeNext(value);
      if (next) sessionStorage.setItem(RETURN_KEY, next);
      else sessionStorage.removeItem(RETURN_KEY);
    } catch (_error) { /* Sign-in remains usable without a return destination. */ }
  }

  function takeReturn() {
    try {
      var next = safeNext(sessionStorage.getItem(RETURN_KEY));
      sessionStorage.removeItem(RETURN_KEY);
      return next;
    } catch (_error) { return ''; }
  }

  function publish(user) {
    verifiedUser = user || null;
    document.querySelectorAll('[data-customer-account-link]').forEach(function (link) {
      link.setAttribute('aria-label', user ? 'Your RinseForm account' : 'Sign in to your RinseForm account');
      link.title = user ? 'My account' : 'Sign in';
      var label = link.querySelector('[data-customer-account-label]');
      if (label) label.textContent = user ? 'My account' : 'Sign in';
    });
    var checkoutEmail = document.getElementById('checkout-contact');
    if (checkoutEmail && user && user.email && !checkoutEmail.value && checkoutEmail !== document.activeElement) checkoutEmail.value = user.email;
    listeners.forEach(function (listener) { listener(verifiedUser); });
  }

  function getClient() {
    if (clientPromise) return clientPromise;
    clientPromise = (async function () {
      if (!config.url || !config.anonKey || !/^https?:$/.test(window.location.protocol)) throw new Error('auth_unavailable');
      var module = await import(SUPABASE_CDN);
      var client = module.createClient(config.url, config.anonKey, {
        auth: { storageKey: STORAGE_KEY, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, flowType: 'pkce' }
      });
      client.auth.onAuthStateChange(function (event, session) {
        if (event === 'PASSWORD_RECOVERY') recovery = true;
        if (event === 'SIGNED_OUT') {
          recovery = false;
          revision++;
          publish(null);
        } else if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED' || event === 'PASSWORD_RECOVERY') {
          if (event === 'SIGNED_IN' && (!verifiedUser || !session || !session.user || verifiedUser.id !== session.user.id)) revision++;
          // Supabase callbacks must return before another auth method is called.
          window.setTimeout(function () { refreshUser().catch(function () { publish(null); }); }, 0);
        }
      });
      var initialized = await client.auth.initialize();
      if (initialized.error) throw initialized.error;
      return client;
    })().catch(function (error) { clientPromise = null; throw error; });
    return clientPromise;
  }

  async function refreshUser() {
    var current = revision;
    var client = await getClient();
    var session = await client.auth.getSession();
    if (session.error) {
      if (current !== revision) return verifiedUser;
      throw session.error;
    }
    if (!session.data.session) {
      if (current === revision) publish(null);
      return null;
    }
    var result = await client.auth.getUser();
    if (result.error) {
      if (current !== revision) return verifiedUser;
      publish(null);
      // A rejected saved session must still leave the sign-in form usable.
      if (result.error.status === 401 || result.error.status === 403) return null;
      throw result.error;
    }
    if (current === revision) publish(result.data.user);
    return current === revision ? result.data.user : verifiedUser;
  }

  async function signIn(email, password) {
    revision++;
    var client = await getClient();
    var result = await client.auth.signInWithPassword({ email: email.trim(), password: password });
    if (result.error) throw result.error;
    return refreshUser();
  }

  async function signUp(email, password) {
    var client = await getClient();
    var result = await client.auth.signUp({ email: email.trim(), password: password, options: { emailRedirectTo: callbackUrl(false) } });
    if (result.error) throw result.error;
    return result.data.session ? refreshUser() : null;
  }

  async function completeCallback(code) {
    if (!accountPage || typeof code !== 'string' || !code) throw new Error('auth_unavailable');
    revision++;
    var client = await getClient();
    var result = await client.auth.exchangeCodeForSession(code);
    if (result.error) throw result.error;
  }

  async function google() {
    var settingsResponse = await fetch(String(config.url).replace(/\/+$/, '') + '/auth/v1/settings', {
      headers: { apikey: config.anonKey }, signal: AbortSignal.timeout(12000), cache: 'no-store'
    });
    if (!settingsResponse.ok) throw new Error('auth_unavailable');
    var settings = await settingsResponse.json();
    if (!settings.external || settings.external.google !== true) throw new Error('google_not_configured');
    var client = await getClient();
    var result = await client.auth.signInWithOAuth({
      provider: 'google', options: { redirectTo: callbackUrl(false), queryParams: { prompt: 'select_account' }, skipBrowserRedirect: true }
    });
    if (result.error) throw result.error;
    var url = new URL(result.data.url);
    if (url.protocol !== 'https:' || url.origin !== new URL(config.url).origin || url.pathname !== '/auth/v1/authorize' || url.username || url.password) throw new Error('auth_unavailable');
    window.location.assign(url.href);
  }

  async function sendReset(email) {
    var client = await getClient();
    var result = await client.auth.resetPasswordForEmail(email.trim(), { redirectTo: callbackUrl(true) });
    if (result.error) throw result.error;
  }

  async function savePassword(password) {
    if (!recovery) throw new Error('recovery_required');
    var client = await getClient();
    if (!await refreshUser()) throw new Error('recovery_required');
    var result = await client.auth.updateUser({ password: password });
    if (result.error) throw result.error;
    recovery = false;
    return refreshUser();
  }

  async function signOut() {
    var client = await getClient();
    var result = await client.auth.signOut({ scope: 'local' });
    if (result.error) throw result.error;
    recovery = false;
    revision++;
    publish(null);
  }

  window.PureFormCustomerAuth = {
    ready: refreshUser, completeCallback: completeCallback, signIn: signIn, signUp: signUp, google: google, sendReset: sendReset, savePassword: savePassword,
    signOut: signOut, safeNext: safeNext, rememberReturn: rememberReturn, takeReturn: takeReturn,
    isRecovery: function () { return recovery; },
    subscribe: function (listener) { listeners.push(listener); return function () { listeners = listeners.filter(function (item) { return item !== listener; }); }; }
  };

  var saved = false;
  try { saved = Boolean(localStorage.getItem(STORAGE_KEY)); } catch (_error) { /* Guest navigation needs no auth storage. */ }
  if (!accountPage && saved) refreshUser().catch(function () { publish(null); });
})();
