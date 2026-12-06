import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createHmac} from 'node:crypto';
import {inject} from '../.sponsor-kit/update.mjs';
import {parseConfig} from '../.sponsor-kit/config.mjs';
import {placementHtml,activeSponsor,advertiser} from '../.sponsor-kit/placement.mjs';
import worker from '../worker/index.mjs';

const root = fileURLToPath(new URL('../',import.meta.url));
const source = await readFile(join(root,'sponsors.yml'),'utf8');
const rawReadme = 'Intro\r\n<!-- SPONSORS:START -->\r\nold\r\n<!-- SPONSORS:END -->\r\nUnrelated tail\r\n';

test('README update preserves surrounding bytes and rejects ambiguous markers',()=>{
  const output = inject(rawReadme,'New');
  assert.equal(output,'Intro\r\n<!-- SPONSORS:START -->\r\n\r\nNew\r\n\r\n<!-- SPONSORS:END -->\r\nUnrelated tail\r\n');
  assert.equal(inject(output,'New'),output);
  assert.throws(()=>inject(rawReadme+rawReadme,'x'));
  assert.throws(()=>inject('<!-- SPONSORS:END -->\n<!-- SPONSORS:START -->','x'));
});

test('ads escape advertiser text, constrain logo URLs and honor placement terms',()=>{
  const html=placementHtml({name:'<Example> & Co',url:'https://example.com',blurb:'Build <tools>'},'feature');
  assert.match(html,/&lt;Example&gt; &amp; Co/);
  assert.match(html,/Build &lt;tools&gt;/);
  assert.throws(()=>advertiser({name:'Company',url:'data:text/plain,test'},'link'));
  assert.throws(()=>advertiser({name:'Company',url:'https://example.com',logo:'https://example.com/page'},'logo'));
  assert.equal(activeSponsor({expires_at:'2025-01-01T00:00:00Z'},Date.UTC(2025,0,1)),false);
  assert.equal(activeSponsor({disabled:true}),false);
  assert.equal(activeSponsor({}),true);
});

test('existing-repo installer is repeatable and leaves the host package and README intact',async t=>{
  const target=await mkdtemp(join(tmpdir(),'sample-repo-'));
  t.after(()=>rm(target,{recursive:true,force:true}));
  await writeFile(join(target,'README.md'),'# Existing project\n');
  await writeFile(join(target,'package.json'),'{"name":"unchanged"}');
  await writeFile(join(target,'AGENTS.md'),'# Team conventions\r\nUse the existing formatter.\r\n');
  const install=()=>execFileSync(process.execPath,[join(root,'scripts/install.mjs'),target]);
  install(); const first=await readFile(join(target,'README.md'),'utf8'); install();
  assert.equal(await readFile(join(target,'README.md'),'utf8'),first);
  assert.match(first,/^# Existing project\n/);
  assert.equal(await readFile(join(target,'package.json'),'utf8'),'{"name":"unchanged"}');
  const {config}=parseConfig(await readFile(join(target,'sponsors.yml'),'utf8'));
  const guide=await readFile(join(target,'AGENTS.md'),'utf8');
  assert.ok(guide.startsWith('# Team conventions\r\nUse the existing formatter.\r\n'));
  assert.equal(guide.split('SPONSOR-KIT:AGENTS:START').length,2);
  await rm(join(target,'README.md'));
  execFileSync(process.execPath,[join(root,'.sponsor-kit/update.mjs')],{cwd:target});
  assert.match(await readFile(join(target,'README.md'),'utf8'),/## Project sponsors/);
  await writeFile(join(target,'README.md'),'# Rewritten README\nHuman text.\n');
  execFileSync(process.execPath,[join(root,'.sponsor-kit/update.mjs')],{cwd:target});
  assert.match(await readFile(join(target,'README.md'),'utf8'),/^# Rewritten README\nHuman text\.[\s\S]*## Project sponsors/);
  assert.equal(config.checkout_origin,'');assert.ok(config.tiers.every(tier=>!tier.sponsors.length));
});

for (const mode of ['standalone','network']) test(mode+' checkout, fee allocation, signed webhook, retry and README',async t=>{
  const target=await mkdtemp(join(tmpdir(),'sponsor-kit-payment-'));
  t.after(()=>rm(target,{recursive:true,force:true}));
  const env={SITE_URL:'https://desk.example.org/sponsor/',GITHUB_REPOSITORY:'owner/project',GITHUB_BRANCH:'main',GITHUB_TOKEN:'mock',STRIPE_SECRET_KEY:'mock',STRIPE_WEBHOOK_SECRET:'local-test-only',REQUEST_LIMIT:{limit:async()=>({success:true})}};
  if (mode==='network') {
    delete env.STRIPE_SECRET_KEY;
    env.STRIPE_PLATFORM_SECRET_KEY='mock-platform';
    env.STRIPE_CONNECTED_ACCOUNT='acct_testPublisher';
  }
  const tier=parseConfig(source).config.tiers.find(t=>t.format==='feature');
  assert.ok(tier,'The example catalog includes a featured placement.');
  const id='cs_test_12345678901234567890';
  const draft={tile:1,name:'Signal & Co',url:'https://signal.example.org',logo:'https://signal.example.org/logo.png',blurb:'One more release.',tier:tier.id,format:tier.format,price:tier.price_usd,days:tier.days,requestId:crypto.randomUUID()};
  let remote=source,sha=1,puts=0,session,conflict=true;
  const response=data=>Response.json(data);
  t.mock.method(globalThis,'fetch',async (input,options={})=>{
    const u=new URL(input);
    if(u.hostname==='api.stripe.com'){
      assert.equal(options.headers['Stripe-Account'],env.STRIPE_CONNECTED_ACCOUNT);
      assert.equal(options.headers.Authorization,'Bearer '+(mode==='network'?'mock-platform':'mock'));
    }
    if(u.hostname==='api.stripe.com' && u.pathname==='/v1/checkout/sessions' && options.method==='POST'){
      const p=options.body;
      assert.equal(p.get('line_items[0][price_data][unit_amount]'),String(tier.price_usd*100));
      assert.match(p.get('success_url'),/\?session_id=\{CHECKOUT_SESSION_ID\}$/);
      const fee=p.get('payment_intent_data[application_fee_amount]');
      assert.equal(fee,mode==='network'?String(tier.price_usd*10):null);
      const metadata={};
      for(const [key,val] of p) if(key.startsWith('metadata[')) metadata[key.slice(9,-1)]=val;
      session={id,metadata,payment_intent:{application_fee_amount:fee?Number(fee):null},mode:'payment',amount_total:tier.price_usd*100,currency:'usd',payment_status:'paid',url:'https://checkout.stripe.com/test'};
      return response(session);
    }
    if(u.hostname==='api.stripe.com' && u.pathname==='/v1/checkout/sessions/'+id) return response(session);
    assert.equal(u.hostname,'api.github.com');
    assert.equal(u.pathname,'/repos/owner/project/contents/sponsors.yml');
    if(options.method==='GET')return response({sha:String(sha),content:Buffer.from(remote).toString('base64')});
    assert.equal(options.method,'PUT');
    const patch=JSON.parse(options.body);
    assert.equal(patch.sha,String(sha));
    if(conflict){
      conflict=false; sha++;
      const {doc}=parseConfig(remote);
      doc.addIn(['tiers',0,'sponsors'],{name:'Concurrent sponsor',url:'https://other.example.com'});
      remote=doc.toString();
      return new Response('',{status:409});
    }
    sha++;puts++;remote=Buffer.from(patch.content,'base64').toString();
    return response({content:{sha:String(sha)}});
  });
  const call=async(path,options={})=>worker.fetch(new Request('https://worker.example.com'+path,options),env);
  const checkout=async(ad)=>call('/checkout',{method:'POST',headers:{Origin:'https://desk.example.org','Content-Type':'application/json'},body:JSON.stringify(ad)});
  assert.equal((await checkout({...draft,price:1})).status,400);
  assert.equal((await checkout({...draft,tile:0})).status,400);
  assert.equal((await checkout(draft)).status,200);
  const ts=Math.floor(Date.now()/1000);
  async function notify(snapshot,signature=true,account=env.STRIPE_CONNECTED_ACCOUNT){
    const body=JSON.stringify({account,type:'checkout.session.completed',created:ts,data:{object:snapshot}});
    const sig=createHmac('sha256',env.STRIPE_WEBHOOK_SECRET).update(ts+'.'+body).digest('hex');
    return call('/webhook',{method:'POST',headers:{'Stripe-Signature':'t='+ts+',v1='+(signature?sig:'bad')},body});
  }
  assert.equal((await notify(session,true,'acct_someoneElse')).status,200);
  assert.equal(puts,0);
  assert.equal((await notify(session,false)).status,400);
  assert.equal((await notify({...session,payment_status:'unpaid'})).status,200);
  assert.equal(puts,0);
  assert.equal((await notify(session)).status,200);
  assert.equal((await notify(session)).status,200);
  assert.equal(puts,1);
  const paid=parseConfig(remote).config.tiers.flatMap(t=>t.sponsors).find(s=>s.name===draft.name);
  assert.equal(paid.platform_fee_cents,mode==='network'?tier.price_usd*10:0);
  assert.equal(paid.maintainer_cents,paid.paid_cents-paid.platform_fee_cents);
  assert.ok(!remote.includes(id));assert.ok(remote.includes('Concurrent sponsor'));
  const status=await call('/status?session_id='+id,{headers:{Origin:'https://desk.example.org'}});
  const branch=parseConfig(source).config.readme_branch;
  assert.deepEqual(await status.json(),{paid:true,recorded:true,tile:2,repository:'https://github.com/owner/project' + (branch ? '/blob/'+branch+'/README.md' : '') + '#project-sponsors'});
  const feed = await (await call('/wall',{headers:{Origin:'https://desk.example.org'}})).json();
  assert.equal(feed.grossCents,tier.price_usd*100);
  assert.equal(feed.placements.find(p=>p.name===draft.name).tile,2);
  assert.ok(feed.placements.every(p=>!('id' in p) && !('paid_cents' in p)));
  assert.equal((await checkout({...draft,tile:2})).status,400);
  await writeFile(join(target,'README.md'),rawReadme);
  await writeFile(join(target,'sponsors.yml'),remote);
  const generate=()=>execFileSync(process.execPath,[join(root,'.sponsor-kit/update.mjs')],{cwd:target});
  generate();
  const markdown=await readFile(join(target,'README.md'),'utf8');
  assert.match(markdown,/Signal &amp; Co/);assert.match(markdown,/logo\.png/);assert.match(markdown,/One more release/);
  assert.match(markdown,/Concurrent sponsor/);assert.ok(markdown.endsWith('Unrelated tail\r\n'));
  const {doc,config}=parseConfig(remote);
  const index=config.tiers.findIndex(t=>t.id===tier.id);
  const adIndex=config.tiers[index].sponsors.findIndex(s=>s.name===draft.name);
  doc.setIn(['tiers',index,'sponsors',adIndex,'expires_at'],'2020-01-01T00:00:00.000Z');
  remote=doc.toString();
  const expiredFeed=await (await call('/wall',{headers:{Origin:'https://desk.example.org'}})).json();
  assert.ok(!expiredFeed.placements.some(p=>p.name===draft.name));
  assert.equal(expiredFeed.grossCents,tier.price_usd*100);
  await writeFile(join(target,'sponsors.yml'),remote);
  generate();const expired=await readFile(join(target,'README.md'),'utf8');
  assert.ok(!expired.includes('Signal &amp; Co'));assert.match(expired,/Concurrent sponsor/);
});
