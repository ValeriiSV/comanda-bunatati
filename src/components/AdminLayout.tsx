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
  ClipboardCheck, Users, BarChart3, History, Moon, Sun, ChevronRight,
} from 'lucide-react';

export type AdminSection =
  | 'dashboard'
  | 'orders'
  | 'packing'
  | 'products'
  | 'goals'
  | 'schedule'
  | 'campaign'
  | 'payments'
  | 'settings' | 'supplier' | 'clients' | 'finance' | 'history';

const navScrollKey = 'bunatati-manager-sidebar-scroll-v1';

const navigationGroups = [
  {
    label: 'Privire generală',
    items: [
      { section: 'dashboard', to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
    ],
  },
  {
    label: 'Comenzi',
    items: [
      { section: 'orders', to: '/admin/comenzi', label: 'Comenzi', icon: ShoppingBag },
      { section: 'supplier', to: '/admin/furnizor', label: 'Furnizor', icon: ClipboardCheck },
      { section: 'clients', to: '/admin/clienti', label: 'Clienți', icon: Users },
      { section: 'packing', to: '/admin/pregatire', label: 'Pregătire & ridicare', icon: ScanLine },
    ],
  },
  {
    label: 'Catalog',
    items: [
      { section: 'products', to: '/admin/produse', label: 'Produse', icon: Package },
      { section: 'goals', to: '/admin/praguri', label: 'Praguri colective', icon: Target },
    ],
  },
  {
    label: 'Comunicare',
    items: [
      { section: 'schedule', to: '/admin/program', label: 'Program', icon: CalendarClock },
      { section: 'campaign', to: '/admin/viber', label: 'Campanie Viber', icon: MessageCircle },
    ],
  },
  {
    label: 'Finanțe & sistem',
    items: [
      { section: 'payments', to: '/admin/plati', label: 'Plăți / MIA', icon: WalletCards },
      { section: 'finance', to: '/admin/finante', label: 'Finanțe', icon: BarChart3 },
      { section: 'history', to: '/admin/istoric', label: 'Istoric', icon: History },
      { section: 'settings', to: '/admin/setari', label: 'Setări', icon: Settings },
    ],
  },
] as const;

const sectionCopy: Record<AdminSection, { eyebrow: string; title: string; description: string }> = {
  dashboard: { eyebrow: 'Privire de ansamblu', title: 'Dashboard', description: 'Cifrele importante și starea rundei curente.' },
  orders: { eyebrow: 'Administrare', title: 'Comenzi', description: 'Editează comenzile și descarcă exporturile.' },
  packing: { eyebrow: 'Operațiuni', title: 'Pregătire & ridicare', description: 'Pregătește comenzile, scanează QR și marchează predarea.' },
  products: { eyebrow: 'Catalog', title: 'Produse', description: 'Adaugă, modifică sau ascunde produsele din catalog.' },
  goals: { eyebrow: 'Catalog', title: 'Praguri colective', description: 'Setează pragul informativ în kilograme pentru rundă.' },
  schedule: { eyebrow: 'Runda de comandă', title: 'Program și termen', description: 'Deschide sau închide runda și configurează termenul.' },
  campaign: { eyebrow: 'Comunicare', title: 'Campanie Viber', description: 'Generează și distribuie mesajul rundei în grupul colegilor.' },
  payments: { eyebrow: 'Încasări', title: 'Plăți și MIA', description: 'Unicul loc pentru beneficiarul și datele de plată MIA.' },
  supplier: {eyebrow:'Operațiuni',title:'Furnizor',description:'Verifică disponibilitatea și cantitățile.'},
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
    { section: 'dashboard', to: '/admin', label: 'Acasă', icon: LayoutDashboard },
    { section: 'orders', to: '/admin/comenzi', label: 'Comenzi', icon: ShoppingBag },
    { section: 'packing', to: '/admin/pregatire', label: 'Ridicare', icon: ScanLine },
    { section: 'payments', to: '/admin/plati', label: 'Plăți', icon: WalletCards },
  ] as const;
  const secondaryGroups = navigationGroups.map(group => ({
    label: group.label,
    items: [...group.items].filter(item => !mobileTabs.some(tab => tab.section === item.section)),
  })).filter(group => group.items.length);
  const secondaryActive = secondaryGroups.some(group => group.items.some(item => item.section === section));

  return (
    <main data-manager-theme={theme} className="manager-shell min-h-screen bg-[#f2f5ed] text-[#173d2c]">
      <div className="manager-frame grid min-h-screen w-full min-w-0">
        <aside className="manager-aside min-w-0 border-b border-[#d9e3d7] bg-white/90 lg:border-b-0 lg:border-r">
          <div className="manager-aside-brand flex items-center justify-between gap-3 px-4 py-4 lg:px-5">
            <Link to="/admin" className="flex min-w-0 items-center gap-3">
              <img src="/valera-logo.svg?v=8" alt="Bunătăți cu Valera" className="size-11 shrink-0 rounded-full border border-[#d9e3d7] bg-white object-cover" />
              <div className="min-w-0">
                <strong className="block truncate font-serif text-lg">Bunătăți Manager</strong>
                <span className="block text-xs text-[#74837b]">Administrare privată</span>
              </div>
            </Link>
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
              <div key={group.label} className="manager-sidebar-group contents lg:block">
                <p className="mb-1 hidden px-3 text-[10px] font-bold uppercase tracking-[.14em] text-[#9aa59f] lg:block">{group.label}</p>
                <div className="manager-sidebar-links contents lg:grid">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    return (
                      <NavLink
                        key={item.section}
                        to={item.to}
                        end={'end' in item ? item.end : undefined}
                        className="manager-sidebar-link"
                      >
                        <Icon className="manager-nav-icon size-4" aria-hidden="true" />
                        <span>{item.label}</span>
                        <ChevronRight className="manager-nav-arrow size-3.5" aria-hidden="true" />
                      </NavLink>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>

          <div className="manager-aside-footer hidden shrink-0 px-4 lg:block">
            {!standalone && <button type="button" onClick={event => {menuTrigger.current = event.currentTarget;setInstallOpen(true);}} className="mb-2 flex w-full items-center gap-2 rounded-xl bg-[#e8efe3] px-3.5 py-3 text-sm font-semibold"><Smartphone className="size-4" /> Instalează aplicația</button>}
            <Link to="/" className="flex items-center gap-2 rounded-xl border border-[#d9e3d7] px-3.5 py-2.5 text-sm font-semibold text-[#607269] hover:bg-[#f2f5ed]">
              <ExternalLink className="size-4" /> Deschide catalogul
            </Link>
          </div>
        </aside>

        <div className="min-w-0">
          <header className="manager-header border-b border-[#d9e3d7] bg-white/75 px-4 py-5 backdrop-blur sm:px-7 lg:px-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-[.12em] text-[#8b6b3f]">{copy.eyebrow}</p>
                <h1 className="mt-1 font-serif text-3xl font-semibold">{copy.title}</h1>
                <p className="mt-1 text-sm text-[#74837b]">{copy.description}</p>
              </div>
              <div className="flex flex-wrap gap-2">{actions}<button type="button" className="rounded-xl border bg-white p-2.5" title={"Temă: "+theme} aria-label={"Schimbă tema: "+theme} onClick={cycleTheme}>{theme==="dark"?<Moon size={18}/>:<Sun size={18}/>}</button></div>
            </div>
          </header>

          <div className="manager-content min-w-0 p-3 sm:p-6 lg:p-8" key={section}>{children}</div>
        </div>
      </div>
      <nav className="manager-tabbar lg:hidden" aria-label="Navigare rapidă">
        {mobileTabs.map(tab => { const Icon = tab.icon; return <NavLink key={tab.section} to={tab.to} end={tab.section === 'dashboard'} className={({isActive}) => 'manager-tab ' + (isActive ? 'manager-tab-active' : '')}><span><Icon size={22}/></span><small>{tab.label}</small></NavLink>; })}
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
