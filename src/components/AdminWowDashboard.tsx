import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { gsap } from 'gsap';
import { BarChart3, Scale, CheckCircle2, PackageCheck, RefreshCw, ShoppingBag, Truck, Users, WalletCards } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { getAdminSession, getDocument, listCollection, setDocument } from '@/lib/firebaseRest';
import { formatKg, totalWeightGrams } from '@/lib/collectiveKg';
import { effectiveRound, roundMeta, groupRoundOrders, groupStage, ORDER_STAGES, supplierSignature } from '@/lib/orderRounds';



type OrderItem = {
  productId?: string;
  productName?: string;
  grams?: number;
  quantityUnit?: string;
  lineTotalBani?: number;
};

type Order = {
  id: string;
  orderCode?: string;
  customerName?: string;
  phone?: string;
  totalBani?: number;
  discountBani?: number;
  paid?: boolean;
  receivedBani?: number;
  supplierConfirmedKey?:string;
  status?: string;
  createdAt?: Date | string | null;
  scheduledOrderDates?: string[];
  roundId?: string;
  roundLabel?: string;
  roundSequence?: number;
  items?: OrderItem[];
};

function customerGroups(orders: Order[]) { return groupRoundOrders(orders).map(group => group.entries); }

function orderDate(order: Order) {
  const value = order.createdAt instanceof Date ? order.createdAt : new Date(order.createdAt || 0);
  return Number.isNaN(value.getTime()) ? new Date(0) : value;
}

function lei(bani = 0) {
  return new Intl.NumberFormat('ro-MD', { maximumFractionDigits: 2 }).format(bani / 100);
}

export default function AdminWowDashboard() {
  const [chartMode,setChartMode]=useState<'amount'|'count'>('amount');
  const [roundClosed,setRoundClosed]=useState(false);
  const [orders, setOrders] = useState<Order[]>([]);
  const [authorized, setAuthorized] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [activeRound, setActiveRound] = useState(() => roundMeta(`${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`, 1));

  const publishPublicMeta = async (allOrders: Order[], currentRound = activeRound) => {
    const visible = allOrders.filter((order) => effectiveRound(order).roundId === currentRound.roundId);
    const statuses = Object.fromEntries(
      allOrders
        .filter((order) => order.orderCode)
                .map((order) => [String(order.orderCode).toUpperCase(), order.status || 'Trimisă']),
    );

    const productTotals = new Map<string, { name: string; amount: number; unit: string; orders: number; bani: number }>();
    const totalGrams = totalWeightGrams(visible);

    groupRoundOrders(visible).forEach((order) => order.items.forEach((item) => {
      const id = item.productId || item.productName || 'produs';
      const current = productTotals.get(id) || {
        name: item.productName || 'Produs',
        amount: 0,
        unit: item.quantityUnit || 'g',
        orders: 0,
        bani: 0,
      };
      current.amount += Number(item.grams) || 0;
      current.orders += 1;
      current.bani += Number(item.lineTotalBani) || 0;
      productTotals.set(id, current);
    }));

    const top = [...productTotals.values()].sort((a, b) => b.bani - a.bani)[0];
    const last = [...visible].sort((a, b) => orderDate(b).getTime() - orderDate(a).getTime())[0];

    await Promise.all([
      setDocument('settings/publicStats', {
        orderCount: customerGroups(visible).length,
        totalBani: visible.reduce((sum, order) => sum + (Number(order.totalBani) || 0), 0),
        paidCount: groupRoundOrders(visible).filter(group=>group.paid).length,
        roundLabel: currentRound.roundLabel,
        totalGrams,
        lastOrderAt: last ? orderDate(last) : null,
        topProductName: top?.name || '',
        topProductAmount: top?.amount || 0,
        topProductUnit: top?.unit || '',
        productTotals: Object.fromEntries(productTotals),
        updatedAt: new Date(),
      }),
      setDocument('settings/publicStatuses', { statuses, updatedAt: new Date() }),
    ]);
  };

  const load = async (silent = false) => {
    const session = await getAdminSession();
    if (!session) {
      setAuthorized(false);
      return;
    }
    setAuthorized(true);
    if (!silent) setBusy(true);
    try {
      const [loaded, schedule] = await Promise.all([
        listCollection('groupOrders') as Promise<Order[]>,
        getDocument('settings/orderSchedule'),
      ]);
      const sorted = loaded.sort((a, b) => orderDate(b).getTime() - orderDate(a).getTime());
      const month = typeof schedule?.roundMonth === 'string' && schedule.roundMonth
        ? schedule.roundMonth
        : Array.isArray(schedule?.dates) && typeof schedule.dates[0] === 'string'
          ? schedule.dates[0].slice(0, 7)
          : `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
      const sequence = Number(schedule?.roundSequence) || 1;
      const fallback = roundMeta(month, sequence);
      const currentRound = {
        roundId: typeof schedule?.roundId === 'string' && schedule.roundId ? schedule.roundId : fallback.roundId,
        roundLabel: typeof schedule?.roundLabel === 'string' && schedule.roundLabel ? schedule.roundLabel : fallback.roundLabel,
        roundSequence: sequence,
        roundMonth: month,
      };
      setActiveRound(currentRound);
      setRoundClosed(schedule?.closed===true);
      setOrders(sorted);
      await publishPublicMeta(sorted, currentRound);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Nu am putut încărca dashboardul.');
    } finally {
      if (!silent) setBusy(false);
    }
  };

  useEffect(() => {
    void load(true);
    const timer = window.setInterval(() => void load(true), 15000);
    return () => window.clearInterval(timer);
  }, []);

  const roundOrders = useMemo(
    () => orders.filter((order) => effectiveRound(order).roundId === activeRound.roundId),
    [orders, activeRound.roundId],
  );

  const stats = useMemo(() => {
    const groups = groupRoundOrders(roundOrders);
    const totalBani = groups.reduce((sum,g)=>sum+g.totalBani,0);
    const paidBani = groups.reduce((sum,g)=>sum+g.paidBani,0);
    const discountBani = groups.reduce((sum,g)=>sum+g.discountBani,0);
    return {
      totalBani,
      paidBani,
      discountBani,
      unpaid: groups.filter(g=>g.totalBani>g.paidBani).length,
      ready: customerGroups(roundOrders).filter(group => groupStage(group) === 'Gata de ridicare').length,
      delivered: customerGroups(roundOrders).filter(group => groupStage(group) === 'Predată').length,
    };
  }, [roundOrders]);

  const topProducts = useMemo(() => {
    const totals = new Map<string, { name: string; bani: number; count:number }>();
    roundOrders.forEach((order) => {
      (order.items || []).forEach((item) => {
        const key = item.productId || item.productName || 'produs';
        const current = totals.get(key) || { name: item.productName || 'Produs', bani: 0, count:0 };
        current.bani += Number(item.lineTotalBani) || 0;
        current.count += 1;
        totals.set(key, current);
      });
    });
    return [...totals.values()].sort((a, b) => (chartMode==='amount'?b.bani-a.bani:b.count-a.count)).slice(0, 5);
  }, [roundOrders,chartMode]);

  const stageCounts = useMemo(
    () => ORDER_STAGES.map((stage) => ({
      stage,
      count: customerGroups(roundOrders).filter(group => groupStage(group) === stage).length,
    })),
    [roundOrders],
  );

  const orderCount = customerGroups(roundOrders).length;
  const completion = orderCount ? Math.round((stats.ready + stats.delivered) / orderCount * 100) : 0;
  const supplierDone=roundOrders.length>0&&roundOrders.every(o=>o.supplierConfirmedKey===supplierSignature(o));
  const step=orderCount===0?0:!supplierDone?1:!roundClosed||stats.totalBani>stats.paidBani?2:stats.ready+stats.delivered<orderCount?3:stats.delivered<orderCount?4:5;
  const nextLinks=['/admin/program','/admin/furnizor','/admin/plati','/admin/pregatire','/admin/pregatire','/admin/finante'];
  const stepLabels=['Colectarea comenzilor','Confirmarea furnizorului','Încasări MIA','Pregătirea produselor','Predarea comenzilor'];
  const maxTop = Math.max(1, ...topProducts.map((product) => chartMode==='amount'?product.bani:product.count));

  const dashboardRef=useRef<HTMLElement>(null);
  const paidPercent=stats.totalBani>0 ? Math.max(0,Math.min(100,Math.round(stats.paidBani/stats.totalBani*100))) : 0;
  const chartKey=topProducts.map(p=>p.name+':'+p.bani+':'+p.count).join('|')+'|'+stageCounts.map(s=>s.count).join(',');
  useEffect(()=>{
    if(!authorized || !dashboardRef.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx=gsap.context(()=>{
      gsap.fromTo('.manager-ring',{'--manager-progress-angle':'0deg'},{'--manager-progress-angle':completion*3.6+'deg',duration:.9,ease:'power3.out'});
      gsap.fromTo('.atelier-collection-fill',{scaleX:0},{scaleX:1,duration:1.05,ease:'power3.out',clearProps:'transform'});
    },dashboardRef);
    return ()=>ctx.revert();
  },[authorized,completion,paidPercent]);
  useEffect(()=>{
    if(!authorized || !dashboardRef.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx=gsap.context(()=>{
      gsap.fromTo('.atelier-chart-fill',{scaleX:0},{scaleX:1,duration:.8,stagger:.035,ease:'power3.out',clearProps:'transform'});
    },dashboardRef);
    return ()=>ctx.revert();
  },[authorized,chartKey,chartMode]);

  if (!authorized) return null;

  return (
    <section ref={dashboardRef} className="manager-dashboard atelier-dashboard space-y-5">
      <div className="manager-dashboard-heading flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[.14em] text-[#8b6b3f]">RUNDA CURENTĂ · ATELIER</p>
          <h2 className="font-serif text-3xl font-semibold">{activeRound.roundLabel}</h2>
          <p className="mt-1 text-sm text-[#74837b]">Cifre reale, de la prima comandă până la ultima predare.</p>
        </div>
        <Button variant="outline" onClick={() => void load()} disabled={busy}>
          <RefreshCw className={busy ? 'animate-spin' : ''} /> Actualizează
        </Button>
      </div>

      {error && <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      <div className="manager-hero-premium">
        <div className="manager-hero-art atelier-hero-texture" aria-hidden="true"/>
        <div className="manager-hero-copy">
          <div className="manager-hero-tag"><span className={roundClosed ? 'manager-dot manager-dot--closed':'manager-dot'}/>{roundClosed?'Rundă închisă':'Rundă activă'}</div>
          <p className="manager-hero-kicker">VALOAREA FINALĂ A COMENZILOR</p>
          <strong className="manager-hero-total tabular-nums">{lei(stats.totalBani)} <span>MDL</span></strong>
          {stats.discountBani>0&&<p className="manager-discount-summary">Reduceri acordate: {lei(stats.discountBani)} lei</p>}
          <div className="manager-hero-finance">
            <div><p>Încasat</p><strong>{lei(stats.paidBani)} <small>lei</small></strong></div>
            <div><p>Rest de încasat</p><strong>{lei(stats.totalBani-stats.paidBani)} <small>lei</small></strong></div>
          </div>
          <div className="atelier-collection">
            <div><span>Progresul încasărilor</span><strong>{paidPercent}%</strong></div>
            <div className="atelier-collection-track" role="progressbar" aria-label="Progresul încasărilor" aria-valuenow={paidPercent} aria-valuemin={0} aria-valuemax={100}><div className="atelier-collection-fill" style={{width:paidPercent+'%'}}/></div>
          </div>
        </div>
        <div className="manager-hero-progress">
          <div className="manager-ring-stage" role="progressbar" aria-label="Progresul pregătirii" aria-valuenow={completion} aria-valuemin={0} aria-valuemax={100}>
            <div className="manager-ring-shadow" aria-hidden="true"/>
            <div className="manager-ring-orbit" aria-hidden="true"/>
            <div className="manager-ring-depth" aria-hidden="true"/>
            <div className="manager-ring" style={{'--manager-progress-angle': `${Math.min(100,Math.max(0,completion))*3.6}deg`} as CSSProperties} aria-hidden="true"/>
            <span className="manager-ring-value" aria-hidden="true"><strong>{completion}%</strong><small>PREGĂTIRE</small></span>
          </div>
          <p>{stats.ready+stats.delivered} din {orderCount} comenzi pregătite sau predate</p>
        </div>
      </div>
      <div className="manager-kpis atelier-kpis grid grid-cols-2 gap-3">
        <Stat icon={<Users />} label="Comenzi unice" value={String(orderCount)} />
        <Stat icon={<PackageCheck />} label="Gata de ridicare" value={String(stats.ready)} />
        <Stat icon={<Truck />} label="Predate" value={String(stats.delivered)} />
        <Stat icon={<WalletCards />} label="Cu rest de plată" value={String(stats.unpaid)} />
        <Stat icon={<Scale/>} label="Greutate comandată" value={formatKg(totalWeightGrams(roundOrders))+' kg'} />
      </div>
      <div className="atelier-operations-grid">
      <section className="manager-flow-panel rounded-[24px] border bg-white p-5">
        <p className="manager-panel-kicker">ETAPELE COMENZII</p><h3 className="font-serif text-xl font-semibold">Fluxul rundei</h3>
        <div className="manager-flow-grid mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
          {stepLabels.map((label,i)=><div key={label} className="manager-flow-step rounded-xl border p-3 text-sm" data-state={i<step?'done':i===step?'current':'next'}>
            <span className="manager-flow-number">{String(i+1).padStart(2,'0')}</span>
            <span className="manager-flow-state">{i<step?'✓ Finalizat':i===step?'● În curs':'○ Urmează'}</span>
            <strong>{label}</strong>
          </div>)}
        </div>
        <Link className="manager-next-link mt-4 inline-flex rounded-xl bg-[#173d2c] px-4 py-3 text-sm font-semibold text-white" to={nextLinks[step]}>{step===5?'Vezi raportul financiar':step===0?'Deschide programul':stepLabels[step]} <span aria-hidden="true">→</span></Link>
      </section>
      <section className="manager-alert-panel rounded-[24px] border bg-white p-5"><p className="manager-panel-kicker">CE NECESITĂ ATENȚIE</p><h3 className="font-serif text-xl font-semibold">Notificări operaționale</h3><div className="mt-3 space-y-2 text-sm">{!supplierDone&&orderCount>0&&<Link className="block rounded-xl border p-3" to="/admin/furnizor">Produse în așteptarea confirmării furnizorului →</Link>}{roundClosed&&stats.unpaid>0&&<Link className="block rounded-xl border p-3" to="/admin/plati">{stats.unpaid} clienți cu rest de achitat →</Link>}{stats.ready>0&&<Link className="block rounded-xl border p-3" to="/admin/pregatire">{stats.ready} comenzi gata de ridicare →</Link>}{(orderCount===0||step===5)&&<p>Nu există acțiuni urgente pentru runda curentă.</p>}</div></section>

      </div>
      <div className="manager-two-columns atelier-chart-grid">
        <section className="manager-chart-card rounded-[26px] border bg-white p-5">
          <div className="mb-4 flex items-center gap-2"><BarChart3 className="size-5" /><h3 className="font-serif text-xl font-semibold">Top produse</h3></div><div className="mb-4 flex flex-wrap gap-2"><Button size="sm" variant={chartMode==="amount"?"default":"outline"} onClick={()=>setChartMode("amount")}>Valoare</Button><Button size="sm" variant={chartMode==="count"?"default":"outline"} onClick={()=>setChartMode("count")}>Poziții comandate</Button></div>
          {topProducts.length ? <div className="space-y-3">{topProducts.map((product) => (
            <div key={product.name}>
              <div className="mb-1 flex justify-between gap-3 text-sm"><span className="truncate">{product.name}</span><strong>{chartMode==='amount'?lei(product.bani)+' lei':product.count+' poziții'}</strong></div>
              <div className="manager-chart-track atelier-bar-track h-2 overflow-hidden rounded-full bg-[#dfe8dc]"><div className="manager-progress atelier-chart-fill h-full rounded-full bg-[#63865d]" style={{ width: `${Math.max(0,(chartMode==='amount'?product.bani:product.count) / maxTop * 100)}%` }} /></div>
            </div>
          ))}</div> : <p className="text-sm text-[#74837b]">Încă nu sunt comenzi în runda curentă.</p>}
        </section>

        <section className="manager-chart-card rounded-[26px] border bg-white p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div><h3 className="font-serif text-xl font-semibold">Fluxul comenzilor</h3><p className="text-xs text-[#74837b]">Situație pe stadii, fără editare aici.</p></div>
            <Truck className="size-5 text-[#607269]" />
          </div>
          <div className="space-y-2">
            {stageCounts.map(({ stage, count }) => (
              <div key={stage} className="atelier-stage-row">
                <div><span>{stage}</span><strong>{count}</strong></div>
                <div className="atelier-bar-track" role="meter" aria-label={stage} aria-valuemin={0} aria-valuemax={Math.max(1,orderCount)} aria-valuenow={count}><div className="atelier-chart-fill atelier-stage-fill" style={{width:(orderCount?count/orderCount*100:0)+'%'}} /></div>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-[#74837b]">{stats.unpaid} neachitate · {stats.delivered} predate</p>
        </section>
      </div>

      <section className="atelier-quick-panel rounded-[26px] border bg-white p-5">
        <p className="manager-panel-kicker">Scurtături</p><h3 className="font-serif text-xl font-semibold">Acțiuni rapide</h3>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          <QuickLink to="/admin/comenzi" icon={<ShoppingBag className="size-4" />} title="Comenzi" text="Editare și export" />
          <QuickLink to="/admin/pregatire" icon={<PackageCheck className="size-4" />} title="Pregătire" text="QR și predare" />
          <QuickLink to="/admin/program" icon={<CheckCircle2 className="size-4" />} title="Program" text="Termen și rundă" />
          <QuickLink to="/admin/viber" icon={<Users className="size-4" />} title="Viber" text="Mesaj pentru grup" />
        </div>
      </section>
    </section>
  );
}

function moveStat(event:PointerEvent<HTMLElement>){
  if(event.pointerType!=='mouse'||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const b=event.currentTarget.getBoundingClientRect();
  const x=(event.clientX-b.left)/b.width-.5,y=(event.clientY-b.top)/b.height-.5;
  event.currentTarget.style.setProperty('--stat-x',`${-y*8}deg`);
  event.currentTarget.style.setProperty('--stat-y',`${x*8}deg`);
}
function clearStat(event:PointerEvent<HTMLElement>){
  event.currentTarget.style.removeProperty('--stat-x');
  event.currentTarget.style.removeProperty('--stat-y');
}
function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return <div className="manager-stat manager-kpi atelier-kpi rounded-[24px] border bg-white p-4 sm:p-5" onPointerMove={moveStat} onPointerLeave={clearStat}><div className="manager-kpi-icon mb-3 flex size-10 items-center justify-center rounded-2xl bg-[#edf3e8] text-[#315b32]">{icon}</div><p className="text-xs uppercase tracking-[.08em] text-[#7b8981]">{label}</p><strong className="mt-1 block font-serif text-3xl tabular-nums">{value}</strong></div>;
}

function QuickLink({ to, icon, title, text }: { to: string; icon: React.ReactNode; title: string; text: string }) {
  return <Link to={to} className="manager-quick-link rounded-2xl border bg-[#f7faf4] p-4 transition hover:border-[#bfcfbb] hover:bg-[#eef4e9]"><div className="flex items-center gap-2 font-semibold">{icon}{title}</div><p className="mt-1 text-xs text-[#74837b]">{text}</p></Link>;
}
