const {c,init,body,token,getRow}=require('./customer-edit.test.cjs');
const test=require('node:test'), assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const id='english_preparation';
const paper={productId:id,qty:1,paperQty:1,folderQty:0};
const extra={productId:'extra_plans_grade1',qty:1,paperQty:1,folderQty:0};
function historical(){
  init(false);
  // Simulate an existing sheet row including the original discounted extra set.
  const old=getRow(),text='1) '+c.PRODUCTS[id].name+' — العدد: 1 — ورقي: 1 — المجموع: 6 د\n2) '+c.PRODUCTS[extra.productId].name+' — العدد: 1 — ورقي فقط: 1 — المجموع: 1 د';
  old.splice(8,7,2,0,2,7,2,9,text);
  return old;
}
test('public catalog and fresh submissions exclude English even with an old price override',()=>{
  init(false);
  assert(!JSON.stringify(c.catalogView_().products).includes(id));
  assert(!JSON.stringify(c.customerEditLoad(token).catalog).includes(id));
  const old=JSON.stringify(getRow());
  assert.equal(c.sanitizeItems_([paper]).ok,false);
  assert.equal(c.sanitizeItems_([extra,paper]).ok,false);
  const change=body(c.customerEditLoad(token));change.items.push(paper);
  assert.throws(()=>c.customerEditSave(change),/الإنجليزي/);
  assert.equal(JSON.stringify(getRow()),old);
});
test('previous English order retains its contract, packaging and bundle discount after contact edits',()=>{
  const old=historical(),keep=JSON.stringify(old.slice(8));
  const v=c.customerEditLoad(token);
  assert(v.productsEditable);
  assert.equal(v.items[0].price,6);
  assert.equal(v.items[1].price,1);
  assert(v.catalog.some(item=>item.id===id&&item.legacyOnly));
  assert.equal(v.totals.grandTotal,9);
  const forged=body(v);forged.items[0].qty=2;forged.items[0].paperQty=2;
  assert.throws(()=>c.customerEditSave(forged),/الإنجليزي/);
  const change=body(v);change.address='تعديل العنوان فقط';
  c.customerEditSave(change);
  assert.equal(getRow()[7],change.address);
  assert.equal(JSON.stringify(getRow().slice(8)),keep);
});
test('WhatsApp order edits use only the saved row to establish existing English quantities',()=>{
  historical();
  vm.runInContext(fs.readFileSync('WhatsAppBridge.gs','utf8'),c);
  const order=body(c.customerEditLoad(token));
  assert.throws(()=>c.waCleanOrder_(order),/INVALID_ITEMS/);
  const accepted=c.waPrepareEdit_({values:getRow()},order);
  assert.equal(accepted.totals.grandTotal,9);
  order.items[0].qty=2;order.items[0].paperQty=2;
  assert.throws(()=>c.waPrepareEdit_({values:getRow()},order),/INVALID_ITEMS/);
});
test('a saved mixed draft restores the available product and asks the customer to review the updated total',()=>{
  const html=fs.readFileSync('index.html','utf8');
  const draft={savedAt:Date.now(),items:[paper,extra],fields:{name:'طلب تجريبي'}};
  const notes=[],qty={},nodes={'main-screen':{prepend:n=>notes.push(n.textContent)}};
  const ctx=vm.createContext({bookingDraftKey:'draft',localStorage:{getItem:k=>k==='draft'?JSON.stringify(draft):null},
    document:{getElementById:k=>nodes[k]??={},createElement:()=>({}),querySelector:s=>s.includes(extra.productId)?{querySelector:q=>q==='.qty-total'?qty:null}:null},
    updateProductCard(){},calculateTotals(){},changeGovernorate(){},clearBookingDraft(){assert.fail('did not expect draft to be cleared');}
  });
  vm.runInContext(html.slice(html.indexOf('var PRODUCTS ='),html.indexOf('var DISTRICTS =')),ctx);
  vm.runInContext(html.slice(html.indexOf('function findProductById('),html.indexOf('var catalogRefreshing=')),ctx);
  vm.runInContext(html.slice(html.indexOf('function restoreBookingDraft('),html.indexOf('function initializeDraftSaving(')),ctx);
  ctx.restoreBookingDraft();
  assert.equal(ctx.findProductById(id),null);
  assert.equal(nodes.name.value,draft.fields.name);assert.equal(qty.value,1);
  assert.match(notes[0],/راجعي الأصناف والمجموع/);
});
