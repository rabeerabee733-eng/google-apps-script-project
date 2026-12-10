/* Shared booking drafts; no Ajyal credentials or payment details leave this form. */
document.addEventListener('DOMContentLoaded',async function(){
 const endpoint='https://altahdir-ai-agent.onrender.com/booking-experience';
 const key='altahdir_shared_draft_v1';let token='',revision=0,timer,saving=false,dirty=false,ready=false,finished=false,conflict=false,edits=0;
 const box=document.createElement('section');box.className='info-box';box.style.cssText='margin:16px 0;padding:16px;border:1px solid #cbd5e1;border-radius:12px';
 const title=document.createElement('strong');title.textContent='نكمل حجزك مع كرم؟';
 const note=document.createElement('p');note.setAttribute('role','status');note.textContent='يمكنك نقل اختياراتك وبيانات الحجز إلى واتساب دون إعادة كتابتها.';
 const button=document.createElement('button');button.type='button';button.textContent='استكمال الحجز مع كرم';
 const label=document.createElement('label'),consent=document.createElement('input');consent.type='checkbox';label.append(consent,document.createTextNode(' ذكّرني مرة واحدة بعد ساعة إذا لم أكمل الحجز، بعد تواصلي مع كرم على واتساب.'));
 box.append(title,note,button,document.createElement('br'),label);document.getElementById('main-screen').append(box);
 const draft=()=>({fields:Object.fromEntries(['name','altPhone','governorate','district','address','notes'].map(k=>[k,getValue(k)])),items:collectItems(),special:!!document.getElementById('ajyal-enabled')?.checked});
 async function api(action,extra={}){const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);try{const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,token,...extra}),signal:controller.signal});const data=await r.json();if(!r.ok){const e=new Error(data.error);e.status=r.status;throw e;}return data;}finally{clearTimeout(timeout);}}
 function remember(){try{localStorage.setItem(key,JSON.stringify({token,revision,at:Date.now()}));}catch{}}
 function changed(){if(finished)return;edits++;dirty=true;clearTimeout(timer);if(ready)timer=setTimeout(()=>save().catch(()=>{}),1800);}
 document.getElementById('main-screen').addEventListener('input',changed);
 document.getElementById('main-screen').addEventListener('change',changed);
 document.getElementById('main-screen').addEventListener('click',e=>{if(e.target.closest('.qty-button'))changed();});
 function showConflict(){conflict=true;note.textContent='تغيّرت المسودة في محادثة كرم أو نافذة أخرى. بيانات هذه الصفحة محفوظة؛ افتح أحدث رابط من كرم لاسترجاع التحديث قبل المزامنة.';}
 async function save(){if(!ready||finished||conflict||saving)return;saving=true;try{do{dirty=false;
  if(!token){const data=await api('create',{draft:draft()});token=data.token;revision=data.revision;remember();}
  if(finished)return;
  const data=await api('save',{draft:draft(),revision,consent:consent.checked});revision=data.revision;remember();
 }while(dirty&&!finished);if(!finished)note.textContent='تم حفظ مسودتك للاستكمال. الحجز لا يُسجّل إلا عند إكماله.';
 }catch(e){if(!finished){if(e.status===409&&e.message==='BUSY')note.textContent='كرم يستكمل خطوة من الحجز الآن؛ بيانات الصفحة محفوظة. أعد المحاولة بعد لحظة.';else if(e.status===409)showConflict();else note.textContent='تعذرت مزامنة المسودة مؤقتًا؛ يمكنك إكمال الحجز هنا أو المحاولة مجددًا.';}throw e;}finally{saving=false;if(finished){if(token)api('submitted').catch(()=>{});token='';try{localStorage.removeItem(key);}catch{}}}}
 function hydrate(data){
  const cards=Array.from(document.querySelectorAll('.product-card'));
  if(data.special||(data.items||[]).some(item=>!cards.some(c=>c.dataset.productId===item.productId&&!c.querySelector('.qty-total')?.disabled)))throw new Error('INCOMPATIBLE_DRAFT');
  document.querySelectorAll('.product-card .qty-input').forEach(el=>el.value=0);
  for(const item of data.items||[]){const card=cards.find(c=>c.dataset.productId===item.productId);
   card.querySelector('.qty-total').value=item.qty;const f=card.querySelector('.qty-folder'),p=card.querySelector('.qty-paper');if(f)f.value=item.folderQty||0;if(p)p.value=item.paperQty||0;updateProductCard(card,false);}
  for(const k of ['name','phone','altPhone','governorate','address','notes'])if(data.fields[k]!==undefined)document.getElementById(k).value=data.fields[k];
  changeGovernorate();document.getElementById('district').value=data.fields.district||'';calculateTotals();saveBookingDraft();
 }
 window.addEventListener('altahdir-booking-completed',()=>{finished=true;clearTimeout(timer);button.disabled=true;if(!saving){if(token)api('submitted').catch(()=>{});token='';}try{localStorage.removeItem(key);}catch{}});
 try{const fromHash=new URLSearchParams(location.hash.slice(1)).get('karamDraft');let stored=null;try{stored=JSON.parse(localStorage.getItem(key)||'null');}catch{}
  token=/^[a-f0-9]{48}$/.test(fromHash||'')?fromHash:stored&&Date.now()-stored.at<7*86400000?stored.token:'';
  if(token){const data=await api('read');if(finished)return;revision=data.revision;
   if(fromHash){await refreshCanonicalCatalog();if(finished)return;if(edits)showConflict();else {hydrate(data.draft);note.textContent='تم استرجاع مسودتك من كرم. راجع البيانات وأكمل الحجز.';remember();}}
   else if(stored?.revision!==revision)showConflict();else remember();}
 }catch{token='';revision=0;note.textContent='تعذر استرجاع المسودة المشتركة. بياناتك المحلية محفوظة؛ يمكنك متابعة الحجز هنا.';}
 ready=true;
 if(dirty&&!conflict)timer=setTimeout(()=>save().catch(()=>{}),1800);
 button.onclick=async()=>{if(finished)return;button.disabled=true;try{clearTimeout(timer);if(saving){note.textContent='جارٍ حفظ المسودة؛ حاول بعد لحظة.';return;}await save();if(conflict||!token||finished)return;
  const message='اكمل حجزي '+token;location.href='https://wa.me/962798382004?text='+encodeURIComponent(message);
 }catch{}finally{button.disabled=false;}};
});

