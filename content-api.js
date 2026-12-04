



(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChaedaContent = api;
})(typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  var CONTENT_PATH = '/v1/web/content';
  var VERSION = 1;
  var TIMEOUT_MS = 8000;
   
   
  var PRODUCTION_ENABLED = false;
  var MOCK_STATES = ['empty', 'error', 'slow', 'timeout', 'new-article'];
  var SLUG = /^[a-z0-9-]+$/;
  var ARTICLE_PATH = /^\/magazine\/[a-z0-9-]+\.html$/;
  var IMAGE_PATH = /^\/magazine\/media\/[A-Za-z0-9._-]+\.(svg|png|jpe?g|webp)$/;

   
  var SERIES_ICONS = {
    flow: '<path d="M12 21s-6-5.4-6-10.2a6 6 0 0 1 12 0C18 15.6 12 21 12 21Z"/><circle cx="12" cy="10.8" r="2.2"/>',
    company: '<path d="M4 21V8l8-5 8 5v13M3 21h18M9.5 21v-4h5v4M8 11h2m4 0h2M8 14.5h2m4 0h2"/>',
    receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
    paper: '<path d="M7 3h7l5 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M14 3v5h5M8.5 13h7M8.5 17h4.5"/>',
    number: '<path d="M4 20h16M7 16v-4M12 16V7M17 16v-6"/>'
  };

  function isLocalHost(hostname) {
    return ['localhost', '127.0.0.1', '::1', '[::1]'].indexOf(String(hostname || '').toLowerCase()) !== -1;
  }

  function baseForHost(hostname, productionEnabled) {
    var host = String(hostname || '').toLowerCase();
    var enabled = productionEnabled === undefined ? PRODUCTION_ENABLED : productionEnabled;
    if (isLocalHost(host)) return 'http://127.0.0.1:8080/app' + CONTENT_PATH;
    if (enabled && (host === 'chaeda.kr' || host === 'www.chaeda.kr')) return 'https://api.chaeda.kr/app' + CONTENT_PATH;
    return '';
  }

   
  function optionsFromLocation(location) {
    var options = { mock: '', mode: 'overlay' };
    if (!location || !isLocalHost(location.hostname)) return options;
    var params = new URLSearchParams(location.search || '');
    var mock = params.get('mock') || '';
    if (MOCK_STATES.indexOf(mock) !== -1) options.mock = mock;
    if (params.get('mode') === 'api') options.mode = 'api';
    return options;
  }

  function requestUrl(base, name, mock) {
    return base + '/' + name + (mock ? '?mock=' + encodeURIComponent(mock) : '');
  }

  function text(value) {
    return typeof value === 'string' && value.trim() ? value : '';
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function seriesIcon(key) {
    return SERIES_ICONS[key] || SERIES_ICONS.paper;
  }

  function normalizeImage(image) {
    if (!image || !IMAGE_PATH.test(image.src) || !(image.width > 0) || !(image.height > 0)) return null;
    return { src: image.src, width: image.width, height: image.height, alt: typeof image.alt === 'string' ? image.alt : '' };
  }

   
  function normalizeMagazine(data) {
    if (!data || data.version !== VERSION || !Array.isArray(data.series) || !Array.isArray(data.articles)) return null;
    var series = [];
    var seriesByKey = {};
    data.series.forEach(function (s) {
      if (!s || !SLUG.test(s.key) || !text(s.name) || seriesByKey[s.key]) return;
      var item = { key: s.key, name: s.name, sourceCount: Number.isInteger(s.sourceCount) && s.sourceCount >= 0 ? s.sourceCount : null, count: 0 };
      seriesByKey[s.key] = item;
      series.push(item);
    });
    var articles = [];
    var bySlug = {};
    data.articles.forEach(function (a) {
      if (!a || !SLUG.test(a.slug) || bySlug[a.slug] || !ARTICLE_PATH.test(a.path) || !text(a.title)) return;
      if (!seriesByKey[a.seriesKey] || !Number.isInteger(a.episode) || a.episode < 1) return;
      var item = {
        slug: a.slug, path: a.path, title: a.title, subtitle: text(a.subtitle), summary: text(a.summary),
        seriesKey: a.seriesKey, seriesName: seriesByKey[a.seriesKey].name, episode: a.episode,
        publishedAt: text(a.publishedAt) || null, image: normalizeImage(a.image)
      };
      bySlug[a.slug] = item;
      seriesByKey[a.seriesKey].count += 1;
      articles.push(item);
    });
    var layout = data.layout || {};
    function pick(entry) {
      var slug = typeof entry === 'string' ? entry : entry && entry.slug;
      var article = bySlug[slug];
      if (!article) return null;
      return { article: article, highlight: entry && typeof entry === 'object' ? text(entry.highlight) || null : null };
    }
    function list(entries, max) {
      return (Array.isArray(entries) ? entries : []).map(pick).filter(Boolean).slice(0, max);
    }
    var recent = layout.recent || {};
     
    var feature = layout.feature ? pick(layout.feature) : null;
    if (feature && !feature.article.image) feature = null;
    return {
      updatedAt: text(data.updatedAt) || null,
      series: series,
      articles: articles,
      bySlug: bySlug,
      layout: {
        hero: list(layout.hero, 4),
        tiles: list(layout.tiles, 3),
        picks: list(layout.picks, 6),
        recent: { lead: recent.lead ? pick(recent.lead) : null, items: list(recent.items, 4) },
        feature: feature
      }
    };
  }

  function normalizeHome(data) {
    if (!data || data.version !== VERSION || !Array.isArray(data.cards)) return null;
    var seen = {};
    var cards = data.cards.filter(function (c) {
      if (!c || !SLUG.test(c.slug) || seen[c.slug] || !ARTICLE_PATH.test(c.path) || !text(c.title) || !text(c.seriesName)) return false;
      seen[c.slug] = true;
      return true;
    }).slice(0, 3).map(function (c) {
      return { slug: c.slug, path: c.path, title: c.title, summary: text(c.summary), seriesKey: String(c.seriesKey || ''), seriesName: c.seriesName };
    });
    return { updatedAt: text(data.updatedAt) || null, cards: cards };
  }

  function isEmpty(name, content) {
    return name === 'home' ? !content.cards.length : !content.articles.length;
  }

   
  function nextArticle(content, slug) {
    var current = content && content.bySlug[slug];
    if (!current) return null;
    var inSeries = content.articles.filter(function (a) { return a.seriesKey === current.seriesKey; })
      .sort(function (a, b) { return a.episode - b.episode; });
    var after = inSeries.filter(function (a) { return a.episode > current.episode; })[0];
    if (after) return { article: after, kind: 'next' };
    var keys = content.series.map(function (s) { return s.key; });
    for (var i = 1; i < keys.length; i++) {
      var key = keys[(keys.indexOf(current.seriesKey) + i) % keys.length];
      var first = content.articles.filter(function (a) { return a.seriesKey === key; })
        .sort(function (a, b) { return a.episode - b.episode; })[0];
      if (first) return { article: first, kind: 'series' };
    }
    return null;
  }

   
  function searchItems(content) {
    return content.articles.map(function (a) {
      return { title: a.title, sub: a.subtitle || a.summary, series: a.seriesName, ep: a.episode, href: a.path };
    });
  }

   
  function fetchContent(name, options) {
    options = options || {};
    var win = options.win || (typeof window !== 'undefined' ? window : {});
    var base = options.base !== undefined ? options.base : baseForHost(win.location && win.location.hostname);
    var fetcher = options.fetch || win.fetch;
    if (!base || typeof fetcher !== 'function') return Promise.resolve({ status: 'off' });
    var timeout = options.timeout || TIMEOUT_MS;
    var controller = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = null;
    var timed = new Promise(function (resolve) {
      timer = setTimeout(function () {
        if (controller) controller.abort();
        resolve({ status: 'error', code: 'TIMEOUT' });
      }, timeout);
    });
    var request = Promise.resolve().then(function () {
      return fetcher(requestUrl(base, name, options.mock), { headers: { Accept: 'application/json' }, signal: controller ? controller.signal : undefined });
    }).then(function (response) {
      if (!response.ok) return { status: 'error', code: 'HTTP_' + response.status };
      return response.json().then(function (data) {
        var content = name === 'home' ? normalizeHome(data) : normalizeMagazine(data);
        if (!content) return { status: 'error', code: 'BAD_RESPONSE' };
        return { status: isEmpty(name, content) ? 'empty' : 'ok', content: content };
      });
    }).catch(function (error) {
      return { status: 'error', code: error && error.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK' };
    });
    return Promise.race([request, timed]).then(function (result) {
      clearTimeout(timer);
      return result;
    });
  }

   
  var cache = {};
  function load(name, win, force) {
    if (force || !cache[name]) {
      var options = optionsFromLocation(win && win.location);
      cache[name] = fetchContent(name, { win: win, mock: options.mock });
    }
    return cache[name];
  }

   
   
  function statusHtml(state, allHref, newTab) {
    var all = '<a class="content-status-link" href="' + escapeHtml(allHref) + '"' + (newTab ? ' target="_blank" rel="noopener"' : '') + '>전체 글 보기' +
      (newTab ? '<span class="sr-only"> (새 탭)</span>' : '') + '</a>';
    if (state === 'loading') return '<p class="content-status-text">글 목록을 불러오고 있어요.</p>';
    if (state === 'empty') return '<p class="content-status-text">아직 보여 드릴 글이 없어요.</p>' + all;
    return '<p class="content-status-text">글 목록을 불러오지 못했어요.</p>' +
      '<button class="content-status-retry" type="button" data-content-retry>다시 시도</button>' + all;
  }

  return {
    CONTENT_PATH: CONTENT_PATH, VERSION: VERSION, TIMEOUT_MS: TIMEOUT_MS, PRODUCTION_ENABLED: PRODUCTION_ENABLED, SERIES_ICONS: SERIES_ICONS,
    isLocalHost: isLocalHost, baseForHost: baseForHost, optionsFromLocation: optionsFromLocation, requestUrl: requestUrl,
    escapeHtml: escapeHtml, seriesIcon: seriesIcon, normalizeMagazine: normalizeMagazine, normalizeHome: normalizeHome,
    nextArticle: nextArticle, searchItems: searchItems, fetchContent: fetchContent, load: load, statusHtml: statusHtml
  };
});
