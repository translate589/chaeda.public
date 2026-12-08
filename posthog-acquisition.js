(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.ChaedaPostHogAcquisition = api;
    api.install(root);
  }
})(typeof window === 'object' ? window : this, function () {
  'use strict';
  var PRODUCTION_HOSTS = ['chaeda.kr', 'www.chaeda.kr'];
  var INGESTION_ORIGIN = 'https://us.i.posthog.com';
  var SEND_LIMIT = 50;
  var VISITOR_KEY = 'chaeda_web_visitor';
  var SESSION_KEY = 'chaeda_web_session';
  var VISITOR_TTL = 365 * 24 * 60 * 60 * 1000;
  var SESSION_IDLE = 30 * 60 * 1000;
  var SESSION_MAX = 24 * 60 * 60 * 1000;
  var USER_AGENT_LIMIT = 512;
  var VISITOR_PATTERN = /^web_visitor_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  var SESSION_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  var attached = false;
  var identity = null;
  var state = { configured: false, enabled: false, reason: 'not_initialized', attempted: 0, transportAccepted: 0, transportFailed: 0, dropped: 0, lastTransport: 'none' };

  function configValues(config) {
    if (!config || typeof config !== 'object' || typeof config.projectToken !== 'string' || !/^phc_[A-Za-z0-9]{16,200}$/.test(config.projectToken)) return null;
    var host;
    try { host = new URL(config.apiHost); } catch (error) { return null; }
    if (host.origin !== INGESTION_ORIGIN || host.username || host.password || host.search || host.hash || host.pathname !== '/') return null;
    if (!Array.isArray(config.productionHosts)) return null;
    return { token: config.projectToken, origin: host.origin, hosts: config.productionHosts.filter(function (value) { return PRODUCTION_HOSTS.indexOf(value) !== -1; }) };
  }

  function privacyBlocked(win) {
    var nav = win.navigator || {};
    return nav.globalPrivacyControl === true || nav.doNotTrack === '1' || nav.doNotTrack === 'yes' || win.doNotTrack === '1';
  }

  function randomBytes(win) {
    var crypto = win.crypto;
    if (!crypto || typeof crypto.getRandomValues !== 'function') return null;
    var bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return bytes;
  }

  function formatUuid(bytes) {
    return Array.prototype.map.call(bytes, function (byte, index) {
      return ([4, 6, 8, 10].indexOf(index) !== -1 ? '-' : '') + byte.toString(16).padStart(2, '0');
    }).join('');
  }

  function uuidV4(win) {
    var crypto = win.crypto;
    if (crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    var bytes = randomBytes(win);
    if (!bytes) return null;
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    return formatUuid(bytes);
  }

  function uuidV7(win, time) {
    var bytes = randomBytes(win);
    if (!bytes) return null;
    var rest = Math.floor(time);
    for (var i = 5; i >= 0; i--) {
      bytes[i] = rest % 256;
      rest = Math.floor(rest / 256);
    }
    bytes[6] = (bytes[6] & 15) | 112;
    bytes[8] = (bytes[8] & 63) | 128;
    return formatUuid(bytes);
  }

  function pageIdentifier(win) {
    var id = uuidV4(win);
    return id ? 'web_page_' + id : null;
  }

  function storageOf(win) {
    try { return win.localStorage || null; } catch (error) { return null; }
  }

  function readRecord(storage, key) {
    if (!storage) return null;
    try {
      var value = JSON.parse(storage.getItem(key) || 'null');
      return value && typeof value === 'object' ? value : null;
    } catch (error) { return null; }
  }

  function writeRecord(storage, key, value) {
    if (!storage) return false;
    try {
      storage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) { return false; }
  }

  function forgetIdentity(win) {
    var storage = storageOf(win);
    if (!storage) return;
    try {
      storage.removeItem(VISITOR_KEY);
      storage.removeItem(SESSION_KEY);
    } catch (error) { }
  }

  function liveVisitor(record, now) {
    return !!record && typeof record.id === 'string' && VISITOR_PATTERN.test(record.id) &&
      typeof record.created === 'number' && record.created <= now && now - record.created < VISITOR_TTL;
  }

  function liveSession(record, visitor, now) {
    return !!record && typeof record.id === 'string' && SESSION_PATTERN.test(record.id) && record.visitor === visitor &&
      typeof record.start === 'number' && typeof record.last === 'number' &&
      record.start <= record.last && record.last <= now && now - record.last < SESSION_IDLE && now - record.start < SESSION_MAX;
  }

  function createIdentity(win) {
    var storage = storageOf(win);
    var memory = { visitor: null, session: null };
    var persistent = false;
    return {
      touch: function (now) {
        var visitor = readRecord(storage, VISITOR_KEY);
        if (!liveVisitor(visitor, now)) visitor = liveVisitor(memory.visitor, now) ? memory.visitor : null;
        if (!visitor) {
          var visitorId = uuidV4(win);
          if (!visitorId) return null;
          visitor = { id: 'web_visitor_' + visitorId, created: now };
        }
        var session = readRecord(storage, SESSION_KEY);
        if (!liveSession(session, visitor.id, now)) session = liveSession(memory.session, visitor.id, now) ? memory.session : null;
        if (!session) {
          var sessionId = uuidV7(win, now);
          if (!sessionId) return null;
          session = { id: sessionId, visitor: visitor.id, start: now, last: now };
        }
        session = { id: session.id, visitor: visitor.id, start: session.start, last: now };
        memory.visitor = visitor;
        memory.session = session;
        persistent = writeRecord(storage, VISITOR_KEY, visitor) && writeRecord(storage, SESSION_KEY, session);
        return { visitor: visitor.id, session: session.id };
      },
      scope: function () { return persistent ? 'browser_storage' : 'page_memory'; },
      persistent: function () { return persistent; }
    };
  }

  function userAgentOf(win) {
    var nav = win.navigator || {};
    return typeof nav.userAgent === 'string' ? nav.userAgent.slice(0, USER_AGENT_LIMIT) : '';
  }

  function status() {
    return Object.assign({}, state, {
      pageSendLimit: SEND_LIMIT,
      identityScope: identity ? identity.scope() : 'none',
      persistentStorageUsed: identity ? identity.persistent() : false
    });
  }

  function install(win) {
    if (attached) return status();
    var raw = win && win.CHAEDA_WEB_ANALYTICS;
    var config = configValues(raw);
    state.configured = config !== null;
    if (!config) { state.reason = 'invalid_or_missing_config'; return status(); }
    if (raw.enabled !== true) { state.reason = 'disabled_in_config'; return status(); }
    if (!win.location || win.location.protocol !== 'https:' || config.hosts.indexOf(win.location.hostname) === -1) {
      state.reason = 'non_production_host'; return status();
    }
    if (privacyBlocked(win)) { forgetIdentity(win); state.reason = 'privacy_signal'; return status(); }
    var acquisition = win.ChaedaAcquisition;
    if (!acquisition || typeof acquisition.buildEvent !== 'function' || typeof acquisition.setAdapter !== 'function') {
      state.reason = 'acquisition_unavailable'; return status();
    }
    if (typeof win.fetch !== 'function') { state.reason = 'transport_unavailable'; return status(); }
    var pageId;
    try { pageId = pageIdentifier(win); } catch (error) { state.reason = 'randomness_unavailable'; return status(); }
    if (!pageId || !randomBytes(win)) { state.reason = 'randomness_unavailable'; return status(); }
    identity = createIdentity(win);
    attached = true;
    state.enabled = true;
    state.reason = 'ready';
    acquisition.setAdapter(function (name, input) {
      if (privacyBlocked(win)) {
        forgetIdentity(win);
        state.enabled = false;
        state.reason = 'privacy_signal';
        state.dropped += 1;
        return;
      }
      if (!state.enabled || state.attempted >= SEND_LIMIT) {
        state.enabled = false;
        state.reason = state.reason === 'privacy_signal' ? 'privacy_signal' : 'page_budget_exhausted';
        state.dropped += 1;
        return;
      }
      var safe = acquisition.buildEvent(name, input && input.page, input, input);
      if (!safe) { state.dropped += 1; return; }
      var ids;
      try { ids = identity.touch(Date.now()); } catch (error) { ids = null; }
      if (!ids) { state.dropped += 1; return; }
      var properties = Object.assign({}, safe.properties, {
        '$session_id': ids.session,
        page_id: pageId,
        '$process_person_profile': false,
        '$geoip_disable': true,
        '$ip': '0.0.0.0',
        platform: 'public_web',
        environment: 'production'
      });
      var userAgent = userAgentOf(win);
      if (userAgent) properties.$raw_user_agent = userAgent;
      if (win.navigator && win.navigator.webdriver === true) properties.webdriver = true;
      var payload = { api_key: config.token, distinct_id: ids.visitor, event: safe.event, properties: properties };
      state.attempted += 1;
      state.lastTransport = 'pending';
      try {
        Promise.resolve(win.fetch(config.origin + '/i/v0/e/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          mode: 'cors',
          redirect: 'error',
          keepalive: true
        })).then(function (response) {
          if (response && response.ok) {
            state.transportAccepted += 1;
            state.lastTransport = 'accepted';
          } else {
            state.transportFailed += 1;
            state.lastTransport = 'failed';
          }
        }, function () {
          state.transportFailed += 1;
          state.lastTransport = 'failed';
        });
      } catch (error) {
        state.transportFailed += 1;
        state.lastTransport = 'failed';
      }
    });
    return status();
  }

  return { install: install, status: status, configValues: configValues, privacyBlocked: privacyBlocked };
});
