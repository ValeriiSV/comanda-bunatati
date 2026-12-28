import { json, type Env } from '../telegram/_shared';
import { statusForCode } from '../telegram/data';
import { configured, init, rate } from './create';
export async function onRequestGet({request,env}:{env:Env;request:Request}){
 const code=new URL(request.url).searchParams.get('code')||'';
 if(!/^CMD-[A-Z0-9]{6,32}$/.test(code))return json({error:'Cod invalid'},400);
 if(!configured(env))return json({error:'Status indisponibil'},503);
 if(request.headers.get('Sec-Fetch-Site')==='cross-site')return json({error:'Cerere nepermisă'},403);
 try {
  await init(env);
  await rate(env,'status-ip',request.headers.get('CF-Connecting-IP')||'unknown',240,Math.floor(Date.now()/3600000));
  return json({status:await statusForCode(env,code)});
 }catch(e){
  return json({error:'Status indisponibil'},(e as {status?:number}).status===429?429:503);
 }
}
