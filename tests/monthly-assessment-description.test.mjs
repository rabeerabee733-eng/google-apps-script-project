import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const gas=fs.readFileSync(new URL('../ProductCatalog.gs',import.meta.url),'utf8');
const context=vm.createContext({});vm.runInContext(gas,context);
const products=context.catalogNewProducts_();
const begin=html.indexOf('var PRODUCTS ='),end=html.indexOf('var DISTRICTS =',begin);
const front=vm.createContext({});vm.runInContext(html.slice(begin,end),front);
const frontProducts=Array.isArray(front.PRODUCTS)?Object.fromEntries(front.PRODUCTS.map(p=>[p.id,p])):front.PRODUCTS;
test('all three monthly cards and API defaults share the approved description and unchanged price',()=>{
 for(const id of ['monthly_tests_grade1','monthly_tests_grade2','monthly_tests_grade3']){
  const p=products[id],f=frontProducts[id];
  assert.equal(p.price,3);assert.equal(f.price,3);assert.equal(f.description,p.description);
  assert.match(p.description,/60 اختبارًا في 77 صفحة لكل صف/);assert.match(p.description,/اللغة العربية، الرياضيات، العلوم، التربية الإسلامية، الدراسات الاجتماعية/);
  assert.match(p.description,/4 فترات تقويمية و3 نماذج/);
  assert.ok(html.includes('<p>'+p.description+'</p>'));
 }
 assert.doesNotMatch(html,/72\s*اختبار|٧٢\s*اختبار/u);
 for(const m of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);
});
test('legacy live copy cannot replace the corrected description; live price and availability still win',async()=>{
 const p=frontProducts.monthly_tests_grade1;
 const data={ok:true,canonical:true,products:{monthly_tests_grade1:{...p,price:3,soldOut:true,description:'72 اختبارًا'}}};
 const c=vm.createContext({PRODUCTS:[p],fetch:async()=>({ok:true,json:async()=>data}),AbortController,setTimeout,clearTimeout,document:{querySelector:()=>null},calculateTotals(){}});
 const code=html.slice(html.indexOf('    var catalogRefreshing='),html.indexOf('    function renderProducts()'));vm.runInContext(code,c);
 await c.refreshCanonicalCatalog();assert.equal(c.PRODUCTS[0].description,p.description);assert.equal(c.PRODUCTS[0].price,3);assert.equal(c.PRODUCTS[0].soldOut,true);
 data.products.monthly_tests_grade1.description='وصف معتمد جديد';await c.refreshCanonicalCatalog();assert.equal(c.PRODUCTS[0].description,'وصف معتمد جديد');
});
