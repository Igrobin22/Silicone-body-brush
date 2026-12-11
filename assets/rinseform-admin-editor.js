(function () {
  'use strict';
  var model = window.RinseFormDesignModel, root, frame, context, store, baseline, latestRow, published, draftKey;
  var doc = model.empty(), history = model.history(doc), selection, elements = [], channel = '', frameReady = false, loading = true, saving = false;
  var page = 'index.html', range = 'all', shared = false, viewport = { width: 1366, height: 900 }, storageTimer, connectedUser = '', generation = 0, invalidPublished = false;
  function $(id) { return document.getElementById(id); }
  function node(tag, text, className) { var item = document.createElement(tag); if (text !== undefined) item.textContent = text; if (className) item.className = className; return item; }
  function status(message, error) { if (!root) return; $('rfEditorStatus').textContent = message; $('rfEditorStatus').classList.toggle('is-error', Boolean(error)); }
  function expandEditor(enabled) {
    root.classList.toggle('rf-editor-expanded', enabled); document.body.classList.toggle('rf-editor-open', enabled);
    $('rfExpand').textContent = enabled ? 'Exit expanded view' : 'Expand editor'; $('rfExpand').setAttribute('aria-expanded', String(enabled)); resizePreview();
  }
  function changed() { return invalidPublished || Boolean(published) && JSON.stringify(doc) !== JSON.stringify(published); }
  function post(type, extra) { if (frameReady) frame.contentWindow.postMessage(Object.assign({ source: 'rinseform-editor', channel: channel, type: type }, extra), location.origin); }
  function saveLocal() {
    if (!draftKey) return;
    try { localStorage.setItem(draftKey, JSON.stringify({ document: doc, baseline: baseline, page: page, savedAt: new Date().toISOString() })); $('rfDraftState').textContent = changed() ? 'Draft saved in this browser · not published' : 'Matches the published website'; }
    catch (_) { $('rfDraftState').textContent = 'Browser storage is unavailable. Export a backup to keep this draft.'; }
  }
  function controls() {
    if (!root) return;
    $('rfUndo').disabled = !history.canUndo() || saving;
    $('rfRedo').disabled = !history.canRedo() || saving;
    $('rfPublish').disabled = loading || saving || !context || !changed();
    $('rfConfirmPublish').disabled = saving;
    $('rfCancelPublish').disabled = saving;
    $('rfEditorBadge').textContent = changed() ? 'Private draft' : 'Published design';
    $('rfChangeCount').textContent = doc.rules.length + (doc.rules.length === 1 ? ' edited element' : ' edited elements');
    var brandControls = $('rfBrandControls');
    if (brandControls && !brandControls.contains(document.activeElement)) renderBranding();
    else if (brandControls) updateBrandPreset();
  }
  function changeDocument(next, commit) {
    try { doc = model.normalize(next, true); } catch (error) { status(error.message, true); return; }
    if (commit !== false) history.push(doc);
    clearTimeout(storageTimer); storageTimer = setTimeout(saveLocal, 250);
    post('design', { document: doc }); controls(); renderEdits();
  }
  function targetPage() { return shared ? '*' : page; }
  function selectedRule() { return selection && model.ruleFor(doc, targetPage(), selection.selector); }
  function edit(area, key, value, commit) {
    if (!selection) return;
    try {
      var next = model.edit(doc, targetPage(), selection.selector, selection.name, range, area, key, value);
      history.push(next, commit === false ? [targetPage(), selection.selector, range, area, key].join('|') : null);
      changeDocument(next, false);
    } catch (error) { status(error.message, true); }
  }
  function option(select, value, label) { var item = node('option', label); item.value = value; select.append(item); }
  function editBrand(key, value, typing) {
    var next = model.clone(doc); next.settings[key] = value;
    try { next = model.normalize(next, true); history.push(next, typing ? 'brand-' + key : null); changeDocument(next, false); }
    catch (error) { status(error.message, true); }
  }
  function updateBrandPreset() {
    var preset = $('rfBrandPreset'); if (!preset) return;
    var colors = model.brandValues(doc.settings), matching = model.brandPalettes.find(function (palette) { return Object.keys(colors).every(function (key) { return colors[key] === palette.colors[key]; }); });
    preset.value = matching ? matching.name : 'custom';
  }
  function renderBranding() {
    var list = $('rfBrandControls'); if (!list) return; list.replaceChildren();
    var colors = model.brandValues(doc.settings), matching = model.brandPalettes.find(function (palette) { return Object.keys(colors).every(function (key) { return colors[key] === palette.colors[key]; }); });
    var preset = node('select'); option(preset, 'custom', 'Custom colors');
    model.brandPalettes.forEach(function (palette) { option(preset, palette.name, palette.name); }); preset.value = matching ? matching.name : 'custom'; preset.disabled = loading;
    preset.addEventListener('change', function () {
      var palette = model.brandPalettes.find(function (item) { return item.name === preset.value; }); if (!palette) return;
      var next = model.clone(doc); Object.assign(next.settings, palette.colors); changeDocument(next); renderBranding();
    });
    var presetField = field('Brand palette', preset); preset.id = 'rfBrandPreset'; presetField.querySelector('label').htmlFor = preset.id;
    list.append(presetField, node('p', 'Applies to the original logo, buttons and accents on every page and screen size. Changes stay in your draft until Publish.', 'rf-help'));
    [['logoMark', 'Droplet color'], ['logoWord', 'Lettering color'], ['brandAction', 'Button color'], ['brandAccent', 'Soft accent'], ['brandBackground', 'Page background']].forEach(function (entry) {
      var key = entry[0], input = node('input'), picker = node('input'); input.type = 'text'; input.value = colors[key]; input.maxLength = 7; input.autocomplete = 'off'; input.spellcheck = false; input.disabled = loading;
      picker.type = 'color'; picker.value = colors[key]; picker.disabled = loading; picker.setAttribute('aria-label', 'Pick ' + entry[1].toLowerCase());
      function update(commit) {
        var color = input.value.trim();
        if (model.validBrandColor(color)) { input.setCustomValidity(''); input.removeAttribute('aria-invalid'); picker.value = color; editBrand(key, color.toUpperCase(), !commit); }
        else if (commit) { input.setCustomValidity('Use a six-digit hex color, for example #355C4B.'); input.setAttribute('aria-invalid', 'true'); input.reportValidity(); }
      }
      input.addEventListener('input', function () { input.setCustomValidity(''); update(false); }); input.addEventListener('change', function () { update(true); });
      picker.addEventListener('input', function () { input.value = picker.value.toUpperCase(); input.setCustomValidity(''); input.removeAttribute('aria-invalid'); editBrand(key, input.value, true); }); picker.addEventListener('change', function () { history.push(doc); controls(); });
      var wrapper = field(entry[1], input); wrapper.append(picker); wrapper.classList.add('rf-color-field'); list.append(wrapper);
    });
    var reset = node('button', 'Reset to Coastal blue'); reset.type = 'button'; reset.disabled = loading;
    reset.addEventListener('click', function () { var next = model.clone(doc); Object.keys(model.brandDefaults).forEach(function (key) { delete next.settings[key]; }); changeDocument(next); renderBranding(); }); list.append(reset);
  }
  function renderRanges() {
    var select = $('rfEditRange'); select.replaceChildren(); option(select, 'all', 'All screens — base settings');
    doc.ranges.forEach(function (item) { option(select, item.id, item.label + ' · ' + item.min + '–' + (item.max === null ? 'any width' : item.max + 'px')); });
    if (!doc.ranges.some(function (item) { return item.id === range; })) range = 'all';
    select.value = range;
    $('rfRangeHint').textContent = range === 'all' ? 'Base settings apply everywhere. Device settings override only values you change.' : 'Only this screen range changes. Empty fields inherit the original or All screens setting.';
  }
  function renderEdits() {
    var list = $('rfEditedElements'); if (!list) return; list.replaceChildren();
    doc.rules.filter(function (rule) { return rule.page === page || rule.page === '*'; }).forEach(function (rule) {
      var button = node('button', rule.name, 'rf-element-button'); button.type = 'button';
      button.addEventListener('click', function () { shared = rule.page === '*'; $('rfShared').checked = shared; post('select', { selector: rule.selector, scroll: true }); }); list.append(button);
    });
    if (!list.children.length) list.append(node('p', 'No edits on this page yet.', 'rf-help'));
  }
  function renderLayers() {
    var list = $('rfElementList'), search = $('rfElementSearch').value.toLowerCase(); list.replaceChildren();
    elements.filter(function (item) { return (item.name + ' ' + item.tag).toLowerCase().includes(search); }).forEach(function (item) {
      var button = node('button', item.name || item.tag, 'rf-element-button'); button.type = 'button';
      button.setAttribute('aria-pressed', String(Boolean(selection && selection.selector === item.selector)));
      var tag = node('small', item.tag); button.prepend(tag); button.addEventListener('click', function () { post('select', { selector: item.selector, scroll: true }); }); list.append(button);
    });
  }
  function field(label, control, hint) {
    var wrapper = node('div', undefined, 'rf-field'), id = 'rfInput' + ++field.counter;
    control.id = id; control.name = id; var text = node('label', label); text.htmlFor = id; wrapper.append(text, control);
    if (hint) wrapper.append(node('small', hint, 'rf-help')); return wrapper;
  }
  field.counter = 0;
  function group(title, open) { var details = node('details', undefined, 'rf-control-group'); details.open = Boolean(open); details.append(node('summary', title)); var body = node('div', undefined, 'rf-control-body'); details.append(body); $('rfInspectorControls').append(details); return body; }
  function current(area, key) { var rule = selectedRule(); return rule && rule[area] && rule[area][range] && rule[area][range][key]; }
  function styleSelect(body, label, property, choices) {
    var select = node('select'); option(select, '', 'Original / inherited');
    choices.forEach(function (choice) { option(select, Array.isArray(choice) ? choice[0] : choice, Array.isArray(choice) ? choice[1] : choice); });
    select.value = current('styles', property) || '';
    select.addEventListener('change', function () { edit('styles', property, select.value || null); }); body.append(field(label, select));
  }
  function lengthField(body, label, property, unitless) {
    var value = current('styles', property) || '', input = node('input'); input.type = 'text'; input.inputMode = 'decimal'; input.autocomplete = 'off'; input.maxLength = 30; input.value = value;
    input.placeholder = selection.computed[property] || 'Original';
    function update(commit) {
      var raw = input.value.trim(); if (raw && /^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(raw) && !unitless) raw += 'px';
      if (!raw || model.validStyle(property, raw)) { input.setCustomValidity(''); input.removeAttribute('aria-invalid'); edit('styles', property, raw || null, commit); }
      else if (commit) { input.setCustomValidity('Use a number with px, %, rem or vw, or leave empty for the original value.'); input.setAttribute('aria-invalid', 'true'); input.reportValidity(); }
    }
    input.addEventListener('input', function () { input.setCustomValidity(''); update(false); }); input.addEventListener('change', function () { update(true); });
    body.append(field(label, input));
  }
  function colorField(body, label, property) {
    var input = node('input'); input.type = 'text'; input.value = current('styles', property) || ''; input.placeholder = selection.computed[property] || '#202522'; input.autocomplete = 'off';
    input.addEventListener('change', function () { var value = input.value.trim(); if (!value || model.validStyle(property, value)) { input.setCustomValidity(''); edit('styles', property, value || null); } else { input.setCustomValidity('Use a hex color such as #202522, transparent, or leave this empty.'); input.reportValidity(); } });
    var wrap = field(label, input), picker = node('input'); picker.type = 'color'; picker.setAttribute('aria-label', 'Pick ' + label.toLowerCase());
    picker.value = /^#[0-9a-f]{6}$/i.test(input.value) ? input.value : '#202522'; picker.addEventListener('input', function () { input.value = picker.value; edit('styles', property, picker.value, false); }); picker.addEventListener('change', function () { history.push(doc); controls(); }); wrap.append(picker); wrap.classList.add('rf-color-field'); body.append(wrap);
  }
  function contentField(body, label, property, value, multiline) {
    var input = node(multiline ? 'textarea' : 'input'); if (!multiline) input.type = 'text'; else input.rows = 4;
    input.value = current('content', property) === undefined ? value || '' : current('content', property); input.maxLength = property === 'text' ? 10000 : 2000;
    input.addEventListener('input', function () { input.setCustomValidity(''); if (property === 'text' || property === 'alt') edit('content', property, input.value, false); });
    input.addEventListener('change', function () {
      var next = input.value;
      if ((property === 'src' || property === 'href') && next && !model.safeUrl(next, property === 'src')) { input.setCustomValidity('Use an HTTPS photo or a link to a website page.'); input.reportValidity(); return; }
      edit('content', property, property === 'text' || property === 'alt' ? next : next || null);
    }); body.append(field(label, input)); return input;
  }
  function renderInspector() {
    var controlsRoot = $('rfInspectorControls'); controlsRoot.replaceChildren();
    $('rfInspectorEmpty').hidden = Boolean(selection); $('rfSelectionTools').hidden = !selection;
    if (!selection) { $('rfSelectedName').textContent = 'Select something to edit'; return; }
    $('rfSelectedName').textContent = selection.name;
    var parent = $('rfParent'); parent.replaceChildren(); option(parent, '', 'Select a larger container…'); selection.parents.forEach(function (item) { option(parent, item.selector, item.name); });
    var content = group('Text, photo & link', true);
    if (selection.brandLogo) content.append(node('p', 'Change the droplet and lettering in Brand colors on the left. Replacing this image uses the replacement logo’s own colors.', 'rf-help'));
    if (selection.protectedText) content.append(node('p', 'Prices, stock and order details come from Listings and checkout. You can style them here.', 'rf-help'));
    else if (selection.text !== null) contentField(content, 'Text', 'text', selection.text, true);
    else if (!selection.src) content.append(node('p', 'Choose a heading or a smaller text element to edit its wording.', 'rf-help'));
    if (selection.src !== null) {
      var preview = node('img'); preview.className = 'rf-photo-preview'; preview.alt = 'Current selected photo'; preview.src = current('content', 'src') || selection.src; content.append(preview);
      var photo = contentField(content, 'Photo link', 'src', selection.src);
      contentField(content, 'Photo description', 'alt', selection.alt);
      var choose = node('button', 'Choose from photo library', 'btn btn-secondary'); choose.type = 'button';
      choose.addEventListener('click', function () { if (context) context.choosePhoto(function (url) { photo.value = url; edit('content', 'src', url); renderInspector(); }); }); content.append(choose);
      var upload = node('input'); upload.type = 'file'; upload.accept = 'image/jpeg,image/png,image/webp';
      upload.addEventListener('change', async function () {
        var file = upload.files[0], target = selection && { page: targetPage(), selector: selection.selector, name: selection.name, range: range }, version = generation; if (!file || !context || !target) return;
        upload.disabled = true; status('Uploading your photo…');
        try { var url = await context.uploadPhoto(file); if (version !== generation) return; changeDocument(model.edit(doc, target.page, target.selector, target.name, target.range, 'content', 'src', url)); status('Photo uploaded to your draft. Publish when ready.'); if (selection && selection.selector === target.selector) renderInspector(); }
        catch (error) { status(error.message || 'The photo could not upload.', true); } finally { upload.disabled = false; }
      }); content.append(field('Or upload a photo', upload, 'JPG, PNG or WebP · maximum 8 MB'));
    }
    if (selection.href !== null) contentField(content, 'Destination link', 'href', selection.href);
    var spacing = group('Spacing', true), spacingGrid = node('div', undefined, 'rf-field-grid'); spacing.append(node('p', 'Numbers use pixels. You can also type %, rem or vw. Empty means original.', 'rf-help'), spacingGrid);
    [['Inside top', 'padding-top'], ['Inside right', 'padding-right'], ['Inside bottom', 'padding-bottom'], ['Inside left', 'padding-left'], ['Outside top', 'margin-top'], ['Outside right', 'margin-right'], ['Outside bottom', 'margin-bottom'], ['Outside left', 'margin-left'], ['Space between items', 'gap']].forEach(function (item) { lengthField(spacingGrid, item[0], item[1]); });
    var type = group('Typography');
    lengthField(type, 'Text size', 'font-size'); styleSelect(type, 'Font', 'font-family', Object.entries(model.fonts).map(function (entry) { return [entry[1], entry[0]]; }));
    styleSelect(type, 'Weight', 'font-weight', [['400', 'Regular'], ['500', 'Medium'], ['600', 'Semibold'], ['700', 'Bold']]);
    styleSelect(type, 'Style', 'font-style', model.enums['font-style']); lengthField(type, 'Line height (for example 1.4)', 'line-height', true); lengthField(type, 'Letter spacing', 'letter-spacing'); styleSelect(type, 'Alignment', 'text-align', model.enums['text-align']);
    var size = group('Size & layout'), sizeGrid = node('div', undefined, 'rf-field-grid'); size.append(sizeGrid);
    [['Width', 'width'], ['Height', 'height'], ['Maximum width', 'max-width'], ['Minimum height', 'min-height']].forEach(function (item) { lengthField(sizeGrid, item[0], item[1]); });
    styleSelect(size, 'Layout / visibility', 'display', [['block', 'Block'], ['flex', 'Flexible row'], ['grid', 'Grid'], ['none', 'Hidden on this screen range']]);
    styleSelect(size, 'Grid columns', 'grid-template-columns', [1, 2, 3, 4, 5, 6].map(function (count) { return ['repeat(' + count + ', minmax(0, 1fr))', String(count)]; }));
    styleSelect(size, 'Direction', 'flex-direction', model.enums['flex-direction']); styleSelect(size, 'Align items', 'align-items', model.enums['align-items']); styleSelect(size, 'Spread items', 'justify-content', model.enums['justify-content']);
    if (selection.src !== null) { styleSelect(size, 'Photo fit', 'object-fit', model.enums['object-fit']); styleSelect(size, 'Photo shape', 'aspect-ratio', model.enums['aspect-ratio']); }
    var appearance = group('Colors & borders'); colorField(appearance, 'Text color', 'color'); colorField(appearance, 'Background', 'background-color'); colorField(appearance, 'Border color', 'border-color'); lengthField(appearance, 'Rounded corners', 'border-radius'); lengthField(appearance, 'Border thickness', 'border-width'); styleSelect(appearance, 'Border', 'border-style', model.enums['border-style']); styleSelect(appearance, 'Shadow', 'box-shadow', Object.entries(model.shadows).map(function (entry) { return [entry[1], entry[0]]; }));
    var motion = group('Animation'), rule = selectedRule(), value = rule && rule.motion[range] || { preset: '', duration: .7, delay: 0, distance: 18, loop: false };
    var preset = node('select'); option(preset, '', 'Original / inherited'); model.motions.forEach(function (name) { option(preset, name, ({ original: 'Original motion, custom timing', none: 'No animation', fade: 'Fade in', rise: 'Move up', slide: 'Slide in', zoom: 'Soft zoom', float: 'Gentle float' })[name]); }); preset.value = value.preset;
    var duration = node('input'), delay = node('input'), distance = node('input'), loop = node('input');
    [[duration, value.duration, .15, 60, 'any'], [delay, value.delay, 0, 10, 'any'], [distance, value.distance, 0, 200, 'any']].forEach(function (item) { item[0].type = 'number'; item[0].value = item[1]; item[0].min = item[2]; item[0].max = item[3]; item[0].step = item[4]; }); loop.type = 'checkbox'; loop.checked = value.loop;
    function updateMotion() { if (![duration, delay, distance].every(function (input) { return input.reportValidity(); })) return; edit('motion', null, preset.value ? { preset: preset.value, duration: Number(duration.value), delay: Number(delay.value), distance: Number(distance.value), loop: loop.checked } : null); }
    [preset, duration, delay, distance, loop].forEach(function (input) { input.addEventListener('change', updateMotion); });
    motion.append(field('Movement', preset), field('Duration · seconds', duration), field('Start delay · seconds', delay), field('Movement distance · pixels', distance), field('Repeat animation', loop), node('p', 'Uncheck Pause preview motion above to watch it. Reduced-motion preferences are always respected.', 'rf-help'));
    var replay = node('button', 'Replay selected animation'); replay.type = 'button'; replay.addEventListener('click', function () { $('rfPause').checked = false; post('pause', { paused: false }); post('replay'); }); motion.append(replay);
    var position = group('Position · advanced'); styleSelect(position, 'Position mode', 'position', model.enums.position); ['top', 'right', 'bottom', 'left'].forEach(function (key) { lengthField(position, key[0].toUpperCase() + key.slice(1), key); });
  }
  function resizePreview() {
    if (!root) return;
    var available = Math.max(200, $('rfPreviewCanvas').clientWidth - 32), zoom = $('rfZoom').value;
    var scale = zoom === 'fit' ? Math.min(1, available / viewport.width) : Number(zoom);
    frame.style.width = viewport.width + 'px'; frame.style.height = viewport.height + 'px'; frame.style.transform = 'scale(' + scale + ')';
    $('rfFrameSizer').style.width = viewport.width * scale + 'px'; $('rfFrameSizer').style.height = viewport.height * scale + 'px';
    $('rfViewportLabel').textContent = viewport.width + ' × ' + viewport.height + ' · ' + Math.round(scale * 100) + '% preview';
  }
  function loadPage() {
    selection = null; elements = []; frameReady = false; channel = window.crypto.randomUUID();
    var url = new URL('../' + page, document.baseURI); url.searchParams.set('pf_editor', channel);
    frame.src = url.href; $('rfPageSelect').value = page; $('rfPreviewLoading').hidden = false;
    renderInspector(); renderLayers(); renderEdits();
  }
  async function publish() {
    if (saving || !store || loading) return;
    saving = true; controls(); status('Publishing your website design…');
    var snapshot = model.clone(doc), version = generation;
    try {
      var saved = await store.publish(snapshot, baseline);
      if (version !== generation) return;
      try { if (published) localStorage.setItem(draftKey + '.previous', JSON.stringify(published)); } catch (_) { /* Export is also available. */ }
      baseline = latestRow = saved.row; published = saved.document; invalidPublished = false;
      try { localStorage.setItem('rinseform.design.published.v1', JSON.stringify(published)); } catch (_) { /* Not needed for publishing. */ }
      context.onPublished(saved.row); saveLocal(); status(changed() ? 'Published. Newer edits remain in your private draft.' : 'Published. New page loads use this design.');
      $('rfPublishDialog').close();
    } catch (error) { status(error.message, true); $('rfPublishError').textContent = error.message; }
    finally { saving = false; controls(); }
  }
  function mount() {
    root = $('websiteEditorRoot'); if (!root) return;
    root.innerHTML = '<div class="rf-editor"><header class="rf-editor-header"><div><p class="eyebrow">Your website, your controls</p><h2 id="websiteEditorHeading" tabindex="-1">Website editor</h2><p>Click something in the preview to change it. Your edits stay private until you publish.</p></div><span id="rfEditorBadge" class="rf-draft-badge">Loading design</span></header><div class="rf-editor-toolbar"><label>Page<select id="rfPageSelect"></select></label><div class="rf-device-buttons" aria-label="Preview device"><button type="button" data-rf-device="390,844,mobile">Phone</button><button type="button" data-rf-device="768,1024,tablet">Tablet</button><button type="button" data-rf-device="1366,900,desktop" aria-pressed="true">Laptop</button><button type="button" data-rf-device="1920,1080,desktop">Large screen</button></div><label class="rf-dimension">Width<input id="rfPreviewWidth" type="number" min="280" max="4000" value="1366"></label><label class="rf-dimension">Height<input id="rfPreviewHeight" type="number" min="320" max="3000" value="900"></label><label>Zoom<select id="rfZoom"><option value="fit">Fit preview</option><option value="1">100%</option><option value="0.75">75%</option><option value="0.5">50%</option></select></label></div><div class="rf-edit-scope"><label>Apply changes to<select id="rfEditRange"></select></label><details class="rf-custom-range"><summary>Add custom screen range</summary><label>From · px<input id="rfRangeMin" type="number" min="0" max="4000" value="601"></label><label>Up to · px<input id="rfRangeMax" type="number" min="0" max="4000" value="820"></label><button type="button" id="rfAddRange" class="btn btn-secondary">Use range</button></details><p id="rfRangeHint"></p></div><div class="rf-editor-actions"><button type="button" id="rfSelectMode" aria-pressed="true">Select elements</button><button type="button" id="rfInteractMode" aria-pressed="false">Interact with preview</button><label class="rf-check"><input id="rfPause" type="checkbox" checked>Pause preview motion</label><span class="rf-action-spacer"></span><button type="button" id="rfUndo">Undo</button><button type="button" id="rfRedo">Redo</button><button type="button" id="rfPublish" class="rf-publish-button">Publish changes</button></div><p id="rfEditorStatus" class="rf-editor-status" role="status" aria-live="polite">Sign in to load your saved design.</p><div class="rf-editor-workspace"><aside class="rf-layers"><details open><summary>Page elements</summary><label class="visually-hidden" for="rfElementSearch">Find an element</label><input id="rfElementSearch" type="search" placeholder="Find a heading, photo, section…"><div id="rfElementList"></div></details><details open><summary>Edited on this page</summary><div id="rfEditedElements"></div></details><details><summary>Website-wide motion</summary><div id="rfGlobalMotion"></div></details><details><summary>Draft & backup</summary><div class="rf-backup-actions"><button type="button" id="rfExport">Export design backup</button><label class="rf-import-label">Import design backup<input id="rfImport" type="file" accept="application/json,.json"></label><button type="button" id="rfRestore">Restore published design</button><button type="button" id="rfPrevious">Restore previous publication</button><p class="rf-help">Previous-publication backups and private drafts are saved in this browser.</p></div></details></aside><div class="rf-preview-area"><div class="rf-preview-caption"><span id="rfViewportLabel"></span><span>Preview · shopping actions disabled</span></div><div id="rfPreviewCanvas" class="rf-preview-canvas"><p id="rfPreviewLoading" class="rf-preview-loading">Open Website editor after signing in to load the preview.</p><div id="rfFrameSizer"><iframe id="rfSitePreview" title="Editable website preview" sandbox="allow-scripts allow-same-origin" referrerpolicy="same-origin"></iframe></div></div></div><aside class="rf-inspector"><h3 id="rfSelectedName">Select something to edit</h3><p id="rfInspectorEmpty" class="rf-help">Choose a page element from the list, or click a heading, photo, button or section in the preview.</p><div id="rfSelectionTools" hidden><label for="rfParent">Container</label><select id="rfParent"></select><label class="rf-check"><input type="checkbox" id="rfShared">Apply this element on every page</label><button type="button" id="rfResetElement">Reset selected element</button></div><div id="rfInspectorControls"></div></aside></div><footer class="rf-editor-footer"><span id="rfDraftState">Drafts save in this browser</span><span id="rfChangeCount">0 edited elements</span></footer></div><dialog id="rfPublishDialog" class="rf-publish-dialog"><h2>Publish this design?</h2><p>The current draft will become visible to visitors on all affected pages and screen sizes.</p><p id="rfPublishSummary"></p><p id="rfPublishError" class="rf-editor-status is-error" role="status"></p><div><button type="button" id="rfCancelPublish" class="btn btn-secondary">Keep editing</button><button type="button" id="rfConfirmPublish" class="btn btn-primary">Publish website design</button></div></dialog>';
    var headerTools = node('div', undefined, 'rf-editor-header-tools'), expand = node('button', 'Expand editor'); expand.id = 'rfExpand'; expand.type = 'button'; expand.setAttribute('aria-expanded', 'false');
    $('rfEditorBadge').before(headerTools); headerTools.append($('rfEditorBadge'), expand); expand.addEventListener('click', function () { expandEditor(!root.classList.contains('rf-editor-expanded')); });
    frame = $('rfSitePreview'); model.pages.forEach(function (entry) { option($('rfPageSelect'), entry[0], entry[1]); });
    var brandSection = node('details', undefined, 'rf-brand-section'), brandBody = node('div'); brandBody.id = 'rfBrandControls'; brandSection.append(node('summary', 'Brand colors'), brandBody); root.querySelector('.rf-layers').prepend(brandSection);
    renderRanges(); renderInspector(); renderEdits(); resizePreview(); controls();
    $('rfPageSelect').addEventListener('change', function () { page = this.value; loadPage(); saveLocal(); });
    root.querySelectorAll('[data-rf-device]').forEach(function (button) { button.addEventListener('click', function () {
      var values = button.dataset.rfDevice.split(','); viewport.width = Number(values[0]); viewport.height = Number(values[1]); range = values[2];
      $('rfPreviewWidth').value = viewport.width; $('rfPreviewHeight').value = viewport.height;
      root.querySelectorAll('[data-rf-device]').forEach(function (item) { item.setAttribute('aria-pressed', String(item === button)); }); renderRanges(); renderInspector(); resizePreview();
    }); });
    ['rfPreviewWidth', 'rfPreviewHeight'].forEach(function (id) {
      function update() { var input = $(id); if (!input.value || !input.checkValidity()) return; viewport[id === 'rfPreviewWidth' ? 'width' : 'height'] = Number(input.value); root.querySelectorAll('[data-rf-device]').forEach(function (button) { button.setAttribute('aria-pressed', 'false'); }); resizePreview(); }
      $(id).addEventListener('input', update); $(id).addEventListener('change', update);
    });
    $('rfZoom').addEventListener('change', resizePreview);
    $('rfEditRange').addEventListener('change', function () { range = this.value; renderRanges(); renderInspector(); });
    $('rfAddRange').addEventListener('click', function () {
      if (!$('rfRangeMin').reportValidity() || !$('rfRangeMax').reportValidity()) return;
      var min = Number($('rfRangeMin').value), max = Number($('rfRangeMax').value);
      if (max < min) { status('The upper width must be at least the lower width.', true); return; }
      var next = model.clone(doc), id = 'custom-' + min + '-' + max;
      if (!next.ranges.some(function (item) { return item.id === id; })) { if (next.ranges.length >= 15) { status('You can use up to 15 screen ranges.', true); return; } next.ranges.push({ id: id, label: 'Custom ' + min + '–' + max + 'px', min: min, max: max }); }
      range = id; changeDocument(next); viewport.width = Math.max(280, Math.round((min + max) / 2)); $('rfPreviewWidth').value = viewport.width; renderRanges(); renderInspector(); resizePreview();
    });
    $('rfElementSearch').addEventListener('input', renderLayers);
    $('rfParent').addEventListener('change', function () { if (this.value) post('select', { selector: this.value }); });
    $('rfShared').addEventListener('change', function () { shared = this.checked; renderInspector(); });
    $('rfResetElement').addEventListener('click', function () { if (!selection) return; var next = model.clone(doc); next.rules = next.rules.filter(function (rule) { return rule.page !== targetPage() || rule.selector !== selection.selector; }); changeDocument(next); renderInspector(); });
    $('rfSelectMode').addEventListener('click', function () { setPick(true); }); $('rfInteractMode').addEventListener('click', function () { setPick(false); });
    $('rfPause').addEventListener('change', function () { post('pause', { paused: this.checked }); });
    $('rfUndo').addEventListener('click', function () { history.push(doc); doc = history.undo(); changeDocument(doc, false); renderRanges(); renderInspector(); renderGlobalMotion(); });
    $('rfRedo').addEventListener('click', function () { doc = history.redo(); changeDocument(doc, false); renderRanges(); renderInspector(); renderGlobalMotion(); });
    $('rfPublish').addEventListener('click', function () { history.push(doc); $('rfPublishSummary').textContent = doc.rules.length + ' edited elements; ' + Object.keys(doc.settings).length + ' website-wide settings.'; $('rfPublishError').textContent = ''; $('rfPublishDialog').showModal(); });
    $('rfCancelPublish').addEventListener('click', function () { if (!saving) $('rfPublishDialog').close(); }); $('rfConfirmPublish').addEventListener('click', publish);
    $('rfExport').addEventListener('click', function () { var url = URL.createObjectURL(new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' })), link = node('a'); link.href = url; link.download = 'rinseform-design-' + new Date().toISOString().slice(0, 10) + '.json'; link.click(); setTimeout(function () { URL.revokeObjectURL(url); }, 1000); });
    $('rfImport').addEventListener('change', async function () { var file = this.files[0]; this.value = ''; if (!file) return; try { if (file.size > 800000) throw Error('Choose a design backup smaller than 800 KB.'); changeDocument(model.normalize(await file.text(), true)); renderRanges(); renderInspector(); renderGlobalMotion(); status('Backup loaded into your private draft.'); } catch (error) { status(error.message, true); } });
    $('rfRestore').addEventListener('click', function () { if (!published) return; baseline = latestRow; changeDocument(published); renderRanges(); renderInspector(); renderGlobalMotion(); status('Draft restored to the currently published design. Undo can bring your edits back.'); });
    $('rfPrevious').addEventListener('click', function () { try { var value = localStorage.getItem(draftKey + '.previous'); if (!value) throw Error('No previous publication is saved in this browser yet.'); changeDocument(model.normalize(value, true)); renderRanges(); renderInspector(); renderGlobalMotion(); status('Previous publication loaded as a draft. Publish to restore it for visitors.'); } catch (error) { status(error.message, true); } });
    window.addEventListener('message', onMessage); window.addEventListener('resize', resizePreview);
    window.addEventListener('pagehide', saveLocal);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') saveLocal(); });
    if ('ResizeObserver' in window) new ResizeObserver(resizePreview).observe($('rfPreviewCanvas'));
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && root.classList.contains('rf-editor-expanded') && !document.querySelector('dialog[open]')) { expandEditor(false); return; }
      if (root.closest('[hidden]') || !(event.ctrlKey || event.metaKey) || event.target.matches('input,textarea,select,[contenteditable]')) return;
      if (event.key.toLowerCase() === 'z') { event.preventDefault(); $(event.shiftKey ? 'rfRedo' : 'rfUndo').click(); }
    });
  }
  function setPick(enabled) { $('rfSelectMode').setAttribute('aria-pressed', String(enabled)); $('rfInteractMode').setAttribute('aria-pressed', String(!enabled)); post('inspect', { enabled: enabled }); }
  function renderGlobalMotion() {
    var list = $('rfGlobalMotion'); if (!list) return; list.replaceChildren();
    [['introEnabled', 'Play the opening intro'], ['floatingEnabled', 'Float hero products & leaves'], ['parallaxEnabled', 'Scroll depth effect'], ['revealsEnabled', 'Reveal sections on scroll'], ['smoothScrollEnabled', 'Smooth desktop scrolling']].forEach(function (item) {
      var input = node('input'); input.type = 'checkbox'; input.checked = doc.settings[item[0]] !== false;
      input.addEventListener('change', function () { var next = model.clone(doc); next.settings[item[0]] = input.checked; changeDocument(next); }); list.append(field(item[1], input));
    });
  }
  function onMessage(event) {
    var data = event.data;
    if (event.origin !== location.origin || event.source !== frame.contentWindow || !data || data.source !== 'rinseform-preview' || data.channel !== channel) return;
    if (data.type === 'ready') { frameReady = true; $('rfPreviewLoading').hidden = true; post('design', { document: doc }); post('pause', { paused: $('rfPause').checked }); setPick($('rfSelectMode').getAttribute('aria-pressed') === 'true'); }
    if (data.type === 'selected') {
      var previous = selection && selection.selector; selection = data.element;
      if (!selection || !model.validSelector(selection.selector)) { selection = null; return; }
      if (previous !== selection.selector || !$('rfInspectorControls').contains(document.activeElement)) renderInspector(); renderLayers();
    }
    if (data.type === 'layers') { elements = data.elements || []; renderLayers(); }
    if (data.type === 'notice') status(data.message);
    if (data.type === 'navigate' && model.pages.some(function (entry) { return entry[0] === data.destination; })) { page = data.destination; loadPage(); }
  }
  async function connect(next) {
    if (!root) mount(); if (!root) return;
    context = next;
    if (connectedUser === next.userId && store) {
      var row = next.publishedRow;
      if ((row && row.updated_at) !== (latestRow && latestRow.updated_at)) {
        try {
          var clean = row ? model.normalize(row.value, true) : model.empty();
          var hadChanges = changed(); latestRow = row; published = clean;
          if (!hadChanges) { baseline = row; changeDocument(clean); }
          else status('A newer design was loaded. Your draft is kept. Export it, or Restore published design before continuing.', true);
          controls();
        } catch (error) { status(error.message, true); }
      }
      return;
    }
    connectedUser = next.userId; var version = ++generation; loading = true; controls(); store = window.RinseFormDesignStore.create(next.client, model);
    draftKey = 'rinseform.website-draft.v1.' + next.project + '.' + next.userId;
    try {
      var result = await store.load(); if (version !== generation) return;
      baseline = latestRow = result.row; published = result.document; invalidPublished = result.invalid; doc = model.clone(published);
      var saved;
      try { saved = JSON.parse(localStorage.getItem(draftKey) || 'null'); } catch (_) { saved = null; }
      if (saved && saved.document) {
        try {
          doc = model.normalize(saved.document, true);
          if (saved.baseline && (!baseline || saved.baseline.updated_at !== baseline.updated_at)) baseline = saved.baseline;
          if (model.pages.some(function (entry) { return entry[0] === saved.page; })) page = saved.page;
        } catch (_) { saved = null; }
      }
      history = model.history(doc); loading = false; renderRanges(); renderGlobalMotion(); controls(); loadPage(); saveLocal();
      status(invalidPublished ? 'The saved publication is damaged. Original styles are shown. Import a backup or publish this clean design to repair it.' : baseline && latestRow && baseline.updated_at !== latestRow.updated_at ? 'A newer design was published in another tab. Export your draft or Restore published design before publishing.' : 'Ready. Select an element and start editing.', invalidPublished);
    } catch (error) { status(error.message, true); connectedUser = ''; loading = true; controls(); }
  }
  function disconnect() { clearTimeout(storageTimer); if (context) saveLocal(); generation++; connectedUser = ''; context = store = null; draftKey = null; loading = true; if (frame) { expandEditor(false); frameReady = false; frame.src = 'about:blank'; } controls(); }
  window.RinseFormWebsiteEditor = { connect: connect, disconnect: disconnect, resize: resizePreview };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, { once: true }); else mount();
})();
