import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { NavLink, Link, useLocation } from 'react-router-dom';
import {
  CalendarClock,
  Menu,
  X,
  Smartphone,
  ExternalLink,
  LayoutDashboard,
  MessageCircle,
  Package,
  ScanLine,
  Settings,
  ShoppingBag,
  Target,
  WalletCards,
  ClipboardCheck, Users, BarChart3, History, Moon, Sun, ChevronRight, ChevronDown, PanelLeftClose, PanelLeftOpen, Send,
} from 'lucide-react';

export type AdminSection =
  | 'dashboard'
  | 'orders'
  | 'packing'
  | 'products'
  | 'goals'
  | 'schedule'
  | 'campaign'
  | 'telegram'
  | 'payments' | 'discounts'
  | 'settings' | 'supplier' | 'clients' | 'finance' | 'history';

const navScrollKey = 'bunatati-manager-sidebar-scroll-v1';

const navigationGroups = [
  { id:'overview', label:'Acasă', items:[
    { section:'dashboard', to:'/admin', label:'Dashboard', icon:LayoutDashboard, end:true },
  ]},
  { id:'round', label:'Fluxul rundei', items:[
    { section:'schedule', to:'/admin/program', label:'1 · Rundă', icon:CalendarClock },
    { section:'orders', to:'/admin/comenzi', label:'Comenzi și Excel', icon:ShoppingBag },
    { section:'discounts', to:'/admin/reduceri', label:'2 · Reduceri', icon:WalletCards },
    { section:'supplier', to:'/admin/furnizor', label:'3 · Furnizor', icon:ClipboardCheck },
    { section:'payments', to:'/admin/plati', label:'4 · Achitare / MIA', icon:WalletCards },
    { section:'packing', to:'/admin/pregatire', label:'5 · Pregătire și predare', icon:ScanLine },
  ]},
  { id:'catalog', label:'Catalog și comunicare', items:[
    { section:'products', to:'/admin/produse', label:'Produse', icon:Package },
    { section:'goals', to:'/admin/praguri', label:'Praguri colective', icon:Target },
    { section:'campaign', to:'/admin/viber', label:'Campanie Viber', icon:MessageCircle },
    { section:'telegram', to:'/admin/telegram', label:'Telegram', icon:Send },
  ]},
  { id:'system', label:'Administrare', items:[
    { section:'clients', to:'/admin/clienti', label:'Clienți', icon:Users },
    { section:'finance', to:'/admin/finante', label:'Reconciliere', icon:BarChart3 },
    { section:'history', to:'/admin/istoric', label:'Istoric', icon:History },
    { section:'settings', to:'/admin/setari', label:'Setări', icon:Settings },
  ]},
] as const;

const railKey = 'bunatati-manager-compact-v1';
const groupKey = 'bunatati-manager-groups-v2';
function readCollapsed(): string[] {
  try { const value=JSON.parse(localStorage.getItem(groupKey)||'["catalog","system"]'); return Array.isArray(value)?value.filter(v=>typeof v==='string'):[]; }
  catch { return []; }
}

const sectionCopy: Record<AdminSection, { eyebrow: string; title: string; description: string }> = {
  dashboard: { eyebrow: 'Privire de ansamblu', title: 'Dashboard', description: 'Cifrele importante și starea rundei curente.' },
  orders: { eyebrow: 'Administrare', title: 'Comenzi', description: 'Editează comenzile și descarcă exporturile.' },
  packing: { eyebrow: 'Pasul 5', title: 'Pregătire & ridicare', description: 'Pregătește comenzile, scanează QR și marchează predarea.' },
  products: { eyebrow: 'Catalog', title: 'Produse', description: 'Adaugă, modifică sau ascunde produsele din catalog.' },
  goals: { eyebrow: 'Catalog', title: 'Praguri colective', description: 'Setează pragul informativ în kilograme pentru rundă.' },
  schedule: { eyebrow: 'Pasul 1', title: 'Rundă', description: 'Deschide runda și oprește comenzile la termen.' },
  campaign: { eyebrow: 'Comunicare', title: 'Campanie Viber', description: 'Generează și distribuie mesajul rundei în grupul colegilor.' },
  telegram: { eyebrow:'Comunicare', title:'Telegram', description:'Configurarea botului și notificările pentru colegi.' },
  discounts: { eyebrow: 'Pasul 2', title: 'Reduceri individuale', description: 'Introdu reducerile în lei, înainte de răspunsul furnizorului.' },
  payments: { eyebrow: 'Pasul 4', title: 'Achitare și MIA', description: 'Verifică sumele finale, trimite în Telegram și înregistrează plățile.' },
  supplier: {eyebrow:'Pasul 3',title:'Furnizor',description:'Confirmă cantitățile disponibile și corectează reducerile.'},
  clients: {eyebrow:'Clienți',title:'Baza de clienți',description:'Istoricul comenzilor și reducerilor.'},
  finance: {eyebrow:'Finanțe',title:'Reconciliere',description:'Încasări, costuri și diferențe.'},
  history: {eyebrow:'Sistem',title:'Istoric',description:'Modificări și recuperarea comenzilor arhivate.'},
  settings: { eyebrow: 'Panou manager', title: 'Setări', description: 'Sesiune, acces și operațiuni tehnice.' },
};

export default function AdminLayout({
  section,
  actions,
  children,
}: {
  section: AdminSection;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const copy = sectionCopy[section];
  const [theme,setTheme]=useState(()=>localStorage.getItem('manager-theme')||'auto');
  const cycleTheme=()=>{const next=theme==='auto'?'dark':theme==='dark'?'light':'auto';setTheme(next);localStorage.setItem('manager-theme',next);};
  const [compact,setCompact]=useState(()=>{try{return localStorage.getItem(railKey)==='1'}catch{return false}});
  const [collapsed,setCollapsed]=useState<string[]>(readCollapsed);
  const activeGroup = navigationGroups.find(g=>g.items.some(i=>i.section===section))?.id;
  const toggleCompact = () => setCompact(v=>{const next=!v;try{localStorage.setItem(railKey,next?'1':'0')}catch{}return next});
  const toggleGroup = (id:string) => setCollapsed(v=>{const next=v.includes(id)?v.filter(x=>x!==id):[...v,id];try{localStorage.setItem(groupKey,JSON.stringify(next))}catch{}return next});
  useEffect(()=>{if(activeGroup)setCollapsed(v=>v.includes(activeGroup)?v.filter(x=>x!==activeGroup):v)},[activeGroup]);
  const [moreOpen, setMoreOpen] = useState(false);
  const [installOpen, setInstallOpen] = useState(false);
  const menuDialog = useRef<HTMLDialogElement>(null);
  const menuTrigger = useRef<HTMLButtonElement | null>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const closeMenu = () => { setMoreOpen(false); setInstallOpen(false); };
  const menuVisible = moreOpen || installOpen;
  useLayoutEffect(() => {
    const dialog = menuDialog.current;
    if (!dialog) return;
    if (menuVisible) {
      if (!dialog.open) dialog.showModal();
      closeButton.current?.focus({preventScroll:true});
    } else if (dialog.open) {
      dialog.close();
      if (menuTrigger.current?.isConnected) menuTrigger.current.focus({preventScroll:true});
      menuTrigger.current = null;
    }
  }, [menuVisible, installOpen]);
  const sidebarNav = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const nav = sidebarNav.current;
    if (!nav) return;

    const restore = () => {
      if (!nav.clientHeight) return;
      try {
        const top = Number(sessionStorage.getItem(navScrollKey));
        if (Number.isFinite(top) && top >= 0) nav.scrollTop = top;
      } catch {
        // Reading session storage is optional; a mounted menu scrolls normally.
      }
    };
    restore();
    // Keep the desktop position when coming back from the mobile layout.
    const desktop = window.matchMedia('(min-width: 1024px)');
    desktop.addEventListener('change', restore);
    return () => desktop.removeEventListener('change', restore);
  }, []);

  const location = useLocation();
  const [standalone, setStandalone] = useState(() => window.matchMedia('(display-mode: standalone)').matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone));
  useEffect(() => { setMoreOpen(false); }, [location.pathname]);
  useEffect(() => {
    const media = window.matchMedia('(display-mode: standalone)');
    const sync = () => setStandalone(media.matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone));
    media.addEventListener('change', sync);
    window.addEventListener('appinstalled', sync);
    return () => { media.removeEventListener('change', sync); window.removeEventListener('appinstalled', sync); };
  }, []);
  const mobileTabs = [
    { section: 'schedule', to: '/admin/program', label: 'Rundă', icon: CalendarClock },
    { section: 'discounts', to: '/admin/reduceri', label: 'Reduceri', icon: WalletCards },
    { section: 'supplier', to: '/admin/furnizor', label: 'Furnizor', icon: ClipboardCheck },
    { section: 'payments', to: '/admin/plati', label: 'Plăți', icon: WalletCards },
  ] as const;
  const secondaryGroups = navigationGroups.map(group => ({
    id:group.id, label: group.label,
    items: [...group.items].filter(item => !mobileTabs.some(tab => tab.section === item.section)),
  })).filter(group => group.items.length);
  const secondaryActive = secondaryGroups.some(group => group.items.some(item => item.section === section));

  return (
    <main data-manager-section={section} data-manager-theme={theme} data-manager-compact={compact ? "true" : "false"} className="manager-shell manager-premium manager-atelier min-h-screen bg-[#f2f5ed] text-[#173d2c]">
      <div className="manager-frame grid min-h-screen w-full min-w-0">
        <aside className="manager-aside min-w-0 border-b border-[#d9e3d7] bg-white/90 lg:border-b-0 lg:border-r">
          <div className="manager-aside-brand flex items-center justify-between gap-2 px-4 py-4 lg:px-4">
            <Link to="/admin" className="flex min-w-0 items-center gap-3">
              <img src="/valera-logo.svg?v=8" alt="Bunătăți cu Valera" className="size-11 shrink-0 rounded-full border border-[#d9e3d7] bg-white object-cover" />
              <div className="manager-brand-copy min-w-0">
                <strong className="block truncate font-serif text-lg">Bunătăți Manager</strong>
                <span className="block text-xs">ATELIER · SPAȚIU PRIVAT</span>
              </div>
            </Link>
            <button type="button" onClick={toggleCompact} className="manager-rail-toggle hidden lg:grid" aria-label={compact ? "Extinde meniul" : "Restrânge meniul"} aria-expanded={!compact} title={compact ? "Extinde meniul" : "Restrânge meniul"}>{compact?<PanelLeftOpen size={18}/>:<PanelLeftClose size={18}/>}</button>
            <Link to="/" className="grid size-10 shrink-0 place-items-center rounded-xl border border-[#d9e3d7] text-[#607269] lg:hidden" title="Deschide catalogul">
              <ExternalLink className="size-4" />
            </Link>
          </div>

          <nav
            ref={sidebarNav}
            aria-label="Navigare panou manager"
            className="manager-sidebar-nav hidden px-4 lg:px-3"
            onScroll={({currentTarget: nav}) => {
              if (!nav.clientHeight) return;
              try { sessionStorage.setItem(navScrollKey, String(nav.scrollTop)); } catch { /* optional */ }
            }}
          >
            {navigationGroups.map((group) => (
              <div key={group.id} className="manager-sidebar-group contents lg:block" data-active-group={activeGroup===group.id}>
                {group.id!=='overview'&&<button type="button" className="manager-group-toggle" aria-expanded={!collapsed.includes(group.id)} aria-controls={'manager-group-'+group.id} onClick={()=>toggleGroup(group.id)}><span>{group.label}</span><ChevronDown size={13} aria-hidden="true"/></button>}
                <div id={'manager-group-'+group.id} hidden={!compact&&group.id!=='overview'&&collapsed.includes(group.id)} className="manager-sidebar-links contents lg:grid">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    return (
                      <NavLink
                        key={item.section}
                        to={item.to}
                        end={'end' in item ? item.end : undefined}
                        className="manager-sidebar-link"
                        aria-label={item.label} title={item.label}
                      >
                        <span className="manager-nav-icon-shell"><Icon className="manager-nav-icon size-4" aria-hidden="true" /></span>
                        <span className="manager-nav-label">{item.label}</span>
                        <ChevronRight className="manager-nav-arrow size-3.5" aria-hidden="true" />
                      </NavLink>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>

          <div className="manager-aside-footer hidden shrink-0 px-4 lg:block">
            {!standalone && <button type="button" onClick={event => {menuTrigger.current = event.currentTarget;setInstallOpen(true);}} className="manager-rail-action mb-2 flex w-full items-center gap-2 rounded-xl px-3.5 py-3 text-sm font-semibold" aria-label="Instalează aplicația" title="Instalează aplicația"><Smartphone className="size-4" /><span>Instalează aplicația</span></button>}
            <Link to="/" className="manager-rail-action flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-sm font-semibold" aria-label="Deschide catalogul" title="Deschide catalogul">
              <ExternalLink className="size-4" /><span>Deschide catalogul</span>
            </Link>
          </div>
        </aside>

        <div className="min-w-0">
          <header className="manager-header atelier-manager-header border-b border-[#d9e3d7] bg-white/75 px-4 py-5 backdrop-blur sm:px-7 lg:px-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-[.12em] text-[#8b6b3f]">{copy.eyebrow}</p>
                <h1 className="mt-1 font-serif text-3xl font-semibold">{copy.title}</h1>
                <p className="mt-1 text-sm text-[#74837b]">{copy.description}</p>
              </div>
              <div className="flex flex-wrap gap-2">{actions}<button type="button" className="rounded-xl border bg-white p-2.5" title={"Temă: "+theme} aria-label={"Schimbă tema: "+theme} onClick={cycleTheme}>{theme==="dark"?<Moon size={18}/>:<Sun size={18}/>}</button></div>
            </div>
          </header>

          <div className="manager-content atelier-manager-content min-w-0 p-3 sm:p-6 lg:p-8" data-section={section} key={section}>{children}</div>
        </div>
      </div>
      <nav className="manager-tabbar lg:hidden" aria-label="Navigare rapidă">
        {mobileTabs.map(tab => { const Icon = tab.icon; return <NavLink key={tab.section} to={tab.to} end className={({isActive}) => 'manager-tab ' + (isActive ? 'manager-tab-active' : '')}><span><Icon size={22}/></span><small>{tab.label}</small></NavLink>; })}
        <button type="button" className={'manager-tab ' + (secondaryActive || moreOpen ? 'manager-tab-active' : '')} aria-expanded={moreOpen} aria-controls="manager-menu-dialog" aria-haspopup="dialog" onClick={event => {menuTrigger.current = event.currentTarget;setMoreOpen(true);}}><span><Menu size={22}/></span><small>Meniu</small></button>
      </nav>
      <dialog id="manager-menu-dialog" ref={menuDialog} className="manager-overlay"
        aria-labelledby="manager-menu-title"
        onCancel={event => { event.preventDefault(); closeMenu(); }}
        onClick={event => { if (event.target === event.currentTarget) closeMenu(); }}>
        <section className="manager-sheet">
          <div className="manager-handle" aria-hidden="true"/>
          <div className="manager-sheet-heading">
            <div><p className="manager-menu-kicker">BUNĂTĂȚI MANAGER</p><h2 id="manager-menu-title" className="font-serif text-2xl font-semibold">{installOpen ? 'Instalează Bunătăți Manager' : 'Meniu'}</h2></div>
            <button ref={closeButton} type="button" className="manager-menu-close" aria-label="Închide" onClick={closeMenu}><X size={19}/></button>
          </div>
          {installOpen ? <div className="space-y-3 text-sm text-[#52645b]"><p>Pe iPhone, deschide această pagină în Safari, apasă Partajează, apoi Adaugă pe ecranul principal. Activează Deschide ca aplicație web, dacă apare.</p><p>Pe Android sau desktop, folosește opțiunea de instalare din meniul browserului, dacă este disponibilă.</p><p>Aplicația utilizează contul de administrator și necesită internet pentru date actualizate.</p></div> : <>
            {secondaryGroups.map((group, index) => <div key={group.label} className={'manager-sheet-group manager-sheet-group-' + index}>
              <h3>{group.label}</h3>
              <div className="manager-sheet-grid">{group.items.map(item => { const Icon = item.icon; return <NavLink key={item.section} to={item.to} onClick={closeMenu} className="manager-menu-item"><Icon size={19} aria-hidden="true"/><strong>{item.label}</strong></NavLink>; })}</div>
            </div>)}
            <div className="manager-sheet-tools">
              {!standalone && <button type="button" className="manager-menu-item" onClick={() => {setMoreOpen(false);setInstallOpen(true);}}><Smartphone size={19}/><strong>Instalează aplicația</strong></button>}
              <a href="/" target="_blank" rel="noopener noreferrer" className="manager-menu-item"><ExternalLink size={19}/><strong>Deschide catalogul</strong></a>
            </div>
          </>}
        </section>
      </dialog>
    </main>
  );
}
