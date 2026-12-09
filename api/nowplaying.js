// Now playing for the playground music card.
// Uses ListenBrainz when LISTENBRAINZ_USER is set (free, no key needed),
// otherwise Last.fm (LASTFM_API_KEY + LASTFM_USER, needs Last.fm Pro).
const LB = 'https://api.listenbrainz.org/1/user/';
const get = (u) => fetch(u, { signal: AbortSignal.timeout(8000) });

async function listenbrainz(user) {
  const base = LB + encodeURIComponent(user);
  const now = await (await get(base + '/playing-now')).json();
  let l = now && now.payload && now.payload.listens && now.payload.listens[0];
  let playing = !!l;
  if (!l) {
    const r = await get(base + '/listens?count=1');
    if (!r.ok) throw new Error('listenbrainz: ' + r.status);
    const d = await r.json();
    l = d.payload && d.payload.listens && d.payload.listens[0];
  }
  if (!l) throw new Error('no tracks yet');
  const m = l.track_metadata || {};
  const mb = (m.mbid_mapping && m.mbid_mapping.release_mbid) || (m.additional_info && m.additional_info.release_mbid);
  return {
    playing,
    title: m.track_name,
    artist: m.artist_name,
    art: mb ? 'https://coverartarchive.org/release/' + mb + '/front-250' : '',
    at: playing || !l.listened_at ? null : +l.listened_at
  };
}

async function lastfm(key, user) {
  const r = await get(
    'https://ws.audioscrobbler.com/2.0/?method=user.getrecenttracks&limit=1&format=json&user=' +
      encodeURIComponent(user) +
      '&api_key=' +
      encodeURIComponent(key)
  );
  const data = await r.json();
  if (!r.ok || data.error) throw new Error('lastfm: ' + (data.message || r.status));
  const t = [].concat(data.recenttracks.track)[0];
  if (!t) throw new Error('no tracks yet');
  const playing = !!(t['@attr'] && t['@attr'].nowplaying === 'true');
  const img = (t.image || []).filter((i) => i['#text']).pop();
  const art = img && !/2a96cbd8b46e442fc41c2b86b821562f/.test(img['#text']) ? img['#text'] : '';
  return { playing, title: t.name, artist: t.artist['#text'], art, at: playing || !t.date ? null : +t.date.uts };
}

module.exports = async (req, res) => {
  try {
    const lbUser = (process.env.LISTENBRAINZ_USER || '').trim();
    const key = (process.env.LASTFM_API_KEY || '').trim();
    const user = (process.env.LASTFM_USER || '').trim();
    let out;
    if (lbUser) out = await listenbrainz(lbUser);
    else if (key && user) out = await lastfm(key, user);
    else throw new Error('missing: LISTENBRAINZ_USER or LASTFM_API_KEY + LASTFM_USER');

    res.setHeader('Cache-Control', 's-maxage=20, stale-while-revalidate=60');
    res.status(200).json(out);
  } catch (e) {
    console.error('nowplaying feed failed:', e.message);
    res.status(502).json({ error: 'feed', unavailable: true });
  }
};
