// Shared rules for saved website photos (Admin > Image editor).
// Used by the browser (pureform-image-overrides.js) and by the Cloudflare
// Pages middleware (functions/_middleware.js), so both produce the exact same
// photo URL for a page position and the browser never swaps a correct photo.
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PUREFORM_IMAGE_URL = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var KEY_PATTERN = /^[a-z0-9-]{1,80}$/;

  // Accept site assets and HTTPS links only; anything else keeps the original photo.
  function safePhotoUrl(value, base) {
    if (typeof value !== 'string') return '';
    try {
      var url = new URL(value, base);
      var local = /^\/?assets\/[a-z0-9_./-]+$/i.test(value) && value.indexOf('..') === -1;
      if ((local || url.protocol === 'https:') && !url.username && !url.password) return url.href;
    } catch (_error) { /* An invalid saved link keeps the original photo. */ }
    return '';
  }

  // Saved originals can be many megabytes; deliver a bounded copy without cropping.
  function deliveryUrl(value, key) {
    var url = new URL(value);
    var rawUpload = /^(\/[^/]+\/image\/upload\/)(v\d+\/)/;
    if (url.hostname !== 'res.cloudinary.com' || url.port || url.search || url.hash) return value;
    var width = key.indexOf('hero-background') === 0 ? 2400 : 1400;
    url.pathname = url.pathname.replace(rawUpload, '$1f_auto,q_auto,c_limit,w_' + width + '/$2');
    return url.href;
  }

  // Listing photos (Admin > Listings), exactly as storefrontPhotoUrl in
  // pureform-public-catalog.js delivers them; tests keep the two in step.
  function listingPhotoUrl(value) {
    try {
      var url = new URL(value);
      var rawUpload = /^(\/[^/]+\/image\/upload\/)(v\d+\/)/;
      if (url.protocol !== 'https:' || url.hostname !== 'res.cloudinary.com' || url.username || url.password || url.port || url.search || url.hash || !rawUpload.test(url.pathname)) return value;
      url.pathname = url.pathname.replace(rawUpload, '$1f_auto,q_auto,c_limit,w_1400/$2');
      return url.href;
    } catch (_error) {
      return value;
    }
  }

  // site_content_blocks rows ({ key: 'image.<position>', value }) -> { position: deliveryUrl }.
  function overridesFromRows(rows, base, known) {
    var overrides = {};
    if (!Array.isArray(rows)) return overrides;
    rows.forEach(function (row) {
      if (!row || typeof row.key !== 'string' || row.key.indexOf('image.') !== 0) return;
      var key = row.key.slice(6);
      if (!KEY_PATTERN.test(key) || (known && !known.has(key))) return;
      var url = safePhotoUrl(row.value, base);
      if (url) overrides[key] = deliveryUrl(url, key);
    });
    return overrides;
  }

  return { safePhotoUrl: safePhotoUrl, deliveryUrl: deliveryUrl, listingPhotoUrl: listingPhotoUrl, overridesFromRows: overridesFromRows, KEY_PATTERN: KEY_PATTERN };
});
