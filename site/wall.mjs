import { drawPostcard } from './postcard.mjs';
import { activeSponsor, advertiser, placementHtml } from './placement.mjs';
import { availableTile, sheetSize, validTile } from './wall-data.mjs';

const byId = id => document.getElementById(id);
const tag = (type, cls, text) => {
  const el = document.createElement(type);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
};
const usd = cents => new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:cents % 100 ? 2 : 0}).format(cents / 100);
const label = number => String(number).padStart(3,'0');
const palette = ['#d8e4fe','#f8cea6','#d7e7b8','#f5d7e5','#d9e7d7','#e3daff'];
const samples = {link:'brand.dev',logo:'Your logo.',feature:'Ad space.'};

export function mountWall(config, storage, design) {
  let data = {project:config.project,repository:config.repository,goalUsd:1000,grossCents:0,placements:[]};
  let previews = [];
  let sheet = 0;
  let notice = '';
  let loaded = false;
  let refreshing = false;
  const detail = byId('wall-detail');
  const live = Boolean(config.checkout_origin);

  function records() {
    const actual = data.placements.filter(p=>activeSponsor(p));
    const occupied = new Set(actual.map(p=>p.tile).filter(Boolean));
    const visible = previews.filter(p=>activeSponsor(p)).map(p=>{
      const tile = availableTile(occupied,p.tile);
      occupied.add(tile);
      return {...p,tile};
    });
    return [...actual,...visible];
  }
  function used() { return new Set(records().map(p=>p.tile).filter(Boolean)); }
  function nextTile(wanted) { return availableTile(used(),wanted); }
  function loadPreviews() {
    if (live) return [];
    const stored = storage.get('wall-previews');
    if (!Array.isArray(stored)) return [];
    return stored.flatMap(p=>{
      try {
        const tier = config.tiers.find(t=>t.id === p.tier);
        if (!tier || !validTile(p.tile) || typeof p.key !== 'string' || !p.expires_at || !activeSponsor(p)) return [];
        return [{...advertiser(p,tier.format),kind:'preview',tier:tier.id,tierName:tier.name,format:tier.format,tile:p.tile,key:p.key,expires_at:p.expires_at}];
      } catch { return []; }
    });
  }
  function addPreview(ad,tier,wanted) {
    const tile = nextTile(wanted);
    const record = {...ad,tier:tier.id,tierName:tier.name,format:tier.format,kind:'preview',tile,key:crypto.randomUUID(),expires_at:new Date(Date.now()+tier.days*86400000).toISOString()};
    previews.push(record);
    storage.set('wall-previews',previews);
    sheet = Math.floor((tile - 1) / sheetSize);
    render();
    return record;
  }
  function openDetail(title,kicker) {
    byId('detail-title').textContent=title; byId('detail-kicker').textContent=kicker;
    const body=byId('detail-body');body.replaceChildren();
    if (!detail.open) detail.showModal();
    detail.scrollTop=0;byId('detail-title').focus();
    return body;
  }
  function action(text,fn) {
    const b=tag('button','button light',text);b.type='button';b.addEventListener('click',fn);return b;
  }
  function link(text,url) {
    const a=tag('a','button blue',text);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;
  }
  function showReadme() {
    const body=openDetail(data.project + ' README','Sponsor section');
    body.append(tag('p','detail-copy','This section uses the same sponsor records as the wall. Local previews are marked separately.'));
    const file=tag('div','proof-file wall-readme-content');
    file.append(tag('div','file-bar',data.repository + ' / README.md'));
    const content=tag('div','file-body');
    content.append(tag('h3','', 'Project sponsors'));
    const entries=records();
    const ordered=[...config.tiers].sort((a,b)=>b.price_usd-a.price_usd);
    for (const preview of [false,true]) {
      const group=entries.filter(p=>(p.kind==='preview')===preview);
      if (!group.length) continue;
      if (preview) content.append(tag('h3','', 'Local previews · unpublished'));
      for (const tier of ordered) {
        const matches=group.filter(p=>p.tier===tier.id);
        if (!matches.length) continue;
        content.append(tag('h4','',tier.name));
        for (const p of matches) {
          const item=tag('div','wall-credit' + (preview ? ' wall-credit-preview' : ''));
          item.innerHTML=placementHtml(p,tier.format);
          const a=item.querySelector('a');a.target='_blank';a.rel='noopener noreferrer';
          content.append(item);
        }
      }
    }
    if (!entries.length) content.append(tag('p','','The first spot in this README is open.'));
    file.append(content);body.append(file);
    const actions=tag('div','detail-actions');
    if (data.readme) actions.append(link('Open GitHub README',data.readme));
    else {
      const download=tag('a','button light','Download project README');
      download.href='./project-README.md';download.download='README.md';actions.append(download);
    }
    body.append(actions);
  }
  function showEntry(p) {
    const house=p.kind==='house', preview=p.kind==='preview';
    const body=openDetail(p.name,house?'House ad':(preview?'Local preview / ':'')+'Tile '+label(p.tile));
    const summary=house?'This unpaid house ad promotes the project that runs the wall.':preview?'This demo placement appears only in this browser.':'The project’s sponsor list supplies this placement to the wall and its README.';
    body.append(tag('p','detail-copy',summary),tag('p','','Project · '+data.project));
    if (p.blurb) body.append(tag('p','detail-copy',p.blurb));
    const actions=tag('div','detail-actions');actions.append(link(house?'Visit project':'Visit sponsor',p.url),action('View README section',showReadme));
    if (preview) actions.append(action('Remove local preview',()=>{
      previews=previews.filter(old=>old.key!==p.key);storage.set('wall-previews',previews);detail.close();render();
    }));
    body.append(actions);
  }
  function houseCard(p) {
    const card=tag('button','house-card');card.type='button';card.setAttribute('aria-label',p.name+' house ad, unpaid');
    if (p.logo) {
      const img=tag('img','house-img');img.src=p.logo;img.alt='';img.referrerPolicy='no-referrer';card.append(img);
    } else {
      const poster=tag('canvas','house-img');
      poster.setAttribute('aria-hidden','true');card.append(poster);
      // Print the house's own creative with the same postcard generator available to sponsors.
      const proof=document.createElement('canvas');
      const tier=config.tiers.find(t=>t.id===p.tier);
      drawPostcard(proof,p,tier || {name:p.tierName,days:30},data.project).then(()=>{
        poster.width=1488;poster.height=992;
        poster.getContext('2d').drawImage(proof,24,24,1488,992,0,0,1488,992);
      }).catch(()=>poster.remove());
    }
    const fg=tag('span','house-fg');fg.append(tag('span','house-name',p.name),tag('span','house-label','House ad · unpaid'));card.append(fg);card.onclick=()=>showEntry(p);
    return card;
  }
  function tileButton(number,p) {
    const tier=config.tiers[(number-1)%config.tiers.length];
    const button=tag('button','wall-tile');button.type='button';button.dataset.kind=p?.kind || 'open';button.dataset.format=p?.format || tier.format;
    button.style.setProperty('--tile-bg',palette[(number-1)%palette.length]);
    const head=tag('span','tile-label');head.append(tag('span','',label(number)),tag('span','',p?(p.kind==='preview'?'Preview':'Sponsor'):'Open +'));
    const title=tag('span','tile-main',p?.name || samples[tier.format]);
    button.append(head);
    if(p?.logo) {const img=tag('img','wall-logo');img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';img.src=p.logo;img.onerror=()=>img.remove();button.append(img);}
    button.append(title,tag('span','tile-sub',p ? data.project : usd(tier.price_usd*100)+' / '+tier.days+' days'));
    button.setAttribute('aria-label',p?'View '+p.name+', tile '+label(number):'Design tile '+label(number)+', '+tier.name);
    button.onclick=()=>p?showEntry(p):design(tier.id,number);
    return button;
  }
  function render() {
    const entries=records();
    const assigned=new Map(entries.filter(p=>p.tile).map(p=>[p.tile,p]));
    let last=availableTile(new Set(assigned.keys()));
    for (const tile of assigned.keys()) last=Math.max(last,tile);
    const pages=Math.ceil(last/sheetSize);sheet=Math.max(0,Math.min(sheet,pages-1));
    byId('funded-project').textContent=data.project;
    byId('fund-total').textContent=usd(data.grossCents);
    byId('fund-goal').textContent=' / '+usd(data.goalUsd*100);
    byId('fund-bar').max=data.goalUsd*100;byId('fund-bar').value=Math.min(data.goalUsd*100,data.grossCents);
    byId('wall-sheet').textContent='Sheet '+String(sheet+1).padStart(2,'0');
    const sponsors=entries.filter(p=>p.kind==='sponsor').length;
    byId('wall-caption').textContent=sponsors+' active sponsor'+(sponsors===1?'':'s');
    byId('wall-houses').replaceChildren(...entries.filter(p=>p.kind==='house').map(houseCard));
    byId('wall-tiles').replaceChildren(...Array.from({length:sheetSize},(_,i)=>{
      const number=sheet*sheetSize+i+1;return tileButton(number,assigned.get(number));
    }));
    byId('wall-pager').hidden=pages<2;byId('wall-prev').disabled=!sheet;byId('wall-next').disabled=sheet>=pages-1;
    byId('wall-note').textContent=notice || (live?'Confirmed sponsorships update the wall. House ads are unpaid.':'Demo wall · Try an open tile. Your preview stays in this browser and adds $0 to funding.');
  }
  async function refresh() {
    if(refreshing)return;refreshing=true;
    try {
      const res=await fetch(live?config.checkout_origin+'/wall':'./wall.json',{cache:'no-store'});
      if(!res.ok)throw new Error();
      const feed=await res.json();
      if(!Array.isArray(feed.placements))throw new Error();
      data=feed;loaded=true;notice='';
    } catch {
      if(!loaded && live) {
        try {const res=await fetch('./wall.json');if(res.ok){data=await res.json();loaded=true;}} catch { /* show status below */ }
      }
      notice=loaded?'Showing the last wall snapshot. Checkout checks current availability.':'The wall could not load. Refresh to check placements.';
    } finally {refreshing=false;render();}
  }
  byId('wall-readme').onclick=showReadme;
  byId('detail-close').onclick=()=>detail.close();
  byId('wall-prev').onclick=()=>{sheet--;render();};byId('wall-next').onclick=()=>{sheet++;render();};
  previews=loadPreviews();refresh();
  const timer=setInterval(()=>{if(!document.hidden){if(live)refresh();else render();}},60000);
  window.addEventListener('pagehide',()=>clearInterval(timer),{once:true});
  return {addPreview,nextTile,refresh,focusTile(number){
    if(validTile(number))sheet=Math.floor((number-1)/sheetSize);render();byId('wall').scrollIntoView({block:'start'});
    const tile=byId('wall-tiles').children[(number-1)%sheetSize];if(tile)tile.focus({preventScroll:true});
  }};
}
