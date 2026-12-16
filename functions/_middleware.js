// Cloudflare Pages middleware: puts photos saved in Admin > Image editor into the
// page HTML before it reaches the browser, so the first paint already shows them.
//
// Static pages contain each position's original photo. Without this step the
// browser painted those first and swapped in the saved photo 1-2 seconds later.
// _routes.json limits this function to the pages that have editable photos.
import imageUrl from '../assets/pureform-image-url.js';

const DATABASE_TIMEOUT_MS = 1500;
const CONFIG_PATH = '/assets/pureform-supabase-config.js';
// Shown while the browser fetches the list itself; the <noscript> copy and the
// browser script's own timeout make sure photos are never hidden for good.
const PENDING_STYLE = '<style>html[data-pf-images="pending"] img[data-pf-image]{visibility:hidden}</style>' +
  '<noscript><style>html[data-pf-images="pending"] img[data-pf-image]{visibility:visible!important}</style></noscript>';

let configPromise = null;

// Reuse the public browser configuration so the project URL and anon key live in one place.
function loadConfig(env, origin) {
  if (!configPromise) {
    configPromise = env.ASSETS.fetch(new URL(CONFIG_PATH, origin)).then(async (response) => {
      if (!response.ok) throw new Error('Config unavailable');
      const source = await response.text();
      const url = source.match(/\burl:\s*'(https:\/\/[^']+)'/);
      const anonKey = source.match(/\banonKey:\s*'([^']+)'/);
      if (!url || !anonKey) throw new Error('Config incomplete');
      return { url: url[1], anonKey: anonKey[1] };
    }).catch((error) => { configPromise = null; throw error; });
  }
  return configPromise;
}

async function loadOverrides(env, pageUrl) {
  const config = await loadConfig(env, pageUrl.origin);
  const endpoint = new URL('/rest/v1/site_content_blocks', config.url);
  endpoint.searchParams.set('select', 'key,value');
  endpoint.searchParams.set('key', 'like.image.*');
  // Always read fresh rows: a save in the admin shows on the very next page load.
  const response = await fetch(endpoint, {
    headers: { apikey: config.anonKey, Authorization: 'Bearer ' + config.anonKey, Accept: 'application/json' },
    signal: AbortSignal.timeout(DATABASE_TIMEOUT_MS)
  });
  if (!response.ok) throw new Error('Image settings unavailable');
  // Relative "assets/..." values resolve from the site root, as in the browser.
  return imageUrl.overridesFromRows(await response.json(), pageUrl.origin + '/');
}

function attributeFor(tagName) {
  if (tagName === 'source') return 'srcset';
  if (tagName === 'image') return 'href';
  return 'src';
}

function rewrite(response, overrides) {
  const hero = [];
  if (overrides && overrides['hero-background']) hero.push('--studio-background:url(' + JSON.stringify(overrides['hero-background']) + ')');
  if (overrides && overrides['hero-background-mobile']) hero.push('--studio-background-mobile:url(' + JSON.stringify(overrides['hero-background-mobile']) + ')');

  let rewriter = new HTMLRewriter()
    .on('html', {
      element(element) { element.setAttribute('data-pf-images', overrides ? 'server' : 'pending'); }
    });

  if (!overrides) {
    return rewriter.on('head', { element(element) { element.append(PENDING_STYLE, { html: true }); } }).transform(response);
  }

  // "<" is escaped so a saved value can never close the script element.
  const json = JSON.stringify(overrides).replace(/</g, '\\u003c');
  rewriter = rewriter
    .on('head', {
      element(element) { element.append('<script type="application/json" id="pf-image-overrides">' + json + '</script>', { html: true }); }
    })
    .on('[data-pf-image]', {
      element(element) {
        const url = overrides[element.getAttribute('data-pf-image')];
        if (!url) return;
        const tagName = element.tagName.toLowerCase();
        const attribute = attributeFor(tagName);
        if (tagName === 'img') {
          // Same as the browser script: the original stays available if the saved photo fails.
          element.setAttribute('data-pf-fallback', element.getAttribute('src') || '');
          element.removeAttribute('srcset');
        }
        element.setAttribute(attribute, url);
      }
    });

  if (hero.length) {
    rewriter = rewriter.on('.home-hero-scene', {
      element(element) {
        const style = element.getAttribute('style');
        element.setAttribute('style', (style ? style.replace(/;?\s*$/, ';') : '') + hero.join(';'));
      }
    });
  }
  return rewriter.transform(response);
}

export async function onRequest(context) {
  const { request, env } = context;
  if (request.method !== 'GET') return context.next();

  const pageUrl = new URL(request.url);
  // Start the database read while the static page is being fetched.
  const overridesPromise = loadOverrides(env, pageUrl).catch(() => null);

  // Ask for the full page, never a 304: the photo list can change while the file does not.
  const headers = new Headers(request.headers);
  headers.delete('If-None-Match');
  headers.delete('If-Modified-Since');
  const response = await context.next(new Request(request, { headers }));

  const type = response.headers.get('Content-Type') || '';
  if (response.status !== 200 || !type.includes('text/html')) return response;

  const transformed = rewrite(response, await overridesPromise);
  const output = new Response(transformed.body, transformed);
  // The rewritten page depends on database data, so it must not be revalidated by file hash.
  output.headers.delete('ETag');
  output.headers.delete('Last-Modified');
  output.headers.delete('Content-Length');
  output.headers.set('Cache-Control', 'no-cache');
  return output;
}
