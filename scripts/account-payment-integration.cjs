// Apply these edits to a freshly downloaded live project to preserve its customer ledger extensions.
const fs = require('node:fs');
const path = require('node:path');
function replaceOnce(source, before, after) {
  if (source.includes(after)) return source;
  if (source.split(before).length !== 2) throw Error('Unexpected finance source at ' + before.slice(0, 90));
  return source.replace(before, after);
}
function integrateFinance(source) {
  const edits = [
    ['function financeTotals_(d){', 'function financeTotals_(d){if(d.accountPayment)return financeAccountPaymentTotals_(d);'],
    ['safe(d.invoiceNumber),f(d.amount),f(t.paid)', 'safe(d.invoiceNumber),f(t.total),f(t.paid)'],
    ['var actor=opsManager_();', "var actor=opsManager_();if(payload&&payload.kind==='customer'&&['accountPay','accountVoid'].indexOf(payload.action)>=0)return financeAccountPaymentSave_(payload,actor);"],
    ['if(old&&old.version!==payload.version)', "if(old&&old.accountPayment)throw Error('لتصحيح دفعة الحساب، افتح تفاصيلها واختر إلغاء الدفعة.');\n    if(old&&old.version!==payload.version)"],
    ['financeWrite_(d);return financePublic_(d,true);', "if(kind==='customer')financeCheckCustomerBalance_(records,d);financeWrite_(d);return financePublic_(d,true);"],
    ['d.payments.forEach(function(p){if(!p.voidedAt&&p.date.slice(0,7)===month)', 'if(d.accountPayment&&!d.cancelled&&d.date.slice(0,7)===month)summary.cashPaid+=d.amount;d.payments.forEach(function(p){if(!p.voidedAt&&p.date.slice(0,7)===month)']
  ];
  return edits.reduce((result, [before, after]) => replaceOnce(result, before, after), source);
}
function integrateAdmin(source) {
  const existing = '<?!= HtmlService.createHtmlOutputFromFile("FinancePanel").getContent(); ?>';
  return replaceOnce(source, existing, existing + '\n<?!= HtmlService.createHtmlOutputFromFile("CustomerAccountPaymentPanel").getContent(); ?>');
}
function integratePanel(source) {
  if (!source.includes('function renderCustomerAccount')) return source;
  return replaceOnce(source,
    `data-fin-id="'+esc(r.id)+'">التفاصيل / تسديد`,
    `'+(r.accountPayment?'data-account-payment-id':'data-fin-id')+'="'+esc(r.id)+'">التفاصيل`);
}
module.exports = {integrateFinance, integrateAdmin, integratePanel};
if (require.main === module) {
  const root = process.argv[2];
  if (!root) throw Error('Pass the directory of the current live project.');
  for (const [name, apply] of [['Finance.gs', integrateFinance], ['Admin.html', integrateAdmin], ['FinancePanel.html', integratePanel]]) {
    const file = path.join(root, name);
    fs.writeFileSync(file, apply(fs.readFileSync(file, 'utf8')));
  }
}
