import { useEffect, useState } from 'react';
import { Save, Target } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { getDocument, setDocument } from '@/lib/firebaseRest';
import { formatKg, kgGoalPath, parseKgTarget, validTargetGrams } from '@/lib/collectiveKg';
import CollectiveGoalBadge from './CollectiveGoalBadge';

export default function CollectiveGoalsPanel({roundId, roundLabel, totalGrams}: {roundId: string; roundLabel: string; totalGrams: number}) {
  const [input, setInput] = useState('');
  const [target, setTarget] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!roundId) return;
    let current = true;
    void getDocument(kgGoalPath(roundId)).then(doc => {
      if (!current) return;
      const grams = doc?.roundId === roundId && validTargetGrams(doc.targetGrams) ? doc.targetGrams : null;
      setTarget(grams);
      setInput(grams ? String(grams / 1000) : '');
      setLoaded(true);
    }).catch(() => { if (current) setError('Pragul nu a putut fi încărcat. Reîncarcă pagina înainte să editezi.'); });
    return () => { current = false; };
  }, [roundId]);

  const next = parseKgTarget(input);
  const save = async () => {
    if (!loaded || saving || !next || !roundId) return;
    setSaving(true);
    setNotice('');
    setError('');
    try {
      const schedule = await getDocument('settings/orderSchedule');
      if (schedule?.roundId !== roundId) {
        setError('Runda s-a schimbat. Reîncarcă pagina înainte de a salva.');
        return;
      }
      await setDocument(kgGoalPath(roundId), {roundId, targetGrams: next, updatedAt: new Date()});
      setTarget(next);
      setNotice('Pragul a fost salvat. Prețurile nu au fost modificate.');
    } catch {
      setError('Pragul nu a putut fi salvat. Încearcă din nou.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-[24px] border border-[#d9e5d5] bg-white p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[#e5f0df]"><Target className="size-5" aria-hidden /></span>
        <div>
          <h2 className="font-serif text-2xl font-semibold">Pragul colectiv al rundei</h2>
          <p className="mt-1 text-sm text-[#607269]">{roundLabel || 'Runda curentă'}</p>
        </div>
      </div>
      <p className="my-4 text-sm text-[#607269]">Se adună doar produsele vândute la greutate. Pragul nu modifică prețurile și nu aplică reduceri.</p>
      {target ? <CollectiveGoalBadge totalGrams={totalGrams} targetGrams={target} /> :
        <p className="rounded-2xl bg-[#f7faf4] p-4 text-sm"><strong>{formatKg(totalGrams)} kg</strong> comandate · niciun prag setat</p>}
      <form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); void save(); }}>
        <label className="block max-w-48 text-sm font-semibold">Prag (kg)
          <Input className="mt-1" type="text" inputMode="decimal" value={input} placeholder="Ex.: 20" disabled={!loaded || saving} onChange={e => setInput(e.target.value)} />
        </label>
        <Button disabled={!loaded || saving || !next} className="bg-[#173d2c]" type="submit"><Save />{saving ? 'Se salvează…' : 'Salvează'}</Button>
      </form>
      {notice && <p role="status" className="mt-3 text-sm text-[#315b32]">{notice}</p>}
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
    </section>
  );
}
