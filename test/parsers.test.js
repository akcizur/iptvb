import test from 'node:test';
import assert from 'node:assert/strict';
import { parseM3U, parseXmlTvDate, parseXmlTvTime } from '../src/parsers.js';

const source = { id: 'cz', name: 'Česko', country: 'CZ', language: 'cs' };

test('parseM3U reads channel attributes, names, logos and stream URLs', () => {
  const playlist = `#EXTM3U\n#EXTINF:-1 tvg-id="ct1.cz" tvg-name="ČT 1" tvg-logo="https://img.example/ct1.png" group-title="České",ČT 1 HD\nhttps://stream.example/ct1.m3u8\n`;
  const channels = parseM3U(playlist, source);
  assert.equal(channels.length, 1);
  assert.equal(channels[0].name, 'ČT 1 HD');
  assert.equal(channels[0].tvgId, 'ct1.cz');
  assert.equal(channels[0].logo, 'https://img.example/ct1.png');
  assert.equal(channels[0].group, 'České');
  assert.equal(channels[0].streamUrl, 'https://stream.example/ct1.m3u8');
  assert.match(channels[0].id, /^iptvb:cz:/);
});

test('parseXmlTvTime respects the supplied UTC offset', () => {
  assert.equal(parseXmlTvTime('20261130090000 +0100'), Date.parse('2026-11-30T08:00:00.000Z'));
});

test('parseXmlTvDate maps programmes by channel id and display name', () => {
  const channels = parseM3U(`#EXTM3U\n#EXTINF:-1 tvg-id="ct1.cz" tvg-name="ČT 1",ČT 1\nhttps://stream.example/ct1.m3u8\n`, source);
  const xml = `<?xml version="1.0"?><tv>
    <channel id="ct1.cz"><display-name>CT 1</display-name></channel>
    <programme start="20261130090000 +0100" stop="20261130100000 +0100" channel="ct1.cz">
      <title lang="cs">Ranní zprávy &amp; počasí</title><desc>Aktuální dění.</desc><category>Zprávy</category>
    </programme>
    <programme start="20261201090000 +0100" stop="20261201100000 +0100" channel="ct1.cz"><title>Zítřejší pořad</title></programme>
  </tv>`;
  const guide = parseXmlTvDate(xml, channels, '2026-11-30');
  const programmes = guide.get(channels[0].id);
  assert.equal(programmes.length, 1);
  assert.equal(programmes[0].title, 'Ranní zprávy & počasí');
  assert.equal(programmes[0].overview, 'Aktuální dění.');
  assert.equal(programmes[0].startTime, '2026-11-30T08:00:00.000Z');
  assert.equal(programmes[0].endTime, '2026-11-30T09:00:00.000Z');
  assert.deepEqual(programmes[0].genres, ['Zprávy']);
});

test('parseM3U ignores non-HTTP streams and malformed entries', () => {
  const playlist = `#EXTM3U\n#EXTINF:-1,Unsupported\nrtmp://stream.example/live\n#EXTINF:-1,Malformed\nnot a url\n`;
  assert.equal(parseM3U(playlist, source).length, 0);
});
