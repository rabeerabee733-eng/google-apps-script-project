import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto,createHash} from 'node:crypto';
import vm from 'node:vm';
import fs from 'node:fs';
const script=fs.readFileSync(new URL('../booking-experience.js',import.meta.url),'utf8');
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const visit='a'.repeat(32),ref='?karam=0798382004',hash='#visit='+visit+'&product=grade2_bag';
function fixture({query=ref,fragment=hash,qty='0',disabled=false,fail=false,catalogFail=false,duringRefresh=null,storage=new Map()}={}){
 const sent=[],calls={},input={value:qty,disabled},card={dataset:{productId:'grade2_bag'},style:{},querySelector:()=>input,append(n){this.hint=n.textContent;},scrollIntoView(){this.scrolled=true;}};
 const ctx={sessionStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},location:{search:query,hash:fragment},URLSearchParams,crypto:webcrypto,TextEncoder,
  refreshCanonicalCatalog:async()=>{duringRefresh?.(input);if(catalogFail)throw Error('offline');},updateProductCard:()=>{},calculateTotals:()=>{},saveBookingDraft:()=>{},
  document:{querySelectorAll:q=>q==='.product-card'?[card]:[input],createElement:()=>({style:{},setAttribute(){}}),addEventListener:(e,cb)=>calls[e]=cb},
  lastOrder:{requestId:'req_wa0798382004_1765000000000_x4t770ab',name:'اسم للاختبار',address:'عنوان سري',customerEditToken:'private'},
  window:{addEventListener:(e,cb)=>calls[e]=cb},fetch:async(u,o)=>{if(fail)throw Error('offline');sent.push([u,o]);return {ok:true};}};
 vm.createContext(ctx);vm.runInContext(script,ctx);
 return {calls,input,card,ctx,sent};
}
test('matching product comes into view with a reviewed single quantity and no booking data in signals',async()=>{
 const f=fixture();await f.calls.DOMContentLoaded();
 assert.ok(f.card.scrolled);assert.equal(f.input.value,'1');
 f.calls['karam-products-reviewed']();f.calls['karam-products-reviewed']();f.calls['karam-submitting']();
 await f.calls['altahdir-booking-completed']();
 const events=f.sent.map(([url,o])=>{assert.equal(url,'https://altahdir-ai-agent.onrender.com/booking-progress');assert.equal(o.credentials,'omit');assert.equal(o.referrerPolicy,'no-referrer');return JSON.parse(o.body);});
 assert.deepEqual(events.map(e=>e.event),['open','select','submit','success']);
 assert.deepEqual(events[3],{visit,event:'success',proof:createHash('sha256').update(f.ctx.lastOrder.requestId).digest('hex')});
 assert.doesNotMatch(JSON.stringify(events),/خاص|اسم|عنوان|private|req_wa/);
 assert.ok(html.includes("new Event('karam-products-reviewed')")&&html.includes("new Event('karam-submitting')"));
});
test('preserve existing quantities, respect sold out and ignore invalid or absent origin markers',async()=>{
 for(const options of [{qty:'2'},{disabled:true},{query:''},{fragment:'#visit=wrong'},{fragment:hash+'&karamDraft=invalid'}]){
  const f=fixture(options);await f.calls.DOMContentLoaded();
  if(options.qty){assert.ok(f.card.scrolled);assert.match(f.card.hint,/احتفظنا باختياراتك السابقة/);}else assert.ok(!f.card.scrolled);
  assert.equal(f.input.value,options.qty||'0');
  if('query' in options||options.fragment)assert.equal(f.sent.length,0);
 }
});
test('blocked analytics cannot interrupt website',async()=>{
 const f=fixture({fail:true});await f.calls.DOMContentLoaded();f.calls['karam-submitting']();await f.calls['altahdir-booking-completed']();assert.ok(f.card.scrolled);
});


test('catalog outage and editing during catalog refresh never overwrite quantities',async()=>{
 for(const options of [{catalogFail:true},{duringRefresh:i=>i.value='3'}]){const f=fixture(options);await f.calls.DOMContentLoaded();assert.equal(f.input.value,options.catalogFail?'0':'3');}
});

test('removing a preselected product survives refreshing its link in the same visit',async()=>{
 const storage=new Map(),first=fixture({storage});await first.calls.DOMContentLoaded();assert.equal(first.input.value,'1');
 const refreshed=fixture({storage,qty:'0'});await refreshed.calls.DOMContentLoaded();assert.equal(refreshed.input.value,'0');assert.ok(refreshed.card.scrolled);
 const different=fixture({storage,fragment:'#visit='+ 'b'.repeat(32)+'&product=grade2_bag'});await different.calls.DOMContentLoaded();assert.equal(different.input.value,'1');
});

test('blocked session storage leaves quantity manual and still highlights the requested product',async()=>{
 const f=fixture();f.ctx.sessionStorage.setItem=()=>{throw Error('blocked');};await f.calls.DOMContentLoaded();assert.equal(f.input.value,'0');assert.ok(f.card.scrolled);
});
