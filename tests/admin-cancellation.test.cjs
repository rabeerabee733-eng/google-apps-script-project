const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
function fixture(){
  let locked=false,lockCount=0,failDelete=false,failActivate=false,deny=false,afterLock=null;
  class Sheet{
    constructor(rows=[]){this.rows=rows;}
    getLastRow(){return this.rows.length;}
    setFrozenRows(){}
    appendRow(row){assert(locked);this.rows.push(row.slice());}
    deleteRow(row){assert(locked);if(this===sheets.orders&&failDelete)throw Error('delete failed');this.rows.splice(row-1,1);}
    getRange(row,col,height=1,width=1){
      const sheet=this;
      return {
        getValues(){return Array.from({length:height},(_,i)=>Array.from({length:width},(_,j)=>sheet.rows[row+i-1]?.[col+j-1]??''));},
        getDisplayValues(){return this.getValues().map(r=>r.map(v=>String(v)));},
        getDisplayValue(){return this.getDisplayValues()[0][0];},
        setNumberFormat(){return this;},setNumberFormats(){return this;},
        setValue(value){return this.setValues([[value]]);},
        setValues(values){assert(locked);if(failActivate&&sheet===sheets['إشعارات إلغاء الطلبات']&&col===6&&values[0][0]==='pending')throw Error('activation interrupted');values.forEach((r,i)=>{sheet.rows[row+i-1]||=[];r.forEach((v,j)=>sheet.rows[row+i-1][col+j-1]=v);});return this;}
      };
    }
  }
  const row=(id,number,phone='0790000000')=>[String(number),'date','زبونة اختبار',phone,'','عمان','لواء','عنوان',1,1,0,10,2,12,'حقيبة الصف الأول','',id];
  const sheets={orders:new Sheet([Array(17).fill('header'),row('order-A',8),row('order-B',9,'0780000000')]),trash:new Sheet([Array(20).fill('header')]),ajyal:new Sheet([Array(12).fill('header'),['t1','8','','','0790000000','جديد','','','','1','order-A','']]),links:new Sheet([Array(4).fill('header'),['order-A','hashed-token','','']])},props={},audit=[],removedMeta=[],c=vm.createContext({console});
  for(const file of ['الرمز.js','BookingNotifications.gs','WhatsAppBridge.gs','AdminCancellation.gs'])vm.runInContext(fs.readFileSync(file,'utf8'),c,{filename:file});
  c.ADMIN_TRASH_SHEET_NAME='trash';c.AJYAL_SHEET='ajyal';c.SHEET_ID='test';
  c.requireAdmin_=()=>{if(deny)throw Error('unauthorized');return {email:'manager@example.test'};};
  c.PropertiesService={getScriptProperties:()=>({getProperty:k=>props[k],setProperty:(k,v)=>props[k]=v})};
  c.Utilities={DigestAlgorithm:{SHA_256:'sha256'},computeDigest:(alg,text)=>[...crypto.createHash(alg).update(text).digest()]};
  c.SpreadsheetApp={openById:()=>({getSheetByName:name=>sheets[name]||null,insertSheet:name=>sheets[name]=new Sheet()}),flush(){}};
  c.LockService={getScriptLock:()=>({waitLock(){assert(!locked,'no nested lock');locked=true;lockCount++;if(afterLock)afterLock();},tryLock(){this.waitLock();return true;},releaseLock(){locked=false;}})};
  c.adminOrdersSheet_=()=>sheets.orders;c.adminEnsureSupportSheets_=()=>{};
  c.adminGetMeta_=()=>({status:'جديد'});c.adminRemoveMeta_=id=>removedMeta.push(id);c.adminLog_=(...args)=>audit.push(args);
  c.customerEditTeachers_=id=>sheets.ajyal.rows.map((values,i)=>({values,row:i+1})).filter(t=>t.values[10]===id);
  c.customerEditSheet_=()=>sheets.links;c.customerEditFind_=(sheet,col,value)=>sheet?sheet.rows.findIndex(r=>r[col-1]===value)+1:0;
  let state={printed:false,locked:false,canCreateNew:false,status:'جديد'};
  c.customerEditState_=()=>state;c.customerEditRevision_=values=>'revision:'+values[3]+':'+values[14];
  const payload=()=>({requestId:'order-A',orderNumber:'8',revision:'revision:0790000000:حقيبة الصف الأول'});
  return {c,sheets,row,props,audit,removedMeta,payload,locked:()=>locked,locks:()=>lockCount,setState:value=>state=value,setDeleteFailure:v=>failDelete=v,setActivationFailure:v=>failActivate=v,deny:()=>deny=true,afterLock:fn=>afterLock=fn,cancel:()=>c.adminCancelOrder(payload()),call:(op,data={})=>c.cancellationNotifications_(op,data)};
}
test('admin cancellation deletes only the stable order and queues the bound recipient once',()=>{
 const f=fixture(),r=f.cancel();assert.equal(r.cancelled,true);assert.equal(r.orderNumber,'8');assert.equal(r.notification.status,'pending');
 assert.equal(f.sheets.orders.rows.length,2);assert.equal(f.sheets.orders.rows[1][16],'order-B');assert.equal(f.sheets.trash.rows.length,2);assert.equal(f.sheets.trash.rows[1][18],'manager@example.test');
 assert.equal(f.sheets.ajyal.rows[1][5],'ملغي');assert.equal(f.sheets.links.rows.length,1);assert.deepEqual(f.removedMeta,['order-A']);assert.equal(f.audit[0][0],'manager@example.test');
 assert.equal(f.c.nextOrderNumber_(f.sheets.orders),10);assert.equal(f.locked(),false);
 const e=f.call('cancellation_notifications').events[0];assert.match(e.id,/^cancel_[a-f0-9]{64}$/);assert.equal(e.sender,'962790000000');assert.equal(e.targetRequestId,'order-A');assert.equal(e.orderNumber,'8');
 assert.equal(f.call('cancellation_notification_details',e).cancelled,true);
 const repeat=f.cancel();assert.equal(repeat.notification.id,e.id);assert.equal(f.sheets.trash.rows.length,2);assert.equal(f.sheets['إشعارات إلغاء الطلبات'].rows.length,2);assert.equal(f.audit.length,1);
 f.call('cancellation_notifications_ack',{ids:[e.id]});assert.equal(f.call('cancellation_notifications').events.length,0);
 assert.equal(f.c.adminCancellationStatus('order-A').notification.status,'queued');
});
test('cancelling the last issued order reserves its number after physical deletion',()=>{
 const f=fixture();f.sheets.orders.rows.pop();f.cancel();assert.equal(f.c.nextOrderNumber_(f.sheets.orders),9);
});
test('authorization, stale revisions, duplicate IDs, bad phones and wrong order numbers cannot delete or notify',()=>{
 const cases=[
  f=>f.deny(),
  f=>f.sheets.orders.rows[1][3]='0781111111',
  f=>f.sheets.orders.rows.push(f.row('order-A',10)),
  f=>f.sheets.orders.rows[1][3]='invalid',
  f=>f.sheets.orders.rows[1][0]='11'
 ];
 for(const alter of cases){const f=fixture();alter(f);const before=JSON.stringify(f.sheets.orders.rows);assert.throws(()=>f.cancel());assert.equal(JSON.stringify(f.sheets.orders.rows),before);assert.equal(f.sheets.trash.rows.length,1);assert.equal(f.sheets['إشعارات إلغاء الطلبات'],undefined);assert.equal(f.locked(),false);}
 const f=fixture();assert.throws(()=>f.c.adminCancelOrder({rowNumber:2,orderNumber:'8',revision:'x'}));assert.equal(f.locks(),0);
});
test('printed or dispatched orders stay protected, including a state change before the lock',()=>{
 for(const state of [{printed:true,locked:true,status:'خرج للتوصيل'}, {printed:false,locked:true,canCreateNew:true,status:'تم التسليم'}, {printed:false,locked:true,status:'خرج للتوصيل'}]){
  const f=fixture();f.afterLock(()=>f.setState(state));assert.throws(()=>f.cancel(),/طباعة الستكر/);assert.equal(f.sheets.orders.rows.length,3);assert.equal(f.sheets['إشعارات إلغاء الطلبات'],undefined);
 }
});
test('failed deletion never exposes a notification; retry safely completes the same operation',()=>{
 const f=fixture();f.setDeleteFailure(true);assert.throws(()=>f.cancel());assert.equal(f.sheets.orders.rows.length,3);assert.equal(f.sheets.trash.rows.length,2);
 assert.equal(f.sheets['إشعارات إلغاء الطلبات'].rows[1][5],'preparing');assert.equal(f.call('cancellation_notifications').events.length,0);
 f.setDeleteFailure(false);f.cancel();assert.equal(f.sheets.orders.rows.length,2);assert.equal(f.sheets.trash.rows.length,2);assert.equal(f.call('cancellation_notifications').events.length,1);
});
test('poll repairs an interrupted activation only after completed deletion is proved',()=>{
 const f=fixture();f.setActivationFailure(true);assert.throws(()=>f.cancel());assert.equal(f.sheets.orders.rows.length,2);assert.equal(f.sheets['إلغاءات واتساب'].rows[1][4],'cancelled');assert.equal(f.sheets['إشعارات إلغاء الطلبات'].rows[1][5],'preparing');
 f.setActivationFailure(false);assert.equal(f.call('cancellation_notifications').events.length,1);assert.equal(f.cancel().notification.status,'pending');assert.equal(f.sheets['إشعارات إلغاء الطلبات'].rows.length,2);
});
test('detail requests bind id, sender and request; restored or unproved orders are never announced cancelled',()=>{
 const f=fixture();f.cancel();const e=f.call('cancellation_notifications').events[0];
 for(const change of [{sender:'962781111111'},{targetRequestId:'order-B'},{id:'cancel_'+'0'.repeat(64)}])assert.equal(f.call('cancellation_notification_details',{...e,...change}).code,'NOT_FOUND');
 f.sheets.orders.rows.push(f.row('order-A',8));assert.equal(f.call('cancellation_notification_details',e).code,'NOT_FOUND');assert.equal(f.call('cancellation_notifications').events.length,0);assert.equal(f.c.adminCancellationStatus('order-A').notification.status,'obsolete');assert.throws(()=>f.cancel());
 const g=fixture();g.cancel();const event=g.call('cancellation_notifications').events[0];g.sheets['إلغاءات واتساب'].rows[1][4]='pending';assert.equal(g.call('cancellation_notification_details',event).code,'NOT_FOUND');
});
test('delivery status is recipient-bound and does not regress after delivery/read',()=>{
 const f=fixture();f.cancel();const e=f.call('cancellation_notifications').events[0];
 assert.equal(f.call('cancellation_notifications_status',{...e,sender:'962781111111',status:'sent'}).code,'NOT_FOUND');
 assert.equal(f.call('cancellation_notifications_status',{...e,status:'made-up'}).code,'INVALID_STATUS');
 for(const status of ['waiting_template','queued','send_uncertain','sent','delivered','read'])assert.equal(f.call('cancellation_notifications_status',{...e,status,outboundId:'wa-message'}).ok,true);
 f.call('cancellation_notifications_status',{...e,status:'failed'});const n=f.c.adminCancellationStatus('order-A').notification;assert.equal(n.status,'read');assert.equal(n.outboundId,'wa-message');
});
test('legacy customer cancellation remains compatible and does not queue an admin notice',()=>{
 const f=fixture(),r=f.c.waCancelOrder_({sender:'962790000000',requestId:'wa_cancel_'+'a'.repeat(32),targetRequestId:'order-A',orderNumber:'8',confirmed:true});
 assert.equal(r.cancelled,true);assert.equal(f.sheets.orders.rows.length,2);assert.equal(f.sheets['إشعارات إلغاء الطلبات'],undefined);assert.equal(f.sheets.trash.rows[1][18],'واتساب — طلب العميل');
});
test('new admin action requires delete permission and status lookup requires order-read permission',()=>{
 const f=fixture(),c=f.c;
 for(const file of ['PortalAuth.gs','Operations.gs','Barcode.gs','CustomerEdit.gs','Workflow.gs','Finance.gs'])vm.runInContext(fs.readFileSync(file,'utf8'),c,{filename:file});
 c.portalIdentity_=()=>({native:false,permissions:['ordersRead']});assert.throws(()=>c.adminPortalRpc('token','adminCancelOrder',[f.payload()]),/صلاحية/);
 c.portalIdentity_=()=>({native:false,permissions:['ajyalRead']});assert.throws(()=>c.adminPortalRpc('token','adminCancellationStatus',['order-A']),/صلاحية/);
});

test('journalled cancellation cannot be restored under its cancelled identity',()=>{
 const f=fixture();f.cancel();f.c.adminFindTrashRowByRequestId_=()=>2;
 assert.throws(()=>f.c.adminRestoreDeleted('order-A'),/أضف طلبًا جديدًا/);
 assert.equal(f.sheets.orders.rows.length,2);assert.equal(f.sheets.trash.rows.length,2);assert.equal(f.locked(),false);
 const rows=f.c.adminListTrash();assert.equal(rows[0].canRestore,false);assert.equal(rows[0].cancellation.status,'pending');
});
test('ordinary administrative deletion keeps its existing restore path',()=>{
 const f=fixture();f.c.adminFindRowByRequestId_=()=>2;f.c.adminFindTrashRowByRequestId_=()=>2;f.c.adminTryFindRowByRequestId_=()=>0;f.c.adminUpsertMeta_=()=>({});
 f.c.adminDeleteOrder(2,'order-A');assert.equal(f.c.adminListTrash()[0].canRestore,true);
 assert.equal(f.c.adminRestoreDeleted('order-A').ok,true);
 assert.equal(f.sheets.orders.rows.some(r=>r[16]==='order-A'),true);assert.equal(f.sheets.trash.rows.length,1);assert.equal(f.sheets['إشعارات إلغاء الطلبات'],undefined);
});

test('poll completes interrupted cleanup after deletion without a browser retry',()=>{
 const f=fixture(),teachers=f.c.customerEditTeachers_;let fail=true;
 f.c.customerEditTeachers_=id=>{if(fail&&!f.sheets.orders.rows.some(row=>row[16]===id))throw Error('cleanup interrupted');return teachers(id);};
 assert.throws(()=>f.cancel());assert.equal(f.sheets.orders.rows.length,2);assert.equal(f.sheets['إلغاءات واتساب'].rows[1][4],'pending');assert.equal(f.sheets['إشعارات إلغاء الطلبات'].rows[1][5],'preparing');
 fail=false;const events=f.call('cancellation_notifications').events;assert.equal(events.length,1);assert.equal(events[0].targetRequestId,'order-A');
 assert.equal(f.sheets['إلغاءات واتساب'].rows[1][4],'cancelled');assert.equal(f.sheets.ajyal.rows[1][5],'ملغي');assert.equal(f.sheets.links.rows.length,1);assert.equal(f.sheets.trash.rows.length,2);assert.equal(f.locked(),false);
});
test('poll never retries deletion of an active order, even if it reappears before the recovery lock',()=>{
 const f=fixture();f.setDeleteFailure(true);assert.throws(()=>f.cancel());f.setDeleteFailure(false);
 assert.equal(f.call('cancellation_notifications').events.length,0);assert.equal(f.sheets.orders.rows.length,3);
 // Simulate an interruption after physical deletion, followed by a direct sheet
 // restoration between the poll snapshot and the recovery lock.
 f.sheets.orders.rows.splice(1,1);let restored=false;
 f.afterLock(()=>{if(!restored){restored=true;f.sheets.orders.rows.push(f.row('order-A',8));}});
 assert.equal(f.call('cancellation_notifications').events.length,0);assert.equal(f.sheets.orders.rows.some(row=>row[16]==='order-A'),true);assert.equal(f.sheets['إلغاءات واتساب'].rows[1][4],'pending');
});

test('one unrecoverable archive does not starve later interrupted cancellations',()=>{
 const f=fixture(),teachers=f.c.customerEditTeachers_;let fail=true;
 f.c.customerEditTeachers_=id=>{if(fail&&!f.sheets.orders.rows.some(row=>row[16]===id))throw Error('cleanup interrupted');return teachers(id);};
 assert.throws(()=>f.cancel());
 assert.throws(()=>f.c.adminCancelOrder({requestId:'order-B',orderNumber:'9',revision:'revision:0780000000:حقيبة الصف الأول'}));
 fail=false;
 f.sheets.trash.rows.splice(f.sheets.trash.rows.findIndex(row=>row[16]==='order-A'),1);
 for(let i=0;i<3;i++)f.call('cancellation_notifications');
 assert.equal(f.c.adminCancellationStatus('order-B').notification.status,'pending');
 assert.equal(f.c.adminCancellationStatus('order-A').notification.status,'preparing');
 assert.equal(f.sheets.orders.rows.length,1);assert.equal(f.locked(),false);
});
