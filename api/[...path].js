import { getCatalog, baseMeta } from '../src/catalog.js';
import { getPlaylistState, getGuideForDate, getSourceSummary } from '../src/data.js';
import { manifest } from '../src/manifest.js';

function sendJson(res, status, payload, cache = 'public, max-age=60, s-maxage=300, stale-while-revalidate=900') {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', cache);
  return res.status(status).json(payload);
}

function getPath(req) {
  const value = req.query?.path;
  if (Array.isArray(value)) return value.map((part) => decodeURIComponent(String(part)));
  if (typeof value === 'string') return value.split('/').filter(Boolean).map((part) => decodeURIComponent(part));

  // Vercel rewrites do not always expose catch-all segments in req.query.
  // Read the rewritten pathname as a fallback so /manifest.json and /health
  // work both through rewrites and direct /api/* requests.
  const pathname = new URL(req.url || '/', 'https://iptvb.invalid').pathname;
  const normalized = pathname.replace(/^\/api\/?/, '');
  return normalized.split('/').filter(Boolean).map((part) => {
    try { return decodeURIComponent(part); } catch { return part; }
  });
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return sendJson(res, 204, {}, 'no-store');
  if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { error: 'Method not allowed' }, 'no-store');

  const segments = getPath(req);
  const route = segments.join('/').replace(/\\/g, '/');
  const last = segments.length - 1;
  if (last >= 0) segments[last] = segments[last].replace(/\.json$/i, '');

  try {
    if (route === 'manifest.json' || route === 'manifest') {
      return sendJson(res, 200, manifest, 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400');
    }

    if (route === 'health') {
      try {
        const state = await getPlaylistState();
        return sendJson(res, 200, { ok: true, addon: 'iptvb', ...getSourceSummary(state) }, 'no-store');
      } catch (error) {
        return sendJson(res, 503, { ok: false, addon: 'iptvb', error: error.message, ...getSourceSummary() }, 'no-store');
      }
    }

    if (segments[0] === 'catalog') {
      const payload = await getCatalog(req, segments.slice(1));
      return sendJson(res, 200, payload);
    }

    if (segments[0] === 'meta') {
      const [type, id] = segments.slice(1);
      if (type !== 'tv' || !id?.startsWith('iptvb:')) return sendJson(res, 200, { meta: null });
      const state = await getPlaylistState();
      const channel = state.channels.find((item) => item.id === id);
      if (!channel) return sendJson(res, 200, { meta: null });

      const today = new Date().toISOString().slice(0, 10);
      let videos = [];
      try {
        const guide = await getGuideForDate(today, [channel]);
        videos = guide.get(channel.id) || [];
      } catch (error) {
        console.warn('[IPTVB EPG metadata]', error.message);
      }
      return sendJson(res, 200, {
        meta: {
          ...baseMeta(channel),
          behaviorHints: { isLive: true, hasScheduledVideos: true },
          videos,
        },
      });
    }

    if (segments[0] === 'stream') {
      const [type, id] = segments.slice(1);
      if (type !== 'tv' || !id?.startsWith('iptvb:')) return sendJson(res, 200, { streams: [] });
      const state = await getPlaylistState();
      const channel = state.channels.find((item) => item.id === id);
      if (!channel) return sendJson(res, 200, { streams: [] });
      return sendJson(res, 200, {
        streams: [{
          name: `IPTVB · ${channel.sourceName}`,
          description: `${channel.name} · ${channel.group}`,
          url: channel.streamUrl,
          behaviorHints: { notWebReady: false },
        }],
      }, 'public, max-age=30, s-maxage=60, stale-while-revalidate=300');
    }

    return sendJson(res, 404, { error: 'Not found' }, 'no-store');
  } catch (error) {
    console.error(`[IPTVB ${segments[0] || 'request'}]`, error);
    const message = segments[0] === 'catalog'
      ? 'Unable to load IPTV catalog'
      : segments[0] === 'meta'
        ? 'Unable to load channel metadata'
        : segments[0] === 'stream'
          ? 'Unable to resolve channel stream'
          : 'Internal error';
    return sendJson(res, 502, { error: message, detail: error.message }, 'no-store');
  }
}
