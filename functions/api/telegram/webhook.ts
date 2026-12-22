import { configured, json, telegram, type Env } from './_shared';
import { personalPayment, verifyContact, subscribe, unsubscribe } from './colleagues';
import { catalog, clean, isReaderConfigured, lei, normalize, privateOrders, productLine, setting } from './data';

type Update = { message?: { text?: string; from?:{id?:number}; forward_origin?: unknown; forward_date?:number; contact?: {phone_number?:string;user_id?:number}; chat?: { id?: number; type?: string } } };
const userMenu = [['🛒 Catalog','📅 Program'],['📦 Starea comenzii','💳 De achitat'],['🔔 Activează notificările','🔕 Oprește notificările']];
const managerMenu = [['📋 Comenzi','💳 Plăți'],['📦 Ridicare','📊 Finanțe'],['📈 Sumar','📅 Program']];
const aliases: Record<string,string> = {
 '🛒 Catalog':'/catalog','📅 Program':'/program','📦 Starea comenzii':'/status',
 '💳 De achitat':'/deachitat','🔔 Activează notificările':'/notificari','🔕 Oprește notificările':'/stopnotificari',
 '📋 Comenzi':'/comenzi','💳 Plăți':'/plati','📦 Ridicare':'/ridicare','📊 Finanțe':'/finante','📈 Sumar':'/sumar',
};
const adminOnly = new Set(['/admin','/comenzi','/plati','/ridicare','/finante','/sumar','/detalii']);
const asNumber = (v:unknown) => typeof v==='number' && Number.isFinite(v) ? v : 0;
const codePattern = /^(?:CMD-)?([A-Z0-9]{6,14})$/i;
const stages = new Set(['Trimisă','Confirmată','Comandată furnizorului','Gata de ridicare','Predată','Anulată','Respinsă']);
function paginate(lines: string[], page: number, title: string, command: string, perPage = 12, search = '') {
 if (!lines.length) return title+'\nNiciun rezultat.';
 const pages = Math.ceil(lines.length/perPage);
 const current = Math.min(Math.max(1,page),pages);
 return title+' · '+current+'/'+pages+'\n\n'+lines.slice((current-1)*perPage,current*perPage).join('\n')+
  (current<pages?'\n\nPagina următoare: '+command+(search?' '+search+' #':' ')+(current+1):'')+
  (current>1?'\nPrima pagină: '+command+(search?' '+search:''):'');
}
function chișinăuNow() {
 const parts = new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Chisinau',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date());
 const v = Object.fromEntries(parts.map(p=>[p.type,p.value]));
 return v.year+'-'+v.month+'-'+v.day+'T'+v.hour+':'+v.minute;
}
async function render(command:string, arg:string, raw:string, isAdmin:boolean, id:number, env:Env) {
 const page = /^\d{1,5}$/.test(arg) ? Number(arg) : 1;
 if (adminOnly.has(command)&&!isAdmin) return 'Comanda este disponibilă doar administratorului.';
 if (command==='/id') return 'ID-ul conversației tale: '+id;
 if (command==='/start'||command==='/help'||command==='/meniu'||command==='/admin') return isAdmin
 ? '🔐 Bunătăți Manager\nAlege o secțiune din meniu. /detalii CMD-XXXXXX arată produsele unei comenzi din runda activă.'
 : 'Bunătăți cu Valera 🥜\nVezi produsele și prețurile din Catalog, data următoarei runde la Program sau verifică o comandă cu codul ei.\nCaută un produs: /cauta caju. Pentru soldul propriu: 💳 De achitat. Pentru anunțuri: 🔔 Activează notificările.';
 if (command==='/comanda'||command==='/catalog'||command==='/cauta') {
  if (command==='/cauta' && !arg) return 'Scrie produsul după comandă. Exemplu: /cauta caju';
  const result = await catalog();
  const search = command==='/cauta' ? arg.replace(/\s+#\d{1,4}$/, '').trim() : '';
  const query = normalize(search);
  const searchPage = Number(arg.match(/\s+#(\d{1,4})$/)?.[1]) || 1;
  const items = command==='/cauta' ? result.items.filter(p=>normalize(clean(p.name)+' '+clean(p.category)).includes(query)) : result.items;
  return paginate(items.map(productLine),command==='/cauta'?searchPage:page, '🛒 Catalog'+(result.fallback?' (catalog de rezervă; prețurile pot fi neactualizate)':''), command==='/cauta'?'/cauta':'/catalog',12,search);
 }
 if (command==='/program') {
  const doc=await setting('orderSchedule');
  const dates=(Array.isArray(doc.dates)?doc.dates:[]).filter(x=>typeof x==='string'&&/^\d{4}-\d\d-\d\d$/.test(x)).sort().slice(0,14);
  const time=typeof doc.cutoffTime==='string'&&/^\d\d:\d\d$/.test(doc.cutoffTime)?doc.cutoffTime:'';
  const closed=doc.closed===true || (Boolean(dates.length&&time) && chișinăuNow()>=dates[0]+'T'+time);
  return ['📅 Program comenzi',clean(doc.roundLabel),dates.length?'Date: '+dates.map(d=>d.split('-').reverse().join('.')).join(', '):'Data următoare nu este anunțată.',time?'Termen în prima zi: '+time+' (Chișinău)':'',closed?'Runda este închisă.':(dates.length?'Runda este deschisă.':''),clean(doc.message,380)].filter(Boolean).join('\n');
 }
 if (command==='/status'||/^CMD-/i.test(raw)) {
  const input=(command==='/status'?arg:raw).trim();
  const match=input.match(codePattern);
  if (!match) return 'Trimite codul primit la trimiterea comenzii. Exemplu: /status CMD-A1B2C3';
  const code='CMD-'+match[1].toUpperCase();
  const doc=await setting('publicStatuses');
  const map=doc.statuses && typeof doc.statuses==='object'?doc.statuses as Record<string,unknown>:{};
  const status=clean(map[code]??map[code.toLowerCase()],55);
  return status&&stages.has(status)?'📦 '+code+'\nStare: '+status:'Nu am găsit o stare publicată pentru codul acesta. Verifică dacă l-ai copiat exact sau încearcă după actualizarea rundei.';
 }
 if (command==='/sumar') {
  const doc=await setting('publicStats');
  const time=typeof doc.updatedAt==='string' ? new Date(doc.updatedAt) : null;
  return ['📈 Ultima statistică publicată',clean(doc.roundLabel),'Comenzi: '+asNumber(doc.orderCount),'Total înainte de reduceri: '+lei(asNumber(doc.totalBani)),'Comenzi achitate integral: '+asNumber(doc.paidCount),time&&!Number.isNaN(+time)?'Actualizat: '+time.toLocaleString('ro-MD',{timeZone:'Europe/Chisinau'}):''].filter(Boolean).join('\n');
 }
 if (adminOnly.has(command)) {
  if (!isReaderConfigured(env)) return '🔐 Secțiunea privată încă nu are acces de citire la comenzi. /sumar afișează ultima statistică publicată.';
  const { label, orders, limited } = await privateOrders(env);
  const round = ' · '+label;
  if (command==='/detalii') {
   const match=arg.match(codePattern);
   if (!match) return 'Exemplu: /detalii CMD-A1B2C3';
   const order=orders.find(o=>o.code.toUpperCase()==='CMD-'+match[1].toUpperCase());
   if(!order) return 'Nu am găsit comanda în runda activă.';
   return [order.code+' · '+order.name,order.status,'Total: '+lei(order.total)+' · încasat: '+lei(order.received),'',
    ...order.items.slice(0,22).map(v=>{const item=v&&typeof v==='object'?v as Record<string,unknown>:{};return '• '+clean(item.productName,62)+' · '+asNumber(item.grams)+' '+(clean(item.quantityUnit,12)||'g')+' · '+lei(asNumber(item.lineTotalBani));}),
    ...(order.items.length>22?['Mai există '+(order.items.length-22)+' poziții.']:[])].join('\n');
  }
  if (command==='/finante') {
   if (limited) return 'Runda este prea mare pentru un total complet în Telegram.';
   const total=orders.reduce((sum,o)=>sum+o.total,0), received=orders.reduce((sum,o)=>sum+o.received,0);
   return '📊 Încasări'+round+'\nComenzi: '+orders.length+'\nNet după reduceri: '+lei(total)+'\nÎncasat: '+lei(received)+'\nRest: '+lei(Math.max(0,total-received));
  }
  if (command==='/plati') return paginate(orders.map(o=>'• '+o.code+' · '+o.name+' · '+lei(o.received)+' / '+lei(o.total)+' încasat'), page,'💳 Plăți'+round,'/plati');
  if (command==='/ridicare') return paginate(orders.filter(o=>o.status==='Gata de ridicare'||o.status==='Predată').map(o=>'• '+o.code+' · '+o.name+' · '+o.status), page,'📦 Ridicare'+round,'/ridicare');
  return paginate(orders.map(o=>'• '+o.code+' · '+o.name+' · '+o.status+' · '+lei(o.total)),page,'📋 Comenzi'+round,'/comenzi');
 }
 return '';
}
export async function onRequestPost({request,env}:{request:Request;env:Env}) {
 if (!configured(env)) return json({ok:false},503);
 if (request.headers.get('X-Telegram-Bot-Api-Secret-Token')!==env.TELEGRAM_WEBHOOK_SECRET) return json({ok:false},403);
 let update:Update;try{update=await request.json();}catch{return json({ok:false},400);}
 const msg=update?.message, id=msg?.chat?.id;
 if (msg?.chat?.type!=='private'||typeof id!=='number'||!Number.isSafeInteger(id)||id<=0||msg.from?.id!==id) return json({ok:true});
 const raw=typeof msg.text==='string'?msg.text.trim().slice(0,260):'';
 const [first='',...args]=raw.split(/\s+/);
 const command=(Object.prototype.hasOwnProperty.call(aliases,raw)?aliases[raw]:first.split('@')[0]).toLowerCase();
 const isAdmin=String(id)===env.TELEGRAM_ADMIN_CHAT_ID;
 let text='', sensitive=isAdmin;
 let keyboard:unknown[][]=isAdmin?managerMenu:userMenu;
 let contactPrompt=false;
 try{
  if(msg.contact){
   sensitive=true;
   const contact=msg.contact;
   if(msg.forward_origin||msg.forward_date||contact.user_id!==id||typeof contact.phone_number!=='string'){
    text='Nu pot verifica un contact străin sau redirecționat. Apasă 💳 De achitat și distribuie propriul număr.';
   }else{
    await verifyContact(env,id,contact.phone_number);
    text=await personalPayment(env,contact.phone_number);
   }
  }else if(command==='/deachitat'){
   sensitive=true;contactPrompt=true;
   text='Pentru confidențialitate, verificăm de fiecare dată numărul tău Telegram. Distribuie propriul număr cu butonul de mai jos; nu introdu un număr manual. Plățile se afișează doar în runda activă. Nu păstrăm numărul în clar; asocierea pentru notificări expiră după 90 de zile. Pentru anunțuri, activează separat notificările.';
   keyboard=[[{text:'📱 Confirmă numărul meu',request_contact:true}],[{text:'Înapoi la meniu'}]];
  }else if(command==='/notificari'){
   if(await subscribe(env,id))text='🔔 Notificările sunt activate. Vei primi anunțuri de la Valera. Le poți opri oricând. Confirmă din nou numărul după 90 de zile.';
   else {contactPrompt=true;text='Confirmă numărul prin butonul de mai jos, apoi apasă din nou 🔔 Activează notificările. Nu vei fi abonat automat.';keyboard=[[{text:'📱 Confirmă numărul meu',request_contact:true}],[{text:'Înapoi la meniu'}]];}
  }else if(command==='/stopnotificari'){
   await unsubscribe(env,id);text='🔕 Notificările au fost oprite și asocierea numărului a fost eliminată.';
  }else if(raw==='Înapoi la meniu')text='Alege o secțiune.';
  else text=await render(command,args.join(' '),raw,isAdmin,id,env);
 }catch{text='Nu am putut încărca informația acum. Încearcă din nou peste puțin.';}
 if (!text) return json({ok:true});
 try{
  await telegram(env,'sendMessage',{
   chat_id:id,text:text.slice(0,3800),protect_content:sensitive,link_preview_options:{is_disabled:true},
   reply_markup:{keyboard,resize_keyboard:true,is_persistent:!contactPrompt,one_time_keyboard:contactPrompt},
  });
  return json({ok:true});
 }catch{return json({ok:false},502);}
}
