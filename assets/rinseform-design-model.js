/* Shared, dependency-free document format for the website editor and storefront. */
(function (root) {
  'use strict';
  var PAGES = [
    ['index.html', 'Home'], ['products.html', 'Shop'],
    ['pureform-product-detail.html?product=pureform-4pc-set-grey', 'Grey product'],
    ['pureform-product-detail.html?product=pureform-4pc-set-black', 'Black product'],
    ['pureform-product-detail.html?product=pureform-4pc-set-pink', 'Pink product'],
    ['about.html', 'About'], ['reviews.html', 'Reviews'], ['contact.html', 'Contact'],
    ['policy.html', 'Policies & FAQ'], ['cart.html', 'Cart'], ['checkout.html', 'Checkout'], ['account.html', 'Customer account']
  ];
  var RANGES = [{ id: 'mobile', label: 'Phone', min: 0, max: 600 }, { id: 'tablet', label: 'Tablet', min: 601, max: 1000 }, { id: 'desktop', label: 'Laptop & desktop', min: 1001, max: null }];
  var FONTS = { 'Open Sans': "'Open Sans', Arial, sans-serif", Nunito: "'Nunito', Arial, sans-serif", Manrope: "'Manrope', Arial, sans-serif", Montserrat: 'Montserrat, Arial, sans-serif', 'Instrument Serif': "'Instrument Serif', Georgia, serif", Arial: 'Arial, sans-serif' };
  var ENUMS = {
    display: ['block', 'inline-block', 'flex', 'grid', 'none'], 'text-align': ['left', 'center', 'right', 'justify'],
    'font-weight': ['300', '400', '500', '600', '700', '800'], 'font-style': ['normal', 'italic'],
    'flex-direction': ['row', 'column', 'row-reverse', 'column-reverse'],
    'justify-content': ['start', 'center', 'end', 'space-between', 'space-around', 'space-evenly'],
    'align-items': ['start', 'center', 'end', 'stretch'], 'object-fit': ['contain', 'cover', 'fill'],
    'overflow': ['visible', 'hidden', 'auto'], 'position': ['relative', 'absolute', 'static', 'sticky'],
    'aspect-ratio': ['auto', '1 / 1', '4 / 3', '3 / 4', '16 / 9', '9 / 16'], 'border-style': ['solid', 'none']
  };
  var LENGTHS = ('padding-top padding-right padding-bottom padding-left margin-top margin-right margin-bottom margin-left gap row-gap column-gap width height min-width max-width min-height max-height font-size letter-spacing border-radius border-width top right bottom left --float-x --float-y').split(' ');
  var SHADOWS = { none: 'none', soft: '0 4px 20px rgba(32,37,34,.08)', lifted: '0 10px 32px rgba(32,37,34,.14)' };
  var MOTIONS = ['original', 'none', 'fade', 'rise', 'slide', 'zoom', 'float'];
  var BRAND = { logoMark: '#426B83', logoWord: '#426B83', brandAction: '#426B83', brandAccent: '#E6EEF3', brandBackground: '#F7F9FA' };
  var BRAND_TOKENS = { logoMark: '--rf-logo-mark', logoWord: '--rf-logo-word', brandAction: '--rf-action', brandAccent: '--rf-accent', brandBackground: '--rf-background' };
  var PALETTES = [
    { name: 'Coastal blue', colors: clone(BRAND) },
    { name: 'Blush Studio', colors: { logoMark: '#2A1E23', logoWord: '#2A1E23', brandAction: '#C93D74', brandAccent: '#F7DCE6', brandBackground: '#FBF5F6' } },
    { name: 'Forest', colors: { logoMark: '#355C4B', logoWord: '#202522', brandAction: '#355C4B', brandAccent: '#E3ECE6', brandBackground: '#F7F9F7' } },
    { name: 'Graphite', colors: { logoMark: '#303837', logoWord: '#202522', brandAction: '#303837', brandAccent: '#E6EAE8', brandBackground: '#F8F9F8' } },
    { name: 'Deep teal', colors: { logoMark: '#176569', logoWord: '#202A2C', brandAction: '#176569', brandAccent: '#E0EFEF', brandBackground: '#F6FAFA' } },
    { name: 'Olive', colors: { logoMark: '#5A6545', logoWord: '#252922', brandAction: '#5A6545', brandAccent: '#E9EDE2', brandBackground: '#F9FAF6' } }
  ];
  function validBrandColor(value) { return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value); }
  function brandValues(settings) { var colors = clone(BRAND); Object.keys(BRAND).forEach(function (key) { if (settings && validBrandColor(settings[key])) colors[key] = settings[key].toUpperCase(); }); return colors; }
  function actionForeground(color) {
    var rgb = color.slice(1).match(/../g).map(function (part) { var value = parseInt(part, 16) / 255; return value <= .04045 ? value / 12.92 : Math.pow((value + .055) / 1.055, 2.4); });
    var luminance = .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2];
    return 1.05 / (luminance + .05) >= (luminance + .05) / .05 ? '#FFFFFF' : '#000000';
  }
  function logoDataUrl(source, settings) {
    var colors = brandValues(settings);
    // The logo master marks its two recolourable parts: data-rf="mark" and data-rf="word".
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(source.replace(/data-rf="(mark|word)" color="#[0-9A-F]{6}"/gi, function (_, part) { return 'data-rf="' + part + '" color="' + (part === 'mark' ? colors.logoMark : colors.logoWord) + '"'; }));
  }
  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function empty() { return { version: 1, ranges: clone(RANGES), rules: [], settings: {} }; }
  function validPage(page) { return page === '*' || PAGES.some(function (entry) { return entry[0] === page; }); }
  function validSelector(value) {
    if (typeof value !== 'string' || !value.length || value.length > 700 || /(?:script|iframe|object|embed|style|head)(?:\b|:|\[)/i.test(value)) return false;
    var segment = /^(?:[a-z][a-z0-9-]*)?(?:(?:#[a-z_][a-z0-9_-]*|\.[a-z_][a-z0-9_-]*|\[[a-z][a-z0-9-]*="[a-z0-9_-]+"\]|:nth-of-type\([1-9]\d{0,3}\)))*$/i;
    return value.split(/\s*>\s*|\s+/).every(function (part) { return Boolean(part) && segment.test(part); });
  }
  function safeUrl(value, image) {
    if (typeof value !== 'string' || value.length > 2000 || /[\s<>"'\\\u0000-\u001f]/.test(value)) return '';
    if (/^https:\/\//i.test(value)) {
      try { var url = new URL(value); return !url.username && !url.password ? url.href : ''; } catch (_) { return ''; }
    }
    if (/^(?:\/)?assets\/[a-z0-9_./%()-]+$/i.test(value) && !/(?:^|\/)\.\.(?:\/|$)/.test(value)) return value.replace(/^\//, '');
    if (!image && (/^(?:mailto:|tel:|#)/i.test(value) || PAGES.some(function (entry) { return value === entry[0] || value.split(/[?#]/)[0] === entry[0].split('?')[0]; }))) return value;
    return '';
  }
  function validStyle(property, raw) {
    if (typeof raw !== 'string' || raw.length > 180) return false;
    var value = raw.trim();
    if (LENGTHS.indexOf(property) !== -1) {
      if (value === 'none') return property === 'max-width' || property === 'max-height';
      if (value === 'auto') return /^(?:margin-|width$|height$|top$|right$|bottom$|left$)/.test(property);
      if (value[0] === '-' && !/^(?:margin-|top$|right$|bottom$|left$|letter-spacing$|--float-)/.test(property)) return false;
      return /^(?:0|-?(?:\d{1,4}(?:\.\d{1,3})?|\.\d{1,3})(?:px|rem|em|%|vw|vh|svh|dvh))$/.test(value);
    }
    if (Object.hasOwn(ENUMS, property)) return ENUMS[property].indexOf(value) !== -1;
    if (property === 'font-family') return Object.values(FONTS).indexOf(value) !== -1;
    if (property === 'line-height') return /^(?:normal|[0-4](?:\.\d{1,2})?)$/.test(value);
    if (property === 'opacity') return /^(?:0(?:\.\d{1,3})?|1(?:\.0+)?)$/.test(value);
    if (property === 'color' || property === 'background-color' || property === 'border-color') return /^(?:#[0-9a-f]{3,8}|transparent|inherit|rgba?\([\d.,% ]+\))$/i.test(value);
    if (property === 'box-shadow') return Object.values(SHADOWS).indexOf(value) !== -1;
    if (property === 'grid-template-columns') return /^repeat\([1-6], minmax\(0, 1fr\)\)$/.test(value);
    if (property === '--float-tilt') return /^-?\d{1,2}(?:\.\d{1,2})?deg$/.test(value);
    return false;
  }
  function normalize(value, strict) {
    function reject(message) { if (strict) throw new Error(message); }
    if (typeof value === 'string') { if (value.length > 800000) throw new Error('This design is too large.'); value = JSON.parse(value); }
    if (!value || value.version !== 1 || !Array.isArray(value.rules) || value.rules.length > 1200) throw new Error('Choose a valid RinseForm design file.');
    var doc = empty(), seen = new Set(); doc.ranges = [];
    (Array.isArray(value.ranges) ? value.ranges : RANGES).slice(0, 15).forEach(function (range) {
      if (!range || !/^[a-z][a-z0-9-]{0,30}$/.test(range.id) || range.id === 'all' || seen.has(range.id) || !Number.isInteger(range.min) || range.min < 0 || range.min > 4000 || (range.max !== null && (!Number.isInteger(range.max) || range.max < range.min || range.max > 4000))) { reject('Check the custom screen range.'); return; }
      seen.add(range.id); doc.ranges.push({ id: range.id, label: String(range.label || 'Custom screen').slice(0, 50), min: range.min, max: range.max });
    });
    var rangeIds = ['all'].concat(doc.ranges.map(function (range) { return range.id; }));
    value.rules.forEach(function (rule) {
      if (!rule || !validPage(rule.page) || !validSelector(rule.selector)) { reject('This design contains an unsupported page or element.'); return; }
      var clean = { page: rule.page, selector: rule.selector, name: String(rule.name || 'Element').slice(0, 100), styles: {}, content: {}, motion: {} };
      rangeIds.forEach(function (id) {
        var style = rule.styles && rule.styles[id];
        if (style && typeof style === 'object') {
          var declarations = {};
          Object.keys(style).forEach(function (property) { if (validStyle(property, style[property])) declarations[property] = style[property].trim(); else reject('Unsupported style: ' + property); });
          if (Object.keys(declarations).length) clean.styles[id] = declarations;
        }
        var content = rule.content && rule.content[id];
        if (content && typeof content === 'object') {
          var copy = {};
          if (typeof content.text === 'string' && content.text.length <= 10000) copy.text = content.text;
          ['src', 'href'].forEach(function (property) { if (content[property] !== undefined) { var url = safeUrl(content[property], property === 'src'); if (url) copy[property] = url; else reject('Use an HTTPS photo or a valid page link.'); } });
          if (typeof content.alt === 'string') copy.alt = content.alt.slice(0, 500);
          if (Object.keys(copy).length) clean.content[id] = copy;
        }
        var motion = rule.motion && rule.motion[id];
        if (motion && MOTIONS.indexOf(motion.preset) !== -1) clean.motion[id] = {
          preset: motion.preset, duration: Math.min(60, Math.max(.15, Number(motion.duration) || .7)),
          delay: Math.min(10, Math.max(0, Number(motion.delay) || 0)), distance: Math.min(200, Math.max(0, Number.isFinite(Number(motion.distance)) ? Number(motion.distance) : 18)), loop: motion.loop === true
        };
      });
      if (Object.keys(clean.styles).length || Object.keys(clean.content).length || Object.keys(clean.motion).length) doc.rules.push(clean);
    });
    if (value.settings && typeof value.settings === 'object') {
      ['introEnabled', 'floatingEnabled', 'parallaxEnabled', 'revealsEnabled', 'smoothScrollEnabled'].forEach(function (key) { if (typeof value.settings[key] === 'boolean') doc.settings[key] = value.settings[key]; });
      Object.keys(BRAND).forEach(function (key) { if (value.settings[key] === undefined) return; if (validBrandColor(value.settings[key])) doc.settings[key] = value.settings[key].toUpperCase(); else reject('Use a six-digit hex color for ' + key + '.'); });
    }
    if (JSON.stringify(doc).length > 800000) throw new Error('This design is too large. Export a backup and reduce long text overrides.');
    return doc;
  }
  function ruleFor(doc, page, selector) { return doc.rules.find(function (rule) { return rule.page === page && rule.selector === selector; }); }
  function edit(doc, page, selector, name, range, area, key, value) {
    if (['styles', 'content', 'motion'].indexOf(area) === -1) throw new Error('Unsupported edit.');
    var next = clone(doc), rule = ruleFor(next, page, selector);
    if (!rule) { rule = { page: page, selector: selector, name: name, styles: {}, content: {}, motion: {} }; next.rules.push(rule); }
    if (area === 'motion') { if (value === null) delete rule.motion[range]; else rule.motion[range] = value; }
    else {
      rule[area][range] = rule[area][range] || {};
      if (value === null || (value === '' && !(area === 'content' && (key === 'text' || key === 'alt')))) delete rule[area][range][key]; else rule[area][range][key] = value;
      if (!Object.keys(rule[area][range]).length) delete rule[area][range];
    }
    return normalize(next, true);
  }
  function scope(selector, page) { var body = 'body' + (page === '*' ? '' : '[data-rf-design-page="' + page + '"]'); return selector === 'body' ? body : body + ' ' + selector; }
  function compile(doc) {
    var brand = brandValues(doc.settings), css = ':root{' + Object.keys(BRAND).map(function (key) { return BRAND_TOKENS[key] + ':' + brand[key]; }).join(';') + ';--rf-action-text:' + actionForeground(brand.brandAction) + '}\n', reduced = [];
    ['all'].concat(doc.ranges.map(function (range) { return range.id; })).forEach(function (id) {
      var block = '';
      doc.rules.forEach(function (rule) {
        var selector = scope(rule.selector, rule.page), style = rule.styles[id] || {}, declarations = [];
        Object.keys(style).forEach(function (key) { declarations.push(key + ':' + style[key] + '!important'); });
        var motion = rule.motion[id];
        if (motion) {
          if (motion.preset === 'none') declarations.push('animation:none!important', 'transition:none!important');
          else {
            declarations.push('animation-duration:' + motion.duration + 's!important', 'animation-delay:' + motion.delay + 's!important', 'transition-duration:' + motion.duration + 's!important', 'transition-delay:' + motion.delay + 's!important');
            if (motion.preset !== 'original') declarations.push('animation-name:rf-design-' + motion.preset + '!important', 'animation-timing-function:ease-in-out!important', 'animation-fill-mode:both!important', 'animation-iteration-count:' + (motion.loop ? 'infinite' : '1') + '!important', '--rf-design-distance:' + motion.distance + 'px');
          }
          reduced.push(selector);
        }
        if (declarations.length) block += selector + '{' + declarations.join(';') + '}\n';
      });
      if (id === 'all') css += block;
      else { var range = doc.ranges.find(function (item) { return item.id === id; }); css += '@media(min-width:' + range.min + 'px)' + (range.max === null ? '' : ' and (max-width:' + range.max + 'px)') + '{' + block + '}\n'; }
    });
    css += '@keyframes rf-design-fade{from{opacity:0}to{opacity:1}}@keyframes rf-design-rise{from{opacity:0;translate:0 var(--rf-design-distance)}to{opacity:1;translate:0 0}}@keyframes rf-design-slide{from{opacity:0;translate:calc(-1 * var(--rf-design-distance)) 0}to{opacity:1;translate:0 0}}@keyframes rf-design-zoom{from{opacity:0;scale:.94}to{opacity:1;scale:1}}@keyframes rf-design-float{0%,100%{translate:0 0}50%{translate:0 calc(-1 * var(--rf-design-distance))}}';
    if (reduced.length) css += '@media(prefers-reduced-motion:reduce){' + Array.from(new Set(reduced)).join(',') + '{animation:none!important;transition:none!important}}';
    if (doc.settings.floatingEnabled === false) css += '.float-part,.float-shadow,.float-leaf-rig,.float-leaf-tip{animation-play-state:paused!important}';
    if (doc.settings.parallaxEnabled === false) css += '.home-hero :is(.home-hero-backdrop,.float-scene-artboard,.float-product-plane,.home-hero-leaf-anchor){animation:none!important}';
    if (doc.settings.revealsEnabled === false) css += '[data-flow-reveal]{opacity:1!important;transform:none!important;translate:none!important;scale:1!important;animation:none!important;transition:none!important}';
    return css;
  }
  function contentAt(doc, rule, width) {
    var content = Object.assign({}, rule.content.all);
    doc.ranges.forEach(function (range) { if (width >= range.min && (range.max === null || width <= range.max)) Object.assign(content, rule.content[range.id]); });
    return content;
  }
  function history(initial) {
    var entries = [JSON.stringify(initial)], index = 0, transaction = null;
    return {
      push: function (value, group) {
        var text = JSON.stringify(value); if (!group) transaction = null;
        if (entries[index] === text) return;
        entries = entries.slice(0, index + 1);
        if (group && transaction === group && index > 0) entries[index] = text;
        else { entries.push(text); if (entries.length > 80) entries.shift(); index = entries.length - 1; }
        transaction = group || null;
      },
      undo: function () { transaction = null; if (index) index--; return JSON.parse(entries[index]); }, redo: function () { transaction = null; if (index < entries.length - 1) index++; return JSON.parse(entries[index]); },
      canUndo: function () { return index > 0; }, canRedo: function () { return index < entries.length - 1; }
    };
  }
  var api = { key: 'website.design.v1', pages: PAGES, ranges: RANGES, fonts: FONTS, enums: ENUMS, lengths: LENGTHS, shadows: SHADOWS, motions: MOTIONS,
    brandDefaults: BRAND, brandPalettes: PALETTES, validBrandColor: validBrandColor, brandValues: brandValues, logoDataUrl: logoDataUrl, actionForeground: actionForeground,
    empty: empty, clone: clone, normalize: normalize, validSelector: validSelector, safeUrl: safeUrl, validStyle: validStyle, ruleFor: ruleFor, edit: edit, compile: compile, contentAt: contentAt, history: history };
  root.RinseFormDesignModel = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof window === 'undefined' ? globalThis : window));
