export const formats = ['link', 'logo', 'feature'];

export function cleanText(value, max, label, required = true) {
  const text = typeof value === 'string' ? value.trim() : '';
  if ((!text && required) || text.length > max || /[\u0000-\u001f\u007f]/.test(text)) {
    throw new Error('Enter a valid ' + label + ' (up to ' + max + ' characters).');
  }
  return text;
}

export function httpsUrl(value, label = 'website') {
  let url;
  try { url = new URL(value); } catch { /* handled below */ }
  if (!url || url.protocol !== 'https:' || url.username || url.password || !url.hostname.includes('.') || url.href.length > 450) {
    throw new Error('Enter a full HTTPS ' + label + ' URL.');
  }
  return url.href;
}

export function advertiser(input, format) {
  const name = cleanText(input.name, 60, 'company name');
  const url = httpsUrl(input.url);
  let logo = '';
  if (format !== 'link' && input.logo?.trim()) {
    logo = httpsUrl(input.logo, 'logo');
    if (!/\.(png|jpe?g|webp)$/i.test(new URL(logo).pathname)) throw new Error('Use a direct PNG, JPG, or WebP logo URL.');
  }
  const blurb = format === 'feature' ? cleanText(input.blurb, 90, 'tagline', false) : '';
  return { name, url, ...(logo && { logo }), ...(blurb && { blurb }) };
}

export function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]));
}

export function placementHtml(input, format) {
  const ad = advertiser(input, format);
  const name = escapeHtml(ad.name);
  const title = format === 'link' ? name : '<strong>' + name + '</strong>';
  const image = ad.logo ? '<img src="' + escapeHtml(ad.logo) + '" alt="" height="' + (format === 'feature' ? '48' : '32') + '"><br>' : '';
  const line = ad.blurb ? '<br>' + escapeHtml(ad.blurb) : '';
  return '<p><a href="' + escapeHtml(ad.url) + '">' + image + title + '</a>' + line + (input.kind === 'house' ? '<br><em>House ad · unpaid</em>' : '') + '</p>';
}

export function activeSponsor(sponsor, now = Date.now()) {
  if (sponsor.disabled) return false;
  if (!sponsor.expires_at) return true;
  const end = Date.parse(sponsor.expires_at);
  if (!Number.isFinite(end)) throw new Error('Invalid expires_at for ' + sponsor.name);
  return end > now;
}
