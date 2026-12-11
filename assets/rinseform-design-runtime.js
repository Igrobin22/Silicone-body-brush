(function () {
  'use strict';
  var model = window.RinseFormDesignModel;
  if (!model) return;
  var params = new URLSearchParams(location.search), file = location.pathname.split('/').pop() || 'index.html';
  if (!file.includes('.')) file += '.html';
  function currentPage() {
    var product = new URLSearchParams(location.search).get('product') || 'pureform-4pc-set-grey';
    if (['grey', 'black', 'pink'].indexOf(product) !== -1) product = 'pureform-4pc-set-' + product;
    return file === 'pureform-product-detail.html' ? file + '?product=' + product : file;
  }
  var page = currentPage();
  if (!model.pages.some(function (entry) { return entry[0] === page; })) return;
  var preview = window.parent !== window && /^[a-zA-Z0-9-]{16,80}$/.test(params.get('pf_editor') || '');
  var channel = preview ? params.get('pf_editor') : '', controlled = false, design = model.empty(), originals = new Map(), imageLoads = new Map(), imageRequests = new WeakMap();
  var style, observer, refreshFrame, bridgeRefresh, selected, outline, pick = true, paused = false;
  var cacheKey = 'rinseform.design.published.v1';
  var logoRecords = new Map(), logoMaster;
  var logoPath = new URL('assets/brand/rinseform-logo.svg', location.href);
  var protectedText = '.pf-listing-price,.pf-live-product-status,[data-pf-home-color-label],[data-float-color-name],.pdp-price,.pdp-status,#productPrice,#productQuantityTotal,#cartItemsList,#cartSubtotal,#cartShipping,#cartTotal,#cartSummaryCount,#checkoutSummaryList,.checkout-totals,#checkoutReview,#checkoutMobileTotal,#checkoutStatus,#checkoutSubmitLabel,#accountProfile';
  var blocked = 'script,style,iframe,object,embed,option,svg,path,[data-rf-editor-ui]';

  function matchesPage(rule) { return rule.page === '*' || rule.page === page; }
  function textEditable(element) { return !element.closest(protectedText) && !element.matches(blocked + ',input,textarea,select') && Array.from(element.children).every(function (child) { return child.localName === 'br'; }); }
  function remember(element) {
    var scene = element.dataset.pfImage === 'hero-background' ? element.closest('.home-hero-scene') : null;
    var logo = logoRecords.get(element);
    if (!originals.has(element)) originals.set(element, {
      text: element.textContent, src: logo ? logo.src : element.getAttribute('src'), srcset: logo ? logo.srcset : element.getAttribute('srcset'), alt: element.getAttribute('alt'), href: element.getAttribute('href'),
      scene: scene, sceneBackground: scene ? scene.style.getPropertyValue('--studio-background') : '',
      sources: element.localName === 'img' && element.parentElement.localName === 'picture' ? Array.from(element.parentElement.querySelectorAll('source')).map(function (source) { return [source, source.getAttribute('srcset')]; }) : []
    });
    return originals.get(element);
  }
  function writeAttribute(element, key, value) {
    if (value === null) { if (element.hasAttribute(key)) element.removeAttribute(key); }
    else if (element.getAttribute(key) !== value) element.setAttribute(key, value);
  }
  function photoUrl(value) { return new URL(value, new URL('./', location.href)).href; }
  function isOriginalLogo(element) {
    if (!element.matches('img.rf-brand-image')) return false;
    if (logoRecords.has(element)) return true;
    try { var url = new URL(element.getAttribute('src'), location.href); return url.origin === logoPath.origin && url.pathname === logoPath.pathname; } catch (_) { return false; }
  }
  function applyLogoColors(desired) {
    var brand = model.brandValues(design.settings), generation = design;
    var custom = brand.logoMark !== model.brandDefaults.logoMark || brand.logoWord !== model.brandDefaults.logoWord;
    logoRecords.forEach(function (_, element) { if (!element.isConnected) logoRecords.delete(element); });
    document.querySelectorAll('img.rf-brand-image').forEach(function (element) {
      if (desired.get(element)?.src || !isOriginalLogo(element)) return;
      var record = logoRecords.get(element), source = element.getAttribute('src');
      if (record && source !== record.colored && source !== record.src) { logoRecords.delete(element); return; }
      if (!custom) {
        if (record) { writeAttribute(element, 'src', record.src); writeAttribute(element, 'srcset', record.srcset); logoRecords.delete(element); }
        return;
      }
      if (!record) { record = { src: source, srcset: element.getAttribute('srcset'), colored: null }; logoRecords.set(element, record); }
      if (!logoMaster) logoMaster = fetch(logoPath.href + '?v=coastal-blue-1', { signal: AbortSignal.timeout(8000) }).then(function (response) { if (!response.ok) throw Error('Logo unavailable'); return response.text(); }).then(function (svg) { if (svg.length > 100000 || !svg.includes('<svg')) throw Error('Logo unavailable'); return svg; }).catch(function () { return ''; });
      logoMaster.then(function (svg) {
        if (!svg || generation !== design || !element.isConnected || logoRecords.get(element) !== record) return;
        var current = element.getAttribute('src');
        if (current !== record.src && current !== record.colored) return;
        record.colored = model.logoDataUrl(svg, brand);
        element.removeAttribute('srcset'); writeAttribute(element, 'src', record.colored);
      });
    });
  }
  function replacePhoto(element, value, generation) {
    var url = photoUrl(value);
    imageRequests.set(element, url);
    if (!imageLoads.has(url)) imageLoads.set(url, new Promise(function (resolve) {
      var image = new Image();
      image.onload = function () { if (image.decode) image.decode().then(function () { resolve(true); }, function () { resolve(false); }); else resolve(Boolean(image.naturalWidth)); };
      image.onerror = function () { resolve(false); }; image.src = url;
    }));
    imageLoads.get(url).then(function (loaded) {
      if (!loaded || !element.isConnected || generation !== design || imageRequests.get(element) !== url) return;
      element.dataset.rfDesignImage = url;
      element.removeAttribute('srcset');
      var picture = element.parentElement.localName === 'picture' ? element.parentElement : null;
      if (picture) picture.querySelectorAll('source').forEach(function (source) { writeAttribute(source, 'srcset', url); });
      writeAttribute(element, 'src', url);
      if (element.dataset.pfImage === 'hero-background') {
        var scene = element.closest('.home-hero-scene');
        if (scene) scene.style.setProperty('--studio-background', 'url(' + JSON.stringify(url) + ')');
      }
    });
  }
  function applyContents() {
    if (page !== currentPage()) { page = currentPage(); document.body.dataset.rfDesignPage = page; }
    document.querySelectorAll('.rf-design-has-motion').forEach(function (element) { element.classList.remove('rf-design-has-motion'); });
    design.rules.filter(matchesPage).forEach(function (rule) {
      var motion = rule.motion.all;
      design.ranges.forEach(function (range) { if (window.innerWidth >= range.min && (range.max === null || window.innerWidth <= range.max) && rule.motion[range.id]) motion = rule.motion[range.id]; });
      if (motion && ['original', 'none'].indexOf(motion.preset) === -1) document.querySelectorAll(rule.selector).forEach(function (element) { element.classList.add('rf-design-has-motion'); });
    });
    var desired = new Map();
    design.rules.filter(matchesPage).sort(function (a, b) { return Number(a.page !== '*') - Number(b.page !== '*'); }).forEach(function (rule) {
      var content = model.contentAt(design, rule, window.innerWidth);
      if (!Object.keys(content).length) return;
      document.querySelectorAll(rule.selector).forEach(function (element) {
        if (element.matches(blocked)) return;
        desired.set(element, Object.assign(desired.get(element) || {}, content));
      });
    });
    originals.forEach(function (original, element) {
      if (!element.isConnected) { originals.delete(element); return; }
      var content = desired.get(element) || {};
      if (textEditable(element) && !Object.hasOwn(content, 'text') && element.dataset.rfDesignText) { element.textContent = original.text; delete element.dataset.rfDesignText; }
      ['href', 'alt'].forEach(function (key) { if (!Object.hasOwn(content, key) && element.dataset['rfDesign' + key]) { writeAttribute(element, key, original[key]); delete element.dataset['rfDesign' + key]; } });
      if (!content.src) imageRequests.delete(element);
      if (element.localName === 'img' && !content.src && element.dataset.rfDesignImage) {
        delete element.dataset.rfDesignImage;
        writeAttribute(element, 'src', original.src); writeAttribute(element, 'srcset', original.srcset);
        original.sources.forEach(function (source) { writeAttribute(source[0], 'srcset', source[1]); });
        if (original.scene) {
          if (original.sceneBackground) original.scene.style.setProperty('--studio-background', original.sceneBackground);
          else original.scene.style.removeProperty('--studio-background');
        }
      }
    });
    desired.forEach(function (content, element) {
      remember(element);
      if (Object.hasOwn(content, 'text') && textEditable(element)) { if (element.textContent !== content.text) element.textContent = content.text; element.dataset.rfDesignText = 'true'; }
      ['href', 'alt'].forEach(function (key) {
        if (Object.hasOwn(content, key) && (key === 'alt' ? element.localName === 'img' : element.localName === 'a')) { writeAttribute(element, key, content[key]); element.dataset['rfDesign' + key] = 'true'; }
      });
      if (content.src && element.localName === 'img') replacePhoto(element, content.src, design);
    });
    applyLogoColors(desired);
  }
  function apply(doc) {
    try { design = model.normalize(doc); } catch (_) { return; }
    document.body.dataset.rfDesignPage = page;
    if (!style) { style = document.createElement('style'); style.id = 'rf-published-design'; document.head.append(style); }
    var css = model.compile(design);
    if (style.textContent !== css) style.textContent = css;
    document.documentElement.classList.toggle('rf-design-no-smooth', design.settings.smoothScrollEnabled === false || preview);
    if (design.settings.introEnabled === false) document.dispatchEvent(new Event('pureform:design-skip-intro'));
    document.querySelectorAll('[data-floating-scene]').forEach(function (scene) { scene.dataset.designMotion = design.settings.floatingEnabled === false ? 'off' : 'auto'; });
    document.dispatchEvent(new Event('pureform:design-motion-change'));
    applyContents();
  }
  function refresh() {
    if (refreshFrame) return;
    refreshFrame = requestAnimationFrame(function () { refreshFrame = null; applyContents(); if (preview) { updateOutline(); if (bridgeRefresh) bridgeRefresh(); } });
  }
  function selectorFor(element) {
    if (element === document.body) return 'body';
    var fragments = [], node = element;
    while (node && node !== document.body && fragments.length < 16) {
      var anchor = '';
      if (/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(node.id || '') && document.querySelectorAll('#' + node.id).length === 1) anchor = '#' + node.id;
      else if (node.dataset.pfImage && /^[a-z0-9-]+$/.test(node.dataset.pfImage)) anchor = '[data-pf-image="' + node.dataset.pfImage + '"]';
      else if (node.dataset.floatPart) anchor = '[data-float-part="' + node.dataset.floatPart + '"]';
      else if (node.dataset.pfProduct) anchor = '[data-pf-product="' + node.dataset.pfProduct + '"]';
      else if (node.matches('.site-header,.retail-footer')) anchor = '.' + (node.matches('.site-header') ? 'site-header' : 'retail-footer');
      if (anchor) { fragments.unshift(anchor); break; }
      var siblings = Array.from(node.parentElement.children).filter(function (child) { return child.localName === node.localName; });
      fragments.unshift(node.localName + ':nth-of-type(' + (siblings.indexOf(node) + 1) + ')'); node = node.parentElement;
    }
    var selector = fragments.join(' > ');
    return model.validSelector(selector) ? selector : '';
  }
  function labelFor(element) {
    if (element === document.body) return 'Page background & defaults';
    if (element.dataset.floatPart) return 'Hero · ' + element.dataset.floatPart + ' position & motion';
    if (element.dataset.pfImage) return element.dataset.pfImage.replace(/-/g, ' ');
    if (element.localName === 'img') return (element.alt || 'Photo').slice(0, 65);
    if (element.matches('input,textarea,select')) return ((element.labels && element.labels[0] && element.labels[0].textContent.trim()) || element.getAttribute('aria-label') || element.getAttribute('placeholder') || element.id || 'Form field').slice(0, 70);
    var text = (element.textContent || '').trim().replace(/\s+/g, ' ');
    return (element.matches('section,header,footer,nav,main,article,div') ? (element.id || element.getAttribute('aria-label') || element.classList[0] || element.localName).replace(/-/g, ' ') : text || element.localName).slice(0, 70);
  }
  function metadata(element, parents) {
    var computed = getComputedStyle(element), values = {};
    model.lengths.concat(Object.keys(model.enums), ['font-family', 'line-height', 'color', 'background-color', 'border-color', 'box-shadow', 'grid-template-columns', 'opacity']).forEach(function (key) { values[key] = computed.getPropertyValue(key); });
    var info = { selector: selectorFor(element), name: labelFor(element), tag: element.localName, computed: values,
      text: textEditable(element) ? element.textContent : null, protectedText: Boolean(element.closest(protectedText)),
      brandLogo: isOriginalLogo(element), src: element.localName === 'img' ? (isOriginalLogo(element) ? 'assets/brand/rinseform-logo.svg' : element.getAttribute('src')) : null, alt: element.localName === 'img' ? element.alt : null,
      href: element.localName === 'a' ? element.getAttribute('href') : null, parents: [] };
    if (parents) {
      var parent = element.parentElement;
      while (parent && parent !== document.documentElement && info.parents.length < 7) { if (!parent.matches(blocked)) info.parents.push({ selector: selectorFor(parent), name: labelFor(parent) }); parent = parent.parentElement; }
    }
    return info;
  }
  function send(type, extra) { window.parent.postMessage(Object.assign({ source: 'rinseform-preview', channel: channel, type: type, page: page }, extra), location.origin); }
  function updateOutline() {
    if (!outline) return;
    outline.hidden = !pick || !selected || !selected.isConnected;
    if (outline.hidden) return;
    var box = selected.getBoundingClientRect();
    Object.assign(outline.style, { left: box.left + 'px', top: box.top + 'px', width: box.width + 'px', height: box.height + 'px' });
  }
  function select(element) { selected = element; updateOutline(); send('selected', { element: metadata(element, true) }); }
  function startBridge() {
    var previewStyle = document.createElement('style');
    previewStyle.textContent = '[data-flow-reveal]:not(.rf-design-has-motion){opacity:1!important;transform:none!important;translate:none!important;scale:1!important}.rf-design-preview-pause *{animation-play-state:paused!important}[data-rf-editor-ui]{position:fixed;z-index:2147483646;pointer-events:none;border:2px solid #2f7851;background:rgba(47,120,81,.035);box-sizing:border-box}';
    document.head.append(previewStyle);
    outline = document.createElement('div'); outline.dataset.rfEditorUi = 'outline'; outline.hidden = true; document.body.append(outline);
    var layersTimer;
    function layers() {
      clearTimeout(layersTimer);
      layersTimer = setTimeout(function () {
        var nodes = [document.body].concat(Array.from(document.querySelectorAll('body > nav,main,main section,main article,main h1,main h2,main h3,main h1 span,main h1 em,main h2 span,main p,main img,main a,main button,main label,main input,main textarea,main select,main summary,main blockquote,main figcaption,main strong,main [data-float-part],.retail-footer,.retail-footer a,.retail-footer p,.retail-footer img,.retail-footer h2'))).filter(function (element) { return !element.matches(blocked) && selectorFor(element); }).slice(0, 600);
        send('layers', { elements: nodes.map(function (element) { return { selector: selectorFor(element), name: labelFor(element), tag: element.localName }; }) });
      }, 150);
    }
    bridgeRefresh = layers;
    window.addEventListener('message', function (event) {
      var data = event.data;
      if (event.origin !== location.origin || event.source !== window.parent || !data || data.source !== 'rinseform-editor' || data.channel !== channel) return;
      if (data.type === 'design') { controlled = true; apply(data.document); if (selected) send('selected', { element: metadata(selected, true) }); layers(); }
      if (data.type === 'inspect') { pick = data.enabled !== false; updateOutline(); }
      if (data.type === 'pause') { paused = data.paused === true; document.documentElement.classList.toggle('rf-design-preview-pause', paused); }
      if (data.type === 'replay' && selected && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) selected.getAnimations().forEach(function (animation) { animation.currentTime = 0; animation.play(); });
      if (data.type === 'select' && model.validSelector(data.selector)) { var element = document.querySelector(data.selector); if (element) { select(element); if (data.scroll) element.scrollIntoView({ block: 'center', behavior: 'instant' }); } }
    });
    document.addEventListener('click', function (event) {
      var target = event.target.closest('body *');
      if (target && target.closest('svg')) target = target.closest('svg').parentElement;
      if (!target || target.matches(blocked)) return;
      if (pick) { event.preventDefault(); event.stopImmediatePropagation(); select(target); return; }
      var link = target.closest('a');
      if (link) {
        event.preventDefault(); event.stopImmediatePropagation();
        var url = new URL(link.href, location.href), candidate = url.pathname.split('/').pop() || 'index.html';
        if (url.origin === location.origin && url.pathname === location.pathname && url.hash) {
          try { document.getElementById(decodeURIComponent(url.hash.slice(1)))?.scrollIntoView({ block: 'start' }); } catch (_) { /* Invalid anchors do not interrupt editing. */ }
          return;
        }
        if (!candidate.includes('.')) candidate += '.html';
        if (candidate === 'pureform-product-detail.html') candidate += '?product=' + (url.searchParams.get('product') || 'pureform-4pc-set-grey');
        if (url.origin === location.origin && model.pages.some(function (entry) { return entry[0] === candidate; })) send('navigate', { destination: candidate });
        else if (url.origin === location.origin && url.hash) document.querySelector(url.hash)?.scrollIntoView();
      } else if (target.closest('button') && !target.closest('[data-float-color],[data-float-motion],[data-pf-color],[data-quantity-action],.pdp-thumb,.pf-mobile-sidebar-close,.nav-mobile-button,[data-password-toggle]')) {
        event.preventDefault(); event.stopImmediatePropagation();
        send('notice', { message: 'Shopping and account actions stay off in the editor preview.' });
      }
    }, true);
    document.addEventListener('submit', function (event) { event.preventDefault(); event.stopImmediatePropagation(); }, true);
    window.addEventListener('scroll', updateOutline, { passive: true });
    send('ready'); layers();
  }
  function start() {
    try { var cached = localStorage.getItem(cacheKey); if (cached) apply(JSON.parse(cached)); } catch (_) { /* Original styles are the fallback. */ }
    if (!style) apply(model.empty());
    observer = new MutationObserver(function (records) {
      if (records.some(function (record) { return record.type === 'childList' ? Array.from(record.addedNodes).some(function (node) { return node.nodeType === 1 && !node.matches('[data-rf-editor-ui],style'); }) : record.target.localName === 'img' && record.target.dataset.rfDesignImage && record.target.src !== record.target.dataset.rfDesignImage; })) refresh();
    });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
    window.addEventListener('resize', refresh, { passive: true });
    window.addEventListener('popstate', refresh);
    if (preview) startBridge();
    var config = window.PUREFORM_SUPABASE_CONFIG || {};
    if (!config.url || !config.anonKey) return;
    var endpoint = new URL('/rest/v1/site_content_blocks', config.url);
    endpoint.searchParams.set('select', 'value'); endpoint.searchParams.set('key', 'eq.' + model.key);
    fetch(endpoint.href, { headers: { apikey: config.anonKey, Authorization: 'Bearer ' + config.anonKey }, cache: 'no-store', signal: AbortSignal.timeout(8000) }).then(function (response) { if (!response.ok) throw Error('Design unavailable'); return response.json(); }).then(function (rows) {
      var published = model.normalize(rows[0] ? rows[0].value : model.empty());
      if (!controlled) apply(published);
      try { localStorage.setItem(cacheKey, JSON.stringify(published)); } catch (_) { /* Design still works without browser storage. */ }
    }).catch(function () { /* Keep the last published or original design. */ });
  }
  window.RinseFormSiteDesign = { apply: apply, getDocument: function () { return model.clone(design); } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
})();
