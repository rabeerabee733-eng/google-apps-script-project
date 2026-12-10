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

test('transfer button saves only booking fields and opens a token message to Karam',async()=>{
 const f=await fixture();await f.button.onclick();assert.match(f.context.location.href,/wa.me\/962798382004/);assert.match(decodeURIComponent(f.context.location.href),/اكمل حجزي/);
 assert.equal(f.calls[0].draft.fields.name,'اسم محلي');assert.equal(f.calls[0].draft.items[0].productId,'grade1_bag');assert.equal('teachers' in f.calls[0].draft,false);
});
test('incoming private draft restores contact fields and phone without a new booking',async()=>{
 const f=await fixture({token:'a'.repeat(48),fetcher:async()=>({ok:true,json:async()=>({revision:3,draft:{items:[],fields:{name:'اسم محفوظ',phone:'0790000000',address:'عنوان محفوظ',district:'لواء'}}})})});
 assert.equal(f.fields.name.value,'اسم محفوظ');assert.equal(f.fields.phone.value,'0790000000');assert.equal(f.calls.length,1);assert.equal(f.calls[0].action,'read');
});
test('revision conflict preserves entered fields and prevents transfer with stale content',async()=>{
 const f=await fixture({fetcher:async b=>b.action==='create'?{ok:true,json:async()=>({token:'a'.repeat(48),revision:1})}:{ok:false,status:409,json:async()=>({error:'STALE'})}});
 await f.button.onclick();assert.equal(f.context.location.href,'');assert.equal(f.fields.name.value,'اسم محلي');assert.ok(f.nodes.some(n=>n.textContent?.includes('تغيّرت المسودة')));
});
test('successful form completion stops saving and reports completion separately',async()=>{
 const f=await fixture();await f.button.onclick();f.events['altahdir-booking-completed']();await Promise.resolve();assert.equal(f.calls.at(-1).action,'submitted');
 const count=f.calls.length;await f.button.onclick();assert.equal(f.calls.length,count);
});
test('a locally stored older revision cannot overwrite a newer WhatsApp draft',async()=>{
 const f=await fixture({stored:{token:'a'.repeat(48),revision:2,at:Date.now()},fetcher:async()=>({ok:true,json:async()=>({revision:3,draft:{items:[],fields:{name:'اسم أحدث'}}})})});
 await f.button.onclick();assert.equal(f.fields.name.value,'اسم محلي');assert.equal(f.calls.length,1);assert.equal(f.context.location.href,'');assert.ok(f.nodes.some(n=>n.textContent?.includes('تغيّرت المسودة')));
});
test('local form input while fetching a shared link is not overwritten',async()=>{
 const f=await fixture({token:'a'.repeat(48),duringRead:({fields,listeners})=>{fields.name.value='اسم مكتوب الآن';for(const fn of listeners.input)fn();},fetcher:async()=>({ok:true,json:async()=>({revision:3,draft:{items:[],fields:{name:'اسم قديم'}}})})});
 await f.button.onclick();assert.equal(f.fields.name.value,'اسم مكتوب الآن');assert.equal(f.calls.length,1);assert.equal(f.context.location.href,'');
});
test('unavailable draft products cannot disappear silently while importing fields',async()=>{
 const f=await fixture({token:'a'.repeat(48),fetcher:async()=>({ok:true,json:async()=>({revision:3,draft:{items:[{productId:'missing',qty:2}],fields:{name:'من كرم'}}})})});
 assert.equal(f.fields.name.value,'اسم محلي');assert.ok(f.nodes.some(n=>n.textContent?.includes('تعذر استرجاع')));
});
test('the last acknowledged revision is persisted for safe later visits',async()=>{
 const f=await fixture();await f.button.onclick();assert.equal(JSON.parse(f.storage.get('altahdir_shared_draft_v1')).revision,2);
});
test('completion during an in-flight draft create does not reopen or save the finished booking',async()=>{
 let release;const pending=new Promise(resolve=>release=resolve);
 const f=await fixture({fetcher:async b=>{if(b.action==='create')await pending;return {ok:true,json:async()=>b.action==='create'?{token:'a'.repeat(48),revision:1}:{ok:true}};}});
 const transfer=f.button.onclick();f.events['altahdir-booking-completed']();release();await transfer;
 assert.deepEqual(f.calls.map(x=>x.action),['create','submitted']);assert.equal(f.context.location.href,'');assert.equal(f.storage.size,0);
});
test('completion during a shared-draft read cannot hydrate the finished form',async()=>{
 const f=await fixture({token:'a'.repeat(48),duringRead:({events})=>events['altahdir-booking-completed'](),fetcher:async()=>({ok:true,json:async()=>({revision:3,draft:{items:[],fields:{name:'اسم قديم'}}})})});
 assert.equal(f.fields.name.value,'اسم محلي');assert.deepEqual(f.calls.map(x=>x.action),['read','submitted']);assert.equal(f.storage.size,0);
});

