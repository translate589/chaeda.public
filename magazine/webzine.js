


(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.ChaedaMagazine = api;
    if (root.document) api.mount(root.document, root);
  }
})(typeof window !== 'undefined' ? window : this, function () {
  'use strict';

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
      statusTimer = win.setTimeout(function () { status.textContent = statusText(query, found.length, items.length); }, 300);
    }

    function setOpen(open, returnFocus) {
      panel.hidden = !open;
      button.setAttribute('aria-expanded', String(open));
      button.setAttribute('aria-label', open ? '글 찾기 닫기' : '글 찾기');
      if (open) {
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
      if (first) win.location.href = first.href;
    });
    panel.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') { event.preventDefault(); setOpen(false, true); }
    });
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

  function mount(doc, win) {
    mountSearch(doc, win);
    mountCarousel(doc, win);
  }

  return { normalize: normalize, terms: terms, search: search, segments: segments, wrap: wrap, statusText: statusText, mount: mount };
});
