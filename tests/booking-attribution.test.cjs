const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const match=html.match(/function bookingAttributionFields\(\) \{[\s\S]*?\n    \}\n/);
function fields(url){
 const location=new URL(url);
 return JSON.parse(JSON.stringify(vm.runInNewContext(match[0]+'\nbookingAttributionFields()', {URLSearchParams,window:{location}})));
}
test('website form only includes an opaque existing visit for a Karam link',()=>{
 assert.deepEqual(fields('https://example.org/?karam=0798382004#visit='+'a'.repeat(32)+'&product=foo'),{attributionVisit:'a'.repeat(32)});
 assert.deepEqual(fields('https://example.org/?karam=0798382004#visit=invalid'),{});
});
test('website form recognizes an explicit Meta paid ad parameter without treating fbclid as ad ID',()=>{
 assert.deepEqual(fields('https://example.org/?utm_source=meta&utm_medium=paid&ad_id=120123456789012345&fbclid=private'),{attributionWebsiteSource:'meta',attributionWebsiteAdId:'120123456789012345'});
 assert.deepEqual(fields('https://example.org/?fbclid=private'),{attributionMetaClick:true});
 assert.deepEqual(fields('https://example.org/?utm_source=meta&utm_medium=organic&ad_id=120123456'),{});
});
test('regular visitors and invalid tracking fields retain an unchanged order payload',()=>{
 assert.deepEqual(fields('https://example.org/'),{});
 assert.deepEqual(fields('https://example.org/?utm_source=meta&utm_medium=paid&ad_id=%7B%7Bad.id%7D%7D'),{});
 assert.match(html,/function collectOrderData\(\) \{\s*return \{\s*\.\.\.bookingAttributionFields\(\),\s*customerEditToken:/);
});
test('all inline scripts still compile',()=>{
 for(const m of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi))if(m[1].trim())new vm.Script(m[1]);
});
