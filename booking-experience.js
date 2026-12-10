// Previously issued private links may prefill the website once. The normal
// booking form saves locally and submits through its existing register.
document.addEventListener('DOMContentLoaded',async function(){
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
