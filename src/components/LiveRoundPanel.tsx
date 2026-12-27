import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, CalendarDays, Check, Clock, PackageCheck, ShoppingBag, Truck, WalletCards } from 'lucide-react';
import { gsap } from 'gsap';
import { formatKg } from '@/lib/collectiveKg';
import type { OrderSchedule } from '@/hooks/useOrderSchedule';
import { formatOrderDate } from '@/hooks/useOrderSchedule';

type Props = {schedule:OrderSchedule; roundLabel:string; countdown:string; loading:boolean; targetGrams?:number; totalGrams?:number; updatedAt?:string; reminder?:ReactNode; onCatalog:()=>void};
const steps = [
  {title:'Rundă deschisă', description:'Colegii își aleg bunătățile.', Icon:ShoppingBag},
  {title:'Confirmare furnizor', description:'Verificarea produselor și cantităților.', Icon:PackageCheck},
  {title:'De achitat', description:'Suma personală și MIA, după confirmare.', Icon:WalletCards},
  {title:'Comanda a sosit', description:'Managerul anunță când este gata de ridicare.', Icon:Truck},
];

export default function LiveRoundPanel({schedule,roundLabel,countdown,loading,targetGrams,totalGrams,updatedAt,reminder,onCatalog}:Props) {
  const ring = useRef<HTMLDivElement>(null);
  const hasGoal = typeof targetGrams==='number' && Number.isSafeInteger(targetGrams) && targetGrams>0;
  const hasWeight = typeof totalGrams==='number' && Number.isSafeInteger(totalGrams) && totalGrams>=0;
  const percent = hasGoal && hasWeight ? Math.min(100,Math.floor(totalGrams!*100/targetGrams!)) : undefined;
  const remaining = hasGoal && hasWeight ? Math.max(0,targetGrams!-totalGrams!) : undefined;
  const updated = updatedAt ? new Date(updatedAt) : undefined;
  const lastUpdated=updated && Number.isFinite(updated.getTime())
    ? new Intl.DateTimeFormat('ro-MD',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Chisinau'}).format(updated)
    : undefined;
  const hasSchedule=Boolean(schedule.roundId || schedule.roundLabel || schedule.dates.length);
  const status = loading?'Se verifică runda':!hasSchedule?'Runda nu este disponibilă':schedule.closed?'Colectarea este închisă':'Rundă deschisă';
  useEffect(()=>{
    const element=ring.current;
    if (!element || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const tween=gsap.fromTo(element,{rotateY:-12,scale:.93,opacity:.75},{rotateY:0,rotateX:0,scale:1,opacity:1,duration:.8,ease:'power3.out',clearProps:'transform,opacity'});
    return()=>{tween.kill();};
  },[hasGoal,hasWeight]);
  return <section className="atelier-live-layout" aria-label="Runda Live">
    <div className="atelier-live-hero">
      <div className="atelier-live-top"><span className="atelier-live-kicker">Runda Live</span><span className={'atelier-round-pill '+(!loading&&hasSchedule&&!schedule.closed?'is-open':'')}>{status}</span></div>
      <h2>Împreună,<span>mai aproape de prag.</span></h2>
      <p className="atelier-live-round">{hasSchedule ? roundLabel : 'Programul va fi anunțat de manager.'}</p>
      <div className="atelier-live-core">
        <div className="atelier-live-orbit">
          <div ref={ring} className={'atelier-live-ring '+(percent===undefined?'is-unknown':'')} style={{'--round-progress':(percent??0)+'%'} as CSSProperties}>
            <div className="atelier-live-ring-face" {...(percent===undefined?{}:{role:'progressbar','aria-label':'Prag colectiv în kilograme','aria-valuemin':0,'aria-valuemax':100,'aria-valuenow':percent,'aria-valuetext':formatKg(totalGrams!)+' din '+formatKg(targetGrams!)+' kg'})}>
              <strong>{hasWeight?formatKg(totalGrams!):'—'}</strong>
              <small>{hasGoal ? 'din '+formatKg(targetGrams!)+' kg' : 'kg publicați'}</small>
              <em>{percent===undefined?'Progres nedisponibil':percent===100?'Prag atins ✓':percent+'% din prag'}</em>
            </div>
          </div>
        </div>
        <div className="atelier-live-metrics">
          <div className="atelier-live-metric"><small>Mai sunt necesare</small><strong>{remaining===undefined?'—':formatKg(remaining)+' kg'}</strong><span>{remaining===undefined?'Așteptăm pragul și totalul rundei.':remaining===0?'Obiectivul a fost atins.':'Până la obiectivul colectiv'}</span></div>
          <div className="atelier-live-metric"><small><Clock size={15}/> {schedule.closed?'Termenul rundei':'Timp rămas'}</small><strong>{loading?'Se încarcă…':schedule.closed?(hasSchedule?'Închisă':'—'):countdown}</strong>{schedule.dates[0]&&<span><CalendarDays size={13}/> {formatOrderDate(schedule.dates[0])}{schedule.cutoffTime?' · ora '+schedule.cutoffTime:''}</span>}</div>
        </div>
      </div>
      {schedule.message&&<p className="atelier-live-message">{schedule.message}</p>}
      <p className="atelier-live-foot">{hasWeight&&lastUpdated?'Ultima publicare: '+lastUpdated+'. ':'Pragul și totalul sunt afișate numai când sunt disponibile pentru această rundă. '}Prag informativ în kg; fără reducere automată.</p>
      <div className="atelier-live-actions"><button type="button" className="atelier-live-primary" onClick={onCatalog}>Deschide catalogul <ShoppingBag size={17}/></button>{reminder}</div>
    </div>
    <aside className="atelier-live-timeline">
      <p className="atelier-live-kicker">Urmărește comanda</p><h2>De la alegere la livrare</h2>
      <p>Pașii procesului. Pentru starea propriei comenzi folosește codul tău.</p>
      <ol>{steps.map(({title,description,Icon},index)=>{
        const current=index===0&&hasSchedule&&!loading;
        return <li key={title} className={current?'is-first':''}><span className="atelier-live-dot">{current&&schedule.closed?<Check size={18}/>:<Icon size={19}/>}</span><div><h3>{index===0&&current&&schedule.closed?'Colectare încheiată':title}</h3><p>{index===0&&current&&schedule.closed?'Runda nu mai acceptă comenzi.':description}</p></div></li>;
      })}</ol>
      <Link className="atelier-live-status-link" to="/status"><PackageCheck size={18}/> Verifică statusul comenzii mele</Link>
      <a className="atelier-live-telegram" href="https://t.me/svbinace_bot" target="_blank" rel="noreferrer">Notificări în botul Telegram <ArrowUpRight size={15}/></a>
    </aside>
  </section>;
}
