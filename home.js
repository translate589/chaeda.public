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
  var PANEL_MS = 320;
  var PANEL_FADE_MS = 220;
  var MAX_BUDGET = 100000000000;
  var AMOUNT_WON = [500000, 1000000, 5000000, 10000000];
   
  var DEFAULT_PRICE = 10000;
  var MAX_PRICE = 1000000;
  var PLACEHOLDER = { bond: '종목명 또는 ISIN 검색', direct: '종목을 찾으면 아래 조건을 채워 줘요 (선택)' };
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
     
    var state = { mode: 'bond', kind: 'COUPON', bond: null, matches: [], dateEdited: false, priceEdited: false };
    var searchTimer = null;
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

    var reduceMotion = win.matchMedia ? win.matchMedia('(prefers-reduced-motion: reduce)') : { matches: true };
    var panelAnim = null;

     
     
    function animatePanels(change, shown) {
      var box = $('heroPanels');
      var from = box.getBoundingClientRect().height;
      if (panelAnim) panelAnim.cancel();
      change();
      var to = box.getBoundingClientRect().height;
      if (reduceMotion.matches || !box.animate || Math.abs(from - to) < 1) return;
      box.classList.add('is-animating');
      var anim = box.animate([{ height: from + 'px' }, { height: to + 'px' }], { duration: PANEL_MS, easing: 'cubic-bezier(.2,.7,.2,1)' });
      panelAnim = anim;
      if (shown) shown.animate([{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }], { duration: PANEL_FADE_MS, delay: 60, easing: 'ease-out', fill: 'backwards' });
      var done = function () {
        if (panelAnim !== anim) return;
        box.classList.remove('is-animating');
        panelAnim = null;
      };
      anim.finished.then(done, done);
    }

    function setMode(mode) {
      if (state.mode === mode) return;
      state.mode = mode;
      setPressed('.mode [data-mode]', function (b) { return b.dataset.mode === mode; });
      animatePanels(function () {
        $('directPanel').hidden = mode !== 'direct';
        if (mode === 'direct' && state.bond && state.bond.detail && !state.bond.termsApplied) fillTerms(state.bond);
      }, mode === 'direct' ? $('directPanel') : null);
      $('heroQuery').placeholder = PLACEHOLDER[mode];
      closeMatches();
      setError('');
      renderPicked();
      syncPurchase();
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

    function closeMatches() {
      $('heroMatches').hidden = true;
      $('heroQuery').setAttribute('aria-expanded', 'false');
    }

    function showMatches(head, items, emptyMessage) {
      state.matches = items || [];
      $('heroMatchHead').textContent = head;
      $('heroMatchList').replaceChildren.apply($('heroMatchList'), state.matches.map(function (item) {
        var button = make('button', { type: 'button' }, [make('strong', { textContent: item.bondName || item.isinCode }), make('span', { textContent: matchSub(item) })]);
        button.addEventListener('click', function () { pickBond(item); });
        return make('li', {}, [button]);
      }));
      $('heroMatchList').hidden = !state.matches.length;
      $('heroNoMatch').hidden = !emptyMessage;
      $('heroNoMatch').querySelector('span').textContent = emptyMessage || '';
      $('heroMatches').hidden = false;
      $('heroQuery').setAttribute('aria-expanded', 'true');
    }

    function search() {
      var q = $('heroQuery').value.trim();
      win.clearTimeout(searchTimer);
      if (searchController) searchController.abort();
      searchController = null;
      if (!q) { closeMatches(); return; }
      searchTimer = win.setTimeout(function () {
        if (!apiBase) { showMatches('검색 결과', [], '이 주소에서는 검색 서버에 연결할 수 없어요.'); return; }
        var controller = new win.AbortController();
        searchController = controller;
        showMatches('찾는 중…', [], '');
        request(apiBase + '/bonds?limit=' + SEARCH_LIMIT + '&q=' + encodeURIComponent(q), controller).then(function (res) {
          if (searchController !== controller) return;
          if (res.status !== 200 || !res.body || !Array.isArray(res.body.items)) {
            showMatches('검색 결과', [], SEARCH_FAILED);
            track('web_calc_search', { placement: 'hero', result: 'error' }, { once: true });
            return;
          }
          var items = res.body.items;
          showMatches(items.length ? '검색 결과 ' + formatWon(res.body.totalCount || items.length) + '건' : '검색 결과', items, items.length ? '' : '‘' + q + '’에 맞는 종목이 없어요.');
          track('web_calc_search', { placement: 'hero', result: items.length ? 'has_results' : 'empty' }, { once: true });
        }, function () {
          if (searchController !== controller) return;
          showMatches('검색 결과', [], SEARCH_FAILED);
          track('web_calc_search', { placement: 'hero', result: 'error' }, { once: true });
        });
      }, SEARCH_DELAY_MS);
    }

    function renderPicked() {
      var b = state.bond;
      var picked = $('heroPicked');
      picked.hidden = !b;
      $('heroClear').hidden = !b;
      $('heroQuery').hidden = !!b;
      if (!b) return;
      var tag = state.mode === 'direct' && b.filled ? '조건 채움' : b.tag;
      picked.querySelector('.picked-tag').textContent = tag || '';
      picked.querySelector('.picked-tag').hidden = !tag;
      picked.querySelector('strong').textContent = b.name;
      picked.querySelector('.picked-sub').textContent = b.sub;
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
          renderPicked();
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

    function pickBond(item) {
      state.bond = { isin: item.isinCode, name: item.bondName || item.isinCode, sub: matchSub(item), tag: '', issueDate: null, maturityDate: item.maturityDate || null, detail: null };
      state.priceEdited = false;
      $('heroQuery').value = '';
      closeMatches();
      setError('');
      renderPicked();
      $('heroClear').focus();
      setPriceHint('종목 정보를 확인하는 중…');
      loadDetail(state.bond);
    }

    function clearPick() {
      state.bond = null;
      if (detailController) detailController.abort();
      detailPending = false;
      renderPicked();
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
        if (button.dataset.mode === 'direct' && button.closest('#heroMatches')) $('heroRate').focus();
      });
    });
    doc.querySelectorAll('.kinds [data-kind]').forEach(function (button) {
      button.addEventListener('click', function () {
         
        if (state.bond && state.bond.filled) { state.bond.filled = false; renderPicked(); }
        applyKind(button.dataset.kind, true);
        setError('');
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
    $('heroQuery').addEventListener('input', function () { setError(''); search(); });
    $('heroQuery').addEventListener('keydown', function (event) { if (event.key === 'Escape') closeMatches(); });
    doc.addEventListener('click', function (event) { if (!$('bondPanel').contains(event.target)) closeMatches(); });
    $('heroClear').addEventListener('click', clearPick);
     
    $('bondForm').addEventListener('submit', function (event) {
      event.preventDefault();
      if (!$('heroMatches').hidden && state.matches.length === 1) pickBond(state.matches[0]);
    });
    $('calcForm').addEventListener('submit', submit);
    $('calcForm').addEventListener('input', function () { setError(''); });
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
    $('heroQuery').placeholder = PLACEHOLDER.bond;
    syncAmountChips();
    syncPurchase();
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
    dayPriceFill: dayPriceFill, dayPriceHint: dayPriceHint, validate: validate, calculatorQuery: calculatorQuery, mount: mount
  };
});
