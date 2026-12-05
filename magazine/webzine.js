




(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var api = factory(node ? require('../content-api.js') : root.ChaedaContent);
  if (node) module.exports = api;
  else {
    root.ChaedaMagazine = api;
    if (root.document) api.mount(root.document, root);
  }
})(typeof window !== 'undefined' ? window : this, function (C) {
  'use strict';

  var TILE_TONES = ['deep', 'soft', 'mono'];

  function normalize(text) {
    return String(text == null ? '' : text).toLowerCase().replace(/\s+/g, '');
  }

  function terms(query) {
    return String(query == null ? '' : query).trim().split(/\s+/).map(normalize).filter(Boolean);
  }

   
   
  function search(items, query) {
    var ts = terms(query);
    if (!ts.length) return [];
    return items.map(function (item, order) {
      var title = normalize(item.title);
      var rest = normalize(item.sub + ' ' + item.series);
      var score = 0;
      for (var i = 0; i < ts.length; i++) {
        if (title.indexOf(ts[i]) >= 0) score += 2;
        else if (rest.indexOf(ts[i]) >= 0) score += 1;
        else return null;
      }
      return { item: item, score: score, order: order };
    }).filter(Boolean).sort(function (a, b) {
      return b.score - a.score || a.order - b.order;
    }).map(function (r) { return r.item; });
  }

   
  function segments(text, query) {
    text = String(text == null ? '' : text);
    var lower = text.toLowerCase();
    var ranges = [];
    String(query == null ? '' : query).trim().split(/\s+/).filter(Boolean).forEach(function (word) {
      var q = word.toLowerCase();
      var from = 0;
      var at;
      while ((at = lower.indexOf(q, from)) >= 0) {
        ranges.push([at, at + q.length]);
        from = at + q.length;
      }
    });
    ranges.sort(function (a, b) { return a[0] - b[0] || b[1] - a[1]; });
    var out = [];
    var pos = 0;
    ranges.forEach(function (r) {
      if (r[1] <= pos) return;
      var start = Math.max(r[0], pos);
      if (start > pos) out.push({ text: text.slice(pos, start), mark: false });
      out.push({ text: text.slice(start, r[1]), mark: true });
      pos = r[1];
    });
    if (pos < text.length || !out.length) out.push({ text: text.slice(pos), mark: false });
    return out;
  }

  function wrap(index, count) {
    return ((index % count) + count) % count;
  }

  function statusText(query, found, total) {
    if (!terms(query).length) return '제목, 부제, 연재 이름으로 찾아요. 글 ' + total + '편이 있어요.';
    if (!found) return '‘' + String(query).trim() + '’에 맞는 글이 없어요.';
    return found + '편을 찾았어요.';
  }

  function appendMarked(doc, parent, text, query) {
    segments(text, query).forEach(function (s) {
      if (s.mark) {
        var mark = doc.createElement('mark');
        mark.textContent = s.text;
        parent.appendChild(mark);
      } else if (s.text) {
        parent.appendChild(doc.createTextNode(s.text));
      }
    });
  }

  function mountSearch(doc, win) {
    var button = doc.getElementById('magSearchButton');
    var panel = doc.getElementById('magSearch');
    var form = doc.getElementById('magSearchForm');
    var input = doc.getElementById('magQuery');
    var list = doc.getElementById('magResults');
    var status = doc.getElementById('magSearchStatus');
    var close = doc.getElementById('magSearchClose');
    var data = doc.getElementById('magIndex');
    if (!button || !panel || !form || !input || !list || !status || !data) return;
    var items;
    try { items = JSON.parse(data.textContent); } catch (error) { return; }
    var statusTimer = null;

    function track(name, details, options) {
      var acquisition = win.ChaedaAcquisition;
      if (acquisition && typeof acquisition.track === 'function') acquisition.track(name, details, options);
    }

    function render() {
      var query = input.value;
      var found = search(items, query);
      list.textContent = '';
      found.forEach(function (item) {
        var li = doc.createElement('li');
        var link = doc.createElement('a');
        link.className = 'mag-result';
        link.href = item.href;
        var label = doc.createElement('span');
        label.className = 'label';
        label.textContent = item.series + ' · ' + item.ep + '화';
        var title = doc.createElement('b');
        appendMarked(doc, title, item.title, query);
        var sub = doc.createElement('span');
        sub.className = 'mag-result-sub';
        appendMarked(doc, sub, item.sub, query);
        link.appendChild(label);
        link.appendChild(title);
        link.appendChild(sub);
        li.appendChild(link);
        list.appendChild(li);
      });
      list.hidden = !found.length;
       
      win.clearTimeout(statusTimer);
      statusTimer = win.setTimeout(function () {
        status.textContent = statusText(query, found.length, items.length);
        if (terms(query).length) track('web_magazine_search', { result: found.length ? 'has_results' : 'empty' }, { once: true });
      }, 300);
    }

    function setOpen(open, returnFocus) {
      panel.hidden = !open;
      button.setAttribute('aria-expanded', String(open));
      button.setAttribute('aria-label', open ? '글 찾기 닫기' : '글 찾기');
      if (open) {
        track('web_magazine_search', { result: 'opened' }, { once: true });
        render();
        input.focus();
      } else if (returnFocus) {
        button.focus();
      }
    }

    button.hidden = false;
    button.addEventListener('click', function () { setOpen(panel.hidden, true); });
    if (close) close.addEventListener('click', function () { setOpen(false, true); });
    input.addEventListener('input', render);
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var first = list.querySelector('a');
      if (!first) return;
      track('web_link_click', { href: first.href, placement: 'search' });
      var acquisition = win.ChaedaAcquisition;
      win.location.href = acquisition && typeof acquisition.campaignLink === 'function' ? acquisition.campaignLink(first.href) : first.href;
    });
    panel.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') { event.preventDefault(); setOpen(false, true); }
    });
    return {
       
      setItems: function (next) {
        if (!next || !next.length) return;
        items = next;
        if (!panel.hidden) render();
      }
    };
  }

  function mountCarousel(doc, win) {
    var box = doc.querySelector('[data-carousel]');
    if (!box) return;
    var slides = Array.prototype.slice.call(box.querySelectorAll('[data-slide]'));
    var tabs = Array.prototype.slice.call(box.querySelectorAll('[data-slide-tab]'));
    var stage = box.querySelector('[data-carousel-stage]');
    var picker = box.querySelector('[data-carousel-tabs]');
    var toggle = box.querySelector('[data-carousel-toggle]');
    if (slides.length < 2 || tabs.length !== slides.length || !stage || !picker || !toggle) return;
    var reduce = !!(win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var active = 0;
    var playing = !reduce;
    var hover = false;
    var focused = false;

    function sync() {
      var running = playing && !hover && !focused;
      box.classList.toggle('is-running', running);
      box.classList.toggle('is-stopped', !playing);
      stage.setAttribute('aria-live', running ? 'off' : 'polite');
      toggle.setAttribute('aria-label', playing ? '자동 넘김 멈추기' : '자동 넘김 시작');
      var use = toggle.querySelector('use');
      if (use) use.setAttribute('href', playing ? '#i-pause' : '#i-play');
    }

    function show(index, focusTab) {
       
      if (index !== active) box.classList.add('has-moved');
      active = wrap(index, slides.length);
      slides.forEach(function (slide, i) { slide.hidden = i !== active; });
      tabs.forEach(function (tab, i) {
        tab.setAttribute('aria-selected', String(i === active));
        tab.tabIndex = i === active ? 0 : -1;
      });
      if (focusTab) tabs[active].focus();
    }

    tabs.forEach(function (tab, i) {
      tab.addEventListener('click', function () {
        playing = false;   
        show(i);
        sync();
      });
      tab.addEventListener('keydown', function (event) {
        var next = null;
        if (event.key === 'ArrowRight') next = active + 1;
        else if (event.key === 'ArrowLeft') next = active - 1;
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = slides.length - 1;
        if (next === null) return;
        event.preventDefault();
        playing = false;
        show(next, true);
        sync();
      });
       
      var bar = tab.querySelector('.hero-tab-bar i');
      if (bar) bar.addEventListener('animationend', function () {
        if (i === active && playing && !hover && !focused) show(active + 1);
      });
    });
    toggle.addEventListener('click', function () {
      playing = !playing;
      sync();
    });
    box.addEventListener('mouseenter', function () { hover = true; sync(); });
    box.addEventListener('mouseleave', function () { hover = false; sync(); });
    box.addEventListener('focusin', function () { focused = true; sync(); });
    box.addEventListener('focusout', function (event) {
      if (!box.contains(event.relatedTarget)) { focused = false; sync(); }
    });

    picker.hidden = false;
    show(0);
    sync();
  }

   

  function esc(value) {
    return C.escapeHtml(value);
  }

  function heroHtml(items) {
    var count = items.length;
    var slides = items.map(function (x, i) {
      var a = x.article;
      var no = i + 1;
      var picture = a.image && !x.highlight;
      var lead = picture
        ? '<img src="' + esc(a.image.src) + '" width="' + a.image.width + '" height="' + a.image.height + '" alt="">\n<span class="hero-shade" aria-hidden="true"></span>'
        : '<span class="slide-word" aria-hidden="true">' + esc(x.highlight || a.seriesName) + '</span>';
      return '<article class="slide' + (picture ? '' : ' slide-type') + '" id="slide-' + no + '" role="tabpanel" aria-roledescription="슬라이드" aria-label="' + no + ' / ' + count + '" data-slide' + (i ? ' hidden' : '') + '>\n' +
        lead + '\n<div class="hero-copy">\n' +
        '<p class="byline"><span class="byline-mark" aria-hidden="true">채</span>채다 매거진 · ' + esc(a.seriesName) + '</p>\n' +
        '<h2><a href="' + esc(a.path) + '">' + esc(a.title) + '</a></h2>\n' +
        '<a class="btn-dark" href="' + esc(a.path) + '" aria-label="' + esc(a.title) + ' 읽기">글 읽기 <span aria-hidden="true">→</span></a>\n' +
        '</div>\n</article>';
    }).join('\n');
    var tabs = items.map(function (x, i) {
      var no = i + 1;
      return '<button class="hero-tab" type="button" role="tab" id="slide-tab-' + no + '" aria-controls="slide-' + no + '" aria-selected="' + (i === 0) + '"' + (i ? ' tabindex="-1"' : '') + ' data-slide-tab>' +
        '<span class="hero-tab-bar" aria-hidden="true"><i></i></span><span class="hero-tab-text clamp1">' + esc(x.article.title) + '</span></button>';
    }).join('');
    return '<section class="hero wrap" aria-roledescription="캐러셀" aria-label="주요 글" data-carousel>\n<div class="hero-box on-dark">\n' +
      '<div class="hero-stage" data-carousel-stage aria-live="polite">\n' + slides + '\n</div>\n' +
      '<div class="hero-tabs" data-carousel-tabs hidden>\n<div class="hero-tablist" role="tablist" aria-label="주요 글 고르기">' + tabs + '</div>\n' +
      '<button class="hero-toggle" type="button" aria-label="자동 넘김 멈추기" data-carousel-toggle><svg class="icon"><use href="#i-pause"/></svg></button>\n' +
      '</div>\n</div>\n</section>';
  }

  function tilesHtml(items) {
    return '<div class="tiles3">\n' + items.map(function (x, i) {
      var a = x.article;
      return '<article><a class="tile tone-' + TILE_TONES[i % TILE_TONES.length] + '" href="' + esc(a.path) + '">\n' +
        '<span class="tile-k">' + esc(a.seriesName) + ' · ' + a.episode + '화</span>\n' +
        (x.highlight ? '<span class="tile-num">' + esc(x.highlight) + '</span>\n' : '') +
        '<span class="tile-rule" aria-hidden="true"></span>\n' +
        '<h3>' + esc(a.title) + '</h3>\n' +
        (a.summary ? '<p class="clamp2">' + esc(a.summary) + '</p>\n' : '') +
        '</a></article>';
    }).join('\n') + '\n</div>';
  }

  function picksHtml(items) {
    return '<div class="smalls">\n' + items.map(function (x) {
      var a = x.article;
      return '<article class="small">\n<p class="label">' + esc(a.seriesName) + '</p>\n' +
        '<h3 class="clamp3"><a class="t" href="' + esc(a.path) + '">' + esc(a.title) + '</a></h3>\n</article>';
    }).join('\n') + '\n</div>';
  }

  function recentHtml(recent) {
    var lead = '';
    if (recent.lead) {
      var a = recent.lead.article;
      lead = '<a class="side-dark on-dark" href="' + esc(a.path) + '">\n<span class="label">' + esc(a.seriesName) + '</span>\n' +
         
        '<span>' + (recent.lead.highlight ? '<span class="side-num">' + esc(recent.lead.highlight) + '</span><b>' : '<b class="side-title">') + esc(a.title) + '</b></span>\n</a>\n';
    }
    var boxes = recent.items.map(function (x) {
      var b = x.article;
      return '<article class="box">\n<h3 class="clamp2"><a class="t" href="' + esc(b.path) + '">' + esc(b.title) + '</a></h3>\n' +
        '<p class="label">' + esc(b.seriesName) + '</p>\n</article>';
    }).join('');
    return '<div class="recent-in">\n' + lead + '<div class="boxes">' + boxes + '</div>\n</div>';
  }

  function bandHtml(series) {
    return '<div class="cats">' + series.filter(function (s) { return s.count > 0; }).map(function (s) {
      return '<a class="cat" href="all.html#series-' + esc(s.key) + '">\n' +
        '<span class="badge" aria-hidden="true"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true">' + C.seriesIcon(s.key) + '</svg></span>\n' +
        '<span class="cat-name">' + esc(s.name) + '</span>\n' +
        '<span class="cat-meta">' + s.count + '편' + (s.sourceCount === null ? '' : ' · 원문 자료 ' + s.sourceCount + '건') + '</span>\n' +
        '<span class="cat-go">연재 보기<span aria-hidden="true">→</span></span>\n</a>';
    }).join('') + '</div>';
  }

   
  function featureHtml(feature) {
    var a = feature.article;
    return '<section class="feat wrap" aria-label="기획 글">\n<div class="feat-in">\n<div class="feat-copy on-dark">\n' +
      '<p class="byline"><span class="byline-mark" aria-hidden="true">채</span>채다 매거진 · ' + esc(a.seriesName) + '</p>\n' +
      '<h2><a href="' + esc(a.path) + '">' + esc(a.title) + '</a></h2>\n' +
      (a.summary ? '<p>' + esc(a.summary) + '</p>\n' : '') +
      '<a class="btn-white" href="' + esc(a.path) + '" aria-label="' + esc(a.title) + ' 읽기">글 읽기 <span aria-hidden="true">→</span></a>\n' +
      '</div>\n<figure class="feat-fig feat-img">\n' +
      '<img src="' + esc(a.image.src) + '" width="' + a.image.width + '" height="' + a.image.height + '" alt="' + esc(a.image.alt) + '" loading="lazy" decoding="async">\n' +
      '</figure>\n</div>\n</section>';
  }

  function nextReadHtml(found) {
    var a = found.article;
    return '<a class="next-read-card" href="' + esc(a.path) + '">' +
      '<span class="next-read-k">' + (found.kind === 'next' ? '다음 글' : '다음 연재') + ' · ' + esc(a.seriesName) + ' ' + a.episode + '화</span>' +
      '<b class="next-read-title">' + esc(a.title) + '</b>' +
      (a.summary ? '<span class="next-read-sub">' + esc(a.summary) + '</span>' : '') + '</a>';
  }

  function fromHtml(doc, html) {
    var holder = doc.createElement('div');
    holder.innerHTML = html;
    return holder.firstElementChild;
  }

  function replaceSlot(doc, el, html, show) {
    if (!el) return null;
    if (!show) { el.hidden = true; return el; }
    var next = fromHtml(doc, html);
    el.replaceWith(next);
    return next;
  }

   
   
  function mountHomeLayout(doc, win, search) {
    var main = doc.querySelector('[data-magazine-home]');
    if (!main) return;
    var options = C.optionsFromLocation(win.location);
    var apiOnly = options.mode === 'api';
    var groups = [doc.querySelector('[data-carousel]'), main.querySelector('.main-grid'), main.querySelector('.band')];
    var feat = main.querySelector('.feat');
    var status = null;

    function setStatus(state) {
      if (!status) {
        status = doc.createElement('div');
        status.className = 'content-status wrap';
        status.setAttribute('role', 'status');
        main.insertBefore(status, main.firstElementChild.nextSibling);
        status.addEventListener('click', function (event) {
          if (!event.target.closest('[data-content-retry]')) return;
          setStatus('loading');
          C.load('magazine', win, true).then(apply);
        });
      }
      status.innerHTML = C.statusHtml(state, 'all.html');
    }

    function apply(result) {
      if (result.status === 'ok') search.setItems(C.searchItems(result.content));
      if (result.status !== 'ok') {
        if (apiOnly) setStatus(result.status === 'empty' ? 'empty' : 'error');
        return;
      }
      var layout = result.content.layout;
      var hero = replaceSlot(doc, groups[0], heroHtml(layout.hero), layout.hero.length);
      replaceSlot(doc, main.querySelector('.tiles3'), tilesHtml(layout.tiles), layout.tiles.length);
      replaceSlot(doc, main.querySelector('.smalls'), picksHtml(layout.picks), layout.picks.length);
      var recent = main.querySelector('.recent');
      var hasRecent = !!(layout.recent.lead || layout.recent.items.length);
      replaceSlot(doc, main.querySelector('.recent-in'), recentHtml(layout.recent), hasRecent);
      if (recent) recent.hidden = !hasRecent;
      replaceSlot(doc, main.querySelector('.cats'), bandHtml(result.content.series), result.content.series.length);
      feat = replaceSlot(doc, feat, layout.feature ? featureHtml(layout.feature) : '', !!layout.feature);
      groups = [hero, main.querySelector('.main-grid'), main.querySelector('.band')];
      groups.forEach(function (el) { if (el && el !== hero) el.hidden = false; });
      if (groups[2]) groups[2].hidden = !result.content.series.some(function (x) { return x.count > 0; });
      if (hero && layout.hero.length) { hero.hidden = false; mountCarousel(doc, win); }
      if (status) { status.remove(); status = null; }
    }

    if (apiOnly) {
      groups.concat(feat).forEach(function (el) { if (el) el.hidden = true; });
      setStatus('loading');
    }
    C.load('magazine', win).then(apply);
  }

   
  function mountSearchSource(doc, win, search) {
    if (doc.querySelector('[data-magazine-home]')) return;
    C.load('magazine', win).then(function (result) {
      if (result.status === 'ok') search.setItems(C.searchItems(result.content));
    });
  }

   
  function mountNextRead(doc, win) {
    var box = doc.querySelector('[data-next-read]');
    if (!box) return;
    var slug = box.getAttribute('data-next-read');
    C.load('magazine', win).then(function (result) {
      if (result.status !== 'ok') return;
      var found = C.nextArticle(result.content, slug);
      if (found) box.insertBefore(fromHtml(doc, nextReadHtml(found)), box.firstChild);
    });
  }

  function mount(doc, win) {
    var search = mountSearch(doc, win);
    mountCarousel(doc, win);
    if (!C) return;
    var noSearch = { setItems: function () {} };
    mountHomeLayout(doc, win, search || noSearch);
    if (search) mountSearchSource(doc, win, search);
    mountNextRead(doc, win);
  }

  return {
    normalize: normalize, terms: terms, search: search, segments: segments, wrap: wrap, statusText: statusText,
    heroHtml: heroHtml, tilesHtml: tilesHtml, picksHtml: picksHtml, recentHtml: recentHtml, bandHtml: bandHtml, featureHtml: featureHtml, nextReadHtml: nextReadHtml,
    mount: mount
  };
});
