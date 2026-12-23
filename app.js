import { firebaseConfig } from "./firebase-config.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import { getDatabase, ref, set, get, update, onValue, runTransaction, onDisconnect, remove } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-database.js";

const $=s=>document.querySelector(s), app=$("#app");
const members=Array.from({length:24},(_,i)=>({id:i+1,name:`S${i+1}`,img:`assets/s${i+1}.jpg`}));
const seasons=[
["Season 1",["Bridge Crossing","Chest Finding","Shovel Flag","Horror","Logic Math","Quiz Plus Heights"]],
["Season 2",["Mud Racing","Solve the Hint","Physical Games: Mini-games + Impostor","Fill Up the Water Tank","Quiz","One Question, Two Choices","Count the Money"]],
["Season 3",["Racing in the Water","Find the Code","Squid Game","Russian Roulette","K-pop Music Quiz","Wind Racing, Chicken Sumo & Tug of War","Obstacle Race & Key Chest"]]
];
const badgeCatalog=[{id:"welcome",name:"Welcome Badge",icon:"🌸",desc:"For joining the S24 game."},{id:"bridge",name:"Bridge Badge",icon:"🌉",desc:"Win Bridge Crossing."},...seasons.flatMap((s,si)=>s[1].map((g,gi)=>({id:`s${si+1}g${gi+1}`,name:`${g} Badge`,icon:["🧭","🗝️","🚩","👻","🧠","🏆","⭐"][gi%7],desc:`Win ${g}.`})))];
let profile=JSON.parse(localStorage.getItem("s24_profile")||"null"), selected=1, db=null, auth=null, user=null, roomId=null, roomData=null, roomUnsub=null, isHost=false, solo=false, activeGame=null, sound=true;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function toast(s){const t=$("#toast");t.textContent=s;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),2400)}
function save(){localStorage.setItem("s24_profile",JSON.stringify(profile))}
async function badge(id){
  if(!profile.badges.includes(id)){
    profile.badges.push(id);save();
    toast(`Badge earned: ${badgeCatalog.find(b=>b.id===id)?.name||id}`);
  }
  if(db && roomId && !solo && user){
    const badgeRef=ref(db,`rooms/${roomId}/players/${user.uid}/badgeIds`);
    await runTransaction(badgeRef,current=>{
      const ids=Array.isArray(current)?current:[];
      return ids.includes(id)?ids:[...ids,id];
    });
    const snap=await get(badgeRef);
    await update(ref(db,`rooms/${roomId}/players/${user.uid}`),{badges:(snap.val()||[]).length});
  }
}
function points(){return profile?.badges?.length||0}
function memberImg(id){return members.find(m=>m.id===id)?.img||members[0].img}
function setConnection(online){$("#connection").classList.toggle("online",online);$("#connection").innerHTML=`<i></i> ${online?"Firebase connected":"Local mode"}`}
function firebaseReady(){return firebaseConfig.apiKey&&firebaseConfig.apiKey!=="YOUR_API_KEY"&&firebaseConfig.databaseURL&&firebaseConfig.projectId}
async function connectFirebase(){if(!firebaseReady()){setConnection(false);return false}try{const fb=initializeApp(firebaseConfig);auth=getAuth(fb);db=getDatabase(fb);const cred=await signInAnonymously(auth);user=cred.user;setConnection(true);onValue(ref(db,".info/serverTimeOffset"),s=>{serverOffset=s.val()||0});return true}catch(e){console.error(e);setConnection(false);toast("Firebase connection failed. Check your config and Authentication settings.");return false}}
function shellBack(label="Back"){return `<button class="btn ghost back" id="backBtn">← ${label}</button>`}
function bindBack(fn=home){$("#backBtn")?.addEventListener("click",fn)}
let setupUnsub=null;
function stopSetupWatch(){if(setupUnsub){setupUnsub();setupUnsub=null}}
function ensureProfile(){if(!profile){profile={name:"",member:null,badges:[],missions:[],hidden:[]};save();badge("welcome")}}
/* Pick a member + nickname right before creating / joining a room (or solo play).
   In a room, members that other players already chose are grayed out (live). */
function setupScreen(mode,code){
  stopSetupWatch();ensureProfile();
  selected=profile.member||null;
  const goText=mode==="create"?"Create room →":mode==="join"?"Join room →":"Start solo play →";
  app.innerHTML=`${shellBack()}<div class="hero"><div><div class="eyebrow">${mode==="join"?"JOINING ROOM "+esc(code):mode==="create"?"NEW ROOM":"SOLO MODE"}</div><h1>Pick your<br>member.</h1><p>Choose your S and a nickname for this game.${mode==="join"?" Members already taken by other players are grayed out.":""}</p></div></div><section class="panel"><h2 class="section-title">Choose your member</h2><p class="sub">Your selected member represents you in this room.</p><div class="member-grid">${members.map(m=>`<button class="member" data-member="${m.id}"><img src="${m.img}" alt="${m.name}"><span>${m.name}</span><em class="taken-tag">taken</em></button>`).join("")}</div><div class="field-row"><div class="field"><label for="playerName">YOUR NICKNAME</label><input id="playerName" maxlength="18" placeholder="Enter your nickname" value="${esc(profile.name||"")}"></div><button class="btn primary" id="enterBtn">${goText}</button></div></section>`;
  bindBack(()=>{stopSetupWatch();home()});
  let taken=new Set();
  const paintMembers=()=>{
    if(selected&&taken.has(selected)){selected=null;toast("That member was just taken. Please pick another one.")}
    app.querySelectorAll("[data-member]").forEach(b=>{const id=+b.dataset.member,t=taken.has(id);b.disabled=t;b.classList.toggle("taken",t);b.classList.toggle("selected",selected===id)});
  };
  app.querySelectorAll("[data-member]").forEach(b=>b.onclick=()=>{if(b.disabled)return;selected=+b.dataset.member;paintMembers()});
  if(mode==="join"&&db){setupUnsub=onValue(ref(db,`rooms/${code}/players`),s=>{taken=new Set(Object.values(s.val()||{}).map(p=>p.member));paintMembers()})}
  paintMembers();
  $("#enterBtn").onclick=async()=>{
    const name=$("#playerName").value.trim();
    if(!selected)return toast("Please choose a member.");
    if(!name)return toast("Please enter a nickname.");
    profile.name=name;profile.member=selected;save();
    const btn=$("#enterBtn");btn.disabled=true;
    stopSetupWatch();
    try{
      if(mode==="create")await doCreateRoom();
      else if(mode==="join")await doJoinRoom(code);
      else startSolo();
    }catch(e){console.error(e);toast("Something went wrong: "+(e.code||e.message));setupScreen(mode,code)}
  };
}
function startSolo(){solo=true;roomId=null;roomData={players:{local:{name:profile.name,member:profile.member,badges:profile.badges.length}},status:"lobby"};lobby(true)}
function home(){stopSetupWatch();ensureProfile();app.innerHTML=`<div class="hero"><div><div class="eyebrow">WELCOME</div><h1>Welcome to S24!</h1><p>Your SIGNAL journey continues. You will pick your member and nickname when you create or join a room.</p></div></div><div class="home-grid"><section class="panel"><h2 class="section-title">Let's play</h2><p class="sub">Start a new competition or join your friends.</p><div class="action-grid"><button class="action-card" id="createRoom"><span class="emoji">✦</span><strong>Create room</strong><small>Host a multiplayer game</small></button><button class="action-card" id="joinRoom"><span class="emoji">⌁</span><strong>Join room</strong><small>Enter a room code</small></button><button class="action-card" id="soloPlay"><span class="emoji">♟</span><strong>Solo play</strong><small>Play with computer opponents</small></button><button class="action-card" id="myBadges"><span class="emoji">🏅</span><strong>My badges</strong><small>${points()} badges collected</small></button></div></section><section class="panel"><h2 class="section-title">Your profile</h2><div class="welcome-badge"><div class="badge-icon">✦</div><div><strong>${profile.name?esc(profile.name):"New player"}</strong><small>Member and nickname are chosen per room</small></div></div><div class="stats"><div class="stat"><b>${points()}</b><small>Total badges</small></div><div class="stat"><b>${profile.missions.length}</b><small>Missions done</small></div></div><p class="sub" style="margin-top:18px">Your welcome badge is waiting in your collection.</p></section></div><div class="hero" style="margin-top:35px"><div><div class="eyebrow">THE COMPETITION</div><h2 style="font:700 29px 'Space Grotesk';margin:8px 0">Explore the seasons</h2><p>Play each challenge and earn its badge.</p></div><button class="btn soft" id="allGames">View all games →</button></div><div class="season-list">${seasons.map((s,i)=>`<article class="season-card"><div class="season-art">${["🌉","🏁","🦑"][i]}</div><h3>${s[0]}</h3><p>${s[1].length} games · ${s[1].length} possible game badges</p><button class="btn ghost" data-season="${i}">Explore season →</button></article>`).join("")}</div>`;
$("#createRoom").onclick=createRoom;$("#joinRoom").onclick=joinRoom;$("#soloPlay").onclick=()=>setupScreen("solo");$("#myBadges").onclick=badges;$("#allGames").onclick=()=>games();app.querySelectorAll("[data-season]").forEach(b=>b.onclick=()=>games(+b.dataset.season))}
function badges(){app.innerHTML=`${shellBack()}<div class="hero"><div><div class="eyebrow">YOUR COLLECTION</div><h1>My badges.</h1><p>${points()} badges collected. Every badge tells a story.</p></div></div><section class="panel"><div class="badge-grid">${badgeCatalog.map(b=>{const got=profile.badges.includes(b.id);return `<div class="badge-card ${got?"":"locked"}"><div class="badge-art">${got?b.icon:"🔒"}</div><strong>${got?b.name:"???"}</strong><small>${got?b.desc:"Not unlocked yet"}</small></div>`}).join("")}</div><p class="sub" style="margin:18px 0 0">Hidden badges and private missions will be added to your collection as their conditions are met.</p><button class="btn ghost" id="resetBadges" style="margin-top:14px">Reset my badges (for testing)</button></section>`;bindBack();$("#resetBadges").onclick=()=>{if(!confirm("Reset your badges back to just the Welcome Badge? This is for testing."))return;profile.badges=["welcome"];save();toast("Badges reset.");badges()}}
function games(si=null){app.innerHTML=`${shellBack()}<div class="hero"><div><div class="eyebrow">GAME LIBRARY</div><h1>${si===null?"All seasons":seasons[si][0]}.</h1><p>Choose a challenge. Each game has its own winning condition and badge.</p></div></div>${seasons.map((s,i)=>si!==null&&si!==i?"":`<section class="panel" style="margin-bottom:16px"><h2 class="section-title">${s[0]}</h2><p class="sub">${s[1].length} challenges</p><div class="game-list">${s[1].map((g,j)=>`<div class="game-row"><div class="game-num">${String(j+1).padStart(2,"0")}</div><div style="flex:1"><strong>${g}</strong><small>${profile.badges.includes(`s${i+1}g${j+1}`)?"Badge earned":"Badge available"}</small></div><button class="btn soft" data-play="${i}-${j}">Play</button></div>`).join("")}</div></section>`).join("")}`;bindBack();app.querySelectorAll("[data-play]").forEach(b=>b.onclick=()=>startGame(...b.dataset.play.split("-").map(Number)))}
function createRoom(){if(!db||!user)return toast("Connect Firebase first to create online rooms.");setupScreen("create")}
async function doCreateRoom(){
  const code=Math.random().toString(36).slice(2,7).toUpperCase();
  roomId=code;isHost=true;solo=false;
  const p={uid:user.uid,name:profile.name,member:profile.member,badges:points(),badgeIds:[...(profile.badges||[])],ready:false,team:null,isHost:true,joinedAt:Date.now()};
  await set(ref(db,`rooms/${code}`),{code,host:user.uid,status:"lobby",season:1,gameIndex:0,players:{[user.uid]:p},teams:null,createdAt:Date.now()});
  await onDisconnect(ref(db,`rooms/${code}/players/${user.uid}`)).remove();
  listenRoom();lobby(false);
}
function joinRoom(){
  app.innerHTML=`${shellBack()}<section class="panel" style="max-width:520px;margin:30px auto"><div class="eyebrow">JOIN YOUR FRIENDS</div><h1 style="font:700 35px 'Space Grotesk'">Enter room code.</h1><p class="sub">Ask the room host for their five-character code.</p><div class="field"><label>ROOM CODE</label><input id="roomCode" maxlength="5" placeholder="ABCDE" style="text-transform:uppercase;letter-spacing:5px;font-weight:800;font-size:22px"></div><button class="btn primary" id="joinNow" style="margin-top:15px;width:100%">Join room →</button></section>`;
  bindBack();
  $("#joinNow").onclick=async()=>{
    const code=$("#roomCode").value.trim().toUpperCase();
    if(code.length!==5)return toast("Enter a valid 5-character code.");
    if(!db||!user)return toast("Connect Firebase first to join online rooms.");
    const snap=await get(ref(db,`rooms/${code}`));
    if(!snap.exists())return toast("Room not found.");
    if(snap.val().status!=="lobby")return toast("This room has already started.");
    setupScreen("join",code);
  };
}
async function doJoinRoom(code){
  const snap=await get(ref(db,`rooms/${code}`));
  if(!snap.exists()){toast("Room not found.");return home()}
  const data=snap.val();
  if(data.status!=="lobby"){toast("This room has already started.");return home()}
  if(Object.values(data.players||{}).some(p=>p.member===profile.member)){toast("That member was just taken. Please pick another one.");return setupScreen("join",code)}
  roomId=code;roomData=data;isHost=data.host===user.uid;solo=false;
  const joinedAt=Date.now(),mine=ref(db,`rooms/${code}/players/${user.uid}`);
  await set(mine,{uid:user.uid,name:profile.name,member:profile.member,badges:points(),badgeIds:[...(profile.badges||[])],ready:false,team:null,isHost,joinedAt});
  await onDisconnect(mine).remove();
  /* two people may pick the same member at the same moment: the one who joined first keeps it */
  await new Promise(r=>setTimeout(r,700));
  const after=await get(ref(db,`rooms/${code}/players`));
  const clash=Object.values(after.val()||{}).some(p=>p.uid!==user.uid&&p.member===profile.member&&((p.joinedAt||0)<joinedAt||((p.joinedAt||0)===joinedAt&&p.uid<user.uid)));
  if(clash){await remove(mine);roomId=null;roomData=null;toast("Someone just picked that member. Please choose another one.");return setupScreen("join",code)}
  listenRoom();lobby(false);
}
function listenRoom(){
  if(roomUnsub)roomUnsub();
  roomUnsub=onValue(ref(db,`rooms/${roomId}`),snap=>{
    if(!snap.exists()){toast("Room closed.");home();return;}
    const previousHostState=isHost;
    roomData=snap.val();
    isHost=roomData.host===user?.uid;
    if(previousHostState!==isHost&&app.dataset.screen==="lobby"){
      lobby(false);
      return;
    }
    const onlinePlayers=Object.values(roomData.players||{});
    if(roomData.host&&!roomData.players?.[roomData.host]&&onlinePlayers.length&&user&&onlinePlayers.some(p=>p.uid===user.uid)){
      runTransaction(ref(db,`rooms/${roomId}/host`),current=>{
        if(current===roomData.host&&!roomData.players?.[current])return user.uid;
        return current;
      });
    }
    if($("#lobbyPlayers"))renderLobbyPlayers();
    if(roomData.status==="playing"&&(roomData.season||1)===1){renderRoomGame();setTimeout(s1SideEffects,0);}
    else if(roomData.status==="playing"&&app.dataset.screen!=="game")renderRoomGame();
    else if(roomData.status==="playing"&&app.dataset.screen==="game"&&activeGame&&((activeGame.si!==((roomData.season||1)-1))||activeGame.gi!==(roomData.gameIndex||0)))renderRoomGame();
    else if(roomData.status==="lobby"&&app.dataset.screen==="game"){lobby(false);}
  });
}
function lobby(isSolo){
  stopTimer();
  app.dataset.screen="lobby";
  app.innerHTML=`${shellBack()}<div class="hero"><div><div class="eyebrow">${isSolo?"SOLO MODE":"MULTIPLAYER ROOM"}</div><h1>${isSolo?"Practice arena.":"Room lobby."}</h1><p>${isSolo?"Play the challenges at your own pace, with computer opponents for competitive rounds.":"Invite friends, ready up, and let the host start the competition."}</p></div></div>
  <section class="panel lobby-panel">
    ${isSolo?"":`<p class="sub">SHARE THIS CODE WITH YOUR FRIENDS</p><div class="room-code">${roomId}</div>`}
    <div class="lobby-section"><div class="lobby-heading"><h2 class="section-title">Players <span id="playerCount" class="count-pill">1</span></h2><span id="readySummary" class="sub compact">Waiting for players</span></div>
      <div id="lobbyPlayers" class="lobby-player-list">${isSolo?`<span class="player-chip">You · S${profile.member}</span>`:"Waiting for players…"}</div>
      ${isSolo?"":`<div class="lobby-actions"><button class="btn soft" id="readyToggle">Ready up</button><button class="btn ghost" id="copyCode">Copy room code</button></div>`}
    </div>
    ${isSolo?"":`<div class="lobby-section"><div class="lobby-heading"><h2 class="section-title">Teams</h2><span class="sub compact">Balanced random assignment</span></div><div id="teamBoard" class="team-board"><p class="sub">The host can shuffle teams once players have joined.</p></div><div id="hostControls" class="host-controls ${isHost?"":"hidden"}"><button class="btn soft" id="shuffleTeams">↻ Shuffle teams</button><button class="btn primary" id="startSeason" disabled>Start Season 1 →</button></div><p id="hostHint" class="sub lobby-hint">${isHost?"Shuffle teams, then wait until every player is ready.":"Waiting for the host to shuffle teams and start."}</p></div>
    <div class="lobby-section"><div class="lobby-heading"><h2 class="section-title">Room leaderboard</h2><span class="sub compact">Badges collected</span></div><div id="roomLeaderboard" class="leaderboard"></div></div>`}
    ${isSolo?`<button class="btn primary" id="startSeason">Start solo practice →</button>`:""}
  </section>`;
  bindBack(isSolo?home:leaveRoom);
  if(isSolo){$("#startSeason").onclick=()=>{solo=true;games(0)};}
  else{
    $("#copyCode").onclick=()=>navigator.clipboard.writeText(roomId).then(()=>toast("Room code copied.")).catch(()=>toast(`Room code: ${roomId}`));
    $("#readyToggle").onclick=toggleReady;
    if(isHost){
      $("#shuffleTeams").onclick=shuffleTeams;
      $("#startSeason").onclick=beginSeason;
    }
    renderLobbyPlayers();
  }
}
function renderLobbyPlayers(){
  if(!roomData)return;
  const players=Object.values(roomData.players||{});
  const box=$("#lobbyPlayers");
  if(!box)return;
  const readyCount=players.filter(p=>p.ready).length;
  box.innerHTML=players.map(p=>`<div class="lobby-player"><img src="${memberImg(p.member)}" alt="S${p.member}"><div class="lobby-player-info"><strong>${esc(p.name)}</strong><small>S${p.member} · ${p.ready?"Ready":"Not ready"}${p.uid===roomData.host?" · Host":""}</small></div><span class="ready-dot ${p.ready?"is-ready":""}">${p.ready?"✓":"…"}</span></div>`).join("");
  $("#playerCount").textContent=players.length;
  $("#readySummary").textContent=`${readyCount}/${players.length} ready`;
  const me=roomData.players?.[user?.uid];
  const readyBtn=$("#readyToggle");
  if(readyBtn){readyBtn.textContent=me?.ready?"Set Not Ready":"Ready up";readyBtn.className=me?.ready?"btn ghost":"btn soft";}
  const teams=roomData.teams;
  const teamBox=$("#teamBoard");
  if(teamBox){
    if(!teams||!Object.keys(teams).length)teamBox.innerHTML=`<p class="sub">Teams haven't been shuffled yet.</p>`;
    else teamBox.innerHTML=Object.entries(teams).map(([teamName,uids])=>`<div class="team-card"><h3>${esc(teamName)}</h3><div class="team-members">${uids.map(uid=>{const p=roomData.players?.[uid];return p?`<span class="team-member"><img src="${memberImg(p.member)}">${esc(p.name)} · S${p.member}</span>`:""}).join("")}</div></div>`).join("");
  }
  const leaderboard=$("#roomLeaderboard");
  if(leaderboard){
    const ranked=[...players].sort((a,b)=>(b.badges||b.badgeIds?.length||0)-(a.badges||a.badgeIds?.length||0)||String(a.name).localeCompare(String(b.name)));
    leaderboard.innerHTML=ranked.map((p,i)=>`<div class="leader-row"><span class="leader-rank">${i+1}</span><img src="${memberImg(p.member)}"><strong>${esc(p.name)} <small>S${p.member}</small></strong><b>${p.badges??p.badgeIds?.length??0} 🏅</b></div>`).join("");
  }
  const allReady=players.length>=2&&players.every(p=>p.ready);
  const teamsReady=!!teams&&players.every(p=>p.team&&teams[p.team]?.includes(p.uid));
  const start=$("#startSeason");
  if(start&&!solo){start.disabled=!(isHost&&allReady&&teamsReady);start.textContent=start.disabled?"Waiting for ready players…":"Start Season 1 →";}
  const shuffle=$("#shuffleTeams");
  if(shuffle)shuffle.disabled=players.length<2;
  const hint=$("#hostHint");
  if(hint&&isHost)hint.textContent=players.length<2?"Invite at least one more player.":!allReady?`Waiting for all players to ready up (${readyCount}/${players.length}).`:!teamsReady?"All players are ready. Shuffle teams to continue.":"Everyone is ready. You can start the season!";
}
async function toggleReady(){
  if(!roomId||!user)return;
  const current=!!roomData?.players?.[user.uid]?.ready;
  await update(ref(db,`rooms/${roomId}/players/${user.uid}`),{ready:!current});
}
async function shuffleTeams(){
  if(!isHost||!roomData)return toast("Only the host can shuffle teams.");
  const players=Object.values(roomData.players||{});
  if(players.length<2)return toast("At least two players are needed.");
  const shuffled=[...players].sort(()=>Math.random()-.5);
  const teamNames=["Team A","Team B"];
  const teams={"Team A":[],"Team B":[]};
  const playerUpdates={};
  shuffled.forEach((p,i)=>{const team=teamNames[i%2];teams[team].push(p.uid);playerUpdates[`players/${p.uid}/team`]=team;});
  playerUpdates.teams=teams;
  playerUpdates.teamsShuffledAt=Date.now();
  await update(ref(db,`rooms/${roomId}`),playerUpdates);
  toast("Teams shuffled!");
}
async function beginSeason(){
  if(!isHost)return toast("Only the host can start the season.");
  const players=Object.values(roomData?.players||{});
  const allReady=players.length>=2&&players.every(p=>p.ready);
  const teamsReady=!!roomData?.teams&&players.every(p=>p.team&&roomData.teams[p.team]?.includes(p.uid));
  if(!allReady)return toast("Everyone must be ready before starting.");
  if(!teamsReady)return toast("Shuffle teams before starting.");
  await update(ref(db,`rooms/${roomId}`),{status:"playing",season:1,gameIndex:0,history:null,game:makeIntro(0)});
  renderRoomGame();
}
function startGame(si,gi){activeGame={si,gi};if(solo){renderMiniGame(true);return}if(!db){toast("Online games need Firebase. Try Solo Play.");return}if(roomId){if(isHost)update(ref(db,`rooms/${roomId}`),{status:"playing",season:si+1,gameIndex:gi});renderMiniGame(false)}else toast("Create or join a room to play multiplayer.")}
function renderRoomGame(){if(!roomData)return;const si=(roomData.season||1)-1,gi=roomData.gameIndex||0;if(si===0){renderS1();return}renderMiniGame(false,si,gi)}
function renderMiniGame(isSolo,si=activeGame?.si??0,gi=activeGame?.gi??0){app.dataset.screen="game";activeGame={si,gi};const title=seasons[si][1][gi];const badgeId=`s${si+1}g${gi+1}`;const isChoice=title==="One Question, Two Choices";const isQuiz=/Quiz|K-pop Music/.test(title);const isMath=title==="Logic Math"||title==="Count the Money";let question,choices,correct;
if(isChoice){question="Which concept should win today's SIGNAL vote?";choices=["Cute & dreamy","Dark & mysterious"];correct=0}
else if(isQuiz){question="Which girl group released the song 'ANTIFRAGILE'?";choices=["IVE","LE SSERAFIM","TWICE","aespa"];correct=1}
else if(isMath){question="What is 24 × 3 − 12?";choices=["48","60","72","84"];correct=1}
else{question=`${title}: choose the winning strategy.`;choices=["Take the safe route","Take the risky route","Observe before acting","Trust my first instinct"];correct=2}
app.innerHTML=`${shellBack("Exit game")}<div class="game-stage"><div class="eyebrow">${seasons[si][0]} · GAME ${gi+1} OF ${seasons[si][1].length}</div><h2>${title}</h2><p class="muted">${isSolo?"Solo challenge · Bots are simulated locally":"Room challenge · Multiplayer"}</p><div class="game-box"><div style="font-size:42px">${["🌉","🗝️","🚩","👻","🧠","🏆","⭐"][gi%7]}</div><h3>${question}</h3><p class="sub">Choose your answer. Correct answers win the challenge badge in this starter build.</p><div class="choice-grid">${choices.map((c,i)=>`<button class="choice" data-choice="${i}">${c}</button>`).join("")}</div><div id="gameFeedback" class="sub" aria-live="polite"></div><button class="btn primary" id="continueGame" disabled>Continue →</button></div></div>`;bindBack(()=>isSolo?home():lobby(false));let answered=false;app.querySelectorAll("[data-choice]").forEach(b=>b.onclick=async()=>{if(answered)return;answered=true;const win=+b.dataset.choice===correct;app.querySelectorAll(".choice").forEach(x=>x.disabled=true);b.classList.add("chosen");$("#gameFeedback").textContent=win?"Correct! You earned the game badge.":"Not quite! In this practice round, the badge goes to the correct answer.";if(win)await badge(badgeId);if(isSolo&&Math.random()>.72){profile.missions.push(`practice-${Date.now()}`);save()}$("#continueGame").disabled=false});$("#continueGame").onclick=()=>{if(!isSolo&&isHost&&db){const next=gi+1;update(ref(db,`rooms/${roomId}`),next>=seasons[si][1].length?{status:"lobby",season:si+2,gameIndex:0}:{gameIndex:next});if(next>=seasons[si][1].length)lobby(false);else renderRoomGame()}else games(si)}}
/* =====================================================================
   VERSION 0.3 — SEASON 1 MULTIPLAYER GAMES
   How syncing works (simple version):
   - Every player writes ONLY to their own spot:  rooms/CODE/players/MYUID/play
   - The HOST reads everyone's moves, checks the rules, and writes the shared
     state:  rooms/CODE/game  (phase, secret setup, results)  and  rooms/CODE/history
   - Every device just draws what is in the database, so everyone sees the same thing.
   - Winners get their badge automatically when the result appears.
   ===================================================================== */
let serverOffset=0, gameTimer=null, gs={key:null}, awardedKey=null, creatingIntro=false;
const now=()=>Date.now()+serverOffset;
const S1=seasons[0][1], TURN_MS=20000;
const arr=x=>Array.isArray(x)?x.filter(v=>v!=null):Object.keys(x||{}).sort((a,b)=>a-b).map(k=>x[k]);
const ent=x=>Array.isArray(x)?x.map((v,i)=>[String(i),v]).filter(e=>e[1]!=null):Object.entries(x||{});
const R=(a,b)=>a+Math.floor(Math.random()*(b-a+1));
const shuffle=a=>{const b=[...a];for(let i=b.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[b[i],b[j]]=[b[j],b[i]]}return b};
const roomRef=()=>ref(db,`rooms/${roomId}`);
const playersList=()=>Object.values(roomData?.players||{});
const pOf=uid=>roomData?.players?.[uid];
const nameOf=uid=>pOf(uid)?.name||"Player";
const av=(uid,cls="")=>{const p=pOf(uid);return p?`<img class="mini-av ${cls}" src="${memberImg(p.member)}" title="${esc(p.name)}" alt="">`:""};
const lineAv=l=>`<img class="mini-av" src="${memberImg(l.member)}" alt="">`;
const mkLine=(p,text)=>({uid:p.uid,name:p.name,member:p.member,text});
function playOf(uid){const p=roomData?.players?.[uid],g=roomData?.game;return p&&g&&p.play&&p.play.key===g.key?p.play:null}
function hostWrite(obj){return update(roomRef(),obj).catch(e=>{console.error(e);toast("Could not save to Firebase: "+(e.code||e.message))})}
function myWrite(patch){const g=roomData?.game;if(!g||!user)return Promise.resolve();return update(ref(db,`rooms/${roomId}/players/${user.uid}/play`),{key:g.key,...patch}).catch(e=>{console.error(e);toast("Could not send your move: "+(e.code||e.message))})}
function startTimer(){if(!gameTimer)gameTimer=setInterval(tick,500)}
function stopTimer(){if(gameTimer){clearInterval(gameTimer);gameTimer=null}}
function tickTimer(){const t=$("#timer");if(!t)return;const d=+t.dataset.deadline;if(!d){t.textContent="—";return}const s=Math.max(0,Math.ceil((d-now())/1000));t.textContent=`${Math.floor(s/60)}:${String(s%60).padStart(2,"0")}`;t.classList.toggle("low",s<=10)}
function tick(){if(!roomData||roomData.status!=="playing"||app.dataset.screen!=="game"){return}tickTimer();hostTick()}
async function leaveRoom(){
  stopTimer();if(roomUnsub){roomUnsub();roomUnsub=null}
  try{if(db&&roomId&&user)await remove(ref(db,`rooms/${roomId}/players/${user.uid}`))}catch(e){console.error(e)}
  roomId=null;roomData=null;isHost=false;gs={key:null};app.dataset.screen="home";home();
}
function rerenderLater(ms){setTimeout(()=>{if(app.dataset.screen==="game"&&roomData?.status==="playing")renderRoomGame()},ms)}

/* ---------- round setup (host) ---------- */
function makeIntro(gi){return{key:`g${gi}_${Date.now()}`,si:0,gi,phase:"intro"}}
async function beginGame(){
  const g=roomData?.game;if(!isHost||!g||g.phase!=="intro")return;
  const s=GAMES[g.gi].setup(playersList());
  const patch={phase:"play",startedAt:now(),cfg:s.cfg,secret:s.secret,sub:s.sub||null,endsAt:s.secs?now()+s.secs*1000:null,log:null,result:null};
  const upd={};Object.entries(patch).forEach(([k,v])=>upd["game/"+k]=v);
  await hostWrite(upd);
}
function resolveNow(){
  const g=roomData?.game;if(!isHost||!g||g.phase!=="play")return;
  const ps=playersList(),res=GAMES[g.gi].resolve(g,ps),winners=res.winners||[];
  hostWrite({"game/phase":"result","game/result":res,[`history/${g.gi}`]:{title:S1[g.gi],headline:res.headline,winners,winnerNames:winners.length?winners.map(nameOf).join(", "):"No winner"}});
}
async function nextGame(){
  const g=roomData?.game;if(!isHost||!g||g.phase!=="result")return;
  if(g.gi<S1.length-1)await hostWrite({gameIndex:g.gi+1,game:makeIntro(g.gi+1)});
  else await hostWrite({"game/phase":"final"});
}
async function backToLobby(){
  if(!isHost)return;
  const upd={status:"lobby",season:1,gameIndex:0,game:null};
  playersList().forEach(p=>upd[`players/${p.uid}/ready`]=false);
  await hostWrite(upd);
}
/* runs after each database change on every device */
function s1SideEffects(){
  if(!roomData||roomData.status!=="playing"||(roomData.season||1)!==1||!user)return;
  const g=roomData.game;
  if(!g){if(isHost&&!creatingIntro){creatingIntro=true;hostWrite({game:makeIntro(roomData.gameIndex||0)}).finally(()=>creatingIntro=false)}return}
  if(gs.key!==g.key)gs={key:g.key};
  if(g.phase==="play"&&gs.inited!==g.key){gs.inited=g.key;set(ref(db,`rooms/${roomId}/players/${user.uid}/play`),{key:g.key,joined:1,...GAMES[g.gi].init(g)}).catch(e=>{console.error(e);toast("Could not join the round: "+(e.code||e.message))})}
  if(g.phase==="result"&&awardedKey!==g.key){awardedKey=g.key;if(arr(g.result?.winners).includes(user.uid))badge(`s1g${g.gi+1}`)}
  hostTick();
}
function hostTick(){
  if(!isHost||!roomData||roomData.status!=="playing"||(roomData.season||1)!==1)return;
  const g=roomData.game;if(!g||g.phase!=="play")return;
  GAMES[g.gi].host(g,playersList());
}
const timeUp=g=>g.endsAt&&now()>=g.endsAt;

/* ---------- game definitions ---------- */
const QUIZ_POOL=[
{q:"Which company manages tripleS?",o:["MODHAUS","HYBE","SM Entertainment","JYP Entertainment"],a:0},
{q:"How many members are in tripleS?",o:["12","24","9","16"],a:1},
{q:"Which group released 'Next Level'?",o:["aespa","ITZY","TWICE","IVE"],a:0},
{q:"Which group released 'Super Shy'?",o:["NewJeans","LE SSERAFIM","ILLIT","STAYC"],a:0},
{q:"Who released 'Dynamite' in 2020?",o:["BTS","SEVENTEEN","EXO","Stray Kids"],a:0},
{q:"How many members does BLACKPINK have?",o:["3","4","5","6"],a:1},
{q:"How many members does TWICE have?",o:["7","8","9","10"],a:2},
{q:"Which group released 'Feel Special'?",o:["TWICE","Red Velvet","MAMAMOO","ITZY"],a:0},
{q:"What is the capital of South Korea?",o:["Busan","Seoul","Incheon","Daegu"],a:1},
{q:"What is the Korean alphabet called?",o:["Hanja","Hangul","Kanji","Pinyin"],a:1},
{q:"Which group released 'Love Dive'?",o:["IVE","NMIXX","Kep1er","fromis_9"],a:0},
{q:"What is the highest mountain above sea level on Earth?",o:["Mount Everest","K2","Kilimanjaro","Mont Blanc"],a:0},
{q:"Who released 'Gangnam Style'?",o:["PSY","G-Dragon","Rain","Taeyang"],a:0},
{q:"Which group released 'Hype Boy'?",o:["NewJeans","IVE","aespa","(G)I-DLE"],a:0},
{q:"Which group released 'ANTIFRAGILE'?",o:["LE SSERAFIM","IVE","TWICE","aespa"],a:0},
{q:"Which group released 'Kill This Love'?",o:["BLACKPINK","TWICE","Red Velvet","ITZY"],a:0}
];
function genMath(){
  const opts=(ans,step)=>{const s=new Set([ans]);let guard=0;while(s.size<4&&guard++<80){const v=ans+R(1,3)*(Math.random()<.5?-1:1)*(step||1);if(v>0)s.add(v)}return shuffle([...s])};
  const qs=[],answers=[];
  const add=(q,options,ans)=>{qs.push({q,opts:options.map(String)});answers.push(options.indexOf(ans))};
  let a=R(2,12),d=R(2,9);add(`${a}, ${a+d}, ${a+2*d}, ${a+3*d}, ?`,opts(a+4*d,d),a+4*d);
  let b=R(1,4),m=R(2,3);add(`${b}, ${b*m}, ${b*m**2}, ${b*m**3}, ?`,opts(b*m**4,m),b*m**4);
  let x=R(3,15),k=R(2,9);add(`${k}x + ${2*k} = ${k*x+2*k}.  What is x?`,opts(x,1),x);
  for(;;){const A=R(3,12),B=R(2,9),ops=["+","−","×"],oi=R(0,2),c=oi===0?A+B:oi===1?A-B:A*B;
    const alts=[A+B,A-B,A*B,A%B===0?A/B:NaN].filter((v,i)=>i!==oi);
    if(c<=0||alts.includes(c))continue;
    qs.push({q:`${A}  ?  ${B}  =  ${c}`,opts:["+","−","×","÷"]});answers.push(oi);break}
  let f1=R(1,5),f2=R(2,6),f3=f1+f2,f4=f2+f3,f5=f3+f4;add(`${f1}, ${f2}, ${f3}, ${f4}, ${f5}, ?`,opts(f4+f5,2),f4+f5);
  let u=R(2,9);add(`3 pens cost ${3*u} coins. How many coins do 7 pens cost?`,opts(7*u,u),7*u);
  return{questions:qs,answers};
}
function mathScore(g,play){const ans=arr(g.secret.answers);let c=0;ent(play?.ans).forEach(([i,v])=>{if(ans[+i]===v)c++});return c}
function quizHeight(g,play){const ans=arr(g.secret.answers);let h=0;ent(play?.ans).sort((a,b)=>a[0]-b[0]).forEach(([i,v])=>{const ms=(play.ms||{})[i]??99999;if(ans[+i]===v)h+=1+(ms<=6000?1:0);else h=Math.max(0,h-1)});return h}
function rankLines(ps,scoreFn,textFn){return [...ps].sort((a,b)=>scoreFn(b)-scoreFn(a)).map(p=>mkLine(p,textFn(p)))}
/* Shovel Flag helpers */
const COLS=5;
const teamOfMe=()=>pOf(user.uid)?.team;
function teamFlag(team,g){let best=null;playersList().filter(p=>p.team===team).forEach(p=>{const pl=playOf(p.uid);if(pl&&pl.bury!=null&&(!best||(pl.buryTs||0)>best.ts))best={idx:pl.bury,ts:pl.buryTs||0}});return best?best.idx:null}
function teamDigs(team){const m={};playersList().filter(p=>p.team===team).forEach(p=>ent(playOf(p.uid)?.digs).forEach(([i,ts])=>{if(m[i]==null||ts<m[i])m[i]=ts}));return m}
const dist=(i,j)=>Math.abs(Math.floor(i/COLS)-Math.floor(j/COLS))+Math.abs(i%COLS-j%COLS);
const flagOf=(g,team)=>arr(g.secret?.flags)[g.cfg.teams.indexOf(team)];
function shovelFound(g){let best=null;g.cfg.teams.forEach(t=>{const target=g.cfg.teams.find(x=>x!==t),f=flagOf(g,target),d=teamDigs(t);if(f!=null&&d[f]!=null&&(!best||d[f]<best.ts))best={team:t,ts:d[f]}});return best}
function startDig(){
  const g=roomData.game,flags=g.cfg.teams.map(t=>{const f=teamFlag(t,g);return f==null?R(0,COLS*COLS-1):f});
  hostWrite({"game/sub":"dig","game/secret/flags":flags,"game/endsAt":now()+90000});
}
/* Horror helpers */
function horrorState(g){
  const order=arr(g.cfg.order),ps=roomData.players||{},log=ent(g.log).sort((a,b)=>a[0]-b[0]).map(e=>e[1]);
  const opened={},out={};let pos=-1;
  log.forEach(e=>{opened[e.door]=e;if(e.ghost)out[e.uid]=true;pos=order.indexOf(e.uid)});
  const alive=order.filter(u=>!out[u]&&ps[u]);
  let active=null;for(let i=1;i<=order.length;i++){const u=order[(pos+i)%order.length];if(alive.includes(u)){active=u;break}}
  return{log,opened,out,alive,active,order,t:log.length,turnStart:log.length?log[log.length-1].ts:g.startedAt,over:alive.length<=1}
}
const ghostsAround=(g,i)=>{const cols=g.cfg.cols,gh=arr(g.secret.ghosts);let n=0;for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++){if(!dr&&!dc)continue;const r=Math.floor(i/cols)+dr,c=i%cols+dc;if(r<0||c<0||c>=cols)continue;const j=r*cols+c;if(j<g.cfg.doors&&gh.includes(j))n++}return n};

const GAMES=[
/* ===== 1. BRIDGE CROSSING — everyone at once ===== */
{icon:"🌉",mode:"Everyone plays at once",
 how:["Race across a glass bridge with 6 rows. On each row, pick the LEFT or RIGHT panel.","One panel per row is safe. The other cracks and sends you back to the start.","Every cracked panel is shown to EVERYONE, so watch your friends fall and learn the safe path!","The first player to reach the other side wins the Bridge Crossing badge."],
 init:()=>({row:0}),
 setup:()=>({secs:120,cfg:{rows:6},secret:{safe:Array.from({length:6},()=>R(0,1))}}),
 render(g){
  const rows=g.cfg.rows,me=playOf(user.uid)||{},row=me.row||0,done=!!me.done,locked=now()<(gs.lockUntil||0),broken={};
  playersList().forEach(p=>ent(playOf(p.uid)?.falls).forEach(([r,c])=>{broken[r]=c}));
  let h=`<div class="game-box"><p class="sub">${done?"🎉 You crossed the bridge!":gs.msg||"Pick a panel on your current row (the glowing one)."}</p><div class="bridge">`;
  const finishers=playersList().filter(p=>playOf(p.uid)?.done);
  h+=`<div class="bridge-row finish"><div class="bridge-label">FINISH</div><div class="bridge-end">${finishers.map(p=>av(p.uid)).join("")||"🏁"}</div></div>`;
  for(let r=rows-1;r>=0;r--){
    const kn=broken[r],cur=!done&&r===row,passed=done||r<row,here=playersList().filter(p=>{const pl=playOf(p.uid);return pl&&!pl.done&&(pl.row||0)===r});
    const cell=c=>{const cracked=kn!=null&&kn===c,safe=kn!=null&&kn!==c;return `<button class="glass ${cracked?"cracked":""} ${safe?"safe":""} ${cur?"current":""} ${passed?"passed":""}" data-step="${c}" ${(!cur||locked||cracked)?"disabled":""}>${cracked?"💥":safe?"✅":passed?"✓":cur?(c?"RIGHT":"LEFT"):""}</button>`};
    h+=`<div class="bridge-row"><div class="bridge-label">ROW ${r+1}</div>${cell(0)}${cell(1)}<div class="bridge-here">${here.map(p=>av(p.uid)).join("")}</div></div>`;
  }
  return{html:h+`<div class="bridge-row start"><div class="bridge-label">START</div></div></div></div>`,bind(){app.querySelectorAll("[data-step]").forEach(b=>b.onclick=()=>bridgeStep(+b.dataset.step))}};
 },
 host(g,ps){if(ps.some(p=>playOf(p.uid)?.done)||timeUp(g))resolveNow()},
 resolve(g,ps){
  const fin=ps.filter(p=>playOf(p.uid)?.done).sort((a,b)=>playOf(a.uid).done-playOf(b.uid).done),w=fin[0];
  const rest=ps.filter(p=>!fin.includes(p)).sort((a,b)=>(playOf(b.uid)?.row||0)-(playOf(a.uid)?.row||0));
  return{headline:w?`${w.name} crossed the bridge first!`:"Nobody made it across in time.",winners:w?[w.uid]:[],
   lines:[...fin.map((p,i)=>mkLine(p,i===0?"Crossed first 🌉":"Crossed")),...rest.map(p=>mkLine(p,`Reached row ${(playOf(p.uid)?.row||0)+1} of ${g.cfg.rows}`))]};
 }},
/* ===== 2. CHEST FINDING — everyone at once ===== */
{icon:"🗝️",mode:"Everyone plays at once",
 how:["16 chests are on the table. ONE holds the golden key 🔑.","Tap a chest to open it. Each chest can only be opened once, and everyone can see what is inside.","Careful: 2 chests are traps 💣 and freeze you for 4 seconds.","The first player to open the key chest wins the Chest Finding badge."],
 init:()=>({}),
 setup(){const idx=shuffle([...Array(16).keys()]);return{secs:60,cfg:{n:16},secret:{key:idx[0],traps:[idx[1],idx[2]]}}},
 render(g){
  const board=chestBoard(),frozen=now()<(gs.frozenUntil||0),cd=now()<(gs.nextOpen||0),key=g.secret.key,traps=arr(g.secret.traps);
  const mine=ent(playOf(user.uid)?.opens).length;
  let h=`<div class="game-box"><p class="sub">${frozen?"🧊 Frozen by a trap…":gs.msg||"Tap a chest. Find the key first!"}</p><div class="chest-grid">`;
  for(let i=0;i<g.cfg.n;i++){const o=board[i];
    if(o){const ic=i===key?"🔑":traps.includes(i)?"💣":"📭";h+=`<div class="chest open ${i===key?"key":traps.includes(i)?"trap":""}"><span>${ic}</span>${av(o.uid)}</div>`}
    else h+=`<button class="chest" data-chest="${i}" ${(frozen||cd)?"disabled":""}>🧰</button>`}
  return{html:h+`</div><p class="sub" style="margin-top:14px">You opened ${mine} chest${mine===1?"":"es"} · ${Object.keys(board).length}/${g.cfg.n} opened in total</p></div>`,bind(){app.querySelectorAll("[data-chest]").forEach(b=>b.onclick=()=>chestOpen(+b.dataset.chest))}};
 },
 host(g,ps){const k=g.secret.key;if(ps.some(p=>playOf(p.uid)&&ent(playOf(p.uid).opens).some(([i])=>+i===k))||timeUp(g))resolveNow()},
 resolve(g,ps){
  const k=g.secret.key,finders=ps.map(p=>({p,ts:(playOf(p.uid)?.opens||{})[k]})).filter(x=>x.ts!=null).sort((a,b)=>a.ts-b.ts),w=finders[0]?.p;
  const lines=[...ps].sort((a,b)=>(a===w?-1:b===w?1:0)||ent(playOf(b.uid)?.opens).length-ent(playOf(a.uid)?.opens).length).map(p=>mkLine(p,`${p===w?"Found the key! 🔑 · ":""}${ent(playOf(p.uid)?.opens).length} chests opened`));
  return{headline:w?`${w.name} found the golden key!`:`Time's up! The key was in chest ${k+1}.`,winners:w?[w.uid]:[],lines};
 }},
/* ===== 3. SHOVEL FLAG — team vs team ===== */
{icon:"🚩",mode:"Team vs team",
 how:["PART 1 — BURY: with your team, choose where to bury your flag in your own 5×5 field, then press Lock in.","PART 2 — DIG: dig in the ENEMY field to find their flag. Your whole team shares the same dug tiles.","Hints: 🔥 = flag is right next to it, 🌡️ = close, ❄️ = far away.","The first team to dig up the enemy flag wins. Every member of the winning team gets the Shovel Flag badge."],
 init:()=>({}),
 setup(ps){return{secs:30,sub:"bury",cfg:{teams:["Team A","Team B"]},secret:{}}},
 render(g){
  const team=teamOfMe(),teams=g.cfg.teams,enemy=teams.find(t=>t!==team);
  if(!team)return{html:`<div class="game-box"><p class="sub">You are not on a team this round. Watch the others play!</p></div>`,bind(){}};
  if(g.sub==="bury"){
   const mine=teamFlag(team,g),mates=playersList().filter(p=>p.team===team),meLock=!!playOf(user.uid)?.lock;
   let h=`<div class="game-box"><div class="team-tag">${team}</div><p class="sub">PART 1 · BURY. Tap a tile to place your team flag 🚩. Teammates can move it too — the last tap counts.</p><div class="dig-grid">`;
   for(let i=0;i<COLS*COLS;i++)h+=`<button class="dig ${mine===i?"flag":""}" data-bury="${i}">${mine===i?"🚩":""}</button>`;
   h+=`</div><div class="mates">${mates.map(p=>`<span class="team-member"><img src="${memberImg(p.member)}">${esc(p.name)} ${playOf(p.uid)?.lock?"🔒":"…"}</span>`).join("")}</div><button class="btn primary" id="lockBtn" ${meLock?"disabled":""}>${meLock?"Locked in ✓":"Lock in →"}</button></div>`;
   return{html:h,bind(){app.querySelectorAll("[data-bury]").forEach(b=>b.onclick=()=>myWrite({bury:+b.dataset.bury,buryTs:now()}));$("#lockBtn").onclick=()=>myWrite({lock:1})}};
  }
  const digs=teamDigs(team),theirs=teamDigs(enemy),f=flagOf(g,enemy),cd=now()<(gs.nextDig||0);
  let h=`<div class="game-box"><div class="team-tag">${team}</div><p class="sub">PART 2 · DIG in the <b>${enemy}</b> field. ${gs.msg||"Find their flag first!"}</p><div class="dig-grid">`;
  for(let i=0;i<COLS*COLS;i++){
   if(digs[i]!=null){const hit=i===f,d=dist(i,f);h+=`<div class="dig dug ${hit?"hit":""}">${hit?"🚩":d<=1?"🔥":d===2?"🌡️":"❄️"}</div>`}
   else h+=`<button class="dig" data-dig="${i}" ${cd?"disabled":""}>⛏️</button>`}
  h+=`</div><p class="sub" style="margin-top:14px">Your team dug ${Object.keys(digs).length}/25 · ${enemy} dug ${Object.keys(theirs).length}/25 of yours</p></div>`;
  return{html:h,bind(){app.querySelectorAll("[data-dig]").forEach(b=>b.onclick=()=>shovelDig(+b.dataset.dig))}};
 },
 host(g,ps){
  if(g.sub==="bury"){if((ps.length&&ps.every(p=>playOf(p.uid)?.lock))||timeUp(g))startDig();return}
  if(shovelFound(g)||timeUp(g))resolveNow();
 },
 resolve(g,ps){
  const teams=g.cfg.teams,found=shovelFound(g);let wt=null,why="";
  if(found){wt=found.team;why=`${wt} dug up the enemy flag first!`}
  else{const best=teams.map(t=>{const target=teams.find(x=>x!==t),f=flagOf(g,target),ds=Object.keys(teamDigs(t)).map(i=>dist(+i,f));return{t,d:ds.length?Math.min(...ds):99}}).sort((a,b)=>a.d-b.d);
   if(best[0].d<best[1].d){wt=best[0].t;why=`Time's up! ${wt} dug closest to the flag.`}else why="Time's up — nobody found a flag. It's a draw!"}
  const win=wt?ps.filter(p=>p.team===wt):[];
  return{headline:why,winners:win.map(p=>p.uid),lines:[...ps].sort((a,b)=>(b.team===wt)-(a.team===wt)).map(p=>mkLine(p,`${p.team||"No team"} · ${p.team===wt?"Winner 🚩":"Defeated"} · dug ${ent(playOf(p.uid)?.digs).length}`))};
 }},
/* ===== 4. HORROR — turn by turn ===== */
{icon:"👻",mode:"Turn by turn",
 how:["A haunted hallway has many doors. Some hide GHOSTS 👻.","Players take turns. On your turn, open ONE door (you have 20 seconds).","A safe door shows a number: how many ghosts are hiding in the doors touching it (use it as a clue!).","Open a ghost door and you're out. The last player standing wins the Horror badge."],
 init:()=>({}),
 setup(ps){const n=ps.length,D=Math.max(12,n*3),G=Math.max(3,n-1);return{secs:0,cfg:{order:shuffle(ps.map(p=>p.uid)),doors:D,cols:6},secret:{ghosts:shuffle([...Array(D).keys()]).slice(0,G)}}},
 render(g){
  const st=horrorState(g),myTurn=st.active===user.uid&&!st.over,deadline=st.turnStart+TURN_MS;
  let h=`<div class="game-box"><div class="order-strip">${st.order.filter(u=>pOf(u)).map(u=>`<span class="order-chip ${st.active===u&&!st.over?"active":""} ${st.out[u]?"out":""}">${av(u)}<b>${esc(nameOf(u))}</b>${st.out[u]?" 👻":""}</span>`).join("")}</div>`;
  h+=`<p class="turn-banner ${myTurn?"mine":""}">${st.over?"The hallway is quiet…":myTurn?"👉 Your turn! Open a door.":`${esc(nameOf(st.active))} is choosing a door…`}</p><div class="door-grid" style="grid-template-columns:repeat(${g.cfg.cols},minmax(0,1fr))">`;
  for(let i=0;i<g.cfg.doors;i++){const o=st.opened[i];
   if(o)h+=`<div class="door open ${o.ghost?"ghost":"safe"}"><span>${o.ghost?"👻":ghostsAround(g,i)}</span>${av(o.uid)}</div>`;
   else h+=`<button class="door" data-door="${i}" ${myTurn?"":"disabled"}>🚪</button>`}
  return{html:h+`</div><p class="sub" style="margin-top:14px">Doors opened: ${st.t}/${g.cfg.doors}. Time per turn: 20 s.</p></div>`,deadline,bind(){app.querySelectorAll("[data-door]").forEach(b=>b.onclick=()=>{const s=horrorState(roomData.game);if(s.active!==user.uid||s.over)return;myWrite({pick:{t:s.t,door:+b.dataset.door}})})}};
 },
 host(g,ps){
  const st=horrorState(g);if(st.over){resolveNow();return}if(!st.active)return;
  const pick=playOf(st.active)?.pick;let door=null,auto=false;
  if(pick&&pick.t===st.t&&pick.door>=0&&pick.door<g.cfg.doors&&!st.opened[pick.door])door=pick.door;
  else if(now()>st.turnStart+TURN_MS){const free=[...Array(g.cfg.doors).keys()].filter(i=>!st.opened[i]);if(!free.length)return;door=free[R(0,free.length-1)];auto=true}
  if(door!==null)hostWrite({["game/log/"+st.t]:{uid:st.active,door,ghost:arr(g.secret.ghosts).includes(door),ts:now(),auto}});
 },
 resolve(g,ps){
  const st=horrorState(g),w=st.alive.length===1?st.alive[0]:null,elim=st.log.filter(e=>e.ghost).map(e=>e.uid).reverse();
  const order=[...(w?[w]:st.alive),...elim].filter(u=>pOf(u));
  return{headline:w?`${nameOf(w)} is the last one standing!`:"The ghosts won this round.",winners:w?[w]:[],
   lines:order.map((u,i)=>mkLine(pOf(u),u===w?"Survived the haunted hallway 👻":st.out[u]?"Caught by a ghost":"Still alive"))};
 }},
/* ===== 5. LOGIC MATH — everyone at once ===== */
{icon:"🧠",mode:"Everyone plays at once",
 how:["Everyone gets the same 6 logic puzzles: number patterns, missing numbers and missing symbols.","Answer at your own speed. You see right away if you were correct.","Most correct answers wins. If there is a tie, the faster player wins.","The winner gets the Logic Math badge."],
 init:()=>({}),
 setup(){const m=genMath();return{secs:100,cfg:{questions:m.questions},secret:{answers:m.answers}}},
 render(g){
  const qs=arr(g.cfg.questions),me=playOf(user.uid),idx=ent(me?.ans).length,fb=gs.fb&&now()<gs.fb.until?gs.fb:null;
  let h=`<div class="game-box">${fb?`<div class="feedback ${fb.ok?"good":"bad"}">${fb.ok?"✅ Correct!":"❌ Not quite"}</div>`:""}`;
  if(idx>=qs.length)h+=`<h3>All done! 🎉</h3><p class="sub">You got ${mathScore(g,me)} of ${qs.length} correct. Waiting for the others…</p>`;
  else{const q=qs[idx];h+=`<p class="sub">QUESTION ${idx+1} OF ${qs.length}</p><div class="math-q">${esc(q.q)}</div><div class="choice-grid">${arr(q.opts).map((o,i)=>`<button class="choice" data-ans="${i}">${esc(o)}</button>`).join("")}</div>`}
  h+=`<div class="progress-list">${playersList().map(p=>`<div class="prog-row">${av(p.uid)}<span>${esc(p.name)}</span><div class="progress"><span style="width:${Math.round(100*ent(playOf(p.uid)?.ans).length/qs.length)}%"></span></div></div>`).join("")}</div></div>`;
  return{html:h,bind(){app.querySelectorAll("[data-ans]").forEach(b=>b.onclick=()=>quizAnswer(idx,+b.dataset.ans,"math"))}};
 },
 host(g,ps){const n=arr(g.cfg.questions).length;if((ps.length&&ps.every(p=>ent(playOf(p.uid)?.ans).length>=n))||timeUp(g))resolveNow()},
 resolve(g,ps){
  const n=arr(g.cfg.questions).length,sc=p=>mathScore(g,playOf(p.uid)),last=p=>playOf(p.uid)?.last||Infinity;
  const sorted=[...ps].sort((a,b)=>sc(b)-sc(a)||last(a)-last(b)),w=sorted[0]&&sc(sorted[0])>0?sorted[0]:null;
  return{headline:w?`${w.name} solved the most puzzles!`:"Nobody solved a puzzle.",winners:w?[w.uid]:[],lines:sorted.map(p=>mkLine(p,`${sc(p)} / ${n} correct`))};
 }},
/* ===== 6. QUIZ PLUS HEIGHTS — everyone at once ===== */
{icon:"🏆",mode:"Everyone plays at once",
 how:["Climb the tower by answering 8 quiz questions (tripleS and K-pop trivia).","Correct answer: +1 floor. Answer within 6 seconds: +1 BONUS floor. Wrong answer: −1 floor.","Answer at your own speed. Everyone's height is shown live.","The highest tower wins the Quiz Plus Heights badge (a tie goes to the faster player)."],
 init:()=>({}),
 setup(){const qs=shuffle(QUIZ_POOL).slice(0,8).map(it=>{const o=shuffle(it.o.map((t,i)=>({t,c:i===it.a})));return{q:it.q,opts:o.map(x=>x.t),ans:o.findIndex(x=>x.c)}});return{secs:120,cfg:{questions:qs.map(q=>({q:q.q,opts:q.opts}))},secret:{answers:qs.map(q=>q.ans)}}},
 render(g){
  const qs=arr(g.cfg.questions),me=playOf(user.uid),idx=ent(me?.ans).length,fb=gs.fb&&now()<gs.fb.until?gs.fb:null;
  if(idx<qs.length&&gs.qIdx!==idx){gs.qIdx=idx;gs.qStart=now()}
  let h=`<div class="game-box">${fb?`<div class="feedback ${fb.ok?"good":"bad"}">${fb.ok?(fb.bonus?"✅ Correct + speed bonus! +2 floors":"✅ Correct! +1 floor"):"❌ Wrong — down 1 floor"}</div>`:""}`;
  if(idx>=qs.length)h+=`<h3>Quiz finished! 🎉</h3><p class="sub">Your tower is ${quizHeight(g,me)} floors high. Waiting for the others…</p>`;
  else{const q=qs[idx];h+=`<p class="sub">QUESTION ${idx+1} OF ${qs.length} · answer fast for a bonus floor</p><div class="math-q">${esc(q.q)}</div><div class="choice-grid">${arr(q.opts).map((o,i)=>`<button class="choice" data-ans="${i}">${esc(o)}</button>`).join("")}</div>`}
  const max=qs.length*2;
  h+=`<div class="tower-list">${[...playersList()].sort((a,b)=>quizHeight(g,playOf(b.uid))-quizHeight(g,playOf(a.uid))).map(p=>{const ht=quizHeight(g,playOf(p.uid));return `<div class="prog-row">${av(p.uid)}<span>${esc(p.name)}</span><div class="progress tower"><span style="width:${Math.round(100*ht/max)}%"></span></div><b>${ht}🏢</b></div>`}).join("")}</div></div>`;
  return{html:h,bind(){app.querySelectorAll("[data-ans]").forEach(b=>b.onclick=()=>quizAnswer(idx,+b.dataset.ans,"quiz"))}};
 },
 host(g,ps){const n=arr(g.cfg.questions).length;if((ps.length&&ps.every(p=>ent(playOf(p.uid)?.ans).length>=n))||timeUp(g))resolveNow()},
 resolve(g,ps){
  const ht=p=>quizHeight(g,playOf(p.uid)),last=p=>playOf(p.uid)?.last||Infinity;
  const sorted=[...ps].sort((a,b)=>ht(b)-ht(a)||last(a)-last(b)),w=sorted[0]&&ht(sorted[0])>0?sorted[0]:null;
  return{headline:w?`${w.name} climbed the highest!`:"Nobody climbed the tower.",winners:w?[w.uid]:[],lines:sorted.map(p=>mkLine(p,`${ht(p)} floors`))};
 }}
];

/* ---------- player actions ---------- */
function bridgeStep(c){
  const g=roomData?.game,me=playOf(user.uid);if(!g||g.phase!=="play"||!me||me.done||now()<(gs.lockUntil||0))return;
  const r=me.row||0,ok=arr(g.secret.safe)[r]===c;
  if(ok){const nr=r+1,patch={row:nr,t:now()};if(nr>=g.cfg.rows)patch.done=now();gs.msg=null;myWrite(patch)}
  else{gs.lockUntil=now()+2000;gs.msg="💥 The panel cracked! Back to the start… (everyone can now see it)";myWrite({row:0,["falls/"+r]:c,t:now()});rerenderLater(2050)}
}
function chestBoard(){const m={};playersList().forEach(p=>ent(playOf(p.uid)?.opens).forEach(([i,ts])=>{if(!m[i]||ts<m[i].ts)m[i]={uid:p.uid,ts}}));return m}
function chestOpen(i){
  const g=roomData?.game;if(!g||g.phase!=="play"||chestBoard()[i]||now()<(gs.nextOpen||0)||now()<(gs.frozenUntil||0))return;
  gs.nextOpen=now()+1200;
  if(i===g.secret.key)gs.msg="🔑 You found the key!";
  else if(arr(g.secret.traps).includes(i)){gs.frozenUntil=now()+4000;gs.msg="💣 Trap! Frozen for 4 seconds.";rerenderLater(4050)}
  else gs.msg="📭 Empty chest. Keep looking!";
  myWrite({["opens/"+i]:now()});rerenderLater(1250);
}
function shovelDig(i){
  const g=roomData?.game,team=teamOfMe();if(!g||g.phase!=="play"||g.sub!=="dig"||!team||now()<(gs.nextDig||0)||teamDigs(team)[i]!=null)return;
  gs.nextDig=now()+1000;const enemy=g.cfg.teams.find(t=>t!==team);
  gs.msg=i===flagOf(g,enemy)?"🚩 FOUND THE FLAG!":"";myWrite({["digs/"+i]:now()});rerenderLater(1050);
}
function quizAnswer(idx,choice,kind){
  const g=roomData?.game,me=playOf(user.uid);if(!g||g.phase!=="play"||ent(me?.ans).length>idx)return;
  const ok=arr(g.secret.answers)[idx]===choice,ms=Math.max(0,now()-(gs.qStart||now()));
  gs.fb={ok,bonus:ok&&ms<=6000,until:now()+1300};
  const patch={["ans/"+idx]:choice,last:now()};if(kind==="quiz")patch["ms/"+idx]=ms;
  myWrite(patch);rerenderLater(1350);
}

/* ---------- screens ---------- */
function paint(html,bind,deadline){
  if(app.dataset.screen!=="game"){app.dataset.screen="game";gs.lastHtml=null}
  const sig=html+"|"+(deadline||"");
  if(gs.lastHtml===sig)return;
  gs.lastHtml=sig;app.innerHTML=html;
  bindBack(leaveRoom);
  $("#beginGame")&&($("#beginGame").onclick=beginGame);
  $("#nextGame")&&($("#nextGame").onclick=nextGame);
  $("#resolveBtn")&&($("#resolveBtn").onclick=resolveNow);
  $("#toLobby")&&($("#toLobby").onclick=backToLobby);
  bind&&bind();tickTimer();
}
function stage(g,inner,deadline){
  const def=GAMES[g.gi];
  return `${shellBack("Leave room")}<div class="game-stage wide"><div class="eyebrow">SEASON 1 · GAME ${g.gi+1} OF ${S1.length} · ${def.mode.toUpperCase()}</div><h2>${def.icon} ${S1[g.gi]}</h2>${g.phase==="play"?`<div class="timer-row"><span class="timer-pill" id="timer" data-deadline="${deadline||""}">--:--</span>${isHost?`<button class="btn soft small" id="resolveBtn">End round now</button>`:""}</div>`:""}${inner}</div>`;
}
function introHtml(g){
  const def=GAMES[g.gi],ps=playersList();
  const teams=g.gi===2?`<div class="team-board">${["Team A","Team B"].map(t=>`<div class="team-card"><h3>${t}</h3><div class="team-members">${ps.filter(p=>p.team===t).map(p=>`<span class="team-member"><img src="${memberImg(p.member)}">${esc(p.name)}</span>`).join("")}</div></div>`).join("")}</div>`:"";
  return `<div class="game-box"><div style="font-size:46px">${def.icon}</div><h3>${S1[g.gi]}</h3><p class="mode-pill">${def.mode}</p><ol class="rules">${def.how.map(t=>`<li>${t}</li>`).join("")}</ol>${teams}<div class="mates">${ps.map(p=>`<span class="team-member"><img src="${memberImg(p.member)}">${esc(p.name)}</span>`).join("")}</div>${isHost?`<button class="btn primary" id="beginGame">Begin game →</button>`:`<p class="sub">Waiting for the host to begin…</p>`}</div>`;
}
function resultHtml(g){
  const r=g.result||{},winners=arr(r.winners),lines=arr(r.lines),iWon=winners.includes(user.uid);
  return `<div class="game-box result"><div class="trophy">${winners.length?"🏆":"🤝"}</div><h3>${esc(r.headline||"Round over")}</h3>${iWon?`<div class="badge-awarded">🏅 You earned the ${esc(S1[g.gi])} badge!</div>`:`<p class="sub">${winners.length?"Winners received the "+esc(S1[g.gi])+" badge. Better luck next game!":"No badge this round."}</p>`}<div class="result-list">${lines.map((l,i)=>`<div class="result-row ${winners.includes(l.uid)?"win":""}"><span class="leader-rank">${i+1}</span>${lineAv(l)}<strong>${esc(l.name)}</strong><small>${esc(l.text)}</small></div>`).join("")}</div>${isHost?`<button class="btn primary" id="nextGame">${g.gi<S1.length-1?"Next game →":"Season results →"}</button>`:`<p class="sub">Waiting for the host to continue…</p>`}</div>`;
}
function finalHtml(){
  const hist=ent(roomData.history).sort((a,b)=>a[0]-b[0]),wins={};
  hist.forEach(([i,h])=>arr(h.winners).forEach(u=>wins[u]=(wins[u]||0)+1));
  const ranked=[...playersList()].sort((a,b)=>(wins[b.uid]||0)-(wins[a.uid]||0)||(b.badges||0)-(a.badges||0));
  return `<div class="game-box result"><div class="trophy">🎊</div><h3>Season 1 complete!</h3><p class="sub">Game winners</p><div class="result-list">${hist.map(([i,h])=>`<div class="result-row"><span class="leader-rank">${+i+1}</span><strong>${esc(h.title)}</strong><small>${esc(h.winnerNames||"No winner")}</small></div>`).join("")}</div><p class="sub" style="margin-top:22px">Season standings (games won) · total badges</p><div class="result-list">${ranked.map((p,i)=>`<div class="result-row ${i===0&&(wins[p.uid]||0)>0?"win":""}"><span class="leader-rank">${i+1}</span>${av(p.uid)}<strong>${esc(p.name)}</strong><small>${wins[p.uid]||0} won · ${p.badges??0} 🏅</small></div>`).join("")}</div>${isHost?`<button class="btn primary" id="toLobby">Back to lobby →</button>`:`<p class="sub">Waiting for the host to return to the lobby…</p>`}</div>`;
}
function renderS1(){
  if(!roomData||!user)return;
  startTimer();
  const g=roomData.game;
  if(!g){paint(`${shellBack("Leave room")}<div class="game-stage"><h2>Getting Season 1 ready…</h2></div>`);return}
  if(gs.key!==g.key)gs={key:g.key};
  if(g.phase==="intro")paint(stage(g,introHtml(g)));
  else if(g.phase==="result")paint(stage(g,resultHtml(g)));
  else if(g.phase==="final")paint(`${shellBack("Leave room")}<div class="game-stage wide"><div class="eyebrow">SEASON 1</div><h2>🎉 Final results</h2>${finalHtml()}</div>`);
  else{
    const def=GAMES[g.gi];let deadline=g.endsAt||0;
    if(g.gi===3)deadline=horrorState(g).turnStart+TURN_MS;
    const out=def.render(g);
    paint(stage(g,out.html,deadline),out.bind,deadline);
  }
}

$("#brandHome").onclick=e=>{e.preventDefault();home()};$("#soundBtn").onclick=()=>{sound=!sound;$("#soundBtn").textContent=sound?"♫":"♪";toast(sound?"Sound indicator on":"Sound indicator off")};
await connectFirebase();
home();