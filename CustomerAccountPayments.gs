/* One account payment is one atomic finance row, in integer fils. */
function financeAccountPaymentTotals_(record) {
  var paid = record.cancelled ? 0 : record.amount;
  return {total:0, paid:paid, balance:-paid, status:record.cancelled ? 'ملغي' : 'دفعة من الحساب'};
}

function financeCustomerBalance_(records, customerKey) {
  return records.reduce(function (balance, record) {
    return balance + (record.customerKey === customerKey && !record.cancelled ? financeTotals_(record).balance : 0);
  }, 0);
}

function financeCheckCustomerBalance_(records, replacement) {
  if (replacement.kind !== 'customer') return;
  var before = financeCustomerBalance_(records, replacement.customerKey);
  var next = records.filter(function (record) { return record.id !== replacement.id; });
  next.push(replacement);
  if (financeCustomerBalance_(next, replacement.customerKey) < Math.min(0, before)) {
    throw Error('المبلغ يتجاوز رصيد حساب الزبون. حدّث الكشف وراجع الدفعات المسجلة.');
  }
}

function financeAccountPaymentSave_(payload, actor) {
  var id = String(payload.id || ''), opId = String(payload.opId || '');
  if (!/^fin_[a-zA-Z0-9_-]{16,90}$/.test(id) || !/^op_[a-zA-Z0-9_-]{16,90}$/.test(opId)) throw Error('معرف العملية غير صحيح.');
  var fingerprint = portalDigest_(JSON.stringify(payload));
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var records = financeRecords_('customer');
    var old = records.find(function (record) { return record.id === id; });
    var prior = old && old.history.find(function (entry) { return entry.opId === opId; });
    if (prior) {
      if (prior.fingerprint !== fingerprint) throw Error('معرف العملية مستخدم لبيانات أخرى.');
      return financePublic_(old, true);
    }
    var now = new Date().toISOString(), record, reason = '';
    if (payload.action === 'accountVoid') {
      if (!old || !old.accountPayment || old.cancelled) throw Error('الدفعة غير موجودة أو ألغيت سابقًا.');
      if (old.version !== payload.version) throw Error('تغيرت الدفعة. أعد فتحها قبل الإلغاء.');
      reason = financeText_(payload.reason, 500, true);
      record = JSON.parse(JSON.stringify(old));
      record.cancelled = true;
    } else {
      if (payload.action !== 'accountPay' || old) throw Error('عملية الدفعة غير صحيحة.');
      var data = payload.data || {}, key = financeText_(data.customerKey, 100, true);
      var customer = financeCustomerDirectory_().find(function (entry) { return entry.key === key; });
      var existing = records.find(function (entry) { return entry.customerKey === key; });
      if (!customer && !existing) throw Error('اختر زبونًا موجودًا.');
      var amount = financeMoney_(data.amount), date = financeDate_(data.date, false);
      if (!amount || amount > financeCustomerBalance_(records, key)) throw Error('الدفعة يجب أن تكون أكبر من صفر ولا تتجاوز رصيد حساب الزبون.');
      if (date > Utilities.formatDate(new Date(), 'Asia/Amman', 'yyyy-MM-dd')) throw Error('لا يمكن تسجيل دفعة بتاريخ مستقبلي.');
      var time = financeText_(data.time, 5, true), method = String(data.method || '');
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw Error('اختر وقت الدفع.');
      if (FINANCE_METHODS_.indexOf(method) < 0) throw Error('اختر طريقة الدفع.');
      record = {id:id, kind:'customer', accountPayment:true, customerKey:key,
        payee:customer ? customer.name : existing.payee, amount:amount, date:date, time:time,
        method:method, reference:financeText_(data.reference, 180, false),
        notes:financeText_(data.notes, 500, false), title:'دفعة من الحساب', type:'دفعة من الحساب',
        category:'ذمم الزبائن', invoiceNumber:'', invoiceUrl:'', dueDate:'',
        payments:[], history:[], createdAt:now, cancelled:false};
    }
    record.updatedAt = now;
    record.version = Utilities.getUuid();
    record.history.push({opId:opId, fingerprint:fingerprint, action:payload.action, reason:reason, at:now, by:actor.email});
    financeWrite_(record);
    return financePublic_(record, true);
  } finally {
    lock.releaseLock();
  }
}
