import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Download, Eye, EyeOff, ImagePlus, LogOut, Minus, Pencil, Plus, RefreshCw, Save, ShieldCheck, Trash2, WalletCards, X } from 'lucide-react';
import { GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CATALOG_UPDATED_AT, categories, priceLabel, products as catalogProducts, quantityLabel, retiredCatalogProducts, type Product as CatalogProduct, type QuantityUnit } from '@/lib/products';
import { auth } from '@/lib/firebase';
import { adminLogin, clearAdminSession, deleteDocument, getAdminSession, getDocument, listCollection, saveExternalAdminSession, setDocument, updateDocument, updateOrdersWithHistory } from '@/lib/firebaseRest';
import AdminLayout, { type AdminSection } from '@/components/AdminLayout';
import AdminWowDashboard from '@/components/AdminWowDashboard';
import RoundSeparationPanel from '@/components/RoundSeparationPanel';
import OrderDeadlineTimeEditor from '@/components/OrderDeadlineTimeEditor';
import SellerExcelExport from '@/components/SellerExcelExport';
import PackingModePanel from '@/components/PackingModePanel';
import SmartViberPanel from '@/components/SmartViberPanel';
import ViberCampaignPanel from '@/components/ViberCampaignPanel';
import {SupplierPanel,ClientsPanel,FinancePanel,HistoryPanel} from '@/components/ManagerOperations';
import TelegramSettings from '@/components/TelegramSettings';
import TelegramNotices from '@/components/TelegramNotices';
import RoundPaymentPanel from '@/components/RoundPaymentPanel';
import CollectiveGoalsPanel from '@/components/CollectiveGoalsPanel';
import { totalWeightGrams } from '@/lib/collectiveKg';
import { effectiveRound, roundMeta, groupRoundOrders, orderDiscountBani, receivedOrderBani } from '@/lib/orderRounds';

type OrderItem = { productId?: string; productName?: string; category?: string; grams?: number; quantityUnit?: string; lineTotalBani?: number };
type Order = { id: string; orderCode?: string; customerName?: string; phone?: string; totalBani?: number; discountBani?: number; receivedBani?: number; paid?: boolean; status?: string; createdAt?: Date | string | null; scheduledOrderDates?: string[]; roundId?: string; roundLabel?: string; roundSequence?: number; items?: OrderItem[] };
type Product = CatalogProduct & { active?: boolean; isNew?: boolean; promo?: boolean; sortOrder?: number; createdAt?: unknown; updatedAt?: unknown };
type ProductDraft = { name: string; category: string; priceLei: string; baseGrams: string; stepGrams: string; quantityUnit: QuantityUnit; stockLimit: string; imageUrl: string; active: boolean; isNew: boolean; promo: boolean };
type OrderDraftItem = { productId: string; productName: string; category: string; grams: number };

const emptyDraft: ProductDraft = { name: '', category: 'Nuci', priceLei: '', baseGrams: '1000', stepGrams: '500', quantityUnit: 'g', stockLimit: '', imageUrl: '', active: true, isNew: false, promo: false };
const unitOptions: Array<{ value: QuantityUnit; label: string }> = [
  { value: 'g', label: 'grame' },
  { value: 'ml', label: 'mililitri' },
  { value: 'buc', label: 'bucăți' },
  { value: 'pachet', label: 'pachete' },
  { value: 'borcan', label: 'borcane' },
  { value: 'cofraj', label: 'cofraje' },
];

function lei(bani = 0) { return new Intl.NumberFormat('ro-MD', { maximumFractionDigits: 2 }).format(bani / 100); }
function slugify(value: string) { return value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
function orderDate(order: Order) { const d = order.createdAt instanceof Date ? order.createdAt : new Date(order.createdAt || Date.now()); return Number.isNaN(d.getTime()) ? new Date() : d; }
function monthKey(date: Date) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`; }
function monthLabel(key: string) { const [y, m] = key.split('-').map(Number); return new Intl.DateTimeFormat('ro-MD', { month: 'long', year: 'numeric' }).format(new Date(y, m - 1, 1)); }
function formatOrderDate(value: string) { const [y, m, d] = value.split('-').map(Number); return new Intl.DateTimeFormat('ro-MD', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(y, m - 1, d)); }
function timeout<T>(promise: Promise<T>, ms: number, code: string): Promise<T> { return Promise.race([promise, new Promise<T>((_, reject) => window.setTimeout(() => reject(new Error(code)), ms))]); }
function friendly(message: string) {
  if (message.includes('INVALID_LOGIN_CREDENTIALS')) return 'Emailul sau parola nu sunt corecte în Firebase Authentication.';
  if (message.includes('OPERATION_NOT_ALLOWED')) return 'Loginul Email/Password nu este activat în Firebase Authentication.';
  if (message.includes('AUTH_TIMEOUT')) return 'Firebase Authentication nu a răspuns. Încearcă din nou.';
  if (message.includes('PERMISSION_DENIED') || message.includes('403')) return 'Contul este autentificat, dar nu are permisiune de administrator în Firestore.';
  if (message.includes('auth/unauthorized-domain')) return 'Domeniul comanda-bunatati.pages.dev nu este autorizat în Firebase Authentication.';
  if (message.includes('auth/operation-not-allowed')) return 'Google Sign-In nu este activat în Firebase Authentication.';
  if (message.includes('auth/popup-blocked')) return 'Browserul a blocat fereastra Google. Permite pop-up pentru acest site și încearcă din nou.';
  if (message.includes('auth/popup-closed-by-user')) return 'Fereastra Google a fost închisă înainte de autentificare.';
  return message;
}
function updatedAtMillis(value: unknown) {
  if (!value) return 0;
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value).getTime();
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (typeof value === 'object' && value !== null && 'toMillis' in value) {
    const toMillis = (value as { toMillis?: () => number }).toMillis;
    return typeof toMillis === 'function' ? toMillis.call(value) : 0;
  }
  return 0;
}
function mergeCatalog(remoteProducts: Product[]) {
  const remoteById = new Map(remoteProducts.map((product) => [product.id, product]));
  const catalogIds = new Set(catalogProducts.map((product) => product.id));
  const refreshed = catalogProducts.map<Product>((catalogProduct, index) => {
    const remote = remoteById.get(catalogProduct.id);
    if (!remote) return { ...catalogProduct, sortOrder: index };
    if (updatedAtMillis(remote.updatedAt) > CATALOG_UPDATED_AT) return { ...catalogProduct, ...remote, id: catalogProduct.id };
    return { ...catalogProduct, active: remote.active, isNew: remote.isNew, promo: remote.promo, sortOrder: remote.sortOrder ?? index };
  });
  const customProducts = remoteProducts.filter((product) =>
    !catalogIds.has(product.id) && updatedAtMillis(product.createdAt) > CATALOG_UPDATED_AT
  );
  return [...refreshed, ...customProducts].sort((a, b) => (a.sortOrder ?? 9999) - (b.sortOrder ?? 9999));
}
function orderProduct(productId: string | undefined, productList: CatalogProduct[]) {
  return productList.find((item) => item.id === productId)
    || catalogProducts.find((item) => item.id === productId)
    || retiredCatalogProducts.find((item) => item.id === productId);
}
function orderQuantityLabel(productId: string | undefined, amount = 0, productList: CatalogProduct[] = catalogProducts) {
  const product = orderProduct(productId, productList);
  if (product) return quantityLabel(product, amount);
  return amount >= 1000 ? `${amount / 1000} kg` : `${amount} g`;
}

function prepareProductImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) { reject(new Error('Alege un fișier de tip imagine.')); return; }
    if (file.size > 12 * 1024 * 1024) { reject(new Error('Imaginea este prea mare. Limita este 12 MB.')); return; }
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const width = 1200;
      const height = 675;
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      const context = canvas.getContext('2d');
      if (!context) { URL.revokeObjectURL(objectUrl); reject(new Error('Imaginea nu a putut fi pregătită.')); return; }
      const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
      const sourceWidth = width / scale;
      const sourceHeight = height / scale;
      const sourceX = (image.naturalWidth - sourceWidth) / 2;
      const sourceY = (image.naturalHeight - sourceHeight) / 2;
      context.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, width, height);
      let result = canvas.toDataURL('image/jpeg', 0.8);
      if (result.length > 700_000) result = canvas.toDataURL('image/jpeg', 0.62);
      URL.revokeObjectURL(objectUrl);
      if (result.length > 900_000) reject(new Error('Imaginea nu poate fi comprimată suficient. Alege una mai simplă.'));
      else resolve(result);
    };
    image.onerror = () => { URL.revokeObjectURL(objectUrl); reject(new Error('Imaginea nu poate fi citită.')); };
    image.src = objectUrl;
  });
}

export default function AdminStablePage({ section = 'dashboard' }: { section?: AdminSection }) {
  const [authorized, setAuthorized] = useState(false);
  const [email, setEmail] = useState('valerkasvetlicenco@icloud.com');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [orders, setOrders] = useState<Order[]>([]);
  const [expandedGroups, setExpandedGroups] = useState<string[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedMonth, setSelectedMonth] = useState(monthKey(new Date()));
  const [selectedRoundId, setSelectedRoundId] = useState('');
  const [dates, setDates] = useState<string[]>([]);
  const [scheduleMessage, setScheduleMessage] = useState('');
  const [newDate, setNewDate] = useState('');
  const [collectorName, setCollectorName] = useState('');
  const [collectorPhone, setCollectorPhone] = useState('');
  const [collectorPaymentLink, setCollectorPaymentLink] = useState('');
  const [scheduleClosed, setScheduleClosed] = useState(false);
  const [roundId, setRoundId] = useState('');
  const [roundLabel, setRoundLabel] = useState('');
  const [roundSequence, setRoundSequence] = useState(1);
  const [roundMonth, setRoundMonth] = useState(monthKey(new Date()));
  const [draft, setDraft] = useState<ProductDraft>(emptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [imageBusy, setImageBusy] = useState(false);
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [orderDraftItems, setOrderDraftItems] = useState<OrderDraftItem[]>([]);
  const [orderProductToAdd, setOrderProductToAdd] = useState('');

  const loadAll = async () => {
    setBusy(true); setError('');
    try {
      const [ordersData, productsData, schedule, miaCollector, legacyMiaPayment] = await timeout(Promise.all([
        listCollection('groupOrders'),
        listCollection('products'),
        getDocument('settings/orderSchedule'),
        getDocument('settings/miaCollector'),
        getDocument('settings/miaPayment'),
      ]), 10000, 'FIRESTORE_TIMEOUT');
      setOrders((ordersData as Order[]).sort((a, b) => orderDate(b).getTime() - orderDate(a).getTime()));
      setProducts(mergeCatalog(productsData as Product[]));
      setDates(Array.isArray(schedule?.dates) ? schedule.dates : []);
      setScheduleMessage(typeof schedule?.message === 'string' ? schedule.message : '');
      setScheduleClosed(Boolean(schedule?.closed));
      const scheduleMonth = typeof schedule?.roundMonth === 'string' && schedule.roundMonth
        ? schedule.roundMonth
        : (Array.isArray(schedule?.dates) && typeof schedule.dates[0] === 'string' ? schedule.dates[0].slice(0, 7) : monthKey(new Date()));
      const scheduleSequence = typeof schedule?.roundSequence === 'number'
        ? schedule.roundSequence
        : typeof schedule?.roundSequence === 'string'
          ? Number(schedule.roundSequence) || 1
          : 1;
      const fallbackRound = roundMeta(scheduleMonth, scheduleSequence);
      const activeRoundId = typeof schedule?.roundId === 'string' && schedule.roundId ? schedule.roundId : fallbackRound.roundId;
      const activeRoundLabel = typeof schedule?.roundLabel === 'string' && schedule.roundLabel ? schedule.roundLabel : fallbackRound.roundLabel;
      setRoundId(activeRoundId);
      setRoundLabel(activeRoundLabel);
      setRoundSequence(scheduleSequence);
      setRoundMonth(scheduleMonth);
      setSelectedRoundId((current) => current || activeRoundId);
      setCollectorName(
        typeof miaCollector?.name === 'string' && miaCollector.name
          ? miaCollector.name
          : typeof legacyMiaPayment?.recipientName === 'string'
            ? legacyMiaPayment.recipientName
            : '',
      );
      setCollectorPhone(
        typeof miaCollector?.phone === 'string' && miaCollector.phone
          ? miaCollector.phone
          : typeof legacyMiaPayment?.phone === 'string'
            ? legacyMiaPayment.phone
            : '',
      );
      setCollectorPaymentLink(
        typeof miaCollector?.paymentLink === 'string' && miaCollector.paymentLink
          ? miaCollector.paymentLink
          : typeof legacyMiaPayment?.paymentLink === 'string'
            ? legacyMiaPayment.paymentLink
            : '',
      );
    } catch (e) {
      setError(`Panoul nu poate încărca datele: ${friendly((e as Error).message)}`);
    } finally { setBusy(false); }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const session = await timeout(getAdminSession(), 2500, 'SESSION_TIMEOUT');
        if (!cancelled && session) {
          setAuthorized(true);
          await loadAll();
        }
      } catch {
        // Loginul rămâne disponibil.
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const login = async (event: React.FormEvent) => {
    event.preventDefault(); setError(''); setBusy(true);
    try {
      await timeout(adminLogin(email.trim(), password), 10000, 'AUTH_TIMEOUT');
      setAuthorized(true);
      await loadAll();
    } catch (e) {
      clearAdminSession();
      setAuthorized(false);
      setError(`Autentificarea nu a reușit: ${friendly((e as Error).message)}`);
    } finally { setBusy(false); }
  };

  const loginGoogle = async () => {
    setError('');
    setBusy(true);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const result = await signInWithPopup(auth, provider);
      const token = await result.user.getIdToken(true);
      saveExternalAdminSession({
        idToken: token,
        uid: result.user.uid,
        email: (result.user.email || '').toLowerCase(),
      });
      setAuthorized(true);
      await loadAll();
    } catch (e) {
      clearAdminSession();
      try { await signOut(auth); } catch {}
      setError(`Google: ${friendly((e as Error).message)}`);
      setAuthorized(false);
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    setBusy(true);
    clearAdminSession();
    try { await signOut(auth); } catch {}
    setAuthorized(false);
    setOrders([]);
    setProducts([]);
    window.location.replace('/admin?loggedout=1');
  };

  const monthOptions = useMemo(() => {
    const keys = new Set(orders.map((o) => effectiveRound(o).roundMonth));
    keys.add(monthKey(new Date()));
    if (roundMonth) keys.add(roundMonth);
    return [...keys].sort().reverse();
  }, [orders, roundMonth]);

  const roundOptions = useMemo(() => {
    const map = new Map<string, { id: string; label: string; sequence: number }>();
    orders
      .filter((order) => effectiveRound(order).roundMonth === selectedMonth)
      .forEach((order) => {
        const round = effectiveRound(order);
        map.set(round.roundId, { id: round.roundId, label: round.roundLabel, sequence: round.roundSequence });
      });
    if (roundMonth === selectedMonth && roundId) {
      map.set(roundId, { id: roundId, label: roundLabel || roundMeta(roundMonth, roundSequence).roundLabel, sequence: roundSequence });
    }
    return [...map.values()].sort((a, b) => a.sequence - b.sequence);
  }, [orders, selectedMonth, roundId, roundLabel, roundSequence, roundMonth]);

  useEffect(() => {
    if (!roundOptions.length) {
      setSelectedRoundId('');
      return;
    }
    if (roundOptions.some((option) => option.id === selectedRoundId)) return;
    const active = roundOptions.find((option) => option.id === roundId);
    setSelectedRoundId((active || roundOptions[roundOptions.length - 1]).id);
  }, [roundOptions, selectedRoundId, roundId]);

  const visibleOrders = useMemo(() => orders.filter((order) => {
    if (effectiveRound(order).roundMonth !== selectedMonth) return false;
    if (!selectedRoundId) return true;
    return effectiveRound(order).roundId === selectedRoundId;
  }), [orders, selectedMonth, selectedRoundId]);

  const groupedOrders = useMemo(() => groupRoundOrders(visibleOrders), [visibleOrders]);
  const editingOrder = editingOrderId ? orders.find((order) => order.id === editingOrderId) : undefined;
  const orderDraftTotalBani = useMemo(() => orderDraftItems.reduce((sum, item) => {
    const product = orderProduct(item.productId, products);
    return product ? sum + Math.round((product.priceLei * item.grams / product.baseGrams) * 100) : sum;
  }, 0), [orderDraftItems, products]);
  const availableOrderProducts = products.filter((product) => product.active !== false);
  const productCategories = [...new Set([...categories, ...products.map((product) => product.category)])];

  const removeOrder = async (o: Order) => { if (o.paid || receivedOrderBani(o)>0) {setError('Anulează confirmarea plății din secțiunea Plăți înainte de ștergere.');return;} if (!window.confirm(`Ștergi comanda lui ${o.customerName || 'acest coleg'}?`)) return; try { await updateOrdersWithHistory([{path:`groupOrders/${o.id}`,data:{archivedAt:new Date()}}],'Arhivare'); setNotice('Comanda a fost arhivată. O poți recupera din Istoric.'); await loadAll(); } catch (e) { setError(friendly((e as Error).message)); } };
  const startOrderEdit = (order: Order) => {
    if (order.paid || receivedOrderBani(order)>0) {setError('Anulează confirmarea plății din secțiunea Plăți înainte de a modifica această comandă.');return;}
    window.setTimeout(() => document.getElementById('manager-order-editor')?.scrollIntoView({behavior:'smooth',block:'start'}),0);
    const combined = new Map<string, OrderDraftItem>();
    (order.items || []).forEach((item, index) => {
      const productId = item.productId || `produs-necunoscut-${index}`;
      const current = combined.get(productId);
      if (current) current.grams += Number(item.grams) || 0;
      else combined.set(productId, {
        productId,
        productName: item.productName || 'Produs',
        category: item.category || '',
        grams: Number(item.grams) || 0,
      });
    });
    setEditingOrderId(order.id);
    setOrderDraftItems([...combined.values()]);
    setOrderProductToAdd('');
    setError('');
    setNotice('');
  };
  const cancelOrderEdit = () => { setEditingOrderId(null); setOrderDraftItems([]); setOrderProductToAdd(''); };
  const changeOrderItem = (productId: string, delta: number) => {
    setOrderDraftItems((current) => current
      .map((item) => item.productId === productId ? { ...item, grams: Math.max(0, item.grams + delta) } : item)
      .filter((item) => item.grams > 0));
  };
  const addOrderItem = () => {
    const product = products.find((item) => item.id === orderProductToAdd);
    if (!product) return;
    setOrderDraftItems((current) => {
      const existing = current.find((item) => item.productId === product.id);
      if (existing) return current.map((item) => item.productId === product.id ? { ...item, grams: item.grams + product.stepGrams } : item);
      return [...current, { productId: product.id, productName: product.name, category: product.category, grams: product.stepGrams }];
    });
    setOrderProductToAdd('');
  };
  const saveOrderEdit = async () => {
    if (!editingOrderId) return;
    const items = orderDraftItems.flatMap((draftItem) => {
      const product = orderProduct(draftItem.productId, products);
      if (!product || draftItem.grams <= 0) return [];
      return [{
        productId: product.id,
        productName: product.name,
        category: product.category,
        grams: draftItem.grams,
        quantityUnit: product.quantityUnit || 'g',
        lineTotalBani: Math.round((product.priceLei * draftItem.grams / product.baseGrams) * 100),
      }];
    });
    if (items.length === 0) { setError('Comanda trebuie să conțină cel puțin un produs.'); return; }
    const totalBani = items.reduce((sum, item) => sum + item.lineTotalBani, 0);
    if (editingOrder && (editingOrder.paid || receivedOrderBani(editingOrder)>0)) {setError('Anulează confirmarea plății înainte de a modifica produsele.');return;}
    if (editingOrder && orderDiscountBani(editingOrder)>totalBani) {setError('Redu mai întâi reducerea din Plăți.');return;}
    setBusy(true); setError('');
    try {
      await updateOrdersWithHistory([{path:`groupOrders/${editingOrderId}`,data:{items,totalBani,supplierConfirmedKey:null,packingChecks:[]}}],'Modificare produse');
      setNotice('Comanda a fost modificată și totalul a fost recalculat.');
      cancelOrderEdit();
      await loadAll();
    } catch (e) { setError(friendly((e as Error).message)); }
    finally { setBusy(false); }
  };
  const saveMiaCollector = async () => {
    const phone = collectorPhone.trim();
    if (!phone) {
      setError('Introdu numărul de telefon MIA al persoanei care colectează banii.');
      return;
    }
    if (collectorPaymentLink.trim()) {
      try {
        const link = new URL(collectorPaymentLink.trim());
        if (link.protocol !== 'https:' || link.hostname !== 'mia-qr.bnm.md' || link.username || link.password || link.port || link.pathname.length <= 1) throw new Error('Link invalid');
      } catch { setError('Introdu un link oficial HTTPS de la mia-qr.bnm.md.'); return; }
    }
    setBusy(true);
    setError('');
    try {
      await setDocument('settings/miaCollector', {
        name: collectorName.trim(),
        phone,
        paymentLink: collectorPaymentLink.trim(),
        updatedAt: new Date(),
      });
      try { await deleteDocument('settings/miaPayment'); } catch {}
      setNotice('Setările MIA au fost salvate. Apasă Actualizează în lista de achitare.');
    } catch (e) {
      setError(friendly((e as Error).message));
    } finally {
      setBusy(false);
    }
  };

  const saveSchedule = async (nextDates = dates, nextMessage = scheduleMessage, nextClosed = scheduleClosed) => {
    try {
      const normalizedDates = [...new Set(nextDates)].sort();
      const fallback = roundMeta(roundMonth || (normalizedDates[0]?.slice(0, 7) || monthKey(new Date())), roundSequence || 1);
      const activeRoundId = roundId || fallback.roundId;
      const activeRoundLabel = roundLabel || fallback.roundLabel;
      await updateDocument('settings/orderSchedule', {
        dates: normalizedDates,
        message: nextMessage.trim(),
        closed: nextClosed,
        roundId: activeRoundId,
        roundLabel: activeRoundLabel,
        roundSequence: roundSequence || 1,
        roundMonth: roundMonth || fallback.roundMonth,
        updatedAt: new Date(),
      });
      setDates(normalizedDates);
      setScheduleMessage(nextMessage);
      setScheduleClosed(nextClosed);
      setRoundId(activeRoundId);
      setRoundLabel(activeRoundLabel);
      setNotice(nextClosed ? `${activeRoundLabel} a fost închisă.` : 'Programul comenzii a fost actualizat.');
    } catch (e) {
      setError(friendly((e as Error).message));
    }
  };

  const startNewRound = async () => {
    if (!window.confirm('Creezi o rundă nouă? Comenzile rundei vechi rămân separate și nu vor intra în noile totaluri.')) return;
    const nowMonth = monthKey(new Date());
    const requestedMonth = newDate?.slice(0, 7) || dates[0]?.slice(0, 7) || '';
    const targetMonth = requestedMonth || (roundMonth && roundMonth !== nowMonth ? nowMonth : roundMonth) || nowMonth;
    const nextSequence = targetMonth === roundMonth ? (roundSequence || 1) + 1 : 1;
    const next = roundMeta(targetMonth, nextSequence);
    setBusy(true);
    setError('');
    try {
      await updateDocument('settings/orderSchedule', {
        dates: [],
        message: scheduleMessage.trim(),
        closed: false,
        roundId: next.roundId,
        roundLabel: next.roundLabel,
        roundSequence: next.roundSequence,
        roundMonth: next.roundMonth,
        updatedAt: new Date(),
      });
      await setDocument('settings/publicStats', {
        orderCount: 0,
        totalBani: 0,
        paidCount: 0,
        roundLabel: next.roundLabel,
        totalGrams: 0,
        topProductName: '',
        topProductAmount: 0,
        topProductUnit: '',
        productTotals: {},
        updatedAt: new Date(),
      });
      setRoundId(next.roundId);
      setRoundLabel(next.roundLabel);
      setRoundSequence(next.roundSequence);
      setRoundMonth(next.roundMonth);
      setSelectedMonth(next.roundMonth);
      setSelectedRoundId(next.roundId);
      setDates([]);
      setScheduleClosed(false);
      setNotice(`${next.roundLabel} a fost creată. Setează noul termen și trimite linkul colegilor.`);
    } catch (e) {
      setError(friendly((e as Error).message));
    } finally {
      setBusy(false);
    }
  };
  const startEdit = (p: Product) => { setEditingId(p.id); setDraft({ name: p.name, category: p.category, priceLei: String(p.priceLei), baseGrams: String(p.baseGrams), stepGrams: String(p.stepGrams), quantityUnit: p.quantityUnit || 'g', stockLimit: p.stockLimit ? String(p.stockLimit) : '', imageUrl: p.imageUrl || '', active: p.active !== false, isNew: !!p.isNew, promo: !!p.promo }); };
  const cancelEdit = () => { setEditingId(null); setDraft(emptyDraft); };
  const handleProductImage = async (file?: File) => {
    if (!file) return;
    setImageBusy(true); setError('');
    try {
      const imageUrl = await prepareProductImage(file);
      setDraft((current) => ({ ...current, imageUrl }));
    }
    catch (e) { setError(friendly((e as Error).message)); }
    finally { setImageBusy(false); }
  };
  const saveProduct = async (event: React.FormEvent) => {
    event.preventDefault();
    const name = draft.name.trim();
    const category = draft.category.trim();
    const priceLei = Number(draft.priceLei);
    const baseGrams = Number(draft.baseGrams);
    const stepGrams = Number(draft.stepGrams);
    const stockLimit = draft.stockLimit ? Number(draft.stockLimit) : undefined;
    if (!name || !category || priceLei <= 0 || baseGrams <= 0 || stepGrams <= 0 || (stockLimit !== undefined && stockLimit < stepGrams)) { setError('Completează corect produsul. Limita disponibilă trebuie să fie cel puțin cât pasul minim.'); return; }
    const id = editingId || slugify(name) || `produs-${Date.now()}`;
    setBusy(true); setError('');
    try {
      await setDocument(`products/${id}`, {
        name, category, priceLei, baseGrams, stepGrams,
        quantityUnit: draft.quantityUnit,
        stockLimit: stockLimit ?? null,
        imageUrl: draft.imageUrl || null,
        active: draft.active,
        isNew: draft.isNew,
        promo: draft.promo,
        sortOrder: editingId ? (products.find((p) => p.id === editingId)?.sortOrder ?? products.length) : products.length,
        updatedAt: new Date(),
        ...(editingId ? {} : { createdAt: new Date() }),
      });
      setNotice(editingId ? 'Produsul a fost actualizat.' : 'Produsul nou a fost adăugat în catalog.');
      cancelEdit();
      await loadAll();
    } catch (e) { setError(friendly((e as Error).message)); }
    finally { setBusy(false); }
  };
  const toggleProduct = async (p: Product) => { try { await setDocument(`products/${p.id}`, { ...p, active: p.active === false, updatedAt: new Date() }); await loadAll(); } catch (e) { setError(friendly((e as Error).message)); } };
  const removeProduct = async (p: Product) => { if (!window.confirm(`Ștergi produsul „${p.name}”?`)) return; try { const isCatalogProduct = catalogProducts.some((item) => item.id === p.id); if (isCatalogProduct) { await setDocument(`products/${p.id}`, { ...p, active: false, updatedAt: new Date() }); setNotice('Produsul standard a fost ascuns din catalog.'); } else { await deleteDocument(`products/${p.id}`); } await loadAll(); } catch (e) { setError(friendly((e as Error).message)); } };

  const exportCsv = () => {
    // Numeric cells use a decimal comma and no thousands separators.
    const csvMoney = (bani: number) => ((Number(bani) || 0) / 100).toFixed(2).replace('.', ',');
    const csvQty = (value?: number) => String(Number(value) || 0).replace('.', ',');
    const safeText = (value: unknown) => {
      const text = String(value ?? '');
      return /^[\s]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text) ? "'" + text : text;
    };
    const rows = [['Rundă','Coduri','Data','Nume','Telefon','Achitat (lei)','Rest (lei)','Produs','Categorie','Cantitate','Unitate','Produs (lei)','Total inițial (lei)','Reducere (lei)','Total final (lei)']];
    groupedOrders.forEach(group => {
      const o = group.entries[0];
      // Group-level amounts appear only once so SUM in Excel is correct.
      const items: (typeof group.items[number] | null)[] = group.items.length ? group.items : [null];
      items.forEach((i,index) => {
        const first = index === 0;
        const unit = i ? i.quantityUnit || 'g' : '';
        rows.push([
          safeText(effectiveRound(o).roundLabel), safeText(group.entries.map(entry => entry.orderCode || '').join(' / ')),
          orderDate(o).toLocaleString('ro-MD'), safeText(o.customerName), safeText(o.phone),
          first ? csvMoney(group.paidBani) : '', first ? csvMoney(group.totalBani-group.paidBani) : '',
          safeText(i?.productName), safeText(i?.category), i ? csvQty(i.grams) : '', safeText(unit === 'g' ? 'gr' : unit),
          i ? csvMoney(i.lineTotalBani || 0) : '',
          first ? csvMoney(group.grossBani) : '', first ? csvMoney(group.discountBani) : '', first ? csvMoney(group.totalBani) : '',
        ]);
      });
    });
    const csv = '\uFEFF' + rows.map(r => r.map(c => '"' + String(c).replaceAll('"','""') + '"').join(';')).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], {type:'text/csv;charset=utf-8'})); a.download = `comenzi-bunatati-${selectedRoundId || selectedMonth}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };

  if (!authorized) return <main className="manager-login-premium manager-login-atelier grid min-h-screen place-items-center p-5 text-[#173d2c]"><section className="manager-login-card w-full max-w-md rounded-[28px] border border-[#d9e3d7] bg-white p-8 shadow-xl"><Link to="/" className="mb-7 flex items-center gap-2 text-sm text-[#607269]"><ArrowLeft className="size-4" /> Înapoi la catalog</Link><img src="/valera-logo.svg?v=8" alt="Bunătăți împreună cu Valera" className="mb-5 size-20 rounded-full border border-[#d9e3d7] bg-white object-cover" /><p className="manager-panel-kicker">ACCES PRIVAT · ATELIER</p><h1 className="font-serif text-3xl font-semibold">Bunătăți Manager</h1><p className="manager-login-subtitle">Comenzi, clienți și încasări într-un singur loc.</p><form onSubmit={login} className="mt-7 space-y-3"><Input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" className="h-12 rounded-xl" /><Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Parolă" className="h-12 rounded-xl" /><Button disabled={busy || !email || !password} className="h-12 w-full rounded-xl bg-[#173d2c]">{busy ? 'Se autentifică…' : 'Intră în panou'}</Button></form><div className="my-4 flex items-center gap-3 text-xs text-[#8a968f]"><span className="h-px flex-1 bg-[#dfe7df]" />sau<span className="h-px flex-1 bg-[#dfe7df]" /></div><Button type="button" variant="outline" onClick={loginGoogle} disabled={busy} className="h-12 w-full rounded-xl">{busy ? 'Se conectează…' : 'Continuă cu Google'}</Button>{error && <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}</section></main>;

  return <AdminLayout section={section} actions={<><Button variant="outline" onClick={loadAll} disabled={busy}><RefreshCw /> Reîncarcă</Button>{section === 'orders' && <><Button onClick={exportCsv} className="bg-[#173d2c]"><Download /> CSV</Button><SellerExcelExport selectedMonth={selectedMonth} selectedRoundId={selectedRoundId} /></>}<Button type="button" variant="outline" size="icon" onClick={logout} disabled={busy} title="Ieșire"><LogOut /></Button></>}><div className="space-y-6">{error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}{notice && <p className="rounded-xl bg-[#e8f3df] p-3 text-sm text-[#315b32]">{notice}</p>}

  {section === 'dashboard' && <AdminWowDashboard />}
  {section === 'supplier' && <SupplierPanel/>}
  {section === 'clients' && <ClientsPanel/>}
  {section === 'finance' && <FinancePanel/>}
  {section === 'history' && <HistoryPanel/>}
  {section === 'packing' && <PackingModePanel />}
  {section === 'campaign' && <><ViberCampaignPanel /><SmartViberPanel/></>}

  {section === 'discounts' && <RoundPaymentPanel onClosed={loadAll} discountsOnly/>}
  {section === 'payments' && <><RoundPaymentPanel onClosed={loadAll}/><details className="rounded-[24px] border border-[#cfe0cf] bg-white p-5 sm:p-6" open={!collectorPaymentLink}><summary className="cursor-pointer font-semibold">Configurare MIA</summary><section className="mt-4">
    <div className="flex items-start gap-4">
      <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-[#e8f0e2]"><WalletCards className="size-5" /></span>
      <div>
        <p className="text-xs font-bold uppercase tracking-[.12em] text-[#6d7f72]">Setare unică</p>
        <h2 className="font-serif text-2xl font-semibold">Plăți prin MIA</h2>
        <p className="mt-1 text-sm text-[#74837b]">Aceste date sunt folosite doar pentru mesajul de achitare pregătit după confirmarea rundei.</p>
      </div>
    </div>

    <div className="mt-5 grid gap-4 lg:grid-cols-2">
      <label className="block"><span className="mb-1.5 block text-xs font-semibold text-[#607269]">Numele beneficiarului</span><Input value={collectorName} onChange={(e) => setCollectorName(e.target.value)} placeholder="Ex.: Valeriu" className="bg-white" /></label>
      <label className="block"><span className="mb-1.5 block text-xs font-semibold text-[#607269]">Numărul asociat MIA</span><Input type="tel" inputMode="tel" value={collectorPhone} onChange={(e) => setCollectorPhone(e.target.value)} placeholder="+373 6X XXX XXX" className="bg-white" /></label>
      <label className="block lg:col-span-2"><span className="mb-1.5 block text-xs font-semibold text-[#607269]">Link MIA <span className="font-normal text-[#87928c]">(opțional)</span></span><Input type="url" value={collectorPaymentLink} onChange={(e) => setCollectorPaymentLink(e.target.value)} placeholder="https://mia-qr.bnm.md/..." className="bg-white" /><span className="mt-1.5 block text-xs text-[#87928c]">Introdu linkul oficial MIA generat de aplicația bancară; este necesar pentru mesajul de achitare.</span></label>
    </div>

    <div className="mt-5 flex flex-col gap-3 rounded-2xl bg-[#f5f8f1] p-4 sm:flex-row sm:items-center sm:justify-between">
      <div><p className="text-sm font-semibold">{collectorName || 'Beneficiar MIA'}</p><p className="text-xs text-[#74837b]">{collectorPhone || 'Numărul MIA nu este setat'}</p></div>
      <Button type="button" onClick={saveMiaCollector} disabled={busy || !collectorPhone.trim()} className="bg-[#173d2c]"><Save /> Salvează MIA</Button>
    </div>
  </section></details></>}

  {section === 'orders' && <><section className="rounded-[22px] border bg-white p-4">
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <div>
        <p className="font-semibold">Perioada comenzilor</p>
        <p className="text-xs text-[#74837b]">Luna și runda sunt separate. Comenzile vechi fără rundă sunt considerate automat Runda #1.</p>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <select value={selectedMonth} onChange={(e) => { setSelectedMonth(e.target.value); setSelectedRoundId(''); }} className="h-11 rounded-xl border px-3">
          {monthOptions.map((k) => <option key={k} value={k}>{monthLabel(k)}</option>)}
        </select>
        <select value={selectedRoundId} onChange={(e) => setSelectedRoundId(e.target.value)} className="h-11 w-full min-w-0 rounded-xl border px-3 sm:w-auto">
          {roundOptions.map((option) => <option key={option.id} value={option.id}>{option.label}{option.id === roundId && !scheduleClosed ? ' · Activă' : ' · Închisă'}</option>)}
        </select>
      </div>
    </div>
    {roundOptions.length > 1 && <p className="mt-3 rounded-xl bg-[#fff7e8] px-3 py-2 text-xs text-[#7a5b2d]">Comenzile sunt păstrate în runda lor. Selectează o rundă pentru a-i vedea comenzile.</p>}
  </section>


  <section className="overflow-hidden rounded-[24px] border bg-white">
    <div className="flex flex-col gap-3 border-b p-5 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 className="font-serif text-2xl font-semibold">Comenzi · {roundOptions.find((option) => option.id === selectedRoundId)?.label || monthLabel(selectedMonth)}</h2>
        <p className="mt-1 text-sm text-[#74837b]">Comenzile sunt grupate după telefon. Aici modifici produsele sau ștergi comenzile; achitările se gestionează separat.</p>
      </div>
      <span className="rounded-full bg-[#eef3e8] px-3 py-1.5 text-sm font-semibold">{groupedOrders.length} comenzi</span>
    </div>

    {editingOrder && <div id="manager-order-editor" className="scroll-mt-4 border-b bg-[#f7faf4] p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div><p className="text-xs font-bold uppercase tracking-[.1em] text-[#74837b]">Editezi comanda</p><h3 className="mt-1 text-lg font-semibold">{editingOrder.customerName || 'Fără nume'} · {editingOrder.orderCode || '—'}</h3></div>
        <div className="text-left sm:text-right"><p className="text-xs text-[#74837b]">Total recalculat</p><strong className="font-serif text-2xl">{lei(orderDraftTotalBani)} lei</strong></div>
      </div>

      <div className="mt-4 space-y-2">
        {orderDraftItems.map((item) => {
          const product = orderProduct(item.productId, products);
          const step = product?.stepGrams || 250;
          return <div key={item.productId} className="flex flex-col gap-3 rounded-2xl border bg-white p-3 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1"><strong className="block truncate">{item.productName}</strong><span className="text-xs text-[#74837b]">{product ? priceLabel(product) : item.category}</span></div>
            <div className="flex items-center gap-1 rounded-xl border bg-[#f7f9f5] p-1">
              <Button type="button" variant="ghost" size="icon" onClick={() => changeOrderItem(item.productId, -step)} title="Micșorează cantitatea"><Minus /></Button>
              <strong className="min-w-20 text-center text-sm">{orderQuantityLabel(item.productId, item.grams, products)}</strong>
              <Button type="button" variant="ghost" size="icon" onClick={() => changeOrderItem(item.productId, step)} title="Mărește cantitatea"><Plus /></Button>
            </div>
            <Button type="button" variant="ghost" size="icon" onClick={() => setOrderDraftItems((current) => current.filter((candidate) => candidate.productId !== item.productId))} className="text-red-600" title="Șterge produsul din comandă"><Trash2 /></Button>
          </div>;
        })}
      </div>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <select value={orderProductToAdd} onChange={(event) => setOrderProductToAdd(event.target.value)} className="h-11 min-w-0 flex-1 rounded-xl border bg-white px-3">
          <option value="">Alege un produs de adăugat</option>
          {availableOrderProducts.map((product) => <option key={product.id} value={product.id}>{product.name} · {priceLabel(product)}</option>)}
        </select>
        <Button type="button" variant="outline" onClick={addOrderItem} disabled={!orderProductToAdd}><Plus /> Adaugă produs</Button>
      </div>
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" onClick={cancelOrderEdit}>Renunță</Button>
        <Button type="button" onClick={saveOrderEdit} disabled={busy || orderDraftItems.length === 0} className="bg-[#173d2c]"><Save /> Salvează comanda</Button>
      </div>
    </div>}

    <div className="manager-order-grid p-3 sm:p-5">
      {groupedOrders.map(group => {
        const customer=group.entries[0];
        const multiple=group.entries.length>1;
        const expanded=expandedGroups.includes(group.key);
        return <article key={group.key} className="manager-stat min-w-0 rounded-[22px] border bg-[#f7faf4] p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0"><h3 className="break-words text-lg font-semibold">{customer.customerName || 'Fără nume'}</h3><p className="text-xs text-[#74837b]">{customer.phone || '—'} · {multiple ? `${group.entries.length} trimiteri` : customer.orderCode || '—'}</p></div>
            <div className="text-right"><span className="block text-xs text-[#74837b]">Valoare produse</span><strong className="text-lg tabular-nums">{lei(group.grossBani)} lei</strong></div>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">{group.items.map((item,idx)=><span key={idx} className="max-w-full break-words rounded-xl bg-[#e9f0e3] px-2.5 py-1.5 text-xs">{item.productName} · {orderQuantityLabel(item.productId,item.grams||0,products)}</span>)}</div>
          {!multiple ? <div className="manager-action-pair mt-4">
            <Button variant="outline" onClick={()=>startOrderEdit(customer)}><Pencil/> Modifică</Button>
            <Button variant="outline" className="text-red-600" onClick={()=>void removeOrder(customer)}><Trash2/> Șterge</Button>
          </div> : <>
            <Button variant="outline" className="mt-4 w-full" aria-expanded={expanded} onClick={()=>setExpandedGroups(current=>expanded?current.filter(k=>k!==group.key):[...current,group.key])}>{expanded?'Ascunde trimiterile':'Modifică / șterge trimiteri'} </Button>
            {expanded && <div className="mt-3 space-y-2">{group.entries.map(o=><div key={o.id} className="rounded-2xl border bg-white p-3">
              <div className="flex justify-between gap-2 text-sm"><strong>{o.orderCode || 'Comandă'}</strong><strong>{lei(o.totalBani||0)} lei</strong></div>
              <p className="mt-1 text-xs text-[#74837b]">{orderDate(o).toLocaleDateString('ro-MD')}</p>
              <div className="mt-2 flex flex-wrap gap-1">{(o.items||[]).map((i,idx)=><span key={idx} className="rounded-lg bg-[#eef3e8] px-2 py-1 text-xs">{i.productName} · {orderQuantityLabel(i.productId,i.grams||0,products)}</span>)}</div>
              <div className="manager-action-pair mt-3"><Button size="sm" variant="outline" onClick={()=>startOrderEdit(o)}><Pencil/> Modifică</Button><Button size="sm" variant="outline" className="text-red-600" onClick={()=>void removeOrder(o)}><Trash2/> Șterge</Button></div>
            </div>)}</div>}
          </>}
        </article>;
      })}
      {!groupedOrders.length && <p className="py-10 text-center text-sm text-[#74837b]">Nu există comenzi în această rundă.</p>}
    </div>
  </section></>}

  {section === 'schedule' && <div className="space-y-5">{!scheduleClosed && <RoundSeparationPanel orders={orders} activeRoundId={roundId} onComplete={async (nextRoundId) => { setSelectedMonth('2026-11'); setSelectedRoundId(nextRoundId); await loadAll(); }} />}
    <section className={`rounded-[24px] border p-5 ${scheduleClosed ? 'border-[#e7c8aa] bg-[#fff4e8]' : 'border-[#cfe0cf] bg-[#f5faf2]'}`}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[.12em] text-[#74837b]">Starea rundei</p>
          <h2 className="mt-1 font-serif text-2xl font-semibold">{roundLabel || roundMeta(roundMonth, roundSequence).roundLabel}</h2>
          <p className="mt-1 text-sm text-[#74837b]">{scheduleClosed ? 'Runda este închisă.' : 'Runda este deschisă.'} Pentru o comandă suplimentară în aceeași lună, creează o rundă nouă — nu redeschide runda veche.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => void startNewRound()} disabled={busy}><Plus /> Rundă nouă</Button>
          <Button type="button" variant={scheduleClosed ? 'default' : 'outline'} onClick={() => void saveSchedule(dates, scheduleMessage, !scheduleClosed)} className={scheduleClosed ? 'bg-[#173d2c]' : ''}>
            {scheduleClosed ? 'Redeschide aceeași rundă' : 'Închide runda'}
          </Button>
        </div>
      </div>
    </section>

    <section className="rounded-[24px] border border-[#e4d4b8] bg-[#fffaf0] p-5">
      <h2 className="font-serif text-2xl font-semibold">Termen și mesaj public</h2>
      <div className="mt-4 flex flex-col gap-3 sm:flex-row"><Input type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} className="max-w-xs bg-white" /><Button onClick={() => { if (newDate) { void saveSchedule([...dates, newDate], scheduleMessage, scheduleClosed); setNewDate(''); } }} className="bg-[#173d2c]"><Plus /> Adaugă data</Button></div>
      {dates.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{dates.map((d) => <div key={d} className="flex items-center gap-2 rounded-full border bg-white py-1.5 pl-3 pr-1.5 text-sm"><span>{formatOrderDate(d)}</span><button onClick={() => void saveSchedule(dates.filter((x) => x !== d), scheduleMessage, scheduleClosed)} className="grid size-7 place-items-center text-red-600"><X className="size-4" /></button></div>)}</div>}
      <div className="mt-4 flex flex-col gap-2 sm:flex-row"><Input value={scheduleMessage} onChange={(e) => setScheduleMessage(e.target.value)} placeholder="Mesaj opțional" className="bg-white" /><Button variant="outline" onClick={() => void saveSchedule(dates, scheduleMessage, scheduleClosed)}><Save /> Salvează mesajul</Button></div>
      <OrderDeadlineTimeEditor />
    </section>
  </div>}

  {section === 'products' && <section className="rounded-[24px] border bg-white p-5">
    <div><h2 className="font-serif text-2xl font-semibold">Produse</h2><p className="mt-1 text-sm text-[#74837b]">Adaugă orice produs, inclusiv produse la bucată, cofraj sau borcan.</p></div>

    <form onSubmit={saveProduct} id="manager-product-editor" className="mt-5 scroll-mt-4 rounded-2xl border border-[#dce7d7] bg-[#f5f8f1] p-4 sm:p-5">
      <div className="mb-4 flex items-center justify-between gap-3"><h3 className="font-semibold">{editingId ? 'Modifică produsul' : 'Adaugă un produs nou'}</h3>{editingId && <span className="rounded-full bg-white px-3 py-1 text-xs text-[#74837b]">Editare</span>}</div>
      <div className="grid gap-4 lg:grid-cols-[180px_minmax(0,1fr)]">
        <div>
          <div className="relative aspect-video overflow-hidden rounded-2xl border bg-white">
            {draft.imageUrl ? <img src={draft.imageUrl} alt="Previzualizare produs" className="size-full object-cover" /> : <div className="grid size-full place-items-center text-center text-[#8a968f]"><div><ImagePlus className="mx-auto mb-2 size-8" /><span className="text-xs">Fotografia produsului</span></div></div>}
          </div>
          <label className="mt-2 flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl border bg-white text-sm font-semibold hover:bg-[#f8faf6]">
            <ImagePlus className="size-4" /> {imageBusy ? 'Se pregătește…' : 'Alege fotografia'}
            <input type="file" accept="image/*" className="hidden" disabled={imageBusy} onChange={(event) => { void handleProductImage(event.target.files?.[0]); event.currentTarget.value = ''; }} />
          </label>
          {draft.imageUrl && <button type="button" onClick={() => setDraft((current) => ({ ...current, imageUrl: '' }))} className="mt-2 w-full text-xs font-medium text-red-600">Elimină fotografia</button>}
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="block sm:col-span-2"><span className="mb-1.5 block text-xs font-semibold text-[#607269]">Denumire</span><Input value={draft.name} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} placeholder="Ex.: Ouă de casă" className="bg-white" /></label>
          <label className="block"><span className="mb-1.5 block text-xs font-semibold text-[#607269]">Categorie</span><Input list="product-categories" value={draft.category} onChange={(event) => setDraft((current) => ({ ...current, category: event.target.value }))} placeholder="Alege sau scrie una nouă" className="bg-white" /><datalist id="product-categories">{productCategories.map((category) => <option key={category} value={category} />)}</datalist></label>
          <label className="block"><span className="mb-1.5 block text-xs font-semibold text-[#607269]">Preț, lei</span><Input type="number" min="0.01" step="0.01" value={draft.priceLei} onChange={(event) => setDraft((current) => ({ ...current, priceLei: event.target.value }))} placeholder="35" className="bg-white" /></label>
          <label className="block"><span className="mb-1.5 block text-xs font-semibold text-[#607269]">Unitate</span><select value={draft.quantityUnit} onChange={(event) => { const quantityUnit = event.target.value as QuantityUnit; const defaults = quantityUnit === 'g' ? ['1000', '500'] : quantityUnit === 'ml' ? ['500', '500'] : quantityUnit === 'buc' ? ['10', '10'] : ['1', '1']; setDraft((current) => ({ ...current, quantityUnit, baseGrams: defaults[0], stepGrams: defaults[1] })); }} className="h-9 w-full rounded-md border bg-white px-3 text-sm">{unitOptions.map((unit) => <option key={unit.value} value={unit.value}>{unit.label}</option>)}</select></label>
          <label className="block"><span className="mb-1.5 block text-xs font-semibold text-[#607269]">Cantitate pentru acest preț</span><Input type="number" min="1" value={draft.baseGrams} onChange={(event) => setDraft((current) => ({ ...current, baseGrams: event.target.value }))} placeholder="10" className="bg-white" /></label>
          <label className="block"><span className="mb-1.5 block text-xs font-semibold text-[#607269]">Pas minim de comandă</span><Input type="number" min="1" value={draft.stepGrams} onChange={(event) => setDraft((current) => ({ ...current, stepGrams: event.target.value }))} placeholder="10" className="bg-white" /></label>
          <label className="block"><span className="mb-1.5 block text-xs font-semibold text-[#607269]">Limită per comandă (opțional)</span><Input type="number" min="1" value={draft.stockLimit} onChange={(event) => setDraft((current) => ({ ...current, stockLimit: event.target.value }))} placeholder="Ex.: 200" className="bg-white" /></label>
        </div>
      </div>
      <p className="mt-3 text-xs text-[#74837b]">Exemplu ouă: preț 35 lei, unitate „bucăți”, cantitate la preț 10, pas minim 10.</p>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={draft.active} onChange={(event) => setDraft((current) => ({ ...current, active: event.target.checked }))} /> Activ</label>
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={draft.isNew} onChange={(event) => setDraft((current) => ({ ...current, isNew: event.target.checked }))} /> Nou</label>
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={draft.promo} onChange={(event) => setDraft((current) => ({ ...current, promo: event.target.checked }))} /> Promo</label>
        <Button type="submit" disabled={busy || imageBusy} className="ml-auto bg-[#173d2c]">{editingId ? <Save /> : <Plus />} {editingId ? 'Salvează modificările' : 'Adaugă în catalog'}</Button>
        {editingId && <Button type="button" variant="outline" onClick={cancelEdit}>Renunță</Button>}
      </div>
    </form>

    {products.length > 0 && <div className="manager-product-grid mt-5">{products.map(p=><article key={p.id} className="min-w-0 rounded-2xl border bg-[#f7faf4] p-4">
      <div className="flex items-start gap-3">
        {p.imageUrl ? <img src={p.imageUrl} alt="" className="size-16 shrink-0 rounded-xl object-cover" loading="lazy"/> : <div className="grid size-16 shrink-0 place-items-center rounded-xl bg-[#e6ede1]"><ImagePlus className="size-5 text-[#74837b]"/></div>}
        <div className="min-w-0 flex-1"><h3 className="break-words font-semibold">{p.name}</h3><p className="text-xs text-[#74837b]">{p.category}</p><strong className="mt-1 block text-sm">{priceLabel(p)}</strong></div>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs"><span>{p.stockLimit ? `Limită: ${quantityLabel(p,p.stockLimit)}` : 'Fără limită'}</span><span className="rounded-full bg-white px-2 py-1 font-semibold">{p.active===false?'Ascuns':'Activ'}</span></div>
      <div className="manager-action-pair mt-4"><Button variant="outline" size="sm" onClick={()=>{startEdit(p);window.setTimeout(()=>document.getElementById('manager-product-editor')?.scrollIntoView({block:'start'}),0);}}><Pencil/> Modifică</Button><Button variant="outline" size="sm" onClick={()=>toggleProduct(p)}>{p.active===false?<Eye/>:<EyeOff/>}{p.active===false?'Afișează':'Ascunde'}</Button><Button variant="outline" size="sm" className="text-red-600" onClick={()=>removeProduct(p)}><Trash2/> Șterge</Button></div>
    </article>)}</div>}
  </section>}

  {section === 'goals' && <CollectiveGoalsPanel key={roundId} roundId={roundId} roundLabel={roundLabel} totalGrams={totalWeightGrams(orders.filter(order => effectiveRound(order).roundId === roundId))} />}

  {section === 'telegram' && <><TelegramSettings/><TelegramNotices/></>}

  {section === 'settings' && <><section className="rounded-[24px] border bg-white p-6">
    <div className="flex items-start gap-4">
      <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-[#e8f0e2]"><ShieldCheck className="size-5" /></span>
      <div>
        <h2 className="font-serif text-2xl font-semibold">Acces manager</h2>
        <p className="mt-1 text-sm text-[#74837b]">Sesiunea activă poate administra comenzile, catalogul, programul și plățile din Firebase.</p>
        <p className="mt-3 text-xs leading-5 text-[#87928c]">Reîncărcarea datelor și ieșirea din cont sunt disponibile permanent în bara de sus, ca să nu fie duplicate aici.</p><Link to="/admin/telegram" className="manager-next-link mt-4 inline-flex rounded-xl bg-[#173d2c] px-4 py-2.5 text-sm font-semibold text-white">Configurare bot și notificări Telegram →</Link>
      </div>
    </div>
  </section></>}

  </div></AdminLayout>;
}

