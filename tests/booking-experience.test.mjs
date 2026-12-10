import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../booking-experience.js',import.meta.url),'utf8');
async function fixture({token='',fetcher,stored=null,duringRead=null,refresh=async()=>{}}={}){
 const nodes=[],fields={},events={},listeners={},calls=[];
 const element=tag=>{const n={tag,children:[],style:{},checked:false,value:'',append(...v){this.children.push(...v);},setAttribute(){},addEventListener(e,f){(listeners[e]||=[]).push(f);}};nodes.push(n);return n;};
 for(const id of ['main-screen','name','phone','altPhone','governorate','district','address','notes','ajyal-enabled'])fields[id]=element('input');
 fields.name.value='اسم محلي';const storage=new Map(stored?[['altahdir_shared_draft_v1',JSON.stringify(stored)]]:[]);let callback;
 const context={console,URLSearchParams,AbortController,Date,JSON,Object,Array,Error,encodeURIComponent,setTimeout,clearTimeout,
  location:{hash:token?'#karamDraft='+token:'',href:''},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
  document:{addEventListener:(e,f)=>callback=f,createElement:element,createTextNode:t=>t,getElementById:k=>fields[k],querySelectorAll:()=>[]},
  window:{addEventListener:(e,f)=>events[e]=f},getValue:k=>fields[k]?.value||'',collectItems:()=>[{productId:'grade1_bag',qty:1}],changeGovernorate(){},calculateTotals(){},saveBookingDraft(){},refreshCanonicalCatalog:refresh,
  fetch:async(u,o)=>{const body=JSON.parse(o.body);calls.push(body);if(body.action==='read')duringRead?.({fields,listeners,events});return fetcher?fetcher(body):{ok:true,json:async()=>body.action==='create'?{token:'a'.repeat(48),revision:1}:{revision:2}};}
 };
 vm.createContext(context);vm.runInContext(source,context);await callback();return {context,fields,nodes,events,listeners,calls,storage,button:nodes.find(n=>n.tag==='button')};
}

test('ordinary and returning visits keep the form local, with no transfer or reminder',async()=>{
 for(const stored of [null,{token:'a'.repeat(48),revision:2,at:Date.now()}]){
  const f=await fixture({stored});
  assert.equal(f.button,undefined);
  assert.equal(f.fields['main-screen'].children.length,0);
  assert.equal(f.fields.name.value,'اسم محلي');
  assert.equal(f.context.location.href,'');
  assert.deepEqual(f.calls,[]);
  assert.equal(f.listeners.input,undefined);
 }
 const index=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.match(index,/booking-experience[.]js[?]v=20261210-site-only/);
 assert.match(index,/initializeDraftSaving[(][)]/);
 assert.doesNotMatch(index+source,/استكمال الحجز مع كرم|[أا]كمل حجزي|نكمل حجزك مع كرم/);
 assert.doesNotMatch(source,/wa[.]me|location[.]href|altahdir_shared_draft|ذكّرني/);
});
test('an old private link can only prefill the site and mark web completion once',async()=>{
 const f=await fixture({token:'a'.repeat(48),fetcher:async()=>({ok:true,json:async()=>({revision:3,draft:{items:[],fields:{name:'اسم محفوظ',phone:'0790000000',address:'عنوان محفوظ',district:'لواء'}}})})});
 assert.equal(f.fields.name.value,'اسم محفوظ');
 assert.equal(f.fields.phone.value,'0790000000');
 assert.equal(f.button,undefined);
 assert.deepEqual(f.calls.map(x=>x.action),['read']);
 for(const fn of f.listeners.input)fn();
 f.events['altahdir-booking-completed']();
 f.events['altahdir-booking-completed']();
 assert.deepEqual(f.calls.map(x=>x.action),['read','submitted']);
 assert.ok(f.calls.every(x=>Object.keys(x).length===2&&!x.draft));
 assert.equal(f.context.location.href,'');
});
test('unknown or incomplete tokens do not cause requests',async()=>{
 const f=await fixture({token:'bad'});
 assert.deepEqual(f.calls,[]);
});
test('local form input while fetching a shared link is not overwritten',async()=>{
 const f=await fixture({token:'a'.repeat(48),duringRead:({fields,listeners})=>{fields.name.value='اسم مكتوب الآن';for(const fn of listeners.input)fn();},fetcher:async()=>({ok:true,json:async()=>({revision:3,draft:{items:[],fields:{name:'اسم قديم'}}})})});
 assert.equal(f.button,undefined);assert.equal(f.fields.name.value,'اسم مكتوب الآن');assert.equal(f.calls.length,1);assert.equal(f.context.location.href,'');
});
test('unavailable draft products cannot disappear silently while importing fields',async()=>{
 const f=await fixture({token:'a'.repeat(48),fetcher:async()=>({ok:true,json:async()=>({revision:3,draft:{items:[{productId:'missing',qty:2}],fields:{name:'من كرم'}}})})});
 assert.equal(f.fields.name.value,'اسم محلي');assert.ok(f.nodes.some(n=>n.textContent?.includes('تعذر استرجاع')));
});
test('completion during a shared-draft read cannot hydrate the finished form',async()=>{
 const f=await fixture({token:'a'.repeat(48),duringRead:({events})=>events['altahdir-booking-completed'](),fetcher:async()=>({ok:true,json:async()=>({revision:3,draft:{items:[],fields:{name:'اسم قديم'}}})})});
 assert.equal(f.fields.name.value,'اسم محلي');assert.deepEqual(f.calls.map(x=>x.action),['read','submitted']);assert.equal(f.storage.size,0);
});

