const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto');
const {integrateFinance} = require('../scripts/account-payment-integration.cjs');
function fixture() {
 const sheets = {};
 let locked = false, authorized = true, failAfterWrite = false;
 const context = {
  console, Date, Number, Object, JSON, Math, Error,
  opsManager_: () => { if (!authorized) throw Error('للمدير فقط'); return {email:'manager@test'}; },
  opsDigits_: value => value.replace(/[٠-٩]/g, digit => '٠١٢٣٤٥٦٧٨٩'.indexOf(digit)),
  opsRead_: name => sheets[name] || [],
  opsPut_: (name, headers, row, id) => {
   assert.ok(locked);
   const rows = sheets[name] ||= [], index = rows.findIndex(item => item[0] === id);
   if (index < 0) rows.push(row); else rows[index] = row;
   if (failAfterWrite) { failAfterWrite = false; throw Error('response lost'); }
  },
  ajyalCell_: value => value,
  portalDigest_: value => crypto.createHash('sha256').update(value).digest('hex'),
  Utilities: {getUuid:crypto.randomUUID, formatDate:() => '2026-12-07'},
  LockService: {getScriptLock:() => ({
   waitLock:() => { assert.equal(locked, false); locked = true; },
   releaseLock:() => { locked = false; }
  })},
  AJYAL_EMPLOYEES:[], financeCustomerDirectory_:() => [{key:'a', name:'زبون اختبار'},{key:'b',name:'زبون آخر'}]
 };
 vm.createContext(context);
 vm.runInContext(integrateFinance(fs.readFileSync('Finance.gs', 'utf8')), context);
 vm.runInContext(fs.readFileSync('CustomerAccountPayments.gs', 'utf8'), context);
 context.FINANCE_SHEETS_.customer = 'ذمم الزبائن';
 const debt = (id, amount, customerKey = 'a') => {
  const record = {id, kind:'customer', customerKey, payee:'اختبار', amount, date:'2026-12-01', title:'ذمة', payments:[], history:[], version:crypto.randomUUID()};
  locked = true; context.financeWrite_(record); locked = false; return record;
 };
 const payment = amount => ({kind:'customer', action:'accountPay', id:'fin_'+crypto.randomUUID(), opId:'op_'+crypto.randomUUID(), data:{customerKey:'a', amount, date:'2026-12-07', time:'11:00', method:'نقدًا'}});
 return {c:context, debt, payment, sheets, deny:() => authorized=false, fail:() => failAfterWrite=true};
}
test('account payment reduces combined debt exactly once and survives a lost response', () => {
 const f=fixture(); f.debt('fin_first_existing123', 50125); f.debt('fin_second_existing12', 50000); f.debt('fin_other_existing123', 70000, 'b');
 const body=f.payment('٧٥٫١٢٥'); f.fail();
 assert.throws(() => f.c.adminFinanceSave(body), /response lost/);
 const result=f.c.adminFinanceSave(body);
 assert.equal(result.paid, 75125); assert.equal(result.total, 0); assert.equal(result.balance, -75125);
 assert.equal(result.date, body.data.date); assert.equal(result.time,'11:00');
 assert.equal(f.c.financeCustomerBalance_(f.c.financeRecords_('customer'),'a'),25000);
 assert.equal(f.c.financeCustomerBalance_(f.c.financeRecords_('customer'),'b'),70000);
 assert.equal(f.c.adminFinanceSave(body).history.length,1);
 assert.throws(() => f.c.adminFinanceSave({...body,data:{...body.data,amount:'1'}}), /معرف العملية/);
 const summary=f.c.adminFinanceList({kind:'customer',month:'2026-12'}).summary;
 assert.equal(summary.cashPaid,75125);
 assert.equal(f.sheets['ذمم الزبائن'][3][7],'0.000');
 assert.equal(f.sheets['ذمم الزبائن'][3][8],'75.125');
});
test('current balance rejects excess, invalid dates, stale writes and ordinary mutation of a payment', () => {
 const f=fixture(); const debt=f.debt('fin_existing_debt123',100000);
 const first=f.c.adminFinanceSave(f.payment('75'));
 assert.throws(() => f.c.adminFinanceSave(f.payment('26')), /رصيد/);
 for (const amount of ['0','-1','1e3','0.0001']) assert.throws(() => f.c.adminFinanceSave(f.payment(amount)));
 const future=f.payment('1'); future.data.date='2027-01-01'; assert.throws(() => f.c.adminFinanceSave(future), /مستقبلي/);
 const invalid=f.payment('1'); invalid.data.date='2026-02-30'; assert.throws(() => f.c.adminFinanceSave(invalid), /تاريخ/);
 assert.throws(() => f.c.adminFinanceSave({kind:'customer',action:'pay',id:first.id,opId:'op_'+crypto.randomUUID(),version:first.version,data:{amount:'1',date:'2026-12-07',method:'نقدًا'}}), /تصحيح دفعة/);
 assert.throws(() => f.c.adminFinanceSave({kind:'customer',action:'pay',id:debt.id,opId:'op_'+crypto.randomUUID(),version:debt.version,data:{amount:'26',date:'2026-12-07',method:'نقدًا'}}), /رصيد/);
 const remaining=f.c.adminFinanceSave(f.payment('25'));
 assert.equal(f.c.financeCustomerBalance_(f.c.financeRecords_('customer'),'a'),0);
 assert.throws(() => f.c.adminFinanceSave(f.payment('0.001')), /رصيد/);
 f.deny(); assert.throws(() => f.c.adminFinanceSave(f.payment('1')), /للمدير/);
});
test('cancelling preserves dated payment history and returns its amount once', () => {
 const f=fixture(); f.debt('fin_existing_debt123',100000);
 const payment=f.c.adminFinanceSave(f.payment('30'));
 const body={kind:'customer',action:'accountVoid',id:payment.id,opId:'op_'+crypto.randomUUID(),version:payment.version,reason:'تصحيح المبلغ'};
 const cancelled=f.c.adminFinanceSave(body);
 assert.equal(cancelled.cancelled,true); assert.equal(cancelled.amount,30000); assert.equal(cancelled.history.length,2);
 assert.equal(f.c.adminFinanceSave(body).history.length,2);
 assert.equal(f.c.financeCustomerBalance_(f.c.financeRecords_('customer'),'a'),100000);
 assert.equal(f.c.adminFinanceList({kind:'customer',month:'2026-12'}).summary.cashPaid,0);
 assert.throws(() => f.c.adminFinanceSave({...body,opId:'op_'+crypto.randomUUID()}), /ألغيت/);
});
