import {useRef,useState} from 'react';
import {Button} from '@/components/ui/button';
import {getAdminSession} from '@/lib/firebaseRest';
type Kind='open'|'arrived'|'payment';
type Progress={unmatched?:number;recipients:number;sent:number;uncertain:number;remaining:number};
type Preview=Progress&{text:string;fingerprint:string};
async function call<T>(action:string,kind:Kind,fingerprint?:string){
 const session=await getAdminSession();if(!session)throw Error('Autentifică-te din nou.');
 const res=await fetch('/api/telegram/manage',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.idToken},body:JSON.stringify({action,kind,fingerprint})});
 const data=await res.json();if(!res.ok||data.error)throw Error(data.error||'Operațiune nereușită.');
 return data as T;
}
export default function TelegramNotices({paymentOnly=false}:{paymentOnly?:boolean}){
 const [kind,setKind]=useState<Kind>(paymentOnly?'payment':'open'),[preview,setPreview]=useState<Preview|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[result,setResult]=useState<Progress|null>(null);
 const sending=useRef(false);
 const prepare=async()=>{setBusy(true);setError('');setResult(null);setPreview(null);try{setPreview(await call<Preview>('notice-preview',kind));}catch(e){setError(e instanceof Error?e.message:'Nu am putut pregăti mesajul.');}finally{setBusy(false);}};
 const send=async()=>{
  if(!preview||sending.current||!preview.remaining||!window.confirm('Trimiți notificarea afișată către cei '+preview.remaining+' destinatari rămași?'))return;
  sending.current=true;setBusy(true);setError('');setResult(null);
  try{let remaining=preview.remaining;while(remaining>0){const r=await call<Progress>('notice-send',kind,preview.fingerprint);setResult(r);if(r.remaining>=remaining){setError('Nu s-a înregistrat progres. Verifică previzualizarea înainte de a continua.');break;}remaining=r.remaining;}setPreview(null);}
  catch(e){setError((e instanceof Error?e.message:'Trimiterea nu s-a finalizat.')+' Reia previzualizarea pentru a vedea mesajele deja procesate.');setPreview(null);}
  finally{sending.current=false;setBusy(false);}
 };
 return <section className="space-y-4 rounded-[24px] border border-[#cfe0cf] bg-white p-5">
  <div><h2 className="font-serif text-2xl font-semibold">{paymentOnly?"💳 Trimite sumele în Telegram":"🔔 Notificări Telegram"}</h2><p className="text-sm text-[#607269]">Tu decizi când trimiți. Colegii primesc mesajul privat numai dacă au activat notificările în bot.</p></div>
  {!paymentOnly&&<label className="block text-sm font-semibold">Tipul anunțului<select className="mt-2 h-12 w-full rounded-xl border bg-[#f7faf4] px-3" disabled={busy} value={kind} onChange={e=>{setKind(e.target.value as Kind);setPreview(null);setResult(null);setError('');}}><option value="open">Rundă deschisă · termen din Program</option><option value="arrived">Comanda a sosit · colegii din runda activă</option><option value="payment">Sume individuale de achitat</option></select></label>}
  <Button variant="outline" disabled={busy} onClick={()=>void prepare()}>{kind==='payment'?'Verifică destinatarii și sumele':'Previzualizează notificarea'}</Button>
  {preview&&<div className="space-y-3 rounded-xl border bg-[#f7faf4] p-4"><p className="text-sm font-semibold">Destinatari: {preview.recipients} · de trimis: {preview.remaining}</p><p className="whitespace-pre-wrap break-words text-sm">{preview.text}</p>{kind==='payment'&&!!preview.unmatched&&<p className="text-sm text-amber-800">{preview.unmatched} colegi fără număr asociat sau notificări active. Contactează-i separat.</p>}<p className="text-xs">Deja trimise: {preview.sent} · fără confirmare: {preview.uncertain}. Mesajele procesate nu vor fi dublate.</p><Button disabled={busy||preview.remaining===0} onClick={()=>void send()}>{kind==='payment'?'Trimite sumele individuale':'Trimite notificarea'} ({preview.remaining})</Button></div>}
  {busy&&<p role="status" className="text-sm">Se procesează…</p>}
  {result&&<p role="status" className="rounded-xl bg-[#e8f3df] p-3 text-sm">Trimise: {result.sent} · neconfirmate: {result.uncertain} · rămase: {result.remaining}. Mesajele fără confirmare nu sunt retrimise automat.</p>}
  {error&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
 </section>;
}
