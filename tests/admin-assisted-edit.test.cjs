const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs');
const {c,init,body,getRow,sheets,token,id}=require('./customer-edit.test.cjs');

test('staff edits an existing order with no customer link, without changing its identity or creating a link',()=>{
 init();
 delete sheets[c.CUSTOMER_EDIT_SHEET_];
 const before=getRow().slice();
 const data=c.adminAssistLoad(id),p=body(data);
 delete p.token;p.name='عميل معدّل من الإدارة';p.items[0].qty=3;p.items[0].paperQty=2;p.whatsappNote='malicious note';
 const result=c.adminAssistSave(id,p);
 assert.equal(result.saved,true);assert.equal(result.order.name,p.name);assert.equal(result.totals.grandTotal,35);
 assert.equal(getRow()[0],before[0]);assert.equal(getRow()[16],before[16]);assert.equal(getRow()[15],before[15]);
 assert.equal(sheets[c.CUSTOMER_EDIT_SHEET_],undefined);
 assert.equal(result.notificationQueued,true);
 const notices=c.customerEditNotices_('edit_notifications',{}).events;assert.equal(notices.length,1);assert.equal(notices[0].targetRequestId,id);assert.equal(notices[0].sender,'962790000000');assert.match(notices[0].text,/تم تعديل طلبك بنجاح من خلال الإدارة/);assert.match(notices[0].text,/35 د.أ/);assert.doesNotMatch(notices[0].text,/PRIVATE|malicious note/);
});
test('staff assistance preserves customer link and revision conflicts',()=>{
 init();
 const links=JSON.stringify(sheets[c.CUSTOMER_EDIT_SHEET_].rows);
 const data=c.adminAssistLoad(id),p=body(data);p.address='عنوان جديد';c.adminAssistSave(id,p);
 assert.equal(JSON.stringify(sheets[c.CUSTOMER_EDIT_SHEET_].rows),links);
 assert.equal(c.customerEditLoad(token).order.address,p.address);
 assert.throws(()=>c.adminAssistSave(id,p),/تغير الطلب/);
});
test('assist denies unauthenticated or unrelated staff, duplicate IDs and locked orders',()=>{
 init();const old=c.requireAdmin_;
 try {
   c.requireAdmin_=()=>{throw Error('ليس لديك تصريح');};
   for(const op of ['adminAssistForm','adminAssistLoad','adminAssistCheck','adminAssistSave'])assert.throws(()=>c[op](id,{}),/تصريح/);
   c.requireAdmin_=()=>({permissions:['ajyalRead'],email:'employee:test'});
   for(const op of ['adminAssistForm','adminAssistLoad','adminAssistCheck','adminAssistSave'])assert.throws(()=>c[op](id,{}),/صلاحية/);
 }finally{c.requireAdmin_=old;}
 assert.throws(()=>c.adminAssistLoad('unknown_order'),/تحديد/);
 sheets.orders.rows.push(getRow().slice());assert.throws(()=>c.adminAssistLoad(id),/تحديد/);sheets.orders.rows.pop();
 const data=c.adminAssistLoad(id),p=body(data);const oldState=c.customerEditState_;
 try {c.customerEditState_=()=>({locked:true,reason:'تم طباعة الستكرات'});assert(c.adminAssistCheck(id).locked);assert.throws(()=>c.adminAssistSave(id,p),/الستكرات/);}finally{c.customerEditState_=oldState;}
});
test('public and assisted editor share the same form, authenticated RPC and no bearer URL',()=>{
 const form=fs.readFileSync('CustomerEdit.html','utf8'),admin=fs.readFileSync('Admin.html','utf8'),auth=fs.readFileSync('PortalAuth.gs','utf8');
 for(const method of ['adminAssistForm','adminAssistLoad','adminAssistCheck','adminAssistSave'])assert(auth.includes(method+":'ordersEdit'"));
 assert(form.includes('window.parent.adminAssistRpc(window,name,arg)'));
 assert(form.includes('if(assisted){load();}else google.script.url.getLocation'));
 assert(admin.includes('frame.srcdoc=html'));assert(admin.includes('a.frame?.contentWindow!==frameWindow'));
 assert(admin.includes("adminRpc('adminAssistSave',[a.id,arg])"));
});

test('admin summary only queues on real changes and follows the saved contact, not a stale number',()=>{
 init(false);
 let p=body(c.adminAssistLoad(id));delete p.token;
 let result=c.adminAssistSave(id,p);
 assert.equal(result.notificationQueued,false);
 p=body(c.adminAssistLoad(id));p.phone='0780000000';p.address='عنوان محدث';
 result=c.adminAssistSave(id,p);
 assert.equal(result.notificationQueued,true);
 const notices=c.customerEditNotices_('edit_notifications',{}).events;
 assert.equal(notices.length,1);assert.equal(notices[0].sender,'962780000000');assert.match(notices[0].text,/عنوان محدث/);
 assert.throws(()=>c.adminAssistSave(id,p),/تغير الطلب/);
 assert.equal(c.customerEditNotices_('edit_notifications',{}).events.length,1);
 c.customerEditNotices_('edit_notifications_ack',{ids:[notices[0].id]});
 assert.equal(c.customerEditNotices_('edit_notifications',{}).events.length,0);
});
