import payments from '../worker/index.mjs';
import { assets, catalog, storefront } from 'storefront:build';

const routes = new Set(['/checkout','/status','/webhook','/wall']);
const recent = new Map();
let windowStart = 0;

// The deployment front door supplies the client IP. Bound memory per isolate
// and reset counters every minute. The standalone Worker uses a native binding.
const requestLimit = {
  async limit({key}) {
    const now = Date.now();
    if (now - windowStart >= 60000) { recent.clear(); windowStart = now; }
    const hits = recent.get(key) || 0;
    if (hits >= 30 || (!hits && recent.size >= 10000)) return {success:false};
    recent.set(key,hits+1);
    return {success:true};
  }
};
function checkoutOrigin(env) {
  if (env.SPONSOR_KIT_CHECKOUT_ORIGIN) {
    try {
      const url = new URL(env.SPONSOR_KIT_CHECKOUT_ORIGIN);
      if (url.protocol === 'https:' && url.href === url.origin + '/') return url.origin;
    } catch { /* Use the built-in checkout if configured. */ }
  }
  const key = env.STRIPE_PLATFORM_SECRET_KEY || env.STRIPE_SECRET_KEY || '';
  const connect = Boolean(env.STRIPE_PLATFORM_SECRET_KEY);
  const validMode = connect ? !env.STRIPE_SECRET_KEY && /^acct_[a-zA-Z0-9]+$/.test(env.STRIPE_CONNECTED_ACCOUNT || '') : !env.STRIPE_CONNECTED_ACCOUNT;
  return validMode && /^(sk|rk)_live_/.test(key) && env.GITHUB_TOKEN && env.STRIPE_WEBHOOK_SECRET ? storefront.origin : '';
}
function staticResponse(asset,method) {
  const [type,bytes] = asset;
  const body = method === 'HEAD' ? null : Uint8Array.from(atob(bytes), c=>c.charCodeAt(0));
  return new Response(body,{headers:{'Content-Type':type,'X-Content-Type-Options':'nosniff','Cache-Control':'no-cache'}});
}
export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    const origin = checkoutOrigin(env);
    if (routes.has(path)) {
      if (origin !== storefront.origin) return Response.json({error:'Paid checkout is awaiting activation.'},{status:503,headers:{'Cache-Control':'no-store'}});
      const bindings = {...env,SITE_URL:storefront.origin,GITHUB_REPOSITORY:catalog.repository,GITHUB_BRANCH:storefront.branch,REQUEST_LIMIT:requestLimit};
      return payments.fetch(request,bindings);
    }
    if (!['GET','HEAD'].includes(request.method)) return new Response(null,{status:405});
    if (path === '/catalog.mjs') {
      return new Response(request.method === 'HEAD' ? null : 'export default '+JSON.stringify({...catalog,checkout_origin:origin})+';', {headers:{'Content-Type':'text/javascript','Cache-Control':'no-store'}});
    }
    const asset = assets[path === '/' ? '/index.html' : path];
    return asset ? staticResponse(asset,request.method) : new Response('Page unavailable',{status:404});
  }
};
