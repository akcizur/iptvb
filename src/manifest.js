import { ADDON } from './sources.js';

const extras = [
  { name: 'skip', isRequired: false },
  { name: 'date', isRequired: false },
  { name: 'search', isRequired: false },
];

export const manifest = {
  id: ADDON.id,
  version: ADDON.version,
  name: ADDON.name,
  description: ADDON.description,
  resources: ['catalog', 'meta', 'stream'],
  types: ['tv'],
  idPrefixes: ['iptvb:'],
  catalogs: [
    { type: 'tv', id: 'channels', name: 'CZ + SK · Live TV', extra: extras },
    { type: 'tv', id: 'cz', name: 'Česko · Live TV', extra: extras },
    { type: 'tv', id: 'sk', name: 'Slovensko · Live TV', extra: extras },
  ],
  behaviorHints: { epgProvider: true },
};
