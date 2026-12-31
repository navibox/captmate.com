# captmate.com

Website for the CaptMate Android app, served by GitHub Pages at https://captmate.com

- `index.html` - the whole page (English / 中文, switch at the top right; text for each language sits in `lang="en"` / `lang="zh"` elements)
- `manual/` - the illustrated user manual (/manual/, zh / en); screenshots of the Android app in `manual/img/{zh,en}/` — update it when the app's screens change
- `media/promo.mp4` - the promo film (rendered from navibox/CaptMate `promo2/`)
- `media/clip-*.mp4` - short muted loops cut from the film for the feature sections

Edit and push to `main` to update the site.

## Hosting
The site is served by Cloudflare (Worker `captmate-site` with the files as static assets), deployed by
`.github/workflows/deploy.yml` on every push to `main` (needs the repository secret `CLOUDFLARE_API_TOKEN`).
`worker/index.js` counts APK downloads (D1 table `downloads`: t, file, country, ua, brand) and serves the file named in `download/latest.txt`.
`brand` (since 2026-12-21) comes from the full User-Agent: huawei, honor, xiaomi, oppo, vivo, samsung, harmony-next, ios, android, desktop, other.
**Install guide** (design InstallGuide, 2026-12-21): tapping "Download APK" on a Huawei / Honor / Xiaomi / OPPO / vivo / Samsung phone
starts the download and opens a sheet with that brand's install steps (Huawei Pure mode etc.); HarmonyOS NEXT and iPhone / iPad first see
"this phone cannot install it" with Download anyway / Copy link; "Can't install?" under the buttons opens the same sheet.
The brand rule is in `index.html` and `worker/index.js`: change both.
To release a new APK: add `download/CaptMate-<version>.apk`, put its name in `download/latest.txt`,
update `download/latest.json` (version, code = build number, size, file, notes en/zh — the app's update check reads it),
update the version text in `index.html`, and keep a copy as `download/CaptMate-beta.apk` (GitHub Pages fallback).
The download card in `index.html` offers both Google Play (`https://play.google.com/store/apps/details?id=com.captmate.app`)
and the website APK; the Play version updates through Google Play and does not read `download/latest.json`.

## Windows desktop version
The installer is over Cloudflare's 25 MB file limit, so it is kept in 4 MiB parts: `download/CaptMate-<version>.zip.parts/<n>.bin` from 0
(the ZIP holds the MSI and README-INSTALL.txt: browsers warn less about a ZIP than about an unsigned MSI; `.msi` addresses lead to the newest ZIP)
and `info.json` = `{"size","part","sha256"}`. `worker/index.js` joins them (with ranges) and counts the download.
`/download/CaptMate-Desktop.zip` serves the version in `download/desktop.json`.
Small updates of the installed program (`CaptMate-<from>-to-<to>.upd`) are kept the same way; see `docs/desktop-release.md` in navibox/CaptMate.
To release: add the parts, change `download/desktop.json` (the app's update check reads it) and the version text and file name in `index.html`,
and delete the parts of the version before the last one.

CaptMate Relay (the forwarding tool) is kept the same way as `download/CaptMate-Relay-<version>.zip.parts/`; the page does not link it yet.

## Invitation links
`captmate.com/i/<6-character code>` (from "Invite a friend" in the desktop app) is answered by `worker/index.js` with `invite.html`,
which shows the code and the Windows download. Rules and server: `docs/plan-referral.md` in navibox/CaptMate.

## Chart catalogue
`charts/catalog.json` lists the app's online chart sources (the app reads it at most once a day). An entry replaces the
built-in source with the same `id` or adds a new one. Fields: `id, title, url` (tile template) or `tilejson, min, max,
attr, overlay, region, area` ([[west,south,east,north],…], omit = worldwide), `packs` ([{title, url, size}] offline
MBTiles downloaded straight from the provider). Add only sources whose licence allows use in the app.

## Premium pages (website purchase via Creem)
`premium.html` (/premium), `premium/success.html`, `premium/cancel.html`, `account.html` (/account), `refund.html`,
`terms.html`, shared `shop.css` + `shop.js`. They talk to the CaptMate API (`/api/...`, code in navibox/CaptMate `server/`).
**Live since 2026-11-25** (with app 2.1.44): `shop.js` uses the production API `https://api.captmate.com` (Creem live,
real payments); Premium and My account are in the homepage menu. Pointing `API` at `https://api-staging.captmate.com`
gives a test copy (Creem test mode, orange TEST banner).
`partner.html` (/partner?c=CODE&k=KEY, noindex, not linked anywhere): a partner captain's private read-only stats for their
own coupon code (counts + orders without customer data; design PartnerStats). Links are made with `POST /api/admin/partner`.
