// Offline only. Builds Orders production candidates; never provisions, deploys, imports or changes routes.
import {readFileSync} from 'node:fs';
import {productionIdentifiers} from './staging-lib.mjs';
const hex64=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v),uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
const origin='https://norxcraftingmovement.com';
export const PRODUCTION_DB='norx-orders-production';
export const PRESERVED_ADMIN_ROUTES=['norxcraftingmovement.com/admin/events/qr','norxcraftingmovement.com/admin/events*','norxcraftingmovement.com/admin/media*'];
// Optional print-helper role (docs/PRINT_HELPER_ROLE.md): both values or neither. Admin Worker only; digests stay private.
function printVars(inputs,staging){
  const {printAccessAud:aud,printerHashes:list}=inputs;
  if(aud===undefined&&list===undefined)return {};
  if(!hex64(aud)||aud===inputs.accessAud||aud===staging.accessAud||!Array.isArray(list)||!list.length||list.length>5||!list.every(hex64)||new Set(list).size!==list.length||list.includes(inputs.accessOwnerHash))throw Error('Print helper role needs its own Access app audience and 1-5 helper digests (not the owner)');
  return {ORDERS_PRINT_ACCESS_AUD:aud,ORDERS_PRINTER_EMAIL_HASHES:list.join(',')};
}
export function renderProduction(inputs,staging,root=new URL('../',import.meta.url)){
  if(!staging||!uuid(staging.d1Id)||!hex64(staging.accessAud)||!/^\d{6,12}$/.test(String(staging.rateLimitNs||'')))throw Error('Verified staging identities required for isolation checks');
  const protectedIds=productionIdentifiers(root);if(protectedIds.has(inputs.d1Id)||protectedIds.has(String(inputs.rateLimitNs)))throw Error('Existing Events/Media resource cannot be used for Orders');
  if(!/^[a-f0-9]{32}$/.test(inputs.accountId||'')||!uuid(inputs.d1Id)||inputs.d1Id===staging.d1Id||!hex64(inputs.accessAud)||inputs.accessAud===staging.accessAud||!hex64(inputs.accessOwnerHash)||!/^\d{6,12}$/.test(String(inputs.rateLimitNs||''))||String(inputs.rateLimitNs)===String(staging.rateLimitNs))throw Error('Production identity is missing or overlaps staging');
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inputs.notifyTo||'')||!/^[^\s@]+@norxcraftingmovement\.com$/.test(inputs.notifyFrom||''))throw Error('Restricted notification destination and project-domain sender required');
  const result={};
  for(const [file,main]of [['wrangler.orders.jsonc','orders-admin-worker.mjs'],['wrangler.orders-public.jsonc','orders-public-worker.mjs']]){
    const source=JSON.parse(readFileSync(new URL(file,root),'utf8')),p=source.env.production;
    const c={name:p.name,account_id:inputs.accountId,main:'../../src/'+main,compatibility_date:source.compatibility_date,workers_dev:false,preview_urls:false,vars:{ENVIRONMENT:'production',ORDERS_DB_LABEL:'production',MEDIA_ADMIN_ENABLED:'1',MEDIA_ACCESS_AUD:inputs.accessAud,MEDIA_ADMIN_EMAIL_HASH:inputs.accessOwnerHash,WEBSITE_MANAGEMENT_ENABLED:'0'},d1_databases:[{binding:'ORDERS_DB',database_name:PRODUCTION_DB,database_id:inputs.d1Id}]};
    if(main==='orders-admin-worker.mjs'){c.vars.ORDERS_ALLOWED_ORIGIN=origin;c.d1_databases[0].migrations_dir='../../migrations/orders';Object.assign(c.vars,printVars(inputs,staging));}
    else{Object.assign(c.vars,{ORDERS_PUBLIC_ORIGINS:origin,NOTIFY_FROM:inputs.notifyFrom,ORDERS_ADMIN_URL:origin+'/admin/orders/'});c.ratelimits=[{name:'ORDERS_LIMITER',namespace_id:String(inputs.rateLimitNs),simple:{limit:10,period:60}}];c.send_email=[{name:'EMAIL',destination_address:inputs.notifyTo}];c.triggers={crons:['* * * * *']};}
    result[file]=c;
  }
  return result;
}
// Route plan is data only. Preserve existing legacy routes before adding Orders routes; never PUT/replace the zone route list.
export function productionRoutePlan(existing){
  for(const pattern of PRESERVED_ADMIN_ROUTES)if(!existing.some(r=>r.pattern===pattern&&r.script==='norx-admin-access'))throw Error('Legacy Events/Media route needs review');
  const wanted=[{pattern:'norxcraftingmovement.com/api/orders*',script:'norx-orders-public'},{pattern:'norxcraftingmovement.com/api/admin/*',script:'norx-orders'},{pattern:'norxcraftingmovement.com/admin*',script:'norx-orders'}];
  for(const next of wanted){const old=existing.find(r=>r.pattern===next.pattern);if(old&&old.script!==next.script)throw Error('Existing Orders route conflicts; no replacement authorized');}
  return {preserve:structuredClone(existing),add:wanted.filter(n=>!existing.some(r=>r.pattern===n.pattern)),mustProbe:['/admin/events/console','/admin/events/qr','/admin/media/','/admin/orders/','/api/admin/dashboard','/api/orders']};
}
