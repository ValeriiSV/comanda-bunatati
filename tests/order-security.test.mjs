import assert from 'node:assert/strict';
import {test} from 'node:test';
import {registerHooks} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
registerHooks({resolve(specifier,context,next){try{return next(specifier,context);}catch(e){if(e.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(specifier+'.ts',context);throw e;}}});
const {parseInput,validatedRound,canonicalItems,onRequestPost,onRequestGet}=await import('../functions/api/orders/create.ts');
const {products}=await import('../src/lib/products.ts');
const {naturalIntent}=await import('../functions/api/telegram/smart.ts');
const secret='mock-secret-not-a-production-credential-0000';
const base={requestId:'db998ab7-eab3-48bc-9eb8-e5aa91de1040',customerName:'Test Synthetic',phone:'+37369111111',expectedTotalBani:13000,roundId:'2099-12-r1',items:[{productId:'caju',grams:500}]};
const schedule={roundId:'2099-12-r1',dates:['2099-12-29'],cutoffTime:'12:00',closed:false,roundLabel:'Test'};
test('allowlist, contact format, quantities and duplicate product validation',()=>{
 assert.equal(parseInput(base).customerName,'Test Synthetic');
 for(const v of [{...base,status:'Predată'},{...base,totalBani:1},{...base,phone:'invalid'},{...base,expectedTotalBani:-1},{...base,items:[{productId:'caju',grams:-500}]},{...base,items:[{productId:'caju',grams:0}]},{...base,items:[{productId:'caju',grams:500.1}]},{...base,items:[...base.items,...base.items]},{...base,items:[{...base.items[0],lineTotalBani:1}]}])assert.throws(()=>parseInput(v));
});
test('catalog: trusted names & prices, steps, limits, unknown IDs; packages use per-unit price',()=>{
 const result=canonicalItems(parseInput(base),products);assert.equal(result.totalBani,13000);assert.equal(result.items[0].productName,'Caju');
 for(const v of [{...base,expectedTotalBani:1},{...base,items:[{productId:'caju',grams:250}]},{...base,items:[{productId:'unknown',grams:500}]},{...base,items:[{productId:'caju',grams:100000}]}])assert.throws(()=>canonicalItems(parseInput(v),products));
 assert.throws(()=>canonicalItems(parseInput(base),products.map(p=>p.id==='caju'?{...p,stockLimit:100}:p)));
 assert.equal(canonicalItems(parseInput({...base,expectedTotalBani:11000,items:[{productId:'curmale-mazafati',grams:2}]}),products).totalBani,11000);
});
test('server Chișinău cutoff, no change to administrator-controlled no-deadline round',()=>{
 const req=parseInput(base);
 assert.equal(validatedRound(req,schedule,new Date('2099-12-29T09:59:00Z')).roundId,'2099-12-r1');
 assert.throws(()=>validatedRound(req,schedule,new Date('2099-12-29T10:00:00Z')));
 assert.throws(()=>validatedRound(req,{...schedule,closed:true},new Date('2099-12-28T10:00:00Z')));
 assert.throws(()=>validatedRound(req,{...schedule,roundId:'2099-12-r2'},new Date('2099-12-28T10:00:00Z')));
 assert.equal(validatedRound(req,{...schedule,dates:[],cutoffTime:''},new Date()).roundSequence,1);
});
test('legacy and new cryptographically strong status codes recognized by Telegram',()=>{
 assert.equal(naturalIntent('CMD-A1B2C3',false).command,'/status');
 assert.equal(naturalIntent('CMD-0123456789ABCDEF0123456789ABCDEF',false).command,'/status');
});
function fixture(){
 const raw=new DatabaseSync(':memory:');
 const db={prepare(sql){let bind=[];return {bind(...args){bind=args;return this;},async run(){const result=raw.prepare(sql).run(...bind);return {meta:{changes:result.changes}};},async first(){return raw.prepare(sql).get(...bind)||null;}};}};
 const env={TELEGRAM_DB:db,TELEGRAM_FIREBASE_READER_EMAIL:'dummy@example.invalid',TELEGRAM_FIREBASE_READER_PASSWORD:'mock',TELEGRAM_FIREBASE_READER_UID:'reader',TELEGRAM_WEBHOOK_SECRET:secret};
 const encode=v=>Array.isArray(v)?{arrayValue:{values:v.map(encode)}}:typeof v==='number'?{integerValue:String(v)}:typeof v==='boolean'?{booleanValue:v}:{stringValue:v};
 const fields=obj=>Object.fromEntries(Object.entries(obj).map(([k,v])=>[k,encode(v)]));
 let writes=[],failure=0;
 const old=globalThis.fetch;
 globalThis.fetch=async(url,init)=>{
  const u=String(url);
  if(u.includes('/settings/orderSchedule'))return Response.json({fields:fields(schedule)});
  if(u.includes('/products?'))return Response.json({documents:[]});
  if(u.includes('identitytoolkit'))return Response.json({localId:'reader',idToken:'test-token'});
  if(u.includes('/groupOrders?')){writes.push(JSON.parse(init.body));assert.equal(init.headers.Authorization,'Bearer test-token');if(failure===1){failure=0;throw Error('ambiguous network');}if(failure===2){failure=0;return Response.json({error:{status:'ALREADY_EXISTS'}},{status:409});}return Response.json({ok:true});}
  throw Error('Unexpected outbound request');
 };
 const post=(v=base,origin='https://comanda-bunatati.pages.dev')=>onRequestPost({env,request:new Request('https://comanda-bunatati.pages.dev/api/orders/create',{method:'POST',headers:{'Content-Type':'application/json',Origin:origin,'CF-Connecting-IP':'192.0.2.10'},body:JSON.stringify(v)})});
 return {post,writes,env,setFailure:n=>failure=n,dispose(){globalThis.fetch=old;raw.close();}};
}
test('real ingress handler with SQLite and fake Firebase: canonical server records, duplicates, rate limits; no production calls',async()=>{
 const f=fixture(); try{
  assert.equal(onRequestGet({env:f.env}).status,200);assert.equal(onRequestGet({env:{}}).status,503);
  assert.equal((await f.post(base,'https://evil.invalid')).status,403);
  assert.equal((await f.post({...base,expectedTotalBani:1})).status,409);assert.equal(f.writes.length,0);
  const result=await f.post();assert.equal(result.status,201);const receipt=await result.json();assert.match(receipt.orderCode,/^CMD-[A-F0-9]{32}$/);
  const doc=f.writes[0].fields;assert.equal(doc.totalBani.integerValue,'13000');assert.equal(doc.status.stringValue,'Trimisă');assert.equal(doc.paid.booleanValue,false);assert.equal(doc.roundId.stringValue,schedule.roundId);
  const duplicate=await f.post();assert.equal(duplicate.status,200);assert.deepEqual(await duplicate.json(),receipt);assert.equal(f.writes.length,1);
  assert.equal((await f.post({...base,customerName:'Modified request'})).status,409);assert.equal(f.writes.length,1);
  for(let n=0;n<8;n++){let r=await f.post({...base,requestId:crypto.randomUUID()});assert.equal(r.status,201);}
  const rate=await f.post({...base,requestId:crypto.randomUUID()});assert.equal(rate.status,429);assert.equal(f.writes.length,9);
 }finally{f.dispose();}
});
test('ambiguous network retry reuses server code without creating a second record',async()=>{
 const f=fixture();try{
  f.setFailure(1);assert.equal((await f.post()).status,503);
  f.setFailure(2);const retry=await f.post();assert.equal(retry.status,201);
  assert.equal(f.writes.length,2);assert.equal(f.writes[0].fields.orderCode.stringValue,f.writes[1].fields.orderCode.stringValue);
  assert.equal((await f.post()).status,200);assert.equal(f.writes.length,2);
 }finally{f.dispose();}
});
test('status endpoint requests only the exact code field and rejects malformed codes',async()=>{
 const {onRequestGet}=await import('../functions/api/orders/status.ts');
 const f=fixture();const mock=globalThis.fetch;
 let requests=[];
 globalThis.fetch=async(url,init)=>{
  const u=String(url);if(u.includes('/settings/publicStatuses?')){
   const mask=new URL(u).searchParams.getAll('mask.fieldPaths');requests.push(mask);
   assert.deepEqual(mask,['statuses.`CMD-ABC123`','statuses.`cmd-abc123`']);
   assert.equal(init.headers.Authorization,'Bearer test-token');
   return Response.json({fields:{statuses:{mapValue:{fields:{'CMD-ABC123':{stringValue:'Predată'}}}}}});
  }
  return mock(url,init);
 };
 try{
  const call=code=>onRequestGet({env:f.env,request:new Request('https://comanda-bunatati.pages.dev/api/orders/status?code='+encodeURIComponent(code),{headers:{'CF-Connecting-IP':'192.0.2.1'}})});
  assert.equal((await call('CMD-abc;DROP')).status,400);assert.equal(requests.length,0);
  const out=await call('CMD-ABC123');assert.equal(out.status,200);assert.deepEqual(await out.json(),{status:'Predată'});assert.equal(requests.length,1);
 }finally{f.dispose();}
});
