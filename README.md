# Kitchen dashboard

A full-screen page for an iPad: clock, weather, Spotify, family calendar, bin days, timers, and your photo when
nobody's using it.
Plain HTML, CSS and JavaScript, with nothing to build.

1. Put these files on any static host that uses https.
2. In the Spotify Developer Dashboard, create an app that uses the Web API. Set its Redirect URI to the page's
   exact address, including the final slash. Settings on the page shows what to use.
3. Put the Client ID in `config.js`, or paste it into Settings on the iPad. It isn't a secret. Never add a Client Secret.

`config.js` also sets the place for the weather, the timer buttons and how long before the photo appears.
The Spotify sign-in and the photo are kept on the iPad only.

## Family calendar

`calendar-script.gs` (next to this folder, not part of the site) goes into a project at script.google.com. Deploy it as a
web app that runs as you, with access for Anyone, and paste its /exec link into Settings on the iPad. Don't put that link
in `config.js`: the site is public, and anyone with the link can read the calendar.

Bin days are in `config.js`.
