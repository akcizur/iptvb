import { createHash } from 'node:crypto';

export function decodeXml(value = '') {
  return String(value)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([\da-f]{1,6});/gi, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&#(\d{1,7});/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .trim();
}

export function normalizeName(value = '') {
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b(hd|fhd|uhd|4k|backup|live)\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function parseAttributes(value = '') {
  const attrs = {};
  const expression = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s,]+))/g;
  for (const match of value.matchAll(expression)) {
    attrs[match[1].toLowerCase()] = decodeXml(match[2] ?? match[3] ?? match[4] ?? '');
  }
  return attrs;
}

function splitExtinf(line) {
  const raw = line.slice(line.indexOf(':') + 1);
  let quote = '';
  let comma = -1;
  for (let i = 0; i < raw.length; i += 1) {
    const char = raw[i];
    if ((char === '"' || char === "'") && (!quote || quote === char)) {
      quote = quote ? '' : char;
    } else if (char === ',' && !quote) {
      comma = i;
      break;
    }
  }
  if (comma < 0) return { attrs: {}, name: '' };
  const header = raw.slice(0, comma).trim();
  const firstSpace = header.search(/\s/);
  const attributes = firstSpace < 0 ? '' : header.slice(firstSpace + 1);
  return {
    attrs: parseAttributes(attributes),
    name: decodeXml(raw.slice(comma + 1)),
  };
}

export function parseM3U(text, source) {
  const channels = [];
  const lines = String(text).replace(/^\uFEFF/, '').split(/\r?\n/);
  let pending = null;

  for (const lineValue of lines) {
    const line = lineValue.trim();
    if (!line) continue;

    if (line.startsWith('#EXTINF:')) {
      pending = splitExtinf(line);
      continue;
    }
    if (line.startsWith('#EXTGRP:') && pending) {
      pending.attrs['group-title'] ||= decodeXml(line.slice(8));
      continue;
    }
    if (line.startsWith('#') || !pending) continue;

    let streamUrl;
    try {
      const parsed = new URL(line);
      if (!['http:', 'https:'].includes(parsed.protocol)) {
        pending = null;
        continue;
      }
      streamUrl = parsed.toString();
    } catch {
      pending = null;
      continue;
    }

    const attrs = pending.attrs;
    const name = pending.name || attrs['tvg-name'] || attrs['tvg-id'] || 'Unnamed channel';
    const stableKey = attrs['tvg-id'] || attrs['tvg-name'] || name;
    const digest = createHash('sha1')
      .update(`${source.id}\0${stableKey}\0${streamUrl}`)
      .digest('hex')
      .slice(0, 16);

    channels.push({
      id: `iptvb:${source.id}:${digest}`,
      sourceId: source.id,
      sourceName: source.name,
      country: source.country,
      language: source.language,
      name,
      tvgId: attrs['tvg-id'] || '',
      tvgName: attrs['tvg-name'] || '',
      logo: attrs['tvg-logo'] || '',
      group: attrs['group-title'] || 'Other',
      streamUrl,
    });
    pending = null;
  }

  return channels;
}

export function parseXmlTvTime(value) {
  const match = String(value).trim().match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?:\s*([+-])(\d{2})(\d{2})|\s*Z)?/);
  if (!match) return null;
  const [, year, month, day, hour, minute, second, sign, offsetHour, offsetMinute] = match;
  const base = Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second));
  if (!sign) return base;
  const offset = (Number(offsetHour) * 60 + Number(offsetMinute)) * (sign === '+' ? 1 : -1);
  return base - offset * 60_000;
}

function tagText(xml, tag) {
  const match = xml.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  return match ? decodeXml(match[1].replace(/<[^>]+>/g, '')) : '';
}

function addTarget(map, key, channel) {
  if (!key) return;
  const normalized = normalizeName(key);
  if (!normalized) return;
  const existing = map.get(normalized) || [];
  if (!existing.some((item) => item.id === channel.id)) existing.push(channel);
  map.set(normalized, existing);
}

/** Parse just one UTC date from an XMLTV document and map it to playlist channels. */
export function parseXmlTvDate(xml, channels, date) {
  const dayStart = Date.parse(`${date}T00:00:00.000Z`);
  if (!Number.isFinite(dayStart)) throw new Error(`Invalid EPG date: ${date}`);
  const dayEnd = dayStart + 86_400_000;
  const channelByXmlId = new Map();
  const channelsByName = new Map();
  const programs = new Map();

  for (const channel of channels) {
    addTarget(channelsByName, channel.name, channel);
    addTarget(channelsByName, channel.tvgName, channel);
    if (channel.tvgId) {
      const id = normalizeName(channel.tvgId);
      const matches = channelByXmlId.get(id) || [];
      matches.push(channel);
      channelByXmlId.set(id, matches);
    }
  }

  // XMLTV channel definitions provide display-name aliases when tvg-id differs.
  const channelTag = /<channel\b([^>]*)>([\s\S]*?)<\/channel>/gi;
  for (const match of xml.matchAll(channelTag)) {
    const attrs = parseAttributes(match[1]);
    const xmlId = normalizeName(attrs.id || '');
    if (!xmlId) continue;
    const mapped = channelByXmlId.get(xmlId) || [];
    const names = [...match[2].matchAll(/<display-name(?:\s[^>]*)?>([\s\S]*?)<\/display-name>/gi)]
      .map((item) => decodeXml(item[1].replace(/<[^>]+>/g, '')));
    for (const name of names) {
      for (const channel of channelsByName.get(normalizeName(name)) || []) {
        if (!mapped.some((item) => item.id === channel.id)) mapped.push(channel);
      }
    }
    if (mapped.length) channelByXmlId.set(xmlId, mapped);
  }

  const programmeTag = /<programme\b([^>]*)>([\s\S]*?)<\/programme>/gi;
  for (const match of xml.matchAll(programmeTag)) {
    const attrs = parseAttributes(match[1]);
    const targets = channelByXmlId.get(normalizeName(attrs.channel || '')) || [];
    if (!targets.length) continue;

    const start = parseXmlTvTime(attrs.start || '');
    const end = parseXmlTvTime(attrs.stop || '');
    if (start === null || end === null || end <= start || start >= dayEnd || end <= dayStart) continue;

    const body = match[2];
    const title = tagText(body, 'title') || 'Programme';
    const overview = tagText(body, 'desc');
    const genres = [...body.matchAll(/<category(?:\s[^>]*)?>([\s\S]*?)<\/category>/gi)]
      .map((item) => decodeXml(item[1].replace(/<[^>]+>/g, '')))
      .filter(Boolean);
    const startTime = new Date(start).toISOString();
    const endTime = new Date(end).toISOString();
    const runtimeMinutes = Math.max(1, Math.round((end - start) / 60_000));

    for (const channel of targets) {
      const list = programs.get(channel.id) || [];
      list.push({
        id: `${channel.id}:epg:${startTime}`,
        title,
        released: startTime,
        startTime,
        endTime,
        runtime: `${runtimeMinutes} min`,
        ...(overview ? { overview } : {}),
        ...(genres.length ? { genres } : {}),
      });
      programs.set(channel.id, list);
    }
  }

  for (const list of programs.values()) list.sort((a, b) => a.startTime.localeCompare(b.startTime));
  return programs;
}
