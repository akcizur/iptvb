import { ADDON } from './sources.js';

const epgExtras = [
  { name: 'skip', isRequired: false },
  { name: 'date', isRequired: false },
  { name: 'search', isRequired: false },
];

const channelExtras = [
  { name: 'skip', isRequired: false },
  { name: 'search', isRequired: false },
];

const regions = [
  { id: 'channels', name: 'CZ + SK · Live TV' },
  { id: 'cz', name: 'Česko · Live TV' },
  { id: 'sk', name: 'Slovensko · Live TV' },
];

export const manifest = {
  id: ADDON.id,
  version: ADDON.version,
  name: ADDON.name,
  description: ADDON.description,
  resources: [
    { name: 'catalog', types: ['tv', 'channel'] },
    { name: 'meta', types: ['tv'] },
    { name: 'stream', types: ['tv'] },
  ],
  // A channel is exposed to Nuvio as a channel catalog entry, while the
  // returned meta and stream resources use the tv item type.
  types: ['tv'],
  idPrefixes: ['iptvb:'],
  catalogs: [
    ...regions.map((region) => ({
      type: 'channel',
      id: region.id,
      name: region.id === 'channels' ? 'TV Channels · CZ + SK' : region.name,
      extra: channelExtras,
      pageSize: 100,
      showInHome: true,
    })),
    // Keep Native EPG catalogs for Stremio clients. Nuvio currently consumes
    // the simple metas catalog response, not the Native EPG metasDetailed
    // contract, so these rows are hidden from its Home surface.
    ...regions.map((region) => ({
      type: 'tv',
      id: region.id,
      name: region.id === 'channels' ? 'EPG · CZ + SK' : 'EPG · ' + region.name,
      extra: epgExtras,
      pageSize: 100,
      showInHome: false,
    })),
  ],
  behaviorHints: { epgProvider: true },
};
