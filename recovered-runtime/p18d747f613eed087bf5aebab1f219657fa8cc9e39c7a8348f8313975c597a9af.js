/* D3 plays its own regular season. Keep the D1/D2 generator, its
 * crossover games and its random stream independent of the debug catalog. */
(function (root) {
  'use strict';
  const api = root.RBC27Schedule;
  if (!api || api.d3Games) return;

  function build(input, season, seed, attempt) {
    let state = (Number(seed) ^ Math.imul(season, 48271) ^ Math.imul(attempt+1,2654435761)) >>> 0;
    function random() {
      state = (Math.imul(state,1664525) + 1013904223) >>> 0;
      return state / 4294967296;
    }
    const teams = input.map(t => ({id:t.id, conf:Number(t.conference), state:t.state,
      left:Number(t.conference) === 76 ? 9 : 10, opponents:new Set(), games:[], weeks:new Map()}));
    const groups = new Map(), games = [];
    for (const a of teams) {
      if (!groups.has(a.conf)) groups.set(a.conf, []);
      groups.get(a.conf).push(a);
    }
    function pair(a,b) {
      const game = {a,b, conference:a.conf===b.conf};
      games.push(game);
      a.left--; b.left--;
      a.opponents.add(b); b.opponents.add(a);
      a.games.push(game); b.games.push(game);
    }
    // Round robin except the twelve-school PAC. Rotate one omitted
    // perfect matching there so each team still has ten league opponents.
    for (const group of groups.values()) {
      const n = group.length;
      for (let i=0;i<n;i++) for (let j=i+1;j<n;j++) {
        if (n===12 && (j===11 ? i : (6*(i+j))%11) === (season-1)%11) continue;
        pair(group[i],group[j]);
      }
    }
    // Fill the remaining degrees, starting with the independent. Match
    // high-demand teams first, favoring in-state trips and avoiding repeats.
    let left = teams.filter(t => t.left > 0);
    while (left.length) {
      left.forEach(t => {t.tie=random();});
      left.sort((a,b) => b.left-a.left || a.tie-b.tie);
      const a = left[0];
      const choices = left.filter(b => b.conf!==a.conf && !a.opponents.has(b));
      if (choices.length<a.left) return null;
      choices.sort((b,c) => c.left-b.left || Number(c.state===a.state)-Number(b.state===a.state) || c.tie-b.tie);
      const count=a.left;
      for (let i=0;i<count;i++) pair(a,choices[i]);
      left = left.filter(t => t.left>0);
    }
    // Fill common open dates first. If two schools share no open date,
    // swap the dates along an alternating path of already booked games.
    // Stop if it would take the other school's open date.
    const weeks = [4,5,6,7,8,9,10,11,12,13,3,14,2,1];
    function book(g,week) {
      g.week=week;
      g.a.weeks.set(week,g);g.b.weeks.set(week,g);
    }
    function alternate(a,b) {
      for(const x of weeks) if(!a.weeks.has(x)){
        for(const y of weeks) if(!b.weeks.has(y)){
          const path=[];
          let t=a, w=y;
          while(t.weeks.has(w)){
            const g=t.weeks.get(w);
            path.push(g);
            t=g.a===t?g.b:g.a;
            w=w===x?y:x;
          }
          if(t===b)continue;
          for(const g of path){g.a.weeks.delete(g.week);g.b.weeks.delete(g.week);}
          for(const g of path)book(g,g.week===x?y:x);
          return y;
        }
      }
      return 0;
    }
    for (const g of games) g.tie=random();
    games.sort((a,b) => Number(a.conference)-Number(b.conference) || a.tie-b.tie);
    for (const g of games) {
      const free = weeks.filter(w=>!g.a.weeks.has(w)&&!g.b.weeks.has(w));
      const week = free.length ? free[Math.floor(random()*Math.min(free.length, g.conference?5:3))]
        : alternate(g.a,g.b);
      if (!week) return null;
      book(g,week);
    }
    // Orient trails starting at odd-degree teams. Each ten-game team
    // hosts five times, each nine-game team four or five times.
    for (;;) {
      let a=teams.find(t=>t.games.length%2) || teams.find(t=>t.games.length);
      if(!a)break;
      while (a.games.length) {
        const g=a.games.splice(Math.floor(random()*a.games.length),1)[0];
        const b=g.a===a?g.b:g.a;
        b.games.splice(b.games.indexOf(g),1);
        g.home=a.id;g.away=b.id;
        a=b;
      }
    }
    return games.map(g=>({home:g.home,away:g.away,week:g.week,conference:g.conference,
      kind:g.conference?'conference':'ooc',neutral:false,day:'Saturday',midweek:false}));
  }
  function d3Games(input,season,seed) {
    for (let i=0;i<64;i++) {
      const games=build(input,Number(season)||1,seed,i);
      if (games) return games;
    }
    throw Error('Could not fill Division III schedules');
  }
  const generate=api.generate;
  api.d3Games=d3Games;
  api.generate=function(input,season,seed,options) {
    if (!root.RBC27D3?.active() || !Array.isArray(input)) return generate.apply(this,arguments);
    const d3=input.filter(t=>Number(t.tier)===4 && Number(t.active)!==0);
    if (!d3.length) return generate.apply(this,arguments);
    const result=generate.call(this,input.filter(t=>Number(t.tier)!==4),season,seed,options);
    const games=d3Games(d3,season,seed);
    result.games=result.games.concat(games).sort((a,b)=>a.week-b.week||a.home-b.home);
    result.teamCount+=d3.length;
    result.d3Games=games.length;
    result.report.count=result.teamCount;
    result.report.games=result.games.length;
    return result;
  };
})(globalThis);

