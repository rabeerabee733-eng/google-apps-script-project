import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const code=html.slice(html.indexOf('    var catalogRefreshing='),html.indexOf('    function renderProducts()'));
const catalog={ok:true,canonical:true,products:{bag:{name:'حقيبة',price:10,description:'حقيبة المعلم'}}};
function fixture(fetch){const context={fetch,AbortController,setTimeout,clearTimeout,WEB_APP_URL:'https://example.test/exec',PRODUCTS:[{id:'bag',...catalog.products.bag}],document:{querySelector:()=>null},calculateTotals(){}};vm.createContext(context);vm.runInContext(code,context);return context;}
test('simultaneous price checks share one fresh request',async()=>{let calls=0;const c=fixture(async()=>{calls++;return {ok:true,json:async()=>catalog};});await Promise.all([c.refreshCanonicalCatalog(),c.refreshCanonicalCatalog()]);assert.equal(calls,1);assert.equal(c.catalogRefreshing,false);await c.refreshCanonicalCatalog();assert.equal(calls,2);});
test('transient network failure is retried once and prices remain canonical',async()=>{let calls=0;const c=fixture(async()=>{if(++calls===1)throw Error('network');return {ok:true,json:async()=>catalog};});assert.equal(await c.refreshCanonicalCatalog(),false);assert.equal(calls,2);});
test('failed checks never accept stale prices and reset the loading guard',async()=>{let calls=0;const c=fixture(async()=>{calls++;throw Error('offline');});await assert.rejects(c.refreshCanonicalCatalog());assert.equal(calls,2);assert.equal(c.catalogRefreshing,false);assert.equal(c.catalogRequest,null);});
test('incomplete canonical catalog cannot authorize booking',async()=>{const c=fixture(async()=>({ok:true,json:async()=>({...catalog,products:{}})}));await assert.rejects(c.refreshCanonicalCatalog(),/INVALID_CATALOG/);});
