import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const backend = fs.readFileSync(new URL('../الرمز.js', import.meta.url), 'utf8');
const code = html.slice(html.indexOf('    async function refreshFormTiming()'), html.indexOf('    async function postPendingOrder()'));
const serverNow = Date.parse('2026-12-05T05:00:00Z');

function fixture({age = 60000, skew = 0, fetch, changed = false} = {}) {
  let tick = age;
  const posted = [], errors = [], notices = [];
  class PhoneDate extends Date { static now() { return serverNow + skew; } }
  const fields = {name: 'حجز تجريبي محلي', phone: '0790000000', items: [{productId: 'grade3_bag', qty: 1, folderQty: 1, paperQty: 0}]};
  const c = vm.createContext({
    window: {dispatchEvent() {}}, Event, Date: PhoneDate, performance: {now: () => tick}, AbortController,
    setTimeout(fn, ms) { if (ms <= 1500) { tick += ms; return setTimeout(fn, 0); } return setTimeout(fn, ms); },
    clearTimeout, fetch: fetch || (async () => ({ok: true, json: async () => ({ok: true, time: new Date(serverNow).toISOString()})})),
    WEB_APP_URL: 'https://booking.test/exec', formStartedTick: 0, formOpenedAt: 0,
    pendingOrder: null, submitting: false, checkingOrder: false, wizardStep: 2,
    document: {getElementById: () => ({textContent: ''})}, navigator: {onLine: true},
    validateWizardDetails: () => true, hideError() {}, setSendingState() {}, stopStatusPolling() {},
    showError: message => errors.push(message), showToast: message => notices.push(message),
    refreshCanonicalCatalog: async () => changed,
    collectOrderData() { return {...fields, requestId: 'one-request', customerEditToken: 'same-token', formOpenedAt: c.formOpenedAt}; },
    postPendingOrder() { posted.push(c.pendingOrder); }
  });
  vm.runInContext(code, c);
  return {c, posted, errors, notices, fields};
}

// Run the actual backend's validation with a read-only sheet double. Missing
// customer fields intentionally stop execution before any order can be written.
function serverValidation(formOpenedAt) {
  class ServerDate extends Date { static now() { return serverNow; } }
  const c = vm.createContext({Date: ServerDate});
  vm.runInContext(backend, c);
  Object.assign(c, {
    CacheService: {getScriptCache: () => ({})},
    LockService: {getScriptLock: () => ({tryLock: () => true, releaseLock() {}})},
    SpreadsheetApp: {openById: () => ({getSheetByName: () => ({getLastRow: () => 1})})},
    normalizeAjyal_: () => [], readTemporaryResult_: () => null,
    ensureHeaders_() {}, findResultByRequestId_: () => null
  });
  return c.saveOrder_({requestId: 'timing-check', formOpenedAt}).code;
}

for (const [label, age, skew] of [
  ['phone clock one day ahead', 60000, 86400000],
  ['phone clock one day behind', 60000, -86400000],
  ['tab left open for six hours', 6 * 3600000, 0],
  ['restored form confirmed immediately', 0, 0]
]) {
  test(label + ' passes deployed backend time validation', async () => {
    const {c, posted, errors, fields} = fixture({age, skew});
    await c.submitOrder();
    assert.equal(errors.length, 0);
    assert.equal(posted.length, 1);
    const elapsed = serverNow - posted[0].formOpenedAt;
    assert.ok(elapsed >= 1200 && elapsed < 7200000, String(elapsed));
    assert.equal(serverValidation(posted[0].formOpenedAt), 'MISSING_FIELDS');
    assert.equal(posted[0].items, fields.items);
    assert.equal(posted[0].requestId, 'one-request');
    assert.equal(posted[0].customerEditToken, 'same-token');
  });
}

test('reproduces the reported error with the previous phone timestamp', () => {
  assert.equal(serverValidation(serverNow + 86400000), 'INVALID_FORM_TIME');
  assert.equal(serverValidation(serverNow - 3 * 3600000), 'INVALID_FORM_TIME');
});

test('double click during clock synchronization submits only once', async () => {
  let release;
  const {c, posted} = fixture({fetch: () => new Promise(resolve => { release = resolve; })});
  const first = c.submitOrder();
  await c.submitOrder();
  release({ok: true, json: async () => ({ok: true, time: new Date(serverNow).toISOString()})});
  await first;
  await c.submitOrder();
  assert.equal(posted.length, 1);
});

test('a transient read failure retries the ping, never the order POST', async () => {
  let calls = 0;
  const {c, posted} = fixture({fetch: async () => {
    if (++calls === 1) throw Error('network');
    return {ok: true, json: async () => ({ok: true, time: new Date(serverNow).toISOString()})};
  }});
  await c.submitOrder();
  assert.equal(calls, 2);
  assert.equal(posted.length, 1);
});

test('missing server time keeps the draft and permits a safe manual retry', async () => {
  const {c, posted, errors, fields} = fixture({fetch: async () => ({ok: true, json: async () => ({ok: true})})});
  await c.submitOrder();
  assert.equal(posted.length, 0);
  assert.equal(c.checkingOrder, false);
  assert.equal(c.submitting, false);
  assert.match(errors[0], /بياناتك ما زالت موجودة/);
  c.fetch = async () => ({ok: true, json: async () => ({ok: true, time: new Date(serverNow).toISOString()})});
  await c.submitOrder();
  assert.equal(posted.length, 1);
  assert.equal(posted[0].phone, fields.phone);
});

test('catalog changes still require review before any order is posted', async () => {
  const {c, posted, notices} = fixture({changed: true});
  await c.submitOrder();
  assert.equal(posted.length, 0);
  assert.equal(notices.length, 1);
  assert.equal(c.checkingOrder, false);
});

test('confirmation from the products step opens details without submitting', async () => {
  const {c, posted} = fixture();
  c.wizardStep = 1;
  let target;
  c.navigateWizard = step => { target = step; };
  await c.submitOrder();
  assert.equal(target, 2);
  assert.equal(posted.length, 0);
});

test('incomplete details cannot bypass validation in the combined page', async () => {
  const {c, posted} = fixture();
  let checks = 0;
  c.validateWizardDetails = () => { checks++; return false; };
  await c.submitOrder();
  assert.equal(checks, 1);
  assert.equal(posted.length, 0);
  assert.equal(c.checkingOrder, false);
});
