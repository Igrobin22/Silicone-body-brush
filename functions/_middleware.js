// Cloudflare Pages middleware: puts photos saved in Admin > Image editor and the
// product listings (Admin > Listings) into the page HTML before it reaches the
// browser, so the first paint already shows the admin's photos.
//
// Static pages contain each position's original photo and built-in product cards.
// Without this step the browser painted those first and swapped in the saved
// photos 1-2 seconds later. _routes.json limits this function to those pages.
import imageUrl from '../assets/pureform-image-url.js';

const DATABASE_TIMEOUT_MS = 1500;
const CONFIG_PATH = '/assets/pureform-supabase-config.js';
// Same query as assets/pureform-public-catalog.js, so the browser can use the rows as-is.
const LISTING_FIELDS = 'id,slug,name,description,price,discount,discount_mode,discount_starts_at,discount_ends_at,inventory_quantity,inventory_status,visible,photo_urls,sort_order,updated_at';
const LISTING_SLUGS = {
  'pureform-4pc-set-grey': 'pureform-4pc-set-grey',
  'pureform-4pc-set-black': 'pureform-4pc-set-black',
  'pureform-4pc-set-pink': 'pureform-4pc-set-pink',
  'grey-4-piece-silicone-brush-set': 'pureform-4pc-set-grey',
  'black-4-piece-silicone-brush-set': 'pureform-4pc-set-black',
  'pink-4-piece-silicone-brush-set': 'pureform-4pc-set-pink'
};
// Shown while the browser fetches the list itself; the <noscript> copy and the
// browser script's own timeout make sure photos are never hidden for good.
const PENDING_STYLE = '<style>html[data-pf-images="pending"] img[data-pf-image]{visibility:hidden}</style>' +
  '<noscript><style>html[data-pf-images="pending"] img[data-pf-image]{visibility:visible!important}</style></noscript>';
const CATALOG_PENDING_STYLE = '<style>html[data-pf-catalog="pending"] [data-pf-catalog-grid] img{visibility:hidden}</style>' +
  '<noscript><style>html[data-pf-catalog="pending"] [data-pf-catalog-grid] img{visibility:visible!important}</style></noscript>';

// Link previews: chat apps and social networks read the HTML without running scripts,
// so a shared product link gets its own color's title, text and photo here.
const SHARE_COLORS = { grey: 'Grey', black: 'Black', pink: 'Pink' };

function sharePreview(pageUrl) {
  if (!/^\/pureform-product-detail(\.html)?$/.test(pageUrl.pathname)) return null;
  const id = pageUrl.searchParams.get('product') || pageUrl.searchParams.get('bundle') || '';
  const slug = Object.hasOwn(LISTING_SLUGS, id) ? LISTING_SLUGS[id] : id;
  const key = slug.replace(/^pureform-4pc-set-/, '');
  if (!Object.hasOwn(SHARE_COLORS, key)) return null;
  const color = SHARE_COLORS[key];
  return {
    'og:title': color + ' 4-Piece Silicone Shower Set | RinseForm',
    'og:description': 'The RinseForm set in ' + color + ': back scrubber, body brush, scalp massager and face brush, with UAE delivery.',
    'og:image': '/assets/share/' + key + '-set.jpg',
    'og:image:alt': color + ' four-piece silicone shower set',
    'og:url': '/pureform-product-detail?product=pureform-4pc-set-' + key
  };
}

// Project notes, tests and scripts are in the repository but are not website pages.
// _routes.json sends these addresses here; everything else there is a real page.
const PRIVATE_PATHS = /^\/(?:(?:tests|supabase|tools|functions|\.vscode)(?:\/|$)|\.gitignore$|_routes\.json$|[^/]+\.(?:md|bat|vbs)$)/i;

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

function restHeaders(config) {
  return { apikey: config.anonKey, Authorization: 'Bearer ' + config.anonKey, Accept: 'application/json' };
}

async function loadCatalog(env, pageUrl) {
  const config = await loadConfig(env, pageUrl.origin);
  const endpoint = new URL('/rest/v1/site_listings', config.url);
  endpoint.searchParams.set('select', LISTING_FIELDS);
  endpoint.searchParams.set('slug', 'in.(' + Object.keys(LISTING_SLUGS).join(',') + ')');
  endpoint.searchParams.set('visible', 'eq.true');
  endpoint.searchParams.set('order', 'sort_order.asc,name.asc');
  const salesRequest = fetch(new URL('/rest/v1/rpc/get_public_sales_totals', config.url), {
    method: 'POST',
    headers: { ...restHeaders(config), 'Content-Type': 'application/json' },
    body: '{}',
    signal: AbortSignal.timeout(DATABASE_TIMEOUT_MS)
  }).then((response) => (response.ok ? response.json() : null)).catch(() => null);
  const response = await fetch(endpoint, { headers: restHeaders(config), signal: AbortSignal.timeout(DATABASE_TIMEOUT_MS) });
  if (!response.ok) throw new Error('Listings unavailable');
  const listings = await response.json();
  if (!Array.isArray(listings)) throw new Error('Listings unavailable');
  const sales = await salesRequest;
  return { listings, sales: Array.isArray(sales) ? sales : null };
}

// The first photo of each visible listing, delivered as the catalog script does.
function listingPhotos(listings) {
  const photos = {};
  listings.forEach((row) => {
    const slug = row && LISTING_SLUGS[row.slug];
    if (!slug || photos[slug] || row.visible === false || !Array.isArray(row.photo_urls)) return;
    const first = row.photo_urls.find((value) => typeof value === 'string' && value);
    if (first && imageUrl.safePhotoUrl(first, 'https://invalid.test/')) photos[slug] = imageUrl.listingPhotoUrl(first);
  });
  return photos;
}

function scriptJson(id, value) {
  // "<" is escaped so a saved value can never close the script element.
  return '<script type="application/json" id="' + id + '">' + JSON.stringify(value).replace(/</g, '\\u003c') + '</script>';
}

function attributeFor(tagName) {
  if (tagName === 'source') return 'srcset';
  if (tagName === 'image') return 'href';
  return 'src';
}

function rewrite(response, overrides, catalog, share) {
  const hero = [];
  if (overrides && overrides['hero-background']) hero.push('--studio-background:url(' + JSON.stringify(overrides['hero-background']) + ')');
  if (overrides && overrides['hero-background-mobile']) hero.push('--studio-background-mobile:url(' + JSON.stringify(overrides['hero-background-mobile']) + ')');

  let rewriter = new HTMLRewriter()
    .on('html', {
      element(element) {
        element.setAttribute('data-pf-images', overrides ? 'server' : 'pending');
        element.setAttribute('data-pf-catalog', catalog ? 'server' : 'pending');
      }
    })
    .on('head', {
      element(element) {
        element.append(
          (overrides ? scriptJson('pf-image-overrides', overrides) : PENDING_STYLE) +
          (catalog ? scriptJson('pf-catalog-data', catalog) : CATALOG_PENDING_STYLE),
          { html: true }
        );
      }
    });

  if (share) {
    rewriter = rewriter.on('link[rel="canonical"]', {
      element(element) {
        element.setAttribute('href', new URL(share['og:url'], element.getAttribute('href')).href);
      }
    });
    rewriter = rewriter.on('meta[property^="og:"]', {
      element(element) {
        const value = share[element.getAttribute('property')];
        if (!value) return;
        // Paths keep the site address already written in the page.
        element.setAttribute('content', value[0] === '/' ? new URL(value, element.getAttribute('content')).href : value);
      }
    });
  }

  if (catalog) {
    const photos = listingPhotos(catalog.listings);
    rewriter = rewriter.on('img[data-pf-listing-photo]', {
      element(element) {
        const url = photos[element.getAttribute('data-pf-listing-photo')];
        if (!url) return;
        element.setAttribute('data-pf-fallback', element.getAttribute('src') || '');
        element.removeAttribute('srcset');
        element.setAttribute('src', url);
      }
    });
  }

  if (!overrides) return rewriter.transform(response);

  rewriter = rewriter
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
  const pageUrl = new URL(request.url);
  if (PRIVATE_PATHS.test(pageUrl.pathname)) {
    const missing = await env.ASSETS.fetch(new URL('/404', pageUrl.origin));
    return new Response(missing.body, { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' } });
  }
  if (request.method !== 'GET') return context.next();

  // Start the database reads while the static page is being fetched.
  const overridesPromise = loadOverrides(env, pageUrl).catch(() => null);
  const catalogPromise = loadCatalog(env, pageUrl).catch(() => null);

  // Ask for the full page, never a 304: the photo list can change while the file does not.
  const headers = new Headers(request.headers);
  headers.delete('If-None-Match');
  headers.delete('If-Modified-Since');
  const response = await context.next(new Request(request, { headers }));

  const type = response.headers.get('Content-Type') || '';
  if (response.status !== 200 || !type.includes('text/html')) return response;

  const [overrides, catalog] = await Promise.all([overridesPromise, catalogPromise]);
  const transformed = rewrite(response, overrides, catalog, sharePreview(pageUrl));
  const output = new Response(transformed.body, transformed);
  // The rewritten page depends on database data, so it must not be revalidated by file hash.
  output.headers.delete('ETag');
  output.headers.delete('Last-Modified');
  output.headers.delete('Content-Length');
  output.headers.set('Cache-Control', 'no-cache');
  return output;
}
