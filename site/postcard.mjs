// These four points locate the sign face in the bundled photograph, clockwise from top left.
const corners = [[.135,.114],[.882,.279],[.887,.752],[.135,.699]];
let photograph;
async function photo() {
  if (!photograph) {
    photograph = new Image();
    photograph.src = new URL('./assets/billboard-blank.webp', import.meta.url).href;
  }
  try { await photograph.decode(); } catch (err) { photograph = null; throw err; }
  return photograph;
}

function headline(ctx, name, maxWidth) {
  const words = name.toUpperCase().split(/\s+/);
  for (let size = 177; size >= 27; size -= 3) {
    ctx.font = '900 ' + size + 'px "DM Sans", sans-serif';
    const lines = [];
    let line = '';
    for (const word of words) {
      const candidate = line ? line + ' ' + word : word;
      if (line && ctx.measureText(candidate).width > maxWidth) { lines.push(line); line = word; }
      else line = candidate;
    }
    lines.push(line);
    if (lines.length <= 2 && lines.every(text=>ctx.measureText(text).width <= maxWidth)) return {lines,size};
  }
  return {lines:[name.toUpperCase()],size:27};
}

function signLayer(ad) {
  const face = document.createElement('canvas');
  face.width = 1200; face.height = 540;
  const ctx = face.getContext('2d');
  ctx.fillStyle = '#fff1cb';
  ctx.textBaseline = 'middle';
  ctx.font = '500 23px "IBM Plex Mono", monospace';
  ctx.fillText('INDEPENDENT README AD SPACE',64,71);
  const {lines,size} = headline(ctx,ad.name,1072);
  ctx.font = '900 ' + size + 'px "DM Sans", sans-serif';
  lines.forEach((line,i)=>ctx.fillText(line,59,263 + (i-(lines.length-1)/2)*size*.96,1072));
  ctx.font = '600 30px "DM Sans", sans-serif';
  ctx.fillText(new URL(ad.url).hostname,65,448,1065);
  return face;
}

export async function drawPostcard(canvas, ad, tier, project) {
  const image = await photo();
  await document.fonts.ready;
  canvas.width=1536; canvas.height=1140;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#faf8ee'; ctx.fillRect(0,0,1536,1140);
  const margin=24, w=1488, h=992;
  ctx.drawImage(image,margin,margin,w,h);
  const layer=signLayer(ad);
  const point = ([x,y]) => [margin + x*w, margin + y*h];
  const [tl,tr,br,bl] = corners.map(point);
  const mix=(a,b,t)=>a+(b-a)*t;
  // Project each narrow strip onto the receding face, preserving the photograph underneath the type.
  ctx.save(); ctx.globalAlpha=.94;
  for (let x=0; x<layer.width; x+=2) {
    const t=x/layer.width;
    const left=mix(tl[0],tr[0],t), top=mix(tl[1],tr[1],t);
    const bottomX=mix(bl[0],br[0],t), bottomY=mix(bl[1],br[1],t);
    ctx.setTransform((tr[0]-tl[0])/layer.width,(tr[1]-tl[1])/layer.width,(bottomX-left)/layer.height,(bottomY-top)/layer.height,left,top);
    ctx.drawImage(layer,x,0,2,layer.height,0,0,2.4,layer.height);
  }
  ctx.restore();
  ctx.textBaseline='middle';
  ctx.fillStyle='#191b19';ctx.font='800 48px "DM Sans", sans-serif';
  ctx.fillText('Sponsor Kit.',34,1073);
  ctx.fillStyle='#44483f';ctx.font='500 22px "IBM Plex Mono", monospace';
  ctx.textAlign='right';ctx.fillText(project + ' / ' + tier.name + ' / ' + tier.days + '-day design proof',1498,1073,1080);
  canvas.setAttribute('aria-label','A roadside billboard mockup for ' + ad.name);
}

export async function savePostcard(canvas) {
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  if (!blob) throw new Error('Could not export the postcard.');
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a'); a.href=url; a.download='my-tiny-billboard.png'; a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1500);
}
