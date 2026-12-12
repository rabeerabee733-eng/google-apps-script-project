// Customer controls: no network calls, no order submission or cancellation.
var bookingDraftSavingAllowed;
function setDraftSaving(enabled){
 bookingDraftSavingAllowed=enabled;
 let stored=false,removed=true;
 const remember=()=>{try{localStorage.setItem('altahdir_draft_saving',enabled?'on':'off');stored=true;}catch{}};
 remember();
 if(enabled)saveBookingDraft();else {removed=clearBookingDraft()!==false;if(!stored)remember();}
 const checkbox=document.getElementById('draft-saving-enabled');if(checkbox)checkbox.checked=enabled;
 document.getElementById('draft-privacy-status').textContent=enabled?
  (stored?'حفظ المسودة مفعّل لمدة 7 أيام.':'تعذّر حفظ تفضيلك للزيارات القادمة؛ قد لا تُحفظ المسودة.'):
  (stored&&removed?'مُسحت المسودة المحفوظة وأُوقف حفظها على هذا الجهاز. البيانات الظاهرة تبقى في الصفحة حتى إغلاقها.':removed?'مُسحت المسودة وأُوقف حفظها في هذه الصفحة. تعذّر حفظ التفضيل للزيارات القادمة.':'أُوقف حفظ المسودة في هذه الصفحة، لكن المتصفح منع مسح البيانات القديمة. امسحي بيانات هذا الموقع من إعدادات المتصفح.');
}
function chooseAllPreparation(card,kind){
 const quantity=Number(card.querySelector('.qty-total').value)||0;
 if(!Number.isInteger(quantity)||quantity<1||quantity>99)return;
 for(const key of ['folder','paper']){const input=card.querySelector('.qty-'+key);input.value=key===kind?String(quantity):'0';clearFieldError(input);}
 updateProductCard(card,false);calculateTotals();saveBookingDraft();
}
document.addEventListener('DOMContentLoaded',()=>{
 const checkbox=document.getElementById('draft-saving-enabled'),clear=document.getElementById('clear-local-draft');
 try{checkbox.checked=localStorage.getItem('altahdir_draft_saving')!=='off';}catch{checkbox.checked=false;}
 bookingDraftSavingAllowed=checkbox.checked;
 checkbox.addEventListener('change',()=>setDraftSaving(checkbox.checked));
 clear.addEventListener('click',()=>setDraftSaving(false));
 for(const card of document.querySelectorAll('.product-card')){
  if(card.dataset.splitAllowed!=='true')continue;
  const row=card.querySelector('.product-split-row');
  const group=document.createElement('div');group.setAttribute('role','group');group.setAttribute('aria-label','اختيار طريقة تجهيز جميع النسخ');group.style.cssText='grid-column:1/-1;display:flex;gap:8px;flex-wrap:wrap';
  for(const [kind,title]of [['folder','كل النسخ مجلدة'],['paper','كل النسخ غير مجلدة']]){const button=document.createElement('button');button.type='button';button.className='wizard-prev';button.textContent=title;button.addEventListener('click',()=>chooseAllPreparation(card,kind));group.append(button);}
  row.prepend(group);
 }
});
