import { parseConfig } from '../.sponsor-kit/config.mjs';
import { availableTile, projectWall, validTile } from '../.sponsor-kit/wall.mjs';
import { revenueSplit } from '../.sponsor-kit/revenue.mjs';
import { advertiser } from '../.sponsor-kit/placement.mjs';

const encoder = new TextEncoder();
const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
const digest = async value => hex(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
const json = (data, status = 200, headers = {}) => Response.json(data, {status, headers: {'Cache-Control':'no-store', ...headers}});
class InputError extends Error {}

async function signed(body, header, secret) {
  const pieces = (header || '').split(',').map(s => s.trim().split('='));
  const timestamp = pieces.find(([type]) => type === 't')?.[1];
  if (!/^\d+$/.test(timestamp) || Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), {name:'HMAC', hash:'SHA-256'}, false, ['verify']);
  for (const [kind, signature] of pieces) {
    if (kind !== 'v1' || !/^[0-9a-f]{64}$/i.test(signature)) continue;
    const bytes = Uint8Array.from(signature.match(/../g), pair => parseInt(pair, 16));
    if (await crypto.subtle.verify('HMAC', key, bytes, encoder.encode(timestamp + '.' + body))) return true;
  }
  return false;
}

function github(env, method = 'GET', data) {
  const url = new URL('https://api.github.com/repos/' + env.GITHUB_REPOSITORY + '/contents/sponsors.yml');
  if (method === 'GET') url.searchParams.set('ref', env.GITHUB_BRANCH || 'main');
  return fetch(url, {method, headers:{
    Authorization: 'Bearer ' + env.GITHUB_TOKEN, Accept: 'application/vnd.github+json',
    'User-Agent': 'sponsor-kit', 'Content-Type':'application/json', 'X-GitHub-Api-Version':'2022-11-28'
  }, body: data ? JSON.stringify(data) : undefined});
}

async function repository(env) {
  const res = await github(env);
  if (!res.ok) throw new Error('GitHub read failed (' + res.status + ').');
  const {sha, content} = await res.json();
  const raw = new TextDecoder().decode(Uint8Array.from(atob(content), c => c.charCodeAt(0)));
  return {sha, ...parseConfig(raw)};
}

function base64(text) {
  const bytes = encoder.encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 4096) binary += String.fromCharCode(...bytes.subarray(i, i + 4096));
  return btoa(binary);
}

// The platform operator owns each Connect Worker and binds it to one repo and payee.
function stripeCredentials(env) {
  const account = env.STRIPE_CONNECTED_ACCOUNT;
  if (!account && !env.STRIPE_PLATFORM_SECRET_KEY) {
    if (!env.STRIPE_SECRET_KEY) throw new Error('Missing standalone Stripe credential.');
    return {Authorization:'Bearer ' + env.STRIPE_SECRET_KEY};
  }
  if (!/^acct_[a-zA-Z0-9]+$/.test(account || '') || !env.STRIPE_PLATFORM_SECRET_KEY || env.STRIPE_SECRET_KEY) {
    throw new Error('Configure one complete Stripe payment mode.');
  }
  return {Authorization:'Bearer ' + env.STRIPE_PLATFORM_SECRET_KEY,'Stripe-Account':account};
}

async function stripe(env, path, options = {}) {
  const res = await fetch('https://api.stripe.com/v1/' + path, {
    ...options, headers:{ ...stripeCredentials(env), ...options.headers }
  });
  if (!res.ok) throw new Error('Stripe request failed (' + res.status + ').');
  return res.json();
}

async function checkout(request, env) {
  let data;
  const body = await request.text();
  if (body.length > 4000) throw new InputError('Placement is too large.');
  try { data = JSON.parse(body); } catch { throw new InputError('Enter a valid placement.'); }
  if (!/^[0-9a-f-]{36}$/i.test(data?.requestId)) throw new InputError('Invalid draft identifier.');
  const {config} = await repository(env);
  const tier = config.tiers.find(t => t.id === data.tier);
  if (!tier) throw new InputError('This placement is unavailable. Reload the page.');
  if (data.price !== tier.price_usd || data.days !== tier.days || data.format !== tier.format) throw new InputError('The placement changed. Refresh the storefront before paying.');
  if (data.tile != null && !validTile(data.tile)) throw new InputError('Choose a valid tile.');
  if (data.tile && projectWall(config).placements.some(p => p.tile === data.tile)) throw new InputError('That tile has just been taken. Refresh the wall to pick another.');
  let ad;
  try { ad = advertiser(data, tier.format); } catch (err) { throw new InputError(err.message); }
  const success = new URL(env.SITE_URL);
  success.hash = '';
  success.search = '?session_id={CHECKOUT_SESSION_ID}';
  const cancel = new URL(env.SITE_URL);
  cancel.hash = 'purchase';
  const params = new URLSearchParams({
    mode:'payment', success_url:success.href.replace('%7BCHECKOUT_SESSION_ID%7D','{CHECKOUT_SESSION_ID}'), cancel_url:cancel.href,
    'payment_method_types[0]':'card', 'line_items[0][quantity]':'1',
    'line_items[0][price_data][currency]':'usd', 'line_items[0][price_data][unit_amount]':String(tier.price_usd * 100),
    'line_items[0][price_data][product_data][name]':config.project + ' · ' + tier.name + ' · ' + tier.days + ' days'
  });
  const {platformCents} = revenueSplit(tier.price_usd * 100,Boolean(env.STRIPE_CONNECTED_ACCOUNT));
  if (platformCents) params.set('payment_intent_data[application_fee_amount]',String(platformCents));
  const metadata = {...ad, tier:tier.id, format:tier.format, days:String(tier.days), cents:String(tier.price_usd * 100), sponsor_kit_repo:env.GITHUB_REPOSITORY, ...(data.tile && {wall_tile:String(data.tile)})};
  for (const [key, value] of Object.entries(metadata)) params.set('metadata[' + key + ']', value);
  const session = await stripe(env, 'checkout/sessions', {method:'POST', headers:{'Idempotency-Key': 'sponsor-kit-' + data.requestId}, body:params});
  return {url: session.url};
}

async function fulfill(session, env, paidAt) {
  if (session.mode !== 'payment' || session.payment_status !== 'paid' || session.metadata?.sponsor_kit_repo !== env.GITHUB_REPOSITORY) return;
  const m = session.metadata;
  if (session.currency !== 'usd' || session.amount_total !== Number(m.cents) || !(session.amount_total > 0)) throw new Error('Paid session totals disagree.');
  // In Connect mode read the fee Stripe actually applied to this payment.
  const fee = env.STRIPE_CONNECTED_ACCOUNT ? session.payment_intent?.application_fee_amount : 0;
  if (!Number.isSafeInteger(fee) || fee < 0 || fee >= session.amount_total) throw new Error('Invalid application fee on paid session.');
  const days = Number(m.days);
  if (!Number.isInteger(days) || days < 1 || days > 366) throw new Error('Invalid purchased duration.');
  const id = await digest(session.id);
  for (let attempt = 0; attempt < 5; attempt++) {
    const {doc, config, sha} = await repository(env);
    if (config.tiers.some(t => t.sponsors.some(s => s.id === id))) return;
    const index = config.tiers.findIndex(t => t.id === m.tier && t.format === m.format);
    if (index < 0) throw new Error('Restore the purchased tier to fulfill this session.');
    const ad = advertiser(m, m.format);
    const occupied = new Set(projectWall(config).placements.map(p=>p.tile).filter(Boolean));
    const tile = availableTile(occupied, Number(m.wall_tile));
    const record = {id, ...ad, paid_cents:session.amount_total, maintainer_cents:session.amount_total-fee, platform_fee_cents:fee, wall_tile:tile, expires_at: new Date((paidAt + days * 86400) * 1000).toISOString()};
    doc.addIn(['tiers', index, 'sponsors'], record);
    const res = await github(env, 'PUT', {sha, branch:env.GITHUB_BRANCH || 'main', message:'sponsors: add a paid placement', content:base64(doc.toString())});
    if (res.ok) return;
    if (![409,422].includes(res.status)) throw new Error('GitHub write failed (' + res.status + ').');
  }
  throw new Error('Repository changed during fulfillment. Retry the event.');
}

async function webhook(request, env) {
  const body = await request.text();
  if (!env.STRIPE_WEBHOOK_SECRET || !await signed(body, request.headers.get('Stripe-Signature'), env.STRIPE_WEBHOOK_SECRET)) return json({error:'Invalid signature.'},400);
  const event = JSON.parse(body);
  if ((event.account || null) !== (env.STRIPE_CONNECTED_ACCOUNT || null)) return json({received:true});
  if (['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event.type)) {
    const snapshot = event.data.object;
    if (snapshot.metadata?.sponsor_kit_repo === env.GITHUB_REPOSITORY && snapshot.payment_status === 'paid') {
      const session = await stripe(env, 'checkout/sessions/' + encodeURIComponent(snapshot.id) + (env.STRIPE_CONNECTED_ACCOUNT ? '?expand[]=payment_intent' : ''));
      await fulfill(session, env, event.created);
    }
  }
  return json({received:true});
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = new URL(env.SITE_URL).origin;
    const cors = {'Access-Control-Allow-Origin':origin, 'Access-Control-Allow-Methods':'POST, GET, OPTIONS', 'Access-Control-Allow-Headers':'Content-Type','Vary':'Origin'};
    try {
      if (url.pathname === '/webhook' && request.method === 'POST') return await webhook(request, env);
      const sameOriginRead = request.method === 'GET' && url.origin === origin && !request.headers.has('Origin');
      if (!sameOriginRead && request.headers.get('Origin') !== origin) return json({error:'Unknown storefront.'},403);
      if (request.method === 'OPTIONS') return new Response(null,{status:204,headers:cors});
      const { success } = await env.REQUEST_LIMIT.limit({key:request.headers.get('CF-Connecting-IP') || 'local'});
      if (!success) return json({error:'Too many requests. Try again in a minute.'},429,cors);
      if (url.pathname === '/wall' && request.method === 'GET') {
        const {config} = await repository(env);
        return json(projectWall(config,env.GITHUB_REPOSITORY),200,cors);
      }
      if (url.pathname === '/checkout' && request.method === 'POST') return json(await checkout(request,env),200,cors);
      if (url.pathname === '/status' && request.method === 'GET') {
        const id = url.searchParams.get('session_id') || '';
        if (!/^cs_(test_|live_)?[a-zA-Z0-9]{10,200}$/.test(id)) throw new InputError('Invalid checkout reference.');
        const session = await stripe(env,'checkout/sessions/' + id);
        if (session.metadata?.sponsor_kit_repo !== env.GITHUB_REPOSITORY) return json({error:'Unknown placement.'},404,cors);
        const hash = await digest(id);
        const {config} = await repository(env);
        const sponsor = config.tiers.flatMap(t=>t.sponsors).find(s=>s.id===hash);
        return json({paid:session.payment_status === 'paid', recorded:Boolean(sponsor), ...(sponsor?.wall_tile && {tile:sponsor.wall_tile}), repository:projectWall(config,env.GITHUB_REPOSITORY).readme},200,cors);
      }
      return json({error:'Unknown route.'},404,cors);
    } catch (error) {
      if (error instanceof InputError) return json({error:error.message},400,cors);
      console.error('Sponsor Kit:', error.message);
      return json({error:'The sponsorship service is temporarily unavailable. Please try again.'},503,cors);
    }
  }
};
