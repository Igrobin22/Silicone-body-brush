(function (root) {
  'use strict';
  function create(client, model) {
    async function load() {
      var result = await client.from('site_content_blocks').select('id,key,value,updated_at').eq('key', model.key).maybeSingle();
      if (result.error) throw new Error('The saved website design could not be loaded. Try Refresh.');
      try { return { row: result.data || null, document: result.data ? model.normalize(result.data.value, true) : model.empty(), invalid: false }; }
      catch (_) { return { row: result.data, document: model.empty(), invalid: true }; }
    }
    async function publish(document, baseline) {
      var clean = model.normalize(document, true);
      var payload = { key: model.key, label: 'Website design — published', block_type: 'json', value: JSON.stringify(clean) };
      var query = baseline
        ? client.from('site_content_blocks').update(payload).eq('id', baseline.id).eq('updated_at', baseline.updated_at)
        : client.from('site_content_blocks').insert(payload);
      var result = await query.select('id,key,value,updated_at').single();
      if (result.error || !result.data) {
        if (!result.data && (!result.error || ['23505', 'PGRST116'].indexOf(result.error.code) !== -1)) throw new Error('Another admin or tab published a design. Export your draft, then Refresh to load the latest version. Your draft has been kept.');
        throw new Error('Publishing failed. Check your admin connection and try again. Your draft has been kept.');
      }
      return { row: result.data, document: model.normalize(result.data.value, true) };
    }
    return { load: load, publish: publish };
  }
  root.RinseFormDesignStore = { create: create };
  if (typeof module !== 'undefined' && module.exports) module.exports = { create: create };
}(typeof window === 'undefined' ? globalThis : window));
