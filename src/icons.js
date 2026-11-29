// Chunky icon style: every flat glyph (white shapes, a few coloured accents) is redrawn in three layers
// so it matches the game's lit, rounded 3D look: a soft navy drop shadow, a navy outline, and the glyph
// itself shaded from white at the top to a cool tint at the bottom. Item icons also sit on a bevelled
// tile with a darker lip underneath, like the game's buttons and cards. Pure SVG markup (no CSS), so the
// same icons work inline in the DOM and drawn into the canvas (rune sigils).
export const NAVY = '#1D2147';
const EL = /<(path|circle|rect|ellipse|polygon|polyline|line|g)\b([^>]*?)(\/?)>/g;
const WHITE = /^(#fff|#ffffff|white)$/i;

function parse(s) { const a = {}; s.replace(/([\w:-]+)="([^"]*)"/g, (_, k, v) => { a[k] = v; }); return a; }
const write = (tag, a, close) => `<${tag}${Object.entries(a).map(([k, v]) => ` ${k}="${v}"`).join('')}${close}>`;

// every shape filled and stroked navy, its stroke w wider: the silhouette grown by w/2 on each side
function silhouette(markup, w) {
  return markup.replace(EL, (_, tag, attrs, close) => {
    const a = parse(attrs);
    if (tag === 'g') { if (a.fill && a.fill !== 'none') a.fill = NAVY; if (a.stroke && a.stroke !== 'none') a.stroke = NAVY; return write(tag, a, close); }
    const stroked = a.stroke && a.stroke !== 'none';
    const sw = stroked ? parseFloat(a['stroke-width'] || '1') : 0;
    if (a.fill !== 'none') a.fill = NAVY;
    a.stroke = NAVY; a['stroke-width'] = (sw + w).toFixed(2);
    a['stroke-linejoin'] = 'round';
    if (!a['stroke-linecap']) a['stroke-linecap'] = 'round';
    delete a.opacity;
    return write(tag, a, close);
  });
}
// white parts get the shading gradient; coloured accents keep their colour
function shaded(markup, grad, base) {
  return markup.replace(EL, (_, tag, attrs, close) => {
    const a = parse(attrs);
    if (tag !== 'g' && a.fill === undefined && base) a.fill = base;
    if (a.fill && WHITE.test(a.fill)) a.fill = `url(#${grad})`;
    if (a.stroke && WHITE.test(a.stroke)) a.stroke = `url(#${grad})`;
    return write(tag, a, close);
  });
}

let seq = 0;
// The three glyph layers for markup drawn in a box of size `vb` (24 or 48 units).
// w: outline width, d: shadow drop, base: fill for shapes that have none (DOM icons fill via CSS).
export function chunkyGlyph(markup, { vb = 48, w = vb / 12, d = vb / 22, base = '#fff', tint = '#D9E2FF' } = {}) {
  const id = 'cg' + (seq++).toString(36);
  const sil = silhouette(markup, w);
  return `<defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="${vb * 0.1}" x2="0" y2="${vb * 0.9}"><stop offset="0" stop-color="#fff"/><stop offset=".55" stop-color="#fff"/><stop offset="1" stop-color="${tint}"/></linearGradient></defs>`
    + `<g transform="translate(0 ${d})" opacity=".45">${sil}</g>${sil}${shaded(markup, id, base)}`;
}
// A whole SVG: a 24- or 48-unit glyph made chunky. Extra attributes (class, width ...) go on the <svg>.
export function chunkySvg(markup, vb = 24, extra = '', opts = {}) {
  const pad = vb * 0.08;   // room for the outline and the shadow
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${vb + pad * 2} ${vb + pad * 2}" ${extra}>${chunkyGlyph(markup, { vb, ...opts })}</svg>`;
}

// ---------- tiles ----------
function mix(hex, k) {   // k > 0 towards white, k < 0 towards navy
  const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255], t = k > 0 ? [255, 255, 255] : [29, 33, 71], a = Math.abs(k);
  return '#' + c.map((v, i) => Math.round(v + (t[i] - v) * a).toString(16).padStart(2, '0')).join('');
}
// a 48-unit bevelled tile: navy rim, darker lip underneath, lit face, gloss on top
export function tileSvg(c1, c2 = c1) {
  const id = 'ct' + (seq++).toString(36);
  return `<defs><linearGradient id="${id}" x1="0" y1="0" x2=".35" y2="1"><stop offset="0" stop-color="${mix(c1, 0.28)}"/><stop offset=".5" stop-color="${c1}"/><stop offset="1" stop-color="${mix(c2, -0.08)}"/></linearGradient></defs>`
    + `<rect x=".75" y=".75" width="46.5" height="46.5" rx="12.5" fill="${NAVY}"/>`
    + `<rect x="2.25" y="5" width="43.5" height="41" rx="11" fill="${mix(c2, -0.38)}"/>`
    + `<rect x="2.25" y="2.25" width="43.5" height="40.5" rx="11" fill="url(#${id})"/>`
    + `<rect x="3.75" y="3.75" width="40.5" height="37.5" rx="9.5" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="1.2"/>`
    + `<path d="M8 6.5h32a5 5 0 0 1 5 5v2.5c-12-4-28-4-42 0v-2.5a5 5 0 0 1 5-5z" fill="#fff" opacity=".22"/>`;
}
// an item-style icon: a 48-unit glyph on a tile
export function tileIcon(markup, c1, c2, size, extra = '') {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="${size}" height="${size}" aria-hidden="true"${extra}>${tileSvg(c1, c2)}`
    + `<g transform="translate(6.5 5) scale(.73)">${chunkyGlyph(markup, { vb: 48, w: 5, d: 2.6 })}</g></svg>`;
}
