/**
 * captmate.com on Cloudflare: the site is served as static assets; this script only runs for requests
 * that are not a file of the site:
 *   /download/CaptMate-beta.apk  -> counts the download (D1) and serves the newest APK named in download/latest.txt
 *   /download/CaptMate-Desktop.zip, /download/CaptMate-<version>.zip -> counts, joined from its parts (see installer)
 *   /download/CaptMate-Relay-<version>.zip -> the forwarding tool, counted and joined the same way
 *   /i/<invite code>             -> the invitation page invite.html (the link and QR code of the desktop app), and a cookie
 *                                   that keeps the code for 30 days
 *   …-Desktop.zip?i=<code>-<day> -> the installer with the MSI inside renamed to carry the code and the day of the download
 *                                   (design DesktopInvite v3: the installed program reads that name, nobody types a code);
 *                                   ?i=<code> or the cookie lead there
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

const CODE = /^[A-HJKMNP-Z2-9]{6}$/;
const today = () => new Date().toISOString().slice(2, 10).replaceAll("-", "");

/** the bytes [from, to) of a file kept in parts */
async function range(file, m, from, to) {
  const out = new Uint8Array(to - from);
  for (let i = Math.floor(from / m.part); i * m.part < to; i++) {
    const res = await file(i + ".bin");
    if (!res.ok) throw new Error("part missing: " + i);
    const at = i * m.part, a = Math.max(0, from - at), b = Math.min(m.part, to - at);
    out.set(new Uint8Array(await res.arrayBuffer()).subarray(a, b), at + a - from);
  }
  return out;
}

/**
 * The same ZIP with its first entry, the MSI, renamed to CaptMate-<version>-<code>-<day>.msi. Only the two places the name
 * stands change (the entry's own header and the list at the end), so the file is given as: a new head, the old bytes between
 * [mid, end), a new tail. null: not a ZIP of that shape, and the file is served as it is.
 */
async function carrying(file, m, code, day) {
  const local = await range(file, m, 0, 30 + 512), lv = new DataView(local.buffer);
  const nameLen = lv.getUint16(26, true), extraLen = lv.getUint16(28, true), text = new TextDecoder(), bytes = new TextEncoder();
  const old = text.decode(local.subarray(30, 30 + nameLen));
  if (lv.getUint32(0, true) !== 0x04034b50 || !/^CaptMate-[0-9.]+\.msi$/.test(old)) return null;
  const name = bytes.encode(old.replace(/\.msi$/, "-" + code + "-" + day + ".msi")), delta = name.length - nameLen;
  const last = await range(file, m, Math.max(0, m.size - 65536), m.size), lastAt = m.size - last.length, ev = new DataView(last.buffer);
  let e = last.length - 22;
  while (e >= 0 && ev.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) return null;
  const cdAt = ev.getUint32(e + 16, true);
  if (cdAt < lastAt) return null;
  const head = new Uint8Array(30 + name.length + extraLen);
  head.set(local.subarray(0, 30)); head.set(name, 30); head.set(local.subarray(30 + nameLen, 30 + nameLen + extraLen), 30 + name.length);
  new DataView(head.buffer).setUint16(26, name.length, true);
  const tail = new Uint8Array(m.size - cdAt + delta), tv = new DataView(tail.buffer);
  let from = cdAt - lastAt, to = 0;
  while (from < e) {
    const n = ev.getUint16(from + 28, true), rest = ev.getUint16(from + 30, true) + ev.getUint16(from + 32, true), offset = ev.getUint32(from + 42, true);
    const first = offset === 0, nn = first ? name.length : n;
    tail.set(last.subarray(from, from + 46), to);
    tail.set(first ? name : last.subarray(from + 46, from + 46 + n), to + 46);
    tail.set(last.subarray(from + 46 + n, from + 46 + n + rest), to + 46 + nn);
    tv.setUint16(to + 28, nn, true);
    if (!first) tv.setUint32(to + 42, offset + delta, true);
    from += 46 + n + rest; to += 46 + nn + rest;
  }
  tail.set(last.subarray(e), to);
  tv.setUint32(to + 12, ev.getUint32(e + 12, true) + delta, true);
  tv.setUint32(to + 16, cdAt + delta, true);
  return { head, mid: 30 + nameLen + extraLen, end: cdAt, tail, size: m.size + 2 * delta };   // the name stands twice
}

/**
 * The Windows installer is over the 25 MB limit of a static file: it is kept in parts, download/<name>.parts/<n>.bin, with
 * {size, part, sha256} in info.json there. Ranges are served, so a broken download on a slow ship connection can go on.
 */
async function installer(req, env, ctx, name, carry) {
  const file = (f) => env.ASSETS.fetch(new URL("/download/" + name + ".parts/" + f, req.url));
  const info = await file("info.json");
  if (!info.ok) return new Response("Download not available", { status: 404 });
  const m = await info.json();
  const c = carry ? await carrying(file, m, carry.code, carry.day) : null, size = c ? c.size : m.size;
  const etag = '"' + m.sha256 + (c ? "-" + carry.code + carry.day : "") + '"', r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("Range") || ""), ifr = req.headers.get("If-Range");
  let from = 0, to = size - 1, status = 200;
  if (r && (r[1] || r[2]) && (!ifr || ifr === etag)) {
    if (r[1]) { from = +r[1]; if (r[2]) to = Math.min(to, +r[2]); } else from = Math.max(0, size - +r[2]);
    if (from > to) return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + size } });
    status = 206;
  }
  const headers = {
    "Content-Type": name.endsWith(".zip") ? "application/zip" : "application/octet-stream", "Content-Disposition": 'attachment; filename="' + name + '"', "Accept-Ranges": "bytes",
    "ETag": etag, "Cache-Control": "no-store, no-transform", "Content-Length": String(to - from + 1),
    ...(status === 206 ? { "Content-Range": "bytes " + from + "-" + to + "/" + size } : {}),
  };
  if (req.method === "HEAD") return new Response(null, { status, headers });
  const ua = req.headers.get("User-Agent") || "";
  if (from === 0) ctx.waitUntil(env.DB.prepare("INSERT INTO downloads (t, file, country, ua, brand) VALUES (?, ?, ?, ?, ?)")
    .bind(Date.now(), name, (req.cf && req.cf.country) || "", ua.slice(0, 120), brand(ua)).run().catch(() => {}));
  const { readable, writable } = new FixedLengthStream(to - from + 1);
  // the bytes [a, b) of the stored file
  const stored = async (a, b) => {
    for (let i = Math.floor(a / m.part); i * m.part < b; i++) {
      const at = i * m.part, whole = Math.min(m.part, m.size - at), x = Math.max(0, a - at), y = Math.min(whole, b - at);
      const res = await file(i + ".bin");
      if (!res.ok) throw new Error("part missing: " + i);
      if (x === 0 && y === whole) await res.body.pipeTo(writable, { preventClose: true });
      else await put(new Uint8Array(await res.arrayBuffer(), x, y - x));
    }
  };
  const put = async (bytes) => { const w = writable.getWriter(); await w.write(bytes); w.releaseLock(); };
  const send = async () => {
    if (!c) await stored(from, to + 1);
    else {
      // head, the old bytes between, tail: each only as far as the asked range reaches into it
      const mid = c.head.length, tail = mid + (c.end - c.mid), end = to + 1;
      if (from < mid) await put(c.head.subarray(from, Math.min(end, mid)));
      if (end > mid && from < tail) await stored(c.mid + Math.max(0, from - mid), c.mid + Math.min(end, tail) - mid);
      if (end > tail) await put(c.tail.subarray(Math.max(0, from - tail), end - tail));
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
    const invite = /^\/i\/([A-Za-z0-9]{6})\/?$/.exec(u.pathname);
    if (invite) {
      const page = await env.ASSETS.fetch(new URL("/invite", u)), code = invite[1].toUpperCase();
      if (!CODE.test(code)) return page;
      const res = new Response(page.body, page);
      // for a later download from this browser without the link; dl.captmate.com gets it too
      res.headers.append("Set-Cookie", "cm_invite=" + code + "; Max-Age=2592000; Path=/; Secure; HttpOnly; SameSite=Lax"
        + (u.hostname.endsWith("captmate.com") ? "; Domain=captmate.com" : ""));
      return res;
    }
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
      const asked = /^([A-Za-z0-9]{6})(?:-(\d{6}))?$/.exec(u.searchParams.get("i") || "");
      const kept = /(?:^|;\s*)cm_invite=([A-HJKMNP-Z2-9]{6})(?:;|$)/.exec(req.headers.get("Cookie") || "");
      const code = asked ? asked[1].toUpperCase() : desk[1] === "Desktop" && kept ? kept[1] : "";
      if (code && CODE.test(code)) {
        // the day is put into the address once, so that a download broken off and taken up again is the same file
        if (!asked || !asked[2]) return new Response(null, { status: 302, headers: { Location: u.pathname + "?i=" + code + "-" + today(), "Cache-Control": "no-store" } });
        return installer(req, env, ctx, "CaptMate-" + v + "." + desk[2], { code, day: asked[2] });
      }
      return installer(req, env, ctx, "CaptMate-" + v + "." + desk[2]);
    }
    return env.ASSETS.fetch(req);
  },
};
