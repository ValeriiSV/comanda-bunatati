import {type Env, telegram} from './_shared';
import {privateOrders,setting,clean,lei} from './data';
import {normalizedOrderPhone} from '../../../src/lib/orderRounds';

const validity = 90*86400000;
type Subscriber={chat_id:string;phone_hash:string;verified_at:number;opted_in:number};
const db=(env:Env)=>{if(!env.TELEGRAM_DB)throw Error('Modulul Telegram nu este configurat.');return env.TELEGRAM_DB;};
const hex=(b:ArrayBuffer)=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
async function hash(s:string){return hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));}
export async function phoneHash(env:Env,phone:string){
 const normalized=normalizedOrderPhone(phone);
 if(!normalized||!env.TELEGRAM_WEBHOOK_SECRET)throw Error('Număr nevalid.');
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.TELEGRAM_WEBHOOK_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return hex(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode('bunatati:phone:v1:'+normalized)));
}
export function validMia(value:unknown){
 if(typeof value!=='string')return '';
 try{const u=new URL(value.trim());return u.protocol==='https:'&&u.hostname==='mia-qr.bnm.md'&&!u.username&&!u.password&&!u.port&&u.pathname.length>1?u.href:'';}catch{return '';}
}
export async function verifyContact(env:Env,id:number,phone:string){
 const h=await phoneHash(env,phone);
 await db(env).prepare('INSERT INTO subscribers(chat_id,phone_hash,verified_at,opted_in) VALUES(?,?,?,0) ON CONFLICT(chat_id) DO UPDATE SET phone_hash=excluded.phone_hash, verified_at=excluded.verified_at, opted_in=CASE WHEN subscribers.phone_hash=excluded.phone_hash THEN subscribers.opted_in ELSE 0 END').bind(String(id),h,Date.now()).run();
}
export async function subscribe(env:Env,id:number){
 const r=await db(env).prepare('UPDATE subscribers SET opted_in=1 WHERE chat_id=? AND verified_at>=?').bind(String(id),Date.now()-validity).run();
 return r.meta.changes>0;
}
export async function unsubscribe(env:Env,id:number){
 await db(env).prepare('DELETE FROM subscribers WHERE chat_id=?').bind(String(id)).run();
}
const validOrders=(orders:Awaited<ReturnType<typeof privateOrders>>['orders'])=>orders.filter(o=>!['Anulată','Respinsă'].includes(o.status));
export async function personalPayment(env:Env,phone:string){
 const snapshot=await privateOrders(env);
 if(snapshot.limited)throw Error('Runda prea mare.');
 const orders=validOrders(snapshot.orders);
 const own=orders.filter(o=>o.phone===normalizedOrderPhone(phone));
 if(!own.length)return 'Nu există comenzi asociate numărului tău în runda activă. Verifică numărul introdus la comandă. Pentru notificări, apasă 🔔 Activează notificările.';
 const total=own.reduce((a,x)=>a+x.gross,0),discount=own.reduce((a,x)=>a+x.discount,0),paid=own.reduce((a,x)=>a+x.received,0);
 const rest=Math.max(0,total-discount-paid);
 const ready=snapshot.closed&&orders.every(o=>o.supplierConfirmed);
 const lines=['💳 Comenzile tale · '+snapshot.label,'Comenzi: '+own.length,'Total: '+lei(total),'Reducere: '+lei(discount),'Total net: '+lei(total-discount),'Achitat: '+lei(paid), (ready?'Rest de achitat: ':'Rest estimativ: ')+lei(rest)];
 lines.push('','📦 Starea comenzilor tale:',...own.slice(0,12).map(o=>'• '+o.code+' · '+o.status));
 if(own.length>12)lines.push('Mai sunt '+(own.length-12)+' comenzi.');
 if(!ready)lines.push('⏳ Așteaptă confirmarea listei de către Valera. Nu achita încă.');
 else if(rest===0)lines.push('✅ Nu mai ai nimic de achitat.');
 else {
  let collector:Record<string,unknown>|null=null;
  try{collector=await snapshot.readCollector();}catch{}
  const link=validMia(collector?.paymentLink);
  if(link)lines.push('Achită prin MIA: '+link,'Verifică destinatarul'+(clean(collector?.name||collector?.recipientName)?': '+clean(collector?.name||collector?.recipientName):'')+' și introdu exact restul afișat.');
  else lines.push('Linkul MIA nu este configurat. Cere-l lui Valera.');
 }
 return lines.join('\n');
}
const nowLocal=()=>{const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Chisinau',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date());const v=Object.fromEntries(parts.map(p=>[p.type,p.value]));return v.year+'-'+v.month+'-'+v.day+'T'+v.hour+':'+v.minute;};
export type NoticeKind='open'|'arrived';
export async function noticePlan(env:Env,kind:NoticeKind){
 const doc=await setting('orderSchedule');
 if(typeof doc.roundId!=='string'||!doc.roundId)throw Error('Configurează runda activă în Program.');
 const label=clean(doc.roundLabel)||clean(doc.roundId);
 let text:string;
 await db(env).prepare('DELETE FROM subscribers WHERE verified_at<?').bind(Date.now()-validity).run();
 let members=(await db(env).prepare('SELECT chat_id,phone_hash,verified_at,opted_in FROM subscribers WHERE opted_in=1 AND verified_at>=? ORDER BY chat_id LIMIT 501').bind(Date.now()-validity).all<Subscriber>()).results;
 if(members.length>500)throw Error('Prea mulți destinatari pentru această operațiune.');
 if(kind==='open'){
  const dates=(Array.isArray(doc.dates)?doc.dates:[]).filter((v):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)).sort();
  const time=typeof doc.cutoffTime==='string'&&/^\d{2}:\d{2}$/.test(doc.cutoffTime)?doc.cutoffTime:'';
  if(doc.closed===true||!dates.length||!time||nowLocal()>=dates[0]+'T'+time)throw Error('Runda nu este deschisă sau termenul de comandă a expirat. Verifică Program.');
  text=['🥜 Bunătăți cu Valera','Runda este deschisă: '+label,'Poți comanda până la '+dates[0].split('-').reverse().join('.')+', ora '+time+' (Chișinău).','Prețurile sunt disponibile în bot la 🛒 Catalog.'].join('\n');
 }else{
  const s=await privateOrders(env);
  if(s.limited||s.roundId!==doc.roundId)throw Error('Runda s-a modificat sau este prea mare.');
  const phones=[...new Set(validOrders(s.orders).map(o=>o.phone).filter(Boolean))];
  const hashes=new Set(await Promise.all(phones.map(p=>phoneHash(env,p))));
  members=members.filter(m=>hashes.has(m.phone_hash));
  if(!s.closed)throw Error('Închide runda înainte de anunțul de sosire.');
  text=['📦 Bunătăți cu Valera','Comanda din '+label+' a sosit!','Verifică suma în bot la 💳 De achitat. Pentru detalii legate de ridicare, contactează-l pe Valera.'].join('\n');
 }
 // Do not expose chat IDs or hashes in the UI.
 const campaign=await hash(JSON.stringify([doc.roundId,kind,text]));
 const ids=members.map(m=>m.chat_id);
 const fingerprint=await hash(JSON.stringify([campaign,ids]));
 return {text,ids,campaign,fingerprint};
}
type Plan=Awaited<ReturnType<typeof noticePlan>>;
export async function noticeProgress(env:Env,plan:Plan){
 const delivered=(await db(env).prepare('SELECT chat_id,state FROM deliveries WHERE campaign=?').bind(plan.campaign).all<{chat_id:string;state:string}>()).results;
 const states=new Map(delivered.map(x=>[x.chat_id,x.state]));
 return {recipients:plan.ids.length,sent:plan.ids.filter(id=>states.get(id)==='sent').length,uncertain:plan.ids.filter(id=>states.has(id)&&states.get(id)!=='sent').length,remaining:plan.ids.filter(id=>!states.has(id)).length,states};
}
export async function sendNoticeBatch(env:Env,plan:Plan){
 const progress=await noticeProgress(env,plan);
 for(const id of plan.ids.filter(id=>!progress.states.has(id)).slice(0,8)){
  // Claim before send: retries and parallel requests cannot send the same event twice.
  const claim=await db(env).prepare('INSERT OR IGNORE INTO deliveries(campaign,chat_id,state,created_at) SELECT ?,?,\'pending\',? WHERE EXISTS(SELECT 1 FROM subscribers WHERE chat_id=? AND opted_in=1 AND verified_at>=?)').bind(plan.campaign,id,Date.now(),id,Date.now()-validity).run();
  if(!claim.meta.changes)continue;
  try{
   await telegram(env,'sendMessage',{chat_id:Number(id),text:plan.text,link_preview_options:{is_disabled:true}});
   await db(env).prepare("UPDATE deliveries SET state='sent' WHERE campaign=? AND chat_id=?").bind(plan.campaign,id).run();
  }catch{await db(env).prepare("UPDATE deliveries SET state='uncertain' WHERE campaign=? AND chat_id=?").bind(plan.campaign,id).run().catch(()=>{});}
 }
 const {states,...result}=await noticeProgress(env,plan);return result;
}
