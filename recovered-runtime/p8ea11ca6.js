/* 8-Man rules: 21-point mercy rule, CPU 4th downs. */
(function(root){
'use strict';
var R=root.RBC27;if(!R)return;
R.hook('s_is_quarter_over','eightman/mercy',function(native){return function(c){
  var q=Number(c.gmlquarter),s=c.gmlteam_score||[];
  if(!R.online()&&q>=3&&q<5&&Math.abs(Number(s[0])-Number(s[1]))>=21){/* The game subtracts earlier quarters, so skipped ones must be filled in. */
    var m=R.master();
    if(q<4&&m)[0,1].forEach(function(t){var a=m['gmlqtr_scores'+t];if(!Array.isArray(a))return;
      var before=0,i;for(i=0;i<q-1;i++)before+=Number(a[i])||0;
      a[q-1]=Number(s[t])-before;for(i=q;i<3;i++)a[i]=0;});
    c.gmlquarter=4;c.gmlminutes=0;c.gmlseconds=0;}
  return native.apply(this,arguments);};});
R.hook('s_go_for_it_or_not','eightman/fourth',function(native){return function(c){
  var out=native.apply(this,arguments);
  var p=Number(c.gmlpossession),spot=Number(c.gmlscrimmage);
  if(R.online()||p===Number(c.gmlhuman_team)||spot<-15)return out;
  var down=Number(c.gmlteam_score[p?0:1])-Number(c.gmlteam_score[p]);
  var left=Number(c.gmlminutes)*60+Number(c.gmlseconds);
  var rare=Number(c.gmlquarter)>=4&&left<=10&&down>=0&&down<=2&&spot>20;
  c.gmlcomm_stage=rare?6:24;return out;};});
})(window);
