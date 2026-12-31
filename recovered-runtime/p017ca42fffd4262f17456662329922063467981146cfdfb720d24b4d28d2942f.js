/*
 * Retro Bowl Ultimate: one H2H account across browser profiles and apps.
 * Owns only the account dialog, opened from the ONLINE tab. The lobby owns
 * identity-dependent caches and pending results. The server owns transfers.
 * Online: public on the Online tab, outside matches only.
 */
(function (root) {
  "use strict";
  if (!root || !root.RBC27UI || root.RBC27UltimateAccount) return;
  const UI = root.RBC27UI, {at, gp, esc} = UI;
  const ACCOUNT_CHANGE = "rbc27-account-change";
  const OFFLINE = "ACCOUNTS UNAVAILABLE. TRY AGAIN LATER.";
  const SYNC = "FINISH YOUR H2H GAME AND SYNC PENDING RESULTS FIRST.";
  const record = r => Number.isSafeInteger(r?.wins) && Number.isSafeInteger(r?.losses) ? r.wins + "-" + r.losses : "—";
  let panel = null, saving = false;

  // Use the same first-party HTTP bridge as H2H on mobile and desktop.
  // Never put a password or token in storage, URLs, events or error messages.
  async function request(body) {
    let response, data;
    try {
      response = await root.fetch("/api/ultimate-account", {
        method:"POST", credentials:"same-origin", cache:"no-store", redirect:"error",
        headers:{"Content-Type":"application/json"}, body:JSON.stringify(body),
        ...(root.AbortSignal?.timeout ? {signal:root.AbortSignal.timeout(15000)} : {})
      });
      data = await response.json();
    } catch (_) { throw Error(OFFLINE); }
    if (!response.ok || !data?.ok || typeof data.signedIn !== "boolean") {
      throw Error(typeof data?.error === "string" ? data.error : OFFLINE);
    }
    return data;
  }

  const styles = [
    "#rbu-account{--rbc-ui-fill:var(--rbu-fill,#0b3069);z-index:100005;margin:0;padding:0;border:0;width:100%;height:100%;max-width:none;max-height:none;text-align:center}",
    "#rbu-account form{margin:0}",
    "#rbu-account .rbu-note{line-height:" + gp(12) + ";overflow-wrap:anywhere}",
    "#rbu-account .rbu-caption{color:#d4c9ed}",
    "#rbu-account .rbu-step{color:var(--rbu-gold,#ffda55);font-size:" + gp(10) + "}",
    "#rbu-account .rbu-stat{font-size:" + gp(20) + ";color:var(--rbu-gold,#ffda55);white-space:nowrap}",
    "#rbu-account .rbu-long{font-size:" + gp(14) + "}",
    "#rbu-account .rbu-rule{background:var(--rbu-band,#082450)}",
    "#rbu-account input{font:inherit;font-size:max(16px," + gp(10) + ");color:white;background-color:var(--rbu-band,#082450);padding:0 " + gp(8) + ";margin:0;text-align:left;user-select:text;-webkit-user-select:text;-webkit-touch-callout:default}",
    "#rbu-account input:disabled{opacity:.5}",
    "#rbu-account label{text-align:left}",
    "#rbu-account [role=status]{color:var(--rbu-gold,#ffda55)}"
  ].join("");
  const line = (x,y,w,text,cls="") => '<div class="rbu-note '+cls+'" style="'+at(x,y,w)+'">'+text+'</div>';
  const button = (act,text,x,y,w,cls="") => UI.button(text,{cls,attrs:{"data-account":act,style:at(x,y,w,29)}});
  const frame = (x,y,w,h,title) => '<div class="rbc-ui-frame" style="'+at(x,y,w,h)+'"><div class="rbc-ui-ft"><span>'+title+'</span></div></div>';
  const field = (id,label,y,type,auto,max) =>
    '<label for="rbu-'+id+'" style="'+at(22,y,234)+'">'+label+'</label>'+
    '<input id="rbu-'+id+'" name="'+id+'" type="'+type+'" autocomplete="'+auto+'" maxlength="'+max+'" '+
    'autocorrect="off" autocapitalize="none" spellcheck="false" required style="'+at(22,y+13,234,29)+'">';
  // Keep the form mounted while reading Help so Back preserves the tab,
  // input values and any validation message without copying credentials.
  function helpPage() {
    return '<section class="rbc-ui-stage" aria-label="Account help" hidden>'+
      UI.header("COLLECT YOUR H2H RECORDS",{badges:false})+
      frame(14,40,452,179,"ONE ACCOUNT ACROSS DEVICES")+
      line(22,51,436,"1. CREATE ONE ACCOUNT","rbu-step")+
      line(22,66,436,"OPEN ONLINE > ACCOUNT AND CHOOSE CREATE ACCOUNT.<br>ALREADY HAVE ONE? USE SIGN IN INSTEAD.")+
      line(22,97,436,"2. SIGN IN ON BOTH WEBSITES","rbu-step")+
      line(22,112,436,"VISIT RBC27.PAGES.DEV AND RBCOLLEGE27.COM.<br>USE THE SAME USERNAME AND PASSWORD ON EACH SITE.")+
      line(22,143,436,"3. CHECK EVERY APP AND BROWSER","rbu-step")+
      line(22,158,436,"ON EACH DEVICE, OPEN EVERY APP AND BROWSER YOU USED.<br>CHECK THE GUEST RECORD. SIGN IN WITH THE SAME ACCOUNT.")+
      line(22,190,436,"EACH GUEST RECORD IS ADDED ONCE. SEPARATE ACCOUNTS<br>CANNOT BE COMBINED. OFFLINE SAVES STAY ON YOUR DEVICE.","rbu-caption")+
      button("return","BACK TO ACCOUNT",149,232,182)+'</section>';
  }
  function showHelp(show) {
    const form = panel.querySelector("form"), help = panel.querySelector("section");
    form.hidden = show;
    help.hidden = !show;
    panel.querySelector(show ? "[data-account=return]" : "[data-account=help]").focus();
  }
  function back() {
    if (panel?.querySelector("form").hidden) showHelp(false);
    else close();
  }
  function display(info, action, message="") {
    const form = panel.querySelector("form");
    const creating = action === "register", ready = !!info;
    const guest = !info?.signedIn;
    const body = guest ?
      button("signin","SIGN IN",22,42,98,creating?"":"rbc-ui-sel")+
      button("register","CREATE ACCOUNT",126,42,130,creating?"rbc-ui-sel":"")+
      field("username","USERNAME",86,"text","username",16)+
      field("password","PASSWORD",142,"password",creating?"new-password":"current-password",256)+
      (creating ? line(22,189,234,"USE 10 TO 128 CHARACTERS","rbu-caption") : "")+
      frame(275,45,185,151,"THIS DEVICE")+
      line(282,63,171,"GUEST RECORD","rbu-caption")+
      line(282,85,171,record(info?.record),record(info?.record).length>8?"rbu-stat rbu-long":"rbu-stat")+
      '<div class="rbu-rule" style="'+at(293,109,149,2)+'"></div>'+
      line(282,120,171,"THIS RECORD WILL BE<br>ADDED ONCE AND THE<br>ORIGINAL ARCHIVED.")+
      line(282,164,171,"OFFLINE SAVES STAY<br>ON THIS DEVICE.","rbu-caption") :
      frame(90,55,300,138,"SIGNED IN AS")+
      line(98,74,284,esc(info.accountName || info.username))+
      line(98,102,284,"H2H RECORD","rbu-caption")+
      line(98,125,284,record(info.record),"rbu-stat")+
      line(99,156,282,"SIGN IN ON YOUR OTHER DEVICES<br>TO COMBINE THEIR RECORDS.","rbu-caption");
    form.innerHTML = UI.header("H2H ACCOUNT",{badges:false})+body+
      '<div role="status" class="rbu-note" style="'+at(20,202,440,26)+'"></div>'+
      UI.icon("back",{label:"Back",attrs:{"data-account":"back",style:at(5,230,32,31)}})+
      (ready ? '<button type="submit" class="rbc-ui-btn" style="'+at(157,232,166,29)+'">'+
        (!guest?"SIGN OUT":creating?"CREATE ACCOUNT":"SIGN IN")+'</button>' :
        (action === "retry" ? button("retry","RETRY",170,232,140) : ""))+
      (action === "checking" ? "" : button("help","HELP",333,232,82));
    form.querySelector("[role=status]").textContent = message;
    if (!ready) {
      form.onsubmit = e => e.preventDefault();
      form.querySelectorAll("input,[data-account=register],[data-account=signin]").forEach(el=>{el.disabled=true;});
      return;
    }
    if (creating) form.elements.username.value = info.username || "";
    for (const tab of form.querySelectorAll("[data-account=signin],[data-account=register]")) {
      tab.setAttribute("aria-pressed", String(tab.dataset.account === action));
      tab.onclick = () => {
        if (!saving && tab.dataset.account !== action) display(info,tab.dataset.account);
      };
    }
    form.onsubmit = e => {
      e.preventDefault();
      if (!saving && !form.hidden) return submit(form,guest?action:"signout");
    };
  }

  async function submit(form,action) {
    const status = form.querySelector("[role=status]");
    const {username, password} = form.elements;
    const payload = {action};
    if (action !== "signout") {
      payload.username = username.value.trim().replace(/\s+/g," ");
      if (!/^[a-z0-9 _-]{3,16}$/i.test(payload.username)) {
        status.textContent = "USE 3 TO 16 LETTERS, NUMBERS, SPACES, - OR _";
        username.focus();
        return;
      }
      const count = Array.from(password.value).length;
      if (count < 10 || count > 128 || !password.value.trim()) {
        status.textContent = "PASSWORD MUST BE 10 TO 128 CHARACTERS.";
        password.focus();
        return;
      }
    }
    saving = true;
    form.querySelectorAll("input,button").forEach(el=>{el.disabled=true;});
    status.textContent = "PLEASE WAIT...";
    try {
      const lobby = root.RBC27Online;
      if (!await lobby.accountReady()) throw Error(SYNC);
      if (password) payload.password = password.value;
      const result = await request(payload);
      // Native app cookie jars must accept the changed session as well.
      // Read it back before showing a successful switch.
      const info = await request({action:"status"});
      if (info.signedIn !== result.signedIn || (info.signedIn && info.accountName !== result.accountName)) {
        display(null,"retry","SESSION NOT SAVED. ALLOW COOKIES AND RETRY.");
        return;
      }
      lobby.accountChanged(info.username, info.record);
      try { root.localStorage.setItem(ACCOUNT_CHANGE,String(Date.now())); } catch (_) {}
      const added = result.merged;
      display(info,"signin",!info.signedIn ? "SIGNED OUT ON THIS DEVICE." :
        added?.wins || added?.losses ? "ADDED "+record(added)+" FROM THIS DEVICE." : "SIGNED IN.");
    } catch (e) {
      if (e.message === OFFLINE) display(null,"retry",OFFLINE);
      else status.textContent = e.message;
    } finally {
      if (password) password.value = "";
      delete payload.password;
      saving = false;
      if (status.isConnected) form.querySelectorAll("input,button").forEach(el=>{el.disabled=false;});
    }
  }

  async function check() {
    const screen = panel;
    display(null,"checking","CHECKING ACCOUNT...");
    try {
      const lobby = root.RBC27Online;
      if (!await lobby.accountReady()) throw Error(SYNC);
      if (screen !== panel) return;
      const info = await request({action:"status"});
      if (screen !== panel) return;
      if (info.signedIn) lobby.accountChanged(info.username, info.record);
      display(info,"signin");
    } catch (e) {
      if (screen === panel) display(null,"retry",e.message || OFFLINE);
    }
  }

  // The kit scales the stage to the visible viewport. Keep its centre
  // above a phone's software keyboard even when the layout viewport stays put.
  function fit(){
    const v = root.visualViewport;
    if (panel && v) Object.assign(panel.style,{
      top:v.offsetTop+"px",left:v.offsetLeft+"px",width:v.width+"px",height:v.height+"px"
    });
  }
  function close(){
    if (!panel || saving) return;
    root.visualViewport?.removeEventListener("resize",fit);
    root.visualViewport?.removeEventListener("scroll",fit);
    panel.close?.();
    panel.remove();
    panel = null;
  }
  function open(){
    if (panel || !root.RBC27Online || root.RBC27Online.busy) return;
    panel = document.createElement("dialog");
    panel.id = "rbu-account";
    panel.className = "rbc-ui-screen rbc-ui-fields";
    panel.setAttribute("aria-label","H2H account");
    panel.innerHTML = '<style>'+styles+'</style><form class="rbc-ui-stage" method="post" novalidate></form>'+helpPage();
    panel.addEventListener("cancel",e=>{e.preventDefault();back();});
    for (const type of ["pointerdown","pointerup","mousedown","mouseup","touchstart","touchend","wheel"]) {
      panel.addEventListener(type,e=>e.stopPropagation());
    }
    panel.addEventListener("click",e=>{
      e.stopPropagation();
      const act = e.target.closest("[data-account]")?.dataset.account;
      if (act === "help" && !saving) showHelp(true);
      else if (act === "back" || act === "return") back();
      else if (act === "retry" && !saving) check();
    });
    document.body.appendChild(panel);
    panel.style.display = "flex";
    root.visualViewport?.addEventListener("resize",fit);
    root.visualViewport?.addEventListener("scroll",fit);
    fit();
    panel.showModal?.();
    return check();
  }
  // Capture before GameMaker. Default typing, tabbing and form submission
  // still belong to the browser, including on-screen keyboards.
  for (const type of ["keydown","keyup","keypress"]) {
    root.addEventListener(type,e=>{
      if (!panel) return;
      e.stopImmediatePropagation();
      if (type==="keydown" && e.key==="Escape") {e.preventDefault();back();}
    },true);
  }
  root.addEventListener("storage",e=>{
    if (e.key !== ACCOUNT_CHANGE || saving || root.RBC27Online?.busy) return;
    close();
    root.RBC27Online?.accountChanged(root.localStorage.getItem("rbc27-h2h-username"));
  });
  root.RBC27UltimateAccount = {open, isOpen:()=>!!panel};
})(typeof window !== "undefined" ? window : null);
