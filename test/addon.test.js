import test from 'node:test';
import assert from 'node:assert/strict';
import { manifest } from '../src/manifest.js';
import { getCatalog } from '../src/catalog.js';
import { clearCaches } from '../src/data.js';
import addonHandler from '../api/[...path].js';

const fixtures = {
  'cz.m3u': `#EXTM3U\n#EXTINF:-1 tvg-id="ct1.cz" tvg-name="ČT 1" group-title="České",ČT 1\nhttps://stream.example/ct1.m3u8\n`,
  'sk.m3u': `#EXTM3U\n#EXTINF:-1 tvg-id="jednotka.sk" tvg-name="Jednotka" group-title="Slovenské",Jednotka\nhttps://stream.example/jednotka.m3u8\n`,
  'czech.xml': `<?xml version="1.0"?><tv><channel id="ct1.cz"><display-name>ČT 1</display-name></channel><programme start="20261130090000 +0100" stop="20261130100000 +0100" channel="ct1.cz"><title>Studio ČT</title></programme></tv>`,
  'slovakia.xml': `<?xml version="1.0"?><tv><channel id="jednotka.sk"><display-name>Jednotka</display-name></channel><programme start="20261130100000 +0100" stop="20261130110000 +0100" channel="jednotka.sk"><title>Správy RTVS</title></programme></tv>`,
};

function mockFetch(url) {
  const value = String(url);
  const name = Object.keys(fixtures).find((key) => value.endsWith(key));
  if (!name) throw new Error(`Unexpected fixture URL: ${value}`);
  return Promise.resolve(new Response(fixtures[name], { status: 200, headers: { 'content-type': name.endsWith('.xml') ? 'application/xml' : 'audio/x-mpegurl' } }));
}

test('manifest declares the three TV catalogs and Native EPG', () => {
  assert.deepEqual(manifest.types, ['tv']);
  assert.deepEqual(
    manifest.catalogs.filter((catalog) => catalog.type === 'channel').map((catalog) => catalog.id),
    ['channels', 'cz', 'sk']
  );
  assert.deepEqual(
    manifest.catalogs.filter((catalog) => catalog.type === 'tv').map((catalog) => catalog.id),
    ['channels', 'cz', 'sk']
  );
  assert.ok(manifest.resources.some((resource) =>
    resource.name === 'catalog' && resource.types.includes('channel') && resource.types.includes('tv')
  ));
  assert.equal(manifest.behaviorHints.epgProvider, true);
  assert.ok(manifest.catalogs.filter((catalog) => catalog.type === 'tv')
    .every((catalog) => catalog.extra.some((extra) => extra.name === 'date')));
  assert.ok(manifest.catalogs.filter((catalog) => catalog.type === 'channel')
    .every((catalog) => catalog.showInHome === true));
});

test('combined catalog and dated guide return both regions', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = mockFetch;
  clearCaches();
  try {
    const result = await getCatalog({ query: {} }, ['tv', 'channels']);
    const nuvioResult = await getCatalog({ query: {} }, ['channel', 'channels']);
    assert.deepEqual(nuvioResult.metas, result.metas);
    assert.ok(nuvioResult.metas.every((meta) => meta.type === 'tv'));
    assert.equal(result.metas.length, 2);
    assert.deepEqual(new Set(result.metas.map((meta) => meta.id.split(':')[1])), new Set(['cz', 'sk']));

    const guide = await getCatalog({ query: {} }, ['tv', 'channels', 'date=2026-11-30']);
    assert.equal(guide.metasDetailed.length, 2);
    const czech = guide.metasDetailed.find((meta) => meta.id.startsWith('iptvb:cz:'));
    const slovak = guide.metasDetailed.find((meta) => meta.id.startsWith('iptvb:sk:'));
    assert.equal(czech.videos[0].title, 'Studio ČT');
    assert.equal(slovak.videos[0].title, 'Správy RTVS');
    assert.equal(czech.behaviorHints.hasScheduledVideos, true);

    // Nuvio combines extras in one URL path segment (date=...&skip=...).
    const combinedExtras = await getCatalog(
      { query: {} },
      ['tv', 'channels', 'date=2026-11-30&skip=1']
    );
    assert.equal(combinedExtras.metasDetailed.length, 1);
    assert.equal(combinedExtras.metasDetailed[0].name, 'Jednotka');
    assert.equal(combinedExtras.metasDetailed[0].videos[0].title, 'Správy RTVS');
  } finally {
    globalThis.fetch = originalFetch;
    clearCaches();
  }
});

test('stream endpoint resolves channel ID to its direct playlist URL', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = mockFetch;
  clearCaches();
  const response = {
    statusCode: 0,
    headers: {},
    status(code) { this.statusCode = code; return this; },
    setHeader(key, value) { this.headers[key] = value; },
    json(value) { this.body = value; return this; },
  };
  try {
    const state = await (await import('../src/data.js')).getPlaylistState();
    const channel = state.channels.find((item) => item.sourceId === 'cz');
    await addonHandler({ method: 'GET', query: { path: ['stream', 'tv', `${channel.id}.json`] } }, response);
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.streams[0].url, 'https://stream.example/ct1.m3u8');
  } finally {
    globalThis.fetch = originalFetch;
    clearCaches();
  }
});
