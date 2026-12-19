export function kgGoalPath(roundId: string) {
  return 'settings/collectiveKgGoal-' + encodeURIComponent(roundId);
}

export function parseKgTarget(value: string) {
  const input = value.trim().replace(',', '.');
  if (!/^\d+(\.\d{1,3})?$/.test(input)) return null;
  const grams = Math.round(Number(input) * 1000);
  return Number.isSafeInteger(grams) && grams > 0 ? grams : null;
}

export function validTargetGrams(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

type WeighedOrders = {items?: {grams?: number; quantityUnit?: string}[]};

export function totalWeightGrams(orders: readonly WeighedOrders[]) {
  return orders.reduce((total, order) => total + (order.items ?? []).reduce((sum, item) => {
    // Older orders only stored grams. Explicit non-weight units never count.
    const grams = Number(item.grams);
    return (item.quantityUnit || 'g') === 'g' && Number.isSafeInteger(grams) && grams > 0 ? sum + grams : sum;
  }, 0), 0);
}

export function formatKg(grams: number) {
  return new Intl.NumberFormat('ro-MD', {maximumFractionDigits: 3}).format(grams / 1000);
}
