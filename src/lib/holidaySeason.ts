export type HolidaySeason = { year: number; id: string };

/** Moldova's winter holiday display: 15 December through 14 January inclusive. */
export function holidaySeasonAt(now = new Date()): HolidaySeason | null {
  if (!Number.isFinite(now.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Chisinau', year: 'numeric', month: 'numeric', day: 'numeric',
  }).formatToParts(now);
  const value = (type: string) => Number(parts.find(part => part.type === type)?.value);
  const year = value('year'), month = value('month'), day = value('day');
  if (month === 12 && day >= 15) return { year: year + 1, id: String(year + 1) };
  if (month === 1 && day <= 14) return { year, id: String(year) };
  return null;
}
