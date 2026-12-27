import { useEffect, useMemo, useRef, useState, type Dispatch, type PointerEvent, type SetStateAction } from 'react';
import { Link } from 'react-router-dom';
import { gsap } from 'gsap';
import { formatKg } from '@/lib/collectiveKg';
import {
  CalendarDays,
  BellRing,
  ChevronLeft,
  MessageCircle,
  CheckCircle2,
  ChevronRight,
  Clock,
  Heart,
  Minus,
  PackageCheck,
  Plus,
  RotateCcw,
  Search,
  ShoppingBag,
  Sparkles,
  Gauge,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import SimpleQrCode from '@/components/SimpleQrCode';
import SmartBasketCard from '@/components/SmartBasketCard';
import LiveRoundPanel from '@/components/LiveRoundPanel';
import BudgetBasketPanel from '@/components/BudgetBasketPanel';
import HolidaySeasonBanner, { useHolidaySeason } from '@/components/HolidaySeason';
import { applyBudgetBasket, buildBudgetBasket, type BudgetPreference } from '@/lib/budgetBasket';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { categories, linePrice, priceLabel, quantityLabel, type Category, type Product } from '@/lib/products';
import { getCategoryExperience, isNewProduct, recommendProducts } from '@/lib/catalogExperience';
import { useProducts, type ManagedProduct } from '@/hooks/useProducts';
import { formatOrderDate, useOrderSchedule, fetchCurrentOrderSchedule, type OrderSchedule } from '@/hooks/useOrderSchedule';
import { usePublicOrderMeta } from '@/hooks/usePublicOrderMeta';
import { useRoundKgGoal } from '@/hooks/useRoundKgGoal';
import { submitPublicOrder } from '@/lib/orderApi';
import { downloadOrderReminder, orderDeadline, REMINDER_KEY, reminderId } from '@/lib/orderReminders';
import './premium-catalog.css';
import './atelier-experience.css';
import './holiday-season.css';

type Cart = Record<string, number>;
type LastOrder = {
  orderCode: string;
  name: string;
  phone: string;
  cart: Cart;
  totalLei: number;
  createdAt: string;
};

const FAVORITES_KEY = 'bunatati_favorites_v1';
const LAST_ORDER_KEY = 'bunatati_last_order_v2';
const ORDER_HISTORY_KEY = 'bunatati_order_history_v1';

const LOCAL_PRODUCT_IMAGES = new Set([
  // Fotografii de prezentare pentru lista completă a furnizorului.
  'curmale-siwi','jackfruit-uscat','slaisuri-cocos','mix-nuci-fructe-seminte','mix-fructe-uscate','caise-ciocolata','smochine-ciocolata','inimioare-ciocolata-colorate',
  // Fotografii noi pregătite pentru Bunătăți — colecția noiembrie 2026.
  'alune-padure','miez-macadamia','caise-uscate-portocalii','caise-uscate-brune',
  'stafide-deschise','curmale-mazafati','smochine-uscate','mix-caju-rachitele',
  'migdale-ciocolata-lapte','mango-ciocolata',
  'alune-ciocolata-lapte','ananas-uscat','arahide-crude','banana-ciocolata','caju-fara-coaja-prajit','caju-prajit','caju',
  'caramel-sarat','cernosliv','cipsuri-banane','cipsuri-mere','cocos-ciocolata','cuburi-cocos','curmale-regale','curmale-tunis',
  'finic-nuci-ciocolata','fistic-american','macadamia-coaja','mango-uscat','martipan','marzotto-expresso-bar-grani','masline-cu-samburi',
  'miere-salcam','miez-fistic','migdale','mix-4-seminte','mix-bomboane','negresa-migdale','nuca-pecan',
  'nuci-braziliene','nuci-cedru','nuci-grecesti','olive-cu-samburi','prune-ciocolata','quinoa','rachitele','seminte-chia',
  'seminte-dovleac','seminte-floarea-soarelui','seminte-in-cafenii','seminte-susan','stafide-negre','ulei-olive-extra-virgin',
  'visina-suc-propriu','visina-uscata','zamos-uscat',
]);

// A product without its own verified photo must not display a different product.
// These placeholders are intentionally neutral until the correct photo is uploaded.
const PHOTO_UNAVAILABLE = `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="0 0 800 450">
  <rect width="800" height="450" fill="#eef3e9"/>
  <rect x="16" y="16" width="768" height="418" rx="28" fill="#f8faf5" stroke="#d5e2d0" stroke-width="3"/>
  <g stroke="#93a78e" stroke-width="12" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <rect x="341" y="83" width="118" height="95" rx="12"/>
    <circle cx="428" cy="109" r="12"/>
    <path d="m349 165 28-31 23 22 18-14 34 28"/>
  </g>
  <text x="400" y="243" font-family="Arial, sans-serif" font-size="28" font-weight="bold" fill="#315b32" text-anchor="middle">Fotografie indisponibilă</text>
  <text x="400" y="282" font-family="Arial, sans-serif" font-size="20" fill="#718371" text-anchor="middle">Imaginea produsului va fi actualizată</text>
</svg>`)}`;

function productImage(product: Product) {
  if (product.imageUrl && !product.imageUrl.startsWith('/products/')) return product.imageUrl;
  if (LOCAL_PRODUCT_IMAGES.has(product.id)) return `/products-ultra/${product.id}.jpg`;
  return PHOTO_UNAVAILABLE;
}

function productImageFallback(_product: Product) {
  return PHOTO_UNAVAILABLE;
}

function money(value: number) {
  return new Intl.NumberFormat('ro-MD', { maximumFractionDigits: 2 }).format(value);
}

function readFavorites() {
  try {
    const raw = localStorage.getItem(FAVORITES_KEY);
    return new Set<string>(raw ? JSON.parse(raw) : []);
  } catch {
    return new Set<string>();
  }
}

function readLastOrder(): LastOrder | null {
  try {
    const raw = localStorage.getItem(LAST_ORDER_KEY);
    return raw ? JSON.parse(raw) as LastOrder : null;
  } catch {
    return null;
  }
}

function readOrderHistory(): LastOrder[] {
  try {
    const raw = localStorage.getItem(ORDER_HISTORY_KEY);
    if (raw) return (JSON.parse(raw) as LastOrder[]).slice(0, 8);
    const last = readLastOrder();
    return last ? [last] : [];
  } catch {
    const last = readLastOrder();
    return last ? [last] : [];
  }
}

function useCountdown(value?: string, cutoffTime?: string) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const target = orderDeadline({ dates: value ? [value] : [], cutoffTime })?.getTime() || 0;
  if (!target) return 'Termenul va fi anunțat';
  const diff = target - now;
  if (diff <= 0) return 'Termen încheiat';
  const days = Math.floor(diff / 86400000);
  const hours = Math.floor((diff % 86400000) / 3600000);
  const minutes = Math.floor((diff % 3600000) / 60000);
  if (days > 0) return `${days} zile ${hours} ore`;
  if (hours > 0) return `${hours} ore ${minutes} min`;
  return `${Math.max(1, minutes)} min`;
}

function ReminderButton({ schedule }: { schedule: OrderSchedule }) {
  const id = reminderId(schedule);
  const [active, setActive] = useState(() => Boolean(id && localStorage.getItem(REMINDER_KEY) === id));

  useEffect(() => {
    const sync = () => setActive(Boolean(id && localStorage.getItem(REMINDER_KEY) === id));
    sync();
    window.addEventListener('bunatati-reminder-changed', sync);
    return () => window.removeEventListener('bunatati-reminder-changed', sync);
  }, [id]);

  const activate = async () => {
    if (!id || !downloadOrderReminder(schedule)) return;
    localStorage.setItem(REMINDER_KEY, id);
    setActive(true);
    window.dispatchEvent(new Event('bunatati-reminder-changed'));
    if ('Notification' in window && Notification.permission === 'default') {
      try { await Notification.requestPermission(); } catch { /* calendar reminder remains active */ }
    }
  };

  return (
    <button type="button" onClick={activate} className={`mt-3 inline-flex items-center gap-2 rounded-full px-3 py-2 text-xs font-bold transition ${active ? 'bg-[#dcefd2]/85 text-[#315b32]' : 'bg-[#173d2c]/8 text-[#315b32] hover:bg-[#173d2c]/13'}`}>
      <BellRing className="size-3.5" /> {active ? 'Reminder activat ✓' : 'Amintește-mi'}
    </button>
  );
}

function useDeadlineNotifications(schedule: OrderSchedule) {
  useEffect(() => {
    const check = () => {
      const id = reminderId(schedule);
      const deadline = orderDeadline(schedule);
      if (!id || !deadline || localStorage.getItem(REMINDER_KEY) !== id || !('Notification' in window) || Notification.permission !== 'granted') return;
      const remaining = deadline.getTime() - Date.now();
      if (remaining <= 0) return;
      const thresholds = [
        { key: '2h', ms: 2 * 60 * 60 * 1000, title: 'Ultimele 2 ore pentru comandă', body: 'Verifică rapid coșul și trimite comanda.' },
        { key: '24h', ms: 24 * 60 * 60 * 1000, title: 'Comanda se închide mâine', body: 'Nu uita să alegi bunătățile preferate.' },
      ];
      const due = thresholds.find(({ key, ms }) => remaining <= ms && localStorage.getItem(`${REMINDER_KEY}_${id}_${key}`) !== 'sent');
      if (!due) return;
      try {
        new Notification(due.title, { body: due.body, icon: '/valera-logo.svg?v=7', tag: `bunatati-${id}-${due.key}` });
        thresholds.filter(({ ms }) => remaining <= ms).forEach(({ key }) => localStorage.setItem(`${REMINDER_KEY}_${id}_${key}`, 'sent'));
      } catch { /* calendar alerts still work when browser notifications are unavailable */ }
    };
    check();
    const timer = window.setInterval(check, 30000);
    window.addEventListener('bunatati-reminder-changed', check);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('bunatati-reminder-changed', check);
    };
  }, [schedule]);
}

function currentRoundLabel(schedule: OrderSchedule, publicLabel: string) {
  if (schedule.roundLabel) return schedule.roundLabel;
  if (schedule.dates[0]) {
    const [year, month] = schedule.dates[0].split('-').map(Number);
    const label = new Intl.DateTimeFormat('ro-MD', { month: 'long' }).format(new Date(year, month - 1, 1));
    return `Comanda #${String(month).padStart(2, '0')} · ${label.charAt(0).toUpperCase()}${label.slice(1)}`;
  }
  if (publicLabel) return publicLabel;
  const now = new Date();
  const label = new Intl.DateTimeFormat('ro-MD', { month: 'long' }).format(now);
  return `Comanda #${String(now.getMonth() + 1).padStart(2, '0')} · ${label.charAt(0).toUpperCase()}${label.slice(1)}`;
}

function glassMove(event: PointerEvent<HTMLElement>) {
  const rect = event.currentTarget.getBoundingClientRect();
  const x = ((event.clientX - rect.left) / rect.width) * 100;
  const y = ((event.clientY - rect.top) / rect.height) * 100;
  event.currentTarget.style.setProperty('--glass-x', `${x}%`);
  event.currentTarget.style.setProperty('--glass-y', `${y}%`);
  if (event.pointerType === 'mouse' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    event.currentTarget.style.setProperty('--tilt-x', `${(50 - y) * .105}deg`);
    event.currentTarget.style.setProperty('--tilt-y', `${(x - 50) * .105}deg`);
  }
}

function resetTilt(event: PointerEvent<HTMLElement>) {
  event.currentTarget.style.removeProperty('--tilt-x');
  event.currentTarget.style.removeProperty('--tilt-y');
  event.currentTarget.style.removeProperty('--glass-x');
  event.currentTarget.style.removeProperty('--glass-y');
}

function scrollCatalog() {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.getElementById('catalog-selectie')?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
}

const HERO_FEATURES = ['caju', 'mango-uscat', 'miere-salcam'];

function PremiumProductStage({ products, onChoose }: { products: ManagedProduct[]; onChoose: (p: Product) => void }) {
  const featured = HERO_FEATURES.map(id => products.find(p => p.id === id)).filter((p): p is ManagedProduct => Boolean(p));
  const [index, setIndex] = useState(0);
  const photo = useRef<HTMLImageElement>(null);
  const floating = useRef<HTMLButtonElement>(null);
  const activeIndex = featured.length ? index % featured.length : 0;
  const product = featured[activeIndex];
  useEffect(() => {
    if (!photo.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(photo.current, {opacity:.6, scale:1.12}, {opacity:1,scale:1.055,duration:.65,ease:'power3.out'});
      gsap.fromTo(floating.current, {opacity:.7,y:10}, {opacity:1,y:0,duration:.5,ease:'power2.out'});
    });
    return () => ctx.revert();
  }, [product?.id]);
  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const r = event.currentTarget.getBoundingClientRect();
    const x = (r.left + r.width / 2 - event.clientX) / 25;
    const y = (r.top + r.height / 2 - event.clientY) / 25;
    gsap.to(photo.current,{x,y,duration:.65,overwrite:'auto'});
    gsap.to(floating.current,{x:-x*.55,y:-y*.55,duration:.65,overwrite:'auto'});
  };
  if (!product) return <div className="atelier-vitrine atelier-vitrine-empty" aria-hidden="true"/>;
  return <div className="atelier-vitrine" onPointerMove={move} onPointerLeave={() => {
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) gsap.to([photo.current,floating.current],{x:0,y:0,duration:.55,overwrite:'auto'});
  }}>
    <img ref={photo} key={product.id} src={productImage(product)} alt={product.name} className="atelier-vitrine-image" onError={event=>{const fallback=productImageFallback(product);if(event.currentTarget.getAttribute('src')!==fallback) event.currentTarget.src=fallback;}} />
    <button ref={floating} type="button" className="atelier-feature-label" onClick={() => onChoose(product)} aria-label={'Vezi '+product.name+' în catalog'}>
      <small>În vitrină</small><strong>{product.name}</strong><b>{priceLabel(product)}</b>
    </button>
    {featured.length>1 && <div className="atelier-carousel">
      <button type="button" onClick={()=>setIndex((activeIndex+featured.length-1)%featured.length)} aria-label="Produsul anterior"><ChevronLeft/></button>
      <span aria-live="polite">{activeIndex+1} / {featured.length}</span>
      <button type="button" onClick={()=>setIndex((activeIndex+1)%featured.length)} aria-label="Produsul următor"><ChevronRight/></button>
    </div>}
  </div>;
}

function ScheduleNotice({ schedule }: { schedule: OrderSchedule }) {
  const countdown=useCountdown(schedule.dates[0],schedule.cutoffTime);
  return <div className="atelier-status-panel">
    <span className="atelier-clock"><CalendarDays aria-hidden="true"/></span>
    <div className="min-w-0 flex-1">
      <p className="atelier-status-label">{schedule.closed ? 'Comandă închisă' : 'Termenul rundei'}</p>
      <h3>{schedule.closed ? 'Runda s-a încheiat' : countdown + (schedule.dates[0] ? ' rămase' : '')}</h3>
      {schedule.dates.length > 0 && <p className="atelier-status-date">{schedule.dates.map((d,i)=>formatOrderDate(d)+(i===0&&schedule.cutoffTime ? ' · ora '+schedule.cutoffTime : '')).join(' / ')}</p>}
      {schedule.message && <p className="atelier-status-message">{schedule.message}</p>}
      {!schedule.closed && schedule.dates.length > 0 && <ReminderButton schedule={schedule}/>}
    </div>
  </div>;
}

function AtelierGoal({totalGrams,targetGrams}:{totalGrams:number;targetGrams:number}) {
  const percent=Math.min(100,Math.max(0,Math.floor(totalGrams*100/targetGrams)));
  const fill=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if (!fill.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const tween=gsap.fromTo(fill.current,{scaleX:0},{scaleX:1,duration:1.1,ease:'power3.out'});
    return ()=>{tween.kill();};
  },[targetGrams]);
  return <section className="atelier-status-panel atelier-goal">
    <div className="atelier-donut" style={{background:'conic-gradient(#bd9560 '+percent+'%, #eee8dd 0)'}}><span>{percent}%</span></div>
    <div className="min-w-0 flex-1">
      <p className="atelier-status-label">Prag colectiv</p>
      <div className="atelier-goal-title"><h3>{formatKg(totalGrams)} din {formatKg(targetGrams)} kg</h3><b>{totalGrams>=targetGrams ? 'Prag atins ✓' : 'Mai lipsesc '+formatKg(targetGrams-totalGrams)+' kg'}</b></div>
      <div role="progressbar" aria-label="Progresul rundei în kilograme" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="atelier-meter"><div ref={fill} style={{width:percent+'%'}}/></div>
      <p className="atelier-status-date">Ultimul total publicat de manager. Fără reducere automată.</p>
    </div>
  </section>;
}

function CartPanel({ cart, setCart, products, schedule, lastOrder, onSubmitted }: {
  cart: Cart;
  setCart: Dispatch<SetStateAction<Cart>>;
  products: Product[];
  schedule: OrderSchedule;
  lastOrder: LastOrder | null;
  onSubmitted: (order: LastOrder) => void;
}) {
  const [name, setName] = useState(lastOrder?.name || '');
  const [phone, setPhone] = useState(lastOrder?.phone || '');
  const [sending, setSending] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState('');
  const lines = products.filter((product) => cart[product.id] > 0);
  const total = lines.reduce((sum, product) => sum + linePrice(product, cart[product.id]), 0);
  const recommendations = useMemo(() => recommendProducts(products, cart, 2), [products, cart]);

  const change = (id: string, delta: number) => {
    const product = products.find((candidate) => candidate.id === id);
    setCart((current) => ({ ...current, [id]: Math.min(product?.stockLimit || Number.MAX_SAFE_INTEGER, Math.max(0, (current[id] || 0) + delta)) }));
  };

  const submit = async () => {
    if (!name.trim() || !phone.trim() || !lines.length || sending || schedule.closed) return;
    setSending(true);
    setSubmitError('');
    setSuccess(null);

    const orderCode = `CMD-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    const snapshot = { ...cart };
    try {
      const currentSchedule = await fetchCurrentOrderSchedule();
      if (currentSchedule.closed || !currentSchedule.roundId || currentSchedule.roundId !== schedule.roundId) {
        setSubmitError('Runda s-a închis sau s-a schimbat. Reîncarcă pagina și verifică programul.');
        return;
      }
      await submitPublicOrder({
        orderCode,
        customerName: name.trim(),
        phone: phone.trim(),
        totalBani: Math.round(total * 100),
        scheduledOrderDates: currentSchedule.dates,
        roundId: currentSchedule.roundId,
        roundLabel: currentSchedule.roundLabel || '',
        roundSequence: currentSchedule.roundSequence || 1,
        items: lines.map((product) => ({
          productId: product.id,
          productName: product.name,
          category: product.category,
          grams: cart[product.id],
          quantityUnit: product.quantityUnit || 'g',
          lineTotalBani: Math.round(linePrice(product, cart[product.id]) * 100),
        })),
      });
      const saved: LastOrder = {
        orderCode,
        name: name.trim(),
        phone: phone.trim(),
        cart: snapshot,
        totalLei: total,
        createdAt: new Date().toISOString(),
      };
      localStorage.setItem(LAST_ORDER_KEY, JSON.stringify(saved));
      onSubmitted(saved);
      setCart({});
      setSuccess(orderCode);
    } catch (error) {
      console.error('Order submit failed:', error);
      const message = error instanceof Error ? error.message : String(error);
      setSubmitError(`Comanda nu a fost trimisă. ${message.includes('403') ? 'Firebase a refuzat accesul. Verifică regulile groupOrders.' : 'Verifică internetul și încearcă din nou.'}`);
    } finally {
      setSending(false);
    }
  };

  if (success) {
    return (
      <div className="flex min-h-[420px] flex-col items-center justify-center px-5 py-6 text-center">
        <span className="glass mb-5 grid size-16 place-items-center rounded-full text-[#315b32]"><CheckCircle2 className="size-8" /></span>
        <h2 className="font-serif text-3xl font-semibold text-[#173d2c]">Comandă trimisă</h2>
        <p className="mt-3 max-w-xs text-[#607269]">Codul tău este <strong className="text-[#173d2c]">{success}</strong>. Păstrează-l pentru urmărirea statusului.</p>
        {schedule.dates.length > 0 && <p className="glass mt-3 max-w-xs rounded-xl px-4 py-2.5 text-sm text-[#7a5325]">Comanda comună este planificată pentru <strong>{schedule.dates.map(formatOrderDate).join(' / ')}</strong>.</p>}
        <div className="glass mt-5 w-40 rounded-2xl p-2"><SimpleQrCode value={success} title={`QR ${success}`} className="size-full" /></div>
        <p className="mt-2 max-w-xs text-xs text-[#74837b]">Păstrează QR-ul. La ridicare îl poți arăta direct managerului.</p>
        <p className="mt-5 max-w-sm rounded-2xl bg-[#eef4e9] p-4 text-sm text-[#315b32]">Nu achita încă. După confirmarea produselor cu vânzătorul, organizatorul va anunța suma finală și linkul MIA în grupul Viber.</p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Link to={`/status?code=${encodeURIComponent(success)}`} className="inline-flex h-11 items-center gap-2 rounded-full bg-[#173d2c] px-5 text-sm font-semibold text-white"><PackageCheck className="size-4" /> Vezi statusul</Link>
          <Button variant="outline" className="glass-chip h-11 rounded-full px-5" onClick={() => setSuccess(null)}>Comandă din nou</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="glass-scrollbar min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-1">
        {lines.length === 0 ? (
          <div className="flex min-h-[220px] flex-col items-center justify-center text-center text-[#74837b]">
            <ShoppingBag className="mb-4 size-11 stroke-1" />
            <p className="font-medium text-[#315b32]">Coșul este gol</p>
            <p className="mt-1 max-w-[230px] text-sm">Adaugă bunătățile dorite din catalog.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {lines.map((product) => (
              <div key={product.id} className="glass-chip rounded-2xl p-4">
                <div className="flex items-start justify-between gap-4">
                  <div><p className="font-medium text-[#173d2c]">{product.name}</p><p className="mt-1 text-sm text-[#74837b]">{money(linePrice(product, cart[product.id]))} lei</p></div>
                  <div className="flex items-center gap-1 rounded-full bg-white/45 p-1 backdrop-blur-md">
                    <Button variant="ghost" size="icon-sm" className="rounded-full" onClick={() => change(product.id, -product.stepGrams)}><Minus /></Button>
                    <span className="min-w-14 text-center text-sm font-semibold text-[#315b32]">{quantityLabel(product, cart[product.id])}</span>
                    <Button variant="ghost" size="icon-sm" className="rounded-full" onClick={() => change(product.id, product.stepGrams)}><Plus /></Button>
                  </div>
                </div>
              </div>
            ))}

            {recommendations.length > 0 && (
              <div className="rounded-2xl border border-[#ead7b7]/70 bg-[#fff8e9]/65 p-3 backdrop-blur-xl">
                <p className="text-xs font-bold uppercase tracking-[.1em] text-[#9a6222]">Se potrivesc cu alegerea ta</p>
                <div className="mt-2 space-y-2">{recommendations.map((product) => (
                  <button key={product.id} onClick={() => change(product.id, product.stepGrams)} className="flex w-full items-center justify-between gap-3 rounded-xl bg-white/60 px-3 py-2 text-left text-sm transition hover:bg-white/85">
                    <span className="truncate">{getCategoryExperience(product.category).icon} {product.name}</span><span className="shrink-0 font-semibold text-[#315b32]">+ {quantityLabel(product, product.stepGrams)}</span>
                  </button>
                ))}</div>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="border-t border-white/60 bg-white/42 p-5 backdrop-blur-2xl">
        <div className="mb-4 flex items-end justify-between"><span className="text-sm text-[#607269]">Total de plată</span><strong className="font-serif text-3xl text-[#173d2c]">{money(total)} lei</strong></div>
        <div className="space-y-3">
          <Input className="glass-input h-11 rounded-xl px-3" placeholder="Numele și prenumele *" value={name} onChange={(event) => setName(event.target.value)} />
          <Input type="tel" inputMode="tel" autoComplete="tel" className="glass-input h-11 rounded-xl px-3" placeholder="Număr de telefon *" value={phone} onChange={(event) => setPhone(event.target.value)} />
          {schedule.closed && <p className="rounded-xl bg-[#fff0df]/90 p-3 text-sm font-medium text-[#8b581c]">Comanda curentă este închisă. Vei putea trimite din nou când managerul deschide următoarea rundă.</p>}
          {submitError && <p className="rounded-xl bg-red-50/85 p-3 text-sm text-red-700 backdrop-blur-md">{submitError}</p>}
          <Button disabled={!name.trim() || !phone.trim() || !lines.length || sending || schedule.closed} onClick={submit} className="h-12 w-full rounded-xl bg-[#f2a444]/95 text-base font-semibold text-[#17301f] shadow-lg backdrop-blur-md hover:bg-[#e89531]">
            {sending ? 'Se trimite…' : schedule.closed ? 'Comanda este închisă' : 'Trimite comanda'} <ChevronRight />
          </Button>
        </div>
      </div>
    </div>
  );
}

export default function OrderApp() {
  const holiday=useHolidaySeason();
  const { products: firestoreProducts, loading, usingFallback, error } = useProducts();
  const { schedule, loading: scheduleLoading } = useOrderSchedule();
  useDeadlineNotifications(schedule);
  const { stats } = usePublicOrderMeta();
  const targetGrams = useRoundKgGoal(schedule.roundId);
  const products = useMemo(() => firestoreProducts.filter((product) => product.active !== false), [firestoreProducts]);
  const [experience, setExperience] = useState<'catalog'|'round'|'budget'>('catalog');
  const [activeCategory, setActiveCategory] = useState<Category>('Toate');
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<Cart>({});
  const [draft, setDraft] = useState<Cart>({});
  const [cartOpen, setCartOpen] = useState(false);
  const [feedback, setFeedback] = useState('');
  const feedbackTimer = useRef<number | undefined>(undefined);
  useEffect(()=>()=>window.clearTimeout(feedbackTimer.current),[]);
  const [favorites, setFavorites] = useState<Set<string>>(() => readFavorites());
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [lastOrder, setLastOrder] = useState<LastOrder | null>(() => readLastOrder());
  const [orderHistory, setOrderHistory] = useState<LastOrder[]>(() => readOrderHistory());

  const displayCategories = useMemo(() => [...new Set([...categories, ...products.map((product) => product.category)])].filter((category) => products.some((product) => product.category === category)), [products]);
  const categoryCounts = useMemo(() => Object.fromEntries(displayCategories.map((category) => [category, products.filter((product) => product.category === category).length])) as Record<Category, number>, [displayCategories, products]);

  const filtered = useMemo(() => products
    .filter((product) => activeCategory === 'Toate' || (activeCategory === 'Noutăți' ? isNewProduct(product) : product.category === activeCategory))
    .filter((product) => product.name.toLowerCase().includes(search.toLowerCase()))
    .filter((product) => !favoritesOnly || favorites.has(product.id))
    .sort((a, b) => Number(favorites.has(b.id)) - Number(favorites.has(a.id))), [activeCategory, search, products, favoritesOnly, favorites]);

  const catalogGrid = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!catalogGrid.current || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.setAttribute('data-revealed', '');
        observer.unobserve(entry.target);
      }
    }, { threshold: 0.12 });

    catalogGrid.current.querySelectorAll('.product-card:not([data-revealed])')
      .forEach((card) => observer.observe(card));

    return () => observer.disconnect();
  }, [filtered,experience]);

  const freshProducts = useMemo(() => products.filter((product) => isNewProduct(product)), [products]);
  const itemCount = Object.values(cart).filter(Boolean).length;
  const total = products.reduce((sum, product) => sum + linePrice(product, cart[product.id] || 0), 0);
  const round = currentRoundLabel(schedule, stats.roundLabel);
  const countdown = useCountdown(schedule.dates[0], schedule.cutoffTime);
  // Current publisher uses a unique roundLabel; newer metadata can use a roundId.
  // Never present the previous round's totals or a fabricated 0 kg.
  const matchesRound = stats.roundId ? Boolean(schedule.roundId && stats.roundId===schedule.roundId)
    : Boolean(schedule.roundLabel && stats.roundLabel===schedule.roundLabel);
  const verifiedTotalGrams = matchesRound && stats.totalGramsKnown ? stats.totalGrams : undefined;
  const goExperience = (next:'catalog'|'round'|'budget', scroll=true) => {
    setExperience(next);
    if (scroll) window.setTimeout(()=>document.getElementById('atelier-workspace')?.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'}),40);
  };
  const goCatalog = () => {
    setExperience('catalog');
    window.setTimeout(scrollCatalog,40);
  };
  const addBudget = (budgetBani:number, preference:BudgetPreference) => {
    if (!buildBudgetBasket(products,cart,budgetBani,preference).lines.length) return;
    setCart(current=>applyBudgetBasket(products,current,budgetBani,preference));
    setCartOpen(true);
  };

  const change = (productId: string, delta: number) => {
    const product = products.find((candidate) => candidate.id === productId);
    setCart((current) => ({ ...current, [productId]: Math.min(product?.stockLimit || Number.MAX_SAFE_INTEGER, Math.max(0, (current[productId] || 0) + delta)) }));
  };

  const chooseCategory = (category: Category) => {
    setActiveCategory(category); setFavoritesOnly(false);
  };
  const chooseFavorites = () => {
    setActiveCategory('Toate'); setFavoritesOnly(v=>!v);
    goCatalog();
  };
  const remainingFor = (p: Product) => p.stockLimit && p.stockLimit>0
    ? Math.max(0,Math.floor((p.stockLimit-(cart[p.id]||0))/p.stepGrams)*p.stepGrams)
    : Number.MAX_SAFE_INTEGER;
  const selectedFor = (p: Product) => Math.min(remainingFor(p), Math.max(p.stepGrams, draft[p.id]||p.stepGrams));
  const addSelected = (p: Product) => {
    const selected=selectedFor(p);
    if (selected < p.stepGrams) return;
    change(p.id,selected);
    setFeedback(p.name+' · '+quantityLabel(p,selected)+' adăugate');
    window.clearTimeout(feedbackTimer.current);
    feedbackTimer.current=window.setTimeout(()=>setFeedback(''),1800);
  };
  const toggleFavorite = (id: string) => {
    setFavorites((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id); else next.add(id);
      localStorage.setItem(FAVORITES_KEY, JSON.stringify([...next]));
      return next;
    });
  };

  const restoreLastOrder = () => {
    if (!lastOrder) return;
    const known = new Set(products.map((product) => product.id));
    setCart(Object.fromEntries(Object.entries(lastOrder.cart).filter(([id, amount]) => known.has(id) && amount > 0)));
  };

  const handleSubmitted = (order: LastOrder) => {
    setLastOrder(order);
    setOrderHistory((current) => {
      const next = [order, ...current.filter((item) => item.orderCode !== order.orderCode)].slice(0, 8);
      localStorage.setItem(ORDER_HISTORY_KEY, JSON.stringify(next));
      return next;
    });
  };

  return (
    <Sheet open={cartOpen} onOpenChange={setCartOpen}>
    <main className={'liquid-page responsive-catalog premium-catalog atelier-page'+(holiday?' atelier-holiday':'')}>
      <header className="atelier-topbar">
        <div className="atelier-wrap atelier-nav">
          <a href="#" className="atelier-brand" aria-label="Bunătăți cu Valera">
            <img src="/valera-logo.svg?v=7" alt="" />
            <div><strong>Bunătăți cu Valera</strong><small>{round}</small></div>
          </a>
          <nav className="atelier-links" aria-label="Meniu principal">
            <button type="button" onClick={()=>{chooseCategory('Toate');setSearch('');goCatalog();}}>Catalog</button>
            <button type="button" onClick={chooseFavorites}>Preferate</button>
            <button type="button" onClick={()=>goExperience('round')}>Runda Live</button>
            <button type="button" onClick={()=>goExperience('budget')}>Coș inteligent</button>
          </nav>
          <div className="atelier-nav-actions">
            <a href="https://t.me/svbinace_bot" target="_blank" rel="noreferrer" aria-label="Deschide botul Telegram" className="atelier-icon-link"><MessageCircle/><span>Telegram</span></a>
            <Link aria-label="Statusul comenzii" className="atelier-icon-link" to="/status"><PackageCheck/><span>Status</span></Link>
            <SheetTrigger render={<button type="button" className="atelier-basket" aria-label="Deschide coșul"/>}><ShoppingBag/><span className="atelier-basket-label">Coșul meu</span><b>{itemCount}</b></SheetTrigger>
          </div>
        </div>
      </header>

      <div className="atelier-wrap atelier-main">
        {holiday&&<HolidaySeasonBanner season={holiday}/>}
        <section className="atelier-hero">
          <div className="hero-copy atelier-hero-copy">
            <div className="atelier-hero-meta"><span className={schedule.closed?'atelier-is-closed':''}>{schedule.closed?'Comandă închisă':'Comandă deschisă'}</span><span><Clock className="size-3.5"/> {countdown}</span></div>
            <p className="atelier-tag">{round}</p>
            <h1>Gusturi bune.<span>Împreună.</span></h1>
            <p className="atelier-intro">Descoperă colecția de nuci, fructe uscate și bunătăți. Alege cantitatea, iar noi comandăm împreună.</p>
            <button type="button" className="atelier-cta" onClick={()=>{chooseCategory('Toate');setSearch('');goCatalog();}}>Descoperă colecția <Plus className="size-4"/></button>
          </div>
          <PremiumProductStage products={products} onChoose={(p)=>{setExperience('catalog');chooseCategory(p.category);setSearch('');window.setTimeout(()=>document.getElementById('product-'+p.id)?.scrollIntoView({block:'center',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'}),80);}}/>
        </section>

        <nav id="atelier-workspace" className="atelier-experience-nav" aria-label="Alege experiența Bunătăți">
          <button type="button" aria-pressed={experience==='catalog'} onClick={()=>goExperience('catalog')}><ShoppingBag size={21}/><span>Catalog<small>Alege produsele</small></span></button>
          <button type="button" aria-pressed={experience==='round'} onClick={()=>goExperience('round')}><Gauge size={22}/><span>Runda Live<small>Prag și termen</small></span></button>
          <button type="button" aria-pressed={experience==='budget'} onClick={()=>goExperience('budget')}><Sparkles size={21}/><span>Coș inteligent<small>După buget</small></span></button>
        </nav>
        {experience==='round'&&<div className="atelier-experience-enter">
          <LiveRoundPanel schedule={schedule} roundLabel={round} countdown={countdown} loading={scheduleLoading}
            targetGrams={targetGrams} totalGrams={verifiedTotalGrams} updatedAt={matchesRound?stats.updatedAt:undefined}
            reminder={!schedule.closed&&schedule.dates.length>0?<ReminderButton schedule={schedule}/>:undefined}
            onCatalog={goCatalog}/>
        </div>}
        {experience==='budget'&&<div className="atelier-experience-enter">
          <BudgetBasketPanel products={products} cart={cart} loading={loading} usingFallback={usingFallback}
            imageFor={productImage} fallbackImage={PHOTO_UNAVAILABLE} onAdd={addBudget}/>
        </div>}
        {experience==='catalog'&&<>
        <div className="atelier-status-strip">
          <ScheduleNotice schedule={schedule}/>
          {targetGrams && verifiedTotalGrams!==undefined && <AtelierGoal totalGrams={verifiedTotalGrams} targetGrams={targetGrams}/>}
        </div>
        <SmartBasketCard history={orderHistory} products={products} onApply={setCart}/>
        {lastOrder && <div className="glass glass-shine rounded-2xl mb-5 p-4 sm:p-5"><div className="flex items-center justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[.1em] text-[#7f6a4b]">Comanda ta anterioară</p><strong className="mt-1 block text-lg">{lastOrder.orderCode}</strong><p className="mt-1 text-xs text-[#74837b]">{money(lastOrder.totalLei)} lei</p></div><Button onClick={restoreLastOrder} variant="outline" className="glass-chip rounded-xl"><RotateCcw/> Comandă din nou</Button></div></div>}
        {error && <p className="mb-4 rounded-xl bg-amber-50/80 p-3 text-sm text-amber-800">{error}</p>}

        <section id="catalog-selectie" className="atelier-catalog">
          <div className="atelier-section-head">
            <div><p className="atelier-tag">Alege ce îți place</p><h2>Colecția Bunătăți</h2><p className="atelier-status-date">Imagini de prezentare; aspectul produselor poate varia.</p></div>
            <label className="atelier-search"><Search size={18}/><Input value={search} onChange={event=>setSearch(event.target.value)} placeholder="Caută un produs" aria-label="Caută un produs"/></label>
          </div>
          <div className="atelier-filters" aria-label="Categorii">
            <button type="button" aria-pressed={!favoritesOnly&&activeCategory==='Toate'} onClick={()=>chooseCategory('Toate')}>Toate <small>{products.length}</small></button>
            {freshProducts.length>0&&<button type="button" aria-pressed={!favoritesOnly&&activeCategory==='Noutăți'} onClick={()=>chooseCategory('Noutăți')}>Noutăți <small>{freshProducts.length}</small></button>}
            {displayCategories.map(category=><button type="button" key={category} aria-pressed={!favoritesOnly&&activeCategory===category} onClick={()=>chooseCategory(category)}>{category}<small>{categoryCounts[category]}</small></button>)}
            <button type="button" aria-label="Filtrează favoritele" aria-pressed={favoritesOnly} onClick={chooseFavorites}><Heart className={favoritesOnly?'fill-current':''}/> Preferate <small>{favorites.size}</small></button>
          </div>
          <div className="atelier-results"><span>{favoritesOnly?'Preferatele tale':activeCategory==='Noutăți'?'Nou în catalog':activeCategory==='Toate'?'Toate produsele':getCategoryExperience(activeCategory).note}</span><span>{loading?'Se încarcă…':filtered.length+' produse'}</span></div>
          <div ref={catalogGrid} className="atelier-grid">
            {filtered.map(product=>{
              const favorite=favorites.has(product.id);
              const fresh=isNewProduct(product);
              const selected=selectedFor(product);
              const amount=cart[product.id]||0;
              const available=remainingFor(product);
              return <article id={'product-'+product.id} key={product.id} className={'product-card atelier-product '+(amount?'atelier-product-selected':'')} onPointerMove={glassMove} onPointerLeave={resetTilt}>
                <div className="atelier-photo">
                  <img src={productImage(product)} alt={product.name} loading="lazy" decoding="async" onError={event=>{const fallback=productImageFallback(product);if(event.currentTarget.getAttribute('src')!==fallback)event.currentTarget.src=fallback;}}/>
                  <div className="atelier-badges">{fresh&&<span>Nou</span>}{product.promo&&<span>Promo</span>}{!fresh&&!product.promo&&<span>{product.category}</span>}</div>
                  <button type="button" onClick={()=>toggleFavorite(product.id)} aria-label={favorite?'Scoate din favorite':'Adaugă la favorite'} aria-pressed={favorite} className={'favorite-pop atelier-heart '+(favorite?'atelier-heart-on':'')}><Heart className={favorite?'fill-current':''}/></button>
                </div>
                <div className="atelier-info">
                  <h3>{product.name}</h3>
                  <p className="atelier-price">{priceLabel(product)}</p>
                  <div className="atelier-amount">
                    <div className="atelier-stepper">
                      <button type="button" disabled={selected<=product.stepGrams} aria-label={'Micșorează cantitatea '+product.name} onClick={()=>setDraft(v=>({...v,[product.id]:Math.max(product.stepGrams,selected-product.stepGrams)}))}><Minus/></button>
                      <b>{quantityLabel(product,selected)}</b>
                      <button type="button" disabled={selected+product.stepGrams>available} aria-label={'Mărește cantitatea '+product.name} onClick={()=>setDraft(v=>({...v,[product.id]:selected+product.stepGrams}))}><Plus/></button>
                    </div>
                    <span>{money(linePrice(product,selected))} lei</span>
                  </div>
                  {amount>0&&<p className="atelier-in-cart">În coș: {quantityLabel(product,amount)}</p>}
                  <button type="button" className="atelier-add" disabled={selected<product.stepGrams} onClick={()=>addSelected(product)}>{selected<product.stepGrams?'Limita atinsă':'Adaugă în coș'}<Plus/></button>
                </div>
              </article>;
            })}
          </div>
          {!filtered.length&&<div className="atelier-empty">Nu am găsit produse după filtrul ales.</div>}
        </section>
        </>}
      </div>
      {itemCount>0&&<div className="atelier-cart-dock">
        <div><strong key={total} className="cart-feedback">{money(total)} lei</strong><small>{itemCount} {itemCount===1?'produs selectat':'produse selectate'}</small></div>
        <button type="button" onClick={()=>setCartOpen(true)}>Vezi comanda</button>
      </div>}
      <div className={'atelier-toast '+(feedback?'atelier-toast-show':'')} role="status" aria-live="polite">{feedback}</div>
      <SheetContent side="right" className="atelier-cart-sheet">
        <SheetHeader className="atelier-cart-header"><SheetTitle className="font-serif text-2xl">Comanda mea</SheetTitle><SheetDescription>{itemCount ? itemCount+' produse alese' : 'Coșul este gol'}</SheetDescription></SheetHeader>
        <div className="min-h-0 flex-1"><CartPanel cart={cart} setCart={setCart} products={products} schedule={schedule} lastOrder={lastOrder} onSubmitted={handleSubmitted}/></div>
      </SheetContent>
    </main>
    </Sheet>
  );
}
