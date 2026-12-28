import {test} from 'node:test';
import assert from 'node:assert/strict';
import {supplierPlan} from '../src/lib/supplierPlan.ts';
import {groupRoundOrders,paymentReleaseDigest,supplierSignature} from '../src/lib/orderRounds.ts';
const order=(id,total,discount=0,extra={})=>({id,roundId:'2026-12-r1',phone:'069111111',customerName:'Client test',totalBani:total,discountBani:discount,_updateTime:'revision-'+id,items:[{productId:id,grams:1000,lineTotalBani:total}],...extra});
const get=(plan,id)=>plan.writes.find(w=>w.path==='groupOrders/'+id).data;
test('supplier partial availability: preserve, or change discount before final release',async()=>{
 const rows=[order('a',68000,2500,{items:[{productId:'nuts',grams:1000,lineTotalBani:58000},{productId:'missing',grams:100,lineTotalBani:10000}]})];
 const group=groupRoundOrders(rows)[0];
 const preserved=supplierPlan(rows,{'a:1':'0'},{});
 assert.equal(preserved.groups[0].finalBani,55500);
 const changed=supplierPlan(rows,{'a:1':'0'},{[group.key]:'40'});
 assert.equal(changed.groups[0].finalBani,54000);
 assert.equal(get(changed,'a').discountBani,4000);
 assert.equal(get(changed,'a').totalBani,58000);
 assert.equal(changed.writes[0].expectedUpdateTime,'revision-a');
 assert.notEqual(await paymentReleaseDigest('2026-12-r1',rows), await paymentReleaseDigest('2026-12-r1',[{...rows[0],...get(changed,'a')}]));
 assert.equal(get(changed,'a').supplierConfirmedKey,supplierSignature({...rows[0],...get(changed,'a')}));
 assert.equal(rows[0].discountBani,2500);
});
test('new total below original discount requires explicit correction, never silently clips',()=>{
 const rows=[order('a',10000,5000)];const key=groupRoundOrders(rows)[0].key;
 assert.equal(supplierPlan(rows,{'a:0':'100'},{}).valid,false);
 assert.equal(supplierPlan(rows,{'a:0':'100'},{}).writes.length,0);
 const corrected=supplierPlan(rows,{'a:0':'100'},{[key]:'5'});
 assert.equal(corrected.groups[0].finalBani,500);
 assert.equal(get(corrected,'a').discountBani,500);
});
test('multiple orders same colleague: reallocate discount over remaining order',()=>{
 const rows=[order('a',10000,2500),order('b',20000)];
 const p=supplierPlan(rows,{'a:0':'0'},{});
 assert.equal(p.valid,true);assert.equal(p.removed,1);
 assert.ok(get(p,'a').archivedAt instanceof Date);
 assert.equal(get(p,'a').discountBani,0);
 assert.equal(get(p,'b').discountBani,2500);
 assert.equal(p.groups[0].finalBani,17500);
});
test('nothing available: explicitly correct reduction to zero, archive original',()=>{
 const rows=[order('a',10000,2500)], key=groupRoundOrders(rows)[0].key;
 assert.equal(supplierPlan(rows,{'a:0':'0'},{}).valid,false);
 const p=supplierPlan(rows,{'a:0':'0'},{[key]:'0'});
 assert.equal(p.valid,true);assert.equal(p.removed,1);assert.equal(p.groups[0].finalBani,0);
 assert.equal(get(p,'a').discountBani,0);
 assert.equal(rows[0].items.length,1);
});
test('cannot reduce paid, partially paid, prepared or delivered quantities',()=>{
 for (const extra of [{paid:true},{receivedBani:100},{status:'Gata de ridicare'},{status:'Predată'}]) {
  const rows=[order('a',10000,1000,extra)];
  assert.throws(()=>supplierPlan(rows,{'a:0':'500'},{}));
  const key=groupRoundOrders(rows)[0].key;
  if(extra.paid||extra.receivedBani)assert.equal(supplierPlan(rows,{},{[key]:'0'}).valid,false);
 }
});
test('invalid quantity and invalid discount fail without writes',()=>{
 const rows=[order('a',10000)],key=groupRoundOrders(rows)[0].key;
 for(const v of ['-1','1001','0.5',''])assert.throws(()=>supplierPlan(rows,{'a:0':v},{}));
 for(const v of ['-1','NaN','999','1.999'])assert.equal(supplierPlan(rows,{},{[key]:v}).writes.length,0);
});
