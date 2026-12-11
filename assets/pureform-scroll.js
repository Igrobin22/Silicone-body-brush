(function () {
  'use strict';
  var settings = {
    duration: 1.2,
    easing: function (progress) { return 1 - Math.pow(1 - progress, 3); }
  };
  var root = document.documentElement;
  var preference = window.matchMedia('(prefers-reduced-motion: reduce)');
  var wheelPointer = window.matchMedia('(any-pointer: fine)');
  var libraryUrl = new URL('vendor/lenis/lenis-1.3.26.min.js', document.currentScript.src);
  var libraryPromise;
  var scroll;
  var frame = null;
  var active = true;
  if (document.body.classList.contains('admin-page')) return;

  function loadLibrary() {
    if (window.Lenis) return Promise.resolve();
    if (!libraryPromise) {
      libraryPromise = new Promise(function (resolve) {
        var script = document.createElement('script');
        script.src = libraryUrl.href;
        script.onload = resolve;
        script.onerror = resolve;
        document.head.appendChild(script);
      });
    }
    return libraryPromise;
  }

  // Run frames only while a wheel gesture is easing, so idle pages stay idle.
  function tick(time) {
    frame = null;
    if (!scroll) return;
    scroll.raf(time);
    if (scroll.isScrolling === 'smooth') frame = window.requestAnimationFrame(tick);
  }

  function wake() {
    if (frame !== null || !scroll) return;
    // Forget the idle gap: the next gesture must start from its first frame.
    scroll.time = 0;
    frame = window.requestAnimationFrame(tick);
  }

  function cancelInertia() {
    if (scroll && scroll.isScrolling) {
      scroll.scrollTo(scroll.actualScroll, { immediate: true, force: true });
    }
  }

  function destroy() {
    if (frame !== null) window.cancelAnimationFrame(frame);
    frame = null;
    if (scroll) scroll.destroy();
    scroll = null;
  }

  async function refresh() {
    // Touch scrolling is always native, so touch-only devices never need the library.
    if (!active || preference.matches || !wheelPointer.matches || root.classList.contains('rf-design-no-smooth')) {
      destroy();
      return;
    }
    if (!scroll) {
      if (root.classList.contains('pf-intro-active')) return;
      await loadLibrary();
      if (!active || preference.matches || root.classList.contains('rf-design-no-smooth') || !window.Lenis) return;
      if (!scroll) {
        scroll = new window.Lenis({
          duration: settings.duration,
          easing: settings.easing,
          autoRaf: false,
          smoothWheel: true,
          syncTouch: false,
          allowNestedScroll: true,
          anchors: false,
          stopInertiaOnNavigate: true,
          prevent: function (node) {
            return node.matches && node.matches('input, textarea, select, [contenteditable="true"], dialog, .pf-mobile-sidebar');
          }
        });
        scroll.on('virtual-scroll', wake);
      }
    }
    var locked = root.classList.contains('pf-intro-active') ||
      document.body.classList.contains('pf-mobile-menu-lock') ||
      Boolean(document.querySelector('dialog[open]'));
    if (locked && !scroll.isStopped) scroll.stop();
    if (!locked && scroll.isStopped) scroll.start();
  }

  var observer = new MutationObserver(refresh);
  observer.observe(root, { attributes: true, attributeFilter: ['class'] });
  observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('toggle', refresh, true);
  document.addEventListener('focusin', cancelInertia);
  document.addEventListener('keydown', function (event) {
    if (['Tab', 'ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '].includes(event.key)) cancelInertia();
  });
  window.addEventListener('hashchange', cancelInertia);
  window.addEventListener('pagehide', function () { active = false; destroy(); });
  window.addEventListener('pageshow', function () { active = true; refresh(); });
  preference.addEventListener('change', refresh);
  wheelPointer.addEventListener('change', refresh);
  refresh();
})();
