# captmate.com

Website for the CaptMate Android app, served by GitHub Pages at https://captmate.com

- `index.html` - the whole page (English / 中文, switch at the top right; text for each language sits in `lang="en"` / `lang="zh"` elements)
- `media/promo.mp4` - the promo film (rendered from navibox/CaptMate `promo2/`)
- `media/clip-*.mp4` - short muted loops cut from the film for the feature sections

Edit and push to `main` to update the site.

## Hosting
The site is served by Cloudflare (Worker `captmate-site` with the files as static assets), deployed by
`.github/workflows/deploy.yml` on every push to `main` (needs the repository secret `CLOUDFLARE_API_TOKEN`).
`worker/index.js` counts APK downloads (D1 table `downloads`) and serves the file named in `download/latest.txt`.
To release a new APK: add `download/CaptMate-<version>.apk`, put its name in `download/latest.txt`,
update `download/latest.json` (version, code = build number, size, file, notes en/zh — the app's update check reads it),
update the version text in `index.html`, and keep a copy as `download/CaptMate-beta.apk` (GitHub Pages fallback).

## Chart catalogue
`charts/catalog.json` lists the app's online chart sources (the app reads it at most once a day). An entry replaces the
built-in source with the same `id` or adds a new one. Fields: `id, title, url` (tile template) or `tilejson, min, max,
attr, overlay, region, area` ([[west,south,east,north],…], omit = worldwide), `packs` ([{title, url, size}] offline
MBTiles downloaded straight from the provider). Add only sources whose licence allows use in the app.

## Premium pages (website purchase via Creem)
`premium.html` (/premium), `premium/success.html`, `premium/cancel.html`, `account.html` (/account), `refund.html`,
`terms.html`, shared `shop.css` + `shop.js`. They talk to the CaptMate API (`/api/...`, code in navibox/CaptMate `server/`).
**Before the launch** they use the TEST server `https://api-staging.captmate.com` (Creem test mode, orange TEST banner),
are not linked from the homepage and carry `noindex`. **Launch** (together with the app sign-in): in `shop.js` set
`API = "https://api.captmate.com"`, remove the `<meta name="robots" content="noindex">` lines, add Premium / My account
links to `index.html`, and set the production API's `CREEM_*` settings (see navibox/CaptMate `server/README.md`).
