import { FIRESTORE, FIREBASE_API_KEY, type Env } from './_shared';
import {validTargetGrams} from '../../../src/lib/collectiveKg';
import { CATALOG_UPDATED_AT, products as fallback, priceLabel, quantityLabel, type Product } from '../../../src/lib/products';
import { netOrderBani, receivedOrderBani, grossOrderBani, orderDiscountBani, supplierSignature, normalizedOrderPhone, paymentReleaseDigest, type GroupableItem } from '../../../src/lib/orderRounds';

type Value = { stringValue?: string; integerValue?: string; doubleValue?: number; booleanValue?: boolean; timestampValue?: string; arrayValue?: {values?: Value[]}; mapValue?: {fields?: Fields} };
type Fields = Record<string, Value>;
type Document = { name?: string; fields?: Fields };
type Row = Record<string, unknown>;
type ManagedProduct = Product & { active?: boolean; sortOrder?: number };
const currency = new Intl.NumberFormat('ro-MD', { maximumFractionDigits: 2 });
export const lei = (bani: number) => currency.format(bani / 100) + ' lei';
export function clean(value: unknown, length = 140) {
 return typeof value === 'string'
  ? value.replace(/(?:https?:\/\/|www\.|t\.me\/)[^\s]+/gi, '').replace(/[\p{Cc}\p{Cf}]+/gu, ' ').trim().slice(0, length)
  : '';
}
export const normalize = (query: string) => query.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
function decode(v: Value): unknown {
 if (v.stringValue !== undefined) return v.stringValue;
 if (v.booleanValue !== undefined) return v.booleanValue;
 if (v.timestampValue !== undefined) return v.timestampValue;
 if (v.integerValue !== undefined) return Number(v.integerValue);
 if (v.doubleValue !== undefined) return v.doubleValue;
 if (v.arrayValue) return (v.arrayValue.values || []).map(decode);
 if (v.mapValue) return row(v.mapValue.fields);
 return null;
}
const row = (fields: Fields = {}): Row => Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, decode(v)]));
async function request(url: string, init?: RequestInit) {
 const response = await fetch(url, { cache:'no-store', signal:AbortSignal.timeout(4000), ...init });
 if (!response.ok) throw Error('Sursă indisponibilă');
 return response.json();
}
const key = encodeURIComponent(FIREBASE_API_KEY);
export async function setting(name: 'orderSchedule' | 'publicStatuses' | 'publicStats') {
 const body = await request(FIRESTORE + '/settings/' + name + '?key=' + key) as Document;
 return row(body.fields);
}
export async function roundGoal(roundId: unknown) {
 if (typeof roundId !== 'string' || !/^\d{4}-\d{2}-r\d{1,5}$/.test(roundId)) return null;
 try {
  const body=await request(FIRESTORE+'/settings/collectiveKgGoal-'+encodeURIComponent(roundId)+'?key='+key) as Document;
  const goal=row(body.fields);
  return goal.roundId===roundId && validTargetGrams(goal.targetGrams) ? goal.targetGrams : null;
 }catch{return null;}
}
export async function catalog() {
 const remote = new Map<string, Row>();
 let token = '';
 try {
  for (let page = 0; page < 8; page++) {
   const qs = new URLSearchParams({ pageSize:'150', key:FIREBASE_API_KEY });
   if (token) qs.set('pageToken', token);
   for (const f of ['name','category','priceLei','baseGrams','stepGrams','quantityUnit','priceUnitLabel','active','sortOrder','createdAt','updatedAt','stockLimit']) qs.append('mask.fieldPaths', f);
   const body = await request(FIRESTORE + '/products?' + qs) as {documents?: Document[]; nextPageToken?: string};
   for (const doc of body.documents || []) {
    const id = doc.name?.split('/').pop();
    if (id) remote.set(id, row(doc.fields));
   }
   token = body.nextPageToken || '';
   if (!token) break;
  }
  if (token) throw Error('Catalog prea mare');
 } catch {
  return { items: fallback, fallback: true };
 }
 const add = (base: Product): ManagedProduct => {
  const item = remote.get(base.id);
  if (!item) return base;
  if (typeof item.updatedAt === 'string' && Date.parse(item.updatedAt) > CATALOG_UPDATED_AT)
   return { ...base, ...item, id:base.id } as ManagedProduct;
  return {...base, active:item.active === false ? false : undefined};
 };
 const items = fallback.map(add);
 const ids = new Set(fallback.map(p => p.id));
 for (const [id, item] of remote) if (!ids.has(id) && typeof item.createdAt === 'string' && Date.parse(item.createdAt) > CATALOG_UPDATED_AT && item.name)
  items.push({ ...item, id } as ManagedProduct);
 // The public React catalog normalizes built-in per-kg quantities to 500 g.
 const normalized = items.map(p => ids.has(p.id) && (!p.quantityUnit || p.quantityUnit==='g') && p.baseGrams===1000 && !p.priceUnitLabel ? {...p,stepGrams:500}:p);
 return { items:normalized.filter(p => p.active !== false && Number.isFinite(p.priceLei) && p.priceLei >= 0 && p.baseGrams > 0 && p.stepGrams > 0).sort((a,b)=>(a.sortOrder ?? 9999)-(b.sortOrder ?? 9999)), fallback:false };
}
export function productLine(p: Product) {
 const unit = ['g','ml','buc','pachet','borcan','cofraj'].includes(p.quantityUnit || 'g') ? p.quantityUnit : undefined;
 const product = {...p, quantityUnit:unit, priceUnitLabel:clean(p.priceUnitLabel,30)||undefined};
 return '• ' + clean(p.name, 140) + ' · ' + priceLabel(product) + ' · pas ' + quantityLabel(product, p.stepGrams);
}
export const isReaderConfigured = (env: Env) => Boolean(env.TELEGRAM_FIREBASE_READER_EMAIL && env.TELEGRAM_FIREBASE_READER_PASSWORD && env.TELEGRAM_FIREBASE_READER_UID);
export async function readerToken(env:Env){
 if(!isReaderConfigured(env))throw Error('Cont de citire neconfigurat');
 const login=await request('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key='+key,{
   method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({email:env.TELEGRAM_FIREBASE_READER_EMAIL,password:env.TELEGRAM_FIREBASE_READER_PASSWORD,returnSecureToken:true}),
 }) as {idToken?:string;localId?:string};
 if(!login.idToken||login.localId!==env.TELEGRAM_FIREBASE_READER_UID)throw Error('Cont indisponibil');
 return login.idToken;
}
// Read only the requested public status field, never download the code list.
export async function statusForCode(env:Env,code:string) {
 if(!/^CMD-[A-Z0-9]{6,32}$/.test(code)||!isReaderConfigured(env))throw Error('Status indisponibil');
 const token=await readerToken(env);
 const query=new URLSearchParams({key:FIREBASE_API_KEY});
 for(const value of [code,code.toLowerCase()])query.append('mask.fieldPaths','statuses.`'+value+'`');
 const r=await fetch(FIRESTORE+'/settings/publicStatuses?'+query,{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:AbortSignal.timeout(4000)});
 if(r.status===404)return '';
 if(!r.ok)throw Error('Status indisponibil');
 const data=row((await r.json() as Document).fields);
 const map=data.statuses as Record<string,unknown>|undefined;
 const value=map?.[code]??map?.[code.toLowerCase()];
 return typeof value==='string'&&['Trimisă','Confirmată','Comandată furnizorului','Gata de ridicare','Predată','Anulată','Respinsă'].includes(value)?value:'';
}
export async function privateOrders(env: Env) {
 const [schedule,token]=await Promise.all([setting('orderSchedule'),readerToken(env)]);
 if(typeof schedule.roundId!=='string'||!schedule.roundId)throw Error('Rundă indisponibilă');
 const readCollector=async()=>{
   for(const name of ['miaCollector','miaPayment']){
     const params=new URLSearchParams({key:FIREBASE_API_KEY});
     for(const field of ['paymentLink','name','recipientName','paymentReleaseRoundId','paymentReleaseHash'])params.append('mask.fieldPaths',field);
     const r=await fetch(FIRESTORE+'/settings/'+name+'?'+params,{cache:'no-store',headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(4000)});
     if(r.status===404)continue;
     if(!r.ok)throw Error('Setări MIA indisponibile');
     return row((await r.json() as Document).fields);
   }
   return null;
 };
 const response = await request(FIRESTORE + ':runQuery?key=' + key, {
  method:'POST', headers:{'Content-Type':'application/json',Authorization:'Bearer ' + token},
  body:JSON.stringify({structuredQuery:{
   from:[{collectionId:'groupOrders'}],
   where:{fieldFilter:{field:{fieldPath:'roundId'},op:'EQUAL',value:{stringValue:schedule.roundId}}},
   select:{fields:['orderCode','customerName','totalBani','discountBani','receivedBani','paid','status','archivedAt','items','phone','supplierConfirmedKey'].map(fieldPath=>({fieldPath}))},
   limit:501,
  }}),
 }) as {document?:Document}[];
 const rows: (Row & {id:string})[] = response.filter(x=>x.document).map(x => ({...row(x.document?.fields),id:x.document?.name?.split('/').pop()||String(row(x.document?.fields).orderCode||'')})).filter(x=>!x.archivedAt);
 const orders = rows
 .map(x => {
   const order = {id:clean(x.orderCode,32),totalBani:typeof x.totalBani==='number'?x.totalBani:0,
     discountBani:typeof x.discountBani==='number'?x.discountBani:0,receivedBani:typeof x.receivedBani==='number'?x.receivedBani:undefined,paid:x.paid===true};
   const total = netOrderBani(order), received = receivedOrderBani(order);
   return {gross:grossOrderBani(order),discount:orderDiscountBani(order),phone:normalizedOrderPhone(typeof x.phone==='string'?x.phone:''),supplierConfirmed:typeof x.supplierConfirmedKey==='string'&&x.supplierConfirmedKey===supplierSignature({...order,items:Array.isArray(x.items)?x.items as GroupableItem[]:[]}),code:order.id,name:clean(x.customerName,74)||'Colegul',status:clean(x.status,45)||'Trimisă', total, received, items:Array.isArray(x.items)?x.items:[]};
 }).sort((a,b)=>a.name.localeCompare(b.name,'ro')||a.code.localeCompare(b.code));
 const releaseHash=await paymentReleaseDigest(schedule.roundId,rows.map(x=>({...x,id:x.id,phone:typeof x.phone==='string'?x.phone:'',status:typeof x.status==='string'?x.status:'',totalBani:Number(x.totalBani)||0,discountBani:Number(x.discountBani)||0,items:Array.isArray(x.items)?x.items as GroupableItem[]:[]})));
 return {readCollector,releaseHash,roundId:schedule.roundId,closed:schedule.closed===true,schedule,label:clean(schedule.roundLabel)||clean(schedule.roundId), orders, limited:response.filter(x=>x.document).length>500};
}
