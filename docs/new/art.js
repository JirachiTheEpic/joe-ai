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

function lion() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M54 44 q42 8 34 -34" fill="none" stroke="#e0a83c" stroke-width="10" stroke-linecap="round"/>
    <circle cx="88" cy="8" r="10" fill="#8a4a12"/>
    <ellipse cx="0" cy="52" rx="56" ry="44" fill="#e8b04c"/>
    <circle cx="0" cy="-42" r="64" fill="#a85a1c"/>
    <circle cx="0" cy="-42" r="42" fill="#f2c14e"/>
    <circle cx="-16" cy="-52" r="5.5" fill="#2b1c10" stroke="none"/><circle cx="16" cy="-52" r="5.5" fill="#2b1c10" stroke="none"/>
    <path d="M-8 -36 L8 -36 L0 -26 Z" fill="#8a4a12" stroke-width="2"/>
    <path d="M0 -26 v6 M0 -20 q-8 8 -15 0 M0 -20 q8 8 15 0" fill="none" stroke-width="2.6" stroke-linecap="round"/>
    <ellipse cx="-28" cy="92" rx="18" ry="10" fill="#f2c14e"/><ellipse cx="28" cy="92" rx="18" ry="10" fill="#f2c14e"/>
  </g>`;
}

function tiger() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M56 50 q46 6 36 -40" fill="none" stroke="#f08a24" stroke-width="12" stroke-linecap="round"/>
    <ellipse cx="0" cy="54" rx="54" ry="44" fill="#f08a24"/>
    <g fill="none" stroke="#2b1c10" stroke-width="6" stroke-linecap="round">
      <path d="M-36 34 q10 10 0 22"/><path d="M-14 30 q10 12 0 24"/><path d="M8 30 q10 12 0 24"/><path d="M30 34 q10 10 0 20"/>
    </g>
    <circle cx="-40" cy="-88" r="16" fill="#f08a24"/><circle cx="40" cy="-88" r="16" fill="#f08a24"/>
    <circle cx="-40" cy="-88" r="8" fill="#ffd9c2" stroke="none"/><circle cx="40" cy="-88" r="8" fill="#ffd9c2" stroke="none"/>
    <circle cx="0" cy="-52" r="46" fill="#f08a24"/>
    <g fill="none" stroke="#2b1c10" stroke-width="6" stroke-linecap="round">
      <path d="M-22 -86 v14"/><path d="M0 -92 v18"/><path d="M22 -86 v14"/><path d="M-46 -58 h12"/><path d="M34 -58 h12"/>
    </g>
    <ellipse cx="0" cy="-36" rx="25" ry="17" fill="#fff3e0"/>
    <circle cx="-20" cy="-60" r="5.5" fill="#2b1c10" stroke="none"/><circle cx="20" cy="-60" r="5.5" fill="#2b1c10" stroke="none"/>
    <path d="M-8 -44 L8 -44 L0 -34 Z" fill="#e86a6a" stroke-width="2"/>
    <path d="M0 -34 v5 M0 -29 q-9 8 -16 0 M0 -29 q9 8 16 0" fill="none" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M-25 -38 l-22 -4 M-25 -32 l-22 4 M25 -38 l22 -4 M25 -32 l22 4" fill="none" stroke-width="2"/>
    <ellipse cx="-28" cy="92" rx="18" ry="10" fill="#fff3e0"/><ellipse cx="28" cy="92" rx="18" ry="10" fill="#fff3e0"/>
  </g>`;
}

function elephant() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M48 40 q26 2 24 -24" fill="none" stroke="#9aa3b2" stroke-width="8" stroke-linecap="round"/>
    <ellipse cx="0" cy="48" rx="62" ry="48" fill="#9aa3b2"/>
    <rect x="-36" y="70" width="26" height="28" rx="10" fill="#8a92a1"/><rect x="10" y="70" width="26" height="28" rx="10" fill="#8a92a1"/>
    <ellipse cx="-58" cy="-66" rx="34" ry="42" fill="#8a92a1"/><ellipse cx="58" cy="-66" rx="34" ry="42" fill="#8a92a1"/>
    <circle cx="0" cy="-60" r="46" fill="#9aa3b2"/>
    <circle cx="-18" cy="-70" r="5.5" fill="#2b1c10" stroke="none"/><circle cx="18" cy="-70" r="5.5" fill="#2b1c10" stroke="none"/>
    <circle cx="-16.5" cy="-72" r="2" fill="#fff" stroke="none"/><circle cx="19.5" cy="-72" r="2" fill="#fff" stroke="none"/>
    <path d="M0 -20 q-2 44 18 62 q14 14 26 0" fill="none" stroke="#2b1c10" stroke-width="32" stroke-linecap="round"/>
    <path d="M0 -20 q-2 44 18 62 q14 14 26 0" fill="none" stroke="#9aa3b2" stroke-width="26" stroke-linecap="round"/>
    <path d="M-22 -34 q-14 14 -10 30 q10 -10 18 -22 z" fill="#fff8e7" stroke-width="2.5"/>
    <path d="M22 -34 q14 14 10 30 q-10 -10 -18 -22 z" fill="#fff8e7" stroke-width="2.5"/>
  </g>`;
}

function monkey() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M46 46 q50 6 40 -44 q-4 -22 -24 -18" fill="none" stroke="#8a5a30" stroke-width="10" stroke-linecap="round"/>
    <ellipse cx="0" cy="54" rx="44" ry="42" fill="#a9713f"/>
    <ellipse cx="0" cy="60" rx="26" ry="28" fill="#e6c79c" stroke="none"/>
    <circle cx="-48" cy="-66" r="18" fill="#a9713f"/><circle cx="48" cy="-66" r="18" fill="#a9713f"/>
    <circle cx="-48" cy="-66" r="10" fill="#e6c79c" stroke="none"/><circle cx="48" cy="-66" r="10" fill="#e6c79c" stroke="none"/>
    <circle cx="0" cy="-52" r="46" fill="#a9713f"/>
    <ellipse cx="0" cy="-44" rx="32" ry="30" fill="#e6c79c" stroke-width="2.5"/>
    <circle cx="-13" cy="-56" r="6" fill="#2b1c10" stroke="none"/><circle cx="13" cy="-56" r="6" fill="#2b1c10" stroke="none"/>
    <circle cx="-11" cy="-58" r="2" fill="#fff" stroke="none"/><circle cx="15" cy="-58" r="2" fill="#fff" stroke="none"/>
    <circle cx="-6" cy="-42" r="2.6" fill="#2b1c10" stroke="none"/><circle cx="6" cy="-42" r="2.6" fill="#2b1c10" stroke="none"/>
    <path d="M-13 -32 q13 12 26 0" fill="none" stroke-width="3" stroke-linecap="round"/>
    <ellipse cx="-26" cy="92" rx="17" ry="10" fill="#e6c79c"/><ellipse cx="26" cy="92" rx="17" ry="10" fill="#e6c79c"/>
  </g>`;
}

function zebra() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M56 34 q36 4 30 -30" fill="none" stroke="#f4f6fb" stroke-width="8" stroke-linecap="round"/>
    <rect x="-40" y="58" width="15" height="38" rx="6" fill="#f4f6fb"/><rect x="-16" y="58" width="15" height="38" rx="6" fill="#e8ebf2"/>
    <rect x="24" y="58" width="15" height="38" rx="6" fill="#f4f6fb"/><rect x="44" y="58" width="15" height="38" rx="6" fill="#e8ebf2"/>
    <rect x="-43" y="88" width="21" height="10" rx="4" fill="#2b1c10"/><rect x="21" y="88" width="21" height="10" rx="4" fill="#2b1c10"/>
    <ellipse cx="10" cy="36" rx="54" ry="36" fill="#f4f6fb"/>
    <g fill="none" stroke="#2b1c10" stroke-width="7" stroke-linecap="round">
      <path d="M-22 8 q6 26 0 52"/><path d="M0 4 q7 30 0 60"/><path d="M24 6 q7 28 0 56"/><path d="M46 12 q6 22 0 44"/>
    </g>
    <path d="M-54 -66 L-18 -74 L6 10 L-40 20 Z" fill="#f4f6fb"/>
    <g fill="none" stroke="#2b1c10" stroke-width="6" stroke-linecap="round">
      <path d="M-48 -52 l34 -8"/><path d="M-44 -30 l36 -8"/><path d="M-38 -8 l36 -8"/>
    </g>
    <path d="M-56 -72 l2 -18 l12 12 l4 -18 l10 14 l6 -16 l8 14 z" fill="#2b1c10" stroke="none"/>
    <path d="M-64 -102 L-60 -124 L-46 -104 Z" fill="#f4f6fb"/><path d="M-40 -104 L-32 -126 L-24 -104 Z" fill="#f4f6fb"/>
    <ellipse cx="-52" cy="-84" rx="32" ry="22" fill="#f4f6fb"/>
    <ellipse cx="-76" cy="-74" rx="16" ry="13" fill="#cfd5de"/>
    <circle cx="-52" cy="-90" r="5" fill="#2b1c10" stroke="none"/>
    <circle cx="-80" cy="-76" r="2.4" fill="#2b1c10" stroke="none"/>
    <path d="M-58 -104 l4 14 M-46 -106 l4 14" fill="none" stroke-width="5" stroke-linecap="round"/>
  </g>`;
}

function panda() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <ellipse cx="0" cy="54" rx="56" ry="44" fill="#f4f6fb"/>
    <ellipse cx="-48" cy="42" rx="18" ry="30" fill="#23262e" transform="rotate(18 -48 42)"/>
    <ellipse cx="48" cy="42" rx="18" ry="30" fill="#23262e" transform="rotate(-18 48 42)"/>
    <ellipse cx="-30" cy="88" rx="20" ry="12" fill="#23262e"/><ellipse cx="30" cy="88" rx="20" ry="12" fill="#23262e"/>
    <circle cx="-36" cy="-92" r="16" fill="#23262e"/><circle cx="36" cy="-92" r="16" fill="#23262e"/>
    <circle cx="0" cy="-48" r="48" fill="#f4f6fb"/>
    <ellipse cx="-20" cy="-54" rx="14" ry="18" fill="#23262e" transform="rotate(-16 -20 -54)"/>
    <ellipse cx="20" cy="-54" rx="14" ry="18" fill="#23262e" transform="rotate(16 20 -54)"/>
    <circle cx="-19" cy="-54" r="4.5" fill="#ffffff" stroke="none"/><circle cx="19" cy="-54" r="4.5" fill="#ffffff" stroke="none"/>
    <ellipse cx="0" cy="-34" rx="8" ry="5" fill="#23262e" stroke="none"/>
    <path d="M0 -29 v4 M0 -25 q-9 8 -16 0 M0 -25 q9 8 16 0" fill="none" stroke-width="2.6" stroke-linecap="round"/>
  </g>`;
}

function bear() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <circle cx="-38" cy="-92" r="16" fill="#8a5a30"/><circle cx="38" cy="-92" r="16" fill="#8a5a30"/>
    <circle cx="-38" cy="-92" r="8" fill="#c99a6a" stroke="none"/><circle cx="38" cy="-92" r="8" fill="#c99a6a" stroke="none"/>
    <ellipse cx="0" cy="52" rx="56" ry="46" fill="#8a5a30"/>
    <ellipse cx="0" cy="62" rx="34" ry="30" fill="#c99a6a" stroke="none"/>
    <circle cx="0" cy="-48" r="46" fill="#8a5a30"/>
    <ellipse cx="0" cy="-34" rx="22" ry="16" fill="#e6c79c"/>
    <ellipse cx="0" cy="-40" rx="8" ry="6" fill="#2b1c10" stroke="none"/>
    <circle cx="-18" cy="-62" r="5.5" fill="#2b1c10" stroke="none"/><circle cx="18" cy="-62" r="5.5" fill="#2b1c10" stroke="none"/>
    <path d="M0 -34 v6 M0 -28 q-9 8 -16 0 M0 -28 q9 8 16 0" fill="none" stroke-width="2.6" stroke-linecap="round"/>
    <ellipse cx="-32" cy="90" rx="18" ry="11" fill="#c99a6a"/><ellipse cx="32" cy="90" rx="18" ry="11" fill="#c99a6a"/>
  </g>`;
}

function rabbit() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <ellipse cx="-18" cy="-106" rx="12" ry="34" fill="#f4f6fb"/><ellipse cx="18" cy="-106" rx="12" ry="34" fill="#f4f6fb"/>
    <ellipse cx="-18" cy="-106" rx="6" ry="24" fill="#ffb3c1" stroke="none"/><ellipse cx="18" cy="-106" rx="6" ry="24" fill="#ffb3c1" stroke="none"/>
    <circle cx="48" cy="64" r="14" fill="#ffffff"/>
    <ellipse cx="0" cy="48" rx="44" ry="42" fill="#f4f6fb"/>
    <circle cx="0" cy="-42" r="42" fill="#f4f6fb"/>
    <circle cx="-16" cy="-50" r="5.5" fill="#2b1c10" stroke="none"/><circle cx="16" cy="-50" r="5.5" fill="#2b1c10" stroke="none"/>
    <circle cx="-14" cy="-52" r="2" fill="#fff" stroke="none"/><circle cx="18" cy="-52" r="2" fill="#fff" stroke="none"/>
    <ellipse cx="0" cy="-34" rx="5.5" ry="4" fill="#ff8fa3" stroke-width="2"/>
    <path d="M0 -30 v4 M0 -26 q-8 7 -14 0 M0 -26 q8 7 14 0" fill="none" stroke-width="2.6" stroke-linecap="round"/>
    <circle cx="-28" cy="-34" r="6" fill="#ffb3c1" stroke="none" opacity="0.6"/><circle cx="28" cy="-34" r="6" fill="#ffb3c1" stroke="none" opacity="0.6"/>
    <path d="M-26 -34 l-22 -5 M-26 -28 l-22 5 M26 -34 l22 -5 M26 -28 l22 5" fill="none" stroke-width="2"/>
    <ellipse cx="-22" cy="90" rx="18" ry="10" fill="#f4f6fb"/><ellipse cx="22" cy="90" rx="18" ry="10" fill="#f4f6fb"/>
  </g>`;
}

function fox() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M44 40 q58 -4 52 -52 q-28 6 -40 26 q-10 14 -26 14 z" fill="#e8742a"/>
    <path d="M72 -2 q18 -8 24 -14 q-22 4 -30 12 z" fill="#fff3e0" stroke="none"/>
    <ellipse cx="0" cy="46" rx="46" ry="40" fill="#e8742a"/>
    <ellipse cx="0" cy="52" rx="24" ry="32" fill="#fff3e0" stroke="none"/>
    <path d="M-40 -70 L-46 -116 L-12 -88 Z" fill="#e8742a"/><path d="M40 -70 L46 -116 L12 -88 Z" fill="#e8742a"/>
    <path d="M-36 -76 L-40 -102 L-20 -88 Z" fill="#ffd9c2" stroke="none"/><path d="M36 -76 L40 -102 L20 -88 Z" fill="#ffd9c2" stroke="none"/>
    <circle cx="0" cy="-46" r="42" fill="#e8742a"/>
    <path d="M-24 -34 q24 28 48 0 q-4 26 -24 26 q-20 0 -24 -26 z" fill="#fff3e0" stroke-width="2.5"/>
    <circle cx="0" cy="-38" r="6" fill="#2b1c10" stroke="none"/>
    <circle cx="-18" cy="-58" r="5.5" fill="#2b1c10" stroke="none"/><circle cx="18" cy="-58" r="5.5" fill="#2b1c10" stroke="none"/>
    <circle cx="-16" cy="-60" r="2" fill="#fff" stroke="none"/><circle cx="20" cy="-60" r="2" fill="#fff" stroke="none"/>
    <ellipse cx="-26" cy="88" rx="14" ry="9" fill="#2b1c10"/><ellipse cx="26" cy="88" rx="14" ry="9" fill="#2b1c10"/>
  </g>`;
}

function wolf() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M46 42 q48 4 46 -42 q-24 4 -36 20 q-10 14 -22 16 z" fill="#8a94a3"/>
    <ellipse cx="0" cy="48" rx="50" ry="42" fill="#8a94a3"/>
    <ellipse cx="0" cy="56" rx="26" ry="30" fill="#cfd6df" stroke="none"/>
    <path d="M-40 -72 L-46 -118 L-12 -90 Z" fill="#8a94a3"/><path d="M40 -72 L46 -118 L12 -90 Z" fill="#8a94a3"/>
    <path d="M-36 -78 L-40 -104 L-20 -90 Z" fill="#6b7482" stroke="none"/><path d="M36 -78 L40 -104 L20 -90 Z" fill="#6b7482" stroke="none"/>
    <circle cx="0" cy="-46" r="42" fill="#8a94a3"/>
    <ellipse cx="0" cy="-28" rx="22" ry="17" fill="#cfd6df"/>
    <ellipse cx="0" cy="-36" rx="8" ry="6" fill="#2b1c10" stroke="none"/>
    <circle cx="-17" cy="-58" r="5.5" fill="#2b1c10" stroke="none"/><circle cx="17" cy="-58" r="5.5" fill="#2b1c10" stroke="none"/>
    <path d="M0 -28 v4 M0 -24 q-9 8 -16 0 M0 -24 q9 8 16 0" fill="none" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M-8 -16 l4 8 l4 -8 z M4 -16 l4 8 l4 -8 z" fill="#ffffff" stroke-width="2"/>
    <ellipse cx="-28" cy="90" rx="16" ry="10" fill="#cfd6df"/><ellipse cx="28" cy="90" rx="16" ry="10" fill="#cfd6df"/>
  </g>`;
}

function horse() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M50 34 q40 6 34 -34" fill="none" stroke="#4a2f16" stroke-width="10" stroke-linecap="round"/>
    <rect x="-42" y="56" width="16" height="38" rx="6" fill="#a5673d"/><rect x="-18" y="56" width="16" height="38" rx="6" fill="#8a5331"/>
    <rect x="24" y="56" width="16" height="38" rx="6" fill="#a5673d"/><rect x="46" y="56" width="16" height="38" rx="6" fill="#8a5331"/>
    <rect x="-44" y="88" width="20" height="10" rx="4" fill="#2b1c10"/><rect x="22" y="88" width="20" height="10" rx="4" fill="#2b1c10"/>
    <ellipse cx="10" cy="34" rx="56" ry="38" fill="#a5673d"/>
    <path d="M-46 -64 L-14 -74 L8 8 L-36 18 Z" fill="#a5673d"/>
    <path d="M-52 -58 Q-72 -36 -60 -6" fill="none" stroke="#4a2f16" stroke-width="14" stroke-linecap="round"/>
    <ellipse cx="-48" cy="-84" rx="34" ry="23" fill="#a5673d"/>
    <ellipse cx="-74" cy="-74" rx="17" ry="13" fill="#c98d55"/>
    <circle cx="-84" cy="-76" r="2.6" fill="#2b1c10" stroke="none"/>
    <circle cx="-46" cy="-90" r="5" fill="#2b1c10" stroke="none"/><circle cx="-44" cy="-92" r="1.8" fill="#fff" stroke="none"/>
    <path d="M-58 -104 L-60 -128 L-42 -106 Z" fill="#a5673d"/><path d="M-36 -106 L-28 -130 L-20 -102 Z" fill="#a5673d"/>
    <path d="M-58 -106 q10 -10 24 -8" fill="none" stroke="#4a2f16" stroke-width="8" stroke-linecap="round"/>
  </g>`;
}

function cow() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M54 30 q34 4 30 -26" fill="none" stroke="#f4f6fb" stroke-width="8" stroke-linecap="round"/>
    <rect x="-42" y="56" width="16" height="38" rx="6" fill="#f4f6fb"/><rect x="-18" y="56" width="16" height="38" rx="6" fill="#e8ebf2"/>
    <rect x="24" y="56" width="16" height="38" rx="6" fill="#f4f6fb"/><rect x="46" y="56" width="16" height="38" rx="6" fill="#e8ebf2"/>
    <rect x="-44" y="88" width="20" height="10" rx="4" fill="#2b1c10"/><rect x="22" y="88" width="20" height="10" rx="4" fill="#2b1c10"/>
    <ellipse cx="10" cy="34" rx="58" ry="40" fill="#f4f6fb"/>
    <ellipse cx="34" cy="22" rx="20" ry="16" fill="#23262e" stroke="none"/>
    <ellipse cx="-14" cy="46" rx="16" ry="13" fill="#23262e" stroke="none"/>
    <ellipse cx="-46" cy="-58" rx="40" ry="33" fill="#f4f6fb"/>
    <ellipse cx="-20" cy="-72" rx="14" ry="11" fill="#23262e" stroke="none"/>
    <path d="M-68 -86 q-8 -18 -22 -20 q2 16 12 24 z" fill="#f6dc8a"/>
    <path d="M-28 -88 q0 -18 -12 -24 q-4 16 2 26 z" fill="#f6dc8a"/>
    <ellipse cx="-16" cy="-56" rx="14" ry="8" fill="#f4f6fb" transform="rotate(-18 -16 -56)"/>
    <ellipse cx="-78" cy="-44" rx="22" ry="17" fill="#ffb3c1"/>
    <circle cx="-86" cy="-46" r="3" fill="#2b1c10" stroke="none"/><circle cx="-72" cy="-46" r="3" fill="#2b1c10" stroke="none"/>
    <circle cx="-42" cy="-66" r="5" fill="#2b1c10" stroke="none"/><circle cx="-40" cy="-68" r="1.8" fill="#fff" stroke="none"/>
  </g>`;
}

function pig() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M50 42 q26 -4 22 -26 q-14 2 -12 12" fill="none" stroke="#ff9aae" stroke-width="9" stroke-linecap="round"/>
    <rect x="-34" y="68" width="20" height="26" rx="8" fill="#ff9aae"/><rect x="14" y="68" width="20" height="26" rx="8" fill="#ff9aae"/>
    <ellipse cx="0" cy="44" rx="58" ry="44" fill="#ffb3c1"/>
    <path d="M-44 -70 L-52 -106 L-18 -86 Z" fill="#ff9aae"/><path d="M44 -70 L52 -106 L18 -86 Z" fill="#ff9aae"/>
    <circle cx="0" cy="-44" r="44" fill="#ffb3c1"/>
    <circle cx="-17" cy="-56" r="5.5" fill="#2b1c10" stroke="none"/><circle cx="17" cy="-56" r="5.5" fill="#2b1c10" stroke="none"/>
    <circle cx="-15" cy="-58" r="2" fill="#fff" stroke="none"/><circle cx="19" cy="-58" r="2" fill="#fff" stroke="none"/>
    <ellipse cx="0" cy="-28" rx="22" ry="16" fill="#ff8fa3"/>
    <ellipse cx="-8" cy="-28" rx="3.4" ry="5" fill="#8a3d4e" stroke="none"/><ellipse cx="8" cy="-28" rx="3.4" ry="5" fill="#8a3d4e" stroke="none"/>
    <circle cx="-30" cy="-38" r="6" fill="#ff8fa3" stroke="none" opacity="0.6"/><circle cx="30" cy="-38" r="6" fill="#ff8fa3" stroke="none" opacity="0.6"/>
  </g>`;
}

function sheep() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <rect x="-38" y="62" width="14" height="30" rx="6" fill="#2b1c10"/><rect x="24" y="62" width="14" height="30" rx="6" fill="#2b1c10"/>
    <g fill="#fffdf5">
      <circle cx="-46" cy="34" r="30"/><circle cx="46" cy="34" r="30"/><circle cx="-26" cy="4" r="32"/><circle cx="26" cy="4" r="32"/><circle cx="0" cy="40" r="42"/><circle cx="0" cy="-8" r="34"/>
    </g>
    <g fill="#fffdf5"><circle cx="-30" cy="16" r="26" stroke="none"/><circle cx="30" cy="16" r="26" stroke="none"/><circle cx="0" cy="30" r="34" stroke="none"/></g>
    <ellipse cx="-34" cy="-64" rx="14" ry="8" fill="#2b1c10" transform="rotate(18 -34 -64)"/><ellipse cx="34" cy="-64" rx="14" ry="8" fill="#2b1c10" transform="rotate(-18 34 -64)"/>
    <ellipse cx="0" cy="-62" rx="28" ry="26" fill="#2b1c10"/>
    <circle cx="0" cy="-94" r="18" fill="#fffdf5"/>
    <circle cx="-11" cy="-64" r="6" fill="#ffffff" stroke="none"/><circle cx="11" cy="-64" r="6" fill="#ffffff" stroke="none"/>
    <circle cx="-10" cy="-63" r="3" fill="#2b1c10" stroke="none"/><circle cx="12" cy="-63" r="3" fill="#2b1c10" stroke="none"/>
    <path d="M-8 -50 q8 7 16 0" fill="none" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round"/>
  </g>`;
}

function chicken() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M40 4 q34 -4 36 -44 q-24 10 -24 30 q-12 -8 -22 0 z" fill="#fffdf5"/>
    <path d="M-10 66 v14 h-14 M-10 80 h14 M14 66 v14 h-14 M14 80 h14" fill="none" stroke="#ff9a2b" stroke-width="7" stroke-linecap="round"/>
    <ellipse cx="0" cy="26" rx="52" ry="46" fill="#fffdf5"/>
    <ellipse cx="-12" cy="34" rx="26" ry="20" fill="#f2ead8"/>
    <circle cx="-14" cy="-78" r="11" fill="#e8402f"/><circle cx="2" cy="-86" r="12" fill="#e8402f"/><circle cx="18" cy="-78" r="11" fill="#e8402f"/>
    <circle cx="4" cy="-44" r="32" fill="#fffdf5"/>
    <path d="M-26 -46 L-44 -38 L-26 -28 Z" fill="#ff9a2b"/>
    <circle cx="-24" cy="-20" r="8" fill="#e8402f"/>
    <circle cx="-8" cy="-52" r="5.5" fill="#2b1c10" stroke="none"/><circle cx="-6" cy="-54" r="2" fill="#fff" stroke="none"/>
  </g>`;
}

function duck() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M40 24 q26 -6 28 -32 q-18 8 -22 24 q-8 -8 -14 -2 z" fill="#ffd84a"/>
    <path d="M-8 68 v14 M-8 82 l-12 6 M-8 82 l10 6 M14 68 v14 M14 82 l-12 6 M14 82 l10 6" fill="none" stroke="#ff9a2b" stroke-width="7" stroke-linecap="round"/>
    <ellipse cx="0" cy="34" rx="56" ry="42" fill="#ffd84a"/>
    <ellipse cx="-10" cy="38" rx="28" ry="20" fill="#f6c21c"/>
    <circle cx="30" cy="-46" r="32" fill="#ffd84a"/>
    <path d="M56 -50 q28 2 30 12 q-12 10 -32 4 z" fill="#ff9a2b"/>
    <circle cx="38" cy="-56" r="5.5" fill="#2b1c10" stroke="none"/><circle cx="40" cy="-58" r="2" fill="#fff" stroke="none"/>
    <circle cx="24" cy="-36" r="6" fill="#ffb26b" stroke="none" opacity="0.6"/>
  </g>`;
}

function frog() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <ellipse cx="-38" cy="88" rx="26" ry="11" fill="#4aa63c"/><ellipse cx="38" cy="88" rx="26" ry="11" fill="#4aa63c"/>
    <ellipse cx="0" cy="38" rx="58" ry="48" fill="#5fbf4f"/>
    <ellipse cx="0" cy="48" rx="36" ry="32" fill="#c9f0b8" stroke="none"/>
    <ellipse cx="-44" cy="60" rx="18" ry="14" fill="#5fbf4f"/><ellipse cx="44" cy="60" rx="18" ry="14" fill="#5fbf4f"/>
    <circle cx="-26" cy="-36" r="22" fill="#5fbf4f"/><circle cx="26" cy="-36" r="22" fill="#5fbf4f"/>
    <circle cx="-26" cy="-38" r="14" fill="#ffffff"/><circle cx="26" cy="-38" r="14" fill="#ffffff"/>
    <circle cx="-26" cy="-38" r="7" fill="#2b1c10" stroke="none"/><circle cx="26" cy="-38" r="7" fill="#2b1c10" stroke="none"/>
    <circle cx="-23" cy="-41" r="2.6" fill="#fff" stroke="none"/><circle cx="29" cy="-41" r="2.6" fill="#fff" stroke="none"/>
    <path d="M-36 2 q36 24 72 0" fill="none" stroke-width="3.6" stroke-linecap="round"/>
    <circle cx="-14" cy="-16" r="2.2" fill="#2b1c10" stroke="none"/><circle cx="14" cy="-16" r="2.2" fill="#2b1c10" stroke="none"/>
  </g>`;
}

function snake() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M0 94 C-38 76 -38 52 -6 36 C24 22 22 -8 0 -22 C-16 -34 -12 -58 4 -70" fill="none" stroke="#2b1c10" stroke-width="32" stroke-linecap="round"/>
    <path d="M0 94 C-38 76 -38 52 -6 36 C24 22 22 -8 0 -22 C-16 -34 -12 -58 4 -70" fill="none" stroke="#5fbf4f" stroke-width="24" stroke-linecap="round"/>
    <circle cx="-4" cy="56" r="7" fill="#ffd23f" stroke="none"/><circle cx="8" cy="24" r="6" fill="#ffd23f" stroke="none"/><circle cx="-6" cy="-8" r="6" fill="#ffd23f" stroke="none"/><circle cx="-2" cy="-42" r="6" fill="#ffd23f" stroke="none"/>
    <ellipse cx="4" cy="-86" rx="30" ry="23" fill="#5fbf4f"/>
    <circle cx="-9" cy="-92" r="6" fill="#ffffff"/><circle cx="17" cy="-92" r="6" fill="#ffffff"/>
    <circle cx="-9" cy="-92" r="3" fill="#2b1c10" stroke="none"/><circle cx="17" cy="-92" r="3" fill="#2b1c10" stroke="none"/>
    <path d="M4 -66 v12 m0 -2 l-9 8 m9 -8 l9 8" fill="none" stroke="#e8402f" stroke-width="3" stroke-linecap="round"/>
  </g>`;
}

function turtle() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M-64 62 l-22 8 l20 10 z" fill="#7fc95a"/>
    <ellipse cx="-44" cy="88" rx="19" ry="11" fill="#7fc95a"/><ellipse cx="40" cy="88" rx="19" ry="11" fill="#7fc95a"/>
    <ellipse cx="0" cy="20" rx="68" ry="58" fill="#4f9a4a"/>
    <g fill="none" stroke="#2f6b2c" stroke-width="5" stroke-linecap="round">
      <path d="M0 -26 v82"/><path d="M-38 -16 l76 70"/><path d="M38 -16 l-76 70"/><path d="M-62 22 h124"/><path d="M-54 56 h108"/>
    </g>
    <circle cx="72" cy="-16" r="25" fill="#7fc95a"/>
    <circle cx="82" cy="-24" r="5.5" fill="#2b1c10" stroke="none"/><circle cx="84" cy="-26" r="2" fill="#fff" stroke="none"/>
    <path d="M66 -6 q10 8 22 0" fill="none" stroke-width="2.8" stroke-linecap="round"/>
  </g>`;
}

function fish() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <circle cx="-78" cy="-34" r="7" fill="#dff3ff" stroke="#7fc4ff" stroke-width="2"/><circle cx="-92" cy="-56" r="5" fill="#dff3ff" stroke="#7fc4ff" stroke-width="2"/><circle cx="-70" cy="-64" r="4" fill="#dff3ff" stroke="#7fc4ff" stroke-width="2"/>
    <path d="M46 0 L94 -34 L84 0 L94 34 Z" fill="#ff9a2b"/>
    <path d="M-14 -34 Q0 -66 30 -32 Z" fill="#ffb26b"/>
    <ellipse cx="-6" cy="0" rx="60" ry="38" fill="#ff9a2b"/>
    <path d="M-10 10 q22 18 42 4 q-16 22 -42 10 z" fill="#ffb26b" stroke-width="2.5"/>
    <circle cx="-38" cy="-10" r="8" fill="#ffffff"/><circle cx="-38" cy="-10" r="4" fill="#2b1c10" stroke="none"/>
    <path d="M-62 6 q8 8 16 2" fill="none" stroke-width="2.6" stroke-linecap="round"/>
  </g>`;
}

function shark() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M-92 12 Q-40 -50 28 -30 Q68 -18 92 -38 L74 2 L92 46 Q60 26 26 34 Q-40 54 -92 12 Z" fill="#8a94a3"/>
    <path d="M-4 -32 L6 -76 L34 -30 Z" fill="#8a94a3"/>
    <path d="M-2 30 L-26 60 L16 38 Z" fill="#6b7482"/>
    <path d="M-86 16 Q-36 38 30 30 Q56 24 72 12 Q30 8 -20 8 Z" fill="#e8edf2" stroke="none"/>
    <circle cx="-46" cy="-6" r="6" fill="#2b1c10" stroke="none"/><circle cx="-44" cy="-8" r="2" fill="#fff" stroke="none"/>
    <path d="M-88 22 q28 12 54 4" fill="none" stroke-width="3" stroke-linecap="round"/>
    <path d="M-82 25 l5 8 l6 -8 l6 8 l6 -7 l6 7 l6 -7 l6 7 l6 -8" fill="#ffffff" stroke-width="2"/>
    <path d="M-16 -8 v14 M-6 -6 v12" fill="none" stroke="#2b1c10" stroke-width="3" stroke-linecap="round"/>
  </g>`;
}

function whale() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M-40 -46 q-6 -24 -20 -28 M-40 -46 q2 -26 14 -32 M-40 -46 v-24" fill="none" stroke="#7fc4ff" stroke-width="6" stroke-linecap="round"/>
    <circle cx="-62" cy="-74" r="4" fill="#7fc4ff" stroke="none"/><circle cx="-18" cy="-80" r="4" fill="#7fc4ff" stroke="none"/>
    <path d="M-92 6 Q-86 -46 -10 -46 Q50 -46 66 -10 Q80 -12 96 -36 Q100 -8 80 2 Q100 12 98 38 Q78 18 62 12 Q40 36 -20 36 Q-76 34 -92 6 Z" fill="#4f8fd6"/>
    <path d="M-84 22 Q-40 34 20 32" fill="none" stroke="#cfe3ff" stroke-width="5" stroke-linecap="round"/>
    <path d="M-8 24 q-6 26 -30 34 q22 4 36 -18 z" fill="#3f78bd"/>
    <circle cx="-62" cy="-8" r="6" fill="#2b1c10" stroke="none"/><circle cx="-60" cy="-10" r="2" fill="#fff" stroke="none"/>
    <path d="M-90 14 q14 8 26 4" fill="none" stroke-width="3" stroke-linecap="round"/>
  </g>`;
}

const OCTO_LEGS = [
  "M-34 0 q-40 24 -48 64 q-2 12 12 12",
  "M-20 8 q-26 30 -24 66",
  "M-6 12 q-8 34 2 68",
  "M34 0 q40 24 48 64 q2 12 -12 12",
  "M20 8 q26 30 24 66",
  "M6 12 q8 34 -2 68",
];

function octopus() {
  let legs = "";
  for (const d of OCTO_LEGS) legs += `<path d="${d}" fill="none" stroke="#2b1c10" stroke-width="23" stroke-linecap="round"/>`;
  for (const d of OCTO_LEGS) legs += `<path d="${d}" fill="none" stroke="#b07be8" stroke-width="17" stroke-linecap="round"/>`;
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    ${legs}
    <ellipse cx="0" cy="-40" rx="48" ry="44" fill="#b07be8"/>
    <circle cx="-18" cy="-46" r="12" fill="#ffffff"/><circle cx="18" cy="-46" r="12" fill="#ffffff"/>
    <circle cx="-16" cy="-45" r="6" fill="#2b1c10" stroke="none"/><circle cx="20" cy="-45" r="6" fill="#2b1c10" stroke="none"/>
    <circle cx="-13" cy="-48" r="2" fill="#fff" stroke="none"/><circle cx="23" cy="-48" r="2" fill="#fff" stroke="none"/>
    <path d="M-14 -22 q14 12 28 0" fill="none" stroke-width="3" stroke-linecap="round"/>
    <circle cx="-34" cy="-60" r="7" fill="#d4b3f5" stroke="none" opacity="0.7"/><circle cx="32" cy="-64" r="5" fill="#d4b3f5" stroke="none" opacity="0.7"/>
  </g>`;
}

function owl() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M-42 -60 L-46 -98 L-16 -72 Z" fill="#8a5a30"/><path d="M42 -60 L46 -98 L16 -72 Z" fill="#8a5a30"/>
    <ellipse cx="0" cy="26" rx="54" ry="66" fill="#b07a4a"/>
    <ellipse cx="0" cy="36" rx="34" ry="44" fill="#e6c79c" stroke="none"/>
    <ellipse cx="-48" cy="26" rx="18" ry="44" fill="#8a5a30" transform="rotate(8 -48 26)"/><ellipse cx="48" cy="26" rx="18" ry="44" fill="#8a5a30" transform="rotate(-8 48 26)"/>
    <circle cx="-24" cy="-42" r="28" fill="#e6c79c"/><circle cx="24" cy="-42" r="28" fill="#e6c79c"/>
    <circle cx="-24" cy="-42" r="16" fill="#ffffff"/><circle cx="24" cy="-42" r="16" fill="#ffffff"/>
    <circle cx="-24" cy="-42" r="7.5" fill="#2b1c10" stroke="none"/><circle cx="24" cy="-42" r="7.5" fill="#2b1c10" stroke="none"/>
    <circle cx="-21" cy="-45" r="2.6" fill="#fff" stroke="none"/><circle cx="27" cy="-45" r="2.6" fill="#fff" stroke="none"/>
    <path d="M-9 -28 L9 -28 L0 -6 Z" fill="#ff9a2b" stroke-width="2.5"/>
    <g fill="none" stroke="#ff9a2b" stroke-width="5" stroke-linecap="round">
      <path d="M-22 88 v6 M-22 94 l-10 6 M-22 94 l10 6 M22 88 v6 M22 94 l-10 6 M22 94 l10 6"/>
    </g>
    <path d="M-20 28 q8 8 0 16 M0 32 q8 8 0 16 M20 28 q8 8 0 16" fill="none" stroke="#8a5a30" stroke-width="4" stroke-linecap="round"/>
  </g>`;
}

function bee() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <ellipse cx="-22" cy="-48" rx="20" ry="34" fill="#dff3ff" opacity="0.85" transform="rotate(-26 -22 -48)"/>
    <ellipse cx="22" cy="-48" rx="20" ry="34" fill="#dff3ff" opacity="0.85" transform="rotate(26 22 -48)"/>
    <ellipse cx="0" cy="6" rx="42" ry="52" fill="#ffd23f"/>
    <path d="M-35 -8 Q0 4 35 -8 M-37 14 Q0 26 37 14 M-30 36 Q0 46 30 36" fill="none" stroke="#2b1c10" stroke-width="13" stroke-linecap="round"/>
    <ellipse cx="0" cy="6" rx="42" ry="52" fill="none"/>
    <path d="M-8 54 L0 78 L8 54 Z" fill="#2b1c10"/>
    <circle cx="0" cy="-64" r="28" fill="#2b1c10"/>
    <circle cx="-11" cy="-68" r="8" fill="#ffffff"/><circle cx="11" cy="-68" r="8" fill="#ffffff"/>
    <circle cx="-9" cy="-67" r="3.6" fill="#2b1c10" stroke="none"/><circle cx="13" cy="-67" r="3.6" fill="#2b1c10" stroke="none"/>
    <path d="M-10 -88 q-6 -18 -18 -22 M10 -88 q6 -18 18 -22" fill="none" stroke-width="4" stroke-linecap="round"/>
    <circle cx="-30" cy="-112" r="5" fill="#2b1c10"/><circle cx="30" cy="-112" r="5" fill="#2b1c10"/>
  </g>`;
}

function butterfly() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M0 -6 Q-72 -84 -88 -36 Q-92 -4 -10 8 Z" fill="#ff8fb3"/>
    <path d="M0 -6 Q72 -84 88 -36 Q92 -4 10 8 Z" fill="#ff8fb3"/>
    <path d="M0 4 Q-70 10 -66 54 Q-54 72 -8 26 Z" fill="#ffb26b"/>
    <path d="M0 4 Q70 10 66 54 Q54 72 8 26 Z" fill="#ffb26b"/>
    <circle cx="-48" cy="-36" r="11" fill="#ffd23f" stroke="none"/><circle cx="48" cy="-36" r="11" fill="#ffd23f" stroke="none"/>
    <circle cx="-40" cy="40" r="9" fill="#ffd23f" stroke="none"/><circle cx="40" cy="40" r="9" fill="#ffd23f" stroke="none"/>
    <circle cx="-66" cy="-14" r="5" fill="#ffffff" stroke="none" opacity="0.85"/><circle cx="66" cy="-14" r="5" fill="#ffffff" stroke="none" opacity="0.85"/>
    <ellipse cx="0" cy="10" rx="9" ry="44" fill="#2b1c10"/>
    <circle cx="0" cy="-40" r="11" fill="#2b1c10"/>
    <circle cx="-4" cy="-42" r="2" fill="#fff" stroke="none"/><circle cx="5" cy="-42" r="2" fill="#fff" stroke="none"/>
    <path d="M-3 -50 q-6 -20 -20 -26 M3 -50 q6 -20 20 -26" fill="none" stroke-width="3" stroke-linecap="round"/>
    <circle cx="-24" cy="-78" r="4" fill="#2b1c10"/><circle cx="24" cy="-78" r="4" fill="#2b1c10"/>
  </g>`;
}

function spider() {
  const legs = [
    "M-32 2 q-36 -26 -58 -12", "M-36 16 q-44 -6 -58 16", "M-34 32 q-38 6 -46 34", "M-24 44 q-26 12 -28 38",
    "M32 2 q36 -26 58 -12", "M36 16 q44 -6 58 16", "M34 32 q38 6 46 34", "M24 44 q26 12 28 38",
  ];
  let out = "";
  for (const d of legs) out += `<path d="${d}" fill="none" stroke="#2b1c10" stroke-width="6" stroke-linecap="round"/>`;
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    ${out}
    <circle cx="0" cy="8" r="42" fill="#23262e"/>
    <circle cx="-15" cy="-2" r="12" fill="#ffffff"/><circle cx="15" cy="-2" r="12" fill="#ffffff"/>
    <circle cx="-13" cy="0" r="5.5" fill="#2b1c10" stroke="none"/><circle cx="17" cy="0" r="5.5" fill="#2b1c10" stroke="none"/>
    <circle cx="-10" cy="-3" r="2" fill="#fff" stroke="none"/><circle cx="20" cy="-3" r="2" fill="#fff" stroke="none"/>
    <path d="M-10 22 q10 9 20 0" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>
  </g>`;
}

function parrot() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M22 44 q30 28 26 56" fill="none" stroke="#e8402f" stroke-width="11" stroke-linecap="round"/>
    <path d="M10 48 q10 36 4 54" fill="none" stroke="#ffd23f" stroke-width="11" stroke-linecap="round"/>
    <path d="M34 36 q40 20 46 48" fill="none" stroke="#3fb7e6" stroke-width="11" stroke-linecap="round"/>
    <ellipse cx="0" cy="20" rx="44" ry="56" fill="#3fb7e6"/>
    <ellipse cx="0" cy="30" rx="28" ry="40" fill="#ffd23f" stroke="none"/>
    <ellipse cx="-32" cy="16" rx="16" ry="34" fill="#2b8fb8" transform="rotate(12 -32 16)"/>
    <circle cx="0" cy="-56" r="42" fill="#e8402f"/>
    <ellipse cx="0" cy="-50" rx="26" ry="22" fill="#fff8e7"/>
    <circle cx="-11" cy="-60" r="8" fill="#ffffff"/><circle cx="11" cy="-60" r="8" fill="#ffffff"/>
    <circle cx="-10" cy="-59" r="4" fill="#2b1c10" stroke="none"/><circle cx="12" cy="-59" r="4" fill="#2b1c10" stroke="none"/>
    <path d="M14 -48 q24 2 30 16 q-14 10 -32 2 q-8 -10 2 -18 z" fill="#ff9a2b"/>
    <path d="M-16 -48 q10 10 30 8" fill="none" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M-14 74 v10 M-14 84 l-10 6 M-14 84 l10 6 M14 74 v10 M14 84 l-10 6 M14 84 l10 6" fill="none" stroke="#ff9a2b" stroke-width="6" stroke-linecap="round"/>
  </g>`;
}

function mouse() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M44 52 q44 8 38 -34 q-2 -14 -16 -14" fill="none" stroke="#e6a6b5" stroke-width="7" stroke-linecap="round"/>
    <circle cx="-34" cy="-56" r="30" fill="#a9adb5"/><circle cx="34" cy="-56" r="30" fill="#a9adb5"/>
    <circle cx="-34" cy="-56" r="20" fill="#ffb3c1" stroke="none"/><circle cx="34" cy="-56" r="20" fill="#ffb3c1" stroke="none"/>
    <ellipse cx="0" cy="48" rx="48" ry="42" fill="#a9adb5"/>
    <ellipse cx="0" cy="56" rx="28" ry="28" fill="#e6e9ee" stroke="none"/>
    <ellipse cx="0" cy="-36" rx="42" ry="36" fill="#a9adb5"/>
    <circle cx="-16" cy="-44" r="5.5" fill="#2b1c10" stroke="none"/><circle cx="16" cy="-44" r="5.5" fill="#2b1c10" stroke="none"/>
    <circle cx="-14" cy="-46" r="2" fill="#fff" stroke="none"/><circle cx="18" cy="-46" r="2" fill="#fff" stroke="none"/>
    <circle cx="0" cy="-26" r="6" fill="#ff8fa3" stroke-width="2"/>
    <path d="M-8 -16 h16 v8 h-16 z" fill="#ffffff" stroke-width="2"/>
    <path d="M-22 -26 l-24 -5 M-22 -20 l-24 5 M22 -26 l24 -5 M22 -20 l24 5" fill="none" stroke-width="2"/>
    <ellipse cx="-24" cy="90" rx="15" ry="9" fill="#ffb3c1"/><ellipse cx="24" cy="90" rx="15" ry="9" fill="#ffb3c1"/>
  </g>`;
}

function kangaroo() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M48 60 q56 4 50 -52" fill="none" stroke="#2b1c10" stroke-width="18" stroke-linecap="round"/>
    <path d="M48 60 q56 4 50 -52" fill="none" stroke="#d59a5c" stroke-width="12" stroke-linecap="round"/>
    <ellipse cx="-20" cy="86" rx="34" ry="13" fill="#d59a5c"/><ellipse cx="24" cy="86" rx="30" ry="12" fill="#c98d55"/>
    <ellipse cx="0" cy="32" rx="46" ry="56" fill="#d59a5c"/>
    <ellipse cx="0" cy="44" rx="28" ry="36" fill="#f1d3a8" stroke="none"/>
    <ellipse cx="-36" cy="14" rx="11" ry="22" fill="#d59a5c" transform="rotate(20 -36 14)"/>
    <ellipse cx="36" cy="14" rx="11" ry="22" fill="#d59a5c" transform="rotate(-20 36 14)"/>
    <ellipse cx="0" cy="58" rx="26" ry="14" fill="#c98d55"/>
    <circle cx="0" cy="48" r="12" fill="#d59a5c"/><circle cx="-4" cy="46" r="2" fill="#2b1c10" stroke="none"/><circle cx="4" cy="46" r="2" fill="#2b1c10" stroke="none"/>
    <ellipse cx="-18" cy="-106" rx="11" ry="30" fill="#d59a5c" transform="rotate(-8 -18 -106)"/>
    <ellipse cx="16" cy="-106" rx="11" ry="30" fill="#d59a5c" transform="rotate(8 16 -106)"/>
    <ellipse cx="-18" cy="-106" rx="5.5" ry="21" fill="#ffb3c1" stroke="none" transform="rotate(-8 -18 -106)"/>
    <ellipse cx="16" cy="-106" rx="5.5" ry="21" fill="#ffb3c1" stroke="none" transform="rotate(8 16 -106)"/>
    <ellipse cx="0" cy="-60" rx="34" ry="30" fill="#d59a5c"/>
    <ellipse cx="0" cy="-46" rx="20" ry="14" fill="#f1d3a8"/>
    <ellipse cx="0" cy="-52" rx="7" ry="5" fill="#2b1c10" stroke="none"/>
    <circle cx="-14" cy="-68" r="5.5" fill="#2b1c10" stroke="none"/><circle cx="14" cy="-68" r="5.5" fill="#2b1c10" stroke="none"/>
    <circle cx="-12" cy="-70" r="2" fill="#fff" stroke="none"/><circle cx="16" cy="-70" r="2" fill="#fff" stroke="none"/>
    <path d="M0 -46 v4 M0 -42 q-8 7 -14 0 M0 -42 q8 7 14 0" fill="none" stroke-width="2.4" stroke-linecap="round"/>
  </g>`;
}

function koala() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <circle cx="-48" cy="-64" r="30" fill="#9aa3b2"/><circle cx="48" cy="-64" r="30" fill="#9aa3b2"/>
    <circle cx="-48" cy="-64" r="19" fill="#dfe5ec" stroke="none"/><circle cx="48" cy="-64" r="19" fill="#dfe5ec" stroke="none"/>
    <ellipse cx="0" cy="50" rx="50" ry="44" fill="#9aa3b2"/>
    <ellipse cx="0" cy="58" rx="30" ry="30" fill="#dfe5ec" stroke="none"/>
    <ellipse cx="-40" cy="42" rx="14" ry="26" fill="#8a93a2" transform="rotate(14 -40 42)"/><ellipse cx="40" cy="42" rx="14" ry="26" fill="#8a93a2" transform="rotate(-14 40 42)"/>
    <ellipse cx="0" cy="-44" rx="46" ry="40" fill="#9aa3b2"/>
    <ellipse cx="0" cy="-36" rx="15" ry="20" fill="#2b1c10"/>
    <circle cx="-24" cy="-54" r="5.5" fill="#2b1c10" stroke="none"/><circle cx="24" cy="-54" r="5.5" fill="#2b1c10" stroke="none"/>
    <circle cx="-22" cy="-56" r="2" fill="#fff" stroke="none"/><circle cx="26" cy="-56" r="2" fill="#fff" stroke="none"/>
    <path d="M-14 -12 q14 10 28 0" fill="none" stroke-width="2.6" stroke-linecap="round"/>
    <ellipse cx="-24" cy="90" rx="18" ry="10" fill="#8a93a2"/><ellipse cx="24" cy="90" rx="18" ry="10" fill="#8a93a2"/>
  </g>`;
}

function hippo() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <ellipse cx="0" cy="46" rx="64" ry="48" fill="#9a8fb5"/>
    <ellipse cx="0" cy="58" rx="38" ry="30" fill="#c3b8da" stroke="none"/>
    <rect x="-42" y="82" width="24" height="16" rx="8" fill="#8a7fa5"/><rect x="18" y="82" width="24" height="16" rx="8" fill="#8a7fa5"/>
    <circle cx="-30" cy="-24" r="10" fill="#9a8fb5"/><circle cx="30" cy="-24" r="10" fill="#9a8fb5"/>
    <ellipse cx="0" cy="-28" rx="52" ry="40" fill="#9a8fb5"/>
    <ellipse cx="0" cy="-8" rx="40" ry="26" fill="#e6bfc9"/>
    <circle cx="-24" cy="-24" r="5.5" fill="#2b1c10" stroke="none"/><circle cx="24" cy="-24" r="5.5" fill="#2b1c10" stroke="none"/>
    <ellipse cx="-14" cy="-6" rx="5" ry="7" fill="#2b1c10" stroke="none"/><ellipse cx="14" cy="-6" rx="5" ry="7" fill="#2b1c10" stroke="none"/>
    <path d="M-2 -34 l4 16 m0 -16 l4 0" fill="none" stroke-width="2" stroke-linecap="round"/>
  </g>`;
}

function rhino() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <ellipse cx="0" cy="46" rx="62" ry="48" fill="#9aa3b2"/>
    <rect x="-42" y="82" width="24" height="18" rx="8" fill="#8a93a2"/><rect x="18" y="82" width="24" height="18" rx="8" fill="#8a93a2"/>
    <ellipse cx="-24" cy="-52" rx="40" ry="34" fill="#9aa3b2"/>
    <circle cx="-48" cy="-76" r="12" fill="#9aa3b2"/><circle cx="-6" cy="-80" r="12" fill="#9aa3b2"/>
    <path d="M-56 -56 q-14 -4 -22 -22 q18 4 26 14 z" fill="#e8ebf2"/>
    <path d="M-38 -74 q-2 -22 -6 -34 q10 10 14 30 z" fill="#e8ebf2"/>
    <circle cx="-44" cy="-54" r="5" fill="#2b1c10" stroke="none"/>
    <path d="M-64 -42 q8 6 18 2" fill="none" stroke-width="2.6" stroke-linecap="round"/>
  </g>`;
}

function camel() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M-42 12 q8 -30 24 0 q8 -30 24 0" fill="#d9a75f"/>
    <ellipse cx="8" cy="34" rx="56" ry="34" fill="#d9a75f"/>
    <rect x="-34" y="60" width="15" height="32" rx="6" fill="#c9944c"/><rect x="-8" y="62" width="15" height="30" rx="6" fill="#c9944c"/>
    <rect x="24" y="62" width="15" height="30" rx="6" fill="#c9944c"/><rect x="46" y="60" width="15" height="32" rx="6" fill="#c9944c"/>
    <path d="M-38 32 q-18 -10 -20 -44 q-2 -18 14 -18" fill="none" stroke-width="22" stroke-linecap="round"/>
    <path d="M-38 32 q-18 -10 -20 -44 q-2 -18 14 -18" fill="none" stroke="#d9a75f" stroke-width="16" stroke-linecap="round"/>
    <ellipse cx="-48" cy="-46" rx="28" ry="19" fill="#d9a75f"/>
    <circle cx="-66" cy="-40" r="4" fill="#8a5a2b" stroke="none"/>
    <circle cx="-52" cy="-52" r="5" fill="#2b1c10" stroke="none"/><circle cx="-50" cy="-54" r="1.8" fill="#fff" stroke="none"/>
    <path d="M-66 -62 l-6 -12 M-40 -62 l4 -12" fill="none" stroke-width="4" stroke-linecap="round"/>
  </g>`;
}

function gorilla() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <ellipse cx="0" cy="38" rx="54" ry="50" fill="#3a3d46"/>
    <ellipse cx="0" cy="44" rx="34" ry="38" fill="#555963" stroke="none"/>
    <ellipse cx="-50" cy="54" rx="16" ry="36" fill="#3a3d46" transform="rotate(14 -50 54)"/>
    <ellipse cx="50" cy="54" rx="16" ry="36" fill="#3a3d46" transform="rotate(-14 50 54)"/>
    <circle cx="-40" cy="-70" r="14" fill="#3a3d46"/><circle cx="40" cy="-70" r="14" fill="#3a3d46"/>
    <circle cx="0" cy="-42" r="44" fill="#3a3d46"/>
    <ellipse cx="0" cy="-24" rx="26" ry="22" fill="#9a8f86"/>
    <circle cx="-16" cy="-52" r="5.5" fill="#fff" stroke="none"/><circle cx="16" cy="-52" r="5.5" fill="#fff" stroke="none"/>
    <circle cx="-16" cy="-52" r="2.8" fill="#2b1c10" stroke="none"/><circle cx="16" cy="-52" r="2.8" fill="#2b1c10" stroke="none"/>
    <path d="M-14 -24 h28" fill="none" stroke-width="3" stroke-linecap="round"/>
    <ellipse cx="0" cy="-12" rx="14" ry="6" fill="#2b1c10" stroke="none"/>
  </g>`;
}

function deer() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M50 40 q30 -4 26 -32" fill="none" stroke="#b57b45" stroke-width="8" stroke-linecap="round"/>
    <circle cx="76" cy="6" r="8" fill="#fff8ee"/>
    <rect x="-38" y="60" width="13" height="34" rx="6" fill="#b57b45"/><rect x="-16" y="62" width="13" height="32" rx="6" fill="#a36c3a"/>
    <rect x="20" y="60" width="13" height="34" rx="6" fill="#b57b45"/><rect x="42" y="62" width="13" height="32" rx="6" fill="#a36c3a"/>
    <rect x="-40" y="88" width="18" height="9" rx="4" fill="#2b1c10"/><rect x="18" y="88" width="18" height="9" rx="4" fill="#2b1c10"/>
    <ellipse cx="8" cy="38" rx="52" ry="36" fill="#b57b45"/>
    <ellipse cx="22" cy="42" rx="16" ry="12" fill="#fff8ee" stroke="none"/><ellipse cx="-12" cy="46" rx="12" ry="9" fill="#fff8ee" stroke="none"/>
    <g fill="none" stroke="#6b4423" stroke-width="6" stroke-linecap="round">
      <path d="M-40 -84 l-8 -22 M-46 -96 l-16 -8 M-42 -80 l-2 -22"/>
      <path d="M-14 -84 l8 -22 M-8 -96 l16 -8 M-18 -80 l2 -22"/>
    </g>
    <ellipse cx="-26" cy="-48" rx="26" ry="24" fill="#b57b45"/>
    <ellipse cx="-48" cy="-30" rx="14" ry="11" fill="#fff8ee"/>
    <circle cx="-56" cy="-32" r="3" fill="#2b1c10" stroke="none"/>
    <circle cx="-26" cy="-56" r="5" fill="#2b1c10" stroke="none"/><circle cx="-24" cy="-58" r="1.8" fill="#fff" stroke="none"/>
    <path d="M-44 -78 l-4 -22 l14 12 z M-12 -78 l4 -22 l-14 12 z" fill="#b57b45"/>
  </g>`;
}

function squirrel() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M34 48 q56 0 48 -62 q-4 -26 -28 -22 q-18 4 -14 24 q4 16 18 14" fill="#c96f2e"/>
    <ellipse cx="0" cy="46" rx="40" ry="44" fill="#c96f2e"/>
    <ellipse cx="0" cy="52" rx="24" ry="30" fill="#f6e3c5" stroke="none"/>
    <ellipse cx="-28" cy="28" rx="9" ry="18" fill="#c96f2e" transform="rotate(18 -28 28)"/><ellipse cx="28" cy="28" rx="9" ry="18" fill="#c96f2e" transform="rotate(-18 28 28)"/>
    <ellipse cx="-22" cy="90" rx="16" ry="9" fill="#a85a20"/><ellipse cx="22" cy="90" rx="16" ry="9" fill="#a85a20"/>
    <ellipse cx="0" cy="-46" rx="36" ry="32" fill="#c96f2e"/>
    <ellipse cx="0" cy="-30" rx="20" ry="15" fill="#f6e3c5"/>
    <circle cx="-14" cy="-54" r="5.5" fill="#2b1c10" stroke="none"/><circle cx="14" cy="-54" r="5.5" fill="#2b1c10" stroke="none"/>
    <circle cx="-12" cy="-56" r="2" fill="#fff" stroke="none"/><circle cx="16" cy="-56" r="2" fill="#fff" stroke="none"/>
    <ellipse cx="0" cy="-38" rx="5.5" ry="4" fill="#2b1c10" stroke="none"/>
    <path d="M0 -34 v4 M0 -30 q-7 6 -12 0 M0 -30 q7 6 12 0" fill="none" stroke-width="2.4" stroke-linecap="round"/>
    <ellipse cx="-8" cy="-8" rx="12" ry="14" fill="#c96f2e"/>
  </g>`;
}

function hedgehog() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M-56 24 L-66 -10 L-40 -4 L-44 -36 L-20 -16 L-16 -48 L4 -20 L12 -50 L26 -18 L42 -42 L44 -8 L64 -18 L52 20 Z" fill="#7a5a3a"/>
    <ellipse cx="0" cy="42" rx="62" ry="38" fill="#c99a6a"/>
    <ellipse cx="0" cy="52" rx="38" ry="26" fill="#f1d3a8" stroke="none"/>
    <ellipse cx="0" cy="88" rx="46" ry="9" fill="#8a5a30"/>
    <ellipse cx="54" cy="44" rx="26" ry="20" fill="#f1d3a8"/>
    <ellipse cx="80" cy="46" rx="8" ry="6" fill="#2b1c10" stroke="none"/>
    <circle cx="58" cy="32" r="5" fill="#2b1c10" stroke="none"/><circle cx="60" cy="30" r="1.8" fill="#fff" stroke="none"/>
    <circle cx="50" cy="-2" r="9" fill="#c99a6a"/><circle cx="68" cy="6" r="8" fill="#c99a6a"/>
    <path d="M58 50 q6 5 12 0" fill="none" stroke-width="2.4" stroke-linecap="round"/>
  </g>`;
}

function bat() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M-14 0 Q-52 -44 -92 -20 Q-70 -16 -66 -2 Q-46 -10 -38 8 Z" fill="#3a3346"/>
    <path d="M14 0 Q52 -44 92 -20 Q70 -16 66 -2 Q46 -10 38 8 Z" fill="#3a3346"/>
    <path d="M-14 6 Q-40 30 -62 22 Q-40 40 -14 24 Z" fill="#2b2536"/>
    <path d="M14 6 Q40 30 62 22 Q40 40 14 24 Z" fill="#2b2536"/>
    <ellipse cx="0" cy="4" rx="20" ry="28" fill="#3a3346"/>
    <circle cx="-11" cy="-10" r="6" fill="#ffd23f" stroke="none"/><circle cx="11" cy="-10" r="6" fill="#ffd23f" stroke="none"/>
    <circle cx="-11" cy="-10" r="2.6" fill="#2b1c10" stroke="none"/><circle cx="11" cy="-10" r="2.6" fill="#2b1c10" stroke="none"/>
    <ellipse cx="0" cy="6" rx="4" ry="3" fill="#ff8fa3" stroke="none"/>
    <path d="M-7 14 l3 5 l4 -5 l4 5 l3 -5" fill="#ffffff" stroke-width="2"/>
    <path d="M-12 -28 l-4 -14 l12 10 z M12 -28 l4 -14 l-12 10 z" fill="#3a3346"/>
  </g>`;
}

function seal() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M40 68 q34 -4 42 -26 q8 20 -6 34 q-14 10 -36 8 z" fill="#8a94a3"/>
    <ellipse cx="0" cy="42" rx="62" ry="46" fill="#9aa3b2"/>
    <ellipse cx="-2" cy="54" rx="38" ry="30" fill="#dfe5ec" stroke="none"/>
    <ellipse cx="-42" cy="74" rx="16" ry="10" fill="#8a94a3" transform="rotate(30 -42 74)"/>
    <ellipse cx="26" cy="80" rx="16" ry="10" fill="#8a94a3" transform="rotate(-20 26 80)"/>
    <circle cx="-30" cy="-42" r="34" fill="#9aa3b2"/>
    <circle cx="-50" cy="-48" r="6" fill="#2b1c10" stroke="none"/><circle cx="-10" cy="-48" r="6" fill="#2b1c10" stroke="none"/>
    <circle cx="-48" cy="-50" r="2" fill="#fff" stroke="none"/><circle cx="-8" cy="-50" r="2" fill="#fff" stroke="none"/>
    <ellipse cx="-30" cy="-28" rx="18" ry="12" fill="#dfe5ec"/>
    <ellipse cx="-40" cy="-30" rx="4" ry="3" fill="#2b1c10" stroke="none"/><ellipse cx="-20" cy="-30" rx="4" ry="3" fill="#2b1c10" stroke="none"/>
    <path d="M-40 -18 h20 M-34 -18 l-3 10 M-26 -18 l0 12" fill="none" stroke-width="2" stroke-linecap="round"/>
  </g>`;
}

function dolphin() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M-90 -4 Q-46 -50 30 -34 Q72 -22 96 -46 Q86 -16 74 0 Q86 16 96 46 Q70 22 30 36 Q-46 52 -90 -4 Z" fill="#7fb6e0"/>
    <path d="M-86 0 Q-44 30 30 24 Q62 18 80 6" fill="none" stroke="#dff3ff" stroke-width="8" stroke-linecap="round"/>
    <path d="M2 -36 L8 -80 L34 -36 Z" fill="#5a96c4"/>
    <path d="M-12 34 L-34 62 L8 40 Z" fill="#5a96c4"/>
    <ellipse cx="-68" cy="6" rx="18" ry="10" fill="#a9d4f5" stroke-width="2"/>
    <circle cx="-46" cy="-10" r="6" fill="#2b1c10" stroke="none"/><circle cx="-44" cy="-12" r="2" fill="#fff" stroke="none"/>
    <path d="M-88 6 q14 12 30 4" fill="none" stroke-width="3" stroke-linecap="round"/>
  </g>`;
}

function crab() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M-36 14 q-16 -22 -40 -18 q-4 14 12 20" fill="none" stroke="#e8603c" stroke-width="9" stroke-linecap="round"/>
    <path d="M36 14 q16 -22 40 -18 q4 14 -12 20" fill="none" stroke="#e8603c" stroke-width="9" stroke-linecap="round"/>
    <path d="M-48 -30 q-2 -14 12 -18 l8 14 z" fill="#e8603c"/><path d="M48 -30 q2 -14 -12 -18 l-8 14 z" fill="#e8603c"/>
    <g fill="none" stroke="#c94a2a" stroke-width="6" stroke-linecap="round">
      <path d="M-34 40 l-26 22 l-6 22"/><path d="M-18 46 l-16 26 l-2 20"/><path d="M18 46 l16 26 l2 20"/><path d="M34 40 l26 22 l6 22"/>
    </g>
    <ellipse cx="0" cy="28" rx="48" ry="34" fill="#e8603c"/>
    <circle cx="-16" cy="12" r="8" fill="#ffffff"/><circle cx="16" cy="12" r="8" fill="#ffffff"/>
    <circle cx="-16" cy="12" r="3.6" fill="#2b1c10" stroke="none"/><circle cx="16" cy="12" r="3.6" fill="#2b1c10" stroke="none"/>
    <path d="M-12 34 q12 10 24 0" fill="none" stroke-width="2.6" stroke-linecap="round"/>
    <circle cx="-28" cy="42" r="4" fill="#c94a2a" stroke="none"/><circle cx="28" cy="42" r="4" fill="#c94a2a" stroke="none"/>
  </g>`;
}

function jellyfish() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M-34 -6 q-8 40 6 62 q6 16 -8 24 M-16 -4 q-4 44 8 66 q8 16 -4 26 M2 -4 q0 46 -4 68 q-2 16 8 24 M20 -6 q8 42 -2 64 q-6 16 6 24 M38 -10 q12 36 4 58 q-4 16 10 22" fill="none" stroke="#b07be8" stroke-width="8" stroke-linecap="round"/>
    <path d="M-64 0 q0 -66 64 -66 q64 0 64 66 q-16 -8 -24 0 q-10 -10 -20 0 q-10 -10 -20 0 q-10 -10 -20 0 q-10 -10 -20 0 q-8 -8 -24 0 z" fill="#c99af0"/>
    <circle cx="-22" cy="-34" r="6" fill="#ffffff"/><circle cx="22" cy="-34" r="6" fill="#ffffff"/>
    <circle cx="-22" cy="-34" r="2.8" fill="#2b1c10" stroke="none"/><circle cx="22" cy="-34" r="2.8" fill="#2b1c10" stroke="none"/>
    <path d="M-10 -18 q10 10 20 0" fill="none" stroke-width="2.6" stroke-linecap="round"/>
    <circle cx="-36" cy="-52" r="8" fill="#ffffff" stroke="none" opacity="0.5"/>
  </g>`;
}

function starfish() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M0 -78 L20 -28 L74 -24 L32 8 L48 62 L0 32 L-48 62 L-32 8 L-74 -24 L-20 -28 Z" fill="#ff9a4a"/>
    <g stroke="none" fill="#ffd23f"><circle cx="0" cy="-44" r="5"/><circle cx="40" cy="-18" r="5"/><circle cx="-40" cy="-18" r="5"/><circle cx="22" cy="34" r="5"/><circle cx="-22" cy="34" r="5"/></g>
    <circle cx="0" cy="-4" r="5.5" fill="#ffffff"/><circle cx="0" cy="-4" r="2.6" fill="#2b1c10" stroke="none"/>
    <path d="M-12 12 q12 8 24 0" fill="none" stroke-width="2.4" stroke-linecap="round"/>
  </g>`;
}

function snail() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M-76 76 q34 -8 76 -2 q26 2 44 -6" fill="none" stroke="#cfe3b8" stroke-width="6" stroke-linecap="round"/>
    <ellipse cx="-24" cy="60" rx="74" ry="22" fill="#d9c08a"/>
    <ellipse cx="-46" cy="46" rx="34" ry="20" fill="#e6d3a3" transform="rotate(-18 -46 46)"/>
    <circle cx="54" cy="42" r="28" fill="#d9c08a"/>
    <path d="M54 42 m0 -20 a20 20 0 1 1 -18 12 a13 13 0 1 1 12 -8" fill="none" stroke="#8a5a30" stroke-width="5" stroke-linecap="round"/>
    <path d="M62 20 L58 -2 M76 24 L84 4" fill="none" stroke-width="4" stroke-linecap="round"/>
    <circle cx="58" cy="-6" r="5" fill="#2b1c10"/><circle cx="86" cy="0" r="5" fill="#2b1c10"/>
    <circle cx="64" cy="-8" r="1.6" fill="#fff" stroke="none"/><circle cx="88" cy="-2" r="1.6" fill="#fff" stroke="none"/>
    <path d="M74 40 q8 4 12 0" fill="none" stroke-width="2.4" stroke-linecap="round"/>
  </g>`;
}

function ant() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <g fill="none" stroke="#3a2a1c" stroke-width="5" stroke-linecap="round">
      <path d="M-24 8 l-24 -26 l-12 8"/><path d="M-18 22 l-30 2 l-10 14"/><path d="M-8 32 l-18 22 l-4 18"/>
      <path d="M14 6 l26 -24 l12 8"/><path d="M20 20 l32 4 l10 14"/><path d="M12 34 l20 20 l4 18"/>
    </g>
    <ellipse cx="54" cy="62" rx="34" ry="26" fill="#4a3423" transform="rotate(-14 54 62)"/>
    <ellipse cx="14" cy="40" rx="20" ry="16" fill="#4a3423"/>
    <circle cx="-24" cy="4" r="28" fill="#4a3423"/>
    <circle cx="-36" cy="-4" r="6" fill="#ffffff"/><circle cx="-14" cy="-6" r="6" fill="#ffffff"/>
    <circle cx="-34" cy="-4" r="2.6" fill="#2b1c10" stroke="none"/><circle cx="-12" cy="-6" r="2.6" fill="#2b1c10" stroke="none"/>
    <path d="M-38 20 q-10 8 -16 4 M-20 22 q-4 10 2 16" fill="none" stroke-width="3" stroke-linecap="round"/>
    <path d="M-44 -20 q-10 -16 -24 -18 M-6 -24 q4 -18 18 -22" fill="none" stroke-width="3" stroke-linecap="round"/>
  </g>`;
}

function ladybug() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <g fill="none" stroke="#3a2a1c" stroke-width="5" stroke-linecap="round">
      <path d="M-34 -4 q-22 -8 -30 -22"/><path d="M-40 12 q-24 4 -34 18"/><path d="M-30 28 q-14 14 -16 28"/>
      <path d="M34 -4 q22 -8 30 -22"/><path d="M40 12 q24 4 34 18"/><path d="M30 28 q14 14 16 28"/>
    </g>
    <ellipse cx="0" cy="16" rx="52" ry="52" fill="#e8402f"/>
    <path d="M0 -36 v104" fill="none" stroke-width="4"/>
    <circle cx="-24" cy="-4" r="9" fill="#2b1c10" stroke="none"/><circle cx="26" cy="-4" r="9" fill="#2b1c10" stroke="none"/>
    <circle cx="-26" cy="30" r="8" fill="#2b1c10" stroke="none"/><circle cx="24" cy="30" r="8" fill="#2b1c10" stroke="none"/>
    <circle cx="-10" cy="52" r="6" fill="#2b1c10" stroke="none"/><circle cx="12" cy="52" r="6" fill="#2b1c10" stroke="none"/>
    <circle cx="0" cy="-40" r="26" fill="#2b1c10"/>
    <circle cx="-10" cy="-44" r="7" fill="#ffffff"/><circle cx="10" cy="-44" r="7" fill="#ffffff"/>
    <circle cx="-10" cy="-44" r="3" fill="#2b1c10" stroke="none"/><circle cx="10" cy="-44" r="3" fill="#2b1c10" stroke="none"/>
    <path d="M-12 -66 q-6 -18 -20 -24 M12 -66 q6 -18 20 -24" fill="none" stroke-width="4" stroke-linecap="round"/>
    <circle cx="-32" cy="-90" r="4" fill="#2b1c10"/><circle cx="32" cy="-90" r="4" fill="#2b1c10"/>
  </g>`;
}

function dragonfly() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <ellipse cx="-44" cy="-42" rx="46" ry="13" fill="#dff3ff" opacity="0.85" transform="rotate(-22 -44 -42)"/>
    <ellipse cx="44" cy="-42" rx="46" ry="13" fill="#dff3ff" opacity="0.85" transform="rotate(22 44 -42)"/>
    <ellipse cx="-40" cy="-10" rx="40" ry="11" fill="#dff3ff" opacity="0.85" transform="rotate(10 -40 -10)"/>
    <ellipse cx="40" cy="-10" rx="40" ry="11" fill="#dff3ff" opacity="0.85" transform="rotate(-10 40 -10)"/>
    <ellipse cx="0" cy="42" rx="9" ry="52" fill="#2fa8c9"/>
    <path d="M0 -4 h20 M0 18 h18 M0 40 h16 M0 60 h12" fill="none" stroke="#2b1c10" stroke-width="7" stroke-linecap="round"/>
    <path d="M0 90 l-8 16 l16 0 z" fill="#2fa8c9"/>
    <circle cx="0" cy="-42" r="20" fill="#2fa8c9"/>
    <circle cx="-12" cy="-46" r="10" fill="#ffffff"/><circle cx="12" cy="-46" r="10" fill="#ffffff"/>
    <circle cx="-11" cy="-45" r="4.4" fill="#2b1c10" stroke="none"/><circle cx="13" cy="-45" r="4.4" fill="#2b1c10" stroke="none"/>
    <path d="M-8 -22 q8 6 16 0" fill="none" stroke-width="2.4" stroke-linecap="round"/>
  </g>`;
}

function crocodile() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M72 10 L106 -10 L98 14 L106 34 Z" fill="#4f8f4a"/>
    <path d="M-28 -34 L10 -40 L22 -14 L-16 -10 Z" fill="#4f8f4a" transform="rotate(18 0 -24)"/>
    <ellipse cx="26" cy="20" rx="58" ry="30" fill="#5a9e54"/>
    <g fill="none" stroke="#2f6b2c" stroke-width="4" stroke-linecap="round">
      <path d="M6 0 l-4 18 M26 0 l-2 20 M46 2 l0 18 M64 6 l2 14"/>
    </g>
    <path d="M-28 22 L-94 10 Q-104 20 -92 30 L-28 46 Z" fill="#5a9e54"/>
    <path d="M-90 30 L-30 40 L-30 48 L-84 40 Z" fill="#f6f0c8"/>
    <path d="M-84 26 l6 8 l6 -6 l6 8 l6 -6 l6 8 l6 -6 l6 8 l6 -6" fill="#ffffff" stroke-width="2"/>
    <circle cx="-34" cy="-4" r="9" fill="#ffd23f"/><circle cx="-34" cy="-4" r="4.4" fill="#2b1c10" stroke="none"/>
    <circle cx="-46" cy="-2" r="2.4" fill="#2b1c10" stroke="none"/>
    <rect x="-14" y="40" width="18" height="22" rx="7" fill="#4f8f4a"/><rect x="30" y="44" width="18" height="20" rx="7" fill="#4f8f4a"/>
  </g>`;
}

function scorpion() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M30 20 q40 4 46 -26 q6 -30 -20 -34 q-20 -2 -22 16 q0 14 14 14" fill="none" stroke="#c98a2b" stroke-width="14" stroke-linecap="round"/>
    <circle cx="60" cy="-50" r="9" fill="#c98a2b"/>
    <path d="M60 -58 l6 -14 l4 14 z" fill="#2b1c10"/>
    <g fill="none" stroke="#a86a1c" stroke-width="6" stroke-linecap="round">
      <path d="M-18 14 l-30 -14 l-26 6"/><path d="M-16 24 l-32 4 l-22 16"/>
      <path d="M-4 34 l-18 22 l-8 24"/><path d="M14 34 l14 24 l2 24"/>
      <path d="M20 20 l32 8 l24 22"/>
    </g>
    <path d="M-22 6 q-20 -18 -40 -10 q6 18 24 16" fill="#e6a63f"/>
    <path d="M-30 4 q-16 -10 -28 -8 l-16 -10 l12 18 l-12 8 z" fill="#c98a2b"/>
    <ellipse cx="-2" cy="22" rx="30" ry="20" fill="#c98a2b"/>
    <ellipse cx="22" cy="22" rx="18" ry="14" fill="#a86a1c"/>
    <circle cx="28" cy="20" r="4" fill="#2b1c10" stroke="none"/>
  </g>`;
}

function raccoon() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M44 50 q50 4 44 -40" fill="none" stroke="#2b1c10" stroke-width="24" stroke-linecap="round"/>
    <path d="M44 50 q50 4 44 -40" fill="none" stroke="#8a94a3" stroke-width="18" stroke-linecap="round"/>
    <path d="M62 32 l10 -12 M74 18 l10 -12 M84 0 l10 -8" fill="none" stroke="#2b1c10" stroke-width="12" stroke-linecap="round"/>
    <ellipse cx="0" cy="48" rx="50" ry="42" fill="#9aa3b2"/>
    <ellipse cx="0" cy="56" rx="30" ry="28" fill="#dfe5ec" stroke="none"/>
    <circle cx="-44" cy="-64" r="18" fill="#9aa3b2"/><circle cx="44" cy="-64" r="18" fill="#9aa3b2"/>
    <circle cx="-44" cy="-64" r="9" fill="#dfe5ec" stroke="none"/><circle cx="44" cy="-64" r="9" fill="#dfe5ec" stroke="none"/>
    <circle cx="0" cy="-46" r="44" fill="#9aa3b2"/>
    <path d="M-46 -52 q46 -22 92 0 q-10 26 -46 26 q-36 0 -46 -26 z" fill="#2b2d33"/>
    <circle cx="-18" cy="-50" r="8" fill="#ffffff"/><circle cx="18" cy="-50" r="8" fill="#ffffff"/>
    <circle cx="-16" cy="-50" r="4" fill="#2b1c10" stroke="none"/><circle cx="20" cy="-50" r="4" fill="#2b1c10" stroke="none"/>
    <ellipse cx="0" cy="-28" rx="9" ry="6" fill="#2b1c10" stroke="none"/>
    <path d="M0 -22 v4 M0 -18 q-8 7 -14 0 M0 -18 q8 7 14 0" fill="none" stroke-width="2.4" stroke-linecap="round"/>
    <ellipse cx="-26" cy="90" rx="16" ry="9" fill="#2b2d33"/><ellipse cx="26" cy="90" rx="16" ry="9" fill="#2b2d33"/>
  </g>`;
}

function sloth() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M44 70 q34 4 32 -34" fill="none" stroke="#8a6a4a" stroke-width="16" stroke-linecap="round"/>
    <ellipse cx="0" cy="42" rx="50" ry="50" fill="#a88460"/>
    <ellipse cx="0" cy="44" rx="30" ry="36" fill="#e6d3b8" stroke="none"/>
    <path d="M-44 42 q-28 -10 -22 -40 q4 -18 22 -12 q14 6 6 22" fill="#a88460"/>
    <path d="M44 42 q28 -10 22 -40 q-4 -18 -22 -12 q-14 6 -6 22" fill="#a88460"/>
    <path d="M-52 -22 l-8 -16 M-44 -28 l-4 -18 M52 -22 l8 -16 M44 -28 l4 -18" fill="none" stroke="#2b1c10" stroke-width="4" stroke-linecap="round"/>
    <circle cx="0" cy="-42" r="40" fill="#a88460"/>
    <path d="M-34 -50 q34 -22 68 0 q-6 10 -14 12 q-20 -8 -40 0 q-8 -2 -14 -12 z" fill="#2b2d33"/>
    <circle cx="-16" cy="-48" r="6" fill="#2b1c10" stroke="none"/><circle cx="16" cy="-48" r="6" fill="#2b1c10" stroke="none"/>
    <circle cx="-14" cy="-50" r="2" fill="#fff" stroke="none"/><circle cx="18" cy="-50" r="2" fill="#fff" stroke="none"/>
    <ellipse cx="0" cy="-24" rx="10" ry="8" fill="#2b1c10" stroke="none"/>
    <path d="M0 -16 q-10 10 -18 2 M0 -16 q10 10 18 2" fill="none" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M-28 88 v10 h-14 M-28 98 h14 M28 88 v10 h-14 M28 98 h14" fill="none" stroke="#6b4f36" stroke-width="7" stroke-linecap="round"/>
  </g>`;
}

function goat() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M46 32 q26 -8 20 -30 q-14 8 -12 20 z" fill="#f4f6fb"/>
    <rect x="-38" y="60" width="14" height="32" rx="7" fill="#e8ebf2"/><rect x="-14" y="60" width="14" height="32" rx="7" fill="#f4f6fb"/>
    <rect x="18" y="60" width="14" height="32" rx="7" fill="#e8ebf2"/><rect x="40" y="60" width="14" height="32" rx="7" fill="#f4f6fb"/>
    <rect x="-40" y="88" width="18" height="9" rx="4" fill="#2b1c10"/><rect x="16" y="88" width="18" height="9" rx="4" fill="#2b1c10"/>
    <ellipse cx="8" cy="36" rx="50" ry="36" fill="#f4f6fb"/>
    <ellipse cx="30" cy="34" rx="18" ry="14" fill="#2b2d33" stroke="none"/>
    <ellipse cx="-10" cy="42" rx="14" ry="11" fill="#2b2d33" stroke="none"/>
    <path d="M-36 -74 q-16 -16 -34 -12 q6 16 22 20 z" fill="#c9a26a"/>
    <path d="M-6 -78 q10 -18 26 -20 q-2 16 -14 24 z" fill="#c9a26a"/>
    <ellipse cx="-22" cy="-42" rx="28" ry="30" fill="#f4f6fb" transform="rotate(-14 -22 -42)"/>
    <ellipse cx="-46" cy="-24" rx="14" ry="10" fill="#ffb3c1"/>
    <circle cx="-42" cy="-26" r="2.6" fill="#2b1c10" stroke="none"/><circle cx="-50" cy="-24" r="2.6" fill="#2b1c10" stroke="none"/>
    <circle cx="-24" cy="-48" r="5" fill="#2b1c10" stroke="none"/><circle cx="-22" cy="-50" r="1.8" fill="#fff" stroke="none"/>
    <path d="M-34 -12 q-2 16 8 20" fill="none" stroke-width="4" stroke-linecap="round"/>
  </g>`;
}

function donkey() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M46 34 q34 6 30 -30" fill="none" stroke="#8a6a4a" stroke-width="9" stroke-linecap="round"/>
    <circle cx="78" cy="12" r="8" fill="#3a2a1c"/>
    <rect x="-38" y="58" width="15" height="34" rx="6" fill="#9a7a5a"/><rect x="-14" y="58" width="15" height="34" rx="6" fill="#8a6a4a"/>
    <rect x="20" y="58" width="15" height="34" rx="6" fill="#9a7a5a"/><rect x="42" y="58" width="15" height="34" rx="6" fill="#8a6a4a"/>
    <rect x="-40" y="88" width="19" height="9" rx="4" fill="#2b2d33"/><rect x="18" y="88" width="19" height="9" rx="4" fill="#2b2d33"/>
    <ellipse cx="10" cy="36" rx="52" ry="36" fill="#9a7a5a"/>
    <ellipse cx="10" cy="48" rx="30" ry="22" fill="#d9c7b0" stroke="none"/>
    <path d="M-46 -62 L-14 -72 L4 6 L-38 16 Z" fill="#9a7a5a"/>
    <path d="M-52 -56 q-14 28 0 52" fill="none" stroke="#3a2a1c" stroke-width="12" stroke-linecap="round"/>
    <path d="M-58 -70 L-70 -110 L-40 -84 Z" fill="#9a7a5a"/><path d="M-36 -82 L-24 -112 L-14 -80 Z" fill="#9a7a5a"/>
    <ellipse cx="-44" cy="-72" rx="30" ry="22" fill="#9a7a5a"/>
    <ellipse cx="-68" cy="-60" rx="16" ry="12" fill="#d9c7b0"/>
    <circle cx="-76" cy="-60" r="2.4" fill="#2b1c10" stroke="none"/>
    <circle cx="-44" cy="-78" r="5" fill="#2b1c10" stroke="none"/><circle cx="-42" cy="-80" r="1.8" fill="#fff" stroke="none"/>
    <path d="M-40 -96 l-2 -12 M-28 -98 l2 -12" fill="none" stroke="#3a2a1c" stroke-width="5" stroke-linecap="round"/>
  </g>`;
}

function llama() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M48 26 q22 -6 18 -28 q-12 8 -10 18" fill="#f1e3cf"/>
    <rect x="-36" y="56" width="14" height="36" rx="6" fill="#e6d3b8"/><rect x="-12" y="56" width="14" height="36" rx="6" fill="#f1e3cf"/>
    <rect x="20" y="56" width="14" height="36" rx="6" fill="#e6d3b8"/><rect x="42" y="56" width="14" height="36" rx="6" fill="#f1e3cf"/>
    <rect x="-38" y="88" width="18" height="9" rx="4" fill="#8a6a4a"/><rect x="18" y="88" width="18" height="9" rx="4" fill="#8a6a4a"/>
    <ellipse cx="8" cy="30" rx="52" ry="38" fill="#f1e3cf"/>
    <g fill="none" stroke="#d9c7b0" stroke-width="5" stroke-linecap="round">
      <path d="M-16 4 q4 22 0 40"/><path d="M8 2 q4 24 0 44"/><path d="M32 6 q4 20 0 38"/>
    </g>
    <path d="M-44 42 q-10 -32 -8 -72 q0 -18 16 -18 q16 0 16 18 l-2 72 z" fill="#f1e3cf"/>
    <path d="M-44 42 q-10 -32 -8 -72 q0 -18 16 -18 q16 0 16 18 l-2 72 z" fill="#f1e3cf"/>
    <ellipse cx="-36" cy="-64" rx="28" ry="24" fill="#f1e3cf"/>
    <ellipse cx="-58" cy="-52" rx="12" ry="10" fill="#e6d3b8"/>
    <circle cx="-64" cy="-54" r="2.4" fill="#2b1c10" stroke="none"/>
    <circle cx="-42" cy="-70" r="5" fill="#2b1c10" stroke="none"/><circle cx="-40" cy="-72" r="1.8" fill="#fff" stroke="none"/>
    <path d="M-52 -86 l-6 -24 l16 20 z M-30 -88 l2 -24 l8 22 z" fill="#e6d3b8"/>
  </g>`;
}

function peacock() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <g stroke="#2b1c10" stroke-width="17" stroke-linecap="round">
      <path d="M0 40 Q-56 10 -70 -40"/><path d="M0 40 Q-32 -6 -34 -62"/><path d="M0 40 Q-8 -16 0 -76"/>
      <path d="M0 40 Q16 -14 34 -60"/><path d="M0 40 Q44 2 68 -38"/><path d="M0 40 Q62 34 96 -4"/><path d="M0 40 Q-62 36 -94 2"/>
    </g>
    <g fill="none" stroke="#2fa86b" stroke-width="12" stroke-linecap="round">
      <path d="M0 40 Q-56 10 -70 -40"/><path d="M0 40 Q-32 -6 -34 -62"/><path d="M0 40 Q-8 -16 0 -76"/>
      <path d="M0 40 Q16 -14 34 -60"/><path d="M0 40 Q44 2 68 -38"/><path d="M0 40 Q62 34 96 -4"/><path d="M0 40 Q-62 36 -94 2"/>
    </g>
    <g fill="#2b6fd6" stroke-width="2"><circle cx="-70" cy="-42" r="13"/><circle cx="-34" cy="-64" r="13"/><circle cx="0" cy="-78" r="13"/><circle cx="34" cy="-62" r="13"/><circle cx="68" cy="-40" r="13"/><circle cx="96" cy="-4" r="13"/><circle cx="-94" cy="2" r="13"/></g>
    <g fill="#ffd23f" stroke="none"><circle cx="-70" cy="-42" r="6"/><circle cx="-34" cy="-64" r="6"/><circle cx="0" cy="-78" r="6"/><circle cx="34" cy="-62" r="6"/><circle cx="68" cy="-40" r="6"/><circle cx="96" cy="-4" r="6"/><circle cx="-94" cy="2" r="6"/></g>
    <ellipse cx="0" cy="58" rx="30" ry="34" fill="#2b6fd6"/>
    <circle cx="0" cy="26" r="22" fill="#2b6fd6"/>
    <circle cx="0" cy="28" r="12" fill="#fff8e7"/>
    <circle cx="-6" cy="24" r="3" fill="#2b1c10" stroke="none"/>
    <path d="M0 20 l0 14 l8 4" fill="#ffd23f"/>
    <path d="M-14 6 l-6 -14 l12 2 z M2 4 l4 -16 l8 12 z M14 8 l10 -12 l0 14 z" fill="#2b6fd6"/>
    <path d="M-10 92 v8 h-10 M10 92 v8 h10" fill="none" stroke="#e6a63f" stroke-width="5" stroke-linecap="round"/>
  </g>`;
}

function swan() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M44 34 q34 2 30 -28 q-16 10 -14 22 q-8 -6 -16 -2 z" fill="#f4f6fb"/>
    <ellipse cx="0" cy="40" rx="62" ry="40" fill="#f4f6fb"/>
    <path d="M-20 30 q28 28 54 4 q-22 34 -54 12 z" fill="#dfe5ec" stroke-width="2.5"/>
    <path d="M60 26 q-8 -20 -18 -44 q-10 -24 4 -42 q14 -16 30 -2 q12 12 2 26" fill="none" stroke="#2b1c10" stroke-width="22" stroke-linecap="round"/>
    <path d="M60 26 q-8 -20 -18 -44 q-10 -24 4 -42 q14 -16 30 -2 q12 12 2 26" fill="none" stroke="#f4f6fb" stroke-width="16" stroke-linecap="round"/>
    <circle cx="80" cy="-34" r="14" fill="#f4f6fb"/>
    <path d="M92 -34 l22 6 l-22 10 z" fill="#ff9a2b"/>
    <circle cx="74" cy="-36" r="4.4" fill="#2b1c10" stroke="none"/><circle cx="75" cy="-38" r="1.6" fill="#fff" stroke="none"/>
  </g>`;
}

function flamingo() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M-10 44 q-18 20 -10 46" fill="none" stroke="#ff7fa6" stroke-width="9" stroke-linecap="round"/>
    <path d="M-20 92 h-14 M-20 90 l-12 6 M8 44 v46 l14 0 M8 90 l12 6" fill="none" stroke="#ff7fa6" stroke-width="8" stroke-linecap="round"/>
    <ellipse cx="0" cy="26" rx="52" ry="40" fill="#ff9ab8"/>
    <path d="M20 20 q28 26 48 2 q-22 30 -48 10 z" fill="#ff7fa6" stroke-width="2.5"/>
    <path d="M46 14 q2 -36 -6 -66 q-6 -24 6 -38 q14 -12 22 2" fill="none" stroke="#2b1c10" stroke-width="20" stroke-linecap="round"/>
    <path d="M46 14 q2 -36 -6 -66 q-6 -24 6 -38 q14 -12 22 2" fill="none" stroke="#ff9ab8" stroke-width="14" stroke-linecap="round"/>
    <circle cx="70" cy="-94" r="13" fill="#ff9ab8"/>
    <path d="M80 -96 l26 10 l-24 8 l-7 -6 z" fill="#ffd23f"/>
    <path d="M82 -84 l20 6 l-18 -10 z" fill="#2b1c10" stroke="none"/>
    <circle cx="66" cy="-98" r="4" fill="#2b1c10" stroke="none"/><circle cx="67" cy="-100" r="1.5" fill="#fff" stroke="none"/>
  </g>`;
}

function eagle() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <path d="M-8 10 Q-44 -34 -96 -22 Q-74 -10 -70 4 Q-48 -4 -40 14 Q-22 6 -6 26 Z" fill="#7a5a3a"/>
    <path d="M8 10 Q44 -34 96 -22 Q74 -10 70 4 Q48 -4 40 14 Q22 6 6 26 Z" fill="#7a5a3a"/>
    <g fill="none" stroke="#5a3f26" stroke-width="4" stroke-linecap="round">
      <path d="M-46 -8 l-16 8 M-66 -14 l-14 10 M-24 -6 l-14 12 M46 -8 l16 8 M66 -14 l14 10 M24 -6 l14 12"/>
    </g>
    <ellipse cx="0" cy="28" rx="30" ry="46" fill="#7a5a3a"/>
    <ellipse cx="0" cy="40" rx="18" ry="30" fill="#e6d3b8" stroke="none""/>
    <path d="M-22 68 v10 h-14 M-22 78 h12 M22 68 v10 h14 M22 78 h-12" fill="none" stroke="#ffd23f" stroke-width="6" stroke-linecap="round"/>
    <circle cx="0" cy="-42" r="32" fill="#fff8e7"/>
    <path d="M-12 -44 q10 -12 22 -2" fill="none" stroke="#2b1c10" stroke-width="4" stroke-linecap="round"/>
    <circle cx="-10" cy="-52" r="5" fill="#2b1c10" stroke="none"/><circle cx="8" cy="-54" r="5" fill="#2b1c10" stroke="none"/>
    <path d="M-10 -38 L10 -38 L6 -14 L-6 -14 Z" fill="#ffd23f"/>
    <path d="M-8 -28 l6 6 l6 -8 l-2 -8" fill="none" stroke="#2b1c10" stroke-width="2.6" stroke-linecap="round"/>
  </g>`;
}

function turkey() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <g fill="#c98a2b" stroke-width="2.5">
      <path d="M40 34 Q68 -16 58 -62 Q40 -26 48 30 Z"/>
      <path d="M30 24 Q40 -34 22 -76 Q16 -34 32 18 Z"/>
      <path d="M14 16 Q8 -40 -14 -78 Q-8 -30 10 10 Z"/>
      <path d="M0 8 Q-24 -36 -50 -62 Q-34 -16 -4 6 Z"/>
    </g>
    <g fill="#e8402f" stroke="none">
      <circle cx="58" cy="-62" r="7"/><circle cx="22" cy="-76" r="7"/><circle cx="-14" cy="-78" r="7"/><circle cx="-50" cy="-62" r="7"/>
    </g>
    <ellipse cx="0" cy="40" rx="42" ry="46" fill="#7a4a2a"/>
    <ellipse cx="0" cy="46" rx="26" ry="34" fill="#a8703f" stroke="none"/>
    <ellipse cx="-32" cy="34" rx="12" ry="24" fill="#5a3420" transform="rotate(14 -32 34)"/><ellipse cx="32" cy="34" rx="12" ry="24" fill="#5a3420" transform="rotate(-14 32 34)"/>
    <circle cx="0" cy="-36" r="26" fill="#7a4a2a"/>
    <path d="M-18 -48 q2 -16 14 -14 q-2 12 4 16 z" fill="#e8402f"/>
    <path d="M-8 -32 q8 6 16 0 l4 14 l-12 4 z" fill="#ffd23f"/>
    <circle cx="-8" cy="-42" r="4.6" fill="#2b1c10" stroke="none"/><circle cx="-7" cy="-44" r="1.6" fill="#fff" stroke="none"/>
    <path d="M-12 84 v10 M-12 94 l-12 6 M-12 94 l10 6 M12 84 v10 M12 94 l-12 6 M12 94 l10 6" fill="none" stroke="#e6a63f" stroke-width="6" stroke-linecap="round"/>
  </g>`;
}

function hamster() {
  return `<g stroke="#2b1c10" stroke-width="3" stroke-linejoin="round">
    <circle cx="-38" cy="-108" r="14" fill="#e6a65c"/><circle cx="38" cy="-108" r="14" fill="#e6a65c"/>
    <circle cx="-38" cy="-108" r="7" fill="#ffb3c1" stroke="none"/><circle cx="38" cy="-108" r="7" fill="#ffb3c1" stroke="none"/>
    <ellipse cx="0" cy="38" rx="54" ry="50" fill="#f1b96f"/>
    <ellipse cx="0" cy="48" rx="36" ry="36" fill="#fff3e0" stroke="none"/>
    <ellipse cx="-26" cy="92" rx="18" ry="10" fill="#ffb3c1"/><ellipse cx="26" cy="92" rx="18" ry="10" fill="#ffb3c1"/>
    <ellipse cx="0" cy="-40" rx="46" ry="40" fill="#f1b96f"/>
    <ellipse cx="-30" cy="-14" rx="22" ry="20" fill="#fff3e0"/><ellipse cx="30" cy="-14" rx="22" ry="20" fill="#fff3e0"/>
    <path d="M-50 -22 q-10 8 -16 2 M50 -22 q10 8 16 2" fill="none" stroke-width="2.6" stroke-linecap="round"/>
    <circle cx="-18" cy="-52" r="7" fill="#2b1c10" stroke="none"/><circle cx="18" cy="-52" r="7" fill="#2b1c10" stroke="none"/>
    <circle cx="-16" cy="-54" r="2.4" fill="#fff" stroke="none"/><circle cx="20" cy="-54" r="2.4" fill="#fff" stroke="none"/>
    <ellipse cx="0" cy="-36" rx="6" ry="4.4" fill="#ff8fa3" stroke-width="2"/>
    <path d="M-8 -26 h16 v8 h-16 z" fill="#ffffff" stroke-width="2"/>
    <path d="M0 -30 v4 M0 -26 q-8 7 -14 0 M0 -26 q8 7 14 0" fill="none" stroke-width="2.4" stroke-linecap="round"/>
    <ellipse cx="0" cy="-70" rx="18" ry="7" fill="#fff3e0" stroke="none"/>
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
  lion: { label: "a lion", draw: lion },
  tiger: { label: "a tiger", draw: tiger },
  elephant: { label: "an elephant", draw: elephant },
  monkey: { label: "a monkey", draw: monkey },
  zebra: { label: "a zebra", draw: zebra },
  panda: { label: "a panda", draw: panda },
  bear: { label: "a bear", draw: bear },
  rabbit: { label: "a rabbit", draw: rabbit },
  fox: { label: "a fox", draw: fox },
  wolf: { label: "a wolf", draw: wolf },
  horse: { label: "a horse", draw: horse },
  cow: { label: "a cow", draw: cow },
  pig: { label: "a pig", draw: pig },
  sheep: { label: "a sheep", draw: sheep },
  chicken: { label: "a chicken", draw: chicken },
  duck: { label: "a duck", draw: duck },
  frog: { label: "a frog", draw: frog },
  snake: { label: "a snake", draw: snake },
  turtle: { label: "a turtle", draw: turtle },
  fish: { label: "a fish", draw: fish },
  shark: { label: "a shark", draw: shark },
  whale: { label: "a whale", draw: whale },
  octopus: { label: "an octopus", draw: octopus },
  owl: { label: "an owl", draw: owl },
  bee: { label: "a bee", draw: bee },
  butterfly: { label: "a butterfly", draw: butterfly },
  spider: { label: "a spider", draw: spider },
  parrot: { label: "a parrot", draw: parrot },
  mouse: { label: "a mouse", draw: mouse },
  kangaroo: { label: "a kangaroo", draw: kangaroo },
  koala: { label: "a koala", draw: koala },
  hippo: { label: "a hippo", draw: hippo },
  rhino: { label: "a rhino", draw: rhino },
  camel: { label: "a camel", draw: camel },
  gorilla: { label: "a gorilla", draw: gorilla },
  deer: { label: "a deer", draw: deer },
  squirrel: { label: "a squirrel", draw: squirrel },
  hedgehog: { label: "a hedgehog", draw: hedgehog },
  bat: { label: "a bat", draw: bat },
  seal: { label: "a seal", draw: seal },
  dolphin: { label: "a dolphin", draw: dolphin },
  crab: { label: "a crab", draw: crab },
  jellyfish: { label: "a jellyfish", draw: jellyfish },
  starfish: { label: "a starfish", draw: starfish },
  snail: { label: "a snail", draw: snail },
  ant: { label: "an ant", draw: ant },
  ladybug: { label: "a ladybug", draw: ladybug },
  dragonfly: { label: "a dragonfly", draw: dragonfly },
  crocodile: { label: "a crocodile", draw: crocodile },
  scorpion: { label: "a scorpion", draw: scorpion },
  raccoon: { label: "a raccoon", draw: raccoon },
  sloth: { label: "a sloth", draw: sloth },
  goat: { label: "a goat", draw: goat },
  donkey: { label: "a donkey", draw: donkey },
  llama: { label: "a llama", draw: llama },
  peacock: { label: "a peacock", draw: peacock },
  swan: { label: "a swan", draw: swan },
  flamingo: { label: "a flamingo", draw: flamingo },
  eagle: { label: "an eagle", draw: eagle },
  turkey: { label: "a turkey", draw: turkey },
  hamster: { label: "a hamster", draw: hamster },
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
  ["lion", /\blion\b/],
  ["tiger", /\btiger\b/],
  ["elephant", /\belephant\b/],
  ["monkey", /\b(monkey|chimpanzee|chimp)\b/],
  ["zebra", /\bzebra\b/],
  ["panda", /\bpanda\b/],
  ["bear", /\bbear\b/],
  ["rabbit", /\b(rabbit|bunny)\b/],
  ["fox", /\bfox\b/],
  ["wolf", /\bwolf\b/],
  ["horse", /\b(horse|pony)\b/],
  ["cow", /\bcow\b/],
  ["pig", /\b(pig|piggy)\b/],
  ["sheep", /\b(sheep|lamb)\b/],
  ["chicken", /\b(chicken|hen|rooster)\b/],
  ["duck", /\bduck\b/],
  ["frog", /\b(frog|toad)\b/],
  ["snake", /\b(snake|serpent)\b/],
  ["turtle", /\b(turtle|tortoise)\b/],
  ["fish", /\b(fish|goldfish)\b/],
  ["shark", /\bshark\b/],
  ["whale", /\bwhale\b/],
  ["octopus", /\boctopus\b/],
  ["owl", /\bowl\b/],
  ["bee", /\b(bee|honeybee|bumblebee)\b/],
  ["butterfly", /\bbutterfly\b/],
  ["spider", /\bspider\b/],
  ["parrot", /\b(parrot|macaw)\b/],
  ["mouse", /\b(mouse|mice)\b/],
  ["kangaroo", /\bkangaroo\b/],
  ["koala", /\bkoala\b/],
  ["hippo", /\b(hippo|hippopotamus)\b/],
  ["rhino", /\b(rhino|rhinoceros)\b/],
  ["camel", /\bcamel\b/],
  ["gorilla", /\bgorilla\b/],
  ["deer", /\b(deer|fawn)\b/],
  ["squirrel", /\bsquirrel\b/],
  ["hedgehog", /\bhedgehog\b/],
  ["bat", /\bbat\b/],
  ["seal", /\bseal\b/],
  ["dolphin", /\bdolphin\b/],
  ["crab", /\bcrab\b/],
  ["jellyfish", /\bjellyfish\b/],
  ["starfish", /\b(starfish|sea star)\b/],
  ["snail", /\bsnail\b/],
  ["ant", /\bant\b/],
  ["ladybug", /\b(ladybug|ladybird)\b/],
  ["dragonfly", /\bdragonfly\b/],
  ["crocodile", /\b(crocodile|alligator|croc)\b/],
  ["scorpion", /\bscorpion\b/],
  ["raccoon", /\b(raccoon|racoon)\b/],
  ["sloth", /\bsloth\b/],
  ["goat", /\bgoat\b/],
  ["donkey", /\b(donkey|burro)\b/],
  ["llama", /\b(llama|alpaca)\b/],
  ["peacock", /\b(peacock|peafowl)\b/],
  ["swan", /\bswan\b/],
  ["flamingo", /\bflamingo\b/],
  ["eagle", /\beagle\b/],
  ["turkey", /\bturkey\b/],
  ["hamster", /\bhamster\b/],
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
    if (key === "bear" && keys.includes("panda")) continue;
    if (key === "seal" && keys.includes("jellyfish")) continue;
    if (key === "ant" && (keys.includes("elephant") || keys.includes("kangaroo"))) continue;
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
  const canDrawAlone = verb === "draw" || verb === "paint" || verb === "sketch" || verb === "generate";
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
