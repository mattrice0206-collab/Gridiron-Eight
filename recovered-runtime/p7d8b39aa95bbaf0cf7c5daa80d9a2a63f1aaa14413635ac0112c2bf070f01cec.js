/* Public fourth college subdivision. Keep native UIDs equal to list indices.
 * Old seasons retain their saved teams. Exhibition builds a fresh team list. */
(function (root) {
  'use strict';
  const R = root.RBC27;
  if (!R || root.RBC27D3) return;
  R.feature({id:'divisionIII', area:'dynasty', name:'Division III', default:true, online:'off'});
  // Keep pre-release files accessible without switching public users to an empty database.
  R.feature({id:'d3TestSaves', area:'dynasty', name:'D3 test saves', default:false, released:false, online:'off'});
  R.knobs('Test tools', [
    {key:'d3TestSaves', label:'Use separate D3 test saves', toggle:true, on:false, reload:true}
  ]);
  let enabled = false, testSaves = false, legacy = false, resolve;
  const ready = new Promise(done => {resolve = done;});
  const teams = new Map(), additions = Object.create(null);
  const available = () => enabled && !R.online();
  const active = () => available() && (!legacy || !!root.global?.rbCollegeExhibition);
  function setTeamCount(count) { legacy = count > 0 && count < 703; }
  const isUid = id => Number.isInteger(Number(id)) && id >= 459 && id <= 702;
  function append(name, text) {
    const extra = additions[name];
    // Shared metadata also serves Exhibition and the other save cards.
    const catalog = name === 'lookup.csv' || name === 'Conferences_CO.txt' || name === 'uniforms_default_CO.txt';
    if (!extra || !text || !(catalog ? available() : active())) return text;
    return text.replace(/[\r\n]+$/, '') + '\r\n' + extra + '\r\n';
  }
  function uniforms(t, snow) {
    const a = t.primary, b = t.secondary, w = 'FFFFFF', k = '000000';
    // D2's nine parts per uniform, five authored sets, seven unused slots.
    return [t.uid, t.name, t.tla,
      a,w,b,a,b,a,b,a,a, a,w,b,w,a,w,a,w,w,
      w,a,a,b,a,b,a,b,b, k,a,a,k,a,k,a,k,k, b,a,a,w,b,w,b,w,w,
      ...Array(63).fill(''), 0,45,snow,a].join('\t');
  }
  function install(conferences, rows, postseason) {
    enabled = R.on('divisionIII');
    testSaves = !!root.RBC27Knobs?.debug && R.on('d3TestSaves');
    if (!enabled) { resolve(); return; }
    const tables = {'Teams_CO.txt':[], 'Conferences_CO.txt':[], 'uniforms_default_CO.txt':[],
      'lookup.csv':[], 'Competitions_CO.txt':[], 'Rounds_CO.txt':postseason['Rounds_CO.txt']};
    for (const [id, code, name] of conferences) {
      const finish = id === 89 ? 'no_completion' : id === 84 || id === 85 ? 'champ' : 'end_season';
      tables['Conferences_CO.txt'].push([id,name,code,'D3','Not Used',4,1,1,'D3',name,id===89?0:1,finish].join('\t'));
      tables['Competitions_CO.txt'].push([200+id,name,id,0,1,'tb',1,0,'','','','','','','','std','','','none','','none','none','none','',''].join('\t'));
    }
    tables['Competitions_CO.txt'].push(...postseason['Competitions_CO.txt']);
    for (const [uid,name,mascot,tla,state,conference,primary,secondary,field] of rows) {
      if (uid !== teams.size + 459) throw Error('Non-contiguous D3 team: '+uid);
      const logo = 'D3-'+uid+'.png';
      const t = {uid,name,mascot,tla,state,conference,primary,secondary,field,logo};
      teams.set(uid,t);
      const snow = /^(AL|AR|CA|GA|LA|MS|NC|TN|TX)$/.test(state) ? 0 : 35;
      const a = '$'+primary.toLowerCase(), b = '$'+secondary.toLowerCase();
      // Same starting rating cycle as D2 (UID 299 onward). The roster owner
      // then scales each school's procedural players to that baseline.
      tables['Teams_CO.txt'].push([uid,name,tla,conference,0,1,0,a,a,a,b,2+uid%4,2+uid%3,
        0,0,0,0,45,snow,0,-1,0,0,state,'y:1:0000'].join('\t'));
      tables['uniforms_default_CO.txt'].push(uniforms(t,snow));
      tables['lookup.csv'].push([uid,name,field || '','',logo,primary,mascot,'',secondary,''].join('\t'));
    }
    for (const key of Object.keys(tables)) additions[key] = tables[key].join('\r\n');
    // Extend only fresh native college data reads. Leave saved games, the
    // original files and the online lobby's independent database untouched.
    const open = root.file_text_open_read;
    root.file_text_open_read = function (path) {
      const handle = open.apply(this,arguments);
      const match = /^(?:html5game\/)?v2\/([^/?]+\.txt)$/i.exec(String(path));
      if (handle >= 0 && match && additions[match[1]] && available()) {
        const file = root._bG._E5(handle);
        file._2G = append(match[1],file._2G);
      }
      return handle;
    };
    resolve();
  }
  root.RBC27D3 = {active, enabled:()=>enabled, testSaves:()=>testSaves, setTeamCount, isUid, ready, install,
    team:id => active() ? teams.get(Number(id)) || null : null,
    appendLookup:text => append('lookup.csv',text)};
})(window);

