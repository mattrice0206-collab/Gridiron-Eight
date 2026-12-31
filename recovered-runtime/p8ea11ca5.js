/* HS dynasty only: game recaps, Kansas 8-Man headlines, pregame slides. */
(function(root){
'use strict';
var R=root.RBC27; if(!R)return;
function M(){var m=R.master();return m&&m.rbHS&&!m.gmlqb_mode&&!root.global.gmlexhibition&&!R.online()?m:null;}
function get(t,k){return root.ds_map_find_value(t,k);}
function items(l){var a=[],i,n=root.ds_list_size(l);for(i=0;i<n;i++)a.push(root.ds_list_find_value(l,i));return a;}
function team(m,id){return root.ds_list_find_value(m.gmlteamlist,Number(id));}
function nm(m,id){var t=team(m,id);return t?String(get(t,'name')):'TBD';}
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return '&#'+c.charCodeAt(0)+';';});}
function games(m){return items(m.gmlschedule).map(function(f){return {week:+get(f,'week'),h:+get(f,'home_team'),a:+get(f,'away_team'),hs:Number(get(f,'home_score')),as:Number(get(f,'away_score'))};});}
function done(g){return g.hs>=0&&g.as>=0;}
function has(g,id){return g.h===id||g.a===id;}
function reg(m){return m.rbHS.regularWeeks||10;}
function record(G,id){var w=0,l=0;G.forEach(function(g){if(!done(g)||!has(g,id)||g.hs===g.as)return;(g.h===id)===(g.hs>g.as)?w++:l++;});return w+'-'+l;}
function roster(m,id){try{var r=JSON.parse(String(get(team(m,id),'rb_dynasty_roster')));return Array.isArray(r)?r:[];}catch(e){return [];}}
function line(s){s=s||{};var o=[];
 if(s.attempts&&s.yards!=null)o.push((s.complete||0)+'/'+s.attempts+', '+(s.yards||0)+' pass yds, '+(s.touchdowns||0)+' TD, '+(s.int||0)+' INT');
 else if(s.yards)o.push((s.complete||0)+' rec, '+s.yards+' yds, '+(s.touchdowns||0)+' TD');
 if(s.rush_attempts)o.push((s.rush_yards||0)+' rush yds, '+(s.rush_touchdowns||0)+' TD');
 if(s.tackles)o.push(s.tackles+' tkl');if(s.sacks)o.push(s.sacks+' sack');return o.join('; ');}
function top(list,pick){return ['yards','rush_yards','tackles'].map(function(k){
 var b=null;list.forEach(function(p){var s=pick(p);if(s&&s[k]>0&&(!b||s[k]>pick(b)[k]))b=p;});
 return b?({yards:'Air',rush_yards:'Ground',tackles:'Defense'})[k]+': '+b.name+' ('+line(pick(b))+')':null;}).filter(Boolean);}
function score(m,g){var hw=g.hs>g.as;return nm(m,hw?g.h:g.a)+' '+Math.max(g.hs,g.as)+', '+nm(m,hw?g.a:g.h)+' '+Math.min(g.hs,g.as);}
function recap(m,G,g){
 var me=+m.gmlmyteam_id,o=g.h===me?g.a:g.h,my=g.h===me?g.hs:g.as,th=g.h===me?g.as:g.hs,d=my-th;
 var same=get(team(m,me),'conference')===get(team(m,o),'conference');
 var head=nm(m,me)+(d>0?(d>=30?' rolls past ':d<=8?' edges ':' beats '):d<0?(d<=-30?' routed by ':d>=-8?' falls just short against ':' loses to '):' ties ')+nm(m,o);
 var meant=g.week>reg(m)?(d>0?'Survive and advance: the playoff run continues.':'The season ends in the playoffs.'):
  same?(d>0?'A district win that helps the playoff push.':'A district loss that hurts playoff seeding.'):'A non-district game that shapes momentum and record.';
 var st=top(roster(m,me),function(p){var x=p.lastGame;return x&&x.week===g.week&&x.year===+m.gmlyear?x.stats:null;});
 return '<h3>Week '+g.week+': '+esc(head)+'</h3><p>'+esc(score(m,g))+'. '+meant+' Record: '+record(G,me)+'.</p>'+(st.length?'<p>'+st.map(esc).join('<br>')+'</p>':'');}
function headlines(m,G){
 var d=G.filter(done);if(!d.length)return '<p>No games played yet.</p>';
 var w=Math.max.apply(null,d.map(function(g){return g.week;})),W=d.filter(function(g){return g.week===w;});
 function best(f){return W.slice().sort(function(a,b){return f(b)-f(a);})[0];}
 var out=[['Blowout of the week',best(function(g){return Math.abs(g.hs-g.as);})],['Thriller',best(function(g){return -Math.abs(g.hs-g.as);})],['Shootout',best(function(g){return g.hs+g.as;})]]
  .map(function(x){return '<p><b>'+x[0]+':</b> '+esc(score(m,x[1]))+'</p>';});
 var un=[],i;for(i=32;i<=m.gmlmax_team_id;i++){var r=record(G,i).split('-');if(+r[0]>=3&&r[1]==='0')un.push(nm(m,i)+' ('+r.join('-')+')');}
 if(un.length)out.push('<p><b>Still unbeaten:</b> '+esc(un.join(', '))+'</p>');
 return '<h3>Week '+w+' around 8-Man Kansas</h3>'+out.join('');}
function slides(m,G,g){
 var both=[g.a,g.h],S=[];
 function add(title,f){S.push('<h3>'+title+'</h3>'+both.map(function(id){return '<h4>'+esc(nm(m,id))+' ('+record(G,id)+')</h4>'+f(id);}).join(''));}
 function rows(a){return a.length?'<p>'+a.map(esc).join('<br>')+'</p>':'<p>None yet.</p>';}
 add('Schedules',function(id){return rows(G.filter(function(x){return has(x,id);}).sort(function(a,b){return a.week-b.week;}).map(function(x){return 'Wk '+x.week+' '+(x.h===id?'vs ':'at ')+nm(m,x.h===id?x.a:x.h)+(done(x)?' '+(x.h===id?x.hs+'-'+x.as:x.as+'-'+x.hs):'');}));});
 add('Stat leaders',function(id){return rows(top(roster(m,id),function(p){return p.stats;}));});
 add('Seniors',function(id){return rows(roster(m,id).filter(function(p){return p.classYear===4||(!p.classYear&&p.age>=21);}).map(function(p){return p.name+' '+(p.pos||p.role||'');}));});
 add('District standings',function(id){var c=get(team(m,id),'conference'),a=[],i;for(i=32;i<=m.gmlmax_team_id;i++)if(get(team(m,i),'conference')===c){
   var D=G.filter(function(x){return x.week<=reg(m)&&get(team(m,x.h),'conference')===c&&get(team(m,x.a),'conference')===c;});a.push({n:nm(m,i),d:record(D,i),o:record(G,i)});}
  a.sort(function(x,y){var p=x.d.split('-'),q=y.d.split('-');return (q[0]-q[1])-(p[0]-p[1]);});
  return rows(a.map(function(t,i){return (i+1)+'. '+t.n+' '+t.d+' district, '+t.o+' overall';}));});
 if(g.week>reg(m)){
  var tier=function(id){var r=m.rbHS.regions[get(team(m,id),'conference')-500];return r&&r.tier;},t=tier(+m.gmlmyteam_id);
  var P=G.filter(function(x){return x.week>reg(m)&&tier(x.h)===t;}).sort(function(a,b){return a.week-b.week;}),wk=0;
  S.push('<h3>Playoff bracket</h3>'+P.map(function(x){var h=x.week!==wk?'<h4>Week '+(wk=x.week)+'</h4>':'';return h+'<div>'+esc(done(x)?score(m,x):nm(m,x.a)+' at '+nm(m,x.h))+'</div>';}).join(''));}
 return S;}
var box=null;
function close(){if(box){box.remove();box=null;}}
function el(tag,cls,css,html){var e=document.createElement(tag);e.className=cls;e.style.cssText=css;if(html)e.innerHTML=html;return e;}
function px(n){return 'calc(var(--rbc-gp)*'+n+')';}
function show(pages,label){
 var U=root.RBC27UI;if(U&&U.install)U.install();close();var i=0,x=null;
 box=el('div','rbc-ui-screen','display:flex;z-index:99999');
 var st=el('div','rbc-ui-stage','');box.appendChild(st);
 var body=el('div','rbc-ui-frame','position:absolute;left:'+px(12)+';top:'+px(10)+';width:'+px(456)+';height:'+px(214)+';overflow:auto;text-align:center;touch-action:pan-y;padding:'+px(6)+';font-size:'+px(8)+';line-height:1.5');
 st.appendChild(body);
 function btn(t,l,w,f){var e=el('button','rbc-ui-btn','position:absolute;left:'+px(l)+';top:'+px(236)+';width:'+px(w)+';height:'+px(24)+';font-size:'+px(8));e.textContent=t;e.onclick=f;st.appendChild(e);}
 var n=el('div','','position:absolute;left:'+px(150)+';top:'+px(244)+';width:'+px(60)+';font-size:'+px(8));st.appendChild(n);
 function draw(d){i=Math.max(0,Math.min(pages.length-1,i+d));body.innerHTML=pages[i];body.scrollTop=0;n.textContent=(i+1)+'/'+pages.length;}
 btn('<',12,50,function(){draw(-1);});btn('>',70,50,function(){draw(1);});btn(label||'CLOSE',348,120,close);
 box.addEventListener('pointerdown',function(e){x=e.clientX;});
 box.addEventListener('pointerup',function(e){if(x!==null&&Math.abs(e.clientX-x)>50)draw(e.clientX<x?1:-1);x=null;});
 ['touchstart','touchend','mousedown','mouseup','click'].forEach(function(t){box.addEventListener(t,function(e){e.stopPropagation();});});
 document.body.appendChild(box);draw(0);}
var news=document.createElement('button'),seen=null,lastRoom='';
news.textContent='8-MAN NEWS';news.className='rbc-ui-btn';news.style.cssText='position:fixed;top:6px;right:6px;z-index:99998;width:96px;height:32px;font-size:11px;display:none';
news.onclick=function(){var m=M();if(!m)return;var G=games(m),me=+m.gmlmyteam_id;
 var mine=G.filter(function(g){return done(g)&&has(g,me);}).sort(function(a,b){return b.week-a.week;});
 show([headlines(m,G),mine.map(function(g){return recap(m,G,g);}).join('')||'<p>No recaps yet.</p>']);};
function tick(){
 if(root.RBC27UI&&root.RBC27UI.install)root.RBC27UI.install();
 var m=M(),room='';try{room=root.room_get_name(root.g_pBuiltIn.get_current_room());}catch(e){}
 if(!news.parentNode&&document.body)document.body.appendChild(news);
 news.style.display=m&&room!=='rm_match'?'block':'none';
 if(!m){seen=null;return;}
 var G=games(m),me=+m.gmlmyteam_id,key=m.gmlyear+':'+me+':';
 var played=G.filter(function(g){return done(g)&&has(g,me);}).map(function(g){return key+g.week;});
 if(seen&&seen.key===key&&room!=='rm_match'){var fresh=G.filter(function(g){return done(g)&&has(g,me)&&seen.list.indexOf(key+g.week)<0;});
  if(fresh.length){show([recap(m,G,fresh[fresh.length-1]),headlines(m,G)]);seen.list=played;}}
 else if(!seen||seen.key!==key)seen={key:key,list:played};
 if(room!==lastRoom){
  if(room==='rm_match'){var next=G.filter(function(g){return !done(g)&&has(g,me);}).sort(function(a,b){return a.week-b.week;})[0];if(next)show(slides(m,G,next),'PLAY');}
  lastRoom=room;}}
setInterval(function(){try{tick();}catch(e){console.warn('[HS news]',e);}},500);
})(window);
