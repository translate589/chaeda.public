(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.ChaedaHome = api;
    if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', function () { api.mount(root); }, { once: true });
    else api.mount(root);
  }
})(typeof window === 'object' ? window : this, function () {
  'use strict';

  var API_PATH = '/v1/web/bond-calculator';
  var CALCULATOR_PATH = 'bond-calculator/';
  var SEARCH_LIMIT = 10;
  var SEARCH_DELAY_MS = 250;
  var REQUEST_TIMEOUT_MS = 10000;
  var LIST_PATH = '/bond-list';
  var LIST_TIMEOUT_MS = 20000;
  var LIST_DB = 'chaeda-web';
  var LIST_STORE = 'bond-list';
  var LIST_KEY = 'current';
  var LIST_FORMAT = 1;
  var INITIALS = ['#', 'ㄱ', 'ㄴ', 'ㄷ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅅ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
  var CHOSEONG_GROUP = [1, 1, 2, 3, 3, 4, 5, 6, 6, 7, 7, 8, 9, 9, 10, 11, 12, 13, 14];
  var ROW_HEAD = 24;
  var ROW_ITEM = 48;
  var ROW_OVERSCAN = 6;
  var MAX_BUDGET = 100000000000;
  var AMOUNT_WON = [500000, 1000000, 5000000, 10000000];
   
  var DEFAULT_PRICE = 10000;
  var MAX_PRICE = 1000000;
  var EDITED_PRICE_HINT = '직접 넣은 단가예요. 날짜를 바꿔도 다시 채우지 않아요.';
  var SEARCH_FAILED = '검색 서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.';
   
  var FEEDBACK_HOSTS = ['chaeda.kr', 'www.chaeda.kr', 'localhost', '127.0.0.1', '[::1]', '::1'];

   
  var KINDS = {
    COUPON: { label: '이표채', preset: { rate: '5.4', cycle: '1', issuePrice: '', issueDate: '2026-10-23', maturityDate: '2028-11-23' } },
    SIMPLE_AT_MATURITY: { label: '단리채', preset: { rate: '3.5', issuePrice: '', issueDate: '2026-06-15', maturityDate: '2028-06-15' } },
    COMPOUND: { label: '복리채', preset: { rate: '1.0', issuePrice: '', issueDate: '2026-04-30', maturityDate: '2031-04-30' } },
    COMPOUND_5_SIMPLE_2: { label: '5년 복리 · 2년 단리', preset: { rate: '2.0', issuePrice: '', issueDate: '2026-02-28', maturityDate: '2033-02-28' } },
    DISCOUNT: { label: '할인채', preset: { rate: '', issuePrice: '9,600', issueDate: '2026-09-01', maturityDate: '2027-09-01' } }
  };

  function feedbackHost(hostname) {
    return FEEDBACK_HOSTS.indexOf(String(hostname || '').toLowerCase()) !== -1;
  }

  function isLocalHost(hostname) {
    return ['localhost', '127.0.0.1', '::1', '[::1]'].indexOf(String(hostname || '').toLowerCase()) !== -1;
  }

   
  function apiBaseForHost(hostname) {
    var host = String(hostname || '').toLowerCase();
    if (isLocalHost(host)) return 'http://127.0.0.1:8080/app' + API_PATH;
    if (host === 'chaeda.kr' || host === 'www.chaeda.kr') return 'https://api.chaeda.kr/app' + API_PATH;
    return '';
  }

   
  function parseBudget(text) {
    var s = String(text == null ? '' : text).trim();
    return /^(\d+|\d{1,3}(,\d{3})+)$/.test(s) ? Number(s.replace(/,/g, '')) : NaN;
  }

  function numberOf(text) {
    var s = String(text == null ? '' : text).trim().replace(/,/g, '');
    return s === '' ? NaN : Number(s);
  }

  function formatWon(value) {
    return Number(value).toLocaleString('ko-KR');
  }

  function dotDate(iso) {
    return iso ? String(iso).replace(/-/g, '.') : '';
  }

  function isIsoDate(text) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text || '')) return false;
    var date = new Date(text + 'T00:00:00Z');
    return !isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text;
  }

   
  function todayIso(now) {
    var d = now || new Date();
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

   
  function addYearsIso(iso, years) {
    var parts = String(iso).split('-').map(Number);
    var last = new Date(Date.UTC(parts[0] + years, parts[1], 0)).getUTCDate();
    var day = Math.min(parts[2], last);
    return (parts[0] + years) + '-' + String(parts[1]).padStart(2, '0') + '-' + String(day).padStart(2, '0');
  }

  function addDaysIso(iso, days) {
    var parts = String(iso).split('-').map(Number);
    return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + days)).toISOString().slice(0, 10);
  }

   
  function defaultPurchaseDate(today, issueDate) {
    var yearAgo = addYearsIso(today, -1);
    return issueDate && issueDate > yearAgo ? issueDate : yearAgo;
  }

   
  function purchaseRangeError(purchaseDate, issueDate, maturityDate) {
    var early = issueDate && purchaseDate < issueDate;
    var late = maturityDate && purchaseDate >= maturityDate;
    if (!early && !late) return '';
    if (issueDate && maturityDate) return '매입일은 발행일(' + dotDate(issueDate) + ')부터 만기일 전날까지 고를 수 있어요.';
    if (issueDate) return '매입일은 발행일(' + dotDate(issueDate) + ')부터 고를 수 있어요.';
    return '매입일은 만기일(' + dotDate(maturityDate) + ') 전날까지 고를 수 있어요.';
  }

   
  function parsePrice(text) {
    var s = String(text == null ? '' : text).trim();
    return /^(\d+|\d{1,3}(,\d{3})+)(\.\d{1,4})?$/.test(s) ? Number(s.replace(/,/g, '')) : NaN;
  }

  function formatPrice(value) {
    return Number(value).toLocaleString('ko-KR', { maximumFractionDigits: 4 });
  }

   
   
   
  function dayPriceFill(body, accruedApplies) {
    if (!body || body.price == null || body.price === '') return null;
    var price = Number(body.price);
    var hasClean = body.cleanPrice != null && body.cleanPrice !== '';
    var clean = hasClean ? Number(body.cleanPrice) : null;
    if (!(price > 0) || (hasClean && !(clean > 0))) return null;
    if (!hasClean && accruedApplies) return { value: null, price: price, accrued: null };
    return { value: hasClean ? clean : price, price: price, accrued: hasClean ? Math.round((price - clean) * 10) / 10 : null };
  }

   
   
  function dayPriceHint(date, result) {
    var day = dotDate(date);
    var fallback = formatWon(DEFAULT_PRICE) + '원을 넣었어요. 아는 가격이 있으면 고쳐 주세요.';
    if (result.failed) return day + ' 거래 가격을 불러오지 못해 ' + fallback;
    if (!result.fill) return day + ' 거래 가격을 확인할 수 없어 ' + fallback;
    if (result.fill.value == null) return day + ' 거래 가격에서 경과이자를 빼지 못해 ' + fallback;
    var tail = ' 다른 날짜나 가격으로 바꿔도 돼요.';
    if (result.fill.accrued != null) {
      return day + ' 거래 가격 ' + formatPrice(result.fill.price) + '원에서 경과이자 ' + formatPrice(result.fill.accrued) + '원을 뺐어요.' + tail;
    }
    return day + ' 거래 가격이에요.' + tail;
  }

  function kindTag(kind, cycleMonths) {
    var meta = KINDS[kind];
    if (!meta) return '';
    if (kind === 'COUPON' && cycleMonths) return meta.label + ' · ' + (Number(cycleMonths) === 1 ? '매월' : cycleMonths + '개월마다');
    return meta.label;
  }

  function matchSub(item) {
    return [
      item.isinCode,
      item.couponRate != null && item.couponRate !== '' ? '연 ' + Number(item.couponRate) + '%' : null,
      item.maturityDate ? '만기 ' + dotDate(item.maturityDate) : null
    ].filter(Boolean).join(' · ');
  }

   
   
  function validate(input) {
    var budget = parseBudget(input.budget);
    if (!Number.isSafeInteger(budget) || budget < 1 || budget > MAX_BUDGET) return '투자 금액을 1원부터 1,000억원 사이의 정수로 넣어 주세요.';
    var issueDate = input.issueDate;
    var maturityDate = input.maturityDate;
    if (input.mode === 'bond') {
      if (!input.bond) return '계산할 종목을 검색해서 골라 주세요.';
      if (input.bond.unsupported) return input.bond.message || '이 종목은 아직 계산할 수 없어요. 조건 직접 입력으로 계산해 보세요.';
      issueDate = input.bond.issueDate;
      maturityDate = input.bond.maturityDate;
    } else {
      if (!KINDS[input.kind]) return '이자 방식을 골라 주세요.';
      if (input.kind !== 'DISCOUNT') {
        var rate = numberOf(input.rate);
        if (!(rate > 0 && rate <= 100)) return '표면금리를 0보다 크고 100 이하인 숫자로 넣어 주세요.';
      }
      if (input.kind === 'DISCOUNT' && String(input.issuePrice || '').trim()) {
        var issuePrice = numberOf(input.issuePrice);
        if (!(issuePrice >= 1 && issuePrice <= 9999)) return '발행 단가는 1원부터 9,999원 사이로 넣어 주세요.';
      }
      if (!input.issueDate || !input.maturityDate) return '발행일과 만기일을 넣어 주세요.';
      if (input.maturityDate <= input.issueDate) return '만기일은 발행일보다 뒤여야 해요.';
    }
    if (!isIsoDate(input.purchaseDate)) return '매입일을 골라 주세요.';
    var rangeError = purchaseRangeError(input.purchaseDate, issueDate, maturityDate);
    if (rangeError) return rangeError;
    var price = parsePrice(input.price);
    if (!(price > 0 && price <= MAX_PRICE)) return '매입 단가를 액면 1만원당 0원 초과, 100만원 이하로 넣어 주세요. 소수는 넷째 자리까지 넣을 수 있어요.';
    return '';
  }

   
  function calculatorQuery(input) {
    var params = new URLSearchParams();
    if (input.mode === 'bond') {
      params.set('bond', input.bond.isin);
    } else {
      params.set('kind', input.kind);
      if (input.kind !== 'DISCOUNT') params.set('rate', String(input.rate).trim().replace(/,/g, ''));
      if (input.kind === 'COUPON') params.set('cycle', String(input.cycle));
      if (input.kind === 'DISCOUNT') params.set('issuePrice', String(input.issuePrice || '').trim().replace(/,/g, ''));
      params.set('issueDate', input.issueDate);
      params.set('maturityDate', input.maturityDate);
    }
    params.set('purchaseDate', input.purchaseDate);
    params.set('price', String(input.price).trim().replace(/,/g, ''));
    params.set('budget', String(parseBudget(input.budget)));
    return params.toString();
  }

  function initialGroup(name) {
    var code = String(name || '').charCodeAt(0);
    if (!(code >= 0xAC00 && code <= 0xD7A3)) return 0;
    return CHOSEONG_GROUP[Math.floor((code - 0xAC00) / 588)];
  }

  function normalizeQuery(text) {
    return String(text == null ? '' : text).toLowerCase().replace(/\s+/g, '');
  }

  function parseBondList(text) {
    var body;
    try {
      body = typeof text === 'string' ? JSON.parse(text) : text;
    } catch (error) {
      return null;
    }
    if (!body || typeof body.version !== 'string' || !body.version || !Array.isArray(body.items)) return null;
    return { version: body.version, items: body.items };
  }

  function prepareBonds(items) {
    var bonds = [];
    (items || []).forEach(function (item) {
      if (!Array.isArray(item) || !/^[A-Z0-9]{12}$/.test(item[0])) return;
      var name = item[1] ? String(item[1]) : item[0];
      bonds.push({
        isin: item[0], name: name, issuer: item[2] ? String(item[2]) : '',
        rate: item[3] != null && item[3] !== '' ? Number(item[3]) : null, maturity: item[4] ? String(item[4]) : '',
        group: initialGroup(name), key: normalizeQuery(name), isinKey: item[0].toLowerCase(), order: bonds.length
      });
    });
    return bonds.sort(function (a, b) { return a.group - b.group || a.order - b.order; });
  }

  function filterBonds(bonds, query) {
    var q = normalizeQuery(query);
    if (!q) return bonds;
    return bonds.filter(function (bond) { return bond.key.indexOf(q) !== -1 || bond.isinKey.indexOf(q) !== -1; });
  }

  function layoutBonds(bonds) {
    var rows = [];
    var tops = [];
    var heads = INITIALS.map(function () { return -1; });
    var counts = INITIALS.map(function () { return 0; });
    var y = 0;
    var last = -1;
    bonds.forEach(function (bond) {
      counts[bond.group] += 1;
      if (bond.group !== last) {
        heads[bond.group] = rows.length;
        rows.push({ head: bond.group });
        tops.push(y);
        y += ROW_HEAD;
        last = bond.group;
      }
      rows.push({ bond: bond });
      tops.push(y);
      y += ROW_ITEM;
    });
    return { rows: rows, tops: tops, heads: heads, counts: counts, height: y };
  }

  function rowAtOffset(layout, offset) {
    var lo = 0;
    var hi = layout.rows.length - 1;
    while (lo < hi) {
      var mid = (lo + hi + 1) >> 1;
      if (layout.tops[mid] <= offset) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  function bondMeta(bond) {
    return [
      bond.issuer || null,
      bond.rate != null && isFinite(bond.rate) ? '연 ' + bond.rate + '%' : null,
      bond.maturity ? '만기 ' + dotDate(bond.maturity) : null
    ].filter(Boolean).join(' · ');
  }

  function directSummary(input) {
    var rate = numberOf(input.rate);
    var issuePrice = String(input.issuePrice || '').trim();
    return [
      input.kind !== 'DISCOUNT' && rate > 0 ? '연 ' + rate + '%' : null,
      input.kind === 'DISCOUNT' && issuePrice ? '발행 단가 ' + issuePrice + '원' : null,
      isIsoDate(input.issueDate) ? '발행 ' + dotDate(input.issueDate) : null,
      isIsoDate(input.maturityDate) ? '만기 ' + dotDate(input.maturityDate) : null
    ].filter(Boolean).join(' · ');
  }

  function withListStore(win, mode, work) {
    return new Promise(function (resolve) {
      var open = null;
      try {
        open = win.indexedDB ? win.indexedDB.open(LIST_DB, 1) : null;
      } catch (error) {
        open = null;
      }
      if (!open) { resolve(null); return; }
      open.onupgradeneeded = function () {
        if (!open.result.objectStoreNames.contains(LIST_STORE)) open.result.createObjectStore(LIST_STORE);
      };
      open.onerror = function () { resolve(null); };
      open.onblocked = function () { resolve(null); };
      open.onsuccess = function () {
        var db = open.result;
        var finish = function (value) {
          try { db.close(); } catch (error) { value = value || null; }
          resolve(value);
        };
        try {
          var tx = db.transaction(LIST_STORE, mode);
          var req = work(tx.objectStore(LIST_STORE));
          tx.oncomplete = function () { finish(req.result); };
          tx.onerror = function () { finish(null); };
          tx.onabort = function () { finish(null); };
        } catch (error) {
          finish(null);
        }
      };
    });
  }

  function readCachedList(win) {
    return withListStore(win, 'readonly', function (store) { return store.get(LIST_KEY); }).then(function (record) {
      return record && record.format === LIST_FORMAT && typeof record.version === 'string' && typeof record.body === 'string' ? record : null;
    });
  }

  function saveCachedList(win, version, body) {
    return withListStore(win, 'readwrite', function (store) {
      return store.put({ format: LIST_FORMAT, version: version, body: body, savedAt: Date.now() }, LIST_KEY);
    });
  }

  function mount(win) {
    var doc = win.document;
    if (!feedbackHost(win.location.hostname)) {
      doc.querySelectorAll('[data-feedback-only]').forEach(function (link) { (link.closest('li') || link).hidden = true; });
    }
    mountMenu(doc);
    mountCarousel(doc);
    mountHero(win);
  }

  function mountHero(win) {
    var doc = win.document;
    var $ = function (id) { return doc.getElementById(id); };
    if (!$('heroInput')) return;
    var apiBase = apiBaseForHost(win.location.hostname);
    var state = { mode: 'bond', kind: 'COUPON', bond: null, dateEdited: false, priceEdited: false };
    var list = { bonds: null, version: '', failed: false, shown: [], layout: null, windowKey: '' };
    var listView = $('bondList');
    var rowsView = $('bondListRows');
    var frame = 0;
    var searchTimer = null;
    var trackTimer = null;
    var searchController = null;
    var detailController = null;
    var detailPending = false;
    var priceController = null;
    var priceCache = {};
    var dayPrice = false;

    function track(name, details, options) {
      var acquisition = win.ChaedaAcquisition;
      if (acquisition && typeof acquisition.track === 'function') acquisition.track(name, details, options);
    }

    function campaignLink(href) {
      var acquisition = win.ChaedaAcquisition;
      return acquisition && typeof acquisition.campaignLink === 'function' ? acquisition.campaignLink(href) : href;
    }

    function make(tag, props, children) {
      var node = doc.createElement(tag);
      Object.keys(props || {}).forEach(function (key) { node[key] = props[key]; });
      (children || []).forEach(function (child) { node.append(child); });
      return node;
    }

    function checkIcon() {
      var svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
      var use = doc.createElementNS('http://www.w3.org/2000/svg', 'use');
      svg.setAttribute('class', 'icon');
      svg.setAttribute('aria-hidden', 'true');
      use.setAttribute('href', '#i-check');
      svg.append(use);
      return svg;
    }

    function request(url, controller) {
      var timer = win.setTimeout(function () { controller.abort(); }, REQUEST_TIMEOUT_MS);
      return win.fetch(url, { signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer', headers: { Accept: 'application/json' } })
        .then(function (response) {
          return response.json().catch(function () { return null; }).then(function (body) { return { status: response.status, body: body }; });
        })
        .finally(function () { win.clearTimeout(timer); });
    }

    function setError(message) {
      $('heroError').hidden = !message;
      $('heroError').querySelector('span').textContent = message || '';
    }

    function setPressed(selector, match) {
      doc.querySelectorAll(selector).forEach(function (button) { button.setAttribute('aria-pressed', String(match(button))); });
    }

    function readInput() {
      return {
        mode: state.mode, bond: state.bond, budget: $('heroBudget').value, kind: state.kind,
        rate: $('heroRate').value, cycle: $('heroCycle').value, issuePrice: $('heroIssuePrice').value,
        issueDate: $('heroIssueDate').value, maturityDate: $('heroMaturityDate').value,
        purchaseDate: $('heroPurchaseDate').value, price: $('heroPrice').value
      };
    }

    var initialButtons = INITIALS.map(function (letter, group) {
      var button = make('button', { type: 'button', textContent: letter, disabled: true });
      button.setAttribute('aria-label', (group === 0 ? '숫자·영문' : letter) + ' 묶음으로 이동');
      button.addEventListener('click', function () { jumpTo(group); });
      return button;
    });
    $('bondInitials').replaceChildren.apply($('bondInitials'), initialButtons);

    function setNote(text, offerDirect) {
      $('bondListNote').hidden = !text;
      $('bondListNote').querySelector('span').textContent = text || '';
      $('bondListDirect').hidden = !offerDirect;
    }

    function noMatchText(query) {
      return '‘' + query.trim() + '’에 맞는 종목이 없어요. 종목명이나 ISIN을 다시 확인해 주세요.';
    }

    function showBonds(bonds, keepScroll) {
      list.shown = bonds;
      list.layout = layoutBonds(bonds);
      list.windowKey = '';
      rowsView.style.height = list.layout.height + 'px';
      initialButtons.forEach(function (button, group) { button.disabled = list.layout.heads[group] < 0; });
      if (!keepScroll) listView.scrollTop = 0;
      $('bondCount').textContent = bonds.length || list.bonds ? formatWon(bonds.length) + '개' : '';
      renderRows(true);
    }

    function rowNode(layout, index) {
      var row = layout.rows[index];
      var item = make('li');
      item.style.top = layout.tops[index] + 'px';
      if (row.head != null) {
        item.className = 'bond-list-head';
        item.append(make('b', { textContent: INITIALS[row.head] }), make('small', { textContent: formatWon(layout.counts[row.head]) + '개' }));
        return item;
      }
      var bond = row.bond;
      var button = make('button', { type: 'button', className: 'bond-row' }, [
        make('span', {}, [make('strong', { textContent: bond.name }), make('small', { textContent: bondMeta(bond) })]),
        checkIcon()
      ]);
      button.dataset.row = String(index);
      button.setAttribute('aria-pressed', String(!!state.bond && state.bond.isin === bond.isin));
      item.append(button);
      return item;
    }

    function renderRows(force) {
      frame = 0;
      var layout = list.layout;
      var sticky = $('bondListSticky');
      if (!layout || !layout.rows.length) {
        rowsView.replaceChildren();
        sticky.hidden = true;
        return;
      }
      var top = listView.scrollTop;
      var current = rowAtOffset(layout, top);
      var first = Math.max(0, current - ROW_OVERSCAN);
      var last = Math.min(layout.rows.length - 1, rowAtOffset(layout, top + (listView.clientHeight || 0)) + ROW_OVERSCAN);
      var row = layout.rows[current];
      var group = row.head != null ? row.head : row.bond.group;
      sticky.hidden = false;
      sticky.querySelector('b').textContent = INITIALS[group];
      sticky.querySelector('small').textContent = formatWon(layout.counts[group]) + '개';
      var key = first + ':' + last;
      if (!force && key === list.windowKey) return;
      list.windowKey = key;
      var active = doc.activeElement;
      var focused = active && rowsView.contains(active) && active.dataset.row ? active.dataset.row : '';
      var nodes = [];
      for (var i = first; i <= last; i++) nodes.push(rowNode(layout, i));
      rowsView.replaceChildren.apply(rowsView, nodes);
      if (focused) {
        var again = rowsView.querySelector('[data-row="' + focused + '"]');
        (again || listView).focus({ preventScroll: true });
      }
    }

    function scheduleRows() {
      if (!frame) frame = win.requestAnimationFrame(function () { renderRows(false); });
    }

    function jumpTo(group) {
      var at = list.layout ? list.layout.heads[group] : -1;
      if (at < 0) return;
      listView.scrollTop = list.layout.tops[at];
      renderRows(true);
    }

    function focusRow(index) {
      var layout = list.layout;
      var view = listView.clientHeight;
      var top = layout.tops[index];
      if (top < listView.scrollTop + ROW_HEAD) listView.scrollTop = Math.max(0, top - ROW_HEAD);
      else if (top + ROW_ITEM > listView.scrollTop + view) listView.scrollTop = top + ROW_ITEM - view;
      renderRows(true);
      var target = rowsView.querySelector('[data-row="' + index + '"]');
      if (target) target.focus({ preventScroll: true });
    }

    function nextBondRow(from, step) {
      var rows = list.layout ? list.layout.rows : [];
      var at = from + step;
      while (at >= 0 && at < rows.length && !rows[at].bond) at += step;
      return at >= 0 && at < rows.length ? at : -1;
    }

    function applyQuery(keepScroll) {
      var query = $('heroQuery').value;
      $('bondQueryClear').hidden = !query;
      if (list.bonds) {
        var found = filterBonds(list.bonds, query);
        showBonds(found, keepScroll);
        setNote(found.length ? '' : noMatchText(query), !found.length);
        return;
      }
      if (list.failed) remoteSearch(query.trim());
    }

    function remoteSearch(query) {
      win.clearTimeout(searchTimer);
      if (searchController) searchController.abort();
      searchController = null;
      if (!query) {
        showBonds([], false);
        setNote(apiBase ? '채권 목록을 불러오지 못했어요. 종목명이나 ISIN으로 검색해 주세요.' : '이 주소에서는 채권 목록을 불러올 수 없어요.', true);
        return;
      }
      if (!apiBase) return;
      searchTimer = win.setTimeout(function () {
        var controller = new win.AbortController();
        searchController = controller;
        setNote('찾는 중…', false);
        request(apiBase + '/bonds?limit=' + SEARCH_LIMIT + '&q=' + encodeURIComponent(query), controller).then(function (res) {
          if (searchController !== controller) return;
          if (res.status !== 200 || !res.body || !Array.isArray(res.body.items)) {
            showBonds([], false);
            setNote(SEARCH_FAILED, true);
            track('web_calc_search', { placement: 'hero', result: 'error' }, { once: true });
            return;
          }
          var found = prepareBonds(res.body.items.map(function (item) {
            return [item.isinCode, item.bondName, item.issuerName, item.couponRate, item.maturityDate];
          }));
          showBonds(found, false);
          setNote(found.length ? '' : noMatchText(query), !found.length);
          track('web_calc_search', { placement: 'hero', result: found.length ? 'has_results' : 'empty' }, { once: true });
        }, function () {
          if (searchController !== controller) return;
          showBonds([], false);
          setNote(SEARCH_FAILED, true);
          track('web_calc_search', { placement: 'hero', result: 'error' }, { once: true });
        });
      }, SEARCH_DELAY_MS);
    }

    function trackSearch() {
      win.clearTimeout(trackTimer);
      if (!list.bonds) return;
      trackTimer = win.setTimeout(function () {
        if (!$('heroQuery').value.trim() || !list.bonds) return;
        track('web_calc_search', { placement: 'hero', result: list.shown.length ? 'has_results' : 'empty' }, { once: true });
      }, SEARCH_DELAY_MS * 2);
    }

    function useList(parsed) {
      list.bonds = prepareBonds(parsed.items);
      list.version = parsed.version;
      list.failed = false;
      win.clearTimeout(searchTimer);
      if (searchController) searchController.abort();
      searchController = null;
      applyQuery(true);
    }

    function fetchList() {
      var controller = new win.AbortController();
      var timer = win.setTimeout(function () { controller.abort(); }, LIST_TIMEOUT_MS);
      return win.fetch(apiBase + LIST_PATH, { signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer', headers: { Accept: 'application/json' } })
        .then(function (response) {
          if (response.status !== 200) throw new Error('bond list ' + response.status);
          return response.text();
        })
        .finally(function () { win.clearTimeout(timer); });
    }

    function loadList() {
      if (!apiBase) {
        list.failed = true;
        applyQuery(false);
        return;
      }
      var cached = readCachedList(win).then(function (record) {
        var parsed = record ? parseBondList(record.body) : null;
        if (parsed && !list.bonds) useList(parsed);
        return parsed ? record : null;
      });
      fetchList().then(function (text) {
        var parsed = parseBondList(text);
        if (!parsed) throw new Error('bond list format');
        if (parsed.version !== list.version) useList(parsed);
        return cached.then(function (record) {
          if (!record || record.version !== parsed.version) return saveCachedList(win, parsed.version, text);
          return null;
        });
      }).catch(function () {
        return cached.then(function () {
          if (list.bonds) return;
          list.failed = true;
          applyQuery(false);
        });
      });
    }

    function setMode(mode) {
      if (state.mode === mode) return;
      state.mode = mode;
      setPressed('.mode [data-mode]', function (b) { return b.dataset.mode === mode; });
      $('bondPanel').hidden = mode !== 'bond';
      $('directPanel').hidden = mode !== 'direct';
      if (mode === 'direct' && state.bond && state.bond.detail && !state.bond.termsApplied) fillTerms(state.bond);
      setError('');
      renderInfo();
      syncPurchase();
      if (mode === 'bond') renderRows(true);
    }

    function applyKind(kind, usePreset) {
      var meta = KINDS[kind];
      state.kind = kind;
      setPressed('.kinds [data-kind]', function (b) { return b.dataset.kind === kind; });
      $('rateField').hidden = kind === 'DISCOUNT';
      $('cycleField').hidden = kind !== 'COUPON';
      $('issuePriceField').hidden = kind !== 'DISCOUNT';
      if (usePreset === false) return;
      $('heroRate').value = meta.preset.rate;
      if (meta.preset.cycle) $('heroCycle').value = meta.preset.cycle;
      $('heroIssuePrice').value = meta.preset.issuePrice;
      $('heroIssueDate').value = meta.preset.issueDate;
      $('heroMaturityDate').value = meta.preset.maturityDate;
    }

    function fillTerms(bond) {
      var d = bond.detail;
      bond.termsApplied = true;
      if (!KINDS[d.interestKind]) {
        setError('이 종목은 이자 방식을 채울 수 없어요. 조건을 직접 넣어 주세요.');
        return;
      }
      applyKind(d.interestKind, false);
      $('heroRate').value = d.couponRate != null && d.couponRate !== '' ? String(Number(d.couponRate)) : '';
      var cycle = String(d.interestPaymentCycleMonths || '');
      if (cycle && $('heroCycle').querySelector('option[value="' + cycle + '"]')) $('heroCycle').value = cycle;
      $('heroIssuePrice').value = '';
      $('heroIssueDate').value = d.issueDate || '';
      $('heroMaturityDate').value = d.maturityDate || '';
      bond.filled = true;
    }

    function renderInfo() {
      var b = state.bond;
      var direct = state.mode === 'direct';
      var shown = direct || !!b;
      var picked = $('heroPicked');
      $('heroEmpty').hidden = shown;
      picked.hidden = !shown;
      $('heroClear').hidden = direct || !b;
      if (!shown) return;
      var filled = direct && b && b.filled;
      var input = readInput();
      var tag = direct ? (filled ? '조건 채움' : '직접 입력') : b.tag;
      picked.querySelector('.picked-tag').textContent = tag || '';
      picked.querySelector('.picked-tag').hidden = !tag;
      picked.querySelector('strong').textContent = direct && !filled ? kindTag(state.kind, state.kind === 'COUPON' ? input.cycle : null) : b.name;
      picked.querySelector('.picked-sub').textContent = direct ? directSummary(input) : b.sub;
    }

    function loadDetail(bond) {
      if (detailController) detailController.abort();
      detailPending = false;
      if (!apiBase) { syncPurchase(); return; }
      var controller = new win.AbortController();
      detailController = controller;
      detailPending = true;
      request(apiBase + '/bonds/' + encodeURIComponent(bond.isin), controller).then(function (res) {
        if (detailController !== controller || state.bond !== bond) return;
        detailPending = false;
        if (res.status === 200 && res.body && res.body.bond) {
          var d = res.body.bond;
          bond.detail = d;
          bond.issueDate = d.issueDate || null;
          bond.maturityDate = d.maturityDate || bond.maturityDate;
          if (res.body.status === 'SUPPORTED') {
            bond.tag = kindTag(d.interestKind, d.interestPaymentCycleMonths);
          } else {
            bond.tag = '계산 미지원';
            bond.unsupported = true;
            bond.message = res.body.message || '';
            if (state.mode === 'bond') setError(validate(readInput()));
          }
          if (state.mode === 'direct') fillTerms(bond);
          renderInfo();
          track('web_calc_bond_select', { placement: 'hero', result: bond.unsupported ? 'unsupported' : 'supported', kind: d.interestKind });
        } else {
          track('web_calc_bond_select', { placement: 'hero', result: 'error' });
        }
        syncPurchase();
      }, function () {
        if (detailController !== controller || state.bond !== bond) return;
        detailPending = false;
        track('web_calc_bond_select', { placement: 'hero', result: 'error' });
        syncPurchase();
      });
    }

    function pickBond(entry) {
      if (state.bond && state.bond.isin === entry.isin) return;
      var item = { isinCode: entry.isin, bondName: entry.name, couponRate: entry.rate, maturityDate: entry.maturity || null };
      state.bond = { isin: item.isinCode, name: item.bondName, sub: matchSub(item), tag: '', issueDate: null, maturityDate: item.maturityDate, detail: null };
      state.priceEdited = false;
      setError('');
      renderInfo();
      renderRows(true);
      setPriceHint('종목 정보를 확인하는 중…');
      loadDetail(state.bond);
    }

    function clearPick() {
      state.bond = null;
      if (detailController) detailController.abort();
      detailPending = false;
      renderInfo();
      renderRows(true);
      setError('');
      syncPurchase();
      $('heroQuery').focus();
    }

    function priceBond() {
      if (!state.bond) return null;
      return state.mode === 'bond' || state.bond.filled ? state.bond : null;
    }

    function purchaseBounds() {
      if (state.mode === 'bond') return state.bond ? { issueDate: state.bond.issueDate, maturityDate: state.bond.maturityDate } : {};
      return { issueDate: $('heroIssueDate').value, maturityDate: $('heroMaturityDate').value };
    }

    function syncPurchase() {
      var bounds = purchaseBounds();
      var input = $('heroPurchaseDate');
      input.min = isIsoDate(bounds.issueDate) ? bounds.issueDate : '';
      input.max = isIsoDate(bounds.maturityDate) ? addDaysIso(bounds.maturityDate, -1) : '';
      if (!state.dateEdited || !isIsoDate(input.value)) input.value = defaultPurchaseDate(todayIso(new win.Date()), input.min);
      else if (input.min && input.value < input.min) input.value = input.min;
      refreshPrice();
    }

    function setPrice(value) {
      $('heroPrice').value = formatPrice(value);
    }

    function setPriceHint(text) {
      $('heroPriceHint').textContent = text;
    }

    function stopPriceRequest() {
      if (priceController) priceController.abort();
      priceController = null;
    }

    function refreshPrice() {
      stopPriceRequest();
      if (state.priceEdited) { setPriceHint(EDITED_PRICE_HINT); return; }
      var bond = priceBond();
      var date = $('heroPurchaseDate').value;
      if (!bond || !isIsoDate(date)) {
        setPrice(DEFAULT_PRICE);
        dayPrice = false;
        setPriceHint('');
        return;
      }
      var bounds = purchaseBounds();
      if (purchaseRangeError(date, bounds.issueDate, bounds.maturityDate)) { setPriceHint(''); return; }
      if (!apiBase) { showDayPrice(date, { failed: true }); return; }
      var accruedApplies = bond.detail ? !!bond.detail.accruedInterestApplies : true;
      var key = bond.isin + '|' + date + '|' + accruedApplies;
      if (priceCache[key]) { showDayPrice(date, priceCache[key]); return; }
      setPriceHint(dotDate(date) + ' 거래 가격을 찾는 중…');
      var controller = new win.AbortController();
      priceController = controller;
      request(apiBase + '/bonds/' + encodeURIComponent(bond.isin) + '/prices?date=' + date, controller).then(function (res) {
        if (priceController !== controller) return;
        priceController = null;
        var result = res.status === 200 && res.body ? { fill: dayPriceFill(res.body, accruedApplies) } : { failed: true };
        if (!result.failed) priceCache[key] = result;
        showDayPrice(date, result);
      }, function () {
        if (priceController !== controller) return;
        priceController = null;
        showDayPrice(date, { failed: true });
      });
    }

    function showDayPrice(date, result) {
      dayPrice = !!(result.fill && result.fill.value != null);
      setPrice(dayPrice ? result.fill.value : DEFAULT_PRICE);
      setPriceHint(dayPriceHint(date, result));
    }

    function syncAmountChips() {
      var budget = parseBudget($('heroBudget').value);
      doc.querySelectorAll('.amounts button').forEach(function (button, i) { button.setAttribute('aria-pressed', String(AMOUNT_WON[i] === budget)); });
    }

    function submit(event) {
      event.preventDefault();
      if (detailPending || priceController) { setError('단가를 채우는 중이에요. 잠시 후 다시 눌러 주세요.'); return; }
      var input = readInput();
      var message = validate(input);
      if (message) { setError(message); return; }
      setError('');
      track('web_calc_submit', {
        placement: 'hero',
        mode: input.mode === 'bond' ? 'search' : 'direct',
        kind: input.mode === 'bond' ? (state.bond && state.bond.detail && state.bond.detail.interestKind) : input.kind,
        price_source: state.priceEdited ? 'edited' : dayPrice ? 'day_price' : 'default'
      });
      win.location.assign(campaignLink(new win.URL(CALCULATOR_PATH + '?' + calculatorQuery(input), doc.baseURI).href));
    }

    doc.querySelectorAll('[data-mode]').forEach(function (button) {
      button.addEventListener('click', function () {
        if (state.mode !== button.dataset.mode) track('web_calc_mode_change', { placement: 'hero', mode: button.dataset.mode === 'bond' ? 'search' : 'direct' });
        setMode(button.dataset.mode);
        if (button.id === 'bondListDirect') $('heroRate').focus();
      });
    });
    doc.querySelectorAll('.kinds [data-kind]').forEach(function (button) {
      button.addEventListener('click', function () {
        if (state.bond && state.bond.filled) state.bond.filled = false;
        applyKind(button.dataset.kind, true);
        setError('');
        renderInfo();
        syncPurchase();
      });
    });
    doc.querySelectorAll('.amounts button').forEach(function (button, i) {
      button.addEventListener('click', function () {
        $('heroBudget').value = formatWon(AMOUNT_WON[i]);
        syncAmountChips();
        setError('');
      });
    });
    $('heroBudget').addEventListener('input', function () { syncAmountChips(); setError(''); });
    $('heroBudget').addEventListener('blur', function () {
      var digits = String($('heroBudget').value).trim();
      if (/^[\d,]+$/.test(digits)) {
        var value = Number(digits.replace(/,/g, ''));
        if (Number.isSafeInteger(value)) $('heroBudget').value = formatWon(value);
      }
      syncAmountChips();
    });
    $('heroQuery').addEventListener('input', function () {
      setError('');
      applyQuery(false);
      trackSearch();
    });
    $('heroQuery').addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && $('heroQuery').value) {
        event.preventDefault();
        $('heroQuery').value = '';
        applyQuery(false);
      } else if (event.key === 'ArrowDown') {
        var first = nextBondRow(-1, 1);
        if (first < 0) return;
        event.preventDefault();
        listView.scrollTop = 0;
        focusRow(first);
      }
    });
    $('bondQueryClear').addEventListener('click', function () {
      $('heroQuery').value = '';
      applyQuery(false);
      $('heroQuery').focus();
    });
    $('bondForm').addEventListener('submit', function (event) {
      event.preventDefault();
      if (list.shown.length === 1) pickBond(list.shown[0]);
    });
    listView.addEventListener('scroll', scheduleRows, { passive: true });
    win.addEventListener('resize', scheduleRows);
    rowsView.addEventListener('click', function (event) {
      var button = event.target.closest('button[data-row]');
      var row = button && list.layout ? list.layout.rows[Number(button.dataset.row)] : null;
      if (row && row.bond) pickBond(row.bond);
    });
    rowsView.addEventListener('keydown', function (event) {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      var button = event.target.closest('button[data-row]');
      if (!button) return;
      event.preventDefault();
      var next = nextBondRow(Number(button.dataset.row), event.key === 'ArrowDown' ? 1 : -1);
      if (next > -1) focusRow(next);
      else if (event.key === 'ArrowUp') $('heroQuery').focus();
    });
    $('heroClear').addEventListener('click', clearPick);
    $('calcForm').addEventListener('submit', submit);
    $('calcForm').addEventListener('input', function () { setError(''); });
    $('directPanel').addEventListener('input', function () { setError(''); renderInfo(); });
    $('directPanel').addEventListener('change', renderInfo);
    ['heroIssueDate', 'heroMaturityDate'].forEach(function (id) { $(id).addEventListener('change', syncPurchase); });
    $('heroPurchaseDate').addEventListener('change', function () {
      var value = $('heroPurchaseDate').value;
      state.dateEdited = isIsoDate(value);
      if (!state.dateEdited) { syncPurchase(); return; }
      var bounds = purchaseBounds();
      setError(purchaseRangeError(value, bounds.issueDate, bounds.maturityDate));
      refreshPrice();
    });
    $('heroPrice').addEventListener('input', function () {
      state.priceEdited = true;
      stopPriceRequest();
      setPriceHint(EDITED_PRICE_HINT);
    });
    $('heroPrice').addEventListener('blur', function () {
      var text = $('heroPrice').value.trim();
      if (!text) { state.priceEdited = false; refreshPrice(); return; }
      var value = parsePrice(text);
      if (isFinite(value)) $('heroPrice').value = formatPrice(value);
    });
    applyKind('COUPON', true);
    renderInfo();
    syncAmountChips();
    syncPurchase();
    loadList();
  }

   
  function mountCarousel(doc) {
    var carousel = doc.querySelector('.carousel');
    if (!carousel) return;
    var cards = Array.prototype.slice.call(carousel.querySelectorAll('.cc'));
    var dots = Array.prototype.slice.call(carousel.querySelectorAll('.cc-dots button'));
    var status = doc.getElementById('ccStatus');
    var count = cards.length;
    var active = 0;
    var startX = null;
    var swiped = false;
    function render() {
      cards.forEach(function (card, index) {
        var offset = (((index - active) % count) + count) % count;
        if (offset > count / 2) offset -= count;
        card.dataset.pos = count % 2 === 0 && offset === count / 2 ? 'back' : String(offset);
        card.setAttribute('aria-hidden', String(offset !== 0));
        card.tabIndex = offset === 0 ? 0 : -1;
      });
      dots.forEach(function (dot, index) { dot.setAttribute('aria-current', String(index === active)); });
      status.textContent = (active + 1) + ' / ' + count + ' · ' + cards[active].dataset.name;
    }
    function go(index) { active = ((index % count) + count) % count; render(); }
    carousel.querySelector('.cc-prev').addEventListener('click', function () { go(active - 1); });
    carousel.querySelector('.cc-next').addEventListener('click', function () { go(active + 1); });
    dots.forEach(function (dot, index) { dot.addEventListener('click', function () { go(index); }); });
    carousel.addEventListener('keydown', function (event) {
      if (event.key === 'ArrowLeft') { event.preventDefault(); go(active - 1); }
      if (event.key === 'ArrowRight') { event.preventDefault(); go(active + 1); }
    });
    carousel.addEventListener('pointerdown', function (event) { startX = event.clientX; swiped = false; });
    carousel.addEventListener('pointerup', function (event) {
      if (startX === null) return;
      var dx = event.clientX - startX;
      if (Math.abs(dx) > 40) { swiped = true; go(active + (dx < 0 ? 1 : -1)); }
      startX = null;
    });
    carousel.addEventListener('click', function (event) { if (swiped) { event.preventDefault(); swiped = false; } }, true);
    render();
  }

  function mountMenu(doc) {
    var menu = doc.getElementById('menuButton');
    var navlinks = doc.getElementById('navlinks');
    if (!menu || !navlinks) return;
    function setMenu(open) {
      navlinks.classList.toggle('open', open);
      menu.setAttribute('aria-expanded', String(open));
      menu.setAttribute('aria-label', open ? '메뉴 닫기' : '메뉴 열기');
      menu.querySelector('use').setAttribute('href', open ? '#i-close' : '#i-menu');
    }
    menu.addEventListener('click', function () { setMenu(!navlinks.classList.contains('open')); });
    navlinks.querySelectorAll('a').forEach(function (link) { link.addEventListener('click', function () { setMenu(false); }); });
    doc.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && navlinks.classList.contains('open')) { setMenu(false); menu.focus(); }
    });
  }

  return {
    API_PATH: API_PATH, CALCULATOR_PATH: CALCULATOR_PATH, KINDS: KINDS, AMOUNT_WON: AMOUNT_WON, MAX_BUDGET: MAX_BUDGET,
    DEFAULT_PRICE: DEFAULT_PRICE, MAX_PRICE: MAX_PRICE,
    feedbackHost: feedbackHost, apiBaseForHost: apiBaseForHost, parseBudget: parseBudget, kindTag: kindTag, matchSub: matchSub,
    todayIso: todayIso, defaultPurchaseDate: defaultPurchaseDate, purchaseRangeError: purchaseRangeError, parsePrice: parsePrice,
    dayPriceFill: dayPriceFill, dayPriceHint: dayPriceHint, validate: validate, calculatorQuery: calculatorQuery, mount: mount,
    INITIALS: INITIALS, initialGroup: initialGroup, normalizeQuery: normalizeQuery, parseBondList: parseBondList, prepareBonds: prepareBonds,
    filterBonds: filterBonds, layoutBonds: layoutBonds, rowAtOffset: rowAtOffset, bondMeta: bondMeta, directSummary: directSummary
  };
});
