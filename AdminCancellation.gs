// Admin cancellation and its notification share the existing cancellation journal.
// A notice is durable before deletion but becomes sendable only after confirmed deletion.
var ADMIN_CANCEL_NOTICE_SHEET_ = 'إشعارات إلغاء الطلبات';

function adminCancelNoticeRows_(sheet) {
  return sheet && sheet.getLastRow()>1 ? sheet.getRange(2,1,sheet.getLastRow()-1,10).getDisplayValues() : [];
}
function adminCancelJournalRows_() {
  var sheet=SpreadsheetApp.openById(SHEET_ID).getSheetByName('إلغاءات واتساب');
  return sheet && sheet.getLastRow()>1 ? sheet.getRange(2,1,sheet.getLastRow()-1,7).getDisplayValues() : [];
}
function adminCancelNoticeSheet_(create) {
  var ss=SpreadsheetApp.openById(SHEET_ID),sheet=ss.getSheetByName(ADMIN_CANCEL_NOTICE_SHEET_);
  if(!sheet && create) {
    sheet=ss.insertSheet(ADMIN_CANCEL_NOTICE_SHEET_);
    sheet.getRange(1,1,1,10).setValues([['معرف الإشعار','واتساب الزبونة','معرف الطلب','رقم الطلب','بيانات الإلغاء','حالة الرسالة','وقت الإنشاء','آخر تحديث','معرف رسالة واتساب','سبب التعذر']]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}
function adminCancelOperationId_(id,number) {
  return 'wa_cancel_'+bookingNoticeId_('admin-cancel|'+id+'|'+number).slice(8,40);
}
function adminCancelNoticeId_(operationId) {
  return 'cancel_'+bookingNoticeId_(operationId).slice(8);
}
function adminCancelNoticePublic_(row) {
  return {id:row[0],targetRequestId:row[2],orderNumber:row[3],status:row[5],updatedAt:row[7],outboundId:row[8],error:row[9]};
}
function adminCancelNoticeMap_() {
  var result={};
  adminCancelNoticeRows_(adminCancelNoticeSheet_(false)).forEach(function(row){result[row[2]]=adminCancelNoticePublic_(row);});
  return result;
}
function adminCancellationStatusImpl_(requestId) {
  var id=String(requestId||''),rows=adminCancelNoticeRows_(adminCancelNoticeSheet_(false)).filter(function(row){return row[2]===id;});
  if(!id || rows.length!==1)throw new Error('تعذر العثور على إشعار إلغاء هذا الطلب.');
  return {ok:true,notification:adminCancelNoticePublic_(rows[0])};
}
function adminCancelOrderImpl_(payload,auth) {
  payload=payload||{};
  var id=String(payload.requestId||''),number=String(payload.orderNumber||''),revision=String(payload.revision||'');
  if(!id || id.length>100 || !/^\d{1,8}$/.test(number) || !revision || revision.length>300)throw new Error('أعد فتح الطلب ثم اختر إلغاء الطلب.');
  var operationId=adminCancelOperationId_(id,number),matches=bookingNoticeOrderRows_().filter(function(row){return String(row[16])===id;}),sender='';
  if(matches.length>1)throw new Error('معرف الطلب مكرر؛ تعذر الإلغاء بأمان.');
  if(matches.length===1) {
    if(String(matches[0][0])!==number)throw new Error('تغير رقم الطلب. أعد فتحه قبل الإلغاء.');
    sender='962'+canonicalPhone_(matches[0][3]);
  } else {
    // The same request can be retried after the parent row has already been deleted.
    var journal=adminCancelJournalRows_().filter(function(row){return row[0]===operationId && row[2]===id && row[3]===number;});
    if(journal.length!==1)throw new Error('لم يعد الطلب موجودًا في الطلبات النشطة.');
    sender=journal[0][1];
  }
  if(!/^9627\d{8}$/.test(sender))throw new Error('رقم واتساب الزبونة غير صحيح. صحّح رقم الطلب قبل إلغائه.');
  var result=waCancelOrder_({sender:sender,requestId:operationId,targetRequestId:id,orderNumber:number,baseRevision:revision,confirmed:true},{email:auth.email,notify:true});
  if(!result || !result.ok) {
    var errors={ORDER_LOCKED:'لا يمكن إلغاء الطلب بعد طباعة الستكر أو خروجه للتوصيل.',STALE_ORDER:'تغير الطلب منذ فتحه. أعد فتحه وراجع بياناته قبل الإلغاء.',NOT_FOUND:'تغير الطلب أو رقم الزبونة. أعد فتح الطلب.',REQUEST_CONFLICT:'تعارضت بيانات الإلغاء؛ حدّث الطلب قبل المتابعة.',MULTIPLE_ORDERS:'معرف الطلب مكرر؛ تعذر الإلغاء بأمان.'};
    throw new Error(errors[result&&result.code]||'تعذر تأكيد اكتمال الإلغاء. أعد المحاولة بنفس الطلب للتحقق من النتيجة.');
  }
  var notice=adminCancellationStatusImpl_(id).notification;
  return {ok:true,cancelled:true,orderNumber:number,requestId:id,notification:notice,message:'تم إلغاء الطلب رقم '+number+' وحذفه من الطلبات النشطة.'};
}
// These helpers run only while waCancelOrder_ owns the shared script lock.
function adminCancelNoticePrepare_(data,order,actor) {
  if(!order || String(order[16])!==data.targetRequestId || String(order[0])!==String(data.orderNumber) || '962'+canonicalPhone_(order[3])!==data.sender)throw new Error('CANCEL_SNAPSHOT_CONFLICT');
  var sheet=adminCancelNoticeSheet_(true),id=adminCancelNoticeId_(data.requestId),rows=adminCancelNoticeRows_(sheet),same=rows.filter(function(row){return row[0]===id;});
  if(same.length>1)throw new Error('CANCEL_NOTICE_CONFLICT');
  if(same.length) {
    var value=JSON.parse(same[0][4]);
    if(same[0][1]!==data.sender || same[0][2]!==data.targetRequestId || same[0][3]!==String(data.orderNumber) || value.operationId!==data.requestId)throw new Error('CANCEL_NOTICE_CONFLICT');
    return;
  }
  var at=new Date().toISOString(),snapshot={name:String(order[2]||''),operationId:data.requestId,source:'admin_cancellation',actor:String(actor||'')};
  sheet.getRange(sheet.getLastRow()+1,1,1,10).setNumberFormat('@').setValues([[id,data.sender,data.targetRequestId,String(data.orderNumber),JSON.stringify(snapshot),'preparing',at,at,'','']]);
  SpreadsheetApp.flush();
}
function adminCancelNoticeVerified_(notice,journal,orders) {
  var snapshot;
  try{snapshot=JSON.parse(notice[4]);}catch(ignore){return false;}
  if(!snapshot || snapshot.source!=='admin_cancellation' || !/^wa_cancel_[a-f0-9]{32}$/.test(snapshot.operationId||'') || adminCancelNoticeId_(snapshot.operationId)!==notice[0])return false;
  if(orders.some(function(row){return String(row[16])===notice[2];}))return false;
  var found=journal.filter(function(row){return row[0]===snapshot.operationId;});
  if(found.length!==1 || found[0][1]!==notice[1] || found[0][2]!==notice[2] || found[0][3]!==notice[3] || found[0][4]!=='cancelled')return false;
  try{var result=JSON.parse(found[0][5]);return result.ok===true && result.cancelled===true && String(result.orderNumber)===notice[3] && result.targetRequestId===notice[2];}catch(ignore){return false;}
}
function adminCancelNoticeComplete_(data) {
  var sheet=adminCancelNoticeSheet_(false),rows=adminCancelNoticeRows_(sheet),id=adminCancelNoticeId_(data.requestId),matches=[];
  rows.forEach(function(row,i){if(row[0]===id)matches.push({values:row,row:i+2});});
  if(matches.length!==1 || !adminCancelNoticeVerified_(matches[0].values,adminCancelJournalRows_(),bookingNoticeOrderRows_()))throw new Error('CANCEL_NOT_CONFIRMED');
  if(matches[0].values[5]==='preparing') {
    sheet.getRange(matches[0].row,6).setValue('pending');
    sheet.getRange(matches[0].row,8).setValue(new Date().toISOString());
    SpreadsheetApp.flush();
  }
}
// Recover only an already-deleted admin cancellation. Never finish deletion of a
// currently active order from the polling worker; its revision may have changed.
function adminCancelRecoverPending_() {
  var notices=adminCancelNoticeRows_(adminCancelNoticeSheet_(false));
  if(!notices.some(function(notice){return notice[5]==='preparing';}))return;
  var journal=adminCancelJournalRows_(),orders=bookingNoticeOrderRows_(),candidates=[];
  notices.forEach(function(notice){
    if(notice[5]!=='preparing' || orders.some(function(row){return String(row[16])===notice[2];}))return;
    var snapshot;try{snapshot=JSON.parse(notice[4]);}catch(ignore){return;}
    if(!snapshot || snapshot.source!=='admin_cancellation' || !/^wa_cancel_[a-f0-9]{32}$/.test(snapshot.operationId||'') || adminCancelNoticeId_(snapshot.operationId)!==notice[0])return;
    var records=journal.filter(function(row){return row[0]===snapshot.operationId;});
    if(records.length!==1 || records[0][4]!=='pending' || records[0][1]!==notice[1] || records[0][2]!==notice[2] || records[0][3]!==notice[3])return;
    candidates.push({notice:notice,snapshot:snapshot});
  });
  if(!candidates.length)return;
  candidates.sort(function(a,b){return a.notice[0]<b.notice[0]?-1:a.notice[0]>b.notice[0]?1:0;});
  // Persist the cursor before the attempt so one broken archive cannot starve
  // later cancellations. Release this selection lock before taking the core lock.
  var selectionLock=LockService.getScriptLock(),chosen,props=PropertiesService.getScriptProperties();
  selectionLock.waitLock(20000);
  try{
    var last=props.getProperty('ADMIN_CANCEL_RECOVERY_LAST_ID')||'';
    chosen=candidates.filter(function(candidate){return candidate.notice[0]>last;})[0]||candidates[0];
    props.setProperty('ADMIN_CANCEL_RECOVERY_LAST_ID',chosen.notice[0]);
  }finally{selectionLock.releaseLock();}
  var notice=chosen.notice,snapshot=chosen.snapshot;
  // The core revalidates under its own lock and refuses any reappeared row.
  try{waCancelOrder_({sender:notice[1],targetRequestId:notice[2],orderNumber:notice[3],requestId:snapshot.operationId,confirmed:true},{notify:true,email:snapshot.actor,recoveryOnly:true});}catch(ignore){}
}
function cancellationNotifications_(op,data) {
  data=data||{};
  if(op==='cancellation_notifications')adminCancelRecoverPending_();
  var lock=LockService.getScriptLock();lock.waitLock(20000);
  try {
    var sheet=adminCancelNoticeSheet_(false),rows=adminCancelNoticeRows_(sheet),now=new Date().toISOString();
    if(op==='cancellation_notifications') {
      if(!rows.some(function(row){return row[5]==='preparing'||row[5]==='pending';}))return {ok:true,events:[]};
      var journal=adminCancelJournalRows_(),orders=bookingNoticeOrderRows_();
      rows.forEach(function(row,i){
        if(['preparing','pending'].indexOf(row[5])===-1)return;
        var verified=adminCancelNoticeVerified_(row,journal,orders);
        if(row[5]==='preparing' && verified) {
          sheet.getRange(i+2,6).setValue('pending');sheet.getRange(i+2,8).setValue(now);row[5]='pending';
        } else if(row[5]==='pending' && !verified) {
          sheet.getRange(i+2,6).setValue('obsolete');sheet.getRange(i+2,8).setValue(now);row[5]='obsolete';
        }
      });
      return {ok:true,events:rows.filter(function(row){return row[5]==='pending';}).slice(0,50).map(function(row){return {id:row[0],sender:row[1],targetRequestId:row[2],orderNumber:row[3],createdAt:row[6],name:JSON.parse(row[4]).name};})};
    }
    if(op==='cancellation_notifications_ack') {
      var ids=Array.isArray(data.ids)?data.ids.slice(0,50):[];
      rows.forEach(function(row,i){if(row[5]==='pending' && ids.indexOf(row[0])!==-1){sheet.getRange(i+2,6).setValue('queued');sheet.getRange(i+2,8).setValue(now);}});
      return {ok:true};
    }
    var matches=[];
    rows.forEach(function(row,i){if(row[0]===data.id)matches.push({values:row,row:i+2});});
    if(matches.length!==1)return waFail_('NOT_FOUND');
    var match=matches[0],notice=match.values;
    if(data.sender!==notice[1] || data.targetRequestId!==notice[2])return waFail_('NOT_FOUND');
    if(op==='cancellation_notification_details') {
      if(notice[5]==='obsolete' || !adminCancelNoticeVerified_(notice,adminCancelJournalRows_(),bookingNoticeOrderRows_()))return waFail_('NOT_FOUND');
      return {ok:true,cancelled:true,id:notice[0],sender:notice[1],targetRequestId:notice[2],orderNumber:notice[3],name:JSON.parse(notice[4]).name,createdAt:notice[6]};
    }
    if(op==='cancellation_notifications_status') {
      var status=String(data.status||'');
      if(['queued','sent','delivered','read','failed','send_uncertain','waiting_template','obsolete'].indexOf(status)===-1)return waFail_('INVALID_STATUS');
      if(notice[5]==='obsolete' || notice[5]==='read' || notice[5]==='delivered' && status!=='read')return {ok:true};
      if(notice[5]==='sent' && ['delivered','read','failed'].indexOf(status)===-1)return {ok:true};
      if(notice[5]==='send_uncertain' && ['sent','delivered','read','failed','obsolete'].indexOf(status)===-1)return {ok:true};
      sheet.getRange(match.row,6).setValue(status);
      sheet.getRange(match.row,8,1,3).setValues([[now,String(data.outboundId||notice[8]||'').slice(0,300),String(data.error||'').slice(0,160)]]);
      return {ok:true};
    }
    return waFail_('UNKNOWN_OPERATION');
  } finally {lock.releaseLock();}
}
