/**
 * Public source configuration. These URLs are intentionally kept in one file
 * so a playlist or EPG provider can be replaced without touching addon logic.
 * Do not put private subscription credentials in this public repository.
 */
export const SOURCES = Object.freeze([
  {
    id: 'cz',
    name: 'Česko',
    country: 'CZ',
    language: 'cs',
    playlistUrl: 'https://repo.streamlet.info/playlists/cz.m3u',
    epgUrl: 'https://www.open-epg.com/app/download.php?file=czech.xml',
  },
  {
    id: 'sk',
    name: 'Slovensko',
    country: 'SK',
    language: 'sk',
    playlistUrl: 'https://repo.streamlet.info/playlists/sk.m3u',
    epgUrl: 'https://www.open-epg.com/app/download.php?file=slovakia.xml',
  },
]);

export const ADDON = Object.freeze({
  id: 'com.akcizur.iptvb',
  version: '1.0.0',
  name: 'IPTVB · CZ + SK',
  description: 'Live TV channels for Czechia and Slovakia with XMLTV programme guide.',
});
