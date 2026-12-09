// Latest Instagram posts for the playground feed.
// Needs IG_ACCESS_TOKEN (Instagram API with Instagram Login, long-lived token).
let lastRefresh = 0;

module.exports = async (req, res) => {
  try {
    const token = (process.env.IG_ACCESS_TOKEN || '').trim();
    if (!token) throw new Error('missing: IG_ACCESS_TOKEN');

    // Long-lived tokens last 60 days. Refreshing at most once a day keeps
    // the token alive while the site gets visits. Failures are ignored.
    if (Date.now() - lastRefresh > 864e5) {
      lastRefresh = Date.now();
      fetch(
        'https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=' +
          encodeURIComponent(token),
        { signal: AbortSignal.timeout(5000) }
      ).catch(() => {});
    }

    const r = await fetch(
      'https://graph.instagram.com/me/media?limit=12&fields=id,caption,media_type,media_url,thumbnail_url,permalink&access_token=' +
        encodeURIComponent(token),
      { signal: AbortSignal.timeout(8000) }
    );
    const data = await r.json();
    if (!r.ok || data.error) throw new Error('instagram: ' + ((data.error && data.error.message) || r.status));

    const posts = (data.data || [])
      .map((m) => ({
        id: m.id,
        u: m.permalink,
        i: m.media_type === 'VIDEO' ? m.thumbnail_url : m.media_url,
        c: m.caption || ''
      }))
      .filter((p) => p.u && p.i)
      .slice(0, 6);
    if (!posts.length) throw new Error('no posts');

    res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate=86400');
    res.status(200).json({ posts });
  } catch (e) {
    console.error('instagram feed failed:', e.message);
    res.status(502).json({ error: 'feed', unavailable: true });
  }
};
