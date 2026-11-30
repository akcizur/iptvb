# IPTVB · CZ + SK

A small, stateless Stremio Live TV addon for Czech and Slovak M3U playlists, with XMLTV programme data. The project is designed for Stremio-compatible clients such as Nuvio.

## What it provides

- Nuvio-specific `channel` catalogs, plus Stremio `tv` catalogs for Native EPG clients.
- One combined **CZ + SK** catalog and separate Czech and Slovak catalogs.
- Direct HTTP(S) stream resolution from the source M3U entries.
- XMLTV programme data through Stremio's Native EPG contract (`date` catalog extra and `videos` with `startTime` / `endTime`).
- Channel items use Nuvio's expected `tv` item type for metadata and playback, while their catalog type is `channel`.
- No database, user accounts, playlist uploads, or stored credentials.
- In-memory caching with request coalescing and CDN cache headers.
- A small bilingual landing page and a health endpoint.

## Configured sources

| Region | M3U | XMLTV |
|---|---|---|
| Czechia | `https://repo.streamlet.info/playlists/cz.m3u` | `https://www.open-epg.com/app/download.php?file=czech.xml` |
| Slovakia | `https://repo.streamlet.info/playlists/sk.m3u` | `https://www.open-epg.com/app/download.php?file=slovakia.xml` |

Source URLs are defined in [`src/sources.js`](src/sources.js). The addon does not host or redistribute playlist/EPG files; it reads them from their configured upstream locations. Only use sources you are authorised to access.

## Live deployment

- Landing page: https://iptvb-gamma.vercel.app/
- Stremio manifest: https://iptvb-gamma.vercel.app/manifest.json
- Health check: https://iptvb-gamma.vercel.app/health
- Vercel project: https://vercel.com/ruzickajakub95-3555s-projects/iptvb

The GitHub repository is linked to Vercel on the `main` production branch. Every push to `main` triggers a deployment. The project uses the Hobby plan and does not require a database or environment variables.

The production deployment is live. The latest verified health response reported 211 channels (95 CZ, 116 SK), with XMLTV programme records available from both providers. EPG matching is not complete for every channel; see the notes below.

## Add to Nuvio

1. Open **Settings → Addons → Add Addon**.
2. Paste the HTTPS address ending in `/manifest.json`.
3. Install the addon.
4. Open **Discover → TV Channels** and select **TV Channels · CZ + SK**. The Czech and Slovak catalogs are also listed separately.

The manifest exposes `channel` catalogs for Nuvio. Each channel item declares type `tv`, so Nuvio can resolve the corresponding metadata and stream endpoints as expected by its Live TV routing.

**EPG compatibility:** XMLTV data is parsed and exposed via Stremio Native EPG catalogs for clients that implement that protocol. The current Nuvio Smart TV source maps simple catalog responses from `metas` and does not consume Stremio's `metasDetailed` / `epgProvider` EPG contract. Therefore, installing this addon in Nuvio provides the channel list and playback URLs, but does not guarantee a native programme-guide grid in Nuvio.

## Local development

Requirements: Node.js 22 or newer.

```bash
npm test
npm install --global vercel
vercel dev
```

Then use `http://localhost:3000/manifest.json` in a compatible Stremio client on the same network (the client must be able to reach your computer).

## Endpoints

| Endpoint | Purpose |
|---|---|
| `/` | Bilingual setup page |
| `/manifest.json` | Stremio addon manifest |
| `/catalog/channel/channels.json` | Nuvio combined CZ + SK Live TV catalog |
| `/catalog/channel/cz.json` | Nuvio Czech Live TV catalog |
| `/catalog/channel/sk.json` | Nuvio Slovak Live TV catalog |
| `/catalog/tv/channels.json` | Stremio combined CZ + SK catalog / Native EPG |
| `/catalog/tv/cz.json` | Stremio Czech catalog / Native EPG |
| `/catalog/tv/sk.json` | Stremio Slovak catalog / Native EPG |
| `/catalog/tv/channels/date=YYYY-MM-DD.json` | Daily channel guide with programme entries |
| `/meta/tv/{channelId}.json` | Channel metadata and current-day programme list |
| `/stream/tv/{channelId}.json` | Direct stream URL for a channel |
| `/health` | Upstream status, playlist counts, and cache summary |

## Notes and limits

- Playlist and EPG upstreams must be reachable by Vercel. The live health check confirmed both playlist providers and XMLTV parsing at the time of verification; upstream availability can change.
- EPG matching uses `tvg-id` first and XMLTV channel display names as a fallback. If a provider uses unrelated IDs and names, that channel may appear without programme details.
- Only HTTP and HTTPS stream URLs are returned. Unsupported stream protocols are ignored.
- The first request after a cold start downloads and parses source data. Subsequent requests are cached in the warm function instance and by the CDN.
- A channel can appear even when its EPG entry is missing; the guide will simply have no programme rows for that channel.

## Protocol reference

The guide implementation follows the [Stremio Native EPG specification](https://github.com/Stremio/stremio-addon-sdk/blob/master/docs/epg.md): a `tv` catalog with an optional `date` extra, `behaviorHints.epgProvider`, and programme entries with ISO `startTime` and `endTime` values.
