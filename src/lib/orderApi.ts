export type PublicOrderInput = {
  requestId: string;
  customerName: string;
  phone: string;
  expectedTotalBani: number;
  roundId: string;
  items: { productId: string; grams: number }[];
};

export async function submitPublicOrder(order: PublicOrderInput): Promise<{orderCode:string;totalBani:number}> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch('/api/orders/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(order),
      signal: controller.signal,
      cache: 'no-store',
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(typeof result.error==='string'?result.error:'Serviciul nu este disponibil. Reîncearcă.');
    }
    if(typeof result.orderCode!=='string'||!/^CMD-[A-F0-9]{32}$/.test(result.orderCode)||!Number.isSafeInteger(result.totalBani)||result.totalBani!==order.expectedTotalBani)throw new Error('Răspuns invalid. Reîncearcă aceeași cerere.');
    return result;
  } finally {
    window.clearTimeout(timeout);
  }
}
