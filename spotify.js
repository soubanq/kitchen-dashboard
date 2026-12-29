'use strict';
// Talks to Spotify straight from the iPad. Sign-in uses PKCE, so there is no secret and no server.
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private browsing */ } }
};
const Spotify = (() => {
  const SCOPES = 'user-read-playback-state user-modify-playback-state user-read-currently-playing playlist-read-private playlist-read-collaborative';
  const redirect = () => location.origin + location.pathname.replace(/index\.html$/, '');
  const clientId = () => store.get('clientId') || CONFIG.spotifyClientId;
  let refreshing = null, waitUntil = 0;

  const b64 = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const random = n => b64(crypto.getRandomValues(new Uint8Array(n)));

  class SpotifyError extends Error {
    constructor(status, reason, message) { super(message || reason || 'Spotify error ' + status); this.status = status; this.reason = reason; }
  }

  async function signIn() {
    const verifier = random(48), state = random(12);
    store.set('pkce', { verifier, state });
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    location.href = 'https://accounts.spotify.com/authorize?' + new URLSearchParams({
      client_id: clientId(), response_type: 'code', redirect_uri: redirect(), scope: SCOPES, state,
      code_challenge_method: 'S256', code_challenge: b64(new Uint8Array(hash))
    });
  }
  async function tokenRequest(params) {
    const r = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId(), ...params })
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new SpotifyError(r.status, j.error, j.error_description);
    const old = store.get('token') || {};
    store.set('token', { access: j.access_token, refresh: j.refresh_token || old.refresh, until: Date.now() + (j.expires_in - 60) * 1000 });
  }
  /** Finishes signing in when Spotify sends the iPad back here. Returns an error message, or null. */
  async function finishSignIn() {
    const q = new URLSearchParams(location.search);
    if (!q.has('code') && !q.has('error')) return null;
    history.replaceState(null, '', redirect());
    const saved = store.get('pkce');
    store.set('pkce', null);
    if (q.has('error')) return q.get('error') === 'access_denied' ? 'Sign-in was cancelled' : "Spotify couldn't sign you in";
    if (!saved || saved.state !== q.get('state')) return "That sign-in didn't match. Please try again";
    try {
      await tokenRequest({ grant_type: 'authorization_code', code: q.get('code'), redirect_uri: redirect(), code_verifier: saved.verifier });
      store.set('expired', null);
      return null;
    } catch (e) { return "Spotify couldn't sign you in: " + e.message; }
  }
  function signOut(expired) { store.set('token', null); store.set('expired', expired ? true : null); }

  function refresh() {
    refreshing = refreshing || tokenRequest({ grant_type: 'refresh_token', refresh_token: store.get('token').refresh })
      .catch(e => { if (e.reason === 'invalid_grant') signOut(true); throw e; }) // sign-ins last six months
      .finally(() => { refreshing = null; });
    return refreshing;
  }
  async function api(method, path, body, retried) {
    if (Date.now() < waitUntil) throw new SpotifyError(429, 'WAIT', 'Spotify is asking us to slow down');
    if (!store.get('token')) throw new SpotifyError(401, 'SIGNED_OUT');
    if (Date.now() > store.get('token').until) await refresh();
    const r = await fetch('https://api.spotify.com/v1' + path, {
      method, headers: { Authorization: 'Bearer ' + store.get('token').access, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
    if (r.status === 401 && !retried) { await refresh(); return api(method, path, body, true); }
    if (r.status === 429) waitUntil = Date.now() + Math.max(5, +r.headers.get('Retry-After') || 30) * 1000;
    const text = await r.text();
    let j = null;
    try { j = text ? JSON.parse(text) : null; } catch (e) { /* some commands answer with plain text */ }
    if (!r.ok) throw new SpotifyError(r.status, j && j.error && j.error.reason, (j && j.error && j.error.message) || text.trim().slice(0, 160)); // refusals often come as plain text
    return j;
  }
  return {
    clientId, redirect, signIn, signOut, finishSignIn, api,
    signedIn: () => !!store.get('token'),
    expired: () => !!store.get('expired')
  };
})();
