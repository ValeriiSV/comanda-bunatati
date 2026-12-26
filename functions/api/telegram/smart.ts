import {clean, lei, normalize, productLine} from './data';
import {quantityLabel, linePrice, type Product} from '../../../src/lib/products';
import {formatKg, validTargetGrams} from '../../../src/lib/collectiveKg';

export type Intent = {command:string;arg:string};
const fold=(s:string)=>normalize(s).replace(/[^a-z0-9,.\s-]/g,' ').replace(/\s+/g,' ').trim();
export function naturalIntent(raw:string,admin:boolean):Intent {
 const q=fold(raw);
 const found=(command:string,arg='')=>({command,arg});
 const code=raw.match(/\bCMD-[A-Z0-9]{6,14}\b/i);
 if(code)return found(admin&&/detalii|produse/.test(q)?'/detalii':'/status',code[0]);
 if(admin){
  if(/\b(cine nu a achitat|cine mai are de platit|datorii|restante|neachitate)\b/.test(q))return found('/datorii');
  if(/\b(lista (pentru |de )?furnizor|ce (mai )?comandam|centralizare|total produse)\b/.test(q))return found('/furnizor');
  if(/\b(incasari|incasat|rest de incasat|finante)\b/.test(q))return found('/finante');
  if(/\b(toate comenzile|lista comenzilor|comenzi active)\b/.test(q))return found('/comenzi');
  if(/\b(sumar|statistica)\b/.test(q))return found('/sumar');
 }
 if(/\b(prag|cate kg (mai )?(lipsesc|raman|trebuie)|cat mai lipseste|progres)\b/.test(q))return found('/prag');
 if(/\b(starea comenzii|unde e comanda|statusul comenzii|cand vine comanda|cind vine comanda)\b/.test(q))return found('/status');
 if(/\b(cand|cind|pana cand|pina cind|termen|program|runda|perioada|cate zile)\b/.test(q) && /\b(comanda|comenzi|inchide|deschide|runda|program|termen|perioada|zile)\b/.test(q))return found('/program');
 if(/\b(de achitat|de platit|am de dat|soldul|sold|datoria|comanda mea|comenzile mele|mia|am achitat|cat datorez)\b/.test(q))return found('/deachitat');
 if(/^(salut|buna|buna ziua|hello|hey|multumesc|mersi)[.! ]*$/.test(q))return found('/help');
 if(/^(catalog|produse|lista produse|lista preturi|preturi)$/.test(q))return found('/catalog');
 if(/\b\d+(?:[.,]\d+)?\s*(?:lei|mdl)\b/.test(q))return found('/buget',raw);
 if(/\b\d+(?:[.,]\d+)?\s*(?:kg|grame|gram|gr|g|ml|litri|litru|l|bucati|buc|borcane|borcan|cutii|cutie|pachete|pachet)\b/.test(q))return found('/calculeaza',raw);
 return found('/intreaba',raw);
}
const unitPattern='kg|grame|gram|gr|g|ml|litri|litru|l|bucati|buc|borcane|borcan|cutii|cutie|pachete|pachet';
const amountRegex=()=>new RegExp('\\b(\\d+(?:[.,]\\d+)?)\\s*('+unitPattern+')\\b','g');
function queryName(input:string){
 return fold(input).replace(/\b(cat|cit|costa|costul|pretul|pret|preturi|vreau|as|dori|aveti|ai|exista|aratami|arata|cauta|gaseste|recomanda|recomandari|produse|produs|pentru|de|la|imi|spune|te|rog|si|cu|pot|lua|cumpar|cumpara|total|aduna|calculeaza|estimare|este|sunt)\b/g,' ').replace(/\s+/g,' ').trim();
}
function matches(items:Product[],query:string){
 const q=queryName(query);
 if(!q)return [];
 const tokens=q.split(' ');
 const category=items.filter(p=>queryName(p.category)===q);
 if(category.length)return category;
 const names=items.filter(p=>tokens.every(w=>fold(clean(p.name)).split(/\s+/).some(t=>t===w||t.startsWith(w))));
 const exact=names.filter(p=>queryName(p.name)===q);
 if(exact.length)return exact;
 const prefix=names.filter(p=>queryName(p.name).startsWith(q+' '));
 if(prefix.length)return prefix;
 if(names.length)return names;
 return items.filter(p=>tokens.every(w=>fold(clean(p.category)).includes(w)));
}
const fallbackNote=(fallback:boolean)=>fallback?'\n⚠️ Catalog de rezervă: prețurile pot fi neactualizate.':'';
export function searchAnswer(items:Product[],query:string,fallback:boolean){
 const found=matches(items,query);
 if(!found.length)return 'Nu am găsit un produs pentru această întrebare. Încearcă „caju”, „cât costă migdale?” sau „500 g caju”. Pentru toate produsele: /catalog.'+fallbackNote(fallback);
 return ['🔎 Rezultate din catalog',...found.slice(0,12).map(productLine),found.length>12?'Mai multe: /cauta '+queryName(query):'',fallbackNote(fallback)].filter(Boolean).join('\n');
}
function quantity(number:number,unit:string):{amount:number;unit:string}{
 if(unit==='kg')return {amount:number*1000,unit:'g'};
 if(/^(g|gr|gram|grame)$/.test(unit))return {amount:number,unit:'g'};
 if(unit==='ml')return {amount:number,unit:'ml'};
 if(/^(l|litri|litru)$/.test(unit))return {amount:number*1000,unit:'ml'};
 if(unit.startsWith('borcan'))return {amount:number,unit:'borcan'};
 if(unit.startsWith('cuti')||unit.startsWith('pachet'))return {amount:number,unit:'pachet'};
 return {amount:number,unit:'buc'};
}
export function quoteAnswer(items:Product[],raw:string,fallback:boolean){
 const q=fold(raw.replace(/;/g,' și '));
 const pieces=q.split(/\s+(?:si|plus)\s+(?=\d+(?:[.,]\d+)?\s*(?:kg|g|gr|ml|l|buc|borcan|cutie|pachet))|\s*;\s*|,\s+(?=\d)/).filter(Boolean);
 if(pieces.length>8)return 'Calculează maximum 8 poziții odată.';
 const lines:string[]=[],errors:string[]=[]; let total=0;
 for(const part of pieces){
  const amounts=[...part.matchAll(amountRegex())];
  if(amounts.length!==1){errors.push('Indică produsul și o singură cantitate pentru fiecare poziție.');continue;}
  const a=amounts[0],x=quantity(Number(a[1].replace(',','.')),a[2]);
  const name=part.replace(a[0],' ').trim();
  const found=matches(items,name);
  if(found.length!==1){errors.push(found.length?'Precizează varianta: '+found.slice(0,6).map(p=>clean(p.name,90)).join(' / '):'Produs negăsit: '+clean(name,75));continue;}
  const p=found[0],unit=p.quantityUnit||'g';
  const valid=Number.isSafeInteger(x.amount)&&x.amount>0&&x.amount<=1000000 && x.unit===unit && x.amount%p.stepGrams===0;
  if(!valid){errors.push(clean(p.name,80)+': cantitatea trebuie să fie multiplu de '+quantityLabel(p,p.stepGrams)+'.');continue;}
  if(typeof p.stockLimit==='number'&&Number.isFinite(p.stockLimit)&&p.stockLimit>0&&x.amount>p.stockLimit){errors.push(clean(p.name,80)+': depășește limita din catalog.');continue;}
  const bani=Math.round(linePrice(p,x.amount)*100);
  if(!Number.isSafeInteger(bani)||bani<0){errors.push('Preț indisponibil pentru '+clean(p.name,80));continue;}
  total+=bani;lines.push('• '+clean(p.name,100)+' · '+quantityLabel(p,x.amount)+' = '+lei(bani));
 }
 if(errors.length)return ['🧮 Verifică lista',...lines,...errors.map(e=>'⚠️ '+e),'Nu am calculat totalul pentru o listă incompletă.',fallbackNote(fallback)].filter(Boolean).join('\n');
 return ['🧮 Calcul estimativ',...lines,'Total: '+lei(total),'Nu este o comandă; cantitățile și disponibilitatea se confirmă la plasare.',fallbackNote(fallback)].filter(Boolean).join('\n');
}
export function budgetAnswer(items:Product[],raw:string,fallback:boolean){
 const q=fold(raw),m=q.match(/\b(\d+(?:[.,]\d+)?)\s*(?:lei|mdl)\b/);
 const budget=m?Math.round(Number(m[1].replace(',','.'))*100):0;
 if(!Number.isSafeInteger(budget)||budget<=0||budget>10000000)return 'Scrie un buget în lei. Exemplu: „Ce pot lua de 200 lei?”';
 const category=q.replace(m![0],' ').replace(/\b(ce|pot|lua|cumpara|cumpar|vreau|as|dori|am|buget|pana|pina|sub|maxim|maximum|de|din|la|cu|lei|mdl|recomanda|imi|produse|pentru|ai|aratami|arata|gaseste|in)\b/g,' ').replace(/\s+/g,' ').trim();
 const pool=category?matches(items,category):items;
 const options=pool.map(p=>({p,bani:Math.round(linePrice(p,p.stepGrams)*100)})).filter(({p,bani})=>bani>0&&bani<=budget&&(typeof p.stockLimit !== 'number' || !Number.isFinite(p.stockLimit) || p.stockLimit<=0 || p.stockLimit >= p.stepGrams));
 // Each option is individually affordable, not an automatically combined basket.
 options.sort((a,b)=>b.bani-a.bani||a.p.name.localeCompare(b.p.name,'ro'));
 return ['💡 Opțiuni până la '+lei(budget),...(options.length?options.slice(0,8).map(({p,bani})=>'• '+clean(p.name,90)+' · '+quantityLabel(p,p.stepGrams)+' = '+lei(bani)):['Nu am găsit o cantitate minimă în acest buget.']),'Fiecare rând este o opțiune separată; nu am plasat nicio comandă.',fallbackNote(fallback)].filter(Boolean).join('\n');
}
export function countdown(now:string,deadline:string){
 const mins=(Date.parse(deadline+'Z')-Date.parse(now+'Z'))/60000;
 if(!Number.isFinite(mins)||mins<=0)return '';
 const days=Math.floor(mins/1440),hours=Math.floor(mins%1440/60),minutes=Math.floor(mins%60);
 return '⏳ Mai rămân: '+[days?days+' zile':'',hours?hours+' h':'',minutes?minutes+' min':''].filter(Boolean).join(' ');
}
export function progressAnswer(target:unknown,stats:Record<string,unknown>,schedule:Record<string,unknown>){
 if(!validTargetGrams(target))return 'Pragul colectiv în kg nu a fost stabilit pentru această rundă.';
 const label=clean(schedule.roundLabel);
 if(!label||stats.roundLabel!==schedule.roundLabel||!Number.isSafeInteger(stats.totalGrams)||Number(stats.totalGrams)<0)return '🎯 Prag colectiv: '+formatKg(target)+' kg\nProgresul acestei runde nu a fost încă publicat.';
 const grams=Number(stats.totalGrams),percent=Math.min(100,Math.floor(100*grams/target));
 const filled=Math.floor(percent/10);
 const date=typeof stats.updatedAt==='string'?new Date(stats.updatedAt):null;
 return ['🎯 Prag colectiv · '+label,'🟩'.repeat(filled)+'⬜'.repeat(10-filled)+' '+percent+'%',formatKg(grams)+' / '+formatKg(target)+' kg',grams>=target?'✅ Prag atins!':'Mai lipsesc: '+formatKg(target-grams)+' kg',date&&!Number.isNaN(+date)?'Ultima actualizare publicată: '+date.toLocaleString('ro-MD',{timeZone:'Europe/Chisinau'}):'Date publicate de administrator.','Pragul este informativ, fără reducere automată.'].join('\n');
}
