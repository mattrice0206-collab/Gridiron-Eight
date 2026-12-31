/* 8-Man media: broadcasters, exposure, hiring. HS dynasty and exhibition. */
(function(root){
'use strict';
var N={gsn:'GSN',astra:'Ad Astera',kcmc:'KCMC',bctv:'BCTV',espn:'ESPN',mrp:'MRP',rh:'GSN',radio:'Local Radio'};
/* hire order, cheapest first: base coach points, exposure gained */
var HIRE=[['gsn',2,4],['astra',4,6],['kcmc',6,8],['bctv',8,10],['espn',30,25]];
var BUG={kcmc:'kcmc',espn:'espn',mrp:'hsfootball',rh:'gsn',gsn:'gsn',astra:'astra',bctv:'bctv',radio:'hsfootball'};
function R(){return root.RBC27;}
function M(){var r=R(),m=r&&r.master();return m&&m.rbHS&&!m.gmlqb_mode&&!root.global.gmlexhibition&&!r.online()?m:null;}
function g(t,k){return root.ds_map_find_value(t,k);}
function list(l){var a=[],i;for(i=0;i<root.ds_list_size(l);i++)a.push(root.ds_list_find_value(l,i));return a;}
function name(m,id){var t=root.ds_list_find_value(m.gmlteamlist,id);return t?String(g(t,'name')):'TBD';}
function games(m){return list(m.gmlschedule).map(function(f){var hs=g(f,'home_score'),as=g(f,'away_score');return {week:+g(f,'week'),h:+g(f,'home_team'),a:+g(f,'away_team'),done:Number(hs)>=0&&Number(as)>=0,hs:+hs,as:+as};});}
function hash(s){for(var i=0,h=7;i<s.length;i++)h=(h*31+s.charCodeAt(i))>>>0;return (h%1000)/1000;}
function key(m){return 'rb8media_'+m.gmlmyteam_id;}
function load(m){var d;try{d=JSON.parse(localStorage.getItem(key(m)));}catch(e){}return d||{exp:25,deals:{},counted:{}};}
function save(m,d){try{localStorage.setItem(key(m),JSON.stringify(d));}catch(e){}}
function id(m,x){return m.gmlyear+':'+x.week+':'+x.h+':'+x.a;}
function pct(G,t){var w=0,n=0;G.forEach(function(x){if(x.done&&(x.h===t||x.a===t)){n++;if((x.h===t)===(x.hs>x.as))w++;}});return (w+1)/(n+2);}
function intrigue(G,x){return Math.round((pct(G,x.h)+pct(G,x.a))*50);}
function post(m,x){return x.week>(m.rbHS.regularWeeks||10);}
function title(m,G,x){return post(m,x)&&G.filter(function(y){return y.week===x.week;}).length===1;}
var has=function(m,x,re){return re.test(name(m,x.h))||re.test(name(m,x.a));};
var KC=/hodge?man|kiowa county|wichita county/i,AA=/kingman|macksville|central plains/i,LR=/little river/i;
function gotw(m,G,x,re,tag){var p=G.filter(function(y){return y.week===x.week&&has(m,y,re);});
 var best=p.sort(function(a,b){return intrigue(G,b)+hash(tag+id(m,b))*20-intrigue(G,a)-hash(tag+id(m,a))*20;})[0];return best&&id(m,best)===id(m,x);}
function natural(m,G,x){
 if(title(m,G,x))return 'kcmc';
 if(has(m,x,/rock\s*hills/i))return 'rh';
 if(has(m,x,/madison/i)&&has(m,x,/flint\s*hills/i))return 'bctv';
 if(has(m,x,LR)&&(post(m,x)||intrigue(G,x)>=65))return 'astra';
 if(gotw(m,G,x,KC,'k'))return 'kcmc';
 if(gotw(m,G,x,AA,'a'))return 'astra';
 return 'radio';}
function caster(m,G,d,x){var deal=d.deals[id(m,x)];if(deal)return deal.who;return (x.done&&d.aired&&d.aired[id(m,x)])||natural(m,G,x);}
var box=null;
function close(){if(box){box.remove();box=null;}}
function ui(){var U=root.RBC27UI;if(U&&U.install)U.install(document);return U;}
function pop(head){close();var U=ui();
 box=document.createElement('div');box.className='rbc-ui-screen';box.style.cssText='display:flex;z-index:100000;background:#0b3069;--rbc-ui-fill:#0b3069';
 box.innerHTML='<div class="rbc-ui-stage">'+U.header(U.esc(head))+'</div>';
 ['pointerdown','pointerup','mousedown','mouseup','touchstart','touchend','click'].forEach(function(t){box.addEventListener(t,function(e){e.stopPropagation();});});
 document.body.appendChild(box);return box;}
function put(x,y,w,h,text,fn,cls){var U=ui(),d=document.createElement('div');
 d.innerHTML=fn?U.button(U.esc(text),{cls:cls}):'<div class="rbc-ui-panel">'+U.esc(text)+'</div>';
 var e=d.firstChild;e.style.cssText+=';position:absolute;'+U.at(x,y,w,h)+';display:flex;align-items:center;justify-content:center;overflow:hidden';
 if(fn)e.onclick=fn;box.firstChild.appendChild(e);return e;}
/* paged list of rows */
function rows(items,page,draw,again){var n=6;items.slice(page*n,page*n+n).forEach(function(it,i){draw(it,62+i*25);});
 if(page>0)put(150,232,80,26,'PREV',function(){again(page-1);},'small');
 if((page+1)*n<items.length)put(250,232,80,26,'NEXT',function(){again(page+1);},'small');}
function label(m,x){return 'Wk '+x.week+': '+name(m,x.a)+' at '+name(m,x.h);}
function panel(page){var m=M();if(!m)return;page=page>0?page:0;var d=load(m),G=games(m),me=+m.gmlmyteam_id;pop('MEDIA');
 put(16,32,330,22,'MEDIA EXPOSURE  '+d.exp+'%');
 var fill=document.createElement('div');fill.style.cssText='position:absolute;height:calc(var(--rbc-gp)*3);background:#ffd84a;'+ui().at(20,55,3.22*d.exp);box.firstChild.appendChild(fill);
 put(356,32,108,22,'UPGRADE',function(){pick(0);});
 rows(G.filter(function(x){return x.h===me||x.a===me;}),page,function(x,y){put(16,y,330,22,label(m,x));put(356,y,108,22,N[caster(m,G,d,x)]);},panel);
 put(16,232,80,26,'BACK',close);}
function pick(page){var m=M();if(!m)return;var d=load(m),G=games(m),me=+m.gmlmyteam_id;pop('PICK A GAME');
 rows(G.filter(function(x){return !x.done&&(x.h===me||x.a===me)&&!d.deals[id(m,x)];}),page,function(x,y){put(16,y,448,22,label(m,x)+'  -  INTRIGUE '+intrigue(G,x)+'%',function(){hire(x);});},pick);
 put(16,232,80,26,'BACK',panel);}
function hire(x){var m=M();if(!m)return;var G=games(m),i=intrigue(G,x);pop('HIRE  -  '+m.gmlcoach_credit+' CC');
 HIRE.forEach(function(h,n){var cost=Math.ceil(h[1]*(1.5-i/100));
  var o=put(90,48+n*34,300,28,N[h[0]]+'  '+cost+' CC',function(){
   var d=load(m),tried=id(m,x)+h[0];d.tried=d.tried||{};
   var yes=hash(tried+Math.floor(d.exp/10))<0.55+i*0.004;
   if(d.tried[tried]||!yes){d.tried[tried]=1;save(m,d);pop(N[h[0]]+' DECLINED');put(180,130,120,30,'BACK',function(){hire(x);});return;}
   m.gmlcoach_credit-=cost;d.deals[id(m,x)]={who:h[0],gain:h[2]};save(m,d);panel();});
  o.disabled=m.gmlcoach_credit<cost;});
 put(16,232,80,26,'BACK',function(){pick(0);});}
var NAMES=[['auto','AUTO'],['mrp','MRP'],['gsn','GSN (ROCK HILLS)'],['kcmc','KCMC'],['bctv','BCTV'],['astra','AD ASTERA'],['espn','ESPN']];
var ex={value:'auto'},exBtn=document.createElement('button');exBtn.type='button';exBtn.className='rbc-ui-btn';
function exName(){return NAMES.filter(function(o){return o[0]===ex.value;})[0][1];}
exBtn.onclick=function(){pop('BROADCAST');NAMES.forEach(function(o,n){put(90,36+n*27,300,23,(ex.value===o[0]?'\u2605 ':'')+o[1],function(){ex.value=o[0];close();});});put(16,232,80,26,'BACK',close);};
/* place a button in game pixels (480 x 270) over the game canvas */
function place(b,x,y,w,h){ui();var c=document.getElementById('canvas')||document.querySelector('canvas');if(!c)return;var r=c.getBoundingClientRect(),k=r.width/480;
 b.style.cssText='position:fixed;z-index:99997;left:'+(r.left+x*k)+'px;top:'+(r.top+y*k)+'px;width:'+w*k+'px;height:'+h*k+'px;--rbc-gp:'+k+'px;font-size:'+8*k+'px';}
/* College recruiting: exposure decides which schools ever see your seniors. */
var LEVEL=[[80,'FBS'],[65,'FCS'],[50,'DIVISION II'],[38,'NAIA']];
function seniors(m){var age=root.gml_Script_s_rookie_age_internal(m,m)+3;
 return list(m.gmlroster).filter(function(p){return +g(p,'age')>=age;}).map(function(p){
  return {n:((g(p,'fname')||'')+' '+(g(p,'lname')||'')).trim(),s:+root.gml_Script_s_get_player_rating(m,m,p)};});}
function offer(p,year,exp){var score=p.s*5+exp*0.5+hash(year+p.n)*20-10;
 var l=LEVEL.filter(function(v){return score>=v[0];})[0];return l?l[1]+' OFFER':'NO OFFERS';}
function recruit(m,d,mine){
 if(d.cls&&d.cls.year!==+m.gmlyear){
  if(d.cls.p.length)d.report=d.cls.p.sort(function(a,b){return b.s-a.s;}).map(function(p){return p.n+'  '+p.s/2+'\u2605  -  '+offer(p,d.cls.year,d.exp);});
  d.cls=null;save(m,d);}
 /* hold the class once the season is over, so graduation cannot overwrite it */
 if(!d.cls||mine.some(function(x){return !x.done;})){var now={year:+m.gmlyear,p:seniors(m)};
  if(JSON.stringify(now)!==JSON.stringify(d.cls)){d.cls=now;save(m,d);}}}
function report(page){var m=M();if(!m)return;var d=load(m);pop('SIGNING DAY  -  EXPOSURE '+d.exp+'%');
 rows(d.report||[],page,function(t,y){put(16,y,448,22,t);},report);
 put(16,232,80,26,'DONE',function(){var n=load(m);delete n.report;save(m,n);close();});}
var added=false;
/* broadcaster lines under the game's own Schedule box, in the game's font */
function drawTV(b,other){var m=M();if(!m)return;var d=load(m),G=games(m),me=+m.gmlmyteam_id,wk=+b.gmlsweek;
 var tla=function(i){var t=root.ds_list_find_value(m.gmlteamlist,i);return String((t&&(g(t,'tla')||g(t,'name')))||i);};
 var week=G.filter(function(x){return x.week===wk;}),lines=[],tv=[];
 week.forEach(function(x){var w=caster(m,G,d,x);
  if(x.h===me||x.a===me)lines.unshift('YOUR GAME: '+N[w].toUpperCase());
  else if(w!=='radio')tv.push(tla(x.a)+' @ '+tla(x.h)+' '+N[w].toUpperCase());});
 for(var i=0;i<tv.length&&i<4;i+=2)lines.push(tv.slice(i,i+2).join('   '));
 var y=Math.min(+b.y+(+b.sprite_height||150)+7,230-lines.length*9),x=+b.x+(+b.sprite_width||416)/2;
 root.draw_set_font(root.global.gmlfnt_small_flex);root.draw_set_halign(1);root.draw_set_colour(16777215);root.draw_set_alpha(1);
 lines.forEach(function(t,n){root.gml_Script_draw_hd_text(b,other,x,y+n*9,t);});}
function hookSchedule(){var J=root.JSON_game,o=J&&J.GMObjects&&J.GMObjects.filter(function(v){return v&&v.pName==='obj_schedulebox';})[0];
 if(!o||!o.DrawGUI||o.rb8tv)return;var native=o.DrawGUI;o.rb8tv=true;
 o.DrawGUI=function(b,other){var r=native.apply(this,arguments);try{drawTV(b,other);}catch(e){console.warn('rb8media',e);}return r;};}
hookSchedule();
function tick(){
 hookSchedule();
 if(!document.body)return;if(!exBtn.parentNode)document.body.appendChild(exBtn);
 if(!added&&R()&&R().officeButtons){added=true;R().officeButtons.add('rb8media',{text:'Media',x:46,y:234,xscale:1.35,when:function(){return !!M();},click:function(){panel(0);}});}
 var room='';try{room=root.room_get_name(root.g_pBuiltIn.get_current_room());}catch(e){}
 var m=M(),away=room!=='rm_match';
 var showEx=!!(root.global&&root.global.gmlexhibition&&room==='rm_exhibition'&&!box);
 if(showEx){exBtn.textContent='BROADCAST: '+exName();place(exBtn,358,8,114,22);}exBtn.style.display=showEx?'block':'none';
 if(!away)close();else if(!m&&!(root.global&&root.global.gmlexhibition))close();
 if(!m||!away)return;
 var d=load(m),G=games(m),me=+m.gmlmyteam_id,changed=false;
 var mine=G.filter(function(x){return x.h===me||x.a===me;});
 mine.forEach(function(x){var k=id(m,x);if(!x.done||d.counted[k])return;var deal=d.deals[k];
  var gain=deal?deal.gain:(natural(m,G,x)!=='radio'?5:0);if(title(m,G,x))gain+=15;
  d.exp=Math.min(100,d.exp+gain);d.counted[k]=1;(d.aired=d.aired||{})[k]=deal?deal.who:natural(m,G,x);changed=true;});
 if(changed)save(m,d);
 recruit(m,d,mine);
 if(d.report&&!box){report(0);return;}
 /* a broadcaster can ask ahead of time: any of your next three games */
 var next=mine.filter(function(x){return !x.done;}).sort(function(a,b){return a.week-b.week;}).slice(0,3).filter(function(x){
  var w=natural(m,G,x);return !d.deals[id(m,x)]&&w!=='radio'&&w!=='rh';})[0];
 if(!next||box)return;
 var who=natural(m,G,next);
 pop('BROADCAST REQUEST');
 function answer(w){d.deals[id(m,next)]={who:w,gain:w==='radio'?0:6};save(m,d);close();}
 put(30,60,420,34,'CAN '+N[who]+' BROADCAST THIS GAME?');put(30,102,420,26,label(m,next));
 put(90,150,140,32,'YES',function(){answer(who);});put(250,150,140,32,'NO',function(){answer('radio');});}
setInterval(function(){try{tick();}catch(e){console.warn('rb8media',e);}},1200);
/* hide every watermark once the match room is left */
var hide=document.createElement('style');
hide.textContent='html.rb8-nomatch #rb8-mrp,html.rb8-nomatch #rbc-gsn-watermark,html.rb8-nomatch #rbc-kcmc-watermark,html.rb8-nomatch [id^="rb8-wm-"]{display:none!important}';
setInterval(function(){try{
 if(!hide.parentNode)document.head.appendChild(hide);
 document.documentElement.classList.toggle('rb8-nomatch',root.room_get_name(root.g_pBuiltIn.get_current_room())!=='rm_match');
}catch(e){}},200);
root.RB8Media={
 exposure:function(){var m=M();return m?load(m).exp:null;},
 bug:function(s){
  if(s.exhibition)return ex.value==='auto'?null:BUG[ex.value];
  var m=M();if(!m)return null;var G=games(m),me=+m.gmlmyteam_id;
  var x=G.filter(function(y){return !y.done&&(y.h===me||y.a===me);}).sort(function(a,b){return a.week-b.week;})[0];
  return x?BUG[caster(m,G,load(m),x)]:null;}
};
})(window);
