/**
 * Joe's local painter.
 * It reads the prompt, picks a background and a few subjects, and draws
 * the whole picture with SVG shapes. No API key, no network, no images
 * from the internet.
 */

const SIZE = { w: 600, h: 450 };

function esc(value) {
  return String(value).replace(/[&<>"']/g, (ch) => {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
  });
}

function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function wrapText(text, max) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const word of words) {
    if (!line) line = word;
    else if (`${line} ${word}`.length <= max) line += ` ${word}`;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, 3);
}

/* ---------- Backgrounds ---------- */

function stars(rand, count, maxY) {
  let out = "";
  for (let i = 0; i < count; i += 1) {
    const x = Math.round(rand() * SIZE.w);
    const y = Math.round(rand() * maxY);
    const r = 0.8 + rand() * 1.8;
    out += `<circle cx="${x}" cy="${y}" r="${r.toFixed(1)}" fill="#fff" opacity="${(0.5 + rand() * 0.5).toFixed(2)}"/>`;
  }
  return out;
}

const BACKGROUNDS = {
  meadow(rand) {
    return `<defs><linearGradient id="g-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7ec8ff"/><stop offset="1" stop-color="#dff4ff"/></linearGradient></defs>
    <rect width="600" height="450" fill="url(#g-sky)"/>
    <circle cx="516" cy="72" r="36" fill="#ffe066"/>
    <g fill="#ffffff" opacity="0.92"><ellipse cx="120" cy="92" rx="48" ry="20"/><ellipse cx="162" cy="80" rx="34" ry="18"/><ellipse cx="392" cy="74" rx="42" ry="16"/></g>
    <path d="M0 362 Q150 312 300 352 T600 342 V450 H0 Z" fill="#8ed86a"/>
    <path d="M0 394 Q150 364 300 396 T600 390 V450 H0 Z" fill="#6fc24f"/>`;
  },
  space(rand) {
    return `<rect width="600" height="450" fill="#0d0b2a"/>
    ${stars(rand, 70, 330)}
    <circle cx="510" cy="78" r="40" fill="#7a5cff"/>
    <ellipse cx="510" cy="78" rx="64" ry="12" fill="none" stroke="#c4b5ff" stroke-width="5" transform="rotate(-18 510 78)"/>
    <path d="M0 384 Q300 344 600 384 V450 H0 Z" fill="#2b2350"/>`;
  },
  night(rand) {
    return `<rect width="600" height="450" fill="#141a3a"/>
    ${stars(rand, 55, 280)}
    <circle cx="498" cy="86" r="40" fill="#ffeeb0"/><circle cx="518" cy="74" r="36" fill="#141a3a"/>
    <path d="M0 372 Q150 336 300 368 T600 358 V450 H0 Z" fill="#1f3a2e"/>
    <path d="M0 404 Q150 380 300 406 T600 400 V450 H0 Z" fill="#172c23"/>`;
  },
  beach() {
    return `<defs><linearGradient id="g-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#79c8ff"/><stop offset="1" stop-color="#d8f3ff"/></linearGradient></defs>
    <rect width="600" height="450" fill="url(#g-sky)"/>
    <circle cx="510" cy="76" r="36" fill="#ffe066"/>
    <rect x="0" y="252" width="600" height="104" fill="#3fb7e6"/>
    <path d="M0 276 q30 -12 60 0 t60 0 t60 0 t60 0 t60 0 t60 0 t60 0 t60 0 t60 0 t60 0" fill="none" stroke="#bfeaff" stroke-width="4" opacity="0.7"/>
    <path d="M0 318 q30 -12 60 0 t60 0 t60 0 t60 0 t60 0 t60 0 t60 0 t60 0 t60 0 t60 0" fill="none" stroke="#bfeaff" stroke-width="4" opacity="0.5"/>
    <path d="M0 350 Q150 330 300 350 T600 342 V450 H0 Z" fill="#f6dfa5"/>
    <circle cx="90" cy="400" r="8" fill="#ffd0c0"/><circle cx="520" cy="410" r="7" fill="#ffe0b0"/>`;
  },
  desert(rand) {
    return `<defs><linearGradient id="g-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffb36b"/><stop offset="1" stop-color="#ffe6b0"/></linearGradient></defs>
    <rect width="600" height="450" fill="url(#g-sky)"/>
    <circle cx="128" cy="96" r="42" fill="#fff1a8"/>
    <path d="M0 350 Q140 300 290 342 T600 330 V450 H0 Z" fill="#e3a558"/>
    <path d="M0 386 Q160 352 330 390 T600 376 V450 H0 Z" fill="#c98a3d"/>
    <path d="M476 338 q0 -44 16 -44 q16 0 16 44" fill="#7fa35a" stroke="#5c7a3f" stroke-width="4"/>`;
  },
  forest(rand) {
    let trees = "";
    for (let i = 0; i < 9; i += 1) {
      const x = 20 + i * 68 + Math.round(rand() * 18);
      const h = 120 + Math.round(rand() * 90);
      trees += `<path d="M${x} 372 L${x + 26} ${372 - h} L${x + 52} 372 Z" fill="${i % 2 ? "#2f7d4a" : "#3c9360"}"/>`;
    }
    return `<defs><linearGradient id="g-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9be0ff"/><stop offset="1" stop-color="#e8fbe8"/></linearGradient></defs>
    <rect width="600" height="450" fill="url(#g-sky)"/>
    ${trees}
    <path d="M0 370 Q300 340 600 372 V450 H0 Z" fill="#6fc24f"/>`;
  },
  snow(rand) {
    let flakes = "";
    for (let i = 0; i < 46; i += 1) {
      const x = Math.round(rand() * SIZE.w);
      const y = Math.round(rand() * 330);
      flakes += `<circle cx="${x}" cy="${y}" r="${(1.4 + rand() * 2).toFixed(1)}" fill="#ffffff" opacity="${(0.55 + rand() * 0.4).toFixed(2)}"/>`;
    }
    return `<rect width="600" height="450" fill="#bcd8f0"/>
    ${flakes}
    <path d="M0 360 Q150 322 300 356 T600 344 V450 H0 Z" fill="#f2f7ff"/>
    <path d="M0 398 Q160 372 320 400 T600 392 V450 H0 Z" fill="#dcebfa"/>`;
  },
  city(rand) {
    let blocks = "";
    for (let i = 0; i < 12; i += 1) {
      const w = 34 + Math.round(rand() * 26);
      const h = 60 + Math.round(rand() * 110);
      const x = i * 52;
      blocks += `<rect x="${x}" y="${368 - h}" width="${w}" height="${h}" fill="${i % 2 ? "#2b2647" : "#383060"}"/>`;
      for (let wy = 368 - h + 12; wy < 358; wy += 20) {
        for (let wx = x + 8; wx < x + w - 8; wx += 14) {
          if ((wx + wy + i) % 40 < 18) blocks += `<rect x="${wx}" y="${wy}" width="7" height="9" fill="#ffd97a" opacity="0.85"/>`;
        }
      }
    }
    return `<defs><linearGradient id="g-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3d2f66"/><stop offset="1" stop-color="#ff9a6b"/></linearGradient></defs>
    <rect width="600" height="450" fill="url(#g-sky)"/>
    ${blocks}
    <rect x="0" y="366" width="600" height="84" fill="#2a2438"/>`;
  },
  rainbow() {
    return `<rect width="600" height="450" fill="#ffeef7"/>
    <g fill="none" stroke-width="15">
      <path d="M80 450 A220 220 0 0 1 520 450" stroke="#ff7b7b"/>
      <path d="M96 450 A204 204 0 0 1 504 450" stroke="#ffb26b"/>
      <path d="M112 450 A188 188 0 0 1 488 450" stroke="#ffe36b"/>
      <path d="M128 450 A172 172 0 0 1 472 450" stroke="#8fe38f"/>
      <path d="M144 450 A156 156 0 0 1 456 450" stroke="#7fc4ff"/>
      <path d="M160 450 A140 140 0 0 1 440 450" stroke="#c79bff"/>
    </g>
    <g fill="#ffffff" opacity="0.92"><ellipse cx="96" cy="404" rx="66" ry="30"/><ellipse cx="504" cy="404" rx="66" ry="30"/></g>`;
  },
};

/* ---------- Subjects ---------- */

function mater() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M62 28 q42 2 40 32 q-2 22 -24 22" fill="none" stroke="#9aa0a6" stroke-width="11" stroke-linecap="round"/>
    <rect x="-74" y="-18" width="136" height="76" rx="16" fill="#a8643a"/>
    <path d="M-58 22 h64" stroke="#8a4f2b" stroke-width="5" stroke-linecap="round" fill="none"/>
    <path d="M-22 -66 q8 -36 42 -36 h18 q30 0 38 36 l6 50 h-104 z" fill="#b5734a"/>
    <rect x="-8" y="-88" width="60" height="38" rx="12" fill="#dff3ff"/>
    <circle cx="10" cy="-69" r="8" fill="#ffffff"/><circle cx="11" cy="-69" r="4" fill="#111111" stroke="none"/>
    <circle cx="38" cy="-69" r="8" fill="#ffffff"/><circle cx="39" cy="-69" r="4" fill="#111111" stroke="none"/>
    <rect x="-2" y="-48" width="17" height="15" rx="3" fill="#ffffff"/>
    <rect x="16" y="-48" width="17" height="15" rx="3" fill="#ffffff"/>
    <circle cx="-44" cy="60" r="27" fill="#222222"/><circle cx="-44" cy="60" r="11" fill="#aaaaaa"/>
    <circle cx="38" cy="60" r="27" fill="#222222"/><circle cx="38" cy="60" r="11" fill="#aaaaaa"/>
  </g>`;
}

function plushGiraffe() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M44 66 q38 4 30 -32" fill="none" stroke="#e0a91b" stroke-width="9" stroke-linecap="round"/>
    <ellipse cx="0" cy="64" rx="58" ry="34" fill="#f2c230"/>
    <rect x="-17" y="-76" width="36" height="128" rx="15" fill="#f2c230"/>
    <ellipse cx="-2" cy="-88" rx="43" ry="32" fill="#f2c230"/>
    <ellipse cx="26" cy="-104" rx="13" ry="7" fill="#f2c230" transform="rotate(24 26 -104)"/>
    <line x1="-18" y1="-114" x2="-18" y2="-132" stroke-width="5" stroke-linecap="round"/>
    <circle cx="-18" cy="-134" r="6" fill="#8a5a1f"/>
    <line x1="8" y1="-114" x2="8" y2="-132" stroke-width="5" stroke-linecap="round"/>
    <circle cx="8" cy="-134" r="6" fill="#8a5a1f"/>
    <ellipse cx="-44" cy="-78" rx="23" ry="17" fill="#f8df8a"/>
    <circle cx="-52" cy="-84" r="3.2" fill="#5b3a1e" stroke="none"/><circle cx="-41" cy="-84" r="3.2" fill="#5b3a1e" stroke="none"/>
    <path d="M-52 -70 q9 7 18 0" fill="none" stroke-width="2.6"/>
    <path d="M-48 -71 v7 M-42 -69 v7 M-36 -71 v7" stroke-width="1.6"/>
    <circle cx="2" cy="-92" r="7" fill="#2b1c10"/>
    <path d="M-1 -95 l6 6 M5 -95 l-6 6" stroke="#f5e9c9" stroke-width="1.7"/>
    <g stroke="none" fill="#c98a17">
      <circle cx="14" cy="16" r="9"/><circle cx="-14" cy="46" r="10"/><circle cx="24" cy="58" r="8"/><circle cx="2" cy="-28" r="7"/><circle cx="30" cy="34" r="7"/>
    </g>
    <rect x="38" y="40" width="22" height="16" rx="4" fill="#ffffff" transform="rotate(12 49 48)"/>
    <ellipse cx="-32" cy="94" rx="17" ry="9" fill="#e0a91b"/><ellipse cx="32" cy="94" rx="17" ry="9" fill="#e0a91b"/>
  </g>`;
}

function giraffe() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M64 26 q40 6 32 -34" fill="none" stroke="#e0a91b" stroke-width="8" stroke-linecap="round"/>
    <ellipse cx="24" cy="34" rx="56" ry="34" fill="#f2c230"/>
    <rect x="-14" y="-86" width="30" height="118" rx="14" fill="#f2c230"/>
    <ellipse cx="0" cy="-96" rx="36" ry="26" fill="#f2c230"/>
    <ellipse cx="-34" cy="-90" rx="20" ry="14" fill="#f8df8a"/>
    <circle cx="-38" cy="-95" r="3" fill="#5b3a1e" stroke="none"/><circle cx="-28" cy="-95" r="3" fill="#5b3a1e" stroke="none"/>
    <circle cx="-8" cy="-101" r="5.5" fill="#2b1c10"/><circle cx="-6.5" cy="-102.5" r="1.8" fill="#fff" stroke="none"/>
    <ellipse cx="24" cy="-108" rx="10" ry="6" fill="#f2c230" transform="rotate(26 24 -108)"/>
    <line x1="-8" y1="-120" x2="-8" y2="-136" stroke-width="5" stroke-linecap="round"/><circle cx="-8" cy="-138" r="5.5" fill="#8a5a1f"/>
    <line x1="12" y1="-120" x2="12" y2="-136" stroke-width="5" stroke-linecap="round"/><circle cx="12" cy="-138" r="5.5" fill="#8a5a1f"/>
    <path d="M-40 -82 q8 6 16 0" fill="none" stroke-width="2.4"/>
    <g stroke="none" fill="#c98a17">
      <circle cx="4" cy="-52" r="8"/><circle cx="26" cy="14" r="10"/><circle cx="58" cy="28" r="9"/><circle cx="8" cy="52" r="9"/><circle cx="-16" cy="24" r="8"/>
    </g>
    <rect x="-42" y="64" width="14" height="34" rx="6" fill="#f2c230"/>
    <rect x="24" y="64" width="14" height="34" rx="6" fill="#f2c230"/>
    <rect x="42" y="64" width="14" height="34" rx="6" fill="#f2c230"/>
    <rect x="-22" y="64" width="14" height="34" rx="6" fill="#e8b62a"/>
  </g>`;
}

function popcorn() {
  let puffs = "";
  const spots = [[-34, -46], [-10, -58], [16, -50], [38, -40], [-22, -28], [4, -34], [28, -24], [-42, -24], [46, -16], [-6, -14]];
  for (const [x, y] of spots) {
    puffs += `<circle cx="${x}" cy="${y}" r="15" fill="#fff4c9"/><circle cx="${x + 5}" cy="${y + 4}" r="10" fill="#ffe9a6" stroke="none"/>`;
  }
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    ${puffs}
    <path d="M-58 0 L58 0 L44 92 L-44 92 Z" fill="#e84a4a"/>
    <path d="M-40 0 L-26 0 L-30 92 L-42 92 Z" fill="#ffffff"/>
    <path d="M-6 0 L8 0 L6 92 L-6 92 Z" fill="#ffffff"/>
    <path d="M28 0 L42 0 L34 92 L22 92 Z" fill="#ffffff"/>
    <path d="M-58 0 L58 0 L44 92 L-44 92 Z" fill="none"/>
    <text x="0" y="56" text-anchor="middle" font-family="Trebuchet MS, Arial, sans-serif" font-size="21" font-weight="900" fill="#ffffff" stroke="none">POPCORN</text>
    <circle cx="-74" cy="-64" r="7" fill="#fff4c9"/><circle cx="74" cy="-72" r="6" fill="#fff4c9"/><circle cx="56" cy="-100" r="5" fill="#fff4c9"/>
  </g>`;
}

function joeAvatar() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <circle cx="0" cy="0" r="102" fill="#070707" stroke="#070707" stroke-width="2"/>
    <circle cx="0" cy="0" r="74" fill="#b6cc02"/>
    <path d="M-12 26 L-12 40 Q-12 68 -40 68 L-50 68" fill="none" stroke="#f1e5d4" stroke-width="24" stroke-linecap="butt" transform="translate(1.5 1.5)"/>
    <path d="M-14 24 L-14 40 Q-14 64 -40 64 L-50 64" fill="none" stroke="#f1e5d4" stroke-width="24" stroke-linecap="butt"/>
    <rect x="-14" y="-56" width="28" height="80" rx="7" fill="#f1e5d4" stroke="none"/>
    <rect x="-10" y="-62" width="20" height="22" rx="8" fill="#e97583" stroke="none"/>
    <rect x="-19" y="-36" width="38" height="11" rx="3" fill="#111111" stroke="none"/>
    <circle cx="-16" cy="38" r="11" fill="#111111" stroke="none"/>
    <circle cx="17" cy="43" r="13" fill="#111111" stroke="none"/>
  </g>`;
}

function starry() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <g fill="#ffd23f" stroke="#ffffff" stroke-width="2" opacity="0.9">
      <path d="M-104 -92 l5 12 l12 2 l-9 8 l3 12 l-11 -6 l-11 6 l3 -12 l-9 -8 l12 -2 z"/>
      <path d="M98 -104 l4 10 l10 2 l-7 7 l2 10 l-9 -5 l-9 5 l2 -10 l-7 -7 l10 -2 z"/>
    </g>
    <path d="M-42 12 L42 12 L48 96 L-48 96 Z" fill="#ffffff"/>
    <path d="M-8 12 L0 34 L8 12" fill="none" stroke-width="3"/>
    <circle cx="0" cy="52" r="3.4" fill="#2b1c10" stroke="none"/><circle cx="0" cy="72" r="3.4" fill="#2b1c10" stroke="none"/>
    <path d="M40 28 q38 4 40 26" fill="none" stroke-width="14" stroke="#ffffff"/>
    <path d="M40 28 q38 4 40 26" fill="none" stroke-width="8" stroke="#2b1c10" opacity="0.12"/>
    <circle cx="82" cy="62" r="17" fill="#dff3ff"/>
    <path d="M66 66 q8 16 32 0 q-4 14 -16 14 q-12 0 -16 -14z" fill="#5ce06a" stroke="none"/>
    <circle cx="0" cy="-74" r="50" fill="#ffd23f"/>
    <circle cx="-17" cy="-80" r="6.5" fill="#2b1c10" stroke="none"/><circle cx="17" cy="-80" r="6.5" fill="#2b1c10" stroke="none"/>
    <path d="M-15 -60 q15 14 30 0" fill="none" stroke-width="3.4" stroke-linecap="round"/>
    <circle cx="-30" cy="-62" r="6" fill="#ff9a6b" stroke="none" opacity="0.7"/><circle cx="30" cy="-62" r="6" fill="#ff9a6b" stroke="none" opacity="0.7"/>
  </g>`;
}

function gameBox() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <rect x="-102" y="-134" width="204" height="244" rx="12" fill="#1c2a5e" stroke-width="4"/>
    <rect x="-91" y="-123" width="182" height="152" rx="6" fill="#b6cc02"/>
    <g transform="translate(0 -44) scale(0.5)">${mater()}</g>
    <text x="0" y="58" text-anchor="middle" font-family="Trebuchet MS, Arial, sans-serif" font-size="23" font-weight="900" fill="#ffd23f" stroke="none">TOW MATER</text>
    <text x="0" y="82" text-anchor="middle" font-family="Trebuchet MS, Arial, sans-serif" font-size="20" font-weight="900" fill="#ffffff" stroke="none">THE GAME</text>
    <text x="0" y="100" text-anchor="middle" font-family="Trebuchet MS, Arial, sans-serif" font-size="11" font-weight="700" fill="#cfe3ff" stroke="none">2005 · GameCube · Xbox 360 · PS2</text>
  </g>`;
}

function cat() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M44 66 q48 0 40 -44" fill="none" stroke="#e89a3c" stroke-width="12" stroke-linecap="round"/>
    <ellipse cx="0" cy="52" rx="46" ry="44" fill="#f2a64a"/>
    <path d="M-30 40 q30 16 60 0" fill="none" stroke="#d98a2e" stroke-width="5"/>
    <path d="M-48 -82 L-44 -122 L-14 -100 Z" fill="#f2a64a"/>
    <path d="M48 -82 L44 -122 L14 -100 Z" fill="#f2a64a"/>
    <path d="M-40 -86 L-38 -108 L-22 -96 Z" fill="#ffb3c1" stroke="none"/>
    <path d="M40 -86 L38 -108 L22 -96 Z" fill="#ffb3c1" stroke="none"/>
    <circle cx="0" cy="-56" r="48" fill="#f6b25e"/>
    <ellipse cx="-18" cy="-62" rx="7" ry="9" fill="#2b1c10" stroke="none"/><ellipse cx="18" cy="-62" rx="7" ry="9" fill="#2b1c10" stroke="none"/>
    <circle cx="-16" cy="-65" r="2.4" fill="#fff" stroke="none"/><circle cx="20" cy="-65" r="2.4" fill="#fff" stroke="none"/>
    <path d="M-6 -46 L6 -46 L0 -38 Z" fill="#ff8fa3" stroke-width="2"/>
    <path d="M-12 -28 q12 10 24 0" fill="none" stroke-width="3" stroke-linecap="round"/>
    <path d="M-14 -44 l-34 -6 M-14 -38 l-34 6 M14 -44 l34 -6 M14 -38 l34 6" fill="none" stroke-width="2.4"/>
  </g>`;
}

function dog() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M52 46 q44 2 44 -34" fill="none" stroke="#b47a46" stroke-width="13" stroke-linecap="round"/>
    <ellipse cx="8" cy="48" rx="52" ry="42" fill="#c98d55"/>
    <rect x="-42" y="72" width="18" height="24" rx="9" fill="#c98d55"/><rect x="20" y="72" width="18" height="24" rx="9" fill="#c98d55"/>
    <circle cx="-40" cy="-44" r="44" fill="#d59b63"/>
    <ellipse cx="-76" cy="-36" rx="18" ry="34" fill="#8a5a30" transform="rotate(18 -76 -36)"/>
    <ellipse cx="-2" cy="-62" rx="18" ry="26" fill="#8a5a30" transform="rotate(-14 -2 -62)"/>
    <ellipse cx="-62" cy="-34" rx="28" ry="22" fill="#f1d3a8"/>
    <ellipse cx="-80" cy="-42" rx="10" ry="8" fill="#2b1c10" stroke="none"/>
    <circle cx="-48" cy="-60" r="6.5" fill="#2b1c10" stroke="none"/><circle cx="-46" cy="-62.5" r="2.2" fill="#fff" stroke="none"/>
    <path d="M-70 -22 q-8 18 6 24 q8 4 10 -10" fill="#ff8fa3" stroke-width="2.5"/>
  </g>`;
}

function robot() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <line x1="0" y1="-96" x2="0" y2="-126" stroke-width="5"/><circle cx="0" cy="-132" r="9" fill="#ff6b6b"/>
    <rect x="-54" y="-98" width="108" height="70" rx="16" fill="#cfd8e3"/>
    <circle cx="-22" cy="-64" r="13" fill="#101820"/><circle cx="-22" cy="-64" r="6" fill="#5ce0ff" stroke="none"/>
    <circle cx="22" cy="-64" r="13" fill="#101820"/><circle cx="22" cy="-64" r="6" fill="#5ce0ff" stroke="none"/>
    <rect x="-26" y="-42" width="52" height="8" rx="4" fill="#2b1c10" stroke="none"/>
    <rect x="-46" y="-22" width="92" height="82" rx="14" fill="#aeb9c6"/>
    <circle cx="-18" cy="4" r="7" fill="#ff6b6b"/><circle cx="0" cy="4" r="7" fill="#ffd23f"/><circle cx="18" cy="4" r="7" fill="#5ce06a"/>
    <rect x="-28" y="24" width="56" height="20" rx="5" fill="#7f8b99"/>
    <rect x="-74" y="-14" width="24" height="52" rx="10" fill="#aeb9c6" transform="rotate(-16 -62 12)"/>
    <rect x="50" y="-14" width="24" height="52" rx="10" fill="#aeb9c6" transform="rotate(16 62 12)"/>
    <rect x="-42" y="58" width="30" height="34" rx="8" fill="#7f8b99"/><rect x="12" y="58" width="30" height="34" rx="8" fill="#7f8b99"/>
  </g>`;
}

function alien() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <line x1="-24" y1="-96" x2="-38" y2="-126" stroke-width="5"/><circle cx="-40" cy="-132" r="8" fill="#9be36b"/>
    <line x1="24" y1="-96" x2="38" y2="-126" stroke-width="5"/><circle cx="40" cy="-132" r="8" fill="#9be36b"/>
    <ellipse cx="0" cy="54" rx="34" ry="40" fill="#8fdb62"/>
    <path d="M-28 40 q-26 8 -22 34" fill="none" stroke="#8fdb62" stroke-width="12"/><path d="M28 40 q26 8 22 34" fill="none" stroke="#8fdb62" stroke-width="12"/>
    <ellipse cx="0" cy="-44" rx="52" ry="56" fill="#9be36b"/>
    <ellipse cx="-22" cy="-46" rx="14" ry="20" fill="#111111" transform="rotate(-16 -22 -46)" stroke="none"/>
    <ellipse cx="22" cy="-46" rx="14" ry="20" fill="#111111" transform="rotate(16 22 -46)" stroke="none"/>
    <circle cx="-24" cy="-54" r="4" fill="#fff" stroke="none"/><circle cx="20" cy="-54" r="4" fill="#fff" stroke="none"/>
    <path d="M-16 -8 q16 12 32 0" fill="none" stroke-width="3" stroke-linecap="round"/>
  </g>`;
}

function rocket() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M-18 70 q18 44 18 62 q0 -18 18 -62 z" fill="#ff9a2b" stroke="#c75c00"/>
    <path d="M-10 70 q10 26 10 40 q0 -14 10 -40 z" fill="#ffe066" stroke="none"/>
    <path d="M-30 44 L-64 84 L-30 76 Z" fill="#e84a4a"/>
    <path d="M30 44 L64 84 L30 76 Z" fill="#e84a4a"/>
    <path d="M0 -122 Q34 -86 34 6 L34 76 L-34 76 L-34 6 Q-34 -86 0 -122 Z" fill="#f4f6fb"/>
    <path d="M0 -122 Q18 -104 26 -82 Q0 -70 -26 -82 Q-18 -104 0 -122 Z" fill="#e84a4a"/>
    <circle cx="0" cy="-22" r="21" fill="#7fc4ff"/><circle cx="0" cy="-22" r="12" fill="#d8f3ff" stroke="none"/>
    <circle cx="-6" cy="-28" r="5" fill="#ffffff" stroke="none" opacity="0.8"/>
  </g>`;
}

function planet() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M-100 6 A74 74 0 0 1 100 6" fill="none" stroke="#ffd23f" stroke-width="14" transform="rotate(-18 0 -10)"/>
    <circle cx="0" cy="-10" r="76" fill="#ff9a6b"/>
    <ellipse cx="-28" cy="-34" rx="20" ry="12" fill="#ffbe8f" stroke="none" opacity="0.85"/>
    <ellipse cx="26" cy="14" rx="24" ry="14" fill="#ffbe8f" stroke="none" opacity="0.85"/>
    <circle cx="-24" cy="8" r="10" fill="#e07a4a" stroke="none"/>
    <path d="M0 6 A74 74 0 0 0 100 6" fill="none" stroke="#ffd23f" stroke-width="14" transform="rotate(-18 0 -10)"/>
    <path d="M-56 34 A74 74 0 0 0 84 12" fill="none" stroke="#2b1c10" stroke-width="3" opacity="0.35" transform="rotate(-18 0 -10)"/>
  </g>`;
}

function dino() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M58 16 q62 -4 54 -58" fill="none" stroke="#5fbf4f" stroke-width="20" stroke-linecap="round"/>
    <path d="M-46 -22 L-36 -44 L-22 -24 Z M-18 -30 L-8 -54 L6 -32 Z M12 -26 L24 -50 L36 -24 Z" fill="#ffbe3b" transform="translate(-6 -14)"/>
    <ellipse cx="6" cy="30" rx="66" ry="46" fill="#5fbf4f"/>
    <rect x="-44" y="56" width="24" height="40" rx="10" fill="#4aa63c"/><rect x="24" y="56" width="24" height="40" rx="10" fill="#4aa63c"/>
    <path d="M-44 12 q-30 -18 -34 -62 l26 6 q8 34 30 46 z" fill="#5fbf4f"/>
    <ellipse cx="-74" cy="-54" rx="30" ry="24" fill="#6fcf5b"/>
    <circle cx="-84" cy="-60" r="6" fill="#2b1c10" stroke="none"/><circle cx="-82" cy="-62" r="2" fill="#fff" stroke="none"/>
    <path d="M-98 -44 q12 8 24 0" fill="none" stroke-width="3" stroke-linecap="round"/>
    <ellipse cx="30" cy="10" rx="22" ry="14" fill="#4aa63c" stroke="none" opacity="0.7"/>
  </g>`;
}

function dragon() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M-36 -8 L-108 -52 L-86 4 L-112 28 L-40 36 Z" fill="#ff8a3c"/>
    <path d="M56 -4 q54 2 46 -44" fill="none" stroke="#e8553c" stroke-width="16" stroke-linecap="round"/>
    <ellipse cx="4" cy="38" rx="56" ry="42" fill="#e8553c"/>
    <path d="M-16 6 Q-32 -54 -4 -80 Q24 -56 12 6 Z" fill="#e8553c"/>
    <ellipse cx="2" cy="-76" rx="34" ry="26" fill="#f06a4a"/>
    <path d="M-18 -96 L-24 -122 L-6 -100 Z" fill="#ffd23f"/><path d="M18 -98 L30 -122 L30 -96 Z" fill="#ffd23f"/>
    <circle cx="14" cy="-80" r="6" fill="#2b1c10" stroke="none"/><circle cx="16" cy="-82" r="2" fill="#fff" stroke="none"/>
    <path d="M-28 -68 q14 10 26 2" fill="none" stroke-width="3" stroke-linecap="round"/>
    <path d="M-30 -70 q-6 10 2 16" fill="none" stroke="#ffd23f" stroke-width="4" stroke-linecap="round"/>
    <rect x="-34" y="64" width="22" height="32" rx="9" fill="#c4452e"/><rect x="20" y="64" width="22" height="32" rx="9" fill="#c4452e"/>
    <circle cx="-40" cy="34" r="10" fill="#f6c445" stroke="none" opacity="0.8"/>
  </g>`;
}

function penguin() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <ellipse cx="0" cy="4" rx="58" ry="90" fill="#23262e"/>
    <ellipse cx="0" cy="22" rx="36" ry="62" fill="#f4f6fb" stroke="none"/>
    <ellipse cx="-52" cy="6" rx="16" ry="42" fill="#23262e" transform="rotate(18 -52 6)"/>
    <ellipse cx="52" cy="6" rx="16" ry="42" fill="#23262e" transform="rotate(-18 52 6)"/>
    <circle cx="-20" cy="-48" r="10" fill="#ffffff"/><circle cx="20" cy="-48" r="10" fill="#ffffff"/>
    <circle cx="-20" cy="-47" r="5" fill="#23262e" stroke="none"/><circle cx="20" cy="-47" r="5" fill="#23262e" stroke="none"/>
    <path d="M-12 -32 L12 -32 L0 -16 Z" fill="#ff9a2b"/>
    <ellipse cx="-26" cy="94" rx="20" ry="10" fill="#ff9a2b"/><ellipse cx="26" cy="94" rx="20" ry="10" fill="#ff9a2b"/>
    <path d="M-14 -22 q14 -22 28 0" fill="none" stroke="#f6c445" stroke-width="6" transform="translate(0 -8)" opacity="0.9"/>
  </g>`;
}

function raceCar() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M66 -8 L96 -8 L96 -36 L76 -36 Z" fill="#c7362b"/>
    <path d="M-92 28 Q-86 -10 -52 -14 L-22 -44 L42 -44 L70 -12 L92 4 L92 34 L-88 34 Z" fill="#e8402f"/>
    <path d="M-20 -40 L8 -40 L24 -16 L-32 -16 Z" fill="#dff3ff"/>
    <circle cx="-12" cy="-28" r="6" fill="#ffffff" stroke="none"/><circle cx="-11" cy="-28" r="3" fill="#111" stroke="none"/>
    <circle cx="10" cy="-28" r="6" fill="#ffffff" stroke="none"/><circle cx="11" cy="-28" r="3" fill="#111" stroke="none"/>
    <path d="M-88 -4 h46 v18 h-46 z" fill="#ffd23f"/>
    <circle cx="34" cy="-2" r="16" fill="#ffffff"/><text x="34" y="5" text-anchor="middle" font-family="Trebuchet MS, Arial, sans-serif" font-size="18" font-weight="900" fill="#e8402f" stroke="none">95</text>
    <circle cx="-52" cy="42" r="26" fill="#222222"/><circle cx="-52" cy="42" r="11" fill="#aaaaaa"/>
    <circle cx="46" cy="42" r="26" fill="#222222"/><circle cx="46" cy="42" r="11" fill="#aaaaaa"/>
  </g>`;
}

function flower() {
  let petals = "";
  for (let i = 0; i < 8; i += 1) {
    const a = (i * Math.PI) / 4;
    petals += `<ellipse cx="${(Math.cos(a) * 36).toFixed(1)}" cy="${(-92 + Math.sin(a) * 36).toFixed(1)}" rx="20" ry="14" fill="#ff8fb3" transform="rotate(${(i * 45).toFixed(0)} ${(Math.cos(a) * 36).toFixed(1)} ${(-92 + Math.sin(a) * 36).toFixed(1)})"/>`;
  }
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M0 -70 L0 88" fill="none" stroke="#3c9d4f" stroke-width="10"/>
    <path d="M0 36 q-34 -14 -44 8 q22 16 44 0 z" fill="#5fbf4f"/>
    <path d="M0 54 q34 -14 44 8 q-22 16 -44 0 z" fill="#5fbf4f"/>
    ${petals}
    <circle cx="0" cy="-92" r="24" fill="#ffd23f"/>
    <circle cx="-7" cy="-96" r="3.4" fill="#2b1c10" stroke="none"/><circle cx="7" cy="-96" r="3.4" fill="#2b1c10" stroke="none"/>
    <path d="M-8 -84 q8 8 16 0" fill="none" stroke-width="2.6" stroke-linecap="round"/>
  </g>`;
}

function tree() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <rect x="-16" y="10" width="32" height="82" rx="8" fill="#8a5a30"/>
    <path d="M-58 -22 Q-96 -30 -78 -66 Q-92 -104 -50 -104 Q-36 -132 0 -118 Q36 -132 50 -104 Q92 -104 78 -66 Q96 -30 58 -22 Q30 -2 0 -8 Q-30 -2 -58 -22 Z" fill="#4fb04a"/>
    <circle cx="-34" cy="-78" r="12" fill="#6fcb5f" stroke="none" opacity="0.8"/>
    <circle cx="34" cy="-56" r="10" fill="#6fcb5f" stroke="none" opacity="0.8"/>
    <circle cx="4" cy="-30" r="9" fill="#3c9d4f" stroke="none" opacity="0.8"/>
  </g>`;
}

function house() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <rect x="-76" y="-10" width="152" height="98" rx="4" fill="#ffe3b0"/>
    <path d="M-96 -10 L0 -96 L96 -10 Z" fill="#d9534f"/>
    <rect x="42" y="-84" width="20" height="40" rx="3" fill="#a85a3a"/>
    <rect x="-16" y="26" width="34" height="62" rx="4" fill="#a85a3a"/><circle cx="12" cy="58" r="4" fill="#ffd23f" stroke="none"/>
    <rect x="-64" y="8" width="34" height="30" rx="4" fill="#9bdcff"/><path d="M-47 8 V38 M-64 23 H-30" stroke-width="2.4" fill="none"/>
    <rect x="34" y="8" width="34" height="30" rx="4" fill="#9bdcff"/><path d="M51 8 V38 M34 23 H68" stroke-width="2.4" fill="none"/>
    <path d="M-90 96 Q0 78 90 96" fill="none" stroke="#8ed86a" stroke-width="10" stroke-linecap="round"/>
  </g>`;
}

function sun() {
  let rays = "";
  for (let i = 0; i < 12; i += 1) {
    const a = (i * Math.PI) / 6;
    const x1 = (Math.cos(a) * 70).toFixed(1), y1 = (Math.sin(a) * 70 - 20).toFixed(1);
    const x2 = (Math.cos(a) * 100).toFixed(1), y2 = (Math.sin(a) * 100 - 20).toFixed(1);
    rays += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#ffb300" stroke-width="9" stroke-linecap="round"/>`;
  }
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    ${rays}
    <circle cx="0" cy="-20" r="64" fill="#ffd23f"/>
    <circle cx="-22" cy="-32" r="6" fill="#2b1c10" stroke="none"/><circle cx="22" cy="-32" r="6" fill="#2b1c10" stroke="none"/>
    <path d="M-22 -8 q22 20 44 0" fill="none" stroke-width="4" stroke-linecap="round"/>
    <circle cx="-38" cy="-10" r="8" fill="#ff9a6b" stroke="none" opacity="0.7"/><circle cx="38" cy="-10" r="8" fill="#ff9a6b" stroke="none" opacity="0.7"/>
  </g>`;
}

function moon() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M18 -102 A82 82 0 1 0 70 22 A66 66 0 1 1 18 -102 Z" fill="#ffeeb0"/>
    <circle cx="-26" cy="-24" r="9" fill="#f6dc8a" stroke="none"/><circle cx="4" cy="14" r="6" fill="#f6dc8a" stroke="none"/>
    <path d="M-24 -44 q8 -8 16 0" fill="none" stroke-width="3" stroke-linecap="round"/>
    <circle cx="-22" cy="-28" r="4.6" fill="#2b1c10" stroke="none"/>
  </g>`;
}

function heart() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M0 78 C-72 30 -92 -18 -62 -50 C-40 -74 -10 -64 0 -38 C10 -64 40 -74 62 -50 C92 -18 72 30 0 78 Z" fill="#ff5a7a"/>
    <path d="M-44 -34 q6 -18 26 -20" fill="none" stroke="#ffc2cf" stroke-width="8" stroke-linecap="round"/>
  </g>`;
}

function smiley() {
  return `<g stroke="#2b1c10" stroke-width="4" stroke-linejoin="round">
    <circle cx="0" cy="-8" r="86" fill="#ffd23f"/>
    <circle cx="-28" cy="-28" r="9" fill="#2b1c10" stroke="none"/><circle cx="28" cy="-28" r="9" fill="#2b1c10" stroke="none"/>
    <path d="M-40 8 q40 40 80 0" fill="none" stroke-width="6" stroke-linecap="round"/>
  </g>`;
}

function krys() {
  // Krys is the user's own SVG (public/krys.svg), placed in a rounded frame.
  return `<g stroke="none">
    <ellipse cx="0" cy="104" rx="84" ry="8" fill="rgba(0,0,0,0.22)"/>
    <rect x="-96" y="-115" width="192" height="218" rx="12" fill="#2b1c10"/>
    <image href="krys.svg" x="-90" y="-109" width="180" height="206" preserveAspectRatio="xMidYMid meet"/>
  </g>`;
}

function blob(rand, prompt) {
  const colors = ["#f0a6ca", "#9ad0f5", "#b5e48c", "#ffd166", "#c8b6ff"];
  const fill = colors[Math.floor(rand() * colors.length)];
  const lines = wrapText(prompt || "something silly", 16);
  let text = "";
  lines.forEach((line, i) => {
    text += `<text x="0" y="${-104 + i * 19}" text-anchor="middle" font-family="Trebuchet MS, Arial, sans-serif" font-size="15" font-weight="800" fill="#2b1c10" stroke="none">${esc(line)}</text>`;
  });
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <line x1="0" y1="-58" x2="0" y2="-34" stroke-width="6"/>
    <rect x="-96" y="-124" width="192" height="${Math.max(48, lines.length * 19 + 22)}" rx="12" fill="#fff8e7"/>
    ${text}
    <ellipse cx="0" cy="42" rx="68" ry="58" fill="${fill}"/>
    <path d="M-58 22 q-30 6 -26 -28" fill="none" stroke="${fill}" stroke-width="14" stroke-linecap="round"/>
    <path d="M58 22 q30 6 26 -28" fill="none" stroke="${fill}" stroke-width="14" stroke-linecap="round"/>
    <circle cx="-22" cy="26" r="13" fill="#ffffff"/><circle cx="-20" cy="28" r="6" fill="#2b1c10" stroke="none"/>
    <circle cx="22" cy="26" r="13" fill="#ffffff"/><circle cx="24" cy="29" r="6" fill="#2b1c10" stroke="none"/>
    <path d="M-16 56 q16 16 32 0" fill="none" stroke-width="4" stroke-linecap="round"/>
  </g>`;
}

const SUBJECTS = {
  gamebox: { label: "a Tow Mater The Game box", draw: gameBox },
  mater: { label: "Tow Mater", draw: mater },
  krys: { label: "Krys", draw: krys },
  plush: { label: "a giraffe plushie", draw: plushGiraffe },
  giraffe: { label: "a giraffe", draw: giraffe },
  popcorn: { label: "popcorn", draw: popcorn },
  joe: { label: "Joe", draw: joeAvatar },
  starry: { label: "Starry", draw: starry },
  lightning: { label: "a red race car", draw: raceCar },
  cat: { label: "a cat", draw: cat },
  dog: { label: "a dog", draw: dog },
  robot: { label: "a robot", draw: robot },
  alien: { label: "an alien", draw: alien },
  rocket: { label: "a rocket", draw: rocket },
  planet: { label: "a planet", draw: planet },
  dino: { label: "a dinosaur", draw: dino },
  dragon: { label: "a dragon", draw: dragon },
  penguin: { label: "a penguin", draw: penguin },
  flower: { label: "a flower", draw: flower },
  tree: { label: "a tree", draw: tree },
  house: { label: "a house", draw: house },
  sun: { label: "the sun", draw: sun },
  moon: { label: "the moon", draw: moon },
  heart: { label: "a heart", draw: heart },
  smiley: { label: "a smiley face", draw: smiley },
};

const SUBJECT_PATTERNS = [
  ["gamebox", /tow\s*mater\s*(the\s*)?game|game\s*box|box\s*art/],
  ["mater", /\b(tow\s*mater|mater|tow\s*truck|towtruck)\b/],
  ["krys", /\b(krys|roger)\b/],
  ["plush", /\b(plush|plushie|plushy)\b/],
  ["giraffe", /\bgiraffe\b/],
  ["popcorn", /\bpopcorn\b/],
  ["joe", /\b(joe|yourself|your\s+self|your\s+avatar|the\s+icon)\b/],
  ["starry", /\bstarry\b/],
  ["lightning", /\b(lightning\s+mcqueen|mcqueen|race\s*car)\b/],
  ["cat", /\b(cat|kitty|kitten)\b/],
  ["dog", /\b(dog|puppy|doge)\b/],
  ["robot", /\b(robot|android)\b/],
  ["alien", /\b(alien|ufo)\b/],
  ["rocket", /\b(rocket|spaceship|space\s*ship)\b/],
  ["planet", /\b(planet|saturn|jupiter|mars)\b/],
  ["dino", /\b(dino|dinosaur|t-?rex)\b/],
  ["dragon", /\bdragon\b/],
  ["penguin", /\bpenguin\b/],
  ["flower", /\b(flower|rose|tulip)\b/],
  ["tree", /\btree\b/],
  ["house", /\b(house|home)\b/],
  ["sun", /\b(sun|sunshine)\b/],
  ["moon", /\bmoon\b/],
  ["heart", /\b(heart|love)\b/],
  ["smiley", /\b(smiley|smile|happy\s+face)\b/],
];

function pickSubjectKeys(text) {
  const keys = [];
  for (const [key, pattern] of SUBJECT_PATTERNS) {
    if (!pattern.test(text)) continue;
    if (key === "plush" && keys.includes("plush")) continue;
    if (key === "giraffe" && keys.includes("plush")) continue;
    if (key === "mater" && keys.includes("gamebox")) continue;
    if (key === "lightning" && keys.includes("lightning")) continue;
    if (!keys.includes(key)) keys.push(key);
  }
  return keys.slice(0, 2);
}

function pickBackground(text) {
  if (/\b(space|galaxy|cosmic|universe|starfield|outer space)\b/.test(text)) return "space";
  if (/\b(beach|ocean|sea|island|tropical)\b/.test(text)) return "beach";
  if (/\b(desert|dune|dunes|cactus)\b/.test(text)) return "desert";
  if (/\b(forest|woods|jungle)\b/.test(text)) return "forest";
  if (/\b(snow|winter|frozen|christmas)\b/.test(text)) return "snow";
  if (/\b(city|town|street)\b/.test(text)) return "city";
  if (/\brainbow\b/.test(text)) return "rainbow";
  if (/\b(night|dark|midnight)\b/.test(text)) return "night";
  if (/\b(rocket|alien|planet|ufo|moon|stars?)\b/.test(text)) return "space";
  return "meadow";
}

function drop(x, y, s) {
  return `<path d="M${x} ${y} q${8 * s} ${12 * s} 0 ${19 * s} q${-8 * s} ${-7 * s} 0 ${-19 * s}z" fill="#ffd23f" stroke="#c79a00" stroke-width="2"/>`;
}

/**
 * Turn a prompt into a picture.
 * Returns { svg, title, known, prompt }.
 */
export function drawPicture(rawPrompt) {
  const prompt = String(rawPrompt || "").replace(/\s+/g, " ").trim().slice(0, 80) || "something silly";
  const low = prompt.toLowerCase();
  const rand = mulberry32(hash(low));
  const keys = pickSubjectKeys(low);
  const known = keys.length > 0;
  const bgName = pickBackground(low);
  const bg = (BACKGROUNDS[bgName] || BACKGROUNDS.meadow)(rand);

  const items = keys.length
    ? keys.map((key) => ({
        key,
        label: SUBJECTS[key].label,
        draw: SUBJECTS[key].draw,
      }))
    : [{ key: "blob", label: "a silly doodle", draw: (r) => blob(r, prompt) }];

  let scene = "";
  const placed = [];
  if (items.length === 1) {
    const s = items[0].key === "gamebox" ? 1 : 1.02;
    const x = 300;
    const y = items[0].key === "gamebox" ? 262 : 282;
    scene += `<g transform="translate(${x} ${y}) scale(${s})">${items[0].draw(rand)}</g>`;
    placed.push({ x, y, s });
  } else {
    const spots = [
      { x: 186, y: 286, s: 0.84 },
      { x: 414, y: 286, s: 0.84 },
    ];
    items.forEach((item, i) => {
      const p = spots[i];
      const s = item.key === "gamebox" ? 0.74 : p.s;
      scene += `<g transform="translate(${p.x} ${p.y}) scale(${s})">${item.draw(rand)}</g>`;
      placed.push({ x: p.x, y: p.y, s });
    });
  }

  // Little extras from the lore.
  if (keys.includes("mater") && /\b(god|materism|holy|worship)\b/.test(low)) {
    const p = placed[keys.indexOf("mater")] || placed[0];
    scene += `<ellipse cx="${p.x}" cy="${(p.y - 118 * p.s).toFixed(0)}" rx="${(34 * p.s).toFixed(0)}" ry="${(9 * p.s).toFixed(0)}" fill="none" stroke="#ffd23f" stroke-width="${(6 * p.s).toFixed(1)}" opacity="0.95"/>`;
  }
  if (/\b(pee|peed|piss|pissed|peeing|pissing)\b/.test(low)) {
    if (placed.length > 1) {
      const a = placed[0];
      const b = placed[1];
      const x1 = a.x + 60 * a.s;
      const x2 = b.x - 60 * b.s;
      for (let i = 0; i < 6; i += 1) {
        const t = 0.12 + i * 0.14;
        const x = Math.round(x1 + (x2 - x1) * t);
        const y = Math.round(300 + Math.sin(t * Math.PI) * -40 + i * 6);
        scene += drop(x, y, 0.9);
      }
      scene += `<ellipse cx="${Math.round((x1 + x2) / 2)}" cy="372" rx="46" ry="9" fill="#ffd23f" opacity="0.85" stroke="#c79a00" stroke-width="2"/>`;
    } else {
      const p = placed[0];
      for (let i = 0; i < 5; i += 1) {
        scene += drop(Math.round(p.x + 62 + i * 10), 270 + i * 24, 0.85);
      }
      scene += `<ellipse cx="${Math.round(p.x + 86)}" cy="388" rx="38" ry="8" fill="#ffd23f" opacity="0.85" stroke="#c79a00" stroke-width="2"/>`;
    }
  }

  const labels = items.map((item) => item.label);
  const title = labels.length === 1 ? labels[0] : `${labels[0]} and ${labels[1]}`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 450" role="img" aria-label="${esc(`Joe's drawing of ${prompt}`)}">
  ${bg}
  ${scene}
  <text x="586" y="436" text-anchor="end" font-family="Trebuchet MS, Arial, sans-serif" font-size="13" font-weight="700" fill="rgba(255,255,255,0.85)">Joe</text>
</svg>`;

  return { svg, title, known, prompt, keys };
}

/**
 * Detect an "image request" and pull out what to draw.
 * Returns null when the message is normal chat.
 */
export function parseDrawRequest(input) {
  let text = String(input || "").trim();
  if (!text) return null;
  const low = text.toLowerCase();

  const hasMedia = /\b(picture|image|img|pic|drawing|art|painting|photo|poster)\b/.test(low);
  const verbMatch = low.match(
    /^(?:please\s+|pls\s+|hey\s+joe[\s,!]*|joe[\s,!]+|ok(?:ay)?[\s,]+)?(?:can\s+you\s+|could\s+you\s+|will\s+you\s+|would\s+you\s+|pls\s+|please\s+)?(draw|paint|sketch|make|create|generate|show|give|send|produce)\b/,
  );
  const wantsMedia = /\b(want|wanna|need|like|see|show)\b.*\b(picture|image|drawing|pic|art)\b/.test(low);
  const ofPattern = /\b(?:picture|image|img|pic|drawing|painting|art|photo|poster)\s+of\s+(.+)$/;
  const ofMatch = low.match(ofPattern);

  if (!verbMatch && !(wantsMedia && hasMedia) && !ofMatch) return null;

  const verb = verbMatch ? verbMatch[1] : "";
  const canDrawAlone = verb === "draw" || verb === "paint" || verb === "sketch";
  if (!canDrawAlone && !hasMedia && !ofMatch) return null;

  let prompt = "";
  if (ofMatch) {
    prompt = ofMatch[1];
  } else if (verbMatch) {
    prompt = low.slice(verbMatch[0].length);
    prompt = prompt.replace(/^\s*(?:me|us)\b[\s,]*/, "");
    prompt = prompt.replace(/^\s*(?:a|an|the)\s+(?:picture|image|drawing|painting|art|photo|poster)\b[\s,]*(?:of\b)?/, "");
    prompt = prompt.replace(/^\s*(?:a|an|the)\s+/, "");
  } else if (wantsMedia) {
    const m = low.match(/\b(?:want|wanna|need|like|see)\b\s*(?:to see\s*)?(?:a\s+|an\s+|the\s+)?(?:picture|image|drawing|pic|art)\s*(?:of\s+)?(.*)$/);
    prompt = m ? m[1] : "";
  }

  prompt = prompt
    .replace(/\b(?:please|pls|thanks|thank you|for me|right now|now)\b/g, " ")
    .replace(/^[\s,.:;!?-]+|[\s,.:;!?-]+$/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);

  if (!prompt) prompt = "something silly";
  return { prompt };
}
