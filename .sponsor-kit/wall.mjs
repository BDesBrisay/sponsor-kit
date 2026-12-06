import { activeSponsor, advertiser } from './placement.mjs';

export const sheetSize = 6;
export const validTile = value => Number.isSafeInteger(value) && value > 0 && value <= 1000000;

export function availableTile(occupied, preferred) {
  if (validTile(preferred) && !occupied.has(preferred)) return preferred;
  let tile = 1;
  while (occupied.has(tile)) tile++;
  return tile;
}

// Explicit tile numbers survive YAML reordering. Older manual records fill the gaps.
export function projectWall(config, repository = config.repository, now = Date.now()) {
  const placements = [];
  let grossCents = 0;
  const used = new Set();
  for (const tier of config.tiers) {
    for (const sponsor of tier.sponsors) {
      const house = sponsor.kind === 'house';
      if (!house && Number.isSafeInteger(sponsor.paid_cents) && sponsor.paid_cents > 0) grossCents += sponsor.paid_cents;
      if (!activeSponsor(sponsor,now)) continue;
      const tile = !house && validTile(sponsor.wall_tile) && !used.has(sponsor.wall_tile) ? sponsor.wall_tile : null;
      if (tile) used.add(tile);
      placements.push({
        ...advertiser(sponsor,tier.format), tier:tier.id, format:tier.format, tierName:tier.name,
        kind:house ? 'house' : 'sponsor', tile, ...(sponsor.expires_at && {expires_at:sponsor.expires_at})
      });
    }
  }
  for (const entry of placements) {
    if (entry.kind === 'house' || entry.tile) continue;
    entry.tile = availableTile(used);
    used.add(entry.tile);
  }
  const slug = /^[\w.-]+\/[\w.-]+$/.test(repository) ? repository : null;
  return {project:config.project, repository, readme:slug ? 'https://github.com/' + slug + (config.readme_branch ? '/blob/' + config.readme_branch + '/README.md' : '') + '#project-sponsors' : null,
    goalUsd:config.funding_goal_usd || 1000, grossCents, placements};
}
