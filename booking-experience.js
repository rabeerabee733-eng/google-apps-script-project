// No personal data, draft values, prices, or order numbers are sent here.
// A missing event never blocks the form or directs the visitor to WhatsApp.
async function startSiteJourney(){
 const params=new URLSearchParams(location.hash.slice(1)),visit=params.get('visit');
 if(!/^[a-f0-9]{32}$/.test(visit||'')||params.has('karamDraft')||
  new URLSearchParams(location.search).get('karam')!=='0798382004')return;
 const seen=new Set();
 function note(event,proof){
  if(seen.has(event))return;
  seen.add(event);
  try{fetch('https://altahdir-ai-agent.onrender.com/booking-progress',{
   method:'POST',credentials:'omit',referrerPolicy:'no-referrer',keepalive:true,
   headers:{'Content-Type':'text/plain'},body:JSON.stringify({visit,event,proof})
  }).then(r=>{if(!r.ok)seen.delete(event);}).catch(()=>seen.delete(event));}catch{seen.delete(event);}
 }
 note('open');
 window.addEventListener('karam-products-reviewed',()=>note('select'));
 window.addEventListener('karam-submitting',()=>note('submit'));
 window.addEventListener('altahdir-booking-completed',async()=>{
  try{
   const id=lastOrder?.requestId;
   if(!/^req_wa0798382004_(?:\d+_[a-z0-9]+|[a-f0-9]{48})$/.test(id))return;
   const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(id));
   note('success',Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join(''));
  }catch{}
 },{once:true});
 const product=params.get('product');
 if(!/^[a-z0-9_]{3,50}$/.test(product||''))return;
 const card=Array.from(document.querySelectorAll('.product-card')).find(el=>el.dataset.productId===product);
 if(!card)return;
 let edited=false;
 const markEdited=()=>{edited=true;};
 document.addEventListener('input',markEdited,{once:true});
 document.addEventListener('change',markEdited,{once:true});
 document.addEventListener('click',e=>{if(e.target.closest?.('.qty-button'))markEdited();});
 let fresh=false;
 try{await refreshCanonicalCatalog();fresh=true;}catch{}
 const existing=Array.from(document.querySelectorAll('.qty-total')).some(e=>Number(e.value)>0);
 const input=card.querySelector('.qty-total');
 if(!input||input.disabled)return;
 const selectionKey='altahdir_product_visit_v1',selectionId=visit+':'+product;
 let selected=false;
 if(fresh&&!existing&&!edited){
  try{
   const previous=JSON.parse(sessionStorage.getItem(selectionKey)||'[]');
   if(Array.isArray(previous)&&!previous.includes(selectionId)){
    // Record first; unavailable storage leaves selection manual and repeat-safe.
    sessionStorage.setItem(selectionKey,JSON.stringify([...new Set([...previous,selectionId])].slice(-50)));
    input.value='1';updateProductCard(card,false);calculateTotals();saveBookingDraft();selected=true;
   }
  }catch{}
 }
 card.style.outline='3px solid #15803d';
 const hint=document.createElement('p');
 hint.setAttribute('role','status');
 hint.textContent=selected?'اخترنا نسخة واحدة من المنتج اللي سألت عنه. راجع الكمية وحدّد طريقة التجهيز ثم أكمل الحجز.':existing||edited?'هذا المنتج اللي سألت عنه. احتفظنا باختياراتك السابقة، راجع الكميات قبل التأكيد.':'هذا المنتج اللي سألت عنه. اختَر الكمية وطريقة التجهيز لإكمال الحجز.';
 hint.style.cssText='grid-column:1/-1;padding:10px;color:#14532d;background:#ecfdf5;border-radius:8px;font-weight:700';
 card.append(hint);
 card.scrollIntoView({block:'center'});
}
// Previously issued private links may prefill the website once. The normal
// booking form saves locally and submits through its existing register.
document.addEventListener('DOMContentLoaded',async function(){
 try{await startSiteJourney();}catch{}
 const token=new URLSearchParams(location.hash.slice(1)).get('karamDraft');
 if(!/^[a-f0-9]{48}$/.test(token||''))return;
 const main=document.getElementById('main-screen');
 const note=document.createElement('p');
 note.className='info-box';
 note.setAttribute('role','status');
 main.append(note);
 let edited=false,finished=false;
 const markEdited=()=>{edited=true;};
 main.addEventListener('input',markEdited);
 main.addEventListener('change',markEdited);
 main.addEventListener('click',e=>{if(e.target.closest('.qty-button'))markEdited();});
 async function api(action){
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);
  try{
   const res=await fetch('https://altahdir-ai-agent.onrender.com/booking-experience',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,token}),signal:controller.signal
   });
   if(!res.ok)throw new Error('DRAFT_UNAVAILABLE');
   return await res.json();
  }finally{clearTimeout(timeout);}
 }
 function hydrate(data){
  const cards=Array.from(document.querySelectorAll('.product-card'));
  if(data.special||(data.items||[]).some(item=>!cards.some(c=>c.dataset.productId===item.productId&&!c.querySelector('.qty-total')?.disabled)))throw new Error('INCOMPATIBLE_DRAFT');
  document.querySelectorAll('.product-card .qty-input').forEach(el=>el.value=0);
  for(const item of data.items||[]){
   const card=cards.find(c=>c.dataset.productId===item.productId);
   card.querySelector('.qty-total').value=item.qty;
   const f=card.querySelector('.qty-folder'),p=card.querySelector('.qty-paper');
   if(f)f.value=item.folderQty||0;
   if(p)p.value=item.paperQty||0;
   updateProductCard(card,false);
  }
  for(const k of ['name','phone','altPhone','governorate','address','notes'])if(data.fields[k]!==undefined)document.getElementById(k).value=data.fields[k];
  changeGovernorate();
  document.getElementById('district').value=data.fields.district||'';
  calculateTotals();
  saveBookingDraft();
 }
 window.addEventListener('altahdir-booking-completed',()=>{
  if(finished)return;
  finished=true;
  api('submitted').catch(()=>{});
 });
 try{
  const data=await api('read');
  if(finished)return;
  await refreshCanonicalCatalog();
  if(finished)return;
  if(edited){note.textContent='احتفظنا بالتعديلات التي أدخلتها الآن. راجع بياناتك وأكمل الحجز هنا.';return;}
  hydrate(data.draft);
  note.textContent='تم استرجاع اختياراتك. راجع البيانات وأكمل الحجز على الموقع.';
 }catch{
  if(!finished)note.textContent='تعذر استرجاع المسودة. راجع بياناتك وأكمل الحجز على الموقع.';
 }
});

