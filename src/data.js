import { SOURCES } from './sources.js';
import { parseM3U, parseXmlTvDate } from './parsers.js';

const PLAYLIST_TTL_MS = 10 * 60 * 1000;
const EPG_TTL_MS = 15 * 60 * 1000;
const MAX_PLAYLIST_BYTES = 20 * 1024 * 1024;
const MAX_EPG_BYTES = 80 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 25_000;

let playlistCache = null;
let playlistPending = null;
const playlistBySource = new Map();
const epgCache = new Map();
const epgPending = new Map();
const epgSourceCache = new Map();
const lastEpgStatus = new Map();

async function fetchText(url, maxBytes) {
  const response = await fetch(url, {
    headers: {
      accept: 'application/xml,text/xml,application/x-mpegURL,audio/x-mpegurl,*/*',
      'user-agent': 'IPTVB/1.0 (+https://github.com/akcizur/iptvb)',
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    redirect: 'follow',
  });
  if (!response.ok) throw new Error(`Upstream returned HTTP ${response.status}`);

  const declaredSize = Number(response.headers.get('content-length') || 0);
  if (declaredSize > maxBytes) throw new Error(`Upstream file exceeds ${Math.round(maxBytes / 1024 / 1024)} MB limit`);

  const decoder = new TextDecoder();
  let text = '';
  let received = 0;
  if (!response.body) return '';
  for await (const chunk of response.body) {
    received += chunk.byteLength;
    if (received > maxBytes) throw new Error(`Upstream file exceeds ${Math.round(maxBytes / 1024 / 1024)} MB limit`);
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}

export async function getPlaylistState({ force = false } = {}) {
  const now = Date.now();
  if (!force && playlistCache && playlistCache.expiresAt > now) return playlistCache;
  if (playlistPending) return playlistPending;

  playlistPending = (async () => {
    const results = await Promise.all(SOURCES.map(async (source) => {
      try {
        const text = await fetchText(source.playlistUrl, MAX_PLAYLIST_BYTES);
        const channels = parseM3U(text, source);
        if (!channels.length) throw new Error('Playlist returned no valid HTTP(S) channels');
        return { source, channels, status: { id: source.id, name: source.name, ok: true, channels: channels.length } };
      } catch (error) {
        const staleChannels = playlistBySource.get(source.id) || [];
        return {
          source,
          channels: staleChannels,
          status: {
            id: source.id,
            name: source.name,
            ok: false,
            stale: staleChannels.length > 0,
            channels: staleChannels.length,
            error: error.message,
          },
        };
      }
    }));

    for (const item of results) {
      if (item.status.ok) playlistBySource.set(item.source.id, item.channels);
    }
    const channels = results.flatMap((item) => item.channels);
    const status = results.map((item) => item.status);
    if (!channels.length && playlistCache?.channels?.length) {
      return { ...playlistCache, stale: true, sourceStatus: status };
    }
    if (!channels.length) {
      const reasons = status.map((item) => `${item.name}: ${item.error}`).join('; ');
      throw new Error(`No IPTV playlists could be loaded. ${reasons}`);
    }

    channels.sort((a, b) => a.name.localeCompare(b.name, 'cs', { sensitivity: 'base' }));
    const next = {
      channels,
      sourceStatus: status,
      refreshedAt: new Date().toISOString(),
      expiresAt: now + PLAYLIST_TTL_MS,
      stale: false,
    };
    playlistCache = next;
    return next;
  })();

  try {
    return await playlistPending;
  } finally {
    playlistPending = null;
  }
}

export async function getGuideForDate(date, channels) {
  const sourceIds = new Set(channels.map((channel) => channel.sourceId));
  const selectedSources = SOURCES.filter((source) => sourceIds.has(source.id));
  const result = new Map();

  await Promise.all(selectedSources.map(async (source) => {
    const key = `${source.id}:${date}`;
    const cached = epgCache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      for (const [channelId, videos] of cached.programs) result.set(channelId, videos);
      return;
    }
    if (epgPending.has(key)) {
      try {
        const programs = await epgPending.get(key);
        for (const [channelId, videos] of programs) result.set(channelId, videos);
      } catch (error) {
        lastEpgStatus.set(source.id, { id: source.id, name: source.name, ok: false, date, error: error.message });
      }
      return;
    }

    const pending = (async () => {
      const previous = epgSourceCache.get(source.id);
      let xml;
      let stale = false;
      try {
        if (previous && previous.expiresAt > Date.now()) {
          xml = previous.xml;
        } else {
          xml = await fetchText(source.epgUrl, MAX_EPG_BYTES);
          epgSourceCache.set(source.id, { xml, expiresAt: Date.now() + EPG_TTL_MS });
        }
      } catch (error) {
        if (!previous?.xml) throw error;
        xml = previous.xml;
        stale = true;
      }

      if (!/<tv(?:\s|>)/i.test(xml)) throw new Error('EPG response is not an XMLTV document');
      const scopedChannels = channels.filter((channel) => channel.sourceId === source.id);
      const programs = parseXmlTvDate(xml, scopedChannels, date);
      lastEpgStatus.set(source.id, {
        id: source.id,
        name: source.name,
        ok: true,
        stale,
        date,
        programmes: [...programs.values()].reduce((sum, items) => sum + items.length, 0),
      });
      epgCache.set(key, { programs, expiresAt: Date.now() + EPG_TTL_MS });
      return programs;
    })();

    epgPending.set(key, pending);
    try {
      const programs = await pending;
      for (const [channelId, videos] of programs) result.set(channelId, videos);
    } catch (error) {
      lastEpgStatus.set(source.id, { id: source.id, name: source.name, ok: false, date, error: error.message });
      // A broken guide source must not take its TV channel catalog offline.
    } finally {
      epgPending.delete(key);
    }
  }));

  return result;
}

export function getSourceSummary(state = playlistCache) {
  return {
    refreshedAt: state?.refreshedAt || null,
    stale: Boolean(state?.stale),
    channels: state?.channels?.length || 0,
    sources: state?.sourceStatus || SOURCES.map((source) => ({ id: source.id, name: source.name, ok: null })),
    epgCacheEntries: epgCache.size,
    epg: [...lastEpgStatus.values()],
  };
}

export function clearCaches() {
  playlistCache = null;
  playlistPending = null;
  playlistBySource.clear();
  epgCache.clear();
  epgPending.clear();
  epgSourceCache.clear();
  lastEpgStatus.clear();
}
