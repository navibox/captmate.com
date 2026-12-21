/**
 * captmate.com on Cloudflare: the site is served as static assets; this script only runs for requests
 * that are not a file of the site:
 *   /download/CaptMate-beta.apk  -> counts the download (D1) and serves the newest APK named in download/latest.txt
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
export default {
  async fetch(req, env, ctx) {
    const u = new URL(req.url);
    if (u.hostname === "www.captmate.com") return Response.redirect("https://captmate.com" + u.pathname + u.search, 301);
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
    return env.ASSETS.fetch(req);
  },
};
