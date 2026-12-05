(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', function () { api.mount(root); }, { once: true });
  else api.mount(root);
})(typeof window === 'object' ? window : this, function () {
  'use strict';

  var API_PATH = '/v1/web/bond-calculator';
  var REQUEST_TIMEOUT_MS = 10000;
  var MAX_BUDGET = 100000000000;
  var MAX_PRICE = 1000000;
  var MANY_PAYMENTS = 6;
  var MAX_BARS = 60;
  var MINUS = '−';
   
  var CYCLE_MONTHS = ['1', '3', '6', '12'];
   
  var START_KEYS = ['kind', 'rate', 'cycle', 'issuePrice', 'issueDate', 'maturityDate', 'budget', 'purchaseDate', 'price'];

  var KINDS = {
    COUPON: {
      tag: '이표채', interest: '이자',
      help: '정해진 주기마다 이자를 받아요. 단가는 경과이자를 뺀 가격이에요.',
      preset: { rate: '5.4', cycle: '1', issueDate: '2026-10-23', maturityDate: '2028-11-23', price: '9,980' }
    },
    SIMPLE_AT_MATURITY: {
      tag: '단리채', how: '만기에 단리 이자', interest: '단리 이자',
      help: '만기에 단리 이자를 원금과 한 번에 받아요. 이자 주기는 넣지 않아요.',
      preset: { rate: '3.5', issueDate: '2026-06-15', maturityDate: '2028-06-15', price: '9,950' }
    },
    COMPOUND: {
      tag: '복리채', how: '만기에 복리 이자', interest: '복리 이자',
      help: '해마다 이자가 원금에 붙고 만기에 한 번에 받아요.',
      preset: { rate: '1.0', issueDate: '2026-04-30', maturityDate: '2031-04-30', price: '8,654' }
    },
    COMPOUND_5_SIMPLE_2: {
      tag: '5년 복리 · 2년 단리', how: '5년 복리 후 단리', interest: '이자 (5년 복리 + 단리)',
      help: '5년은 복리, 남은 기간은 액면 기준 단리로 만기에 한 번에 받아요.',
      preset: { rate: '2.0', issueDate: '2026-02-28', maturityDate: '2033-02-28', price: '8,964' }
    },
    DISCOUNT: {
      tag: '할인채', how: '이자 없이 할인', interest: '이자',
      help: '이자 없이 액면보다 싸게 사요. 금리 대신 발행 단가를 넣어요(선택).',
      preset: { issuePrice: '9,600', issueDate: '2026-09-01', maturityDate: '2027-09-01', price: '9,700' }
    }
  };


  function isLocalHost(hostname) {
    return ['localhost', '127.0.0.1', '::1', '[::1]'].indexOf(String(hostname || '').toLowerCase()) !== -1;
  }

   
  function apiBaseForHost(hostname) {
    var host = String(hostname || '').toLowerCase();
    if (isLocalHost(host)) return 'http://127.0.0.1:8080/app' + API_PATH;
    if (host === 'chaeda.kr' || host === 'www.chaeda.kr') return 'https://api.chaeda.kr/app' + API_PATH;
    return '';
  }

  function parseAmount(text, maxDecimals) {
    var s = String(text == null ? '' : text).trim();
    var decimals = maxDecimals || 0;
    var pattern = decimals > 0
      ? new RegExp('^(\\d+|\\d{1,3}(,\\d{3})+)(\\.\\d{1,' + decimals + '})?$')
      : /^(\d+|\d{1,3}(,\d{3})+)$/;
    if (!pattern.test(s)) return NaN;
    return Number(s.replace(/,/g, ''));
  }

  function formatNumber(value) {
    return new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 4 }).format(value);
  }

  function won(value) {
    return formatNumber(value) + '원';
  }

  function signedWon(value) {
    if (value > 0) return '+' + won(value);
    if (value < 0) return MINUS + won(-value);
    return won(0);
  }

  function percent(value) {
    if (value === null || value === undefined || !isFinite(value)) return null;
    var fixed = Math.abs(value).toFixed(2);
    return (value < 0 && fixed !== '0.00' ? MINUS : '') + fixed + '%';
  }

  function dateText(iso) {
    return iso ? String(iso).replace(/-/g, '. ') : '—';
  }

  function monthText(iso) {
    return iso ? String(iso).slice(0, 7).replace('-', '. ') : '—';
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

  function cycleText(months) {
    if (!months) return '—';
    return months === 1 ? '매월 이자' : months + '개월마다 이자';
  }

  function kindTag(kind, months) {
    var meta = KINDS[kind];
    if (!meta) return '계산 미지원';
    if (kind === 'COUPON' && months) return meta.tag + ' · ' + (months === 1 ? '매월' : months + '개월');
    return meta.tag;
  }

  function kindHow(kind, months) {
    if (kind === 'COUPON') return cycleText(months);
    return KINDS[kind] ? KINDS[kind].how : '—';
  }

  function buildRequest(input) {
    var budget = parseAmount(input.budget, 0);
    if (!Number.isSafeInteger(budget) || budget < 1 || budget > MAX_BUDGET) {
      return { field: 'budget', error: '투자 금액을 1원부터 1,000억원 사이의 정수로 입력해 주세요.' };
    }
    var price = parseAmount(input.price, 4);
    if (!isFinite(price) || price <= 0 || price > MAX_PRICE) {
      return { field: 'price', error: '액면 1만원당 매입 단가를 0원 초과, 100만원 이하로 입력해 주세요. 소수는 넷째 자리까지 넣을 수 있어요.' };
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.purchaseDate || '')) {
      return { field: 'purchaseDate', error: '매입일을 골라 주세요.' };
    }
    var payload = { budgetAmount: budget, cleanUnitPrice: String(input.price).replace(/,/g, ''), purchaseDate: input.purchaseDate };

    if (input.mode === 'bond') {
      if (!input.isinCode) return { field: 'query', error: '계산할 채권을 검색해 골라 주세요.' };
      payload.isinCode = input.isinCode;
      return { payload: payload };
    }

    var kind = KINDS[input.kind] ? input.kind : 'COUPON';
    var terms = { interestKind: kind, issueDate: input.issueDate, maturityDate: input.maturityDate };
    if (kind !== 'DISCOUNT') {
      var rate = parseAmount(input.rate, 4);
      if (!isFinite(rate) || rate <= 0 || rate > 100) {
        return { field: 'rate', error: '표면금리를 0% 초과, 100% 이하로 입력해 주세요.' };
      }
      terms.couponRate = String(input.rate).replace(/,/g, '');
    }
    if (kind === 'COUPON') terms.interestPaymentCycleMonths = Number(input.cycle);
    if (kind === 'DISCOUNT' && String(input.issuePrice || '').trim()) {
      var issuePrice = parseAmount(input.issuePrice, 0);
      if (!Number.isSafeInteger(issuePrice) || issuePrice < 1 || issuePrice > 9999) {
        return { field: 'issuePrice', error: '발행 단가는 1원부터 9,999원 사이로 넣거나 비워 두세요.' };
      }
      terms.issueUnitPrice = issuePrice;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(terms.issueDate || '')) return { field: 'issueDate', error: '발행일을 골라 주세요.' };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(terms.maturityDate || '')) return { field: 'maturityDate', error: '만기일을 골라 주세요.' };
    if (terms.maturityDate <= terms.issueDate) return { field: 'maturityDate', error: '만기일은 발행일보다 뒤여야 해요.' };
    payload.terms = terms;
    return { payload: payload };
  }

  function isIsoDate(text) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text || '')) return false;
    var date = new Date(text + 'T00:00:00Z');
    return !isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text;
  }

   
   
   
  function startParams(href) {
    var params;
    try { params = new URL(href).searchParams; } catch (error) { return { bond: null, direct: null, budget: null }; }
    var get = function (key) { return String(params.get(key) || '').trim(); };
    var bond = get('bond');
    var budget = parseAmount(get('budget'), 0);
    var start = {
      bond: /^[A-Za-z0-9]{12}$/.test(bond) ? bond.toUpperCase() : null,
      direct: null,
      budget: Number.isSafeInteger(budget) && budget >= 1 && budget <= MAX_BUDGET ? budget : null
    };
    if (isIsoDate(get('purchaseDate'))) start.purchaseDate = get('purchaseDate');
    var price = parseAmount(get('price'), 4);
    if (isFinite(price) && price > 0 && price <= MAX_PRICE) start.price = price;
    var kind = get('kind');
    if (start.bond || !Object.prototype.hasOwnProperty.call(KINDS, kind)) return start;
    var direct = { kind: kind };
    var rate = parseAmount(get('rate'), 4);
    if (kind !== 'DISCOUNT' && isFinite(rate) && rate > 0 && rate <= 100) direct.rate = formatNumber(rate);
    if (kind === 'COUPON' && CYCLE_MONTHS.indexOf(get('cycle')) !== -1) direct.cycle = get('cycle');
    var issuePrice = parseAmount(get('issuePrice'), 0);
    if (kind === 'DISCOUNT' && Number.isSafeInteger(issuePrice) && issuePrice >= 1 && issuePrice <= 9999) direct.issuePrice = formatNumber(issuePrice);
     
    if (kind === 'DISCOUNT' && params.has('issuePrice') && !get('issuePrice')) direct.issuePrice = '';
    var issueDate = get('issueDate');
    var maturityDate = get('maturityDate');
    if (isIsoDate(issueDate) && isIsoDate(maturityDate) && maturityDate > issueDate) {
      direct.issueDate = issueDate;
      direct.maturityDate = maturityDate;
    }
    start.direct = direct;
    return start;
  }

  function fieldId(serverField) {
    return {
      budgetAmount: 'budget', cleanUnitPrice: 'price', purchaseDate: 'purchaseDate',
      'terms.issueDate': 'issueDate', 'terms.maturityDate': 'maturityDate', 'terms.couponRate': 'rate'
    }[serverField] || null;
  }

  function paymentRow(payment, index, postTax) {
    var maturity = payment.kind === 'MATURITY';
    return {
      type: 'row',
      no: (index + 1) + '회차',
      date: dateText(payment.paymentDate),
      label: maturity ? (payment.couponAmount > 0 ? '만기 원금 + 마지막 이자' : '만기 원금') : '정기 이자',
      amount: won(payment.amount),
      note: postTax && payment.taxAmount > 0 ? '세금 ' + won(payment.taxAmount) + ' 차감' : '',
      maturity: maturity
    };
  }

  function roundsModel(payments, open, postTax) {
    var n = payments.length;
    var rows = payments.map(function (p, i) { return paymentRow(p, i, postTax); });
    if (n <= MANY_PAYMENTS) return { items: rows, collapsible: false, badge: '총 ' + n + '회' };
    if (!open) {
      var hidden = payments.slice(3, n - 1);
      var sum = hidden.reduce(function (acc, p) { return acc + p.amount; }, 0);
      var same = hidden.every(function (p) { return p.amount === hidden[0].amount; });
      var gap = {
        type: 'gap',
        title: '4 ~ ' + (n - 1) + '회차 · ' + hidden.length + '회 접혀 있음',
        sum: (same ? '회당 ' + won(hidden[0].amount) + ' · ' : '') + '합계 ' + won(sum)
      };
      return { items: [rows[0], rows[1], rows[2], gap, rows[n - 1]], collapsible: true, badge: n + '회 중 4회 표시', button: '나머지 ' + hidden.length + '회 펼쳐 보기' };
    }
    var items = [];
    var year = null;
    var head = null;
    payments.forEach(function (p, i) {
      var y = String(p.paymentDate).slice(0, 4);
      if (y !== year) {
        year = y;
        head = { type: 'year', year: y, count: 0, sum: 0, hasPrincipal: false };
        items.push(head);
      }
      head.count += 1;
      head.sum += p.amount;
      head.hasPrincipal = head.hasPrincipal || p.principalAmount > 0;
      items.push(rows[i]);
    });
    items.forEach(function (item) {
      if (item.type !== 'year') return;
      item.title = item.year + '년 · ' + item.count + '회';
      item.total = '합계 ' + won(item.sum) + (item.hasPrincipal ? ' (원금 포함)' : '');
    });
    return { items: items, collapsible: true, badge: '전체 ' + n + '회', button: '접기' };
  }

  function barYears(payments) {
    var groups = [];
    payments.forEach(function (p) {
      var y = String(p.paymentDate).slice(0, 4);
      var last = groups[groups.length - 1];
      if (last && last.year === y) last.count += 1;
      else groups.push({ year: y, count: 1 });
    });
    return groups;
  }

  function breakdownText(kind, scenario, postTax) {
    var last = scenario.payments[scenario.payments.length - 1];
    var principal = last.principalAmount;
    if (kind === 'DISCOUNT') {
      if (postTax && scenario.discountTaxAmount > 0) return '원금 ' + won(principal) + ' ' + MINUS + ' 할인 차익 세금 ' + won(scenario.discountTaxAmount);
      return '원금 ' + won(principal) + ' · 이자 없음 (단가와 액면의 차이가 수익)';
    }
    var interest = scenario.maturityCouponAmount;
    var taxNote = postTax && last.taxAmount > 0 ? ' (세금 ' + won(last.taxAmount) + ' 차감)' : '';
    if (kind === 'COUPON') return '만기 원금 ' + won(principal) + ' + 마지막 이자 ' + won(interest) + taxNote;
    var label = postTax ? '이자' : KINDS[kind].interest;
    return '원금 ' + won(principal) + ' + ' + label + ' ' + won(interest) + taxNote;
  }

  function compositionModel(kind, scenario, postTax) {
    var last = scenario.payments[scenario.payments.length - 1];
    var parts;
    if (kind === 'DISCOUNT') {
      parts = postTax && scenario.discountTaxAmount > 0
        ? [['세후 원금', last.principalAmount - scenario.discountTaxAmount, 'var(--lav300)'], ['할인 차익 세금', scenario.discountTaxAmount, 'var(--g400)']]
        : [['원금 (액면)', last.principalAmount, 'var(--lav300)']];
    } else {
      parts = [['원금', last.principalAmount, 'var(--lav300)'], [postTax ? '세후 이자' : KINDS[kind].interest, scenario.maturityCouponAmount, 'var(--mint500)']];
      if (postTax && last.taxAmount > 0) parts.push(['세금', last.taxAmount, 'var(--g400)']);
    }
    var total = parts.reduce(function (acc, p) { return acc + Math.max(p[1], 0); }, 0) || 1;
    return parts.map(function (p) {
      return { label: p[0], amount: won(p[1]), width: (Math.max(p[1], 0) / total * 100).toFixed(2) + '%', color: p[2] };
    });
  }

  function trackModel(kind, issueDate, purchaseDate, maturityDate, holdingDays) {
    if (!issueDate || !maturityDate) return null;
    var start = Date.parse(issueDate);
    var end = Date.parse(maturityDate);
    if (!(end > start)) return null;
    var pos = function (iso) { return Math.min(Math.max((Date.parse(iso) - start) / (end - start) * 100, 0), 100); };
    var buy = pos(purchaseDate);
    var axis = [{ at: issueDate, text: '발행 ' + monthText(issueDate) }, { at: purchaseDate, text: '매입 ' + monthText(purchaseDate) }, { at: maturityDate, text: '만기 ' + monthText(maturityDate) }];
    var model = { pin: buy.toFixed(2) + '%', segs: [], axis: axis };
    if (kind === 'SIMPLE_AT_MATURITY') {
      model.segs.push({ left: buy.toFixed(2) + '%', right: '0%', color: 'var(--mint500)' });
      model.note = '앱과 같이 매입일부터 만기까지 ' + formatNumber(holdingDays) + '일치 단리 이자를 세요.';
    } else if (kind === 'COMPOUND') {
      model.segs.push({ left: '0%', right: '0%', color: 'var(--mint500)' });
      model.note = '발행일부터 해마다 이자가 원금에 붙어요.';
    } else if (kind === 'COMPOUND_5_SIMPLE_2') {
      var fiveIso = addYearsIso(issueDate, 5);
      var five = pos(fiveIso);
      model.segs.push({ left: '0%', right: (100 - five).toFixed(2) + '%', color: 'var(--mint500)' });
      model.segs.push({ left: five.toFixed(2) + '%', right: '0%', color: 'var(--lav300)' });
      axis.push({ at: fiveIso, text: '복리 끝 ' + monthText(fiveIso) });
      model.note = '처음 5년은 복리로 불어나고, 남은 기간은 액면 기준 단리 이자가 붙어요.';
    } else if (kind === 'DISCOUNT') {
      model.note = '중간에 받는 돈 없이 만기에 액면을 받아요. 단가와 액면의 차이가 수익이에요.';
    } else {
      return null;
    }
    axis.sort(function (a, b) { return a.at < b.at ? -1 : a.at > b.at ? 1 : 0; });
    return model;
  }

   
   
   
  function referenceFill(referencePrice, accruedApplies) {
    if (!referencePrice) return null;
    var closePrice = Number(referencePrice.price);
    var hasClean = referencePrice.cleanPrice != null && referencePrice.cleanPrice !== '';
    var cleanPrice = hasClean ? Number(referencePrice.cleanPrice) : null;
    return {
      value: hasClean ? cleanPrice : accruedApplies ? null : closePrice,
      closePrice: closePrice,
      accrued: hasClean ? Math.round((closePrice - cleanPrice) * 10) / 10 : null,
      baseDate: referencePrice.baseDate || null
    };
  }

  function detailsModel(result, postTax) {
    var p = result.purchase;
    var list = [['매입 가능 액면', won(p.faceAmount) + ' (1만원 × ' + formatNumber(p.quantity) + ')'], ['단가 금액', won(p.cleanPurchaseAmount)]];
    if (result.bond.accruedInterestApplies) {
      list.push(['경과이자', won(p.accruedInterestAmount) + (p.previousCouponDate ? ' (' + dateText(p.previousCouponDate) + ' ~ ' + dateText(p.purchaseDate) + ')' : '')]);
    }
    list.push(['예상 결제액', won(p.settlementAmount)], ['남는 예산', won(p.remainingBudgetAmount)], ['보유 기간', formatNumber(p.holdingDays) + '일']);
    list.push(['전체 이자 (세전)', won(result.preTax.totalCouponAmount)]);
    if (postTax) {
      list.push(['원천징수 세금 (15.4%)', won(result.postTax.totalTaxAmount)]);
      if (result.postTax.discountTaxAmount > 0) list.push(['그중 할인 차익 세금', won(result.postTax.discountTaxAmount)]);
    }
    var scenario = postTax ? result.postTax : result.preTax;
    list.push(['총손익 (' + (postTax ? '세후' : '세전') + ')', signedWon(scenario.profitAmount)]);
    return list;
  }


  function mount(win) {
    var doc = win.document;
    var $ = function (id) { return doc.getElementById(id); };
    var apiBase = apiBaseForHost(win.location.hostname);
    var state = {
      mode: 'direct', kind: 'COUPON', tax: 'pre', roundsOpen: false,
      bond: null, result: null, lastPayload: null, startPrice: false,
      searchItems: [], active: -1
    };
    var calcTimer = null;
    var searchTimer = null;
    var calcController = null;
    var searchController = null;
    var announceTimer = null;
    var resultEntry = 'default';

    function track(name, details, options) {
      var acquisition = win.ChaedaAcquisition;
      if (acquisition && typeof acquisition.track === 'function') acquisition.track(name, details, options);
    }

    function trackMode(mode) {
      if (state.mode !== mode) track('web_calc_mode_change', { placement: 'calculator', mode: mode === 'bond' ? 'search' : 'direct' });
    }

    function trackResult(result) {
      track('web_calc_result', {
        placement: 'calculator',
        result: result,
        mode: state.mode === 'bond' ? 'search' : 'direct',
        kind: state.mode === 'bond' ? (state.bond && state.bond.bond && state.bond.bond.interestKind) : state.kind,
        entry: resultEntry
      }, { once: true });
      resultEntry = 'manual';
    }

    function el(tag, attrs, children) {
      var node = doc.createElement(tag);
      Object.keys(attrs || {}).forEach(function (key) {
        var value = attrs[key];
        if (value === null || value === undefined || value === false) return;
        if (key === 'text') node.textContent = value;
        else if (key === 'class') node.className = value;
        else node.setAttribute(key, value === true ? '' : value);
      });
      (children || []).forEach(function (child) { if (child) node.appendChild(child); });
      return node;
    }

    function announce(text) {
      clearTimeout(announceTimer);
      announceTimer = setTimeout(function () { $('announce').textContent = text; }, 300);
    }

    function request(url, options, controller) {
      var timer = setTimeout(function () { controller.abort(); }, REQUEST_TIMEOUT_MS);
      return win.fetch(url, Object.assign({ signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer' }, options || {}))
        .then(function (response) {
          clearTimeout(timer);
          return response.json().catch(function () { return null; }).then(function (body) { return { status: response.status, body: body }; });
        }, function (error) { clearTimeout(timer); throw error; });
    }


    function inputs() {
      return {
        mode: state.mode, kind: state.kind,
        budget: $('budget').value, price: $('price').value, purchaseDate: $('purchaseDate').value,
        rate: $('rate').value, cycle: $('cycle').value, issuePrice: $('issuePrice').value,
        issueDate: $('issueDate').value, maturityDate: $('maturityDate').value,
        isinCode: state.bond && state.bond.status === 'SUPPORTED' ? state.bond.bond.isinCode : null
      };
    }

    function markInvalid(id) {
      Array.prototype.forEach.call(doc.querySelectorAll('.bc-field[data-invalid]'), function (field) { field.removeAttribute('data-invalid'); });
      Array.prototype.forEach.call(doc.querySelectorAll('[aria-invalid]'), function (input) { input.removeAttribute('aria-invalid'); });
      var input = id ? $(id) : null;
      if (input && input.closest('.bc-field')) {
        input.closest('.bc-field').setAttribute('data-invalid', 'true');
        input.setAttribute('aria-invalid', 'true');
      }
    }

    function syncBudgetChips() {
      var budget = parseAmount($('budget').value, 0);
      Array.prototype.forEach.call(doc.querySelectorAll('[data-budget]'), function (chip) {
        chip.setAttribute('aria-pressed', String(Number(chip.getAttribute('data-budget')) === budget));
      });
    }

    function priceHint() {
      if (state.mode === 'direct') {
        return state.kind === 'COUPON' ? '액면 1만원당 · 경과이자 제외 가격이에요.' : '액면 1만원당 매매 가격이에요. 경과이자를 따로 더하지 않아요.';
      }
      if (!state.bond) return '종목을 고르면 참고 종가를 채워요.';
      var b = state.bond;
      var base = b.bond.accruedInterestApplies ? '액면 1만원당 · 경과이자 제외' : '액면 1만원당 매매 가격 · 경과이자 따로 없음';
      var fill = referenceFill(b.referencePrice, b.bond.accruedInterestApplies);
      if (state.startPrice) {
        return base + ' · 홈에서 넣은 단가예요' + (fill ? ' · 최근 참고 종가 ' + won(fill.closePrice) + (fill.baseDate ? ' (' + dateText(fill.baseDate) + ')' : '') : '');
      }
      if (fill && fill.accrued != null) {
        return base + ' · 참고 종가 ' + won(fill.closePrice) + (fill.baseDate ? '(' + dateText(fill.baseDate) + ')' : '') +
          '은 경과이자 포함 가격이라 경과이자 ' + formatNumber(fill.accrued) + '원을 빼서 채웠어요';
      }
      if (fill && fill.value == null) {
        return base + ' · 참고 종가 ' + won(fill.closePrice) + (fill.baseDate ? '(' + dateText(fill.baseDate) + ')' : '') + '에서 경과이자를 빼지 못해 직접 입력해요.';
      }
      if (fill) return base + ' · 참고 종가 ' + won(fill.closePrice) + (fill.baseDate ? ' (' + dateText(fill.baseDate) + ')' : '');
      return base + ' · 참고 종가가 없어 직접 입력해요.';
    }


    function setMode(mode) {
      state.startPrice = false;
      if (state.mode === 'direct' && mode === 'bond') state.directPrice = $('price').value;
      var restoreDirect = state.mode === 'bond' && mode === 'direct' && state.directPrice;
      state.mode = mode;
      if (restoreDirect) $('price').value = state.directPrice;
      Array.prototype.forEach.call(doc.querySelectorAll('[data-mode]'), function (button) {
        button.setAttribute('aria-pressed', String(button.getAttribute('data-mode') === mode));
      });
      $('bondPanel').hidden = mode !== 'bond';
      $('directPanel').hidden = mode !== 'direct';
      if (mode === 'direct') {
        updateUrl(null);
        applyKind(state.kind, false);
      } else if (state.bond) {
         
        var fill = referenceFill(state.bond.referencePrice, state.bond.bond.accruedInterestApplies);
        if (fill) $('price').value = fill.value != null ? formatNumber(fill.value) : '';
        updateUrl(state.bond.bond.isinCode);
      } else {
        $('price').value = '';
      }
      $('priceHint').textContent = priceHint();
      scheduleCalc(0);
    }

    function applyKind(kind, usePreset) {
      state.kind = kind;
      var meta = KINDS[kind];
      Array.prototype.forEach.call(doc.querySelectorAll('[data-kind]'), function (button) {
        button.setAttribute('aria-pressed', String(button.getAttribute('data-kind') === kind));
      });
      $('kindHelp').textContent = meta.help;
      $('rateBox').hidden = kind === 'DISCOUNT';
      $('cycleBox').hidden = kind !== 'COUPON';
      $('issuePriceBox').hidden = kind !== 'DISCOUNT';
      if (usePreset !== false) {
        var p = meta.preset;
        $('rate').value = p.rate || '';
        if (p.cycle) $('cycle').value = p.cycle;
        $('issuePrice').value = p.issuePrice || '';
        $('issueDate').value = p.issueDate;
        $('maturityDate').value = p.maturityDate;
        $('price').value = p.price;
      }
      $('priceHint').textContent = priceHint();
    }


    function clearResult(statusText) {
      state.result = null;
      $('maturityOut').textContent = '—';
      $('breakdown').textContent = '계산 조건을 확인해 주세요.';
      ['m1Out', 'totalOut', 'profitOut', 'hprOut', 'simpleOut', 'ytmOut'].forEach(function (id) {
        $(id).textContent = '—';
        $(id).classList.remove('bc-negative');
      });
      $('daysOut').textContent = '';
      $('scheduleMeta').textContent = '';
      $('scheduleStatus').textContent = statusText || '유효한 계산 조건을 넣으면 일정을 보여드려요.';
      $('scheduleStatus').hidden = false;
      $('schedule').replaceChildren();
      $('details').replaceChildren(el('div', { class: 'bc-pair' }, [el('dt', { text: '계산 상태' }), el('dd', { text: '계산 대기' })]));
    }

    function showError(message, field, retry) {
      $('errorText').textContent = message;
      $('retry').hidden = !retry;
      $('error').hidden = false;
      markInvalid(field);
      announce(message);
    }

    function hideError() {
      $('error').hidden = true;
      markInvalid(null);
    }

    function render() {
      var result = state.result;
      if (!result) return;
      var postTax = state.tax === 'post';
      var scenario = postTax ? result.postTax : result.preTax;
      var kind = result.bond.interestKind;
      var payments = scenario.payments;
      var last = payments[payments.length - 1];

      $('maturityOut').textContent = formatNumber(scenario.maturityPaymentAmount);
      $('breakdown').textContent = breakdownText(kind, scenario, postTax);
      if (kind === 'COUPON') {
        $('m1Label').textContent = '만기 전 받는 이자';
        $('m1Out').textContent = won(scenario.totalReceiptAmount - last.amount);
      } else {
        $('m1Label').textContent = '예상 결제액';
        $('m1Out').textContent = won(result.purchase.settlementAmount);
      }
      $('totalOut').textContent = won(scenario.totalReceiptAmount);
      $('profitOut').textContent = signedWon(scenario.profitAmount);

      var yields = [['hprOut', percent(scenario.holdingPeriodReturnPct), '—'], ['simpleOut', percent(scenario.simpleAnnualizedReturnPct), '산출 불가'], ['ytmOut', percent(scenario.yieldToMaturityPct), '산출 범위 밖']];
      yields.forEach(function (y) {
        $(y[0]).textContent = y[1] || y[2];
        $(y[0]).classList.toggle('bc-negative', !!y[1] && y[1].charAt(0) === MINUS);
      });
      $('daysOut').textContent = '보유 ' + formatNumber(result.purchase.holdingDays) + '일.';
      $('yieldMeta').textContent = (postTax ? '세후' : '세전') + ' · 소수 둘째 자리';
      $('scheduleMeta').textContent = (payments.length > 1 ? '총 ' + payments.length + '회' : '만기 1회') + ' · ' + (postTax ? '세후' : '세전');
      $('scheduleStatus').hidden = true;
      renderSchedule(kind, scenario, postTax);
      $('details').replaceChildren.apply($('details'), detailsModel(result, postTax).map(function (pair) {
        return el('div', { class: 'bc-pair' }, [el('dt', { text: pair[0] }), el('dd', { text: pair[1] })]);
      }));
    }

    function renderSchedule(kind, scenario, postTax) {
      var box = $('schedule');
      var nodes = [];
      var payments = scenario.payments;
      if (kind === 'COUPON') {
        if (payments.length > MANY_PAYMENTS) {
          var months = state.result.bond.interestPaymentCycleMonths;
          var first = payments[0];
          var regular = payments[Math.min(1, payments.length - 2)];
          nodes.push(el('div', { class: 'bc-stats' }, [
            el('div', { class: 'bc-stat' }, [el('small', { text: '지급 주기' }), el('b', { text: months === 1 ? '매월 ' + Number(first.paymentDate.slice(8)) + '일' : (months ? months + '개월마다' : '정기') })]),
            el('div', { class: 'bc-stat' }, [el('small', { text: '회당 이자' }), el('b', { text: won(regular.amount) })]),
            el('div', { class: 'bc-stat' }, [el('small', { text: '다음 지급' }), el('b', { text: dateText(first.paymentDate) })])
          ]));
          if (payments.length <= MAX_BARS) nodes.push(barsFigure(payments));
        }
        nodes.push(roundsBox(payments, postTax));
      } else {
        nodes.push(singleBox(kind, scenario, postTax));
      }
      box.replaceChildren.apply(box, nodes);
    }

    function barsFigure(payments) {
      var n = payments.length;
      var bars = payments.map(function (p, i) { return el('span', { class: i === n - 1 ? 'is-last' : null }); });
      var years = barYears(payments);
      return el('figure', { class: 'bc-bars' }, [
        el('div', { class: 'bc-bars-row', role: 'img', style: 'grid-template-columns:repeat(' + n + ',minmax(0,1fr))', 'aria-label': dateText(payments[0].paymentDate) + '부터 ' + dateText(payments[n - 1].paymentDate) + '까지 ' + n + '회 지급, 마지막에 원금 함께 지급' }, bars),
        el('div', { class: 'bc-bars-years', 'aria-hidden': 'true', style: 'grid-template-columns:' + years.map(function (y) { return y.count + 'fr'; }).join(' ') }, years.map(function (y) { return el('span', { text: y.year }); })),
        el('figcaption', {}, [
          el('span', { class: 'bc-key' }, [el('i', { 'aria-hidden': 'true' }), doc.createTextNode('정기 이자 ' + (n - 1) + '회')]),
          el('span', { class: 'bc-key' }, [el('i', { class: 'is-last', 'aria-hidden': 'true' }), doc.createTextNode('만기 원금 + 마지막 이자 (높이는 비율 아님)')])
        ])
      ]);
    }

    function roundsBox(payments, postTax) {
      var model = roundsModel(payments, state.roundsOpen, postTax);
      var list = el('ol', { id: 'roundsList' }, model.items.map(function (item) {
        if (item.type === 'gap') return el('li', { class: 'bc-round-gap' }, [el('b', { text: item.title }), el('span', { text: item.sum })]);
        if (item.type === 'year') return el('li', { class: 'bc-round-year' }, [el('b', { text: item.title }), el('span', { text: item.total })]);
        return el('li', { class: 'bc-round' + (item.maturity ? ' is-maturity' : '') }, [
          el('span', { class: 'bc-no', text: item.no }),
          el('div', { class: 'bc-when' }, [el('b', { text: item.date }), el('small', { text: item.label })]),
          el('div', { class: 'bc-amt' }, [el('b', { text: item.amount }), item.note ? el('small', { text: item.note }) : null])
        ]);
      }));
      var children = [
        el('header', {}, [el('h3', { id: 'roundsTitle', text: '회차별 지급 내역' }), el('span', { class: 'bc-tag', text: model.badge })]),
        el('div', { class: 'bc-round-cols', 'aria-hidden': 'true' }, [el('span', { text: '회차' }), el('span', { text: '지급일' }), el('span', { text: '받는 금액' })]),
        list
      ];
      if (model.collapsible) {
        var toggle = el('button', { type: 'button', class: 'bc-rounds-toggle', 'aria-expanded': String(state.roundsOpen), 'aria-controls': 'roundsList' }, [
          el('span', { text: model.button })
        ]);
        toggle.insertAdjacentHTML('beforeend', '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>');
        toggle.addEventListener('click', function () {
          state.roundsOpen = !state.roundsOpen;
          render();
          var again = doc.querySelector('.bc-rounds-toggle');
          if (again) again.focus();
        });
        children.push(el('div', { class: 'bc-rounds-foot' }, [toggle]));
      }
      return el('section', { class: 'bc-rounds', 'aria-labelledby': 'roundsTitle' }, children);
    }

    function singleBox(kind, scenario, postTax) {
      var last = scenario.payments[scenario.payments.length - 1];
      var parts = compositionModel(kind, scenario, postTax);
      var result = state.result;
      var track = trackModel(kind, result.bond.issueDate, result.purchase.purchaseDate, result.bond.maturityDate, result.purchase.holdingDays);
      var nodes = [
        el('div', { class: 'bc-single' }, [
          el('div', { class: 'bc-single-when' }, [el('i', { 'aria-hidden': 'true' }), el('div', {}, [el('b', { text: dateText(last.paymentDate) }), el('small', { text: '만기에 한 번에 받아요 · 중간 지급 없음' })])]),
          el('b', { text: won(last.amount) })
        ]),
        el('p', { class: 'bc-sub', text: '만기 금액 구성' }),
        el('div', { class: 'bc-comp', role: 'img', 'aria-label': parts.map(function (p) { return p.label + ' ' + p.amount; }).join(', ') }, parts.map(function (p) {
          return el('span', { style: 'width:' + p.width + ';background:' + p.color });
        })),
        el('ul', { class: 'bc-legend' }, parts.map(function (p) {
          return el('li', {}, [el('span', {}, [el('i', { 'aria-hidden': 'true', style: 'background:' + p.color }), doc.createTextNode(p.label)]), el('b', { text: p.amount })]);
        }))
      ];
      if (track) {
        nodes.push(el('p', { class: 'bc-sub', text: '이자가 붙는 기간' }));
        nodes.push(el('div', { class: 'bc-track', role: 'img', 'aria-label': track.note }, track.segs.map(function (s) {
          return el('span', { class: 'seg', style: 'left:' + s.left + ';right:' + s.right + ';background:' + s.color });
        }).concat([el('span', { class: 'pin', 'aria-hidden': 'true', style: 'left:' + track.pin })])));
        nodes.push(el('div', { class: 'bc-axis' }, track.axis.map(function (a) { return el('span', { text: a.text }); })));
        nodes.push(el('p', { class: 'bc-track-note', text: track.note }));
      }
      return el('div', {}, nodes);
    }


    function scheduleCalc(delay) {
      clearTimeout(calcTimer);
      calcTimer = setTimeout(calculate, delay === undefined ? 300 : delay);
    }

    function calculate() {
      var built = buildRequest(inputs());
      if (built.error) {
        if (calcController) calcController.abort();
        clearResult();
        if (state.mode === 'bond' && !state.bond) { hideError(); return; }
        if (state.mode === 'bond' && state.bond && state.bond.status !== 'SUPPORTED') return;
        showError(built.error, built.field, false);
        return;
      }
      if (!apiBase) { clearResult(); showError('이 주소에서는 계산 서버에 연결할 수 없어요.', null, false); return; }
      if (calcController) calcController.abort();
      var controller = new win.AbortController();
      calcController = controller;
      state.lastPayload = built.payload;
      $('ticket').setAttribute('aria-busy', 'true');
      request(apiBase + '/simulations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(built.payload) }, controller)
        .then(function (res) {
          if (calcController !== controller) return;
          $('ticket').removeAttribute('aria-busy');
          var body = res.body;
          if (res.status === 200 && body && body.status === 'SUPPORTED') {
            hideError();
            if (!state.result || JSON.stringify(state.result.bond) !== JSON.stringify(body.result.bond)) state.roundsOpen = false;
            state.result = body.result;
            render();
            var name = body.result.bond.bondName || '입력한 조건';
            var scenario = state.tax === 'post' ? body.result.postTax : body.result.preTax;
            announce(name + ' · 만기일 예상 수령액 ' + won(scenario.maturityPaymentAmount) + ' (' + (state.tax === 'post' ? '세후' : '세전') + ')');
            trackResult('supported');
          } else if (res.status === 200 && body && body.message) {
            clearResult();
            showError(body.message, fieldId(body.field), false);
            trackResult('unsupported');
          } else if (res.status === 422) {
            clearResult();
            showError('입력값을 다시 확인해 주세요.', null, false);
            trackResult('invalid');
          } else {
            clearResult('계산 서버 응답을 받지 못했어요.');
            showError('계산 서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.', null, true);
            trackResult('error');
          }
        }, function (error) {
          if (calcController !== controller) return;
          $('ticket').removeAttribute('aria-busy');
          if (error && error.name === 'AbortError' && controller.signal.aborted && calcController !== controller) return;
          clearResult('계산 서버 응답을 받지 못했어요.');
          showError('계산 서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.', null, true);
          trackResult('error');
        });
    }


    function hideMatches() {
      state.active = -1;
      $('matches').hidden = true;
      $('query').setAttribute('aria-expanded', 'false');
      $('query').removeAttribute('aria-activedescendant');
    }

    function renderMatches(items, message) {
      var list = $('matches');
      state.searchItems = items;
      state.active = -1;
      $('query').removeAttribute('aria-activedescendant');
      var nodes;
      if (message || !items.length) {
        var empty = el('li', { class: 'bc-match-empty', role: 'presentation' }, [doc.createTextNode(message || '맞는 종목이 없어요. 종목명이나 ISIN을 다시 확인해 주세요.')]);
        if (!message) {
          var toDirect = el('button', { type: 'button', text: '조건 직접 입력으로 계산하기' });
          toDirect.addEventListener('click', function () { hideMatches(); trackMode('direct'); setMode('direct'); });
          empty.appendChild(toDirect);
        }
        nodes = [empty];
      } else {
        nodes = items.map(function (item, i) {
          var sub = [item.isinCode, item.couponRate != null ? '연 ' + formatNumber(Number(item.couponRate)) + '%' : null, item.maturityDate ? '만기 ' + dateText(item.maturityDate) : null].filter(Boolean).join(' · ');
          var li = el('li', { id: 'match-' + i, role: 'option', 'aria-selected': 'false' }, [el('b', { text: item.bondName }), el('small', { text: sub })]);
          li.addEventListener('mousedown', function (event) { event.preventDefault(); });
          li.addEventListener('click', function () { pickBond(item.isinCode, true); });
          return li;
        });
      }
      list.replaceChildren.apply(list, nodes);
      list.hidden = false;
      $('query').setAttribute('aria-expanded', 'true');
    }

    function search() {
      var q = $('query').value.trim();
      $('clearQuery').hidden = !$('query').value;
      clearTimeout(searchTimer);
      if (!q) { hideMatches(); return; }
      searchTimer = setTimeout(function () {
        if (!apiBase) { renderMatches([], '이 주소에서는 검색 서버에 연결할 수 없어요.'); return; }
        if (searchController) searchController.abort();
        var controller = new win.AbortController();
        searchController = controller;
        renderMatches([], '찾는 중…');
        request(apiBase + '/bonds?limit=10&q=' + encodeURIComponent(q), {}, controller).then(function (res) {
          if (searchController !== controller) return;
          if (res.status === 200 && res.body && Array.isArray(res.body.items)) {
            renderMatches(res.body.items);
            track('web_calc_search', { placement: 'calculator', result: res.body.items.length ? 'has_results' : 'empty' }, { once: true });
          } else {
            renderMatches([], '검색 서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.');
            track('web_calc_search', { placement: 'calculator', result: 'error' }, { once: true });
          }
        }, function () {
          if (searchController !== controller) return;
          renderMatches([], '검색 서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.');
          track('web_calc_search', { placement: 'calculator', result: 'error' }, { once: true });
        });
      }, 250);
    }

    function moveActive(step) {
      var items = state.searchItems;
      if (!items.length) return;
      state.active = (state.active + step + items.length) % items.length;
      Array.prototype.forEach.call($('matches').children, function (li, i) { li.setAttribute('aria-selected', String(i === state.active)); });
      $('query').setAttribute('aria-activedescendant', 'match-' + state.active);
      var active = $('match-' + state.active);
      if (active && active.scrollIntoView) active.scrollIntoView({ block: 'nearest' });
    }

     
    function pickBond(isinCode, writeUrl, start) {
      hideMatches();
      $('query').value = '';
      $('clearQuery').hidden = true;
      if (!apiBase) { showError('이 주소에서는 계산 서버에 연결할 수 없어요.', null, false); return; }
      var controller = new win.AbortController();
      var select = function (result, kind) { if (!start) track('web_calc_bond_select', { placement: 'calculator', result: result, kind: kind }); };
      request(apiBase + '/bonds/' + encodeURIComponent(isinCode), {}, controller).then(function (res) {
        if (res.status === 404) {
          state.bond = null;
          renderPicked();
          clearResult();
          showError('이 종목을 찾을 수 없어요. 다시 검색해 주세요.', 'query', false);
          select('error');
          return;
        }
        if (res.status !== 200 || !res.body || !res.body.bond) {
          showError('종목 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.', null, false);
          select('error');
          return;
        }
        select(res.body.status === 'SUPPORTED' ? 'supported' : 'unsupported', res.body.bond.interestKind);
        state.bond = res.body;
        state.roundsOpen = false;
        if (writeUrl) updateUrl(res.body.bond.isinCode);
        renderPicked();
        $('purchaseDate').value = (start && start.purchaseDate) || todayIso();
        var fill = referenceFill(res.body.referencePrice, res.body.bond.accruedInterestApplies);
        var filled = !!(fill && fill.value != null);
        state.startPrice = !!(start && start.price);
        $('price').value = state.startPrice ? formatNumber(start.price) : (filled ? formatNumber(fill.value) : '');
        $('priceHint').textContent = priceHint();
        if (res.body.status !== 'SUPPORTED') {
          clearResult(res.body.message);
          showError(res.body.message, null, false);
          return;
        }
        hideError();
        if (!filled && !state.startPrice) {
          clearResult('매입 단가를 넣으면 바로 계산해요.');
          $('price').focus();
          return;
        }
        scheduleCalc(0);
      }, function () {
        showError('종목 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.', null, false);
        select('error');
      });
    }

    function renderPicked() {
      var b = state.bond;
      $('pickedBond').hidden = !b;
      $('bondEmpty').hidden = !!b;
      if (!b) return;
      var t = b.bond;
      $('bondName').textContent = t.bondName || t.isinCode;
      $('bondTag').textContent = b.status === 'SUPPORTED' ? kindTag(t.interestKind, t.interestPaymentCycleMonths) : '계산 미지원';
      $('bondMeta').textContent = [t.isinCode, t.issuerName, t.interestChangeName ? '금리 유형 ' + t.interestChangeName : null].filter(Boolean).join(' · ');
      $('bondRate').textContent = t.couponRate != null ? '연 ' + formatNumber(Number(t.couponRate)) + '%' : '—';
      $('bondHow').textContent = b.status === 'SUPPORTED' ? kindHow(t.interestKind, t.interestPaymentCycleMonths) : '—';
      $('bondIssue').textContent = dateText(t.issueDate);
      $('bondMaturity').textContent = dateText(t.maturityDate);
    }

    function updateUrl(isinCode) {
      try {
        var url = new win.URL(win.location.href);
        if (isinCode) url.searchParams.set('bond', isinCode);
        else url.searchParams.delete('bond');
        if (url.href !== win.location.href) win.history.replaceState({}, '', url);
      } catch (error) { }
    }

     
    function dropStartParams() {
      try {
        var url = new win.URL(win.location.href);
        START_KEYS.forEach(function (key) { url.searchParams.delete(key); });
        if (url.href !== win.location.href) win.history.replaceState({}, '', url);
      } catch (error) { }
    }

    function fillDirect(direct) {
      ['rate', 'cycle', 'issuePrice', 'issueDate', 'maturityDate'].forEach(function (id) {
        if (direct[id] !== undefined) $(id).value = direct[id];
      });
    }


    Array.prototype.forEach.call(doc.querySelectorAll('[data-mode]'), function (button) {
      button.addEventListener('click', function () { trackMode(button.getAttribute('data-mode')); setMode(button.getAttribute('data-mode')); });
    });
    Array.prototype.forEach.call(doc.querySelectorAll('[data-kind]'), function (button) {
      button.addEventListener('click', function () {
        applyKind(button.getAttribute('data-kind'), true);
        state.roundsOpen = false;
        scheduleCalc(0);
      });
    });
    Array.prototype.forEach.call(doc.querySelectorAll('[data-tax]'), function (button) {
      button.addEventListener('click', function () {
        state.tax = button.getAttribute('data-tax');
        Array.prototype.forEach.call(doc.querySelectorAll('[data-tax]'), function (b) { b.setAttribute('aria-pressed', String(b === button)); });
        render();
        if (state.result) {
          var scenario = state.tax === 'post' ? state.result.postTax : state.result.preTax;
          announce((state.tax === 'post' ? '세후' : '세전') + ' 기준 만기일 예상 수령액 ' + won(scenario.maturityPaymentAmount));
        }
      });
    });
    Array.prototype.forEach.call(doc.querySelectorAll('[data-budget]'), function (chip) {
      chip.addEventListener('click', function () {
        $('budget').value = formatNumber(Number(chip.getAttribute('data-budget')));
        syncBudgetChips();
        scheduleCalc(0);
      });
    });
    ['budget', 'price', 'rate', 'issuePrice'].forEach(function (id) {
      $(id).addEventListener('input', function () {
        if (id === 'budget') syncBudgetChips();
        if (id === 'price' && state.startPrice) {
          state.startPrice = false;
          $('priceHint').textContent = priceHint();
        }
        scheduleCalc();
      });
      $(id).addEventListener('blur', function () {
        var value = parseAmount($(id).value, id === 'budget' || id === 'issuePrice' ? 0 : 4);
        if (isFinite(value) && $(id).value.trim()) $(id).value = formatNumber(value);
      });
    });
    ['cycle', 'issueDate', 'maturityDate', 'purchaseDate'].forEach(function (id) {
      $(id).addEventListener('change', function () { scheduleCalc(0); });
    });
    $('retry').addEventListener('click', function () { scheduleCalc(0); });

    var query = $('query');
    query.addEventListener('input', function (event) { if (!event.isComposing) search(); });
    query.addEventListener('compositionend', search);
    query.addEventListener('keydown', function (event) {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === 'Escape') { hideMatches(); return; }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        if ($('matches').hidden) search();
        moveActive(event.key === 'ArrowDown' ? 1 : -1);
        return;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        var items = state.searchItems;
        if (state.active >= 0 && items[state.active]) pickBond(items[state.active].isinCode, true);
        else if (items.length === 1) pickBond(items[0].isinCode, true);
        else if (/^[A-Za-z0-9]{12}$/.test(query.value.trim())) pickBond(query.value.trim().toUpperCase(), true);
        else if (items.length > 1) announce('여러 종목이 있어요. 목록에서 골라 주세요.');
      }
    });
    $('clearQuery').addEventListener('click', function () { query.value = ''; hideMatches(); $('clearQuery').hidden = true; query.focus(); });
    doc.addEventListener('click', function (event) { if (!event.target.closest('.bc-search')) hideMatches(); });


    $('purchaseDate').value = todayIso();
    var start = startParams(win.location.href);
    if (start.bond || start.direct || start.budget || start.price || start.purchaseDate) resultEntry = 'prefilled';
    if (start.budget) $('budget').value = formatNumber(start.budget);
    if (start.purchaseDate) $('purchaseDate').value = start.purchaseDate;
    syncBudgetChips();
    dropStartParams();
    clearResult();
    if (start.bond) {
      state.mode = 'bond';
      setMode('bond');
      pickBond(start.bond, false, start);
    } else {
      applyKind(start.direct ? start.direct.kind : 'COUPON', true);
      if (start.direct) fillDirect(start.direct);
      if (start.price) $('price').value = formatNumber(start.price);
      scheduleCalc(0);
    }
  }

  return {
    KINDS: KINDS,
    apiBaseForHost: apiBaseForHost,
    parseAmount: parseAmount,
    formatNumber: formatNumber,
    won: won,
    signedWon: signedWon,
    percent: percent,
    dateText: dateText,
    todayIso: todayIso,
    addYearsIso: addYearsIso,
    kindTag: kindTag,
    kindHow: kindHow,
    buildRequest: buildRequest,
    fieldId: fieldId,
    roundsModel: roundsModel,
    barYears: barYears,
    breakdownText: breakdownText,
    compositionModel: compositionModel,
    trackModel: trackModel,
    detailsModel: detailsModel,
    referenceFill: referenceFill,
    CYCLE_MONTHS: CYCLE_MONTHS,
    startParams: startParams,
    mount: mount
  };
});
