import { readdir, readFile, mkdir, mkdtemp, cp, rm } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { parseConfig } from '../.sponsor-kit/config.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const output=join(root,'dist');
const types={'.html':'text/html; charset=utf-8','.mjs':'text/javascript','.css':'text/css','.txt':'text/plain','.md':'text/markdown; charset=utf-8','.json':'application/json','.woff2':'font/woff2','.webp':'image/webp','.zip':'application/zip'};
const assets=Object.create(null);
async function add(directory,prefix='') {
  for (const item of await readdir(directory,{withFileTypes:true})) {
    const path=join(directory,item.name);
    if (item.isDirectory()) { if (item.name==='assets') await add(path,'/assets'); continue; }
    if (item.name==='catalog.mjs') continue;
    const type=types[extname(item.name)];
    if (!type) throw new Error('Unknown asset type: '+item.name);
    assets[prefix+'/'+item.name]=[type,(await readFile(path)).toString('base64')];
  }
}
await add(output);
const {default:catalog}=await import('../dist/catalog.mjs');
const {config}=parseConfig(await readFile(join(root,'sponsors.yml'),'utf8'));
const storefront={origin:new URL(config.cta_url).origin,branch:config.readme_branch || 'main'};
const stage=await mkdtemp(join(tmpdir(),'sponsor-kit-hosted-'));
try {
  await build({entryPoints:[join(root,'hosting/entry.mjs')],outfile:join(stage,'server/index.js'),bundle:true,platform:'browser',format:'esm',target:'es2022',
    plugins:[{name:'storefront',setup(b){
      b.onResolve({filter:/^storefront:build$/},()=>({path:'assets',namespace:'storefront'}));
      b.onLoad({filter:/.*/,namespace:'storefront'},()=>({contents:'export const assets='+JSON.stringify(assets)+';export const catalog='+JSON.stringify(catalog)+';export const storefront='+JSON.stringify(storefront)+';'}));
    }}]});
  await mkdir(join(stage,'.openai'));
  await cp(join(root,'.openai/hosting.json'),join(stage,'.openai/hosting.json'));
  // Packaging must include only the runtime and its manifest.
  await rm(output,{recursive:true});
  await cp(stage,output,{recursive:true});
} finally { await rm(stage,{recursive:true,force:true}); }
