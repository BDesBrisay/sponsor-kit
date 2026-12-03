import { readFile, writeFile, rename, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import Handlebars from 'handlebars';
import { parseConfig } from './config.mjs';
import { activeSponsor, placementHtml } from './placement.mjs';

export const start = '<!-- SPONSORS:START -->';
export const end = '<!-- SPONSORS:END -->';

export function inject(raw, section, first = start, last = end, restore = false) {
  const lines = raw.split(/(?<=\n)/);
  const locate = marker => lines.flatMap((line, i) => line.trim() === marker ? [i] : []);
  const starts = locate(first), ends = locate(last);
  if (restore && !starts.length && !ends.length) {
    const nl = raw.includes('\r\n') ? '\r\n' : '\n';
    const separator = !raw ? '' : raw.endsWith(nl) ? nl : nl + nl;
    return raw + separator + first + nl + nl + section.trim().split(/\r?\n/).join(nl) + nl + nl + last + nl;
  }
  if (starts.length !== 1 || ends.length !== 1 || starts[0] >= ends[0]) throw new Error('Add exactly one ordered pair of standalone sponsor markers.');
  const nl = lines[starts[0]].endsWith('\r\n') ? '\r\n' : '\n';
  const middle = section.trim().split(/\r?\n/).join(nl);
  return lines.slice(0, starts[0] + 1).join('') + nl + middle + nl + nl + lines.slice(ends[0]).join('');
}

export async function sponsorSection(config) {
  const template = await readFile(new URL('./sponsors.template.md', import.meta.url), 'utf8');
  const groups = [...config.tiers].sort((a,b) => b.price_usd - a.price_usd).map(tier => ({
    name: tier.name,
    ads: tier.sponsors.filter(s => activeSponsor(s)).map(s => placementHtml(s, tier.format))
  })).filter(group => group.ads.length);
  return Handlebars.compile(template)({groups, cta: config.cta_url});
}

export async function update(target = 'README.md') {
  const {config} = parseConfig(await readFile('sponsors.yml', 'utf8'));
  const section = await sponsorSection(config);
  let prev;
  try { prev = await readFile(target, 'utf8'); }
  catch (err) {
    if (err.code !== 'ENOENT' || !config.restore_readme_section) throw err;
    prev = '# ' + config.project + '\n';
  }
  const next = inject(prev, section, config.markers?.start, config.markers?.end, config.restore_readme_section);
  if (next === prev) return false;
  const tmp = target + '.' + randomUUID() + '.tmp';
  try { await writeFile(tmp, next); await rename(tmp, target); } finally { await rm(tmp, {force:true}); }
  return true;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(await update(process.argv[2]) ? 'Updated sponsor section.' : 'Sponsor section is current.');
}
