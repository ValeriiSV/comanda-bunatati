import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {products,retiredCatalogProducts,linePrice} from '../src/lib/products.ts';
registerHooks({resolve(specifier,context,next){try{return next(specifier,context)}catch(e){if(e.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(specifier+'.ts',context);throw e}}});
const expected={
 'migdale':[240,1000], 'alune-padure':[480,1000], 'caju':[260,1000], 'caju-fara-coaja-prajit':[300,1000], 'fistic-american':[370,1000], 'nuci-grecesti':[230,1000], 'arahide-crude':[90,1000], 'nuci-braziliene':[160,250],
 'miere-salcam':[170,1000],
 'cernosliv':[90,1000], 'caise-uscate-portocalii':[300,1000], 'caise-uscate-brune':[280,1000], 'curmale-tunis':[130,1000], 'curmale-mazafati':[55,1], 'curmale-siwi':[140,1000], 'curmale-regale':[320,1000], 'mango-uscat':[320,1000], 'jackfruit-uscat':[320,1000], 'slaisuri-cocos':[320,1000], 'stafide-negre':[180,1000], 'smochine-uscate':[250,1000], 'rachitele':[200,1000], 'visina-uscata':[350,1000], 'zamos-uscat':[320,1000], 'cuburi-cocos':[200,1000], 'cipsuri-banane':[60,300], 'cipsuri-mere':[60,150],
 'mix-4-seminte':[30,200], 'seminte-dovleac':[180,1000], 'seminte-floarea-soarelui':[60,1000], 'seminte-chia':[200,1000], 'seminte-in-cafenii':[100,1000], 'seminte-susan':[160,1000], 'quinoa':[150,1000],
 'mix-nuci-fructe-seminte':[75,250], 'mix-caju-rachitele':[65,250], 'mix-fructe-uscate':[90,300], 'marzotto-expresso-bar-grani':[350,1000],
 'olive-cu-samburi':[100,1], 'masline-cu-samburi':[100,1], 'ulei-olive-extra-virgin':[200,500],
 'mix-bomboane':[180,1000], 'prune-ciocolata':[180,1000], 'caise-ciocolata':[180,1000], 'mango-ciocolata':[180,1000], 'smochine-ciocolata':[180,1000], 'cocos-ciocolata':[180,1000], 'martipan':[200,1000], 'caramel-sarat':[200,1000], 'negresa-migdale':[200,1000], 'inimioare-ciocolata-colorate':[50,250],
};
const removed=['miez-fistic','stafide-deschise','finic-nuci-ciocolata','migdale-ciocolata-lapte'];
test('supplier list 28 December: all 51 products and exact pricing units',()=>{
 assert.equal(products.length,51);
 assert.deepEqual(Object.fromEntries(products.map(p=>[p.id,[p.priceLei,p.baseGrams]])),expected);
 for(const id of removed){assert.ok(!products.some(p=>p.id===id));assert.ok(retiredCatalogProducts.some(p=>p.id===id));}
 for(const p of products.filter(p=>p.category==='Bomboane')) assert.equal(p.stepGrams,500);
 assert.equal(linePrice(products.find(p=>p.id==='migdale'),500),120);
 assert.equal(linePrice(products.find(p=>p.id==='caise-uscate-brune'),500),140);
});
test('stale remote prices and retired entries cannot override current supplier list on server',async()=>{
 const {catalog}=await import('../functions/api/telegram/data.ts');
 const {canonicalItems}=await import('../functions/api/orders/create.ts');
 const old=globalThis.fetch;
 const remote=[['migdale',230],['caise-uscate-brune',320],...removed.map(id=>[id,100])].map(([id,price])=>({name:'projects/test/documents/products/'+id,fields:{name:{stringValue:id},priceLei:{integerValue:String(price)},baseGrams:{integerValue:'1000'},stepGrams:{integerValue:'500'},active:{booleanValue:true},createdAt:{timestampValue:'2026-12-04T00:00:00Z'},updatedAt:{timestampValue:'2026-12-04T00:00:00Z'}}}));
 globalThis.fetch=async()=>Response.json({documents:remote});
 try{
  const c=await catalog();assert.equal(c.fallback,false);assert.equal(c.items.length,51);
  const input={items:[{productId:'migdale',grams:500}],expectedTotalBani:12000};
  assert.equal(canonicalItems(input,c.items).totalBani,12000);
  assert.throws(()=>canonicalItems({...input,expectedTotalBani:11500},c.items),/Prețurile s-au actualizat/);
  assert.throws(()=>canonicalItems({items:[{productId:'miez-fistic',grams:250}],expectedTotalBani:20000},c.items),/nu mai este disponibil/);
 }finally{globalThis.fetch=old}
});
