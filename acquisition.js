(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.ChaedaAcquisition = api;
    if (root.CHAEDA_ACQUISITION_MANUAL_START !== true) api.install(root);
  }
})(typeof window === 'object' ? window : this, function () {
  'use strict';

  var ALLOWED = {
    utm_source: ['instagram', 'naver_blog', 'naver_cafe', 'naver_kin', 'ppomppu', 'threads', 'youtube', 'google', 'naver', 'daum', 'kakao', 'kakao_channel', 'facebook', 'band', 'tistory', 'newsletter'],
    utm_medium: ['organic_social', 'organic_search', 'community', 'referral', 'email', 'cpc', 'paid_social', 'display', 'messenger'],
    utm_campaign: ['coupon_vs_yield_202610', 'bond_basics_202610', 'chaeda_intro_202610'],
    utm_content: ['profile', 'story', 'pinned', 'post', 'reel', 'short', 'guide', 'blog', 'community', 'text_a', 'text_b', 'answer', 'banner', 'link', 'ad_a', 'ad_b', 'ad_c']
  };
  var CAMPAIGN_PATTERN = /^[a-z][a-z0-9_]{2,40}_20[0-9]{2}(0[1-9]|1[0-2])$/;

  var PAGE_IDS = ['home', 'coupon-vs-yield', 'bond-yield-structure', 'magazine', 'magazine-all', 'magazine-article', 'bond-calculator', 'support', 'feedback', 'privacy', 'delete-account', '404'];
  var PAGE_PATHS = {
    '/': 'home', '/index.html': 'home',
    '/magazine/': 'magazine', '/magazine/index.html': 'magazine', '/magazine/all.html': 'magazine-all',
    '/bond-calculator/': 'bond-calculator', '/bond-calculator/index.html': 'bond-calculator',
    '/guides/coupon-vs-yield/': 'coupon-vs-yield', '/guides/coupon-vs-yield/index.html': 'coupon-vs-yield',
    '/guides/bond-yield-structure/': 'bond-yield-structure', '/guides/bond-yield-structure/index.html': 'bond-yield-structure',
    '/support.html': 'support', '/privacy.html': 'privacy', '/delete-account.html': 'delete-account',
    '/feedback/': 'feedback', '/feedback/index.html': 'feedback'
  };
  var ARTICLE_PATH = /^\/magazine\/([a-z0-9-]{1,60})\.html$/;
  var LEGACY_PATHS = ['/', '/index.html', '/guides/coupon-vs-yield/', '/guides/coupon-vs-yield/index.html', '/guides/bond-yield-structure/', '/guides/bond-yield-structure/index.html'];
  var GUIDE_PATHS = ['/guides/coupon-vs-yield/', '/guides/coupon-vs-yield/index.html', '/guides/bond-yield-structure/', '/guides/bond-yield-structure/index.html'];
  var SITE_HOSTS = ['chaeda.kr', 'www.chaeda.kr'];

  var SLUG = /^[a-z0-9-]{1,60}$/;
  var SERIES = ['flow', 'company', 'receipt', 'paper', 'number'];
  var REFERRER_TYPES = ['direct', 'internal', 'naver_search', 'naver_blog', 'naver_cafe', 'naver_kin', 'naver_other', 'google', 'daum_search', 'daum_cafe', 'daum_other', 'bing', 'zum', 'kakao', 'instagram', 'facebook', 'threads', 'youtube', 'x', 'band', 'tistory', 'brunch', 'ppomppu', 'clien', 'dcinside', 'fmkorea', 'chatgpt', 'perplexity', 'gemini', 'android_app', 'other'];
  var REFERRER_RULES = [
    [/^(m\.)?search\.naver\.com$/, 'naver_search'],
    [/^(m\.)?blog\.naver\.com$/, 'naver_blog'],
    [/^(m\.)?cafe\.naver\.com$/, 'naver_cafe'],
    [/^(m\.)?kin\.naver\.com$/, 'naver_kin'],
    [/(^|\.)(naver\.com|naver\.me)$/, 'naver_other'],
    [/(^|\.)gemini\.google\.com$/, 'gemini'],
    [/^(www\.)?google\.[a-z]{2,3}(\.[a-z]{2})?$/, 'google'],
    [/^(m\.)?search\.daum\.net$/, 'daum_search'],
    [/^(m\.)?cafe\.daum\.net$/, 'daum_cafe'],
    [/(^|\.)daum\.net$/, 'daum_other'],
    [/(^|\.)bing\.com$/, 'bing'],
    [/(^|\.)zum\.com$/, 'zum'],
    [/(^|\.)kakao\.com$/, 'kakao'],
    [/(^|\.)instagram\.com$/, 'instagram'],
    [/(^|\.)(facebook\.com|fb\.com|fb\.me)$/, 'facebook'],
    [/(^|\.)threads\.(net|com)$/, 'threads'],
    [/(^|\.)(youtube\.com|youtu\.be)$/, 'youtube'],
    [/(^|\.)(t\.co|x\.com|twitter\.com)$/, 'x'],
    [/(^|\.)band\.us$/, 'band'],
    [/(^|\.)tistory\.com$/, 'tistory'],
    [/(^|\.)brunch\.co\.kr$/, 'brunch'],
    [/(^|\.)ppomppu\.co\.kr$/, 'ppomppu'],
    [/(^|\.)clien\.net$/, 'clien'],
    [/(^|\.)dcinside\.com$/, 'dcinside'],
    [/(^|\.)fmkorea\.com$/, 'fmkorea'],
    [/(^|\.)(chatgpt\.com|openai\.com)$/, 'chatgpt'],
    [/(^|\.)perplexity\.ai$/, 'perplexity']
  ];
  var APP_REFERRERS = {
    'com.google.android.googlequicksearchbox': 'google',
    'com.google.android.gm': 'android_app',
    'com.nhn.android.search': 'naver_other',
    'com.kakao.talk': 'kakao',
    'net.daum.android.daum': 'daum_other',
    'com.instagram.android': 'instagram',
    'com.facebook.katana': 'facebook'
  };
  var INAPPS = ['none', 'kakaotalk', 'naver', 'daum', 'instagram', 'facebook', 'threads', 'line', 'band'];
  var DEVICES = ['mobile', 'tablet', 'desktop'];

  var PLACEMENTS = ['hero', 'guide', 'experience', 'footer', 'header', 'unknown', 'mobile_menu', 'magazine', 'first', 'app', 'calculator', 'search', 'mag_nav', 'slider', 'tiles', 'picks', 'recent', 'feature', 'series_band', 'series_list', 'article_header', 'contents', 'body', 'next_read', 'sources'];
  var PLACEMENT_SELECTORS = [
    ['.navlinks.open', 'mobile_menu'],
    ['.header', 'header'],
    ['footer.footer', 'footer'],
    ['footer.ftr', 'footer'],
    ['#hero', 'hero'],
    ['#calculator', 'hero'],
    ['#magazine', 'magazine'],
    ['#first', 'first'],
    ['#app', 'app'],
    ['.mag-search', 'search'],
    ['.mag-bar', 'mag_nav'],
    ['section.hero', 'slider'],
    ['.tiles3', 'tiles'],
    ['.smalls', 'picks'],
    ['.recent', 'recent'],
    ['section.feat', 'feature'],
    ['section.band', 'series_band'],
    ['section.series', 'series_list'],
    ['nav.next-read', 'next_read'],
    ['nav.contents', 'contents'],
    ['footer.sources', 'sources'],
    ['main.article > header', 'article_header'],
    ['main.article', 'body'],
    ['[data-guide]', 'guide']
  ];
  var SECTION_SELECTORS = {
    home: [['#calculator', 'hero'], ['#magazine', 'magazine'], ['#first', 'first'], ['#app', 'app'], ['footer.footer', 'footer']],
    magazine: [['section.hero', 'slider'], ['.tiles3', 'tiles'], ['.smalls', 'picks'], ['.recent', 'recent'], ['section.feat', 'feature'], ['section.band', 'series_band'], ['footer.footer', 'footer']],
    'magazine-all': [['section.series', 'series_list'], ['footer.footer', 'footer']],
    'magazine-article': [['nav.next-read', 'next_read'], ['footer.sources', 'sources']],
    other: [['footer.ftr', 'footer'], ['footer.footer', 'footer']]
  };
  var TARGETS = PAGE_IDS.concat(['app_section', 'in_page', 'email', 'external', 'other']);
  var KINDS = ['COUPON', 'SIMPLE_AT_MATURITY', 'COMPOUND', 'COMPOUND_5_SIMPLE_2', 'DISCOUNT', 'OTHER'];
  var SCROLL_MARKS = [25, 50, 75, 100];
  var ENGAGED_MARKS = [10, 30, 60, 180];

  var VALUES = {
    article: SLUG, series: SERIES, referrer_type: REFERRER_TYPES, landing: 'boolean', inapp: INAPPS, device: DEVICES,
    store: ['apple', 'play'], placement: PLACEMENTS, target: TARGETS, target_article: SLUG,
    depth: SCROLL_MARKS, seconds: ENGAGED_MARKS, section: PLACEMENTS,
    mode: ['search', 'direct'], kind: KINDS, price_source: ['day_price', 'default', 'edited'], entry: ['prefilled', 'default', 'manual']
  };
  var CONTEXT_KEYS = ['article', 'series', 'referrer_type', 'landing', 'inapp', 'device'];
  var EVENTS = {
    web_page_view: {},
    web_guide_open: { optional: ['placement'] },
    web_demo_interest: { optional: ['placement'] },
    web_demo_start: { optional: ['placement'] },
    web_store_click: { required: ['store'], optional: ['placement'] },
    web_link_click: { required: ['target'], optional: ['placement', 'target_article'] },
    web_scroll_depth: { required: ['depth'] },
    web_page_engaged: { required: ['seconds'] },
    web_section_view: { required: ['section'] },
    web_calc_search: { required: ['placement', 'result'], result: ['has_results', 'empty', 'error'] },
    web_calc_mode_change: { required: ['placement', 'mode'] },
    web_calc_bond_select: { required: ['placement', 'result'], optional: ['kind'], result: ['supported', 'unsupported', 'error'] },
    web_calc_submit: { required: ['placement', 'mode'], optional: ['kind', 'price_source'] },
    web_calc_result: { required: ['placement', 'result'], optional: ['mode', 'kind', 'entry'], result: ['supported', 'unsupported', 'invalid', 'error'] },
    web_magazine_search: { required: ['result'], result: ['opened', 'has_results', 'empty'] }
  };

  var records = [];
  var adapter = null;
  var installed = false;
  var tracker = null;
  var decorator = null;
  var pending = [];
  var onceKeys = {};

  function validUtm(key, value) {
    if (typeof value !== 'string') return false;
    if (ALLOWED[key].indexOf(value) !== -1) return true;
    return key === 'utm_campaign' && CAMPAIGN_PATTERN.test(value);
  }

  function readCampaign(search) {
    var params = new URLSearchParams(search || '');
    var clean = {};
    Object.keys(ALLOWED).forEach(function (key) {
      var values = params.getAll(key);
      if (values.length === 1 && validUtm(key, values[0])) clean[key] = values[0];
    });
    if (!clean.utm_source || !clean.utm_medium) return {};
    return clean;
  }

  function campaignQuery(campaign) {
    var params = new URLSearchParams();
    Object.keys(ALLOWED).forEach(function (key) {
      if (campaign && validUtm(key, campaign[key])) params.set(key, campaign[key]);
    });
    return params.toString();
  }

  function pageOfPath(pathname) {
    if (Object.prototype.hasOwnProperty.call(PAGE_PATHS, pathname)) return { page: PAGE_PATHS[pathname] };
    var match = ARTICLE_PATH.exec(pathname || '');
    if (match && match[1] !== 'index' && match[1] !== 'all') return { page: 'magazine-article', article: match[1] };
    return null;
  }

  function withCampaign(href, base, campaign) {
    var url;
    var current;
    try { url = new URL(href, base); current = new URL(base); } catch (error) { return href; }
    if (url.origin !== current.origin || !pageOfPath(url.pathname)) return href;
    var targetCampaign = readCampaign(url.search);
    var selected = Object.keys(campaign || {}).length ? campaign : targetCampaign;
    var params = new URLSearchParams(LEGACY_PATHS.indexOf(url.pathname) !== -1 ? '' : url.search);
    Array.from(params.keys()).forEach(function (key) { if (key.indexOf('utm_') === 0) params.delete(key); });
    new URLSearchParams(campaignQuery(selected)).forEach(function (value, key) { params.set(key, value); });
    var query = params.toString();
    return url.pathname + (query ? '?' + query : '') + url.hash;
  }

  function referrerType(referrer, location) {
    if (!referrer) return 'direct';
    var url;
    try { url = new URL(referrer); } catch (error) { return 'other'; }
    if (url.protocol === 'android-app:') return APP_REFERRERS[url.hostname.toLowerCase()] || 'android_app';
    if (!/^https?:$/.test(url.protocol)) return 'other';
    var host = url.hostname.toLowerCase();
    if ((location && url.origin === location.origin) || SITE_HOSTS.indexOf(host) !== -1) return 'internal';
    for (var i = 0; i < REFERRER_RULES.length; i++) {
      if (REFERRER_RULES[i][0].test(host)) return REFERRER_RULES[i][1];
    }
    return 'other';
  }

  function inappOf(ua) {
    if (/KAKAOTALK/i.test(ua)) return 'kakaotalk';
    if (/NAVER\(inapp|\bNAVER\//.test(ua)) return 'naver';
    if (/DaumApps/i.test(ua)) return 'daum';
    if (/Instagram/.test(ua)) return 'instagram';
    if (/FBAN|FBAV|FB_IAB/.test(ua)) return 'facebook';
    if (/Barcelona/.test(ua)) return 'threads';
    if (/\bLine\//.test(ua)) return 'line';
    if (/\bBAND\//.test(ua)) return 'band';
    return 'none';
  }

  function deviceOf(nav) {
    var ua = nav.userAgent;
    if (/iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua)) || (/Macintosh/.test(ua) && nav.maxTouchPoints > 1)) return 'tablet';
    if (/Mobi|iPhone|iPod|Android/i.test(ua)) return 'mobile';
    return 'desktop';
  }

  function valid(key, value, spec) {
    var rule = (spec && spec[key]) || VALUES[key];
    if (rule === 'boolean') return typeof value === 'boolean';
    if (rule instanceof RegExp) return typeof value === 'string' && rule.test(value);
    return Array.isArray(rule) && rule.indexOf(value) !== -1;
  }

  function buildEvent(name, page, campaign, details) {
    if (!Object.prototype.hasOwnProperty.call(EVENTS, name) || PAGE_IDS.indexOf(page) === -1) return null;
    var spec = EVENTS[name];
    var input = details || {};
    var props = { page: page };
    var approved = readCampaign(campaignQuery(campaign));
    Object.keys(approved).forEach(function (key) { props[key] = approved[key]; });
    CONTEXT_KEYS.forEach(function (key) { if (valid(key, input[key])) props[key] = input[key]; });
    var required = spec.required || [];
    for (var i = 0; i < required.length; i++) {
      if (!valid(required[i], input[required[i]], spec)) return null;
      props[required[i]] = input[required[i]];
    }
    (spec.optional || []).forEach(function (key) { if (valid(key, input[key], spec)) props[key] = input[key]; });
    return { event: name, properties: props };
  }

  function pageInfo(doc, win) {
    var declared = doc.body && typeof doc.body.getAttribute === 'function' ? doc.body.getAttribute('data-page') : null;
    var fromPath = pageOfPath(win.location && win.location.pathname);
    var info = PAGE_IDS.indexOf(declared) !== -1 ? { page: declared } : fromPath;
    if (!info) return null;
    if (info.page === 'magazine-article') {
      info.article = fromPath && fromPath.article;
      var link = typeof doc.querySelector === 'function' ? doc.querySelector('main.article header .series a[href*="#series-"]') : null;
      var match = link && /#series-([a-z]+)$/.exec(link.getAttribute('href') || '');
      if (match && SERIES.indexOf(match[1]) !== -1) info.series = match[1];
    }
    return info;
  }

  function linkTarget(dest, location) {
    var info = pageOfPath(dest.pathname);
    if (info && info.page === 'home' && dest.hash === '#app') return { target: 'app_section' };
    if (location && dest.pathname === location.pathname && dest.hash) return dest.hash === '#main' ? null : { target: 'in_page' };
    if (!info) return { target: 'other' };
    var out = { target: info.page };
    if (info.article) out.target_article = info.article;
    return out;
  }

  function install(win) {
    if (installed || !win || !win.document) return;
    var doc = win.document;
    function ready() {
      if (installed) return;
      var info = pageInfo(doc, win);
      if (!info) return;
      installed = true;
      var page = info.page;
      var campaign = readCampaign(win.location.search);
      var context = { referrer_type: referrerType(doc.referrer, win.location) };
      context.landing = context.referrer_type !== 'internal';
      if (info.article) context.article = info.article;
      if (info.series) context.series = info.series;
      var nav = win.navigator;
      if (nav && typeof nav.userAgent === 'string' && nav.userAgent) {
        context.inapp = inappOf(nav.userAgent);
        context.device = deviceOf(nav);
      }
      var canonical = withCampaign(win.location.href, win.location.href, campaign);
      if (win.history && typeof win.history.replaceState === 'function') {
        try { win.history.replaceState(win.history.state, '', canonical); } catch (error) { }
      }
      if (typeof doc.querySelectorAll === 'function') {
        Array.prototype.forEach.call(doc.querySelectorAll('a[href]'), function (anchor) {
          var href = anchor.getAttribute('href');
          if (href) anchor.setAttribute('href', withCampaign(href, win.location.href, campaign));
        });
      }

      function emit(name, details) {
        var record = buildEvent(name, page, campaign, Object.assign({}, details || {}, context));
        if (!record) return;
        records.push(record);
        if (records.length > 50) records.shift();
        if (typeof win.CustomEvent === 'function' && typeof win.dispatchEvent === 'function') {
          win.dispatchEvent(new win.CustomEvent('chaeda:acquisition', { detail: { event: record.event, properties: Object.assign({}, record.properties) } }));
        }
        if (adapter) {
          try { adapter(record.event, Object.assign({}, record.properties)); } catch (error) { }
        }
      }

      function placementOf(target) {
        var attr = target.getAttribute('data-placement');
        if (attr && PLACEMENTS.indexOf(attr) !== -1) return attr;
        for (var i = 0; i < PLACEMENT_SELECTORS.length; i++) {
          if (target.closest(PLACEMENT_SELECTORS[i][0])) return PLACEMENT_SELECTORS[i][1];
        }
        if (target.closest('main')) return page === 'bond-calculator' ? 'calculator' : 'body';
        return 'unknown';
      }

      decorator = function (href) { return withCampaign(href, win.location.href, campaign); };

      tracker = function (name, details) {
        var input = Object.assign({}, details || {});
        if (name === 'web_link_click' && typeof input.href === 'string') {
          var dest;
          try { dest = new URL(input.href, win.location.href); } catch (error) { return; }
          var link = dest.origin === win.location.origin ? linkTarget(dest, win.location) : { target: 'external' };
          if (!link) return;
          delete input.href;
          Object.assign(input, link);
        }
        emit(name, input);
      };

      emit('web_page_view');
      pending.splice(0).forEach(function (item) { tracker(item[0], item[1]); });

      doc.addEventListener('click', function (event) {
        var target = event.target && event.target.closest ? event.target.closest('a,button') : null;
        if (!target) return;
        var placement = placementOf(target);
        if (target.id === 'demoLaunch' && !target.disabled) emit('web_demo_start', { placement: 'experience' });
        if (target.tagName !== 'A') return;
        var raw = target.getAttribute('href');
        if (!raw) return;
        var dest;
        try { dest = new URL(raw, win.location.href); } catch (error) { return; }
        var store = dest.hostname === 'apps.apple.com' && /\/id6794857475\/?$/.test(dest.pathname) ? 'apple'
          : dest.hostname === 'play.google.com' && dest.pathname === '/store/apps/details' && dest.searchParams.get('id') === 'com.chaeda.app' ? 'play' : null;
        if (store) { emit('web_store_click', { store: store, placement: placement }); return; }
        if (dest.protocol === 'mailto:') { emit('web_link_click', { target: 'email', placement: placement }); return; }
        if (dest.origin === win.location.origin) {
          if (GUIDE_PATHS.indexOf(dest.pathname) !== -1 && dest.pathname !== win.location.pathname) emit('web_guide_open', { placement: placement });
          if (target.getAttribute('data-acquisition-action') === 'experience' || dest.hash === '#features') emit('web_demo_interest', { placement: placement });
          var link = linkTarget(dest, win.location);
          if (link) emit('web_link_click', Object.assign({ placement: placement }, link));
          target.setAttribute('href', withCampaign(raw, win.location.href, campaign));
        } else if (/^https?:$/.test(dest.protocol)) {
          emit('web_link_click', { target: 'external', placement: placement });
        }
      }, true);

      watchScroll(win, doc, emit);
      watchEngagement(win, doc, emit);
      watchSections(win, doc, page, emit);
    }
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', ready, { once: true });
    else ready();
  }

  function watchScroll(win, doc, emit) {
    if (typeof win.addEventListener !== 'function' || !doc.documentElement) return;
    var done = {};
    var queued = false;
    function check() {
      queued = false;
      var root = doc.documentElement;
      var height = Math.max(root.scrollHeight || 0, (doc.body && doc.body.scrollHeight) || 0);
      if (!(height > 0)) return;
      var seen = ((win.pageYOffset || root.scrollTop || 0) + (win.innerHeight || root.clientHeight || 0)) / height * 100;
      SCROLL_MARKS.forEach(function (mark) {
        if (!done[mark] && seen >= (mark === 100 ? 98 : mark)) { done[mark] = true; emit('web_scroll_depth', { depth: mark }); }
      });
    }
    win.addEventListener('scroll', function () {
      if (queued) return;
      queued = true;
      (typeof win.requestAnimationFrame === 'function' ? win.requestAnimationFrame : win.setTimeout)(check);
    }, { passive: true });
  }

  function watchEngagement(win, doc, emit) {
    if (typeof win.setInterval !== 'function') return;
    var seconds = 0;
    var next = 0;
    var timer = win.setInterval(function () {
      if (doc.visibilityState && doc.visibilityState !== 'visible') return;
      seconds += 1;
      if (seconds < ENGAGED_MARKS[next]) return;
      emit('web_page_engaged', { seconds: ENGAGED_MARKS[next] });
      next += 1;
      if (next >= ENGAGED_MARKS.length) win.clearInterval(timer);
    }, 1000);
  }

  function watchSections(win, doc, page, emit) {
    if (typeof win.IntersectionObserver !== 'function' || typeof doc.querySelector !== 'function') return;
    var list = SECTION_SELECTORS[page] || SECTION_SELECTORS.other;
    var watched = [];
    list.forEach(function (pair) {
      var el = doc.querySelector(pair[0]);
      if (el && !watched.some(function (item) { return item[0] === el || item[1] === pair[1]; })) watched.push([el, pair[1]]);
    });
    if (!watched.length) return;
    var observer = new win.IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var hit = watched.filter(function (item) { return item[0] === entry.target; })[0];
        observer.unobserve(entry.target);
        if (hit) emit('web_section_view', { section: hit[1] });
      });
    }, { rootMargin: '0px 0px -30% 0px', threshold: 0 });
    watched.forEach(function (item) { observer.observe(item[0]); });
  }

  function track(name, details, options) {
    if (options && options.once) {
      var key = name + '|' + JSON.stringify(details || {});
      if (onceKeys[key]) return;
      onceKeys[key] = true;
    }
    if (tracker) tracker(name, details);
    else if (pending.length < 10) pending.push([name, details]);
  }

  function campaignLink(href) {
    return decorator ? decorator(href) : href;
  }

  return {
    readCampaign: readCampaign,
    campaignQuery: campaignQuery,
    withCampaign: withCampaign,
    buildEvent: buildEvent,
    pageOfPath: pageOfPath,
    referrerType: referrerType,
    inappOf: inappOf,
    deviceOf: deviceOf,
    install: install,
    track: track,
    campaignLink: campaignLink,
    snapshot: function () { return records.map(function (item) { return { event: item.event, properties: Object.assign({}, item.properties) }; }); },
    setAdapter: function (callback) { adapter = typeof callback === 'function' ? callback : null; },
    status: function () { return { externalCollectorConfigured: adapter !== null, bufferedEvents: records.length, persistentStorageUsed: false }; }
  };
});
