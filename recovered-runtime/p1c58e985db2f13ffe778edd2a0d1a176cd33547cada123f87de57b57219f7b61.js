/* RBC27 online H2H beta: lobby + WebRTC transport for native authoritative gameplay.
 * Owns pre-match admission waiting, the host-quality probe and server-confirmed Quick Match host selection.
 * Owns the pending results and player caches used by ultimate-account.js when switching identities.
 * Ultimate's split Online tab adds NFL matchmaking. The coordinator owns the
 * league for both peers. Existing private rooms and legacy clients play college.
 * The simulation and drawing hooks live in html5game/mod/online/head2head-gameplay.js.
 */
(() => {
  "use strict";
  if (window.RBC27Online || !["/","/play","/index.html"].includes(location.pathname)) return;
  const $ = (id) => document.getElementById(id);
  const UI = window.RBC27UI; // html5game/mod/menus/ui-kit.js (loaded in <head>)
  // A struggling database makes each call wait out the server's 7 s limit;
  // give up a little after that and say so, instead of a frozen CONNECTING.
  const API_TIMEOUT_MS = 10000;
  // Home-screen summaries may be requested repeatedly. A failed stats/record
  // fetch must not immediately become eligible again on the next render.
  // Keep backoff independent of match state, signaling and result writes.
  const readBackoff = new Map();
  let admissionRtt=null,admissionRttAt=0;
  function deferRead(action){
    const failures=Math.min(5,(readBackoff.get(action)?.failures||0)+1);
    const delay=Math.min(240000,30000*Math.pow(2,failures-1));
    readBackoff.set(action,{failures,until:Date.now()+delay+Math.floor(Math.random()*10000)});
  }
  const api = async (action, extra = {}, keepalive=false) => {
    const background=action==="stats" || action==="leaderboard" ||
      (action==="records" && !extra.code);
    if(background && Date.now()<(readBackoff.get(action)?.until||0))
      throw Error("SERVER BUSY. TRY AGAIN IN A MINUTE.");
    let response;
    const started=performance.now();
    try {
      response = await fetch("/api/h2h", {
        method:"POST",credentials:"same-origin",cache:"no-store",keepalive,
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({action,username,...extra}),
        ...(keepalive||typeof AbortSignal?.timeout!=="function"?{}:{signal:AbortSignal.timeout(API_TIMEOUT_MS)})
      });
    } catch (e) {
      if(background)deferRead(action);
      if (e?.name==="TimeoutError" || e?.name==="AbortError") throw Error("SERVER BUSY. TRY AGAIN IN A MINUTE.");
      throw e;
    }
    const body = await response.json().catch(()=>({ok:false,error:"Matchmaking server did not respond"}));
    if(background){
      if(response.status>=500 || response.status===429 || body.error==="Matchmaking server did not respond")deferRead(action);
      else if(response.ok && body.ok)readBackoff.delete(action);
    }
    if (response.status===503 && /temporarily unavailable/i.test(body.error||"")) throw Error("SERVER BUSY. TRY AGAIN IN A MINUTE.");
    if (!response.ok || !body.ok) throw Error(body.error || "Online service unavailable");
    if(["stats","reset","profile","records"].includes(action)&&!extra.code){
      admissionRtt=Math.round(performance.now()-started);admissionRttAt=Date.now();
    }
    return body;
  };
  const CODE_RE = /^[0-9]{6}$/;
  const DEFAULT_TEAM = 114; // Air Force
  const splitOnline=()=>window.RBC27Ultimate?.enabled("online")===true;
  const nflClub=id=>Number.isInteger(id)&&id>=900000&&id<900032?window.RBC27Franchise?.club(id-900000):null;
  const leagueOf=match=>match?.league??"college";
  function sameLeague(match){
    if(leagueOf(match)!==leagueOf(current))return false;
    const nfl=leagueOf(current)==="nfl";
    return [match.hostTeam,match.guestTeam].every(id=>nfl?!!nflClub(id):Number.isInteger(id)&&id>=0&&id<=1000);
  }
  const DEFAULT_ICE = [{urls:"stun:stun.cloudflare.com:3478"}];
  const USERNAME_KEY = "rbc27-h2h-username";
  // Public deployment activates this only after Google configuration and staging tests.
  const ACCOUNT_SIGNIN_HOSTS = []; // RBC27_ACCOUNT_HOSTS
  const accountEnabled=ACCOUNT_SIGNIN_HOSTS.includes(location.origin);
  const MAX_USERNAME = 16;
  // Only screen serious slurs/hateful references, not mild profanity.
  const blockedUsernames = new Set([
    "nigger","nigga","faggot","kike","chink","spic","tranny",
    "nazi","heilhitler","whitepower","killalljews"
  ]);
  const severeStrings = ["nigger","nigga","faggot","heilhitler","whitepower","killalljews"];
  const leetLetters = {"0":"o","1":"i","3":"e","4":"a","5":"s","7":"t","8":"b"};
  function validateUsername(raw){
    const value=String(raw??"").trim().replace(/\s+/g," ");
    if(!value)return {value:"",error:"ENTER A USERNAME FIRST"};
    if(value.length>MAX_USERNAME)return {value:"",error:"USERNAME: MAX 16 CHARACTERS"};
    if(!/^[A-Za-z0-9 _-]*$/.test(value))
      return {value:"",error:"USE LETTERS, NUMBERS, SPACES, - OR _"};
    const folded=value.toLowerCase().replace(/[0134578]/g,c=>leetLetters[c]);
    const words=folded.split(/[^a-z]+/).filter(Boolean);
    const compact=folded.replace(/[^a-z]/g,"");
    if(words.some(word=>blockedUsernames.has(word)) ||
       blockedUsernames.has(compact) || severeStrings.some(term=>compact.includes(term)))
      return {value:"",error:"THAT USERNAME IS NOT ALLOWED"};
    return {value,error:""};
  }
  const safeUsername=raw=>{
    const result=validateUsername(raw);
    return result.error?"":result.value;
  };
  let username="";
  try{username=safeUsername(localStorage.getItem(USERNAME_KEY));}catch(_){}
  let peerUsername="",peerProfileKnown=false;
  let matchRecords=null, recordPending=null, recordSave=null;
  const recordLabel=r=>r && Number.isInteger(r.wins) && Number.isInteger(r.losses)?`${r.wins}-${r.losses}`:"—";
  let ownRecordPending=null;
  async function readRecords(code){
    if(resetPromise)await resetPromise.catch(()=>{});
    // Match-specific reads must still resolve the authoritative game ID.
    if(code)return api("records",{code});
    if(!ownRecordPending)
      ownRecordPending=api("records").finally(()=>{ownRecordPending=null;});
    return ownRecordPending;
  }
  let profileTimer=null,profileQueue=Promise.resolve(),lastSyncedName="";
  function syncProfile(){
    clearTimeout(profileTimer);profileTimer=null;
    const name=safeUsername(username);
    if(!name)return Promise.resolve();
    const job=profileQueue.catch(()=>{}).then(async()=>{
      if(resetPromise)await resetPromise.catch(()=>{});
      if(name===lastSyncedName)return;
      await api("profile",{data:{username:name}});
      lastSyncedName=name;
    });
    profileQueue=job;
    return job;
  }
  function scheduleProfile(){clearTimeout(profileTimer);profileTimer=setTimeout(()=>syncProfile().catch(()=>{}),450);}
  function refreshMatchRecords(){
    if(!current||recordPending)return;
    const match=current;
    const pending=readRecords(match.code).then(r=>{
      if(current!==match)return;
      matchRecords=r;
      if(r.matchId)match.recordMatchId=r.matchId;
      if(activeView==="lobby"&&lastState)syncLobby(lastState);
    }).catch(()=>{}).finally(()=>{if(recordPending===pending)recordPending=null;});
    recordPending=pending;
  }
  function refreshOwnRecord(){
    const el=$("h2h-own-record");if(!el)return;
    Promise.resolve(recordSave).catch(()=>{}).then(()=>readRecords()).then(r=>{
      if($("h2h-own-record")===el)el.textContent="ONLINE RECORD: "+recordLabel(r.record);
    }).catch(()=>{if($("h2h-own-record")===el)el.textContent="ONLINE RECORD UNAVAILABLE";});
  }
  function recordForfeit(){
    const match=current;
    if(!match||activeView!=="game"||match.recordSubmitted)return Promise.resolve();
    if(match.forfeitRequested)return match.forfeitRequested;
    const nativeFinal=window.RBC27H2HGameplay?.finalScore;
    if(nativeFinal){saveFinalRecord(nativeFinal);return recordSave||Promise.resolve();}
    const entry={code:match.code,matchId:match.recordMatchId||null,at:Date.now()};
    updateForfeitQueue(entry);
    const submit=()=>sendForfeit(entry,true);
    const pending=submit().catch(()=>submit()).catch(e=>{console.warn("[H2H] Forfeit submission queued",e.message);});
    match.forfeitRequested=pending;
    recordCache=null;
    recordSave=pending;
    return pending;
  }
  window.addEventListener("pagehide",()=>{if(activeView==="game")recordForfeit();else if(admissionAttempt)cancelAdmission();});
  const FORFEIT_QUEUE_KEY="rbc27-h2h-pending-forfeits-v1";
  function pendingForfeits(){
    try{return JSON.parse(localStorage.getItem(FORFEIT_QUEUE_KEY)||"[]").filter(x=>x?.code && Date.now()-x.at<7200000);}
    catch(_){return [];}
  }
  function updateForfeitQueue(entry,remove=false){
    try{
      const queue=pendingForfeits().filter(x=>x.code!==entry.code || x.matchId!==entry.matchId);
      if(!remove)queue.push(entry);
      localStorage.setItem(FORFEIT_QUEUE_KEY,JSON.stringify(queue.slice(-50)));
    }catch(_){}
  }
  async function sendForfeit(entry,keepalive=false){
    const r=await api("forfeit",{code:entry.code,data:{matchId:entry.matchId}},keepalive);
    // A successful response is terminal even if the match was already
    // completed or no active result exists. Network failures still retry.
    // Never award a second result for the same match ID.
    updateForfeitQueue(entry,true);
    return r;
  }
  let forfeitRetry=null;
  function retryForfeits(){
    if(forfeitRetry)return forfeitRetry;
    if(!pendingForfeits().length)return Promise.resolve();
    forfeitRetry=(async()=>{
      for(const entry of pendingForfeits())await sendForfeit(entry);
    })().finally(()=>{forfeitRetry=null;});
    return forfeitRetry;
  }
  const FINAL_QUEUE_KEY="rbc27-h2h-pending-finals-v1";
  function pendingFinals(){try{return JSON.parse(localStorage.getItem(FINAL_QUEUE_KEY)||"[]").filter(x=>x&&x.matchId&&Array.isArray(x.scores));}catch(_){return [];}}
  function updateFinalQueue(entry,remove=false){
    try{
      const queue=pendingFinals().filter(x=>x.matchId!==entry.matchId);
      if(!remove)queue.push(entry);
      localStorage.setItem(FINAL_QUEUE_KEY,JSON.stringify(queue.slice(-50)));
    }catch(_){}
  }
  async function sendFinal(entry){
    try{
      await api("finish",{code:entry.code,data:{matchId:entry.matchId,scores:entry.scores}},true);
      updateFinalQueue(entry,true);
    }catch(e){
      if(/already recorded|only the match host/i.test(e.message))updateFinalQueue(entry,true);
      else throw e;
    }
  }
  let finalRetryPending=null, finalRetryAt=0;
  function retryFinals(){
    if(finalRetryPending)return finalRetryPending;
    if(Date.now()<finalRetryAt || !pendingFinals().length)return Promise.resolve();
    finalRetryPending=(async()=>{
      if(resetPromise)await resetPromise;
      // A failed write leaves the entry queued. Do not hammer the same
      // unavailable database with every other queued result in this pass.
      for(const entry of pendingFinals()){
        try{await sendFinal(entry);}
        catch(_){finalRetryAt=Date.now()+60000+Math.floor(Math.random()*15000);break;}
      }
    })().finally(()=>{finalRetryPending=null;});
    return finalRetryPending;
  }
  function saveFinalRecord(result){
    if(!current||current.role!=="host"||current.recordSubmitted||current.forfeitRequested)return;
    const scores=result?.scores;
    if(!Array.isArray(scores)||scores.length!==2||!scores.every(n=>Number.isInteger(n)&&n>=0&&n<=999)||scores[0]===scores[1])return;
    const match=current;
    match.recordSubmitted=true;
    recordCache=null;
    const submit=async()=>{
      if(!match.recordMatchId){
        const records=await readRecords(match.code);
        match.recordMatchId=records.matchId;
      }
      if(!match.recordMatchId)throw Error("Match record ID unavailable");
      const entry={code:match.code,matchId:match.recordMatchId,scores:scores.slice()};
      updateFinalQueue(entry);
      await sendFinal(entry);
    };
    recordSave=submit().catch(()=>submit()).catch(e=>{console.warn("[H2H] Record submission failed; queued when ID available",e.message);});
  }
  const lastPreview = {host:"",guest:""};
  const teams = new Map();
  const FBS_EXTRA = new Set([166,167,178,188,215,217,287]);
  // 2026 football affiliations. UIDs originally follow older conference blocks.
  const CONFERENCE_RANGES = [
    ["ACC",32,45],["American",46,56],["Big 12",57,66],["Big Ten",67,80],
    ["CUSA",81,94],["Independent",95,101],["MAC",102,113],
    ["Mountain West",114,125],["Pac-12",126,137],["SEC",138,151],
    ["Sun Belt",152,162],["UAC",163,168],["Big Sky",169,180],
    ["OVC",181,186],["CAA",187,198],["Ivy League",199,206],
    ["MEAC",207,212],["MVFC",213,223],["NEC",224,231],
    ["OVC",232,238],["Patriot League",239,245],["Pioneer",246,256],
    ["SoCon",257,265],["Southland",266,273],["SWAC",274,285],
    ["UAC",286,291],["CIAA",299,309],["MEC",310,318],["NE10",319,326],
    ["PSAC",327,341],["Conference Carolinas",342,348],["SAC",349,358],
    ["SIAC",359,371],["GSC",372,374],["GLIAC",375,382],
    ["GLVC",383,391],["GMAC",392,401],["NSIC",402,415],
    ["GAC",416,427],["LSC",428,437],["MIAA",438,447],["RMAC",448,457]
  ];
  const CONFERENCE_OVERRIDES = {
    46:"Big 12",48:"Big 12",51:"ACC",56:"Big 12",61:"SEC",64:"SEC",
    81:"American",83:"American",84:"Sun Belt",85:"Sun Belt",87:"American",
    88:"Sun Belt",89:"American",90:"Sun Belt",91:"American",
    92:"Mountain West",93:"American",95:"CUSA",96:"American",
    97:"Big 12",98:"CUSA",101:"MAC",110:"Mountain West",
    115:"Pac-12",116:"Pac-12",117:"Pac-12",121:"Pac-12",124:"Pac-12",
    126:"Big 12",127:"Big 12",128:"ACC",129:"Big 12",
    130:"Big Ten",131:"Pac-12",132:"ACC",133:"Big Ten",134:"Big Ten",
    135:"Big 12",136:"Big Ten",137:"Pac-12",160:"Pac-12",
    166:"CUSA",167:"CUSA",178:"MAC",188:"CUSA",215:"CUSA",
    217:"Mountain West",287:"CUSA",181:"CAA",182:"CAA",
    183:"OVC",184:"OVC",185:"CAA",186:"NEC",
    194:"Patriot League",197:"Patriot League",198:"Patriot League",
    222:"OVC",228:"CAA",229:"Independent",234:"MVFC",237:"SoCon",
    288:"Big Sky",289:"Southland",291:"Big Sky",292:"CAA",
    293:"NEC",294:"UAC",295:"NEC",296:"Southland",
    297:"Independent",298:"UAC",429:"GNAC",437:"GNAC",458:"GAC"
  };
  function affiliation(uid){
    const id=Number(uid);
    const division=id>=299?"D2":((id>=32&&id<=162)||FBS_EXTRA.has(id))?"FBS":"FCS";
    const range=CONFERENCE_RANGES.find(([,start,end])=>id>=start&&id<=end);
    return {division,conference:CONFERENCE_OVERRIDES[id]||(range&&range[0])||"Independent"};
  }

  let current = null, peer = null, inputs = null, events = null, remoteIce = [];
  let pollTimer = null, pingTimer = null, waitSince = 0, latestSignal = 0;
  let sendingPoll = false, lastState = null, lastPingAt = 0, latency = null;
  let lastStatePollAt = 0, pollFailures=0, lastSignalPollAt=0;
  // The new server advertises push only when the entire environment uses
  // Cloudflare. Legacy Supabase sessions never open this socket.
  let pushSocket=null,pushHeartbeat=null,pushRetry=null,pushRefresh=null,pushOpenTimeout=null,pushFailures=0,lastPushAck=0;
  let pushLeaseAckAt=0;
  const pushHealthy=()=>!!current?.push&&pushSocket?.readyState===1&&Date.now()-lastPushAck<45000;
  function stopPush(){
    clearInterval(pushHeartbeat);clearTimeout(pushRetry);clearTimeout(pushRefresh);clearTimeout(pushOpenTimeout);
    pushHeartbeat=pushRetry=pushRefresh=pushOpenTimeout=null;pushFailures=0;lastPushAck=0;pushLeaseAckAt=0;
    const old=pushSocket;pushSocket=null;
    try{old?.close()}catch(_){}
  }
  function queuePushRefresh(match){
    if(current!==match||pushRefresh||activeView==="results")return;
    pushRefresh=setTimeout(()=>{pushRefresh=null;if(current===match&&activeView!=="results")update(true);},100);
  }
  function connectPush(match){
    if(!match?.push||current!==match||pushSocket||!window.WebSocket)return;
    let ws;
    try{
      const url=new URL("/api/h2h",location.href);
      url.protocol=url.protocol==="https:"?"wss:":"ws:";
      url.searchParams.set("code",match.code);url.searchParams.set("since",String(latestSignal));
      ws=new WebSocket(url);
    }catch(_){schedulePushRetry(match);return;}
    pushSocket=ws;
    const owns=()=>current===match&&pushSocket===ws;
    pushOpenTimeout=setTimeout(()=>{if(owns()&&ws.readyState!==1)try{ws.close()}catch(_){}},10000);
    ws.onopen=()=>{
      if(!owns()){try{ws.close()}catch(_){}return;}
      clearTimeout(pushOpenTimeout);pushOpenTimeout=null;
      lastPushAck=Date.now();pushLeaseAckAt=0;pushFailures=0;
      clearInterval(pushHeartbeat);
      pushHeartbeat=setInterval(()=>{
        if(!owns())return;
        if(Date.now()-lastPushAck>=45000){try{ws.close()}catch(_){}return;}
        try{ws.send(JSON.stringify({type:"heartbeat"}));}catch(_){try{ws.close()}catch(__){}}
      },20000);
    };
    ws.onmessage=e=>{
      if(!owns())return;
      let msg;try{msg=JSON.parse(e.data)}catch(_){return;}
      if(msg?.code!==match.code||!["state","signal","closed","heartbeat"].includes(msg.type))return;
      lastPushAck=Date.now();
      // Only an actual heartbeat response proves the coordinator renewed
      // this player's lease, not merely an open socket or a lobby update.
      if(msg.type==="heartbeat")pushLeaseAckAt=lastPushAck;
      // Notifications coalesce into the existing ordered state/signaling path.
      // That path also obtains TURN credentials, preventing a push/ICE race.
      if(msg.type!=="heartbeat")queuePushRefresh(match);
    };
    ws.onerror=()=>{if(owns())try{ws.close()}catch(_){}};
    ws.onclose=()=>{
      if(!owns())return;
      pushSocket=null;lastPushAck=0;pushLeaseAckAt=0;clearInterval(pushHeartbeat);clearTimeout(pushOpenTimeout);
      pushHeartbeat=pushOpenTimeout=null;
      // Keep HTTP polling as a same-backend fallback while reconnecting.
      lastStatePollAt=0;schedulePushRetry(match);
    };
  }
  function schedulePushRetry(match){
    if(current!==match||!match?.push||pushRetry||activeView==="results")return;
    const delay=Math.min(30000,2000*Math.pow(2,Math.min(pushFailures++,4)))+Math.random()*1000;
    pushRetry=setTimeout(()=>{pushRetry=null;connectPush(match);},delay);
  }
  // Every /api/h2h call is a billed Cloudflare Function run, so poll only as
  // fast as each stage needs. The server drops a player after 90s silent.
  // In game the peers talk directly; the server only needs a heartbeat.
  // A lobby that is still connecting polls fast at first, then slows down,
  // and gives up after UNCONNECTED_GIVE_UP_MS (see update()).
  const UNCONNECTED_GIVE_UP_MS=90000;
  let unconnectedSince=0, iceConfig=null;
  // A verified push heartbeat already renews the coordinator's lobby lease.
  // Skip only periodic HTTP checks during established live games; explicit
  // refreshes (including server close notifications) and failed push fallbacks
  // must still go through the existing authoritative HTTP state path.
  function usePushHeartbeatOnly(view,connected,acknowledged,force){
    return view==="game" && connected && acknowledged && !force;
  }
  function statePollDelay(view,connected,waitingMs,failures,unconnectedMs=0){
    const normal=view==="game"?60000:connected?30000:view==="waiting"?(waitingMs>60000?10000:5000):
      unconnectedMs>30000?8000:3000;
    // A missed in-game heartbeat retries quickly so the 90s expiry is never reached.
    if(failures&&view==="game")return 10000;
    return failures?Math.max(normal,Math.min(30000,5000*Math.pow(2,Math.min(failures-1,3)))):normal;
  }
  let currentStep = "";
  let activeView = "", connectionStatus = "NOT CONNECTED", lastStatus = "";
  let launched=false, launching=false, idleTimer=null;
  let preloadPending=null, resetPromise=null, matchmakingEpoch=0;
  let admissionAttempt=null, admissionClock=null;
  let lobbyRevision=0, pendingStateRefresh=false, lobbyReconnectTimer=null;
  let statsTimer=null, statsPending=null, cachedStats=null, cachedStatsAt=0, cachedLeague="";
  function stopStats(){clearInterval(statsTimer);statsTimer=null;}
  // Players online + typical wait (one /api/h2h "stats" call, cached 50 s
  // and shared by the ONLINE tab and the Quick Match wait screen).
  function fetchStats(){
    const league=leagueOf(current);
    if(!statsPending){
      statsPending=(async()=>{
        if(cachedStats&&cachedLeague===league&&Date.now()-cachedStatsAt<50000)return cachedStats;
        if(resetPromise)await resetPromise.catch(()=>{});
        cachedStats=await api("stats",league==="nfl"?{data:{league}}:{});cachedLeague=league;cachedStatsAt=Date.now();return cachedStats;
      })().finally(()=>{statsPending=null;});
    }
    return statsPending;
  }
  const onlineLabel=stats=>Number.isInteger(stats?.online)?stats.online+" PLAYER"+(stats.online===1?"":"S")+" ONLINE":"";
  function startStats(){
    stopStats();
    const online=$("h2h-online-count"), estimate=$("h2h-estimated-wait");
    const refresh=async()=>{
      if(root.style.display!=="block" || (online && $("h2h-online-count")!==online) || (estimate && $("h2h-estimated-wait")!==estimate))return;
      if(document.hidden)return;
      try{
        const stats=await fetchStats();
        if(online && $("h2h-online-count")===online)online.textContent=onlineLabel(stats);
        if(estimate && $("h2h-estimated-wait")===estimate){
          let label="COLLECTING DATA";
          if(stats.available>0)label="MATCH AVAILABLE";
          else if(Number.isFinite(stats.typicalWaitSeconds)){
            const elapsed=activeView==="waiting"?Math.floor((Date.now()-waitSince)/1000):0;
            const remaining=stats.typicalWaitSeconds-elapsed;
            label=remaining<=0 && elapsed>0?"LONGER THAN USUAL":remaining<60?"UNDER 1 MIN":Math.ceil(remaining/60)+" MIN";
          }
          estimate.textContent="ESTIMATED WAIT: "+label;
        }
      }catch(_){
        if(online && $("h2h-online-count")===online)online.textContent="";
        if(estimate && $("h2h-estimated-wait")===estimate)estimate.textContent="ESTIMATED WAIT: SERVICE UNAVAILABLE";
      }
    };
    refresh();statsTimer=setInterval(refresh,60000);
  }
  // Retiring old rows is needed once per menu visit, not before every new
  // match attempt: remoteClean stays true until this player claims a match.
  let remoteClean=false;
  function clearRemoteMatch(){
    if(remoteClean&&!resetPromise&&!pendingForfeits().length)return Promise.resolve();
    if(!resetPromise)resetPromise=Promise.resolve(claimFirst).catch(()=>{}).then(()=>retryForfeits()).then(()=>api("reset")).then(r=>{remoteClean=true;return r;})
      .finally(()=>{resetPromise=null;});
    return resetPromise;
  }
  function likelyPowerLimited(gaps){
    // Browsers do not expose the OS battery-saver switch. A sustained ~30 Hz
    // animation cadence is a useful proxy for Safari's Low Power Mode (and
    // other frame caps). Do not confuse occasional frame stalls with a cap.
    return gaps.length>=20 && gaps.filter(gap=>gap>=29 && gap<=38).length>=gaps.length*.8;
  }
  // No extra network request: reuse an existing authenticated API round
  // trip, or navigator.connection where available. Neither browser hint is
  // exact; unknown data stays neutral rather than excluding a device.
  function sampleAdmissionQuality(){
    return new Promise(resolve=>{
      const net=navigator.connection;
      const slow=net?.effectiveType && !["4g","5g"].includes(net.effectiveType);
      const rtt=!slow&&Date.now()-admissionRttAt<120000?admissionRtt:
        !slow&&Number.isFinite(net?.rtt)&&net.rtt>0?net.rtt:null;
      if(document.hidden || typeof requestAnimationFrame!=="function"){resolve({rttMs:rtt,powerLimited:null});return;}
      const gaps=[];let last=null,done=false;
      const finish=()=>{
        if(done)return;done=true;clearTimeout(timeout);
        const limited=gaps.length>=20?likelyPowerLimited(gaps):null;
        resolve({rttMs:rtt,powerLimited:document.hidden?null:limited});
      };
      const timeout=setTimeout(finish,1250);
      const sample=now=>{
        if(done)return;
        if(document.hidden){finish();return;}
        if(last!==null && now>last)gaps.push(now-last);
        last=now;
        if(gaps.length>=25)finish();else requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
  }
  function admissionTicket(){
    if(typeof crypto.randomUUID==="function")return crypto.randomUUID();
    const b=crypto.getRandomValues(new Uint8Array(16));b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;
    const h=Array.from(b,n=>n.toString(16).padStart(2,"0")).join("");
    return h.slice(0,8)+"-"+h.slice(8,12)+"-"+h.slice(12,16)+"-"+h.slice(16,20)+"-"+h.slice(20);
  }
  function preferGuestHost(local,remote,localPowerLimited,remotePowerLimited){
    if(!Number.isFinite(local) || !Number.isFinite(remote))return false;
    // If only one device is suspected of power-saving throttling, choose
    // the other one before comparing general render stability. Older peers
    // omit the optional flag; keep the existing quality rule in that case.
    if(remotePowerLimited===true && localPowerLimited!==true)return false;
    if(localPowerLimited===true && remotePowerLimited===false)return true;
    // RTT on the same direct connection is symmetric. Measured render stalls
    // are a better (though imperfect) indicator of which device can run the sim.
    return local>=24 && remote<=local*.72 && local-remote>=8;
  }
  function reverseMatchSides(match){
    const result={...match};
    for(const suffix of ["Team","Uniform","Username","Record","Rank"]){
      result["host"+suffix]=match["guest"+suffix];
      result["guest"+suffix]=match["host"+suffix];
    }
    return result;
  }
  function sampleHostQuality(){
    const match=current,connection=peer;
    if(!match?.public || !match.push || !connection || activeView!=="lobby" ||
       document.hidden || typeof requestAnimationFrame!=="function" || match.qualitySampling===connection)return;
    match.qualitySampling=connection;
    const gaps=[];let last=null,started=performance.now();
    const collect=now=>{
      if(current!==match || peer!==connection || activeView!=="lobby" || document.hidden || now-started>2000){
        if(match.qualitySampling===connection)match.qualitySampling=null;
        return;
      }
      if(last!==null){
        const gap=now-last;
        if(gap>0 && gap<1000)gaps.push(gap);
      }
      last=now;
      if(gaps.length<25){requestAnimationFrame(collect);return;}
      match.qualitySampling=null;
      match.localHostPowerLimited=likelyPowerLimited(gaps);
      gaps.sort((a,b)=>a-b);
      match.localHostQuality=gaps[Math.floor(gaps.length*.9)];
      match.localHostQualityAt=performance.now();
      sendEvent({type:"host-quality",version:1,frameMs:match.localHostQuality,powerLimited:match.localHostPowerLimited});
    };
    requestAnimationFrame(collect);
  }
  function freshHostQuality(match){
    const now=performance.now();
    return !document.hidden && now-match.localHostQualityAt<10000 &&
      now-match.peerHostQualityAt<10000;
  }
  async function waitForHostQuality(match,revision){
    // Fast ready-ups can otherwise start before the first ~1 s probe ends.
    // Bound the wait: hidden tabs, old clients or very slow devices must not
    // hold the lobby indefinitely. This is entirely peer-to-peer.
    const end=performance.now()+2000;
    sampleHostQuality();
    while(current===match && activeView==="lobby" && revision===lobbyRevision &&
          !document.hidden && !freshHostQuality(match) && performance.now()<end){
      await new Promise(resolve=>setTimeout(resolve,80));
    }
  }
  const preloadKey=match=>JSON.stringify([match.hostTeam,match.guestTeam,match.hostUniform,
    match.guestUniform,match.settings?.direction,match.settings?.quarters,match.settings?.scorebug,
    ...(match.league==="nfl"?["nfl"]:[]),
    ...(match.settings?.venue && match.settings.venue!=="home"?[match.settings.venue]:[])]);
  async function preloadMatchField(match){
    if(!sameLeague(match))throw Error("TEAM OR LEAGUE CHANGED. READY UP AGAIN.");
    if(match.league==="nfl")return window.RBC27FranchiseMatch.preloadOnline(match.guestTeam,match.hostTeam);
    const begun=performance.now();
    while(typeof window.RBC27PreloadMatchArt!=="function"){
      if(performance.now()-begun>12000)throw Error("Field switcher did not initialize");
      await new Promise(resolve=>setTimeout(resolve,80));
    }
    const result=await window.RBC27PreloadMatchArt(match.guestTeam,match.hostTeam,{onlineVenue:match.settings?.venue||"home"});
    if(result.some(part=>part.status!=="fulfilled"))
      throw Error("Unable to preload the selected stadium");
  }
  function waitForGuestField(key){
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{
        if(preloadPending?.key===key)preloadPending=null;
        reject(Error("Other player could not preload the field"));
      },25000);
      preloadPending={key,finish:(error)=>{
        clearTimeout(timer);preloadPending=null;
        error?reject(Error(error)):resolve();
      }};
    });
  }
  let lastLocalActivity=0, lastOpponentActivity=0;
  const AFK_LIMIT_MS=60000;
  function markActivity(event){
    if(activeView!=="game" || event?.isTrusted===false)return;
    lastLocalActivity=Date.now();
  }
  // Only actual local user activity counts, never network packets or animation.
  for(const name of ["pointerdown","pointermove","keydown","touchstart","wheel"])
    window.addEventListener(name,markActivity,{capture:true,passive:true});
  function watchActivity(){
    clearInterval(idleTimer);
    lastLocalActivity=Date.now();lastOpponentActivity=lastLocalActivity;
    idleTimer=setInterval(()=>{
      if(activeView!=="game" || !current)return;
      const now=Date.now();
      try{
        if(Array.from(navigator.getGamepads?.()||[]).some(p=>p &&
          (p.buttons.some(b=>b.pressed) || p.axes.some(a=>Math.abs(a)>.22))))
          lastLocalActivity=now;
      }catch(_){}
      // A participant watching the opposing offense or a kick is not AFK.
      // The match engine determines whether this peer actually owes input.
      if(window.RBC27H2HGameplay?.active &&
         !window.RBC27H2HGameplay.requiresLocalInput)lastLocalActivity=now;
      if(now-lastLocalActivity>=AFK_LIMIT_MS){quitGame();return;}
      if(now-lastOpponentActivity>=AFK_LIMIT_MS){remoteEnded();return;}
      sendEvent({type:"native-activity",idleFor:now-lastLocalActivity});
    },2000);
  }
  const styles = document.createElement("style");
  styles.textContent = [
    "@font-face{font-family:RBCByte;src:url('/html5game/ByteBounce.ttf') format('truetype');font-display:swap}",
    "@font-face{font-family:RBCPixel;src:url('/html5game/PixelPurl.ttf') format('truetype');font-display:swap}",
    "@font-face{font-family:RBCOperator8;src:url('/beta/PixelOperator8-Bold.woff2') format('woff2');font-display:swap}",
    "#rbc-h2h-root{--rbc-ui-fill:var(--rbu-fill,#0b3069);position:fixed;z-index:100000;inset:0;overflow:auto;background:var(--rbu-fill,#0b3069);color:white;font-family:RBCOperator8,monospace;display:none;overscroll-behavior:contain}",
    "#rbc-h2h-root *{box-sizing:border-box}",
    // Lobby on the ui-kit stage (lobby()).
    "#rbc-h2h-root .h2h-lobby{z-index:1;background:var(--rbu-fill,#0b3069)}#rbc-h2h-root .h2h-lobby h1{font:inherit;font-size:calc(var(--rbc-gp)*16);margin:0;line-height:1}",
    "#rbc-h2h-root .h2h-l-c{text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
    "#rbc-h2h-root .h2h-l-s{font-size:calc(var(--rbc-gp)*7);line-height:calc(var(--rbc-gp)*10)}#rbc-h2h-root .h2h-l-err{color:#ff9f6b}",
    "#rbc-h2h-root .h2h-l-two{line-height:calc(var(--rbc-gp)*10)}",
    "#rbc-h2h-root .h2h-l-tile{flex-direction:row;cursor:default;gap:calc(var(--rbc-gp)*4);padding:0 calc(var(--rbc-gp)*5)}#rbc-h2h-root .h2h-l-tile:active{transform:none}",
    "#rbc-h2h-root .h2h-l-kit{width:calc(var(--rbc-gp)*15);height:calc(var(--rbc-gp)*20);image-rendering:pixelated;flex:none}",
    "#rbc-h2h-root .h2h-l-logo{width:calc(var(--rbc-gp)*24);height:calc(var(--rbc-gp)*24);object-fit:contain;image-rendering:pixelated;flex:none}",
    "#rbc-h2h-root .h2h-l-name{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:left}",
    // Every other H2H screen sits on the same stage (page()): title row,
    // info in frames, plain list rows, square icon bottom left, main action
    // bottom centre. Positions are game pixels (RBC27UI.at).
    "#rbc-h2h-root .h2h-page{z-index:1;background:var(--rbu-fill,#0b3069)}",
    "#rbc-h2h-root .h2h-p-c{text-align:center;white-space:nowrap;overflow:hidden}",
    "#rbc-h2h-root .h2h-p-wrap{text-align:center;line-height:calc(var(--rbc-gp)*11)}",
    "#rbc-h2h-root .h2h-p-err{text-align:center;color:#ff9f6b}",
    "#rbc-h2h-root .h2h-p-big{font-size:calc(var(--rbc-gp)*12);line-height:calc(var(--rbc-gp)*14)}",
    "#rbc-h2h-root .h2h-p-code{font-size:calc(var(--rbc-gp)*24);letter-spacing:calc(var(--rbc-gp)*3);user-select:all;-webkit-user-select:all}",
    "#rbc-h2h-root .h2h-p-input{font:inherit;font-size:calc(var(--rbc-gp)*10);color:#fff;text-align:center;letter-spacing:calc(var(--rbc-gp)*1);text-transform:uppercase;padding:0 calc(var(--rbc-gp)*5);margin:0;border:0;outline:0;-webkit-user-select:text;user-select:text}",
    "#rbc-h2h-root .h2h-p-input.h2h-p-digits{font-size:calc(var(--rbc-gp)*16);letter-spacing:calc(var(--rbc-gp)*4)}",
    "#rbc-h2h-root .h2h-p-input::placeholder{color:#5d7096}",
    "#rbc-h2h-root .h2h-p-input[aria-invalid=true]{--rbc-ui-line:#ff9f6b}",
    "#rbc-h2h-root .h2h-p-rows>.rbc-ui-row>span{position:absolute}#rbc-h2h-root .h2h-p-rows>.rbc-ui-row{position:relative}",
    "#rbc-h2h-root .h2h-p-score{font-size:calc(var(--rbc-gp)*32);line-height:1;text-align:center}",
    "#rbc-h2h-root .h2h-p-two{line-height:calc(var(--rbc-gp)*11)!important;flex-direction:column}"
  ].join("\n");
  document.head.appendChild(styles);
  const root = document.createElement("div");
  root.id = "rbc-h2h-root";
  root.className = "rbc-ui-fields";
  root.setAttribute("role","dialog");
  root.setAttribute("aria-modal","true");
  root.setAttribute("aria-label",(window.RBC27Ultimate?.enabled("brand") ? window.RBC27Ultimate.title : "RBC27")+" online multiplayer");
  document.body.appendChild(root);
  // Prevent modal clicks from reaching the underlying GameMaker input loop.
  for(const type of ["pointerdown","pointerup","mousedown","mouseup","click","touchstart","touchend","wheel"])
    root.addEventListener(type,event=>event.stopPropagation());
  const esc = (value) => String(value||"").replace(/[&<>"']/g,s=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[s]));
  const buttonClick = (id,fn) => { const b=$(id); if(b)b.addEventListener("click",fn); };
  const error = (message) => {const node=$("h2h-error");if(node)node.textContent=message||"";};
  const status = (message) => {if(message===lastStatus)return;lastStatus=message; const n=$("h2h-status");if(n)n.textContent=message;};
  // One H2H screen on the ui-kit stage (menus/ui-kit.js), like the lobby.
  // The error line sits just above the bottom row on every screen.
  const page = (inner) => {stopStats();root.innerHTML='<div class="rbc-ui-screen h2h-page" style="display:flex"><div class="rbc-ui-stage">'+inner+
    '<div class="h2h-l-s h2h-p-err" id="h2h-error" role="alert" style="'+UI.at(40,216,400)+'"></div></div></div>';};
  const backIcon = (id) => UI.icon("back",{label:"Back",attrs:{id,style:UI.at(5,230,32,31)}});
  const mainButton = (label,id) => UI.button(label,{attrs:{id,style:UI.at(176,232,128,30)}});
  const frame = (x,y,w,h,title) => '<div class="rbc-ui-frame" style="'+UI.at(x,y,w,h)+'"><div class="rbc-ui-ft"><span>'+title+'</span></div></div>';
  const line = (x,y,w,text,cls,id) => '<div class="h2h-p-c'+(cls?" "+cls:"")+'"'+(id?' id="'+id+'"':"")+' style="'+UI.at(x,y,w)+'">'+text+'</div>';
  const show = (v) => {if(!v)stopStats();root.style.display=v?"block":"none";};
  async function loadTeams() {
    if(teams.size)return;
    const sources=["/html5game/v2/lookup.csv","/html5game/v2/d2/lookup.csv"];
    for(const source of sources) {
      try {
        const result=await fetch(source,{credentials:"same-origin"});
        if(!result.ok)continue;
        const lines=(await result.text()).replace(/\r/g,"").split("\n");
        const header=lines.shift().split("\t").map(x=>x.toLowerCase());
        const uid=header.indexOf("uid"),name=header.indexOf("name"),logo=header.indexOf("logo"),color=header.indexOf("color");
        if(uid<0||name<0)continue;
        for(const line of lines) {
          const parts=line.split("\t");const id=Number(parts[uid]);
          if(!Number.isInteger(id)||!parts[name])continue;
          teams.set(id,{id,name:parts[name],logo:parts[logo]||"",color:parts[color]||"",...affiliation(id)});
        }
      }catch(e){console.warn("[H2H] Team list unavailable",e.message)}
    }
  }
  function team(id){
    const club=nflClub(Number(id));
    if(club)return {id:Number(id),name:club.mascot,color:club.primary};
    return teams.get(Number(id))|| (Number(id)===DEFAULT_TEAM?{id:DEFAULT_TEAM,name:"Air Force",logo:"Air Force Logo.png",color:"0033A0",...affiliation(DEFAULT_TEAM)}:{id,name:"Choose Team",logo:"",color:"0b3069",...affiliation(id)});
  }
  function logo(id){
    if(nflClub(Number(id)))return window.RBC27FranchiseMatch?.logoUrl(id)||"";
    const value=team(id).logo;
    return value?"/html5game/logos/"+value.split("/").map(encodeURIComponent).join("/"):"";
  }
  function readUsernameInput(){
    const field=$("h2h-username-input");
    if(!field)return !!safeUsername(username);
    const checked=validateUsername(field.value);
    if(checked.error){
      field.setAttribute("aria-invalid","true");
      error(checked.error);
      return false;
    }
    field.removeAttribute("aria-invalid");
    username=checked.value;
    error("");
    try{localStorage.setItem(USERNAME_KEY,username);}catch(_){}
    scheduleProfile();
    return true;
  }
  // The online menu is the home screen's ONLINE tab
  // (html5game/mod/menus/home-screen.js). Leaving any H2H screen goes back
  // there; message (optional) shows as the home screen's toast. Without the
  // home screen (?home=0) a small stand-in menu offers the same four steps.
  function menu(message){
    activeView="menu";
    stopStats();
    const home=window.RBC27Home;
    if(home && typeof home.open==="function"){
      show(false);
      window.dispatchEvent(new Event("rbc27-online-closed"));
      home.open();
      if(typeof home.tab==="function")home.tab("online");
      if(message && typeof home.toast==="function")home.toast(message);
      return;
    }
    show(true);
    const at=UI.at;
    page(UI.header("ONLINE",{badges:false})+
      (splitOnline()?UI.button("COLLEGE H2H",{attrs:{"data-go":"random",style:at(60,56,170,40)}})+
        UI.button("NFL H2H",{attrs:{"data-go":"nfl",style:at(60,160,170,30)}}):
        UI.button("QUICK MATCH",{attrs:{"data-go":"random",style:at(60,56,170,40)}}))+
      UI.button("PRIVATE GAME",{attrs:{"data-go":"host",style:at(250,56,170,40)}})+
      UI.button("JOIN BY CODE",{attrs:{"data-go":"join",style:at(60,108,170,40)}})+
      UI.button("RECORDS",{attrs:{"data-go":"leaderboard",style:at(250,108,170,40)}})+
      UI.button(esc(username||"SET USERNAME"),{attrs:{"data-go":"name",style:at(splitOnline()?250:160,160,160,30)}})+
      UI.icon("close",{label:"Close",attrs:{id:"h2h-back",style:at(5,230,32,31)}}));
    buttonClick("h2h-back",()=>show(false));
    for(const b of root.querySelectorAll("[data-go]"))b.addEventListener("click",()=>go(b.dataset.go));
    if(message)error(message);
  }
  // A step of the ONLINE tab: QUICK MATCH (random), PRIVATE GAME (host),
  // JOIN BY CODE (join), RECORDS (leaderboard), the username (name).
  // Matchmaking needs a username first; without one the name screen asks
  // and then carries on to the step.
  function go(step){
    if(step==="nfl"&&(!splitOnline()||!window.RBC27FranchiseMatch?.preloadOnline||!nflClub(900000)||!window.RBC27FranchiseUniforms)){
      menu("NFL H2H IS NOT AVAILABLE ON THIS BUILD.");return;
    }
    const match=step==="random"?"random":step==="nfl"?"nfl-random":step==="host"?"create":null;
    // The home screen sits below this overlay; never leave it up under a match.
    // Claim the UI before suspending Career so its resume timer cannot
    // mistake a hidden home screen for a request to continue a save.
    show(true);
    if(window.RBC27CareerStart?.suspendForOnline?.()===false){
      menu("COULD NOT CLOSE CAREER GAME. RELOAD AND TRY AGAIN.");return;
    }
    if(window.RBC27Home?.state?.visible)window.RBC27Home.close();
    if(step==="name")nameScreen();
    else if(step==="leaderboard")leaderboard();
    else if(!safeUsername(username))nameScreen(match?()=>startMatch(match):joinMenu);
    else if(match)startMatch(match);
    else joinMenu();
  }
  function nameScreen(next){
    activeView="name";
    const at=UI.at;
    page(UI.header("USERNAME",{badges:false})+
      frame(110,56,260,58,"YOUR ONLINE NAME")+
      '<input id="h2h-username-input" class="rbc-ui-btn h2h-p-input" type="text" maxlength="16" autocomplete="nickname" '+
      'spellcheck="false" autocapitalize="characters" placeholder="ENTER A NAME" aria-label="Online username" value="'+esc(username)+'" style="'+at(124,72,232,28)+'">'+
      line(70,124,340,"LETTERS, NUMBERS, SPACES, - AND _ (16 MAX)","rbc-ui-dim h2h-l-s")+
      line(70,140,340,"OTHER PLAYERS SEE IT IN THE LOBBY AND ON RECORDS.","rbc-ui-dim h2h-l-s")+
      line(110,166,260,"ONLINE RECORD: ...","","h2h-own-record")+
      (!next&&accountEnabled?UI.button("GOOGLE ACCOUNT",{attrs:{id:"h2h-account",style:at(160,190,160,27)}}):"")+
      backIcon("h2h-back")+mainButton(next?"CONTINUE":"SAVE","h2h-name-save"));
    const field=$("h2h-username-input");
    field.addEventListener("input",()=>{field.removeAttribute("aria-invalid");error("");});
    buttonClick("h2h-back",()=>menu());
    if(!next&&accountEnabled)buttonClick("h2h-account",()=>{location.href="/account";});
    buttonClick("h2h-name-save",()=>{
      if(!readUsernameInput())return;
      syncProfile().catch(()=>{});
      if(next)next();else menu("USERNAME SAVED");
    });
    if(safeUsername(username))refreshOwnRecord();
    else $("h2h-own-record").textContent="";
    if(!next || !safeUsername(username))field.focus({preventScroll:true});
  }
  // RECORDS: one frame of plain rows like the game's League lists, ten a
  // page, paged with the edge triangles. Your own row is grey (the game
  // greys your team in its lists). The server sends 100 rows per request.
  const BOARD_ROWS=10, BOARD_BATCH=100, BOARD_LIMIT=300;
  const BOARD_OWN_KEY="rbc27-h2h-own-ranking-v1";
  function cachedBoardOwn(){try{return JSON.parse(localStorage.getItem(BOARD_OWN_KEY)||"null");}catch(_){return null;}}
  function rememberBoardOwn(own){
    if(!own||!Number.isInteger(own.wins)||own.wins<0||!Number.isInteger(own.losses)||own.losses<0||!(own.rank===null||(Number.isInteger(own.rank)&&own.rank>=1&&own.rank<=BOARD_LIMIT)))return null;
    try{localStorage.setItem(BOARD_OWN_KEY,JSON.stringify(own));}catch(_){}
    return own;
  }
  function boardOwnLabel(own){return own?"YOUR RECORD: "+recordLabel(own)+" · "+(own.rank?"#"+own.rank:"OUTSIDE TOP 300"):"";}
  const BOARD_COLS=[[0,22,"#"],[26,200,"USERNAME"],[232,70,"W-L"],[306,74,"WIN %"]];
  async function leaderboard(pageNo=0,batch=null){
    activeView="leaderboard";
    const at=UI.at,gp=UI.gp;
    page(UI.header("RECORDS",{badges:false})+
      '<div class="rbc-ui-frame" style="'+at(44,38,392,174)+'"><div class="rbc-ui-ft rbc-ui-cols">'+
        BOARD_COLS.map(([x,,label])=>'<span style="left:'+gp(6+x)+'">'+label+'</span>').join("")+'</div></div>'+
      '<div class="h2h-p-rows" id="h2h-board-rows" style="'+at(50,46,380,160)+'"></div>'+
      line(44,118,392,"LOADING RECORDS...","rbc-ui-dim","h2h-board-status")+
      '<button type="button" class="rbc-ui-tri rbc-ui-l" id="h2h-board-prev" aria-label="Previous page" style="'+at(18,113)+'" disabled></button>'+
      '<button type="button" class="rbc-ui-tri rbc-ui-r" id="h2h-board-next" aria-label="Next page" style="'+at(448,113)+'" disabled></button>'+
      line(70,226,340,boardOwnLabel(cachedBoardOwn()),"rbc-ui-dim h2h-l-s","h2h-board-own")+
      line(120,242,240,"TOP 300","rbc-ui-dim h2h-l-s","h2h-board-page")+
      backIcon("h2h-back"));
    buttonClick("h2h-back",()=>menu());
    const rows=$("h2h-board-rows"),notice=$("h2h-board-status");
    try{
      const offset=Math.floor(pageNo*BOARD_ROWS/BOARD_BATCH)*BOARD_BATCH;
      if(!batch || batch.offset!==offset){
        if(resetPromise)await resetPromise.catch(()=>{});
        syncProfile().catch(()=>{});
        const result=await api("leaderboard",{data:{offset}});
        // A late response from a closed screen could overwrite the new
        // account's cleared rank with the previous guest's result.
        if(activeView!=="leaderboard"||$("h2h-board-rows")!==rows)return;
        const players=(Array.isArray(result.players)?result.players:[]).filter(player=>
          Number.isInteger(player.wins)&&Number.isInteger(player.losses)&&Number.isFinite(player.winPct));
        batch={offset,players,total:Math.min(BOARD_LIMIT,Number(result.total)||players.length),own:rememberBoardOwn(result.own)};
      }
      if(activeView!=="leaderboard"||$("h2h-board-rows")!==rows)return;
      const pages=Math.max(1,Math.ceil(batch.total/BOARD_ROWS));
      pageNo=Math.min(pageNo,pages-1);
      const first=pageNo*BOARD_ROWS-batch.offset;
      const me=String(safeUsername(username)).toUpperCase();
      batch.players.slice(first,first+BOARD_ROWS).forEach((player,i)=>{
        const name=safeUsername(player.username)||"PLAYER";
        const row=document.createElement("div");
        row.className="rbc-ui-row"+((typeof player.isSelf==="boolean"?player.isSelf:name.toUpperCase()===me)?" rbc-ui-dim":"");
        [String(pageNo*BOARD_ROWS+i+1),name.toUpperCase(),recordLabel(player),player.winPct.toFixed(1)+"%"].forEach((value,c)=>{
          const cell=document.createElement("span");
          cell.textContent=value;
          cell.style.cssText="left:"+gp(BOARD_COLS[c][0])+";width:"+gp(BOARD_COLS[c][1]);
          row.appendChild(cell);
        });
        rows.appendChild(row);
      });
      notice.textContent=batch.players.length?"":"NO QUALIFYING PLAYERS YET";
      $("h2h-board-own").textContent=boardOwnLabel(batch.own);
      $("h2h-board-page").textContent="TOP 300"+(pages>1?" · PAGE "+(pageNo+1)+"/"+pages:"");
      const prev=$("h2h-board-prev"),next=$("h2h-board-next");
      prev.disabled=pageNo<=0;next.disabled=pageNo>=pages-1;
      prev.onclick=()=>leaderboard(pageNo-1,batch);
      next.onclick=()=>leaderboard(pageNo+1,batch);
    }catch(e){
      if(activeView!=="leaderboard"||$("h2h-board-rows")!==rows)return;
      notice.textContent="RECORDS UNAVAILABLE";
      error(String(e.message||"").toUpperCase());
      root.querySelector(".h2h-page .rbc-ui-stage").insertAdjacentHTML("beforeend",mainButton("RETRY","h2h-board-retry"));
      buttonClick("h2h-board-retry",()=>leaderboard(pageNo));
    }
  }
  function joinMenu(){
    activeView="join";
    page(UI.header("JOIN BY CODE",{badges:false})+
      frame(140,58,200,58,"MATCH CODE")+
      '<input id="h2h-code-input" class="rbc-ui-btn h2h-p-input h2h-p-digits" inputmode="numeric" maxlength="6" pattern="[0-9]{6}" placeholder="000000" autocomplete="off" aria-label="Six digit match code" style="'+UI.at(154,74,172,30)+'">'+
      line(60,130,360,"ASK YOUR FRIEND FOR THE 6-DIGIT CODE","rbc-ui-dim h2h-l-s")+
      line(60,144,360,"ON THEIR PRIVATE GAME SCREEN.","rbc-ui-dim h2h-l-s")+
      backIcon("h2h-back")+mainButton("JOIN","h2h-submit-code"));
    buttonClick("h2h-back",()=>menu());
    const doJoin=async()=>{const code=$("h2h-code-input").value.trim();if(!CODE_RE.test(code)){error("ENTER A SIX-DIGIT CODE");return;}await startMatch("join",code);};
    buttonClick("h2h-submit-code",doJoin);
    const codeField=$("h2h-code-input");
    codeField.addEventListener("input",()=>{
      const digits=codeField.value.replace(/\D/g,"").slice(0,6);
      if(codeField.value!==digits)codeField.value=digits;
    });
    codeField.addEventListener("keydown",e=>{
      e.stopPropagation();
      if(e.key==="Enter"){e.preventDefault();doJoin();}
    });
    codeField.focus({preventScroll:true});
  }
  // The wait screen for all three ways in. A private host sees the code to
  // send; Quick Match shows players online and the usual wait instead (its
  // code is never needed, even when this player ends up hosting).
  const STEP_TITLES={get random(){return splitOnline()?"COLLEGE H2H":"QUICK MATCH";},"nfl-random":"NFL H2H",create:"PRIVATE GAME",join:"JOIN BY CODE"};
  function waitPage(title,{code="",copy=false,estimate=false,status="CONNECTING...",hint=""}={}){
    const at=UI.at;
    let h=UI.header(title,{badges:false})+frame(100,46,280,124,code?"MATCH CODE":"MATCHMAKING");
    if(code){
      h+=line(100,62,280,esc(code),"h2h-p-code")+
        (copy?UI.button("COPY CODE",{attrs:{id:"h2h-copy",style:at(180,96,120,24)}}):"")+
        line(100,134,280,status,"","h2h-status")+
        line(100,150,280,"WAIT TIME 00:00","rbc-ui-dim","h2h-clock");
    }else{
      h+=line(100,68,280,status,"h2h-p-big","h2h-status")+
        line(100,96,280,"WAIT TIME 00:00","","h2h-clock")+
        (estimate?line(100,118,280,"ESTIMATED WAIT: CHECKING...","rbc-ui-dim","h2h-estimated-wait")+
          line(100,136,280,"","rbc-ui-good","h2h-online-count"):"");
    }
    if(hint)h+=line(60,182,360,hint,"rbc-ui-dim h2h-l-s");
    page(h+UI.icon("close",{label:"Cancel",attrs:{id:"h2h-cancel",style:at(5,230,32,31)}}));
    buttonClick("h2h-cancel",()=>leave());
  }
  function cancelAdmission(){
    const pending=admissionAttempt;admissionAttempt=null;
    clearInterval(admissionClock);admissionClock=null;
    if(!pending)return;
    pending.wake?.();
    if(pending.sent)api("cancel-wait",{data:{admissionTicket:pending.ticket}},true).catch(()=>{});
  }
  function admissionWait(pending,seconds){
    if(!pending.waiting){
      pending.waiting=true;waitPage(STEP_TITLES[pending.action]||"ONLINE",{status:"WAITING..."});
      clearInterval(admissionClock);
      const clock=()=>{
        const s=Math.floor((Date.now()-pending.started)/1000),el=$("h2h-clock");
        if(admissionAttempt===pending&&el)el.textContent="WAIT TIME "+String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0");
      };
      clock();admissionClock=setInterval(clock,1000);
    }
    // Slow, jittered retries; a waitlisted player creates no match, WebRTC
    // connection or state poller. Cancellation also wakes this delay.
    return new Promise(resolve=>{
      const timer=setTimeout(()=>{pending.wake=null;resolve();},Math.max(15000,Math.min(30000,Number(seconds||15)*1000))+Math.random()*4000);
      pending.wake=()=>{clearTimeout(timer);pending.wake=null;resolve();};
    });
  }
  async function startMatch(action,code){
    if(current || activeView==="connecting")return;
    const nfl=action==="nfl-random",league=nfl?"nfl":"college";
    if(nfl&&!splitOnline()){menu("NFL H2H IS NOT ENABLED.");return;}
    if(!safeUsername(username)){nameScreen(()=>startMatch(action,code));return;}
    const attempt=++matchmakingEpoch;
    const pending={ticket:admissionTicket(),action,started:Date.now(),sent:false,waiting:false,wake:null};
    admissionAttempt=pending;
    activeView="connecting";
    currentStep=action;
    waitPage(STEP_TITLES[action]||"ONLINE",{status:action==="join"?"JOINING "+esc(code||""):"CONNECTING..."});
    try {
      // The menu cannot own a live match. Retire stale server rows before
      // claiming a new lobby, including rows left by browser restarts.
      if(statsPending)await statsPending.catch(()=>{});
      await clearRemoteMatch();
      await syncProfile().catch(()=>{});
      if(attempt!==matchmakingEpoch || activeView!=="connecting")return;
      // Both-direction play is the shared default for new lobbies. The server
      // applies these settings only when this player ends up hosting, so a
      // random match that joins someone else's lobby never overwrites it.
      const quality=await sampleAdmissionQuality();
      if(attempt!==matchmakingEpoch || admissionAttempt!==pending)return;
      const extra={...(code?{code}:{}),data:{admissionTicket:pending.ticket,admissionQuality:quality,
        ...(code?{}:{settings:{even:true,direction:"both",quarters:2,scorebug:nfl?"nflespn":"espn"}})}};
      let data;
      while(attempt===matchmakingEpoch && admissionAttempt===pending && activeView==="connecting"){
        pending.sent=true;
        try{data=await api(action,extra);}
        catch(e){
          // A transient failure after queuing must not discard the ticket or
          // its place. Permanent server errors (penalties etc.) still surface.
          if(pending.waiting && /SERVER BUSY|FAILED TO FETCH|NETWORKERROR|LOAD FAILED|DID NOT RESPOND|TEMPORARILY UNAVAILABLE/i.test(e.message||"")){
            await admissionWait(pending,20);continue;
          }
          if(nfl&&/Invalid operation|Invalid match code|Unknown action/i.test(e.message))throw Error("NFL H2H IS NOT AVAILABLE ON THIS SERVER.");
          throw e;
        }
        if(attempt!==matchmakingEpoch || admissionAttempt!==pending || activeView!=="connecting"){
          if(data.code)api("leave",{code:data.code}).catch(()=>{});
          else if(data.waiting)api("cancel-wait",{data:{admissionTicket:pending.ticket}},true).catch(()=>{});
          return;
        }
        if(!data.waiting)break;
        await admissionWait(pending,data.retryAfterSeconds);
      }
      if(attempt!==matchmakingEpoch || admissionAttempt!==pending || activeView!=="connecting")return;
      if(!CODE_RE.test(data?.code||"") || !["host","guest"].includes(data.role))throw Error("Online service unavailable");
      if((data.league??"college")!==league){
        api("leave",{code:data.code}).catch(()=>{});
        throw Error("THE SERVER DID NOT CONFIRM THIS LEAGUE.");
      }
      admissionAttempt=null;clearInterval(admissionClock);admissionClock=null;
      remoteClean=false;
      current={code:data.code,role:data.role,league,public:nfl||action==="random",push:data.transport==="push"};
      const match=current;
      launched=false;
      waitSince=Date.now(); latestSignal=0;lastState=null;unconnectedSince=0;iceConfig=null;
      waiting();
      await update();
      if(current!==match)return;
      connectPush(match);
      pollTimer=setInterval(update,1600);
    } catch(e) {
      if(attempt===matchmakingEpoch){cancelAdmission();current=null;status("UNAVAILABLE");error(e.message);}
    }
  }
  function waiting() {
    if(!current)return;
    activeView="waiting";
    const isHost=current.role==="host",title=STEP_TITLES[currentStep]||"ONLINE";
    if(current.public)waitPage(title,{estimate:true,status:"SEARCHING...",hint:"KICKOFF SETUP OPENS WHEN AN OPPONENT JOINS."});
    else if(isHost)waitPage(title,{code:current.code,copy:true,status:"WAITING FOR PLAYER...",hint:"SEND THIS CODE TO A FRIEND. THEY TAP JOIN BY CODE."});
    else waitPage(title,{status:"JOINING "+esc(current.code)+"..."});
    buttonClick("h2h-copy",()=>{
      navigator.clipboard?.writeText(current.code).then(()=>{const b=$("h2h-copy");if(b)b.textContent="COPIED";}).catch(()=>{});
    });
    if(current.public)startStats();
  }

  // The lobby in the game's layout (menus/ui-kit.js stage), like Exhibition:
  // each player's school as a team-colour tile with CHANGE TEAM (the grid
  // team picker, menus/team-picker.js) and ROSTER, your uniform and the match
  // settings as buttons that cycle their value (like the Options screen).
  // No browser dropdowns. Only the host can change the settings.
  const SETTINGS=[
    ["even","EVEN",[[true,"ON"],[false,"OFF"]]],
    ["direction","DRIVE",[["both","BOTH"],["right","RIGHT"],["left","LEFT"]]],
    ["quarters","QUARTERS",[[1,"1 MIN"],[2,"2 MINS"],[3,"3 MINS"],[5,"5 MINS"]]],
    ["scorebug","SCOREBUG",[["espn","ESPN"],["rb","ORIGINAL RB"],["cw","CW"],["abc","ABC"],["fox","FOX"],["cbs","CBS"],["nbc","NBC"],["cfp","CFP"],["tnt","TNT"],["usa","USA"],["flosports","FLOSPORTS"],["swactv","SWAC TV"]]]
  ];
  // A separately deployed coordinator advertises the extended settings via venue.
  const extendedSettings=state=>typeof state?.settings?.venue==="string";
  const NFL_BROADCASTS=[["nflespn","ESPN"],["nflfox","FOX"],["cbs","CBS"],["nflnbc","NBC"],["nfltnf","PRIME TNF"],["nflnetflix","NETFLIX"],["rb","ORIGINAL RB"]];
  const choicesFor=(key,values,state)=>key!=="scorebug"?values:state?.league==="nfl"?NFL_BROADCASTS:!extendedSettings(state)?values.slice(0,2):values;
  const venueChoice=v=>v&&v!=="home"?{uid:/^\d+$/.test(v)?Number(v):v,neutral:!/^\d+$/.test(v)}:null;
  function lobbySettings(state){
    const s=state&&state.settings||{};
    return {even:!!s.even,direction:["both","right","left"].includes(s.direction)?s.direction:"both",
      quarters:SETTINGS[2][2].some(([v])=>v===Number(s.quarters))?Number(s.quarters):3,
       scorebug:choicesFor("scorebug",SETTINGS[3][2],state).some(([v])=>v===s.scorebug)?s.scorebug:state?.league==="nfl"?"nflespn":"espn",
       ...(extendedSettings(state)?{venue:s.venue}:{})};
  }
  function teamColour(tid){
    const c=String(team(tid).color||"");
    return /^[0-9a-f]{6}$/i.test(c)?"#"+c:"var(--rbu-fill,#0b3069)";
  }
  function teamColumn(which,x,owner){
    const at=UI.at;
    return '<div class="h2h-l-c" style="'+at(x-4,34,150)+'">'+owner+' &middot; <span class="rbc-ui-dim" id="h2h-'+which+'-username"></span></div>'+
      '<div class="rbc-ui-btn rbc-ui-tile h2h-l-tile" id="h2h-'+which+'-tile" style="'+at(x,48,142,40)+'">'+
      '<canvas id="h2h-'+which+'-kit" class="h2h-l-kit" width="15" height="20" aria-label="Native uniform preview"></canvas>'+
      '<img id="h2h-'+which+'-logo" class="h2h-l-logo" style="display:none" alt="">'+
      '<span id="h2h-'+which+'-name" class="h2h-l-name"></span></div>'+
      UI.button("CHANGE<br>TEAM",{cls:"h2h-l-two",attrs:{id:"h2h-"+which+"-change",style:at(x,96,68,30)}})+
      UI.button("ROSTER",{attrs:{id:"h2h-"+which+"-roster",style:at(x+74,96,68,30)}})+
      '<div class="h2h-l-c" id="h2h-'+which+'-ready" style="'+at(x,134,142)+'">NOT READY</div>';
  }
  // Preserve the canonical "ALT 4" form used by the Supabase RPC and native game.
  // Accept both ALT4 and ALT 4 when reading lobby state from older clients.
  const kitKey = name => {
    const compact=String(name||"HOME").toUpperCase().replace(/\s+/g,"");
    return /^ALT(?:10|[1-9])$/.test(compact)?"ALT "+compact.slice(3):compact;
  };
  // CHANGE TEAM: the grid picker, with the lobby's own team list
  // (division and conference from affiliation()).
  function pickTeam(which){
    if(!window.RBC27TeamPicker||!current||which!==current.role)return;
    const match=current;
    const onPick=uid=>{if(current===match&&activeView==="lobby")changeTeam(which,uid);};
    if(match.league==="nfl"){
      const teams={};
      for(let uid=900000;uid<900032;uid++){
        const club=nflClub(uid);
        teams[uid]={name:club.mascot,conference:uid<900016?1:2,color:"#"+club.primary};
      }
      window.RBC27TeamPicker.open({title:"NFL H2H",teams,conferenceTabs:true,zIndex:100001,
        confs:{1:{name:"AFC",tier:1},2:{name:"NFC",tier:1}},
        selected:lastState[which+"Team"],onPick});
      return;
    }
    // The picker keys conferences by number: one id per division + conference.
    const tier={FBS:1,FCS:2,D2:3},ids=new Map(),confs={},list={};
    for(const t of teams.values()){
      const key=t.division+"|"+t.conference;
      if(!ids.has(key)){ids.set(key,ids.size+1);confs[ids.size]={name:String(t.conference).toUpperCase(),tla:String(t.conference).toUpperCase(),tier:tier[t.division]||2};}
      list[t.id]={name:t.name,conference:ids.get(key)};
    }
    window.RBC27TeamPicker.open({title:"CHANGE TEAM",teams:list,confs,zIndex:100001,
      selected:Number(lastState?.[which+"Team"])||DEFAULT_TEAM,onPick});
  }
  function changeTeam(which,uid){
    const tid=Number(uid);
    const chosen=kitKey(lastState?.[which+"Uniform"]||(which==="guest"?"AWAY":"HOME"));
    const choices=window.RBC27H2HKit?.available(tid)||["HOME","AWAY"];
    // Team changes must not carry an unavailable previous team's alternate.
    const uniform=choices.some(name=>kitKey(name)===chosen)?chosen:(which==="guest"?"AWAY":"HOME");
    change({team:tid,uniform});
  }
  // Wires one player's buttons; only your own side can be changed.
  function fillTeamSelect(which){
    const pick=$("h2h-"+which+"-change");
    if(!pick||!current)return;
    const own=which===current.role;
    pick.disabled=!own;pick.classList.toggle("rbc-ui-off",!own);
    pick.onclick=()=>pickTeam(which);
    const roster=$("h2h-"+which+"-roster");
    if(roster)roster.onclick=()=>error("THE NATIVE ROSTER VIEW IS NOT YET CONNECTED TO ONLINE LOBBIES");
  }
  function lobby(){
    activeView="lobby";
    refreshMatchRecords();
    stopStats();
    const at=UI.at,isHost=current.role==="host";
    let h='<div class="rbc-ui-screen h2h-lobby" style="display:flex"><div class="rbc-ui-stage">'+
      UI.header(current.public&&splitOnline()?STEP_TITLES[currentStep]:"ONLINE MATCH",{badges:false,right:"CODE "+esc(current.code)})+
      teamColumn("guest",14,"AWAY")+teamColumn("host",324,"HOME");
    h+='<div class="rbc-ui-frame" style="'+at(168,44,144,40)+'"><div class="rbc-ui-ft"><span>YOUR UNIFORM</span></div></div>'+
      UI.button("HOME",{attrs:{id:"h2h-uniform",style:at(176,54,128,22)}});
    h+='<div class="rbc-ui-frame" style="'+at(168,96,144,126)+'"><div class="rbc-ui-ft"><span>SETTINGS</span></div></div>';
    SETTINGS.forEach(([key,label],i)=>{
      const y=106+i*28;
      h+='<div class="h2h-l-c" style="'+at(172,y+7,70)+';text-align:right">'+label+'</div>'+
        UI.button("",{cls:isHost?"":"rbc-ui-off",attrs:{id:"h2h-set-"+key,"data-key":key,style:at(248,y,58,22)}});
    });
    h+='<div class="rbc-ui-dim h2h-l-s" style="'+at(14,156,142)+'">TAP A SETTING TO CYCLE IT. ONLY THE HOST CAN CHANGE THEM.</div>'+
      '<div class="rbc-ui-dim h2h-l-s" id="h2h-network" style="'+at(324,156,142)+'">CONNECTING...</div>'+
      '<div class="h2h-l-s h2h-l-err" id="h2h-error" role="alert" style="'+at(14,196,142)+'"></div>'+
      '<div class="rbc-ui-dim h2h-l-s" style="'+at(324,196,142)+'">KICKOFF STARTS WHEN BOTH PLAYERS ARE READY.</div>'+
      UI.icon("close",{label:"Quit match",attrs:{id:"h2h-leave",style:at(5,230,32,31)}})+
      UI.button("READY?",{attrs:{id:"h2h-ready",style:at(176,232,128,30)}})+
       UI.button("STADIUM<br>HOME",{cls:"h2h-l-two"+(isHost?"":" rbc-ui-off"),attrs:{id:"h2h-stadium",style:at(324,232,142,30)}})+'</div></div>';
    root.innerHTML=h;
    buttonClick("h2h-leave",()=>leave());
    buttonClick("h2h-ready",()=>change({ready:!((lastState||{})[current.role+"Ready"])}));
    buttonClick("h2h-stadium",()=>{
      if(current?.role!=="host"||current.league==="nfl"||!extendedSettings(lastState)||!window.RBC27Stadium)return;
      if(lastState.hostReady||launching){error("UNREADY TO CHANGE STADIUM");return;}
      const match=current;
      window.RBC27Stadium.open({selected:venueChoice(lastState.settings.venue),onPick:pick=>{
        if(current!==match||activeView!=="lobby"||current.role!=="host")return;
        const s=lobbySettings(lastState);const venue=pick?String(pick.uid):"home";
        if(s.venue!==venue)change({settings:{...s,venue}});
      }});
    });
    buttonClick("h2h-uniform",()=>{
      const tid=Number(lastState?.[current.role+"Team"])||DEFAULT_TEAM;
      const choices=window.RBC27H2HKit?.available(tid)||["HOME","AWAY"];
      const now=kitKey(lastState?.[current.role+"Uniform"]||(current.role==="guest"?"AWAY":"HOME"));
      const i=choices.findIndex(name=>kitKey(name)===now);
      change({uniform:kitKey(choices[(i+1)%choices.length])});
    });
    fillTeamSelect("host");fillTeamSelect("guest");
    for(const [key,,values] of SETTINGS){
      const b=$("h2h-set-"+key);
      b.disabled=!isHost;
      b.onclick=()=>{
        const choices=choicesFor(key,values,lastState);
        const s=lobbySettings(lastState),i=choices.findIndex(([v])=>v===s[key]);
        s[key]=choices[(i+1)%choices.length][0];
        change({settings:s});
      };
    }
    if(lastState)syncLobby(lastState);
  }
  async function change(data){
    if(!current || activeView!=="lobby")return;
    const match=current;
    // Any edit invalidates a pending BOTH-READY field preload. Never start
    // an old team/settings combination after either side changes a select.
    lobbyRevision++;
    try{
      await api("update",{code:match.code,data});
      if(current!==match || activeView!=="lobby")return;
      error("");
      sendEvent({type:"lobby-changed"});
      await update(true);
    }catch(e){if(current===match)error(e.message)}
  }
  function syncLobby(state) {
    if(activeView!=="lobby"||!current)return;
    for(const who of ["host","guest"]){
      $("h2h-"+who+"-username").textContent=(who===current.role?username:(peerUsername||"WAITING"))+(matchRecords?.[who+"Record"]?" ("+recordLabel(matchRecords[who+"Record"])+")":"");
      const tid=Number(state[who+"Team"])||DEFAULT_TEAM;
      const kitName=kitKey(state[who+"Uniform"]||(who==="guest"?"AWAY":"HOME"));
      if(who===current.role){
        const choices=window.RBC27H2HKit?.available(tid)||["HOME","AWAY"];
        $("h2h-uniform").textContent=choices.find(name=>kitKey(name)===kitName)||choices[0];
      }
      $("h2h-"+who+"-name").textContent=team(tid).name.toUpperCase();
      $("h2h-"+who+"-tile").style.setProperty("--rbc-ui-fill",teamColour(tid));
      const teamLogo=$("h2h-"+who+"-logo"),imageUrl=logo(tid);
      teamLogo.style.display=imageUrl?"":"none";
      if(!imageUrl)teamLogo.removeAttribute("src");
      else if(teamLogo.getAttribute("src")!==imageUrl)teamLogo.setAttribute("src",imageUrl);
      // Packed NFL art resolves asynchronously. Ignore an old decode if
      // the player has since picked a different team or left the lobby.
      if(!imageUrl&&state.league==="nfl"){
        const match=current;
        window.RBC27FranchiseMatch.logoUrlReady(tid).then(url=>{
          if(url&&current===match&&lastState?.[who+"Team"]===tid&&teamLogo.isConnected){
            teamLogo.src=url;teamLogo.style.display="";
          }
        });
      }
      const ready=$("h2h-"+who+"-ready");
      ready.textContent=state[who+"Ready"]?"READY":"NOT READY";
      ready.className="h2h-l-c "+(state[who+"Ready"]?"rbc-ui-good":"rbc-ui-dim");
      const previewKey=tid+"|"+kitName;
      if(lastPreview[who]!==previewKey){
        lastPreview[who]=previewKey;
        const canvas=$("h2h-"+who+"-kit");
        if(canvas){
          canvas.style.visibility="hidden";
          Promise.resolve(window.RBC27H2HKit?.draw(canvas,tid,kitName))
            .then(ok=>{if(!ok&&lastPreview[who]===previewKey)lastPreview[who]="";})
            .catch(e=>{if(lastPreview[who]===previewKey)lastPreview[who]="";console.warn("[RBC27 H2H uniform preview]",e)});
        }
      }
    }
    const s=lobbySettings(state);
    for(const [key,,values] of SETTINGS){
      const b=$("h2h-set-"+key);
      const choices=choicesFor(key,values,state);
      b.textContent=(choices.find(([v])=>v===s[key])||choices[0])[1];
      b.disabled=current.role!=="host";
    }
    const stadium=$("h2h-stadium");
    if(stadium){
      const supported=state.league!=="nfl"&&extendedSettings(state),picked=venueChoice(s.venue);
      const name=picked?(window.RBC27Stadium?.name(picked.uid)||String(picked.uid)):"HOME";
      stadium.innerHTML="STADIUM<br>"+esc(name.length>17?name.slice(0,16)+".":name);
      stadium.title=name;
      stadium.disabled=!supported||current.role!=="host";
      stadium.classList.toggle("rbc-ui-off",stadium.disabled);
      stadium.style.display=supported?"":"none";
    }
    $("h2h-ready").textContent=state[current.role+"Ready"]?"UNREADY":"READY?";
    $("h2h-network").textContent=connectionStatus;
    maybeLaunch(state);
  }
  const safeBoardRank=rank=>Number.isInteger(rank) && rank>=1 && rank<=300?rank:null;
  function startNativeGame(match){
    if(launched || !current || !window.RBC27H2HGameplay || !sameLeague(match))return false;
    const started=window.RBC27H2HGameplay.start({
      ...match,hostUsername:safeUsername(match.hostUsername),
      guestUsername:safeUsername(match.guestUsername),
      hostRank:safeBoardRank(match.hostRank),guestRank:safeBoardRank(match.guestRank),
      role:current.role,code:current.code
    },{sendControl,sendEvent,
      // Unreliable visual snapshots should never queue behind seconds of
      // old animation data when a guest connection temporarily slows down.
      canSendState:(limit=96*1024)=>inputs?.readyState==="open" &&
        inputs.bufferedAmount<limit,
      bufferedStateBytes:()=>inputs?.bufferedAmount||0});
    if(!started)return false;
    if(current.role==="host" && Number.isFinite(latency))window.RBC27H2HGameplay?.setNetworkRtt?.(latency);
    launched=true;activeView="game";show(false);watchActivity();
    return true;
  }
  async function maybeLaunch(state){
    if(!current || current.role!=="host" || launched || launching ||
       !state?.hostReady || !state?.guestReady || state.status!=="lobby" ||
       events?.readyState!=="open" || inputs?.readyState!=="open" ||
        !peerProfileKnown)return;
    launching=true;
    const code=current.code,revision=lobbyRevision;
    let match={league:leagueOf(state),hostTeam:Number(state.hostTeam),guestTeam:Number(state.guestTeam),
      hostUniform:state.hostUniform,guestUniform:state.guestUniform,
      hostUsername:username,guestUsername:peerUsername,
      settings:{...state.settings}};
    try{
      const status=$("h2h-status");
      if(status)status.textContent="LOADING BOTH FIELDS...";
      const key=preloadKey(match);
      const selectingHost=current.public && current.push && state.hostSelection===1;
      const lobby=current;
      if(selectingHost && !freshHostQuality(lobby))await waitForHostQuality(lobby,revision);
      if(current!==lobby || current.code!==code || activeView!=="lobby" || revision!==lobbyRevision)return;
      const swapHost=selectingHost && freshHostQuality(lobby) &&
        preferGuestHost(lobby.localHostQuality,lobby.peerHostQuality,
          lobby.localHostPowerLimited,lobby.peerHostPowerLimited);
      if(swapHost)match=reverseMatchSides(match);
      const fieldKey=preloadKey(match);
      const guestReady=waitForGuestField(fieldKey);
      sendEvent({type:"native-preload-request",key:fieldKey,match});
      await Promise.all([preloadMatchField(match),guestReady]);
      if(!current || current.code!==code || activeView!=="lobby" ||
         revision!==lobbyRevision)return;
      // Settings updates atomically unready both players on the server.
      // Verify the latest state before START, not a stale local snapshot.
      const fresh=await api("state",{code});
      if(!current || current.code!==code || activeView!=="lobby" ||
         revision!==lobbyRevision)return;
      lastState=fresh;
      const freshMatch={league:leagueOf(fresh),hostTeam:Number(fresh.hostTeam),guestTeam:Number(fresh.guestTeam),
        hostUniform:fresh.hostUniform,guestUniform:fresh.guestUniform,
        settings:{...fresh.settings}};
      if(fresh.status!=="lobby" || !fresh.hostReady || !fresh.guestReady ||
         preloadKey(freshMatch)!==key || (swapHost && fresh.hostSelection!==1)){syncLobby(fresh);return;}
      if(!window.RBC27H2HGameplay){
        error("NATIVE GAME ENGINE NOT READY. STAYING IN LOBBY.");
        await api("update",{code,data:{ready:false}});
        sendEvent({type:"lobby-changed"});
        return;
      }
      const started=await api("start",{code,...(swapHost?{data:{swapHost:true}}:{})});
      if(!current || current.code!==code)return;
      // Only the authoritative server response is allowed to switch roles.
      // Never attempt an unconfirmed swap or move simulation mid-match.
      if(swapHost){
        if(started.hostSwapped!==true)throw Error("Host selection was not accepted");
        current.role="guest";
      }
      if(started.matchId){current.recordMatchId=started.matchId;match.recordMatchId=started.matchId;}
      // Records are optional during rollout; a stats outage must not block play.
      try{
        const records=await readRecords(code);
        match.hostRecord=recordLabel(records.hostRecord);match.guestRecord=recordLabel(records.guestRecord);
        // Read after start: the coordinator may have swapped home/away.
        // Both clients render this same kickoff snapshot for the whole match.
        match.hostRank=safeBoardRank(records.hostRank);match.guestRank=safeBoardRank(records.guestRank);
        current.recordMatchId=records.matchId;match.recordMatchId=records.matchId;
      }catch(_){}
      if(!current || current.code!==code)return;
      if(startNativeGame(match))sendEvent({type:"native-game-start",match,...(swapHost?{hostSwapped:true}:{})});
      else error("NATIVE GAME FAILED TO START. USE QUIT MATCH TO REJOIN.");
    }catch(e){
      if(preloadPending)preloadPending.finish(e.message);
      if(current?.code===code && activeView==="lobby"){
        error(e.message);
        // Failed preload or settings races should not repeatedly trigger
        // another launch attempt, or delete both players' match.
        api("update",{code,data:{ready:false}}).then(()=>{
          sendEvent({type:"lobby-changed"});update(true);
        }).catch(console.warn);
      }
    }
    finally{launching=false;}
  }
  async function update(force=false){
    if(!current)return;
    if(activeView==="waiting"){
      const s=Math.floor((Date.now()-waitSince)/1000);
      const clock=$("h2h-clock");if(clock)clock.textContent="WAIT TIME "+String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0");
    }
    // A menu-change packet received during an in-flight state request must
    // not be lost: refresh once more immediately after the older poll exits.
    if(sendingPoll){if(force)pendingStateRefresh=true;return;}
    const now=Date.now(),connected=peer?.connectionState==="connected"&&events?.readyState==="open"&&inputs?.readyState==="open";
    if(connected||activeView!=="lobby")unconnectedSince=0;
    else if(!unconnectedSince)unconnectedSince=now;
    else if(now-unconnectedSince>UNCONNECTED_GIVE_UP_MS){connectFailed();return;}
    const unconnectedMs=unconnectedSince?now-unconnectedSince:0;
    if(usePushHeartbeatOnly(activeView,connected,
      pushHealthy() && pushLeaseAckAt>0 && now-pushLeaseAckAt<45000,force))return;
    const pollDelay=pushHealthy()&&!pollFailures?60000:statePollDelay(activeView,connected,now-waitSince,pollFailures,unconnectedMs);
    if(!force&&now-lastStatePollAt<pollDelay)return;
    if(force&&pollFailures&&now-lastStatePollAt<Math.min(30000,5000*Math.pow(2,Math.min(pollFailures-1,3))))return;
    const match=current;
    sendingPoll=true;
    lastStatePollAt=Date.now();
    // Handshake messages and relay servers come back with the state itself
    // (one request instead of two), only while the peers still need them.
    const wantSignals=["waiting","lobby"].includes(activeView) &&
      (!connected || now-lastSignalPollAt>=30000 || (match.push&&force));
    try{
      const state=await api("state",{code:match.code,
        ...(wantSignals?{withSignals:true,since:latestSignal}:{}),
        ...(iceConfig?{}:{withIce:true})});
      if(current!==match || match.code!==state.code)return;
      if(leagueOf(state)!==match.league){
        cleanupLocal();api("leave",{code:match.code}).catch(()=>{});
        menu("MATCH LEAGUE CHANGED. PLEASE TRY AGAIN.");return;
      }
      if(!iceConfig&&"ice" in state)iceConfig=Array.isArray(state.ice)&&state.ice.length?state.ice:DEFAULT_ICE;
      pollFailures=0;
      const was=lastState?.guestName;lastState=state;
      const otherPresent=!!state.guestName;
      if(!otherPresent && activeView==="game"){remoteEnded();return;}
      if(!otherPresent && activeView==="lobby" && was){remoteEnded();return;}
      if(!otherPresent&&peer)closePeer();
      if(activeView==="waiting"&&otherPresent)lobby();
      if(activeView==="waiting"){
        status(current.public?"SEARCHING...":current.role==="host"?"WAITING FOR PLAYER...":"JOINING "+current.code+"...");
        const s=Math.floor((Date.now()-waitSince)/1000);
        if($("h2h-clock"))$("h2h-clock").textContent="WAIT TIME "+String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0");
      }
      if(otherPresent&&!was&&activeView==="waiting")status("MATCH FOUND!");
      if(otherPresent&&!peer&&current.role==="host")await beginPeer(true);
      // Keep reading reliable signaling even when the OLD peer still claims
      // to be connected: a replacement host offer can arrive before ICE has
      // noticed that the previous connection is dead.
      // Signals that arrive before this player reaches the lobby stay on the
      // server (latestSignal is not advanced) and come back next poll.
      if(otherPresent && activeView==="lobby" && Array.isArray(state.events)){
        lastSignalPollAt=Date.now();
        for(const event of state.events){
          if(match.push&&Number(event.id)<=latestSignal)continue;
          latestSignal=Math.max(latestSignal,Number(event.id));
          await receiveSignal(event.data);
        }
        if(match.push&&state.events.length===50)pendingStateRefresh=true;
      }
      if(activeView==="lobby")syncLobby(state);
    }catch(e){
      if(current!==match)return;
      pollFailures=Math.min(pollFailures+1,5);
      error(e.message);
      // Only the server saying the match is gone, or an explicit peer QUIT,
      // can close a lobby. ICE disconnects aren't proof of abandonment.
      if(/expired|closed|participant/i.test(e.message))remoteEnded();
    }finally{
      sendingPoll=false;
      if(pendingStateRefresh && current && (activeView==="lobby"||(current.push&&["waiting","game"].includes(activeView)))){
        pendingStateRefresh=false;
        Promise.resolve().then(()=>update(true));
      }else pendingStateRefresh=false;
    }
  }
  // No WebRTC link after UNCONNECTED_GIVE_UP_MS: some networks block direct
  // device-to-device traffic. Stop polling and free the match for both sides.
  function connectFailed(){
    const previous=current;
    cleanupLocal();
    menu("COULDN'T CONNECT. TRY AGAIN OR USE ANOTHER NETWORK.");
    if(previous)api("leave",{code:previous.code}).catch(()=>{});
  }
  async function signal(payload){
    if(current)await api("signal",{code:current.code,data:payload});
  }
  function closePeer(){
    clearInterval(pingTimer);pingTimer=null;
    const previous=peer;
    // Clear ownership BEFORE calling .close(): its delayed ICE/channel
    // callbacks must never close a replacement peer or retire the lobby.
    peer=null;inputs=null;events=null;remoteIce=[];
    if(current){current.peerHostQualityAt=-Infinity;current.localHostQualityAt=-Infinity;current.qualitySampling=null;}
    try{previous?.close()}catch(_){}
    connectionStatus="DISCONNECTED";
  }
  function scheduleLobbyReconnect(){
    if(!current || activeView!=="lobby" || lobbyReconnectTimer)return;
    connectionStatus="RECONNECTING...";
    lobbyReconnectTimer=setTimeout(async()=>{
      lobbyReconnectTimer=null;
      if(!current || activeView!=="lobby")return;
      if(peer?.connectionState==="connected" &&
         events?.readyState==="open" && inputs?.readyState==="open")return;
      const code=current.code,role=current.role;
      closePeer();
      // The original host creates a fresh WebRTC offer. The guest waits for
      // it using the existing authenticated signaling RPC / match code.
      if(role==="host"){
        try{await beginPeer(true)}catch(e){console.warn("[H2H] Lobby reconnect:",e)}
      }
      if(current?.code===code && activeView==="lobby")update(true);
    },3000);
  }
  async function beginPeer(host){
    if(peer)return;
    if(!window.RTCPeerConnection){connectionStatus="WEBRTC UNSUPPORTED";return;}
    connectionStatus="CONNECTING PEERS...";
    const connection=new RTCPeerConnection({iceServers:iceConfig||DEFAULT_ICE});
    peer=connection;
    // Candidates found before the offer/answer is sent are already inside its
    // SDP (see sendDescription), so only late ones go out one by one. Each
    // signal is a billed server request.
    // Late candidates queue behind the offer/answer request so they never
    // reach the other side before the description they belong to.
    connection.rbcSignals=null;
    connection.onicecandidate=e=>{
      if(peer!==connection || !e.candidate || !connection.rbcSignals)return;
      const candidate={type:"candidate",candidate:e.candidate.toJSON()};
      connection.rbcSignals=connection.rbcSignals.catch(()=>{})
        .then(()=>peer===connection&&signal(candidate)).catch(console.warn);
    };
    connection.onconnectionstatechange=()=>{
      if(peer!==connection)return;
      connectionStatus=connection.connectionState.toUpperCase();
      if(connection.connectionState==="connected"){
        clearTimeout(lobbyReconnectTimer);lobbyReconnectTimer=null;
        startPings();
      }else if(["disconnected","failed","closed"].includes(connection.connectionState)){
        if(activeView==="lobby")scheduleLobbyReconnect();
        else if(activeView==="game" && ["failed","closed"].includes(connection.connectionState))
          remoteEnded();
      }
      if(activeView==="lobby"&&lastState)syncLobby(lastState);
    };
    connection.ondatachannel=e=>{if(peer===connection)setChannel(e.channel,connection)};
    if(host){
      setChannel(connection.createDataChannel("controls",{ordered:false,maxRetransmits:0}),connection);
      setChannel(connection.createDataChannel("events",{ordered:true}),connection);
      const offer=await connection.createOffer();
      if(peer!==connection)return;
      await connection.setLocalDescription(offer);
      await sendDescription(connection,"offer");
    }
  }
  // Wait briefly for ICE gathering so the offer/answer carries every address
  // in one signal. Anything slower than ICE_GATHER_MS trickles afterwards.
  const ICE_GATHER_MS=2000;
  async function sendDescription(connection,type){
    if(connection.iceGatheringState!=="complete"){
      await new Promise(resolve=>{
        const done=()=>{clearTimeout(timer);connection.removeEventListener("icegatheringstatechange",check);resolve();};
        const check=()=>{if(connection.iceGatheringState==="complete")done();};
        const timer=setTimeout(done,ICE_GATHER_MS);
        connection.addEventListener("icegatheringstatechange",check);
      });
    }
    if(peer!==connection)return;
    connection.rbcSignals=signal({type,sdp:connection.localDescription.sdp});
    await connection.rbcSignals;
  }
  function setChannel(channel,connection=peer){
    if(channel.label==="controls")inputs=channel;
    else if(channel.label==="events")events=channel;
    else {channel.close();return;}
    channel.onmessage=e=>{
      if(peer!==connection)return;
      try{onMessage(JSON.parse(e.data),channel)}
      catch(error){console.warn("[H2H] Peer packet error:",error);}
    };
    channel.onopen=()=>{
      if(peer!==connection)return;
      connectionStatus="CONNECTED";
      if(activeView==="lobby"&&lastState)syncLobby(lastState);
      if(channel===events){
        sendEvent({type:"player-profile",username});
        startPings();sampleHostQuality();
      }
    };
    channel.onclose=()=>{
      if(peer!==connection)return; // stale channel from a replaced peer
      connectionStatus="CHANNEL CLOSED";
      if(activeView==="lobby")scheduleLobbyReconnect();
      else if(activeView==="game")remoteEnded();
    };
  }
  async function receiveSignal(message){
    if(!message||typeof message!=="object")return;
    if(message.type==="offer"){
      if(current?.role!=="guest" ||
         !["waiting","lobby"].includes(activeView))return;
      // A late reconnect offer must never tear down active gameplay.
      // Reconnection offers are for a NEW peer, not a failed old transport.
      if(peer)closePeer();
      clearTimeout(lobbyReconnectTimer);lobbyReconnectTimer=null;
      await beginPeer(false);
      await peer.setRemoteDescription({type:"offer",sdp:message.sdp});
      await flushIce();
      const connection=peer;
      const answer=await connection.createAnswer();
      await connection.setLocalDescription(answer);
      await sendDescription(connection,"answer");
    }else if(message.type==="answer"){
      if(current?.role!=="host"||!peer||peer.signalingState!=="have-local-offer")return;
      await peer.setRemoteDescription({type:"answer",sdp:message.sdp});
      await flushIce();
    }else if(message.type==="candidate"){
      if(!peer||!peer.remoteDescription){remoteIce.push(message.candidate);return;}
      try{await peer.addIceCandidate(message.candidate)}catch(e){console.warn("[H2H] ICE",e.message)}
    }else if(message.type==="bye"){
      closePeer();
      if(activeView==="lobby")scheduleLobbyReconnect();
    }
  }
  async function flushIce(){
    for(const candidate of remoteIce.splice(0)){
      try{await peer.addIceCandidate(candidate)}catch(e){console.warn("[H2H] ICE",e.message)}
    }
  }
  function sendControl(message) {
    if(inputs?.readyState==="open")inputs.send(JSON.stringify(message));
  }
  function sendEvent(message) {
    if(events?.readyState==="open")events.send(JSON.stringify(message));
  }
  function onMessage(message,channel){
    if(!message||typeof message.type!=="string")return;
    if(message.type==="player-profile" && channel?.label==="events" && current){
      peerUsername=safeUsername(message.username);
      peerProfileKnown=true; // Empty is a valid, intentionally unset username.
      if(activeView==="lobby" && lastState)syncLobby(lastState);
      return;
    }
    if(message.type==="host-quality" && current && activeView==="lobby" &&
       channel?.label==="events" && message.version===1 &&
       Number.isFinite(message.frameMs) && message.frameMs>=4 && message.frameMs<=250){
      current.peerHostQuality=message.frameMs;current.peerHostQualityAt=performance.now();
      current.peerHostPowerLimited=typeof message.powerLimited==="boolean"?message.powerLimited:undefined;
      return;
    }
    if(message.type==="native-preload-request" && current?.role==="guest" &&
       activeView==="lobby" && message.match && channel?.label==="events"){
      const key=preloadKey(message.match);
      if(key!==message.key)return;
      const status=$("h2h-status");
      if(status)status.textContent="LOADING FIELD...";
      preloadMatchField(message.match).then(()=>{
        if(current)sendEvent({type:"native-preload-complete",key,ok:true});
      }).catch(e=>{
        if(current)sendEvent({type:"native-preload-complete",key,ok:false,error:String(e.message||e)});
      });
      return;
    }
    if(message.type==="native-preload-complete" && current?.role==="host" &&
       channel?.label==="events" && preloadPending?.key===message.key){
      preloadPending.finish(message.ok?null:message.error||"Guest preload failed");
      return;
    }
    if(message.type==="native-game-start" && current?.role==="guest" &&
       !launched && message.match){
      const match=current;
      if(message.hostSwapped===true){
        // Validate with the coordinator, not a peer claim, before assuming
        // record authority. Legacy, private and unconfirmed matches cannot swap.
        if(!match.public || !match.push || match.validatingHost)return;
        match.validatingHost=true;
        api("state",{code:match.code}).then(s=>{
          if(current!==match || launched || s.status!=="playing" || s.role!=="host" ||
             preloadKey(s)!==preloadKey(message.match))return;
          match.role="host";
          match.recordMatchId=message.match.recordMatchId||match.recordMatchId||null;
          if(!startNativeGame(message.match))console.error("[H2H] Swapped host failed to launch");
        }).catch(e=>error(e.message)).finally(()=>{match.validatingHost=false;});
        return;
      }
      match.recordMatchId=message.match.recordMatchId||match.recordMatchId||null;
      if(!startNativeGame(message.match))console.error("[H2H] Native game failed to launch");
      else {
        readRecords(match.code).then(r=>{if(current===match)match.recordMatchId=r.matchId;}).catch(()=>{});
      }
      return;
    }
    if(message.type==="match-ended" ||
       (message.type==="native-game-quit" && channel?.label==="events")){
      remoteEnded();return;
    }
    if(message.type==="native-activity"){
      if(activeView==="game"){
        const age=Number(message.idleFor);
        if(Number.isFinite(age))
          lastOpponentActivity=Date.now()-Math.max(0,Math.min(AFK_LIMIT_MS,age));
      }
      return;
    }
    if(message.type==="native-state" || message.type==="ns2" || message.type==="defender-select" ||
       message.type==="defender-switch" ||
       message.type==="defender-input" || message.type==="defender-action" ||
       message.type==="defense-coverage" ||
       message.type==="offense-pointer" || message.type==="offense-decision" ||
       message.type==="offense-key" || message.type==="offense-pass-action" ||
       message.type==="native-timeout" ||
        message.type==="native-client-ready" ||
       message.type==="native-guest-render-ready" || message.type==="native-release" ||
       message.type==="native-game-finished" ||
       message.type==="native-game-quit" || message.type==="native-pause-request"){
      window.RBC27H2HGameplay?.receive(message,channel?.label);
      return;
    }
    if(message.type==="ping")sendEvent({type:"pong",at:message.at});
    if(message.type==="lobby-changed"){
      lobbyRevision++;
      update(true);
    }
    if(message.type==="pong"&&message.at===lastPingAt){
      latency=performance.now()-lastPingAt;
      if(current?.role==="host")window.RBC27H2HGameplay?.setNetworkRtt?.(latency);
    }
  }
  function startPings(){
    if(pingTimer)return;
    pingTimer=setInterval(()=>{
      if(events?.readyState==="open"){
        lastPingAt=performance.now();
        sendEvent({type:"ping",at:lastPingAt});
        sampleHostQuality();
      }
    },2500);
  }
  function cleanupLocal(){
    if(current&&activeView==="lobby")window.RBC27TeamPicker?.close?.();
    window.RBC27Stadium?.cancelOnline?.();
    ++matchmakingEpoch;
    cancelAdmission();
    stopPush();
    clearTimeout(lobbyReconnectTimer);lobbyReconnectTimer=null;
    lobbyRevision++;pendingStateRefresh=false;
    clearInterval(pollTimer);pollTimer=null;
    clearInterval(idleTimer);idleTimer=null;launching=false;
    if(preloadPending)preloadPending.finish("Match ended");
    window.RBC27H2HGameplay?.stop();
    launched=false;closePeer();current=null;lastState=null;latestSignal=0;
    sendingPoll=false;latency=null;lastStatePollAt=0;lastSignalPollAt=0;pollFailures=0;
    unconnectedSince=0;iceConfig=null;
    peerUsername="";peerProfileKnown=false;matchRecords=null;recordPending=null;
    lastPreview.host="";lastPreview.guest="";
  }
  // The other player vanished mid-match without a forfeit (crash, lost
  // signal). Ask the server for the win until it is recorded, refused, or
  // CLAIM_MAX_MS passes (supabase/rbc27-trial-h2h-claim.sql waits until the
  // other side has been silent for 75 s). clearRemoteMatch() waits for the
  // first call, which copies the opponent's last seen time onto the result.
  const CLAIM_MAX_MS=150000;
  let claimFirst=null, claimsPending=0;
  function claimWin(match){
    if(!match?.code || match.recordSubmitted ||
       match.forfeitRequested || match.claiming)return;
    if(!match.recordMatchId)match.recordMatchId=matchRecords?.matchId||null;
    if(!match.recordMatchId)return;
    match.claiming=true;
    claimsPending++;
    const started=Date.now(),body={code:match.code,data:{matchId:match.recordMatchId}};
    const step=first=>{
      const call=api("claim",body).then(r=>{
        if(r.won && (r.claimed || r.done)){
          recordCache=null;
          if(r.claimed)window.RBC27Home?.toast?.("WIN RECORDED: THE OTHER PLAYER LEFT");
          claimsPending--;
          return;
        }
        if(!r.pending || Date.now()-started>CLAIM_MAX_MS){claimsPending--;return;}
        const wait=Math.min(15,Math.max(4,Number(r.wait)||4))*1000;
        setTimeout(()=>step(false),wait);
      }).catch(e=>{
        console.warn("[H2H] Win claim:",e.message);
        if(Date.now()-started<CLAIM_MAX_MS)setTimeout(()=>step(false),8000);
        else claimsPending--;
      });
      if(first)claimFirst=call.finally(()=>{claimFirst=null;});
    };
    step(true);
  }
  function remoteEnded(){
    // A late peer or server closure must not erase a settled final screen
    // or interrupt a local quit while its record is being saved.
    if(activeView==="results" || current?.forfeitRequested)return;
    if(activeView==="game" && window.RBC27H2HGameplay?.active){
      claimWin(current);
      window.RBC27H2HGameplay.quit(false);
      return;
    }
    const previous=current;
    cleanupLocal();menu("THE OTHER PLAYER LEFT THE MATCH");
    if(previous)api("leave",{code:previous.code}).catch(()=>{});
  }
  function leave(toMenu=true){
    window.RBC27Stadium?.cancelOnline?.();
    if(activeView==="game"){quitGame();return;}
    if(activeView==="connecting" && !current){
      ++matchmakingEpoch;cancelAdmission();
      if(toMenu)menu();else show(false);
      return;
    }
    const previous=current;
    if(!previous){
      cleanupLocal();
      if(toMenu)menu();else show(false);
      return;
    }
    // Deliver one final reliable event before tearing down the peer, but
    // never re-open the menu after BACK has closed the overlay.
    sendEvent({type:"match-ended"});
    setTimeout(()=>{
      if(current===previous){
        cleanupLocal();
        if(toMenu)menu();else show(false);
      }
    },160);
    api("leave",{code:previous.code}).catch(()=>{});
  }
  function quitGame(){
    if(!current)return;
    if(window.RBC27H2HGameplay?.active)window.RBC27H2HGameplay.quit(true);
    else if(activeView==="game"){
      recordForfeit();
      sendEvent({type:"native-game-quit"});
      finished();
    }else leave();
  }
  // FINAL SCORE on the stage: each side as its lobby team tile with the
  // player's name, score and result under it; the quarter-by-quarter
  // scoring in a frame between them (rows like the game's lists).
  function resultsScreen(result){
    activeView="results";
    const at=UI.at,gp=UI.gp;
    const away=team(result.awayTeam),home=team(result.homeTeam);
    const values=Array.isArray(result.scores)?result.scores:[];
    const score=values.slice(0,2).map(n=>Math.max(0,Math.floor(Number(n)||0)));
    const valid=values.length===2 && values.every(n=>Number.isFinite(Number(n)));
    const winning=valid?(score[0]>score[1]?0:score[1]>score[0]?1:-1):-1;
    const periods=Array.isArray(result.periods)?result.periods:null;
    const displayPeriods=periods?.length===2 &&
      periods.every((row,i)=>Array.isArray(row) && row.length===5 &&
        row.every(n=>Number.isFinite(Number(n))) &&
        row.reduce((sum,n)=>sum+Number(n),0)===score[i]);
    const quarters=["1ST","2ND","3RD","4TH",...(result.overtime?["OT"]:[])];
    const ot=result.overtime?(result.otRound>1?result.otRound+"OT":"OVERTIME")+" · ":"";
    let h=UI.header("FINAL SCORE",{badges:false})+line(120,30,240,ot+"ONLINE HEAD TO HEAD","rbc-ui-dim h2h-l-s");
    [away,home].forEach((t,i)=>{
      const x=i===0?14:324;
      h+=line(x-4,44,150,i===0?"AWAY":"HOME","rbc-ui-dim")+
        '<div class="rbc-ui-btn rbc-ui-tile h2h-l-tile" style="'+at(x,56,142,40)+';--rbc-ui-fill:'+teamColour(t.id)+'">'+
        (logo(t.id)?'<img class="h2h-l-logo" src="'+esc(logo(t.id))+'" alt="">':'')+
        '<span class="h2h-l-name">'+esc(String(t.name).toUpperCase())+'</span></div>'+
        line(x,104,142,esc(String((i===0?result.guestUsername:result.hostUsername)||"").toUpperCase()))+
        line(x,120,142,valid?String(score[i]):"—","h2h-p-score")+
        line(x,160,142,winning===i?"WINNER":winning<0&&valid?"TIE":"",winning===i?"rbc-ui-gold":"rbc-ui-dim");
    });
    h+='<div class="rbc-ui-frame" style="'+at(170,56,140,displayPeriods?(quarters.length+1)*15.5+14:44)+'"><div class="rbc-ui-ft rbc-ui-cols">'+
      '<span style="left:'+gp(6)+'">QTR</span><span style="left:'+gp(58)+'">AWY</span><span style="left:'+gp(98)+'">HOM</span></div></div>'+
      '<div class="h2h-p-rows" style="'+at(176,64,128)+'">';
    const row=(label,a,b,cls)=>'<div class="rbc-ui-row'+(cls?" "+cls:"")+'"><span style="left:0">'+label+'</span>'+
      '<span style="left:'+gp(52)+';width:'+gp(28)+';text-align:right">'+a+'</span><span style="left:'+gp(92)+';width:'+gp(28)+';text-align:right">'+b+'</span></div>';
    if(displayPeriods)quarters.forEach((q,j)=>{h+=row(q,Math.floor(Number(periods[0][j])),Math.floor(Number(periods[1][j])),"rbc-ui-dim");});
    h+=row("TOTAL",valid?score[0]:"—",valid?score[1]:"—")+'</div>';
    h+=UI.button("CONTINUE",{attrs:{id:"h2h-exit-results",style:at(366,232,100,30)}});
    page(h);
    buttonClick("h2h-exit-results",()=>menu());
  }
  function showFinal(result){
    if(!current || activeView==="results" || !Array.isArray(result?.scores))return;
    // Display immediately; a quick peer disconnect must not replace FINAL
    // with the main menu while the reliable result packet is draining.
    saveFinalRecord(result);
    show(true);resultsScreen(withResultNames(result));
  }
  function withResultNames(result){
    return {...result,hostUsername:current?.role==="host"?username:peerUsername,guestUsername:current?.role==="guest"?username:peerUsername};
  }
  function finished(result){
    // Both players keep the true final score visible until they choose EXIT.
    // Matchmaking can be retired now; result data no longer needs the peer.
    const previous=current;
    const completed=!!result && Array.isArray(result.scores) &&
      result.scores.length===2;
    if(completed)saveFinalRecord(result);
    const namedResult=completed?withResultNames(result):null;
    const retire=()=>{if(previous&&((completed&&previous.role==="host")||previous.forfeitRequested))Promise.resolve(recordSave).catch(()=>{}).then(()=>api("leave",{code:previous.code})).catch(()=>{});};
    if(completed && activeView==="results"){cleanupLocal();show(true);retire();return;}
    cleanupLocal();
    if(completed){show(true);resultsScreen(namedResult);}
    else menu(); // Forfeits are recorded separately; no fabricated final score is shown.
    retire();
  }
  // go (from the home screen's ONLINE tab): "random" (college), "nfl", "host"
  // (PRIVATE GAME), "join" (JOIN BY CODE), "leaderboard" (RECORDS) or "name"
  // (the username button). No step = the ONLINE tab itself.
  function open(step){
    // Entering the UI is not resuming an old session. Clean local transport,
    // then retire all server rows owned by the logged-in tester. A new join
    // waits for this retirement before sending its create/random/join request.
    if(window.RBC27H2HGameplay?.active){
      window.RBC27H2HGameplay.quit(true);
      return;
    }
    cleanupLocal();
    clearRemoteMatch().catch(e=>console.warn("[H2H] Old match cleanup:",e));
    if(["random","nfl","host","join","leaderboard","name"].includes(step))go(step);
    else menu();
    if(step==="nfl")return;
    Promise.allSettled([loadTeams(),window.RBC27H2HKit?.load?.()||Promise.resolve()]).then(()=>{
      if(activeView==="lobby"&&current){
        fillTeamSelect("host");fillTeamSelect("guest");
        if(lastState)syncLobby(lastState);
      }
    }).catch(console.warn);
  }
  function close(){
    if(current || activeView==="connecting")leave(false);
    if(window.RBC27Home)menu();
    else{show(false);window.dispatchEvent(new Event("rbc27-online-closed"));}
  }
  // For the home screen's ONLINE tab: the username now, and a promise of
  // your record ("9-4", null if unknown) and players online ("" if unknown).
  // The record is read at most once a minute, and again after a match.
  let recordCache=null;
  function summary(){
    const name=safeUsername(username);
    let record=Promise.resolve(null);
    if(name){
      if(!recordCache||recordCache.name!==name||Date.now()-recordCache.at>=60000)
        recordCache={name,at:Date.now(),label:Promise.resolve(recordSave).catch(()=>{}).then(()=>retryFinals()).catch(()=>{}).then(()=>retryForfeits()).catch(()=>{})
          .then(()=>readRecords()).then(r=>r&&r.record?recordLabel(r.record):null).catch(()=>null)};
      record=recordCache.label;
    }
    const online=fetchStats().then(onlineLabel).catch(()=>"");
    return {username:name,done:Promise.all([record,online]).then(([rec,count])=>({username:name,record:rec,online:count}))};
  }
  // Wait for old-identity writes and any first-visit guest cookie before an
  // account switch. A retry still in the queue belongs to the old player.
  async function accountReady(){
    if(window.RBC27Online.busy||admissionAttempt||claimsPending)return false;
    if(profileTimer)syncProfile().catch(()=>{});
    await Promise.allSettled([profileQueue,resetPromise,recordSave,recordCache?.label,statsPending,ownRecordPending]);
    await Promise.allSettled([retryFinals(),retryForfeits()]);
    return !window.RBC27Online.busy&&!admissionAttempt&&!claimsPending&&!pendingFinals().length&&!pendingForfeits().length;
  }
  function accountChanged(name,record){
    username=safeUsername(name);
    clearTimeout(profileTimer);profileTimer=null;lastSyncedName="";
    remoteClean=false;
    recordCache=username&&record?{name:username,at:Date.now(),label:Promise.resolve(recordLabel(record))}:null;
    try{
      localStorage.removeItem(BOARD_OWN_KEY);
      if(username)localStorage.setItem(USERNAME_KEY,username);
      else localStorage.removeItem(USERNAME_KEY);
    }catch(_){}
    const home=window.RBC27Home;
    if(home?.state?.visible&&home.state.tab==="online")home.tab("online");
  }
  window.RBC27Online={open,close,summary,finished,showFinal,quitGame,recordForfeit,accountReady,accountChanged,
    get busy(){return root.style.display==="block" || !!current || !!window.RBC27H2HGameplay?.active;},
    get status(){return {
    code:current?.code||null,role:current?.role||null,league:current?.league||null,connection:connectionStatus,
    peerState:peer?.connectionState||"closed",latencyMs:latency,stage:activeView,
    gameplay:!!window.RBC27H2HGameplay?.active
  }}};
  // GameMaker's keyboard hooks can steal keydown before the focused HTML
  // input receives it. Capture here (registered before GameMaker_Init), stop
  // propagation to the game, but DO NOT prevent default text entry.
  for(const eventName of ["keydown","keyup","keypress"]){
    window.addEventListener(eventName,e=>{
      // Never intercept gameplay keys after the overlay has been dismissed.
      if(root.style.display!=="block")return;
      const focused=document.activeElement?.id;
      if(!((activeView==="join"&&focused==="h2h-code-input") ||
           (activeView==="name"&&focused==="h2h-username-input")))return;
      if(focused==="h2h-code-input"&&eventName==="keydown"&&e.key==="Enter"){
        e.preventDefault();
        $("h2h-submit-code")?.click();
      }
      if(focused==="h2h-username-input"&&eventName==="keydown"&&e.key==="Enter"){
        e.preventDefault();
        $("h2h-name-save")?.click();
      }
      e.stopImmediatePropagation();
    },true);
  }
  // RBC27 compiled GameMaker sets room-options instance 102983 to a
  // deliberately empty rb_options_placeholder. Connect THAT EXISTING
  // HEAD 2 HEAD button to this UI; never draw or position a second button.
  // The old CAREER placeholder is now MAIN MENU (html5game/mod/menus/home-screen.js).
  const NATIVE_H2H_ID = 102983;
  const openFromNative = function () { open(); };
  const previousPlaceholder = window.rb_options_placeholder;
  if(typeof previousPlaceholder === "function" &&
      !previousPlaceholder.__rbcOnlineH2H){
    const onlinePlaceholder = function (inst, other) {
      const caption = String(inst?.gmltext || other?.gmltext || "")
        .replace(/[#\r\n]+/g," ").trim();
      if(caption === "HEAD 2 HEAD") return open();
      return previousPlaceholder.apply(this,arguments);
    };
    onlinePlaceholder.__rbcOnlineH2H = true;
    window.rb_options_placeholder = onlinePlaceholder;
  }
  // yyInst(null,null,102983) throws inside the GameMaker runner whenever
  // its options-menu instance has been destroyed. That was generating _Tp1
  // errors every 450 ms throughout online loading and gameplay. Enumerate
  // actual live native buttons instead; never look up a stale instance ID.
  function attachNativeButton(){
    if(activeView==="game" || root.style.display==="block")return false;
    const objects=typeof JSON_game!=="undefined" ? JSON_game?.GMObjects : null;
    if(!Array.isArray(objects) || typeof GetWithArray!=="function" ||
       typeof YYASSET_REF!=="function")return false;
    for(let i=0;i<objects.length;i++){
      if(!/^obj_(?:button|btn_)/.test(objects[i]?.pName||""))continue;
      let instances;
      try{instances=GetWithArray(YYASSET_REF(i))||[];}catch(_){continue;}
      for(const button of instances){
        if(Number(button?.id)!==NATIVE_H2H_ID || button.gmldead ||
           String(button.gmltext||"").trim()!=="HEAD 2 HEAD")continue;
        if(button.gmlonClickAction!==openFromNative)
          button.gmlonClickAction=openFromNative;
        return true;
      }
    }
    return false;
  }
  attachNativeButton();
  window.setInterval(attachNativeButton,450);
})();



