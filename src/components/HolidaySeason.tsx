import { useEffect, useState, type CSSProperties } from 'react';
import { Snowflake, Sparkles } from 'lucide-react';
import { holidaySeasonAt, type HolidaySeason } from '@/lib/holidaySeason';

const EFFECT_KEY = 'bunatati_holiday_effects_off_v1';

/** Decorative presentation only. No catalog, schedule or order state is modified. */
export function useHolidaySeason() {
  const [season, setSeason] = useState(() => holidaySeasonAt());
  useEffect(() => {
    const refresh = () => setSeason(holidaySeasonAt());
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  return season;
}

const flakes = Array.from({length: 30}, (_,i) => ({
  x: (i * 37.73 + 3.6) % 100,
  size: 2.2 + (i % 5) * 1.05,
  speed: 10.5 + ((i * 13) % 11) * 1.1,
  delay: -((i * 7.17) % 20),
  drift: (i % 2 === 0 ? 1 : -1) * (14 + (i * 7) % 44),
  opacity: .25 + (i % 4) * .12,
}));

function readEffectsOff() {
  try { return localStorage.getItem(EFFECT_KEY) === '1'; } catch { return false; }
}

function getReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function SleighArt() {
  return <div className="winter-sky" aria-hidden="true">
    <span className="winter-moon"/>
    <span className="winter-sky-star star-a"/><span className="winter-sky-star star-b"/>
    <span className="winter-sky-star star-c"/><span className="winter-sky-star star-d"/>
    <span className="winter-sky-star star-e"/>
    <div className="winter-ornament ornament-one"><i/></div>
    <div className="winter-ornament ornament-two"><i/></div>
    <svg className="winter-sleigh" viewBox="0 0 440 150" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="winter-sleigh-red" x1="38" y1="78" x2="169" y2="128" gradientUnits="userSpaceOnUse"><stop stopColor="#d17859"/><stop offset=".45" stopColor="#a43834"/><stop offset="1" stopColor="#642523"/></linearGradient>
        <linearGradient id="winter-deer-gold" x1="0" y1="0" x2="86" y2="100" gradientUnits="userSpaceOnUse"><stop stopColor="#fff0bc"/><stop offset="1" stopColor="#b88b4f"/></linearGradient>
        <linearGradient id="winter-sack" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#e6bc83"/><stop offset="1" stopColor="#9f6b3d"/></linearGradient>
        <g id="winter-reindeer">
          <path d="M13 54 Q29 42 49 52 L59 40 65 23 Q71 16 82 21 L91 26 88 34 76 36 69 48 63 65 Q48 76 25 69 L13 63Z" fill="url(#winter-deer-gold)" stroke="#f9df9d" strokeWidth="1.2"/>
          <path d="M14 55L4 48 8 61 18 63M27 67l-10 14-14 3m35-16 5 17 11 5m5-25 11 12 14-2m-14-23 14 11 10-4" stroke="#efcf8d" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/>
          <path d="M73 21L68 10 64 6m5 7 8-4m-6 7 13-10m-2 7 7-1m-24 9-8-3" stroke="#efcf8d" strokeWidth="2.5" strokeLinecap="round"/>
          <path d="M75 26l5-1" stroke="#5b412f" strokeWidth="2.5" strokeLinecap="round"/><circle cx="91" cy="29" r="2.2" fill="#c75643"/>
          <path d="M58 47L69 52" stroke="#a74135" strokeWidth="4"/><circle cx="63" cy="53" r="2.2" fill="#f8e6aa"/>
        </g>
      </defs>
      <path d="M0 112C42 104 68 113 94 110" stroke="#f2d899" strokeOpacity=".24" strokeWidth="1.5" strokeDasharray="3 8" strokeLinecap="round"/>
      <path d="M20 134h110c17 0 27-9 29-21" stroke="#ffdca1" strokeWidth="4" strokeLinecap="round"/><path d="M32 123v11m90-13-3 13" stroke="#cda867" strokeWidth="3"/>
      <path d="M35 76Q28 105 41 120l82 1c21-2 29-13 37-39l-25 12H62L48 71Z" fill="url(#winter-sleigh-red)" stroke="#f1d496" strokeWidth="1.8"/>
      <path d="M41 103q31 12 74 6t36-15M49 84l8 7m69 15 15-9" stroke="#f1c987" strokeWidth="1.5" strokeLinecap="round"/>
      <path d="M51 89Q36 69 47 49l9-10 13 2 6 15q14 17 10 33" fill="#b08450" stroke="#f5d9a1" strokeWidth="1.5"/>
      <path d="M46 52q14-8 29 1m-19-13-4-7m5 7 6-8" stroke="#f9d59d" strokeWidth="2" strokeLinecap="round"/>
      <rect x="42" y="71" width="23" height="19" rx="2" transform="rotate(-12 42 71)" fill="#385d48" stroke="#c7b176"/><path d="M53 69l3 19M40 79l23-5" stroke="#ead29a" strokeWidth="2"/>
      <path d="M82 91L91 61 108 58Q133 66 126 91" fill="#a94237" stroke="#f0ce93" strokeWidth="1.2"/>
      <path d="M86 85l37 1" stroke="#f0e1cf" strokeWidth="6" strokeLinecap="round"/><path d="M106 75l17 7 16-13" stroke="#a94237" strokeWidth="8" strokeLinecap="round"/><circle cx="140" cy="68" r="4" fill="#f3e3cc"/>
      <circle cx="104" cy="49" r="12" fill="#e9baa0"/><path d="M94 48q-8 9 0 17 10 8 21-5l-2-8-9 9-10-6" fill="#fff2dd"/>
      <path d="M89 44q3-22 21-20l16 9-9 6-10-4-12 12" fill="#b54f40" stroke="#e9b18b" strokeWidth="1.1"/>
      <path d="M88 45l23-5" stroke="#f9ead3" strokeWidth="5" strokeLinecap="round"/><circle cx="126" cy="33" r="5" fill="#fff2dd"/>
      <path d="M140 68Q180 58 214 69Q254 55 309 58Q344 43 375 47" stroke="#e9c98b" strokeWidth="1.7" strokeOpacity=".9"/>
      <g className="winter-deer near" transform="translate(194 43) rotate(-7 42 53)"><use href="#winter-reindeer"/></g>
      <g className="winter-deer far" transform="translate(310 27) rotate(-7 42 53)"><use href="#winter-reindeer"/></g>
      <g fill="#f4dfa7"><circle cx="171" cy="47" r="2.3"/><circle cx="294" cy="26" r="2"/><circle cx="410" cy="19" r="2.1"/><path d="M182 13v12m-6-6h12M286 111v10m-5-5h10M424 51v12m-6-6h12" stroke="#f5df9f" strokeWidth="1.5" strokeLinecap="round"/></g>
    </svg>
  </div>;
}

export default function HolidaySeasonBanner({season}:{season:HolidaySeason}) {
  const [off,setOff] = useState(readEffectsOff);
  const [reduced,setReduced] = useState(getReducedMotion);
  useEffect(() => {
    const mq=window.matchMedia('(prefers-reduced-motion: reduce)');
    const update=()=>setReduced(mq.matches);
    update();
    mq.addEventListener('change',update);
    return()=>mq.removeEventListener('change',update);
  },[]);
  const motionEnabled=!off&&!reduced;
  const toggle=()=>{
    const next=!off;
    setOff(next);
    try {
      if (next) localStorage.setItem(EFFECT_KEY,'1');
      else localStorage.removeItem(EFFECT_KEY);
    } catch { /* FX still work for the session */ }
  };
  return <div className={'atelier-winter-season '+(motionEnabled?'winter-motion-on':'winter-motion-off')}>
    <section className="winter-banner" aria-label="Ediția sărbătorilor de iarnă">
      <div className="winter-lights" aria-hidden="true">{Array.from({length:20},(_,i)=><i key={i} style={{'--light-index':i} as CSSProperties}/>)}</div>
      <div className="winter-banner-copy">
        <p className="winter-kicker"><Sparkles size={15}/> Ediția sărbătorilor</p>
        <h2>Sărbători cu gust<span>La mulți ani, {season.year}!</span></h2>
        <p>Un an nou cu sănătate, bucurie și bunătăți alături de cei dragi.</p>
        <button type="button" className="winter-effects-button" aria-pressed={motionEnabled} disabled={reduced} onClick={toggle}>
          <Snowflake size={15}/><span>{reduced?'Mișcare redusă':motionEnabled?'Oprește animațiile':'Pornește animațiile'}</span>
        </button>
      </div>
      <SleighArt/>
    </section>
    {motionEnabled&&<div className="winter-snow" aria-hidden="true">{flakes.map((f,i)=><span key={i} className="winter-flake" style={{'--flake-x':f.x+'vw','--flake-size':f.size+'px','--flake-duration':f.speed+'s','--flake-delay':f.delay+'s','--flake-drift':f.drift+'px','--flake-opacity':f.opacity} as CSSProperties}/>)}</div>}
  </div>;
}
