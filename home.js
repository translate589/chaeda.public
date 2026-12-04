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
  var SEARCH_FAILED = '검색 서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.';
   
  var FEEDBACK_HOSTS = ['chaeda.kr', 'www.chaeda.kr', 'localhost', '127.0.0.1', '[::1]', '::1'];

   
  var KINDS = {
    COUPON: { label: '이표채', help: '정해진 주기마다 이자를 받아요. 단가는 경과이자를 뺀 가격이에요.', preset: { rate: '5.4', cycle: '1', issuePrice: '', issueDate: '2026-10-23', maturityDate: '2028-11-23' } },
    SIMPLE_AT_MATURITY: { label: '단리채', help: '만기에 단리 이자를 원금과 한 번에 받아요. 이자 주기는 넣지 않아요.', preset: { rate: '3.5', issuePrice: '', issueDate: '2026-06-15', maturityDate: '2028-06-15' } },
    COMPOUND: { label: '복리채', help: '해마다 이자가 원금에 붙고 만기에 한 번에 받아요.', preset: { rate: '1.0', issuePrice: '', issueDate: '2026-04-30', maturityDate: '2031-04-30' } },
    COMPOUND_5_SIMPLE_2: { label: '5년 복리 · 2년 단리', help: '5년은 복리, 남은 기간은 액면 기준 단리로 만기에 한 번에 받아요.', preset: { rate: '2.0', issuePrice: '', issueDate: '2026-02-28', maturityDate: '2033-02-28' } },
    DISCOUNT: { label: '할인채', help: '이자 없이 액면보다 싸게 사요. 금리 대신 발행 단가를 넣어요(선택).', preset: { rate: '', issuePrice: '9,600', issueDate: '2026-09-01', maturityDate: '2027-09-01' } }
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
    if (input.mode === 'bond') {
      if (!input.bond) return '계산할 종목을 검색해서 골라 주세요.';
      if (input.bond.unsupported) return input.bond.message || '이 종목은 아직 계산할 수 없어요. 조건 직접 입력으로 계산해 보세요.';
      return '';
    }
    if (!KINDS[input.kind]) return '이자 방식을 골라 주세요.';
    if (input.kind !== 'DISCOUNT') {
      var rate = numberOf(input.rate);
      if (!(rate > 0 && rate <= 100)) return '표면금리를 0보다 크고 100 이하인 숫자로 넣어 주세요.';
    }
    if (input.kind === 'DISCOUNT' && String(input.issuePrice || '').trim()) {
      var price = numberOf(input.issuePrice);
      if (!(price >= 1 && price <= 9999)) return '발행 단가는 1원부터 9,999원 사이로 넣어 주세요.';
    }
    if (!input.issueDate || !input.maturityDate) return '발행일과 만기일을 넣어 주세요.';
    if (input.maturityDate <= input.issueDate) return '만기일은 발행일보다 뒤여야 해요.';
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
    var state = { mode: 'bond', kind: 'COUPON', bond: null };
    var searchTimer = null;
    var searchController = null;
    var detailController = null;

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
        issueDate: $('heroIssueDate').value, maturityDate: $('heroMaturityDate').value
      };
    }

    var reduceMotion = win.matchMedia ? win.matchMedia('(prefers-reduced-motion: reduce)') : { matches: true };
    var panelAnim = null;

     
    function animatePanels(change) {
      var box = $('heroPanels');
      var from = box.getBoundingClientRect().height;
      if (panelAnim) panelAnim.cancel();
      change();
      var to = box.getBoundingClientRect().height;
      if (reduceMotion.matches || !box.animate || Math.abs(from - to) < 1) return;
      var shown = box.querySelector(':scope > :not([hidden])');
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
        $('bondPanel').hidden = mode !== 'bond';
        $('directPanel').hidden = mode !== 'direct';
      });
      closeMatches();
      setError('');
    }

    function applyKind(kind) {
      var meta = KINDS[kind];
      state.kind = kind;
      setPressed('.kinds [data-kind]', function (b) { return b.dataset.kind === kind; });
      $('kindHelp').textContent = meta.help;
      $('rateField').hidden = kind === 'DISCOUNT';
      $('cycleField').hidden = kind !== 'COUPON';
      $('issuePriceField').hidden = kind !== 'DISCOUNT';
      $('heroRate').value = meta.preset.rate;
      if (meta.preset.cycle) $('heroCycle').value = meta.preset.cycle;
      $('heroIssuePrice').value = meta.preset.issuePrice;
      $('heroIssueDate').value = meta.preset.issueDate;
      $('heroMaturityDate').value = meta.preset.maturityDate;
    }

    function closeMatches() {
      $('heroMatches').hidden = true;
      $('heroQuery').setAttribute('aria-expanded', 'false');
    }

    function showMatches(head, items, emptyMessage) {
      $('heroMatchHead').textContent = head;
      $('heroMatchList').replaceChildren.apply($('heroMatchList'), (items || []).map(function (item) {
        var button = make('button', { type: 'button' }, [make('strong', { textContent: item.bondName || item.isinCode }), make('span', { textContent: matchSub(item) })]);
        button.addEventListener('click', function () { pickBond(item); });
        return make('li', {}, [button]);
      }));
      $('heroMatchList').hidden = !(items && items.length);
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
          if (res.status !== 200 || !res.body || !Array.isArray(res.body.items)) { showMatches('검색 결과', [], SEARCH_FAILED); return; }
          var items = res.body.items;
          showMatches(items.length ? '검색 결과 ' + formatWon(res.body.totalCount || items.length) + '건' : '검색 결과', items, items.length ? '' : '‘' + q + '’에 맞는 종목이 없어요.');
        }, function () {
          if (searchController !== controller) return;
          showMatches('검색 결과', [], SEARCH_FAILED);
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
      picked.querySelector('.picked-tag').textContent = b.tag || '';
      picked.querySelector('.picked-tag').hidden = !b.tag;
      picked.querySelector('strong').textContent = b.name;
      picked.querySelector('.picked-sub').textContent = b.sub;
    }

     
    function loadDetail(bond) {
      if (!apiBase) return;
      if (detailController) detailController.abort();
      var controller = new win.AbortController();
      detailController = controller;
      request(apiBase + '/bonds/' + encodeURIComponent(bond.isin), controller).then(function (res) {
        if (detailController !== controller || state.bond !== bond) return;
        if (res.status !== 200 || !res.body || !res.body.bond) return;
        if (res.body.status === 'SUPPORTED') {
          bond.tag = kindTag(res.body.bond.interestKind, res.body.bond.interestPaymentCycleMonths);
        } else {
          bond.tag = '계산 미지원';
          bond.unsupported = true;
          bond.message = res.body.message || '';
          setError(validate(readInput()));
        }
        renderPicked();
      }, function () { });
    }

    function pickBond(item) {
      state.bond = { isin: item.isinCode, name: item.bondName || item.isinCode, sub: matchSub(item), tag: '' };
      $('heroQuery').value = '';
      closeMatches();
      setError('');
      renderPicked();
      $('heroClear').focus();
      loadDetail(state.bond);
    }

    function clearPick() {
      state.bond = null;
      if (detailController) detailController.abort();
      renderPicked();
      setError('');
      $('heroQuery').focus();
    }

    function syncAmountChips() {
      var budget = parseBudget($('heroBudget').value);
      doc.querySelectorAll('.amounts button').forEach(function (button, i) { button.setAttribute('aria-pressed', String(AMOUNT_WON[i] === budget)); });
    }

    function submit(event) {
      event.preventDefault();
      var input = readInput();
      var message = validate(input);
      if (message) { setError(message); return; }
      setError('');
      win.location.assign(new win.URL(CALCULATOR_PATH + '?' + calculatorQuery(input), doc.baseURI).href);
    }

    doc.querySelectorAll('[data-mode]').forEach(function (button) {
      button.addEventListener('click', function () {
        setMode(button.dataset.mode);
        if (button.dataset.mode === 'direct' && button.closest('#heroMatches')) $('heroRate').focus();
      });
    });
    doc.querySelectorAll('.kinds [data-kind]').forEach(function (button) {
      button.addEventListener('click', function () { applyKind(button.dataset.kind); setError(''); });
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
    $('bondForm').addEventListener('submit', submit);
    $('directPanel').addEventListener('submit', submit);
    $('directPanel').addEventListener('input', function () { setError(''); });
    applyKind('COUPON');
    syncAmountChips();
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
    feedbackHost: feedbackHost, apiBaseForHost: apiBaseForHost, parseBudget: parseBudget, kindTag: kindTag, matchSub: matchSub,
    validate: validate, calculatorQuery: calculatorQuery, mount: mount
  };
});
