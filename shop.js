/* Premium / account pages: language switch, the API address, small helpers.
   Live since 2026-11-25: production API (real payments). For a test copy point API at https://api-staging.captmate.com
   (Creem test mode); the TEST banner then shows by itself. */
var CM = (function () {
  var API = "https://api.captmate.com";
  var TEST = /staging/.test(API);

  function setLang(l) {
    document.documentElement.setAttribute("data-lang", l);
    document.documentElement.lang = l === "zh" ? "zh-CN" : "en";
    try { localStorage.setItem("captmate-lang", l); } catch (e) {}
    var b = document.querySelectorAll(".lang button");
    for (var i = 0; i < b.length; i++) b[i].setAttribute("aria-pressed", b[i].getAttribute("data-l") === l ? "true" : "false");
  }
  function lang() { return document.documentElement.getAttribute("data-lang") === "zh" ? "zh" : "en"; }
  function t(en, zh) { return lang() === "zh" ? zh : en; }

  async function api(path, opt) {
    opt = opt || {};
    var r;
    try {
      r = await fetch(API + path, { method: opt.method || "GET", credentials: "include",
        headers: opt.body ? { "Content-Type": "application/json" } : {}, body: opt.body ? JSON.stringify(opt.body) : undefined });
    } catch (e) { return { ok: false, status: 0, j: { error: "network" } }; }
    var j = {}; try { j = await r.json(); } catch (e) {}
    return { ok: r.ok, status: r.status, j: j };
  }

  var ERR = {
    bad_email: ["Please enter a valid e-mail address.", "请输入有效的邮箱地址。"],
    wait_a_minute: ["A code was just sent. Please wait a minute before asking again.", "验证码刚刚发出，请 1 分钟后再试。"],
    too_many: ["Too many requests. Please try again later.", "请求太频繁，请稍后再试。"],
    bad_code: ["The code is not right. Please check it.", "验证码不正确，请检查。"],
    code_expired: ["The code has expired. Please ask for a new one.", "验证码已过期，请重新获取。"],
    too_many_tries: ["Too many wrong codes. Please ask for a new one.", "错误次数太多，请重新获取验证码。"],
    already_premium: ["This account already has Premium.", "这个账号已经开通 Premium。"],
    sales_paused: ["Premium is not on sale yet.", "Premium 暂未开售。"],
    payments_not_configured: ["Payments are not available right now. Please try again later.", "暂时无法付款，请稍后再试。"],
    checkout_failed: ["Could not open the payment page. Please try again.", "无法打开付款页，请重试。"],
    not_logged_in: ["Please sign in first.", "请先登录。"],
    review_account: ["This is the review account; it cannot be deleted.", "这是审核账号，不能删除。"],
    network: ["No connection to the server. Check your internet and try again.", "无法连接服务器，请检查网络后重试。"]
  };
  function err(code) { var e = ERR[code]; return e ? t(e[0], e[1]) : t("Something went wrong (" + code + ").", "出了点问题（" + code + "）。"); }

  function money(amount, cur) { return (cur === "USD" || !cur ? "US$" : cur + " ") + Number(amount).toFixed(2); }

  var REF_KEY = "captmate-ref", REF_DAYS = 90;
  function normRef(s) {
    s = String(s || "").trim().toUpperCase();
    return /^[A-Z0-9][A-Z0-9_-]{1,31}$/.test(s) ? s : "";
  }
  function saveRef(code) {
    var c = normRef(code); if (!c) return "";
    var exp = Date.now() + REF_DAYS * 86400000;
    try { localStorage.setItem(REF_KEY, JSON.stringify({ code: c, exp: exp })); } catch (e) {}
    try { document.cookie = "cm_ref=" + encodeURIComponent(c) + "; Max-Age=" + (REF_DAYS * 86400) + "; Path=/; SameSite=Lax" + (location.protocol === "https:" ? "; Secure" : ""); } catch (e) {}
    return c;
  }
  function clearRef() {
    try { localStorage.removeItem(REF_KEY); } catch (e) {}
    try { document.cookie = "cm_ref=; Max-Age=0; Path=/; SameSite=Lax" + (location.protocol === "https:" ? "; Secure" : ""); } catch (e) {}
  }
  function getRef() {
    try {
      var raw = localStorage.getItem(REF_KEY);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && o.code && (!o.exp || o.exp > Date.now())) { var c = normRef(o.code); if (c) return c; }
        clearRef();
      }
    } catch (e) {}
    try {
      var m = document.cookie.match(/(?:^|;\s*)cm_ref=([^;]+)/);
      if (m) return normRef(decodeURIComponent(m[1]));
    } catch (e) {}
    return "";
  }
  // capture ?coupon= / ?code= / ?ref= from the URL immediately (last click wins; direct visits keep the stored code)
  (function () {
    try {
      var q = new URLSearchParams(location.search);
      var r = q.get("coupon") || q.get("code") || q.get("ref");
      if (r) saveRef(r);
    } catch (e) {}
  })();
  async function checkRef() {
    var c = getRef(); if (!c) return null;
    var r = await api("/api/premium/ref?code=" + encodeURIComponent(c));
    if (!r.ok) return null;
    if (r.j && r.j.valid) return r.j;
    if (r.j && r.j.valid === false) clearRef();
    return null;
  }

  document.addEventListener("DOMContentLoaded", function () {
    setLang(lang());
    var b = document.querySelectorAll(".lang button");
    for (var i = 0; i < b.length; i++) b[i].addEventListener("click", function () { setLang(this.getAttribute("data-l")); document.dispatchEvent(new Event("cm-lang")); });
    var tb = document.getElementById("testbar");
    if (tb && TEST) tb.hidden = false;
  });

  return { API: API, TEST: TEST, api: api, t: t, err: err, money: money, lang: lang, getRef: getRef, clearRef: clearRef, checkRef: checkRef };
})();
