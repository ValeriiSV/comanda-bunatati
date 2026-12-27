import test from 'node:test';
import assert from 'node:assert/strict';
import {buildBudgetBasket,applyBudgetBasket} from '../src/lib/budgetBasket.ts';
import {products,linePrice} from '../src/lib/products.ts';

test('350 lei balanced proposal uses real catalog minimum increments and preserves budget',()=>{
 const plan=buildBudgetBasket(products,{},35000,'balanced');
 assert.deepEqual(plan.lines.map(x=>[x.product.id,x.amount,x.costBani]),[['caju',500,13000],['migdale',500,11500],['rachitele',500,10000]]);
 assert.equal(plan.totalBani,34500);
 assert.equal(plan.remainingBani,500);
});
test('existing cart and stock caps are accounted for without overwriting items',()=>{
 const list=products.map(p=>p.id==='caju'?{...p,stockLimit:500}:p);
 const cart={caju:500,'miere-salcam':500};
 const plan=buildBudgetBasket(list,cart,35000,'balanced');
 assert.equal(plan.currentBani,21500);
 assert.ok(plan.lines.every(x=>x.product.id!=='caju'));
 const next=applyBudgetBasket(list,cart,35000,'balanced');
 assert.equal(next.caju,500);
 assert.equal(next['miere-salcam'],500);
 assert.ok(list.reduce((s,p)=>s+Math.round(linePrice(p,next[p.id]||0)*100),0)<=35000);
 assert.deepEqual(cart,{caju:500,'miere-salcam':500});
});
test('unit steps, rounding and preference restrictions are respected',()=>{
 const list=[
  {id:'curmale-mazafati',name:'Curmale',category:'Fructe uscate',priceLei:55,baseGrams:1,stepGrams:1,quantityUnit:'pachet',stockLimit:2},
  {id:'fruit',name:'Fruct',category:'Fructe uscate',priceLei:10.03,baseGrams:300,stepGrams:100},
  {id:'caju',name:'Caju',category:'Nuci',priceLei:260,baseGrams:1000,stepGrams:500},
 ];
 const cart={fruit:100};
 const plan=buildBudgetBasket(list,cart,12500,'fruit');
 assert.ok(plan.lines.every(x=>x.product.category==='Fructe uscate'&&x.amount%x.product.stepGrams===0));
 const next=applyBudgetBasket(list,cart,12500,'fruit');
 assert.ok((next['curmale-mazafati']||0)<=2);
 assert.equal(list.reduce((s,p)=>s+Math.round(linePrice(p,next[p.id]||0)*100),0),plan.totalBani);
 assert.ok(plan.totalBani<=12500);
});
test('budget lower than existing cart and unavailable minimum produce no suggestion',()=>{
 const cart={caju:500};
 assert.equal(buildBudgetBasket(products,cart,10000,'fruit').lines.length,0);
 assert.equal(applyBudgetBasket(products,cart,10000,'fruit'),cart);
 assert.equal(buildBudgetBasket([{id:'p',name:'P',category:'Nuci',baseGrams:1000,priceLei:90,stepGrams:500,stockLimit:200}],{},10000,'nuts').lines.length,0);
});
test('invalid catalog values and inactive items cannot make the budget loop or appear',()=>{
 const list=[{id:'bad',name:'Bad',category:'Nuci',priceLei:100,baseGrams:1000,stepGrams:0},{id:'inactive',name:'Inactive',category:'Nuci',priceLei:100,baseGrams:1000,stepGrams:500,active:false}];
 assert.equal(buildBudgetBasket(list,{},10000,'balanced').lines.length,0);
});
