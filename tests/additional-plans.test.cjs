const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function fixture(){const props={},c=vm.createContext({PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]||null,setProperty:(k,v)=>props[k]=v})}});vm.runInContext(fs.readFileSync('ProductCatalog.gs','utf8')+'\n'+fs.readFileSync('الرمز.js','utf8'),c);return {c,props};}
test('additional plan sets retain grade and quantity, price according to the validated basket and ignore submitted prices',()=>{
 const {c,props}=fixture(),ids=[1,2,3].map(n=>'extra_plans_grade'+n);
 for(const id of ids){assert.equal(c.PRODUCTS[id].price,3);assert.equal(c.PRODUCTS[id].paperOnly,true);assert.equal(c.PRODUCTS[id].splitAllowed,false);}
 const raw=[{productId:ids[0],qty:2,price:0},{productId:ids[1],qty:1,price:99}],clean=c.sanitizeItems_(raw);assert.equal(clean.ok,true);assert.deepEqual(Array.from(clean.items,i=>[i.productId,i.qty,i.price,i.paperQty,i.folderQty]),[[ids[0],2,3,2,0],[ids[1],1,3,1,0]]);
 assert.equal(c.calculateTotals_(clean.items,'عمان',0).productsTotal,9);assert.equal(c.calculateTotals_(clean.items,'عمان',0).grandTotal,11);
 assert.match(c.itemsText_(clean.items),/للصف الأول/);assert.match(c.itemsText_(clean.items),/للصف الثاني/);
 assert(!c.bookingCatalogProducts_()[ids[0]].bundleWith.includes('english_preparation'));
 for(const id of c.bookingCatalogProducts_()[ids[0]].bundleWith){const bundled=c.sanitizeItems_([...raw,{productId:id,qty:1,paperQty:1,folderQty:0}]);assert.equal(bundled.ok,true);assert.equal(bundled.items[0].price,1);assert.equal(c.calculateTotals_(bundled.items,'عمان',0).productsTotal,c.PRODUCTS[id].price+3);assert.equal(c.sanitizeItems_(bundled.items.slice(0,2)).items[0].price,3);}
 const unrelated=c.sanitizeItems_([...raw,{productId:'active_learning',qty:1}]);assert.equal(unrelated.items[0].price,3);
 assert.equal(c.sanitizeItems_([{productId:ids[0],qty:100}]).ok,false);assert.equal(c.sanitizeItems_([...raw,raw[0]]).ok,false);
 assert.equal(c.normalizeAjyal_({enabled:false},clean.items).length,0);
 props['PRODUCT_V1_'+ids[0]]=JSON.stringify({price:2,soldOut:true,description:'تعديل مدير معتمد',aliases:[]});c.PRODUCTS=c.catalogApply_(c.PRODUCTS);assert.equal(c.PRODUCTS[ids[0]].price,2);assert.equal(c.sanitizeItems_(raw).ok,false);
});
test('booking and customer edit expose optional per-grade quantity controls with no automatic quantities',()=>{
 const html=fs.readFileSync('index.html','utf8'),{c}=fixture();
 for(const m of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);
 const products=html.match(/var PRODUCTS = (\[[\s\S]*?\n    \]);/);assert.ok(products);const defs=vm.runInNewContext(products[1]);
 for(const n of [1,2,3]){const id='extra_plans_grade'+n,p=defs.find(p=>p.id===id);assert.equal(p.price,3);assert.equal(p.name,c.PRODUCTS[id].name);const card=html.match(new RegExp('<div class="product-card" data-product-id="'+id+'"[\\s\\S]*?<details'));assert.ok(card);assert.match(card[0],/max="99" value="0"/);assert.match(card[0],/عدد النسخ الإضافية/);}
 assert.match(html,/\["extra-plans", "خطط وتحليل إضافية"\]/);
 const edit=fs.readFileSync('CustomerEdit.gs','utf8');assert.match(edit,/bookingCatalogProducts_\(parsed.items\)/);
});
test('booking quantity changes reprice every additional set on add and removal',()=>{
 const html=fs.readFileSync('index.html','utf8'),{c:backend}=fixture();
 const cards=['extra_plans_grade1','extra_plans_grade2','grade3_bag'].map(id=>{const p=backend.PRODUCTS[id],inputs={'.qty-total':{value:id==='extra_plans_grade1'?'2':id==='extra_plans_grade2'?'1':'0'},'.qty-paper':{value:'0'},'.qty-folder':{value:'0'},'.product-price':{textContent:''}};return {dataset:{productId:id,price:String(p.price),splitAllowed:String(p.splitAllowed),paperOnly:String(p.paperOnly)},querySelector:s=>inputs[s],inputs};});
 const c=vm.createContext({PRODUCTS:Object.entries(backend.PRODUCTS).map(([id,p])=>({id,...p})),document:{querySelectorAll:()=>cards,querySelector:s=>cards.find(c=>s.includes(c.dataset.productId))},getValue:()=> 'عمان',selectedAjyalCount:()=>0});
 vm.runInContext(fs.readFileSync('ProductCatalog.gs','utf8').split('\n')[1],c);
 for(const [name,end] of [['getCurrentTotals','function calculateTotals'],['collectItems','var ajyalDrafts']]){let start=html.indexOf('function '+name+'(');vm.runInContext(html.slice(start,html.indexOf(end,start+1)),c);}
 assert.equal(c.getCurrentTotals().productsTotal,9);cards[2].inputs['.qty-total'].value='1';cards[2].inputs['.qty-paper'].value='1';assert.equal(c.getCurrentTotals().productsTotal,13);assert.match(cards[0].inputs['.product-price'].textContent,/دينار واحد/);cards[2].inputs['.qty-total'].value='0';assert.equal(c.getCurrentTotals().productsTotal,9);
});
test('existing customer orders remain editable through conditional price changes and retain authoritative summaries',()=>{
 const {c,init,body,token}=require('./customer-edit.test.cjs');init(false);let v=c.customerEditLoad(token),p=body(v);p.items=[{productId:'extra_plans_grade1',qty:2,folderQty:0,paperQty:2}];v=c.customerEditSave(p);assert.equal(v.productsEditable,true);assert.equal(v.totals.productsTotal,6);assert.equal(c.customerEditLoad(token).items[0].price,3);
 p=body(v);p.items.push({productId:'prep_grade2',qty:1,folderQty:1,paperQty:0});v=c.customerEditSave(p);assert.equal(v.productsEditable,true);assert.equal(v.totals.productsTotal,9);assert.equal(c.customerEditLoad(token).items[0].price,1);p=body(v);p.items=p.items.filter(i=>i.productId==='extra_plans_grade1');v=c.customerEditSave(p);assert.equal(v.totals.productsTotal,6);assert.equal(v.items[0].price,3);
});
test('selected-product summary uses the same conditional line amounts as totals',()=>{
 const html=fs.readFileSync('index.html','utf8'),{c:backend}=fixture(),node=(tag,cl,text)=>({textContent:text,children:[],append(...n){this.children.push(...n);this.childElementCount=this.children.length;},replaceChildren(){this.children=[];this.childElementCount=0;}}),list=node(),other=node();
 let selected=[{productId:'extra_plans_grade1',qty:2},{productId:'grade2_bag',qty:1}];const c=vm.createContext({document:{getElementById:id=>id==='wizard-selected-products'?list:other,querySelectorAll:()=>[]},collectItems:()=>selected,findProductById:id=>backend.PRODUCTS[id],wizardElement:node,decorateAjyalCards(){},getValue:()=> 'عمان',wizardStep:1,productUnitPrice:backend.productUnitPrice});
 vm.runInContext(html.slice(html.indexOf('function refreshWizardSummary(){'),html.indexOf('function buildWizardReview(){')),c);c.refreshWizardSummary();assert.equal(list.children[0].children[1].textContent,'2 د.أ');selected=selected.slice(0,1);c.refreshWizardSummary();assert.equal(list.children[0].children[1].textContent,'6 د.أ');
});
