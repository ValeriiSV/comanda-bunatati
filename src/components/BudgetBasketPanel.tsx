import { useMemo, useState, type CSSProperties } from 'react';
import { ArrowRight, ShoppingBag, Sparkles } from 'lucide-react';
import { buildBudgetBasket, type BudgetPreference, type BudgetCart } from '@/lib/budgetBasket';
import { quantityLabel, priceLabel, type Product } from '@/lib/products';

type Props = {products:Product[];cart:BudgetCart;loading:boolean;usingFallback:boolean;imageFor:(product:Product)=>string;fallbackImage:string;onAdd:(budgetBani:number,preference:BudgetPreference)=>void};
const money=(bani:number)=>new Intl.NumberFormat('ro-MD',{maximumFractionDigits:2}).format(bani/100)+' lei';
const preferences: {id:BudgetPreference;label:string}[] = [{id:'balanced',label:'Echilibrat'},{id:'nuts',label:'Mai multe nuci'},{id:'fruit',label:'Fructe uscate'}];
const presets=[200,350,500,750];

export default function BudgetBasketPanel({products,cart,loading,usingFallback,imageFor,fallbackImage,onAdd}:Props) {
  const [budget,setBudget]=useState(350);
  const [pref,setPref]=useState<BudgetPreference>('balanced');
  const plan=useMemo(()=>buildBudgetBasket(products,cart,budget*100,pref),[products,cart,budget,pref]);
  const progress=Math.min(100,plan.totalBani/(budget*100)*100);
  return <section className="atelier-budget-panel" aria-label="Coș inteligent">
    <header className="atelier-budget-intro"><div><p className="atelier-live-kicker">Coș inteligent</p><h2>Bugetul tău. <span>Bunătățile tale.</span></h2><p>Alege o sumă și preferințele. Îți propunem produse și gramaje din catalog, fără să depășim bugetul coșului.</p></div><div className="atelier-budget-photo"><img src="/products-ultra/mix-nuci-fructe-seminte.jpg" alt="Mix de nuci și fructe uscate"/><span><Sparkles size={16}/> Selecție personalizată</span></div></header>
    <div className="atelier-budget-grid">
      <div className="atelier-budget-controls">
        <label htmlFor="atelier-budget-amount" className="atelier-live-kicker">Buget total pentru coș</label>
        <div className="atelier-budget-value">{budget}<small> lei</small></div>
        <input id="atelier-budget-amount" className="atelier-budget-range" type="range" min="150" max="1500" step="25" value={budget} onChange={e=>setBudget(Number(e.target.value))} aria-valuetext={budget+' lei'}/>
        <div className="atelier-budget-limits"><span>150 lei</span><span>1.500 lei</span></div>
        <div className="atelier-budget-presets" aria-label="Bugete rapide">{presets.map(v=><button key={v} type="button" aria-pressed={budget===v} onClick={()=>setBudget(v)}>{v} lei</button>)}</div>
        <div className="atelier-budget-divider"/>
        <p className="atelier-live-kicker">Preferințe</p><div className="atelier-budget-options" aria-label="Preferințe produse">{preferences.map(({id,label})=><button type="button" key={id} aria-pressed={pref===id} onClick={()=>setPref(id)}>{label}</button>)}</div>
        <p className="atelier-budget-hint">Folosim prețul, gramajul minim și limitele disponibile ale fiecărui produs din catalog. {plan.currentBani>0?'Bugetul include și produsele deja în coș.':''}</p>
        {usingFallback&&<p className="atelier-budget-hint">Catalog local: prețurile și disponibilitatea se verifică la confirmarea comenzii.</p>}
      </div>
      <div className="atelier-budget-proposal">
        <p className="atelier-live-kicker"><Sparkles size={15}/> Propunere personalizată</p><h3>Selecția pentru tine</h3>
        <p className="atelier-budget-light">Produse adăugate la coș, nu înlocuite.</p>
        <div className="atelier-budget-items" aria-live="polite">
          {loading?<p>Se încarcă prețurile…</p>:plan.lines.length?plan.lines.map(({product,amount,costBani},index)=><article key={product.id} className="atelier-budget-product" style={{'--item-index':index} as CSSProperties}>
            <img src={imageFor(product)} alt="" loading="lazy" onError={e=>{if(e.currentTarget.getAttribute('src')!==fallbackImage)e.currentTarget.src=fallbackImage;}}/>
            <div><strong>{product.name}</strong><small>{quantityLabel(product,amount)} · {priceLabel(product)}</small></div><b>{money(costBani)}</b>
          </article>):<p className="atelier-budget-empty">{plan.currentBani>=budget*100?'Coșul tău a atins sau depășește bugetul. Mărește bugetul ori ajustează coșul.':'Nu există o cantitate minimă potrivită în buget. Schimbă suma sau preferințele.'}</p>}
        </div>
        {plan.currentBani>0&&<div className="atelier-budget-current"><span>În coș deja</span><b>{money(plan.currentBani)}</b></div>}
        <div className="atelier-budget-summary" aria-live="polite"><div><small>Total coș după adăugare</small><strong key={plan.totalBani}>{money(plan.totalBani)}</strong></div><span>{plan.totalBani>budget*100?'Peste buget cu '+money(plan.totalBani-budget*100):'Rămân '+money(plan.remainingBani)}</span></div>
        <div className="atelier-budget-meter" role="progressbar" aria-label="Buget utilizat" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)}><span style={{width:progress+'%'}}/></div>
        <button type="button" className="atelier-live-primary atelier-budget-add" disabled={loading||!plan.lines.length} onClick={()=>onAdd(budget*100,pref)}><ShoppingBag size={18}/> Adaugă propunerea în coș <ArrowRight size={17}/></button>
        <p className="atelier-budget-light atelier-budget-review">Verifici coșul înainte de trimiterea comenzii. Fără reduceri sau comenzi automate.</p>
      </div>
    </div>
  </section>;
}
