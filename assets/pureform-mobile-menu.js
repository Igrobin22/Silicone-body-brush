(function () {
  'use strict';

  document.documentElement.classList.add('pf-js');

  const nav = document.querySelector('body > nav');

  if (!nav || document.querySelector('.pf-mobile-sidebar')) {
    return;
  }

  const navLinks = Array.prototype.slice.call(nav.querySelectorAll('.nav-links a'));
  const cta = nav.querySelector('.nav-cta');
  const cart = nav.querySelector('.nav-cart');
  const account = nav.querySelector('.nav-account');

  if (!navLinks.length) {
    return;
  }

  setupMenuTabs(nav.querySelector('.nav-links'), navLinks);

  function setupMenuTabs(menu, links) {
    if (!menu) return;
    const highlight = document.createElement('li');
    const indicator = document.createElement('li');
    highlight.className = 'pf-nav-decoration pf-nav-hover-highlight';
    indicator.className = 'pf-nav-decoration pf-nav-active-indicator';
    [highlight, indicator].forEach(function (element) {
      element.setAttribute('aria-hidden', 'true');
      element.setAttribute('role', 'presentation');
      menu.appendChild(element);
    });
    menu.classList.add('pf-nav-tabs');
    let hovered = null;
    let focused = null;
    let frame = null;

    function place(element, link, bounds, underline) {
      if (!link || !bounds.width) {
        element.classList.remove('is-visible');
        return;
      }
      const rect = link.getBoundingClientRect();
      element.style.setProperty('--pf-tab-x', rect.left - bounds.left + 'px');
      element.style.setProperty('--pf-tab-y', (underline ? bounds.height + 2 : (bounds.height - 32) / 2) + 'px');
      element.style.setProperty('--pf-tab-width', rect.width + 'px');
      element.classList.add('is-visible');
    }

    function render() {
      const bounds = menu.getBoundingClientRect();
      const active = links.find(function (link) { return link.getAttribute('aria-current') === 'page' || link.classList.contains('is-active'); });
      place(indicator, active, bounds, true);
      place(highlight, hovered || focused, bounds, false);
    }

    function refresh() {
      if (frame !== null) return;
      frame = window.requestAnimationFrame(function () {
        frame = null;
        render();
      });
    }

    links.forEach(function (link) {
      link.addEventListener('pointerenter', function (event) {
        if (event.pointerType === 'touch' || !window.matchMedia('(hover: hover)').matches) return;
        hovered = link;
        render();
      });
    });
    menu.addEventListener('pointerleave', function () { hovered = null; render(); });
    menu.addEventListener('focusin', function (event) {
      focused = links.includes(event.target) && event.target.matches(':focus-visible') ? event.target : null;
      if (focused) hovered = null;
      render();
    });
    menu.addEventListener('focusout', function (event) {
      focused = links.includes(event.relatedTarget) && event.relatedTarget.matches(':focus-visible') ? event.relatedTarget : null;
      render();
    });
    window.addEventListener('resize', refresh);
    window.addEventListener('pageshow', refresh);
    if (window.ResizeObserver) {
      try {
        const observer = new window.ResizeObserver(refresh);
        observer.observe(menu);
        links.forEach(function (link) { observer.observe(link); });
      } catch (_error) { /* Resize and font events still keep the menu usable. */ }
    }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(refresh).catch(function () {});
    render();
  }

  const menuButton = document.createElement('button');
  menuButton.className = 'pf-mobile-menu-button';
  menuButton.type = 'button';
  menuButton.setAttribute('aria-controls', 'pfMobileSidebar');
  menuButton.setAttribute('aria-expanded', 'false');
  menuButton.setAttribute('aria-label', 'Open navigation menu');
  menuButton.innerHTML = '<span aria-hidden="true"></span>';

  const overlay = document.createElement('div');
  overlay.className = 'pf-mobile-menu-overlay';
  overlay.setAttribute('hidden', '');

  const sidebar = document.createElement('aside');
  sidebar.className = 'pf-mobile-sidebar';
  sidebar.id = 'pfMobileSidebar';
  sidebar.setAttribute('aria-hidden', 'true');
  sidebar.setAttribute('inert', '');
  sidebar.setAttribute('role', 'dialog');
  sidebar.setAttribute('aria-modal', 'true');
  sidebar.setAttribute('aria-label', 'Navigation');
  sidebar.innerHTML = [
    '<div class="pf-mobile-sidebar-header">',
    '  <div class="pf-mobile-sidebar-brand">',
    '    <strong><span class="rf-logo" role="img" aria-label="RinseForm"><svg class="rf-logo-mark" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><g fill="currentColor"><circle cx="16" cy="16" r="12"/><rect x="36" y="4" width="24" height="25" rx="9"/><polygon points="16,36 26.4,42 26.4,54 16,60 5.6,54 5.6,42"/><rect x="35" y="53" width="26" height="6.5" rx="3.25"/><g fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><line x1="37.5" y1="54" x2="37.5" y2="44.7"/><line x1="41" y1="54" x2="41" y2="40.95"/><line x1="44.5" y1="54" x2="44.5" y2="39.26"/><line x1="48" y1="54" x2="48" y2="38.75"/><line x1="51.5" y1="54" x2="51.5" y2="39.26"/><line x1="55" y1="54" x2="55" y2="40.95"/><line x1="58.5" y1="54" x2="58.5" y2="44.7"/></g></g></svg><span class="rf-logo-word" aria-hidden="true"><span class="rf-logo-rinse">rinse</span><span class="rf-logo-form">form</span></span></span></strong>',
    '    <span>Silicone brush set</span>',
    '  </div>',
    '  <button class="pf-mobile-sidebar-close" type="button" aria-label="Close navigation menu">&times;</button>',
    '</div>',
    '<div class="pf-mobile-sidebar-list" role="navigation" aria-label="Mobile navigation"></div>',
    '<div class="pf-mobile-sidebar-footer"></div>'
  ].join('');

  const list = sidebar.querySelector('.pf-mobile-sidebar-list');
  const closeButton = sidebar.querySelector('.pf-mobile-sidebar-close');
  const footer = sidebar.querySelector('.pf-mobile-sidebar-footer');

  navLinks.forEach(function (link) {
    const item = document.createElement('a');
    item.className = 'pf-mobile-sidebar-link' + (link.classList.contains('is-active') ? ' is-active' : '');
    item.href = link.getAttribute('href') || '#';
    item.textContent = link.textContent.trim();
    if (link.hasAttribute('aria-current')) item.setAttribute('aria-current', link.getAttribute('aria-current'));
    item.dataset.label = item.textContent.toLowerCase();
    list.appendChild(item);
  });

  if (account) {
    const accountItem = document.createElement('a');
    accountItem.className = 'pf-mobile-sidebar-link' + (account.classList.contains('is-active') ? ' is-active' : '');
    accountItem.href = account.getAttribute('href') || 'account.html';
    accountItem.setAttribute('data-customer-account-link', '');
    accountItem.innerHTML = '<span data-customer-account-label>Sign in</span>';
    if (account.hasAttribute('aria-current')) accountItem.setAttribute('aria-current', account.getAttribute('aria-current'));
    list.appendChild(accountItem);
  }

  if (cart) {
    const cartItem = document.createElement('a');
    cartItem.className = 'pf-mobile-sidebar-link' + (cart.classList.contains('is-active') ? ' is-active' : '');
    cartItem.href = cart.getAttribute('href') || 'cart.html';
    cartItem.textContent = 'Cart';
    cartItem.dataset.label = 'cart';
    list.appendChild(cartItem);
  }

  {
    const ctaLink = document.createElement('a');
    ctaLink.className = 'pf-mobile-sidebar-cta';
    ctaLink.href = cta ? cta.getAttribute('href') : 'products.html';
    ctaLink.textContent = 'Shop the sets';
    footer.appendChild(ctaLink);
  }

  function isMobile() {
    return globalThis.matchMedia('(max-width: 820px)').matches;
  }

  const backgroundState = new Map();

  function openMenu() {
    if (!isMobile()) {
      return;
    }
    if (sidebar.classList.contains('is-open')) {
      closeMenu();
      return;
    }
    if (backgroundState.size) return;

    document.body.classList.add('pf-mobile-menu-lock');
    Array.from(document.body.children).forEach(function (element) {
      if (element === menuButton || element === sidebar || element === overlay || element.tagName === 'SCRIPT') return;
      backgroundState.set(element, element.inert);
      element.inert = true;
    });
    overlay.removeAttribute('hidden');
    sidebar.classList.add('is-open');
    menuButton.setAttribute('aria-expanded', 'true');
    sidebar.setAttribute('aria-hidden', 'false');
    sidebar.removeAttribute('inert');
    menuButton.inert = true;
    requestAnimationFrame(function () {
      if (!sidebar.classList.contains('is-open')) return;
      overlay.classList.add('is-open');
      requestAnimationFrame(function () {
        if (sidebar.classList.contains('is-open') && !sidebar.contains(document.activeElement)) {
          closeButton.focus({ preventScroll: true });
        }
      });
    });
  }

  function closeMenu() {
    const wasOpen = sidebar.classList.contains('is-open');
    document.body.classList.remove('pf-mobile-menu-lock');
    overlay.classList.remove('is-open');
    sidebar.classList.remove('is-open');
    menuButton.setAttribute('aria-expanded', 'false');
    menuButton.inert = false;
    backgroundState.forEach(function (wasInert, element) { element.inert = wasInert; });
    backgroundState.clear();
    if (wasOpen && isMobile()) menuButton.focus();
    sidebar.setAttribute('aria-hidden', 'true');
    sidebar.setAttribute('inert', '');

    globalThis.setTimeout(function () {
      if (!sidebar.classList.contains('is-open')) {
        overlay.setAttribute('hidden', '');
      }
    }, 260);
  }

  menuButton.addEventListener('click', openMenu);
  closeButton.addEventListener('click', closeMenu);
  overlay.addEventListener('click', closeMenu);

  sidebar.addEventListener('click', function (event) {
    if (event.target.closest('a')) {
      closeMenu();
    }
  });

  globalThis.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') {
      closeMenu();
    }
    if (event.key === 'Tab' && sidebar.classList.contains('is-open')) {
      const items = Array.from(sidebar.querySelectorAll('button, a[href]'));
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  });

  globalThis.addEventListener('resize', function () {
    if (!isMobile()) {
      closeMenu();
    }
  });

  document.body.appendChild(menuButton);
  document.body.appendChild(overlay);
  document.body.appendChild(sidebar);
})();
