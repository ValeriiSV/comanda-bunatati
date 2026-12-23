import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Link2, Send, Share2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useOrderSchedule } from '@/hooks/useOrderSchedule';
import { useRoundKgGoal } from '@/hooks/useRoundKgGoal';
import { formatKg, totalWeightGrams } from '@/lib/collectiveKg';
import { listCollection } from '@/lib/firebaseRest';
import { effectiveRound, groupRoundOrders, type GroupableOrder } from '@/lib/orderRounds';

const ORDER_URL = 'https://comanda-bunatati.pages.dev';
const TELEGRAM_URL = 'https://t.me/svbinace_bot';

function formatDate(value?: string, time?: string) {
  if (!value) return 'va fi anunțat';
  const [y, m, d] = value.split('-').map(Number);
  const text = new Intl.DateTimeFormat('ro-MD', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(y, m - 1, d));
  return time ? `${text}, ora ${time}` : text;
}

function remainingTime(date: string | undefined, time: string | undefined, now: number) {
  if (!date || !time || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  // Schedule deadlines use the same local calendar/time as the Manager.
  const deadline = new Date(`${date}T${time}:00`).getTime();
  if (!Number.isFinite(deadline)) return null;
  if (deadline <= now) return 'Termenul a expirat.';
  const minutes = Math.floor((deadline - now) / 60000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const restMinutes = minutes % 60;
  if (days) return `Timp rămas: ${days} ${days === 1 ? 'zi' : 'zile'}${hours ? ` și ${hours} ${hours === 1 ? 'oră' : 'ore'}` : ''}.`;
  if (hours) return `Timp rămas: ${hours} ${hours === 1 ? 'oră' : 'ore'}${restMinutes ? ` și ${restMinutes} min` : ''}.`;
  return minutes ? `Timp rămas: ${minutes} min.` : 'Timp rămas: mai puțin de 1 minut.';
}

function cleanInfoMessage(value?: string) {
  const message = (value || '').trim();
  if (!message) return '';
  const normalized = message.toLowerCase();
  if (
    normalized === 'comanda curentă este deschisă.' ||
    normalized === 'comanda curenta este deschisa.' ||
    normalized === 'comanda este deschisă.' ||
    normalized === 'comanda este deschisa.'
  ) return '';
  return message;
}

export default function ViberCampaignPanel() {
  const { schedule } = useOrderSchedule();
  const targetGrams = useRoundKgGoal(schedule.roundId);
  const [orders, setOrders] = useState<GroupableOrder[] | null>(null);
  const [now, setNow] = useState(Date.now);
  // Read the actual orders, not only the snapshot last published by the dashboard.
  // Same grouping and weighed-only calculation as the Manager's collective goal.
  useEffect(() => {
    let active = true;
    let pending = false;
    const refresh = async () => {
      if (pending || document.hidden) return;
      pending = true;
      try {
        const rows = await listCollection('groupOrders') as GroupableOrder[];
        if (active) setOrders(rows);
      } catch {
        if (active) setOrders(null);
      } finally {
        pending = false;
      }
    };
    void refresh();
    const timer = window.setInterval(refresh, 30000);
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    const onFocus = () => { setNow(Date.now()); void refresh(); };
    window.addEventListener('focus', onFocus);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.clearInterval(tick);
      window.removeEventListener('focus', onFocus);
    };
  }, []);
  const stats = useMemo(() => {
    if (!orders || !schedule.roundId) return null;
    const rows = orders.filter(order => effectiveRound(order).roundId === schedule.roundId);
    return {
      orderCount: groupRoundOrders(rows).length,
      totalBani: rows.reduce((sum, order) => sum + (Number(order.totalBani) || 0), 0),
      totalGrams: totalWeightGrams(rows),
    };
  }, [orders, schedule.roundId]);
  const [copied, setCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  const body = useMemo(() => {
    const info = cleanInfoMessage(schedule.message);
    const timeLeft = remainingTime(schedule.dates[0], schedule.cutoffTime, now);
    const closed = schedule.closed || timeLeft === 'Termenul a expirat.';
    const needed = stats && targetGrams ? Math.max(0, targetGrams - stats.totalGrams) : null;
    const progress = stats && targetGrams && needed !== null
      ? `🎯 Prag colectiv: ${formatKg(stats.totalGrams)} din ${formatKg(targetGrams)} kg. ${needed === 0 ? 'Prag atins! ✅' : closed ? `Au lipsit ${formatKg(needed)} kg.` : `Mai avem nevoie de ${formatKg(needed)} kg.`}`
      : targetGrams ? '🎯 Prag colectiv: totalul comenzilor nu este disponibil.' : '';

    return [
      '🥜 Bunătăți împreună cu Valera',
      '',
      closed ? '🔒 Comanda curentă este închisă.' : '🟢 Comanda este deschisă!',
      `⏰ Termen: ${formatDate(schedule.dates[0], schedule.cutoffTime)}`,
      closed ? '⌛ Perioada de comandă este închisă.' : timeLeft ? `⌛ ${timeLeft}` : '',
      stats?.orderCount
        ? `🔥 Suntem deja la ${stats.orderCount} ${stats.orderCount === 1 ? 'comandă' : 'comenzi'} și ${new Intl.NumberFormat('ro-MD').format(stats.totalBani / 100)} lei.`
        : '',
      progress,
      info ? `ℹ️ ${info}` : '',
      '',
      '🤖 Bot Telegram – suma de achitat și notificări:',
      TELEGRAM_URL,
      '👉 Comandă aici:',
    ].filter(Boolean).join('\n');
  }, [
    schedule.closed,
    schedule.dates,
    schedule.cutoffTime,
    schedule.message,
    stats,
    targetGrams,
    now,
  ]);

  const previewMessage = `${body}\n${ORDER_URL}`;

  const copy = async () => {
    await navigator.clipboard.writeText(previewMessage);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const copyLink = async () => {
    await navigator.clipboard.writeText(ORDER_URL);
    setLinkCopied(true);
    window.setTimeout(() => setLinkCopied(false), 1800);
  };

  const share = async () => {
    if (navigator.share) {
      await navigator.share({
        title: 'Bunătăți împreună cu Valera',
        text: body,
        url: ORDER_URL,
      });
      return;
    }
    await copy();
  };

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
      <section className="rounded-[26px] border bg-white p-5">
        <p className="text-xs font-bold uppercase tracking-[.12em] text-[#7d8a82]">Campaign Center</p>
        <h2 className="mt-1 font-serif text-3xl font-semibold">Anunț pentru Viber</h2>
        <p className="mt-2 text-sm text-[#74837b]">Mesajul se construiește automat din termen și cifrele live.</p>

        {!targetGrams && schedule.roundId && <p className="mt-3 text-xs text-[#74837b]">Dacă pragul colectiv nu apare în anunț, verifică secțiunea „Praguri colective”.</p>}
        <textarea
          readOnly
          value={previewMessage}
          className="mt-5 min-h-[27rem] w-full resize-y rounded-2xl border bg-[#f7faf4] p-4 text-sm leading-6"
        />

        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={() => void share()} className="bg-[#173d2c]">
            <Share2 /> Trimite în Viber
          </Button>
          <Button variant="outline" onClick={() => void copy()}>
            {copied ? <Check /> : <Copy />} {copied ? 'Copiat' : 'Copiază mesajul'}
          </Button>
          <Button variant="outline" onClick={() => void copyLink()}>
            {linkCopied ? <Check /> : <Link2 />} {linkCopied ? 'Link copiat' : 'Copiază linkul'}
          </Button>
        </div>

        <p className="mt-3 text-xs leading-5 text-[#87928c]">
          Pe iPhone, „Trimite în Viber” deschide meniul nativ de distribuire. Alege Viber de acolo; linkul de comandă este transmis separat, iar linkul botului Telegram este inclus în text.
        </p>
      </section>

      <aside className="rounded-[26px] bg-gradient-to-br from-[#173d2c] to-[#315b32] p-5 text-white">
        <Send className="size-8" />
        <h3 className="mt-4 font-serif text-2xl font-semibold">Trimite exact când contează</h3>
        <p className="mt-2 text-sm leading-6 text-white/70">În anunț apar automat timpul rămas, progresul în kg, linkul botului Telegram și linkul de comandă.</p>
        <div className="mt-5 space-y-2 text-sm">
          <div className="rounded-2xl bg-white/10 p-3">🟢 Deschidere comandă</div>
          <div className="rounded-2xl bg-white/10 p-3">⏰ Reminder 24h</div>
          <div className="rounded-2xl bg-white/10 p-3">🔥 Ultimele 2 ore</div>
        </div>
      </aside>
    </div>
  );
}
