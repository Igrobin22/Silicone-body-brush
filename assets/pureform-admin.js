(function () {
  'use strict';

  var SUPABASE_CDN = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
  var STORAGE_KEY = 'pureform.admin.supabase';
  var DEFAULT_CONFIG = window.PUREFORM_SUPABASE_CONFIG || {};
  var OFFICIAL_SLUG_BY_COLOR = {
    grey: 'pureform-4pc-set-grey',
    black: 'pureform-4pc-set-black',
    pink: 'pureform-4pc-set-pink'
  };
  var ORDER_STATUS_OPTIONS = ['new', 'confirmed', 'packing', 'shipped', 'completed', 'cancelled'];
  var PAYMENT_STATUS_OPTIONS = ['pending', 'requires_payment', 'paid', 'failed', 'refunded', 'cancelled'];
  var FULFILLMENT_STATUS_OPTIONS = ['unfulfilled', 'reserved', 'packed', 'shipped', 'delivered', 'cancelled'];
  var VALID_ADMIN_VIEWS = ['overview', 'orders', 'listings', 'photos', 'images', 'editor', 'content'];
  var PHOTO_BUCKET = 'product-photos';
  var MAX_PHOTOS = 24;
  var MAX_PHOTO_BYTES = 8 * 1024 * 1024;

  var state = {
    supabase: null,
    authListener: null,
    session: null,
    profile: null,
    listings: [],
    listingsPhotoLoad: 'loading',
    orders: [],
    shippingJobs: null,
    orderFilter: 'all',
    ordersUnavailable: false,
    contentBlocks: [],
    activeView: 'overview',
    page: 'login',
    photoFormVersion: 0,
    photoUploadPending: false,
    formBaselines: {},
    savingForms: {},
    listingEditVersion: null
  };

  var els = {};
  var photoPickerTarget = null;

  document.addEventListener('DOMContentLoaded', init);

  function init() {
    collectElements();
    decorateWorkspace();
    state.page = document.body.dataset.adminPage || (els.dashboardView && !els.authView ? 'dashboard' : 'login');
    state.activeView = getRouteState().view;
    document.body.classList.toggle('has-default-supabase-config', hasConfig(DEFAULT_CONFIG));
    bindEvents();
    setView(state.activeView, { skipRoute: true });
    var config = loadConfig();
    fillConfigForm(config);

    if (hasConfig(config)) {
      connectSupabase(config, { silent: true });
    } else if (isDashboardPage()) {
      redirectToLogin();
    } else {
      setAuthStatus('Enter your Supabase project URL and anon key to enable the admin login.', 'neutral');
    }
  }

  function collectElements() {
    els.authView = document.getElementById('authView');
    els.dashboardView = document.getElementById('dashboardView');
    els.dashboardLoading = document.getElementById('dashboardLoading');
    els.configForm = document.getElementById('configForm');
    els.loginForm = document.getElementById('loginForm');
    els.supabaseUrl = document.getElementById('supabaseUrl');
    els.supabaseAnonKey = document.getElementById('supabaseAnonKey');
    els.clearConfigButton = document.getElementById('clearConfigButton');
    els.adminEmail = document.getElementById('adminEmail');
    els.adminPassword = document.getElementById('adminPassword');
    els.authStatus = document.getElementById('authStatus');
    els.dashboardStatus = document.getElementById('dashboardStatus');
    els.adminUserEmail = document.getElementById('adminUserEmail');
    els.signOutButton = document.getElementById('signOutButton');
    els.refreshButton = document.getElementById('refreshButton');
    els.viewTitle = document.getElementById('viewTitle');
    els.navTabs = Array.prototype.slice.call(document.querySelectorAll('.nav-tab'));
    els.panels = {
      overview: document.getElementById('overviewPanel'),
      orders: document.getElementById('ordersPanel'),
      listings: document.getElementById('listingsPanel'),
      photos: document.getElementById('photosPanel'),
      images: document.getElementById('imagesPanel'),
      editor: document.getElementById('websiteEditorPanel'),
      content: document.getElementById('contentPanel')
    };
    els.statsGrid = document.getElementById('statsGrid');
    els.inventoryBadge = document.getElementById('inventoryBadge');
    els.inventoryList = document.getElementById('inventoryList');
    els.discountBadge = document.getElementById('discountBadge');
    els.discountList = document.getElementById('discountList');
    els.recentOrdersBadge = document.getElementById('recentOrdersBadge');
    els.recentOrdersList = document.getElementById('recentOrdersList');
    els.orderFilterTabs = Array.prototype.slice.call(document.querySelectorAll('[data-order-filter]'));
    els.ordersTableBody = document.getElementById('ordersTableBody');
    els.orderForm = document.getElementById('orderForm');
    els.orderFormTitle = document.getElementById('orderFormTitle');
    els.orderDetailSummary = document.getElementById('orderDetailSummary');
    els.orderItemsList = document.getElementById('orderItemsList');
    els.shippingForm = document.getElementById('shippingForm');
    els.shippingStatus = document.getElementById('shippingStatus');
    els.shippingMessage = document.getElementById('shippingMessage');
    els.retryShippingButton = document.getElementById('retryShippingButton');
    els.newListingButton = document.getElementById('newListingButton');
    els.listingsTableBody = document.getElementById('listingsTableBody');
    els.listingForm = document.getElementById('listingForm');
    els.listingFormTitle = document.getElementById('listingFormTitle');
    els.deleteListingButton = document.getElementById('deleteListingButton');
    els.listingPhotoPreview = document.getElementById('listingPhotoPreview');
    els.addListingPhotoButton = document.getElementById('addListingPhotoButton');
    els.listingPhotoFiles = document.getElementById('listingPhotoFiles');
    els.uploadListingPhotoButton = document.getElementById('uploadListingPhotoButton');
    els.listingPhotoStatus = document.getElementById('listingPhotoStatus');
    els.photoSearch = document.getElementById('photoSearch');
    els.photoResults = document.getElementById('photoResults');
    els.photoLibrary = document.getElementById('photoLibrary');
    ['photoPicker', 'photoPickerSearch', 'photoPickerGrid', 'photoPickerResults', 'websiteImages', 'chooseContentPhotoButton', 'contentPhotoPreview'].forEach(function (id) {
      els[id] = document.getElementById(id);
    });
    els.newContentButton = document.getElementById('newContentButton');
    els.contentTableBody = document.getElementById('contentTableBody');
    els.contentForm = document.getElementById('contentForm');
    els.contentFormTitle = document.getElementById('contentFormTitle');
    els.deleteContentButton = document.getElementById('deleteContentButton');
    ['orderSearch', 'orderPaymentFilter', 'orderSourceFilter', 'listingSearch', 'listingVisibilityFilter', 'listingSort', 'contentSearch', 'orderResults', 'listingResults', 'contentResults'].forEach(function (id) {
      els[id] = document.getElementById(id);
    });
  }

  function bindEvents() {
    bind(els.shippingForm, 'submit', onShippingSubmit);
    bind(els.retryShippingButton, 'click', onShippingRetry);
    bind(els.configForm, 'submit', onConfigSubmit);
    bind(els.clearConfigButton, 'click', clearConfig);
    bind(els.loginForm, 'submit', onLoginSubmit);
    bind(els.signOutButton, 'click', signOut);
    bind(els.refreshButton, 'click', function () { if (mayLeaveEditor()) loadDashboardData(); });

    els.navTabs.forEach(function (button) {
      button.addEventListener('click', function (event) {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button) {
          return;
        }

        event.preventDefault();
        if (!mayLeaveEditor()) return;
        setView(button.dataset.view, { push: true });
        applyRouteSelection({ view: button.dataset.view });
        if (button.dataset.view === 'photos' || button.dataset.view === 'images') {
          document.getElementById(button.dataset.view === 'photos' ? 'photosHeading' : 'imagesHeading').focus({ preventScroll: true });
          window.scrollTo(0, 0);
        }
      });
    });

    window.addEventListener('popstate', function () {
      if (!mayLeaveEditor()) {
        updateAdminRoute(currentEditorRoute());
        return;
      }
      var route = getRouteState();
      setView(route.view, { skipRoute: true });
      applyRouteSelection(route);
    });
    window.addEventListener('beforeunload', function (event) {
      if (hasUnsavedEditor() || state.photoUploadPending) { event.preventDefault(); event.returnValue = ''; }
    });
    bind(els.dashboardView, 'click', onWorkspaceClick);
    bind(els.photoSearch, 'input', renderPhotoLibrary);
    bind(document.getElementById('chooseListingPhotoButton'), 'click', function (event) {
      openPhotoPicker({ type: 'listing-add', trigger: event.currentTarget });
    });
    bind(document.getElementById('closePhotoPicker'), 'click', function () { els.photoPicker.close(); });
    bind(els.photoPickerSearch, 'input', renderPhotoPicker);
    bind(els.photoPicker, 'close', function () {
      var trigger = photoPickerTarget && photoPickerTarget.trigger;
      photoPickerTarget = null;
      if (trigger && trigger.isConnected) trigger.focus({ preventScroll: true });
    });
    bind(els.chooseContentPhotoButton, 'click', function (event) {
      openPhotoPicker({ type: 'content', trigger: event.currentTarget });
    });
    bind(document.getElementById('contentType'), 'change', updateContentPhotoPreview);
    bind(document.getElementById('contentValue'), 'input', updateContentPhotoPreview);
    [els.orderForm, els.listingForm, els.contentForm, els.shippingForm].forEach(function (form) {
      bind(form, 'input', function () { updateEditorSaveState(form); });
      bind(form, 'change', function () { updateEditorSaveState(form); });
    });
    [els.orderSearch, els.listingSearch, els.contentSearch].forEach(function (input) {
      bind(input, 'input', renderWorkspaceTables);
    });
    [els.orderPaymentFilter, els.orderSourceFilter, els.listingVisibilityFilter, els.listingSort].forEach(function (input) {
      bind(input, 'change', renderWorkspaceTables);
    });

    els.orderFilterTabs.forEach(function (button) {
      button.addEventListener('click', function () {
        state.orderFilter = button.dataset.orderFilter || 'all';
        renderOrdersTable();
        syncOrderFilterTabs();
      });
    });

    bind(document.getElementById('downloadOrdersButton'), 'click', onDownloadOrders);
    bind(document.getElementById('copyShippingButton'), 'click', onCopyShipping);
    bind(els.ordersTableBody, 'click', onOrdersTableClick);
    bind(els.ordersTableBody, 'change', onOrdersTableChange);
    bind(els.orderForm, 'submit', onOrderSubmit);

    bind(els.newListingButton, 'click', function () {
      if (!mayLeaveEditor()) return;
      fillListingForm();
      setView('listings', { push: true, action: 'new' });
      focusEditor(els.listingFormTitle);
    });

    bind(els.listingsTableBody, 'click', onListingsTableClick);
    bind(els.listingsTableBody, 'change', onListingsTableChange);
    bind(els.listingForm, 'submit', onListingSubmit);
    bind(els.deleteListingButton, 'click', onDeleteListing);
    bind(els.addListingPhotoButton, 'click', function () {
      var input = addPhotoUrlField('');
      syncPhotoUrlsFromFields();
      if (input) {
        input.focus();
      }
    });
    bind(els.listingPhotoPreview, 'input', onPhotoUrlListInput);
    bind(els.listingPhotoPreview, 'click', onPhotoUrlListClick);
    bind(els.uploadListingPhotoButton, 'click', function () { els.listingPhotoFiles.click(); });
    bind(els.listingPhotoFiles, 'change', onListingPhotoUpload);
    bind(document.getElementById('listingPhotos'), 'input', renderPhotoPreviewFromForm);
    bind(document.getElementById('listingName'), 'input', maybeFillSlug);
    bind(document.getElementById('listingPrice'), 'input', renderPricePreview);
    bind(document.getElementById('listingDiscount'), 'input', renderPricePreview);
    bind(document.getElementById('listingDiscountMode'), 'change', renderPricePreview);
    bind(document.getElementById('listingDiscountMode'), 'change', syncDiscountFields);
    bind(document.getElementById('listingDiscountStartsAt'), 'input', renderPricePreview);
    bind(document.getElementById('listingDiscountEndsAt'), 'input', renderPricePreview);

    bind(els.newContentButton, 'click', function () {
      if (!mayLeaveEditor()) return;
      fillContentForm();
      setView('content', { push: true, action: 'new' });
      focusEditor(els.contentFormTitle);
    });

    bind(els.contentTableBody, 'click', onContentTableClick);
    bind(els.contentForm, 'submit', onContentSubmit);
    bind(els.deleteContentButton, 'click', onDeleteContent);
  }

  function bind(element, eventName, handler) {
    if (element) {
      element.addEventListener(eventName, handler);
    }
  }

  function decorateWorkspace() {
    var paths = {
      overview: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z"/>',
      orders: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2Z"/><path d="M9 7h6M9 11h6M9 15h3"/>',
      listings: '<path d="m12 3 9 5-9 5-9-5Z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/>',
      photos: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9" r="1.5"/><path d="m3 17 5-4 3 3 4-5 6 6"/>',
      images: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m8 15 7-7 2 2-7 7H8v-2Z"/>',
      content: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 9v11"/>',
      refresh: '<path d="M20 7v5h-5M4 17v-5h5"/><path d="M6 7a7 7 0 0 1 12-1l2 3M4 15l2 3a7 7 0 0 0 12-1"/>',
      external: '<path d="M14 3h7v7M21 3l-9 9M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5"/>'
    };
    function icon(name) {
      var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('fill', 'none');
      svg.setAttribute('stroke', 'currentColor');
      svg.setAttribute('stroke-width', '1.6');
      svg.setAttribute('stroke-linecap', 'round');
      svg.setAttribute('stroke-linejoin', 'round');
      svg.setAttribute('aria-hidden', 'true');
      svg.classList.add('workspace-icon');
      svg.innerHTML = paths[name] || paths.content;
      return svg;
    }
    els.navTabs.forEach(function (link) { link.prepend(icon(link.dataset.view)); });
    if (els.refreshButton) els.refreshButton.prepend(icon('refresh'));
    var storeLink = document.querySelector('.admin-topbar a');
    if (storeLink) storeLink.appendChild(icon('external'));
  }

  function editorFormForView() {
    return { orders: els.orderForm, listings: els.listingForm, content: els.contentForm }[state.activeView] || null;
  }

  function formSnapshot(form) {
    if (!editorFormKey(form) || typeof FormData !== 'function') return null;
    return JSON.stringify(Array.from(new FormData(form).entries()).map(function (entry) { return [entry[0], String(entry[1])]; }));
  }

  function rememberEditor(form) {
    var snapshot = formSnapshot(form);
    if (snapshot === null) return;
    state.formBaselines[editorFormKey(form)] = snapshot;
    updateEditorSaveState(form);
  }

  function hasUnsavedEditor() {
    var form = editorFormForView();
    var snapshot = formSnapshot(form);
    var key = editorFormKey(form);
    var shippingSnapshot = state.activeView === 'orders' && els.shippingForm && !els.shippingForm.hidden ? formSnapshot(els.shippingForm) : null;
    return (snapshot !== null && state.formBaselines[key] !== undefined && snapshot !== state.formBaselines[key]) ||
      (shippingSnapshot !== null && state.formBaselines.shippingForm !== undefined && shippingSnapshot !== state.formBaselines.shippingForm);
  }

  function updateEditorSaveState(form) {
    var key = editorFormKey(form);
    if (!key) return;
    var status = document.getElementById(key.replace('Form', 'SaveState'));
    if (!status) return;
    var changed = state.formBaselines[key] !== undefined && formSnapshot(form) !== state.formBaselines[key];
    status.textContent = changed ? 'Unsaved changes' : '';
  }

  function editorFormKey(form) {
    // Named controls such as name="id" shadow HTMLFormElement.id.
    return form && form.getAttribute ? form.getAttribute('id') : null;
  }

  function resetActiveEditor() {
    if (state.activeView === 'listings') fillListingForm(findListing(document.getElementById('listingId').value));
    if (state.activeView === 'content') fillContentForm(findContentBlock(document.getElementById('contentId').value));
    if (state.activeView === 'orders') fillOrderForm(findOrder(document.getElementById('orderId').value));
  }

  function mayLeaveEditor() {
    if (Object.values(state.savingForms).some(Boolean)) { setDashboardStatus('Please wait for the current save to finish.', 'neutral'); return false; }
    if (!hasUnsavedEditor() && !state.photoUploadPending) return true;
    if (!window.confirm(state.photoUploadPending ? 'Leave this upload? Uploaded files will not be published unless the listing is saved.' : 'Discard your unsaved changes?')) return false;
    resetActiveEditor();
    return true;
  }

  function currentEditorRoute() {
    var route = { view: state.activeView };
    if (state.activeView === 'listings') route.listing = document.getElementById('listingId').value;
    if (state.activeView === 'content') route.block = document.getElementById('contentId').value;
    if (state.activeView === 'orders') route.order = document.getElementById('orderId').value;
    if ((state.activeView === 'listings' && !route.listing) || (state.activeView === 'content' && !route.block)) route.action = 'new';
    return route;
  }

  function setEditorVisible(name, visible) {
    var editor = document.getElementById(name + 'Editor');
    if (editor) editor.hidden = !visible;
  }

  function syncDiscountFields() {
    var mode = document.getElementById('listingDiscountMode');
    if (!mode) return;
    ['listingDiscountStartsAt', 'listingDiscountEndsAt'].forEach(function (id) {
      var input = document.getElementById(id);
      if (input) input.disabled = mode.value === 'ongoing';
    });
    updateEditorSaveState(els.listingForm);
  }

  function onWorkspaceClick(event) {
    var clear = event.target.closest('[data-clear-filters]');
    if (clear) {
      var view = clear.dataset.clearFilters;
      var inputs = view === 'orders' ? ['orderSearch', 'orderPaymentFilter', 'orderSourceFilter'] : view === 'listings' ? ['listingSearch', 'listingVisibilityFilter', 'listingSort'] : ['contentSearch'];
      inputs.forEach(function (id) { if (els[id]) els[id].value = id === 'listingSort' ? 'store' : /Search$/.test(id) ? '' : 'all'; });
      if (view === 'orders') state.orderFilter = 'all';
      renderWorkspaceTables();
      if (els[inputs[0]]) els[inputs[0]].focus();
      return;
    }
    var discard = event.target.closest('[data-discard-editor]');
    var back = event.target.closest('a.editor-back-link');
    if (discard || back) {
      event.preventDefault();
      if (!mayLeaveEditor()) return;
      resetActiveEditor();
      var name = state.activeView === 'listings' ? 'listing' : 'content';
      setEditorVisible(name, false);
      updateAdminRoute({ view: state.activeView });
      focusEditor(document.getElementById(name === 'listing' ? 'listingsHeading' : 'contentHeading'));
      return;
    }
    var link = event.target.closest('a[data-admin-route]');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button) return;
    event.preventDefault();
    if (!mayLeaveEditor()) return;
    var url = new URL(link.href, window.location.href);
    if (url.origin !== window.location.origin) return;
    var route = { view: normalizeView(url.searchParams.get('view')), listing: url.searchParams.get('listing'), order: url.searchParams.get('order'), block: url.searchParams.get('block') };
    setView(route.view, Object.assign({ push: true }, route));
    applyRouteSelection(route);
    focusEditor(route.listing ? els.listingFormTitle : route.order ? els.orderFormTitle : document.getElementById(route.view + 'Heading'));
  }

  function setFormBusy(form, busy) {
    var key = editorFormKey(form);
    if (!key) return;
    state.savingForms[key] = busy;
    form.setAttribute('aria-busy', String(busy));
    var button = form.querySelector('button[type="submit"]');
    if (!button) return;
    if (!button.dataset.idleLabel) button.dataset.idleLabel = button.textContent;
    button.disabled = busy;
    button.textContent = busy ? 'Saving...' : button.dataset.idleLabel;
  }

  function loadConfig() {
    if (hasConfig(DEFAULT_CONFIG)) {
      return normalizeConfig(DEFAULT_CONFIG);
    }

    try {
      var saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      return normalizeConfig(saved);
    } catch (error) {
      return { url: '', anonKey: '' };
    }
  }

  function normalizeConfig(config) {
    return {
      url: String(config.url || config.supabaseUrl || '').trim(),
      anonKey: String(config.anonKey || config.supabaseAnonKey || '').trim()
    };
  }

  function hasConfig(config) {
    return Boolean(config && config.url && config.anonKey);
  }

  function fillConfigForm(config) {
    if (!els.supabaseUrl || !els.supabaseAnonKey) {
      return;
    }

    els.supabaseUrl.value = config.url || '';
    els.supabaseAnonKey.value = config.anonKey || '';
  }

  function onConfigSubmit(event) {
    event.preventDefault();
    var config = normalizeConfig({
      url: els.supabaseUrl.value,
      anonKey: els.supabaseAnonKey.value
    });

    if (!hasConfig(config)) {
      setAuthStatus('Both Supabase fields are required.', 'error');
      return;
    }

    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    connectSupabase(config);
  }

  function clearConfig() {
    localStorage.removeItem(STORAGE_KEY);
    unsubscribeAuthListener();
    state.supabase = null;
    state.session = null;
    state.profile = null;
    fillConfigForm({ url: '', anonKey: '' });
    showAuth();
    setAuthStatus('Saved Supabase connection cleared.', 'success');
  }

  async function connectSupabase(config, options) {
    options = options || {};
    setAuthStatus(options.silent ? 'Connecting to Supabase...' : 'Checking Supabase connection...', 'neutral');

    try {
      unsubscribeAuthListener();
      var supabaseModule = await import(SUPABASE_CDN);
      state.supabase = supabaseModule.createClient(config.url, config.anonKey, {
        auth: {
          autoRefreshToken: true,
          detectSessionInUrl: true,
          persistSession: true
        }
      });

      var listener = state.supabase.auth.onAuthStateChange(function (_event, session) {
        handleSession(session);
      });
      state.authListener = listener.data.subscription;

      var sessionResult = await state.supabase.auth.getSession();
      if (sessionResult.error) {
        throw sessionResult.error;
      }

      if (sessionResult.data.session) {
        await handleSession(sessionResult.data.session);
      } else {
        showAuth();
        setAuthStatus('Supabase is connected. Sign in with an authorized admin user.', 'success');
      }
    } catch (error) {
      showAuth();
      setAuthStatus('Supabase connection failed: ' + getErrorMessage(error), 'error');
    }
  }

  async function onLoginSubmit(event) {
    event.preventDefault();
    var config = loadConfig();

    if (!hasConfig(config)) {
      setAuthStatus('Save the Supabase project connection before signing in.', 'error');
      return;
    }

    if (!state.supabase) {
      await connectSupabase(config, { silent: true });
    }

    if (!state.supabase) {
      return;
    }

    setAuthStatus('Signing in...', 'neutral');

    try {
      var result = await state.supabase.auth.signInWithPassword({
        email: els.adminEmail.value.trim(),
        password: els.adminPassword.value
      });

      if (result.error) {
        throw result.error;
      }

      await handleSession(result.data.session);
    } catch (error) {
      setAuthStatus('Sign in failed: ' + getErrorMessage(error), 'error');
    }
  }

  async function handleSession(session) {
    state.session = session;

    if (!session || !session.user) {
      if (els.photoPicker && els.photoPicker.open) els.photoPicker.close();
      state.profile = null;
      state.formBaselines = {};
      state.savingForms = {};
      state.photoFormVersion += 1;
      state.photoUploadPending = false;
      if (els.dashboardView) els.dashboardView.hidden = true;
      showAuth();
      return;
    }

    try {
      var profileResult = await state.supabase
        .from('admin_profiles')
        .select('id,email,role')
        .eq('id', session.user.id)
        .maybeSingle();

      if (profileResult.error) {
        throw profileResult.error;
      }

      if (!profileResult.data || profileResult.data.role !== 'admin') {
        await state.supabase.auth.signOut();
        showAuth();
        setAuthStatus('Signed in user is not listed as an admin in admin_profiles.', 'error');
        return;
      }

      state.profile = profileResult.data;

      if (!isDashboardPage()) {
        redirectToDashboard();
        return;
      }

      showDashboard();
      await loadDashboardData();
    } catch (error) {
      showAuth();
      setAuthStatus('Admin verification failed: ' + getErrorMessage(error), 'error');
    }
  }

  async function signOut() {
    if (!state.supabase) {
      return;
    }
    if (!mayLeaveEditor()) return;

    await state.supabase.auth.signOut();
    state.session = null;
    state.profile = null;
    redirectToLogin();
  }

  function unsubscribeAuthListener() {
    if (state.authListener && typeof state.authListener.unsubscribe === 'function') {
      state.authListener.unsubscribe();
    }
    state.authListener = null;
  }

  function showAuth() {
    if (window.RinseFormWebsiteEditor) window.RinseFormWebsiteEditor.disconnect();
    if (isDashboardPage()) {
      redirectToLogin();
      return;
    }

    if (els.authView) {
      els.authView.hidden = false;
    }

    if (els.dashboardView) {
      els.dashboardView.hidden = true;
    }

    if (els.dashboardLoading) {
      els.dashboardLoading.hidden = true;
    }
  }

  function showDashboard() {
    if (!isDashboardPage()) {
      redirectToDashboard();
      return;
    }

    if (els.authView) {
      els.authView.hidden = true;
    }

    if (els.dashboardLoading) {
      els.dashboardLoading.hidden = true;
    }

    if (els.dashboardView) {
      els.dashboardView.hidden = false;
    }

    if (els.adminUserEmail) {
      els.adminUserEmail.textContent = (state.profile && state.profile.email) || (state.session && state.session.user.email) || 'Admin';
    }

    setView(getRouteState().view, { skipRoute: true });
  }

  function setView(view, options) {
    options = options || {};
    view = normalizeView(view);
    state.activeView = view;
    var titles = {
      overview: 'Overview',
      orders: 'Orders',
      listings: 'Listings',
      photos: 'Photos',
      images: 'Website images',
      editor: 'Website editor',
      content: 'Site Content'
    };

    if (els.viewTitle) {
      els.viewTitle.textContent = titles[view] || 'Overview';
    }

    Object.keys(els.panels).forEach(function (key) {
      if (els.panels[key]) {
        els.panels[key].hidden = key !== view;
      }
    });

    els.navTabs.forEach(function (button) {
      button.classList.toggle('is-active', button.dataset.view === view);
      if (button.dataset.view === view) {
        button.setAttribute('aria-current', 'page');
      } else {
        button.removeAttribute('aria-current');
      }
    });

    if (view === 'photos') renderPhotoLibrary();
    if (view === 'images') renderWebsiteImages();
    if (view === 'editor' && window.RinseFormWebsiteEditor) requestAnimationFrame(function () { window.RinseFormWebsiteEditor.resize(); });

    if (!options.skipRoute) {
      updateAdminRoute(Object.assign({}, options, { view: view }));
    }
  }

  function normalizeView(view) {
    return VALID_ADMIN_VIEWS.indexOf(view) !== -1 ? view : 'overview';
  }

  function getRouteState() {
    var params = new URLSearchParams(window.location.search);
    return {
      view: normalizeView(params.get('view') || 'overview'),
      order: params.get('order') || '',
      listing: params.get('listing') || '',
      block: params.get('block') || '',
      action: params.get('action') || ''
    };
  }

  function updateAdminRoute(options) {
    if (!isDashboardPage()) {
      return;
    }

    var nextUrl = new URL(window.location.href);
    var view = normalizeView(options.view);
    nextUrl.search = '';

    if (view !== 'overview') {
      nextUrl.searchParams.set('view', view);
    }

    if (options.order) {
      nextUrl.searchParams.set('order', options.order);
    }

    if (options.listing) {
      nextUrl.searchParams.set('listing', options.listing);
    }

    if (options.block) {
      nextUrl.searchParams.set('block', options.block);
    }

    if (options.action) {
      nextUrl.searchParams.set('action', options.action);
    }

    if (nextUrl.href === window.location.href) {
      return;
    }

    if (options.replace) {
      window.history.replaceState({ view: view }, '', nextUrl.href);
    } else {
      window.history.pushState({ view: view }, '', nextUrl.href);
    }
  }

  function applyRouteSelection(route) {
    route = route || getRouteState();
    setView(route.view, { skipRoute: true });

    if (route.view === 'orders') {
      fillOrderForm(route.order ? findOrder(route.order) : state.orders[0]);
      return;
    }

    if (route.view === 'listings') {
      fillListingForm(route.action === 'new' ? null : findListing(route.listing));
      setEditorVisible('listing', Boolean(route.action === 'new' || findListing(route.listing)));
      return;
    }

    if (route.view === 'content') {
      fillContentForm(route.action === 'new' ? null : findContentBlock(route.block));
      setEditorVisible('content', Boolean(route.action === 'new' || findContentBlock(route.block)));
      return;
    }

    if (route.view === 'photos' || route.view === 'images') return;

    if (document.getElementById('orderId') && !document.getElementById('orderId').value) {
      fillOrderForm(state.orders[0]);
    }

    if (document.getElementById('listingId') && !document.getElementById('listingId').value) {
      fillListingForm();
    }

    if (document.getElementById('contentId') && !document.getElementById('contentId').value) {
      fillContentForm();
    }
  }

  async function loadDashboardData() {
    if (!state.supabase || !state.profile) {
      return;
    }

    setDashboardStatus('Refreshing dashboard data...', 'neutral');
    if (els.refreshButton) els.refreshButton.disabled = true;

    try {
      await Promise.all([loadListings(), loadOrders(), loadContentBlocks(), loadShippingJobs()]);
      renderDashboard();
      if (state.ordersUnavailable) {
        setDashboardStatus('Dashboard updated. Run the updated Supabase SQL to enable checkout order capture.', 'neutral');
      } else {
        setDashboardStatus('Updated ' + new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Dubai' }).format(new Date()) + ' UAE', 'success');
      }
    } catch (error) {
      setDashboardStatus('Could not load dashboard data: ' + getErrorMessage(error), 'error');
    } finally {
      if (els.refreshButton) els.refreshButton.disabled = false;
    }
  }

  async function loadListings() {
    var result = await state.supabase
      .from('site_listings')
      .select('id,slug,name,description,price,discount,discount_mode,discount_starts_at,discount_ends_at,inventory_quantity,inventory_status,inventory_note,visible,photo_urls,sort_order,updated_at')
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true });

    if (result.error) {
      state.listingsPhotoLoad = 'error';
      if (state.activeView === 'photos') renderPhotoLibrary();
      throw result.error;
    }

    state.listings = result.data || [];
    state.listingsPhotoLoad = 'ready';
    if (state.activeView === 'photos') renderPhotoLibrary();
  }

  async function loadContentBlocks() {
    var result = await state.supabase
      .from('site_content_blocks')
      .select('id,key,label,value,block_type,updated_at')
      .order('key', { ascending: true });

    if (result.error) {
      throw result.error;
    }

    state.contentBlocks = result.data || [];
  }

  async function loadOrders() {
    var result = await state.supabase
      .from('site_orders')
      .select('id,order_number,status,payment_status,fulfillment_status,contact,phone,first_name,last_name,country,address,apartment,city,emirate,payment_preference,payment_provider,payment_session_id,payment_intent_id,payment_reference,paid_at,discount_code,customer_notes,admin_notes,line_items,subtotal,shipping_total,total,refunded_total,refund_pending_total,refund_attention_required,currency,source,created_at,updated_at')
      .order('created_at', { ascending: false });

    if (result.error) {
      if (isMissingOrdersTableError(result.error)) {
        state.orders = [];
        state.ordersUnavailable = true;
        return;
      }

      throw result.error;
    }

    state.orders = result.data || [];
    state.ordersUnavailable = false;
  }

  async function loadShippingJobs() {
    state.shippingJobs = null;
    try {
      var result = await state.supabase.from('site_shipping_jobs').select('id,order_id,status,last_error,shipment_id,tracking_number,courier,updated_at');
      if (result.error) return;
      var jobs = {};
      (result.data || []).forEach(function (job) { jobs[job.order_id] = job; });
      state.shippingJobs = jobs;
    } catch (error) { /* Shipping setup must not prevent the existing Orders screen from loading. */ }
  }

  function renderShippingForm(order, preserveEntries) {
    if (!els.shippingForm) return;
    preserveEntries = preserveEntries && order && els.shippingForm.dataset.orderId === order.id;
    var job = order && state.shippingJobs && state.shippingJobs[order.id];
    els.shippingForm.hidden = !job;
    if (!job) return;
    els.shippingForm.dataset.orderId = order.id;
    var labels = { pending: 'Waiting for /process_all', processing: 'Laptop preparing form', needs_review: 'Owner review needed', created: 'Existing shipment recorded', failed: 'Preparation failed', cancelled: 'Shipping stopped' };
    var reasons = { missing_customer_email: 'Customer email is required by Shiplifier.', missing_package_profile: 'Confirm packing measurements for this quantity.', missing_verified_profile: 'Verify the pickup profile.', form_changed: 'The Shiplifier form needs checking.', login_required: 'Sign in to the laptop shipping browser.', worker_interrupted: 'Check Shiplifier before retrying.', prepared_for_review: 'Review the prepared form in the laptop browser.', order_no_longer_eligible: 'Order payment or fulfillment changed.' };
    els.shippingStatus.textContent = (labels[job.status] || job.status) + (job.last_error ? '. ' + (reasons[job.last_error] || 'Check the shipping setup.') : '');
    if (!preserveEntries) {
      document.getElementById('shippingShipmentId').value = job.shipment_id || '';
      document.getElementById('shippingTracking').value = job.tracking_number || '';
    }
    Array.prototype.forEach.call(els.shippingForm.querySelectorAll('input,button[type="submit"]'), function (control) { control.disabled = ['processing', 'created', 'cancelled'].indexOf(job.status) !== -1; });
    els.retryShippingButton.hidden = ['needs_review', 'failed'].indexOf(job.status) === -1;
    els.retryShippingButton.disabled = false;
    els.shippingMessage.textContent = '';
    if (!preserveEntries) rememberEditor(els.shippingForm);
  }

  async function saveShippingAction(action) {
    if (!state.profile || !state.supabase || !els.shippingForm || els.shippingForm.dataset.saving === 'true') return;
    var orderId = els.shippingForm.dataset.orderId;
    var job = state.shippingJobs && state.shippingJobs[orderId];
    if (!job) return;
    if (action === 'retry' && !window.confirm('Check Shiplifier first. Retry only if no shipment was booked for this order. Prepare the form again?')) return;
    var payload = { p_id: job.id, p_expected_updated_at: job.updated_at };
    if (action === 'record') {
      payload.p_shipment_id = document.getElementById('shippingShipmentId').value.trim();
      payload.p_tracking = document.getElementById('shippingTracking').value.trim();
      payload.p_courier = 'C3X';
    }
    els.shippingForm.dataset.saving = 'true';
    setFormBusy(els.shippingForm, true);
    els.shippingMessage.textContent = 'Saving shipping details…';
    try {
      var result = await state.supabase.rpc(action === 'retry' ? 'retry_site_shipping_job' : 'record_site_shipment', payload);
      if (result.error || result.data !== true) throw new Error('Shipping data changed or could not be saved. Refresh and check the order.');
      await loadShippingJobs();
      if (els.shippingForm.dataset.orderId === orderId) {
        renderShippingForm(findOrder(orderId));
        els.shippingMessage.textContent = action === 'retry' ? 'Queued again. Send /process_all, then run the laptop worker.' : 'Tracking saved. Update fulfillment when the courier collects the parcel.';
      }
    } catch (error) {
      if (els.shippingForm.dataset.orderId === orderId) els.shippingMessage.textContent = 'Could not save shipping details. Refresh and check the current order; your entries are still here.';
    } finally {
      delete els.shippingForm.dataset.saving;
      setFormBusy(els.shippingForm, false);
      var currentJob = state.shippingJobs && state.shippingJobs[els.shippingForm.dataset.orderId];
      if (currentJob && ['processing', 'created', 'cancelled'].indexOf(currentJob.status) !== -1) {
        Array.prototype.forEach.call(els.shippingForm.querySelectorAll('input,button[type="submit"]'), function (control) { control.disabled = true; });
      }
    }
  }

  function onShippingSubmit(event) { event.preventDefault(); saveShippingAction('record'); }
  function onShippingRetry() { saveShippingAction('retry'); }

  function renderDashboard() {
    renderStats();
    renderOrdersTable();
    renderListingsTable();
    renderContentTable();
    connectWebsiteEditor();
    if (!hasUnsavedEditor() && !state.photoUploadPending) applyRouteSelection();
  }

  function connectWebsiteEditor() {
    if (!window.RinseFormWebsiteEditor || !state.supabase || !state.profile || state.profile.role !== 'admin') return;
    window.RinseFormWebsiteEditor.connect({
      client: state.supabase,
      userId: state.profile.id,
      project: loadConfig().url,
      publishedRow: state.contentBlocks.find(function (block) { return block.key === 'website.design.v1'; }) || null,
      choosePhoto: function (callback) { openPhotoPicker({ type: 'website-editor', onSelect: callback }); },
      uploadPhoto: async function (file) {
        if (!state.session || !state.profile || state.profile.role !== 'admin') throw new Error('Sign in as a store admin to upload a photo.');
        var userId = state.session.user.id;
        var blob = await prepareListingPhoto(file);
        if (!state.session || state.session.user.id !== userId) throw new Error('Sign in again before uploading.');
        var path = userId + '/pureform-4pc-set-grey/website-' + window.crypto.randomUUID() + '.webp';
        var bucket = state.supabase.storage.from(PHOTO_BUCKET);
        var result = await bucket.upload(path, blob, { contentType: 'image/webp', cacheControl: '31536000', upsert: false });
        if (result.error) throw new Error('This photo could not upload. Check your connection and try again.');
        return bucket.getPublicUrl(path).data.publicUrl;
      },
      onPublished: function (row) {
        state.contentBlocks = state.contentBlocks.filter(function (block) { return block.key !== 'website.design.v1'; }).concat([row]);
        renderContentTable();
      }
    });
  }

  function renderStats() {
    if (!els.statsGrid) {
      return;
    }

    var totalListings = state.listings.length;
    var customerOrders = state.orders.filter(function (order) { return order.source !== 'stripe_sandbox'; });
    var totalOrders = state.orders.length;
    var newOrders = customerOrders.filter(function (order) { return order.status === 'new'; }).length;
    var openOrders = customerOrders.filter(isOpenOrder).length;
    var orderRevenue = customerOrders.reduce(function (sum, order) {
      return order.payment_status === 'paid' ? sum + Math.max(0, Number(order.total || 0) - Number(order.refunded_total || 0)) : sum;
    }, 0);
    var activeDiscounts = state.listings.filter(isDiscountActive).length;
    var inventoryUnits = state.listings.reduce(function (sum, item) {
      return sum + Number(item.inventory_quantity || 0);
    }, 0);
    var lowStock = state.listings.filter(function (item) {
      return item.inventory_status === 'low_stock' || item.inventory_status === 'out_of_stock';
    }).length;

    var cards = [
      { label: 'New orders', value: newOrders },
      { label: 'Open orders', value: openOrders },
      { label: 'Revenue', value: formatCurrency(orderRevenue) },
      { label: 'Listings', value: totalListings },
      { label: 'Inventory units', value: inventoryUnits },
      { label: 'Discounts', value: activeDiscounts },
      { label: 'Low or out', value: lowStock }
    ];

    els.statsGrid.innerHTML = '';
    cards.forEach(function (card) {
      var article = document.createElement('article');
      article.className = 'stat-card';

      var label = document.createElement('span');
      label.textContent = card.label;

      var value = document.createElement('strong');
      value.textContent = String(card.value);

      article.appendChild(label);
      article.appendChild(value);
      els.statsGrid.appendChild(article);
    });

    if (els.recentOrdersBadge) {
      els.recentOrdersBadge.textContent = totalOrders + ' total';
    }

    renderMiniList(
      els.recentOrdersList,
      state.orders.slice(0, 5),
      function (order) {
        return {
          title: orderNumber(order),
          meta: (order.source === 'stripe_sandbox' ? 'Sandbox / ' : '') + customerName(order) + ' / ' + itemSummary(order),
          value: formatCurrency(order.total),
          href: 'dashboard.html?view=orders&order=' + encodeURIComponent(order.id)
        };
      },
      state.ordersUnavailable ? 'Run the updated Supabase SQL to create the orders table.' : 'No customer orders yet.'
    );

    if (els.inventoryBadge) {
      els.inventoryBadge.textContent = inventoryUnits + ' units';
    }
    renderMiniList(
      els.inventoryList,
      state.listings.slice().sort(function (a, b) {
        return Number(a.inventory_quantity || 0) - Number(b.inventory_quantity || 0);
      }).slice(0, 5),
      function (item) {
        return {
          title: item.name,
          meta: statusLabel(item.inventory_status) + ' / ' + Number(item.inventory_quantity || 0) + ' units',
          value: item.visible ? 'Visible' : 'Hidden',
          href: 'dashboard.html?view=listings&listing=' + encodeURIComponent(item.id)
        };
      },
      'No inventory records yet.'
    );

    var discountItems = state.listings.filter(function (item) {
      return isDiscountActive(item);
    });
    if (els.discountBadge) {
      els.discountBadge.textContent = discountItems.length + ' active';
    }
    renderMiniList(
      els.discountList,
      discountItems,
      function (item) {
        return {
          title: item.name,
          meta: formatCurrency(Number(item.price || 0)) + ' -> ' + formatCurrency(discountedPrice(item)) + ' / ' + discountWindowLabel(item),
          value: Number(item.discount || 0) + '% off',
          href: 'dashboard.html?view=listings&listing=' + encodeURIComponent(item.id)
        };
      },
      'No active discounts.'
    );
  }

  function renderMiniList(container, items, mapper, emptyText) {
    if (!container) {
      return;
    }

    container.innerHTML = '';

    if (!items.length) {
      var empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = emptyText;
      container.appendChild(empty);
      return;
    }

    items.forEach(function (item) {
      var mapped = mapper(item);
      var row = document.createElement(mapped.href ? 'a' : 'div');
      row.className = 'mini-item';
      if (mapped.href) { row.href = mapped.href; row.dataset.adminRoute = 'true'; }

      var copy = document.createElement('div');
      var title = document.createElement('strong');
      var meta = document.createElement('span');
      title.textContent = mapped.title;
      meta.textContent = mapped.meta;
      copy.appendChild(title);
      copy.appendChild(meta);

      var value = document.createElement('span');
      value.textContent = mapped.value;

      row.appendChild(copy);
      row.appendChild(value);
      container.appendChild(row);
    });
  }

  function syncOrderFilterTabs() {
    els.orderFilterTabs.forEach(function (button) {
      button.classList.toggle('is-active', button.dataset.orderFilter === state.orderFilter);
      button.setAttribute('aria-pressed', String(button.dataset.orderFilter === state.orderFilter));
    });
  }

  function filteredOrders() {
    var orders = state.orders;
    if (state.orderFilter === 'new') {
      orders = orders.filter(function (order) { return order.status === 'new'; });
    } else if (state.orderFilter === 'open') {
      orders = orders.filter(isOpenOrder);
    } else if (state.orderFilter === 'completed') {
      orders = orders.filter(function (order) {
        return order.status === 'completed' || order.status === 'cancelled';
      });
    }

    return filterOrderRecords(orders, inputValue(els.orderSearch), inputValue(els.orderPaymentFilter), inputValue(els.orderSourceFilter));
  }

  function inputValue(input) { return String(input && input.value || '').trim().toLowerCase(); }

  function matchesSearch(values, query) {
    return !query || values.some(function (value) { return String(value || '').toLowerCase().includes(query); });
  }

  function filterOrderRecords(orders, query, payment, source) {
    return orders.filter(function (order) {
      var sandbox = order.source === 'stripe_sandbox';
      if (source === 'customer' && sandbox || source === 'sandbox' && !sandbox) return false;
      if (payment === 'paid' && order.payment_status !== 'paid') return false;
      if (payment === 'unpaid' && !['pending', 'requires_payment'].includes(order.payment_status)) return false;
      if (payment === 'failed' && order.payment_status !== 'failed') return false;
      if (payment === 'refund' && order.payment_status !== 'refunded' && !Number(order.refunded_total) && !Number(order.refund_pending_total) && !order.refund_attention_required) return false;
      return matchesSearch([orderNumber(order), customerName(order), customerContact(order), order.phone, itemSummary(order)], query);
    });
  }

  function filterListingRecords(listings, query, visibility, sort) {
    var rows = listings.filter(function (item) {
      if (visibility === 'visible' && !item.visible || visibility === 'hidden' && item.visible) return false;
      if (visibility === 'low' && Number(item.inventory_quantity) > 5 && !['low_stock', 'out_of_stock'].includes(item.inventory_status)) return false;
      return matchesSearch([item.name, item.slug, item.description], query);
    });
    if (sort === 'name') rows.sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
    if (sort === 'stock') rows.sort(function (a, b) { return Number(a.inventory_quantity || 0) - Number(b.inventory_quantity || 0); });
    if (sort === 'price') rows.sort(function (a, b) { return discountedPrice(a) - discountedPrice(b); });
    return rows;
  }

  function setResultCount(element, count, total, label) {
    if (element) element.textContent = count + ' of ' + total + ' ' + label;
  }

  function renderWorkspaceTables() { renderOrdersTable(); renderListingsTable(); renderContentTable(); }

  function isOpenOrder(order) {
    return order && order.status !== 'completed' && order.status !== 'cancelled';
  }

  function renderOrdersTable() {
    if (!els.ordersTableBody) {
      return;
    }

    var orders = filteredOrders();
    var selectedId = document.getElementById('orderId') ? document.getElementById('orderId').value : '';
    setResultCount(els.orderResults, orders.length, state.orders.length, 'orders');
    els.ordersTableBody.innerHTML = '';
    syncOrderFilterTabs();

    if (state.ordersUnavailable) {
      appendEmptyRow(els.ordersTableBody, 7, 'Orders are not available yet. Run supabase/admin-schema.sql in Supabase to create site_orders.');
      return;
    }

    if (!orders.length) {
      appendEmptyRow(els.ordersTableBody, 7, 'No orders match this view.');
      return;
    }

    orders.forEach(function (order) {
      var row = document.createElement('tr');
      row.dataset.id = order.id;
      row.className = selectedId === order.id ? 'is-selected' : '';

      var orderCell = document.createElement('td');
      var code = document.createElement('strong');
      var time = document.createElement('span');
      code.className = 'order-code';
      code.textContent = orderNumber(order);
      time.className = 'listing-meta';
      time.textContent = (order.source === 'stripe_sandbox' ? 'Sandbox test / ' : '') + formatDateTime(order.created_at);
      orderCell.appendChild(code);
      orderCell.appendChild(time);

      var customerCell = document.createElement('td');
      var customer = document.createElement('div');
      var name = document.createElement('span');
      var contact = document.createElement('span');
      customer.className = 'order-customer';
      name.className = 'listing-title';
      name.textContent = customerName(order);
      contact.className = 'listing-meta';
      contact.textContent = customerContact(order);
      customer.appendChild(name);
      customer.appendChild(contact);
      customerCell.appendChild(customer);

      var itemsCell = document.createElement('td');
      itemsCell.textContent = itemSummary(order);

      var totalCell = document.createElement('td');
      totalCell.className = 'order-total-cell';
      totalCell.textContent = formatCurrency(order.total);

      var statusCell = document.createElement('td');
      statusCell.appendChild(orderSelect(order, 'status', ORDER_STATUS_OPTIONS, 'quick-order-status'));

      var paymentCell = document.createElement('td');
      var paymentLabel = document.createElement('span');
      paymentLabel.className = 'order-payment-label';
      paymentLabel.className += ' payment-badge payment-' + String(order.payment_status || 'pending').replace(/_/g, '-');
      paymentLabel.textContent = statusLabel(order.payment_status);
      paymentLabel.title = 'Payment status verified by Stripe';
      paymentCell.appendChild(paymentLabel);
      if (Number(order.refunded_total) > 0 || Number(order.refund_pending_total) > 0 || order.refund_attention_required) {
        var refundNote = document.createElement('div');
        refundNote.textContent = order.refund_attention_required ? 'Refund needs attention' : Number(order.refund_pending_total) > 0
          ? formatCurrency(order.refund_pending_total) + ' refund pending' : formatCurrency(order.refunded_total) + ' refunded';
        paymentCell.appendChild(refundNote);
      }

      var actionsCell = document.createElement('td');
      var actionRow = document.createElement('div');
      actionRow.className = 'action-row';
      actionRow.appendChild(actionButton('View', 'view-order'));
      if (order.status !== 'completed' && order.status !== 'cancelled') {
        actionRow.appendChild(actionButton('Complete', 'complete-order'));
      }
      actionsCell.appendChild(actionRow);

      var labels = ['Order', 'Customer', 'Items', 'Total', 'Status', 'Payment', 'Actions'];
      [orderCell, customerCell, itemsCell, totalCell, statusCell, paymentCell, actionsCell].forEach(function (cell, index) {
        cell.dataset.label = labels[index];
        row.appendChild(cell);
      });
      els.ordersTableBody.appendChild(row);
    });
  }

  function orderSelect(order, field, options, action) {
    var select = document.createElement('select');
    select.className = 'quick-select status-' + String(order[field] || '').replace(/_/g, '-');
    if (field === 'payment_status') {
      select.disabled = true;
      select.title = 'Payment status verified by Stripe';
    } else {
      select.dataset.action = action;
    }
    select.setAttribute('aria-label', statusLabel(field) + ' for ' + orderNumber(order));

    options.forEach(function (value) {
      var option = document.createElement('option');
      option.value = value;
      option.textContent = statusLabel(value);
      option.selected = value === order[field];
      select.appendChild(option);
    });

    return select;
  }

  // Downloads exactly the orders shown by the current tabs, search and filters.
  function onDownloadOrders() {
    if (!state.profile || !window.RinseFormOrderSheet) return;
    var orders = filteredOrders();
    if (!orders.length) { setDashboardStatus('There are no orders in this view to download.', 'error'); return; }
    try {
      window.RinseFormOrderSheet.download(orders, state.shippingJobs);
      setDashboardStatus(orders.length + (orders.length === 1 ? ' order' : ' orders') + ' saved to your Downloads folder. Keep this file private.', 'success');
    } catch (error) {
      setDashboardStatus('The order sheet could not be created: ' + getErrorMessage(error), 'error');
    }
  }

  async function onCopyShipping() {
    var order = findOrder(document.getElementById('orderId').value);
    if (!state.profile || !order || !window.RinseFormOrderSheet) return;
    try {
      await window.navigator.clipboard.writeText(window.RinseFormOrderSheet.shippingText(order));
      setDashboardStatus(orderNumber(order) + ' details copied. Paste them where you need them.' + (order.payment_status === 'paid' ? '' : ' This order is not paid yet.'), order.payment_status === 'paid' ? 'success' : 'error');
    } catch (error) {
      setDashboardStatus('Your browser blocked copying. Select the details on screen instead.', 'error');
    }
  }

  async function onOrdersTableClick(event) {
    var button = event.target.closest('button[data-action]');
    if (!button) {
      return;
    }
    if (!mayLeaveEditor()) return;

    var row = button.closest('tr');
    var order = row ? findOrder(row.dataset.id) : null;
    if (!order) {
      return;
    }

    if (button.dataset.action === 'view-order') {
      fillOrderForm(order);
      setView('orders', { push: true, order: order.id });
      els.orderFormTitle.focus({ preventScroll: true });
      els.orderFormTitle.scrollIntoView({ block: 'start' });
      return;
    }

    if (button.dataset.action === 'complete-order') {
      await updateOrder(order.id, {
        status: 'completed',
        fulfillment_status: order.fulfillment_status === 'cancelled' ? 'cancelled' : 'delivered'
      }, 'Order marked complete.');
      setView('orders', { replace: true, order: order.id });
    }
  }

  async function onOrdersTableChange(event) {
    var input = event.target;
    if (!input.dataset.action) {
      return;
    }

    var row = input.closest('tr');
    var order = row ? findOrder(row.dataset.id) : null;
    if (!order) {
      return;
    }

    if (input.dataset.action === 'quick-order-status') {
      if (!mayLeaveEditor()) { renderOrdersTable(); return; }
      await updateOrder(order.id, { status: input.value }, 'Order status updated.');
    }
  }

  async function onOrderSubmit(event) {
    event.preventDefault();
    if (state.savingForms.orderForm) return;

    var id = document.getElementById('orderId').value;
    if (!id) {
      setDashboardStatus('Select an order before saving.', 'error');
      return;
    }

    await updateOrder(id, {
      status: document.getElementById('orderStatus').value,
      fulfillment_status: document.getElementById('orderFulfillmentStatus').value,
      admin_notes: document.getElementById('orderAdminNotes').value.trim()
    }, 'Order saved.');
    setView('orders', { replace: true, order: id });
  }

  async function updateOrder(id, payload, successMessage) {
    try {
      setFormBusy(els.orderForm, true);
      setDashboardStatus('Updating order...', 'neutral');
      var result = await state.supabase.from('site_orders').update(payload).eq('id', id).select().single();
      if (result.error) {
        throw result.error;
      }

      await loadOrders();
      await loadShippingJobs();
      renderStats();
      renderOrdersTable();
      fillOrderForm(findOrder(id) || result.data, true);
      setDashboardStatus(successMessage || 'Order updated.', 'success');
    } catch (error) {
      setDashboardStatus('Order update failed: ' + getErrorMessage(error), 'error');
      renderOrdersTable();
    } finally {
      setFormBusy(els.orderForm, false);
    }
  }

  function fillOrderForm(order, preserveShippingEntries) {
    renderShippingForm(order, preserveShippingEntries);
    document.getElementById('orderPaymentStatus').disabled = true;
    var copyButton = document.getElementById('copyShippingButton');
    if (copyButton) copyButton.disabled = !order;
    var controls = [
      document.getElementById('orderStatus'),
      document.getElementById('orderFulfillmentStatus'),
      document.getElementById('orderAdminNotes')
    ];
    var saveButton = els.orderForm ? els.orderForm.querySelector('button[type="submit"]') : null;

    if (!order) {
      document.getElementById('orderId').value = '';
      els.orderFormTitle.textContent = 'Select an order';
      els.orderDetailSummary.innerHTML = state.ordersUnavailable
        ? '<p class="empty-state">Run the updated Supabase SQL before managing customer orders.</p>'
        : '<p class="empty-state">Choose an order to view customer, delivery, and line item details.</p>';
      els.orderItemsList.innerHTML = '';
      controls.forEach(function (control) {
        if (control) control.disabled = true;
      });
      if (saveButton) saveButton.disabled = true;
      renderOrdersTable();
      return;
    }

    document.getElementById('orderId').value = order.id;
    els.orderFormTitle.textContent = orderNumber(order);
    document.getElementById('orderStatus').value = order.status || 'new';
    document.getElementById('orderPaymentStatus').value = order.payment_status || 'pending';
    document.getElementById('orderFulfillmentStatus').value = order.fulfillment_status || 'unfulfilled';
    document.getElementById('orderAdminNotes').value = order.admin_notes || '';
    controls.forEach(function (control) {
      if (control) control.disabled = false;
    });
    if (saveButton) saveButton.disabled = false;
    renderOrderSummary(order);
    renderOrderItems(order);
    renderOrdersTable();
    rememberEditor(els.orderForm);
  }

  function renderOrderSummary(order) {
    var details = [
      { label: 'Customer', value: customerName(order) },
      { label: 'Contact', value: customerContact(order) },
      { label: 'Delivery', value: orderAddress(order) },
      { label: 'Payment', value: order.payment_preference || statusLabel(order.payment_status) },
      { label: 'Environment', value: order.source === 'stripe_sandbox' ? 'Stripe sandbox - do not fulfill' : 'Storefront' },
      { label: 'Gateway', value: paymentReference(order) },
      { label: 'Subtotal', value: formatCurrency(order.subtotal) },
      { label: 'UAE delivery', value: formatCurrency(order.shipping_total) },
      { label: 'Promotion discount', value: formatCurrency(Math.max(0, Number(order.subtotal || 0) + Number(order.shipping_total || 0) - Number(order.total || 0))) },
      { label: 'Total', value: formatCurrency(order.total) },
      { label: 'Refunded', value: formatCurrency(order.refunded_total) },
      { label: 'Refund pending', value: formatCurrency(order.refund_pending_total) },
      { label: 'Refund review', value: order.refund_attention_required ? 'Action required in Stripe' : 'None' },
      { label: 'Customer notes', value: order.customer_notes || 'None' },
      { label: 'Placed', value: formatDateTime(order.created_at) }
    ];

    els.orderDetailSummary.innerHTML = '';
    details.forEach(function (detail) {
      var item = document.createElement('div');
      var label = document.createElement('span');
      var value = document.createElement('strong');
      label.textContent = detail.label;
      value.textContent = detail.value || 'Not provided';
      item.appendChild(label);
      item.appendChild(value);
      els.orderDetailSummary.appendChild(item);
    });
  }

  function renderOrderItems(order) {
    var items = getOrderItems(order);
    els.orderItemsList.innerHTML = '';

    if (!items.length) {
      var empty = document.createElement('p');
      empty.className = 'empty-state';
      empty.textContent = 'No line items saved with this order.';
      els.orderItemsList.appendChild(empty);
      return;
    }

    items.forEach(function (item) {
      var row = document.createElement('div');
      var image = document.createElement('img');
      var copy = document.createElement('div');
      var title = document.createElement('strong');
      var meta = document.createElement('span');
      var total = document.createElement('b');

      row.className = 'order-item';
      image.src = item.image || '../assets/pureform-body-brush.webp';
      image.alt = '';
      image.loading = 'lazy';
      title.textContent = item.name || 'RinseForm item';
      meta.textContent = (item.meta || '') + ' / Qty ' + Number(item.quantity || 1);
      total.textContent = formatCurrency(item.line_total || Number(item.price || 0) * Number(item.quantity || 1));

      copy.appendChild(title);
      copy.appendChild(meta);
      row.appendChild(image);
      row.appendChild(copy);
      row.appendChild(total);
      els.orderItemsList.appendChild(row);
    });
  }

  function renderListingsTable() {
    if (!els.listingsTableBody) {
      return;
    }

    els.listingsTableBody.innerHTML = '';

    if (!state.listings.length) {
      setResultCount(els.listingResults, 0, 0, 'products');
      appendEmptyRow(els.listingsTableBody, 6, 'No listings yet. Add the first product or service.');
      return;
    }

    var listings = filterListingRecords(state.listings, inputValue(els.listingSearch), inputValue(els.listingVisibilityFilter), inputValue(els.listingSort));
    setResultCount(els.listingResults, listings.length, state.listings.length, 'products');
    if (!listings.length) { appendEmptyRow(els.listingsTableBody, 6, 'No products match these filters.'); return; }
    listings.forEach(function (listing) {
      var row = document.createElement('tr');
      row.dataset.id = listing.id;

      var listingCell = document.createElement('td');
      var listingWrap = document.createElement('div');
      listingWrap.className = 'listing-cell';

      var thumb = document.createElement('img');
      thumb.className = 'listing-thumb';
      thumb.alt = '';
      thumb.loading = 'lazy';
      thumb.src = photoPreviewUrl(firstPhoto(listing) || '../assets/pureform-body-brush.webp');

      var copy = document.createElement('div');
      var title = document.createElement('span');
      title.className = 'listing-title';
      title.textContent = listing.name;
      var meta = document.createElement('span');
      meta.className = 'listing-meta';
      meta.textContent = listing.slug;
      copy.appendChild(title);
      copy.appendChild(meta);

      listingWrap.appendChild(thumb);
      listingWrap.appendChild(copy);
      listingCell.appendChild(listingWrap);

      var priceCell = document.createElement('td');
      var priceStack = document.createElement('div');
      priceStack.className = 'price-stack';
      var basePrice = document.createElement('strong');
      basePrice.textContent = formatCurrency(discountedPrice(listing));
      priceStack.appendChild(basePrice);

      if (isDiscountActive(listing)) {
        var oldPrice = document.createElement('span');
        oldPrice.textContent = formatCurrency(Number(listing.price || 0)) + ' before discount';
        priceStack.appendChild(oldPrice);
      } else {
        var noDiscount = document.createElement('span');
        noDiscount.textContent = 'No active discount';
        priceStack.appendChild(noDiscount);
      }

      priceCell.appendChild(priceStack);

      var discountCell = document.createElement('td');
      var discountInput = document.createElement('input');
      discountInput.className = 'quick-input';
      discountInput.type = 'number';
      discountInput.min = '0';
      discountInput.max = '100';
      discountInput.step = '0.01';
      discountInput.value = normalizeNumber(listing.discount);
      discountInput.dataset.action = 'quick-discount';
      discountInput.setAttribute('aria-label', 'Discount percent for ' + listing.name);
      discountCell.appendChild(discountInput);

      var stockCell = document.createElement('td');
      var stockInput = document.createElement('input');
      stockInput.className = 'quick-input';
      stockInput.type = 'number';
      stockInput.min = '0';
      stockInput.step = '1';
      stockInput.value = String(Number(listing.inventory_quantity || 0));
      stockInput.dataset.action = 'quick-stock';
      stockInput.setAttribute('aria-label', 'Inventory quantity for ' + listing.name);
      stockCell.appendChild(stockInput);

      var visibleCell = document.createElement('td');
      var toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'toggle-button' + (listing.visible ? ' is-on' : '');
      toggle.dataset.action = 'toggle-visible';
      toggle.textContent = listing.visible ? 'Shown' : 'Hidden';
      toggle.setAttribute('aria-pressed', listing.visible ? 'true' : 'false');
      toggle.setAttribute('aria-label', 'Toggle visibility for ' + listing.name);
      visibleCell.appendChild(toggle);

      var actionsCell = document.createElement('td');
      var actionRow = document.createElement('div');
      actionRow.className = 'action-row';
      actionRow.appendChild(actionButton('Edit', 'edit-listing'));
      actionRow.appendChild(actionButton('Delete', 'delete-listing', 'danger'));
      actionsCell.appendChild(actionRow);

      row.appendChild(listingCell);
      row.appendChild(priceCell);
      row.appendChild(discountCell);
      row.appendChild(stockCell);
      row.appendChild(visibleCell);
      row.appendChild(actionsCell);
      labelRecordCells(row, ['Listing', 'Price', 'Discount', 'Stock', 'Visible', 'Actions']);
      els.listingsTableBody.appendChild(row);
    });
  }

  function renderContentTable() {
    if (!els.contentTableBody) {
      return;
    }

    els.contentTableBody.innerHTML = '';

    if (!state.contentBlocks.length) {
      setResultCount(els.contentResults, 0, 0, 'content blocks');
      appendEmptyRow(els.contentTableBody, 5, 'No content blocks yet.');
      return;
    }

    var blocks = state.contentBlocks.filter(function (block) { return matchesSearch([block.key, block.label, block.block_type], inputValue(els.contentSearch)); });
    setResultCount(els.contentResults, blocks.length, state.contentBlocks.length, 'content blocks');
    if (!blocks.length) { appendEmptyRow(els.contentTableBody, 5, 'No content matches this search.'); return; }
    blocks.forEach(function (block) {
      var row = document.createElement('tr');
      row.dataset.id = block.id;

      row.appendChild(textCell(block.key));
      row.appendChild(textCell(block.label));
      row.appendChild(textCell(block.block_type.replace('_', ' ')));
      row.appendChild(textCell(formatDate(block.updated_at)));

      var actionsCell = document.createElement('td');
      var actionRow = document.createElement('div');
      actionRow.className = 'action-row';
      actionRow.appendChild(actionButton('Edit', 'edit-content'));
      actionRow.appendChild(actionButton('Delete', 'delete-content', 'danger'));
      actionsCell.appendChild(actionRow);
      row.appendChild(actionsCell);

      labelRecordCells(row, ['Key', 'Label', 'Type', 'Updated', 'Actions']);
      els.contentTableBody.appendChild(row);
    });
  }

  function actionButton(label, action, variant) {
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'text-button' + (variant ? ' ' + variant : '');
    button.dataset.action = action;
    button.textContent = label;
    return button;
  }

  function labelRecordCells(row, labels) {
    Array.prototype.forEach.call(row.children, function (cell, index) { cell.dataset.label = labels[index]; });
  }

  function focusEditor(title) {
    if (!title) return;
    var panel = title.closest ? title.closest('.editor-card') : null;
    if (panel) panel.hidden = false;
    title.focus({ preventScroll: true });
    title.scrollIntoView({ block: 'start', behavior: 'auto' });
  }

  function textCell(value) {
    var cell = document.createElement('td');
    cell.textContent = value || '';
    return cell;
  }

  function appendEmptyRow(tbody, colSpan, text) {
    var row = document.createElement('tr');
    var cell = document.createElement('td');
    cell.colSpan = colSpan;
    cell.textContent = text;
    row.appendChild(cell);
    tbody.appendChild(row);
  }

  async function onListingsTableClick(event) {
    var button = event.target.closest('button[data-action]');
    if (!button) {
      return;
    }

    var listing = findListing(button.closest('tr').dataset.id);
    if (!listing) {
      return;
    }
    if (!mayLeaveEditor()) return;

    if (button.dataset.action === 'edit-listing') {
      fillListingForm(listing);
      setView('listings', { push: true, listing: listing.id });
      focusEditor(els.listingFormTitle);
      return;
    }

    if (button.dataset.action === 'toggle-visible') {
      await updateListing(listing.id, { visible: !listing.visible }, 'Visibility updated.');
      return;
    }

    if (button.dataset.action === 'delete-listing') {
      fillListingForm(listing);
      await onDeleteListing();
    }
  }

  async function onListingsTableChange(event) {
    var input = event.target;
    if (!input.dataset.action) {
      return;
    }

    var listing = findListing(input.closest('tr').dataset.id);
    if (!listing) {
      return;
    }
    if (!mayLeaveEditor()) { renderListingsTable(); return; }

    if (input.dataset.action === 'quick-stock') {
      await updateListing(listing.id, {
        inventory_quantity: Math.max(0, parseInteger(input.value))
      }, 'Inventory updated.');
    }

    if (input.dataset.action === 'quick-discount') {
      await updateListing(listing.id, {
        discount: clamp(parseDecimal(input.value), 0, 100)
      }, 'Discount updated.');
    }
  }

  async function onListingSubmit(event) {
    event.preventDefault();
    if (state.savingForms.listingForm) return;
    if (state.photoUploadPending) {
      setPhotoStatus('Wait for the photo upload to finish before saving.', 'neutral');
      return;
    }

    try {
      var payload = collectListingPayload();
      var id = document.getElementById('listingId').value;
      setFormBusy(els.listingForm, true);
      setDashboardStatus('Saving listing...', 'neutral');
      var query = id
        ? state.supabase.from('site_listings').update(payload).eq('id', id)
        : state.supabase.from('site_listings').insert(payload);
      if (id && state.listingEditVersion) query = query.eq('updated_at', state.listingEditVersion);
      var result = await query.select().single();

      if (result.error) {
        if (result.error.code === 'PGRST116') throw new Error('This listing changed or is no longer available. Refresh before saving. Your edits have been kept.');
        throw result.error;
      }

      await loadListings();
      renderDashboard();
      fillListingForm(result.data);
      setView('listings', { replace: true, listing: result.data.id });
      setDashboardStatus('Listing saved.', 'success');
    } catch (error) {
      setDashboardStatus('Listing save failed: ' + getErrorMessage(error), 'error');
    } finally {
      setFormBusy(els.listingForm, false);
    }
  }

  async function onDeleteListing() {
    var id = document.getElementById('listingId').value;
    if (!id) {
      return;
    }

    var listing = findListing(id);
    if (!listing || !window.confirm('Delete "' + listing.name + '"? This cannot be undone.')) {
      return;
    }

    try {
      setDashboardStatus('Deleting listing...', 'neutral');
      var result = await state.supabase.from('site_listings').delete().eq('id', id);
      if (result.error) {
        throw result.error;
      }

      await loadListings();
      renderDashboard();
      fillListingForm();
      setView('listings', { replace: true });
      setDashboardStatus('Listing deleted.', 'success');
    } catch (error) {
      setDashboardStatus('Listing delete failed: ' + getErrorMessage(error), 'error');
    }
  }

  async function updateListing(id, payload, successMessage) {
    try {
      setDashboardStatus('Updating listing...', 'neutral');
      var result = await state.supabase.from('site_listings').update(payload).eq('id', id);
      if (result.error) {
        throw result.error;
      }

      await loadListings();
      renderDashboard();
      setDashboardStatus(successMessage || 'Listing updated.', 'success');
    } catch (error) {
      setDashboardStatus('Listing update failed: ' + getErrorMessage(error), 'error');
      renderListingsTable();
    }
  }

  function fillListingForm(listing) {
    state.photoFormVersion += 1;
    setPhotoStatus('', 'neutral');
    var isExisting = Boolean(listing);
    state.listingEditVersion = isExisting ? listing.updated_at || null : null;
    document.getElementById('listingId').value = isExisting ? listing.id : '';
    document.getElementById('listingName').value = isExisting ? listing.name : '';
    document.getElementById('listingSlug').value = isExisting ? listing.slug : '';
    document.getElementById('listingDescription').value = isExisting ? listing.description : '';
    document.getElementById('listingPrice').value = isExisting ? normalizeNumber(listing.price) : '87.78';
    document.getElementById('listingDiscount').value = isExisting ? normalizeNumber(listing.discount) : '0';
    document.getElementById('listingDiscountMode').value = isExisting ? listing.discount_mode || 'ongoing' : 'ongoing';
    document.getElementById('listingDiscountStartsAt').value = isExisting ? toDateTimeLocal(listing.discount_starts_at) : '';
    document.getElementById('listingDiscountEndsAt').value = isExisting ? toDateTimeLocal(listing.discount_ends_at) : '';
    document.getElementById('listingInventory').value = isExisting ? String(Number(listing.inventory_quantity || 0)) : '0';
    document.getElementById('listingStatus').value = isExisting ? listing.inventory_status : 'in_stock';
    document.getElementById('listingInventoryNote').value = isExisting ? listing.inventory_note || '' : '';
    document.getElementById('listingVisible').checked = isExisting ? Boolean(listing.visible) : true;
    document.getElementById('listingSortOrder').value = isExisting ? String(Number(listing.sort_order || 0)) : String(nextSortOrder());
    document.getElementById('listingPhotos').value = isExisting ? (listing.photo_urls || []).join('\n') : '';
    els.listingFormTitle.textContent = isExisting ? 'Edit listing' : 'New listing';
    els.deleteListingButton.hidden = !isExisting;
    renderPhotoPreviewFromForm();
    renderPricePreview();
    syncDiscountFields();
    rememberEditor(els.listingForm);
  }

  function collectListingPayload() {
    var price = Math.max(0, parseDecimal(document.getElementById('listingPrice').value));
    var discount = clamp(parseDecimal(document.getElementById('listingDiscount').value), 0, 100);

    return {
      name: document.getElementById('listingName').value.trim(),
      slug: document.getElementById('listingSlug').value.trim(),
      description: document.getElementById('listingDescription').value.trim(),
      price: price,
      discount: discount,
      discount_mode: document.getElementById('listingDiscountMode').value,
      discount_starts_at: document.getElementById('listingDiscountMode').value === 'ongoing' ? null : fromDateTimeLocal(document.getElementById('listingDiscountStartsAt').value),
      discount_ends_at: document.getElementById('listingDiscountMode').value === 'ongoing'
        ? null
        : fromDateTimeLocal(document.getElementById('listingDiscountEndsAt').value),
      inventory_quantity: Math.max(0, parseInteger(document.getElementById('listingInventory').value)),
      inventory_status: document.getElementById('listingStatus').value,
      inventory_note: document.getElementById('listingInventoryNote').value.trim(),
      visible: document.getElementById('listingVisible').checked,
      sort_order: parseInteger(document.getElementById('listingSortOrder').value),
      photo_urls: getPhotoUrlsFromForm()
    };
  }

  function maybeFillSlug() {
    var id = document.getElementById('listingId').value;
    var slugInput = document.getElementById('listingSlug');
    if (id || slugInput.value.trim()) {
      return;
    }

    slugInput.value = officialSlugForName(document.getElementById('listingName').value) || slugify(document.getElementById('listingName').value);
  }

  function renderPhotoPreviewFromForm() {
    var photosInput = document.getElementById('listingPhotos');
    if (!photosInput || !els.listingPhotoPreview) {
      return;
    }

    var urls = parsePhotoUrls(photosInput.value);
    els.listingPhotoPreview.innerHTML = '';

    (urls.length ? urls : ['']).forEach(function (url) {
      addPhotoUrlField(url);
    });

    syncPhotoUrlsFromFields();
  }

  function addPhotoUrlField(url) {
    if (!els.listingPhotoPreview) {
      return null;
    }

    var row = document.createElement('div');
    row.className = 'photo-url-row';

    var preview = document.createElement('div');
    preview.className = 'photo-url-thumb';

    var img = document.createElement('img');
    img.alt = '';
    // Hidden lazy images cannot enter the viewport to trigger their own load.
    img.loading = 'eager';
    img.decoding = 'async';
    img.setAttribute('fetchpriority', 'low');

    var placeholder = document.createElement('span');
    placeholder.textContent = 'Preview';

    preview.appendChild(img);
    preview.appendChild(placeholder);

    var input = document.createElement('input');
    input.type = 'text';
    input.inputMode = 'url';
    input.spellcheck = false;
    input.placeholder = 'https://res.cloudinary.com/...';
    input.value = url || '';
    input.dataset.photoUrlInput = 'true';

    var removeButton = document.createElement('button');
    removeButton.type = 'button';
    removeButton.className = 'photo-remove-button';
    removeButton.dataset.action = 'remove-photo-url';
    removeButton.textContent = '\u00d7';

    var position = document.createElement('span');
    position.className = 'photo-position';
    var controls = document.createElement('div');
    controls.className = 'photo-row-actions';
    ['up', 'down'].forEach(function (direction) {
      var move = document.createElement('button');
      move.type = 'button';
      move.className = 'photo-move-button';
      move.dataset.action = 'move-photo-' + direction;
      move.textContent = direction === 'up' ? '\u2191' : '\u2193';
      controls.appendChild(move);
    });
    controls.appendChild(removeButton);
    var choose = document.createElement('button');
    choose.type = 'button';
    choose.className = 'btn btn-secondary photo-choose-button';
    choose.textContent = 'Choose existing photo';
    choose.addEventListener('click', function () {
      openPhotoPicker({ type: 'listing-replace', input: input, trigger: choose });
    });

    row.appendChild(preview);
    row.appendChild(position);
    row.appendChild(input);
    row.appendChild(controls);
    row.appendChild(choose);
    els.listingPhotoPreview.appendChild(row);

    updatePhotoRowPreview(row);
    refreshPhotoRowIndexes();

    return input;
  }

  function onPhotoUrlListInput(event) {
    var input = event.target.closest('[data-photo-url-input]');
    if (!input) {
      return;
    }

    updatePhotoRowPreview(input.closest('.photo-url-row'));
    syncPhotoUrlsFromFields();
  }

  function onPhotoUrlListClick(event) {
    var button = event.target.closest('button[data-action]');
    if (!button) {
      return;
    }

    var row = button.closest('.photo-url-row');
    if (!row) return;
    if (button.dataset.action === 'move-photo-up' && row.previousElementSibling) {
      row.parentNode.insertBefore(row, row.previousElementSibling);
    } else if (button.dataset.action === 'move-photo-down' && row.nextElementSibling) {
      row.parentNode.insertBefore(row.nextElementSibling, row);
    } else if (button.dataset.action === 'remove-photo-url') {
      var focusRow = row.nextElementSibling || row.previousElementSibling;
      row.remove();
      if (focusRow) focusRow.querySelector('[data-photo-url-input]').focus();
    } else {
      return;
    }

    if (els.listingPhotoPreview && !els.listingPhotoPreview.querySelector('.photo-url-row')) {
      addPhotoUrlField('');
    }

    refreshPhotoRowIndexes();
    syncPhotoUrlsFromFields();
    if (button.isConnected) {
      var focusTarget = button.disabled ? row.querySelector('[data-photo-url-input]') : button;
      focusTarget.focus({ preventScroll: true });
    }
    setPhotoStatus('Photo order changed. Save listing to publish.', 'neutral');
  }

  function updatePhotoRowPreview(row) {
    if (!row) {
      return;
    }

    var input = row.querySelector('[data-photo-url-input]');
    var preview = row.querySelector('.photo-url-thumb');
    var img = preview ? preview.querySelector('img') : null;
    var placeholder = preview ? preview.querySelector('span') : null;
    var url = input ? input.value.trim() : '';

    if (!preview || !img || !placeholder) {
      return;
    }

    preview.classList.remove('has-image');
    img.hidden = true;
    img.removeAttribute('src');
    placeholder.hidden = false;
    placeholder.textContent = url ? 'Loading' : 'Preview';

    if (!url) {
      return;
    }

    img.onload = function () {
      preview.classList.add('has-image');
      img.hidden = false;
      placeholder.hidden = true;
    };

    img.onerror = function () {
      preview.classList.remove('has-image');
      img.hidden = true;
      placeholder.hidden = false;
      placeholder.textContent = 'No preview';
    };

    img.src = photoPreviewUrl(url);
  }

  function photoPreviewUrl(value) {
    try {
      var url = new URL(value);
      if (url.protocol === 'https:' && url.hostname === 'res.cloudinary.com' && !url.search && !url.hash && !url.username && !url.password) {
        url.pathname = url.pathname.replace(/^(\/[^/]+\/image\/upload\/)(v\d+\/)/, '$1f_auto,q_auto,c_limit,w_160/$2');
        return url.href;
      }
    } catch (_error) { /* Existing URL validation runs before saving. */ }
    return value;
  }

  function resolvePhotoLink(value) {
    if (typeof value !== 'string' || !value.trim()) return null;
    value = value.trim();
    if (/^\/?assets\/[a-z0-9_./-]+$/i.test(value) && value.indexOf('..') === -1) {
      return new URL(value, new URL('../', window.location.href));
    }
    try {
      var url = new URL(value);
      if (url.protocol === 'https:' && !url.username && !url.password) return url;
    } catch (_error) { /* Ignore malformed links. */ }
    return null;
  }

  function getPhotoLibraryGroups(listings, archive, query) {
    var listedUrls = new Set();
    var groups = listings.map(function (listing) {
      return {
        name: listing.name,
        archived: false,
        photos: (Array.isArray(listing.photo_urls) ? listing.photo_urls : []).map(function (value, index) {
          var url = resolvePhotoLink(value);
          if (!url) return null;
          listedUrls.add(url.href);
          return { url: url.href, label: index === 0 ? 'Main photo' : 'Photo ' + (index + 1) };
        }).filter(Boolean)
      };
    });
    archive.forEach(function (group) {
      groups.push({
        name: group.name,
        archived: true,
        photos: group.photos.map(function (value) {
          var url = resolvePhotoLink(value);
          if (!url || listedUrls.has(url.href)) return null;
          return { url: url.href, label: url.pathname.split('/').pop() };
        }).filter(Boolean)
      });
    });
    return groups.map(function (group) {
      return Object.assign({}, group, {
        photos: group.photos.filter(function (photo) {
          return (group.name + ' ' + photo.label + ' ' + photo.url).toLowerCase().includes(query);
        })
      });
    }).filter(function (group) { return group.photos.length; });
  }

  function renderPhotoLibrary() {
    if (!els.photoLibrary || !state.profile) return;
    if (state.listingsPhotoLoad === 'loading') {
      els.photoResults.textContent = 'Loading listing photos…';
      return;
    }
    var query = inputValue(els.photoSearch);
    var groups = getPhotoLibraryGroups(state.listings, window.PUREFORM_PHOTO_ARCHIVE || [], query);
    var count = groups.reduce(function (total, group) { return total + group.photos.length; }, 0);
    var message = count === 1 ? '1 photo' : count + ' photos';
    if (!count && query) message = 'No photos match your search.';
    if (state.listingsPhotoLoad === 'error') message += ' Listing photos could not be refreshed. Try Refresh.';
    els.photoResults.textContent = message;
    els.photoLibrary.replaceChildren();

    groups.forEach(function (group) {
      var section = document.createElement('section');
      section.className = 'photo-library-group';
      var heading = document.createElement('h3');
      heading.textContent = group.name;
      if (group.archived) {
        var source = document.createElement('p');
        source.className = 'eyebrow';
        source.textContent = 'Saved Cloudinary links';
        section.appendChild(source);
      }
      var list = document.createElement('ul');
      list.className = 'photo-library-list';
      group.photos.forEach(function (photo) {
        var row = document.createElement('li');
        var preview = document.createElement('div');
        preview.className = 'photo-library-preview';
        var img = document.createElement('img');
        img.alt = '';
        img.loading = 'lazy';
        img.decoding = 'async';
        img.referrerPolicy = 'no-referrer';
        img.addEventListener('error', function () { preview.textContent = 'No preview'; }, { once: true });
        img.src = photoPreviewUrl(photo.url);
        preview.appendChild(img);
        var details = document.createElement('div');
        var label = document.createElement('strong');
        label.textContent = photo.label;
        var link = document.createElement('a');
        link.href = photo.url;
        link.textContent = photo.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        details.append(label, link);
        var copy = document.createElement('button');
        copy.type = 'button';
        copy.className = 'btn btn-secondary';
        copy.textContent = 'Copy link';
        var description = group.name + ', ' + photo.label;
        copy.setAttribute('aria-label', 'Copy link for ' + description);
        var status = document.createElement('span');
        status.setAttribute('role', 'status');
        status.className = 'visually-hidden';
        copy.addEventListener('click', async function () {
          try {
            await navigator.clipboard.writeText(photo.url);
            copy.textContent = 'Copied';
            copy.setAttribute('aria-label', 'Copied link for ' + description);
            status.textContent = 'Link copied.';
          } catch (_error) {
            var selection = window.getSelection();
            if (selection) {
              var range = document.createRange();
              range.selectNodeContents(link);
              selection.removeAllRanges();
              selection.addRange(range);
            }
            copy.textContent = 'Try copy again';
            copy.setAttribute('aria-label', 'Try copy again for ' + description);
            status.textContent = 'Copy was unavailable. Copy the selected link manually or use the link menu.';
          }
        });
        row.append(preview, details, copy, status);
        list.appendChild(row);
      });
      section.append(heading, list);
      els.photoLibrary.appendChild(section);
    });
  }

  function photoPickerArchive() {
    var groups = (window.PUREFORM_PHOTO_ARCHIVE || []).slice();
    var slots = window.PUREFORM_SITE_IMAGES || [];
    groups.push({ name: 'Website images', photos: Array.from(new Set(slots.map(function (slot) { return slot.src; }))) });
    groups.push({ name: 'Saved website images', photos: state.contentBlocks.filter(function (block) {
      return block.key.startsWith('image.') && resolvePhotoLink(block.value);
    }).map(function (block) { return block.value; }) });
    var design = state.contentBlocks.find(function (block) { return block.key === 'website.design.v1'; });
    if (design && window.RinseFormDesignModel) {
      try {
        var savedDesign = window.RinseFormDesignModel.normalize(design.value);
        groups.push({ name: 'Website editor photos', photos: savedDesign.rules.flatMap(function (rule) { return Object.values(rule.content).map(function (content) { return content.src; }).filter(Boolean); }) });
      } catch (_) { /* The regular photo library remains available. */ }
    }
    return groups;
  }

  function openPhotoPicker(target) {
    if (!els.photoPicker || !state.profile || state.photoUploadPending || Object.values(state.savingForms).some(Boolean)) return;
    if (target.type === 'listing-add' && parsePhotoUrls(document.getElementById('listingPhotos').value).length >= MAX_PHOTOS) {
      setPhotoStatus('A listing can have up to ' + MAX_PHOTOS + ' photos.', 'error');
      return;
    }
    photoPickerTarget = target;
    els.photoPickerSearch.value = '';
    renderPhotoPicker();
    els.photoPicker.showModal();
  }

  function renderPhotoPicker() {
    if (!els.photoPickerGrid || !state.profile) return;
    var groups = getPhotoLibraryGroups(state.listings, photoPickerArchive(), inputValue(els.photoPickerSearch));
    var seen = new Set();
    els.photoPickerGrid.replaceChildren();
    groups.forEach(function (group) {
      group.photos.forEach(function (photo) {
        var identity = photo.url.replace(/(\/image\/upload\/).*?(v\d+\/)/, '$1$2');
        if (seen.has(identity)) return;
        seen.add(identity);
        var button = document.createElement('button');
        button.type = 'button';
        button.className = 'photo-picker-item';
        var image = document.createElement('img');
        image.src = photoPreviewUrl(photo.url);
        image.alt = '';
        image.width = 144;
        image.height = 144;
        image.loading = 'lazy';
        image.addEventListener('error', function () { image.hidden = true; }, { once: true });
        var label = document.createElement('span');
        label.textContent = group.name + ' · ' + photo.label;
        button.append(image, label);
        button.addEventListener('click', function () { selectExistingPhoto(photo.url); });
        els.photoPickerGrid.appendChild(button);
      });
    });
    els.photoPickerResults.textContent = seen.size ? seen.size + ' photos' : 'No photos match your search.';
  }

  function selectExistingPhoto(url) {
    var target = photoPickerTarget;
    if (!target || !state.profile) return;
    // Keep local asset references portable between localhost and the deployed store.
    var parsed = new URL(url);
    var base = new URL('../', window.location.href);
    var value = parsed.origin === base.origin && parsed.pathname.startsWith(base.pathname + 'assets/')
      ? parsed.pathname.slice(base.pathname.length) : url;
    els.photoPicker.close();

    if (target.type === 'website-editor') {
      target.onSelect(value);
      return;
    }

    if (target.type === 'site') {
      var key = 'image.' + target.slot.id;
      var block = state.contentBlocks.find(function (item) { return item.key === key; });
      setView('content', { push: true, block: block && block.id, action: block ? '' : 'new' });
      fillContentForm(block);
      setEditorVisible('content', true);
      document.getElementById('contentKey').value = key;
      document.getElementById('contentLabel').value = target.slot.label;
      document.getElementById('contentType').value = 'url';
      document.getElementById('contentValue').value = value;
      updateContentPhotoPreview();
      updateEditorSaveState(els.contentForm);
      focusEditor(els.contentFormTitle);
      setDashboardStatus('Image selected. Save content to publish the change.', 'neutral');
      return;
    }
    if (target.type === 'listing-slot') {
      var listing = findListing(target.listingId);
      if (!listing) {
        setDashboardStatus('This listing is no longer available. Refresh and try again.', 'error');
        return;
      }
      fillListingForm(listing);
      setView('listings', { push: true, listing: listing.id });
      setEditorVisible('listing', true);
      var fields = els.listingPhotoPreview.querySelectorAll('[data-photo-url-input]');
      var field = fields[target.index] || addPhotoUrlField(value);
      field.value = value;
      updatePhotoRowPreview(field.closest('.photo-url-row'));
      syncPhotoUrlsFromFields();
      setPhotoStatus('Photo selected. Save listing to publish the change.', 'neutral');
      setDashboardStatus('Photo selected. Save listing to publish the change.', 'neutral');
      field.focus();
      return;
    }
    if (target.type === 'content') {
      document.getElementById('contentValue').value = value;
      updateContentPhotoPreview();
      updateEditorSaveState(els.contentForm);
      return;
    }
    var input = target.type === 'listing-replace' ? target.input : addPhotoUrlField(value);
    if (!input || !input.isConnected) return;
    input.value = value;
    updatePhotoRowPreview(input.closest('.photo-url-row'));
    syncPhotoUrlsFromFields();
    setPhotoStatus('Photo selected. Save listing to publish the change.', 'neutral');
  }

  function updateContentPhotoPreview() {
    if (!els.chooseContentPhotoButton || !els.contentPhotoPreview) return;
    var isUrl = document.getElementById('contentType').value === 'url';
    var value = document.getElementById('contentValue').value;
    var url = isUrl && resolvePhotoLink(value);
    els.chooseContentPhotoButton.hidden = !isUrl;
    els.contentPhotoPreview.hidden = !url;
    els.contentPhotoPreview.onerror = function () { els.contentPhotoPreview.hidden = true; };
    if (url) els.contentPhotoPreview.src = photoPreviewUrl(url.href);
    else els.contentPhotoPreview.removeAttribute('src');
  }

  // Every replaceable website photo: product galleries first, then fixed page positions.
  function getWebsiteImageGroups(listings, slots, blocks) {
    var groups = listings.filter(function (listing) { return listing.visible !== false; }).map(function (listing) {
      var photos = parsePhotoUrls((Array.isArray(listing.photo_urls) ? listing.photo_urls : []).join('\n'));
      var items = photos.map(function (value, index) {
        return {
          label: index === 0 ? 'Main photo (gallery, shop cards, cart and checkout)' : 'Gallery photo ' + (index + 1),
          name: listing.name + ' ' + (index === 0 ? 'main photo' : 'gallery photo ' + (index + 1)),
          value: value,
          target: { type: 'listing-slot', listingId: listing.id, index: index }
        };
      });
      if (photos.length < MAX_PHOTOS) {
        items.push({ label: 'Add another gallery photo', name: 'gallery photo to ' + listing.name, value: '', add: true, target: { type: 'listing-slot', listingId: listing.id, index: photos.length } });
      }
      return { name: listing.name, items: items };
    });
    groups.push({
      name: 'Website pages',
      items: slots.map(function (slot) {
        var block = blocks.find(function (item) { return item.key === 'image.' + slot.id; });
        return { label: slot.label, name: slot.label, value: block && resolvePhotoLink(block.value) ? block.value : slot.src, target: { type: 'site', slot: slot } };
      })
    });
    return groups;
  }

  function renderWebsiteImages() {
    if (!els.websiteImages || !state.profile) return;
    els.websiteImages.replaceChildren();
    getWebsiteImageGroups(state.listings, window.PUREFORM_SITE_IMAGES || [], state.contentBlocks).forEach(renderWebsiteImageGroup);
  }

  function renderWebsiteImageGroup(group) {
    var section = document.createElement('section');
    section.className = 'photo-library-group';
    var heading = document.createElement('h3');
    heading.textContent = group.name;
    var list = document.createElement('ul');
    list.className = 'photo-library-list';
    group.items.forEach(function (item) {
      var url = resolvePhotoLink(item.value);
      var row = document.createElement('li');
      var preview = document.createElement('div');
      preview.className = 'photo-library-preview';
      var image = document.createElement('img');
      image.alt = '';
      image.loading = 'lazy';
      image.addEventListener('error', function () { preview.textContent = 'No preview'; }, { once: true });
      if (url) {
        image.src = photoPreviewUrl(url.href);
        preview.appendChild(image);
      } else preview.textContent = item.add ? '+' : 'No preview';
      var label = document.createElement('strong');
      label.textContent = item.label;
      var choose = document.createElement('button');
      choose.type = 'button';
      choose.className = 'btn btn-secondary';
      choose.textContent = item.add ? 'Add photo' : 'Change photo';
      choose.setAttribute('aria-label', (item.add ? 'Add ' : 'Change ') + item.name);
      choose.addEventListener('click', function () {
        openPhotoPicker(Object.assign({ trigger: choose }, item.target));
      });
      row.append(preview, label, choose);
      list.appendChild(row);
    });
    section.append(heading, list);
    els.websiteImages.appendChild(section);
  }

  function refreshPhotoRowIndexes() {
    if (!els.listingPhotoPreview) {
      return;
    }

    var rows = Array.prototype.slice.call(els.listingPhotoPreview.querySelectorAll('.photo-url-row'));
    rows.forEach(function (row, index) {
      var input = row.querySelector('[data-photo-url-input]');
      var button = row.querySelector('[data-action="remove-photo-url"]');
      var number = index + 1;
      row.querySelector('.photo-position').textContent = index === 0 ? 'Main photo' : 'Photo ' + number;
      ['up', 'down'].forEach(function (direction) {
        var move = row.querySelector('[data-action="move-photo-' + direction + '"]');
        move.disabled = direction === 'up' ? index === 0 : index === rows.length - 1;
        move.title = 'Move photo ' + number + ' ' + direction;
        move.setAttribute('aria-label', move.title);
      });

      if (input) {
        input.setAttribute('aria-label', 'Photo URL ' + number);
      }

      if (button) {
        button.setAttribute('aria-label', 'Remove photo URL ' + number);
        button.title = 'Remove photo ' + number;
      }
    });
    if (els.addListingPhotoButton) els.addListingPhotoButton.disabled = rows.length >= MAX_PHOTOS;
  }

  function getPhotoUrlsFromForm() {
    syncPhotoUrlsFromFields();
    var urls = parsePhotoUrls(document.getElementById('listingPhotos').value);
    if (urls.length > MAX_PHOTOS) throw new Error('A listing can have up to ' + MAX_PHOTOS + ' photos.');
    urls.forEach(function (value, index) {
      if (!resolvePhotoLink(value)) throw new Error('Photo ' + (index + 1) + ': use an HTTPS photo link.');
    });
    return urls;
  }

  function setPhotoStatus(message, tone) {
    if (!els.listingPhotoStatus) return;
    els.listingPhotoStatus.textContent = message;
    els.listingPhotoStatus.dataset.tone = tone;
  }

  async function prepareListingPhoto(file) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Choose JPG, PNG or WebP photos.');
    if (!file.size || file.size > MAX_PHOTO_BYTES) throw new Error('Each photo must be smaller than 8 MB.');
    var bitmap = await window.createImageBitmap(file);
    try {
      if (bitmap.width * bitmap.height > 50000000) throw new Error('Choose photos smaller than 50 megapixels.');
      var scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
      var canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      var blob = await new Promise(function (resolve) { canvas.toBlob(resolve, 'image/webp', 0.88); });
      if (!blob || blob.type !== 'image/webp') throw new Error('This browser could not prepare the photo. Try a current browser.');
      return blob;
    } finally {
      bitmap.close();
    }
  }

  async function onListingPhotoUpload() {
    var files = Array.prototype.slice.call(els.listingPhotoFiles.files || []);
    els.listingPhotoFiles.value = '';
    if (!files.length || state.photoUploadPending) return;
    var version = state.photoFormVersion;
    var uploaded = 0;
    try {
      if (!state.session || !state.profile || state.profile.role !== 'admin') throw new Error('Sign in as a store admin to upload photos.');
      var slug = document.getElementById('listingSlug').value.trim();
      if (!Object.values(OFFICIAL_SLUG_BY_COLOR).includes(slug)) throw new Error('Select Grey, Black or Pink before uploading.');
      if (getPhotoUrlsFromForm().length + files.length > MAX_PHOTOS) throw new Error('A listing can have up to ' + MAX_PHOTOS + ' photos.');
      // Validate the entire selection before any upload, then preserve its order.
      files.forEach(function (file) {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || !file.size || file.size > MAX_PHOTO_BYTES) {
          throw new Error('Choose JPG, PNG or WebP photos smaller than 8 MB each.');
        }
      });
      state.photoUploadPending = true;
      els.uploadListingPhotoButton.disabled = true;
      for (var index = 0; index < files.length; index += 1) {
        if (version !== state.photoFormVersion) break;
        setPhotoStatus('Uploading photo ' + (index + 1) + ' of ' + files.length + '...', 'neutral');
        var blob = await prepareListingPhoto(files[index]);
        if (version !== state.photoFormVersion) break;
        if (getPhotoUrlsFromForm().length >= MAX_PHOTOS) throw new Error('The gallery is full. Remove a photo before uploading more.');
        var objectPath = state.session.user.id + '/' + slug + '/' + window.crypto.randomUUID() + '.webp';
        var bucket = state.supabase.storage.from(PHOTO_BUCKET);
        var result = await bucket.upload(objectPath, blob, { contentType: 'image/webp', cacheControl: '31536000', upsert: false });
        if (result.error) throw new Error('Upload failed. Check your admin session and product-photo storage setup, then retry.');
        if (version !== state.photoFormVersion) break;
        if (getPhotoUrlsFromForm().length >= MAX_PHOTOS) throw new Error('The gallery is full. Remove a photo before uploading more.');
        var url = bucket.getPublicUrl(objectPath).data.publicUrl;
        Array.prototype.slice.call(els.listingPhotoPreview.querySelectorAll('.photo-url-row')).forEach(function (row) {
          if (!row.querySelector('input').value.trim()) row.remove();
        });
        addPhotoUrlField(url);
        syncPhotoUrlsFromFields();
        uploaded += 1;
      }
      if (version === state.photoFormVersion) setPhotoStatus(uploaded + ' photo(s) uploaded. Save listing to publish.', 'success');
    } catch (error) {
      if (version === state.photoFormVersion) setPhotoStatus((uploaded ? uploaded + ' photo(s) added. ' : '') + getErrorMessage(error), 'error');
    } finally {
      state.photoUploadPending = false;
      els.uploadListingPhotoButton.disabled = false;
    }
  }

  function syncPhotoUrlsFromFields() {
    var photosInput = document.getElementById('listingPhotos');
    if (!photosInput || !els.listingPhotoPreview) {
      return;
    }

    var urls = Array.prototype.slice.call(els.listingPhotoPreview.querySelectorAll('[data-photo-url-input]'))
      .map(function (input) { return input.value.trim(); })
      .filter(Boolean);

    photosInput.value = urls.join('\n');
    updateEditorSaveState(els.listingForm);
  }

  function renderPricePreview() {
    var preview = document.getElementById('listingPricePreview');
    var priceInput = document.getElementById('listingPrice');
    var discountInput = document.getElementById('listingDiscount');
    var modeInput = document.getElementById('listingDiscountMode');
    var startsInput = document.getElementById('listingDiscountStartsAt');
    var endsInput = document.getElementById('listingDiscountEndsAt');

    if (!preview || !priceInput || !discountInput || !modeInput) {
      return;
    }

    var listing = {
      price: Math.max(0, parseDecimal(priceInput.value)),
      discount: clamp(parseDecimal(discountInput.value), 0, 100),
      discount_mode: modeInput.value || 'ongoing',
      discount_starts_at: fromDateTimeLocal(startsInput ? startsInput.value : ''),
      discount_ends_at: fromDateTimeLocal(endsInput ? endsInput.value : '')
    };

    var active = isDiscountActive(listing);
    preview.innerHTML = '';

    var base = document.createElement('span');
    base.textContent = 'Base: ' + formatCurrency(listing.price);

    var sale = document.createElement('strong');
    sale.textContent = active
      ? 'Active price: ' + formatCurrency(discountedPrice(listing))
      : 'No active discount';

    var windowText = document.createElement('span');
    windowText.textContent = discountWindowLabel(listing);

    preview.appendChild(base);
    preview.appendChild(sale);
    preview.appendChild(windowText);
  }

  async function onContentTableClick(event) {
    var button = event.target.closest('button[data-action]');
    if (!button) {
      return;
    }

    var block = findContentBlock(button.closest('tr').dataset.id);
    if (!block) {
      return;
    }
    if (!mayLeaveEditor()) return;

    if (button.dataset.action === 'edit-content') {
      fillContentForm(block);
      setView('content', { push: true, block: block.id });
      focusEditor(els.contentFormTitle);
      return;
    }

    if (button.dataset.action === 'delete-content') {
      fillContentForm(block);
      await onDeleteContent();
    }
  }

  async function onContentSubmit(event) {
    event.preventDefault();
    if (state.savingForms.contentForm) return;

    var payload = {
      key: document.getElementById('contentKey').value.trim(),
      label: document.getElementById('contentLabel').value.trim(),
      block_type: document.getElementById('contentType').value,
      value: document.getElementById('contentValue').value
    };

    if (payload.block_type === 'json') {
      try {
        JSON.parse(payload.value || '{}');
      } catch (error) {
        setDashboardStatus('Content value is not valid JSON.', 'error');
        return;
      }
    }

    if (payload.key.startsWith('image.') && !resolvePhotoLink(payload.value)) {
      setDashboardStatus('Choose an existing photo or enter a valid HTTPS photo link.', 'error');
      return;
    }
    if (payload.key.startsWith('image.')) payload.block_type = 'url';

    var id = document.getElementById('contentId').value;

    try {
      setFormBusy(els.contentForm, true);
      setDashboardStatus('Saving content block...', 'neutral');
      var result = id
        ? await state.supabase.from('site_content_blocks').update(payload).eq('id', id).select().single()
        : await state.supabase.from('site_content_blocks').insert(payload).select().single();

      if (result.error) {
        throw result.error;
      }

      await loadContentBlocks();
      renderDashboard();
      fillContentForm(result.data);
      setView('content', { replace: true, block: result.data.id });
      setDashboardStatus('Content block saved.', 'success');
    } catch (error) {
      setDashboardStatus('Content save failed: ' + getErrorMessage(error), 'error');
    } finally {
      setFormBusy(els.contentForm, false);
    }
  }

  async function onDeleteContent() {
    var id = document.getElementById('contentId').value;
    if (!id) {
      return;
    }

    var block = findContentBlock(id);
    if (!block || !window.confirm('Delete content block "' + block.key + '"?')) {
      return;
    }

    try {
      setDashboardStatus('Deleting content block...', 'neutral');
      var result = await state.supabase.from('site_content_blocks').delete().eq('id', id);
      if (result.error) {
        throw result.error;
      }

      await loadContentBlocks();
      renderDashboard();
      fillContentForm();
      setView('content', { replace: true });
      setDashboardStatus('Content block deleted.', 'success');
    } catch (error) {
      setDashboardStatus('Content delete failed: ' + getErrorMessage(error), 'error');
    }
  }

  function fillContentForm(block) {
    var isExisting = Boolean(block);
    document.getElementById('contentId').value = isExisting ? block.id : '';
    document.getElementById('contentKey').value = isExisting ? block.key : '';
    document.getElementById('contentLabel').value = isExisting ? block.label : '';
    document.getElementById('contentType').value = isExisting ? block.block_type : 'text';
    document.getElementById('contentValue').value = isExisting ? block.value : '';
    els.contentFormTitle.textContent = isExisting ? 'Edit block' : 'New block';
    els.deleteContentButton.hidden = !isExisting;
    rememberEditor(els.contentForm);
    updateContentPhotoPreview();
  }

  function findListing(id) {
    return state.listings.find(function (item) {
      return item.id === id;
    });
  }

  function findOrder(id) {
    return state.orders.find(function (item) {
      return item.id === id;
    });
  }

  function findContentBlock(id) {
    return state.contentBlocks.find(function (item) {
      return item.id === id;
    });
  }

  function nextSortOrder() {
    return state.listings.reduce(function (max, item) {
      return Math.max(max, Number(item.sort_order || 0));
    }, 0) + 10;
  }

  function firstPhoto(listing) {
    return listing && Array.isArray(listing.photo_urls) && listing.photo_urls.length
      ? listing.photo_urls[0]
      : '';
  }

  function getOrderItems(order) {
    return order && Array.isArray(order.line_items) ? order.line_items : [];
  }

  function orderNumber(order) {
    return order && order.order_number ? order.order_number : 'Order';
  }

  function customerName(order) {
    var firstName = String(order && order.first_name ? order.first_name : '').trim();
    var lastName = String(order && order.last_name ? order.last_name : '').trim();
    var fullName = (firstName + ' ' + lastName).trim();
    return fullName || 'Guest customer';
  }

  function customerContact(order) {
    var contact = String(order && order.contact ? order.contact : '').trim();
    var phone = String(order && order.phone ? order.phone : '').trim();

    if (contact && phone) {
      return contact + ' / ' + phone;
    }

    return contact || phone || 'No contact saved';
  }

  function orderAddress(order) {
    var parts = [
      order && order.address,
      order && order.apartment,
      order && order.city,
      order && order.emirate,
      order && order.country
    ].map(function (part) {
      return String(part || '').trim();
    }).filter(Boolean);

    return parts.length ? parts.join(', ') : 'No address saved';
  }

  function paymentReference(order) {
    var provider = String(order && order.payment_provider || 'stripe').trim();
    var reference = String(order && (order.payment_reference || order.payment_session_id || order.payment_intent_id) || '').trim();
    var paidAt = order && order.paid_at ? ' / paid ' + formatDateTime(order.paid_at) : '';

    return (provider ? statusLabel(provider) : 'Stripe') + (reference ? ' / ' + reference : '') + paidAt;
  }

  function itemSummary(order) {
    var items = getOrderItems(order);
    var count = items.reduce(function (sum, item) {
      return sum + Number(item.quantity || 1);
    }, 0);

    if (!items.length) {
      return 'No items';
    }

    if (items.length === 1) {
      return count + ' x ' + (items[0].name || 'RinseForm item');
    }

    return count + ' items / ' + items.length + ' products';
  }

  function isMissingOrdersTableError(error) {
    var message = getErrorMessage(error).toLowerCase();
    var code = String(error && error.code || '').toUpperCase();

    return code === 'PGRST205'
      || (message.indexOf('site_orders') !== -1 && message.indexOf('schema cache') !== -1)
      || (message.indexOf('site_orders') !== -1 && message.indexOf('not found') !== -1)
      || message.indexOf('could not find the table') !== -1;
  }

  function parsePhotoUrls(value) {
    return String(value || '')
      .split(/\r?\n/)
      .map(function (url) { return url.trim(); })
      .filter(Boolean);
  }

  function slugify(value) {
    return String(value || '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  function officialSlugForName(value) {
    var name = String(value || '').toLowerCase();
    if (name.indexOf('pink') !== -1) return OFFICIAL_SLUG_BY_COLOR.pink;
    if (name.indexOf('black') !== -1) return OFFICIAL_SLUG_BY_COLOR.black;
    if (name.indexOf('grey') !== -1 || name.indexOf('gray') !== -1) return OFFICIAL_SLUG_BY_COLOR.grey;
    return '';
  }

  function parseDecimal(value) {
    var number = Number.parseFloat(value);
    return Number.isFinite(number) ? number : 0;
  }

  function parseInteger(value) {
    var number = Number.parseInt(value, 10);
    return Number.isFinite(number) ? number : 0;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function normalizeNumber(value) {
    var number = Number(value || 0);
    return Number.isInteger(number) ? String(number) : number.toFixed(2);
  }

  function isDiscountActive(listing) {
    var discount = Number(listing && listing.discount ? listing.discount : 0);
    if (!discount) {
      return false;
    }

    if ((listing.discount_mode || 'ongoing') === 'ongoing') {
      return true;
    }

    var now = Date.now();
    var startsAt = listing.discount_starts_at ? new Date(listing.discount_starts_at).getTime() : null;
    var endsAt = listing.discount_ends_at ? new Date(listing.discount_ends_at).getTime() : null;

    if (startsAt && now < startsAt) {
      return false;
    }

    if (endsAt && now > endsAt) {
      return false;
    }

    return true;
  }

  function discountedPrice(listing) {
    var price = Number(listing && listing.price ? listing.price : 0);
    if (!isDiscountActive(listing)) {
      return price;
    }

    var discount = clamp(Number(listing.discount || 0), 0, 100);
    return Math.max(0, price * (1 - discount / 100));
  }

  function discountWindowLabel(listing) {
    if (!Number(listing && listing.discount ? listing.discount : 0)) {
      return 'No discount configured';
    }

    if ((listing.discount_mode || 'ongoing') === 'ongoing') {
      return 'Ongoing, no end date';
    }

    var starts = listing.discount_starts_at ? formatDateTime(listing.discount_starts_at) : 'Now';
    var ends = listing.discount_ends_at ? formatDateTime(listing.discount_ends_at) : 'No end date';
    return starts + ' to ' + ends;
  }

  function toDateTimeLocal(value) {
    if (!value) {
      return '';
    }

    var date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return '';
    }

    var offset = date.getTimezoneOffset() * 60000;
    return new Date(date.getTime() - offset).toISOString().slice(0, 16);
  }

  function fromDateTimeLocal(value) {
    if (!value) {
      return null;
    }

    var date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }

  function statusLabel(value) {
    return String(value || '')
      .replace(/_/g, ' ')
      .replace(/\b\w/g, function (letter) {
        return letter.toUpperCase();
      });
  }

  function formatCurrency(value) {
    return 'AED ' + Number(value || 0).toLocaleString('en-AE', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  function formatDate(value) {
    if (!value) {
      return '';
    }

    return new Intl.DateTimeFormat('en', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    }).format(new Date(value));
  }

  function formatDateTime(value) {
    if (!value) {
      return '';
    }

    return new Intl.DateTimeFormat('en', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(value));
  }

  function setAuthStatus(message, type) {
    setStatus(els.authStatus, message, type);
  }

  function setDashboardStatus(message, type) {
    setStatus(els.dashboardStatus, message, type);
  }

  function setStatus(element, message, type) {
    if (!element) {
      return;
    }

    element.textContent = message || '';
    element.classList.toggle('is-error', type === 'error');
    element.classList.toggle('is-success', type === 'success');
  }

  function getErrorMessage(error) {
    return error && error.message ? error.message : String(error || 'Unknown error');
  }

  function isDashboardPage() {
    return state.page === 'dashboard';
  }

  function redirectToDashboard() {
    var url = new URL('dashboard.html', window.location.href);
    var route = getRouteState();
    if (route.view !== 'overview') {
      url.searchParams.set('view', route.view);
    }

    if (route.order) {
      url.searchParams.set('order', route.order);
    }

    if (route.listing) {
      url.searchParams.set('listing', route.listing);
    }

    if (route.block) {
      url.searchParams.set('block', route.block);
    }

    if (route.action) {
      url.searchParams.set('action', route.action);
    }

    window.location.href = url.href;
  }

  function redirectToLogin() {
    var url = new URL('index.html', window.location.href);
    var route = getRouteState();
    if (route.view !== 'overview') {
      url.searchParams.set('view', route.view);
    }

    if (route.order) {
      url.searchParams.set('order', route.order);
    }

    if (route.listing) {
      url.searchParams.set('listing', route.listing);
    }

    if (route.block) {
      url.searchParams.set('block', route.block);
    }

    if (route.action) {
      url.searchParams.set('action', route.action);
    }

    window.location.href = url.href;
  }
})();
