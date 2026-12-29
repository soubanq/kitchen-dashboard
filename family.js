'use strict';
// The family calendar and the bins.
const dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const fromKey = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const daysBetween = (a, b) => Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 864e5);
const dayName = (d, now) => { const n = daysBetween(now, d); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : d.toLocaleDateString('en-GB', { weekday: 'long' }); };

/** Each bin's next collection, soonest first. By midday, today's has been. */
function nextBins(now) {
  const from = now.getHours() >= 12 ? addDays(now, 1) : addDays(now, 0);
  return CONFIG.bins.map(b => {
    const every = b.everyWeeks * 7, gap = daysBetween(from, fromKey(b.date));
    const date = addDays(from, ((gap % every) + every) % every);
    return { name: b.name, date, inDays: daysBetween(now, date) };
  }).sort((a, b) => a.inDays - b.inDays);
}
/** What to do about the bins right now, if anything. */
function binReminder(now) {
  const due = nextBins(now).filter(b => b.inDays === 0 || (b.inDays === 1 && now.getHours() >= 16));
  if (!due.length) return '';
  const names = due.map(b => b.name).join(' and ');
  return due[0].inDays === 0 ? `${names} bin goes today` : `Put the ${names.toLowerCase()} bin out tonight`;
}

let eventsProblem = '';
/** Fetches the next week from the calendar script. Returns a message if it didn't work. */
async function loadEvents() {
  const url = store.get('calendarUrl');
  if (!url) { eventsProblem = ''; drawDays(); return ''; }
  try {
    const r = await fetch(url, { credentials: 'omit' });
    if (!r.ok) throw new Error();
    const j = JSON.parse(await r.text()); // Google sends a web page, not data, when access is set up wrongly
    if (j.error) throw new Error(j.error);
    store.set('events', { at: Date.now(), list: j.events });
    eventsProblem = '';
  } catch (e) {
    eventsProblem = navigator.onLine === false ? "Can't reach the calendar. Check the wifi"
      : e.message && !(e instanceof SyntaxError) && !(e instanceof TypeError) ? e.message : "Can't read the calendar. Check it's shared with Anyone";
  }
  drawDays();
  return eventsProblem;
}
function eventsOn(day, now) {
  const saved = store.get('events');
  if (!saved || Date.now() - saved.at > 864e5) return []; // a day-old copy is worse than none
  const key = dayKey(day), end = addDays(day, 1), today = key === dayKey(now);
  return saved.list.filter(e => e.allDay ? e.start <= key && key < e.end
    : new Date(e.start) < end && new Date(e.end) > (today ? now : day)
  ).map(e => {
    const began = e.allDay || new Date(e.start) < day;
    return { title: e.title, time: began ? '' : new Date(e.start).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }), at: began ? 0 : +new Date(e.start) };
  }).sort((a, b) => a.at - b.at);
}
function eventRow(e) {
  const row = el('div', 'event');
  row.append(el('i'), el('b', '', e.title), el('span', '', e.time));
  return row;
}
let drawn = '';
function drawDays() {
  const now = new Date(), connected = !!store.get('calendarUrl'), saved = store.get('events');
  const usable = saved && Date.now() - saved.at < 864e5;
  const days = [0, 1, 2].map(n => { const d = addDays(now, n); return { name: dayName(d, now), events: eventsOn(d, now) }; });
  const bins = nextBins(now), remind = binReminder(now);
  const next = days[0].events.find(e => e.at > +now);
  setText('idleBins', remind);
  setText('idleNext', next ? `${next.time}  ${next.title}` : '');
  const sig = JSON.stringify([dayKey(now), days, bins, remind, connected, usable, eventsProblem]);
  if (sig === drawn) return;
  drawn = sig;
  const box = $('days'), b = el('button', 'agenda');
  box.textContent = '';
  b.append(el('div', 'weekdayName', now.toLocaleDateString('en-GB', { weekday: 'long' })), el('div', 'dayNumber', now.getDate()));
  if (!connected || (!usable && eventsProblem)) {
    b.appendChild(el('p', '', connected ? eventsProblem : 'Connect your calendar in Settings to see what everyone is up to.'));
    b.onclick = openSettings;
  } else {
    let room = binReminder(now) ? 6 : 7; // lines that fit, headings for later days included
    const today = days[0].events, show = today.length > 3 ? 2 : 3;
    today.slice(0, show).forEach(e => { b.appendChild(eventRow(e)); room--; });
    if (today.length > show) { b.appendChild(el('p', '', `${today.length - show} more today`)); room--; }
    if (!today.length) { b.appendChild(el('p', '', 'Nothing else today')); room--; }
    days.slice(1).forEach(d => {
      if (room < 2 || !d.events.length) return;
      b.appendChild(el('h4', '', d.name));
      room--;
      const n = d.events.length > room ? Math.max(1, room - 1) : d.events.length;
      d.events.slice(0, n).forEach(e => { b.appendChild(eventRow(e)); room--; });
      if (d.events.length > n && room > 0) { b.appendChild(el('p', '', `${d.events.length - n} more`)); room--; }
    });
    b.onclick = openWeek;
  }
  box.appendChild(b);
  const foot = el('div', remind ? 'bins now' : 'bins');
  if (remind) foot.appendChild(el('b', '', remind));
  else bins.forEach(x => {
    const row = el('div', 'bin');
    row.append(el('span', '', x.name), el('span', '', x.inDays < 7 ? dayName(x.date, now) : x.date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })));
    foot.appendChild(row);
  });
  box.appendChild(foot);
}
function openWeek() {
  openSheet('This week', box => {
    const now = new Date();
    for (let n = 0; n < 7; n++) {
      const d = addDays(now, n), list = eventsOn(d, now), bins = nextBins(now).filter(b => b.inDays === n);
      const s = el('div', 'weekday');
      s.appendChild(el('h3', '', n < 2 ? dayName(d, now) : d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })));
      list.forEach(e => s.appendChild(eventRow(e)));
      bins.forEach(b => s.appendChild(eventRow({ title: b.name + ' bin', time: '' })));
      if (!list.length && !bins.length) s.appendChild(el('p', '', 'Nothing on'));
      box.appendChild(s);
    }
  });
}
