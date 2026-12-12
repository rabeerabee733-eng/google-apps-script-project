import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import fs from 'node:fs';
const source=fs.readFileSync(new URL('../booking-usability.js',import.meta.url),'utf8'),html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
test('clearing a draft disables autosave before pagehide and keeps submitted orders untouched',()=>{
 const storage=new Map([['altahdir_booking_draft_v1','private draft']]),nodes={'draft-saving-enabled':{checked:true},'draft-privacy-status':{}},ctx={localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},document:{addEventListener(){},getElementById:id=>nodes[id]},clearBookingDraft(){storage.delete('altahdir_booking_draft_v1');},saveBookingDraft(){throw Error('must not save');}};
 vm.createContext(ctx);vm.runInContext(source,ctx);ctx.setDraftSaving(false);
 assert.equal(storage.has('altahdir_booking_draft_v1'),false);assert.equal(storage.get('altahdir_draft_saving'),'off');assert.equal(nodes['draft-saving-enabled'].checked,false);
 const start=html.indexOf('function saveBookingDraft()'),end=html.indexOf('function clearBookingDraft()',start);vm.runInContext(html.slice(start,end),ctx);
 nodes['success-screen']={classList:{contains:()=>false}};ctx.saveBookingDraft();assert.equal(storage.has('altahdir_booking_draft_v1'),false);
 assert.doesNotMatch(source,/fetch\(|register|cancelOrder/);
});
test('one preparation choice sets the complete quantity and invalid quantities cannot be applied',()=>{
 const fields={'.qty-total':{value:'3'},'.qty-folder':{value:'1'},'.qty-paper':{value:'2'}},card={querySelector:k=>fields[k]};let saves=0;
 const ctx={document:{addEventListener(){}},clearFieldError(){},updateProductCard(){},calculateTotals(){},saveBookingDraft(){saves++;}};vm.createContext(ctx);vm.runInContext(source,ctx);
 ctx.chooseAllPreparation(card,'folder');assert.equal(fields['.qty-folder'].value,'3');assert.equal(fields['.qty-paper'].value,'0');
 ctx.chooseAllPreparation(card,'paper');assert.equal(fields['.qty-folder'].value,'0');assert.equal(fields['.qty-paper'].value,'3');
 fields['.qty-total'].value='0';ctx.chooseAllPreparation(card,'folder');assert.equal(saves,2);
});
