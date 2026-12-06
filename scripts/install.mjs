import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { resolve, dirname, basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseConfig } from '../.sponsor-kit/config.mjs';

const kit = fileURLToPath(new URL('../', import.meta.url));
if (!process.argv[2]) throw new Error('Usage: node scripts/install.mjs ../existing-repo');
const target = resolve(process.argv[2]);
if (!(await stat(target)).isDirectory()) throw new Error('Choose an existing repository directory.');
const readme = join(target, 'README.md');
const before = await existing(readme) ?? '# ' + basename(target) + '\n';
const cfg = join(target,'sponsors.yml');
const previousConfig = await existing(cfg);
const {config} = parseConfig(previousConfig ?? await readFile(join(kit,'sponsors.yml'),'utf8'));
const start = config.markers?.start || '<!-- SPONSORS:START -->';
const end = config.markers?.end || '<!-- SPONSORS:END -->';
const lines = before.split(/\r?\n/).map(line => line.trim());
const starts = lines.flatMap((l,i)=>l===start?[i]:[]), ends = lines.flatMap((l,i)=>l===end?[i]:[]);
if ((starts.length || ends.length) && (starts.length!==1 || ends.length!==1 || starts[0]>=ends[0])) throw new Error('Resolve the incomplete or repeated sponsor markers in README.md.');
const files = ['.github/workflows/sponsors.yml',...['.gitignore','package.json','package-lock.json','placement.mjs','config.mjs','update.mjs','sponsors.template.md'].map(f=>'.sponsor-kit/'+f)];
async function existing(path) { try { return await readFile(path,'utf8'); } catch (e) { if(e.code==='ENOENT')return null; throw e; } }
const instructionsPath = join(target,'AGENTS.md');
const existingInstructions = await existing(instructionsPath) ?? '';
const instructions = await readFile(join(kit,'.sponsor-kit/readme-instructions.md'),'utf8');
const firstGuide = '<!-- SPONSOR-KIT:AGENTS:START -->', lastGuide = '<!-- SPONSOR-KIT:AGENTS:END -->';
const guideLines = existingInstructions.split(/\r?\n/).map(line=>line.trim());
const guideStart = guideLines.indexOf(firstGuide), guideEnd = guideLines.indexOf(lastGuide);
if ((guideStart >= 0 || guideEnd >= 0) && (guideStart < 0 || guideEnd <= guideStart || guideLines.lastIndexOf(firstGuide) !== guideStart || guideLines.lastIndexOf(lastGuide) !== guideEnd)) throw new Error('Resolve the incomplete Sponsor Kit block in AGENTS.md before installing.');
const missing = [];
for (const name of files) {
  const current = await existing(join(target,name));
  if (current === null) missing.push(name);
  else if (current !== await readFile(join(kit,name),'utf8')) throw new Error('A different ' + name + ' is already present. Resolve it before installing.');
}
if (previousConfig === null) {
  const {doc} = parseConfig(await readFile(join(kit,'sponsors.yml'),'utf8'));
  doc.set('project',basename(target)); doc.set('repository',basename(target));
  doc.delete('house_ads'); doc.delete('readme_branch');
  doc.set('cta_url',''); doc.set('checkout_origin','');
  doc.set('description','Independent software supported by README sponsorships.');
  doc.get('tiers').items.forEach((_,i)=>doc.setIn(['tiers',i,'sponsors'],[]));
  await writeFile(cfg,doc.toString(),{flag:'wx'});
}
for (const name of missing) { await mkdir(dirname(join(target,name)),{recursive:true}); await copyFile(join(kit,name),join(target,name)); }
if (!starts.length) {
  const nl = before.includes('\r\n') ? '\r\n' : '\n';
  await writeFile(readme,before + (before.endsWith(nl)?nl:nl+nl) + start + nl + end + nl);
}
if (guideStart < 0) {
  const nl = existingInstructions.includes('\r\n') ? '\r\n' : '\n';
  const gap = !existingInstructions ? '' : existingInstructions.endsWith(nl) ? nl : nl + nl;
  await writeFile(instructionsPath,existingInstructions + gap + instructions.replace(/\r?\n/g,nl));
}
console.log('Sponsor Kit is installed in ' + target + '. Edit sponsors.yml, then commit the files. GitHub Actions will refresh the README.');
