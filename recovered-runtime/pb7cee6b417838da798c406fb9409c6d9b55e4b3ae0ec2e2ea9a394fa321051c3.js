/* Division III postseason. Rounds_CO owns the six-round bracket, its rewards
 * and all 39 fixtures. The 29 conference bids and 11 at-large places use
 * native conference standings and the game's own D3 poll. Selection week
 * is 16, after the week 15 SCAC and SCIAC championship games. */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27D3Playoffs) return;
  const R = root.RBC27, ID = 4200, TITLES = {84: 7200, 85: 7201};
  const SIZE = 40, FIRST_WEEK = 16;
  const get = (f, key) => root.ds_map_find_value(f, key);
  const val = (f, key) => Number(get(f, key));
  const teamId = row => Number(row?.gmluid);
  const master = () => R.master();
  const active = m => !!(m && !m.rbHS && root.RBC27D3?.active());

  // Add only the D3 cases to the existing college/HS scripts. Keep numeric
  // GameMaker calls and named calls on the same version of each script.
  function layer(name, make) {
    const key = 'gml_Script_' + name, old = root[key];
    if (typeof old !== 'function') return;
    root[key] = make(old);
    const scripts = root.JSON_game?.Scripts;
    if (Array.isArray(scripts)) scripts.forEach((fn, i) => {
      if (fn === old) scripts[i] = root[key];
    });
    R.layer(name, 'dynasty/d3-playoffs', old);
  }

  // Index native fixture handles, not their scores. The simulator updates
  // these maps in place, including after a user-played game.
  let index;
  function bracket(m) {
    const list = m.gmlschedule, size = root.ds_list_size(list);
    if (index && index.m === m && index.year === m.gmlyear &&
        index.list === list && index.size === size && index.teams === m.gmlteamlist) return index;
    const games = new Map(), titles = new Map();
    for (let i = 0; i < size; i++) {
      const f = root.ds_list_find_value(list, i), cid = val(f, 'cid');
      if (cid === ID) games.set(String(get(f, 'mid')), f);
      if (cid === 7200 || cid === 7201) titles.set(cid, f);
    }
    index = {m, year: m.gmlyear, list, size, teams: m.gmlteamlist, games, titles};
    return index;
  }
  function winner(f) {
    if (f == null) return -1;
    const a = val(f, 'away_score'), h = val(f, 'home_score');
    return a >= 0 && h >= 0 && a !== h ? val(f, a > h ? 'away_team' : 'home_team') : -1;
  }
  // A save contains every original seed exactly once among rounds 1 and 2,
  // even after a school advances. Reuse those assignments after loading.
  function savedSeeds(b) {
    const seeds = Array(SIZE).fill(-1);
    for (const f of b.games.values()) {
      if (val(f, 'week') > 17) continue;
      for (const side of ['home', 'away']) {
        const match = /^tm:pool:(\d+)$/.exec(get(f, side + '_src'));
        if (match) seeds[Number(match[1]) - 1] = val(f, side + '_team');
      }
    }
    return seeds.every(uid => uid >= 0) && new Set(seeds).size === SIZE ? seeds : [];
  }
  function select(m, b) {
    if (m.gmlweek < FIRST_WEEK || !m.gmlsubdiv_data?.[4]) return [];
    if (b.seeds) return b.seeds;
    const saved = savedSeeds(b);
    if (saved.length) return (b.seeds = saved);
    root.gml_Script_s_subdivision_update_rankings(m, m, 4);
    const rows = root.yyInst(m, m, m.gmlsubdiv_data[4]).gmlrankings || [];
    const ranked = [], eligible = new Set(), picked = new Set();
    const year = Number(m.gmlstart_year) + Number(m.gmlyear);
    for (const ref of rows) {
      const row = root.yyInst(m, m, ref), id = teamId(row), school = root.RBC27D3.team(id);
      if (!school || eligible.has(id) || root.RBC27PostseasonPool?.neverPlayed(row)) continue;
      // Reclassification restrictions on the 2026 field.
      if (year === 2026 && /^(Azusa Pacific|Saint Francis(?: \(PA\))?)$/i.test(school.name)) continue;
      ranked.push(id);
      eligible.add(id);
    }
    // Conference 89 holds the independent(s), eligible only at large.
    for (let conf = 60; conf <= 88; conf++) {
      const title = b.titles.get(TITLES[conf]);
      const champion = winner(title);
      if (title != null && champion < 0) return [];
      if (eligible.has(champion)) {
        picked.add(champion);
        continue;
      }
      root.gml_Script_s_competition_update_standings(m, m, conf, 0);
      const table = root.gml_Script_s_get_competition(m, m, 200 + conf);
      const standings = root.yyInst(m, m, table).gmlstandings || [];
      for (const ref of standings) {
        const id = teamId(root.yyInst(m, m, ref));
        if (eligible.has(id)) { picked.add(id); break; }
      }
    }
    for (const id of ranked) {
      if (picked.size >= SIZE) break;
      picked.add(id);
    }
    if (picked.size !== SIZE) return [];
    return (b.seeds = ranked.filter(id => picked.has(id)));
  }
  layer('s_reset_competitions_and_subdivisions_pools_and_rankings', native => function () {
    index = null;
    return native.apply(this, arguments);
  });
  // Resolve both tags against THIS competition. FCS and D2 reuse the same
  // match numbers and the engine's unqualified m_win search starts at FCS.
  layer('s_get_team_from_tag', native => function (inst, other, src, list, pass, f) {
    if (f == null || f === -4 || val(f, 'cid') !== ID || !active(master()))
      return native.apply(this, arguments);
    if (Number(pass) > 1) return -4;
    const m = master(), b = bracket(m);
    if (src.startsWith('tm:pool:')) return select(m, b)[Number(src.slice(8)) - 1] ?? -1;
    if (src.startsWith('tm:m_win:')) return winner(b.games.get(src.slice(9)));
    return native.apply(this, arguments);
  });
  function national(f) {
    return f != null && f !== -4 && val(f, 'cid') === ID && active(master());
  }
  layer('s_is_fix_on_neutral_ground', native => function (inst, other, f) {
    return national(f) ? get(f, 'cat') === 'f' : native.apply(this, arguments);
  });
  layer('s_schedule_move_better_team_to_home_slot', native => function (inst, other, f) {
    if (!national(f)) return native.apply(this, arguments);
    const a = val(f, 'away_team'), h = val(f, 'home_team');
    if (a < 0 || h < 0) return;
    const m = master(), seeds = select(m, bracket(m));
    if (seeds.indexOf(a) >= 0 && seeds.indexOf(a) < seeds.indexOf(h)) {
      for (const key of ['team', 'src']) root.gml_Script_s_map_swap(inst, other, f, 'home_' + key, 'away_' + key);
    }
  });

  // Native advancing-team messages support eight lines. Use two pages for
  // the round of 32 and include the human result alongside simulated games.
  layer('s_postseason_results', native => function (inst, other, week) {
    const results = native.apply(this, arguments), m = master();
    if (!Array.isArray(results) || week < FIRST_WEEK || week > 20 || !active(m)) return results;
    const names = [];
    for (const f of bracket(m).games.values()) {
      if (val(f, 'week') !== Number(week)) continue;
      const id = winner(f);
      if (id >= 0) names.push(root.gml_Script_s_get_team_name_by_id(inst, other, id));
    }
    if (!names.length) return results;
    for (let i = results.length - 1; i >= 0; i--)
      if (Number(results[i].gmlcomp_id) === ID) results.splice(i, 1);
    const round = ['ROUND OF 32', 'ROUND OF 16', 'QUARTERFINALS', 'SEMIFINALS', 'STAGG BOWL'][week - FIRST_WEEK];
    const ctor = root.gml_Script____struct___151_s_create_postseason_result_gml_GlobalScript_s_college_postseason;
    for (let i = 0; i < names.length; i += 8) {
      const suffix = names.length > 8 ? ' (' + (1 + i / 8) + '/2)' : '';
      results.push(root.__yy_gml_object_create(inst, root.__yy_method(inst, ctor), 'std', ID,
        'D3 - ADVANCING TO THE ' + round + suffix, names.slice(i, i + 8).join('\n'), '', 998));
    }
    return results;
  });

  // The stock yearbook only defines five rounds. Scope the first three
  // labels to a D3 season so a first-round exit never prints a missing key.
  let d3History = false;
  layer('s_draw_history_lines_college_gml_Object_obj_hof_history_Draw_64', native => function (inst, other, i) {
    const m = master();
    if (!active(m)) return native.apply(this, arguments);
    const row = root.ds_list_find_value(m.gmlhistory, i);
    d3History = get(row, 'subdivision') === 'D3';
    try { return native.apply(this, arguments); }
    finally { d3History = false; }
  });
  layer('s_co_str', native => function (inst, other, key) {
    if (d3History) {
      if (key === 'ui_ReachRoundShort6') return 'Round 1';
      if (key === 'ui_ReachRoundShort5') return 'Round 2';
      if (key === 'ui_ReachRoundShort4') return 'Round 3';
      if (key === 'ui_Ranked') return 'D3 ' + native.apply(this, arguments);
      if (key === 'ui_ChampRunnerUp') return 'D3 ' + native.apply(this, arguments);
    }
    return native.apply(this, arguments);
  });

  // Append pages after D2. Its draw routine already leaves later pages
  // blank except for the native panel frame and page navigation.
  const headings = ['FIRST ROUND', 'BRACKET 1', 'BRACKET 2', 'BRACKET 3', 'BRACKET 4', 'FINAL FOUR'];
  function pageFor(b, uid, week) {
    if (week >= 20) return 5;
    let page = week <= FIRST_WEEK ? 0 : 1;
    for (const [mid, f] of b.games) {
      if (val(f, 'home_team') !== uid && val(f, 'away_team') !== uid) continue;
      const [round, n] = mid.split('.').map(Number);
      if (round === 6 && week === FIRST_WEEK) return 0;
      if (round <= 5 && round >= 3) page = Math.ceil(n / Math.pow(2, round - 3));
    }
    return page;
  }
  layer('s_co_schedule_init', native => function (panel, other) {
    if (panel) panel.gmlD3Bracket = null;
    const result = native.apply(this, arguments), m = master();
    if (Number(panel?.gml_mode) !== 3 || Number(panel.gml_week) < FIRST_WEEK || !active(m)) return result;
    const b = bracket(m);
    if (!b.games.size) return result;
    panel.gmlD3Bracket = b.games;
    panel.gmlD3First = Number(panel.gml_max_page) + 1;
    panel.gml_max_page = panel.gmlD3First + headings.length - 1;
    if (root.RBC27D3.team(Number(m.gmlmyteam_id)) && m.gmlweek >= FIRST_WEEK)
      panel.gml_page = panel.gmlD3First + pageFor(b, Number(m.gmlmyteam_id), Number(panel.gml_week));
    root.gml_Script_s_co_schedule_refresh(panel, other);
    return result;
  });
  function page(panel) {
    return panel?.gmlD3Bracket ? panel.gml_page - panel.gmlD3First : -1;
  }
  layer('s_co_schedule_refresh', native => function (panel) {
    const result = native.apply(this, arguments), p = page(panel);
    if (p >= 0) panel.gmltitle = 'D3 ' + headings[p] + ' (' + (panel.gml_page + 1) + '/' + (panel.gml_max_page + 1) + ')';
    return result;
  });
  function draw(panel, other, p) {
    const text = (x, y, str) => root.gml_Script_draw_hd_text(panel, other, panel.x + x, panel.y + y, String(str));
    const me = Number(master().gmlmyteam_id);
    function team(x, y, id) {
      if (!(id >= 0)) { text(x, y, 'TBD'); return; }
      const logo = root.RBC27TeamCards?.logoForUid(id);
      if (logo?.width && logo.height) {
        const scale = Math.min(19 / logo.width, 16 / logo.height);
        root.draw_sprite_ext(panel, logo.sprite, 0, panel.x + x - scale * logo.width / 2,
          panel.y + y - 6 - scale * logo.height / 2, scale, scale, 0, 16777215, 1);
      }
      if (me === id) root.draw_set_color(0x4291ae);
      text(x, y + (logo ? 7 : 0), root.RBC27D3.team(id)?.tla || id);
      if (me === id) root.draw_set_color(16777215);
    }
    function match(x, y, round, n) {
      const f = panel.gmlD3Bracket.get(round + '.' + String(n).padStart(2, '0'));
      if (f == null) return;
      team(x - 39, y, val(f, 'away_team'));
      team(x + 39, y, val(f, 'home_team'));
      const a = val(f, 'away_score'), h = val(f, 'home_score');
      text(x, y, a >= 0 && h >= 0 ? a + '-' + h : 'VS');
    }
    const align = root.draw_get_valign(), color = root.draw_get_color();
    root.draw_set_valign(1);
    root.draw_set_color(16777215);
    try {
      if (p === 0) {
        text(210, 16, 'SEEDS 1-24 RECEIVE A BYE');
        for (let i = 0; i < 8; i++) match(i < 4 ? 105 : 315, 37 + i % 4 * 28, 6, i + 1);
      } else if (p < 5) {
        text(70, 16, 'ROUND OF 32'); text(210, 16, 'ROUND OF 16'); text(350, 16, 'QUARTERFINAL');
        for (let i = 0; i < 4; i++) match(70, 37 + i * 28, 5, (p - 1) * 4 + i + 1);
        match(210, 51, 4, p * 2 - 1); match(210, 107, 4, p * 2);
        match(350, 79, 3, p);
      } else {
        text(105, 18, 'SEMIFINALS'); text(315, 18, 'STAGG BOWL');
        match(105, 52, 2, 1); match(105, 106, 2, 2); match(315, 79, 1, 1);
        text(315, 114, 'SALEM, VA');
      }
    } finally {
      root.draw_set_valign(align);
      root.draw_set_color(color);
    }
  }
  layer('s_co_schedule_draw_gui', native => function (panel, other) {
    const p = page(panel);
    if (p < 0) return native.apply(this, arguments);
    const show = panel.gml_show_bracket;
    panel.gml_show_bracket = false;
    try { native.apply(this, arguments); } finally { panel.gml_show_bracket = show; }
    draw(panel, other, p);
  });
  root.RBC27D3Playoffs = {
    inspect() {
      const m = master();
      if (!active(m) || m.gmlschedule == null) return null;
      const b = bracket(m);
      return {games: b.games.size, titles: b.titles.size, seeds: savedSeeds(b), champion: winner(b.games.get('1.01'))};
    }
  };
})(typeof window !== 'undefined' ? window : null);
