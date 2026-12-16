(function () {
  'use strict';
  // Applies photos saved in Admin > Image editor (site_content_blocks image.*).
  // On the live site functions/_middleware.js already writes them into the HTML
  // and embeds the list as #pf-image-overrides, so the first paint is correct and
  // this script only covers photos that other scripts add later. Without that
  // list (local preview, or the server could not reach the database), it fetches
  // the list itself while the server-side placeholder rule hides the slots.
  var slots = window.PUREFORM_SITE_IMAGES || [];
  var helpers = window.PUREFORM_IMAGE_URL;
  var known = new Set(slots.map(function (slot) { return slot.id; }));
  var overrides = new Map();
  var pending = new WeakMap();
  var config = window.PUREFORM_SUPABASE_CONFIG || {};
  var root = document.documentElement;

  function slotsHidden() {
    return Boolean(root && root.getAttribute && root.getAttribute('data-pf-images') === 'pending');
  }

  // Show the page's own photos again if the saved list cannot be loaded.
  function reveal() {
    if (root && root.getAttribute && root.getAttribute('data-pf-images') === 'pending') root.setAttribute('data-pf-images', 'client');
  }

  if (!slots.length || !helpers) { reveal(); return; }

  function setHeroBackground(element, key, url) {
    if (key !== 'hero-background' && key !== 'hero-background-mobile') return;
    var scene = element.closest && element.closest('.home-hero-scene');
    if (scene) scene.style.setProperty(key === 'hero-background' ? '--studio-background' : '--studio-background-mobile', 'url(' + JSON.stringify(url) + ')');
  }

  function swap(element, key, attribute, url) {
    if (element.localName === 'img') {
      element.removeAttribute('srcset');
      element.dataset.pfFallback = element.getAttribute('src') || '';
      delete element.dataset.pfFallbackApplied;
    }
    element.setAttribute(attribute, url);
    setHeroBackground(element, key, url);
  }

  function applyImage(element) {
    var key = element.dataset && element.dataset.pfImage;
    var url = key && overrides.get(key);
    var attribute = element.localName === 'source' ? 'srcset' : element.localName === 'image' ? 'href' : 'src';
    var previous = pending.get(element);
    if (!url || element.getAttribute(attribute) === url || (previous && previous.key === key && previous.url === url && !previous.applied)) return;
    // A photo that is not on screen yet (still loading, or hidden while the list loads)
    // is replaced at once, so the original is never painted. Its data-pf-fallback
    // still restores the original if the new one fails.
    if (element.localName === 'img' && (!element.complete || slotsHidden())) {
      pending.delete(element);
      swap(element, key, attribute, url);
      return;
    }
    var request = { key: key, url: url, applied: false };
    pending.set(element, request);
    // A photo already on screen is decoded first, so an unavailable replacement keeps it.
    var probe = new Image();
    probe.onload = function () {
      if (pending.get(element) !== request || !element.isConnected || element.dataset.pfImage !== key) return;
      request.applied = true;
      swap(element, key, attribute, url);
    };
    probe.onerror = function () { if (pending.get(element) === request) pending.delete(element); };
    probe.src = url;
  }

  function applyWithin(node) {
    if (node.nodeType !== 1 && node.nodeType !== 9) return;
    if (node.matches && node.matches('[data-pf-image]')) applyImage(node);
    node.querySelectorAll('[data-pf-image]').forEach(applyImage);
  }

  function start(map) {
    Object.keys(map).forEach(function (key) { if (known.has(key)) overrides.set(key, map[key]); });
    if (overrides.size) {
      applyWithin(document);
      var observer = new MutationObserver(function (records) {
        records.forEach(function (record) {
          if (record.type === 'attributes') applyImage(record.target);
          else record.addedNodes.forEach(applyWithin);
        });
      });
      // src/srcset/href are watched too: a page script that redraws a position with its
      // default photo (for example a product page refresh) gets the saved one back at once.
      observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-pf-image', 'src', 'srcset', 'href'] });
    }
    reveal();
  }

  // 1. The list the server embedded in this page: no request, no delay.
  var embedded = document.getElementById && document.getElementById('pf-image-overrides');
  if (embedded) {
    var map = null;
    try { map = JSON.parse(embedded.textContent); } catch (_error) { map = null; }
    if (map && typeof map === 'object') { start(map); return; }
  }

  // 2. No embedded list: fetch it. Never keep photos hidden for more than 3 seconds.
  if (!config.url || !config.anonKey) { reveal(); return; }
  var revealTimer = setTimeout(reveal, 3000);
  var endpoint = new URL('/rest/v1/site_content_blocks', config.url);
  endpoint.searchParams.set('select', 'key,value');
  endpoint.searchParams.set('key', 'like.image.*');
  fetch(endpoint.href, {
    headers: { apikey: config.anonKey, Authorization: 'Bearer ' + config.anonKey },
    cache: 'no-store',
    signal: AbortSignal.timeout(8000)
  }).then(function (response) {
    if (!response.ok) throw new Error('Image settings unavailable');
    return response.json();
  }).then(function (rows) {
    clearTimeout(revealTimer);
    start(helpers.overridesFromRows(rows, document.baseURI, known));
  }).catch(function () {
    // Saved image settings are optional; keep the page's original photos.
    clearTimeout(revealTimer);
    reveal();
  });
})();
