/*
 * RBC 27 app screens: the start-up screens the apps show before the game
 * (downloading, updating, stadium choice, app update, no connection).
 *
 * Drawn with the game's own HTML look (html5game/mod/menus/ui-kit.js, copied
 * next to this file by apps/shared/sync.cjs): navy screen, 480 x 270 stage,
 * a titled frame, the native squircle buttons and the pixel font.
 *
 *   RBC27Screen.show(title, detail, fraction)   fraction 0..1 shows a bar
 *   RBC27Screen.ask(title, detail, primary, secondary) -> Promise<boolean>
 *
 * Used by the desktop app (served at /__app/screen.html, driven from
 * main.cjs) and by the phone app's start page (www/index.html).
 */
(function (root) {
  'use strict';
  if (!root.RBC27UI || root.RBC27Screen) return;
  var UI = root.RBC27UI, at = UI.at;
  var css = [
    '#rbc-app .rbc-app-text{text-align:center;line-height:calc(var(--rbc-gp)*13);color:#fff;white-space:pre-line;overflow-wrap:anywhere;word-break:break-word}',
    '#rbc-app #rbc-app-detail{overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;-webkit-overflow-scrolling:touch}',
    '#rbc-app #rbc-app-detail.rbc-app-long{font-size:calc(var(--rbc-gp)*6);line-height:calc(var(--rbc-gp)*9)}',
    '#rbc-app .rbc-app-dim{color:#969aa2}',
    '#rbc-app .rbc-ui-bar{--rbc-ui-barfill:#e8c86a}'
  ].join('');
  var style = root.document.createElement('style');
  style.textContent = css;
  root.document.head.appendChild(style);

  var el = root.document.createElement('div');
  el.id = 'rbc-app';
  el.className = 'rbc-ui-screen';
  el.style.display = 'flex';
  el.innerHTML =
    '<div class="rbc-ui-stage">' + UI.header('GRIDIRON EIGHT') +
      '<div class="rbc-ui-frame" style="' + at(60, 50, 360, 122) + '"><div class="rbc-ui-ft"><span id="rbc-app-title"></span></div></div>' +
      '<div class="rbc-app-text" id="rbc-app-detail" style="' + at(76, 68, 328, 64) + '"></div>' +
      '<div class="rbc-ui-bar" id="rbc-app-bar" style="' + at(110, 140, 260, 8) + ';display:none"><i id="rbc-app-fill" style="width:0"></i></div>' +
      '<div class="rbc-app-text rbc-app-dim" id="rbc-app-pct" style="' + at(110, 154, 260, 12) + '"></div>' +
      UI.button('', {cls: 'rbc-app-a', attrs: {id: 'rbc-app-a', style: at(118, 190, 116, 26) + ';display:none'}}) +
      UI.button('', {cls: 'rbc-app-b', attrs: {id: 'rbc-app-b', style: at(246, 190, 116, 26) + ';display:none'}}) +
    '</div>';
  (root.document.body || root.document.documentElement).appendChild(el);
  var $ = function (id) { return root.document.getElementById(id); };

  function show(title, detail, fraction, pct) {
    $('rbc-app-title').textContent = String(title || '').toUpperCase();
    var content = $('rbc-app-detail');
    content.textContent = String(detail || '').toUpperCase();
    content.classList.toggle('rbc-app-long', content.textContent.length > 110);
    content.scrollTop = 0;
    var bar = fraction != null;
    $('rbc-app-bar').style.display = bar ? '' : 'none';
    $('rbc-app-pct').textContent = bar ? (pct || Math.round(fraction * 100) + '%') : '';
    if (bar) $('rbc-app-fill').style.width = Math.round(fraction * 100) + '%';
    $('rbc-app-a').style.display = 'none';
    $('rbc-app-b').style.display = 'none';
  }
  function ask(title, detail, primary, secondary) {
    show(title, detail);
    var a = $('rbc-app-a'), b = $('rbc-app-b');
    a.textContent = String(primary).toUpperCase();
    a.style.display = '';
    // One button: centre it.
    a.style.left = secondary ? UI.gp(118) : UI.gp(182);
    if (secondary) { b.textContent = String(secondary).toUpperCase(); b.style.display = ''; }
    return new Promise(function (resolve) {
      a.onclick = function () { show(title, ''); resolve(true); };
      b.onclick = function () { show(title, ''); resolve(false); };
    });
  }
  root.RBC27Screen = {show: show, ask: ask};
})(typeof window !== 'undefined' ? window : null);
