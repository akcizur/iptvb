import { getPlaylistState, getGuideForDate } from './data.js';

const PAGE_SIZE = 100;

export function baseMeta(channel) {
  return {
    id: channel.id,
    type: 'tv',
    name: channel.name,
    ...(channel.logo ? { poster: channel.logo } : {}),
    posterShape: 'square',
    genres: [channel.sourceName, channel.group].filter(Boolean),
    description: `${channel.sourceName} · ${channel.group}`,
    behaviorHints: { isLive: true, ...(channel.logo ? { defaultPoster: [channel.logo] } : {}) },
  };
}

function extrasFromRequest(req, slug) {
  const result = {};
  // Nuvio sends multiple catalog extras in a single path segment:
  // /catalog/tv/channels/skip=100&date=YYYY-MM-DD.json
  for (const part of slug) {
    for (const item of part.split('&')) {
      const index = item.indexOf('=');
      if (index > 0) {
        const key = item.slice(0, index);
        const value = item.slice(index + 1);
        result[key] = value;
      }
    }
  }
  for (const key of ['date', 'skip', 'search']) {
    if (typeof req.query?.[key] === 'string') result[key] = req.query[key];
  }
  return result;
}

export async function getCatalog(req, slug) {
  const [type, catalogId, ...extraParts] = slug;
  // Nuvio separates the Live TV catalog namespace (channel) from the item
  // type used for metadata/playback (tv). Stremio's Native EPG remains on tv.
  if (type !== 'tv' && type !== 'channel') return { metas: [] };

  const extras = extrasFromRequest(req, extraParts);
  const state = await getPlaylistState();
  let channels = state.channels;
  if (catalogId === 'cz') channels = channels.filter((channel) => channel.sourceId === 'cz');
  else if (catalogId === 'sk') channels = channels.filter((channel) => channel.sourceId === 'sk');
  else if (catalogId !== 'channels') return { metas: [] };

  const search = (extras.search || '').trim().toLocaleLowerCase();
  if (search) channels = channels.filter((channel) =>
    `${channel.name} ${channel.group} ${channel.tvgId}`.toLocaleLowerCase().includes(search));

  const skipValue = Number.parseInt(extras.skip || '0', 10);
  const skip = Number.isFinite(skipValue) && skipValue > 0 ? skipValue : 0;

  if (extras.date && /^\d{4}-\d{2}-\d{2}$/.test(extras.date)) {
    const page = channels.slice(skip, skip + PAGE_SIZE);
    if (!page.length) return { metasDetailed: [] };
    const programs = await getGuideForDate(extras.date, channels);
    return {
      metasDetailed: page.map((channel) => {
        const videos = programs.get(channel.id) || [];
        return {
          ...baseMeta(channel),
          behaviorHints: { isLive: true, hasScheduledVideos: true },
          videos,
        };
      }),
    };
  }

  return { metas: channels.slice(skip, skip + PAGE_SIZE).map(baseMeta) };
}
