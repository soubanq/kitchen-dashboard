'use strict';
const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const setText = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; };
function toast(text) {
  $('toast').textContent = text;
  $('toast').className = 'on';
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { $('toast').className = ''; }, 4500);
}

// ----------------------------------------------------------------- weather
const deg = n => String(Math.round(n)).replace(/^-0$/, '0').replace('-', '\u2212') + '°';
let weatherAt = 0;
async function loadWeather() {
  try {
    const p = CONFIG.place;
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}` +
      '&current=temperature_2m,weather_code,is_day,wind_speed_10m&hourly=temperature_2m,weather_code,is_day,precipitation_probability' +
      '&daily=temperature_2m_max,temperature_2m_min,sunrise,sunset&forecast_days=2&timezone=auto');
    if (!r.ok) throw new Error(r.status);
    const w = await r.json(), c = w.current, h = w.hourly;
    const [text, art] = describe(c.weather_code, c.is_day);
    $('wIcon').innerHTML = ART[art];
    setText('temp', deg(c.temperature_2m));
    setText('wText', text);
    setText('wRange', `H:${deg(w.daily.temperature_2m_max[0])}  L:${deg(w.daily.temperature_2m_min[0])}`);
    setText('idleWeather', `${deg(c.temperature_2m)}  ${text}`);
    $('hours').textContent = '';
    const next = h.time.findIndex(t => t > c.time);
    for (let i = next; next >= 0 && i < next + 4 && i < h.time.length; i++) {
      const col = el('div', 'hour'), pic = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      pic.setAttribute('viewBox', '0 0 48 48');
      pic.innerHTML = ART[describe(h.weather_code[i], h.is_day[i])[1]];
      const wet = h.precipitation_probability[i];
      col.append(el('span', '', h.time[i].slice(11, 16)), pic, el('em', '', wet >= 30 ? Math.round(wet) + '%' : ''), el('b', '', deg(h.temperature_2m[i])));
      $('hours').appendChild(col);
    }
    const minutes = iso => iso.slice(11, 13) * 60 + +iso.slice(14, 16);
    sky = { code: c.weather_code, day: c.is_day, wind: c.wind_speed_10m || 0, sunrise: minutes(w.daily.sunrise[0]), sunset: minutes(w.daily.sunset[0]) };
    weatherAt = Date.now();
  } catch (e) {
    if (Date.now() - weatherAt > 3 * 3600e3) { // better no forecast than an old one
      setText('temp', '\u2013'); setText('wText', 'No forecast'); setText('wRange', ''); setText('idleWeather', '');
      $('wIcon').innerHTML = $('hours').textContent = ''; sky = null;
    }
  }
}

// ------------------------------------------------------------------ colour
let photoColour = null, artColour = null;
function applyColour() {
  const [h, s] = photoColour || [205, .35], root = document.documentElement.style;
  root.setProperty('--deep', rgb(h, Math.min(s, .4), .09));
  root.setProperty('--mid', rgb(h, Math.min(s, .4), .3));
  root.setProperty('--art', artColour ? rgb(artColour[0], Math.min(artColour[1], .6), .26) : 'var(--deep)');
}
function colourOf(img) {
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 24;
    const x = c.getContext('2d');
    x.drawImage(img, 0, 0, 24, 24);
    return mainColour(x, 24, 24);
  } catch (e) { return null; } // artwork that doesn't allow it
}

// ------------------------------------------------------------------- music
let state = null, stateAt = 0, devices = [], artUrl = '', playlistsLoaded = false, pending = null, polling = 0, volTouched = 0;
let musicNote = null, lastAnswer = 'not asked yet'; // what to say when there's no song, and the detail for Settings
const COMMAND_ERRORS = {
  NO_ACTIVE_DEVICE: null, // opens the speaker list instead
  PREMIUM_REQUIRED: 'Spotify says this account needs Premium',
  WAIT: 'Spotify is asking us to slow down. Try again in a minute'
};
function musicError(e) {
  if (!Spotify.signedIn()) return showMusic();
  if (e.reason === 'NO_ACTIVE_DEVICE' || (e.status === 404 && !e.reason)) return openSpeakers(true);
  if (e.reason in COMMAND_ERRORS) return toast(COMMAND_ERRORS[e.reason]);
  if (e.status === 403 && /not registered|allowlist|user/i.test(e.message)) return toast('Add this Spotify account to your app under User Management');
  if (e.status === 403) return toast("That speaker won't allow that right now");
  toast(e instanceof TypeError ? "Can't reach Spotify. Check the wifi" : 'Spotify: ' + e.message);
}
function showMusic() {
  const on = Spotify.signedIn();
  $('signedOut').hidden = on;
  $('player').hidden = !on;
  driftsDrawn = ''; // the widget may have changed height
  if (!on) {
    setText('signedOutText', !Spotify.clientId() ? 'Paste your Spotify Client ID in Settings, then connect.'
      : Spotify.expired() ? 'Spotify asks you to sign in again every six months. It only takes a moment.'
        : 'Sign in once and your playlists appear here.');
    setText('connect', Spotify.clientId() ? 'Connect Spotify' : 'Open Settings');
    state = null; artUrl = ''; $('art').removeAttribute('src'); artColour = null; playlistsLoaded = false;
    applyColour();
    setText('idleMusic', '');
  }
}
function render() {
  const item = state && state.item, playing = !!(state && state.is_playing);
  setText('track', item ? item.name : musicNote ? musicNote[0] : 'Nothing playing');
  $('track').href = item && item.external_urls && item.external_urls.spotify || 'spotify:';
  setText('artist', item ? (item.artists ? item.artists.map(a => a.name).join(', ') : item.show ? item.show.name : '') : musicNote ? musicNote[1] : 'Nothing is playing on your Spotify account');
  $('playIcon').setAttribute('d', playing ? 'M6.500 4h4v16h-4zM13.500 4h4v16h-4z' : 'M7 4v16l13-8z');
  const images = item && ((item.album && item.album.images) || item.images || (item.show && item.show.images)) || [];
  const url = images.length ? images[0].url : '';
  if (url !== artUrl) {
    artUrl = url;
    $('art').classList.toggle('none', !url);
    if (!url) { $('art').removeAttribute('src'); artColour = null; applyColour(); }
    else {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => { if (url !== artUrl) return; $('art').src = url; artColour = colourOf(img); applyColour(); };
      img.onerror = () => { if (url === artUrl) $('art').src = url; };
      img.src = url;
    }
  }
  const d = state && state.device;
  setText('speakerName', d ? d.name : 'Choose a speaker');
  $('volRow').hidden = !d || d.supports_volume === false || d.volume_percent == null;
  if (d && Date.now() - volTouched > 4000) $('vol').value = d.volume_percent;
  $('controls').classList.toggle('off', !item);
  $('player').classList.toggle('empty', !item);
  setText('idleMusic', item && playing ? `${item.name}${item.artists ? ', ' + item.artists[0].name : ''}` : '');
  progress();
}
function progress() {
  const item = state && state.item;
  const at = item ? Math.min(item.duration_ms, state.progress_ms + (state.is_playing ? Date.now() - stateAt : 0)) : 0;
  $('bar').firstElementChild.style.transform = `scaleX(${item && item.duration_ms ? at / item.duration_ms : 0})`;
  return item ? item.duration_ms - at : Infinity;
}
async function poll() {
  clearTimeout(polling);
  if (document.hidden) return;
  let wait = 15000;
  if (Spotify.signedIn()) {
    try {
      let now = await Spotify.api('GET', '/me/player?additional_types=episode');
      lastAnswer = now ? `${now.is_playing ? 'playing' : 'paused'} on ${now.device ? now.device.name : 'an unnamed speaker'}, ${now.item ? 'song known' : 'no song given (' + now.currently_playing_type + ')'}` : 'nothing active';
      if (!now || !now.item) { // Google speakers are sometimes missing from the first answer but not the second
        const other = await Spotify.api('GET', '/me/player/currently-playing?additional_types=episode')
          .catch(e => { lastAnswer += `; second check refused (${e.status || ''} ${e.message})`; return null; });
        if (!/refused/.test(lastAnswer)) lastAnswer += other && other.item ? '; second check found a song' : '; second check found nothing';
        if (other && other.item) now = { ...other, device: (now && now.device) || other.device || null };
      }
      state = now;
      musicNote = state && state.is_playing && !state.item ? ['Playing', "Spotify hasn't said which song"] : null;
      stateAt = Date.now();
      if (state && state.device) {
        store.set('speaker', { id: state.device.id, name: state.device.name });
        if (pending && Date.now() - pending.at < 180000) { const p = pending; pending = null; playContext(p.uri); }
      }
      if (!$('player').hidden) render(); else { showMusic(); render(); }
      if (!playlistsLoaded) loadPlaylists();
      // Often enough to feel live, without using up the allowance that Spotify gives home-made apps.
      const recent = Date.now() - lastTouch < 60000;
      wait = state && state.is_playing ? Math.min(recent ? 5000 : 10000, Math.max(800, progress() + 700)) : recent ? 8000 : 30000;
      if (sheetPoll) wait = 3000;
    } catch (e) {
      lastAnswer = `error ${e.status || ''} ${[e.reason, e.message].filter(Boolean).join(': ')}`;
      if (!Spotify.signedIn()) showMusic();
      else if (!state || Date.now() - stateAt > 60000) {
        state = null;
        musicNote = e.status === 429 ? ['Spotify is busy', 'It has asked us to wait. This will come back by itself'] : e.status === 403 ? /regist|allowlist|developer dashboard/i.test(e.message) ? ['Account not added yet', 'Add it under User Management in your Spotify app']
            : /premium/i.test(e.message) ? ['Spotify needs Premium', 'Your Spotify app\'s owner needs an active Premium plan'] : ['Spotify said no', e.message]
          : e.status ? ["Spotify didn't answer", 'Trying again shortly'] : ["Can't reach Spotify", 'Check the wifi'];
        render();
      }
      wait = e.status === 429 ? 60000 : 15000;
    }
  }
  clearTimeout(polling);
  polling = setTimeout(poll, wait);
}
async function loadPlaylists() {
  playlistsLoaded = true;
  try {
    const list = (await Spotify.api('GET', '/me/playlists?limit=30')).items.filter(Boolean);
    $('playlists').textContent = '';
    list.forEach(p => {
      const b = el('button', 'playlist'), img = el('img');
      img.alt = '';
      img.loading = 'lazy';
      const pics = p.images || [];
      if (pics.length) img.src = (pics.find(i => i.width && i.width <= 320) || pics[0]).url; else img.className = 'none';
      b.append(img, el('span', '', p.name));
      b.onclick = () => playContext(p.uri);
      $('playlists').appendChild(b);
    });
    if (!list.length) $('playlists').appendChild(el('p', '', 'Playlists you make or save in Spotify will appear here.'));
  } catch (e) { playlistsLoaded = false; }
}
const soon = () => { clearTimeout(polling); polling = setTimeout(poll, 700); };
async function playContext(uri) {
  const body = { context_uri: uri };
  try {
    if (state && state.device) await Spotify.api('PUT', '/me/player/play', body);
    else {
      // Nothing is active, so try the speaker that was used last before asking.
      const last = store.get('speaker');
      devices = (await Spotify.api('GET', '/me/player/devices')).devices;
      const d = last && devices.find(x => x.id === last.id || x.name === last.name);
      if (!d || !d.id) { pending = { uri, at: Date.now() }; return openSpeakers(true); }
      await Spotify.api('PUT', '/me/player/play?device_id=' + encodeURIComponent(d.id), body);
    }
    soon();
  } catch (e) {
    if (e.reason === 'NO_ACTIVE_DEVICE' || e.status === 404) pending = { uri, at: Date.now() };
    musicError(e);
  }
}
async function command(method, path, optimistic) {
  if (optimistic) { optimistic(); render(); }
  try { await Spotify.api(method, path); } catch (e) { musicError(e); }
  soon();
}
$('play').onclick = () => {
  const on = state && state.is_playing;
  if (!state || !state.device) return openSpeakers(true);
  command('PUT', on ? '/me/player/pause' : '/me/player/play', () => { state.progress_ms += on ? Date.now() - stateAt : 0; stateAt = Date.now(); state.is_playing = !on; });
};
$('next').onclick = () => command('POST', '/me/player/next');
$('prev').onclick = () => command('POST', '/me/player/previous');
$('vol').oninput = () => { volTouched = Date.now(); };
$('vol').onchange = () => { volTouched = Date.now(); if (state && state.device) state.device.volume_percent = +$('vol').value; command('PUT', '/me/player/volume?volume_percent=' + $('vol').value); };
$('connect').onclick = () => Spotify.clientId() ? Spotify.signIn() : openSettings();
$('speaker').onclick = () => openSpeakers(false);

// ------------------------------------------------------------------ sheets
let sheetPoll = null;
function openSheet(title, build) {
  const box = $('sheetBox'), bar = el('div', 'sheetBar'), done = el('button', '', 'Done');
  box.textContent = '';
  done.onclick = closeSheet;
  bar.append(el('h2', '', title), done);
  box.appendChild(bar);
  build(box);
  $('sheet').hidden = false;
}
function closeSheet() { $('sheet').hidden = true; sheetPoll = null; }
$('sheet').onclick = e => { if (e.target === $('sheet')) { pending = null; closeSheet(); } };

function openSpeakers(needed) {
  openSheet(needed ? 'Where should it play?' : 'Speakers', box => {
    const list = el('div', 'list');
    box.appendChild(list);
    const help = el('div', 'help');
    help.append(el('p', 'note', 'Nest Mini not listed? Google speakers only appear once they are playing. Open Spotify, tap its speaker icon, choose the Nest Mini and start a song. Then come back here.'));
    const a = el('a', 'row action', 'Open Spotify'), group = el('div', 'list');
    a.href = 'spotify:';
    group.appendChild(a);
    box.append(group, help);
    sheetPoll = async () => {
      try { devices = (await Spotify.api('GET', '/me/player/devices')).devices; } catch (e) { if (!list.children.length) list.appendChild(el('p', '', "Couldn't load your speakers")); return; }
      if (!sheetPoll) return;
      list.textContent = '';
      devices.filter(d => d.id && !d.is_restricted).forEach(d => {
        const b = el('button', d.is_active ? 'row on' : 'row');
        b.append(el('span', '', d.name), el('i', '', d.is_active ? '\u2713' : ''));
        if (d.is_active) b.setAttribute('aria-current', 'true');
        b.onclick = () => chooseSpeaker(d);
        list.appendChild(b);
      });
      if (!list.children.length) list.appendChild(el('p', '', 'No speakers are awake yet.'));
    };
    sheetPoll();
  });
}
setInterval(() => { if (sheetPoll && !document.hidden) sheetPoll(); }, 4000);
async function chooseSpeaker(d) {
  const p = pending;
  pending = null;
  closeSheet();
  store.set('speaker', { id: d.id, name: d.name });
  try {
    if (p) await Spotify.api('PUT', '/me/player/play?device_id=' + encodeURIComponent(d.id), { context_uri: p.uri });
    else await Spotify.api('PUT', '/me/player', { device_ids: [d.id], play: !!(state && state.is_playing) });
  } catch (e) { toast(`${d.name} didn't answer. Start it from the Spotify app`); }
  soon();
}
function openSettings() {
  openSheet('Settings', box => {
    const label = el('label', 'field', 'Spotify Client ID'), input = el('input');
    input.value = Spotify.clientId();
    input.placeholder = '32 letters and numbers';
    input.autocapitalize = 'none'; input.autocomplete = 'off'; input.spellcheck = false;
    input.onchange = () => {
      const v = input.value.trim();
      if (v && !/^[0-9a-f]{32}$/i.test(v)) return toast("That doesn't look like a Client ID");
      if (v !== Spotify.clientId()) { store.set('clientId', v || null); Spotify.signOut(); }
      showMusic();
    };
    label.appendChild(input);
    box.append(label, el('p', 'note', 'Redirect URI to give Spotify: ' + Spotify.redirect()));
    const cal = el('label', 'field', 'Calendar link'), link = el('input');
    link.value = store.get('calendarUrl') || '';
    link.placeholder = 'https://script.google.com/macros/s/.../exec';
    link.autocapitalize = 'none'; link.autocomplete = 'off'; link.spellcheck = false;
    link.onchange = async () => {
      const v = link.value.trim();
      if (v && !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(v)) return toast('Use the web app link that ends in /exec');
      store.set('calendarUrl', v || null); store.set('events', null);
      const problem = await loadEvents();
      toast(problem || (v ? 'Calendar connected' : 'Calendar removed'));
    };
    cal.appendChild(link);
    box.append(cal, el('p', 'note', 'Kept on this iPad. Treat it like a password, as anyone with it can see your events.'));
    const row = el('div', 'list');
    const add = (text, fn, cls) => { const b = el('button', 'row action' + (cls || ''), text); b.onclick = fn; row.appendChild(b); };
    if (Spotify.signedIn()) add('Sign out of Spotify', () => { Spotify.signOut(); showMusic(); closeSheet(); }, ' danger');
    else if (Spotify.clientId()) add('Connect Spotify', () => Spotify.signIn());
    add($('photoImg').src ? 'Change photo' : 'Choose a family photo', () => $('photoFile').click());
    if (document.fullscreenEnabled || document.webkitFullscreenEnabled) add(store.get('full') ? 'Turn off full screen' : 'Full screen', () => {
      const on = !store.get('full');
      store.set('full', on || null);
      closeSheet();
      if (!on) return leaveFull();
      goFull().catch(() => { store.set('full', null); toast("This iPad won't allow full screen here"); });
    });
    add('Show the photo now', () => { closeSheet(); goIdle(); });
    const names = el('div', 'chips');
    Object.keys(PREVIEWS).forEach(n => { const b = el('button', 'chip', n); b.onclick = () => { preview = n; previewEnds = Date.now() + 20000; closeSheet(); updateSky(); }; names.appendChild(b); });
    box.append(row, el('p', 'note', 'Play a weather effect for 20 seconds'), names, el('p', 'note', 'Your photo and sign-ins stay on this iPad. Weather by Open-Meteo.'),
      el('p', 'note', `Screen ${screen.width} x ${screen.height}, page ${window.innerWidth} x ${window.innerHeight} / ${root.clientHeight} / ${$('photo').clientHeight}${installed ? ', from its icon' : ''}`),
      el('p', 'note', 'Spotify says: ' + lastAnswer));
  });
}
$('settingsBtn').onclick = openSettings;

// ------------------------------------------------------------------ timers
let timers = store.get('timers') || [], ringing = null, audio = null, beep = null;
const saveTimers = () => store.set('timers', timers);
const left = t => t.paused != null ? t.paused : t.end - Date.now();
const mmss = ms => { const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };
function wakeSound() { // iPads only allow sound after a tap, so every tap on a timer gets it ready
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state !== 'running') audio.resume();
  } catch (e) { /* no sound: the full-screen alarm still shows */ }
}
function chime() {
  if (!audio) return;
  if (audio.state !== 'running') audio.resume();
  [0, .18, .36].forEach((at, i) => {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + at;
    o.frequency.value = [784, 988, 1175][i];
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.5, t + .015); g.gain.exponentialRampToValueAtTime(.001, t + .7);
    o.connect(g); g.connect(audio.destination); o.start(t); o.stop(t + .75);
  });
}
const NAMES = ['Pasta', 'Rice', 'Oven', 'Eggs', 'Veg', 'Meat', 'Tea', 'Washing'];
function addTimer(min) {
  wakeSound();
  timers.push({ id: Date.now() + Math.random(), name: '', total: min * 60000, end: Date.now() + min * 60000, paused: null });
  saveTimers(); drawTimers();
}
function drawTimers() {
  const box = $('cards');
  box.textContent = '';
  timers.forEach(t => {
    const b = el('button', t.paused != null ? 'card paused' : 'card');
    b.dataset.id = t.id;
    const ring = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    ring.setAttribute('viewBox', '0 0 24 24');
    ring.innerHTML = '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="9" pathLength="100"/>';
    b.append(ring, el('span', '', t.name || `${Math.round(t.total / 60000)} min`), el('b', '', mmss(left(t))));
    b.onclick = () => editTimer(t);
    box.appendChild(b);
  });
  tickTimers();
}
function tickTimers() {
  Array.from($('cards').children).forEach((c, i) => {
    const t = timers[i];
    if (!t) return;
    const text = mmss(left(t));
    if (c.lastChild.textContent !== text) c.lastChild.textContent = text;
    c.firstChild.lastChild.style.strokeDasharray = `${clamp(left(t) / t.total, 0, 1) * 100} 100`;
  });
  if (ringing) return;
  const done = timers.find(t => t.paused == null && left(t) <= 0);
  if (!done) return;
  ringing = done;
  closeSheet();
  touched();
  setText('alarmName', done.name || `${Math.round(done.total / 60000)} minute timer`);
  $('alarm').hidden = false;
  chime();
  beep = setInterval(chime, 1600);
}
function endAlarm(more) {
  clearInterval(beep);
  $('alarm').hidden = true;
  if (more) { ringing.end = Date.now() + more; ringing.total = more; } else timers = timers.filter(t => t !== ringing);
  ringing = null;
  saveTimers(); drawTimers();
}
$('alarmStop').onclick = () => endAlarm();
$('alarmMore').onclick = () => endAlarm(120000);
function editTimer(t) {
  wakeSound();
  openSheet(t.name || `${Math.round(t.total / 60000)} minute timer`, box => {
    const row = el('div', 'list');
    const add = (text, fn, cls) => { const b = el('button', 'row action' + (cls || ''), text); b.onclick = () => { fn(); saveTimers(); drawTimers(); closeSheet(); }; row.appendChild(b); };
    add(t.paused != null ? 'Carry on' : 'Pause', () => { if (t.paused != null) { t.end = Date.now() + t.paused; t.paused = null; } else t.paused = Math.max(1000, left(t)); });
    const more = m => () => { t.total += m; if (t.paused != null) t.paused += m; else t.end += m; };
    add('1 more minute', more(60000));
    add('5 more minutes', more(300000));
    add('Remove', () => { timers = timers.filter(x => x !== t); }, ' danger');
    const names = el('div', 'chips');
    NAMES.forEach(n => { const b = el('button', n === t.name ? 'chip on' : 'chip', n); b.onclick = () => { t.name = n === t.name ? '' : n; saveTimers(); drawTimers(); closeSheet(); }; names.appendChild(b); });
    box.append(row, el('p', 'note', "What's it for?"), names);
  });
}
$('timerBtn').onclick = () => {
  wakeSound();
  openSheet('Start a timer', box => {
    const grid = el('div', 'presets');
    CONFIG.timers.forEach(m => { const b = el('button', 'preset'); b.append(el('b', '', m), el('span', '', 'min')); b.onclick = () => { addTimer(m); closeSheet(); }; grid.appendChild(b); });
    box.append(grid, el('p', 'note', 'Tap a running timer to name it, pause it or add time.'));
  });
};

// ------------------------------------------------------------------- photo
const db = () => new Promise((ok, no) => {
  const r = indexedDB.open('kitchen', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('files');
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});
async function photo(blob) { // saves one if given, and returns whatever is saved
  const d = await db();
  return new Promise((ok, no) => {
    const s = d.transaction('files', blob ? 'readwrite' : 'readonly').objectStore('files');
    const r = blob ? s.put(blob, 'photo') : s.get('photo');
    r.onsuccess = () => ok(blob || r.result);
    r.onerror = () => no(r.error);
  });
}
function showPhoto(blob) {
  if (!blob) return;
  const img = $('photoImg'), old = img.src;
  img.onload = () => { photoColour = colourOf(img); applyColour(); frost(); document.body.classList.add('hasPhoto'); if (old) URL.revokeObjectURL(old); };
  img.src = URL.createObjectURL(blob);
}
/**
 * The frosted glass is one softened copy of the photo, made once, that every widget shows its own piece of.
 * It looks like live blur, but costs an older iPad nothing while the weather is moving.
 */
let frosted = '';
function frost() {
  const img = $('photoImg'), vw = $('photo').clientWidth, vh = $('photo').clientHeight;
  if (!img.naturalWidth) return;
  document.documentElement.style.setProperty('--pw', vw + 'px');
  document.documentElement.style.setProperty('--ph', vh + 'px');
  const k = Math.max(vw / img.naturalWidth, vh / img.naturalHeight), w = vw / k, h = vh / k;
  let from = document.createElement('canvas');
  from.width = 40; from.height = 30;
  from.getContext('2d').drawImage(img, (img.naturalWidth - w) / 2, (img.naturalHeight - h) * .3, w, h, 0, 0, 40, 30);
  for (const size of [80, 160, 320, 640]) { // doubling in steps keeps it smooth
    const to = document.createElement('canvas'), c = to.getContext('2d');
    to.width = size; to.height = size * .75;
    c.imageSmoothingQuality = 'high';
    c.drawImage(from, 0, 0, to.width, to.height);
    from = to;
  }
  from.toBlob(b => {
    if (frosted) URL.revokeObjectURL(frosted);
    frosted = URL.createObjectURL(b);
    document.documentElement.style.setProperty('--frost', `url("${frosted}")`);
  }, 'image/jpeg', .9);
}
function placeGlass() {
  document.querySelectorAll('.glass').forEach(g => {
    let x = 0, y = 0;
    for (let e = g; e; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; }
    g.style.setProperty('--gx', -x + 'px');
    g.style.setProperty('--gy', -y + 'px');
  });
  driftsDrawn = '';
}
window.addEventListener('resize', () => { frost(); placeGlass(); });
$('photoFile').onchange = async () => {
  const f = $('photoFile').files[0];
  $('photoFile').value = '';
  if (!f) return;
  try {
    const img = new Image();
    await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = URL.createObjectURL(f); });
    const k = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(img.src);
    const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .9));
    showPhoto(await photo(blob));
    closeSheet();
    toast('Photo saved on this iPad');
  } catch (e) { toast("That photo couldn't be opened"); }
};

// -------------------------------------------------------------------- idle
let lastTouch = Date.now(), lastFrame = 0, lock = null;
const isIdle = () => document.body.classList.contains('idle');
function goIdle() { document.body.classList.add('idle'); }
function touched() { lastTouch = Date.now(); document.body.classList.remove('idle'); }
let moving = false, driftsDrawn = '';
function frame(now) {
  const c = $('fx').getContext('2d'), s = scene();
  if (document.hidden || !(s.rain || s.snow || s.sun || s.stars || s.storm)) { moving = false; c.clearRect(0, 0, W, H); return; }
  requestAnimationFrame(frame);
  if (now - lastFrame < 32) return; // 30 a second is smooth enough, and easy on an older iPad
  lastFrame = now;
  drawSky(c, s, Date.now() / 1000);
}
/** The slow-changing light, fog and settled snow, and starting the animation when there's something to draw. */
function updateSky() {
  const s = scene();
  $('gold').style.opacity = s.gold;
  $('night').style.opacity = s.night;
  $('fog').style.opacity = s.fog;
  $('fog').style.display = s.fog ? '' : 'none';
  if (!s.snow) store.set('snowSince', null);
  else if (!store.get('snowSince')) store.set('snowSince', Date.now());
  const depth = !s.snow ? 0 : preview ? 1 : clamp(.4 + (Date.now() - store.get('snowSince')) / 1200000 * .6, .4, 1).toFixed(2);
  if (String(depth) !== driftsDrawn) {
    driftsDrawn = String(depth);
    drawDrifts($('drifts'), depth ? Array.from(document.querySelectorAll('.widget')).map(w => ({ x: w.offsetLeft, y: w.offsetTop, width: w.offsetWidth })) : [], +depth);
  }
  if (!moving && !document.hidden) { moving = true; requestAnimationFrame(frame); }
}
// The touch that wakes the screen only wakes it: it never presses whatever is underneath.
let waking = 0;
document.addEventListener('pointerdown', () => { if (isIdle()) waking = Date.now(); touched(); stayAwake(); }, true);
document.addEventListener('click', e => { if (Date.now() - waking < 700) { e.stopPropagation(); e.preventDefault(); } }, true);
async function stayAwake() {
  if (lock || !navigator.wakeLock) return;
  try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } catch (e) { lock = null; }
}

// ------------------------------------------------------------- full screen
const root = document.documentElement;
const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
/** The screen's real size the way it's being held: iPads always report it as if upright. */
function screenHeight() {
  const long = Math.max(screen.width, screen.height), short = Math.min(screen.width, screen.height);
  return matchMedia('(orientation: landscape)').matches ? short : long;
}
const missing = () => screenHeight() - Math.min(window.innerHeight, root.clientHeight);
function fitScreen() {
  if (!installed) return;
  root.classList.add('installed');
  root.style.setProperty('--screen', screenHeight() + 'px');
  if (missing() > 0) { // nudges the iPad into measuring again
    const view = document.querySelector('meta[name=viewport]'), was = view.content;
    view.content = was.replace('cover', 'auto');
    requestAnimationFrame(() => { view.content = was; });
  }
  window.scrollTo(0, 0);
  frost(); placeGlass();
}
window.addEventListener('scroll', () => { if (installed && window.scrollY) window.scrollTo(0, 0); });
window.addEventListener('orientationchange', () => setTimeout(fitScreen, 400));
const isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
/** Hides the iPad's top bar. Only allowed straight after a tap. */
async function goFull() {
  const ask = root.requestFullscreen || root.webkitRequestFullscreen;
  if (!ask) throw new Error('unsupported');
  await ask.call(root);
}
function leaveFull() { if (isFull()) (document.exitFullscreen || document.webkitExitFullscreen).call(document); }
// The iPad drops out of full screen whenever another app opens, so the next touch goes back in.
document.addEventListener('pointerup', () => { if (store.get('full') && !isFull() && $('sheet').hidden) goFull().catch(() => {}); });

// ----------------------------------------------------------------- running
function tick() {
  const d = new Date(), time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const date = d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  setText('time', time); setText('date', date);
  if (!isIdle()) progress();
  tickTimers();
  updateSky();
  if (Date.now() - lastTouch > CONFIG.idleAfterMinutes * 60000 && $('sheet').hidden && !ringing) goIdle();
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  touched(); stayAwake(); poll(); fitScreen();
  if (sheetPoll) sheetPoll();
  if (Date.now() - weatherAt > 600000) loadWeather();
  loadEvents();
});
(async () => {
  setText('place', CONFIG.place.name);
  document.querySelectorAll('#fog canvas').forEach(c => c.getContext('2d').drawImage(CLOUD_BANK, 0, 0));
  fitScreen(); setTimeout(fitScreen, 800);
  applyColour(); drawTimers(); placeGlass(); tick();
  setInterval(tick, 250);
  drawDays(); loadEvents();
  setInterval(drawDays, 30000);
  setInterval(loadEvents, 600000);
  loadWeather();
  setInterval(() => { if (Date.now() - weatherAt > 900000) loadWeather(); }, 60000);
  photo().then(showPhoto).catch(() => {});
  const problem = await Spotify.finishSignIn();
  if (problem) toast(problem);
  showMusic(); render(); poll();
  if (document.fonts) document.fonts.ready.then(placeGlass);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
