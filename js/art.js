// Procedural painted art: portraits, heraldry, event vignettes and icons (SVG strings).
(function (G) {
  const A = {};
  const SKIN = ['#f3d2b3', '#e8bc96', '#d9a47c', '#c48a62', '#a8704c', '#8a5638', '#f0c8a8'];
  const HAIR = ['#2a1d14', '#4a2e1b', '#6b4426', '#8c5a2b', '#b07a3a', '#c99a52', '#d8b56e', '#7a2e18', '#1a1410'];
  const EYES = ['#3a5a7a', '#4a6a3a', '#5a3a1e', '#2e2418', '#6a7a8a'];

  function shade(hex, amt) {
    let c = hex.replace('#', '');
    if (c.length === 3) c = c.split('').map(x => x + x).join('');
    const n = parseInt(c, 16);
    let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    if (amt < 0) { r *= 1 + amt; g *= 1 + amt; b *= 1 + amt; }
    else { r += (255 - r) * amt; g += (255 - g) * amt; b += (255 - b) * amt; }
    return '#' + [r, g, b].map(v => Math.round(G.clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
  }
  function mix(a, b, t) {
    const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
    const r = Math.round(G.lerp((pa >> 16) & 255, (pb >> 16) & 255, t));
    const g = Math.round(G.lerp((pa >> 8) & 255, (pb >> 8) & 255, t));
    const bl = Math.round(G.lerp(pa & 255, pb & 255, t));
    return '#' + [r, g, bl].map(v => v.toString(16).padStart(2, '0')).join('');
  }
  A.shade = shade; A.mix = mix;

  let uid = 0;
  // Character portrait. ch: character object; opts: { color, role: 'ruler'|'heir'|'consort'|null, age, dead }
  A.portrait = function (ch, opts = {}) {
    const r = new G.RNG(ch.look || 1);
    const id = 'p' + (uid++);
    const age = opts.age != null ? opts.age : 30;
    const male = ch.sex === 'M';
    const skin = SKIN[r.int(0, SKIN.length - 1)];
    let hair = HAIR[r.int(0, HAIR.length - 1)];
    const eye = EYES[r.int(0, EYES.length - 1)];
    const greyT = G.clamp((age - 40) / 30, 0, 0.92);
    if (greyT > 0) hair = mix(hair, '#d8d4cc', greyT);
    const child = age < 14;
    const faceW = (child ? 25 : r.range(20, 25));
    const faceH = (child ? 26 : r.range(28, 32));
    const cx = 50, cy = child ? 60 : 55;
    const cloth = opts.color || '#6a4a2a';
    const hairStyle = r.int(0, 3), beardStyle = r.int(0, 4), noseT = r.int(0, 2), browT = r.range(-1.5, 1.5);
    const bgDark = shade(cloth, -0.65);
    const s = [];
    s.push(`<svg viewBox="0 0 100 120" xmlns="http://www.w3.org/2000/svg" class="portrait-svg${opts.dead ? ' dead' : ''}">`);
    s.push(`<defs><radialGradient id="${id}bg" cx="50%" cy="38%" r="70%"><stop offset="0" stop-color="${shade(cloth, -0.25)}"/><stop offset="1" stop-color="${bgDark}"/></radialGradient>
      <radialGradient id="${id}sk" cx="42%" cy="38%" r="70%"><stop offset="0" stop-color="${shade(skin, 0.12)}"/><stop offset="1" stop-color="${shade(skin, -0.18)}"/></radialGradient>
      <linearGradient id="${id}cl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${shade(cloth, 0.1)}"/><stop offset="1" stop-color="${shade(cloth, -0.45)}"/></linearGradient></defs>`);
    s.push(`<rect width="100" height="120" fill="url(#${id}bg)"/>`);
    s.push(`<g filter="url(#paint)">`);
    // back hair (long)
    const longHair = !male ? (hairStyle !== 3) : hairStyle === 2;
    if (longHair) s.push(`<path d="M${cx - faceW - 6},${cy - 8} Q${cx - faceW - 10},${cy + 40} ${cx - faceW + 2},${cy + 48} L${cx + faceW - 2},${cy + 48} Q${cx + faceW + 10},${cy + 40} ${cx + faceW + 6},${cy - 8} Z" fill="${shade(hair, -0.2)}"/>`);
    // shoulders / clothing
    const sw = child ? 30 : 40;
    s.push(`<path d="M${cx - sw},121 Q${cx - sw + 2},${cy + 36} ${cx - 10},${cy + 30} L${cx + 10},${cy + 30} Q${cx + sw - 2},${cy + 36} ${cx + sw},121 Z" fill="url(#${id}cl)"/>`);
    // collar / trim
    s.push(`<path d="M${cx - 13},${cy + 30} Q${cx},${cy + 44} ${cx + 13},${cy + 30}" fill="none" stroke="${opts.role ? '#d9b55a' : shade(cloth, 0.35)}" stroke-width="3"/>`);
    if (opts.role === 'ruler' || opts.role === 'consort') s.push(`<path d="M${cx - sw + 4},${cy + 44} Q${cx - 20},${cy + 34} ${cx - 12},${cy + 32} L${cx - 14},121 L${cx - sw + 2},121 Z" fill="#e9e2d0" opacity="0.85"/><path d="M${cx + sw - 4},${cy + 44} Q${cx + 20},${cy + 34} ${cx + 12},${cy + 32} L${cx + 14},121 L${cx + sw - 2},121 Z" fill="#e9e2d0" opacity="0.85"/>` +
      `<g fill="#222">${[0, 1, 2].map(i => `<circle cx="${cx - 22 + i * 3}" cy="${cy + 50 + i * 9}" r="1"/><circle cx="${cx + 22 - i * 3}" cy="${cy + 50 + i * 9}" r="1"/>`).join('')}</g>`);
    // neck
    s.push(`<rect x="${cx - 7}" y="${cy + 18}" width="14" height="16" fill="${shade(skin, -0.15)}"/>`);
    // ears
    s.push(`<ellipse cx="${cx - faceW + 1}" cy="${cy + 2}" rx="3.5" ry="6" fill="${shade(skin, -0.1)}"/><ellipse cx="${cx + faceW - 1}" cy="${cy + 2}" rx="3.5" ry="6" fill="${shade(skin, -0.1)}"/>`);
    // face
    s.push(`<path d="M${cx - faceW},${cy - 6} Q${cx - faceW},${cy - faceH} ${cx},${cy - faceH} Q${cx + faceW},${cy - faceH} ${cx + faceW},${cy - 6} Q${cx + faceW - 1},${cy + faceH * 0.55} ${cx},${cy + faceH * 0.75} Q${cx - faceW + 1},${cy + faceH * 0.55} ${cx - faceW},${cy - 6} Z" fill="url(#${id}sk)"/>`);
    // cheeks
    s.push(`<ellipse cx="${cx - faceW * 0.55}" cy="${cy + 8}" rx="5" ry="3" fill="#d4705a" opacity="${child ? 0.35 : 0.18}"/><ellipse cx="${cx + faceW * 0.55}" cy="${cy + 8}" rx="5" ry="3" fill="#d4705a" opacity="${child ? 0.35 : 0.18}"/>`);
    // eyes
    const ey = cy - 2, ex = faceW * 0.42, er = child ? 3.3 : 2.6;
    for (const sgn of [-1, 1]) {
      s.push(`<ellipse cx="${cx + sgn * ex}" cy="${ey}" rx="${er + 1.6}" ry="${er * 0.75}" fill="#f4efe6"/>`);
      s.push(`<circle cx="${cx + sgn * ex}" cy="${ey}" r="${er * 0.7}" fill="${eye}"/><circle cx="${cx + sgn * ex}" cy="${ey}" r="${er * 0.32}" fill="#111"/>`);
      s.push(`<circle cx="${cx + sgn * ex + 0.6}" cy="${ey - 0.7}" r="0.5" fill="#fff"/>`);
      s.push(`<path d="M${cx + sgn * ex - 4.5},${ey - 1} Q${cx + sgn * ex},${ey - 4} ${cx + sgn * ex + 4.5},${ey - 1}" fill="none" stroke="${shade(skin, -0.45)}" stroke-width="0.9"/>`);
      // brows
      s.push(`<path d="M${cx + sgn * (ex - 4)},${ey - 6 + (sgn < 0 ? browT : -browT) * 0.4} Q${cx + sgn * ex},${ey - 8.5} ${cx + sgn * (ex + 5)},${ey - 6 + browT * 0.5}" fill="none" stroke="${shade(hair, -0.2)}" stroke-width="${male ? 2 : 1.3}" stroke-linecap="round"/>`);
    }
    // nose
    const nosePaths = [`M${cx},${ey + 1} L${cx - 2.5},${cy + 11} Q${cx},${cy + 13} ${cx + 2.5},${cy + 11}`, `M${cx + 0.5},${ey} Q${cx - 4},${cy + 9} ${cx - 2},${cy + 12} Q${cx + 1},${cy + 13} ${cx + 3},${cy + 11.5}`, `M${cx},${ey + 2} L${cx - 1.8},${cy + 10.5} Q${cx},${cy + 12} ${cx + 1.8},${cy + 10.5}`];
    s.push(`<path d="${nosePaths[noseT]}" fill="none" stroke="${shade(skin, -0.35)}" stroke-width="1.1" stroke-linecap="round"/>`);
    // mouth
    const my = cy + 17;
    s.push(`<path d="M${cx - 5},${my} Q${cx},${my + (opts.dead ? -1 : 2)} ${cx + 5},${my}" fill="none" stroke="#8a3f35" stroke-width="1.6" stroke-linecap="round"/>`);
    // wrinkles
    if (age > 45) {
      const op = G.clamp((age - 45) / 30, 0.15, 0.6);
      s.push(`<g stroke="${shade(skin, -0.4)}" stroke-width="0.7" fill="none" opacity="${op}"><path d="M${cx - 9},${cy + 12} Q${cx - 8},${cy + 17} ${cx - 6},${my + 2}"/><path d="M${cx + 9},${cy + 12} Q${cx + 8},${cy + 17} ${cx + 6},${my + 2}"/><path d="M${cx - 8},${cy - 15} Q${cx},${cy - 17} ${cx + 8},${cy - 15}"/><path d="M${cx - ex - 6},${ey + 1} l-2,1.5 M${cx + ex + 6},${ey + 1} l2,1.5"/></g>`);
    }
    // beard
    if (male && age >= 18 && beardStyle > 0) {
      const bc = shade(hair, -0.05);
      const beards = [
        '',
        `M${cx - 8},${my - 3} Q${cx},${my - 6} ${cx + 8},${my - 3} Q${cx + 6},${my + 1} ${cx},${my - 1} Q${cx - 6},${my + 1} ${cx - 8},${my - 3} Z`,
        `M${cx - faceW + 1},${cy} Q${cx - faceW + 2},${cy + faceH * 0.7} ${cx},${cy + faceH * 0.85} Q${cx + faceW - 2},${cy + faceH * 0.7} ${cx + faceW - 1},${cy} Q${cx + faceW - 5},${my + 3} ${cx},${my + 3} Q${cx - faceW + 5},${my + 3} ${cx - faceW + 1},${cy} Z M${cx - 8},${my - 3} Q${cx},${my - 6} ${cx + 8},${my - 3} Q${cx},${my - 1} ${cx - 8},${my - 3} Z`,
        `M${cx - faceW + 1},${cy - 2} Q${cx - faceW},${cy + faceH + 6} ${cx},${cy + faceH + 14} Q${cx + faceW},${cy + faceH + 6} ${cx + faceW - 1},${cy - 2} Q${cx + faceW - 5},${my + 3} ${cx},${my + 2} Q${cx - faceW + 5},${my + 3} ${cx - faceW + 1},${cy - 2} Z M${cx - 9},${my - 2} Q${cx},${my - 7} ${cx + 9},${my - 2} Q${cx},${my} ${cx - 9},${my - 2} Z`,
        `M${cx - 5},${my + 2} Q${cx},${my + 10} ${cx + 5},${my + 2} Q${cx},${my + 4} ${cx - 5},${my + 2} Z M${cx - 8},${my - 3} Q${cx},${my - 6} ${cx + 8},${my - 3} Q${cx},${my - 1} ${cx - 8},${my - 3} Z`,
      ];
      s.push(`<path d="${beards[beardStyle]}" fill="${bc}"/>`);
    }
    // hair (top)
    const ht = cy - faceH;
    const veil = !male && age >= 18 && (opts.role === 'consort' || hairStyle === 3);
    if (veil) {
      s.push(`<path d="M${cx - faceW - 8},${cy + 30} Q${cx - faceW - 10},${ht - 6} ${cx},${ht - 9} Q${cx + faceW + 10},${ht - 6} ${cx + faceW + 8},${cy + 30} L${cx + faceW + 2},${cy + 30} Q${cx + faceW + 3},${ht + 4} ${cx},${ht + 2} Q${cx - faceW - 3},${ht + 4} ${cx - faceW - 2},${cy + 30} Z" fill="#ece6d8"/>`);
      s.push(`<path d="M${cx - faceW - 2},${ht + 8} Q${cx},${ht - 2} ${cx + faceW + 2},${ht + 8}" fill="none" stroke="${shade(cloth, 0.2)}" stroke-width="3"/>`);
    } else if (!(male && age > 50 && hairStyle === 0)) {
      const styles = [
        `M${cx - faceW - 1},${cy - 4} Q${cx - faceW - 3},${ht - 6} ${cx},${ht - 6} Q${cx + faceW + 3},${ht - 6} ${cx + faceW + 1},${cy - 4} Q${cx + faceW - 4},${ht + 4} ${cx},${ht + 6} Q${cx - faceW + 4},${ht + 4} ${cx - faceW - 1},${cy - 4} Z`,
        `M${cx - faceW - 2},${cy + 2} Q${cx - faceW - 5},${ht - 8} ${cx + 3},${ht - 7} Q${cx + faceW + 5},${ht - 5} ${cx + faceW + 2},${cy + 2} L${cx + faceW - 2},${cy - 8} Q${cx + 4},${ht + 2} ${cx - 10},${ht + 8} L${cx - faceW + 2},${cy - 8} Z`,
        `M${cx - faceW - 3},${cy + 8} Q${cx - faceW - 6},${ht - 8} ${cx},${ht - 8} Q${cx + faceW + 6},${ht - 8} ${cx + faceW + 3},${cy + 8} L${cx + faceW - 1},${cy - 6} Q${cx},${ht + 3} ${cx - faceW + 1},${cy - 6} Z`,
        `M${cx - faceW},${cy - 8} Q${cx - faceW},${ht - 4} ${cx},${ht - 4} Q${cx + faceW},${ht - 4} ${cx + faceW},${cy - 8} Q${cx},${ht + 2} ${cx - faceW},${cy - 8} Z`,
      ];
      s.push(`<path d="${styles[hairStyle]}" fill="${hair}"/>`);
      s.push(`<path d="M${cx - 10},${ht - 2} Q${cx},${ht - 5} ${cx + 8},${ht - 1}" fill="none" stroke="${shade(hair, 0.3)}" stroke-width="1.2" opacity="0.6"/>`);
    }
    // crowns
    if (opts.role === 'ruler') {
      const y = ht - 2;
      s.push(`<path d="M${cx - 20},${y + 6} L${cx - 22},${y - 10} L${cx - 13},${y - 2} L${cx - 7},${y - 15} L${cx},${y - 4} L${cx + 7},${y - 15} L${cx + 13},${y - 2} L${cx + 22},${y - 10} L${cx + 20},${y + 6} Z" fill="#d9a92e" stroke="#7a5a12" stroke-width="1"/>`);
      s.push(`<rect x="${cx - 20}" y="${y + 1}" width="40" height="5" fill="#b8861e"/><circle cx="${cx}" cy="${y + 3.5}" r="2" fill="#a3202a"/><circle cx="${cx - 11}" cy="${y + 3.5}" r="1.5" fill="#2a5aa3"/><circle cx="${cx + 11}" cy="${y + 3.5}" r="1.5" fill="#2a5aa3"/>`);
    } else if (opts.role === 'heir' || opts.role === 'consort') {
      const y = ht + (veil ? -4 : -1);
      s.push(`<path d="M${cx - 18},${y + 3} Q${cx},${y - 3} ${cx + 18},${y + 3}" fill="none" stroke="#d9b14a" stroke-width="2.6"/><circle cx="${cx}" cy="${y - 0.5}" r="1.8" fill="#a3202a"/>`);
    }
    s.push(`</g>`);
    s.push(`<rect width="100" height="120" filter="url(#grain)" opacity="0.35"/>`);
    s.push(`<rect width="100" height="120" fill="url(#vignette)"/>`);
    s.push(`</svg>`);
    return s.join('');
  };

  // Heraldic shield
  A.shield = function (color, pattern, size = 40, charge) {
    const c2 = '#e8dcc0', dark = shade(color, -0.4);
    const clip = 'sh' + (uid++);
    const shape = 'M5,5 H55 V30 Q55,58 30,68 Q5,58 5,30 Z';
    let pat = '';
    switch (pattern) {
      case 'cross': pat = `<rect x="24" y="0" width="12" height="70" fill="${c2}"/><rect x="0" y="22" width="60" height="12" fill="${c2}"/>`; break;
      case 'chevron': pat = `<path d="M0,52 L30,22 L60,52 L60,64 L30,34 L0,64 Z" fill="${c2}"/>`; break;
      case 'bend': pat = `<path d="M0,0 L14,0 L60,50 L60,66 Z" fill="${c2}"/>`; break;
      case 'pale': pat = `<rect x="20" y="0" width="20" height="70" fill="${c2}"/>`; break;
      case 'saltire': pat = `<path d="M0,0 L10,0 L60,60 L60,70 L50,70 L0,10 Z M60,0 L60,10 L10,70 L0,70 L0,60 L50,0 Z" fill="${c2}"/>`; break;
      case 'fess': pat = `<rect x="0" y="24" width="60" height="16" fill="${c2}"/>`; break;
      case 'quarterly': pat = `<rect x="30" y="0" width="30" height="34" fill="${c2}"/><rect x="0" y="34" width="30" height="40" fill="${c2}"/>`; break;
      default: pat = '';
    }
    let ch = '';
    if (charge === 'star') ch = `<path d="M30,18 L33,27 L42,27 L35,33 L38,42 L30,36 L22,42 L25,33 L18,27 L27,27 Z" fill="#d9a92e" stroke="${dark}" stroke-width="0.8"/>`;
    else if (charge === 'tower') ch = `<path d="M22,46 V26 H25 V22 H28 V26 H32 V22 H35 V26 H38 V46 Z" fill="#d9a92e" stroke="${dark}" stroke-width="0.8"/><rect x="28" y="36" width="4" height="10" fill="${dark}"/>`;
    else if (charge === 'crescent') ch = `<path d="M38,22 A13,13 0 1 0 38,46 A10,10 0 1 1 38,22 Z" fill="#d9a92e" stroke="${dark}" stroke-width="0.8"/>`;
    else if (charge === 'roundel') ch = `<circle cx="30" cy="34" r="8" fill="#d9a92e" stroke="${dark}" stroke-width="0.8"/>`;
    return `<svg viewBox="0 0 60 72" width="${size}" height="${size * 1.2}" class="shield-svg"><defs><clipPath id="${clip}"><path d="${shape}"/></clipPath><linearGradient id="${clip}g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.35"/><stop offset="0.5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.35"/></linearGradient></defs>
      <g clip-path="url(#${clip})" filter="url(#paintSoft)"><rect width="60" height="72" fill="${color}"/>${pat}${ch}<rect width="60" height="72" fill="url(#${clip}g)"/></g>
      <path d="${shape}" fill="none" stroke="#3a2a12" stroke-width="2.5"/><path d="${shape}" fill="none" stroke="#d9b14a" stroke-width="1" transform="translate(1.5,1.5) scale(0.95)"/></svg>`;
  };

  // Simple line icons
  const ICONS = {
    coin: '<circle cx="12" cy="12" r="8" fill="#e0b445" stroke="#7a5a12" stroke-width="1.5"/><circle cx="12" cy="12" r="5" fill="none" stroke="#9a7420" stroke-width="1"/><path d="M12,8.5 v7" stroke="#7a5a12" stroke-width="1.6"/>',
    wheat: '<path d="M12,22 V6" stroke="#8a6a20" stroke-width="1.6"/>' + [6, 10, 14].map(y => `<ellipse cx="9.5" cy="${y}" rx="2.2" ry="3.4" transform="rotate(-30 9.5 ${y})" fill="#e0b445" stroke="#8a6a20" stroke-width=".8"/><ellipse cx="14.5" cy="${y}" rx="2.2" ry="3.4" transform="rotate(30 14.5 ${y})" fill="#e0b445" stroke="#8a6a20" stroke-width=".8"/>`).join(''),
    log: '<rect x="3" y="9" width="17" height="7" rx="3.5" fill="#9a6a3a" stroke="#4a2e12" stroke-width="1.3"/><ellipse cx="19" cy="12.5" rx="2.6" ry="3.5" fill="#d8aa6a" stroke="#4a2e12" stroke-width="1.2"/><circle cx="19" cy="12.5" r="1" fill="#8a5a2a"/>',
    stone: '<path d="M4,18 L7,9 L13,6 L19,9 L21,17 L15,20 Z" fill="#a8a296" stroke="#4a4438" stroke-width="1.4"/><path d="M7,9 L12,12 L19,9 M12,12 L15,20" fill="none" stroke="#6a6458" stroke-width="1"/>',
    sword: '<path d="M18,3 L21,6 L10,17 L7,14 Z" fill="#d8dce0" stroke="#3a3e44" stroke-width="1.2"/><path d="M5,12 L12,19" stroke="#7a5a12" stroke-width="2.4"/><path d="M8,16 L4,20" stroke="#4a2e12" stroke-width="2.6" stroke-linecap="round"/>',
    crown: '<path d="M3,18 L4,7 L8.5,12 L12,5 L15.5,12 L20,7 L21,18 Z" fill="#e0b445" stroke="#7a5a12" stroke-width="1.3"/><circle cx="12" cy="15" r="1.5" fill="#a3202a"/>',
    scale: '<path d="M12,4 V20 M6,20 H18 M5,8 H19" stroke="#5a4428" stroke-width="1.6"/><path d="M5,8 L2,14 H8 Z M19,8 L16,14 H22 Z" fill="#d8b56e" stroke="#5a4428" stroke-width="1"/>',
    people: '<circle cx="8" cy="8" r="3" fill="#b88a5a"/><circle cx="16" cy="8" r="3" fill="#b88a5a"/><path d="M3,20 Q3,12 8,12 Q13,12 13,20 Z M11,20 Q11,12 16,12 Q21,12 21,20 Z" fill="#7a5a3a"/>',
    scroll: '<path d="M6,4 H18 V18 Q18,21 15,21 H6 Q3,21 3,18 V7 Q3,4 6,4" fill="#efe2bd" stroke="#6a4a2a" stroke-width="1.3"/><path d="M7,9 H15 M7,12 H15 M7,15 H12" stroke="#6a4a2a" stroke-width="1"/>',
    tower: '<path d="M6,21 V8 H8 V5 H10 V8 H14 V5 H16 V8 H18 V21 Z" fill="#a8a296" stroke="#4a4438" stroke-width="1.3"/><rect x="10.5" y="14" width="3" height="7" fill="#4a4438"/>',
    church: '<path d="M12,2 V6 M10,4 H14" stroke="#5a4428" stroke-width="1.4"/><path d="M7,21 V11 L12,6 L17,11 V21 Z" fill="#d8ccb0" stroke="#5a4428" stroke-width="1.3"/><path d="M10.5,21 V16 Q12,14 13.5,16 V21" fill="#5a4428"/>',
    piety: '<path d="M12,3 V21 M7,8 H17" stroke="#d9b14a" stroke-width="2.4"/>',
    action: '<path d="M12,3 L14.5,9.5 L21,10 L16,14.5 L17.5,21 L12,17.5 L6.5,21 L8,14.5 L3,10 L9.5,9.5 Z" fill="#d9b14a" stroke="#7a5a12" stroke-width="1"/>',
    heart: '<path d="M12,20 L4,12 Q1,7 6,5 Q10,4 12,8 Q14,4 18,5 Q23,7 20,12 Z" fill="#b83a3a" stroke="#5a1a1a" stroke-width="1"/>',
    skull: '<path d="M5,11 Q5,3 12,3 Q19,3 19,11 Q19,15 16,16 V20 H8 V16 Q5,15 5,11 Z" fill="#e8e0cc" stroke="#4a4438" stroke-width="1.2"/><circle cx="9" cy="11" r="2" fill="#4a4438"/><circle cx="15" cy="11" r="2" fill="#4a4438"/>',
    unrest: '<path d="M12,3 Q16,9 14,12 Q18,11 17,7 Q21,12 19,17 Q16,22 12,21 Q6,21 5,16 Q4,12 8,9 Q8,12 10,12 Q8,7 12,3 Z" fill="#d86a2a" stroke="#7a2a0a" stroke-width="1"/>',
  };
  A.icon = (name, size = 18) => `<svg class="icon" viewBox="0 0 24 24" width="${size}" height="${size}">${ICONS[name] || ''}</svg>`;

  // Painted vignette scenes for events
  function hills(r, y, amp, color, seg = 10) {
    let d = `M0,140 L0,${y}`;
    let px = 0, py = y;
    for (let i = 1; i <= seg; i++) {
      const x = i * (300 / seg), ny = y + r.range(-amp, amp);
      d += ` Q${(px + x) / 2},${Math.min(py, ny) - r.range(0, amp)} ${x},${ny}`;
      px = x; py = ny;
    }
    return `<path d="${d} L300,140 Z" fill="${color}"/>`;
  }
  function castle(x, y, s, color) {
    const c = color || '#3a3040';
    return `<g transform="translate(${x},${y}) scale(${s})" fill="${c}"><rect x="-30" y="-30" width="60" height="30"/><rect x="-40" y="-50" width="16" height="50"/><rect x="24" y="-50" width="16" height="50"/><rect x="-8" y="-70" width="16" height="70"/>${[-40, -34, -28, 24, 30, 36].map(xx => `<rect x="${xx}" y="-56" width="4" height="6"/>`).join('')}<rect x="-8" y="-76" width="4" height="6"/><rect x="4" y="-76" width="4" height="6"/><path d="M0,-70 V-92" stroke="${c}" stroke-width="1.5"/><path d="M0,-92 L14,-88 L0,-84 Z" fill="#a33"/></g>`;
  }
  function church(x, y, s, color) {
    return `<g transform="translate(${x},${y}) scale(${s})" fill="${color}"><rect x="-26" y="-28" width="40" height="28"/><path d="M-30,-28 L-6,-46 L18,-28 Z"/><rect x="14" y="-62" width="14" height="62"/><path d="M12,-62 L21,-84 L30,-62 Z"/><path d="M21,-84 V-94 M17,-90 H25" stroke="${color}" stroke-width="2"/><circle cx="-6" cy="-18" r="5" fill="#e8b44a" opacity="0.8"/></g>`;
  }
  function figure(x, y, s, color, opt = {}) {
    return `<g transform="translate(${x},${y}) scale(${s})" fill="${color}"><circle cx="0" cy="-26" r="4"/><path d="M-6,0 L-5,-20 Q0,-23 5,-20 L6,0 Z"/>${opt.spear ? `<path d="M7,4 L9,-40" stroke="${color}" stroke-width="1.2"/>` : ''}${opt.torch ? `<path d="M6,-14 L9,-32" stroke="${color}" stroke-width="1.5"/><circle cx="9" cy="-35" r="3.5" fill="#f2a23a"/><circle cx="9" cy="-36" r="2" fill="#ffe08a"/>` : ''}${opt.crown ? `<path d="M-4,-30 L-4,-34 L-2,-31 L0,-35 L2,-31 L4,-34 L4,-30 Z" fill="#e0b445"/>` : ''}</g>`;
  }
  function tree(x, y, s, color) {
    return `<g transform="translate(${x},${y}) scale(${s})"><rect x="-1.5" y="-10" width="3" height="10" fill="#3a2a1a"/><path d="M0,-34 L-10,-8 H10 Z" fill="${color}"/><path d="M0,-40 L-7,-20 H7 Z" fill="${shade(color, 0.1)}"/></g>`;
  }

  const SKY = {
    day: ['#9cc0d8', '#e8dcc0'], dusk: ['#5a4a7a', '#e89a5a'], night: ['#121a30', '#3a4060'], storm: ['#4a5058', '#9a9890'], dawn: ['#8aa0c0', '#f0c890'], blood: ['#3a1018', '#c0502a'],
  };
  A.scene = function (type, seed = 1) {
    const r = new G.RNG(seed * 7919 + G.hashStr(type));
    const id = 's' + (uid++);
    const map = {
      harvest: 'day', castle: 'dusk', plague: 'storm', church: 'dawn', omen: 'night', war: 'blood', court: 'dusk', sea: 'day',
      forest: 'day', fire: 'night', feast: 'dusk', crowd: 'storm', succession: 'dawn', winter: 'storm', death: 'night', treasure: 'dawn', victory: 'dawn', defeat: 'blood', diplomacy: 'day', storm: 'storm',
    };
    const sk = SKY[map[type] || 'day'];
    const o = [];
    o.push(`<svg viewBox="0 0 300 140" preserveAspectRatio="xMidYMid slice" class="scene-svg"><defs><linearGradient id="${id}sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sk[0]}"/><stop offset="1" stop-color="${sk[1]}"/></linearGradient></defs>`);
    o.push(`<rect width="300" height="140" fill="url(#${id}sky)"/>`);
    o.push(`<g filter="url(#paint)">`);
    const night = ['omen', 'fire', 'death'].includes(type);
    if (night) for (let i = 0; i < 40; i++) o.push(`<circle cx="${r.range(0, 300)}" cy="${r.range(0, 70)}" r="${r.range(0.3, 1.1)}" fill="#fff" opacity="${r.range(0.4, 1)}"/>`);
    if (type === 'omen') o.push(`<path d="M220,22 L120,62" stroke="#ffeaa0" stroke-width="5" stroke-linecap="round" opacity="0.35"/><path d="M220,22 L150,50" stroke="#fff" stroke-width="2" opacity="0.7"/><circle cx="222" cy="21" r="5" fill="#fff8d0"/>`);
    else if (!night && type !== 'plague' && type !== 'winter' && type !== 'crowd') o.push(`<circle cx="${r.range(40, 260)}" cy="${r.range(20, 40)}" r="14" fill="#fff4cc" opacity="0.8"/>`);
    else if (night) o.push(`<circle cx="${r.range(200, 270)}" cy="24" r="10" fill="#f4eed8" opacity="0.9"/>`);
    // clouds
    for (let i = 0; i < 4; i++) { const cx = r.range(0, 300), cy = r.range(10, 50); o.push(`<ellipse cx="${cx}" cy="${cy}" rx="${r.range(20, 45)}" ry="${r.range(5, 10)}" fill="${night ? '#2a3050' : '#fff'}" opacity="${type === 'plague' || type === 'winter' ? 0.5 : 0.35}"/>`); }
    const far = night ? '#2a3048' : shade(sk[1], -0.25);
    o.push(hills(r, 80, 10, far));
    const mid = type === 'winter' ? '#c8ccd0' : night ? '#1e2236' : type === 'harvest' ? '#a89a48' : '#6a7a48';
    o.push(hills(r, 98, 8, mid));
    const fg = type === 'winter' ? '#e8ecee' : night ? '#141826' : type === 'harvest' ? '#c8a848' : '#4a5a32';
    switch (type) {
      case 'castle': case 'succession': case 'victory': case 'diplomacy':
        o.push(castle(150, 100, 0.9, night ? '#0e1020' : '#3a3442'));
        if (type === 'victory' || type === 'succession') for (let i = 0; i < 20; i++) o.push(`<rect x="${r.range(60, 240)}" y="${r.range(10, 70)}" width="2" height="4" fill="${r.pick(['#d9a92e', '#a33', '#fff', '#3a6ab0'])}" transform="rotate(${r.range(0, 90)})"/>`);
        break;
      case 'harvest':
        for (let i = 0; i < 18; i++) o.push(`<path d="M${i * 18},120 Q${i * 18 + 9},108 ${i * 18 + 18},120" fill="none" stroke="#8a6a20" stroke-width="1.5"/>`);
        for (let i = 0; i < 5; i++) o.push(`<path d="M${40 + i * 50},112 L${48 + i * 50},92 L${56 + i * 50},112 Z" fill="#d8b040" stroke="#8a6a20"/>`);
        o.push(figure(120, 118, 0.9, '#4a3020'), figure(200, 116, 0.8, '#4a3020'));
        break;
      case 'plague': case 'death':
        o.push(church(220, 105, 0.7, '#2a2630'));
        for (let i = 0; i < 6; i++) o.push(`<path d="M${40 + i * 18},120 v-12 M${36 + i * 18},112 h8" stroke="#2a2420" stroke-width="2"/>`);
        o.push(figure(170, 122, 0.9, '#1a1418'));
        o.push(`<rect width="300" height="140" fill="#3a4a2a" opacity="0.18"/>`);
        break;
      case 'church':
        o.push(church(150, 108, 1.1, '#4a4048'));
        o.push(figure(90, 122, 0.8, '#3a2a30'), figure(105, 124, 0.75, '#3a2a30'), figure(205, 123, 0.8, '#3a2a30'));
        break;
      case 'war': case 'defeat':
        for (let i = 0; i < 14; i++) o.push(figure(20 + i * 10 + r.range(-3, 3), 118 + r.range(-2, 3), 0.75, '#1a1010', { spear: true }));
        for (let i = 0; i < 14; i++) o.push(figure(160 + i * 10 + r.range(-3, 3), 120 + r.range(-2, 3), 0.75, '#2a1010', { spear: true }));
        o.push(`<path d="M30,90 V60 L50,66 L30,72" fill="#a33" stroke="#1a1010"/><path d="M270,92 V62 L250,68 L270,74" fill="#2a5aa3" stroke="#1a1010"/>`);
        for (let i = 0; i < 8; i++) o.push(`<circle cx="${r.range(120, 180)}" cy="${r.range(80, 115)}" r="${r.range(6, 16)}" fill="#c8b8a0" opacity="0.4"/>`);
        break;
      case 'court': case 'feast':
        o.push(`<rect x="0" y="0" width="300" height="140" fill="#3a2418"/><path d="M0,0 H300 V30 Q150,10 0,30 Z" fill="#2a1810"/>`);
        for (let i = 0; i < 5; i++) o.push(`<path d="M${30 + i * 60},140 V40 Q${60 + i * 60},20 ${90 + i * 60},40" fill="none" stroke="#5a3a24" stroke-width="6"/>`);
        o.push(`<rect x="0" y="104" width="300" height="40" fill="#4a3020"/>`);
        if (type === 'feast') o.push(`<rect x="40" y="96" width="220" height="10" fill="#7a5030"/>` + [...Array(9)].map((_, i) => `<circle cx="${55 + i * 24}" cy="93" r="4" fill="${r.pick(['#d9a92e', '#a33', '#e8dcc0'])}"/>`).join(''));
        o.push(`<path d="M135,104 V70 Q150,60 165,70 V104 Z" fill="#7a2a2a"/>`, figure(150, 102, 1.1, '#2a1a10', { crown: true }));
        o.push(figure(90, 112, 0.9, '#1e140c'), figure(210, 112, 0.9, '#1e140c'));
        for (const x of [60, 240]) o.push(`<circle cx="${x}" cy="55" r="5" fill="#f2a23a" opacity="0.9"/><circle cx="${x}" cy="55" r="16" fill="#f2a23a" opacity="0.15"/>`);
        break;
      case 'sea':
        o.push(`<rect x="0" y="92" width="300" height="50" fill="#3a6a80"/>`);
        for (let i = 0; i < 20; i++) o.push(`<path d="M${r.range(0, 300)},${r.range(96, 136)} q4,-3 8,0" stroke="#d8e8f0" fill="none" opacity="0.7"/>`);
        o.push(`<g transform="translate(150,100)"><path d="M-30,0 Q0,12 30,0 L24,-6 H-24 Z" fill="#4a2e18"/><path d="M0,-6 V-50" stroke="#2a1a10" stroke-width="2"/><path d="M2,-48 Q22,-30 2,-10 Z" fill="#e8dcc0"/><path d="M0,-50 L10,-47 L0,-44" fill="#a33"/></g>`);
        break;
      case 'forest':
        for (let i = 0; i < 26; i++) o.push(tree(r.range(0, 300), r.range(100, 135), r.range(0.8, 1.5), r.pick(['#2a4a28', '#3a5a2a', '#24402a'])));
        break;
      case 'fire': case 'crowd':
        o.push(castle(230, 100, 0.6, '#0e1020'));
        if (type === 'fire') for (let i = 0; i < 10; i++) o.push(`<path d="M${80 + i * 8},100 Q${76 + i * 8},${80 - r.range(0, 25)} ${84 + i * 8},${70 - r.range(0, 25)} Q${90 + i * 8},90 ${86 + i * 8},100 Z" fill="${r.pick(['#f2a23a', '#e8602a', '#ffd06a'])}" opacity="0.85"/>`);
        for (let i = 0; i < 12; i++) o.push(figure(30 + i * 15 + r.range(-4, 4), 122 + r.range(-3, 3), 0.8, '#0e0a0a', { torch: i % 2 === 0, spear: i % 3 === 0 }));
        break;
      case 'winter':
        o.push(castle(200, 100, 0.6, '#5a6070'));
        for (let i = 0; i < 70; i++) o.push(`<circle cx="${r.range(0, 300)}" cy="${r.range(0, 140)}" r="${r.range(0.5, 1.6)}" fill="#fff" opacity="0.85"/>`);
        break;
      case 'treasure':
        o.push(`<rect x="0" y="0" width="300" height="140" fill="#2a1a10"/>`);
        o.push(`<g transform="translate(150,105)"><rect x="-40" y="-26" width="80" height="26" fill="#6a3a18" stroke="#2a1a08" stroke-width="2"/><path d="M-40,-26 Q0,-50 40,-26" fill="#7a4a20" stroke="#2a1a08" stroke-width="2"/>${[...Array(30)].map(() => `<circle cx="${r.range(-36, 36)}" cy="${r.range(-34, -24)}" r="3" fill="#e0b445" stroke="#7a5a12" stroke-width=".5"/>`).join('')}</g>`);
        break;
    }
    if (!['court', 'feast', 'treasure', 'sea'].includes(type)) o.push(hills(r, 122, 4, fg, 6));
    o.push(`</g>`);
    o.push(`<rect width="300" height="140" filter="url(#grain)" opacity="0.3"/><rect width="300" height="140" fill="url(#vignetteWide)"/></svg>`);
    return o.join('');
  };

  G.Art = A;
})(window);
