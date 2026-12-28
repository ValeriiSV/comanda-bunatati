import assert from 'node:assert/strict';
import {test} from 'node:test';
import {registerHooks} from 'node:module';
// Cloudflare bundles extensionless TS imports; resolve them for Node 24 tests.
registerHooks({resolve(specifier,context,next){
 try{return next(specifier,context);}catch(e){
  if(e.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(specifier+'.ts',context);
  throw e;
 }
}});
const {naturalIntent,quoteAnswer,budgetAnswer,searchAnswer,progressAnswer,countdown}=await import('../functions/api/telegram/smart.ts');
const {products}=await import('../src/lib/products.ts');
const {onRequestPost}=await import('../functions/api/telegram/webhook.ts');
const secret='test-secret-00000000000000000000000000';
test('natural language and role boundaries',()=>{
 for(const [q,cmd] of [['Cât costă 500 g caju și 1 kg migdale?','/calculeaza'],['Ce pot lua de 200 lei?','/buget'],['Când se închide runda?','/program'],['Câte kg mai lipsesc?','/prag'],['Cât am de achitat?','/deachitat'],['comenzile mele','/deachitat'],['cind vine comanda','/status'],['CMD-A1B2C3','/status'],['salut','/help']])assert.equal(naturalIntent(q,false).command,cmd,q);
 for(const [q,cmd] of [['Cine nu a achitat?','/datorii'],['Lista pentru furnizor','/furnizor'],['Rest de încasat','/finante']]){assert.equal(naturalIntent(q,true).command,cmd);assert.notEqual(naturalIntent(q,false).command,cmd);}
});
test('exact quote, amount steps, variants, units, reserve catalog, budget',()=>{
 assert.match(quoteAnswer(products,'Cât costă 500 g caju și 1 kg migdale?',false),/Total: 370 lei/);
 assert.match(quoteAnswer(products,'0,5 kg caju, 1 kg migdale',false),/Total: 370 lei/);
 assert.match(quoteAnswer(products,'250 g caju',false),/multiplu de 500 g/);
 assert.doesNotMatch(quoteAnswer(products,'500 g caju și 1 kg nimic',false),/Total:/);
 assert.match(quoteAnswer(products,'1 kg curmale',false),/Precizează varianta/);
 assert.match(quoteAnswer(products,'2 cutii curmale mazafati',false),/Total: 110 lei/);
 assert.match(quoteAnswer(products,'0,5 l ulei de masline',false),/Total: 200 lei/);
 assert.match(quoteAnswer(products,'500 g caju',true),/catalog de rezervă/i);
 assert.match(searchAnswer(products,'nuci',false),/Fistic american/);
 assert.match(budgetAnswer(products,'Ce pot lua de 200 lei?',false),/Opțiuni până la 200 lei/);
 assert.match(budgetAnswer(products,'ce pot lua de 1 lei?',false),/Nu am găsit/);
});
test('published round only, kg targets, countdown',()=>{
 const s={roundLabel:'Decembrie'};
 assert.match(progressAnswer(20000,{roundLabel:'Decembrie',totalGrams:17500},s),/Mai lipsesc: 2,5 kg/);
 assert.match(progressAnswer(20000,{roundLabel:'Noiembrie',totalGrams:20000},s),/nu a fost încă publicat/);
 assert.match(progressAnswer(20000,{roundLabel:'Decembrie',totalGrams:22000},s),/Prag atins/);
 assert.match(countdown('2026-12-27T12:00','2026-12-29T17:02'),/2 zile 5 h 2 min/);
});
test('actual webhook with simulated Telegram and Firestore; no production requests',async()=>{
 const calls=[];let outgoing=[];
 const fields=obj=>Object.fromEntries(Object.entries(obj).map(([k,v])=>[k,typeof v==='number'?{integerValue:String(v)}:typeof v==='boolean'?{booleanValue:v}:Array.isArray(v)?{arrayValue:{values:v.map(x=>({stringValue:x}))}}:{stringValue:v}]));
 const old=globalThis.fetch;
 globalThis.fetch=async(url,init)=>{
  const u=String(url);calls.push(u);
  if(u.includes('api.telegram.org')){outgoing.push(JSON.parse(init.body));return Response.json({ok:true,result:{}});}
  if(u.includes('/products?'))return Response.json({documents:[]});
  if(u.includes('/settings/orderSchedule'))return Response.json({fields:fields({roundId:'2099-12-r1',roundLabel:'Test',dates:['2099-12-29'],cutoffTime:'12:00',closed:false})});
  if(u.includes('/settings/collectiveKgGoal-'))return Response.json({fields:fields({roundId:'2099-12-r1',targetGrams:20000})});
  if(u.includes('/settings/publicStats'))return Response.json({fields:fields({roundLabel:'Test',totalGrams:17000})});
  throw Error('Unexpected request');
 };
 const env={TELEGRAM_BOT_TOKEN:'fake',TELEGRAM_WEBHOOK_SECRET:secret,TELEGRAM_ADMIN_CHAT_ID:'99'};
 const invoke=(text,id=1,token=secret,chatType='private')=>onRequestPost({env,request:new Request('https://test.invalid/api/telegram/webhook',{method:'POST',headers:{'X-Telegram-Bot-Api-Secret-Token':token},body:JSON.stringify({message:{text,from:{id},chat:{id,type:chatType}}})})});
 try{
  assert.equal((await invoke('500 g caju și 1 kg migdale')).status,200);
  assert.match(outgoing.at(-1).text,/Total: 370 lei/);
  await invoke('Câte kg mai lipsesc?');assert.match(outgoing.at(-1).text,/Mai lipsesc: 3 kg/);
  await invoke('Când se închide runda?');assert.match(outgoing.at(-1).text,/Mai rămân/);
  await invoke('Cât am de achitat?');assert.equal(outgoing.at(-1).protect_content,true);assert.equal(outgoing.at(-1).reply_markup.keyboard[0][0].request_contact,true);
  await invoke('/datorii');assert.match(outgoing.at(-1).text,/doar administratorului/);
  await invoke('/furnizor');assert.match(outgoing.at(-1).text,/doar administratorului/);
  await invoke('/start',99);assert.match(outgoing.at(-1).text,/Manager/);assert.equal(outgoing.at(-1).protect_content,true);
  await invoke('Lista pentru furnizor',99);assert.match(outgoing.at(-1).text,/nu are acces de citire/);
  const n=outgoing.length;assert.equal((await invoke('/start',1,'bad')).status,403);await invoke('/start',1,secret,'group');assert.equal(outgoing.length,n);
 }finally{globalThis.fetch=old;}
});
test('admin supplier totals and arrears, verified contact sees only own data',async()=>{
 const encode=v=>Array.isArray(v)?{arrayValue:{values:v.map(encode)}}:v&&typeof v==='object'?{mapValue:{fields:fields(v)}}:typeof v==='number'?{integerValue:String(v)}:typeof v==='boolean'?{booleanValue:v}:{stringValue:v};
 const fields=obj=>Object.fromEntries(Object.entries(obj).map(([k,v])=>[k,encode(v)]));
 const data=[
 {orderCode:'CMD-AAAAAA',customerName:'Test A',phone:'+37369123456',totalBani:20000,discountBani:1000,receivedBani:4000,status:'Confirmată',items:[{productId:'caju',productName:'Caju',grams:500,quantityUnit:'g',lineTotalBani:13000}]},
 {orderCode:'CMD-BBBBBB',customerName:'Test B',phone:'+37369999999',totalBani:13000,receivedBani:13000,status:'Predată',items:[{productId:'caju',productName:'Caju',grams:500,quantityUnit:'g',lineTotalBani:13000}]},
 {orderCode:'CMD-CCCCCC',customerName:'Canceled',phone:'+37369999999',totalBani:20000,status:'Anulată',items:[{productId:'caju',productName:'Caju',grams:500,quantityUnit:'g',lineTotalBani:13000}]}];
 const old=globalThis.fetch;const out=[];
 globalThis.fetch=async(url,init)=>{
  const u=String(url);
  if(u.includes('api.telegram.org')){out.push(JSON.parse(init.body));return Response.json({ok:true,result:{}});}
  if(u.includes('/settings/orderSchedule'))return Response.json({fields:fields({roundId:'2099-12-r1',roundLabel:'Test',closed:false})});
  if(u.includes('identitytoolkit'))return Response.json({localId:'mock-reader',idToken:'mock-token'});
  if(u.includes(':runQuery'))return Response.json(data.map(v=>({document:{fields:fields(v)}})));
  throw Error('unexpected request');
 };
 const fakeDb={prepare(){return {bind(){return this;},async run(){return {meta:{changes:1}};}};}};
 const env={TELEGRAM_BOT_TOKEN:'fake',TELEGRAM_WEBHOOK_SECRET:secret,TELEGRAM_ADMIN_CHAT_ID:'99',TELEGRAM_FIREBASE_READER_EMAIL:'mock',TELEGRAM_FIREBASE_READER_PASSWORD:'mock',TELEGRAM_FIREBASE_READER_UID:'mock-reader',TELEGRAM_DB:fakeDb};
 const invoke=(message,id)=>onRequestPost({env,request:new Request('https://test.invalid/api/telegram/webhook',{method:'POST',headers:{'X-Telegram-Bot-Api-Secret-Token':secret},body:JSON.stringify({message:{...message,from:{id},chat:{id,type:'private'}}})})});
 try{
  await invoke({text:'Lista pentru furnizor'},99);assert.match(out.at(-1).text,/Caju · 1 kg/);
  await invoke({text:'Cine nu a achitat?'},99);assert.match(out.at(-1).text,/150 lei/);assert.doesNotMatch(out.at(-1).text,/Test B|Canceled/);
  await invoke({contact:{user_id:1,phone_number:'+37369123456'}},1);
  assert.match(out.at(-1).text,/CMD-AAAAAA/);assert.match(out.at(-1).text,/150 lei/);assert.doesNotMatch(out.at(-1).text,/CMD-BBBBBB|Test B|CMD-CCCCCC/);assert.equal(out.at(-1).protect_content,true);
 }finally{globalThis.fetch=old;}
});

test('closed round does not release payment until final discounts are confirmed; notifications are private and deduplicated',async()=>{
 const {paymentReleaseDigest,supplierSignature}=await import('../src/lib/orderRounds.ts');
 const {personalPayment,noticePlan,phoneHash,sendNoticeBatch}=await import('../functions/api/telegram/colleagues.ts');
 const round='2026-12-r1';
 const rows=[
  {id:'a',roundId:round,orderCode:'CMD-111111',customerName:'Client A',phone:'+37369123456',totalBani:20000,discountBani:2000,receivedBani:1000,status:'Comandată furnizorului',items:[{productId:'caju',grams:500,quantityUnit:'g',lineTotalBani:20000}]},
  {id:'b',roundId:round,orderCode:'CMD-222222',customerName:'Client B',phone:'+37369999999',totalBani:50000,discountBani:3000,status:'Comandată furnizorului',items:[{productId:'migdale',grams:1000,quantityUnit:'g',lineTotalBani:50000}]},
  {id:'c',roundId:round,orderCode:'CMD-333333',customerName:'Client C',phone:'+37369111111',totalBani:6000,status:'Comandată furnizorului',items:[{productId:'prune',grams:500,quantityUnit:'g',lineTotalBani:6000}]}
 ].map(o=>({...o,supplierConfirmedKey:supplierSignature(o)}));
 const encode=v=>Array.isArray(v)?{arrayValue:{values:v.map(encode)}}:v&&typeof v==='object'?{mapValue:{fields:fields(v)}}:typeof v==='number'?{integerValue:String(v)}:typeof v==='boolean'?{booleanValue:v}:{stringValue:v};
 const fields=obj=>Object.fromEntries(Object.entries(obj).map(([k,v])=>[k,encode(v)]));
 let collector={paymentLink:'https://mia-qr.bnm.md/example',name:'Test'};
 const env={TELEGRAM_BOT_TOKEN:'fake',TELEGRAM_WEBHOOK_SECRET:secret,TELEGRAM_FIREBASE_READER_EMAIL:'mock',TELEGRAM_FIREBASE_READER_PASSWORD:'mock',TELEGRAM_FIREBASE_READER_UID:'mock-reader'};
 const subscribers=[{chat_id:'10',phone_hash:await phoneHash(env,rows[0].phone),verified_at:Date.now(),opted_in:1},{chat_id:'20',phone_hash:await phoneHash(env,rows[1].phone),verified_at:Date.now(),opted_in:1},{chat_id:'30',phone_hash:await phoneHash(env,'+37369222222'),verified_at:Date.now(),opted_in:1}];
 const deliveries=new Map();
 env.TELEGRAM_DB={prepare(sql){return {args:[],bind(...args){this.args=args;return this;},async all(){
  if(sql.includes('FROM subscribers'))return {results:subscribers};
  if(sql.includes('FROM deliveries'))return {results:[...deliveries.entries()].filter(([k])=>k.startsWith(this.args[0]+':')).map(([k,state])=>({chat_id:k.split(':')[1],state}))};
  throw Error('unexpected query '+sql);
 },async run(){
  if(sql.includes('INSERT OR IGNORE')){const [campaign,id,,chatId,hash]=this.args;if(chatId!==id||!subscribers.some(s=>s.chat_id===id&&s.phone_hash===hash)||deliveries.has(campaign+':'+id))return {meta:{changes:0}};deliveries.set(campaign+':'+id,'pending');}
  if(sql.includes("SET state='sent'"))deliveries.set(this.args[0]+':'+this.args[1],'sent');
  return {meta:{changes:1}};
 }}}};
 const old=globalThis.fetch, sent=[];
 globalThis.fetch=async(url,init)=>{
  const u=String(url);
  if(u.includes('api.telegram.org')){sent.push(JSON.parse(init.body));return Response.json({ok:true,result:{}});}
  if(u.includes('/settings/orderSchedule'))return Response.json({fields:fields({roundId:round,roundLabel:'Decembrie',closed:true})});
  if(u.includes('/settings/miaCollector'))return Response.json({fields:fields(collector)});
  if(u.includes('identitytoolkit'))return Response.json({localId:'mock-reader',idToken:'mock-token'});
  if(u.includes(':runQuery'))return Response.json(rows.map(v=>({document:{name:'projects/test/databases/(default)/documents/groupOrders/'+v.id,fields:fields(v)}})));
  throw Error('unexpected request');
 };
 try {
  assert.match(await personalPayment(env,rows[0].phone),/Nu achita încă/);
  assert.doesNotMatch(await personalPayment(env,rows[0].phone),/mia-qr/);
  await assert.rejects(noticePlan(env,'payment'),/Confirmă sumele finale/);
  collector={...collector,paymentReleaseRoundId:round,paymentReleaseHash:await paymentReleaseDigest(round,rows)};
  assert.match(await personalPayment(env,rows[0].phone),/Rest de achitat: 170 lei/);
  const plan=await noticePlan(env,'payment');
  assert.equal(plan.unmatched,1);assert.deepEqual(plan.ids,['10','20']);
  assert.match(plan.messages['10'],/Rest de achitat: 170 lei/);
  assert.doesNotMatch(plan.messages['10'],/470 lei|Client B/);
  assert.match(plan.messages['20'],/Rest de achitat: 470 lei/);
  assert.equal((await sendNoticeBatch(env,plan)).sent,2);
  assert.equal((await sendNoticeBatch(env,plan)).sent,2);assert.equal(sent.length,2);
  assert.equal(sent[0].protect_content,true);
  rows[0].discountBani=3000;
  assert.match(await personalPayment(env,rows[0].phone),/Nu achita încă/);
  await assert.rejects(noticePlan(env,'payment'),/Confirmă sumele finale/);
  assert.equal(sent.length,2);
 }finally{globalThis.fetch=old;}
});
