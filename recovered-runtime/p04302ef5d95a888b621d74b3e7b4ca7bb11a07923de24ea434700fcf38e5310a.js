
/*
 * Retro Bowl College - CW + ABC + ESPN + FOX + CBS + NBC + TNT + USA + FloSports + SWAC TV scorebugs (live game state, records, animations)
 * Put this file at /html5game/scorebug.js and load it after RetroBowl.js.
 *
 * Required assets for CW at /html5game/cw/
 *   overlay.png   (or Overlay.png / cw_overlay.png)
 *   colors.png    (or Colors.png / cw_colors.png)
 *   backing.png   (or Backing.png / cw_backing.png)
 *
 * ABC assets at /html5game/abc/: backing.png, colors.png, overlay.png, awayarrow.png, homearrow.png
 * The college and NFL canvas renderers share team logos and pixel fonts.
 * NFL H2H uses the confirmed network and pro logo cache on both peers.
 * College FOX assets at /html5game/fox/: backing.png, colors.png, overlay.png, awaytimeout.png, hometimeout.png
 * CBS assets at /html5game/cbs/: backing.png, colors.png, overlay.png, cbs.png
 * College NBC draws the glass and lower strip on canvas.
 * Other required assets remain the same:
 *   /html5game/PixelPurl.ttf
 *   /html5game/ByteBounce.ttf
 *   /html5game/v2/lookup.csv
 *   /html5game/logos/
 */
(() => {
  'use strict';
  const SCOREBUG_BUILD = 'rbu-college-nbc-20261222';
  if (window.RBCScorebug?.destroy) window.RBCScorebug.destroy();
  // A stale scorebug.js instance (or a second loader) can otherwise leave
  // the previous canvas visible even when force('espn') selects ESPN.
  document.querySelectorAll('canvas#rbc-scorebug').forEach(canvas => canvas.remove());

  const ROOT = '/html5game/';
  // CFP uses the live FBS bracket offline and the host's choice in H2H.
  const cfp = window.RBC27CFP;
  const tnt = window.RBC27TNT;
  const usa = window.RBC27USA;
  const fcs = window.RBC27FCSBroadcasts;
  function fcsStyle(style) { return style==='flosports' || style==='swactv'; }
  const CW_ROOT = ROOT + 'cw/';
  const ABC_ROOT = ROOT + 'abc/';
  const ESPN_ROOT = ROOT + 'espn/';
  const FOX_ROOT = ROOT + 'fox/';
  const CBS_ROOT = ROOT + 'cbs/';
  const W = 640;
  const H = 56; // CW logical height.
  const CW_W = 640;
  const CW_H = 56;
  const CW_DISPLAY_SCALE = 1.5;
  const RENDER_W = Math.round(CW_W * CW_DISPLAY_SCALE);
  const RENDER_H = Math.round(CW_H * CW_DISPLAY_SCALE);

  const ABC_W = 640;
  const ABC_H = 77;
  const ABC_SCALE = RENDER_H / ABC_H; // same displayed height as CW, proportional width
  const ABC_RENDER_W = Math.round(ABC_W * ABC_SCALE);

  const ESPN_W = 638;
  const ESPN_H = 72;
  const ESPN_SCALE = RENDER_H / ESPN_H; // same displayed height as CW, proportional width
  const ESPN_RENDER_W = Math.round(ESPN_W * ESPN_SCALE);

  // Keep the original NFL ESPN display footprint with a denser backing store.
  const NFL_W = 1078, NFL_H = 115;
  const NFL_SCALE = RENDER_H / NFL_H;
  const NFL_RENDER_W = Math.round(NFL_W * NFL_SCALE);

  const NFL_HD_SCALE=2;
  const NFL_NBC_W=792, NFL_NBC_H=108;
  const TNF_W=960, TNF_H=100;
  const NETFLIX_W=600, NETFLIX_H=72;
  const NFL_FOX_W=576, NFL_FOX_H=126;
  const NFL_FOX_SCORES=[190,386];
  // Logical height of the score panel, excluding NBC's dial and ticker,
  // the curved Prime rim and the flared outer tips of the Netflix wings.
  const NFL_PANEL_HEIGHT = {nflnbc:55, nfltnf:84, nflnetflix:60};

  // FOX's 528x115 PNGs have a 68px-tall colored main strip. The bottom
  // 47px contain the separate quarter/clock/down panel. The angled logos,
  // nicknames and rankings can extend outside the 528px main strip.
  const FOX_W = 528;
  const FOX_H = 115;
  const FOX_MAIN_H = 68;
  const FOX_CANVAS_W = 840;  // room for logos and labels outside the scorebug
  const FOX_CANVAS_H = 195;  // room above the colored strip for rotated logos
  const FOX_X = Math.round((FOX_CANVAS_W - FOX_W) / 2);
  // The shortened FOX backing now ends at source y=98 instead of y=114.
  // Shift the complete FOX artwork down 16px within its existing canvas,
  // keeping the footer flush with the bottom of the gameplay viewport.
  const FOX_BACKING_TRIM = 16;
  const FOX_Y = FOX_CANVAS_H - FOX_H + FOX_BACKING_TRIM;
  const FOX_SCALE = RENDER_H / FOX_MAIN_H; // 68px colored strip -> 84px like CW
  const FOX_RENDER_W = Math.round(FOX_CANVAS_W * FOX_SCALE);
  const FOX_RENDER_H = Math.round(FOX_CANVAS_H * FOX_SCALE);
  const FOX_MAIN_RENDER_W = Math.round(FOX_W * FOX_SCALE);

  // Match CW's 84px displayed height without distorting CBS's 395x50 art.
  const CBS_W = 395;
  const CBS_H = 50;
  const CBS_SCALE = RENDER_H / CBS_H;
  const CBS_RENDER_W = Math.round(CBS_W * CBS_SCALE);

  // Reserve the lower strip even while hidden so the 84px bar stays put.
  const NBC_W=716, NBC_H=66, NBC_SCALE=RENDER_H/NBC_H;
  const NBC_RENDER_W=Math.round(NBC_W*NBC_SCALE);
  const NBC_TICKER_W=310, NBC_TICKER_H=22, NBC_TICKER_Y=64;
  const NBC_CANVAS_H=Math.ceil((NBC_TICKER_Y+NBC_TICKER_H)*NBC_SCALE);
  const NBC_TICKER_UP_MS = 190;
  const NBC_TICKER_DOWN_MS = 145;
  const NBC_TICKER_SWITCH_MS = 55;


  const CW_LOGO_EDGES = [76, 565]; // White backing starts at x=76; last logo starts x=565.

  const TOUCH_MOBILE = /Android|iPhone|iPad|iPod|Mobile|; wv\\b/i.test(
    typeof navigator !== 'undefined' ? navigator.userAgent || '' : '');
  // Gameplay draws its own frame; scorebug animation is entirely time-based.
  // On phones 30 overlay redraws/sec are enough for the rolling text/ticker
  // without competing with GameMaker's 60/sec render for the same CPU/GPU.
  const SCOREBUG_ANIMATION_MS = TOUCH_MOBILE ? 1000 / 30 : 0;
  const UPDATE_MS = TOUCH_MOBILE ? 160 : 100;
  // GameMaker renders WebGL separately from this Canvas 2D overlay on all platforms.
  // Skip repaints when displayed data has not changed, including Windows wrappers.
  const SKIP_UNCHANGED_FRAMES = true; // Desktop wrappers benefit from skipping unchanged 2D frames too.
  const SCORE_STEP_MS = 145; // CW only: leave its existing roll speed untouched.
  const ABC_SCORE_STEP_MS = SCORE_STEP_MS; // Restore the original 145 ms per point.

  const LAYOUT = {
    awayLogo: [0, 76],
    // Names are centered over the white sections (between logos and scores).
    awayName: [80, 200],
    // Scores stay clear of the central CW panel, with room for two digits.
    awayScore: [196, 274],
    centerQuarter: [268, 326],
    centerClock: [322, 378],
    homeScore: [366, 444],
    homeRank: [438, 476],
    homeName: [438, 562],
    homeLogo: [563, 640],
    awayPoss: [88, 200, 33, 50],
    homePoss: [440, 552, 33, 50],
    // Three small side-by-side timeout bars directly below each name.
    awayTO: [94, 190, 25, 30],
    homeTO: [444, 540, 25, 30],
  };

  const ABC_LAYOUT = {
    awayLogo: [7, 68], homeLogo: [573, 636],
    awayTitle: [10, 193], homeTitle: [450, 633],
    // Exactly 10 original-art pixels inward from v2: away +10, home -10.
    // Away center: 207 -> 217; home center: 433 -> 423.
    awayScore: [178, 256], homeScore: [384, 462],
    awayRecord: [76, 147], homeRecord: [495, 567],
    awayTimeouts: [154, 173], homeTimeouts: [466, 485],
    center: [269, 374]
  };

  const ESPN_LAYOUT = {
    awayLogo: [8, 76], homeLogo: [562, 630],
    awayTitle: [10, 162], homeTitle: [476, 628],
    awayRecord: [80, 126], homeRecord: [512, 558],
    // The scores and timeouts share their centers; shift both 6 source px inward.
    awayScore: [152, 216], homeScore: [422, 486],
    awayTimeouts: [152, 216], homeTimeouts: [422, 486],
    centerTop: [252, 386],
    centerMid: [262, 378],
    centerBottom: [266, 376],
    logo: [286, 352]
  };

  const NFL_LAYOUT = {
    awayLogo:[22,216], homeLogo:[862,1056],
    awayScore:[267,395], homeScore:[683,811]
  };

  // All numbers below are SOURCE PNG coordinates; the FOX scale applies
  // uniformly to every piece of the artwork. Adjust here to fine-tune FOX.
  const FOX_LAYOUT = {
    awayName: [FOX_X + 83, FOX_X + 211],
    homeName: [FOX_X + 317, FOX_X + 445],
    awayRecord: [FOX_X + 92, FOX_X + 209],
    homeRecord: [FOX_X + 319, FOX_X + 436],
    // Scores are ABOVE the arrows at x=216..253 / 275..310 of the PNG.
    awayScore: [FOX_X + 207, FOX_X + 255],
    homeScore: [FOX_X + 273, FOX_X + 321],
    awayTimeouts: [FOX_X + 125, FOX_X + 198],
    homeTimeouts: [FOX_X + 330, FOX_X + 403],
    footerQuarter: [FOX_X + 122, FOX_X + 201],
    footerClock: [FOX_X + 205, FOX_X + 298],
    footerDown: [FOX_X + 307, FOX_X + 414],
    awayLogo: {x: FOX_X - 18, y: FOX_Y + 30, angle: -18},
    homeLogo: {x: FOX_X + FOX_W + 18, y: FOX_Y + 40, angle: 18}
  };

  // CBS source artwork coordinates. Keep all layout changes here.
  const CBS_LAYOUT = {
    awayName: [5, 85], homeName: [310, 390],
    awayScore: [76, 115], homeScore: [272, 311],
    awayLogo: [1, 48], homeLogo: [347, 394],
    awayRecord: [28, 62], homeRecord: [333, 363],
    awayTimeouts: [65, 125], homeTimeouts: [267, 327],
    down: [141, 254], quarter: [141, 192], clock: [204, 254]
  };

  const TYPE = {
    name: 26,
    rank: 17,
    score: 76,
    quarter: 20,
    clock: 20,
    down: 21,
  };

  const state = {
    stopped: false,
    lastFrameKey: null,
    timer: null,
    root: null,
    element: null,
    ctx: null,
    rows: new Map(),
    logos: [null, null],
    ranks: [null, null],
    fontsReady: false,
    matchup: '',
    current: null,
    scoreMatchup: '',
    previousScores: [null, null],
    scoreRolls: [null, null],
    animationFrame: null,
    lastAnimationPaint: -Infinity,
    debug: false,
    forcedScorebug: '',
    fixtureRecords: null,
    masterTeams: null,
    masterTeamsSource: null,
    recordDiagnostics: [null, null],
    cw: {
      loaded: false,
      backing: null,
      colorsTemplate: null,
      overlayMultiply: null,
      overlayNormal: null,
      tinted: null,
      tintKey: '',
      lastAssetNames: {}
    },
    abc: {
      loaded: false,
      backing: null, colorsTemplate: null, overlayMultiply: null,
      awayArrow: null, homeArrow: null,
      tinted: null, tintKey: '', lastAssetNames: {}
    },
    espn: {
      loaded: false,
      backing: null, colorsTemplate: null, overlayMultiply: null,
      awayArrow: null, homeArrow: null,
      awayColorTemplate: null, homeColorTemplate: null,
      awayOverlay: null, homeOverlay: null,
      logo: null,
      tinted: null, tintKey: '',
      awayTinted: null, awayTintKey: '',
      homeTinted: null, homeTintKey: '',
      visualPossession: null, fadeFrom: 0, fadeTo: 0, fadeStart: 0, fadeMs: 180,
      lastAssetNames: {}, loadError: '', fadeActive: false
    },
    cfp: {loaded:false, loadError:'', fade:null},
    possessionStrip: null, // Only the animated down-and-distance strip needs state.
    nflespn: {loaded:true,loadError:'',logo:null,surface:null},
    fox: {
      loaded: false,
      loadError: '',
      backing: null,
      colorsTemplate: null,
      overlayMultiply: null,
      awayDecor: null,
      homeDecor: null,
      tinted: null,
      tintKey: '',
      lastAssetNames: {},
      labelCache: new Map()
    },
    cbs: {
      loaded: false, loadError: '',
      backing: null, colorsTemplate: null, overlayMultiply: null, logo: null,
      tinted: null, tintKey: '', lastAssetNames: {}, recoloredCounts: [0,0,0]
    },
    nbc: null
  };

  function log(...args) { if (state.debug) console.log('[Scorebug]', ...args); }
  function warn(...args) { console.warn('[Scorebug]', ...args); }
  function str(value) { return String(value == null ? '' : value).trim(); }
  function numeric(value, fallback = NaN) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }
  function rgb(hex) {
    const match = /^#?([0-9a-f]{6})$/i.exec(str(hex));
    if (!match) return null;
    const n = parseInt(match[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function hex(channels) {
    return '#' + channels.map(v => Math.max(0, Math.min(255, Math.round(v)))
      .toString(16).padStart(2, '0')).join('').toUpperCase();
  }
  function gameColor(value) {
    const text = str(value);
    if (!text) return null;
    if (text.startsWith('#')) return rgb(text);
    const match = /^\$?([0-9a-f]{6})$/i.exec(text);
    if (match) {
      const n = parseInt(match[1], 16);
      return [n & 255, (n >> 8) & 255, (n >> 16) & 255];
    }
    if (/^0x[0-9a-f]{1,6}$/i.test(text) || /^\d+$/.test(text)) {
      const n = Number(text);
      if (Number.isInteger(n) && n >= 0 && n <= 0xFFFFFF)
        return [n & 255, (n >> 8) & 255, (n >> 16) & 255];
    }
    return null;
  }
  function lookupColor(text) { return rgb(str(text)); }

  function splitDelimited(line, delimiter) {
    const cells = [];
    let value = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        if (quoted && line[i + 1] === '"') { value += '"'; i++; }
        else quoted = !quoted;
      } else if (char === delimiter && !quoted) {
        cells.push(value); value = '';
      } else value += char;
    }
    cells.push(value);
    return cells;
  }

  function mapGet(map, key) {
    try {
      if (typeof ds_map_find_value === 'function') {
        const value = ds_map_find_value(map, key);
        if (value !== undefined && value !== null) return value;
      }
      if (map instanceof Map) return map.get(key);
      if (map && Object.prototype.hasOwnProperty.call(map, key)) return map[key];
    } catch (err) { log('map read issue:', key, err); }
    return undefined;
  }

  function instance(id) {
    if (typeof GetWithArray !== 'function' || typeof YYASSET_REF !== 'function') return null;
    try {
      const group = GetWithArray(YYASSET_REF(id));
      if (!group) return null;
      if (Array.isArray(group)) return group.find(x => x && typeof x === 'object') || null;
      return Object.values(group).find(x => x && typeof x === 'object') || null;
    } catch (err) {
      log('GameMaker instance lookup issue:', err);
      return null;
    }
  }

  function proTeam(uid) {
    return window.RBC27FranchiseMatch?.teamInfo?.(uid) || null;
  }
  function proMatch(controller) {
    const teams=controller?.gmlteam;
    return Array.isArray(teams) && teams.length>=2 &&
      !!proTeam(mapGet(teams[0],'uid')) && !!proTeam(mapGet(teams[1],'uid'));
  }
  function proScorebug(controller) {
    if (!proMatch(controller)) return '';
    return window.RBC27FranchiseMatch?.scorebug?.() || 'nflespn';
  }
  function possessionStripStyle(style) { return style==='nbc' || style==='nflespn' || style==='nflfox' || style==='nflnbc' || style==='usa'; }
  function hdNFL(style) { return style==='nflespn' || style==='nflnbc' || style==='nfltnf' || style==='nflnetflix'; }
  function offlineNFL(style) { return style==='nflfox' || hdNFL(style); }
  function nflPreviewSelected() {
    if (window.RBC27.online()) return '';
    const preview=window.RBC27FranchiseMatch?.debugScorebug?.();
    if (offlineNFL(preview) || preview === 'cbs') return preview;
    return offlineNFL(state.forcedScorebug) ? state.forcedScorebug : '';
  }
  function highSchoolTeam(uid) {
    if (window.RBC27.online() || proTeam(uid)) return null;
    return window.RBC27HighSchools?.fieldTeam(uid) || null;
  }
  function highSchoolMatch(controller) {
    const teams=controller?.gmlteam;
    return Array.isArray(teams) && teams.length>=2 &&
      !!highSchoolTeam(mapGet(teams[0],'uid')) && !!highSchoolTeam(mapGet(teams[1],'uid'));
  }
  // Resolve the current match's style without writing the device's saved
  // SIMPLE/RBC27 option. Debug previews still take priority offline.
  function modeNativeStyle(controller) {
    if (!controller) return null;
    if (nflPreviewSelected()) return 1;
    const pro=proScorebug(controller);
    if (pro) return pro==='rb'?0:1;
    if (highSchoolMatch(controller)) return 1;
    return null;
  }
  const nativeScorebugStyle=window.rb_scorebug_style;
  function highSchoolNativeStyle() {
    const style=modeNativeStyle(instance(0x00000069));
    return style===null?nativeScorebugStyle.apply(this,arguments):style;
  }
  if (typeof nativeScorebugStyle==='function') window.rb_scorebug_style=highSchoolNativeStyle;

  function simpleModeSelected() {
    const style=modeNativeStyle(instance(0x00000069));
    if (style!==null) return style===0;
    // H2H always uses the same full broadcast scorebug as the host.
    if(window.RBC27.online())return state.forcedScorebug==='rb';
    const manager = instance(0x00000062);
    if (manager && manager.gmlmap_options !== undefined && manager.gmlmap_options !== null && manager.gmlmap_options !== -1) {
      const option = mapGet(manager.gmlmap_options, 'op_scorebug');
      if (option !== undefined && option !== null) return numeric(option, 1) === 0;
    }
    return false;
  }

  function pickCanvas() {
    const candidates = [...document.querySelectorAll('canvas')];
    return candidates.find(c => c.id === 'canvas') ||
      candidates.find(c => c.width > 400 && c.height > 200) || candidates[0] || null;
  }

  function makeCanvas(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }

  function imageToCanvas(img) {
    const canvas = makeCanvas(img.naturalWidth || img.width, img.naturalHeight || img.height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    return canvas;
  }

  function imageToSizedCanvas(img, width, height) {
    const canvas = makeCanvas(width, height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, 0, 0, width, height);
    return canvas;
  }

  async function loadLookup() {
    try {
      const res = await fetch(ROOT + 'v2/lookup.csv', { cache: 'no-cache' });
      if (!res.ok) throw Error('HTTP ' + res.status);
      const csv = await res.text();
      const lines = (window.RBC27D3?.appendLookup(csv) ?? csv).replace(/^\uFEFF/, '').split(/\r?\n/).filter(x => x.trim());
      if (!lines.length) return;
      const header = lines.shift();
      const delimiter = header.includes('\t') ? '\t' : ',';
      const cols = splitDelimited(header, delimiter).map(x => x.trim().toLowerCase());
      if (!cols.includes('uid')) throw Error('lookup.csv must contain a uid column');
      state.rows.clear();
      for (const line of lines) {
        const cells = splitDelimited(line, delimiter);
        const row = {};
        cols.forEach((key, i) => { row[key] = str(cells[i]); });
        if (row.uid) state.rows.set(row.uid, row);
      }
      log('Loaded', state.rows.size, 'team rows.');
      state.matchup = '';
      tick();
    } catch (err) { warn('Cannot read lookup.csv:', err); }
  }

  function loadImage(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Image load failed: ' + url));
      img.src = url;
    });
  }

  async function loadImageCandidates(candidates, roleLabel) {
    for (const file of candidates) {
      try {
        const img = await loadImage(file);
        return { img, file };
      } catch (_) {}
    }
    throw new Error('Missing ' + roleLabel + ' asset. Tried: ' + candidates.join(', '));
  }

  function splitOverlayCanvases(img, coloredMask) {
    const base = imageToCanvas(img);
    const ctx = base.getContext('2d', { willReadFrequently: true });
    const image = ctx.getImageData(0, 0, base.width, base.height);
    const src = image.data;
    // overlay.png has white, opaque pixels even outside the NEW rounded logo
    // panels. Under multiply those pixels still become white because the
    // destination is transparent. Clip both ends to the *actual alpha* of
    // colors.png, leaving the central backing/CW logo completely untouched.
    const coloredCtx = coloredMask.getContext('2d', { willReadFrequently: true });
    const coloredAlpha = coloredCtx.getImageData(0, 0, coloredMask.width, coloredMask.height).data;
    const mult = makeCanvas(base.width, base.height);
    const multCtx = mult.getContext('2d', { willReadFrequently: true });
    const normal = makeCanvas(base.width, base.height);
    const normalCtx = normal.getContext('2d', { willReadFrequently: true });
    const multImg = multCtx.createImageData(base.width, base.height);
    const normalImg = normalCtx.createImageData(base.width, base.height);
    for (let i = 0; i < src.length; i += 4) {
      const pixelX = (i / 4) % base.width;
      const isLogoPanel = pixelX < CW_LOGO_EDGES[0] || pixelX >= CW_LOGO_EDGES[1];
      // Keep every clipped / transparent pixel transparent across all layers.
      // Never use a rectangle crop: the mask also contains rounded corners.
      if (isLogoPanel && !coloredAlpha[i + 3]) continue;
      const r = src[i], g = src[i+1], b = src[i+2], a = src[i+3];
      if (!a) continue;
      const isOrange = r > 180 && g > 40 && b < 90 && g < 170;
      const target = isOrange ? normalImg.data : multImg.data;
      target[i] = r; target[i+1] = g; target[i+2] = b; target[i+3] = a;
    }
    multCtx.putImageData(multImg, 0, 0);
    normalCtx.putImageData(normalImg, 0, 0);
    return { multiply: mult, normal };
  }

  async function loadFonts() {
    if (!window.FontFace) return;
    try {
      const fontSpecs = [
        ['RBCPixelPurl', 'PixelPurl.ttf'],
        ['RBCBounce', 'ByteBounce.ttf'],
        ['RBCRasterForge', 'RasterForge.ttf'],
        ['RBCSelika', 'CsSelikaPixelRegularDemo-xRAmq.otf']
      ];
      const results = await Promise.allSettled(fontSpecs.map(([family, filename]) => {
        const face = new FontFace(family, `url("${ROOT}${filename}")`);
        return face.load();
      }));
      results.forEach((result, i) => {
        if (result.status === 'fulfilled') document.fonts.add(result.value);
        else warn('Failed loading', fontSpecs[i][1]);
      });
      state.fontsReady = true;
      state.fox.labelCache.clear();
      draw();
    } catch (err) { warn('Font load problem:', err); }
  }

  async function loadCWAssets() {
    try {
      const overlay = await loadImageCandidates([
        CW_ROOT + 'overlay.png?v=cw5', CW_ROOT + 'Overlay.png?v=cw5', CW_ROOT + 'cw_overlay.png?v=cw5', CW_ROOT + 'CW_overlay.png?v=cw5'
      ], 'cw overlay');
      const colors = await loadImageCandidates([
        CW_ROOT + 'colors.png?v=cw5', CW_ROOT + 'Colors.png?v=cw5', CW_ROOT + 'cw_colors.png?v=cw5', CW_ROOT + 'CW_colors.png?v=cw5', CW_ROOT + 'color.png?v=cw5'
      ], 'cw colors');
      const backing = await loadImageCandidates([
        CW_ROOT + 'backing.png', CW_ROOT + 'Backing.png', CW_ROOT + 'cw_backing.png', CW_ROOT + 'CW_backing.png', CW_ROOT + 'background.png'
      ], 'cw backing');

      state.cw.backing = imageToCanvas(backing.img);
      state.cw.colorsTemplate = imageToCanvas(colors.img);
      const split = splitOverlayCanvases(overlay.img, state.cw.colorsTemplate);
      state.cw.overlayMultiply = split.multiply;
      state.cw.overlayNormal = split.normal;
      state.cw.loaded = true;
      state.cw.lastAssetNames = { overlay: overlay.file, colors: colors.file, backing: backing.file };
      log('CW assets loaded:', state.cw.lastAssetNames);
      draw();
    } catch (err) {
      warn('CW asset load problem:', err);
    }
  }

  // ABC has its own 640x77 art stack. Mask side shading by the actual
  // color layer's alpha so rounded corners remain transparent. The center
  // shading still applies above the dark backing. Arrows are drawn last.
  function maskABCOverlay(img, colorsCanvas) {
    const overlayCanvas = imageToCanvas(img);
    const ctx = overlayCanvas.getContext('2d', { willReadFrequently: true });
    const image = ctx.getImageData(0, 0, overlayCanvas.width, overlayCanvas.height);
    const colorData = colorsCanvas.getContext('2d', { willReadFrequently: true })
      .getImageData(0, 0, colorsCanvas.width, colorsCanvas.height).data;
    for (let y = 0; y < ABC_H; y++) {
      for (let x = 0; x < ESPN_W; x++) {
        const i = (y * ESPN_W + x) * 4;
        if ((x < 260 || x >= 380) && colorData[i + 3] === 0) {
          image.data[i + 3] = 0;
        }
      }
    }
    ctx.putImageData(image, 0, 0);
    return overlayCanvas;
  }

  async function loadABCAssets() {
    try {
      const files = await Promise.all([
        loadImageCandidates([ABC_ROOT + 'backing.png', ABC_ROOT + 'Backing.png'], 'ABC backing'),
        loadImageCandidates([ABC_ROOT + 'colors.png', ABC_ROOT + 'Colors.png'], 'ABC colors'),
        loadImageCandidates([ABC_ROOT + 'overlay.png', ABC_ROOT + 'Overlay.png'], 'ABC overlay'),
        loadImageCandidates([ABC_ROOT + 'awayarrow.png', ABC_ROOT + 'AwayArrow.png'], 'ABC awayarrow'),
        loadImageCandidates([ABC_ROOT + 'homearrow.png', ABC_ROOT + 'HomeArrow.png'], 'ABC homearrow')
      ]);
      for (const f of files) {
        if (f.img.naturalWidth !== ABC_W || f.img.naturalHeight !== ABC_H) {
          throw Error(`${f.file} must be ${ABC_W}x${ABC_H}; got ${f.img.naturalWidth}x${f.img.naturalHeight}`);
        }
      }
      const abc = state.abc;
      abc.backing = imageToCanvas(files[0].img);
      abc.colorsTemplate = imageToCanvas(files[1].img);
      abc.overlayMultiply = maskABCOverlay(files[2].img, abc.colorsTemplate);
      abc.awayArrow = imageToCanvas(files[3].img);
      abc.homeArrow = imageToCanvas(files[4].img);
      abc.loaded = true;
      abc.lastAssetNames = {
        backing: files[0].file, colors: files[1].file,
        overlay: files[2].file, awayArrow: files[3].file, homeArrow: files[4].file
      };
      log('ABC assets loaded:', abc.lastAssetNames);
      tick();
    } catch (err) { warn('ABC asset load problem:', err); }
  }



  function maskESPNOverlay(img, colorsCanvas) {
    const overlayCanvas = imageToSizedCanvas(img, ESPN_W, ESPN_H);
    const ctx = overlayCanvas.getContext('2d', { willReadFrequently: true });
    const image = ctx.getImageData(0, 0, ESPN_W, ESPN_H);
    const colorData = colorsCanvas.getContext('2d', { willReadFrequently: true })
.getImageData(0, 0, ESPN_W, ESPN_H).data;
    for (let y = 0; y < ESPN_H; y++) {
      for (let x = 0; x < ESPN_W; x++) {
        const i = (y * ESPN_W + x) * 4;
        if ((x < 250 || x >= 390) && colorData[i + 3] === 0) image.data[i + 3] = 0;
      }
    }
    ctx.putImageData(image, 0, 0);
    return overlayCanvas;
  }

  function tintSingleTemplate(templateCanvas, teamHex, expect) {
    if (!templateCanvas) return null;
    const image = templateCanvas.getContext('2d', { willReadFrequently: true })
.getImageData(0, 0, ESPN_W, ESPN_H);
    const team = rgb(teamHex) || [255,255,255];
    const data = image.data;
    for (let i = 0; i < data.length; i += 4) {
      if (!data[i + 3]) continue;
      const matches = !expect || (data[i] === expect[0] && data[i+1] === expect[1] && data[i+2] === expect[2]);
      if (matches) {
        data[i] = team[0]; data[i+1] = team[1]; data[i+2] = team[2];
      }
    }
    const out = makeCanvas(ESPN_W, ESPN_H);
    out.getContext('2d').putImageData(image, 0, 0);
    return out;
  }

  async function loadESPNAssets() {
    try {
      const files = await Promise.all([
        loadImageCandidates([ESPN_ROOT + 'backing.png', ESPN_ROOT + 'Backing.png'], 'ESPN backing'),
        loadImageCandidates([ESPN_ROOT + 'colors.png', ESPN_ROOT + 'color.png', ESPN_ROOT + 'Colors.png', ESPN_ROOT + 'Color.png'], 'ESPN colors'),
        loadImageCandidates([ESPN_ROOT + 'overlay.png', ESPN_ROOT + 'Overlay.png'], 'ESPN overlay'),
        loadImageCandidates([ESPN_ROOT + 'awayarrow.png', ESPN_ROOT + 'AwayArrow.png'], 'ESPN awayarrow'),
        loadImageCandidates([ESPN_ROOT + 'homearrow.png', ESPN_ROOT + 'HomeArrow.png'], 'ESPN homearrow'),
        loadImageCandidates([ESPN_ROOT + 'awaycolor.png', ESPN_ROOT + 'AwayColor.png'], 'ESPN awaycolor'),
        loadImageCandidates([ESPN_ROOT + 'homecolor.png', ESPN_ROOT + 'HomeColor.png'], 'ESPN homecolor'),
        loadImageCandidates([ESPN_ROOT + 'awayoverlay.png', ESPN_ROOT + 'AwayOverlay.png'], 'ESPN awayoverlay'),
        loadImageCandidates([ESPN_ROOT + 'homeoverlay.png', ESPN_ROOT + 'HomeOverlay.png'], 'ESPN homeoverlay'),
        loadImageCandidates([ESPN_ROOT + 'espn.png', ESPN_ROOT + 'ESPN.png'], 'ESPN logo')
      ]);
      const espn = state.espn;
      espn.backing = imageToSizedCanvas(files[0].img, ESPN_W, ESPN_H);
      espn.colorsTemplate = imageToSizedCanvas(files[1].img, ESPN_W, ESPN_H);
      espn.overlayMultiply = maskESPNOverlay(files[2].img, espn.colorsTemplate);
      espn.awayArrow = imageToSizedCanvas(files[3].img, ESPN_W, ESPN_H);
      espn.homeArrow = imageToSizedCanvas(files[4].img, ESPN_W, ESPN_H);
      espn.awayColorTemplate = imageToSizedCanvas(files[5].img, ESPN_W, ESPN_H);
      espn.homeColorTemplate = imageToSizedCanvas(files[6].img, ESPN_W, ESPN_H);
      espn.awayOverlay = imageToSizedCanvas(files[7].img, ESPN_W, ESPN_H);
      espn.homeOverlay = imageToSizedCanvas(files[8].img, ESPN_W, ESPN_H);
      espn.logo = imageToSizedCanvas(files[9].img, ESPN_W, ESPN_H);
      espn.loaded = true;
      espn.loadError = '';
      espn.lastAssetNames = {
        backing: files[0].file, colors: files[1].file, overlay: files[2].file,
        awayArrow: files[3].file, homeArrow: files[4].file,
        awayColor: files[5].file, homeColor: files[6].file,
        awayOverlay: files[7].file, homeOverlay: files[8].file,
        logo: files[9].file
      };
      log('ESPN assets loaded:', espn.lastAssetNames);
      tick();
    } catch (err) {
      state.espn.loaded = false;
      state.espn.loadError = String(err);
      warn('ESPN asset load problem:', err);
    }
  }



  async function loadNFLESPNAssets() {
    // The college mark includes the entire transparent scorebar. Crop once.
    // Keep drawing with the pixel-font fallback if the image is unavailable.
    try {
      state.nflespn.logo=nflCrest(await loadImage(ESPN_ROOT+'espn.png'));
      if (!state.stopped && state.current?.scorebug==='nflespn') draw();
    } catch(error) {
      state.nflespn.loadError=String(error);
    }
  }

  async function loadFOXAssets() {
    try {
      const files = await Promise.all([
        loadImageCandidates([FOX_ROOT + 'backing.png', FOX_ROOT + 'Backing.png'], 'FOX backing'),
        loadImageCandidates([FOX_ROOT + 'colors.png', FOX_ROOT + 'Colors.png'], 'FOX colors'),
        loadImageCandidates([FOX_ROOT + 'overlay.png', FOX_ROOT + 'Overlay.png'], 'FOX overlay'),
        loadImageCandidates([FOX_ROOT + 'awayarrow.png', FOX_ROOT + 'AwayArrow.png', FOX_ROOT + 'awaytimeout.png'], 'FOX away arrow'),
        loadImageCandidates([FOX_ROOT + 'homearrow.png', FOX_ROOT + 'HomeArrow.png', FOX_ROOT + 'hometimeout.png'], 'FOX home arrow')
      ]);
      const fox = state.fox;
      fox.backing = imageToCanvas(files[0].img);
      fox.colorsTemplate = imageToCanvas(files[1].img);
      fox.overlayMultiply = imageToCanvas(files[2].img);
      fox.awayDecor = imageToCanvas(files[3].img);
      fox.homeDecor = imageToCanvas(files[4].img);
      fox.loaded = true;
      fox.lastAssetNames = { backing: files[0].file, colors: files[1].file, overlay: files[2].file, awayDecor: files[3].file, homeDecor: files[4].file };
      log('FOX assets loaded:', fox.lastAssetNames);
      tick();
    } catch (err) { state.fox.loadError = String(err); warn('FOX asset load problem:', err); }
  }

  function tintFOXColors(awayHex, homeHex) {
    const layout = state.fox;
    if (!layout.colorsTemplate) return null;
    const key = awayHex + '/' + homeHex;
    if (layout.tintKey === key && layout.tinted) return layout.tinted;
    const image = layout.colorsTemplate.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, FOX_W, FOX_H);
    const away = rgb(awayHex) || [208,0,255];
    const home = rgb(homeHex) || [51,202,78];
    const data = image.data;
    for (let i = 0; i < data.length; i += 4) {
      if (!data[i + 3]) continue;
      if (data[i] === 234 && data[i+1] === 81 && data[i+2] === 214) { data[i]=away[0]; data[i+1]=away[1]; data[i+2]=away[2]; }
      else if (data[i] === 50 && data[i+1] === 201 && data[i+2] === 78) { data[i]=home[0]; data[i+1]=home[1]; data[i+2]=home[2]; }
    }
    const out = makeCanvas(FOX_W, FOX_H);
    out.getContext('2d').putImageData(image,0,0);
    layout.tinted = out;
    layout.tintKey = key;
    return out;
  }

  // CBS's overlay shades both colored sides and the center backing. Its
  // transparent corners are defined by colors.png on the sides, and backing.png
  // in the center; white multiply pixels should not create opaque corners.
  function maskCBSOverlay(img, colorMask, backing) {
    const result = imageToCanvas(img);
    const ctx = result.getContext('2d', {willReadFrequently: true});
    const image = ctx.getImageData(0, 0, CBS_W, CBS_H);
    const colors = colorMask.getContext('2d', {willReadFrequently: true})
      .getImageData(0, 0, CBS_W, CBS_H).data;
    const center = backing.getContext('2d', {willReadFrequently: true})
      .getImageData(0, 0, CBS_W, CBS_H).data;
    for (let y = 0; y < CBS_H; y++) for (let x = 0; x < CBS_W; x++) {
      const i = (y * CBS_W + x) * 4;
      // Only the backing reaches the center of the footer below the red mask.
      const mask = (x < 136 || x >= 259) ? colors : center;
      if (!mask[i + 3]) image.data[i + 3] = 0;
    }
    ctx.putImageData(image, 0, 0);
    return result;
  }

  async function loadCBSAssets() {
    try {
      const files = await Promise.all([
        loadImageCandidates([CBS_ROOT + 'backing.png', CBS_ROOT + 'Backing.png'], 'CBS backing'),
        loadImageCandidates([CBS_ROOT + 'colors.png', CBS_ROOT + 'Colors.png'], 'CBS colors'),
        loadImageCandidates([CBS_ROOT + 'overlay.png', CBS_ROOT + 'Overlay.png'], 'CBS overlay'),
        loadImageCandidates([CBS_ROOT + 'cbs.png', CBS_ROOT + 'CBS.png'], 'CBS logo')
      ]);
      for (const f of files) {
        if (f.img.naturalWidth !== CBS_W || f.img.naturalHeight !== CBS_H) {
          throw Error(`${f.file} must be ${CBS_W}x${CBS_H}, got ${f.img.naturalWidth}x${f.img.naturalHeight}`);
        }
      }
      const cbs = state.cbs;
      cbs.backing = imageToCanvas(files[0].img);
      cbs.colorsTemplate = imageToCanvas(files[1].img);
      cbs.overlayMultiply = maskCBSOverlay(files[2].img, cbs.colorsTemplate, cbs.backing);
      cbs.logo = imageToCanvas(files[3].img);
      cbs.lastAssetNames = { backing: files[0].file, colors: files[1].file,
        overlay: files[2].file, logo: files[3].file };
      cbs.loadError = '';
      cbs.loaded = true;
      log('CBS assets loaded', cbs.lastAssetNames);
      tick();
    } catch(err) {
      state.cbs.loaded = false;
      state.cbs.loadError = String(err);
      warn('CBS asset load problem', err);
    }
  }

  function tintCBSColors(awayHex, homeHex, possession) {
    const cbs = state.cbs;
    const key = `${awayHex}/${homeHex}/${possession}`;
    if (cbs.tinted && cbs.tintKey === key) return cbs.tinted;
    const image = cbs.colorsTemplate.getContext('2d', {willReadFrequently: true})
      .getImageData(0, 0, CBS_W, CBS_H);
    const away = rgb(awayHex) || [178,9,55];
    const home = rgb(homeHex) || [4,36,76];
    const possessed = possession === 1 ? home : away;
    const data = image.data;
    let awayCount = 0, homeCount = 0, possCount = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (!data[i+3]) continue;
      const r = data[i], g = data[i+1], b = data[i+2];
      let newColor = null;
      if (r === 234 && g === 81 && b === 214) { newColor = away; awayCount++; }
      else if (r === 50 && g === 201 && b === 78) { newColor = home; homeCount++; }
      else if (r === 255 && g === 8 && b === 0) { newColor = possessed; possCount++; }
      if (newColor) {
        data[i] = newColor[0]; data[i+1] = newColor[1]; data[i+2] = newColor[2];
      }
    }
    const canvas = makeCanvas(CBS_W, CBS_H);
    canvas.getContext('2d').putImageData(image, 0, 0);
    cbs.tintKey = key;
    cbs.tinted = canvas;
    cbs.recoloredCounts = [awayCount, homeCount, possCount];
    return canvas;
  }


  // Rankings can be returned for both subdivisions. In mixed FBS/FCS
  // matchups, only the FBS team's ranking should appear on broadcast bugs.
  // Use conference IDs rather than the 'division' field: that field denotes
  // divisions within a conference (often 0 for *both* FBS and FCS teams).
  function isFCSTeam(team) {
    const conference = numeric(mapGet(team, 'conference'));
    return Number.isInteger(conference) && conference >= 20 && conference <= 38;
  }

  function isD2Team(team) {
    const conference = numeric(mapGet(team, 'conference'), -1);
    const uid = numeric(mapGet(team, 'uid'), -1);
    return (conference >= 40 && conference <= 56) ||
      (uid >= 299 && uid <= 458);
  }

  function rankFor(team, controller, slot) {
    const tag = str(controller.gmlteam_conf_tag?.[slot]);
    const tagged = /^#(\d+)/.exec(tag);
    if (tagged) return Number(tagged[1]);
    const uid = numeric(mapGet(team, 'uid'));
    if (!Number.isFinite(uid)) return null;
    try {
      if (typeof gml_Script_s_subdivision_get_team_ranking === 'function') {
        // Read a school's own subdivision rankings, not the first
        // matching position in a different subdivision.
        for (const division of [isD2Team(team) ? 3 : isFCSTeam(team) ? 2 : 1]) {
          const pos = numeric(gml_Script_s_subdivision_get_team_ranking(controller, controller, division, uid));
          if (pos >= 0 && pos < 25) return pos + 1;
        }
      }
    } catch (err) { log('Rank fetch issue:', err); }
    return null;
  }

  function teamInfo(team, fallbackName) {
    const uid = str(mapGet(team, 'uid'));
    const pro=proTeam(uid);
    if (pro) return {uid,name:pro.name,code:pro.code,secondary:pro.secondary,color:hex(rgb(pro.primary)||[38,57,81]),
      colorSource:'pro club',teamtext:pro.name,logo:'',record:{},pro:pro.assetStem};
    const hs=highSchoolTeam(uid);
    if (hs) {
      const primary=window.RBC27HighSchoolFields?.palette(hs).primary ||
        lookupColor(hs.primary) && hex(lookupColor(hs.primary)) || '#0B3069';
      return {uid,name:hs.name || fallbackName,color:primary,colorSource:'high-school database',
        teamtext:hs.mascot || '',logo:'',record:{},highSchool:hs};
    }
    const record = state.rows.get(uid) || {};
    const name = str(mapGet(team, 'name')) || record.name || fallbackName;
    const overrides = [
      ['color', record.color],
      ['primary_color', record.primary_color],
      ['main_color', record.main_color],
      ['colour', record.colour]
    ];
    const selected = overrides.find(([, value]) => lookupColor(value));
    const explicitColor = selected ? lookupColor(selected[1]) : null;
    const shirt = gameColor(mapGet(team, 'colshirt'));
    const helmet = gameColor(mapGet(team, 'colhelmet'));
    const pants = gameColor(mapGet(team, 'colpants'));
    const nearWhite = channels => channels && Math.min(...channels) >= 205 &&
      (Math.max(...channels) - Math.min(...channels)) <= 45;
    const primary = explicitColor ||
      (shirt && !nearWhite(shirt) ? shirt : null) ||
      (helmet && !nearWhite(helmet) ? helmet : null) ||
      (pants && !nearWhite(pants) ? pants : null) ||
      shirt || helmet || pants || [38, 57, 81];
    return { uid, name, color: hex(primary),
      colorSource: selected ? `lookup.csv:${selected[0]}` : 'game fallback',
      teamtext: record.teamtext || record.team_text || record.nickname || record.mascot || '',
      logo: record.logo || record.logo_file || '', record };
  }

  function logoCandidates(info) {
    // All 427 current lookup.csv teams have canonical logo filenames.
    // Do not guess UID.png, slug.png, or row.file: the latter is a FIELD
    // atlas, and probing those names caused spurious 404s on every kickoff.
    const filename = str(info.logo).replace(/\\/g, '/')
      .replace(/^\/?(?:html5game\/)?logos\//i, '');
    return /^(?:d2\/)?[a-z0-9][a-z0-9._ &'()-]*\.(?:png|webp)$/i.test(filename) &&
      !filename.includes('..') ? [filename] : [];
  }
  const matchLogoCache = new Map();
  function loadTeamLogo(filename) {
    let pending = matchLogoCache.get(filename);
    if (!pending) {
      const path = ROOT + 'logos/' + filename.split('/').map(encodeURIComponent).join('/');
      pending = loadImage(path).then(async img => {
        if (typeof img.decode === 'function') await img.decode().catch(() => {});
        return img;
      }).catch(error => { matchLogoCache.delete(filename); throw error; });
      matchLogoCache.set(filename, pending);
      // Small cache for the two currently active teams and a few transitions.
      if (matchLogoCache.size > 12)
        matchLogoCache.delete(matchLogoCache.keys().next().value);
    }
    return pending;
  }

  // Use the same conference mapping as the selection cards, including rebrands.
  // Don't show the previous home league during a change or a slow image load.
  let badge=null;
  function leagueLogo(id) {
    if (badge && id===badge.id) return badge.image;
    const entry=badge={id,image:null};
    const cards=window.RBC27TeamCards;
    if (id>0 && cards) {
      Promise.resolve(cards.conferenceReady).then(async ()=>{
        if (badge!==entry) return;
        const path=cards.conferenceLogoPath?.(id);
        if (!path) return;
        const image=await loadTeamLogo(path);
        if (badge!==entry) return;
        entry.image=image;
        if (!state.stopped && state.current?.homeConference===id) draw();
      }).catch(()=>{}); // Keep the CFB label if the conference has no usable mark.
    }
    return null;
  }

  async function fetchLogo(info, slot, key) {
    if (info.pro) {
      try {
        const image=await window.RBC27FranchiseArt.logo(info.pro);
        if (state.matchup!==key || state.stopped) return;
        state.logos[slot]=image;
        state.lastFrameKey=null;
        draw();
      } catch(error) {warn('NFL logo unavailable:',info.name,error);}
      return;
    }
    if (info.highSchool) {
      const art=window.RBC27HighSchoolFields;
      if (!art) return;
      try {
        await art.ready();
        if (state.matchup !== key || state.stopped) return;
        const logo=art.scorebugLogo(info.highSchool);
        if (logo) {state.logos[slot]=logo;state.lastFrameKey=null;draw();}
      } catch(error) {warn('High-school logo unavailable:',info.name,error);}
      return;
    }
    const candidates = logoCandidates(info);
    for (const filename of candidates) {
      try {
        const img = await loadTeamLogo(filename);
        if (state.matchup !== key || state.stopped) return;
        state.logos[slot] = img;
        draw();
        return;
      } catch (_) {}
    }
    if (state.matchup === key) log('No logo for', info.name, '(tried', candidates, ')');
  }

  function font(size, family) { return `${Math.round(size)}px "${family}", sans-serif`; }

  function drawText(text, bounds, y, color, family, size, options = {}) {
    if (!text) return;
    const ctx = state.ctx;
    let x = (bounds[0] + bounds[1]) / 2 + (options.xOffset || 0);
    const maxWidth = (bounds[1] - bounds[0] - (options.pad || 4));
    const maxHeight = options.maxHeight || (H - 4);
    ctx.save();
    ctx.fillStyle = color;
    ctx.textAlign = options.align || 'center';
    ctx.textBaseline = 'alphabetic';
    let measurement;
    let min = options.minSize || 10;
    for (; size > min; --size) {
      ctx.font = font(size, family);
      measurement = ctx.measureText(text);
      const glyphHeight = (measurement.actualBoundingBoxAscent || size * 0.72) +
        (measurement.actualBoundingBoxDescent || size * 0.2);
      if (measurement.width <= maxWidth && glyphHeight <= maxHeight) break;
    }
    measurement ||= ctx.measureText(text);
    // The score font includes a trailing gap. Align the visible digits
    // with the possession arrow, even while rolling between digit counts.
    if (options.centerInk) {
      const offset = (measurement.actualBoundingBoxLeft - measurement.actualBoundingBoxRight) / 2;
      if (Number.isFinite(offset)) x += offset;
    }
    const ascent = measurement.actualBoundingBoxAscent || size * 0.72;
    const descent = measurement.actualBoundingBoxDescent || size * 0.2;
    const baseY = y + (ascent - descent) / 2 + (options.yOffset || 0);
    if (options.fitWidth) {ctx.font=font(size,family);ctx.fillText(text,x,baseY,maxWidth);}
    else ctx.fillText(text, x, baseY);
    ctx.restore();
  }

  function drawLogo(img, range, y0 = 0, y1 = H, padX = 8, padY = 4) {
    const naturalW=img?.naturalWidth || img?.width;
    const naturalH=img?.naturalHeight || img?.height;
    if (!naturalW || !naturalH) return;
    const ctx = state.ctx;
    const maxW = Math.max(1, range[1] - range[0] - padX);
    const maxH = Math.max(1, y1 - y0 - padY);
    const scale = Math.min(maxW / naturalW, maxH / naturalH);
    const w = naturalW * scale;
    const h = naturalH * scale;
    // CFP scales its entire strip continuously to the viewport. Other
    // broadcasts keep the original nearest-neighbor pixel treatment.
    ctx.imageSmoothingEnabled = state.current?.scorebug === 'cfp';
    ctx.drawImage(img, Math.round((range[0] + range[1] - w) / 2),
      Math.round(y0 + (y1 - y0 - h) / 2), Math.round(w), Math.round(h));
  }

  function titleCaseOrdinal(text) {
    return str(text).replace(/\b(\d+)(ST|ND|RD|TH)\b/g, (_, num, suf) => num + suf.toLowerCase());
  }

  function downDistance(c) {
    const down = numeric(c.gmldown);
    if (down < 1 || down > 4 || numeric(c.gmlkicking, 0) !== 0) return '';
    const live = numeric(c.gmlstate);
    if (live !== 2 && !(live === 10 && numeric(c.gmlstate_previous) === 2)) return '';
    const suffix = ['1st','2nd','3rd','4th'][down-1];
    const yards = numeric(c.gmlyards, 10);
    const location = numeric(c.gmlx_yards, -1);
    const distance = (location > 0 && (location < 300 || location > 2300)) ? 'Goal' :
      (yards < 1 ? 'Inches' : String(Math.round(yards)));
    return suffix + ' & ' + distance;
  }

  // Some saves return blank/0-0 results for the controller's team maps even
  // though completed fixtures exist in the season schedule. Use live team
  // records first; fall back to completed games in the manager's season schedule.
  // This reads the game database, NOT the static Teams_CO.txt/lookup.csv files.
  function recordValues(team) {
    return {
      wins: Math.max(0, Math.floor(numeric(mapGet(team, 'wins'), 0))),
      losses: Math.max(0, Math.floor(numeric(mapGet(team, 'losses'), 0))),
      confWins: Math.max(0, Math.floor(numeric(mapGet(team, 'wins_cnf'), 0))),
      confLosses: Math.max(0, Math.floor(numeric(mapGet(team, 'losses_cnf'), 0)))
    };
  }

  function hasSeasonResults(record) {
    return record && record.wins + record.losses > 0;
  }

  function formatRecordNumbers(record, showZeroRecord = false) {
    if (!hasSeasonResults(record) && !showZeroRecord) return '';
    const overall = `${record.wins}-${record.losses}`;
    return record.confWins + record.confLosses > 0
      ? `${overall} (${record.confWins}-${record.confLosses})` : overall;
  }

  function safeListSize(list) {
    if (typeof ds_list_size !== 'function' || typeof ds_list_find_value !== 'function') return 0;
    try {
      const n = numeric(ds_list_size(list), 0);
      return n > 0 && n < 50000 ? Math.floor(n) : 0;
    } catch (_) { return 0; }
  }

  function safeListItem(list, index) {
    try { return ds_list_find_value(list, index); }
    catch (_) { return null; }
  }

  // The season fixture references use team LIST INDICES, not necessarily UIDs.
  // Resolve them through manager.gmlteamlist to avoid relying on uid==index.
  // Rebuild only on a new matchup, never each 100 ms overlay update.
  function buildFixtureRecords(manager) {
    const records = new Map();
    const byIndex = [];
    const byUid = new Map();
    if (!manager) return records;
    const teams = manager.gmlteamlist;
    const teamCount = safeListSize(teams);
    for (let i = 0; i < teamCount; i++) {
      const teamMap = safeListItem(teams, i);
      const uid = numeric(mapGet(teamMap, 'uid'));
      if (!Number.isFinite(uid)) continue;
      byIndex[i] = { uid: String(uid), conference: numeric(mapGet(teamMap, 'conference'), -1) };
      byUid.set(uid, byIndex[i]);
    }
    const fixtures = manager.gmlschedule;
    const fixtureCount = safeListSize(fixtures);
    let played = 0;
    for (let i = 0; i < fixtureCount; i++) {
      const fixture = safeListItem(fixtures, i);
      const aIndex = numeric(mapGet(fixture, 'away_team'), -1);
      const hIndex = numeric(mapGet(fixture, 'home_team'), -1);
      // GameMaker's competition schedule stores UIDs (s_get_team_by_id
      // resolves by UID). Retain index fallback for legacy schedules.
      const a = byUid.get(aIndex) || byIndex[aIndex];
      const h = byUid.get(hIndex) || byIndex[hIndex];
      if (!a || !h || a.uid === h.uid) continue;
      const aScore = numeric(mapGet(fixture, 'away_score'));
      const hScore = numeric(mapGet(fixture, 'home_score'));
      // A result exists only when BOTH scores are nonnegative. A -1 means
      // the matchup has not been played; avoid counting future games.
      if (!Number.isFinite(aScore) || !Number.isFinite(hScore) || aScore < 0 || hScore < 0) continue;
      played++;
      const aRec = records.get(a.uid) || { wins: 0, losses: 0, confWins: 0, confLosses: 0 };
      const hRec = records.get(h.uid) || { wins: 0, losses: 0, confWins: 0, confLosses: 0 };
      const sameConf = a.conference >= 0 && a.conference === h.conference;
      if (aScore > hScore) {
        aRec.wins++; hRec.losses++;
        if (sameConf) { aRec.confWins++; hRec.confLosses++; }
      } else if (hScore > aScore) {
        hRec.wins++; aRec.losses++;
        if (sameConf) { hRec.confWins++; aRec.confLosses++; }
      }
      // A tied fixture does not count as a win or loss.
      records.set(a.uid, aRec);
      records.set(h.uid, hRec);
    }
    log('Fixture record fallback scanned', fixtureCount, 'fixtures,', played, 'played');
    return records;
  }

  function formatTeamRecord(team, manager, slot) {
    const uid = str(mapGet(team, 'uid'));
    const d2 = isD2Team(team);
    let record = recordValues(team);
    let source = 'controller team';
    // If controller map has lost its season totals, try the master team list
    // before deriving them from completed results.
    if (!hasSeasonResults(record) && manager) {
      if (!state.masterTeams || state.masterTeamsSource !== manager.gmlteamlist) {
        state.masterTeams = new Map();
        state.masterTeamsSource = manager.gmlteamlist;
        const count = safeListSize(manager.gmlteamlist);
        for (let i = 0; i < count; i++) {
          const row = safeListItem(manager.gmlteamlist, i);
          const id = str(mapGet(row, 'uid'));
          if (id) state.masterTeams.set(id, row);
        }
      }
      const masterTeam = state.masterTeams.get(uid);
      if (masterTeam) {
        const candidate = recordValues(masterTeam);
        if (hasSeasonResults(candidate)) { record = candidate; source = 'master team'; }
      }
    }
    // Recover season results if absent, OR just conference results if the
    // controller carries an overall record but has zero conference totals.
    // No guessing: we only count fixtures with completed nonnegative scores.
    if (manager && (!hasSeasonResults(record) || record.confWins + record.confLosses === 0)) {
      if (!state.fixtureRecords) state.fixtureRecords = buildFixtureRecords(manager);
      const candidate = state.fixtureRecords.get(uid);
      if (candidate) {
        if (!hasSeasonResults(record) && hasSeasonResults(candidate)) {
          record = { ...candidate };
          source = 'completed fixtures';
        } else if (hasSeasonResults(record) && candidate.confWins + candidate.confLosses > 0 &&
                   record.confWins + record.confLosses === 0) {
          record = { ...record, confWins: candidate.confWins, confLosses: candidate.confLosses };
          source += ' + completed conference fixtures';
        }
      }
    }
    state.recordDiagnostics[slot] = {
      uid, source, data: record, display: formatRecordNumbers(record, d2),
      raw: { wins: mapGet(team, 'wins'), losses: mapGet(team, 'losses'),
        wins_cnf: mapGet(team, 'wins_cnf'), losses_cnf: mapGet(team, 'losses_cnf') }
    };
    return formatRecordNumbers(record, d2);
  }

  function getHumanTimeouts(c) {
    // In dynasty, the engine stores the HUMAN team's remaining timeouts in
    // gmltimeouts, regardless of whether that team is away or home. The _p2
    // value is the other team / exhibition player 2, not necessarily human.
    const direct = numeric(c.gmltimeouts);
    if (Number.isFinite(direct)) return Math.max(0, Math.min(3, Math.floor(direct)));
    try {
      if (typeof gml_Script_s_count_timeouts === 'function') {
        const total = numeric(gml_Script_s_count_timeouts(c, c));
        if (Number.isFinite(total)) return Math.max(0, Math.min(3, Math.floor(total)));
      }
    } catch (err) { log('timeout read failed', err); }
    return 0;
  }


  function cpuTimeouts(c) {
    const shown=window.RBC27Timeouts?.shown?.(c);
    return shown==null?null:Math.max(0,Math.min(3,Math.floor(numeric(shown,0))));
  }
  function onlineTimeouts(c) {
    // Exhibition H/H stores away/home in separate native controller fields.
    // Do not change dynasty/exhibition scorebug timeout behavior.
    if(!window.RBC27.online())return null;
    return [c.gmltimeouts,c.gmltimeouts_p2].map(value=>
      Math.max(0,Math.min(3,Math.floor(numeric(value,0)))));
  }
  function drawVisibleTimeouts(renderer) {
    const current=state.current;
    if(current?.onlineTimeouts) {
      renderer(0,current.onlineTimeouts[0]);
      renderer(1,current.onlineTimeouts[1]);
    } else if(current) {
      renderer(current.humanTeam,current.humanTimeouts);
      // The CPU's own timeouts (gameplay/timeouts.js), one-player games.
      if(current.cpuTimeouts!=null) renderer(1-current.humanTeam,current.cpuTimeouts);
    }
  }
  // Trust the match controller before the page-level variable: the latter can
  // hold a network chosen for an earlier matchup after a save/load transition.
  // All-SEC matchups are deterministically ABC, regardless of whether an older
  // cached RetroBowl.js left an outdated network in either location.
  // Mixed-conference games must NOT be forced to ABC: they still use the
  // broadcast selector's normal 50/50 cross-conference selection.
  function isSecBroadcastTeam(team) {
    if (!team) return false;
    const conference = numeric(mapGet(team, 'conference'));
    return conference === 11 || conference === 17;
  }
  function isAllSecMatch(controller) {
    const teams = controller?.gmlteam;
    return Array.isArray(teams) && teams.length >= 2 &&
      isSecBroadcastTeam(teams[0]) && isSecBroadcastTeam(teams[1]);
  }
  function selectedScorebug(controller, manager = instance(0x00000062)) {
    const forced = str(state.forcedScorebug).toLowerCase();
    const nfl=window.RBC27H2HGameplay?.nflScorebug;
    if (nfl) return nfl;
    if (window.RBC27.online() && forced && !offlineNFL(forced)) return forced;
    const nflPreview=nflPreviewSelected();
    if (nflPreview) return nflPreview;
    const pro=proScorebug(controller);
    if (pro) return pro;
    if (highSchoolMatch(controller)) return 'cbs';
    // Playoff branding takes priority even if a network was already assigned.
    if (!state.cfp.loadError && cfp?.isPlayoff(controller, manager, mapGet)) return 'cfp';
    if (forced && forced !== 'cfp' && !offlineNFL(forced)) return forced;
    const controllerNetwork = str(controller?.gmlscorebug).toLowerCase();
    if (isAllSecMatch(controller)) {
      if (controllerNetwork && controllerNetwork !== 'abc') {
        const key = String(controller?.id ?? '') + ':' +
          String(mapGet(controller.gmlteam[0], 'uid')) + '@' +
          String(mapGet(controller.gmlteam[1], 'uid'));
        if (state.secOverrideNotified !== key) {
          state.secOverrideNotified = key;
          warn('SEC-vs-SEC should be ABC, but RetroBowl.js reported',
            controllerNetwork + '. Rendering ABC; check browser caching of RetroBowl.js.');
        }
      }
      return 'abc';
    }
    const network = controllerNetwork || str(window.scorebug || window.RBCBroadcast?.scorebug || 'espn').toLowerCase();
    return network === 'cfp' ? 'espn' : network;
  }

  function selectedJersey(manager, side, team, fallback, units) {
    // Read the selected match uniform, including alternates. The native
    // shader stores BGR divided by 256, Franchise stages BGR divided by 255.
    const kit = side ? manager.gmlcol_shirt_home : manager.gmlcol_shirt_away;
    if (kit && [0, 1, 2].every(i => Number.isFinite(kit[i]))) {
      return hex([kit[2], kit[1], kit[0]].map(channel => channel * units));
    }
    const shirt = mapGet(team, 'colshirt');
    // Franchise stages its team-map fallback as a literal $RRGGBB.
    if (units===255 && /^\$[a-f0-9]{6}$/i.test(shirt)) return '#'+shirt.slice(1).toUpperCase();
    const jersey = gameColor(typeof shirt === 'number' ? '0x' + shirt.toString(16) : shirt);
    return jersey ? hex(jersey) : fallback;
  }

  function gameSnapshot(c, manager) {
    const teams = c.gmlteam;
    if (!Array.isArray(teams) || !teams[0] || !teams[1]) return null;
    const away = teamInfo(teams[0], 'Away');
    const home = teamInfo(teams[1], 'Home');
    // Player names replace only online scorebug labels; never rename teams
    // or change logos, colors, possession, records or offline gameplay.
    const onlineNames=window.RBC27H2HGameplay?.scorebugNames;
    const onlineRecords=window.RBC27H2HGameplay?.scorebugRecords;
    const exhibition=!!(window.global?.gmlexhibition||window.global?.rbCollegeExhibition||Array.isArray(onlineNames));
    if(Array.isArray(onlineNames)){
      if(onlineNames[0])away.name=String(onlineNames[0]);
      if(onlineNames[1])home.name=String(onlineNames[1]);
    }
    const highSchool=!!(away.highSchool && home.highSchool);
    const pro=!!(away.pro && home.pro);
    const week=Number(manager?.gmlweek ?? c?.gmlweek);
    const firstPostseasonWeek=Number(manager?.gmlfirst_week_postseason ?? manager?.gmlfirst_week_playoffs);
    const postseason=Number.isFinite(week) && Number.isFinite(firstPostseasonWeek) &&
      firstPostseasonWeek>0 && week>=firstPostseasonWeek;
    const matchId = `${away.uid}@${home.uid}:${c.id ?? ''}:${highSchool?'high-school':exhibition?'exhibition':'dynasty'}`;
    if (matchId !== state.matchup) {
      state.matchup = matchId;
      state.cfp.fade = null;
      state.fixtureRecords = null;
      state.masterTeams = null;
      state.masterTeamsSource = null;
      state.recordDiagnostics = [null, null];
      state.possessionStrip=null;
      state.logos = [null, null];
      state.ranks = exhibition ? [null,null] : [rankFor(teams[0], c, 0), rankFor(teams[1], c, 1)];
      // Numeric college rankings should not be prefixed to usernames.
      if(Array.isArray(onlineNames)){
        if(onlineNames[0])state.ranks[0]=null;
        if(onlineNames[1])state.ranks[1]=null;
      }
      // Preserve normal rankings in same-subdivision games. When exactly
      // one side is FCS, hide that side's rank across every custom network.
      const awayFCS = isFCSTeam(teams[0]);
      const homeFCS = isFCSTeam(teams[1]);
      if (awayFCS !== homeFCS) {
        if (awayFCS) state.ranks[0] = null;
        if (homeFCS) state.ranks[1] = null;
      }
      // Lookup must complete before teamInfo has the canonical logo filename.
      // Its completion resets matchup and retries with the verified row.
      if (highSchool || pro || state.rows.size) {
        void fetchLogo(away, 0, matchId);
        void fetchLogo(home, 1, matchId);
      }
      log('Match:', away.name, '@', home.name, 'ranks:', state.ranks);
    }
    const scorebug=selectedScorebug(c, manager);
    if (hdNFL(scorebug) || scorebug==='tnt') {
      [away,home].forEach((info,i)=>{
        info.code ||= str(mapGet(teams[i],'tla')).toUpperCase().slice(0,3);
      });
    }
    const scores = c.gmlteam_score;
    const quarter = numeric(c.gmlquarter, 1);
    const overtime = Boolean(c.gmlcollege_overtime) || quarter > 4;
    const timedOvertime = pro && !!c.rbNflOvertime;
    const otRound = numeric(timedOvertime ? c.rbNflOvertime.period : c.gmlcollege_overtime_round, 1);
    const quarterText = overtime ? (otRound > 1 ? `${otRound}OT` : 'OT') :
      (['1st','2nd','3rd','4th'][Math.max(0, Math.min(quarter-1, 3))] || '1st');
    const mins = Math.max(0, Math.floor(numeric(c.gmlminutes, 0)));
    const secs = Math.max(0, Math.min(59, Math.floor(numeric(c.gmlseconds, 0))));
    const humanTeam = Math.max(0, Math.min(1, Math.floor(numeric(c.gmlhuman_team, 0))));
    const poss = Math.max(0, Math.min(1, Math.floor(numeric(c.gmlpossession, 0))));
    const humanTimeouts = getHumanTimeouts(c);
    const cpuRemaining = cpuTimeouts(c);
    if (scorebug==='cfp' || scorebug==='nfltnf') {
      const units=scorebug==='nfltnf' && pro && !exhibition ? 255 : 256;
      away.jersey = selectedJersey(manager, 0, teams[0], away.color, units);
      home.jersey = selectedJersey(manager, 1, teams[1], home.color, units);
    }
    const onlineRemaining=onlineTimeouts(c);
    let sideTimeouts=onlineRemaining;
    if (!sideTimeouts && (scorebug==='cfp' || scorebug==='nbc' || scorebug==='tnt' || scorebug==='usa' || scorebug==='hsfootball' || fcsStyle(scorebug) || hdNFL(scorebug))) {
      const second = cpuRemaining ?? Math.max(0, Math.min(3, Math.floor(numeric(c.gmltimeouts_p2, 0))));
      sideTimeouts = humanTeam && !window.RBC27.bothHuman()
        ? [second, humanTimeouts] : [humanTimeouts, second];
    }
    const records=Array.isArray(onlineRecords)?onlineRecords:exhibition?['','']:
      [formatTeamRecord(teams[0],manager,0),formatTeamRecord(teams[1],manager,1)];
    if (hdNFL(scorebug) && pro && !exhibition) {
      teams.slice(0,2).forEach((team,i)=>{
        const ties=numeric(mapGet(team,'ties'),0);
        if (ties) records[i]=(records[i]||'0-0')+'-'+ties;
      });
    }
    return {
      away, home, highSchool, onlineNames:Array.isArray(onlineNames),
      awayScore: Math.max(0, Math.floor(numeric(scores?.[0], 0))),
      homeScore: Math.max(0, Math.floor(numeric(scores?.[1], 0))),
      quarterText: titleCaseOrdinal(quarterText),
      clock: overtime && !timedOvertime ? '' : `${mins}:${String(secs).padStart(2, '0')}`,
      down: titleCaseOrdinal(downDistance(c)),
      downPossession: poss,
      // Per-side season record, hidden until the team has played a game.
      records,
      humanTeam,
      humanTimeouts, cpuTimeouts: cpuRemaining, cfpTimeouts:scorebug==='cfp'?sideTimeouts:undefined,
      nflTimeouts:hdNFL(scorebug)?sideTimeouts:undefined,
      nbcTimeouts:scorebug==='nbc'?sideTimeouts:undefined,
      usaTimeouts:scorebug==='usa'?sideTimeouts:undefined,
      usaConference:scorebug==='usa'?window.RBC27TeamCards?.conferenceCode?.(mapGet(teams[1],'conference')):undefined,
      tntTimeouts:scorebug==='tnt'?sideTimeouts:undefined,
      fcsTimeouts:fcsStyle(scorebug)?sideTimeouts:undefined,
      rbTimeouts:sideTimeouts,
      fcsConference:scorebug==='flosports'?window.RBC27TeamCards?.conferenceCode?.(mapGet(teams[1],'conference')):undefined,
      homeConference:scorebug==='tnt' || scorebug==='flosports'?numeric(mapGet(teams[1],'conference'),-1):undefined,
      onlineTimeouts: onlineRemaining,
      exhibition, postseason, week,
      scorebug
    };
  }

  function cancelRollFrame() {
    if (state.animationFrame !== null) {
      cancelAnimationFrame(state.animationFrame);
      state.animationFrame = null;
    }
  }

  function resetScoreAnimations() {
    cancelRollFrame();
    state.cfp.fade = null;
    state.possessionStrip=null;
    state.scoreMatchup = '';
    state.lastAnimationPaint = -Infinity;
    state.previousScores = [null, null];
    state.scoreRolls = [null, null];
  }

  function trackScoreChanges(snapshot, now) {
    const values = [snapshot.awayScore, snapshot.homeScore];
    if (state.scoreMatchup !== state.matchup) {
      cancelRollFrame();
      state.scoreMatchup = state.matchup;
      state.previousScores = values;
      state.scoreRolls = [null, null];
      return;
    }
    values.forEach((score, slot) => {
      const previous = state.previousScores[slot];
      if (previous === score) return;
      state.previousScores[slot] = score;
      if (previous === null || score < previous) {
        state.scoreRolls[slot] = null;
        return;
      }
      const roll = state.scoreRolls[slot];
      if (roll) roll.target = score;
      else state.scoreRolls[slot] = { startScore: previous, target: score, start: now, position: previous };
    });
  }

  function advanceScoreRolls(now, stepMs = SCORE_STEP_MS) {
    state.scoreRolls.forEach((roll, slot) => {
      if (!roll) return;
      // Drive every point from the same continuous time base. No pauses,
      // no easing restarts, and arriving extra points extend the target.
      roll.position = Math.min(roll.target,
        roll.startScore + Math.max(0, now - roll.start) / stepMs);
      if (roll.position >= roll.target) state.scoreRolls[slot] = null;
    });
  }

  function drawScore(bounds, score, roll, now, settings = {}) {
    const centerY = settings.centerY ?? 27;
    const color = settings.color || '#000000';
    const typeSize = settings.fontSize || TYPE.score;
    const maxHeight = settings.maxHeight || 63;
    const windowHeight = settings.windowHeight || H;
    const clipTop = settings.clipTop ?? 0;
    const textOptions = {maxHeight, centerInk:settings.centerInk};
    if (!roll) {
      drawText(String(score), bounds, centerY, color, 'RBCBounce', typeSize, textOptions);
      return;
    }
    const lower = Math.floor(roll.position);
    const fractional = roll.position - lower;
    const shift = windowHeight * fractional;
    const ctx = state.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.rect(bounds[0], clipTop, bounds[1] - bounds[0], windowHeight);
    ctx.clip();
    drawText(String(lower), bounds, centerY - shift, color, 'RBCBounce', typeSize, textOptions);
    if (lower < roll.target) {
      drawText(String(lower + 1), bounds, centerY + windowHeight - shift, color, 'RBCBounce', typeSize, textOptions);
    }
    ctx.restore();
  }

  function tintCWColors(awayHex, homeHex) {
    const layout = state.cw;
    if (!layout.colorsTemplate) return null;
    const key = awayHex + '/' + homeHex;
    if (layout.tintKey === key && layout.tinted) return layout.tinted;
    const sourceCtx = layout.colorsTemplate.getContext('2d', { willReadFrequently: true });
    const image = sourceCtx.getImageData(0, 0, layout.colorsTemplate.width, layout.colorsTemplate.height);
    const data = image.data;
    const away = rgb(awayHex) || [178, 9, 55];
    const home = rgb(homeHex) || [4, 36, 76];
    let recoloredAway = 0;
    let recoloredHome = 0;
    // The revised colors.png uses solid #EA51D6 and #32C94E.
    // Match exact template colors, NEVER flood-fill rectangular boundaries:
    // the new clipped corners have zero alpha and must stay transparent.
    // This also prevents recoloring art, text, shading, or accidental pixels.
    for (let i = 0; i < data.length; i += 4) {
      const alpha = data[i + 3];
      if (alpha === 0) continue;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      if (r === 234 && g === 81 && b === 214) {
        data[i] = away[0]; data[i + 1] = away[1]; data[i + 2] = away[2];
        recoloredAway++;
      } else if (r === 50 && g === 201 && b === 78) {
        data[i] = home[0]; data[i + 1] = home[1]; data[i + 2] = home[2];
        recoloredHome++;
      }
      // Alpha is intentionally unmodified for every pixel, including corners.
    }
    const tinted = makeCanvas(layout.colorsTemplate.width, layout.colorsTemplate.height);
    tinted.getContext('2d').putImageData(image, 0, 0);
    layout.tinted = tinted;
    layout.tintKey = key;
    log('CW color-mask pixel counts:', { away: recoloredAway, home: recoloredHome });
    if (!recoloredAway || !recoloredHome) {
      warn('CW colors.png did not contain both expected template colors (#EA51D6 / #32C94E).');
    }
    return tinted;
  }

  function drawTimeouts(teamIndex, count, color) {
    // Three *horizontal* mini-bars, not three full-width stacked stripes.
    // Only the user's side receives markers. Active bars use the team's
    // lookup.csv scorebug color, while spent timeouts are faint gray slots.
    const zone = teamIndex === 0 ? LAYOUT.awayTO : LAYOUT.homeTO;
    const ctx = state.ctx;
    const [x0, x1, y0, y1] = zone;
    const slots = 3;
    const gap = 4;
    const barW = (x1 - x0 - (slots - 1) * gap) / slots;
    const remaining = Math.max(0, Math.min(slots, Math.floor(numeric(count, 0))));
    ctx.save();
    for (let i = 0; i < slots; i++) {
      ctx.globalAlpha = i < remaining ? 1 : 0.22;
      ctx.fillStyle = i < remaining ? color : '#808080';
      ctx.fillRect(Math.round(x0 + i * (barW + gap)), y0,
        Math.floor(barW), y1 - y0);
    }
    ctx.restore();
  }

  function drawDownPossession(text, possessionIndex) {
    if (!text) return;
    const box = possessionIndex === 0 ? LAYOUT.awayPoss : LAYOUT.homePoss;
    drawText(text, [box[0], box[1]], 40, '#FFFFFF', 'RBCPixelPurl', TYPE.down,
      { maxHeight: 15, minSize: 12, yOffset: 1 });
  }

  function drawCW(now = performance.now()) {
    if (!state.cw.loaded || !state.current) return;
    advanceScoreRolls(now);
    const ctx = state.ctx;
    // The actual canvas is RENDER_W x RENDER_H. Keep authoring coordinates
    // at 640x56; a context transform scales vector glyphs BEFORE rasterization.
    ctx.setTransform(CW_DISPLAY_SCALE, 0, 0, CW_DISPLAY_SCALE, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(state.cw.backing, 0, 0);
    const tinted = tintCWColors(state.current.away.color, state.current.home.color);
    if (tinted) ctx.drawImage(tinted, 0, 0);
    if (state.cw.overlayMultiply) {
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.drawImage(state.cw.overlayMultiply, 0, 0);
      ctx.restore();
    }
    if (state.cw.overlayNormal) ctx.drawImage(state.cw.overlayNormal, 0, 0);

    drawLogo(state.logos[0], LAYOUT.awayLogo, 0, H);
    drawLogo(state.logos[1], LAYOUT.homeLogo, 0, H);

    const awayTitle = state.ranks[0] != null ? `#${state.ranks[0]} ${state.current.away.name}` : state.current.away.name;
    drawText(awayTitle, LAYOUT.awayName, 12, '#000000', 'RBCPixelPurl', TYPE.name,
      { fitWidth:!!state.current.onlineNames, maxHeight: 18, minSize: 12, yOffset: 1, pad: 6 });
    const homeTitle = state.ranks[1] != null ? `#${state.ranks[1]} ${state.current.home.name}` : state.current.home.name;
    drawText(homeTitle, LAYOUT.homeName, 12, '#000000', 'RBCPixelPurl', TYPE.name,
      { fitWidth:!!state.current.onlineNames, maxHeight: 18, minSize: 12, yOffset: 1, pad: 6 });

    drawScore(LAYOUT.awayScore, state.current.awayScore, state.scoreRolls[0], now);
    drawScore(LAYOUT.homeScore, state.current.homeScore, state.scoreRolls[1], now);

    drawText(state.current.quarterText, LAYOUT.centerQuarter, 41, '#FFFFFF', 'RBCPixelPurl', TYPE.quarter,
      { maxHeight: 18, minSize: 14 });
    drawText(state.current.clock, LAYOUT.centerClock, 41, '#FFFFFF', 'RBCPixelPurl', TYPE.clock,
      { maxHeight: 18, minSize: 14 });

    drawDownPossession(state.current.down, state.current.downPossession);
    // The opposite side shows that team's record only during a live down.
    // Use the exact same rectangle, centering, font, and fitting as down & distance.
    if (state.current.down) {
      const defendingSide = 1 - state.current.downPossession;
      drawDownPossession(state.current.records[defendingSide], defendingSide);
    }

    drawVisibleTimeouts((side,count)=>drawTimeouts(side,count,
      side===0?state.current.away.color:state.current.home.color));
  }

  function tintABCColors(awayHex, homeHex) {
    const layout = state.abc;
    if (!layout.colorsTemplate) return null;
    const key = awayHex + '/' + homeHex;
    if (layout.tintKey === key && layout.tinted) return layout.tinted;
    const image = layout.colorsTemplate.getContext('2d', { willReadFrequently: true })
      .getImageData(0, 0, W, ABC_H);
    const away = rgb(awayHex) || [178, 9, 55];
    const home = rgb(homeHex) || [4, 36, 76];
    const data = image.data;
    let awayCount = 0, homeCount = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (!data[i + 3]) continue;
      if (data[i] === 208 && data[i + 1] === 0 && data[i + 2] === 255) {
        data[i] = away[0]; data[i+1] = away[1]; data[i+2] = away[2];
        awayCount++;
      } else if (data[i] === 51 && data[i + 1] === 202 && data[i + 2] === 78) {
        data[i] = home[0]; data[i+1] = home[1]; data[i+2] = home[2];
        homeCount++;
      }
    }
    const tinted = makeCanvas(W, ABC_H);
    tinted.getContext('2d').putImageData(image, 0, 0);
    layout.tinted = tinted;
    layout.tintKey = key;
    if (!awayCount || !homeCount) warn('ABC colors.png is missing the expected pink/green placeholders.');
    log('ABC recolored pixels:', awayCount, homeCount);
    return tinted;
  }

  // ABC's scoreboard slot stays fixed, while the number *contents* roll
  // upward at a continuous speed. The outgoing and incoming scores have
  // separate vertical positions AND non-overlapping clipping regions. This
  // avoids the old alpha/wipe bug where both digits covered each other.
  // This animation remains at the original 145ms/point, not v3's 90ms.
  function drawABCScore(bounds, score, roll) {
    const centerY = 37;
    const fontSize = 70;
    const clipTop = 17;
    const clipBottom = 75;
    const clipHeight = clipBottom - clipTop;
    const ctx = state.ctx;
    const x = (bounds[0] + bounds[1]) / 2;
    const width = bounds[1] - bounds[0];

    ctx.save();
    ctx.beginPath();
    ctx.rect(bounds[0], clipTop, width, clipHeight);
    ctx.clip();

    // Keep a stable font size during every increment (including 9 -> 10).
    const labels = roll ? [roll.startScore, roll.target] : [score];
    let size = fontSize;
    for (; size > 24; size--) {
      ctx.font = font(size, 'RBCBounce');
      if (labels.every(value => ctx.measureText(String(value)).width <= width - 4)) break;
    }
    ctx.font = font(size, 'RBCBounce');
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (!roll) {
      ctx.fillText(String(score), x, centerY);
    } else {
      const outgoing = Math.floor(roll.position);
      const fraction = Math.max(0, Math.min(1, roll.position - outgoing));
      const next = Math.min(roll.target, outgoing + 1);
      const travel = clipHeight;
      const outgoingY = centerY - fraction * travel;
      const incomingY = centerY + (1 - fraction) * travel;

      // Split the fixed score window at a moving seam. The outgoing digit
      // gets only the top portion and the incoming digit gets only the
      // bottom portion, so they can never overlap even at large font sizes.
      const seam = Math.max(clipTop, Math.min(clipBottom,
        centerY + (0.5 - fraction) * travel));
      ctx.save();
      ctx.beginPath();
      ctx.rect(bounds[0], clipTop, width, Math.max(0, seam - clipTop));
      ctx.clip();
      ctx.fillText(String(outgoing), x, outgoingY);
      ctx.restore();

      if (outgoing < roll.target) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(bounds[0], seam, width, Math.max(0, clipBottom - seam));
        ctx.clip();
        ctx.fillText(String(next), x, incomingY);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  // The same live record formatter as CW, but ABC has room for two lines.
  // 12-2 (8-1) -> separate overall and conference lines; 0-0 -> no text.
  function drawABCRecord(value, bounds) {
    if (!value) return;
    const match = /^([0-9]+-[0-9]+)(?:\s+\(([0-9]+-[0-9]+)\))?$/.exec(value);
    const overall = match ? match[1] : value;
    const conference = match ? match[2] : '';
    // Larger record text with less space between its two lines.
    drawText(overall, bounds, 40, '#FFFFFF', 'RBCPixelPurl', 21,
      { maxHeight: 20, minSize: 12 });
    if (conference) {
      drawText(`(${conference})`, bounds, 54, '#FFFFFF', 'RBCPixelPurl', 20,
        { maxHeight: 19, minSize: 12 });
    }
  }

  // ABC: three short WHITE indicators on the human team's side only.
  function drawABCTimeouts(team, remaining) {
    const xRange = team === 0 ? ABC_LAYOUT.awayTimeouts : ABC_LAYOUT.homeTimeouts;
    const count = Math.max(0, Math.min(3, Math.floor(numeric(remaining, 0))));
    const ctx = state.ctx;
    ctx.save();
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < count ? '#FFFFFF' : 'rgba(255,255,255,0.22)';
      ctx.fillRect(xRange[0], 39 + i * 9, xRange[1] - xRange[0], 4);
    }
    ctx.restore();
  }

  function drawABC(now = performance.now()) {
    if (!state.abc.loaded || !state.current) return;
    advanceScoreRolls(now, ABC_SCORE_STEP_MS);
    const ctx = state.ctx;
    // Render ABC at CW's exact displayed height, preserving aspect ratio.
    ctx.setTransform(ABC_SCALE, 0, 0, ABC_SCALE, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, ABC_W, ABC_H);
    // Bottom to top: backing, recolored panels, shading, foreground, possession arrow.
    ctx.drawImage(state.abc.backing, 0, 0);
    const tinted = tintABCColors(state.current.away.color, state.current.home.color);
    if (tinted) ctx.drawImage(tinted, 0, 0);
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(state.abc.overlayMultiply, 0, 0);
    ctx.restore();

    const a = state.current.away;
    const h = state.current.home;
    drawLogo(state.logos[0], ABC_LAYOUT.awayLogo, 29, 72);
    drawLogo(state.logos[1], ABC_LAYOUT.homeLogo, 29, 72);
    const awayTitle = state.ranks[0] != null ? `#${state.ranks[0]} ${a.name}` : a.name;
    const homeTitle = state.ranks[1] != null ? `#${state.ranks[1]} ${h.name}` : h.name;
    drawText(awayTitle, ABC_LAYOUT.awayTitle, 15, '#FFFFFF', 'RBCPixelPurl', 21,
      { fitWidth:!!state.current.onlineNames, maxHeight: 19, minSize: 12, pad: 8, align: 'left', xOffset: -87 });
    drawText(homeTitle, ABC_LAYOUT.homeTitle, 15, '#FFFFFF', 'RBCPixelPurl', 21,
      { fitWidth:!!state.current.onlineNames, maxHeight: 19, minSize: 12, pad: 8, align: 'right', xOffset: 86 });
    drawABCRecord(state.current.records[0], ABC_LAYOUT.awayRecord);
    drawABCRecord(state.current.records[1], ABC_LAYOUT.homeRecord);
    drawABCScore(ABC_LAYOUT.awayScore, state.current.awayScore, state.scoreRolls[0]);
    drawABCScore(ABC_LAYOUT.homeScore, state.current.homeScore, state.scoreRolls[1]);
    drawText(state.current.down, ABC_LAYOUT.center, 14, '#FFFFFF', 'RBCPixelPurl', 19,
      { maxHeight: 18, minSize: 12 });
    drawText(state.current.clock, ABC_LAYOUT.center, 37, '#FFFFFF', 'RBCPixelPurl', 21,
      { maxHeight: 22, minSize: 14 });
    drawText(state.current.quarterText, ABC_LAYOUT.center, 56, '#FFFFFF', 'RBCPixelPurl', 20,
      { maxHeight: 20, minSize: 13 });
    drawVisibleTimeouts(drawABCTimeouts);

    // White possession outline MUST be drawn after shading and other art.
    if (state.current.downPossession === 0) ctx.drawImage(state.abc.awayArrow, 0, 0);
    else ctx.drawImage(state.abc.homeArrow, 0, 0);
  }


  function tintESPNColors(awayHex, homeHex) {
    const layout = state.espn;
    if (!layout.colorsTemplate) return null;
    const key = awayHex + '/' + homeHex;
    if (layout.tintKey === key && layout.tinted) return layout.tinted;
    const image = layout.colorsTemplate.getContext('2d', { willReadFrequently: true })
.getImageData(0, 0, ESPN_W, ESPN_H);
    const away = rgb(awayHex) || [178, 9, 55];
    const home = rgb(homeHex) || [4, 36, 76];
    const data = image.data;
    for (let i = 0; i < data.length; i += 4) {
      if (!data[i + 3]) continue;
      if (data[i] === 234 && data[i + 1] === 81 && data[i + 2] === 214) {
        data[i] = away[0]; data[i+1] = away[1]; data[i+2] = away[2];
      } else if (data[i] === 50 && data[i + 1] === 201 && data[i + 2] === 78) {
        data[i] = home[0]; data[i+1] = home[1]; data[i+2] = home[2];
      }
    }
    const tinted = makeCanvas(ESPN_W, ESPN_H);
    tinted.getContext('2d').putImageData(image, 0, 0);
    layout.tinted = tinted;
    layout.tintKey = key;
    return tinted;
  }

  function tintESPNPossessionColor(teamIndex, teamHex) {
    const layout = state.espn;
    const keyName = teamIndex === 0 ? 'awayTintKey' : 'homeTintKey';
    const canvasName = teamIndex === 0 ? 'awayTinted' : 'homeTinted';
    const src = teamIndex === 0 ? layout.awayColorTemplate : layout.homeColorTemplate;
    const key = teamHex + ':' + teamIndex;
    if (layout[keyName] === key && layout[canvasName]) return layout[canvasName];
    const expect = teamIndex === 0 ? [234,81,214] : [50,201,78];
    layout[canvasName] = tintSingleTemplate(src, teamHex, expect);
    layout[keyName] = key;
    return layout[canvasName];
  }

  // A linear-opacity crossfade that continues smoothly if possession changes
  // again during the transition. Draw frames until the 180 ms fade completes.
  function getESPNPossessionFade(now) {
    const e = state.espn;
    const target = state.current?.downPossession === 1 ? 1 : 0;
    if (e.visualPossession == null) {
      e.visualPossession = target;
      e.currentAwayOpacity = target === 0 ? 1 : 0;
      e.fromAwayOpacity = e.currentAwayOpacity;
      e.toAwayOpacity = e.currentAwayOpacity;
      e.fadeStart = now;
    } else {
      const progress = Math.max(0, Math.min(1, (now - e.fadeStart) / e.fadeMs));
      const ease = progress * progress * (3 - 2 * progress);
      e.currentAwayOpacity = e.fromAwayOpacity + (e.toAwayOpacity - e.fromAwayOpacity) * ease;
      if (e.visualPossession !== target) {
        e.visualPossession = target;
        e.fromAwayOpacity = e.currentAwayOpacity;
        e.toAwayOpacity = target === 0 ? 1 : 0;
        e.fadeStart = now;
      }
    }
    const progress = Math.max(0, Math.min(1, (now - e.fadeStart) / e.fadeMs));
    const eased = progress * progress * (3 - 2 * progress);
    e.currentAwayOpacity = e.fromAwayOpacity + (e.toAwayOpacity - e.fromAwayOpacity) * eased;
    e.fadeActive = progress < 1 && Math.abs(e.fromAwayOpacity - e.toAwayOpacity) > 0.001;
    return [e.currentAwayOpacity, 1 - e.currentAwayOpacity];
  }

  function drawESPNScore(bounds, score, roll) {
    const centerY = 42;
    const fontSize = 74;
    const clipTop = 21;
    const clipBottom = 64;
    const clipHeight = clipBottom - clipTop;
    const ctx = state.ctx;
    const x = (bounds[0] + bounds[1]) / 2;
    const width = bounds[1] - bounds[0];
    ctx.save();
    ctx.beginPath();
    ctx.rect(bounds[0], clipTop, width, clipHeight);
    ctx.clip();
    const labels = roll ? [roll.startScore, roll.target] : [score];
    let size = fontSize;
    for (; size > 24; size--) {
      ctx.font = font(size, 'RBCBounce');
      if (labels.every(value => ctx.measureText(String(value)).width <= width - 2)) break;
    }
    ctx.font = font(size, 'RBCBounce');
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (!roll) {
      ctx.fillText(String(score), x, centerY);
    } else {
      const outgoing = Math.floor(roll.position);
      const fraction = Math.max(0, Math.min(1, roll.position - outgoing));
      const next = Math.min(roll.target, outgoing + 1);
      const travel = clipHeight;
      ctx.fillText(String(outgoing), x, centerY - fraction * travel);
      if (outgoing < roll.target) ctx.fillText(String(next), x, centerY + (1 - fraction) * travel);
    }
    ctx.restore();
  }

  function drawESPNRecord(value, bounds, align = 'center') {
    if (!value) return;
    const match = /^([0-9]+-[0-9]+)(?:\s+\(([0-9]+-[0-9]+)\))?$/.exec(value);
    const overall = match ? match[1] : value;
    const conference = match ? match[2] : '';
    drawText(overall, bounds, 40, '#FFFFFF', 'RBCPixelPurl', 18,
      { maxHeight: 17, minSize: 10, align });
    if (conference) drawText(`(${conference})`, bounds, 53, '#FFFFFF', 'RBCPixelPurl', 16,
      { maxHeight: 15, minSize: 10, align });
  }

  function drawESPNTimeouts(team, remaining) {
    const xRange = team === 0 ? ESPN_LAYOUT.awayTimeouts : ESPN_LAYOUT.homeTimeouts;
    const count = Math.max(0, Math.min(3, Math.floor(numeric(remaining, 0))));
    const ctx = state.ctx;
    const center = (xRange[0] + xRange[1]) / 2;
    const barW = 12, barH = 4, gap = 4;
    const totalW = barW * 3 + gap * 2;
    const startX = Math.round(center - totalW / 2);
    const y = 59;
    ctx.save();
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < count ? '#FFFFFF' : 'rgba(255,255,255,0.22)';
      ctx.fillRect(startX + i * (barW + gap), y, barW, barH);
    }
    ctx.restore();
  }

  function drawESPN(now = performance.now()) {
    if (!state.espn.loaded || !state.current) { state.element.style.display = 'none'; return; }
    advanceScoreRolls(now, SCORE_STEP_MS);
    const ctx = state.ctx;
    ctx.setTransform(ESPN_SCALE, 0, 0, ESPN_SCALE, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, ESPN_W, ESPN_H);
    ctx.drawImage(state.espn.backing, 0, 0);

    const fade = getESPNPossessionFade(now);
    const awayPossColor = tintESPNPossessionColor(0, state.current.away.color);
    const homePossColor = tintESPNPossessionColor(1, state.current.home.color);
    if (awayPossColor && fade[0] > 0.001) {
      ctx.save(); ctx.globalAlpha = fade[0]; ctx.drawImage(awayPossColor, 0, 0); ctx.restore();
      if (state.espn.awayOverlay) { ctx.save(); ctx.globalAlpha = fade[0]; ctx.globalCompositeOperation = 'multiply'; ctx.drawImage(state.espn.awayOverlay, 0, 0); ctx.restore(); }
    }
    if (homePossColor && fade[1] > 0.001) {
      ctx.save(); ctx.globalAlpha = fade[1]; ctx.drawImage(homePossColor, 0, 0); ctx.restore();
      if (state.espn.homeOverlay) { ctx.save(); ctx.globalAlpha = fade[1]; ctx.globalCompositeOperation = 'multiply'; ctx.drawImage(state.espn.homeOverlay, 0, 0); ctx.restore(); }
    }

    const tinted = tintESPNColors(state.current.away.color, state.current.home.color);
    if (tinted) ctx.drawImage(tinted, 0, 0);
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(state.espn.overlayMultiply, 0, 0);
    ctx.restore();

    drawLogo(state.logos[0], ESPN_LAYOUT.awayLogo, 29, 68);
    drawLogo(state.logos[1], ESPN_LAYOUT.homeLogo, 29, 68);

    const awayTitle = state.ranks[0] != null ? `#${state.ranks[0]} ${state.current.away.name}` : state.current.away.name;
    const homeTitle = state.ranks[1] != null ? `#${state.ranks[1]} ${state.current.home.name}` : state.current.home.name;
    drawText(awayTitle, ESPN_LAYOUT.awayTitle, 16, '#FFFFFF', 'RBCPixelPurl', 19,
      { fitWidth:!!state.current.onlineNames, maxHeight: 15, minSize: 10, align: 'left', xOffset: -72 });
    drawText(homeTitle, ESPN_LAYOUT.homeTitle, 16, '#FFFFFF', 'RBCPixelPurl', 19,
      { fitWidth:!!state.current.onlineNames, maxHeight: 15, minSize: 10, align: 'right', xOffset: 73 });
    drawESPNRecord(state.current.records[0], ESPN_LAYOUT.awayRecord, 'center');
    drawESPNRecord(state.current.records[1], ESPN_LAYOUT.homeRecord, 'center');
    drawESPNScore(ESPN_LAYOUT.awayScore, state.current.awayScore, state.scoreRolls[0]);
    drawESPNScore(ESPN_LAYOUT.homeScore, state.current.homeScore, state.scoreRolls[1]);

    if (state.current.down) {
      drawText(state.current.down, ESPN_LAYOUT.centerTop, 16, '#FFFFFF', 'RBCPixelPurl', 18,
        { maxHeight: 15, minSize: 11 });
    } else if (state.espn.logo) {
      ctx.drawImage(state.espn.logo, 0, 0);
    }
    drawText(state.current.clock, ESPN_LAYOUT.centerMid, 41, '#FFFFFF', 'RBCPixelPurl', 21,
      { maxHeight: 18, minSize: 12 });
    drawText(state.current.quarterText, ESPN_LAYOUT.centerBottom, 59, '#F4D91B', 'RBCPixelPurl', 20,
      { maxHeight: 16, minSize: 11 });
    drawVisibleTimeouts(drawESPNTimeouts);

    if (state.current.downPossession === 0) ctx.drawImage(state.espn.awayArrow, 0, 0);
    else ctx.drawImage(state.espn.homeArrow, 0, 0);
  }



  // The team's alternate color keeps dark logos visible on the charcoal bar.
  function nflESPNAccent(team) {
    const primary=rgb(team.color);
    const secondary=rgb(team.secondary);
    return secondary && Math.max(...primary)<80 && Math.min(...secondary)<225
      ? secondary : primary;
  }

  function nflESPNPlate(ctx) {
    ctx.beginPath();
    ctx.moveTo(391,9);
    ctx.quadraticCurveTo(411,10,411,26);
    ctx.lineTo(411,34);
    ctx.quadraticCurveTo(411,48,426,48);
    ctx.lineTo(652,48);
    ctx.quadraticCurveTo(667,48,667,34);
    ctx.lineTo(667,26);
    ctx.quadraticCurveTo(667,10,687,9);
    // Leave the top open so the trim follows the notch without a crossbar.
  }

  function nflESPNPanel(color) {
    const canvas=makeCanvas(300,44), c=canvas.getContext('2d');
    const tone=Math.min(1.16,125/Math.max(1,.299*color[0]+.587*color[1]+.114*color[2]));
    c.translate(-389,-7);
    nflESPNPlate(c);
    const fill=c.createLinearGradient(409,0,669,0);
    for(const [stop,factor] of [[0,1.23],[.12,1],[.5,.63],[.88,1],[1,1.23]])
      fill.addColorStop(stop,hex(color.map(v=>v*tone*factor)));
    c.fillStyle=fill;
    c.fill();
    nflDither(canvas,1);
    return canvas;
  }

  // Bake the lighting into a fixed pixel grid. Only the small center mask
  // changes during a fade, so neither scores nor the logos need a blur pass.
  function nflESPNBacking(game) {
    const layout=state.nflespn;
    const colors=[nflESPNAccent(game.away),nflESPNAccent(game.home)];
    const key=colors.join('/');
    if (layout.surface?.key===key) return layout.surface;
    const canvas=makeCanvas(NFL_W,NFL_H), c=canvas.getContext('2d');
    const shade=c.createLinearGradient(0,0,0,NFL_H);
    shade.addColorStop(0,'#08090b');
    shade.addColorStop(.22,'#1a1b1c');
    shade.addColorStop(1,'#242527');
    c.fillStyle=shade;
    c.fillRect(0,0,NFL_W,NFL_H);
    for(const [side,color] of colors.entries()) {
      c.save();
      if(side){c.translate(NFL_W,0);c.scale(-1,1);}
      const wing=c.createLinearGradient(0,0,245,0);
      wing.addColorStop(0,hex(color.map(v=>v*1.16+5)));
      wing.addColorStop(.48,hex(color.map(v=>v*.84)));
      wing.addColorStop(1,hex(color)+'00');
      c.fillStyle=wing;
      c.fillRect(0,0,245,NFL_H);
      const bevel=c.createRadialGradient(0,NFL_H+12,0,0,NFL_H+12,130);
      bevel.addColorStop(0,'#05060974');
      bevel.addColorStop(1,'#05060900');
      c.fillStyle=bevel;
      c.fillRect(0,0,130,NFL_H);
      const rim=c.createLinearGradient(0,0,0,28);
      rim.addColorStop(0,hex(color.map(v=>v*1.55+28)));
      rim.addColorStop(.25,hex(color)+'70');
      rim.addColorStop(1,hex(color)+'00');
      c.fillStyle=rim;
      c.fillRect(0,0,408,28);
      const [left,right]=NFL_LAYOUT.awayScore;
      const x=(left+right)/2;
      const glow=c.createRadialGradient(x,52,8,x,52,69);
      glow.addColorStop(0,'#ffffff46');
      glow.addColorStop(.55,'#ffffff18');
      glow.addColorStop(1,'#ffffff00');
      c.fillStyle=glow;
      c.fillRect(x-70,0,140,NFL_H);
      for(let j=-1;j<=1;j++){
        const middle=x+j*30;
        const light=c.createRadialGradient(middle,97,1,middle,97,17);
        light.addColorStop(0,'#ffffff4d');
        light.addColorStop(1,'#ffffff00');
        c.fillStyle=light;
        c.fillRect(middle-17,80,34,34);
      }
      c.restore();
    }
    // A fine team-tinted lip above a dark lower edge. The inner trim
    // stays on the backing so it never changes brightness with the fade.
    const lip=c.createLinearGradient(0,0,NFL_W,0);
    const highlight=rgb=>hex(rgb.map(v=>v*1.25+48));
    for(const [stop,ink] of [[0,highlight(colors[0])],[.29,hex(colors[0])],[.42,'#808184'],
      [.58,'#808184'],[.71,hex(colors[1])],[1,highlight(colors[1])]])
      lip.addColorStop(stop,ink);
    c.fillStyle=lip;
    c.fillRect(0,0,NFL_W,3);
    c.fillRect(0,3,3,NFL_H-3);
    c.fillRect(NFL_W-3,3,3,NFL_H-3);
    c.fillStyle='#07080a';
    c.fillRect(0,NFL_H-5,NFL_W,5);
    c.fillStyle='#ffffff66';
    c.fillRect(0,NFL_H-2,NFL_W,2);
    const inset=c.createLinearGradient(0,0,NFL_W,0);
    for(const [stop,ink] of [[0,'#10111300'],[.2,'#10111366'],[.37,'#101113'],
      [.63,'#101113'],[.8,'#10111366'],[1,'#10111300']]) inset.addColorStop(stop,ink);
    c.fillStyle=inset;
    c.fillRect(3,3,NFL_W-6,6);
    nflESPNPlate(c);
    c.lineWidth=8;
    c.strokeStyle='#0b0c0e';
    c.stroke();
    c.lineWidth=5;
    c.strokeStyle='#585a5d';
    c.stroke();
    // Clock capsule and its recessed bezel.
    for(const [r,ink] of [[28,'#505154'],[26,'#09090b'],[21,'#f7f7f6']]){
      c.beginPath();
      c.arc(441,80,r,Math.PI/2,Math.PI*1.5);
      c.arc(637,80,r,-Math.PI/2,Math.PI/2);
      c.closePath();
      c.fillStyle=ink;
      c.fill();
    }
    nflDither(canvas,1);
    const marker=makeCanvas(104,26), m=marker.getContext('2d');
    m.fillStyle='#18191b';
    m.fillRect(0,0,104,26);
    m.translate(52,0);
    m.scale(2.6,1);
    const halo=m.createRadialGradient(0,3,1,0,3,20);
    halo.addColorStop(0,'#ffffff');
    halo.addColorStop(.4,'#9c9c9c');
    halo.addColorStop(1,'#18191b');
    m.fillStyle=halo;
    m.fillRect(-20,0,40,26);
    nflDither(marker,1);
    return layout.surface={key,canvas,marker,panels:colors.map(nflESPNPanel),
      neutral:nflESPNPanel([18,19,21]),mask:makeCanvas(300,44)};
  }

  // Keep the last down on screen while its color drains. A reversal can
  // resume from the current position, and a new offense enters via gray.
  function nflESPNTransition(game,now) {
    const desired=game.down?game.downPossession:null;
    const t=state.possessionStrip ??= {style:'nflespn',side:null,open:0,at:now,active:false};
    const elapsed=Math.max(0,now-t.at);
    t.at=now;
    if(t.active) t.open=Math.min(1,Math.max(0,t.open+elapsed*t.rate));
    if(t.open===0) t.side=desired;
    const show=desired!==null && t.side===desired;
    if(show) t.text=game.down;
    t.rate=show?1/360:-1/320;
    t.active=show?t.open<1:t.open>0;
    return t;
  }

  function drawNFLESPNPanel(surface,game,now) {
    const {ctx}=state, t=nflESPNTransition(game,now);
    const p=t.open*t.open*(3-2*t.open);
    ctx.drawImage(surface.neutral,389,7);
    if(p>0){
      const panel=surface.panels[t.side];
      if(p===1) ctx.drawImage(panel,389,7);
      else {
        // Opaque below the soft edge, clear above. Moving the edge down
        // reveals gray from the top. Moving it up restores color from below.
        const c=surface.mask.getContext('2d');
        const top=44-74*p;
        const fade=c.createLinearGradient(0,top,0,top+30);
        fade.addColorStop(0,'#0000');
        fade.addColorStop(1,'#000');
        c.clearRect(0,0,300,44);
        c.drawImage(panel,0,0);
        c.save();
        c.globalCompositeOperation='destination-in';
        c.fillStyle=fade;
        c.fillRect(0,0,300,44);
        c.restore();
        ctx.drawImage(surface.mask,389,7);
      }
    }
    ctx.save();
    if(p<.55){
      ctx.globalAlpha=1-p/.55;
      if(state.nflespn.logo) drawLogo(state.nflespn.logo,[487,591],17,40,0,0);
      else nflLabel('ESPN',539,28,120,36);
    }
    if(p>.45){
      ctx.globalAlpha=Math.min(1,(p-.45)/.55);
      nflLabel(t.text,539,28,226,43,1.1);
    }
    ctx.restore();
  }

  function drawNFLESPN(now=performance.now()) {
    const {current:game,ctx}=state;
    const surface=nflESPNBacking(game);
    advanceScoreRolls(now);
    const scale=NFL_SCALE*NFL_HD_SCALE;
    ctx.setTransform(scale,0,0,scale,0,0);
    ctx.imageSmoothingEnabled=false;
    ctx.clearRect(0,0,NFL_W,NFL_H);
    ctx.drawImage(surface.canvas,0,0);
    ctx.save();
    ctx.beginPath();
    ctx.rect(4,7,NFL_W-8,NFL_H-12);
    ctx.clip();
    for(const [i,bounds] of [NFL_LAYOUT.awayLogo,NFL_LAYOUT.homeLogo].entries()){
      const team=i?game.home:game.away;
      if(state.logos[i]) drawLogo(nflCrest(state.logos[i]),bounds,-9,133,0,0);
      else nflLabel(team.code||team.name,(bounds[0]+bounds[1])/2,57,192,36);
    }
    ctx.restore();
    const settings={centerY:53,color:'#fff',fontSize:130,maxHeight:68,
      windowHeight:64,clipTop:21,centerInk:true};
    for(const [i,bounds] of [NFL_LAYOUT.awayScore,NFL_LAYOUT.homeScore].entries()){
      const x=(bounds[0]+bounds[1])/2;
      if(i===game.downPossession){
        ctx.save();
        ctx.globalCompositeOperation='lighten';
        ctx.drawImage(surface.marker,x-52,3);
        ctx.restore();
        ctx.fillStyle='#fff';
        for(let j=0;j<5;j++) ctx.fillRect(x-21+j*4,4+j*2,42-j*8,2);
      }
      drawScore(bounds,i?game.homeScore:game.awayScore,state.scoreRolls[i],now,settings);
      for(let j=0;j<3;j++){
        ctx.fillStyle=j<game.nflTimeouts[i]?'#fff':'#ffffff38';
        for(let y=0;y<4;y++) ctx.fillRect(x-39+j*30-y,94+y*2,21,2);
      }
    }
    drawNFLESPNPanel(surface,game,now);
    // The native game supplies a game clock only. Use the full capsule.
    if(game.clock){
      nflLabel(game.quarterText.toUpperCase(),470,80,67,33,1,'#171719');
      nflLabel(game.clock,575,80,132,50,1.05,'#131315');
    } else nflLabel(game.quarterText,539,80,200,40,1,'#171719');
  }

  function visibleBounds(scratch) {
    const c=scratch.getContext('2d');
    const pixels = c.getImageData(0, 0, scratch.width, scratch.height).data;
    let minX = scratch.width, minY = scratch.height, maxX = -1, maxY = -1;
    for (let y = 0; y < scratch.height; y++) {
      for (let x = 0; x < scratch.width; x++) {
        if (pixels[(y * scratch.width + x) * 4 + 3] === 0) continue;
        minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      }
    }
    if (maxX < 0) return null;
    return {minX,minY,maxX,maxY};
  }

  // Fit the visible crest, not the square padding around wide logos like BUF.
  const nflCrests=new WeakMap();
  function nflCrest(img) {
    if (!nflCrests.has(img)) {
      const bounds=visibleBounds(imageToCanvas(img));
      if (!bounds) return img;
      const {minX,minY,maxX,maxY}=bounds;
      const w=maxX-minX+1,h=maxY-minY+1;
      const crest=makeCanvas(w,h);
      crest.getContext('2d').drawImage(img,minX,minY,w,h,0,0,w,h);
      nflCrests.set(img,crest);
    }
    return nflCrests.get(img);
  }

  // USA and the NFL strips follow college NBC's possession timing. Update a new down
  // in place, keeping the old team's text only while its strip retracts.
  function possessionStrip(now) {
    const curr=state.current;
    const t=state.possessionStrip ??= {style:curr.scorebug,phase:'hidden',side:null};
    const desired=curr.down ? curr.downPossession : null;
    updatePossessionTicker(t,now,desired);
    if (t.side===desired) t.text=curr.down;
    if (t.side===null || t.offset>=NBC_TICKER_H) return;
    return {side:t.side,text:t.text,open:1-t.offset/NBC_TICKER_H};
  }

  function drawNFLFOXTicker(now) {
    const {ctx,current:curr}=state;
    const t=possessionStrip(now);
    if (!t) return;
    const x=t.side===0?54:342, w=180, h=28;
    const y=3+Math.round(h*(1-t.open));
    const color=t.side===0?curr.away.color:curr.home.color;
    const [r,g,b]=rgb(color);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x,3,w,h);
    ctx.clip();
    ctx.fillStyle=color;
    ctx.fillRect(x,y,w,h);
    const ink=0.299*r+0.587*g+0.114*b>150?'#101010':'#FFFFFF';
    drawText(t.text,[x,x+w],y+h/2+1,ink,'RBCPixelPurl',31,{maxHeight:23,pad:12,fitWidth:true});
    ctx.restore();
  }

  // Share the wing outline with the logo mask. Mirror only the path,
  // keeping the home logo and lettering in their original orientation.
  function nflNBCWing(ctx,side) {
    const x=value=>side?NFL_NBC_W-value:value;
    ctx.beginPath();
    ctx.moveTo(x(1),80);
    ctx.bezierCurveTo(x(11),45,x(40),25,x(82),25);
    ctx.lineTo(NFL_NBC_W/2,25);
    ctx.lineTo(NFL_NBC_W/2,80);
    ctx.closePath();
  }

  // Quantize lightness with a 4x4 Bayer matrix once per cached surface.
  // Use the same adjustment on all channels to avoid colored speckles.
  function nflDither(canvas,scale) {
    const ctx=canvas.getContext('2d'), {width,height}=canvas;
    const pixels=ctx.getImageData(0,0,width,height), data=pixels.data;
    const bayer=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
    const step=18;
    for (let y=0;y<height;y++) {
      const row=(Math.floor(y/scale)%4)*4;
      for (let x=0,i=y*width*4;x<width;x++,i+=4) {
        if (data[i+3]!==255) continue;
        const light=(data[i]*3+data[i+1]*6+data[i+2])/10;
        const threshold=(bayer[row+Math.floor(x/scale)%4]+.5)/16;
        const delta=Math.floor(light/step+threshold)*step-light;
        data[i]+=delta;
        data[i+1]+=delta;
        data[i+2]+=delta;
      }
    }
    ctx.save();
    ctx.setTransform(1,0,0,1,0,0);
    ctx.putImageData(pixels,0,0);
    ctx.restore();
  }

  function nflNBCTray(color) {
    const canvas=makeCanvas(395,23),ctx=canvas.getContext('2d');
    const fill=ctx.createLinearGradient(0,0,0,23);
    fill.addColorStop(0,'#040b1ecc');
    fill.addColorStop(.76,'#05192e66');
    fill.addColorStop(1,'#8adfff33');
    ctx.fillStyle=color;
    ctx.fillRect(0,0,395,23);
    ctx.fillStyle=fill;
    ctx.fillRect(0,0,395,23);
    nflDither(canvas,1);
    return canvas;
  }

  // The tray and fixed panels use the same logical pixel grid at every size.
  let nflNBCGlass;
  function nflNBCBacking(away,home) {
    const key=away+'/'+home;
    if (nflNBCGlass?.key===key) return nflNBCGlass;
    const canvas=makeCanvas(NFL_NBC_W*NFL_HD_SCALE,NFL_NBC_H*NFL_HD_SCALE);
    const ctx=canvas.getContext('2d');
    ctx.scale(NFL_HD_SCALE,NFL_HD_SCALE);
    const center=NFL_NBC_W/2;
    function gradient(coords,stops) {
      const fill=ctx.createLinearGradient(...coords);
      for (const [offset,color] of stops) fill.addColorStop(offset,color);
      return fill;
    }
    for (const [side,color] of [away,home].entries()) {
      ctx.save();
      nflNBCWing(ctx,side);
      ctx.save();
      ctx.clip();
      if (side) {ctx.translate(NFL_NBC_W,0);ctx.scale(-1,1);}
      ctx.fillStyle=color;
      ctx.fillRect(0,25,center,55);
      // Darken toward the dial and leave a pool of light behind the crest.
      ctx.fillStyle=gradient([0,0,359,0],[[0,'#06142b40'],[.2,'#adeaff12'],
        [.56,'#10162718'],[.83,'#0d162a55'],[1,'#09101cce']]);
      ctx.fillRect(0,25,center,55);
      ctx.fillStyle=gradient([0,25,0,80],[[0,'#e5faff70'],[.07,'#cbefff44'],
        [.38,'#bed9ff1d'],[.46,'#c3dfff15'],[.49,'#00091c13'],
        [.85,'#01223528'],[.97,'#a1eaff0f'],[1,'#c5e6ff55']]);
      ctx.fillRect(0,25,center,55);
      ctx.fillStyle='#020d2638';
      ctx.fillRect(218,25,2,55);
      ctx.fillStyle='#edffff42';
      ctx.fillRect(217,25,1,55);
      ctx.globalAlpha=.24;
      ctx.fillRect(212,25,1,55);
      ctx.restore();
      ctx.strokeStyle='#d4ecff99';
      ctx.lineWidth=1.4;
      ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.ellipse(center,54,56,52,0,0,2*Math.PI);
    ctx.save();
    ctx.shadowColor='#02071955';
    ctx.shadowBlur=2*NFL_HD_SCALE;
    ctx.shadowOffsetY=NFL_HD_SCALE;
    ctx.fillStyle=gradient([0,2,0,106],[[0,'#373c4a'],[.41,'#1b202c'],[.6,'#161b26'],[1,'#272935']]);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle='#c3cdddcc';
    ctx.lineWidth=1.7;
    ctx.stroke();
    nflDither(canvas,NFL_HD_SCALE);
    // Six white feathers above the game clock.
    ctx.fillStyle='#f1f2fa';
    for (const sign of [-1,1]) {
      ctx.save();
      ctx.translate(center,32);
      ctx.scale(sign,1);
      for (const [x,y,a,b] of [[5,-17,1,2],[14,-13,3,5],[20,-5,7,10]]) {
        ctx.beginPath();
        ctx.moveTo(a,0);
        ctx.lineTo(x-4,y-1);
        ctx.arc(x,y,4.4,Math.PI+.25,Math.PI*2.5);
        ctx.lineTo(b,0);
        ctx.fill();
      }
      ctx.restore();
    }
    nflNBCGlass={key,canvas,trays:[nflNBCTray(away),nflNBCTray(home)]};
    return nflNBCGlass;
  }

  // Build the point from two-pixel steps so both directions have crisp edges.
  function nflPixelArrow(ctx,tip,y,dir,steps) {
    ctx.beginPath();
    for (let i=0;i<steps;i++) {
      const x=tip-dir*2*i-(dir>0?2:0);
      ctx.rect(x,y-1-2*i,2,2+4*i);
    }
    ctx.fill();
  }

  function drawNFLNBCStrip(now,trays) {
    const t=possessionStrip(now);
    if (!t || !t.open) return;
    const {ctx}=state;
    const x=t.side?396:1, y=57+Math.round(23*t.open), w=395;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x,80,w,23);
    ctx.clip();
    ctx.drawImage(trays[t.side],x,y);
    ctx.fillStyle='#dcf7ff88';
    ctx.fillRect(x,y+21,w,1);
    const middle=t.side?616:176;
    ctx.fillStyle='#c7e6ff66';
    for (const dir of [-1,1]) {
      for (const gap of [116,129]) nflPixelArrow(ctx,middle+dir*gap,y+11,dir,3);
    }
    nflLabel(t.text,middle,y+11,208,28,1.35);
    ctx.restore();
  }

  // Widen the pixel type without increasing its height or squeezing out
  // the records. Measure the visible ink (PixelPurl often has zero descent).
  function nflLabel(text,x,y,width,size,stretch=1,ink='#f7fbff') {
    if (!text) return;
    const {ctx}=state;
    ctx.save();
    ctx.font=font(size,'RBCPixelPurl');
    ctx.textBaseline='alphabetic';
    ctx.textAlign='center';
    ctx.fillStyle=ink;
    const m=ctx.measureText(text);
    ctx.translate(x,y);
    ctx.scale(Math.min(stretch,width/Math.max(1,m.width)),1);
    ctx.fillText(text,(m.actualBoundingBoxLeft-m.actualBoundingBoxRight)/2,
      Math.round((m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2));
    ctx.restore();
    return Math.min(width,m.width*stretch);
  }

  function drawNFLNBC(now) {
    const {ctx,current:g}=state;
    advanceScoreRolls(now);
    ctx.setTransform(NFL_HD_SCALE,0,0,NFL_HD_SCALE,0,0);
    ctx.clearRect(0,0,NFL_NBC_W,NFL_NBC_H);
    const glass=nflNBCBacking(g.away.color,g.home.color);
    drawNFLNBCStrip(now,glass.trays);
    ctx.drawImage(glass.canvas,0,0,NFL_NBC_W,NFL_NBC_H);
    ctx.save();
    ctx.shadowColor='#00091966';
    ctx.shadowBlur=0;
    ctx.shadowOffsetY=1; // one backing pixel, half a display pixel
    for (let side=0;side<2;side++) {
      const team=side?g.home:g.away, logo=state.logos[side];
      const nameX=side?624:168, scoreX=side?514:276;
      if (logo) {
        ctx.save();
        ctx.shadowColor='transparent';
        nflNBCWing(ctx,side);
        ctx.clip();
        drawLogo(nflCrest(logo),side?[675,762]:[20,112],34,76,0,0);
        ctx.restore();
      }
      const record=g.records[side];
      nflLabel(team.code,nameX,record?43:52,90,42,1.5);
      nflLabel(record,nameX,65,88,26,1.42);
      drawScore([scoreX-46,scoreX+46],side?g.homeScore:g.awayScore,state.scoreRolls[side],now,
        {centerY:49,color:'#f7fbff',fontSize:96,maxHeight:46,clipTop:26,windowHeight:47,centerInk:true});
      for (let i=0;i<3;i++) {
        ctx.fillStyle=i<g.nflTimeouts[side]?'#f9ffff':'#9ba8c347';
        ctx.fillRect(scoreX-41+i*29,73,24,3);
      }
    }
    const dir=g.downPossession?1:-1;
    ctx.fillStyle='white';
    nflPixelArrow(ctx,396+dir*74,53,dir,4);
    nflLabel(g.clock,396,52,100,41,1.45);
    nflLabel(g.quarterText.toUpperCase(),396,80,76,26,1.18);
    ctx.restore();
  }

  // Prime Thursday Night Football. Mirror the panels, never the crests.
  function tnfOutline(ctx) {
    ctx.beginPath();
    ctx.moveTo(1,4);
    ctx.quadraticCurveTo(480,-2,959,4);
    ctx.quadraticCurveTo(938,61,886,94);
    ctx.quadraticCurveTo(480,102,66,94);
    ctx.quadraticCurveTo(19,61,1,4);
    ctx.closePath();
  }

  function tnfWing(ctx,side) {
    const x=v=>side?TNF_W-v:v;
    ctx.beginPath();
    ctx.moveTo(x(0),0);
    ctx.lineTo(x(166),0);
    ctx.quadraticCurveTo(x(176),48,x(202),100);
    ctx.lineTo(x(0),100);
    ctx.closePath();
  }

  let tnfCache;
  function tnfBacking(away,home) {
    const key=[away.jersey,away.color,home.color,home.jersey].join('/');
    if (tnfCache?.key===key) return tnfCache.canvas;
    const canvas=makeCanvas(TNF_W*NFL_HD_SCALE,TNF_H*NFL_HD_SCALE);
    const ctx=canvas.getContext('2d');
    ctx.scale(NFL_HD_SCALE,NFL_HD_SCALE);
    function gradient(coords,stops) {
      const ramp=ctx.createLinearGradient(...coords);
      for (const [at,color] of stops) ramp.addColorStop(at,color);
      return ramp;
    }
    ctx.save();
    tnfOutline(ctx);
    ctx.clip();
    // The lower clock rail and the TNF block are one dark panel.
    ctx.fillStyle=gradient([0,0,0,98],[[0,'#151421'],[.2,'#353543'],[.48,'#12121e'],
      [.56,'#080916'],[.65,'#242534'],[.91,'#11121d'],[1,'#050613']]);
    ctx.fillRect(0,0,TNF_W,TNF_H);
    for (const [side,team] of [away,home].entries()) {
      ctx.save();
      if (side) {ctx.translate(TNF_W,0);ctx.scale(-1,1);}
      ctx.beginPath();
      ctx.moveTo(0,0);
      ctx.lineTo(306,0);
      ctx.quadraticCurveTo(317,50,343,100);
      ctx.lineTo(0,100);
      ctx.closePath();
      ctx.clip();
      // Primary color remains visible behind the score even in alternate kits.
      ctx.fillStyle=team.color;
      ctx.fillRect(0,0,344,100);
      ctx.fillStyle=gradient([180,52,334,19],[[0,'#03041694'],[.23,'#02072628'],
        [.55,'#ffffff08'],[.82,'#01041d64'],[1,'#02041acf']]);
      ctx.fillRect(0,0,344,100);
      tnfWing(ctx,0);
      ctx.clip();
      ctx.fillStyle=team.jersey;
      ctx.fillRect(0,0,204,100);
      ctx.fillStyle=gradient([151,53,192,38],[[0,'#080c2000'],[.7,'#080c2030'],[1,'#080c2077']]);
      ctx.fillRect(0,0,204,100);
      ctx.restore();
    }
    // A narrow top reflection, slight step at mid-height and shaded base.
    ctx.fillStyle=gradient([0,1,0,98],[[0,'#ffffff74'],[.07,'#f4fbff28'],[.22,'#bccbff0a'],
      [.47,'#dbe6ff09'],[.5,'#10133114'],[.86,'#04072508'],[.95,'#06091e39'],[1,'#03051dee']]);
    ctx.fillRect(0,0,TNF_W,TNF_H);
    ctx.beginPath();
    ctx.moveTo(394,0);
    ctx.lineTo(647,0);
    ctx.quadraticCurveTo(642,25,630,56);
    ctx.lineTo(414,56);
    ctx.quadraticCurveTo(401,26,394,0);
    ctx.closePath();
    ctx.fillStyle=gradient([0,0,0,56],[[0,'#85889b'],[.33,'#fcfcff'],[.68,'#eff2fc'],[1,'#ced3e2']]);
    ctx.fill();
    ctx.restore();
    tnfOutline(ctx);
    ctx.lineWidth=1.5;
    ctx.strokeStyle='#bfc4d0';
    ctx.stroke();
    nflDither(canvas,NFL_HD_SCALE);
    tnfCache={key,canvas};
    return canvas;
  }

  // A single-color mark (such as the Jets on white) can disappear on its panel.
  // Add a hard one-pixel keyline only when the background matches most of the ink.
  const nflContrastCrests=new WeakMap();
  function nflContrastCrest(logo,background) {
    const cached=nflContrastCrests.get(logo);
    if (cached?.background===background) return cached.image;
    const crest=nflCrest(logo), {width,height}=crest;
    const pixels=crest.getContext('2d').getImageData(0,0,width,height).data;
    const [r,g,b]=rgb(background);
    let ink=0,matching=0,image=crest;
    for (let i=0;i<pixels.length;i+=4) {
      if (!pixels[i+3]) continue;
      ink++;
      if (Math.abs(pixels[i]-r)+Math.abs(pixels[i+1]-g)+Math.abs(pixels[i+2]-b)<60) matching++;
    }
    if (matching>ink*.8) {
      image=makeCanvas(width+2,height+2);
      const ctx=image.getContext('2d');
      for (const [x,y] of [[0,1],[2,1],[1,0],[1,2]]) ctx.drawImage(crest,x,y);
      ctx.globalCompositeOperation='source-in';
      ctx.fillStyle=r*.3+g*.6+b*.1>150?'#0b1732':'#ffffff';
      ctx.fillRect(0,0,width+2,height+2);
      ctx.globalCompositeOperation='source-over';
      ctx.drawImage(crest,1,1);
    }
    nflContrastCrests.set(logo,{background,image});
    return image;
  }

  function drawTNFEnd(team,side,record) {
    const {ctx}=state,logo=state.logos[side];
    ctx.save();
    tnfOutline(ctx);
    ctx.clip();
    tnfWing(ctx,side);
    ctx.clip();
    if (logo) {
      // Overscan wide marks into the slanted seam and curved outer edge.
      const x=side?TNF_W-114:104;
      drawLogo(nflContrastCrest(logo,team.jersey),[x-89,x+89],-2,102,0,0);
    } else {
      const [r,g,b]=rgb(team.jersey);
      nflLabel(team.code,side?848:112,45,102,56,1.3,
        r*.3+g*.6+b*.1>150?'#101e41':'#ffffff');
    }
    ctx.restore();
    if (!record) return;
    // The record tab is tucked into the base of the outer panel.
    ctx.save();
    tnfOutline(ctx);
    ctx.clip();
    tnfWing(ctx,side);
    ctx.clip();
    if (side) {ctx.translate(TNF_W,0);ctx.scale(-1,1);}
    ctx.beginPath();
    ctx.moveTo(145,68);
    ctx.lineTo(205,68);
    ctx.lineTo(205,92);
    ctx.lineTo(136,92);
    ctx.closePath();
    ctx.fillStyle='#e0e4ef';
    ctx.fill();
    ctx.restore();
    nflLabel(record,side?792:168,80,47,28,1.2,'#112343');
  }

  function drawPrimeTNF(now) {
    const {ctx,current:g}=state;
    advanceScoreRolls(now);
    ctx.setTransform(NFL_HD_SCALE,0,0,NFL_HD_SCALE,0,0);
    ctx.clearRect(0,0,TNF_W,TNF_H);
    ctx.drawImage(tnfBacking(g.away,g.home),0,0,TNF_W,TNF_H);
    ctx.save();
    for (const [side,team] of [g.away,g.home].entries()) {
      drawTNFEnd(team,side,g.records[side]);
      const x=side?711:249;
      ctx.save();
      ctx.shadowColor='#00051366';
      ctx.shadowOffsetY=1;
      // Keep the score height constant when wide digits or a third digit roll in.
      const points=side?g.homeScore:g.awayScore, squeeze=points>=100 ? .52 : .76;
      ctx.translate(x,0);
      ctx.scale(squeeze,1);
      const half=54/squeeze;
      drawScore([-half,half],points,state.scoreRolls[side],now,
        {centerY:48,color:'#f9fbff',fontSize:148,maxHeight:61,clipTop:11,windowHeight:75,centerInk:true});
      ctx.restore();
      if (side===g.downPossession) {
        ctx.fillStyle='#fcfeff';
        ctx.fillRect(x-33,5,66,4);
      }
      // Three diagonal timeout marks follow the inside edge of each score.
      ctx.save();
      if (side) {ctx.translate(TNF_W,0);ctx.scale(-1,1);}
      for (let i=0;i<3;i++) {
        const x0=[304,313,324][i],y=5+i*29,dx=8+i*2;
        ctx.fillStyle=i<g.nflTimeouts[side]?'#f9fbff':'#ffffff40';
        ctx.beginPath();
        ctx.moveTo(x0,y);
        ctx.lineTo(x0+5,y);
        ctx.lineTo(x0+5+dx,y+24);
        ctx.lineTo(x0+dx,y+24);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.save();
    ctx.translate(363,31);
    ctx.transform(1,0,-.16,1,0,0);
    nflLabel('TNF',0,0,67,44,1.25);
    ctx.restore();
    const offense=g.downPossession?g.home:g.away;
    nflLabel(g.down || offense.code,522,30,207,51,1.06,'#11264c');
    nflLabel(g.quarterText,380,75,61,38,1.08);
    nflLabel(g.clock,480,75,127,51,1.12);
    // The engine has no play clock. Identify the offense in that space.
    if (g.down) nflLabel(offense.code,576,75,60,34,1.08,'#c8cfe0');
    ctx.restore();
  }

  // Netflix NFL. The two lower edges slope toward the inset clock.
  // Reuse the same outline to crop each oversized crest to its rounded end.
  function netflixWing(ctx,side) {
    const x=v=>side?NETFLIX_W-v:v;
    ctx.beginPath();
    ctx.moveTo(x(216),1);
    ctx.lineTo(x(9),1);
    ctx.quadraticCurveTo(x(1),1,x(1),9);
    ctx.lineTo(x(1),62);
    ctx.quadraticCurveTo(x(1),71,x(10),70);
    ctx.lineTo(x(216),58);
    ctx.closePath();
  }

  let netflixCache;
  function netflixBacking(away,home) {
    const key=away+'/'+home;
    if (netflixCache?.key===key) return netflixCache.canvas;
    const canvas=makeCanvas(NETFLIX_W*NFL_HD_SCALE,NETFLIX_H*NFL_HD_SCALE);
    const ctx=canvas.getContext('2d');
    ctx.scale(NFL_HD_SCALE,NFL_HD_SCALE);
    const gloss=ctx.createLinearGradient(0,1,0,69);
    for (const [at,tint] of [[0,'#ffffff45'],[.17,'#f2f5ff29'],[.35,'#03091848'],
      [.43,'#02040f92'],[.59,'#03051a65'],[.84,'#090d2315'],[1,'#08132b43']]) {
      gloss.addColorStop(at,tint);
    }
    for (const [side,color] of [away,home].entries()) {
      netflixWing(ctx,side);
      ctx.fillStyle=color;
      ctx.fill();
      ctx.fillStyle=gloss;
      ctx.fill();
      ctx.strokeStyle='#dae1ec9c';
      ctx.lineWidth=1.25;
      ctx.stroke();
    }
    const center=ctx.createLinearGradient(0,1,0,68);
    center.addColorStop(0,'#0e161f');
    center.addColorStop(.55,'#1a2231');
    center.addColorStop(1,'#2b3247');
    ctx.beginPath();
    ctx.moveTo(216,1);
    ctx.lineTo(384,1);
    ctx.lineTo(384,68);
    ctx.quadraticCurveTo(300,59,216,68);
    ctx.closePath();
    ctx.fillStyle=center;
    ctx.fill();
    ctx.fillStyle='#97a2b2';
    ctx.fillRect(216,.5,168,1);
    nflDither(canvas,NFL_HD_SCALE);
    netflixCache={key,canvas};
    return canvas;
  }

  function drawNetflixNFL(now) {
    const {ctx,current:g}=state;
    advanceScoreRolls(now);
    ctx.setTransform(NFL_HD_SCALE,0,0,NFL_HD_SCALE,0,0);
    ctx.clearRect(0,0,NETFLIX_W,NETFLIX_H);
    ctx.drawImage(netflixBacking(g.away.color,g.home.color),0,0,NETFLIX_W,NETFLIX_H);
    for (const [side,team] of [g.away,g.home].entries()) {
      const logo=state.logos[side];
      const crestX=side?545:55,scoreX=side?441:159;
      ctx.save();
      netflixWing(ctx,side);
      ctx.clip();
      ctx.beginPath();
      ctx.rect(side?492:1,1,107,69);
      ctx.clip();
      if (logo) drawLogo(nflContrastCrest(logo,team.color),[crestX-60,crestX+60],-5,75,0,0);
      else nflLabel(team.code,crestX,34,92,42,1.2);
      ctx.restore();

      const points=side?g.homeScore:g.awayScore;
      ctx.save();
      ctx.translate(scoreX,0);
      ctx.scale(points>=100 ? .55 : .78,1);
      ctx.shadowColor='#02051555';
      ctx.shadowOffsetY=1;
      drawScore([-65,65],points,state.scoreRolls[side],now,
        {centerY:29,color:'#ffffff',fontSize:84,maxHeight:35,clipTop:6,windowHeight:44,centerInk:true});
      ctx.restore();

      // Follow the lower rim and spend timeouts from the inside out.
      ctx.save();
      if (side) {ctx.translate(NETFLIX_W,0);ctx.scale(-1,1);}
      ctx.transform(1,-12/206,0,1,117,55.5);
      for (let i=0;i<3;i++) {
        ctx.fillStyle=i<g.nflTimeouts[side]?'#ffffff':'#ffffff40';
        ctx.fillRect(i*28,0,25,2.5);
      }
      ctx.restore();
    }
    const dir=g.downPossession?1:-1;
    ctx.fillStyle='#ffffff';
    nflPixelArrow(ctx,300+dir*100,29,dir,4);
    const offense=g.downPossession?g.home:g.away;
    nflLabel((g.down || offense.code).toUpperCase(),300,16,150,26,1.08);
    nflLabel(g.quarterText.toUpperCase(),240,45,39,21,1.05,'#c7ccd7');
    nflLabel(g.clock,300,44,82,35,1.1);
    if (g.down) nflLabel(offense.code,360,45,39,21,1.05,'#c7ccd7');
  }

  function drawNFLFOX(now) {
    const {ctx,current:curr}=state;
    advanceScoreRolls(now);
    ctx.setTransform(1,0,0,1,0,0);
    ctx.clearRect(0,0,NFL_FOX_W,NFL_FOX_H);
    ctx.fillStyle='rgba(0,0,0,0.5)';
    ctx.fillRect(242,46,92,52);
    const center=[242,334];
    if (curr.clock) drawText(curr.clock,center,62,'#FFFFFF','RBCPixelPurl',45,{maxHeight:27,fitWidth:true});
    drawText(curr.quarterText,center,curr.clock?88:74,'#FFFFFF','RBCPixelPurl',curr.clock?30:38,
      {maxHeight:curr.clock?20:30,fitWidth:true});

    // The scores and timeout pips float directly over the field.
    ctx.save();
    ctx.shadowColor='rgba(0,0,0,0.8)';
    ctx.shadowOffsetY=2;
    ctx.shadowBlur=3;
    const scoreStyle={centerY:0,color:'#FFFFFF',fontSize:86,maxHeight:36,windowHeight:40,clipTop:-20};
    for (let i=0;i<2;i++) {
      const logo=i===0?[20,140]:[436,556];
      if (state.logos[i]) drawLogo(nflCrest(state.logos[i]),logo,35,119,0,0);
      else drawText(i===0?curr.away.name:curr.home.name,logo,76,'#FFFFFF','RBCPixelPurl',26,{fitWidth:true});
      const x=NFL_FOX_SCORES[i];
      ctx.save();
      ctx.translate(0,74);
      ctx.scale(1,1.4);
      drawScore([x-46,x+46],i===0?curr.awayScore:curr.homeScore,state.scoreRolls[i],now,scoreStyle);
      ctx.restore();
    }
    drawVisibleTimeouts((side,count)=>{
      for (let i=0;i<3;i++) {
        ctx.fillStyle=i<count?'#FFFFFF':'rgba(255,255,255,0.24)';
        ctx.fillRect(NFL_FOX_SCORES[side]-33+i*23,107,20,9);
      }
    });
    ctx.restore();
    drawNFLFOXTicker(now);
  }

  // Render each FOX nickname just once, then trim it to its TRUE visible
  // alpha bounds. Font metrics alone underestimate the overhang of angled
  // script letters and their stroke, which previously caused clipping.
  function foxNicknameSprite(nickname, color, angle) {
    const name = String(nickname || '').toUpperCase();
    if (!name) return null;
    const cache = state.fox.labelCache;
    const key = [name, color, angle, state.fontsReady].join('|');
    if (cache.has(key)) return cache.get(key);

    const scratch = makeCanvas(240, 150);
    const c = scratch.getContext('2d', { willReadFrequently: true });
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    // Smaller than the old 29px default and limited to 108px before rotation.
    let size = 22;
    const maxNameWidth = 108;
    let measured = 0;
    for (; size > 8; --size) {
      c.font = font(size, 'RBCSelika');
      measured = c.measureText(name).width;
      if (measured <= maxNameWidth - 8) break;
    }
    c.font = font(size, 'RBCSelika');
    measured = c.measureText(name).width;
    // Very long nicknames may need further *uniform* reduction below 8px.
    const scale = Math.min(1, (maxNameWidth - 8) / Math.max(measured, 1));
    c.translate(scratch.width / 2, scratch.height / 2);
    c.rotate(angle * Math.PI / 180);
    c.scale(scale, scale);
    c.lineWidth = 4 / scale;
    c.strokeStyle = color || '#000000';
    c.fillStyle = '#FFFFFF';
    c.strokeText(name, 0, 0);
    c.fillText(name, 0, 0);

    const bounds=visibleBounds(scratch);
    if (!bounds) return null;
    let {minX,minY,maxX,maxY}=bounds;
    // Small transparent gutter preserves the colored outline.
    const pad = 2;
    minX = Math.max(0, minX - pad);
    minY = Math.max(0, minY - pad);
    maxX = Math.min(scratch.width - 1, maxX + pad);
    maxY = Math.min(scratch.height - 1, maxY + pad);
    const width = maxX - minX + 1;
    const height = maxY - minY + 1;
    const sprite = makeCanvas(width, height);
    sprite.getContext('2d').drawImage(scratch, minX, minY, width, height, 0, 0, width, height);
    const data = {
      sprite, width, height, fontSize: size,
      // Real alpha center relative to the requested text anchor.
      offsetX: (minX + maxX) / 2 - scratch.width / 2,
      offsetY: (minY + maxY) / 2 - scratch.height / 2
    };
    if (cache.size >= 64) cache.clear();
    cache.set(key, data);
    return data;
  }

  // Reuse the expensive alpha silhouette across scorebug clock ticks and
  // scoring animations. Weak image keys allow old matchup art to be collected.
  const foxSilhouetteCache = new WeakMap();
  // FOX-specific composition: logos/mascot labels/rankings form ONE rotated
  // group per side. Draw ranks after the logo in black with white outlines,
  // never next to the team's name in the main colored panel.
  function drawFOXLogoGroup(img, nickname, rank, color, layout) {
    if (!img || !(img.naturalWidth || img.width)) return;
    const ctx = state.ctx;
    const naturalW = img.naturalWidth || img.width;
    const naturalH = img.naturalHeight || img.height;
    const ratio = Math.min(108 / naturalW, 98 / naturalH);
    const logoW = Math.max(1, Math.round(naturalW * ratio));
    const logoH = Math.max(1, Math.round(naturalH * ratio));

    // A white alpha silhouette shifted in eight directions creates a crisp
    // outline without altering the original team logo artwork. The image
    // may be drawn every animation frame: rasterize it only on a cache miss.
    const key = logoW + 'x' + logoH;
    let variants = foxSilhouetteCache.get(img);
    if (!variants) {
      variants = new Map();
      foxSilhouetteCache.set(img, variants);
    }
    let silhouette = variants.get(key);
    if (!silhouette) {
      silhouette = makeCanvas(logoW, logoH);
      const silhouetteCtx = silhouette.getContext('2d');
      silhouetteCtx.imageSmoothingEnabled = false;
      silhouetteCtx.drawImage(img, 0, 0, logoW, logoH);
      silhouetteCtx.globalCompositeOperation = 'source-in';
      silhouetteCtx.fillStyle = '#FFFFFF';
      silhouetteCtx.fillRect(0, 0, logoW, logoH);
      variants.set(key, silhouette);
      if (variants.size > 4) variants.delete(variants.keys().next().value);
    }

    ctx.save();
    ctx.translate(layout.x, layout.y);
    ctx.rotate(layout.angle * Math.PI / 180);
    ctx.imageSmoothingEnabled = false;
    const lx = -logoW / 2;
    const ly = -logoH / 2;
    for (let dx = -3; dx <= 3; dx++) {
      for (let dy = -3; dy <= 3; dy++) {
        if (dx * dx + dy * dy <= 10) ctx.drawImage(silhouette, lx + dx, ly + dy);
      }
    }
    ctx.drawImage(img, lx, ly, logoW, logoH);

    // Rank numbers use ByteBounce, while mascot nicknames keep Selika.
    // Move the black/white-outlined rank into contact with the logo's upper
    // left outline, so it appears attached instead of floating beside it.
    // The whole group is already rotated by 18 degrees.
    if (rank != null) {
      ctx.font = font(28, 'RBCBounce');
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = '#FFFFFF';
      ctx.fillStyle = '#000000';
      const text = '#' + rank;
      const x = lx + 5;
      const y = ly + 8;
      ctx.strokeText(text, x, y);
      ctx.fillText(text, x, y);
    }

    // Draw the nickname as a separate, tightly cropped, already-rotated
    // sprite. This ensures its *actual* lettering/outline cannot bleed below
    // the game canvas when the scorebug touches the bottom of the screen.
    const name = String(nickname || '').toUpperCase();
    ctx.restore(); // End the logo/ranking rotation. The caption is pre-rotated.
    const label = foxNicknameSprite(name, color, layout.angle);
    if (label) {
      const angle = layout.angle * Math.PI / 180;
      const localBelowLogo = logoH / 2 + 1;
      const anchorX = layout.x - Math.sin(angle) * localBelowLogo;
      const anchorY = layout.y + Math.cos(angle) * localBelowLogo;
      const originalX = anchorX + label.offsetX - label.width / 2;
      const originalY = anchorY + label.offsetY - label.height / 2;
      // The entire actual alpha-bounded sprite is guaranteed to stay inside
      // these limits. Reserve 22 source px (~27 display px) at the bottom.
      const safeLeft = 12, safeRight = FOX_CANVAS_W - 12;
      const safeTop = 8, safeBottom = FOX_CANVAS_H - 22;
      const x = Math.max(safeLeft,
        Math.min(safeRight - label.width, originalX));
      const y = Math.max(safeTop,
        Math.min(safeBottom - label.height, originalY));
      ctx.drawImage(label.sprite, Math.round(x), Math.round(y));
    }
  }

  // Both yellow squiggle arrows are original full-size 528x115 textures.
  // Only draw the arrow for the team currently possessing the ball; keep
  // its exact PNG coordinates without changing its placement or scaling.
  function drawFOXArrows() {
    const ctx = state.ctx;
    if (state.current.downPossession === 0) {
      if (state.fox.awayDecor) ctx.drawImage(state.fox.awayDecor, FOX_X, FOX_Y);
    } else if (state.current.downPossession === 1) {
      if (state.fox.homeDecor) ctx.drawImage(state.fox.homeDecor, FOX_X, FOX_Y);
    }
  }

  function drawFOXTimeouts(team, remaining) {
    const bounds = team === 0 ? FOX_LAYOUT.awayTimeouts : FOX_LAYOUT.homeTimeouts;
    const count = Math.max(0, Math.min(3, Math.floor(numeric(remaining, 0))));
    const ctx = state.ctx;
    const barW = 16, barH = 4, gap = 4;
    const groupWidth = barW * 3 + gap * 2;
    const startX = Math.round((bounds[0] + bounds[1] - groupWidth) / 2);
    const y = FOX_Y + 52; // underneath team-name / record, not the arrows
    ctx.save();
    for (let i = 0; i < 3; i++) {
      // Available timeouts are solid white; spent slots are dim white.
      // Only the user-controlled team's side shows indicators.
      ctx.fillStyle = i < count ? '#FFFFFF' : 'rgba(255,255,255,0.40)';
      ctx.fillRect(startX + i * (barW + gap), y, barW, barH);
    }
    ctx.restore();
  }

  // FOX uses one shared font size for both teams, chosen against a two-digit
  // reference. Thus 0, 7, 10 and 98 never cause an individual score to shrink.
  // If the game reaches triple figures, BOTH sides scale down together.
  function foxSharedScoreSize(snapshot, rolls) {
    const ctx = state.ctx;
    const width = Math.min(
      FOX_LAYOUT.awayScore[1] - FOX_LAYOUT.awayScore[0],
      FOX_LAYOUT.homeScore[1] - FOX_LAYOUT.homeScore[0]
    ) - 3;
    const amounts = [snapshot.awayScore, snapshot.homeScore];
    for (const roll of rolls) {
      if (roll) amounts.push(roll.startScore, roll.target);
    }
    const maxDigits = Math.max(2, ...amounts.map(n => String(Math.max(0, Math.floor(n))).length));
    // The widest numerals are measured, not estimated from character count.
    const reference = '8'.repeat(maxDigits);
    let size = 47;
    while (size > 15) {
      ctx.font = font(size, 'RBCRasterForge');
      if (ctx.measureText(reference).width <= width) break;
      --size;
    }
    return size;
  }

  // Each score sits inside a FIXED clip window. Old digits travel upward out
  // of that window as the next point slides in from below; there are no gaps,
  // no resetting of the animation baseline, and no per-point easing/pause.
  function drawFOXScore(bounds, score, roll, fontSize) {
    const ctx = state.ctx;
    const x = (bounds[0] + bounds[1]) / 2;
    const centerY = FOX_Y + 35;
    const top = FOX_Y + 8;
    const bottom = FOX_Y + 62;
    const travel = bottom - top;
    ctx.save();
    ctx.beginPath();
    ctx.rect(bounds[0], top, bounds[1] - bounds[0], travel);
    ctx.clip();
    ctx.font = font(fontSize, 'RBCRasterForge');
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (!roll) {
      ctx.fillText(String(score), x, centerY);
    } else {
      const previous = Math.floor(roll.position);
      const fraction = Math.max(0, Math.min(1, roll.position - previous));
      ctx.fillText(String(previous), x, centerY - travel * fraction);
      if (previous < roll.target) {
        ctx.fillText(String(previous + 1), x, centerY + travel * (1 - fraction));
      }
    }
    ctx.restore();
  }

  function drawFOX(now = performance.now()) {
    if (!state.fox.loaded || !state.current) return;
    advanceScoreRolls(now, SCORE_STEP_MS);
    const ctx = state.ctx;
    ctx.setTransform(FOX_SCALE, 0, 0, FOX_SCALE, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, FOX_CANVAS_W, FOX_CANVAS_H);

    const tinted = tintFOXColors(state.current.away.color, state.current.home.color);
    if (tinted) ctx.drawImage(tinted, FOX_X, FOX_Y);
    ctx.drawImage(state.fox.backing, FOX_X, FOX_Y);
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(state.fox.overlayMultiply, FOX_X, FOX_Y);
    ctx.restore();

    // Place the original arrow textures where they were designed in the PNG.
    drawFOXArrows();

    const a = state.current.away, h = state.current.home;
    drawText(a.name, FOX_LAYOUT.awayName, FOX_Y + 25, '#FFFFFF', 'RBCRasterForge', 22,
      { fitWidth:!!state.current.onlineNames, maxHeight: 20, minSize: 12, pad: 5 });
    drawText(h.name, FOX_LAYOUT.homeName, FOX_Y + 25, '#FFFFFF', 'RBCRasterForge', 22,
      { fitWidth:!!state.current.onlineNames, maxHeight: 20, minSize: 12, pad: 5 });

    // The record display already hides 0-0 teams and conference 0-0.
    if (state.current.records[0]) {
      drawText(state.current.records[0], FOX_LAYOUT.awayRecord, FOX_Y + 44,
        '#FFFFFF', 'RBCRasterForge', 14, { maxHeight: 13, minSize: 9 });
    }
    if (state.current.records[1]) {
      drawText(state.current.records[1], FOX_LAYOUT.homeRecord, FOX_Y + 44,
        '#FFFFFF', 'RBCRasterForge', 14, { maxHeight: 13, minSize: 9 });
    }

    // Shared point size: neither the home nor away score shrinks at 10.
    // Roll positions come from the existing 145 ms/point game animation.
    const foxScoreSize = foxSharedScoreSize(state.current, state.scoreRolls);
    drawFOXScore(FOX_LAYOUT.awayScore, state.current.awayScore, state.scoreRolls[0], foxScoreSize);
    drawFOXScore(FOX_LAYOUT.homeScore, state.current.homeScore, state.scoreRolls[1], foxScoreSize);

    drawVisibleTimeouts(drawFOXTimeouts);

    // New compact FOX backing: footer spans y=71..98 in source coordinates.
    // Keep all three labels centered vertically within its 27px interior.
    // Sizes are FOX-only; CW/ABC/ESPN are unchanged.
    const foxFooterY = FOX_Y + 83;
    drawText(state.current.quarterText, FOX_LAYOUT.footerQuarter, foxFooterY,
      '#FFFFFF', 'RBCPixelPurl', 19, { maxHeight: 19, minSize: 13, pad: 2 });
    drawText(state.current.clock, FOX_LAYOUT.footerClock, foxFooterY,
      '#FFFFFF', 'RBCPixelPurl', 20, { maxHeight: 19, minSize: 13, pad: 2 });
    drawText(state.current.down || '', FOX_LAYOUT.footerDown, foxFooterY,
      '#FFFFFF', 'RBCPixelPurl', 19, { maxHeight: 19, minSize: 12, pad: 2 });

    // Outward logo clusters render AFTER all the scorebug UI so they remain
    // above the bar and the special text remains above each logo.
    drawFOXLogoGroup(state.logos[0], a.teamtext || a.name, state.ranks[0], a.color, FOX_LAYOUT.awayLogo);
    drawFOXLogoGroup(state.logos[1], h.teamtext || h.name, state.ranks[1], h.color, FOX_LAYOUT.homeLogo);
  }


  // Keep scores centered in stationary 40px windows. The old number rolls out
  // above as the incoming score rolls in from below, one point at a time.
  function drawCBSScore(bounds, score, roll, fontSize) {
    const ctx = state.ctx;
    const centerX = (bounds[0] + bounds[1]) / 2;
    const centerY = 25;
    const top = 2, bottom = 44;
    const travel = bottom - top;
    ctx.save();
    ctx.beginPath();
    ctx.rect(bounds[0], top, bounds[1] - bounds[0], travel);
    ctx.clip();
    ctx.font = font(fontSize, 'RBCBounce');
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (!roll) ctx.fillText(String(score), centerX, centerY);
    else {
      const previous = Math.floor(roll.position);
      const t = Math.max(0, Math.min(1, roll.position - previous));
      ctx.fillText(String(previous), centerX, centerY - t * travel);
      if (previous < roll.target)
        ctx.fillText(String(previous + 1), centerX, centerY + (1-t) * travel);
    }
    ctx.restore();
  }

  function cbsSharedScoreSize() {
    const bounds = [CBS_LAYOUT.awayScore, CBS_LAYOUT.homeScore];
    const availableWidth = Math.min(...bounds.map(b => b[1] - b[0])) - 3;
    const numbers = [state.current.awayScore, state.current.homeScore];
    for (const r of state.scoreRolls) if (r) numbers.push(r.startScore, r.target);
    const digitCount = Math.max(2, ...numbers.map(n => String(n).length));
    const sample = '8'.repeat(digitCount);
    const ctx = state.ctx;
    let size = 42;
    while (size > 15) {
      ctx.font = font(size, 'RBCBounce');
      if (ctx.measureText(sample).width <= availableWidth) break;
      size--;
    }
    return size;
  }

  function drawCBSRecord(record, bounds, rightSide) {
    if (!record) return;
    // CBS uses only the season line in its compact team panel.
    const season = record.split(' ')[0];
    drawText(season, bounds, 42, '#FFFFFF', 'RBCPixelPurl', 11,
      { minSize: 8, maxHeight: 10, pad: 1, align: 'center' });
  }

  function drawCBSTimeouts(team, remaining) {
    const bounds = team === 0 ? CBS_LAYOUT.awayTimeouts : CBS_LAYOUT.homeTimeouts;
    const count = Math.max(0, Math.min(3, Math.floor(numeric(remaining, 0))));
    const ctx = state.ctx;
    const width = 13, gap = 4;
    const start = Math.round((bounds[0] + bounds[1] - (width*3 + gap*2))/2);
    ctx.save();
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < count ? '#FFFFFF' : 'rgba(255,255,255,0.32)';
      ctx.fillRect(start + i * (width + gap), 42, width, 3);
    }
    ctx.restore();
  }

  function drawCBS(now = performance.now()) {
    if (!state.cbs.loaded || !state.current) return;
    advanceScoreRolls(now, SCORE_STEP_MS);
    const ctx = state.ctx;
    ctx.setTransform(CBS_SCALE, 0, 0, CBS_SCALE, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, CBS_W, CBS_H);

    const curr = state.current;
    const tinted = tintCBSColors(curr.away.color, curr.home.color, curr.downPossession);
    ctx.drawImage(state.cbs.backing, 0, 0);
    if (tinted) ctx.drawImage(tinted, 0, 0);
    if (!curr.highSchool) {
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.drawImage(state.cbs.overlayMultiply, 0, 0);
      ctx.restore();
    }

    const awayTitle = state.ranks[0] != null ? `#${state.ranks[0]} ${curr.away.name}` : curr.away.name;
    const homeTitle = state.ranks[1] != null ? `#${state.ranks[1]} ${curr.home.name}` : curr.home.name;
    if (curr.highSchool) {
      drawText(awayTitle, CBS_LAYOUT.awayName, 9, '#FFFFFF', 'RBCPixelPurl', 14,
        {minSize:7,maxHeight:13,pad:1,align:'left',xOffset:-39,fitWidth:true});
      drawText(homeTitle, CBS_LAYOUT.homeName, 9, '#FFFFFF', 'RBCPixelPurl', 14,
        {minSize:7,maxHeight:13,pad:1,align:'right',xOffset:38,fitWidth:true});
    } else {
      drawText(awayTitle, CBS_LAYOUT.awayName, 9, '#FFFFFF', 'RBCPixelPurl', 14,
        { fitWidth:!!(curr.onlineNames || curr.away.pro),minSize:9, maxHeight:13, pad:1, align:'left', xOffset:-39});
      drawText(homeTitle, CBS_LAYOUT.homeName, 9, '#FFFFFF', 'RBCPixelPurl', 14,
        { fitWidth:!!(curr.onlineNames || curr.home.pro),minSize:9, maxHeight:13, pad:1, align:'right', xOffset:38});
    }
    // Give each team logo about 20% more height and a little more width,
    // while keeping it inside its outer team-colored section.
    if(curr.highSchool){
      // Slightly enlarge the solid secondary-color initials in the outer panels.
      drawLogo(state.logos[0], CBS_LAYOUT.awayLogo, 17, 49, 2, 2);
      drawLogo(state.logos[1], CBS_LAYOUT.homeLogo, 17, 49, 2, 2);
    }else{
      drawLogo(state.logos[0], CBS_LAYOUT.awayLogo, 19, 49);
      drawLogo(state.logos[1], CBS_LAYOUT.homeLogo, 19, 49);
    }
    drawCBSRecord(curr.records[0], CBS_LAYOUT.awayRecord, false);
    drawCBSRecord(curr.records[1], CBS_LAYOUT.homeRecord, true);

    const scoreSize = cbsSharedScoreSize();
    drawCBSScore(CBS_LAYOUT.awayScore, curr.awayScore, state.scoreRolls[0], scoreSize);
    drawCBSScore(CBS_LAYOUT.homeScore, curr.homeScore, state.scoreRolls[1], scoreSize);
    drawVisibleTimeouts(drawCBSTimeouts);

    if (curr.down) {
      drawText(curr.down, CBS_LAYOUT.down, 13, '#FFFFFF', 'RBCPixelPurl', 16,
        {minSize:11, maxHeight:17, pad:4});
    } else if (!curr.highSchool && state.cbs.logo) {
      // cbs.png is an artwork-sized asset positioned to cover the center
      // down-and-distance area during kickoffs, PATs and other dead-ball states.
      ctx.drawImage(state.cbs.logo, 0, 0);
    }
    drawText(curr.quarterText, CBS_LAYOUT.quarter, 36, '#FFFFFF', 'RBCPixelPurl', 15,
      {minSize:11, maxHeight:15, pad:2});
    drawText(curr.clock, CBS_LAYOUT.clock, 36, '#FFFFFF', 'RBCPixelPurl', 15,
      {minSize:11, maxHeight:15, pad:2});
  }


  // Retract before appearing on the new possession side.
  // No down-and-distance (PAT/kickoff) leaves it fully hidden.
  function updatePossessionTicker(t, now, desired) {
    const smooth=x=>x*x*(3-2*x);
    if (t.phase==='hidden') {
      if (desired!==null) {t.phase='rising';t.side=desired;t.start=now;}
    } else if (t.phase==='shown' && desired!==t.side) {
      t.phase='lowering';t.start=now;
    } else if (t.phase==='rising' && desired!==t.side) {
      // Start retracting from its *current* partial height, avoiding a jump.
      const progress=Math.min(1,Math.max(0,(now-t.start)/NBC_TICKER_UP_MS));
      t.phase='lowering';
      t.start=now-(1-smooth(progress))*NBC_TICKER_DOWN_MS;
    }
    if (t.phase==='rising') {
      const p=Math.min(1,Math.max(0,(now-t.start)/NBC_TICKER_UP_MS));
      t.offset=NBC_TICKER_H*(1-smooth(p));
      if (p===1) {t.offset=0;t.phase='shown';}
    } else if (t.phase==='lowering') {
      const p=Math.min(1,Math.max(0,(now-t.start)/NBC_TICKER_DOWN_MS));
      t.offset=NBC_TICKER_H*smooth(p);
      if (p===1) {
        t.offset=NBC_TICKER_H;
        t.phase='pause';t.start=now;
      }
    } else if (t.phase==='pause') {
      t.offset=NBC_TICKER_H;
      if (now-t.start >= NBC_TICKER_SWITCH_MS) {
        t.side=desired;
        if (desired===null) {t.phase='hidden';t.side=null;}
        else {t.phase='rising';t.start=now;}
      }
    } else {
      t.offset=t.phase==='shown'?0:NBC_TICKER_H;
    }
    t.active=t.phase!=='hidden' && t.phase!=='shown';
    return t;
  }

  // College NBC. Bake the tinted glass, chrome and peacock once per matchup.
  function collegeNBCBacking(colors) {
    const key=colors.join('/');
    if (state.nbc?.key===key) return state.nbc.canvas;
    const canvas=makeCanvas(NBC_W*2,NBC_H*2), c=canvas.getContext('2d');
    c.scale(2,2);
    function gradient(coords,stops) {
      const g=c.createLinearGradient(...coords);
      for(const [at,color] of stops) g.addColorStop(at,color);
      return g;
    }
    for(const [side,color] of colors.entries()) {
      c.save();
      if(side){c.translate(NBC_W,0);c.scale(-1,1);}
      // Rounded outside corner and a stepped lower lip for the timeouts.
      c.beginPath();
      c.moveTo(0,6);
      c.quadraticCurveTo(0,0,6,0);
      c.lineTo(311,0);
      c.lineTo(311,65);
      c.lineTo(129,65);
      c.bezierCurveTo(112,65,112,60,98,60);
      c.lineTo(14,60);
      c.quadraticCurveTo(0,60,0,46);
      c.closePath();
      c.clip();
      c.fillStyle='#070b0c';
      c.fillRect(0,0,311,66);
      const base=rgb(color);
      const level=Math.min(.8,120/Math.max(...base,1));
      const tint=(strength,lift)=>hex(base.map(v=>v*level*strength+lift));
      c.fillStyle=gradient([0,1,0,57],[[0,tint(.42,13)],[.08,tint(.88,20)],
        [.27,tint(.83,12)],[.31,tint(.62,4)],[.64,tint(.46,3)],[1,tint(.69,8)]]);
      c.fillRect(0,1,310,56);
      // Sloping reflections run toward the score, leaving the name legible.
      c.fillStyle=gradient([57,0,80,64],[[0,'#ffffff00'],[.39,'#ffffff00'],
        [.40,'#ffffff0c'],[.47,'#ffffff00'],[.53,'#02050824'],[.56,'#ffffff0c'],
        [.65,'#ffffff00'],[1,'#00000012']]);
      c.fillRect(0,2,231,54);
      c.fillStyle=gradient([0,0,310,0],[[0,'#00000048'],[.26,'#00000008'],
        [.7,'#00000011'],[.75,'#00000039'],[.83,'#00000009'],[1,'#00000040']]);
      c.fillRect(0,0,310,57);
      c.fillStyle=gradient([0,0,0,56],[[0,'#ffffff00'],[.2,'#ffffff62'],[.75,'#ffffff65'],[1,'#ffffff00']]);
      c.fillRect(230,1,2,55);
      c.fillStyle=gradient([0,0,309,0],[[0,'#ffffff15'],[.48,'#ffffff78'],[1,'#ffffff22']]);
      c.fillRect(1,2,309,1);
      c.fillRect(1,56,309,1);
      c.fillStyle='#ffffff26';
      c.fillRect(96,58,214,1);
      c.restore();
    }
    // A recessed clock between a silver cap and a dark quarter panel.
    c.fillStyle='#030708';
    c.fillRect(310,0,96,66);
    c.fillStyle=gradient([0,0,0,65],[[0,'#151a1a'],[.07,'#454c4c'],
      [.26,'#283031'],[.29,'#131a1b'],[.39,'#060c0d'],[.43,'#3c4445'],
      [.65,'#131b1c'],[.70,'#05090a'],[.76,'#343e40'],[1,'#101617']]);
    c.fillRect(312,1,92,64);
    c.fillStyle=gradient([312,0,404,0],[[0,'#020708a8'],[.32,'#02070800'],
      [.5,'#d0ecee0e'],[.68,'#02070800'],[1,'#020708a8']]);
    c.fillRect(312,1,92,64);
    nflDither(canvas,2);
    c.fillStyle='#f3f8f9';
    for(const sign of [-1,1]){
      c.save();
      c.translate(358,22);
      c.scale(sign,1);
      for(const [x,y,a,b] of [[3.6,-15,0.6,1.2],[10,-12,2.4,4.1],[14,-5,5.8,14]]){
        c.beginPath();
        c.moveTo(a,0);
        c.lineTo(x-3,y-1);
        c.arc(x,y,3.25,Math.PI+.25,Math.PI*2.5);
        c.lineTo(b,0);
        c.fill();
      }
      c.restore();
    }
    state.nbc={key,canvas};
    return canvas;
  }

  function drawNBCTicker(now) {
    const t=possessionStrip(now);
    if(!t?.open) return;
    const {ctx,current:g}=state;
    const x=t.side?NBC_W-NBC_TICKER_W:0;
    const y=NBC_TICKER_Y-Math.round((1-t.open)*NBC_TICKER_H);
    ctx.save();
    ctx.beginPath();
    // Underlap the tapered wing to avoid a gap below the logo.
    ctx.rect(x,55,NBC_TICKER_W,NBC_TICKER_H+NBC_TICKER_Y-55);
    ctx.clip();
    ctx.fillStyle='#030708ef';
    ctx.fillRect(x,y-9,NBC_TICKER_W,NBC_TICKER_H+9);
    const mid=x+NBC_TICKER_W/2, dir=t.side?1:-1;
    const width=nflLabel(t.text,mid,y+12,245,26,1.28);
    const color=rgb(t.side?g.home.color:g.away.color);
    const boost=Math.max(1,170/Math.max(1,...color));
    ctx.fillStyle=hex(color.map(v=>v*boost+25));
    nflPixelArrow(ctx,mid+dir*(Math.ceil(width/2)+15),y+12,dir,4);
    ctx.restore();
  }

  function drawNBC(now=performance.now()) {
    const {current:g,ctx}=state;
    advanceScoreRolls(now);
    const scale=NBC_SCALE*2;
    ctx.setTransform(scale,0,0,scale,0,0);
    ctx.imageSmoothingEnabled=false;
    ctx.clearRect(0,0,NBC_W,NBC_TICKER_Y+NBC_TICKER_H);
    drawNBCTicker(now);
    const teams=[g.away,g.home];
    ctx.drawImage(collegeNBCBacking(teams.map(collegePanelColor)),0,0,NBC_W,NBC_H);
    for(const [side,team] of teams.entries()) {
      const logo=state.logos[side];
      if(logo) drawLogo(nflCrest(logo),side?[656,713]:[3,60],2,55,0,0);
      const scoreX=side?444:272;
      const edge=side?496:220;
      const rank=state.ranks[side];
      const record=g.records[side];
      const name=g.onlineNames?team.name:team.name.toUpperCase();
      // Keep the rank smaller, and align the records to the inside edges.
      const y=record?22:29;
      const rankSlot=rank==null?0:rank<10?16:25;
      const size=name.length>15?22:26;
      ctx.font=font(size,'RBCPixelPurl');
      const width=Math.min(154-rankSlot,ctx.measureText(name).width*1.28);
      const left=side?edge+rankSlot:edge-width;
      if(rank!=null) nflLabel(String(rank),left-rankSlot/2-2,y,rankSlot-4,22,1.18);
      nflLabel(name,left+width/2,y,width,size,1.28);
      if(record) {
        ctx.font=font(21,'RBCPixelPurl');
        const w=Math.min(134,ctx.measureText(record).width*1.45);
        nflLabel(record,edge+(side?16+w/2:-w/2),41,w,21,1.45);
      }
      ctx.save();
      ctx.translate(scoreX,28);
      ctx.scale(1,1.18);
      drawScore([-37,37],side?g.homeScore:g.awayScore,state.scoreRolls[side],now,
        {centerY:0,color:'#fff',fontSize:72,maxHeight:38,clipTop:-20,windowHeight:40,centerInk:true});
      ctx.restore();
      for(let i=0;i<3;i++){
        ctx.fillStyle=i<g.nbcTimeouts[side]?'#f6ffff':'#ffffff35';
        ctx.fillRect(scoreX-34+24*i,60,20,3);
      }
    }
    nflLabel(g.clock,358,36,84,31,1.29);
    nflLabel(g.quarterText.toUpperCase(),358,56,84,21,1.16);
  }


  function animationActive() {
    return state.scoreRolls.some(Boolean) ||
      (state.current.scorebug === 'cfp' && state.cfp.fade?.active) ||
      (state.current.scorebug === 'espn' && state.espn.fadeActive) ||
      (possessionStripStyle(state.current.scorebug) && state.possessionStrip?.active);
  }

  function requestRollFrame() {
    if (state.animationFrame !== null || state.stopped || !state.current || !animationActive()) return;
    state.animationFrame = requestAnimationFrame(now => {
      state.animationFrame = null;
      if (state.stopped || !state.current) return;
      if (!SCOREBUG_ANIMATION_MS || !Number.isFinite(state.lastAnimationPaint) ||
          now - state.lastAnimationPaint >= SCOREBUG_ANIMATION_MS - 1) {
        draw(now);
        state.lastAnimationPaint = now;
      }
      requestRollFrame();
    });
  }

  // Bright uniforms and gold-first palettes need a darker field behind white type.
  function collegePanelColor(team) {
    const light=([r,g,b])=>.299*r+.587*g+.114*b;
    const secondary=rgb(team.record?.color2);
    if (light(rgb(team.color))>155 && secondary && light(secondary)<128)
      return '#'+team.record.color2.replace(/^#/,'');
    return team.color;
  }


  // Broadcast assets are shared by the tick and renderer in this IIFE.
  const mrpWatermark = new Image();
  mrpWatermark.alt = '';
  mrpWatermark.id = 'rb8-mrp';
  mrpWatermark.src = 'data:image/png;base64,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';
  const rockHillsCenterBear = new Image();
  rockHillsCenterBear.src = 'data:image/png;base64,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';
  let gsnWatermark = null;
  function updateBroadcastWatermark(snapshot) {
    const isRockHills = typeof snapshot?.gsn === 'boolean' ? snapshot.gsn : !!snapshot && [snapshot.away?.name, snapshot.home?.name]
      .some(name => /rock\s*hills|rockhills/i.test(String(name || '')));
    if (!mrpWatermark.isConnected) {
      Object.assign(mrpWatermark.style, {
        position:'fixed', top:'16px', right:'20px', width:'132px', height:'auto',
        zIndex:'2147483000', pointerEvents:'none', display:'none', objectFit:'contain'
      });
      (document.body || document.documentElement).appendChild(mrpWatermark);
    }
    if (!gsnWatermark) {
      gsnWatermark = document.createElement('div');
      gsnWatermark.id = 'rbc-gsn-watermark';
      gsnWatermark.textContent = 'GSN | FB';
      Object.assign(gsnWatermark.style, {
        position:'fixed', top:'16px', right:'20px', zIndex:'2147483001',
        pointerEvents:'none', display:'none', color:'#fff',
        font:'italic 900 28px Arial,sans-serif', textShadow:'0 2px 3px #000',
        whiteSpace:'nowrap'
      });
      (document.body || document.documentElement).appendChild(gsnWatermark);
    }
    mrpWatermark.style.display = snapshot && !isRockHills && !isKCMCStateGame(snapshot) ? 'block' : 'none';
    gsnWatermark.style.display = snapshot && isRockHills && !isKCMCStateGame(snapshot) ? 'block' : 'none';
    return isRockHills;
  }

  function isKCMCStateGame(snapshot) {
    // KCMC is reserved for Kansas high-school postseason games, not regular
    // season or exhibition matchups. Exhibition flags are captured in the
    // snapshot; postseason is derived from the active HS schedule calendar.
    return !!(snapshot?.highSchool && !snapshot?.exhibition && snapshot?.postseason);
  }
  let kcmcWatermark=null;
  const KCMC_WATERMARK='data:image/png;base64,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';
  function updateKCMCWatermark(snapshot) {
    if (!kcmcWatermark) {
      kcmcWatermark=document.createElement('img');
      kcmcWatermark.id='rbc-kcmc-watermark';
      kcmcWatermark.src=KCMC_WATERMARK;
      Object.assign(kcmcWatermark.style,{position:'fixed',top:'18px',right:'20px',width:'170px',height:'auto',
        zIndex:'2147483002',pointerEvents:'none',display:'none',objectFit:'contain'});
      (document.body||document.documentElement).appendChild(kcmcWatermark);
    }
    kcmcWatermark.style.display=snapshot&&isKCMCStateGame(snapshot)?'block':'none';
  }



  // Three bars: lit while the timeout is left, dim once it is used.
  function drawHsTimeouts(ctx,x,y,w,h,step,count) {
    ctx.save();ctx.shadowBlur=0;
    for(let i=0;i<3;i++){ctx.fillStyle=i<count?'#ffd400':'#55555c';ctx.fillRect(x+i*step,y,w,h);}
    ctx.restore();
  }
  function drawKCMCFootball() {
    const c=state.current,ctx=state.ctx,W=960,H=104;
    if(!c||!ctx)return;
    ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,W,H);
    const poly=(p,fill,stroke=null)=>{
      ctx.beginPath();p.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
      ctx.closePath();ctx.fillStyle=fill;ctx.fill();
      if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=1.5;ctx.stroke();}
    };
    const silver=ctx.createLinearGradient(0,10,0,94);
    silver.addColorStop(0,'#fafafa');silver.addColorStop(.5,'#d8d8d8');silver.addColorStop(1,'#a7a7a7');
    // Five adjoining, non-overlapping sections with mirrored straight cuts.
    // Away panel.
    poly([[18,14],[282,14],[300,88],[42,88],[0,51]],silver,'#666');
    // Away score.
    poly([[282,14],[405,14],[425,88],[300,88]],'#a7192b','#6d101c');
    // Center panel extends above and below the side wings.
    const center=ctx.createLinearGradient(0,5,0,99);
    center.addColorStop(0,'#f8f8f8');center.addColorStop(.52,'#d8d8d8');center.addColorStop(1,'#a5a5a5');
    poly([[405,5],[555,5],[575,99],[385,99]],center,'#777');
    poly([[405,5],[555,5],[555,9],[405,9]],'#b79a4a');
    // Home score.
    poly([[555,14],[678,14],[660,88],[535,88]],'#090a0d','#444');
    // Home panel.
    poly([[678,14],[942,14],[960,51],[918,88],[660,88]],silver,'#666');
    // Thin outer accents.
    poly([[0,51],[18,14],[25,14],[7,52]],'#a7192b');
    poly([[935,14],[942,14],[960,51],[918,88],[911,88],[952,51]],'#191919');

    const drawMark=(img,team,x,y)=>{
      if(img&&(img.complete===undefined||img.complete)&&(img.naturalWidth||img.width)){
        const iw=img.naturalWidth||img.width,ih=img.naturalHeight||img.height,s=Math.min(58/iw,58/ih);
        ctx.drawImage(img,x-iw*s/2,y-ih*s/2,iw*s,ih*s);
      }else{
        const initials=String(team?.name||'T').trim().split(/\s+/).map(v=>v[0]||'').join('').slice(0,2).toUpperCase();
        ctx.fillStyle='#222';ctx.font='900 38px "Segoe UI",Arial,sans-serif';
        ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(initials||'T',x,y);
      }
    };
    drawMark(state.logos[0],c.away,62,51);
    drawMark(state.logos[1],c.home,898,51);

    ctx.fillStyle='#171717';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.font='800 27px "Segoe UI",Arial,sans-serif';
    ctx.fillText(String(c.away?.name||'AWAY'),190,39,185);
    ctx.font='800 19px "Segoe UI",Arial,sans-serif';
    ctx.fillText(String(c.away?.teamtext||''),190,66,185);
    ctx.font='800 27px "Segoe UI",Arial,sans-serif';
    ctx.fillText(String(c.home?.name||'HOME'),770,39,185);
    ctx.font='800 19px "Segoe UI",Arial,sans-serif';
    ctx.fillText(String(c.home?.teamtext||''),770,66,185);

    ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='italic 900 60px "Segoe UI",Arial,sans-serif';
    ctx.fillStyle='#fff';
    ctx.fillText(String(c.awayScore??0),354,51,90);
    ctx.fillText(String(c.homeScore??0),606,51,90);
    drawVisibleTimeouts((side,count)=>drawHsTimeouts(ctx,side?573:321,78,18,6,23,count));

    // Center top row has three distinct columns and dividers.
    ctx.fillStyle='#171717';ctx.font='800 23px "Segoe UI",Arial,sans-serif';
    ctx.fillText(String(c.quarterText||'1st'),432,31,48);
    ctx.fillText(String(c.clock||'0:00'),480,31,72);
    ctx.fillText(String(c.playClock??c.playclock??c.playClockText??'0'),528,31,48);
    ctx.strokeStyle='rgba(65,65,65,.65)';ctx.lineWidth=1.4;
    ctx.beginPath();ctx.moveTo(456,13);ctx.lineTo(456,49);ctx.moveTo(504,13);ctx.lineTo(504,49);ctx.stroke();
    ctx.font='800 23px "Segoe UI",Arial,sans-serif';
    ctx.fillText(String(c.down||'1st & 10').toUpperCase(),480,75,160);
  }
  function drawHighSchoolFootball() {
    const c=state.current, ctx=state.ctx, W=960, H=104;
    if(!c||!ctx)return;
    ctx.setTransform(1,0,0,1,0,0); ctx.clearRect(0,0,W,H);
    const poly=(pts,fill)=>{ctx.fillStyle=fill;ctx.beginPath();pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fill();};
    const hexColor=v=>{v=String(v||'#a71930');if(!v.startsWith('#'))v='#'+v;return /^#[0-9a-f]{6}$/i.test(v)?v:'#a71930';};
    const away=/rock\s*hills|rockhills/i.test(String(c.away.name||''))?'#9f102b':hexColor(c.away.color);
    const home=/rock\s*hills|rockhills/i.test(String(c.home.name||''))?'#d71920':hexColor(c.home.color);
    // Larger, cleaner wings give school marks and names their own lanes.
    poly([[12,14],[328,14],[312,90],[0,90]],'#08090d');
    poly([[632,14],[948,14],[960,90],[648,90]],'#08090d');
    poly([[12,14],[328,14],[312,90],[0,90]],away);
    poly([[632,14],[948,14],[960,90],[648,90]],home);
    poly([[336,5],[624,5],[644,99],[316,99]],'#d9d9d9');
    poly([[342,9],[618,9],[634,96],[326,96]],'#090b0f');
    poly([[348,13],[612,13],[622,62],[338,62]],'#17191d');
    // Carbon-fiber texture, kept subtle behind readable text.
    ctx.save();ctx.globalAlpha=.13;
    for(let y=15;y<92;y+=8)for(let x=8;x<952;x+=16){
      ctx.fillStyle=((x/16+y/8)&1)?'#fff':'#000';ctx.fillRect(x,y,8,4);
    }ctx.restore();

    // Actual school marks first; use a readable school/mascot monogram if
    // the high-school art registry has no image for a particular team.
    const drawTeamMark=(team,img,x)=>{
      const y=27,size=48;
      if(img&&(img.complete===undefined||img.complete)&&(img.naturalWidth||img.width)){
        const iw=img.naturalWidth||img.width,ih=img.naturalHeight||img.height;
        const s=Math.min(size/iw,size/ih);
        ctx.save();ctx.imageSmoothingEnabled=false;
        ctx.drawImage(img,Math.round(x+(size-iw*s)/2),Math.round(y+(size-ih*s)/2),Math.round(iw*s),Math.round(ih*s));
        ctx.restore();return;
      }
      const label=String(team.mascot||team.name||'HS').trim().split(/[\s-]+/).map(v=>v[0]||'').join('').slice(0,3).toUpperCase();
      ctx.save();ctx.fillStyle='#101216';ctx.strokeStyle='#fff';ctx.lineWidth=2;
      ctx.beginPath();ctx.arc(x+24,y+24,23,0,Math.PI*2);ctx.fill();ctx.stroke();
      ctx.fillStyle='#fff';ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.font='bold 19px Arial,sans-serif';ctx.fillText(label||'HS',x+24,y+25,40);ctx.restore();
    };
    drawTeamMark(c.away,state.logos[0],22);
    drawTeamMark(c.home,state.logos[1],890);

    const teamText=(team,x,w,align)=>{
      const name=String(team.name||'TEAM').toUpperCase();
      ctx.save();ctx.fillStyle='#fff';ctx.textAlign=align;ctx.textBaseline='middle';
      let size=22;ctx.font=`900 ${size}px Arial,sans-serif`;
      while(ctx.measureText(name).width>w&&size>14){size--;ctx.font=`900 ${size}px Arial,sans-serif`;}
      ctx.shadowColor='#000';ctx.shadowBlur=2;ctx.fillText(name,x,51,w);ctx.restore();
    };
    teamText(c.away,84,150,'left');
    teamText(c.home,876,150,'right');

    ctx.save();ctx.fillStyle='#fff';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.shadowColor='#000';ctx.shadowBlur=2;
    ctx.font='900 48px Arial,sans-serif';
    ctx.fillText(String(c.awayScore??0),278,53);
    ctx.fillText(String(c.homeScore??0),682,53);
    ctx.font='900 35px Arial,sans-serif';
    ctx.fillText(String(c.clock||'0:00'),480,34);
    ctx.shadowBlur=0;ctx.fillStyle='#fff';
    ctx.font='bold 17px Arial,sans-serif';
    ctx.fillText(String(c.down||'1st & 10').toUpperCase(),480,65);
    ctx.fillStyle='#fff';ctx.font='bold 15px Arial,sans-serif';
    let quarter=String(c.quarterText||'1st QTR').toUpperCase().replace(/\s*QTR\s*$/,'');
    ctx.fillText(quarter+' QTR',480,84);
    ctx.restore();

    ctx.fillStyle='#e31b32';ctx.fillRect(8,90,304,4);ctx.fillRect(648,90,304,4);
    drawVisibleTimeouts((side,count)=>drawHsTimeouts(ctx,side?650:246,80,18,6,23,count));
  }


  function isRockHillsSnapshot(c) {
    if (typeof c?.gsn === 'boolean') return c.gsn;
    const isRock = t => {
      if (!t) return false;
      const uid = String(t.uid ?? '').trim();
      const names = [t.name, t.teamtext, t.highSchool?.name, t.highSchool?.mascot]
        .map(v => String(v ?? '').trim().toLowerCase());
      return uid === '8900' || names.some(v =>
        /(^|\\b)rock\\s*hills(\\b|$)/i.test(v) || v === 'grizzlies');
    };
    return !!c && (isRock(c.away) || isRock(c.home));
  }





  function drawRockHillsFootball() {
    const c=state.current,ctx=state.ctx;
    if(!c||!ctx)return;
    const W=960,H=180;
    // The canvas is displayed at 760x143. Scale the full 960x180 design
    // uniformly before drawing so no part of the lower rail is clipped.
    const scale=520/960;
    ctx.setTransform(1,0,0,1,0,0);
    ctx.clearRect(0,0,520,98);
    ctx.setTransform(scale,0,0,scale,0,0);
    const isRock=t=>{
      const n=[t?.name,t?.teamtext,t?.highSchool?.name].map(v=>String(v??'').toLowerCase());
      return String(t?.uid??'')==='8900'||n.some(v=>v.includes('rock hills'));
    };
    const left=c.away, right=c.home;
    const leftImg=state.logos[0], rightImg=state.logos[1];
    const leftScore=c.awayScore, rightScore=c.homeScore;

    // Away color on the left, home color on the right; restrained tonal gradient.
    const panel=(color,x)=>{
      const base=String(color||'#263951');
      const g=ctx.createLinearGradient(0,10,0,142);
      g.addColorStop(0,base);
      g.addColorStop(.55,base);
      g.addColorStop(1,'rgba(0,0,0,.22)');
      ctx.fillStyle=g;ctx.fillRect(x,10,480,132);
    };
    panel(c.away?.color,0);
    panel(c.home?.color,480);
    ctx.fillStyle='rgba(255,255,255,.24)';ctx.fillRect(0,10,960,2);
    ctx.fillStyle='rgba(0,0,0,.28)';ctx.fillRect(0,140,960,2);

    // Standard team letter/logo badges, identical treatment for both schools.
    const drawLetter=(team,img,cx,cy)=>{
      if(img&&(img.complete===undefined||img.complete)&&(img.naturalWidth||img.width)){
        const iw=img.naturalWidth||img.width,ih=img.naturalHeight||img.height,s=Math.min(138/iw,138/ih);
        ctx.drawImage(img,cx-iw*s/2,cy-ih*s/2,iw*s,ih*s);return;
      }
      const letter=String(team?.name||'T').trim().charAt(0).toUpperCase()||'T';
      ctx.save();ctx.fillStyle='#111';ctx.strokeStyle='#fff';ctx.lineWidth=3;
      ctx.beginPath();ctx.arc(cx,cy,43,0,Math.PI*2);ctx.fill();ctx.stroke();
      ctx.fillStyle='#fff';ctx.font='900 54px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(letter,cx,cy+1);ctx.restore();
    };
    drawLetter(left,leftImg,58,76);
    drawLetter(right,rightImg,902,76);

    // Team names and scores.
    ctx.save();ctx.fillStyle='#fff';ctx.textBaseline='middle';ctx.shadowColor='#000';ctx.shadowBlur=2;
    ctx.textAlign='left';ctx.font='900 27px Arial';ctx.fillText(String(left?.name||'AWAY').toUpperCase(),128,36,190);
    ctx.font='900 58px Arial';ctx.fillText(String(leftScore??0),255,82);
    ctx.textAlign='right';ctx.font='900 27px Arial';ctx.fillText(String(right?.name||'OPPONENT').toUpperCase(),832,36,190);
    ctx.font='900 58px Arial';ctx.fillText(String(rightScore??0),705,82);
    ctx.restore();

    const rec=t=>{
      const r=t?.record||{};
      const w=r.wins??r.win??r.w??t?.wins;
      const l=r.losses??r.loss??r.l??t?.losses;
      if(w!==undefined&&l!==undefined)return `(${w}-${l})`;
      if(c.records instanceof Map){const x=c.records.get(String(t?.uid));if(x)return `(${x.wins}-${x.losses})`;}
      return '';
    };
    ctx.save();ctx.fillStyle='#fff';ctx.font='bold 17px Arial';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText(rec(left),286,119);ctx.fillText(rec(right),674,119);ctx.restore();

    // Three timeout indicators under each score.
    ctx.fillStyle='#fff';
    // Timeout indicators: centered beneath each team's score, not at the panel edge.
    const leftTimeoutX=148;
    const rightTimeoutX=628;
    drawVisibleTimeouts((side,count)=>drawHsTimeouts(ctx,side?rightTimeoutX:leftTimeoutX,116,52,7,66,count));

    // Large headset bear floats over the red panel with transparent background.
    if(rockHillsCenterBear.complete&&rockHillsCenterBear.naturalWidth){
      const iw=rockHillsCenterBear.naturalWidth,ih=rockHillsCenterBear.naturalHeight;
      const h=166,w=h*iw/ih;
      ctx.drawImage(rockHillsCenterBear,480-w/2,-2,w,h);
    }

    // Final screen-space rail: draw to the actual canvas edge after resetting
    // the transform, so the black bar cannot be clipped by logical scaling.
    ctx.setTransform(1,0,0,1,0,0);
    const canvasW=ctx.canvas.width, canvasH=ctx.canvas.height;
    const railH=Math.max(23,Math.round(canvasH*0.215));
    const railInset=Math.round(canvasW*0.14);
    ctx.fillStyle='#050505';
    ctx.fillRect(railInset,canvasH-railH,canvasW-railInset*2,railH);
    ctx.fillStyle='#fff';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.font=`900 ${Math.max(13,Math.round(25*600/960))}px Arial`;
    ctx.fillText(
      `${String(c.quarterText||'1st').toUpperCase().replace(/\s*QTR\s*$/,'')}   ${String(c.clock||'0:00')}`,
      canvasW/2,canvasH-railH/2,canvasW-railInset*2-18
    );
    // Down and distance belongs on the half occupied by the team with possession.
    const possessionIsLeft = c.downPossession===0;
    ctx.save();
    ctx.font='900 20px Arial';
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillStyle='#fff';ctx.shadowColor='#000';ctx.shadowBlur=3;
    const dx=possessionIsLeft?132:388;
    ctx.fillText(String(c.down||'1st & 10').toUpperCase(),dx,canvasH-railH/2,118);
    ctx.restore();
  }

  const rbMarks={};
  function rbWatermarks(c){
    const want=c?.scorebug;
    const make=(id,style,build)=>{let e=rbMarks[id];if(!e){e=rbMarks[id]=build();e.id='rb8-wm-'+id;e.style.cssText='position:fixed;z-index:2147483000;pointer-events:none;'+style;document.body.appendChild(e);}return e;};
    const text=(html)=>()=>{const d=document.createElement('div');d.innerHTML=html;return d;};
    const b=make('bctv','top:16px;right:20px;width:150px;opacity:.9',()=>{const i=new Image();i.src='data:image/png;base64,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';return i;});
    const a=make('astra','top:16px;right:20px;color:#fff;opacity:.75;text-align:right;text-shadow:1px 1px 3px #000;font:900 17px/1 Arial,sans-serif',text('AD ASTRA<br><span style="font-size:23px">RADIO</span><br>NETWORK<br><span style="font-size:27px">SPORTS</span>'));
    const m=make('mix','top:12px;left:20px;color:#fff;opacity:.75;text-shadow:1px 1px 3px #000;font:900 16px/0.9 Arial,sans-serif',text('Mix<br><span style="font-size:52px;letter-spacing:-3px">96.7</span> <span style="font-size:11px">KMPK</span>'));
    b.style.display=want==='bctv'?'block':'none';
    a.style.display=m.style.display=want==='astra'?'block':'none';
  }
  function rbDrawCustom(kind){
    const c=state.current,ctx=state.ctx;if(!c||!ctx)return;
    const k=kind==='bctv'?960/1295:1920/2556;
    ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,1920,200);ctx.setTransform(k,0,0,k,0,0);
    const box=(x,y,w,h,col)=>{ctx.fillStyle=col;ctx.fillRect(x,y,w,h);};
    const txt=(v,x,y,size,col,max,al='center')=>{ctx.fillStyle=col;ctx.font='italic 900 '+size+'px "Arial Narrow",Arial,sans-serif';ctx.textAlign=al;ctx.textBaseline='middle';ctx.fillText(String(v),x,y,max);};
    const name=t=>String(t?.name||'TEAM').toUpperCase();
    const logo=(i,t,x,y,size)=>{const img=state.logos?.[i];const w=img&&(img.naturalWidth||img.width),h=img&&(img.naturalHeight||img.height);
      if(w){const z=Math.min(size*1.4/w,size/h);ctx.drawImage(img,x-w*z/2,y-h*z/2,w*z,h*z);}else{ctx.lineWidth=6;ctx.strokeStyle='#222';ctx.font='italic 900 '+size*.6+'px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.strokeText(name(t).slice(0,2),x,y,size);txt(name(t).slice(0,2),x,y,size*.6,'#fff',size);}};
    if(kind==='bctv'){
      [[c.away,0,0,0,295,295],[c.home,1,850,1000,1103,850]].forEach(([t,i,px,lx,sx])=>{
        const panel=i?(t?.color||'#d01018'):'#e9e9e9';
        box(i?850:0,0,445,113,panel);if(!i){box(295,0,150,113,'#fff');}
        logo(i,t,i?1150:150,52,100);
        box(i?1000:0,88,295,25,'#666');txt(name(t),i?1233:64,101,23,'#fff',112);
        const left=c.rbTimeouts?.[i]??3;for(let j=0;j<Math.min(3,left);j++)box((i?1008:124)+j*56,96,47,10,'#eee');
        txt(i?c.homeScore:c.awayScore,i?925:370,56,90,i?'#fff':'#000',140);
      });
      const homeBall=c.downPossession===1;box(445,0,405,62,homeBall?(c.home?.color||'#d01018'):'#ececec');box(445,62,405,51,'#161616');
      txt(c.down||'',647,32,48,homeBall?'#fff':'#111',390);txt(c.quarterText||'',555,89,34,'#ffe13a',110);
      txt('|',615,89,32,'#fff');txt(c.clock||'',735,89,40,'#fff',180);
    }else{
      box(0,62,350,90,'#e0242b');txt('8-Man Football',175,88,36,'#fff',330);txt(c.postseason?'State Playoffs':'Regular Season',175,124,36,'#fff',330);
      box(350,52,1412,110,'#263a8f');box(418,28,172,134,'#263a8f');
      txt('AD ASTRA',504,52,30,'#fff',160);txt('TV',504,113,95,'#fff',150);
      [[c.away,0,760,720,920],[c.home,1,1125,1105,1310]].forEach(([t,i,nx,lx,sx])=>{
        ctx.lineWidth=9;ctx.strokeStyle='#263a8f';ctx.font='italic 900 52px "Arial Narrow",Arial,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.strokeText(name(t),nx,30,330);
        txt(name(t),nx,30,52,'#fff',330);logo(i,t,lx+30,107,85);
        box(sx-60,76,126,66,'#000');txt(i?c.homeScore:c.awayScore,sx+3,110,58,'#fff',115);
      });
      box(1405,78,112,62,'#fff');txt(c.quarterText||'',1461,110,46,'#000',105);
      txt('QTR',1603,98,50,'#fff',150);txt((c.clock||'')+'  '+(c.down||''),1630,138,30,'#fff',250);
      txt('LIVE & FREE',2035,28,56,'#fff',320);box(2222,0,80,76,'#5b2d90');txt('Roku',2262,40,30,'#fff');box(2330,0,80,76,'#e62117');txt('▶',2370,40,36,'#fff');
      box(1762,78,794,74,'#fff');txt('ADASTRARADIO.COM',2159,117,58,'#263a8f',740);
    }
  }

  function draw(now = performance.now()) {
    if (!state.element || !state.ctx || !state.current) return;
    const selected = str(state.current.scorebug).toLowerCase();
    if (selected === 'bctv' || selected === 'astra') {
      rbDrawCustom(selected);
      return;
    }
    if (selected === 'kcmc') {
      drawKCMCFootball();
      return;
    }
    if (selected === 'hsfootball') {
      if (isRockHillsSnapshot(state.current)) drawRockHillsFootball();
      else drawHighSchoolFootball();
      return;
    }
    if (selected === 'cfp') {
      if (!state.cfp.loaded) return;
      advanceScoreRolls(now);
      cfp.draw(state, now, {makeCanvas, rgb, font, drawText, drawLogo, drawScore});
    } else if (selected === 'tnt' || selected === 'usa' || fcsStyle(selected)) {
      advanceScoreRolls(now);
      const colors=[state.current.away,state.current.home].map(collegePanelColor);
      const conferenceLogo=state.current.homeConference>0?leagueLogo(state.current.homeConference):null;
      const tools={makeCanvas,colors,drawScore,dither:nflDither,label:nflLabel,font,
        drawLogo,conferenceLogo,crest:nflCrest,arrow:nflPixelArrow};
      if (selected==='usa') usa.draw(state,now,tools,possessionStrip(now));
      else if (selected==='tnt') tnt.draw(state,now,tools);
      else fcs.draw(state,now,tools);
    } else if (selected === 'cw') drawCW(now);
    else if (selected === 'abc') drawABC(now);
    else if (selected === 'espn') drawESPN(now);
    else if (selected === 'nflespn') drawNFLESPN(now);
    else if (selected === 'nflfox') drawNFLFOX(now);
    else if (selected === 'nflnbc') drawNFLNBC(now);
    else if (selected === 'nfltnf') drawPrimeTNF(now);
    else if (selected === 'nflnetflix') drawNetflixNFL(now);
    else if (selected === 'fox') drawFOX(now);
    else if (selected === 'cbs') drawCBS(now);
    else if (selected === 'nbc') drawNBC(now);
    else state.element.style.display = 'none';
  }

  function getVisibleSize() {
    const selected = str(state.current?.scorebug).toLowerCase();
    if (selected === 'kcmc') return [960,104];
    if (selected === 'bctv') return [960,84];
    if (selected === 'astra') return [1920,122];
    if (selected === 'hsfootball') return isRockHillsSnapshot(state.current) ? [520,98] : [960,104];
    if (selected === 'cfp') return cfp.size;
    if (selected === 'tnt') return tnt.size;
    if (selected === 'usa') return usa.size;
    if (fcsStyle(selected)) return fcs.sizes[selected];
    if (selected === 'abc') return [ABC_RENDER_W, RENDER_H];
    if (selected === 'espn') return [ESPN_RENDER_W, RENDER_H];
    if (selected === 'nflespn') return [NFL_RENDER_W, RENDER_H];
    if (selected === 'nflnbc') return [NFL_NBC_W,NFL_NBC_H];
    if (selected === 'nfltnf') return [TNF_W,TNF_H];
    if (selected === 'nflnetflix') return [NETFLIX_W,NETFLIX_H];
    if (selected === 'nflfox') return [NFL_FOX_W, NFL_FOX_H];
    if (selected === 'fox') return [FOX_RENDER_W, FOX_RENDER_H];
    if (selected === 'cbs') return [CBS_RENDER_W, RENDER_H];
    if (selected === 'nbc') return [NBC_RENDER_W, NBC_CANVAS_H];
    return [RENDER_W, RENDER_H];
  }

  // SCOREBUG SIZE on the GAME DAY options page (mod/menus/settings.js):
  // 0 SMALL, 1 MEDIUM (the size this file always drew), 2 LARGE. It
  // multiplies the fitted size below, so each device keeps its own fit and
  // the three choices stay in the same proportion everywhere.
  const SIZE_FACTORS = [0.8, 1, 1.25];
  function sizeFactor() {
    try {
      const level = window.RBC27Settings?.level?.('scorebugSize');
      return SIZE_FACTORS[level] ?? 1;
    } catch (err) { return 1; }
  }

  function syncPosition(gameCanvas) {
    const rect = gameCanvas.getBoundingClientRect();
    if (!rect.width || !rect.height) { state.element.style.display = 'none'; return; }
    state.element.style.display = 'block';
    const [nativeWidth, nativeHeight] = getVisibleSize();
    // Let the browser downsample the higher-resolution backing store.
    // Keep position, mobile caps and the size setting in logical pixels.
    const isTNT=state.current.scorebug==='tnt';
    const isFCS=fcsStyle(state.current.scorebug);
    const density=isFCS?fcs.density:isTNT?tnt.density:state.current.scorebug==='usa'?usa.density:
      state.current.scorebug==='nbc'?2:hdNFL(state.current.scorebug)?NFL_HD_SCALE:1;
    state.element.style.imageRendering = /^(cfp|astra|bctv)$/.test(state.current.scorebug) || density>1 ? 'auto' : 'pixelated';
    if (state.element.width !== nativeWidth*density || state.element.height !== nativeHeight*density) {
      state.element.width = nativeWidth*density;
      state.element.height = nativeHeight*density;
      state.ctx = state.element.getContext('2d', { alpha: true });
      state.ctx.imageSmoothingEnabled = false;
    }
    // Mobile WebView: fit the scorebug to the *visible game*, not the canvas
    // backing-store pixels (which can be extremely large on high-DPI phones).
    const hasCoarsePointer = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    const touchMobile = hasCoarsePointer || (navigator.maxTouchPoints > 0 &&
      /Android|iPhone|iPad|iPod|Mobile|; wv\b/i.test(navigator.userAgent || ''));
    const viewport = window.visualViewport;
    const viewportWidth = viewport && viewport.width > 0 ? viewport.width : window.innerWidth;
    const viewportHeight = viewport && viewport.height > 0 ? viewport.height : window.innerHeight;
    if (state.current.scorebug === 'cfp' || state.current.scorebug === 'astra') {
      const width = viewportWidth || rect.width;
      const height = width * nativeHeight / nativeWidth;
      Object.assign(state.element.style, {
        left: (viewport?.offsetLeft || 0) + 'px', width: width + 'px', height: height + 'px',
        top: ((viewport?.offsetTop || 0) + (viewportHeight || rect.bottom) - height) + 'px'
      });
      return;
    }
    const usableWidth = Math.min(rect.width, viewportWidth || rect.width);
    const usableHeight = Math.min(rect.height, viewportHeight || rect.height);
    // Fit the new NFL panels to the same 84px bar as ESPN. On phones
    // use ESPN's fit for all three so a wider panel doesn't shrink the type.
    const panelHeight = NFL_PANEL_HEIGHT[state.current.scorebug];
    const panelScale = panelHeight ? RENDER_H / panelHeight : 1;
    const fitWidth = panelHeight ? NFL_RENDER_W : nativeWidth;
    let scale = Math.min(panelScale, rect.width / nativeWidth);
    if (isTNT || isFCS) {
      // Wide college strips need room for both school names.
      scale=Math.min(1, usableWidth*.76/nativeWidth, usableHeight*.12/nativeHeight);
    } else if (touchMobile) {
      scale = Math.min(scale, panelScale * Math.min(usableWidth * 0.38 / fitWidth,
        usableHeight * 0.13 / RENDER_H));
    }
    // Never wider than what is on screen, so LARGE cannot run off the edges.
    scale = Math.min(scale * sizeFactor(), usableWidth / nativeWidth);
    scale = Math.max(0.01, scale);
    const bugWidth = nativeWidth * scale;
    const bugHeight = nativeHeight * scale;
    const el = state.element.style;
    const visibleLeft = touchMobile ? Math.max(rect.left, 0) : rect.left;
    const visibleRight = touchMobile ? Math.min(rect.right, viewportWidth || rect.right) : rect.right;
    const centerX = visibleRight > visibleLeft ? (visibleLeft + visibleRight) / 2 : rect.left + rect.width / 2;
    if (str(state.current?.scorebug).toLowerCase() === 'fox') {
      // The logo wings are outside the centered main FOX bar.
      el.left = Math.round(centerX - bugWidth / 2) + 'px';
    } else {
      el.left = Math.round(centerX - bugWidth / 2) + 'px';
    }
    const visibleBottom = touchMobile ? Math.min(rect.bottom, viewportHeight || rect.bottom) : rect.bottom;
    el.top = Math.round(visibleBottom - bugHeight) + 'px';
    el.width = bugWidth.toFixed(2) + 'px';
    el.height = bugHeight.toFixed(2) + 'px';
  }

  function tick() {
    if (state.stopped || !state.element) return;
    // SIMPLE lets the game's native Draw GUI function render the black scorebar.
    if (simpleModeSelected()) {
      state.element.style.display = 'none';
      state.current = null;
      updateBroadcastWatermark(null);
      updateKCMCWatermark(null);
      resetScoreAnimations();
      return;
    }
    const gameCanvas = pickCanvas();
    const controller = instance(0x00000069);
    const manager = instance(0x00000062);
    // Career borrows an exhibition for practice, so the native flag stays off.
    const careerPractice = !window.RBC27.online() && window.RBC27CareerStart?.practice?.();
    if (!controller || !manager || manager.gmlgamepractice || careerPractice || !gameCanvas) {
      state.element.style.display = 'none';
      state.current = null;
      updateBroadcastWatermark(null);
      updateKCMCWatermark(null);
      state.matchup = '';
      state.fixtureRecords = null;
      resetScoreAnimations();
      return;
    }
    state.current = gameSnapshot(controller, manager);
    if (state.current) state.current.scorebug = window.RB8Media?.bug(state.current) || (isKCMCStateGame(state.current) ? 'kcmc' : 'hsfootball');
    if (state.current?.scorebug === 'gsn') { state.current.scorebug = 'hsfootball'; state.current.gsn = true; }
    else if (state.current && window.RB8Media?.bug(state.current) === 'hsfootball') state.current.gsn = false;
    updateBroadcastWatermark(state.current);
    updateKCMCWatermark(state.current);
    rbWatermarks(state.current);
    if (state.current && /^(bctv|astra|espn)$/.test(state.current.scorebug)) { mrpWatermark.style.display='none'; if (gsnWatermark) gsnWatermark.style.display='none'; }
    if (!state.current) {
      state.element.style.display = 'none';
      resetScoreAnimations();
      return;
    }
    const selectedStyle = str(state.current.scorebug).toLowerCase();
    if (selectedStyle !== 'cfp') state.cfp.fade = null;
    if (!possessionStripStyle(selectedStyle) || state.possessionStrip?.style!==selectedStyle) state.possessionStrip=null;
    if (selectedStyle !== 'hsfootball' && !fcsStyle(selectedStyle) && !['cw', 'abc', 'espn', 'fox', 'cbs', 'nbc', 'nflespn', 'nflfox', 'nflnbc', 'nfltnf', 'nflnetflix', 'cfp', 'tnt', 'usa', 'kcmc', 'bctv', 'astra'].includes(selectedStyle)) {
      state.element.style.display = 'none';
      updateBroadcastWatermark(null);
      updateKCMCWatermark(null);
      trackScoreChanges(state.current, performance.now());
      return;
    }
    // No art downloads during menu navigation or dynasty Continue.
    // In online mode the match bridge explicitly preloads this art; hide the
    // scoreboard until the entire native game has passed its two-peer ready
    // handshake, rather than painting over the full-screen loading overlay.
    if (selectedStyle !== 'hsfootball') startAssetsFor(selectedStyle);
    trackScoreChanges(state.current, performance.now());
    if(window.RBC27H2HGameplay?.suppressScorebug){
      state.element.style.display = 'none';
      updateBroadcastWatermark(null);
      updateKCMCWatermark(null);
      return;
    }
    // Avoid showing a blank or stale renderer before its art finishes loading.
    if (selectedStyle !== 'hsfootball' && ((selectedStyle === 'cfp' && !state.cfp.loaded) ||
        (selectedStyle === 'cw' && !state.cw.loaded) ||
        (selectedStyle === 'abc' && !state.abc.loaded) ||
        (selectedStyle === 'espn' && !state.espn.loaded) ||
        (selectedStyle === 'nflespn' && !state.nflespn.loaded) ||
        (selectedStyle === 'fox' && !state.fox.loaded) ||
        (selectedStyle === 'cbs' && !state.cbs.loaded))) {
      state.element.style.display = 'none';
      return;
    }
    const wasVisible = state.element.style.display === 'block';
    syncPosition(gameCanvas);
    if (SKIP_UNCHANGED_FRAMES) {
      // The displayed clock changes once per second. Avoid rebuilding 2D layers
      // 10 times per second on desktop as well as Android.
      // Keep every score-roll/possession/ticker animation at its normal speed.
      const animating = animationActive();
      const frameKey = JSON.stringify([
        state.matchup, state.current, state.ranks,
        state.logos.map(img => img ? img.src : ''),
        state.fontsReady,
        state.cw.loaded, state.abc.loaded, state.espn.loaded, state.nflespn.loaded,
        state.fox.loaded, state.cbs.loaded,
        state.element.width, state.element.height,
        state.element.style.width, state.element.style.height
      ]);
      if (wasVisible && !animating && frameKey === state.lastFrameKey) {
        requestRollFrame();
        return;
      }
      state.lastFrameKey = frameKey;
    }
    draw();
    requestRollFrame();
  }

  const overlay = document.createElement('canvas');
  overlay.width = RENDER_W;
  overlay.height = RENDER_H;
  overlay.id = 'rbc-scorebug';
  Object.assign(overlay.style, {
    position: 'fixed', left: '0px', top: '0px', width: '0px', height: '0px',
    zIndex: '2147483646', pointerEvents: 'none', display: 'none',
    userSelect: 'none', imageRendering: 'pixelated'
  });
  const attach = () => { if (!overlay.isConnected) (document.body || document.documentElement).appendChild(overlay); };
  attach();
  state.element = overlay;
  state.ctx = overlay.getContext('2d', { alpha: true });
  state.ctx.imageSmoothingEnabled = false;

  // The hub and Continue/load screens must not decode all six broadcasts
  // up front. Defer fonts/lookup and each art stack until a live game actually
  // selects that broadcast. One-time guards prevent duplicate requests.
  let scorebugCoreStarted = false;
  let scorebugLookupPromise = null;
  let scorebugFontsPromise = null;
  const scorebugStylePromises = new Map();
  function startAssetsFor(style) {
    if (!scorebugCoreStarted) {
      scorebugCoreStarted = true;
      scorebugLookupPromise = loadLookup();
      scorebugFontsPromise = loadFonts();
    }
    if (scorebugStylePromises.has(style)) return;
    const loaders = {
      cfp: async () => {
        try {
          await cfp.load(loadImage, imageToCanvas);
          state.cfp.loaded = true;
          state.cfp.loadError = '';
        } catch (err) {
          state.cfp.loadError = String(err);
          warn('CFP artwork unavailable:', err);
          // H2H's preparation loop retries failed downloads with backoff.
          if (window.RBC27.online()) throw err;
        }
        tick();
      },
      cw: loadCWAssets, abc: loadABCAssets, espn: loadESPNAssets,
      fox: loadFOXAssets, cbs: loadCBSAssets, nflespn: loadNFLESPNAssets
    };
    if (!Object.prototype.hasOwnProperty.call(loaders, style)) return;
    const pending = Promise.resolve().then(() => loaders[style]()).then(() => {
      if (!state[style]?.loaded)
        throw new Error(style.toUpperCase() + ' scorebug assets unavailable: ' +
          (state[style]?.loadError || 'missing required artwork'));
    });
    // Normal offline gameplay starts this without awaiting a promise.
    // A failed asset can be retried by online startup without reloading
    // or rebuilding the other successful broadcast graphics.
    scorebugStylePromises.set(style, pending);
    pending.catch(() => {
      if(scorebugStylePromises.get(style)===pending)
        scorebugStylePromises.delete(style);
    });
  }
  async function prepareOnlineMatch(style, awayUid, homeUid) {
    const selected = str(style).toLowerCase();
    const nfl=window.RBC27H2HGameplay?.nflVenue;
    const supported=nfl ? selected===window.RBC27H2HGameplay.nflScorebug &&
        nfl.away.uid===Number(awayUid) && nfl.home.uid===Number(homeUid) :
        ['rb','cw','abc','espn','fox','cbs','nbc','cfp','tnt','usa','flosports','swactv'].includes(selected);
    if (!supported)
      throw new Error('Unsupported online scorebug: ' + selected);
    if(selected==='rb')return {network:'rb',teams:[awayUid,homeUid].map(String),logos:false};
    startAssetsFor(selected);
    await Promise.all([scorebugLookupPromise, scorebugFontsPromise,
      scorebugStylePromises.get(selected)]);
    if (!nfl && !state.rows.size) {
      // Transient lookup failure must not be cached for an entire match.
      scorebugLookupPromise = loadLookup();
      await scorebugLookupPromise;
    }
    const ids = [awayUid,homeUid].map(String);
    const logos = await Promise.all(ids.map(async (uid,side) => {
      if (nfl) return window.RBC27FranchiseArt.logo(side ? nfl.home.name : nfl.away.name);
      const row = state.rows.get(uid);
      if (!row) throw new Error('Missing team data for online UID ' + uid);
      const filenames = logoCandidates({logo:row.logo});
      if (filenames.length !== 1)
        throw new Error('Missing canonical logo for ' + (row.name || uid));
      return loadTeamLogo(filenames[0]);
    }));
    if (logos.some(img => !(img.naturalWidth || img.width)))
      throw new Error('Online scoreboard team logo has no decoded pixels');
    return {network:selected,teams:ids,logos:true};
  }
  state.timer = setInterval(tick, UPDATE_MS);
  window.addEventListener('resize', tick);
  window.addEventListener('scroll', tick, { passive: true });

  function setForcedScorebug(value) {
    const next=value == null ? '' : str(value).toLowerCase();
    if ((next === 'cfp' && !window.RBC27.online()) ||
        (offlineNFL(next) && window.RBC27.online() && next!==window.RBC27H2HGameplay?.nflScorebug))
      return state.forcedScorebug || '(live game selection)';
    state.forcedScorebug = next;
    tick();
    if (state.forcedScorebug === 'espn' && !state.espn.loaded) {
      console.warn('[Scorebug] ESPN selected, but artwork not loaded:', state.espn.loadError || 'still loading');
    }
    if (state.forcedScorebug === 'cbs' && !state.cbs.loaded) {
      console.warn('[Scorebug] CBS selected, but artwork not loaded:', state.cbs.loadError || 'still loading');
    }
    return state.forcedScorebug || '(live game selection)';
  }

  window.RBCScorebug = {
    build: SCOREBUG_BUILD,
    get debug() { return state.debug; },
    set debug(value) { state.debug = !!value; },
    get active() { return !!state.current; },
    get matchup() { return state.matchup; },
    get forced() { return state.forcedScorebug || ''; },
    force(value) { return setForcedScorebug(value); },
    forceScorebug(value) { return setForcedScorebug(value); },
    clearForce() { return setForcedScorebug(''); },
    prepareOnlineMatch,
    inspect() {
      return {
        build: SCOREBUG_BUILD,
        canvasSize: [overlay.width, overlay.height],
        displaySize: [overlay.style.width, overlay.style.height],
        scorebugStyle: simpleModeSelected() ? 'simple' : 'rbc27',
        abcLayout: { sourceHeight: ABC_H, visibleHeight: RENDER_H, bufferWidth: ABC_RENDER_W, bufferHeight: RENDER_H,
          scoreCenters: [ABC_LAYOUT.awayScore, ABC_LAYOUT.homeScore].map(([l, r]) => (l + r) / 2),
          rollMillisecondsPerPoint: ABC_SCORE_STEP_MS },
        cwCornerMask: 'matches colors.png alpha',
        game: state.current,
        recordDiagnostics: state.recordDiagnostics,
        fixtureRecordEntries: state.fixtureRecords?.size ?? null,
        ranks: [...state.ranks],
        logoLoaded: state.logos.map(Boolean),
        rows: state.rows.size,
        cwLoaded: state.cw.loaded,
        cwAssets: state.cw.lastAssetNames,
        abcLoaded: state.abc.loaded,
        abcAssets: state.abc.lastAssetNames,
        espnLoaded: state.espn.loaded,
        espnAssets: state.espn.lastAssetNames,
        espnLoadError: state.espn.loadError,
        nflEspnLoaded: state.nflespn.loaded,
        nflEspnLoadError: state.nflespn.loadError,
        nflLayout: {sourceSize:[NFL_W,NFL_H],displaySize:[NFL_RENDER_W,RENDER_H]},
        foxLoaded: state.fox.loaded,
        foxAssets: state.fox.lastAssetNames,
        foxLoadError: state.fox.loadError,
        cbsLoaded: state.cbs.loaded,
        cbsAssets: state.cbs.lastAssetNames,
        cbsLoadError: state.cbs.loadError,
        nbcLoaded:true, nbcAssets:{}, nbcLoadError:'',
        nbcLayout: {sourceSize:[NBC_W,NBC_H], displaySize:[NBC_RENDER_W,RENDER_H],
          tickerCanvasHeight:NBC_CANVAS_H, tickerAboveMain:0,
          tickerTopSourceY:NBC_TICKER_Y, tickerScale:NBC_SCALE, awayTickerInset:0,
          tickerSourceSize:[NBC_TICKER_W,NBC_TICKER_H],
          ticker:state.possessionStrip?.style==='nbc'?{...state.possessionStrip}:{phase:'hidden'}},
        cbsLayout: {sourceSize:[CBS_W,CBS_H], displaySize:[CBS_RENDER_W,RENDER_H],
          recoloredCounts: state.cbs.recoloredCounts,
          centers:[(CBS_LAYOUT.awayScore[0]+CBS_LAYOUT.awayScore[1])/2,
            (CBS_LAYOUT.homeScore[0]+CBS_LAYOUT.homeScore[1])/2]},
        foxLayout: { mainSourceSize: [FOX_W, FOX_MAIN_H], mainDisplaySize: [FOX_MAIN_RENDER_W, RENDER_H],
          fullCanvasSize: [FOX_RENDER_W, FOX_RENDER_H], arrowsAtOriginalCoordinates: true,
          awayScoreCenter: (FOX_LAYOUT.awayScore[0] + FOX_LAYOUT.awayScore[1]) / 2 - FOX_X,
          homeScoreCenter: (FOX_LAYOUT.homeScore[0] + FOX_LAYOUT.homeScore[1]) / 2 - FOX_X },
        selectedRenderer: state.current?.scorebug || null,
        visible: state.element?.style.display === 'block',
        scorebugCanvasCount: document.querySelectorAll('canvas#rbc-scorebug').length,
        humanTeam: state.current?.humanTeam,
        humanTimeouts: state.current?.humanTimeouts,
        forcedScorebug: state.forcedScorebug,
        autoScorebug: selectedScorebug(instance(0x00000069)),
        allSecMatch: isAllSecMatch(instance(0x00000069)),
        matchupConferences: (() => {
          const controller = instance(0x00000069);
          return controller?.gmlteam?.map(team => ({
            uid: mapGet(team, 'uid'),
            name: mapGet(team, 'name'),
            conference: mapGet(team, 'conference')
          })) || [];
        })(),
        controllerScorebug: str(instance(0x00000069)?.gmlscorebug || ''),
        windowScorebug: str(window.scorebug || ''),
        broadcastSelector: window.RBCBroadcast || null,
        liveScorebug: str(instance(0x00000069)?.gmlscorebug || window.scorebug || ''),
        scoreRolls: state.scoreRolls.map(r => r && ({
          from: Math.floor(r.position),
          to: Math.min(r.target, Math.floor(r.position) + 1),
          target: r.target,
          position: r.position,
          remaining: r.target - r.position
        }))
      };
    },
    refresh() {
      state.fixtureRecords = null;
      state.matchup = '';
      state.cw.tintKey = '';
      state.abc.tintKey = '';
      state.espn.tintKey = '';
      state.nflespn.surface = null;
      state.espn.awayTintKey = '';
      state.espn.homeTintKey = '';
      state.espn.visualPossession = null;
      state.espn.fadeActive = false;
      state.fox.tintKey = '';
      state.fox.labelCache.clear();
      state.cbs.tintKey = '';
      state.nbc=null;
      resetScoreAnimations();
      tick();
    },
    destroy() {
      state.stopped = true;
      if(window.rb_scorebug_style===highSchoolNativeStyle)window.rb_scorebug_style=nativeScorebugStyle;
      cancelRollFrame();
      clearInterval(state.timer);
      window.removeEventListener('resize', tick);
      window.removeEventListener('scroll', tick);
      overlay.remove();
      if (window.RBCScorebug === this) delete window.RBCScorebug;
    }
  };

  window.forceScorebug = value => window.RBCScorebug?.force(value);
  console.info('[Scorebug]', SCOREBUG_BUILD, 'loaded (CW/ABC/ESPN/FOX/CBS/NBC/TNT/USA/FloSports/SWAC TV/NFL ESPN/NFL FOX/NFL NBC/Prime TNF/NFL Netflix)');
})();
