import { parseDocument } from 'yaml';
import { advertiser, activeSponsor, formats, httpsUrl, cleanText } from './placement.mjs';

export function parseConfig(raw) {
  const doc = parseDocument(raw);
  if (doc.errors.length) throw doc.errors[0];
  const config = doc.toJS({maxAliasCount: 25});
  cleanText(config?.project, 100, 'project name');
  cleanText(config.repository, 120, 'repository label');
  if (config.cta_url) httpsUrl(config.cta_url, 'sponsorship page');
  if (config.checkout_origin && httpsUrl(config.checkout_origin, 'checkout') !== new URL(config.checkout_origin).origin + '/') throw new Error('checkout_origin must be an HTTPS origin.');
  if (config.funding_goal_usd != null && (!Number.isSafeInteger(config.funding_goal_usd) || config.funding_goal_usd < 1)) throw new Error('The funding goal must be a positive whole dollar amount.');
  if (config.restore_readme_section != null && typeof config.restore_readme_section !== 'boolean') throw new Error('restore_readme_section must be true or false.');
  if (config.house_ads != null) {
    if (!Array.isArray(config.house_ads)) throw new Error('house_ads must be a list.');
    config.house_ads = config.house_ads.map(ad => advertiser(ad, 'feature'));
  }
  if (config.readme_branch && !/^[a-zA-Z0-9._-]+$/.test(config.readme_branch)) throw new Error('Use a simple branch name for the project README.');
  const ids = new Set();
  if (!Array.isArray(config.tiers) || !config.tiers.length) throw new Error('Configure at least one tier.');
  for (const tier of config.tiers) {
    if (!/^[a-z][a-z0-9-]{0,39}$/.test(tier.id) || ids.has(tier.id)) throw new Error('Tier IDs must be unique URL slugs.');
    ids.add(tier.id);
    cleanText(tier.name, 60, 'tier name');
    cleanText(tier.description, 160, 'tier description');
    if (!formats.includes(tier.format)) throw new Error('Tier format must be link, logo, or feature.');
    if (!Number.isInteger(tier.price_usd) || tier.price_usd < 1 || tier.price_usd > 99999) throw new Error('Use a positive whole-dollar tier price below $100,000.');
    if (!Number.isInteger(tier.days) || tier.days < 1 || tier.days > 366) throw new Error('Use a duration of 1–366 days.');
    if (!Array.isArray(tier.sponsors)) throw new Error('Each tier needs a sponsors list.');
    for (const sponsor of tier.sponsors) { advertiser(sponsor, tier.format); activeSponsor(sponsor); }
  }
  return { doc, config };
}
