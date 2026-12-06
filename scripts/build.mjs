import { cp, mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { inject, sponsorSection } from '../.sponsor-kit/update.mjs';
import { projectWall } from '../.sponsor-kit/wall.mjs';
import { parseConfig } from '../.sponsor-kit/config.mjs';

const { doc, config } = parseConfig(await readFile('sponsors.yml','utf8'));
const { project, repository, description, checkout_origin } = config;
const catalog = {project, repository, description, house_ads: config.house_ads || [], checkout_origin: checkout_origin ? new URL(checkout_origin).origin : '', tiers:config.tiers.map(({sponsors, ...tier}) => tier)};
await mkdir('dist',{recursive:true});
await cp('site','dist',{recursive:true});
await cp('.sponsor-kit/placement.mjs','dist/placement.mjs');
await cp('.sponsor-kit/revenue.mjs','dist/revenue.mjs');
await cp('.sponsor-kit/wall.mjs','dist/wall-data.mjs');
await writeFile('dist/wall.json',JSON.stringify(projectWall(config)));
const currentReadme = await readFile('README.md','utf8');
await writeFile('dist/project-README.md',inject(currentReadme,await sponsorSection(config),config.markers?.start,config.markers?.end));
await writeFile('dist/catalog.mjs','export default ' + JSON.stringify(catalog,null,2) + ';\n');
// Package only the reusable source. Account state, secrets, hosting IDs and installed dependencies stay local.
const archive = resolve('dist/sponsor-kit.zip');
const stage = await mkdtemp(join(tmpdir(), 'sponsor-kit-source-'));
const files = ['.sponsor-kit','.github/workflows/sponsors.yml','site','scripts','test','worker/index.mjs','worker/wrangler.toml','package.json','README.md','LICENSE','.gitignore'];
try {
  for (const file of files) await cp(file, join(stage,file), {recursive:true,filter:source=>!source.split('/').some(name=>['node_modules','.DS_Store'].includes(name))});
  await cp('.sponsor-kit/readme-instructions.md',join(stage,'AGENTS.md'));
  doc.delete('house_ads');
  doc.delete('readme_branch');
  doc.set('repository','sponsor-kit');
  doc.set('checkout_origin','');
  doc.set('cta_url','');
  doc.get('tiers').items.forEach((_,i)=>doc.setIn(['tiers',i,'sponsors'],[]));
  await writeFile(join(stage,'sponsors.yml'),doc.toString());
  const readme = await readFile('README.md','utf8');
  await writeFile(join(stage,'README.md'),inject(readme,'## Project sponsors\n\nThe first spot in this README is open.',config.markers?.start,config.markers?.end));
  const workerConfig = await readFile('worker/wrangler.toml','utf8');
  await writeFile(join(stage,'worker/wrangler.toml'),workerConfig.replace(/^STRIPE_CONNECTED_ACCOUNT\s*=.*\n?/gm,'').replace(/^SITE_URL = .*$/m,'SITE_URL = "https://example.com/sponsor/"').replace(/^GITHUB_REPOSITORY = .*$/m,'GITHUB_REPOSITORY = "your-handle/your-repo"'));
  const fresh = join(stage,'sponsor-kit.zip');
  execFileSync('zip',['-qr',fresh,...files,'AGENTS.md','sponsors.yml'],{cwd:stage});
  await cp(fresh,archive);
} finally { await rm(stage,{recursive:true,force:true}); }
console.log('Built storefront and downloadable developer kit in dist/.');
