import { linePrice, type Product } from './products.ts';

export type BudgetPreference = 'balanced' | 'nuts' | 'fruit';
export type BudgetCart = Record<string, number>;
export type BudgetLine = { product: Product; amount: number; costBani: number };
export type BudgetPlan = { lines: BudgetLine[]; currentBani: number; addedBani: number; totalBani: number; remainingBani: number };

const favoriteIds: Record<BudgetPreference, string[]> = {
  balanced: ['caju', 'migdale', 'rachitele', 'mix-4-seminte', 'mango-uscat'],
  nuts: ['caju', 'migdale', 'nuci-grecesti', 'arahide-crude', 'fistic-american'],
  fruit: ['mango-uscat', 'rachitele', 'curmale-tunis', 'cernosliv', 'stafide-deschise'],
};
const allowedCategories: Record<BudgetPreference, string[]> = {
  balanced: ['Nuci', 'Fructe uscate', 'Semințe', 'Mix', 'Miere'],
  nuts: ['Nuci'],
  fruit: ['Fructe uscate'],
};

function saneProduct(p: Product) {
  return Number.isFinite(p.priceLei) && p.priceLei > 0 && Number.isSafeInteger(p.baseGrams) && p.baseGrams > 0
    && Number.isSafeInteger(p.stepGrams) && p.stepGrams > 0;
}
function lineBani(p: Product, quantity: number) {
  return Math.round(linePrice(p, quantity) * 100);
}
function quantity(cart: BudgetCart, id: string) {
  const n = cart[id] || 0;
  return Number.isSafeInteger(n) && n >= 0 ? n : 0;
}

export function buildBudgetBasket(products: readonly Product[], cart: BudgetCart, budgetBani: number, preference: BudgetPreference): BudgetPlan {
  const maxBani = Number.isSafeInteger(budgetBani) ? Math.max(0, budgetBani) : 0;
  const currentBani = products.filter(saneProduct).reduce((sum,p) => sum + lineBani(p, quantity(cart,p.id)), 0);
  const limit = Math.max(0, maxBani - currentBani);
  const priorities = favoriteIds[preference];
  const priority = (p: Product) => {
    const n = priorities.indexOf(p.id);
    return n < 0 ? priorities.length : n;
  };
  const choices = products
    .filter(p => saneProduct(p) && (p as Product & { active?: boolean }).active !== false && allowedCategories[preference].includes(p.category))
    .sort((a,b) => priority(a)-priority(b) || lineBani(a,a.stepGrams)-lineBani(b,b.stepGrams) || a.id.localeCompare(b.id));
  const added = new Map<string,BudgetLine>();
  let addedBani = 0;
  // Every candidate must use its own configured quantity step and stock limit.
  // Cap the proposal to three different products and at most four increments each;
  // do not fill a budget by suggesting implausibly large quantities.
  for (let pass=0; pass<4; pass++) {
    let changed = false;
    for (const product of choices) {
      const existing = added.get(product.id);
      if (!existing && added.size >= 3) continue;
      const oldAdded = existing?.amount || 0;
      const base = quantity(cart,product.id);
      const next = oldAdded+product.stepGrams;
      if (!Number.isSafeInteger(base+next)) continue;
      if (typeof product.stockLimit === 'number' && product.stockLimit > 0 && base+next > product.stockLimit) continue;
      const costBani = lineBani(product,base+next)-lineBani(product,base);
      const delta = costBani-(existing?.costBani||0);
      if (delta <= 0 || !Number.isSafeInteger(delta) || addedBani+delta > limit) continue;
      added.set(product.id,{product,amount:next,costBani});
      addedBani += delta;
      changed = true;
    }
    if (!changed) break;
  }
  const totalBani=currentBani+addedBani;
  return { lines: [...added.values()], currentBani, addedBani, totalBani, remainingBani: Math.max(0,maxBani-totalBani) };
}

export function applyBudgetBasket(products: readonly Product[], cart: BudgetCart, budgetBani: number, preference: BudgetPreference): BudgetCart {
  const plan=buildBudgetBasket(products,cart,budgetBani,preference);
  if (!plan.lines.length) return cart;
  return {...cart,...Object.fromEntries(plan.lines.map(({product,amount})=>[product.id,quantity(cart,product.id)+amount]))};
}
