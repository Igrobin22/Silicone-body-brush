/* Phones: "At home in your routine" moves to the next photo by itself and loops.
   It waits while someone is touching it, off screen, paused, or prefers reduced motion. */
(function () {
  'use strict';

  var STEP_EVERY = 3500;
  var WAIT_AFTER_TOUCH = 6000;
  var row = document.querySelector('.home-lifestyle-grid');
  var button = document.querySelector('[data-photo-loop-toggle]');
  if (!row || !button || !window.IntersectionObserver) return;

  var phone = window.matchMedia('(max-width: 760px)');
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  var shots = Array.prototype.slice.call(row.querySelectorAll('.home-lifestyle-shot'));
  var copies = [];
  var timer = 0;
  var settleTimer = 0;
  var onScreen = false;
  var touching = false;
  var paused = false;

  // The first two photos repeat at the end, so the jump back to the start cannot be seen.
  function addCopies() {
    if (copies.length) return;
    copies = shots.slice(0, 2).map(function (shot) {
      var copy = shot.cloneNode(true);
      Array.prototype.slice.call(copy.attributes).forEach(function (attribute) {
        if (attribute.name.indexOf('data-flow') === 0 || attribute.name === 'style') copy.removeAttribute(attribute.name);
      });
      copy.classList.add('is-loop-copy');
      copy.setAttribute('aria-hidden', 'true');
      copy.inert = true;
      row.appendChild(copy);
      return copy;
    });
  }

  // Owners can replace these photos in admin after the page loads.
  function syncCopies() {
    copies.forEach(function (copy, index) {
      var from = shots[index].querySelector('img');
      var to = copy.querySelector('img');
      ['src', 'srcset', 'alt'].forEach(function (name) {
        var value = from.getAttribute(name);
        if (value === to.getAttribute(name)) return;
        if (value === null) to.removeAttribute(name);
        else to.setAttribute(name, value);
      });
    });
  }

  function position(shot) { return shot.offsetLeft - shots[0].offsetLeft; }

  function canRun() {
    return phone.matches && !reduced.matches && !paused && !touching && onScreen && document.visibilityState !== 'hidden';
  }

  function schedule(wait) {
    window.clearTimeout(timer);
    if (canRun()) timer = window.setTimeout(step, wait || STEP_EVERY);
  }

  function step() {
    if (!canRun()) return;
    syncCopies();
    // Snapping is for swipes; during automatic steps it pulls photos a few pixels off.
    row.style.scrollSnapType = 'none';
    rewind();
    var all = shots.concat(copies);
    var next = all.find(function (shot) { return position(shot) > row.scrollLeft + 8; });
    row.scrollTo({ left: next ? position(next) : 0, behavior: 'smooth' });
    schedule();
  }

  function rewind() {
    if (!copies.length) return;
    var length = position(copies[0]);
    if (length > 0 && row.scrollLeft >= length - 2) row.scrollTo({ left: row.scrollLeft - length, behavior: 'instant' });
  }

  function refresh() {
    var available = phone.matches && !reduced.matches;
    button.hidden = !available;
    if (available) addCopies();
    else if (copies.length) row.scrollLeft = 0;
    schedule();
  }

  function holdOn() { touching = true; row.style.scrollSnapType = ''; window.clearTimeout(timer); }
  function letGo() { touching = false; schedule(WAIT_AFTER_TOUCH); }

  row.addEventListener('scroll', function () {
    window.clearTimeout(settleTimer);
    settleTimer = window.setTimeout(function () { if (!touching) rewind(); }, 150);
  }, { passive: true });
  row.addEventListener('touchstart', holdOn, { passive: true });
  row.addEventListener('touchend', letGo, { passive: true });
  row.addEventListener('touchcancel', letGo, { passive: true });
  row.addEventListener('wheel', function () { row.style.scrollSnapType = ''; schedule(WAIT_AFTER_TOUCH); }, { passive: true });
  row.addEventListener('keydown', function () { row.style.scrollSnapType = ''; schedule(WAIT_AFTER_TOUCH); });
  row.addEventListener('focusin', function () { if (row.querySelector(':focus-visible') || row.matches(':focus-visible')) holdOn(); });
  row.addEventListener('focusout', letGo);
  button.addEventListener('click', function () {
    paused = !paused;
    button.textContent = paused ? 'Play' : 'Pause';
    button.setAttribute('aria-label', (paused ? 'Play' : 'Pause') + ' moving photos');
    schedule();
  });
  document.addEventListener('visibilitychange', function () { schedule(); });
  phone.addEventListener('change', refresh);
  reduced.addEventListener('change', refresh);
  new window.IntersectionObserver(function (entries) {
    onScreen = entries[entries.length - 1].isIntersecting;
    schedule();
  }, { threshold: 0.5 }).observe(row);
  refresh();
})();
