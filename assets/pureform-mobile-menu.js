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
    '    <strong><span class="rf-logo" role="img" aria-label="RinseForm"><svg class="rf-logo-mark" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><g fill="currentColor"><circle cx="16" cy="16" r="12"/><rect x="36" y="4" width="24" height="25" rx="9"/><polygon points="16,36 26.4,42 26.4,54 16,60 5.6,54 5.6,42"/><rect x="35" y="53" width="26" height="6.5" rx="3.25"/><g fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><line x1="37.5" y1="54" x2="37.5" y2="44.7"/><line x1="41" y1="54" x2="41" y2="40.95"/><line x1="44.5" y1="54" x2="44.5" y2="39.26"/><line x1="48" y1="54" x2="48" y2="38.75"/><line x1="51.5" y1="54" x2="51.5" y2="39.26"/><line x1="55" y1="54" x2="55" y2="40.95"/><line x1="58.5" y1="54" x2="58.5" y2="44.7"/></g></g></svg><svg class="rf-logo-word" viewBox="0 0 354 64" aria-hidden="true" focusable="false"><path fill="currentColor" d="M4.8 59.7c-1.5 0-2.6-.2-3.2-.6c-.7-.4-1.1-1-1.3-1.8c-.2-.8-.3-1.6-.3-2.4v-46.1c0-.9.1-1.6.3-2.4c.2-.7.7-1.3 1.3-1.7c.7-.5 1.8-.7 3.3-.7h17.1c2.4 0 4.7.4 6.9 1.2c2.3.7 4.2 1.9 6 3.5c1.8 1.5 3.1 3.5 4.2 5.9c1 2.3 1.5 5.1 1.5 8.2c0 2.1-.3 4.2-.9 6.2c-.7 2.1-1.6 4-2.9 5.7c-1.2 1.7-2.8 3.2-4.7 4.4c-1.9 1.3-4.2 2.1-6.8 2.4h-15.6v13.4c0 .9-.1 1.7-.3 2.4c-.2.8-.6 1.4-1.3 1.8c-.7.4-1.8.6-3.3.6M38.8 58.5c-1.5 1.1-2.8 1.5-3.8 1.2c-1-.2-1.9-1.1-2.9-2.5l-13.4-20.3l10.8-1.4l10.6 16.1c.7 1.1 1.2 2 1.3 2.7c.2.7.1 1.4-.4 2.1c-.4.6-1.1 1.3-2.2 2.1M9.7 31.9h13.5c.9 0 1.9-.1 2.8-.5c.9-.3 1.8-.9 2.5-1.6c.8-.8 1.3-1.8 1.8-2.9c.5-1.2.7-2.5.7-4.1c0-2-.4-3.6-1.1-4.9c-.8-1.4-1.8-2.4-3.2-3.2c-1.3-.7-3-1-4.9-1h-12.1v18.2zM52.9 59.8c-1.5 0-2.6-.2-3.3-.7c-.6-.4-1.1-1-1.2-1.7c-.2-.7-.3-1.6-.3-2.5v-29.7c0-.8.1-1.6.3-2.3c.1-.7.6-1.3 1.3-1.7c.7-.5 1.7-.7 3.2-.7c1.5 0 2.6.2 3.2.7c.7.4 1.1 1 1.3 1.7c.2.8.3 1.6.3 2.5v29.6c0 .9-.1 1.7-.3 2.5c-.2.7-.6 1.2-1.3 1.7c-.7.4-1.7.6-3.2.6zM70.2 59.7c-1.5 0-2.5-.2-3.2-.6c-.6-.5-1-1.1-1.2-1.8c-.2-.7-.2-1.5-.2-2.4v-29.9c0-.9 0-1.6.2-2.3c.2-.7.6-1.3 1.3-1.7c.7-.4 1.7-.6 3.2-.6c1.2 0 2.2.2 2.8.5c.7.3 1.1.7 1.3 1.2c.2.5.4 1 .4 1.5c0 .4 0 .8.1 1.1l-.3 2.5c.3-.8.8-1.6 1.6-2.4c.7-.8 1.6-1.6 2.7-2.2c1.1-.7 2.2-1.2 3.5-1.6c1.2-.4 2.5-.6 3.8-.6c2.5 0 4.8.4 6.7 1.3c2 .9 3.7 2.2 5.1 3.9c1.4 1.6 2.5 3.6 3.2 5.8c.8 2.3 1.2 4.8 1.2 7.7v15.8c0 .9-.1 1.8-.3 2.5c-.2.7-.6 1.3-1.3 1.7c-.6.4-1.7.6-3.2.6c-1.5 0-2.6-.2-3.3-.6c-.7-.5-1.1-1.1-1.3-1.8c-.1-.7-.2-1.5-.2-2.4v-15.9c0-1.9-.3-3.6-1-5c-.7-1.4-1.6-2.4-2.9-3.2c-1.2-.7-2.8-1.1-4.7-1.1c-1.9 0-3.5.4-4.9 1.2c-1.4.7-2.5 1.8-3.2 3.2c-.7 1.4-1.1 3-1.1 4.9v15.9c0 .9-.1 1.8-.3 2.5c-.1.7-.5 1.3-1.2 1.7c-.7.4-1.8.6-3.3.6zM123.8 60.3c-1.3 0-2.8-.2-4.3-.4c-1.6-.3-3.1-.8-4.5-1.3c-1.5-.6-2.7-1.2-3.7-2c-1.1-.8-1.7-1.7-2-2.6c-.2-.5-.3-1.1-.2-1.6c0-.5.2-1 .5-1.6c.2-.5.6-1.1 1.1-1.7c.5-.6 1-.9 1.5-1c.5-.1 1.2.1 2 .5c.7.3 1.4.6 2.3 1.1c.8.4 1.6.8 2.5 1.3c.9.4 1.8.7 2.7 1c1 .3 1.9.4 2.8.4c2 0 3.5-.3 4.7-1c1.2-.7 1.8-1.6 1.8-2.8c0-.7-.2-1.3-.6-1.9c-.4-.5-.9-1-1.5-1.3c-.6-.3-1.3-.7-2.1-1c-.9-.3-1.7-.5-2.7-.8c-.9-.2-1.9-.5-2.9-.8c-1.3-.4-2.7-.8-4-1.4c-1.3-.5-2.5-1.2-3.5-2c-1.1-.9-1.9-1.9-2.6-3.2c-.6-1.3-.9-2.9-.9-4.8c0-2.4.6-4.4 1.7-6.1c1.2-1.7 2.8-3 5-3.9c2.2-.9 4.8-1.4 7.9-1.4c1.1 0 2.1.1 3.1.3c1 .1 1.9.4 2.9.7c.9.3 1.8.6 2.7 1c.8.5 1.7.9 2.5 1.5c1.3.7 2 1.6 2.1 2.6c0 1-.4 2-1.2 3.1c-.5.8-1.1 1.3-1.7 1.6c-.6.3-1.2.3-1.9 0c-.8-.4-1.7-.9-2.7-1.4c-1-.5-2-.9-3-1.3c-1.1-.4-2.2-.5-3.3-.5c-1 0-2 .1-2.9.4c-.8.4-1.4.8-1.9 1.4c-.4.6-.6 1.3-.6 2.1c0 .7.2 1.3.6 1.8c.5.5 1 .9 1.7 1.2c.7.3 1.5.6 2.5.8c.9.3 2 .5 3 .7c1.5.3 3 .7 4.6 1.2c1.5.5 2.9 1.2 4.2 2c1.3.9 2.4 2 3.2 3.4c.8 1.4 1.2 3.2 1.2 5.5c0 3.9-1.4 6.9-4.3 9c-2.8 2.1-6.8 3.2-11.8 3.2zM165.8 60.3c-3.4 0-6.4-.6-9-1.7c-2.6-1.1-4.8-2.6-6.5-4.6c-1.7-1.9-3-4.1-3.9-6.5c-.9-2.4-1.3-5-1.3-7.6c0-3.8.9-7.2 2.6-10.2c1.8-3 4.2-5.3 7.3-7c3.1-1.7 6.7-2.6 10.8-2.6c2.8 0 5.4.5 7.5 1.4c2.2.9 4.1 2.1 5.5 3.5c1.5 1.5 2.6 3.1 3.4 4.9c.7 1.7 1.1 3.4 1.1 5.1c0 2.8-.6 4.9-2 6.1c-1.4 1.3-3.1 1.9-5.1 1.9h-21.1c.1 1.9.7 3.4 1.8 4.8c1.1 1.3 2.4 2.3 4.1 3c1.7.7 3.4 1.1 5.2 1.1c1.3 0 2.5-.1 3.5-.2c1.1-.2 1.9-.4 2.7-.6c.7-.3 1.4-.5 1.9-.8c.6-.3 1.1-.5 1.6-.7c.5-.2.9-.4 1.4-.4c.5-.1 1.1.1 1.7.4c.6.3 1.1.9 1.5 1.7c.3.5.5 1 .6 1.4c.2.5.2.9.2 1.4c0 1-.6 2-1.9 3c-1.3.9-3.1 1.7-5.4 2.3c-2.3.6-5 .9-8.2.9M155.1 37.4h16.4c.9 0 1.6-.2 2.1-.5c.5-.3.7-.9.7-1.8c0-1.3-.4-2.4-1.1-3.4c-.8-.9-1.8-1.7-3-2.3c-1.3-.5-2.8-.8-4.5-.8c-2 0-3.8.4-5.4 1.2c-1.6.7-2.8 1.8-3.8 3.1c-.9 1.3-1.4 2.8-1.4 4.5zM198.3 59.8c-1.4 0-2.4-.2-3.1-.6c-.7-.5-1.1-1-1.3-1.8c-.1-.8-.2-1.6-.2-2.5v-38.8c0-1.9.3-3.8.8-5.4c.5-1.7 1.4-3.2 2.6-4.4c1.1-1.2 2.7-2.2 4.5-2.9c1.9-.7 4.1-1.1 6.8-1.1c.9 0 1.7.1 2.4.3c.8.2 1.3.6 1.8 1.2c.4.7.7 1.8.7 3.3c0 1.5-.3 2.5-.7 3.2c-.5.7-1.1 1.1-1.8 1.3c-.7.1-1.6.2-2.5.2c-.9 0-1.7.1-2.3.1c-.7.1-1.2.3-1.6.6c-.4.2-.7.7-.9 1.2c-.2.6-.3 1.4-.3 2.3v39.1c0 .9-.1 1.6-.3 2.4c-.2.7-.6 1.2-1.3 1.7c-.7.4-1.8.6-3.3.6M190.4 21.2l8.3.1l11-.3c.9 0 1.7.1 2.4.3c.7.2 1.3.6 1.7 1.3c.5.6.7 1.7.7 3.2c0 1.4-.2 2.4-.7 3.1c-.4.7-1 1.1-1.6 1.3c-.7.2-1.5.3-2.4.3l-10.7-.2l-8.9.1c-1.3 0-2.3-.4-2.8-1.1c-.5-.7-.7-1.9-.7-3.6c0-1.5.3-2.7.9-3.4c.6-.7 1.6-1.1 2.8-1.1zM236.6 60.3c-2.6 0-5.1-.5-7.5-1.5c-2.4-1-4.6-2.4-6.5-4.2c-2-1.8-3.5-3.9-4.7-6.4c-1.1-2.4-1.7-5.1-1.7-8c0-2.9.6-5.5 1.6-7.9c1.1-2.5 2.6-4.6 4.4-6.5c1.9-1.9 4-3.3 6.4-4.4c2.5-1 5.1-1.5 7.8-1.5c3.8 0 7.1.9 10.2 2.7c3 1.7 5.4 4.2 7.2 7.2c1.8 3 2.8 6.5 2.8 10.3c0 3-.6 5.8-1.7 8.3c-1.1 2.4-2.7 4.6-4.6 6.3c-1.9 1.8-4 3.2-6.4 4.2c-2.4.9-4.8 1.4-7.3 1.4M236.4 50.9c1.8 0 3.5-.5 5.1-1.3c1.6-.9 3-2.2 4-3.8c1-1.7 1.5-3.6 1.5-5.9c0-2-.4-3.9-1.3-5.5c-1-1.6-2.2-2.8-3.8-3.7c-1.6-.9-3.5-1.4-5.5-1.4c-2 0-3.8.5-5.4 1.4c-1.6.9-2.9 2.2-3.8 3.8c-.9 1.7-1.4 3.5-1.4 5.5c0 2.2.5 4.2 1.5 5.8c1 1.6 2.4 2.9 4 3.8c1.6.8 3.3 1.3 5.1 1.3zM267.6 59.8c-1.5 0-2.5-.2-3.2-.7c-.6-.4-1.1-1-1.2-1.8c-.2-.7-.3-1.5-.3-2.4v-29.7c0-.9.1-1.8.3-2.5c.1-.7.6-1.3 1.2-1.7c.7-.4 1.8-.6 3.2-.6c1.5 0 2.5.2 3.2.6c.7.4 1.1.8 1.3 1.4c.2.6.3 1.1.3 1.6l-.7 1.5c.3-.4.7-1 1.1-1.6c.5-.6 1.2-1.2 2-1.8c.8-.6 1.7-1.1 2.8-1.5c1.1-.4 2.5-.6 4-.6c.7 0 1.3 0 2.1.2c.7.1 1.4.3 2.1.5c.7.3 1.4.6 2 .9c.6.4 1 .9 1.3 1.4c.3.5.5 1 .5 1.7c0 1.7-.4 3.1-1.3 4.3c-.8 1.2-1.8 1.7-3 1.7c-.8 0-1.4 0-1.8-.2c-.3-.2-.6-.3-.9-.5c-.2-.3-.6-.4-1-.6c-.5-.2-1.2-.2-2.1-.2c-.8 0-1.6.1-2.5.4c-.8.2-1.6.6-2.2 1.1c-.7.6-1.3 1.3-1.7 2.1c-.4.8-.7 1.8-.7 2.8v19.4c0 .9 0 1.7-.2 2.5c-.2.7-.6 1.2-1.3 1.7c-.7.4-1.8.6-3.3.6zM300.6 59.7c-1.4 0-2.5-.2-3.1-.6c-.7-.4-1.1-1-1.3-1.8c-.1-.7-.2-1.5-.2-2.4v-29.8c0-.9.1-1.6.2-2.3c.2-.7.6-1.3 1.3-1.7c.7-.4 1.8-.7 3.3-.7c1.5 0 2.7.4 3.4 1c.7.6 1.1 1.7 1.1 3l-.8 2.3c.3-.6.8-1.2 1.4-1.9c.6-.7 1.4-1.4 2.4-2.1c.9-.7 1.9-1.3 3.1-1.7c1.2-.4 2.4-.6 3.7-.6c1.7 0 3.3.3 4.8.8c1.5.6 2.8 1.5 3.9 2.6c1.2 1.1 2.2 2.5 3 4.1c.9-1.4 1.9-2.7 3.1-3.8c1.1-1.2 2.4-2.1 3.9-2.7c1.5-.7 3.1-1 5-1c3.1 0 5.7.7 7.8 2.3c2.1 1.5 3.7 3.7 4.8 6.6c1.1 2.8 1.6 6.2 1.6 10.2v15.4c0 .9-.1 1.8-.3 2.5c-.2.7-.6 1.3-1.3 1.7c-.6.4-1.7.6-3.2.6c-1.5 0-2.6-.2-3.3-.6c-.7-.5-1.1-1.1-1.2-1.8c-.2-.7-.3-1.5-.3-2.4v-15.5c0-2-.2-3.7-.7-5.1c-.5-1.5-1.2-2.6-2.1-3.4c-.9-.8-2.2-1.2-3.6-1.2c-1.6 0-3 .4-4.2 1.2c-1.1.7-2 1.8-2.6 3.3c-.7 1.4-1 3.2-1 5.3v15.5c0 .9-.1 1.8-.4 2.5c-.3.8-.8 1.4-1.5 1.8c-.8.4-1.9.5-3.4.4c-1.3 0-2.3-.3-2.9-.8c-.6-.4-1-1-1.1-1.8c-.1-.7-.2-1.4-.2-2.2v-15.5c0-2-.2-3.7-.7-5.2c-.5-1.4-1.2-2.6-2.1-3.3c-1-.8-2.2-1.2-3.7-1.2c-1.7 0-3.1.4-4.2 1.3c-1.2.8-2 2-2.6 3.4c-.6 1.5-.9 3.1-.9 5v15.6c0 .9-.1 1.7-.3 2.4c-.2.8-.6 1.3-1.3 1.7c-.6.4-1.7.6-3.3.6z"/><g fill="none" stroke="currentColor"><circle cx="53.7" cy="9.3" r="5.9" stroke-width="3.5"/><circle cx="64.9" cy="-2.7" r="3.9" stroke-width="2.8"/><circle cx="54.6" cy="-10.6" r="2.4" stroke-width="2.4"/></g></svg></span></strong>',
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
