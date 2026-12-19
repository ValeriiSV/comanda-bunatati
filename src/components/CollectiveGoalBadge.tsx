import { CheckCircle2, Target } from 'lucide-react';
import { formatKg } from '@/lib/collectiveKg';

export default function CollectiveGoalBadge({ totalGrams, targetGrams, note }: {totalGrams: number; targetGrams: number; note?: string}) {
  const reached = totalGrams >= targetGrams;
  const percent = Math.min(100, Math.floor(totalGrams * 100 / targetGrams));
  return (
    <section className="rounded-2xl border border-[#d9e5d5] bg-[#f7faf4] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-[#173d2c]"><Target className="size-4" aria-hidden /> Prag colectiv</h3>
        {reached && <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#315b32]"><CheckCircle2 className="size-4" aria-hidden /> Atins</span>}
      </div>
      <p className="mt-2 font-semibold tabular-nums text-[#173d2c]">{formatKg(totalGrams)} din {formatKg(targetGrams)} kg</p>
      <div role="progressbar" aria-label="Progresul rundei în kilograme" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="mt-2 h-2 overflow-hidden rounded-full bg-[#e4eddd]">
        <div className="h-full rounded-full bg-[#4a7754]" style={{width: percent + '%'}} />
      </div>
      {note && <p className="mt-2 text-xs text-[#607269]">{note}</p>}
    </section>
  );
}
