import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ClipboardCopy, RefreshCw, Share2, WalletCards } from 'lucide-react';
import { Button } from '@/components/ui/button';
import SimpleQrCode from '@/components/SimpleQrCode';
import TelegramNotices from '@/components/TelegramNotices';
import {Link} from 'react-router-dom';
import { getDocument, listCollection, updateDocument, updateOrdersWithHistory } from '@/lib/firebaseRest';
import { effectiveRound, groupRoundOrders, allocateGroupDiscount, parseDiscountLei, orderDiscountBani, receivedOrderBani, allocateReceipt, supplierSignature, previewGroupDiscount, paymentReleaseDigest, isPaymentOrder, paymentSnapshotSignature, type PaymentSnapshotOrder } from '@/lib/orderRounds';

type Snapshot = { activeRoundId: string; activeRoundClosed: boolean; rounds: {id:string;label:string}[]; roundId: string; label: string; closed: boolean; orders: PaymentSnapshotOrder[]; paymentLink: string; recipient: string; paymentPath:string; releaseHash:string; released:boolean };
const money = (bani: number) => new Intl.NumberFormat('ro-MD', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(bani / 100);
function validMiaLink(value: unknown) {
  if (typeof value !== 'string') return '';
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' && url.hostname === 'mia-qr.bnm.md' && !url.username && !url.password && !url.port && url.pathname.length > 1 ? url.href : '';
  } catch { return ''; }
}
async function readSnapshot(selectedRoundId?: string): Promise<Snapshot> {
  const [schedule, rows, collector, legacy] = await Promise.all([
    getDocument('settings/orderSchedule'), listCollection('groupOrders') as Promise<PaymentSnapshotOrder[]>,
    getDocument('settings/miaCollector'), getDocument('settings/miaPayment'),
  ]);
  if (!schedule || typeof schedule.roundId !== 'string' || !schedule.roundId) throw new Error('Runda activă nu este configurată.');
  const payment = collector || legacy;
  const rounds = new Map<string,string>([[schedule.roundId,String(schedule.roundLabel || schedule.roundId)]]);
  rows.forEach(o=>{const round=effectiveRound(o);if(!rounds.has(round.roundId))rounds.set(round.roundId,round.roundLabel);});
  const roundId = selectedRoundId && rounds.has(selectedRoundId) ? selectedRoundId : schedule.roundId;
  const orders=rows.filter(o=>effectiveRound(o).roundId===roundId&&isPaymentOrder(o));
  const releaseHash=await paymentReleaseDigest(roundId,orders);
  const released=schedule.closed===true&&roundId===schedule.roundId&&orders.length>0&&orders.every(o=>o.supplierConfirmedKey===supplierSignature(o))&&payment?.paymentReleaseRoundId===roundId&&payment?.paymentReleaseHash===releaseHash;
  return {
    activeRoundId:schedule.roundId, activeRoundClosed:schedule.closed === true, rounds:[...rounds].map(([id,label])=>({id,label})),
    roundId, label: rounds.get(roundId) || roundId, closed: roundId!==schedule.roundId || schedule.closed === true,
    orders,releaseHash,released,paymentPath:collector?'settings/miaCollector':'settings/miaPayment',
    paymentLink: validMiaLink(payment?.paymentLink), recipient: String(payment?.name || payment?.recipientName || ''),
  };
}

export default function RoundPaymentPanel({ onClosed, discountsOnly=false }: { onClosed?: () => Promise<void>; discountsOnly?:boolean }) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [prepared, setPrepared] = useState(false);
  const [receiptDrafts,setReceiptDrafts]=useState<Record<string,string>>({});
  const [drafts, setDrafts] = useState<Record<string,string>>({});

  const load = async (roundId = snapshot?.roundId) => {
    setBusy(true); setError(''); setPrepared(false); setDrafts({}); setReceiptDrafts({}); setNotice('');
    try { setSnapshot(await readSnapshot(roundId)); }
    catch (e) { setSnapshot(null); setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };
  useEffect(() => { void load(); }, []);

  const groups = useMemo(() => groupRoundOrders(snapshot?.orders || []).sort((a,b) => (a.entries[0].customerName || '').localeCompare(b.entries[0].customerName || '', 'ro')), [snapshot]);
  const discountTotal = groups.reduce((sum,g) => sum+g.discountBani,0);
  const total = groups.reduce((sum,g) => sum+g.totalBani,0);
  const paid = groups.reduce((sum,g) => sum+g.paidBani,0);
  const remaining = total-paid;
  const previews = groups.map(g=>previewGroupDiscount(g,drafts[g.key]));
  const pendingCount = Object.keys(drafts).length;
  const previewDiscount = previews.reduce((sum,g)=>sum+g.discountBani,0);
  const previewTotal = previews.reduce((sum,g)=>sum+g.totalBani,0);
  const canEdit = (g:typeof groups[number]) => !!snapshot?.closed && g.entries.some(o=>!o.paid&&receivedOrderBani(o)===0);
  const supplierReady = !!snapshot?.orders.length && snapshot.orders.every(o=>o.supplierConfirmedKey===supplierSignature(o));
  const canReceive = !!snapshot?.closed && (snapshot.roundId!==snapshot.activeRoundId||snapshot.released);
  const validDrafts = pendingCount>0 && Object.keys(drafts).every(key=>groups.some(g=>g.key===key&&canEdit(g)&&previewGroupDiscount(g,drafts[key]).valid));
  const payable = groups.filter(g => g.totalBani > g.paidBani);
  const message = snapshot && prepared && snapshot.closed && snapshot.paymentLink && payable.length ? [
    '🥜 Bunătăți împreună cu Valera', snapshot.label, '',
    '✅ Comanda a fost confirmată cu vânzătorul. Vă rog să achitați următoarele sume:',
    ...payable.map((g,i) => `${i+1}. ${(g.entries[0].customerName || 'Client').replace(/\s+/g,' ').trim()} — ${money(g.totalBani-g.paidBani)} lei`),
    '', `Total de încasat: ${money(remaining)} lei`, '',
    '💳 Achitare prin MIA:', snapshot.paymentLink,
    'Deschideți linkul, verificați beneficiarul și introduceți suma indicată lângă numele vostru. Mulțumesc!',
  ].join('\n') : '';

  const signature = (s: Snapshot) => paymentSnapshotSignature(s.orders);
  const saveDiscount = async (keys: string[]) => {
    if (!snapshot || busy || !keys.length || !snapshot.closed) return;
    setBusy(true); setError(''); setPrepared(false); setNotice('');
    try {
      const fresh = await readSnapshot(snapshot.roundId);
      const currentGroups = groupRoundOrders(fresh.orders);
      if (!fresh.closed || fresh.roundId !== snapshot.roundId || keys.some(key=>{const before=groups.find(g=>g.key===key),after=currentGroups.find(g=>g.key===key);return !before||!after||paymentSnapshotSignature(before.entries)!==paymentSnapshotSignature(after.entries);})) {
        setSnapshot(fresh); throw new Error('Lista s-a modificat. Verifică reducerile introduse și salvează din nou.');
      }
      const changed = keys.flatMap(key=>{
        const group=currentGroups.find(g=>g.key===key);
        if (!group || !group.entries.some(o=>!o.paid&&receivedOrderBani(o)===0) || drafts[key]===undefined) throw new Error('Reducerea nu poate fi modificată pentru această comandă.');
        const value=parseDiscountLei(drafts[key]);
        if (value===null) throw new Error('Introdu o reducere validă în lei, cu maximum 2 zecimale.');
        return allocateGroupDiscount(group.entries,value).filter(u=>orderDiscountBani(group.entries.find(o=>o.id===u.id)!)!==u.discountBani);
      });
      if (changed.length) await updateOrdersWithHistory(changed.map(u=>({path:`groupOrders/${u.id}`,data:{discountBani:u.discountBani},expectedUpdateTime:fresh.orders.find(o=>o.id===u.id)?._updateTime})),'Reducere');
      const saved=await readSnapshot(snapshot.roundId);
      setSnapshot(saved);
      const savedGroups=groupRoundOrders(saved.orders);
      if(saved.roundId!==snapshot.roundId || keys.some(key=>savedGroups.find(g=>g.key===key)?.discountBani!==parseDiscountLei(drafts[key]))) throw new Error('Reducerea nu a fost confirmată în baza de date. Verifică lista și încearcă din nou.');
      setDrafts(prev=>{const next={...prev};keys.forEach(key=>delete next[key]);return next;});
      setNotice('Reducerile au fost salvate. Totalul final și restul de achitat au fost recalculate.');
      try { await onClosed?.(); } catch {}
    } catch(e) {setError(e instanceof Error ? e.message : String(e));}
    finally {setBusy(false);}
  };
  const changePayment = async (key:string, mode:'partial'|'full'|'reset') => {
    if (!snapshot || busy || Object.keys(drafts).length) return;
    setBusy(true);setError('');setNotice('');setPrepared(false);
    try {
      const fresh=await readSnapshot(snapshot.roundId);
      const group=groupRoundOrders(fresh.orders).find(g=>g.key===key);
      const previous=groups.find(g=>g.key===key);
      if (!group || !previous || fresh.roundId!==snapshot.roundId || paymentSnapshotSignature(group.entries)!==paymentSnapshotSignature(previous.entries)) {
        setSnapshot(fresh);throw new Error('Lista s-a modificat. Verifică din nou înainte de confirmare.');
      }
      if(!fresh.closed || (mode!=='reset'&&fresh.roundId===fresh.activeRoundId&&!fresh.released)) throw new Error('Confirmă sumele finale înainte de înregistrarea încasărilor.');
      const addition=mode==='partial'?parseDiscountLei(receiptDrafts[key]||''):0;
      if(addition===null||mode==='partial'&&addition<=0)throw new Error('Introdu suma transferului primit.');
      const target=mode==='reset'?0:mode==='full'?group.totalBani:group.paidBani+addition;
      const allocations=allocateReceipt(group.entries,target);
      if(!window.confirm(mode==='reset'?'Anulezi toate încasările înregistrate pentru acest client?':`Confirmi încasarea de ${money(target-group.paidBani)} lei?`))return;
      await updateOrdersWithHistory(allocations.map(a=>({path:`groupOrders/${a.id}`,data:{paid:a.paid,receivedBani:a.receivedBani},expectedUpdateTime:fresh.orders.find(o=>o.id===a.id)?._updateTime})),mode==='reset'?'Anulare încasări':'Încasare');
      setSnapshot(await readSnapshot(snapshot.roundId));setReceiptDrafts(prev=>{const next={...prev};delete next[key];return next;});setNotice('Încasările au fost actualizate.');
      try {await onClosed?.();}catch{}
    }catch(e){setError(e instanceof Error?e.message:String(e));}
    finally{setBusy(false);}
  };
  const prepare = async () => {
    if (!snapshot || busy || snapshot.roundId!==snapshot.activeRoundId) return;
    if (Object.keys(drafts).length) {setError('Salvează toate reducerile înainte de confirmare.');return;}
    setBusy(true);setError('');setPrepared(false);setNotice('');
    try {
      let fresh = await readSnapshot();
      if (fresh.roundId !== snapshot.roundId) { setSnapshot(fresh); throw new Error('Runda activă s-a schimbat. Verifică lista nouă.'); }
      if (!fresh.paymentLink) throw new Error('Salvează mai întâi linkul MIA oficial, generat de bancă.');
      if (!fresh.orders.length) throw new Error('Nu există comenzi în această rundă.');
      if(fresh.orders.some(o=>o.supplierConfirmedKey!==supplierSignature(o)))throw new Error('Verifică și confirmă toate produsele în secțiunea Furnizor înainte de achitare.');
      if (signature(fresh) !== signature(snapshot)) { setSnapshot(fresh); throw new Error('Comenzile sau plățile s-au modificat. Verifică lista actualizată înainte de confirmare.'); }
      if (!fresh.closed) throw new Error('Închide mai întâi perioada în Program. Acest pas oprește doar comenzile noi.');
      if (!window.confirm('Confirmi că produsele și reducerile individuale sunt finale? Colegii vor putea vedea suma lor în bot. Mesajele se trimit numai după ce apeși separat Trimite sumele.')) return;
      await updateDocument(fresh.paymentPath,{paymentReleaseRoundId:fresh.roundId,paymentReleaseHash:fresh.releaseHash});
      const published=await readSnapshot();
      setSnapshot(published);
      if(!published.released||signature(published)!==signature(fresh))throw new Error('Lista s-a schimbat înainte de confirmare. Verifică și confirmă din nou.');
      setPrepared(true);setNotice('Sumele finale au fost confirmate. Poți trimite mesaje individuale în Telegram.');
      try { await onClosed?.(); } catch { /* Lista proprie este deja actualizată. */ }
    } catch(e) {setError(e instanceof Error ? e.message : String(e));}
    finally {setBusy(false);}
  };

  const copy = async () => {
    try { await navigator.clipboard.writeText(message);setNotice('Mesaj copiat. Lipește-l în grupul Viber.'); }
    catch { setError('Nu am putut copia automat. Selectează textul din caseta mesajului.'); }
  };
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({text:message});
      else await copy();
    } catch(e) { if (!(e instanceof DOMException && e.name==='AbortError')) setError('Distribuirea nu a reușit. Folosește Copiază mesajul.'); }
  };
  const saveQr = () => {
    const svg=document.querySelector('#round-payment-qr svg');
    if(!svg) {setError('QR indisponibil. Folosește linkul MIA.');return;}
    const xml=new XMLSerializer().serializeToString(svg);
    const url=URL.createObjectURL(new Blob([xml],{type:'image/svg+xml;charset=utf-8'}));
    const img=new Image();
    img.onload=()=>{const canvas=document.createElement('canvas');canvas.width=720;canvas.height=720;const ctx=canvas.getContext('2d');if(!ctx){URL.revokeObjectURL(url);return;}ctx.fillStyle='#fff';ctx.fillRect(0,0,720,720);ctx.drawImage(img,0,0,720,720);URL.revokeObjectURL(url);canvas.toBlob(blob=>{if(!blob)return;const a=document.createElement('a');const file=URL.createObjectURL(blob);a.href=file;a.download='achitare-mia.png';a.click();window.setTimeout(()=>URL.revokeObjectURL(file),10000);},'image/png');};
    img.onerror=()=>{URL.revokeObjectURL(url);setError('Nu am putut exporta QR-ul. Folosește linkul.');};img.src=url;
  };

  return <section className="space-y-4">
    {snapshot && <label className="block rounded-2xl border bg-white p-3 text-xs font-semibold">Runda<select className="mt-1 h-11 w-full rounded-xl border bg-white px-3 text-sm" disabled={busy} value={snapshot.roundId} onChange={e=>{if(Object.keys(drafts).length&&!window.confirm('Schimbi runda fără a salva reducerile?'))return;void load(e.target.value);}}>{snapshot.rounds.map(r=><option key={r.id} value={r.id}>{r.label}{r.id===snapshot.activeRoundId?(snapshot.activeRoundClosed?' · Închisă':' · Activă'):' · Istoric'}</option>)}</select></label>}
    <div className="rounded-[28px] bg-gradient-to-br from-[#173d2c] to-[#315b32] p-5 text-white">
      <div className="flex items-center justify-between gap-3"><WalletCards className="size-7"/><span className="rounded-full bg-white/15 px-3 py-1 text-xs">{snapshot ? snapshot.closed ? snapshot.released?'Sume confirmate':'Comenzi închise · sume neconfirmate' : 'Comenzi deschise' : 'Se încarcă'}</span></div>
      <p className="mt-4 text-sm text-white/75">{snapshot?.label || 'Runda curentă'} · Rest de încasat</p>
      <strong className="block text-3xl tabular-nums">{money(previewTotal-paid)} lei</strong>
      <div className="mt-4 grid grid-cols-2 gap-3 border-t border-white/20 pt-4"><div><p className="text-xs text-white/70">Total inițial</p><strong>{money(total+discountTotal)} lei</strong></div><div><p className="text-xs text-white/70">Reduceri</p><strong>{money(previewDiscount)} lei</strong></div><div><p className="text-xs text-white/70">Total final</p><strong>{money(previewTotal)} lei</strong></div><div><p className="text-xs text-white/70">Achitat</p><strong>{money(paid)} lei</strong></div></div>
      {pendingCount>0&&<p role="status" className="mt-3 rounded-xl bg-white/15 p-2 text-xs">Previzualizare · {pendingCount} modificări nesalvate. Totalul salvat: {money(total)} lei. {!validDrafts&&'Verifică valorile reducerilor.'}</p>}
    </div>
    {snapshot&&snapshot.roundId===snapshot.activeRoundId&&<div className="rounded-2xl border bg-white p-3 text-sm space-y-2"><p className="font-semibold">{discountsOnly?'Reducerile rămân editabile':'Verificare înainte de achitare'}</p><p>{snapshot.closed?'✅':'○'} 1. Comenzi noi oprite <Link className="underline" to="/admin/program">Rundă</Link></p><p>2. Reduceri individuale {discountsOnly?'(aici)':<Link className="underline" to="/admin/reduceri">Editează</Link>}</p><p>{supplierReady?'✅':'○'} 3. Cantități disponibile <Link className="underline" to="/admin/furnizor">Furnizor</Link></p><p>{snapshot.released&&!pendingCount?'✅':'○'} 4. Confirmă sumele, apoi trimite în Telegram</p>{!snapshot.closed&&<p className="text-red-700">Închide runda înainte de salvarea reducerilor.</p>}</div>}
    {error && <p role="alert" className="rounded-2xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    {notice && <p role="status" className="rounded-2xl bg-[#e8f3df] p-3 text-sm">{notice}</p>}
    <div className="rounded-[24px] border bg-white p-4">
      <div className="flex items-center justify-between gap-2"><h2 className="font-serif text-xl font-semibold">{discountsOnly?'Reduceri pe coleg':'Lista de achitare'}</h2><Button variant="outline" onClick={()=>{if(!pendingCount||window.confirm('Reîncarci fără a salva reducerile?'))void load();}} disabled={busy}><RefreshCw/> Actualizează</Button></div>
      <p className="mt-2 text-xs text-[#74837b]">O singură poziție per telefon și rundă. Plățile deja înregistrate se scad. Reducerile se recalculează imediat și rămân modificabile înainte și după furnizor. Salvează înainte de a continua.</p>
      {pendingCount>0&&<Button type="button" className="mt-3 w-full bg-[#173d2c]" disabled={busy||!validDrafts} onClick={()=>void saveDiscount(Object.keys(drafts))}>Salvează toate reducerile ({pendingCount})</Button>}
      <div className="manager-payment-grid mt-4">{groups.map(g=>{
        const draft=drafts[g.key];
        const preview=previewGroupDiscount(g,draft);
        const {locked,max,valid}=preview;
        return <div key={g.key} className="min-w-0 space-y-3 rounded-2xl border bg-[#f7faf4] p-4">
          <div className="flex justify-between gap-2"><strong className="break-words">{g.entries[0].customerName || 'Client'}</strong><span className="text-xs text-[#74837b]">{g.paid ? 'Achitat integral' : g.paidBani ? `Achitat: ${money(g.paidBani)} lei` : 'Neachitat'}</span></div>
          <div className="grid grid-cols-3 gap-2 text-xs"><div>Total inițial<strong className="block text-sm">{money(g.grossBani)} lei</strong></div><div>Reducere<strong className="block text-sm text-[#315b32]">−{money(preview.discountBani)} lei</strong></div><div>Total final<strong className="block text-sm">{money(preview.totalBani)} lei</strong></div></div>
          <div className="manager-pay-actions"><label className="min-w-0 flex-1 text-xs font-semibold">Reducere (lei)<input className="mt-1 h-11 w-full rounded-xl border bg-[#f7faf4] px-3 text-base" inputMode="decimal" value={draft ?? (g.discountBani/100).toFixed(2)} disabled={busy||!canEdit(g)} onChange={e=>{setPrepared(false);setDrafts(prev=>({...prev,[g.key]:e.target.value}));}}/></label><Button type="button" variant="outline" disabled={busy||!canEdit(g)||draft===undefined||!valid} onClick={()=>void saveDiscount([g.key])}>Salvează</Button>{draft!==undefined&&<Button type="button" variant="ghost" disabled={busy} onClick={()=>setDrafts(prev=>{const next={...prev};delete next[g.key];return next;})}>Anulează</Button>}</div>
          {!valid&&<p className="text-xs text-red-600">Reducere permisă: {money(locked)} – {money(max)} lei.</p>}
          {snapshot?.closed&&!canEdit(g)&&<p className="text-xs text-[#74837b]">Reducerea este blocată pentru comenzile cu plăți deja înregistrate.</p>}
          <p className="text-sm font-semibold text-[#173d2c]">Rest de achitat: {money(preview.remainingBani)} lei {draft!==undefined&&valid&&<span className="ml-2 text-xs font-normal">Nesalvat · salvat: {money(g.totalBani-g.paidBani)} lei</span>}</p>
          {!discountsOnly&&canReceive&&!g.paid&&<div className="manager-pay-actions"><label className="text-xs font-semibold">Transfer primit (lei)<input inputMode="decimal" className="mt-1 h-11 w-full rounded-xl border bg-white px-3" value={receiptDrafts[g.key]||''} onChange={e=>setReceiptDrafts(prev=>({...prev,[g.key]:e.target.value}))}/></label><Button disabled={busy||!snapshot?.closed||Object.keys(drafts).length>0} onClick={()=>void changePayment(g.key,'partial')}>Înregistrează suma</Button></div>}
          {!discountsOnly&&canReceive&&!g.paid&&<Button className="w-full" disabled={busy||!snapshot?.closed||Object.keys(drafts).length>0} onClick={()=>void changePayment(g.key,'full')}><CheckCircle2/> Confirmă integral</Button>}
          {!discountsOnly&&g.paidBani>0&&<Button variant="outline" className="w-full" disabled={busy||Object.keys(drafts).length>0} onClick={()=>void changePayment(g.key,'reset')}>Anulează încasările</Button>}
        </div>;
      })}</div>
      {!groups.length && <p className="py-4 text-sm text-[#74837b]">Nu există comenzi în runda curentă.</p>}
      {discountsOnly ? <div className="mt-4 flex flex-wrap gap-3">{pendingCount>0?<p className="text-sm text-amber-700">Salvează reducerile înainte de a continua.</p>:<><Link className="underline" to="/admin/comenzi">Descarcă Excelul furnizorului</Link><Link className="underline" to="/admin/furnizor">Continuă la furnizor →</Link></>}</div> : <Button className="mt-4 h-auto min-h-12 w-full whitespace-normal bg-[#173d2c] py-3" disabled={busy || !snapshot || !snapshot.closed || !groups.length || !snapshot.paymentLink || !supplierReady || snapshot.roundId!==snapshot.activeRoundId || Object.keys(drafts).length>0} onClick={()=>void prepare()}><CheckCircle2/> {snapshot?.released?'Reconfirmă sumele finale':'Confirmă sumele finale pentru achitare'}</Button>}
      {!discountsOnly&&snapshot && snapshot.roundId!==snapshot.activeRoundId && <p className="mt-3 text-xs text-[#74837b]">Rundă istorică: poți gestiona achitările, dar nu genera un nou anunț pentru runda activă.</p>}
      {!discountsOnly&&snapshot && !snapshot.paymentLink && <p className="mt-3 text-xs text-[#a15328]">Pentru distribuire, configurează mai jos linkul MIA oficial. Nu folosim un link implicit.</p>}
    </div>
    {!discountsOnly&&snapshot?.released&&snapshot.roundId===snapshot.activeRoundId&&!pendingCount&&<TelegramNotices key={snapshot.releaseHash} paymentOnly/>}
    {!discountsOnly&&prepared && snapshot && <div className="space-y-4 rounded-[24px] border bg-white p-4">
      <h2 className="font-serif text-xl font-semibold">Mesaj pentru grupul Viber</h2>
      {message ? <><textarea aria-label="Mesaj de achitare" readOnly value={message} className="min-h-64 w-full rounded-2xl border bg-[#f7faf4] p-3 text-sm leading-6"/><div className="flex flex-wrap gap-2"><Button onClick={()=>void share()} className="bg-[#173d2c]"><Share2/> Distribuie în Viber</Button><Button variant="outline" onClick={()=>void copy()}><ClipboardCopy/> Copiază mesajul</Button></div><p className="text-xs text-[#74837b]">Alege grupul Viber din meniul iOS. Verifică lista din nou dacă ai modificat comenzi după confirmare.</p>
      <a href={snapshot.paymentLink} target="_blank" rel="noreferrer" className="block break-all text-sm font-semibold underline">Verifică linkul MIA</a>
      {snapshot.recipient && <p className="text-sm">Beneficiar configurat: {snapshot.recipient}</p>}
      {new TextEncoder().encode(snapshot.paymentLink).length <= 106 && <div className="flex flex-wrap items-center gap-3"><div id="round-payment-qr" className="size-32 rounded-xl border bg-white p-2"><SimpleQrCode value={snapshot.paymentLink} className="size-full" title="QR MIA"/></div><Button variant="outline" onClick={saveQr}>Salvează QR PNG</Button></div>}
      </> : <p className="text-sm">Nu mai există sume de încasat.</p>}
    </div>}
  </section>;
}
