/* Shared booking drafts; no Ajyal credentials or payment details leave this form. */
document.addEventListener('DOMContentLoaded',async function(){
 const endpoint='https://altahdir-ai-agent.onrender.com/booking-experience';
 const key='altahdir_shared_draft_v1';let token='',revision=0,timer,saving=false,dirty=false,ready=false,finished=false,conflict=false;
 const box=document.createElement('section');box.className='info-box';box.style.cssText='margin:16px 0;padding:16px;border:1px solid #cbd5e1;border-radius:12px';
 const title=document.createElement('strong');title.textContent='نكمل حجزك مع كرم؟';
 const note=document.createElement('p');note.setAttribute('role','status');note.textContent='يمكنك نقل اختياراتك وبيانات الحجز إلى واتساب دون إعادة كتابتها.';
 const button=document.createElement('button');button.type='button';button.textContent='استكمال الحجز مع كرم';
 const label=document.createElement('label'),consent=document.createElement('input');consent.type='checkbox';label.append(consent,document.createTextNode(' ذكّرني مرة واحدة بعد ساعة إذا لم أكمل الحجز، بعد تواصلي مع كرم على واتساب.'));
 box.append(title,note,button,document.createElement('br'),label);document.getElementById('main-screen').append(box);
 const draft=()=>({fields:Object.fromEntries(['name','altPhone','governorate','district','address','notes'].map(k=>[k,getValue(k)])),items:collectItems(),special:!!document.getElementById('ajyal-enabled')?.checked});
 async function api(action,extra={}){const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);try{const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,token,...extra}),signal:controller.signal});const data=await r.json();if(!r.ok){const e=new Error(data.error);e.status=r.status;throw e;}return data;}finally{clearTimeout(timeout);}}
 function remember(){try{localStorage.setItem(key,JSON.stringify({token,at:Date.now()}));}catch{}}
 async function save(){if(!ready||finished||conflict||saving)return;saving=true;try{do{dirty=false;
  if(!token){const data=await api('create',{draft:draft()});token=data.token;revision=data.revision;remember();}
  const data=await api('save',{draft:draft(),revision,consent:consent.checked});revision=data.revision;
 }while(dirty);note.textContent='تم حفظ مسودتك للاستكمال. الحجز لا يُسجّل إلا عند إكماله.';
 }catch(e){if(e.status===409){conflict=true;note.textContent='تغيّرت المسودة في محادثة كرم. افتح أحدث رابط منه قبل مزامنتها؛ بيانات هذه الصفحة لم تُحذف.';}else note.textContent='تعذرت مزامنة المسودة مؤقتًا؛ يمكنك إكمال الحجز هنا أو المحاولة مجددًا.';throw e;}finally{saving=false;}}
 function hydrate(data){
  document.querySelectorAll('.product-card .qty-input').forEach(el=>el.value=0);
  for(const item of data.items||[]){const card=Array.from(document.querySelectorAll('.product-card')).find(c=>c.dataset.productId===item.productId);if(!card)continue;
   card.querySelector('.qty-total').value=item.qty;const f=card.querySelector('.qty-folder'),p=card.querySelector('.qty-paper');if(f)f.value=item.folderQty||0;if(p)p.value=item.paperQty||0;updateProductCard(card,false);}
  for(const k of ['name','phone','altPhone','governorate','address','notes'])if(data.fields[k]!==undefined)document.getElementById(k).value=data.fields[k];
  changeGovernorate();document.getElementById('district').value=data.fields.district||'';calculateTotals();saveBookingDraft();
 }
 try{const fromHash=new URLSearchParams(location.hash.slice(1)).get('karamDraft'),stored=JSON.parse(localStorage.getItem(key)||'null');
  token=/^[a-f0-9]{48}$/.test(fromHash||'')?fromHash:stored&&Date.now()-stored.at<7*86400000?stored.token:'';
  if(token){const data=await api('read');revision=data.revision;
   if(fromHash){await refreshCanonicalCatalog();hydrate(data.draft);note.textContent='تم استرجاع مسودتك من كرم. راجع البيانات وأكمل الحجز.';}remember();}
 }catch{token='';revision=0;note.textContent='تعذر استرجاع المسودة المشتركة. بياناتك المحلية محفوظة؛ يمكنك متابعة الحجز هنا.';}
 ready=true;
 document.getElementById('main-screen').addEventListener('input',()=>{if(finished)return;dirty=true;clearTimeout(timer);timer=setTimeout(()=>save().catch(()=>{}),1800);});
 document.getElementById('main-screen').addEventListener('change',()=>{if(finished)return;dirty=true;clearTimeout(timer);timer=setTimeout(()=>save().catch(()=>{}),1800);});
 document.getElementById('main-screen').addEventListener('click',e=>{if(e.target.closest('.qty-button')){dirty=true;clearTimeout(timer);timer=setTimeout(()=>save().catch(()=>{}),1800);}});
 button.onclick=async()=>{button.disabled=true;try{clearTimeout(timer);if(saving){note.textContent='جارٍ حفظ المسودة؛ حاول بعد لحظة.';return;}await save();if(conflict||!token)return;
  const message='اكمل حجزي '+token;location.href='https://wa.me/962798382004?text='+encodeURIComponent(message);
 }catch{}finally{button.disabled=false;}};
 window.addEventListener('altahdir-booking-completed',()=>{finished=true;clearTimeout(timer);if(token)api('submitted').catch(()=>{});try{localStorage.removeItem(key);}catch{};token='';});
});
