/**
 * captmate.com on Cloudflare: the site is served as static assets; this script only runs for requests
 * that are not a file of the site:
 *   /download/CaptMate-beta.apk  -> counts the download (D1) and serves the newest APK named in download/latest.txt
 *   /download/CaptMate-Desktop.zip, /download/CaptMate-<version>.zip -> counts, joined from its parts (see installer)
 *   /download/CaptMate-Relay-<version>.zip -> the forwarding tool, counted and joined the same way
 *   /i/<invite code>             -> the invitation page invite.html (the link and QR code of the desktop app)
 *   www.captmate.com             -> redirects to captmate.com
 */

/** Phone brand from the User-Agent, for the download count (same rule as the install guide in index.html). */
function brand(ua) {
  if (/OpenHarmony|ArkWeb/i.test(ua)) return "harmony-next";
  if (/iPhone|iPad|iPod/.test(ua)) return "ios";
  if (/HONOR/i.test(ua)) return "honor";
  if (/HUAWEI|HarmonyOS|HMSCore/i.test(ua)) return "huawei";
  if (/Xiaomi|Redmi|MiuiBrowser|HyperOS|POCO|\b(2[0-4]\d{2}[0-9A-Z]{3,6}[CGIY]|M2\d{3}[0-9A-Z]{3,})\b/i.test(ua)) return "xiaomi";
  if (/OPPO|OnePlus|realme|HeyTap|\b(RMX\d{4}|CPH\d{4}|P[A-Z]{2}\d{3})\b/i.test(ua)) return "oppo";
  if (/vivo|\bV2\d{3}[A-Z]{0,2}\b/i.test(ua)) return "vivo";
  if (/\bSM-|Samsung/i.test(ua)) return "samsung";
  if (/Android/i.test(ua)) return "android";
  if (/Windows|Macintosh|X11|CrOS/.test(ua)) return "desktop";
  return "other";
}

/**
 * The Windows installer is over the 25 MB limit of a static file: it is kept in parts, download/<name>.parts/<n>.bin, with
 * {size, part, sha256} in info.json there. Ranges are served, so a broken download on a slow ship connection can go on.
 */
async function installer(req, env, ctx, name) {
  const file = (f) => env.ASSETS.fetch(new URL("/download/" + name + ".parts/" + f, req.url));
  const info = await file("info.json");
  if (!info.ok) return new Response("Download not available", { status: 404 });
  const m = await info.json();
  const etag = '"' + m.sha256 + '"', r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("Range") || ""), ifr = req.headers.get("If-Range");
  let from = 0, to = m.size - 1, status = 200;
  if (r && (r[1] || r[2]) && (!ifr || ifr === etag)) {
    if (r[1]) { from = +r[1]; if (r[2]) to = Math.min(to, +r[2]); } else from = Math.max(0, m.size - +r[2]);
    if (from > to) return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + m.size } });
    status = 206;
  }
  const headers = {
    "Content-Type": name.endsWith(".zip") ? "application/zip" : "application/octet-stream", "Content-Disposition": 'attachment; filename="' + name + '"', "Accept-Ranges": "bytes",
    "ETag": etag, "Cache-Control": "no-store, no-transform", "Content-Length": String(to - from + 1),
    ...(status === 206 ? { "Content-Range": "bytes " + from + "-" + to + "/" + m.size } : {}),
  };
  if (req.method === "HEAD") return new Response(null, { status, headers });
  const ua = req.headers.get("User-Agent") || "";
  if (from === 0) ctx.waitUntil(env.DB.prepare("INSERT INTO downloads (t, file, country, ua, brand) VALUES (?, ?, ?, ?, ?)")
    .bind(Date.now(), name, (req.cf && req.cf.country) || "", ua.slice(0, 120), brand(ua)).run().catch(() => {}));
  const { readable, writable } = new FixedLengthStream(to - from + 1);
  const send = async () => {
    for (let i = Math.floor(from / m.part); i * m.part <= to; i++) {
      const at = i * m.part, a = Math.max(0, from - at), b = Math.min(m.part, m.size - at, to - at + 1);
      const whole = a === 0 && b === Math.min(m.part, m.size - at);
      const res = await file(i + ".bin");
      if (!res.ok) throw new Error("part missing: " + i);
      if (whole) await res.body.pipeTo(writable, { preventClose: true });
      else { const w = writable.getWriter(); await w.write(new Uint8Array(await res.arrayBuffer(), a, b - a)); w.releaseLock(); }
    }
    await writable.close();
  };
  ctx.waitUntil(send().catch((e) => writable.abort(e).catch(() => {})));
  return new Response(readable, { status, headers });
}

export default {
  async fetch(req, env, ctx) {
    const u = new URL(req.url);
    if (u.hostname === "www.captmate.com") return Response.redirect("https://captmate.com" + u.pathname + u.search, 301);
    // "/invite", not "/invite.html": the latter is answered with a redirect, which would lose the code in the address
    if (/^\/i\/[A-Za-z0-9]{6}\/?$/.test(u.pathname)) return env.ASSETS.fetch(new URL("/invite", u));
    if (u.pathname === "/download/CaptMate-beta.apk" || u.pathname === "/download" || u.pathname === "/download/") {
      const name = (await (await env.ASSETS.fetch(new URL("/download/latest.txt", u))).text()).trim();
      const apk = await env.ASSETS.fetch(new URL("/download/" + name, u));
      if (!apk.ok) return new Response("Download not available", { status: 503 });
      const ua = req.headers.get("User-Agent") || "";
      if (req.method === "GET") ctx.waitUntil(env.DB.prepare("INSERT INTO downloads (t, file, country, ua, brand) VALUES (?, ?, ?, ?, ?)")
        .bind(Date.now(), name, (req.cf && req.cf.country) || "", ua.slice(0, 120), brand(ua)).run().catch(() => {}));
      return new Response(apk.body, { headers: {
        "Content-Type": "application/vnd.android.package-archive",
        ...(apk.headers.get("Content-Length") ? { "Content-Length": apk.headers.get("Content-Length") } : {}),
        "Content-Disposition": 'attachment; filename="' + name + '"',
        "Cache-Control": "no-store",
      } });
    }
    // small update of the installed desktop program, e.g. CaptMate-1.1.2-to-1.1.3.upd (made by tools/desktop-update in navibox/CaptMate)
    const upd = /^\/download\/(CaptMate-[0-9.]{3,15}-to-[0-9.]{3,15}\.upd)$/.exec(u.pathname);
    if (upd && (req.method === "GET" || req.method === "HEAD")) return installer(req, env, ctx, upd[1]);
    const relay = /^\/download\/(CaptMate-Relay-\d+(?:\.\d+){1,3}\.zip)$/.exec(u.pathname);
    if (relay && (req.method === "GET" || req.method === "HEAD")) return installer(req, env, ctx, relay[1]);
    const desk = /^\/download\/CaptMate-(Desktop|\d+(?:\.\d+){1,3})\.(msi|zip)$/.exec(u.pathname);
    // the MSI alone was served for a few hours on 2026-12-26: its links lead to the newest ZIP
    if (desk && desk[2] === "msi") return Response.redirect("https://captmate.com/download/CaptMate-Desktop.zip", 302);
    if (desk && (req.method === "GET" || req.method === "HEAD")) {
      const v = desk[1] !== "Desktop" ? desk[1] : JSON.parse(await (await env.ASSETS.fetch(new URL("/download/desktop.json", u))).text()).version;
      return installer(req, env, ctx, "CaptMate-" + v + "." + desk[2]);
    }
    return env.ASSETS.fetch(req);
  },
};
