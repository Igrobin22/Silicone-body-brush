(function () {
  'use strict';

  // Keep in step with LISTING_FIELDS in functions/_middleware.js.
  var LISTING_FIELDS = 'id,slug,name,description,price,discount,discount_mode,discount_starts_at,discount_ends_at,inventory_quantity,inventory_status,visible,photo_urls,sort_order,updated_at';
  var OFFICIAL_SLUGS = [
    'pureform-4pc-set-grey',
    'pureform-4pc-set-black',
    'pureform-4pc-set-pink'
  ];
  var LEGACY_SLUG_ALIASES = {
    'grey-4-piece-silicone-brush-set': 'pureform-4pc-set-grey',
    'black-4-piece-silicone-brush-set': 'pureform-4pc-set-black',
    'pink-4-piece-silicone-brush-set': 'pureform-4pc-set-pink'
  };
  var QUERY_SLUGS = OFFICIAL_SLUGS.concat(Object.keys(LEGACY_SLUG_ALIASES));
  var DEFAULT_SLUG = OFFICIAL_SLUGS[0];
  var config = window.PUREFORM_SUPABASE_CONFIG || {};
  // Card photo descriptions; the product name is the card title.
  var CARD_ALT = { Grey: 'Grey four-piece silicone bath set', Black: 'Black four-piece silicone bath set', Pink: 'Bright pink four-piece silicone bath set' };
  var greyPhotos = [
    'https://res.cloudinary.com/dqjilscgl/image/upload/f_auto,q_auto,w_1200/silicone_set_grey',
    'https://res.cloudinary.com/dqjilscgl/image/upload/f_auto,q_auto,w_1200/01_Front_Hero_hmq58x',
    'https://res.cloudinary.com/dqjilscgl/image/upload/f_auto,q_auto,w_1200/11_Your_Chosen_Closeup_djpn0z',
    'https://res.cloudinary.com/dqjilscgl/image/upload/f_auto,q_auto,w_1200/body_pad_03_Front_Right_Quarter',
    'https://res.cloudinary.com/dqjilscgl/image/upload/f_auto,q_auto,w_1200/body_pad_08_Hanging_Slot_Detail',
    'https://res.cloudinary.com/dqjilscgl/image/upload/f_auto,q_auto,w_1200/scalp_massager_01_Front_Hero',
    'https://res.cloudinary.com/dqjilscgl/image/upload/f_auto,q_auto,w_1200/scalp_massager_09_Grip_Gap_Detail',
    'https://res.cloudinary.com/dqjilscgl/image/upload/f_auto,q_auto,w_1200/hex_scrubber_01_Front_Hero',
    'https://res.cloudinary.com/dqjilscgl/image/upload/f_auto,q_auto,w_1200/hex_scrubber_08_Bare_Rim_Corner_Detail'
  ];
  // Square crops keep each tool large in the small product-detail slots.
  var greyToolPhotos = [
    'https://res.cloudinary.com/dqjilscgl/image/upload/c_crop,g_center,w_2000,h_2000/f_auto,q_auto,w_800/03_Front_Right_Quarter_jefcxf',
    'https://res.cloudinary.com/dqjilscgl/image/upload/c_crop,g_center,w_1200,h_1200/f_auto,q_auto,w_800/body_pad_01_Front_Hero',
    'https://res.cloudinary.com/dqjilscgl/image/upload/c_crop,g_center,w_1100,h_1100/f_auto,q_auto,w_800/scalp_massager_03_Front_Low',
    'https://res.cloudinary.com/dqjilscgl/image/upload/c_crop,g_center,w_1000,h_1000/f_auto,q_auto,w_800/hex_scrubber_06_Face_On_Inspection'
  ];
  var blackPhotos = [
    'https://res.cloudinary.com/dqjilscgl/image/upload/f_auto,q_auto,w_1200/silicone_set_black',
    'https://res.cloudinary.com/dqjilscgl/image/upload/v1792821849/b_handle_2_tphvrt.png',
    'https://res.cloudinary.com/dqjilscgl/image/upload/v1792821853/b_head_2_o21dux.jpg',
    'https://res.cloudinary.com/dqjilscgl/image/upload/v1792821851/b_head_1_jz208y.jpg',
    'https://res.cloudinary.com/dqjilscgl/image/upload/v1792821846/b_handle_1_wo3prl.jpg',
    'https://res.cloudinary.com/dqjilscgl/image/upload/v1792821842/b_body_l5gx9z.jpg',
    'https://res.cloudinary.com/dqjilscgl/image/upload/v1792821844/b_face_1_xnh9qv.jpg'
  ];
  var pinkPhotos = [
    'https://res.cloudinary.com/dqjilscgl/image/upload/f_auto,q_auto,w_1200/silicone_set_pink_hot',
    'https://res.cloudinary.com/dqjilscgl/image/upload/v1780227619/p_handle_1_crtic9.png',
    'https://res.cloudinary.com/dqjilscgl/image/upload/v1780227619/p_handle_2_komo0m.png',
    'https://res.cloudinary.com/dqjilscgl/image/upload/v1780227617/p_face_1_f4vdyz.png',
    'https://res.cloudinary.com/dqjilscgl/image/upload/v1780227619/p_face_2_yoirlr.png',
    'https://res.cloudinary.com/dqjilscgl/image/upload/v1780227616/p_body_1_kgg059.png',
    'https://res.cloudinary.com/dqjilscgl/image/upload/v1780227617/p_body_2_lv1x37.png',
    'https://res.cloudinary.com/dqjilscgl/image/upload/v1780227620/p_head_2_vtl4pl.png',
    'https://res.cloudinary.com/dqjilscgl/image/upload/v1780227619/p_head_1_yquyts.png'
  ];

  var fallbackListings = [
    {
      slug: 'pureform-4pc-set-grey',
      name: 'Grey 4-Piece Silicone Brush Set',
      description: 'A complete RinseForm silicone brush set in Grey, made for smoother cleansing, easier reach, and a fresher post-shower feel.',
      price: 80,
      discount: 0,
      discount_mode: 'ongoing',
      inventory_quantity: 24,
      inventory_status: 'in_stock',
      inventory_note: 'Grey set / 4 tools',
      visible: true,
      photo_urls: greyPhotos,
      sort_order: 1
    },
    {
      slug: 'pureform-4pc-set-black',
      name: 'Black 4-Piece Silicone Brush Set',
      description: 'The same four-piece RinseForm shower routine in a clean Black finish, including back, body, scalp, and face tools.',
      price: 70,
      discount: 0,
      discount_mode: 'ongoing',
      inventory_quantity: 18,
      inventory_status: 'in_stock',
      inventory_note: 'Black set / 4 tools',
      visible: true,
      photo_urls: blackPhotos,
      sort_order: 2
    },
    {
      slug: 'pureform-4pc-set-pink',
      name: 'Pink 4-Piece Silicone Brush Set',
      description: 'A softer Pink finish for the same complete face, scalp, body, and back silicone cleansing routine.',
      price: 80,
      discount: 0,
      discount_mode: 'ongoing',
      inventory_quantity: 12,
      inventory_status: 'low_stock',
      inventory_note: 'Pink set / 4 tools',
      visible: true,
      photo_urls: pinkPhotos,
      sort_order: 3
    }
  ];

  var state = {
    listings: normalizeListings(fallbackListings),
    source: 'fallback',
    ready: false,
    sales: null
  };
  var refreshPromise = null;

  function toNumber(value, fallback) {
    var numeric = Number(value);
    return Number.isFinite(numeric) ? numeric : fallback;
  }

  function formatAED(amount) {
    return 'AED ' + (toNumber(amount, 0)).toFixed(2);
  }

  function canonicalSlug(value) {
    var slug = String(value || '').trim();
    return LEGACY_SLUG_ALIASES[slug] || slug;
  }

  function canonicalSlugForColor(color) {
    if (color === 'Pink') return 'pureform-4pc-set-pink';
    if (color === 'Black') return 'pureform-4pc-set-black';
    return 'pureform-4pc-set-grey';
  }

  function colorFromSlug(slug, name) {
    var source = String(slug || name || '').toLowerCase();
    if (source.indexOf('pink') !== -1) return 'Pink';
    if (source.indexOf('black') !== -1) return 'Black';
    return 'Grey';
  }

  function swatchForColor(color) {
    if (color === 'Pink') return 'linear-gradient(135deg, #f7709f, #ec2b71)';
    if (color === 'Black') return 'linear-gradient(135deg, #5b5b5b, #070707)';
    return 'linear-gradient(135deg, #eeeeea, #868681)';
  }

  function fallbackPhotosForSlug(slug) {
    slug = canonicalSlug(slug);
    if (slug === 'pureform-4pc-set-pink') return pinkPhotos.slice();
    if (slug === 'pureform-4pc-set-black') return blackPhotos.slice();
    return greyPhotos.slice();
  }

  function toolPhotosForColor(color) {
    var photos = color === 'Black' ? [blackPhotos[4], blackPhotos[5], blackPhotos[3], blackPhotos[6]]
      : color === 'Pink' ? [pinkPhotos[1], pinkPhotos[5], pinkPhotos[8], pinkPhotos[3]]
      : greyToolPhotos;
    return photos.map(storefrontPhotoUrl);
  }

  function storefrontPhotoUrl(value) {
    try {
      var url = new URL(value);
      var rawUpload = /^(\/[^/]+\/image\/upload\/)(v\d+\/)/;
      if (url.protocol !== 'https:' || url.hostname !== 'res.cloudinary.com' || url.username || url.password || url.port || url.search || url.hash || !rawUpload.test(url.pathname)) return value;
      // Preserve admin originals and existing transformations; limit delivery without cropping.
      url.pathname = url.pathname.replace(rawUpload, '$1f_auto,q_auto,c_limit,w_1400/$2');
      return url.href;
    } catch (_error) {
      return value;
    }
  }

  function isDiscountActive(item) {
    var discount = toNumber(item && item.discount, 0);
    var now;
    var starts;
    var ends;

    if (!discount || discount <= 0) {
      return false;
    }

    if ((item.discount_mode || 'ongoing') !== 'fixed') {
      return true;
    }

    now = Date.now();
    starts = item.discount_starts_at ? Date.parse(item.discount_starts_at) : NaN;
    ends = item.discount_ends_at ? Date.parse(item.discount_ends_at) : NaN;

    if (Number.isFinite(starts) && now < starts) {
      return false;
    }

    if (Number.isFinite(ends) && now > ends) {
      return false;
    }

    return true;
  }

  function salePrice(item) {
    var price = toNumber(item && item.price, 0);
    var discount = isDiscountActive(item) ? Math.min(100, Math.max(0, toNumber(item.discount, 0))) : 0;
    // Match the checkout server: round each unit to fils before multiplying quantities.
    return Math.round(Math.max(0, price * (1 - discount / 100)) * 100) / 100;
  }

  function normalizeListing(item) {
    var rawSlug = String(item && item.slug || '').trim();
    var color = colorFromSlug(rawSlug, item && item.name);
    var slug = canonicalSlug(rawSlug) || canonicalSlugForColor(color);
    var photos = Array.isArray(item && item.photo_urls) ? item.photo_urls.filter(Boolean) : [];
    var regularPrice = toNumber(item && item.price, 0);
    var activeDiscount = isDiscountActive(item);
    var activePrice = salePrice(item);
    var inventoryStatus = String(item && item.inventory_status || 'in_stock');
    var inventoryQuantity = Math.max(0, parseInt(item && item.inventory_quantity, 10) || 0);

    if (!photos.length) {
      photos = fallbackPhotosForSlug(slug);
    }
    photos = photos.map(storefrontPhotoUrl);

    return {
      id: slug,
      slug: slug,
      sourceSlug: rawSlug,
      name: String(item && item.name || color + ' 4-Piece Silicone Brush Set').trim().replace(/\bPureForm\b/g, 'RinseForm'),
      description: String(item && item.description || '').trim().replace(/\bPureForm\b/g, 'RinseForm'),
      lead: String(item && item.description || '').trim().replace(/\bPureForm\b/g, 'RinseForm'),
      regularPrice: regularPrice,
      price: activePrice,
      discount: toNumber(item && item.discount, 0),
      discountActive: activeDiscount,
      priceText: formatAED(activePrice),
      regularPriceText: formatAED(regularPrice),
      discountLabel: activeDiscount ? Math.round(toNumber(item.discount, 0)) + '% off' : '',
      discount_mode: item && item.discount_mode || 'ongoing',
      discount_starts_at: item && item.discount_starts_at || null,
      discount_ends_at: item && item.discount_ends_at || null,
      inventory_quantity: inventoryQuantity,
      inventory_status: inventoryStatus,
      inventoryStatusText: inventoryQuantity <= 0 || inventoryStatus === 'out_of_stock'
        ? 'Out of stock'
        : inventoryQuantity <= 5 ? 'Only ' + inventoryQuantity + ' left' : 'In stock',
      visible: item ? item.visible !== false : true,
      images: photos,
      toolImages: toolPhotosForColor(color),
      imageFallback: 'assets/products/' + color.toLowerCase() + '-main.webp',
      image: photos[0],
      imageAlt: CARD_ALT[color] || '',
      meta: color + ' set / 4 tools',
      tag: color + ' Set',
      color: color,
      swatch: swatchForColor(color),
      sort_order: toNumber(item && item.sort_order, OFFICIAL_SLUGS.indexOf(slug) + 1),
      fit: [
        'Complete 4-piece set for face, scalp, body, and back care.',
        'Soft silicone bristles rinse clean after use.',
        'Free UAE delivery with 2+ sets. One set: AED 10 delivery.'
      ]
    };
  }

  function normalizeListings(items) {
    var bySlug = Object.create(null);

    (items || []).forEach(function (item) {
      var slug = canonicalSlug(item && item.slug);
      if (!item || OFFICIAL_SLUGS.indexOf(slug) === -1 || item.visible === false) {
        return;
      }

      if (!bySlug[slug] || shouldPreferListing(item, bySlug[slug])) {
        bySlug[slug] = item;
      }
    });

    return OFFICIAL_SLUGS
      .map(function (slug) { return bySlug[slug]; })
      .filter(Boolean)
      .map(normalizeListing)
      .sort(function (a, b) {
        return toNumber(a.sort_order, OFFICIAL_SLUGS.indexOf(a.slug) + 1) - toNumber(b.sort_order, OFFICIAL_SLUGS.indexOf(b.slug) + 1);
      });
  }

  function listingUpdatedTime(item) {
    var time = Date.parse(item && item.updated_at || '');
    return Number.isFinite(time) ? time : 0;
  }

  function shouldPreferListing(candidate, existing) {
    var candidateUpdated = listingUpdatedTime(candidate);
    var existingUpdated = listingUpdatedTime(existing);
    var candidateSlug = String(candidate && candidate.slug || '').trim();
    var existingSlug = String(existing && existing.slug || '').trim();
    var candidateIsCanonical = candidateSlug === canonicalSlug(candidateSlug);
    var existingIsCanonical = existingSlug === canonicalSlug(existingSlug);

    if (candidateUpdated !== existingUpdated) {
      return candidateUpdated > existingUpdated;
    }

    if (candidateIsCanonical !== existingIsCanonical) {
      return candidateIsCanonical;
    }

    return toNumber(candidate && candidate.sort_order, 9999) < toNumber(existing && existing.sort_order, 9999);
  }

  function listingsToCatalog(listings) {
    return listings.reduce(function (catalog, item) {
      catalog[item.id] = item;
      return catalog;
    }, {});
  }

  function getListingsSync() {
    return state.listings.slice();
  }

  function getCatalogSync() {
    return listingsToCatalog(state.listings);
  }

  function getProduct(id) {
    var catalog = getCatalogSync();
    return catalog[id] || catalog[DEFAULT_SLUG] || state.listings[0] || null;
  }

  function createElement(tag, className, text) {
    var element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function appendPrice(parent, item, strongClass) {
    var price = createElement('strong', strongClass || '', item.priceText);
    parent.appendChild(price);
  }

  // Card facts shared by every set: real specifications and the store's delivery rule
  // (AED 10 for one set, free for two or more; 2-3 working days within the UAE).
  var CARD_FEATURES = '4 pieces \u00b7 Silicone \u00b7 Back, body, face & scalp';
  var CARD_DELIVERY_LEAD = 'Free UAE delivery';
  var CARD_DELIVERY_REST = ' on 2+ sets \u00b7 2\u20133 working days';
  var LOW_STOCK_UNDER = 5;

  // Amazon-style price: small currency, large whole number, small decimals.
  // Screen readers hear the plain price once.
  function appendCardPrice(parent, amount, className) {
    var text = formatAED(amount);
    var parts = toNumber(amount, 0).toFixed(2).split('.');
    var price = createElement('span', className || 'pf-card-price');
    var spoken = createElement('span', 'sr-only', text);
    var visual = createElement('span', 'pf-card-price-visual');
    visual.setAttribute('aria-hidden', 'true');
    visual.appendChild(createElement('span', 'pf-card-price-currency', 'AED'));
    visual.appendChild(createElement('span', 'pf-card-price-whole', parts[0]));
    visual.appendChild(createElement('span', 'pf-card-price-fraction', '.' + parts[1]));
    price.appendChild(spoken);
    price.appendChild(visual);
    parent.appendChild(price);
  }

  function cardDiscountPercent(item) {
    if (!item.discountActive || !(item.regularPrice > item.price)) return 0;
    return Math.round((1 - item.price / item.regularPrice) * 100);
  }

  function lowStockText(item) {
    if (state.source !== 'supabase' || item.inventory_status === 'out_of_stock') return '';
    return item.inventory_quantity > 0 && item.inventory_quantity < LOW_STOCK_UNDER ? 'Only ' + item.inventory_quantity + ' left' : '';
  }

  function inventoryBadgeText(item) {
    if (item.inventory_quantity <= 0 || item.inventory_status === 'out_of_stock') return 'Out of stock';
    return 'In stock';
  }

  function liveStatusText(item, withoutStock) {
    if (state.source !== 'supabase') return '';
    var parts = [];
    if (!withoutStock && item.inventory_quantity > 0 && item.inventory_quantity <= 4 && item.inventory_status !== 'out_of_stock') {
      parts.push('Only ' + item.inventory_quantity + ' left');
    }
    var sales = state.sales && state.sales[item.id];
    if (sales && sales.total_sold > 0) parts.push(sales.total_sold + ' sold');
    if (sales && sales.sold_this_week > 0) parts.push(sales.sold_this_week + ' this week');
    return parts.join(' / ');
  }

  function appendLiveStatus(parent, item, withoutStock) {
    var status = createElement('p', 'pf-live-product-status', liveStatusText(item, withoutStock));
    status.setAttribute('data-pf-live-status', item.id);
    if (withoutStock) status.setAttribute('data-pf-live-without-stock', 'true');
    status.hidden = !status.textContent;
    parent.appendChild(status);
  }

  function updateLiveStatus() {
    document.querySelectorAll('[data-pf-live-status]').forEach(function (node) {
      var item = state.listings.find(function (listing) { return listing.id === node.getAttribute('data-pf-live-status'); });
      node.textContent = item ? liveStatusText(item, node.getAttribute('data-pf-live-without-stock') === 'true') : '';
      node.hidden = !node.textContent;
    });
    document.querySelectorAll('[data-pf-stock-warning]').forEach(function (node) {
      var item = state.listings.find(function (listing) { return listing.id === node.getAttribute('data-pf-stock-warning'); });
      node.textContent = item ? lowStockText(item) : '';
      node.hidden = !node.textContent;
    });
    document.querySelectorAll('[data-pf-product]').forEach(function (node) {
      var item = state.listings.find(function (listing) { return listing.id === node.getAttribute('data-pf-product'); });
      var badge = node.querySelector('.pf-listing-badge');
      var button = node.querySelector('.pf-listing-add');
      if (item && badge) badge.textContent = inventoryBadgeText(item);
      if (item && button) {
        button.disabled = item.inventory_quantity <= 0 || item.inventory_status === 'out_of_stock';
        button.textContent = button.disabled ? 'Out of stock' : 'Add to cart';
        button.setAttribute('aria-label', button.textContent + ': ' + item.name);
      }
    });
  }

  function renderListingCards(root, listings, home) {
    if (!root) return;

    root.replaceChildren();

    listings.forEach(function (item, index) {
      var card = createElement('article', 'pf-product-card ' + (home ? 'pcard reveal in-view visible is-visible' : 'collection-card is-visible'));
      var media = createElement('div', 'pf-listing-media');
      var badge = createElement('span', 'pf-listing-badge', inventoryBadgeText(item));
      var img = document.createElement('img');
      var info = createElement('div', 'pf-listing-info');
      var title = createElement(home ? 'h3' : 'h2', 'pf-listing-name');
      var link = createElement('a', 'pf-listing-link', item.name);
      var price = createElement('p', 'pf-listing-price');
      var footer = createElement('footer', 'pf-listing-footer');
      var button = createElement('button', 'pf-listing-add', 'Add to cart');
      var status = createElement('p', 'pf-listing-status');

      link.href = 'pureform-product-detail.html?product=' + encodeURIComponent(item.id);
      title.id = 'listing-' + (home ? 'home-' : 'shop-') + item.id;
      card.setAttribute('aria-labelledby', title.id);
      card.setAttribute('data-pf-product', item.id);
      img.dataset.pfFallback = item.imageFallback;
      img.src = item.image;
      img.width = 700;
      img.height = 700;
      img.alt = item.imageAlt || '';
      img.decoding = 'async';
      if (home || index) img.loading = 'lazy';

      media.appendChild(img);
      media.appendChild(badge);
      var discountPercent = cardDiscountPercent(item);
      if (discountPercent > 0) {
        var discountBadge = createElement('span', 'pf-listing-discount', '-' + discountPercent + '%');
        discountBadge.setAttribute('aria-label', discountPercent + '% off');
        media.appendChild(discountBadge);
      }
      title.appendChild(link);
      info.appendChild(title);
      // No per-product reviews are stored yet, so every set shows the honest "New arrival" label.
      var rating = createElement('p', 'pf-listing-rating');
      rating.appendChild(createElement('span', 'pf-listing-new', 'New arrival'));
      info.appendChild(rating);
      info.appendChild(createElement('p', 'pf-listing-features', CARD_FEATURES));
      appendCardPrice(price, item.price);
      if (discountPercent > 0) {
        var was = createElement('s', 'pf-listing-was');
        was.appendChild(createElement('span', 'sr-only', 'Was '));
        was.appendChild(document.createTextNode(formatAED(item.regularPrice)));
        price.appendChild(was);
      }
      info.appendChild(price);
      var delivery = createElement('p', 'pf-listing-delivery');
      delivery.appendChild(createElement('strong', '', CARD_DELIVERY_LEAD));
      delivery.appendChild(document.createTextNode(CARD_DELIVERY_REST));
      info.appendChild(delivery);
      var stockWarning = createElement('p', 'pf-listing-stock-warning', lowStockText(item));
      stockWarning.setAttribute('data-pf-stock-warning', item.id);
      stockWarning.hidden = !stockWarning.textContent;
      info.appendChild(stockWarning);
      appendLiveStatus(info, item, true);
      button.type = 'button';
      button.disabled = item.inventory_quantity <= 0 || item.inventory_status === 'out_of_stock';
      if (button.disabled) button.textContent = 'Out of stock';
      button.setAttribute('aria-label', button.textContent + ': ' + item.name);
      status.id = title.id + '-status';
      status.setAttribute('role', 'status');
      button.setAttribute('aria-describedby', status.id);
      button.addEventListener('click', function () {
        var cart = window.PureFormCart;
        if (!cart || typeof cart.addItems !== 'function') {
          window.location.href = link.href;
          return;
        }
        if (!cart.addItems([{ id: item.id, quantity: 1 }])) {
          status.textContent = 'No more stock available. Check your cart.';
          return;
        }
        button.disabled = true;
        window.location.href = 'cart.html';
      });
      footer.appendChild(button);
      footer.appendChild(status);
      card.appendChild(media);
      card.appendChild(info);
      card.appendChild(footer);
      root.appendChild(card);
    });
  }

  function renderRecommendationCards(root, listings) {
    if (!root) return;

    var cart = window.PureFormCart;
    var cartIds = cart ? cart.getCart().map(function (item) { return item.id; }) : [];
    var recommendations = listings.filter(function (item) { return !cartIds.includes(item.id); });
    root.replaceChildren();
    root.closest('section').hidden = !recommendations.length;

    recommendations.forEach(function (item) {
      var card = createElement('a', 'product-card cart-product-card product-card-' + item.color.toLowerCase() + ' is-visible');
      var img = document.createElement('img');
      var colorRow = createElement('div', 'color-row');
      var dot = createElement('span', 'color-dot color-dot-' + item.color.toLowerCase());
      var set = createElement('span', '', item.tag);
      var title = createElement('h3', 'card-title', item.name);
      var copy = createElement('p', 'card-text', item.description);
      var price = createElement('p', 'card-text pf-catalog-card-price', item.priceText);

      card.href = 'pureform-product-detail.html?product=' + encodeURIComponent(item.id);
      img.dataset.pfFallback = item.imageFallback;
      img.src = item.image;
      img.alt = item.name;
      img.loading = 'lazy';
      img.decoding = 'async';
      dot.setAttribute('aria-hidden', 'true');
      colorRow.appendChild(dot);
      colorRow.appendChild(set);
      card.appendChild(img);
      card.appendChild(colorRow);
      card.appendChild(title);
      card.appendChild(copy);
      card.appendChild(price);
      appendLiveStatus(card, item);
      root.appendChild(card);
    });
  }

  function renderShadeCards(root, listings) {
    if (!root) return;

    root.replaceChildren();

    listings.forEach(function (item) {
      var card = createElement('article', 'shade-card shade-card-' + item.color.toLowerCase() + ' reveal in-view visible is-visible');
      var top = createElement('div', 'shade-card-top');
      var badge = createElement('span', 'shade-badge', item.inventory_quantity <= 0 ? 'Out' : 'Listed');
      var swatch = createElement('span', 'shade-swatch shade-swatch-' + item.color.toLowerCase());
      var body = createElement('div', 'shade-card-body');
      var title = createElement('h3', '', item.tag);
      var copy = createElement('p', '', item.description);
      var link = createElement('a', 'shade-select', 'Open ' + item.color + ' product');

      card.dataset.shade = item.tag;
      swatch.setAttribute('aria-hidden', 'true');
      link.href = 'pureform-product-detail.html?product=' + encodeURIComponent(item.id);
      top.appendChild(badge);
      top.appendChild(swatch);
      body.appendChild(title);
      body.appendChild(copy);
      card.appendChild(top);
      card.appendChild(body);
      card.appendChild(link);
      root.appendChild(card);
    });
  }

  function renderOfferCards(root, listings) {
    if (!root) return;

    root.replaceChildren();

    listings.forEach(function (item) {
      var card = createElement('div', 'policy-card is-visible');
      var kicker = createElement('div', 'card-kicker', item.tag);
      var title = createElement('h3', 'card-title', item.name);
      var copy = createElement('p', '', item.description);
      var price = createElement('div', 'set-price', item.priceText);
      var row = createElement('div', 'button-row');
      var link = createElement('a', 'btn-p Btn buy-pay-button');
      var label = createElement('span', '', item.inventory_quantity <= 0 ? 'Out of stock' : 'Start Order');

      card.dataset.animate = '';
      link.href = 'pureform-product-detail.html?product=' + encodeURIComponent(item.id);
      link.appendChild(label);
      row.appendChild(link);
      card.appendChild(kicker);
      card.appendChild(title);
      card.appendChild(copy);
      card.appendChild(price);
      card.appendChild(row);
      root.appendChild(card);
    });
  }

  function updateCount(listings) {
    document.querySelectorAll('[data-pf-catalog-count], .collection-count').forEach(function (node) {
      node.textContent = listings.length + (listings.length === 1 ? ' product' : ' products');
    });
  }

  function renderPage() {
    var listings = getListingsSync();
    var collectionRoot = document.querySelector('[data-pf-catalog-grid="collection"]');
    var collectionListings = getCollectionListings(listings);
    renderListingCards(document.querySelector('[data-pf-catalog-grid="home"]'), listings, true);
    renderListingCards(collectionRoot, collectionListings, false);
    renderRecommendationCards(document.querySelector('[data-pf-catalog-grid="recommendations"]'), listings);
    renderShadeCards(document.querySelector('[data-pf-catalog-grid="shade"]'), listings);
    renderOfferCards(document.querySelector('[data-pf-catalog-grid="offers"]'), listings);
    updateCount(collectionRoot ? collectionListings : listings);
    var emptyState = document.querySelector('[data-pf-catalog-empty]');
    if (emptyState) emptyState.hidden = collectionListings.length > 0;
    updateHomeSelection(listings);
  }

  function getCollectionListings(listings) {
    var activeColor = document.querySelector('[data-pf-color][aria-pressed="true"]');
    var stockOnly = document.querySelector('[data-pf-in-stock]');
    var sort = document.querySelector('[data-pf-sort]');
    var color = activeColor ? activeColor.dataset.pfColor : '';
    var filtered = listings.filter(function (item) {
      return (!color || item.color === color) &&
        (!stockOnly || !stockOnly.checked || (item.inventory_quantity > 0 && item.inventory_status !== 'out_of_stock'));
    });
    if (sort && sort.value !== 'featured') {
      filtered.sort(function (a, b) {
        return sort.value === 'price-desc' ? b.price - a.price : a.price - b.price;
      });
    }
    return filtered;
  }

  function updateHomeSelection(listings) {
    var hero = document.querySelector('.home-hero[data-floating-scene]');
    if (!hero) return;
    var color = hero.dataset.color || 'grey';
    var featuredId = 'pureform-4pc-set-' + color;
    var featured = listings.find(function (item) { return item.id === featuredId; });
    var inStock = featured && featured.inventory_quantity > 0 && featured.inventory_status !== 'out_of_stock';
    var label = hero.querySelector('[data-pf-home-color-label]');
    var unavailable = hero.querySelector('[data-pf-home-unavailable]');
    var orderLink = hero.querySelector('[data-pf-home-order]');
    if (label) label.textContent = color.charAt(0).toUpperCase() + color.slice(1);
    if (unavailable) unavailable.hidden = Boolean(inStock);
    if (orderLink) {
      orderLink.href = inStock ? 'pureform-product-detail.html?product=' + encodeURIComponent(featured.id) : 'products.html';
      orderLink.textContent = inStock ? 'Shop the Set' : 'Choose a Set';
    }
  }

  document.addEventListener('pureform:scene-color-change', function (event) {
    var hero = document.querySelector('.home-hero[data-floating-scene]');
    if (event.target === hero) updateHomeSelection(getListingsSync());
  });

  window.addEventListener('pureform:cart-change', function () {
    renderRecommendationCards(document.querySelector('[data-pf-catalog-grid="recommendations"]'), getListingsSync());
  });

  function setupCollectionControls() {
    document.querySelectorAll('[data-pf-color]').forEach(function (button) {
      button.addEventListener('click', function () {
        document.querySelectorAll('[data-pf-color]').forEach(function (item) {
          item.setAttribute('aria-pressed', String(item === button));
        });
        renderPage();
      });
    });
    document.querySelectorAll('[data-pf-in-stock], [data-pf-sort]').forEach(function (control) {
      control.addEventListener('change', renderPage);
    });
    var reset = document.querySelector('[data-pf-reset]');
    if (reset) reset.addEventListener('click', function () {
      document.querySelectorAll('[data-pf-color]').forEach(function (item) {
        item.setAttribute('aria-pressed', String(!item.dataset.pfColor));
      });
      var stockOnly = document.querySelector('[data-pf-in-stock]');
      if (stockOnly) stockOnly.checked = false;
      renderPage();
    });
  }

  function announceReady() {
    window.dispatchEvent(new CustomEvent('pureform:catalog-ready', {
      detail: {
        catalog: getCatalogSync(),
        listings: getListingsSync(),
        source: state.source
      }
    }));
  }

  function parseSales(rows) {
    return Array.isArray(rows) ? rows.reduce(function (totals, row) {
      if (row && OFFICIAL_SLUGS.includes(row.slug) && Number.isSafeInteger(Number(row.total_sold)) && Number(row.total_sold) >= 0 &&
          Number.isSafeInteger(Number(row.sold_this_week)) && Number(row.sold_this_week) >= 0 && Number(row.sold_this_week) <= Number(row.total_sold)) {
        totals[row.slug] = { total_sold: Number(row.total_sold), sold_this_week: Number(row.sold_this_week) };
      }
      return totals;
    }, Object.create(null)) : null;
  }

  // Plain REST requests: the public catalog does not need the 78 KB supabase-js
  // library, and not loading it lets listing photos start several hundred ms sooner.
  function restHeaders() {
    return { apikey: config.anonKey, Authorization: 'Bearer ' + config.anonKey, Accept: 'application/json' };
  }

  async function fetchListings() {
    if (!config.url || !config.anonKey) {
      return state.listings;
    }

    var endpoint = new URL('/rest/v1/site_listings', config.url);
    endpoint.searchParams.set('select', LISTING_FIELDS);
    endpoint.searchParams.set('slug', 'in.(' + QUERY_SLUGS.join(',') + ')');
    endpoint.searchParams.set('visible', 'eq.true');
    endpoint.searchParams.set('order', 'sort_order.asc,name.asc');
    var response = await fetch(endpoint.href, { headers: restHeaders(), cache: 'no-store' });
    if (!response.ok) {
      throw new Error('Listings unavailable (' + response.status + ')');
    }
    var rows = await response.json();

    try {
      var sales = await fetch(new URL('/rest/v1/rpc/get_public_sales_totals', config.url).href, {
        method: 'POST',
        headers: Object.assign(restHeaders(), { 'Content-Type': 'application/json' }),
        body: '{}',
        cache: 'no-store'
      });
      state.sales = sales.ok ? parseSales(await sales.json()) : null;
    } catch (_error) { state.sales = null; }

    return normalizeListings(rows);
  }

  // On the live site functions/_middleware.js embeds the same rows in the page, so
  // product cards are drawn with the admin's photos, prices and stock from the start.
  function readEmbeddedCatalog() {
    var node = document.getElementById && document.getElementById('pf-catalog-data');
    if (!node) return null;
    try {
      var data = JSON.parse(node.textContent);
      return data && Array.isArray(data.listings) ? data : null;
    } catch (_error) {
      return null;
    }
  }

  // If the server could not embed the listings it hides the card photos
  // (data-pf-catalog="pending"); show them once the real ones are drawn, or after 3s.
  function revealCatalogPhotos() {
    var root = document.documentElement;
    if (root && root.getAttribute && root.getAttribute('data-pf-catalog') === 'pending') root.setAttribute('data-pf-catalog', 'client');
  }
  var catalogRevealTimer = window.setTimeout ? window.setTimeout(revealCatalogPhotos, 3000) : null;

  var embedded = readEmbeddedCatalog();
  if (embedded) {
    state.listings = normalizeListings(embedded.listings);
    state.sales = parseSales(embedded.sales);
    state.source = 'supabase';
  }

  var readyPromise = (embedded ? Promise.resolve() : fetchListings()
    .then(function (listings) {
      state.listings = listings;
      state.source = config.url && config.anonKey ? 'supabase' : 'fallback';
    }))
    .catch(function (error) {
      state.source = 'fallback';
      if (window.console && typeof window.console.warn === 'function') {
        window.console.warn('RinseForm catalog is using fallback data because Supabase listings could not be loaded.', error);
      }
    })
    .then(function () {
      state.ready = true;
      renderPage();
      if (catalogRevealTimer && window.clearTimeout) window.clearTimeout(catalogRevealTimer);
      revealCatalogPhotos();
      announceReady();
      return getListingsSync();
    });

  window.PureFormCatalog = {
    defaultSlug: DEFAULT_SLUG,
    officialSlugs: OFFICIAL_SLUGS.slice(),
    legacySlugAliases: Object.assign({}, LEGACY_SLUG_ALIASES),
    ready: readyPromise,
    formatAED: formatAED,
    getCatalogSync: getCatalogSync,
    getListingsSync: getListingsSync,
    getProduct: getProduct,
    isDiscountActive: isDiscountActive,
    resolveSlug: canonicalSlug,
    renderPage: renderPage,
    refresh: refreshCatalog,
    updateLiveStatus: updateLiveStatus,
    isFresh: function () { return state.source === 'supabase'; }
  };

  function refreshCatalog() {
    if (!state.ready) return readyPromise.then(refreshCatalog);
    if (refreshPromise) return refreshPromise;
    if (!config.url || !config.anonKey || document.visibilityState === 'hidden') return Promise.resolve();
    refreshPromise = fetchListings().then(function (listings) {
      var before = JSON.stringify(state.listings.map(function (item) { return [item.id, item.name, item.price, item.regularPrice, item.discountLabel, item.images, item.description]; }));
      var after = JSON.stringify(listings.map(function (item) { return [item.id, item.name, item.price, item.regularPrice, item.discountLabel, item.images, item.description]; }));
      state.listings = listings;
      state.source = 'supabase';
      var collection = document.querySelector('[data-pf-catalog-grid="collection"]');
      var stockFilter = document.querySelector('[data-pf-in-stock]');
      var stockFilterChanged = collection && stockFilter && stockFilter.checked &&
        Array.from(collection.querySelectorAll('[data-pf-product]')).map(function (node) { return node.getAttribute('data-pf-product'); }).join(',') !==
        getCollectionListings(listings).map(function (item) { return item.id; }).join(',');
      if (before !== after || stockFilterChanged) {
        renderPage();
        announceReady();
      } else {
        updateLiveStatus();
        updateHomeSelection(listings);
        window.dispatchEvent(new CustomEvent('pureform:catalog-refresh', { detail: { catalog: getCatalogSync(), listings: getListingsSync() } }));
      }
    }).catch(function () {
      state.source = 'fallback';
      state.sales = null;
      document.querySelectorAll('[data-pf-live-status]').forEach(function (node) { node.hidden = true; });
      window.dispatchEvent(new CustomEvent('pureform:catalog-refresh', { detail: { catalog: getCatalogSync(), listings: getListingsSync() } }));
    }).finally(function () { refreshPromise = null; });
    return refreshPromise;
  }

  if (config.url && config.anonKey && window.setInterval) {
    window.setInterval(refreshCatalog, 30000);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') refreshCatalog(); });
    window.addEventListener('pageshow', function (event) { if (event.persisted) refreshCatalog(); });
  }

  setupCollectionControls();

  if (window.location && ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname) &&
      new URLSearchParams(window.location.search).get('demo') === 'activity') {
    import('./pureform-activity-demo.js').catch(function () { /* Optional local preview only. */ });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', renderPage);
  } else {
    renderPage();
  }
})();
