import config from './catalog.mjs';
import { mountWall } from './wall.mjs';
import { revenueSplit } from './revenue.mjs';
import { validTile } from './wall-data.mjs';
import { drawPostcard, savePostcard } from './postcard.mjs';
import { advertiser, placementHtml, escapeHtml } from './placement.mjs';

const $ = selector => document.querySelector(selector);
const dialog = $('#studio');
const form = $('#ad-form');
const tierSelect = $('#tier');
const fields = ['name','url','logo','blurb'];
let intent = 'purchase';
const draftKey = () => intent === 'demo' ? 'demo-draft' : 'purchase-draft';
const price = value => new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(value);
const selected = () => config.tiers.find(t => t.id === tierSelect.value);
const ns = 'sponsor-kit:' + location.pathname + ':' + config.repository;
const storage = {
  get(key) {
    try {
      const value = localStorage.getItem(ns + key);
      if (value !== null) return JSON.parse(value);
      if (key === 'wall-previews' && config.repository === 'BDesBrisay/sponsor-kit')
        return JSON.parse(localStorage.getItem('sponsor-kit:' + location.pathname + ':sponsor-kit' + key));
    } catch { /* ignore unavailable browser storage */ }
    return null;
  },
  set(key, value) { try { localStorage.setItem(ns + key, JSON.stringify(value)); } catch { /* preview still works */ } }
};
const proofKey = ['tier', ...fields];
const art = {
  link:'<span aria-hidden="true">↗</span><u>yourcompany.dev</u>',
  logo:'<span class="sample-mark" aria-hidden="true">✳</span>Your Brand',
  feature:'YOUR LOGO HERE<small>A word from our sponsor</small>'
};
const money = cents => new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:cents % 100 ? 2 : 0}).format(cents/100);
const formatStats = {link:'1 linked name',logo:'Logo up to 32 px tall',feature:'48 px logo + 90-character tagline'};
const agentPrompt = 'Set up Sponsor Kit in this repository using the MIT template at https://github.com/BDesBrisay/sponsor-kit. Clone the kit to a separate folder, run npm run setup there, then node scripts/install.mjs with this repo as the target. Configure sponsors.yml for this project, preserve its README and existing AGENTS.md instructions, and run the README updater. Keep the free square available and enable paid checkout only with my merchant configuration.';
const buttonText = {link:'Design text link', logo:'Design nameplate', feature:'Design billboard'};
let chosenTile = null;
const wall = mountWall(config,storage,(tier,tile,path='purchase',creative=null)=>{
  const saved = path==='demo' ? storage.get('demo-draft') : storage.get('purchase-draft');
  openEditor({...saved,...creative,tier:creative?.tier || tier || saved?.tier,tile},path);
});
let activeProof = null;
let requestId = crypto.randomUUID();
let pending = false;
let statusTimer = 0;
let previewMode = 'readme';
let paintTimer = 0;
let revision = 0;

function switchPreview(mode) {
  previewMode = mode;
  updateProof();
}
function renderPreviewMode(sample,tier) {
  const board = previewMode === 'board';
  $('#view-board').setAttribute('aria-pressed',String(board));
  $('#view-readme').setAttribute('aria-pressed',String(!board));
  $('.proof-pane .proof-file').hidden = board;
  $('#live-postcard').hidden = !board;
  clearTimeout(paintTimer);
  const version = ++revision;
  if (!board) return;
  paintTimer = setTimeout(async () => {
    const canvas = document.createElement('canvas');
    const ad = {name:sample.name,url:sample.url};
    try { new URL(ad.url); } catch { ad.url = 'https://example.com'; }
    try {
      await drawPostcard(canvas,ad,tier,config.project);
      if (version !== revision) return;
      canvas.id = 'live-postcard'; canvas.setAttribute('role','img');
      $('#live-postcard').replaceWith(canvas);
    } catch { if (version === revision) { switchPreview('readme'); $('#feedback').textContent = 'The billboard photo could not load. Your README proof is available.'; } }
  },90);
}

function buildCards() {
  for (const tier of config.tiers) {
    tierSelect.add(new Option(tier.name + ' · ' + price(tier.price_usd), tier.id));
    $('#payout-tier').add(new Option(tier.name+' · '+price(tier.price_usd),tier.id));
    const card = document.createElement('article');
    card.className = 'card';
    card.innerHTML = '<div class="swatch ' + tier.format + '" aria-hidden="true"><div class="sample ' + tier.format + '">' + art[tier.format] + '</div></div><div class="card-body"><div class="card-head"><h3>' + escapeHtml(tier.name) + '</h3><span class="price">' + price(tier.price_usd) + '</span></div><p>' + escapeHtml(tier.description) + '</p><dl class="rate-stats"><div><dt>README credit</dt><dd>' + formatStats[tier.format] + '</dd></div><div><dt>Daily equivalent</dt><dd>' + money(Math.round(tier.price_usd*100/tier.days)) + '/day</dd></div></dl><div class="card-bottom"><small>' + tier.days + '-day run</small><button type="button">' + buttonText[tier.format] + '</button></div></div>';
    card.querySelector('button').addEventListener('click', () => openEditor({...storage.get('purchase-draft'), tier:tier.id}));
    $('#cards').append(card);
  }
}
function draft() {
  return {...Object.fromEntries(proofKey.map(key => [key,form.elements[key].value.trim()])),tile:chosenTile};
}
function updateProof() {
  const tier = selected();
  const values = draft();
  const showLogo = tier.format !== 'link';
  $('#logo-label').hidden = !showLogo;
  form.elements.logo.disabled = !showLogo;
  $('#tag-label').hidden = tier.format !== 'feature';
  form.elements.blurb.disabled = tier.format !== 'feature';
  const sample = {...values,name:values.name || 'Your company',url:values.url || 'https://example.com'};
  const fallback = {...sample,url:'https://example.com',logo:''};
  let html;
  try { html = placementHtml(sample,tier.format); }
  catch { try { html = placementHtml(fallback,tier.format); } catch { html = '<p>Your company</p>'; } }
  $('#proof').innerHTML = html;
  // The proof is an editing surface. Keep focus here if its sample link is tapped.
  const previewLink = $('#proof a');
  if (previewLink) { previewLink.tabIndex = -1; previewLink.removeAttribute('href'); previewLink.style.cssText = 'color:#0969da;text-decoration:underline'; }
  const img = $('#proof img');
  if (img) { img.referrerPolicy='no-referrer'; img.addEventListener('error', () => {img.replaceWith(document.createTextNode('Logo could not load'));}); }
  renderPreviewMode(sample,tier);
  $('#proof-tier').textContent = tier.name;
  const demo = intent === 'demo';
  $('#summary').textContent = (demo ? 'Sample rate · ' : '') + price(tier.price_usd) + ' USD · ' + tier.days + ' days';
  $('#buy').textContent = demo ? 'Apply to demo square' : config.checkout_origin ? 'Continue to Stripe' : 'Paid checkout opens soon';
  $('#buy').disabled = pending || (!demo && !config.checkout_origin);
  $('#mode-note').textContent = demo ? 'Free to try. Your design stays in this browser.' : config.checkout_origin ? 'One payment reserves a wall tile and its matching README credit.' : 'The publisher is connecting payments. You can save your design or try the free square today.';
  $('#last-proof').hidden = !demo || !storage.get('demo-square');
  $('#reset-demo').hidden = !demo || !storage.get('demo-square');
  $('#try-demo').hidden = demo;
}
function openEditor(values = {}, path = 'purchase') {
  if (pending) return;
  intent = path === 'demo' ? 'demo' : 'purchase';
  previewMode = 'readme';
  values ||= {};
  const preferred = Number(values.tile);
  chosenTile = intent === 'demo' ? 0 : wall.nextTile(validTile(preferred) ? preferred : undefined);
  $('#studio-title').textContent = intent === 'demo' ? 'Try the demo square.' : 'Design your spot.';
  $('#tile-context').textContent = intent === 'demo' ? 'Design a README credit and billboard, then see them on the free square.' : 'Tile ' + String(chosenTile).padStart(3,'0') + ' on the wall and a credit in ' + config.project + '’s README. If this tile sells during checkout, you get the next open tile.';
  clearTimeout(statusTimer);
  const tier = config.tiers.find(t => t.id === values.tier) || config.tiers.find(t => t.format === 'feature') || config.tiers[0];
  tierSelect.value = tier.id;
  for (const key of fields) form.elements[key].value = typeof values[key] === 'string' ? values[key].slice(0,form.elements[key].maxLength) : '';
  requestId = crypto.randomUUID();
  $('#editor').hidden = false;
  $('#receipt').hidden = true;
  dialog.setAttribute('aria-labelledby','studio-title');
  $('#feedback').replaceChildren();
  updateProof();
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
function readyAd() {
  if (!form.reportValidity()) return null;
  try { return advertiser(draft(), selected().format); }
  catch (error) { $('#feedback').textContent = error.message; return null; }
}
function shareUrl(ad,tier) {
  const url = new URL(location.href);
  url.search = '';
  url.hash = 'proof?' + new URLSearchParams({tier:tier.id,tile:chosenTile,intent,...ad}).toString();
  return url.href;
}
function displayReceipt() {
  $('#editor').hidden = true;
  $('#receipt').hidden = false;
  dialog.setAttribute('aria-labelledby','receipt-title');
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  $('#receipt-title').focus();
}
function demoReceipt(record) {
  const tier = config.tiers.find(t=>t.id === record?.tier);
  if (!tier) return openEditor({},'demo');
  activeProof = record;
  $('#see-tile').hidden = false;
  $('#receipt-ad').parentElement.hidden = false;
  $('#receipt-mode').textContent = 'Demo square / Local proof';
  $('#receipt-title').textContent = 'Your demo square is ready.';
  $('#receipt-message').textContent = 'This is how ' + record.ad.name + ' would appear in ' + config.project + ' for a ' + tier.days + '-day run. This demo saved your proof in this browser. No charge or repository change was made.';
  $('#receipt-ad').innerHTML = '<small>Project sponsors</small><h3>' + escapeHtml(tier.name) + '</h3>' + placementHtml(record.ad,tier.format);
  const a = $('#receipt-ad a');
  a.target = '_blank'; a.rel = 'noopener noreferrer';
  $('#sponsor-proof').hidden = false;
  $('#download').hidden = false; $('#edit').hidden = false; $('#live-readme').hidden = true;
  $('#postcard').hidden = true;
  $('#save-card').hidden = true;
  $('#postcard-status').textContent = '';
  displayReceipt();
  const canvas = document.createElement('canvas');
  drawPostcard(canvas,record.ad,tier,config.project).then(() => {
    if (activeProof !== record) return;
    canvas.id = 'postcard'; canvas.setAttribute('role','img');
    $('#postcard').replaceWith(canvas); $('#save-card').hidden = false;
  }).catch(() => { $('#postcard-status').textContent = 'The postcard image could not load.'; });
}
function openFromLocation() {
  if (location.hash.startsWith('#proof?')) {
    const proof=Object.fromEntries(new URLSearchParams(location.hash.slice(7)));
    openEditor(proof,proof.intent==='purchase' ? 'purchase' : 'demo');
  } else if (location.hash === '#demo') openEditor(storage.get('demo-square') || storage.get('demo-draft'),'demo');
  else if (['#studio','#purchase'].includes(location.hash)) openEditor(storage.get('purchase-draft'));
}
async function checkout(event) {
  event.preventDefault();
  if (pending) return;
  const ad = readyAd();
  if (!ad) return;
  const tier = selected();
  if (intent === 'demo') {
    wall.addPreview(ad,tier);
    demoReceipt({tier:tier.id,ad,tile:0}); return;
  }
  if (!config.checkout_origin) return;
  storage.set('purchase-draft',draft());
  pending = true;
  $('#buy').disabled = true;
  $('#buy').textContent = 'Opening Stripe…';
  $('#feedback').textContent = '';
  try {
    const res = await fetch(config.checkout_origin + '/checkout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...ad,tier:tier.id,price:tier.price_usd,days:tier.days,format:tier.format,tile:chosenTile,requestId})});
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Checkout could not be opened.');
    const url = new URL(data.url);
    if (url.origin !== 'https://checkout.stripe.com') throw new Error('Invalid checkout destination.');
    location.assign(url.href);
  } catch (err) {
    $('#feedback').textContent = err.message; pending = false; $('#buy').disabled = false; updateProof();
  }
}
async function showStatus(id, tries = 0) {
  activeProof=null;
  $('#sponsor-proof').hidden = true;
  $('#download').hidden = true; $('#edit').hidden = true; $('#live-readme').hidden = true;
  $('#receipt-ad').parentElement.hidden = true;
  $('#postcard').hidden = true; $('#save-card').hidden = true; $('#postcard-status').textContent = '';
  $('#see-tile').hidden = true;
  $('#receipt-mode').textContent = 'Checkout / Payment status';
  $('#receipt-title').textContent = 'Checking your placement…';
  $('#receipt-message').textContent = '';
  if (!tries) displayReceipt();
  try {
    const res = await fetch(config.checkout_origin + '/status?session_id=' + encodeURIComponent(id));
    if (!res.ok) throw new Error();
    const status = await res.json();
    if (!dialog.open || $('#receipt').hidden) return;
    $('#receipt-title').textContent = status.recorded ? 'Your placement is recorded.' : status.paid ? 'Payment received.' : 'Payment pending.';
    $('#receipt-message').textContent = status.recorded ? 'Your sponsor record is in the repository. GitHub Actions publishes the README on its next run.' : 'The payment and repository update may take a moment. You can revisit this page to check again.';
    $('#live-readme').href = status.repository; $('#live-readme').hidden = false;
    if (status.recorded) { await wall.refresh(); activeProof={tile:status.tile}; $('#see-tile').hidden=false; }
    if (!status.recorded && tries < 8) statusTimer = setTimeout(() => showStatus(id,tries+1),5000);
  } catch {
    $('#receipt-title').textContent = 'Status unavailable.';
    $('#receipt-message').textContent = 'Refresh this page to check your original payment. Keep this return link for your records.';
  }
}
$('#view-readme').addEventListener('click',()=>switchPreview('readme'));
$('#view-board').addEventListener('click',()=>switchPreview('board'));
$('#see-tile').addEventListener('click',()=>{dialog.close();wall.focusTile(activeProof?.tile);});
buildCards();
const payoutTier = $('#payout-tier');
payoutTier.value = (config.tiers.find(t=>t.format==='logo') || config.tiers[0]).id;
function showSplit() {
  const tier = config.tiers.find(t=>t.id===payoutTier.value);
  const split = revenueSplit(tier.price_usd*100,true);
  $('#creator-cut').textContent=money(split.maintainerCents);
  $('#platform-cut').textContent=money(split.platformCents);
}
payoutTier.addEventListener('change',showSplit);
showSplit();
$('#agent-copy').addEventListener('click',async()=>{
  const feedback=$('#agent-feedback');
  try { await navigator.clipboard.writeText(agentPrompt); feedback.textContent='Setup prompt copied. Paste it into your coding agent in the repo you want to enroll.'; }
  catch {
    const box=document.createElement('textarea');box.value=agentPrompt;box.readOnly=true;box.setAttribute('aria-label','Agent setup prompt');
    feedback.textContent='Copy the setup prompt below.';feedback.append(box);box.focus();box.select();
  }
});
$('.repo-name').textContent = config.repository;
$('.repo-desc').textContent = config.description;
form.addEventListener('input', () => { requestId = crypto.randomUUID(); storage.set(draftKey(),draft()); $('#feedback').replaceChildren(); updateProof(); });
form.addEventListener('submit',checkout);
document.querySelectorAll('[data-studio]').forEach(button=>button.addEventListener('click',()=>openEditor(storage.get('purchase-draft'))));
$('#try-demo').addEventListener('click',()=>openEditor(draft(),'demo'));
$('#last-proof').addEventListener('click',()=>{
  const ad=storage.get('demo-square');
  if (ad) demoReceipt({tier:ad.tier,ad,tile:0});
});
$('#reset-demo').addEventListener('click',()=>{
  wall.clearDemo();storage.set('demo-draft',null);openEditor({},'demo');
  $('#feedback').textContent='Your free square has been reset.';
});
$('#sponsor-proof').addEventListener('click',()=>openEditor({tier:activeProof.tier,...activeProof.ad},'purchase'));
$('#edit').addEventListener('click',()=>openEditor({tier:activeProof.tier,...activeProof.ad},'demo'));
$('#memo').addEventListener('click',async () => {
  const ad = readyAd(); if (!ad) return;
  const tier = selected();
  const memo = ['Budget request — ' + config.project + ' wall + README sponsorship', ad.name + ' · ' + tier.name, price(tier.price_usd) + ' USD once for ' + tier.days + ' days.', 'Deliverable: ' + tier.description, 'Destination: ' + ad.url, 'Review the exact design: ' + shareUrl(ad,tier), ...(intent==='demo' ? ['This design is a free demo proof.'] : [])].join('\n');
  try { await navigator.clipboard.writeText(memo); $('#feedback').textContent='Budget memo copied with a link to this proof.'; }
  catch { const box=document.createElement('textarea');box.readOnly=true;box.value=memo;box.setAttribute('aria-label','Budget memo');$('#feedback').textContent='Copy your budget memo below.';$('#feedback').append(box);box.focus();box.select(); }
});
$('#studio-card').addEventListener('click', async () => {
  const ad = readyAd(); if (!ad) return;
  const button = $('#studio-card'); button.disabled = true;
  try {
    const canvas = document.createElement('canvas');
    await drawPostcard(canvas,ad,selected(),config.project);
    await savePostcard(canvas);
    $('#feedback').textContent = 'Your personalized billboard postcard is ready to download.';
  } catch { $('#feedback').textContent = 'The postcard image could not load. Try again.'; }
  finally { button.disabled = false; }
});
$('#save-card').addEventListener('click', () => savePostcard($('#postcard')).catch(() => { $('#postcard-status').textContent = 'Download unavailable. Try again.'; }));
$('#download').addEventListener('click',() => {
  const tier=config.tiers.find(t=>t.id===activeProof.tier);
  const content='# ' + config.project + '\n\n> Demo placement proof · ' + price(tier.price_usd) + ' USD / ' + tier.days + ' days.\n\n## Project sponsors\n\n### ' + tier.name + '\n\n' + placementHtml(activeProof.ad,tier.format) + '\n';
  const url=URL.createObjectURL(new Blob([content],{type:'text/markdown'}));const a=document.createElement('a');a.href=url;a.download='README-proof.md';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
$('.close').addEventListener('click',()=>dialog.close());
dialog.addEventListener('close',()=>{clearTimeout(statusTimer);$('#receipt-ad').parentElement.hidden=false;if (location.hash.startsWith('#proof?') || ['#studio','#purchase','#demo'].includes(location.hash)) history.replaceState(null,'',location.pathname + location.search);});
window.addEventListener('hashchange', openFromLocation);
window.addEventListener('pageshow', () => { if (pending) { pending=false; $('#buy').disabled=false;updateProof(); } });
const sessionId = new URLSearchParams(location.search).get('session_id');
if (config.checkout_origin && sessionId) showStatus(sessionId); else openFromLocation();
