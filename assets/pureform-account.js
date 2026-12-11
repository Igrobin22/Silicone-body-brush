(function () {
  'use strict';

  var auth = window.PureFormCustomerAuth;
  var root = document.getElementById('customerAccount');
  if (!auth || !root) return;
  var status = document.getElementById('accountStatus');
  var connecting;
  var title = document.getElementById('accountTitle');
  var intro = document.getElementById('accountIntro');
  var guest = document.getElementById('accountGuest');
  var profile = document.getElementById('accountProfile');
  var google = document.getElementById('accountGoogle');
  var params = new URLSearchParams(window.location.search);
  var next = auth.safeNext(params.get('next'));
  var requested = params.get('view') || 'login';
  var mode = 'login';
  var ready = false;
  var busy = false;
  var initializing = true;
  var callback = params.has('code');
  var fragment = new URLSearchParams(window.location.hash.slice(1));
  var callbackError = params.has('error') || fragment.has('error') || fragment.has('access_token') || fragment.has('refresh_token');
  var forms = {
    login: document.getElementById('accountLoginForm'), signup: document.getElementById('accountSignupForm'),
    forgot: document.getElementById('accountForgotForm'), reset: document.getElementById('accountResetForm')
  };
  var copy = {
    login: ['Welcome back.', 'Sign in to your RinseForm account.'],
    signup: ['Create your account.', 'A simple sign-in for your daily essentials.'],
    forgot: ['Forgot your password?', 'We’ll send you a link to choose a new one.'],
    reset: ['Choose a new password.', 'Use a unique password with at least 8 characters.']
  };

  function setStatus(message, tone) {
    clearTimeout(connecting);
    status.textContent = message || '';
    status.className = 'account-status' + (tone ? ' is-' + tone : '');
  }

  function controls() {
    root.querySelectorAll('button, input').forEach(function (control) { control.disabled = busy || !ready; });
    root.setAttribute('aria-busy', String(busy || !ready));
  }

  function concealPasswords() {
    root.querySelectorAll('input[data-account-password]').forEach(function (input) { input.type = 'password'; });
    root.querySelectorAll('[data-password-toggle]').forEach(function (button) { button.textContent = 'Show'; button.setAttribute('aria-pressed', 'false'); });
  }

  function showView(view, focus) {
    mode = Object.prototype.hasOwnProperty.call(forms, view) ? view : 'login';
    if (mode === 'reset' && !auth.isRecovery()) mode = 'forgot';
    guest.hidden = false;
    profile.hidden = true;
    Object.keys(forms).forEach(function (key) { forms[key].hidden = key !== mode; });
    document.getElementById('accountSocial').hidden = mode === 'forgot' || mode === 'reset';
    title.textContent = copy[mode][0];
    intro.textContent = copy[mode][1];
    concealPasswords();
    if (focus) { title.focus(); setStatus(''); }
  }

  function showUser(user) {
    if (!user) { showView('login', false); return; }
    if (auth.isRecovery()) { showView('reset', true); return; }
    title.textContent = 'My account';
    intro.textContent = 'You’re signed in. Welcome to RinseForm.';
    guest.hidden = true;
    profile.hidden = false;
    document.getElementById('accountEmail').textContent = user.email || '';
    var metadata = user.app_metadata || {};
    var providers = Array.isArray(metadata.providers) ? metadata.providers : [metadata.provider];
    if (Array.isArray(user.identities)) providers = providers.concat(user.identities.map(function (identity) { return identity.provider; }));
    var methods = [];
    if (providers.indexOf('email') !== -1) methods.push('Email');
    if (providers.indexOf('google') !== -1) methods.push('Google');
    document.getElementById('accountMethod').textContent = methods.length ? methods.join(' and ') : 'Account sign-in';
    forms.login.reset();
    forms.signup.reset();
    concealPasswords();
  }

  function complete(user) {
    var target = next || auth.takeReturn();
    auth.rememberReturn('');
    if (target && !auth.isRecovery()) { window.location.assign(target); return; }
    showUser(user);
  }

  function errorMessage(error) {
    var code = error && (error.code || error.message);
    if (code === 'google_not_configured') return 'Google sign-in is not available yet. Please use email and password for now.';
    if (code === 'invalid_credentials') return 'That email and password didn’t match. Try again or reset your password.';
    if (code === 'email_not_confirmed') return 'Confirm your email using the link in your inbox, then sign in.';
    if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit' || error && error.status === 429) return 'Please wait a minute before trying again.';
    if (code === 'weak_password' || code === 'same_password') return 'Please choose a different, stronger password with at least 8 characters.';
    if (code === 'recovery_required') return 'Request a new password-reset link, then open the newest email in this browser.';
    return 'We couldn’t complete that request. Check your connection and try again.';
  }

  async function run(action, message) {
    if (!ready || busy) return;
    busy = true;
    controls();
    setStatus(message);
    try { await action(); }
    catch (error) { setStatus(errorMessage(error), 'error'); }
    finally { busy = false; controls(); }
  }

  root.querySelectorAll('[data-account-view]').forEach(function (link) {
    link.addEventListener('click', function (event) {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || busy) return;
      event.preventDefault();
      showView(link.getAttribute('data-account-view'), true);
    });
  });
  root.querySelectorAll('[data-password-toggle]').forEach(function (button) {
    button.addEventListener('click', function () {
      var input = document.getElementById(button.getAttribute('aria-controls'));
      var shown = input.type === 'password';
      input.type = shown ? 'text' : 'password';
      button.textContent = shown ? 'Hide' : 'Show';
      button.setAttribute('aria-pressed', String(shown));
    });
  });

  forms.login.addEventListener('submit', function (event) {
    event.preventDefault();
    if (!forms.login.reportValidity()) return;
    run(async function () {
      try {
        var user = await auth.signIn(document.getElementById('login-email').value, document.getElementById('login-password').value);
        if (!user) throw new Error('auth_unavailable');
        setStatus('You’re signed in.', 'success');
        complete(user);
      } finally { document.getElementById('login-password').value = ''; concealPasswords(); }
    }, 'Signing in…');
  });
  forms.signup.addEventListener('submit', function (event) {
    event.preventDefault();
    if (!forms.signup.reportValidity()) return;
    run(async function () {
      try {
        var user = await auth.signUp(document.getElementById('signup-email').value, document.getElementById('signup-password').value);
        if (user) { setStatus('Your account is ready.', 'success'); complete(user); }
        else {
          showView('login', true);
          document.getElementById('login-email').value = document.getElementById('signup-email').value;
          setStatus('Check your inbox for a confirmation link. If you already have an account, sign in or reset your password.', 'success');
        }
      } finally { document.getElementById('signup-password').value = ''; concealPasswords(); }
    }, 'Creating your account…');
  });
  forms.forgot.addEventListener('submit', function (event) {
    event.preventDefault();
    if (!forms.forgot.reportValidity()) return;
    run(async function () {
      await auth.sendReset(document.getElementById('forgot-email').value);
      setStatus('If this email has an account, a reset link will arrive shortly. Open the newest link in this browser.', 'success');
    }, 'Sending your reset link…');
  });
  forms.reset.addEventListener('submit', function (event) {
    event.preventDefault();
    if (!forms.reset.reportValidity()) return;
    run(async function () {
      try {
        var user = await auth.savePassword(document.getElementById('reset-password').value);
        showUser(user);
        setStatus('Your password has been updated.', 'success');
      } finally { document.getElementById('reset-password').value = ''; concealPasswords(); }
    }, 'Updating your password…');
  });
  google.addEventListener('click', function () {
    run(async function () { auth.rememberReturn(next); await auth.google(); }, 'Opening Google sign-in…');
  });
  document.getElementById('accountSignOut').addEventListener('click', function () {
    run(async function () { await auth.signOut(); showView('login', true); setStatus('You’re signed out.', 'success'); }, 'Signing out…');
  });
  auth.subscribe(function (user) {
    if (!initializing && !busy) showUser(user);
  });

  async function initialize() {
    showView(requested === 'reset' ? 'forgot' : requested, false);
    controls();
    // Announce only a slow connection; a brief message would shift the form twice.
    connecting = setTimeout(function () { setStatus('Connecting securely…'); }, 900);
    try {
      var rejectedCallback = callbackError;
      if (callback && !callbackError) {
        try { await auth.completeCallback(params.get('code')); }
        catch (_error) { rejectedCallback = true; }
      }
      var user = await auth.ready();
      ready = true;
      if (rejectedCallback) {
        showView(requested === 'reset' ? 'forgot' : 'login', false);
        setStatus('That sign-in link could not be verified. Try again or request a new reset link.', 'error');
      } else if (user) {
        if (auth.isRecovery()) showView('reset', false);
        else if (callback || next) complete(user);
        else showUser(user);
        setStatus('');
      } else {
        showView(requested, false);
        setStatus(callback ? 'That sign-in link has expired or could not be verified. Please try again.' : '', callback ? 'error' : '');
      }
    } catch (_error) {
      setStatus('Secure sign-in could not be reached. Refresh the page to try again, or continue shopping as a guest.', 'error');
    } finally {
      initializing = false;
      var clean = new URL(window.location.href);
      ['code', 'error', 'error_code', 'error_description'].forEach(function (key) { clean.searchParams.delete(key); });
      if (fragment.has('access_token') || fragment.has('refresh_token') || fragment.has('error')) clean.hash = '';
      window.history.replaceState(null, '', clean.pathname + clean.search);
      controls();
    }
  }
  initialize();
})();
