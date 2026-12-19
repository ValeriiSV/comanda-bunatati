import { useEffect, useState } from 'react';
import { kgGoalPath, validTargetGrams } from '@/lib/collectiveKg';

export function useRoundKgGoal(roundId?: string) {
  const [goal, setGoal] = useState<{roundId: string; targetGrams: number} | null>(null);
  useEffect(() => {
    if (!roundId) return;
    let active = true;
    let sequence = 0;
    const load = async () => {
      const run = ++sequence;
      try {
        const base = 'https://firestore.googleapis.com/v1/projects/comanda-bunatati/databases/(default)/documents';
        const res = await fetch(base + '/' + kgGoalPath(roundId), {cache:'no-store', signal:AbortSignal.timeout(10000)});
        const fields = res.ok ? (await res.json()).fields : null;
        const grams = Number(fields?.targetGrams?.integerValue ?? fields?.targetGrams?.doubleValue);
        if (active && run === sequence) setGoal(fields?.roundId?.stringValue === roundId && validTargetGrams(grams) ? {roundId,targetGrams:grams} : null);
      } catch {
        // An unavailable goal must never affect the catalog or cart.
      }
    };
    void load();
    window.addEventListener('focus', load);
    const timer = window.setInterval(load, 30000);
    return () => {active = false; window.removeEventListener('focus', load); window.clearInterval(timer);};
  }, [roundId]);
  return goal?.roundId === roundId ? goal?.targetGrams : undefined;
}
