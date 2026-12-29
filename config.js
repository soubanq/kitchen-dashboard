'use strict';
// The Client ID isn't a secret, so it's fine for it to be here. You can also paste it into Settings on the iPad.
const CONFIG = {
  spotifyClientId: 'dbdf7d89c14046cdadb7236e35d6f5ef',
  place: { name: 'Burnley', lat: 53.789, lon: -2.248 },
  timers: [1, 3, 5, 10, 15, 20, 30, 45],
  // Any one collection date, and how often it repeats. If the council moves a week, change the date here.
  bins: [
    { name: 'General waste', date: '2026-12-29', everyWeeks: 2 },
    { name: 'Recycling', date: '2027-01-05', everyWeeks: 4 }
  ],
  idleAfterMinutes: 3
};
