/* Real count of people browsing the storefront now, from Supabase Realtime presence.
   Nothing is estimated or stored: each open browser counts once, and leaves when it closes
   or stays hidden for a minute. Small counts stay hidden (see SHOW_FROM). */
(function () {
  'use strict';

  var SHOW_FROM = 3;
  var HIDDEN_LIMIT = 60000;
  var config = window.PUREFORM_SUPABASE_CONFIG || {};
  var slots = document.querySelectorAll('[data-rf-visitors]');
  if (!slots.length || !config.url || !config.anonKey || !window.WebSocket) return;

  // Local previews count separately, so testing never changes the number customers see.
  var local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname);
  var topic = 'realtime:' + (local ? 'visitors-local' : 'visitors');
  var endpoint = config.url.replace(/^http/, 'ws') + '/realtime/v1/websocket?apikey=' + encodeURIComponent(config.anonKey) + '&vsn=1.0.0';
  var people = new Map();
  var socket = null;
  var beat = 0;
  var retry = 0;
  var hiddenTimer = 0;
  var delay = 5000;
  var ref = 0;

  // A random id shared by this browser's tabs, so one person with two tabs counts once.
  // It holds no personal details and changes every day.
  function browserId() {
    var day = new Date().toISOString().slice(0, 10);
    var fresh = day + '.' + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
    try {
      var saved = window.localStorage.getItem('rinseform.visit');
      if (saved && saved.indexOf(day + '.') === 0) return saved;
      window.localStorage.setItem('rinseform.visit', fresh);
    } catch (error) { /* Private browsing: this tab counts by itself. */ }
    return fresh;
  }

  function render() {
    var count = people.size;
    slots.forEach(function (slot) {
      var text = count >= SHOW_FROM ? count + ' people on the website now' : '';
      if (slot.textContent !== text) slot.textContent = text;
      slot.hidden = !text;
    });
  }

  function change(list, joining) {
    Object.keys(list || {}).forEach(function (key) {
      var tabs = people.get(key) || new Set();
      (list[key].metas || []).forEach(function (meta) {
        if (joining) tabs.add(meta.phx_ref);
        else tabs.delete(meta.phx_ref);
      });
      if (tabs.size) people.set(key, tabs);
      else people.delete(key);
    });
  }

  function send(event, payload, to) {
    if (!socket || socket.readyState !== 1) return;
    ref += 1;
    socket.send(JSON.stringify({ topic: to || topic, event: event, ref: String(ref), join_ref: '1', payload: payload }));
  }

  function stop() {
    var old = socket;
    socket = null;
    window.clearInterval(beat);
    window.clearTimeout(retry);
    if (old) old.close();
    people.clear();
    render();
  }

  function start() {
    if (socket || document.visibilityState === 'hidden') return;
    window.clearTimeout(retry);
    var current;
    try { current = new window.WebSocket(endpoint); } catch (error) { return; }
    socket = current;
    ref = 0;
    current.onopen = function () {
      if (socket !== current) return;
      send('phx_join', {
        config: { broadcast: { ack: false, self: false }, presence: { key: browserId(), enabled: true }, postgres_changes: [], private: false },
        access_token: config.anonKey
      });
      beat = window.setInterval(function () { send('heartbeat', {}, 'phoenix'); }, 25000);
    };
    current.onmessage = function (event) {
      if (socket !== current) return;
      var message;
      try { message = JSON.parse(event.data); } catch (error) { return; }
      if (message.topic !== topic) return;
      if (message.event === 'phx_reply' && message.ref === '1') {
        if (message.payload.status !== 'ok') { stop(); return; }
        delay = 5000;
        send('presence', { type: 'presence', event: 'track', payload: {} });
      } else if (message.event === 'presence_state') {
        people.clear();
        change(message.payload, true);
        render();
      } else if (message.event === 'presence_diff') {
        change(message.payload.joins, true);
        change(message.payload.leaves, false);
        render();
      }
    };
    current.onclose = function () {
      if (socket !== current) return;
      stop();
      retry = window.setTimeout(start, delay);
      delay = Math.min(delay * 2, 120000);
    };
  }

  document.addEventListener('visibilitychange', function () {
    window.clearTimeout(hiddenTimer);
    if (document.visibilityState === 'hidden') hiddenTimer = window.setTimeout(stop, HIDDEN_LIMIT);
    else start();
  });
  window.addEventListener('pagehide', stop);
  window.addEventListener('pageshow', start);
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start, { once: true });
})();
