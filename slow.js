/* Slow page (design WebSlowSwitch, owner 2026-12-31): a page of captmate.com still loading after 6 s offers the same page
   on the mirror dl.captmate.com. It never switches by itself; closed with ×, it stays closed for this visit. */
(function () {
  if (location.hostname !== 'captmate.com') return;
  var KEY = 'captmate-slow-off';
  try { if (sessionStorage.getItem(KEY)) return; } catch (e) {}
  if (document.readyState === 'complete') return;
  var timer, loaded = false;
  function show() {
    if (loaded) return;
    if (!document.body) { timer = setTimeout(show, 200); return; }
    var zh = (document.documentElement.getAttribute('data-lang') || document.documentElement.lang || navigator.language || '').indexOf('zh') === 0;
    var bar = document.createElement('div');
    bar.id = 'slowbar';
    bar.style.cssText = 'position:fixed;left:0;right:0;top:0;z-index:2000;display:flex;align-items:center;gap:10px;padding:9px 12px;box-sizing:border-box;'
      + 'background:#15243a;border-bottom:1px solid #e0b43a;color:#eaf1f8;font:600 14px/1.4 Inter,system-ui,"PingFang SC","Microsoft YaHei",sans-serif';
    bar.innerHTML = '<span style="flex:1"></span><a style="background:#e0b43a;color:#1a1405;border-radius:9px;padding:7px 12px;text-decoration:none;white-space:nowrap"></a>'
      + '<button type="button" aria-label="Close" style="all:unset;cursor:pointer;color:#9db0c4;font-size:20px;padding:0 6px">×</button>';
    bar.children[0].textContent = zh ? '加载慢？' : 'Loading slowly?';
    bar.children[1].textContent = zh ? '切换备用线路' : 'Use mirror';
    bar.children[1].href = 'https://dl.captmate.com' + location.pathname + location.search + location.hash;
    document.body.appendChild(bar);
    /* the page's own fixed top bar and the content move down, so nothing is covered */
    var h = bar.offsetHeight, top = document.querySelector('.bar'), pad = document.body.style.paddingTop;
    var fixed = top && getComputedStyle(top).position === 'fixed' ? top : null;
    document.body.style.paddingTop = (parseFloat(getComputedStyle(document.body).paddingTop) + h) + 'px';
    if (fixed) fixed.style.top = h + 'px';
    bar.children[2].onclick = function () {
      bar.remove(); document.body.style.paddingTop = pad; if (fixed) fixed.style.top = '';
      try { sessionStorage.setItem(KEY, '1'); } catch (e) {}
    };
  }
  /* 6 s counted from the start of the page, not from the arrival of this file */
  timer = setTimeout(show, Math.max(0, 6000 - (window.performance ? performance.now() : 0)));
  addEventListener('load', function () { loaded = true; clearTimeout(timer); });
})();
