import {allocateGroupDiscount, groupRoundOrders, grossOrderBani, orderDiscountBani, parseDiscountLei, receivedOrderBani, stageRank, supplierSignature, type PaymentSnapshotOrder} from './orderRounds.ts';

export function supplierPlan(rows: PaymentSnapshotOrder[], quantities: Record<string,string>, discounts: Record<string,string>) {
  const candidates = rows.map(o=>{
    let changed=false;
    const items=(o.items||[]).flatMap((i,index)=>{
      const old=Number(i.grams)||0, raw=quantities[o.id+':'+index];
      const amount=raw===undefined?old:raw.trim()===''?NaN:Number(raw);
      if(!Number.isSafeInteger(amount)||amount<0||amount>old)throw new Error('Cantitatea trebuie să fie între 0 și cantitatea comandată.');
      if(amount!==old)changed=true;
      return amount===0?[]:[{...i,grams:amount,lineTotalBani:amount===old?Number(i.lineTotalBani)||0:Math.round((Number(i.lineTotalBani)||0)*amount/old)}];
    });
    if(changed&&(o.paid||receivedOrderBani(o)>0||stageRank(o.status)>=3))throw new Error('Nu poți modifica o comandă achitată sau pregătită.');
    const totalBani=changed?items.reduce((s,i)=>s+(Number(i.lineTotalBani)||0),0):grossOrderBani(o);
    return {original:o, changed, removed:changed&&!items.length, order:{...o,items,totalBani}};
  });
  const provisional=groupRoundOrders(candidates.map(c=>c.order));
  const original=groupRoundOrders(rows);
  const groups=provisional.map(g=>{
    const prior=original.find(p=>p.key===g.key)!;
    const raw=discounts[g.key];
    const value=raw===undefined?prior.discountBani:parseDiscountLei(raw);
    let allocations: ReturnType<typeof allocateGroupDiscount> = [];
    let error='';
    try {
      if(value===null)throw new Error('Introdu o reducere validă în lei.');
      allocations=allocateGroupDiscount(g.entries,value);
    } catch {error='Corectează reducerea pentru cantitățile disponibile, înainte de confirmare.';}
    return {...g, priorDiscountBani:prior.discountBani, requestedBani:value,
      finalBani:error?null:g.grossBani-value!, allocations,error};
  });
  const errors=groups.filter(g=>g.error);
  const writes=errors.length?[]:candidates.map(c=>{
    const o=c.original;
    const discountBani=groups.flatMap(g=>g.allocations).find(a=>a.id===o.id)?.discountBani??orderDiscountBani(o);
    const data:Record<string,unknown>=c.removed
      ? {archivedAt:new Date(),discountBani:0,supplierConfirmedKey:null,packingChecks:[]}
      : {...(c.changed?{items:c.order.items,totalBani:c.order.totalBani,packingChecks:[]}:{}),
        ...(discountBani!==orderDiscountBani(o)?{discountBani}:{}),
        supplierConfirmedKey:supplierSignature(c.order),status:stageRank(o.status)<2?'Comandată furnizorului':o.status||'Comandată furnizorului'};
    return {path:'groupOrders/'+o.id,data,expectedUpdateTime:o._updateTime};
  });
  return {groups,writes,valid:!errors.length,removed:candidates.filter(c=>c.removed).length};
}
