# IPTVB · CZ + SK

A small, stateless Stremio Live TV addon for Czech and Slovak M3U playlists, with XMLTV programme data. The project is designed for Stremio-compatible clients such as Nuvio.

## What it provides

- One combined **CZ + SK** TV catalog, plus separate Czech and Slovak catalogs.
- Direct HTTP(S) stream resolution from the source M3U entries.
- XMLTV programme data through Stremio's Native EPG contract (`date` catalog extra and `videos` with `startTime` / `endTime`).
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

The deployment itself is `READY`. Playlist and XMLTV source reachability still needs to be confirmed through the live `/health` endpoint.

## Add to Nuvio

1. Open **Settings → Addons → Add Addon**.
2. Paste the HTTPS address ending in `/manifest.json`.
3. Install the addon.
4. Open **Discover → TV Channels** and select **IPTVB · CZ + SK · Live TV**. The Czech and Slovak catalogs are also listed separately.

The client must support the Stremio `tv` catalog type. Native EPG rendering depends on the client's implementation of Stremio's Native EPG contract.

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
| `/catalog/tv/channels.json` | Combined CZ + SK channel catalog |
| `/catalog/tv/cz.json` | Czech channel catalog |
| `/catalog/tv/sk.json` | Slovak channel catalog |
| `/catalog/tv/channels/date=YYYY-MM-DD.json` | Daily channel guide with programme entries |
| `/meta/tv/{channelId}.json` | Channel metadata and current-day programme list |
| `/stream/tv/{channelId}.json` | Direct stream URL for a channel |
| `/health` | Upstream status, playlist counts, and cache summary |

## Notes and limits

- Playlist and EPG upstreams must be reachable by Vercel. This environment could not directly verify the four provider URLs, so check `/health` after the first deployment.
- EPG matching uses `tvg-id` first and XMLTV channel display names as a fallback. If a provider uses unrelated IDs and names, that channel may appear without programme details.
- Only HTTP and HTTPS stream URLs are returned. Unsupported stream protocols are ignored.
- The first request after a cold start downloads and parses source data. Subsequent requests are cached in the warm function instance and by the CDN.
- A channel can appear even when its EPG entry is missing; the guide will simply have no programme rows for that channel.

## Protocol reference

The guide implementation follows the [Stremio Native EPG specification](https://github.com/Stremio/stremio-addon-sdk/blob/master/docs/epg.md): a `tv` catalog with an optional `date` extra, `behaviorHints.epgProvider`, and programme entries with ISO `startTime` and `endTime` values.
