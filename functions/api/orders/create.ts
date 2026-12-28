import { FIRESTORE, FIREBASE_API_KEY, SITE, json, type Env } from '../telegram/_shared';
import { catalog, setting, readerToken, isReaderConfigured } from '../telegram/data';
import { linePrice, type Product } from '../../../src/lib/products';
import { normalizedOrderPhone, roundMeta } from '../../../src/lib/orderRounds';

class Rejected extends Error { status: number; constructor(message:string,status=400){super(message);this.status=status;} }
type Selection={productId:string;grams:number};
type Input={requestId:string;customerName:string;phone:string;roundId:string;expectedTotalBani:number;items:Selection[]};
const fail=(message:string,status=400):never=>{throw new Rejected(message,status);};
const keys=(value:unknown,allowed:string[])=>Boolean(value && typeof value==='object' && !Array.isArray(value) && Object.keys(value).every(k=>allowed.includes(k)));
export function parseInput(raw:unknown):Input {
 if(!keys(raw,['requestId','customerName','phone','roundId','expectedTotalBani','items'])) return fail('Cerere invalidă.');
 const v=raw as Input;
 if(typeof v.requestId!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(v.requestId))return fail('Cerere invalidă.');
 if(typeof v.customerName!=='string'||v.customerName.trim().length<2||v.customerName.trim().length>100||/[\p{Cc}\p{Cf}]/u.test(v.customerName))return fail('Completează numele corect.');
 if(typeof v.phone!=='string'||v.phone.length>40||!normalizedOrderPhone(v.phone))return fail('Completează telefonul corect.');
 if(typeof v.roundId!=='string'||!/^\d{4}-(0[1-9]|1[0-2])-r[1-9]\d{0,4}$/.test(v.roundId))return fail('Rundă invalidă.');
 if(!Number.isSafeInteger(v.expectedTotalBani)||v.expectedTotalBani<=0||v.expectedTotalBani>10000000)return fail('Total invalid.');
 if(!Array.isArray(v.items)||v.items.length===0||v.items.length>100)return fail('Alege produsele.');
 const seen=new Set<string>();
 for(const item of v.items){
   if(!keys(item,['productId','grams'])||typeof item.productId!=='string'||!item.productId||item.productId.length>150||!Number.isSafeInteger(item.grams)||item.grams<=0||seen.has(item.productId))return fail('Cantități invalide.');
   seen.add(item.productId);
 }
 return {...v,customerName:v.customerName.trim(),phone:v.phone.trim(),items:[...v.items].sort((a,b)=>a.productId.localeCompare(b.productId))};
}

const dateTime = new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Chisinau',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function localChisinau(now:Date){
 const parts=Object.fromEntries(dateTime.formatToParts(now).map(x=>[x.type,x.value]));
 return parts.year+'-'+parts.month+'-'+parts.day+'T'+parts.hour+':'+parts.minute;
}
export function validatedRound(input:Input,s:Record<string,unknown>,now:Date){
 if(s.closed!==false||typeof s.roundId!=='string'||s.roundId!==input.roundId)return fail('Runda s-a închis sau s-a schimbat. Reîncarcă pagina.',409);
 if(!Array.isArray(s.dates)||s.dates.some(d=>typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d)))return fail('Programul indisponibil.',503);
 const dates=[...s.dates].sort() as string[];
 if(dates[0]&&typeof s.cutoffTime==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(s.cutoffTime)&&localChisinau(now)>=dates[0]+'T'+s.cutoffTime)return fail('Runda s-a închis.',409);
 const parsed=input.roundId.match(/^(\d{4}-\d{2})-r(\d+)$/)!;
 const round=roundMeta(parsed[1],Number(parsed[2]));
 return {...round,dates,roundLabel:typeof s.roundLabel==='string'&&s.roundLabel.length<=150&&s.roundLabel?s.roundLabel:round.roundLabel};
}

export function canonicalItems(input:Input,products:Product[]){
 const byId=new Map(products.map(p=>[p.id,p]));
 const items=input.items.map(({productId,grams})=>{
  const p=byId.get(productId);
  if(!p||!Number.isFinite(p.priceLei)||p.priceLei<=0||!Number.isSafeInteger(p.baseGrams)||p.baseGrams<=0||!Number.isSafeInteger(p.stepGrams)||p.stepGrams<=0)return fail('Un produs nu mai este disponibil.',409);
  const unit=p.quantityUnit||'g';
  if(!['g','ml','buc','pachet','borcan','cofraj'].includes(unit))return fail('Produs indisponibil.',409);
  const limit=unit==='g'||unit==='ml'?50000:100;
  if(grams>limit||grams%p.stepGrams!==0||(typeof p.stockLimit==='number'&&p.stockLimit>0&&grams>p.stockLimit))return fail('Cantitate indisponibilă. Verifică fiecare produs.',409);
  const lineTotalBani=Math.round(linePrice(p,grams)*100);
  if(!Number.isSafeInteger(lineTotalBani)||lineTotalBani<=0)return fail('Preț indisponibil.',409);
  return {productId:p.id,productName:p.name,category:p.category,grams,quantityUnit:unit,lineTotalBani};
 });
 const totalBani=items.reduce((sum,i)=>sum+i.lineTotalBani,0);
 if(totalBani!==input.expectedTotalBani||totalBani>10000000)return fail('Prețurile s-au actualizat. Verifică totalul și trimite din nou.',409);
 return {items,totalBani};
}
function fireValue(v:unknown):unknown{
 if(typeof v==='string')return {stringValue:v};
 if(typeof v==='number')return {integerValue:String(v)};
 if(typeof v==='boolean')return {booleanValue:v};
 if(v instanceof Date)return {timestampValue:v.toISOString()};
 if(Array.isArray(v))return {arrayValue:{values:v.map(fireValue)}};
 if(v&&typeof v==='object')return {mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,fireValue(x)]))}};
 throw new Error('Invalid field');
}

export const configured=(env:Env)=>Boolean(env.TELEGRAM_DB&&isReaderConfigured(env)&&/^[A-Za-z0-9_-]{32,256}$/.test(env.TELEGRAM_WEBHOOK_SECRET||''));
async function hmac(secret:string,value:string){
 const e=new TextEncoder(),key=await crypto.subtle.importKey('raw',e.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,e.encode('orders-v1:'+value))),x=>x.toString(16).padStart(2,'0')).join('');
}
export async function init(env:Env){
 const db=env.TELEGRAM_DB!;
 await db.prepare('CREATE TABLE IF NOT EXISTS public_order_rate_v1 (key TEXT PRIMARY KEY, bucket INTEGER NOT NULL, hits INTEGER NOT NULL)').run();
 await db.prepare('CREATE TABLE IF NOT EXISTS public_order_attempt_v1 (key TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, code TEXT NOT NULL, total INTEGER NOT NULL, done INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL)').run();
}
export async function rate(env:Env,scope:string,identity:string,limit:number,bucket:number){
 const key=await hmac(env.TELEGRAM_WEBHOOK_SECRET!,'rate:'+scope+':'+identity+':'+bucket);
 const db=env.TELEGRAM_DB!;
 const hit=await db.prepare('INSERT INTO public_order_rate_v1 (key,bucket,hits) VALUES (?,?,1) ON CONFLICT(key) DO UPDATE SET hits=hits+1 RETURNING hits').bind(key,bucket).first<{hits:number}>();
 if(!hit||hit.hits>limit)fail('Prea multe încercări. Încearcă mai târziu.',429);
}
type Attempt={fingerprint:string;code:string;total:number;done:number};
export function onRequestGet({env}:{env:Env}){
 // Coarse availability only; never authenticate or retrieve personal data.
 return json({ready:configured(env)},configured(env)?200:503);
}
export async function onRequestPost({request,env}:{request:Request;env:Env}) {
 try {
  if(!configured(env))return fail('Trimiterea este temporar indisponibilă.',503);
  if(request.headers.get('Origin')!==SITE||!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json'))return fail('Cerere nepermisă.',403);
  if(!request.body||Number(request.headers.get('Content-Length')||0)>16000)return fail('Cerere prea mare.',413);
  const rdr=request.body.getReader();const chunks:Uint8Array[]=[];let size=0;
  while(true){const {done,value}=await rdr.read();if(done)break;size+=value.length;if(size>16000){await rdr.cancel();return fail('Cerere prea mare.',413);}chunks.push(value);}
  const raw=new Uint8Array(size);let offset=0;for(const chunk of chunks){raw.set(chunk,offset);offset+=chunk.length;}
  let parsed:unknown;try{parsed=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));}catch{return fail('Cerere invalidă.');}
  const input=parseInput(parsed);
  const db=env.TELEGRAM_DB!;await init(env);
  const now=Date.now(),hour=Math.floor(now/3600000);
  const ip=request.headers.get('CF-Connecting-IP')||'unknown';
  await rate(env,'ip',ip,120,hour);
  const attemptKey=await hmac(env.TELEGRAM_WEBHOOK_SECRET!,'request:'+input.requestId);
  const fingerprint=await hmac(env.TELEGRAM_WEBHOOK_SECRET!,'body:'+JSON.stringify(input));
  let attempt=await db.prepare('SELECT fingerprint,code,total,done FROM public_order_attempt_v1 WHERE key=?').bind(attemptKey).first<Attempt>();
  if(attempt&&attempt.fingerprint!==fingerprint)return fail('Cererea a fost modificată. Încearcă din nou.',409);
  if(attempt?.done)return json({orderCode:attempt.code,totalBani:attempt.total});
  // Only new submissions consume the phone quota.
  if(!attempt)await rate(env,'phone',normalizedOrderPhone(input.phone),10,hour);
  const [s,c]=await Promise.all([setting('orderSchedule'),catalog()]);
  if(c.fallback)return fail('Catalogul nu poate fi verificat acum.',503);
  const round=validatedRound(input,s,new Date());
  const canonical=canonicalItems(input,c.items);
  // Stable, secret-derived ID makes Firestore CREATE idempotent across concurrent requests.
  const code='CMD-'+(await hmac(env.TELEGRAM_WEBHOOK_SECRET!,'code:'+input.requestId)).slice(0,32).toUpperCase();
  await db.prepare('INSERT OR IGNORE INTO public_order_attempt_v1 (key,fingerprint,code,total,created) VALUES (?,?,?,?,?)').bind(attemptKey,fingerprint,code,canonical.totalBani,now).run();
  attempt=await db.prepare('SELECT fingerprint,code,total,done FROM public_order_attempt_v1 WHERE key=?').bind(attemptKey).first<Attempt>();
  if(!attempt||attempt.fingerprint!==fingerprint||attempt.total!==canonical.totalBani)return fail('Cererea a fost modificată. Încearcă din nou.',409);
  if(attempt.done)return json({orderCode:attempt.code,totalBani:attempt.total});
  const token=await readerToken(env);
  // Reconfirm just before the write. Security rules independently check the active round.
  const fresh=validatedRound(input,await setting('orderSchedule'),new Date());
  if(JSON.stringify(fresh)!==JSON.stringify(round))return fail('Runda s-a modificat. Reîncarcă pagina.',409);
  const order={orderCode:attempt.code,customerName:input.customerName,phone:input.phone,totalBani:canonical.totalBani,paid:false,status:'Trimisă',createdAt:new Date(),scheduledOrderDates:round.dates,roundId:round.roundId,roundLabel:round.roundLabel,roundSequence:round.roundSequence,items:canonical.items};
  const fields=Object.fromEntries(Object.entries(order).map(([k,v])=>[k,fireValue(v)]));
  const url=FIRESTORE+'/groupOrders?documentId='+encodeURIComponent(attempt.code.toLowerCase())+'&key='+encodeURIComponent(FIREBASE_API_KEY);
  const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({fields}),signal:AbortSignal.timeout(10000)});
  // A matching D1 claim and server-generated 128-bit code make an existing document safe to treat as a retry.
  if(!response.ok){
    const conflict=response.status===409?await response.json().catch(()=>({})):{};
    if((conflict as {error?:{status?:string}}).error?.status!=='ALREADY_EXISTS')return fail('Comanda nu a putut fi confirmată. Reîncearcă aceeași cerere.',503);
  }
  await db.prepare('UPDATE public_order_attempt_v1 SET done=1 WHERE key=?').bind(attemptKey).run();
  // Retain only keyed hashes/totals for seven days. Never store raw contact or order contents in D1.
  await db.prepare('DELETE FROM public_order_rate_v1 WHERE bucket < ?').bind(hour-24).run();
  await db.prepare('DELETE FROM public_order_attempt_v1 WHERE created < ?').bind(now-7*86400000).run();
  return json({orderCode:attempt.code,totalBani:canonical.totalBani},201);
 }catch(e){return e instanceof Rejected?json({error:e.message},e.status):json({error:'Serviciul este temporar indisponibil. Reîncearcă aceeași cerere.'},503);}
}
