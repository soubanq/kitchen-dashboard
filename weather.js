'use strict';
// Shared with the TV dashboard: weather pictures, colours taken from artwork, and rain and snow over the photo.
const CLOUD = '<path d="M14 37a8 8 0 0 1-.6-16A11.500 11.500 0 0 1 35.500 20.500 8.300 8.300 0 0 1 35 37z" fill="#fff"/>';
const SMALL_CLOUD = '<path d="M14 31a8 8 0 0 1-.6-16A11.500 11.500 0 0 1 35.500 14.500 8.300 8.300 0 0 1 35 31z" fill="#fff"/>';
const line = (d, c) => `<path d="${d}" stroke="${c}" stroke-width="3" stroke-linecap="round" fill="none"/>`;
const MOON = '<path d="M31 6.500A17.500 17.500 0 1 0 41.500 30 14.500 14.500 0 0 1 31 6.500z" fill="#e9edf5"/>';
const ART = {
  sun: '<circle cx="24" cy="24" r="9.500" fill="#ffd05c"/>' + line('M24 4v4M24 40v4M4 24h4M40 24h4M9.900 9.900l2.800 2.800M35.300 35.300l2.800 2.800M9.900 38.100l2.800-2.800M35.300 12.700l2.800-2.800', '#ffd05c'),
  moon: MOON,
  partSun: '<circle cx="33" cy="15" r="8.500" fill="#ffd05c"/>' + CLOUD,
  partMoon: '<g transform="translate(21 1) scale(.5)">' + MOON + '</g>' + CLOUD,
  cloud: CLOUD,
  fog: SMALL_CLOUD + line('M9 37h30M14 43h20', '#cfd8e0'),
  rain: SMALL_CLOUD + line('M16 36l-2 6M25 36l-2 6M34 36l-2 6', '#7cc4f5'),
  snow: SMALL_CLOUD + line('M15 37v.1M24 37v.1M33 37v.1M19.500 43v.1M28.500 43v.1', '#fff'),
  storm: SMALL_CLOUD + '<path d="M26 28l-8 10h5l-2 8 9-11h-5.500l3-7z" fill="#ffd05c"/>'
};
function describe(code, day) { // WMO weather codes
  if (code === 0) return ['Clear', day ? 'sun' : 'moon'];
  if (code === 1) return ['Mostly clear', day ? 'partSun' : 'partMoon'];
  if (code === 2) return ['Partly cloudy', day ? 'partSun' : 'partMoon'];
  if (code === 3) return ['Cloudy', 'cloud'];
  if (code === 45 || code === 48) return ['Fog', 'fog'];
  if (code >= 51 && code <= 55) return ['Drizzle', 'rain'];
  if (code === 56 || code === 57 || code === 66 || code === 67) return ['Freezing rain', 'rain'];
  if (code >= 61 && code <= 65) return [code === 65 ? 'Heavy rain' : 'Rain', 'rain'];
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return ['Snow', 'snow'];
  if (code >= 80 && code <= 82) return ['Showers', 'rain'];
  if (code >= 95) return ['Thunderstorms', 'storm'];
  return ['', 'cloud'];
}
// The most characteristic colour in some pixels: its average, weighted towards the colourful parts.
function mainColour(ctx, w, h) {
  const d = ctx.getImageData(0, 0, w, h).data;
  let r = 0, g = 0, b = 0, total = 0;
  for (let i = 0; i < d.length; i += 4) {
    const max = Math.max(d[i], d[i + 1], d[i + 2]), min = Math.min(d[i], d[i + 1], d[i + 2]);
    const weight = (d[i + 3] / 255) * (.02 + (max - min) / 255);
    r += d[i] * weight; g += d[i + 1] * weight; b += d[i + 2] * weight; total += weight;
  }
  return total ? toHsl(r / total, g / total, b / total) : [205, 0, .5];
}
function toHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), c = max - min, l = (max + min) / 2;
  if (!c) return [205, 0, l];
  const h = max === r ? ((g - b) / c + 6) % 6 : max === g ? (b - r) / c + 2 : (r - g) / c + 4;
  return [h * 60, c / (1 - Math.abs(2 * l - 1)), l];
}
function rgb(h, s, l) { // as "r,g,b", for use inside rgba()
  const f = n => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return [f(0), f(8), f(4)].join(',');
}


const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const wrap = (n, size) => ((n % size) + size) % size;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const W = 720, H = 540;
function sprite(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  return c;
}
function glow(rgb, size, stops) {
  return sprite(size, size, (c, w) => {
    const g = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    stops.forEach(([at, a]) => g.addColorStop(at, `rgba(${rgb},${a})`));
    c.fillStyle = g;
    c.fillRect(0, 0, w, w);
  });
}
const FLAKE = glow('255,255,255', 24, [[0, 1], [.35, .85], [1, 0]]);
const SUN = glow('255,226,160', 256, [[0, .9], [.25, .4], [1, 0]]);
const CLOUD_BANK = glow('226,233,238', 128, [[0, .95], [.5, .5], [1, 0]]);
const DROP = sprite(20, 26, c => {
  const g = c.createLinearGradient(0, 2, 0, 24);
  g.addColorStop(0, 'rgba(10,20,30,.05)'); g.addColorStop(.35, 'rgba(10,20,30,.32)'); g.addColorStop(.65, 'rgba(255,255,255,.14)'); g.addColorStop(1, 'rgba(255,255,255,.6)');
  c.fillStyle = g;
  c.beginPath(); c.ellipse(10, 14, 7.500, 10, 0, 0, 7); c.fill();
  c.fillStyle = 'rgba(255,255,255,.9)';
  c.beginPath(); c.arc(7.500, 9.500, 1.300, 0, 7); c.fill();
});
function drawRain(c, s, t) {
  const slope = clamp(s.wind / 110, 0, .5);
  c.strokeStyle = '#dcebf7';
  c.lineCap = 'round';
  for (let layer = 0; layer < 3; layer++) {
    const fall = 420 + 230 * layer, len = 9 + 9 * layer;
    c.globalAlpha = .16 + .11 * layer;
    c.lineWidth = .7 + .35 * layer;
    c.beginPath();
    for (let i = 0, n = Math.round(50 * s.rain); i < n; i++) {
      const id = i + layer * 200, way = hash(id) * (H + 60) + t * fall * (.9 + .2 * hash(id + .4));
      const y = way % (H + 60) - 30, turn = Math.floor(way / (H + 60)) % 9973;
      const x = hash(id * 1.700 + turn) * W * 1.300 - W * .15 - y * slope;
      c.moveTo(x, y); c.lineTo(x - len * slope, y + len);
    }
    c.stroke();
  }
  for (let i = 0, n = Math.round(30 * s.rain); i < n; i++) { // drops on the glass: gather, then run
    const life = 7 + 9 * hash(i + .6), way = t / life + hash(i + .9), u = way % 1, turn = Math.floor(way) % 9973;
    const top = hash(i * 3.100 + turn + .2) * H * .7, x = hash(i * 2.300 + turn) * W;
    const run = u > .55 ? Math.pow((u - .55) / .45, 2) * H * .45 : 0;
    const size = (.35 + .5 * hash(i + .8)) * Math.min(1, u / .3);
    c.globalAlpha = .75 * Math.min(1, (1 - u) / .12);
    if (run > 4) {
      c.fillStyle = 'rgba(255,255,255,.13)';
      c.fillRect(x - 1, top, 2, run);
    }
    c.drawImage(DROP, x - 10 * size, top + run - 13 * size, 20 * size, 26 * size);
  }
}



// What the sky is doing. PREVIEWS are the ones you can play from Settings.
const PREVIEWS = { Rain: 65, Snow: 75, Fog: 45, Storm: 95, Sunshine: 0, Stars: 0, Sunset: 2 };
let sky = null, preview = null, previewEnds = 0;
function scene() {
  const s = { rain: 0, snow: 0, fog: 0, storm: 0, sun: 0, stars: 0, gold: 0, night: 0, wind: 0 };
  if (preview && Date.now() > previewEnds) preview = null;
  let code, day;
  if (preview) {
    code = PREVIEWS[preview]; day = preview !== 'Stars';
    s.wind = preview === 'Storm' ? 45 : 12;
    s.gold = preview === 'Sunset' ? 1 : 0;
    s.night = preview === 'Stars' ? 1 : 0;
  } else if (sky) {
    code = sky.code; day = sky.day; s.wind = sky.wind;
    const d = new Date(), now = d.getHours() * 60 + d.getMinutes(), near = at => clamp(1 - Math.abs(now - at) / 50, 0, 1);
    s.gold = Math.max(near(sky.sunrise + 10), near(sky.sunset - 10)) * (code >= 3 ? .4 : 1);
    s.night = clamp(Math.max(now - sky.sunset - 20, sky.sunrise - 20 - now) / 40, 0, 1);
  } else return s;
  const RAIN = { 51: .3, 53: .3, 55: .35, 56: .3, 57: .3, 61: .45, 63: .7, 65: 1, 66: .45, 67: 1, 80: .45, 81: .7, 82: 1 };
  const SNOW = { 71: .4, 73: .7, 75: 1, 77: .4, 85: .4, 86: 1 };
  s.rain = code >= 95 ? 1 : RAIN[code] || 0;
  s.snow = SNOW[code] || 0;
  s.storm = code >= 95 ? 1 : 0;
  s.fog = code === 45 || code === 48 ? 1 : 0;
  if (code === 0 || code === 1) { if (day) s.sun = 1; else s.stars = 1; }
  return s;
}
function drawSky(c, s, t) {
  c.clearRect(0, 0, W, H);
  if (s.sun) {
    c.globalAlpha = .42 + .06 * Math.sin(t * .25);
    c.drawImage(SUN, W - 420, -300, 660, 660);
  }
  if (s.stars) {
    c.fillStyle = '#fff';
    for (let i = 0; i < 50; i++) {
      const y = hash(i + .3) * H * .42, r = 1 + hash(i + .7);
      c.globalAlpha = (1 - y / (H * .45)) * (.35 + .35 * Math.sin(t * (.4 + hash(i)) + i));
      c.fillRect(hash(i + .5) * W, y, r, r);
    }
  }
  if (s.rain) drawRain(c, s, t);
  for (let i = 0, n = Math.round(110 * s.snow); i < n; i++) {
    const deep = .25 + .75 * hash(i), r = 4 + 9 * deep * deep;
    const y = wrap(hash(i + .1) * H + t * (16 + 42 * deep), H + 24) - 12;
    const x = wrap(hash(i + .2) * W + t * s.wind * .5 * deep + Math.sin(t * .6 + i) * 16 * deep, W + 24) - 12;
    c.globalAlpha = .4 + .6 * deep;
    c.drawImage(FLAKE, x - r / 2, y - r / 2, r, r);
  }
  if (s.storm) { // one soft glow at a time, well apart: never a strobe
    const slot = Math.floor(t / 24), since = t - slot * 24 - hash(slot % 9973) * 18;
    if (since > 0 && since < 1.6) {
      c.globalAlpha = .3 * Math.min(1, since * 8) * Math.exp(-since * 2.600);
      c.fillStyle = '#dfe9ff';
      c.fillRect(0, 0, W, H);
    }
  }
  c.globalAlpha = 1;
}
/** Snow lying along the top of each widget. */
function drawDrifts(canvas, widgets, depth) {
  const k = 2, c = canvas.getContext('2d'), w = canvas.clientWidth, h = canvas.clientHeight, corner = 24;
  canvas.width = w * k; canvas.height = h * k;
  c.scale(k, k);
  widgets.forEach(({ x, y: edge, width }) => {
    const g = c.createLinearGradient(0, edge - 12, 0, edge + 2);
    g.addColorStop(0, '#fff'); g.addColorStop(1, '#d3e0ea');
    c.fillStyle = g;
    const top = i => { const n = Math.min(i, width - i); return n >= corner ? edge : edge + corner - Math.sqrt(corner * corner - (corner - n) ** 2); };
    c.beginPath();
    for (let i = 9; i <= width - 9; i += 3) {
      const a = x + i, bumps = 5.500 + 2 * Math.sin(a * .031) + 1.500 * Math.sin(a * .083 + 2) + .8 * Math.sin(a * .21);
      c.lineTo(a, top(i) - bumps * depth * clamp(Math.min(i - 9, width - 9 - i) / 26, 0, 1));
    }
    for (let i = width - 9; i >= 9; i -= 3) c.lineTo(x + i, top(i) + 1.500);
    c.fill();
  });
}
