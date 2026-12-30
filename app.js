import { firebaseConfig } from "./firebase-config.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import {
  getDatabase,
  ref,
  set,
  get,
  update,
  onValue,
  runTransaction,
  onDisconnect,
  remove,
  push,
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-database.js";

import { NAMES, guessGames, loadBsides, loadSongs, playClip, findVoices, lyricStatus } from "./games.js";
import { candyGame } from "./candy.js";
import { fakeGame } from "./fake.js";
import { newGames } from "./newgames.js";
import { podium, placeOf } from "./podium.js";
import { icon } from "./icons.js";
import { answerEffect } from "./fx.js";
import { initExtras, startTiebreak, diceGame } from "./extras.js";
import { beep } from "./sfx.js";
import { lv, useRoomLevel, typeBox, bindType, same, fresh } from "./level.js";
import { updateChat, hideChat } from "./chat.js";
import "./bgm.js";
const $ = (s) => document.querySelector(s),
  app = $("#app");
const members = Array.from({ length: 24 }, (_, i) => ({ id: i + 1, name: `S${i + 1}`, img: `assets/s${i + 1}.jpg` }));
const GAME_NAMES = [
  "Bridge Crossing",
  "Chest Finding",
  "Shovel Flag",
  "Horror",
  "Logic Math",
  "tripleS Quiz",
  "Zoomed In",
  "Member-dle",
  "One-Second Song",
  "Whose Voice?",
  "S Number Rush",
  "Dimension Sort",
  "Unit Impostor",
  "Haus Elder",
  "Grand Gravity",
  "Objekt Match",
  "Girl Group Quiz",
  "Nonsense Quiz",
  "Badge Vault",
  "Guess the Lyrics",
  "What Comes Next",
  "Candy Tracing",
  "Dice Bet",
  "Assemble!",
  "Fake WAV",
  "Objekt Pull",
  "Haus Rooms",
  "COMO Auction",
];
const badgeCatalog = [
  { id: "welcome", name: "Welcome Badge" },
  ...GAME_NAMES.map((g, i) => ({ id: `s1g${i + 1}`, name: `${g} Badge` })),
];
badgeCatalog.push({ id: "s1g3mvp", name: "Shovel Flag MVP Badge" }, { id: "bonus", name: "Surprise Badge" });
let profile = JSON.parse(localStorage.getItem("s24_profile") || "null"),
  selected = 1,
  db = null,
  auth = null,
  user = null,
  roomId = null,
  roomData = null,
  roomUnsub = null,
  isHost = false,
  practiceId = null;
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
function toast(s) {
  const t = $("#toast");
  t.textContent = s;
  t.classList.add("show");
  setTimeout(() => t.classList.remove("show"), 2400);
}
function save() {
  localStorage.setItem("s24_profile", JSON.stringify(profile));
}
/* Give a badge. count>1 = several badges at once (e.g. 3 for 1st place).
   The Badges page keeps ONE collectible per badge type, but the room leaderboard counts every badge earned in the room. */
async function badge(id, count = 1, tag = "") {
  const name = badgeCatalog.find((b) => b.id === id)?.name || id;
  if (!profile.badges.includes(id)) {
    profile.badges.push(id);
    save();
  }
  toast(count > 1 ? `${count} badges earned: ${name}` : `Badge earned: ${name}`);
  if (db && roomId && practiceId === null && user) {
    const add = Array.from({ length: count }, (_, k) => (count === 1 && !tag ? id : `${id}:${tag}${k + 1}`));
    const badgeRef = ref(db, `rooms/${roomId}/players/${user.uid}/badgeIds`);
    await runTransaction(badgeRef, (current) => {
      const ids = Array.isArray(current) ? current : Object.values(current || {});
      return [...ids, ...add.filter((x) => !ids.includes(x))];
    });
    const snap = await get(badgeRef);
    await update(ref(db, `rooms/${roomId}/players/${user.uid}`), { badges: Object.values(snap.val() || []).length });
  }
}
function memberImg(id) {
  return members.find((m) => m.id === id)?.img || members[0].img;
}
function setConnection(online) {
  $("#connection").classList.toggle("online", online);
  $("#connection").innerHTML = `<i></i> ${online ? "Online" : "Offline"}`;
}
function firebaseReady() {
  return (
    firebaseConfig.apiKey &&
    firebaseConfig.apiKey !== "YOUR_API_KEY" &&
    firebaseConfig.databaseURL &&
    firebaseConfig.projectId
  );
}
async function connectFirebase() {
  if (!firebaseReady()) {
    setConnection(false);
    return false;
  }
  try {
    const fb = initializeApp(firebaseConfig);
    auth = getAuth(fb);
    db = getDatabase(fb);
    const cred = await signInAnonymously(auth);
    user = cred.user;
    setConnection(true);
    onValue(ref(db, ".info/serverTimeOffset"), (s) => {
      serverOffset = s.val() || 0;
    });
    onValue(ref(db, ".info/connected"), (s) => {
      setConnection(!!s.val());
      if (s.val()) restoreMe();
    });
    return true;
  } catch (e) {
    console.error(e);
    setConnection(false);
    toast("Could not connect. Check your internet and try again.");
    return false;
  }
}
function shellBack(label = "Back") {
  return `<button class="btn ghost back" id="backBtn">← ${label}</button>`;
}
function bindBack(fn = home) {
  $("#backBtn")?.addEventListener("click", fn);
}
let setupUnsub = null;
function stopSetupWatch() {
  if (setupUnsub) {
    setupUnsub();
    setupUnsub = null;
  }
}
function ensureProfile() {
  if (!profile) {
    profile = { name: "", member: null, badges: [] };
    save();
  }
}
/* Pick a member + nickname right before creating / joining a room (or solo play).
   In a room, members that other players already chose are grayed out (live). */
function setupScreen(mode, code) {
  stopSetupWatch();
  ensureProfile();
  selected = profile.member || null;
  const goText = mode === "create" ? "Create room" : mode === "join" ? "Join room" : "Choose a game";
  app.innerHTML = `${shellBack()}<div class="page-head"><h1>Pick your member</h1><p class="sub">${mode === "join" ? `Joining room ${esc(code)}. Members other players took are grayed out.` : "This is how others will see you."}</p></div><section><div class="member-grid">${members.map((m) => `<button class="member" data-member="${m.id}"><img src="${m.img}" alt="${m.name}"><span>${m.name}</span><em class="taken-tag">taken</em></button>`).join("")}</div><div class="field-row"><div class="field"><label for="playerName">Your nickname</label><input id="playerName" maxlength="18" placeholder="Enter your nickname" value="${esc(profile.name || "")}"></div><button class="btn primary" id="enterBtn">${goText}</button></div></section>`;
  bindBack(() => {
    stopSetupWatch();
    home();
  });
  let taken = new Set();
  const paintMembers = () => {
    if (selected && taken.has(selected)) {
      selected = null;
      toast("That member was just taken. Please pick another one.");
    }
    app.querySelectorAll("[data-member]").forEach((b) => {
      const id = +b.dataset.member,
        t = taken.has(id);
      b.disabled = t;
      b.classList.toggle("taken", t);
      b.classList.toggle("selected", selected === id);
    });
  };
  app.querySelectorAll("[data-member]").forEach(
    (b) =>
      (b.onclick = () => {
        if (b.disabled) return;
        selected = +b.dataset.member;
        paintMembers();
      }),
  );
  if (mode === "join" && db) {
    setupUnsub = onValue(ref(db, `rooms/${code}/players`), (s) => {
      taken = new Set(Object.values(s.val() || {}).map((p) => p.member));
      paintMembers();
    });
  }
  paintMembers();
  $("#enterBtn").onclick = async () => {
    const name = $("#playerName").value.trim();
    if (!selected) return toast("Please choose a member.");
    if (!name) return toast("Please enter a nickname.");
    profile.name = name;
    profile.member = selected;
    save();
    const btn = $("#enterBtn");
    btn.disabled = true;
    stopSetupWatch();
    try {
      if (mode === "create") await doCreateRoom();
      else if (mode === "join") await doJoinRoom(code);
      else howToPlay();
    } catch (e) {
      console.error(e);
      toast("Something went wrong: " + (e.code || e.message));
      setupScreen(mode, code);
    }
  };
}
async function practice(id) {
  if (!db || !user) return toast("You're offline. Check your connection and try again.");
  ensureProfile();
  const code = "P" + Math.random().toString(36).slice(2, 7).toUpperCase(),
    me = {
      uid: user.uid,
      name: profile.name || "Player",
      member: profile.member || 1,
      ready: true,
      joinedAt: now(),
      badges: 0,
    };
  try {
    await set(ref(db, `rooms/${code}`), {
      code,
      host: user.uid,
      status: "playing",
      season: 1,
      lineup: [id],
      players: { [user.uid]: me },
      game: makeIntro(0, [id]),
      createdAt: Date.now(),
    });
    roomId = code;
    isHost = true;
    practiceId = id;
    onDisconnect(ref(db, `rooms/${code}/players/${user.uid}`)).remove();
    listenRoom();
  } catch (e) {
    console.error(e);
    toast("Could not start the game.");
  }
}
const KINDS = { members: "Members", music: "Music", brain: "Brain", nerve: "Nerve", party: "Party" };
function howToPlay() {
  app.dataset.screen = "rules";
  const need = {
    3: "2 or more players",
    9: "needs voice clips",
    14: "3 or more players",
    19: "needs lyrics.js",
    20: "needs lyrics.js",
    24: "3 or more players",
    27: "2 or more players",
  };
  /* 2 = Shovel Flag, which is switched off */
  const card = ([g, i]) =>
    `<article class="game-card kind-${g.kind}"><div class="game-head"><span class="game-icon">${g.icon}</span><div class="game-title"><strong>${g.name}</strong><small>${g.mode}${need[i] ? ", " + need[i] : ""}</small></div></div><details><summary>Rules</summary><ul>${g.how.map((t) => `<li>${t}</li>`).join("")}</ul></details>${[3, 9, 14, 22, 24, 27].includes(i) ? `<span class="game-lock">Room only</span>` : `<button class="btn soft small" data-try="${i}">Practise</button>`}<span class="strip-tag" aria-hidden="true">${KINDS[g.kind]}</span></article>`;
  const sections = Object.entries(KINDS)
    .map(([kind, title]) => {
      const list = GAMES.map((g, i) => [g, i]).filter(([g, i]) => g.kind === kind && i !== 2);
      return `<h2 class="kind-title kind-${kind}">${title}</h2><div class="game-grid">${list.map(card).join("")}</div>`;
    })
    .join("");
  app.innerHTML = `${shellBack()}<div class="page-head"><h1>Games</h1><p class="sub">Practise any game on your own. In a room, the host picks 8, 12 or 16 at random and the most badges wins.</p></div>${sections}<section class="sound-check"><h2 class="section-title">Sound and lyrics check</h2><div id="soundCheck" class="sub">Checking…</div></section>`;
  bindBack();
  app.querySelectorAll("[data-try]").forEach((b) => (b.onclick = () => practice(+b.dataset.try)));
  Promise.all([loadSongs(), findVoices(), lyricStatus()]).then(async ([songs, voices, ly]) => {
    const bsides = await loadBsides();
    const box = $("#soundCheck");
    if (!box) return;
    box.innerHTML = `<p>tripleS Quiz: ${songs.length} title tracks ready. One-Second Song: ${bsides.length} b-sides ready (4 needed). Whose Voice?: ${voices.length} voice clips found (5 needed).</p><p>lyrics.js: ${ly.songs} songs. Guess the Lyrics ${ly.guess ? "ready" : "needs 4 songs"}; What Comes Next ${ly.next ? "ready" : "needs more lines"}.</p>${songs.map((x) => `<button class="btn ghost small" data-url="${x.url}">▶ ${esc(x.title)} · ${x.own ? "your file" : "online preview"}</button>`).join(" ")}`;
    box.querySelectorAll("[data-url]").forEach((b) => (b.onclick = () => playClip(b.dataset.url, 3)));
  });
}
async function loadBoard() {
  const box = $("#board");
  try {
    if (!db) throw new Error("offline");
    const all = Object.values((await get(ref(db, "leaderboard"))).val() || {});
    const pages = { wins: 0, badges: 0 };
    const table = (title, key, other) => {
      const last = Math.max(0, Math.ceil(all.length / 10) - 1),
        page = pages[key],
        from = page * 10;
      return `<div><h3>${title}</h3><div class="result-list">${[...all]
        .sort((a, b) => (b[key] || 0) - (a[key] || 0) || (b[other] || 0) - (a[other] || 0))
        .slice(from, from + 10)
        .map(
          (p, i) =>
            `<div class="result-row ${from + i ? "" : "win"}"><span class="leader-rank">${from + i + 1}</span><img class="mini-av" src="${memberImg(p.member)}" alt=""><strong>${esc(p.name || "Player")}</strong><small>${p[key] || 0} ${key}</small></div>`,
        )
        .join("")}</div>${
        last
          ? `<p class="pager"><button class="btn ghost small" data-page="${key}" data-step="-1" ${page ? "" : "disabled"}>← Previous</button><span>Page ${page + 1} of ${last + 1}</span><button class="btn ghost small" data-page="${key}" data-step="1" ${page < last ? "" : "disabled"}>Next →</button></p>`
          : ""
      }</div>`;
    };
    const draw = () => {
      box.innerHTML = all.length
        ? table("Most wins", "wins", "badges") + table("Most badges", "badges", "wins")
        : "No results yet. Play a game with a friend.";
      box.querySelectorAll("[data-page]").forEach(
        (b) =>
          (b.onclick = () => {
            pages[b.dataset.page] += +b.dataset.step;
            draw();
          }),
      );
    };
    draw();
  } catch (e) {
    console.error(e);
    box.textContent = "The leaderboard could not load. Check your connection and database rules.";
  }
}
function recordResult(key, awards, extra) {
  if (!db || !user || playersList().length < 2) return;
  const mine = awards[user.uid] || 0,
    won = mine > 0 && mine === Math.max(...Object.values(awards)),
    earned = mine + extra;
  runTransaction(ref(db, `leaderboard/${user.uid}`), (c) =>
    c?.last === key
      ? c
      : {
          name: profile.name,
          member: profile.member,
          wins: (c?.wins || 0) + (won ? 1 : 0),
          badges: Math.max(0, (c?.badges || 0) + earned),
          last: key,
        },
  ).catch((e) => console.error(e));
}
/* tripleS artwork: a scrolling row of members, plus your own photos from assets/gallery/1.jpg to 6.jpg */
function memberStrip() {
  const row = members.map((m) => `<img src="${m.img}" alt="">`).join("");
  return `<div class="strip" aria-hidden="true"><div class="strip-track">${row}${row}</div></div>`;
}
function gallery() {
  const photos = [1, 2, 3, 4, 5, 6].map((n) => `<img src="assets/gallery/${n}.jpg" alt="" onerror="this.remove()">`);
  return `<div class="gallery">${photos.join("")}</div>`;
}
const triplesLogo = `<img class="triples-logo" src="assets/triples-logo.png" alt="tripleS" onerror="this.remove()">`;
function home() {
  hideChat();
  stopSetupWatch();
  ensureProfile();
  app.dataset.screen = "home";
  const card = (id, pic, title, text) =>
    `<button class="action-card" id="${id}">${icon(pic)}<span><strong>${title}</strong><small>${text}</small></span></button>`;
  app.innerHTML = `<div class="hero"><div><h1>BADGE WAV</h1><p>A tripleS party game. Play with friends, win badges and climb the leaderboard.</p><p class="tagline">WAVS NEVER DIE</p></div><div class="hero-art">${triplesLogo}<img class="hero-logo" src="assets/logo.png" alt="" onerror="this.remove()"></div></div>${memberStrip()}<div class="home-wide"><div class="menu">${card("createRoom", "plus", "Create a room", "Invite your friends")}${card("joinRoom", "join", "Join a room", "Enter a room code")}${card("rules", "book", "Games and rules", "Read the rules and practise")}</div><section class="board-home"><h2 class="section-title">Leaderboard</h2><p class="sub">All rooms. Games with 2 or more players count.</p><div id="board">Loading…</div></section></div>${gallery()}`;
  loadBoard();
  $("#createRoom").onclick = createRoom;
  $("#joinRoom").onclick = joinRoom;
  $("#rules").onclick = howToPlay;
}
function createRoom() {
  if (!db || !user) return toast("You're offline. Check your connection and try again.");
  setupScreen("create");
}
async function doCreateRoom() {
  const code = Math.random().toString(36).slice(2, 7).toUpperCase();
  roomId = code;
  isHost = true;
  practiceId = null;
  const p = {
    uid: user.uid,
    name: profile.name,
    member: profile.member,
    badges: 0,
    badgeIds: [],
    ready: false,
    team: null,
    isHost: true,
    joinedAt: Date.now(),
  };
  await set(ref(db, `rooms/${code}`), {
    code,
    host: user.uid,
    status: "lobby",
    season: 1,
    gameIndex: 0,
    players: { [user.uid]: p },
    teams: null,
    createdAt: Date.now(),
  });
  await onDisconnect(ref(db, `rooms/${code}/players/${user.uid}`)).remove();
  listenRoom();
  lobby();
  badge("welcome");
}
function joinRoom() {
  app.innerHTML = `${shellBack()}<section class="panel" style="max-width:520px;margin:30px auto"><h1>Enter room code</h1><p class="sub">Ask the room host for their five-character code.</p><div class="field"><label for="roomCode">Room code</label><input id="roomCode" maxlength="5" placeholder="ABCDE" style="text-transform:uppercase;letter-spacing:5px;font-weight:800;font-size:22px"></div><button class="btn primary" id="joinNow" style="margin-top:15px;width:100%">Join room</button></section>`;
  bindBack();
  $("#joinNow").onclick = async () => {
    const code = $("#roomCode").value.trim().toUpperCase();
    if (code.length !== 5) return toast("Enter a valid 5-character code.");
    if (!db || !user) return toast("You're offline. Check your connection and try again.");
    const snap = await get(ref(db, `rooms/${code}`));
    if (!snap.exists()) return toast("Room not found.");
    if (snap.val().status !== "lobby") return toast("This room has already started.");
    setupScreen("join", code);
  };
}
async function doJoinRoom(code) {
  const snap = await get(ref(db, `rooms/${code}`));
  if (!snap.exists()) {
    toast("Room not found.");
    return home();
  }
  const data = snap.val();
  if (data.status !== "lobby") {
    toast("This room has already started.");
    return home();
  }
  if (Object.values(data.players || {}).some((p) => p.member === profile.member)) {
    toast("That member was just taken. Please pick another one.");
    return setupScreen("join", code);
  }
  roomId = code;
  roomData = data;
  isHost = data.host === user.uid;
  practiceId = null;
  const joinedAt = Date.now(),
    mine = ref(db, `rooms/${code}/players/${user.uid}`);
  await set(mine, {
    uid: user.uid,
    name: profile.name,
    member: profile.member,
    badges: 0,
    badgeIds: [],
    ready: false,
    team: null,
    isHost,
    joinedAt,
  });
  await onDisconnect(mine).remove();
  /* two people may pick the same member at the same moment: the one who joined first keeps it */
  await new Promise((r) => setTimeout(r, 700));
  const after = await get(ref(db, `rooms/${code}/players`));
  const clash = Object.values(after.val() || {}).some(
    (p) =>
      p.uid !== user.uid &&
      p.member === profile.member &&
      ((p.joinedAt || 0) < joinedAt || ((p.joinedAt || 0) === joinedAt && p.uid < user.uid)),
  );
  if (clash) {
    await remove(mine);
    roomId = null;
    roomData = null;
    toast("Someone just picked that member. Please choose another one.");
    return setupScreen("join", code);
  }
  listenRoom();
  lobby();
  badge("welcome");
}
let myRecord = null;
const mix = (a, b) => {
  if (!b) return a;
  if (!a || typeof b !== "object" || (a.key && b.key && a.key !== b.key)) return b;
  const o = { ...a };
  for (const k in b) o[k] = mix(a[k], b[k]);
  return o;
};
/* put me back if Firebase removed me during a short disconnect */
function restoreMe(partial) {
  if (!db || !user || !roomId || !myRecord) return;
  const r = ref(db, `rooms/${roomId}/players/${user.uid}`);
  if (partial?.play) myRecord = { ...myRecord, play: mix(myRecord.play, partial.play) };
  onDisconnect(r).remove();
  update(r, myRecord).catch((e) => console.error(e));
}
let scared = "";
function jumpscare(g) {
  if (
    !g ||
    g.phase !== "play" ||
    scared === g.key ||
    !Object.values(g.log || {}).some((e) => e.ghost && e.uid === user.uid)
  )
    return;
  scared = g.key;
  const d = document.createElement("div");
  d.className = "scare";
  d.textContent = "👹";
  document.body.append(d);
  setTimeout(() => d.remove(), 1400);
  beep(900, 0.8, "sawtooth", 0, 120);
}
function sendChat(text) {
  if (!db || !user || !roomId) return;
  push(ref(db, `rooms/${roomId}/chat`), {
    uid: user.uid,
    name: profile.name,
    text: text.slice(0, 200),
    at: Date.now() + serverOffset,
  }).catch((e) => {
    console.error(e);
    toast("Could not send the message.");
  });
}
/* my seat in the room, kept for this browser tab so a refresh can put me back */
const SEAT = "bw_seat";
function saveSeat(record) {
  try {
    sessionStorage.setItem(SEAT, JSON.stringify({ code: roomId, uid: user.uid, practice: practiceId, record, at: Date.now() }));
  } catch (e) {}
}
function readSeat() {
  try {
    return JSON.parse(sessionStorage.getItem(SEAT));
  } catch (e) {
    return null;
  }
}
function clearSeat() {
  try {
    sessionStorage.removeItem(SEAT);
  } catch (e) {}
}
/* after a refresh: go back into the room I was in. false = nothing to go back to */
async function resume() {
  const seat = readSeat();
  if (!seat || !db || !user) return false;
  try {
    const snap = seat.uid === user.uid && Date.now() - seat.at < 3 * 3600e3 ? await get(ref(db, `rooms/${seat.code}`)) : null;
    if (!snap?.exists()) {
      clearSeat();
      return false;
    }
    const room = snap.val(),
      others = Object.values(room.players || {}).filter((p) => p.uid && p.uid !== user.uid);
    /* someone took my member while I was away in the lobby: pick again */
    if (room.status === "lobby" && others.some((p) => p.member === seat.record.member)) {
      clearSeat();
      toast("Your member was taken while you were away. Pick another one.");
      setupScreen("join", seat.code);
      return true;
    }
    roomId = seat.code;
    roomData = room;
    practiceId = seat.practice ?? null;
    isHost = room.host === user.uid;
    const mine = ref(db, `rooms/${roomId}/players/${user.uid}`);
    await onDisconnect(mine).remove();
    if (!room.players?.[user.uid]?.uid) await update(mine, seat.record);
    listenRoom();
    myRecord = room.players?.[user.uid]?.uid ? room.players[user.uid] : seat.record;
    if (room.status === "lobby") lobby();
    toast("You're back in the room.");
    return true;
  } catch (e) {
    console.error(e);
    return false;
  }
}
/* a player who vanished a moment ago is probably refreshing: hold the round for them */
const GRACE_MS = 12000;
let seenPlayers = new Set(),
  goneAt = {};
function trackPlayers(players) {
  const here = new Set(Object.keys(players || {}));
  seenPlayers.forEach((u) => !here.has(u) && (goneAt[u] = now()));
  here.forEach((u) => delete goneAt[u]);
  seenPlayers = here;
}
const someoneAway = () => Object.values(goneAt).some((t) => now() - t < GRACE_MS);
function listenRoom() {
  hideChat();
  myRecord = null;
  seenPlayers = new Set();
  goneAt = {};
  if (roomUnsub) roomUnsub();
  roomUnsub = onValue(ref(db, `rooms/${roomId}`), (snap) => {
    if (!snap.exists()) {
      toast("Room closed.");
      clearSeat();
      home();
      return;
    }
    const previousHostState = isHost;
    roomData = snap.val();
    const mineNow = roomData.players?.[user.uid];
    if (mineNow?.uid) {
      myRecord = mineNow;
      saveSeat(mineNow);
    }
    for (const [id, p] of Object.entries(roomData.players || {})) if (!p.uid) delete roomData.players[id];
    trackPlayers(roomData.players);
    if (practiceId === null) updateChat(roomData.chat, user.uid, sendChat);
    jumpscare(roomData.game);
    if (!mineNow?.uid && myRecord) setTimeout(() => restoreMe(mineNow), 0);
    isHost = roomData.host === user?.uid;
    if (previousHostState !== isHost && app.dataset.screen === "lobby") {
      lobby();
      return;
    }
    const onlinePlayers = Object.values(roomData.players || {});
    if (
      roomData.host &&
      !roomData.players?.[roomData.host] &&
      onlinePlayers.length &&
      user &&
      onlinePlayers.some((p) => p.uid === user.uid)
    ) {
      runTransaction(ref(db, `rooms/${roomId}/host`), (current) => {
        if (current === roomData.host && !roomData.players?.[current]) return user.uid;
        return current;
      });
    }
    if ($("#lobbyPlayers")) renderLobbyPlayers();
    if (roomData.status === "playing") {
      renderRoomGame();
      setTimeout(s1SideEffects, 0);
    } else if (roomData.status === "lobby" && app.dataset.screen === "game") lobby();
  });
}
function lobby() {
  stopTimer();
  app.dataset.screen = "lobby";
  const counts = [8, 12, 16]
    .map(
      (n, i) =>
        `<label><input type="radio" name="gameCount" value="${n}" ${i ? "" : "checked"}><span><b>${n}</b> games</span></label>`,
    )
    .join("");
  const picker = Object.entries(KINDS)
    .map(
      ([kind, title]) =>
        `<div class="pick-kind kind-${kind}"><h4>${title}</h4>${pickable()
          .filter((i) => GAMES[i].kind === kind)
          .map(
            (i) =>
              `<label><input type="checkbox" data-game="${i}" ${roomData?.off?.["g" + i] ? "" : "checked"}><span>${GAMES[i].name}${NEEDS[i] ? ` <small>${NEEDS[i]}</small>` : ""}</span></label>`,
          )
          .join("")}</div>`,
    )
    .join("");
  app.innerHTML = `${shellBack("Leave room")}<div class="page-head with-logo"><div><h1>Room lobby</h1><p class="sub">Invite friends and tap Ready. The host starts the game.</p></div>${triplesLogo}</div>
  ${memberStrip()}
  <div class="lobby-grid">
    <section class="panel code-panel"><div><p class="sub">Room code</p><div class="room-code">${roomId}</div></div><button class="btn ghost" id="copyCode">Copy code</button></section>
    <section class="panel start-panel"><h2 class="section-title">Start</h2>
      <div id="hostControls" class="${isHost ? "" : "hidden"}"><fieldset class="segmented"><legend class="sub">How many games?</legend>${counts}</fieldset><fieldset class="segmented"><legend class="sub">Difficulty</legend>${["easy", "normal", "hard"].map((l) => `<label><input type="radio" name="level" value="${l}" ${l === (roomData?.level || "normal") ? "checked" : ""}><span><b>${l[0].toUpperCase() + l.slice(1)}</b></span></label>`).join("")}</fieldset><details class="picker"><summary>Choose games <span id="pickedCount" class="count-pill"></span></summary><p class="sub">Dice Bet is always last.</p><p class="picker-all"><button type="button" class="btn ghost small" data-all="on">All on</button> <button type="button" class="btn ghost small" data-all="off">All off</button></p>${picker}</details><button class="btn primary wide" id="startSeason" disabled>Start game</button></div>
  
      <p id="hostHint" class="sub">${isHost ? "Start when everyone is ready." : "Waiting for the host to start."}</p></section>
    <section class="panel players-panel"><div class="lobby-heading"><h2 class="section-title">Players <span id="playerCount" class="count-pill">1</span></h2><span id="readySummary" class="sub compact">Waiting for players</span></div>
      <div id="lobbyPlayers" class="lobby-player-list">Waiting for players…</div><button class="btn soft wide" id="readyToggle">Ready up</button></section>
    <section class="panel board-panel"><div class="lobby-heading"><h2 class="section-title">Room leaderboard</h2><span class="sub compact">Badges collected</span></div><div id="roomLeaderboard" class="leaderboard"></div></section>
  </div>${gallery()}`;
  bindBack(leaveRoom);
  $("#copyCode").onclick = () =>
    navigator.clipboard
      .writeText(roomId)
      .then(() => toast("Room code copied."))
      .catch(() => toast(`Room code: ${roomId}`));
  $("#readyToggle").onclick = toggleReady;
  if (isHost) {
    $("#startSeason").onclick = beginSeason;
    bindPicker();
  }
  renderLobbyPlayers();
}
/* every game except Shovel Flag (switched off) and Dice Bet (always last) */
const pickable = () => GAMES.map((_, i) => i).filter((i) => i !== 2 && i !== 22);
const NEEDS = {
  3: "2+ players",
  9: "voice clips",
  14: "3+ players",
  19: "lyrics.js",
  20: "lyrics.js",
  24: "3+ players",
  27: "2+ players",
};
function bindPicker() {
  const boxes = [...app.querySelectorAll("[data-game]")],
    count = () => ($("#pickedCount").textContent = `${boxes.filter((b) => b.checked).length}/${boxes.length}`),
    save = (list) => {
      count();
      update(
        ref(db, `rooms/${roomId}`),
        Object.fromEntries(list.map((b) => [`off/g${b.dataset.game}`, b.checked ? null : true])),
      ).catch((e) => console.error(e));
    };
  boxes.forEach((b) => (b.onchange = () => save([b])));
  app.querySelectorAll("[data-all]").forEach(
    (a) =>
      (a.onclick = () => {
        boxes.forEach((b) => (b.checked = a.dataset.all === "on"));
        save(boxes);
      }),
  );
  count();
}
function renderLobbyPlayers() {
  if (!roomData) return;
  const players = Object.values(roomData.players || {});
  const box = $("#lobbyPlayers");
  if (!box) return;
  const readyCount = players.filter((p) => p.ready).length;
  box.innerHTML = players
    .map(
      (p) =>
        `<div class="lobby-player"><img src="${memberImg(p.member)}" alt="S${p.member}"><div class="lobby-player-info"><strong>${esc(p.name)}</strong><small>S${p.member} · ${p.ready ? "Ready" : "Not ready"}${p.uid === roomData.host ? " · Host" : ""}</small></div><span class="ready-dot ${p.ready ? "is-ready" : ""}">${p.ready ? "✓" : "…"}</span></div>`,
    )
    .join("");
  $("#playerCount").textContent = players.length;
  $("#readySummary").textContent = `${readyCount}/${players.length} ready`;
  const me = roomData.players?.[user?.uid];
  const readyBtn = $("#readyToggle");
  if (readyBtn) {
    readyBtn.textContent = me?.ready ? "Set Not Ready" : "Ready up";
    readyBtn.className = me?.ready ? "btn ghost wide" : "btn soft wide";
  }
  const leaderboard = $("#roomLeaderboard");
  if (leaderboard) {
    const ranked = [...players].sort(
      (a, b) =>
        (b.badges || b.badgeIds?.length || 0) - (a.badges || a.badgeIds?.length || 0) ||
        String(a.name).localeCompare(String(b.name)),
    );
    leaderboard.innerHTML = ranked
      .map(
        (p, i) =>
          `<div class="leader-row"><span class="leader-rank">${i + 1}</span><img src="${memberImg(p.member)}"><strong>${esc(p.name)} <small>S${p.member}</small></strong><b>${p.badges ?? p.badgeIds?.length ?? 0} 🏅</b></div>`,
      )
      .join("");
  }
  const allReady = players.length >= 1 && players.every((p) => p.ready);
  const start = $("#startSeason");
  if (start) {
    start.disabled = !(isHost && allReady);
    start.textContent = start.disabled ? "Waiting for ready players…" : "Start game";
  }
  const hint = $("#hostHint");
  if (hint && isHost)
    hint.textContent = allReady
      ? "Everyone is ready."
      : `Waiting for all players to ready up (${readyCount}/${players.length}).`;
}
async function toggleReady() {
  if (!roomId || !user) return;
  const current = !!roomData?.players?.[user.uid]?.ready;
  await update(ref(db, `rooms/${roomId}/players/${user.uid}`), { ready: !current });
}
async function beginSeason() {
  if (!isHost) return toast("Only the host can start the season.");
  const players = Object.values(roomData?.players || {});
  const allReady = players.length >= 1 && players.every((p) => p.ready);

  if (!allReady) return toast("Everyone must be ready before starting.");
  const count = +$("[name=gameCount]:checked")?.value || 8,
    level = $("[name=level]:checked")?.value || "normal";
  const [songs, voices, ly] = await Promise.all([loadBsides(), findVoices(), lyricStatus()]);
  const pool = [0, 1, 4, 5, 6, 7, 10, 11, 12, 13, 15, 16, 17, 18, 21, 23, 25, 26];
  if (ly.guess) pool.push(19);
  if (ly.next) pool.push(20);
  if (players.length > 2) pool.push(14, 24);
  if (players.length > 1) pool.push(3, 27);
  if (songs.length >= 4) pool.push(8);
  if (voices.length >= 5) pool.push(9);
  const on = pool.filter((i) => !roomData.off?.["g" + i]);
  if (!on.length) return toast("No chosen game can be played right now. Turn on more games.");
  if (on.length < count - 1) toast(`Only ${on.length} chosen game${on.length > 1 ? "s" : ""} can be played, so this season is shorter.`);
  /* 22 = Dice Bet, always last */
  const lineup = [...shuffle(on).slice(0, count - 1), 22];
  await update(ref(db, `rooms/${roomId}`), {
    status: "playing",
    season: 1,
    gameIndex: 0,
    run: (roomData.run || 0) + 1,
    history: null,
    lineup,
    level,
    game: makeIntro(0, lineup),
  });
  renderRoomGame();
}
function renderRoomGame() {
  if (roomData) renderS1();
}
/* =====================================================================
   THE SEASON MULTIPLAYER GAMES  (Version 0.4)
   How syncing works (simple version):
   - Every player writes ONLY to their own spot:  rooms/CODE/players/MYUID/play
   - The HOST reads everyone's moves, checks the rules, and writes the shared
     state:  rooms/CODE/game  (phase, secret setup, results)  and  rooms/CODE/history
   - Every device just draws what is in the database, so everyone sees the same thing.
   - Badges are given automatically when the result appears.
   ===================================================================== */
let serverOffset = 0,
  gameTimer = null,
  gs = { key: null },
  awardedKey = null,
  creatingIntro = false;
const now = () => Date.now() + serverOffset;
useRoomLevel(() => roomData?.level);
const TURN_MS = 20000,
  DRAFT_MS = 20000,
  TOP3 = [3, 2, 1];
const arr = (x) =>
  Array.isArray(x)
    ? x.filter((v) => v != null)
    : Object.keys(x || {})
        .sort((a, b) => a - b)
        .map((k) => x[k]);
const ent = (x) =>
  Array.isArray(x) ? x.map((v, i) => [String(i), v]).filter((e) => e[1] != null) : Object.entries(x || {});
const R = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const shuffle = (a) => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
};
const ordinal = (n) => ["1st", "2nd", "3rd"][n - 1] || n + "th";
const roomRef = () => ref(db, `rooms/${roomId}`);
const playersList = () => Object.values(roomData?.players || {});
const pOf = (uid) => roomData?.players?.[uid];
const nameOf = (uid) => pOf(uid)?.name || "Player";
const av = (uid, cls = "") => {
  const p = pOf(uid);
  return p ? `<img class="mini-av ${cls}" src="${memberImg(p.member)}" title="${esc(p.name)}" alt="">` : "";
};
const lineAv = (l) => `<img class="mini-av" src="${memberImg(l.member)}" alt="">`;
const mkLine = (p, text) => ({ uid: p.uid, name: p.name, member: p.member, text });
function playOf(uid) {
  const p = roomData?.players?.[uid],
    g = roomData?.game;
  return p && g && p.play && p.play.key === g.key ? p.play : null;
}
function hostWrite(obj) {
  return update(roomRef(), obj).catch((e) => {
    console.error(e);
    toast("Could not save: " + (e.code || e.message));
  });
}
function myWrite(patch) {
  const g = roomData?.game;
  if (!g || !user) return Promise.resolve();
  return update(ref(db, `rooms/${roomId}/players/${user.uid}/play`), { key: g.key, ...patch }).catch((e) => {
    console.error(e);
    toast("Could not send your move: " + (e.code || e.message));
  });
}
function startTimer() {
  if (!gameTimer) gameTimer = setInterval(tick, 500);
}
function stopTimer() {
  if (gameTimer) {
    clearInterval(gameTimer);
    gameTimer = null;
  }
}
function tickTimer() {
  const t = $("#timer");
  if (!t) return;
  const d = +t.dataset.deadline;
  if (!d) {
    t.textContent = "—";
    return;
  }
  const s = Math.max(0, Math.ceil((d - now()) / 1000));
  t.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  t.classList.toggle("low", s <= 10);
}
function tick() {
  if (!roomData || roomData.status !== "playing" || app.dataset.screen !== "game") {
    return;
  }
  tickTimer();
  const g = roomData.game;
  if (g?.phase === "play") GAMES[g.id].tick?.(g);
  hostTick();
}
async function leaveRoom() {
  const backToGames = practiceId !== null;
  practiceId = null;
  stopTimer();
  clearSeat();
  myRecord = null;
  if (roomUnsub) {
    roomUnsub();
    roomUnsub = null;
  }
  try {
    if (db && roomId && user) await remove(ref(db, `rooms/${roomId}/players/${user.uid}`));
  } catch (e) {
    console.error(e);
  }
  roomId = null;
  roomData = null;
  isHost = false;
  gs = { key: null };
  app.dataset.screen = "home";
  backToGames ? howToPlay() : home();
}
function rerenderLater(ms) {
  setTimeout(() => {
    if (app.dataset.screen === "game" && roomData?.status === "playing") renderRoomGame();
  }, ms);
}
/* pair players into duos; an odd player out sits the round out (and secretly gets a bonus badge) */
function makeDuos(ps) {
  return { duos: shuffle(ps.map((p) => [p.uid])), sit: "" };
}
const duoOf = (g, uid) =>
  arr(g.cfg.duos)
    .map(arr)
    .find((d) => d.includes(uid));
const spectating = (g) => !!g.cfg.sit && g.cfg.sit === user.uid;
const watchBanner = `👀 You are sitting this round out. Enjoy the show!`;

/* ---------- round setup (host) ---------- */
function makeIntro(gi, lineup = roomData.lineup) {
  return { id: lineup[gi], key: `g${gi}_${Date.now()}`, si: 0, gi, phase: "intro" };
}
async function beginGame() {
  const g = roomData?.game;
  if (!isHost || !g || g.phase !== "intro") return;
  let s;
  try {
    s = await GAMES[g.id].setup(playersList());
  } catch (e) {
    console.error(e);
    /* clear the countdown so Begin works again, and let the host skip */
    await hostWrite({ "game/count": null, "game/failed": true });
    return toast(e.message);
  }
  /* the host may have skipped or left while the game was loading */
  if (roomData?.game?.key !== g.key) return;
  const patch = {
    phase: "play",
    startedAt: now(),
    cfg: s.cfg,
    secret: s.secret,
    sub: s.sub || null,
    endsAt: s.secs ? now() + Math.round(s.secs * lv(1.5, 1, 0.65)) * 1000 : null,
    log: null,
    draft: null,
    result: null,
  };
  const upd = {};
  Object.entries(patch).forEach(([k, v]) => (upd["game/" + k] = v));
  await hostWrite(upd);
}
/* turn a finished round into a result object */
function finish(headline, awards, lines, extra = {}) {
  const clean = {};
  Object.entries(awards).forEach(([u, n]) => {
    if (n > 0) clean[u] = n;
  });
  return { headline, awards: clean, winners: Object.keys(clean), lines, ...extra };
}
function resolveNow() {
  const g = roomData?.game;
  if (!isHost || !g || g.phase !== "play") return;
  const ps = playersList(),
    res = GAMES[g.id].resolve(g, ps);
  const pts = {};
  Object.entries(res.awards || {}).forEach(([u, n]) => (pts[u] = (pts[u] || 0) + n));
  if (res.mvp) pts[res.mvp] = (pts[res.mvp] || 0) + 1;
  if (res.bonus) pts[res.bonus] = (pts[res.bonus] || 0) + 1;
  Object.entries(res.pts || {}).forEach(([u, n]) => (pts[u] = (pts[u] || 0) + n));
  const winners = res.winners || [];
  hostWrite({
    "game/phase": "result",
    "game/result": res,
    [`history/${g.gi}`]: {
      title: GAMES[g.id].name,
      headline: res.headline,
      winners,
      winnerNames: winners.length ? winners.map(nameOf).join(", ") : "No winner",
      pts,
      noWin: res.noWin || null,
    },
  });
}
async function nextGame() {
  const g = roomData?.game;
  if (!isHost || !g || g.phase !== "result") return;
  if (g.gi < roomData.lineup.length - 1) await hostWrite({ gameIndex: g.gi + 1, game: makeIntro(g.gi + 1) });
  else if (!g.tb && !startTiebreak()) await hostWrite({ "game/phase": "champion" });
}
const setPhase = (ph) => {
  if (isHost) hostWrite({ "game/phase": ph });
};
initExtras({
  get: () => ({ room: roomData, isHost, uid: user?.uid }),
  hostWrite,
  now,
  someoneAway: () => someoneAway(),
  writeMe: (o) => update(ref(db, `rooms/${roomId}/players/${user.uid}`), o),
});
/* host: show 3-2-1 on every screen, then start the round */
let starting = false;
async function countThenBegin() {
  const g = roomData?.game;
  /* an old countdown means the previous host left halfway: allow a new one */
  if (!isHost || !g || g.phase !== "intro" || starting || (g.count && now() - g.count < 4000)) return;
  starting = true;
  await hostWrite({ "game/count": now() });
  setTimeout(() => beginGame().finally(() => (starting = false)), 1500);
}
async function skipGame() {
  const g = roomData?.game;
  if (!isHost || !g || g.phase !== "intro" || starting) return;
  if (g.gi < roomData.lineup.length - 1) await hostWrite({ gameIndex: g.gi + 1, game: makeIntro(g.gi + 1) });
  else if (!startTiebreak()) await hostWrite({ "game/phase": "champion" });
}
async function backToLobby() {
  if (!isHost) return;
  const upd = { status: "lobby", season: 1, gameIndex: 0, game: null };
  playersList().forEach((p) => (upd[`players/${p.uid}/ready`] = false));
  await hostWrite(upd);
}
/* runs after each database change on every device */
function s1SideEffects() {
  if (!roomData || roomData.status !== "playing" || !user) return;
  const g = roomData.game;
  if (!g) {
    if (isHost && !creatingIntro) {
      creatingIntro = true;
      hostWrite({ game: makeIntro(roomData.gameIndex || 0) }).finally(() => (creatingIntro = false));
    }
    return;
  }
  if (gs.key !== g.key) gs = { key: g.key };
  if (g.phase === "play" && gs.inited !== g.key) {
    gs.inited = g.key;
    /* after a refresh my moves for this round are already there: keep them */
    if (!playOf(user.uid))
      set(ref(db, `rooms/${roomId}/players/${user.uid}/play`), { key: g.key, joined: 1, ...GAMES[g.id].init(g) }).catch(
        (e) => {
          console.error(e);
          toast("Could not join the round: " + (e.code || e.message));
        },
      );
  }
  if (g.phase === "result" && awardedKey !== g.key) {
    awardedKey = g.key;
    const r = g.result || {},
      n = (r.awards || {})[user.uid] || 0,
      tag = `r${roomData.run || 1}g${g.gi}:`;
    recordResult(`${roomId}_${g.key}`, r.awards || {}, (r.mvp === user.uid ? 1 : 0) + (r.bonus === user.uid ? 1 : 0) + ((r.pts || {})[user.uid] || 0));
    (async () => {
      if (n > 0) await badge(`s1g${g.id + 1}`, n, tag);
      if (r.mvp === user.uid) await badge("s1g3mvp", 1, tag);
      if (r.bonus === user.uid) await badge("bonus", 1, tag);
    })();
  }
  hostTick();
}
function hostTick() {
  if (!isHost || !roomData || roomData.status !== "playing") return;
  const g = roomData.game;
  if (!g || g.phase !== "play") return;
  if (someoneAway() && !timeUp(g)) return;
  GAMES[g.id].host(g, playersList());
}
const timeUp = (g) => g.endsAt && now() >= g.endsAt;

/* ---------- content ---------- */
const QUIZ_POOL = [
  { q: "Which company formed tripleS?", o: ["MODHAUS", "HYBE", "SM Entertainment", "JYP Entertainment"], a: 0 },
  { q: "How many members are in tripleS?", o: ["12", "24", "9", "16"], a: 1 },
  { q: "What is the tripleS fandom called?", o: ["WAV", "ARMY", "ONCE", "MOA"], a: 0 },
  {
    q: "What is the name of tripleS's debut EP (February 2023)?",
    o: ["Assemble", "Access", "Aesthetic", "Cherry Gene"],
    a: 0,
  },
  {
    q: "What is the title track of the debut EP 'Assemble'?",
    o: ["Rising", "Girls Never Die", "Are You Alive", "Just Do It"],
    a: 0,
  },
  {
    q: "Which song was the lead single of the first full album 'Assemble24'?",
    o: ["Girls Never Die", "Rising", "Hit the Floor", "Baby Flower"],
    a: 0,
  },
  { q: "The name tripleS stands for 'Social, Sonyo (girl), and …'?", o: ["Seoul", "Star", "Sound", "Sky"], a: 0 },
  { q: "What is the name of the official app used by tripleS fans?", o: ["COSMO", "Weverse", "Bubble", "Lysn"], a: 0 },
  {
    q: "What are the collectible photo cards in the COSMO app called?",
    o: ["Objekts", "Tokens", "Stickers", "Cards"],
    a: 0,
  },
  {
    q: "Which sub-unit debuted first, with the EP 'Access'?",
    o: ["Acid Angel from Asia", "+(KR)ystal Eyes", "Visionary Vision", "Aria"],
    a: 0,
  },
  {
    q: "Which sub-unit debuted with the EP 'Aesthetic'?",
    o: ["+(KR)ystal Eyes", "Acid Angel from Asia", "NXT", "Glow"],
    a: 0,
  },
  {
    q: "Which sub-unit combines Acid Angel from Asia and +(KR)ystal Eyes?",
    o: ["Acid Eyes", "Lovelution", "Evolution", "Hatchi"],
    a: 0,
  },
  { q: "Which sub-unit released the album 'Performante'?", o: ["Visionary Vision", "Aria", "NXT", "Glow"], a: 0 },
  {
    q: "Which tripleS sub-unit is known as the ballad unit with 'Structure of Sadness'?",
    o: ["Aria", "Glow", "NXT", "Hatchi"],
    a: 0,
  },
  { q: "Which member is from Thailand?", o: ["Sullin", "Xinyu", "Kaede", "Lynn"], a: 0 },
  { q: "Which member is from China?", o: ["Xinyu", "Sullin", "Mayu", "Kotone"], a: 0 },
  { q: "Which of these members is from Japan?", o: ["Kaede", "Nien", "SeoYeon", "Joobin"], a: 0 },
  { q: "Which of these is NOT a tripleS member?", o: ["Karina", "Kaede", "Nien", "Lynn"], a: 0 },
  {
    q: "What is the title track of the second album 'Assemble25'?",
    o: ["Are You Alive", "Girls Never Die", "Rising", "Inner Dance"],
    a: 0,
  },
  { q: "MSNZ is made of Moon, Sun, Neptune and what?", o: ["Zenith", "Zero", "Zodiac", "Zone"], a: 0 },
];
function genMath() {
  const opts = (ans, step) => {
    const s = new Set([ans]);
    let guard = 0;
    while (s.size < lv(4, 4, 6) && guard++ < 80) {
      const v = ans + R(1, 3) * (Math.random() < 0.5 ? -1 : 1) * (step || 1);
      if (v > 0) s.add(v);
    }
    return shuffle([...s]);
  };
  const qs = [],
    answers = [];
  const add = (q, options, ans) => {
    qs.push({ q, opts: options.map(String) });
    answers.push(options.indexOf(ans));
  };
  let a = R(2, 12),
    d = R(2, 9);
  add(`${a}, ${a + d}, ${a + 2 * d}, ${a + 3 * d}, ?`, opts(a + 4 * d, d), a + 4 * d);
  let b = R(1, 4),
    m = R(2, 3);
  add(`${b}, ${b * m}, ${b * m ** 2}, ${b * m ** 3}, ?`, opts(b * m ** 4, m), b * m ** 4);
  let x = R(3, 15),
    k = R(2, 9);
  add(`${k}x + ${2 * k} = ${k * x + 2 * k}.  What is x?`, opts(x, 1), x);
  for (;;) {
    const A = R(3, 12),
      B = R(2, 9),
      oi = R(0, 2),
      c = oi === 0 ? A + B : oi === 1 ? A - B : A * B;
    const alts = [A + B, A - B, A * B, A % B === 0 ? A / B : NaN].filter((v, i) => i !== oi);
    if (c <= 0 || alts.includes(c)) continue;
    qs.push({ q: `${A}  ?  ${B}  =  ${c}`, opts: ["+", "−", "×", "÷"] });
    answers.push(oi);
    break;
  }
  let f1 = R(1, 5),
    f2 = R(2, 6),
    f3 = f1 + f2,
    f4 = f2 + f3,
    f5 = f3 + f4;
  add(`${f1}, ${f2}, ${f3}, ${f4}, ${f5}, ?`, opts(f4 + f5, 2), f4 + f5);
  let u = R(2, 9);
  add(`3 pens cost ${3 * u} coins. How many coins do 7 pens cost?`, opts(7 * u, u), 7 * u);
  return { questions: qs, answers };
}
function mathScore(g, play) {
  const ans = arr(g.secret.answers);
  let c = 0;
  ent(play?.ans).forEach(([i, v]) => {
    if (ans[+i] === v) c++;
  });
  return c;
}
/* question list with one right option each (Logic Math, tripleS Quiz) */
function quizRecap(g) {
  const right = arr(g.secret.answers),
    mine = playOf(user.uid)?.ans || {};
  return arr(g.cfg.questions).map((q, i) => ({
    q: q.q,
    a: arr(q.opts)[right[i]],
    ok: mine[i] == null ? null : mine[i] === right[i],
  }));
}
/* typing takes longer than tapping */
const bonusMs = () => lv(6000, 6000, 12000);
function quizHeight(g, play) {
  const ans = arr(g.secret.answers);
  let h = 0;
  ent(play?.ans)
    .sort((a, b) => a[0] - b[0])
    .forEach(([i, v]) => {
      const ms = (play.ms || {})[i] ?? 99999;
      if (ans[+i] === v) h += 1 + (ms <= bonusMs() ? 1 : 0);
      else h = Math.max(0, h - 1);
    });
  return h;
}
/* top-3 ranking helper → awards {uid:3|2|1} */
function top3(sorted, eligible) {
  const aw = {};
  let r = 0;
  sorted.forEach((p) => {
    if (r < 3 && eligible(p)) {
      aw[p.uid] = TOP3[r];
      r++;
    }
  });
  return aw;
}
/* Shovel Flag helpers */
const COLS = 5;
const teamOfMe = () => pOf(user.uid)?.team;
function teamFlag(team) {
  let best = null;
  playersList()
    .filter((p) => p.team === team)
    .forEach((p) => {
      const pl = playOf(p.uid);
      if (pl && pl.bury != null && (!best || (pl.buryTs || 0) > best.ts)) best = { idx: pl.bury, ts: pl.buryTs || 0 };
    });
  return best ? best.idx : null;
}
function teamDigs(team) {
  const m = {};
  playersList()
    .filter((p) => p.team === team)
    .forEach((p) =>
      ent(playOf(p.uid)?.digs).forEach(([i, ts]) => {
        if (m[i] == null || ts < m[i]) m[i] = ts;
      }),
    );
  return m;
}
const dist = (i, j) => Math.abs(Math.floor(i / COLS) - Math.floor(j / COLS)) + Math.abs((i % COLS) - (j % COLS));
const flagOf = (g, team) => arr(g.secret?.flags)[g.cfg.teams.indexOf(team)];
function shovelFound(g) {
  let best = null;
  g.cfg.teams.forEach((t) => {
    const target = g.cfg.teams.find((x) => x !== t),
      f = flagOf(g, target);
    if (f == null) return;
    playersList()
      .filter((p) => p.team === t)
      .forEach((p) => {
        const ts = (playOf(p.uid)?.digs || {})[f];
        if (ts != null && (!best || ts < best.ts)) best = { team: t, ts, uid: p.uid };
      });
  });
  return best;
}
function draftState(g) {
  const L = arr(g.cfg.leaders),
    ps = roomData.players || {},
    picks = ent(g.draft)
      .sort((a, b) => a[0] - b[0])
      .map((e) => e[1]),
    teamOf = {};
  teamOf[L[0]] = 0;
  teamOf[L[1]] = 1;
  picks.forEach((p) => (teamOf[p.uid] = p.team));
  const pool = Object.keys(ps).filter((u) => teamOf[u] == null),
    next = (g.cfg.first + picks.length) % 2;
  return {
    L,
    teamOf,
    pool,
    picks,
    next,
    leader: L[next],
    lastTs: picks.length ? picks[picks.length - 1].ts : g.startedAt,
  };
}
function startBury(g) {
  const ds = draftState(g),
    T = g.cfg.teams,
    teams = {};
  T.forEach((t) => (teams[t] = []));
  const upd = { "game/sub": "bury", "game/endsAt": now() + 30000 };
  Object.keys(roomData.players || {}).forEach((u) => {
    let ti = ds.teamOf[u];
    if (ti == null) ti = teams[T[0]].length <= teams[T[1]].length ? 0 : 1;
    teams[T[ti]].push(u);
    upd[`players/${u}/team`] = T[ti];
  });
  upd.teams = teams;
  hostWrite(upd);
}
function startDig() {
  const g = roomData.game,
    flags = g.cfg.teams.map((t) => {
      const f = teamFlag(t);
      return f == null ? R(0, COLS * COLS - 1) : f;
    });
  hostWrite({ "game/sub": "dig", "game/secret/flags": flags, "game/endsAt": now() + 90000 });
}
/* Horror helpers: "sides" are duos (or single players in a 1v1 duel) */
function horrorState(g) {
  const sides = arr(g.cfg.sides).map(arr),
    ps = roomData.players || {},
    log = ent(g.log)
      .sort((a, b) => a[0] - b[0])
      .map((e) => e[1]);
  const sideOf = {},
    opened = {},
    out = {},
    taken = sides.map(() => 0);
  let pos = -1;
  sides.forEach((s, i) => s.forEach((u) => (sideOf[u] = i)));
  log.forEach((e) => {
    opened[e.door] = e;
    if (e.ghost) out[e.uid] = true;
    const si = sideOf[e.uid];
    taken[si]++;
    pos = si;
  });
  const memAlive = (si) => sides[si].filter((u) => !out[u] && ps[u]);
  const aliveSides = sides.map((s, i) => i).filter((i) => memAlive(i).length);
  let active = null;
  for (let k = 1; k <= sides.length; k++) {
    const si = (pos + k) % sides.length,
      m = memAlive(si);
    if (m.length) {
      active = m[taken[si] % m.length];
      break;
    }
  }
  return {
    sides,
    sideOf,
    log,
    opened,
    out,
    active,
    aliveSides,
    memAlive,
    t: log.length,
    turnStart: log.length ? log[log.length - 1].ts : g.startedAt,
    over: aliveSides.length <= 1,
  };
}
const ghostsAround = (g, i) => {
  const cols = g.cfg.cols,
    gh = arr(g.secret.ghosts);
  let n = 0;
  for (let dr = -1; dr <= 1; dr++)
    for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const r = Math.floor(i / cols) + dr,
        c = (i % cols) + dc;
      if (r < 0 || c < 0 || c >= cols) continue;
      const j = r * cols + c;
      if (j < g.cfg.doors && gh.includes(j)) n++;
    }
  return n;
};
function chestBoard() {
  const m = {};
  playersList().forEach((p) =>
    ent(playOf(p.uid)?.opens).forEach(([i, ts]) => {
      if (!m[i] || ts < m[i].ts) m[i] = { uid: p.uid, ts };
    }),
  );
  return m;
}

const GAMES = [
  /* ===== 1. BRIDGE CROSSING — everyone at once, top 3 win 3/2/1 badges ===== */
  {
    icon: "🌉",
    mode: "Everyone plays at once",
    how: [
      "Race across a glass bridge (4 rows on Easy, 6 on Normal, 8 on Hard). On each row, pick the left or right panel.",
      "One panel per row is safe. The other cracks and sends you back to the start.",
      "Every cracked panel is shown to EVERYONE, so watch your friends fall and learn the safe path!",
      "The first 3 players to cross win badges: 1st place = 3 badges, 2nd = 2 badges, 3rd = 1 badge.",
      "Don't wait around: you have 12 seconds per row on Easy, 8 on Normal and 6 on Hard, or you jump at random.",
    ],
    init: () => ({ row: 0 }),
    tick: bridgeClock,
    setup: () => ({ secs: 150, cfg: { rows: lv(4, 6, 8) }, secret: { safe: Array.from({ length: lv(4, 6, 8) }, () => R(0, 1)) } }),
    render(g) {
      const rows = g.cfg.rows,
        me = playOf(user.uid) || {},
        row = me.row || 0,
        done = !!me.done,
        locked = now() < (gs.lockUntil || 0),
        broken = {};
      playersList().forEach((p) =>
        ent(playOf(p.uid)?.falls).forEach(([r, c]) => {
          broken[r] = c;
        }),
      );
      const fin = playersList()
        .filter((p) => playOf(p.uid)?.done)
        .sort((a, b) => playOf(a.uid).done - playOf(b.uid).done);
      const rank = fin.findIndex((p) => p.uid === user.uid) + 1;
      let h = `<div class="game-box"><p class="sub">${done ? `🎉 You crossed the bridge in ${ordinal(rank)} place!${rank <= 3 ? " Waiting for the others…" : ""}` : gs.msg || "Pick a panel on your current row (the glowing one)."}</p>${done ? "" : `<p class="row-clock" id="rowClock"></p>`}<div class="bridge">`;
      h += `<div class="bridge-row finish"><div class="bridge-label">Finish</div><div class="bridge-end">${fin.map((p, i) => `<span class="fin-chip">${ordinal(i + 1)} ${av(p.uid)}</span>`).join("") || "🏁"}</div></div>`;
      for (let r = rows - 1; r >= 0; r--) {
        const kn = broken[r],
          cur = !done && r === row,
          passed = done || r < row,
          here = playersList().filter((p) => {
            const pl = playOf(p.uid);
            return pl && !pl.done && (pl.row || 0) === r;
          });
        const cell = (c) => {
          const cracked = kn != null && kn === c,
            safe = kn != null && kn !== c;
          return `<button class="glass ${cracked ? "cracked" : ""} ${safe ? "safe" : ""} ${cur ? "current" : ""} ${passed ? "passed" : ""}" data-step="${c}" ${!cur || locked || cracked ? "disabled" : ""}>${cracked ? "💥" : safe ? "✅" : passed ? "✓" : cur ? (c ? "Right" : "Left") : ""}</button>`;
        };
        h += `<div class="bridge-row"><div class="bridge-label">Row ${r + 1}</div>${cell(0)}${cell(1)}<div class="bridge-here">${here.map((p) => av(p.uid)).join("")}</div></div>`;
      }
      return {
        html: h + `<div class="bridge-row start"><div class="bridge-label">Start</div></div></div></div>`,
        bind() {
          app.querySelectorAll("[data-step]").forEach((b) => (b.onclick = () => bridgeStep(+b.dataset.step)));
          bridgeClock(roomData.game);
        },
      };
    },
    host(g, ps) {
      const n = ps.filter((p) => playOf(p.uid)?.done).length;
      if (n >= Math.min(3, ps.length) || timeUp(g)) resolveNow();
    },
    resolve(g, ps) {
      const fin = ps.filter((p) => playOf(p.uid)?.done).sort((a, b) => playOf(a.uid).done - playOf(b.uid).done);
      const rest = ps
        .filter((p) => !fin.includes(p))
        .sort((a, b) => (playOf(b.uid)?.row || 0) - (playOf(a.uid)?.row || 0));
      const aw = {};
      fin.slice(0, 3).forEach((p, i) => (aw[p.uid] = TOP3[i]));
      return finish(fin[0] ? `${fin[0].name} crossed the bridge first!` : "Nobody made it across in time.", aw, [
        ...fin.map((p, i) =>
          mkLine(p, i < 3 ? `${ordinal(i + 1)} · ${TOP3[i]} badge${TOP3[i] > 1 ? "s" : ""} 🌉` : "Crossed"),
        ),
        ...rest.map((p) => mkLine(p, `Reached row ${(playOf(p.uid)?.row || 0) + 1} of ${g.cfg.rows}`)),
      ]);
    },
  },
  /* ===== 2. CHEST FINDING — duos on one big shared board, find the BADGE chest ===== */
  {
    icon: "🎁",
    mode: "Everyone for themselves",
    how: [
      "Everyone searches one big board of chests. One chest hides the badge 🏅: find it first to win 3 badges.",
      "Each empty chest you open gives you a clue: Hot means the badge is touching it, Warm is two chests away, Cold is further. Hard has only Hot and Cold.",
      "Clues are private. Other players see that a chest was empty, not your clue.",
      "Trap chests 💣 freeze you for 4 seconds.",
    ],
    init: () => ({}),
    setup(ps) {
      const { duos, sit } = makeDuos(ps),
        n = duos.length * 2,
        total = Math.min(64, Math.max(lv(12, 16, 30), lv(5, 8, 12) * n)),
        idx = shuffle([...Array(total).keys()]),
        traps = Math.max(2, Math.round(total / lv(14, 8, 5)));
      return {
        secs: Math.max(60, Math.round(total * 3)),
        cfg: { n: total, cols: total <= 16 ? 4 : total <= 32 ? 6 : 8, duos, sit },
        secret: { key: idx[0], traps: idx.slice(1, 1 + traps) },
      };
    },
    render(g) {
      const sit = spectating(g),
        duo = duoOf(g, user.uid),
        mate = duo ? duo.find((u) => u !== user.uid) : null;
      const board = chestBoard(),
        frozen = now() < (gs.frozenUntil || 0),
        cd = now() < (gs.nextOpen || 0),
        key = g.secret.key,
        traps = arr(g.secret.traps);
      const mine = ent(playOf(user.uid)?.opens).length;
      let h = `<div class="game-box">${sit ? `<div class="feedback">${watchBanner}</div>` : ""}<p class="sub">${sit ? "Watch the board." : frozen ? "🧊 Frozen by a trap…" : gs.msg || "Tap a chest. Find the badge chest first!"}</p><div class="chest-grid" style="grid-template-columns:repeat(${g.cfg.cols},minmax(0,1fr))">`;
      for (let i = 0; i < g.cfg.n; i++) {
        const o = board[i];
        if (o) {
          const ic = i === key ? "🏅" : traps.includes(i) ? "💣" : "📭";
          const heat = o.uid === user.uid && i !== key && !traps.includes(i) ? chestHeat(g, i) : "";
          h += `<div class="chest open ${i === key ? "key" : traps.includes(i) ? "trap" : ""} ${heat ? "heat-" + heat.toLowerCase() : ""}">${heat ? `<b>${heat}</b>` : `<span>${ic}</span>${av(o.uid)}`}</div>`;
        } else h += `<button class="chest" data-chest="${i}" ${sit || frozen || cd ? "disabled" : ""}>🎁</button>`;
      }
      return {
        html:
          h +
          `</div><p class="sub" style="margin-top:14px">${sit ? "" : `You opened ${mine} chest${mine === 1 ? "" : "s"} · `}${Object.keys(board).length}/${g.cfg.n} opened in total</p></div>`,
        bind() {
          app.querySelectorAll("[data-chest]").forEach((b) => (b.onclick = () => chestOpen(+b.dataset.chest)));
        },
      };
    },
    host(g, ps) {
      const k = g.secret.key;
      if (ps.some((p) => playOf(p.uid) && ent(playOf(p.uid).opens).some(([i]) => +i === k)) || timeUp(g)) resolveNow();
    },
    resolve(g, ps) {
      const k = g.secret.key,
        finders = ps
          .map((p) => ({ p, ts: (playOf(p.uid)?.opens || {})[k] }))
          .filter((x) => x.ts != null)
          .sort((a, b) => a.ts - b.ts),
        w = finders[0]?.p;
      const duos = arr(g.cfg.duos).map(arr),
        wd = w ? duos.find((d) => d.includes(w.uid)) : null,
        aw = {};
      if (w) aw[w.uid] = 3;
      const lines = [];
      if (wd)
        [w.uid, ...wd.filter((u) => u !== w.uid)]
          .filter((u) => pOf(u))
          .forEach((u) =>
            lines.push(
              mkLine(pOf(u), u === w.uid ? "Found the badge chest · 3 badges" : "Partner of the finder · 1 badge"),
            ),
          );
      duos.forEach((d) => {
        if (d !== wd)
          d.filter((u) => pOf(u)).forEach((u) =>
            lines.push(mkLine(pOf(u), `${ent(playOf(u)?.opens).length} chests opened`)),
          );
      });
      if (g.cfg.sit && pOf(g.cfg.sit)) lines.push(mkLine(pOf(g.cfg.sit), "Sat this round out"));
      return finish(w ? `${w.name} found the badge chest !` : "Time's up! Nobody found the badge chest.", aw, lines, {
        bonus: g.cfg.sit || null,
      });
    },
  },
  /* ===== 3. SHOVEL FLAG — team vs team with a draft, MVP badge for the digger ===== */
  {
    icon: "🚩",
    mode: "Team vs team",
    how: [
      "PART 1 — DRAFT: everyone is split into 2 equal teams. A random leader of each team drafts players one by one, taking turns.",
      "PART 2 — BURY: with your team, choose where to bury your flag in your own 5×5 field, then press Lock in.",
      "PART 3 — DIG: dig in the ENEMY field. Your team shares the dug tiles. Hints: 🔥 right next to the flag, 🌡️ close, ❄️ far.",
      "The first team to dig up the flag wins: every member gets 1 badge, and the player who dug it up also gets the MVP badge ⭐.",
    ],
    init: () => ({}),
    setup(ps) {
      const l = shuffle(ps.map((p) => p.uid));
      return {
        secs: 0,
        sub: "draft",
        cfg: { teams: ["Team A", "Team B"], leaders: l.slice(0, 2), first: R(0, 1) },
        secret: {},
      };
    },
    render(g) {
      const team = teamOfMe(),
        teams = g.cfg.teams;
      if (g.sub === "draft") {
        const ds = draftState(g),
          mine = ds.leader === user.uid && ds.pool.length > 0;
        let h = `<div class="game-box"><p class="turn-banner ${mine ? "mine" : ""}">${!ds.pool.length ? "Teams are ready!" : mine ? "👉 Your pick! Choose a player for your team." : `${esc(nameOf(ds.leader))} (${teams[ds.next]} leader) is picking…`}</p><div class="team-board">`;
        teams.forEach((t, ti) => {
          const mem = [ds.L[ti], ...Object.keys(ds.teamOf).filter((u) => ds.teamOf[u] === ti && u !== ds.L[ti])].filter(
            (u) => pOf(u),
          );
          h += `<div class="team-card ${ds.leader === mem[0] && ds.pool.length ? "picking" : ""}"><h3>${t}</h3><div class="team-members">${mem.map((u) => `<span class="team-member"><img src="${memberImg(pOf(u).member)}">${u === ds.L[ti] ? "👑 " : ""}${esc(nameOf(u))}</span>`).join("")}</div></div>`;
        });
        h += `</div><p class="sub" style="margin-top:16px">${ds.pool.length ? "Players waiting to be picked:" : ""}</p><div class="pool">${ds.pool.map((u) => `<button class="pool-card" data-pick="${u}" ${mine ? "" : "disabled"}><img src="${memberImg(pOf(u).member)}" alt=""><span>${esc(nameOf(u))}</span></button>`).join("")}</div></div>`;
        return {
          html: h,
          bind() {
            app.querySelectorAll("[data-pick]").forEach(
              (b) =>
                (b.onclick = () => {
                  const s = draftState(roomData.game);
                  if (s.leader !== user.uid) return;
                  myWrite({ dpick: { n: s.picks.length, uid: b.dataset.pick } });
                }),
            );
          },
        };
      }
      const enemy = teams.find((t) => t !== team);
      if (!team)
        return {
          html: `<div class="game-box"><p class="sub">You are not on a team this round. Watch the others play!</p></div>`,
          bind() {},
        };
      if (g.sub === "bury") {
        const mine = teamFlag(team),
          mates = playersList().filter((p) => p.team === team),
          meLock = !!playOf(user.uid)?.lock;
        let h = `<div class="game-box"><div class="team-tag">${team}</div><p class="sub">PART 2 · BURY. Tap a tile to place your team flag 🚩. Teammates can move it too — the last tap counts.</p><div class="dig-grid">`;
        for (let i = 0; i < COLS * COLS; i++)
          h += `<button class="dig ${mine === i ? "flag" : ""}" data-bury="${i}">${mine === i ? "🚩" : ""}</button>`;
        h += `</div><div class="mates">${mates.map((p) => `<span class="team-member"><img src="${memberImg(p.member)}">${esc(p.name)} ${playOf(p.uid)?.lock ? "🔒" : "…"}</span>`).join("")}</div><button class="btn primary" id="lockBtn" ${meLock ? "disabled" : ""}>${meLock ? "Locked in ✓" : "Lock in →"}</button></div>`;
        return {
          html: h,
          bind() {
            app
              .querySelectorAll("[data-bury]")
              .forEach((b) => (b.onclick = () => myWrite({ bury: +b.dataset.bury, buryTs: now() })));
            $("#lockBtn").onclick = () => myWrite({ lock: 1 });
          },
        };
      }
      const digs = teamDigs(team),
        theirs = teamDigs(enemy),
        f = flagOf(g, enemy),
        cd = now() < (gs.nextDig || 0);
      let h = `<div class="game-box"><div class="team-tag">${team}</div><p class="sub">PART 3 · DIG in the <b>${enemy}</b> field. ${gs.msg || "Find their flag first!"}</p><div class="dig-grid">`;
      for (let i = 0; i < COLS * COLS; i++) {
        if (digs[i] != null) {
          const hit = i === f,
            d = dist(i, f);
          h += `<div class="dig dug ${hit ? "hit" : ""}">${hit ? "🚩" : d <= 1 ? "🔥" : d === 2 ? "🌡️" : "❄️"}</div>`;
        } else h += `<button class="dig" data-dig="${i}" ${cd ? "disabled" : ""}>⛏️</button>`;
      }
      h += `</div><p class="sub" style="margin-top:14px">Your team dug ${Object.keys(digs).length}/25 · ${enemy} dug ${Object.keys(theirs).length}/25 of yours</p></div>`;
      return {
        html: h,
        bind() {
          app.querySelectorAll("[data-dig]").forEach((b) => (b.onclick = () => shovelDig(+b.dataset.dig)));
        },
      };
    },
    host(g, ps) {
      if (g.sub === "draft") {
        const ds = draftState(g);
        if (!ds.pool.length) {
          startBury(g);
          return;
        }
        const pick = playOf(ds.leader)?.dpick;
        let uid = null,
          auto = false;
        if (pick && pick.n === ds.picks.length && ds.pool.includes(pick.uid)) uid = pick.uid;
        else if (!pOf(ds.leader) || now() > ds.lastTs + DRAFT_MS) {
          uid = ds.pool[R(0, ds.pool.length - 1)];
          auto = true;
        }
        if (uid) hostWrite({ ["game/draft/" + ds.picks.length]: { uid, team: ds.next, ts: now(), auto } });
        return;
      }
      if (g.sub === "bury") {
        if ((ps.length && ps.every((p) => playOf(p.uid)?.lock)) || timeUp(g)) startDig();
        return;
      }
      if (shovelFound(g) || timeUp(g)) resolveNow();
    },
    resolve(g, ps) {
      const teams = g.cfg.teams,
        found = shovelFound(g);
      let wt = null,
        why = "",
        mvp = null;
      if (found) {
        wt = found.team;
        mvp = found.uid;
        why = `${nameOf(found.uid)} dug up the flag — ${wt} wins!`;
      } else {
        const best = teams
          .map((t) => {
            const target = teams.find((x) => x !== t),
              f = flagOf(g, target),
              ds = Object.keys(teamDigs(t)).map((i) => dist(+i, f));
            return { t, d: ds.length ? Math.min(...ds) : 99 };
          })
          .sort((a, b) => a.d - b.d);
        if (best[0].d < best[1].d) {
          wt = best[0].t;
          why = `Time's up! ${wt} dug closest to the flag.`;
        } else why = "Time's up — nobody found a flag. It's a draw!";
      }
      const win = wt ? ps.filter((p) => p.team === wt) : [],
        aw = {};
      win.forEach((p) => (aw[p.uid] = 1));
      return finish(
        why,
        aw,
        [...ps]
          .sort((a, b) => (b.team === wt) - (a.team === wt))
          .map((p) =>
            mkLine(
              p,
              `${p.team || "No team"} · ${p.uid === mvp ? "MVP ⭐ + 1 badge" : p.team === wt ? "Winner · 1 badge" : "Defeated"} · dug ${ent(playOf(p.uid)?.digs).length}`,
            ),
          ),
        { mvp },
      );
    },
  },
  /* ===== 4. HORROR — duos take turns in one haunted hallway ===== */
  {
    icon: "👻",
    mode: "Turn by turn",
    how: [
      "One haunted hallway. Take turns opening a door, 20 seconds each.",
      "A safe door shows how many ghosts touch it.",
      "Open a ghost door and you are out. The last three standing win 3, 2 and 1 badges.",
    ],
    init: () => ({}),
    setup(ps) {
      const { duos, sit } = makeDuos(ps),
        n = duos.length * 2,
        D = Math.max(12, n * 4),
        G = lv(Math.max(2, n - 2), Math.max(3, n - 1), n + 2);
      const sides = duos.length === 1 ? duos[0].map((u) => [u]) : duos;
      return {
        secs: 0,
        cfg: { sides, duos, sit, doors: D, cols: D > 24 ? 8 : 6 },
        secret: { ghosts: shuffle([...Array(D).keys()]).slice(0, G) },
      };
    },
    render(g) {
      const st = horrorState(g),
        sit = spectating(g),
        myTurn = !sit && st.active === user.uid && !st.over;
      let h = `<div class="game-box"><div class="order-strip">${st.sides
        .map(
          (s) =>
            `<div class="side">${s
              .filter((u) => pOf(u))
              .map(
                (u) =>
                  `<span class="order-chip ${st.active === u && !st.over ? "active" : ""} ${st.out[u] ? "out" : ""}">${av(u)}<b>${esc(nameOf(u))}</b>${st.out[u] ? " 👻" : ""}</span>`,
              )
              .join("")}</div>`,
        )
        .join("")}</div>`;
      h += `<p class="turn-banner ${myTurn ? "mine" : ""}">${st.over ? "The hallway is quiet…" : sit ? `${watchBanner} ${esc(nameOf(st.active))} is choosing…` : myTurn ? "👉 Your turn! Open a door." : `${esc(nameOf(st.active))} is choosing a door…`}</p><div class="door-grid" style="grid-template-columns:repeat(${g.cfg.cols},minmax(0,1fr))">`;
      for (let i = 0; i < g.cfg.doors; i++) {
        const o = st.opened[i];
        if (o)
          h += `<div class="door open ${o.ghost ? "ghost" : "safe"}"><span>${o.ghost ? "👻" : ghostsAround(g, i)}</span>${av(o.uid)}</div>`;
        else h += `<button class="door" data-door="${i}" ${myTurn ? "" : "disabled"}>🚪</button>`;
      }
      return {
        html:
          h +
          `</div><p class="sub" style="margin-top:14px">Doors opened: ${st.t}/${g.cfg.doors}. Time per turn: 20 s.</p></div>`,
        bind() {
          app.querySelectorAll("[data-door]").forEach(
            (b) =>
              (b.onclick = () => {
                const s = horrorState(roomData.game);
                if (s.active !== user.uid || s.over) return;
                myWrite({ pick: { t: s.t, door: +b.dataset.door } });
              }),
          );
        },
      };
    },
    host(g, ps) {
      const st = horrorState(g);
      if (st.over) {
        resolveNow();
        return;
      }
      if (!st.active) return;
      const pick = playOf(st.active)?.pick;
      let door = null,
        auto = false;
      if (pick && pick.t === st.t && pick.door >= 0 && pick.door < g.cfg.doors && !st.opened[pick.door])
        door = pick.door;
      else if (now() > st.turnStart + TURN_MS) {
        const free = [...Array(g.cfg.doors).keys()].filter((i) => !st.opened[i]);
        if (!free.length) return;
        door = free[R(0, free.length - 1)];
        auto = true;
      }
      if (door !== null)
        hostWrite({
          ["game/log/" + st.t]: { uid: st.active, door, ghost: arr(g.secret.ghosts).includes(door), ts: now(), auto },
        });
    },
    resolve(g, ps) {
      const st = horrorState(g),
        win = st.aliveSides.length === 1 ? st.sides[st.aliveSides[0]].filter((u) => pOf(u)) : [],
        aw = {};

      const elim = st.log
          .filter((e) => e.ghost)
          .map((e) => e.uid)
          .reverse(),
        order = [...win, ...elim, ...ps.map((p) => p.uid)].filter(
          (u, i, a) => pOf(u) && a.indexOf(u) === i && g.cfg.sit !== u,
        );
      Object.assign(
        aw,
        top3(order.map(pOf), () => true),
      );
      const names = win.map(nameOf).join(" & ");
      const lines = order.map((u) =>
        mkLine(pOf(u), (st.out[u] ? "Caught by a ghost" : "Survived 👻") + (aw[u] ? ` · ${aw[u]} 🏅` : "")),
      );
      if (g.cfg.sit && pOf(g.cfg.sit)) lines.push(mkLine(pOf(g.cfg.sit), "Sat this round out"));
      return finish(
        win.length
          ? win.length > 1
            ? `${names} survive!`
            : `${names} is the last one standing!`
          : "The ghosts won this round.",
        aw,
        lines,
        { bonus: g.cfg.sit || null },
      );
    },
  },
  /* ===== 5. LOGIC MATH — everyone at once, top 3 win 3/2/1 badges ===== */
  {
    icon: "🧠",
    mode: "Everyone plays at once",
    how: [
      "Everyone gets the same 6 logic puzzles: number patterns, missing numbers and missing symbols.",
      "Answer at your own speed. You see right away if you were correct.",
      "Most correct answers wins. If there is a tie, the faster player wins.",
      "The top 3 win badges: 1st place = 3 badges, 2nd = 2 badges, 3rd = 1 badge.",
    ],
    init: () => ({}),
    recap: quizRecap,
    setup() {
      const m = genMath();
      return { secs: 100, cfg: { questions: m.questions }, secret: { answers: m.answers } };
    },
    render(g) {
      const qs = arr(g.cfg.questions),
        me = playOf(user.uid),
        idx = ent(me?.ans).length,
        fb = gs.fb && now() < gs.fb.until ? gs.fb : null;
      let h = `<div class="game-box">${fb ? `<div class="feedback ${fb.ok ? "good" : "bad"}">${fb.ok ? "✅ Correct!" : "❌ Not quite"}</div>` : ""}`;
      if (idx >= qs.length)
        h += `<h3>All done! 🎉</h3><p class="sub">You got ${mathScore(g, me)} of ${qs.length} correct. Waiting for the others…</p>`;
      else {
        const q = qs[idx];
        h += `<p class="sub">Question ${idx + 1} of ${qs.length}</p><div class="math-q">${esc(q.q)}</div><div class="choice-grid">${arr(
          q.opts,
        )
          .map((o, i) => `<button class="choice" data-ans="${i}">${esc(o)}</button>`)
          .join("")}</div>`;
      }
      h += `<div class="progress-list">${playersList()
        .map(
          (p) =>
            `<div class="prog-row">${av(p.uid)}<span>${esc(p.name)}</span><div class="progress"><span style="width:${Math.round((100 * ent(playOf(p.uid)?.ans).length) / qs.length)}%"></span></div></div>`,
        )
        .join("")}</div></div>`;
      return {
        html: h,
        bind() {
          app
            .querySelectorAll("[data-ans]")
            .forEach((b) => (b.onclick = () => quizAnswer(idx, +b.dataset.ans, "math", b)));
        },
      };
    },
    host(g, ps) {
      const n = arr(g.cfg.questions).length;
      if ((ps.length && ps.every((p) => ent(playOf(p.uid)?.ans).length >= n)) || timeUp(g)) resolveNow();
    },
    resolve(g, ps) {
      const n = arr(g.cfg.questions).length,
        sc = (p) => mathScore(g, playOf(p.uid)),
        last = (p) => playOf(p.uid)?.last || Infinity;
      const sorted = [...ps].sort((a, b) => sc(b) - sc(a) || last(a) - last(b)),
        aw = top3(sorted, (p) => sc(p) > 0);
      return finish(
        sorted[0] && aw[sorted[0].uid] ? `${sorted[0].name} solved the most puzzles!` : "Nobody solved a puzzle.",
        aw,
        sorted.map((p) =>
          mkLine(p, `${sc(p)} / ${n} correct${aw[p.uid] ? ` · ${aw[p.uid]} badge${aw[p.uid] > 1 ? "s" : ""}` : ""}`),
        ),
      );
    },
  },
  /* ===== 6. tripleS QUIZ — everyone at once, 10 questions ===== */
  {
    icon: "💫",
    mode: "Everyone plays at once",
    how: [
      "Climb the tower with 15 tripleS questions, including 3-second song clips when they load.",
      "Correct answer: +1 floor. Answer within 6 seconds (12 on Hard, where you type) for +1 BONUS floor. Wrong answer: −1 floor.",
      "Answer at your own speed. Everyone's height is shown live.",
      "The highest tower wins the tripleS Quiz badge (a tie goes to the faster player).",
    ],
    init: () => ({}),
    recap: quizRecap,
    async setup() {
      const songs = await loadSongs(),
        music = songs.length >= 4 ? shuffle(songs).slice(0, 3) : [];
      const qs = shuffle([
        ...fresh(
          [...QUIZ_POOL, ...G.tripleQuestions()].filter((it) => !lv(false, false, /which of/i.test(it.q))),
          (it) => it.q,
          15 - music.length,
          shuffle,
        )
          .map((it) => ({ q: it.q, all: it.o, right: it.o[it.a] })),
        ...music.map((x) => ({
          q: "Which title track is this?",
          clip: x.url,
          right: x.title,
          all: [
            x.title,
            ...shuffle(songs.filter((y) => y !== x))
              .slice(0, 3)
              .map((y) => y.title),
          ],
        })),
      ]).map((x) => ({ ...x, opts: shuffle(lv([x.right, ...shuffle(x.all.filter((o) => o !== x.right)).slice(0, 2)], x.all, x.all)) }));
      return {
        /* Hard is typed, so it starts longer: about 5 minutes after the Hard cut */
        secs: lv(240, 240, 480),
        cfg: { questions: qs.map((x) => ({ q: x.q, opts: x.opts, clip: x.clip || null })) },
        secret: { answers: qs.map((x) => x.opts.indexOf(x.right)) },
      };
    },
    render(g) {
      const qs = arr(g.cfg.questions),
        me = playOf(user.uid),
        idx = ent(me?.ans).length,
        fb = gs.fb && now() < gs.fb.until ? gs.fb : null;
      if (idx < qs.length && gs.qIdx !== idx) {
        gs.qIdx = idx;
        gs.qStart = now();
      }
      let h = `<div class="game-box">${fb ? `<div class="feedback ${fb.ok ? "good" : "bad"}">${fb.ok ? (fb.bonus ? "✅ Correct + speed bonus! +2 floors" : "✅ Correct! +1 floor") : "❌ Wrong — down 1 floor"}</div>` : ""}`;
      if (idx >= qs.length)
        h += `<h3>Quiz finished! 🎉</h3><p class="sub">Your tower is ${quizHeight(g, me)} floors high. Waiting for the others…</p>`;
      else {
        const q = qs[idx];
        h += `<p class="sub">Question ${idx + 1} of ${qs.length} · answer fast for a bonus floor</p><div class="math-q">${esc(q.q)}</div>${q.clip ? `<button class="btn soft" data-clip="${q.clip}">▶ Play 3s</button>` : ""}${lv(false, false, true) ? typeBox : `<div class="choice-grid">${arr(
          q.opts,
        )
          .map((o, i) => `<button class="choice" data-ans="${i}">${esc(o)}</button>`)
          .join("")}</div>`}`;
      }
      const max = qs.length * 2;
      h += `<div class="tower-list">${[...playersList()]
        .sort((a, b) => quizHeight(g, playOf(b.uid)) - quizHeight(g, playOf(a.uid)))
        .map((p) => {
          const ht = quizHeight(g, playOf(p.uid));
          return `<div class="prog-row">${av(p.uid)}<span>${esc(p.name)}</span><div class="progress tower"><span style="width:${Math.round((100 * ht) / max)}%"></span></div><b>${ht}🏢</b></div>`;
        })
        .join("")}</div></div>`;
      return {
        html: h,
        bind() {
          app
            .querySelectorAll("[data-ans]")
            .forEach((b) => (b.onclick = () => quizAnswer(idx, +b.dataset.ans, "quiz", b)));
          bindType(app, gs, idx, (text, button) => {
            const right = arr(g.secret.answers)[idx];
            quizAnswer(idx, same(text, arr(arr(g.cfg.questions)[idx].opts)[right]) ? right : -1, "quiz", button);
          });
          app.querySelector("[data-clip]")?.addEventListener("click", (e) => playClip(e.target.dataset.clip, 3));
        },
      };
    },
    host(g, ps) {
      const n = arr(g.cfg.questions).length;
      if ((ps.length && ps.every((p) => ent(playOf(p.uid)?.ans).length >= n)) || timeUp(g)) resolveNow();
    },
    resolve(g, ps) {
      const ht = (p) => quizHeight(g, playOf(p.uid)),
        last = (p) => playOf(p.uid)?.last || Infinity;
      const sorted = [...ps].sort((a, b) => ht(b) - ht(a) || last(a) - last(b)),
        w = sorted[0] && ht(sorted[0]) > 0 ? sorted[0] : null,
        aw = top3(sorted, (p) => ht(p) > 0);
      return finish(
        w ? `${w.name} climbed the highest!` : "Nobody climbed the tower.",
        aw,
        sorted.map((p) => mkLine(p, `${ht(p)} floors${aw[p.uid] ? ` · ${aw[p.uid]} 🏅` : ""}`)),
      );
    },
  },
];

const G = guessGames({
  players: playersList,
  app,
  arr,
  ent,
  esc,
  shuffle,
  now,
  playOf,
  myWrite,
  memberImg,
  finish,
  mkLine,
  top3,
  timeUp,
  resolveNow,
  uid: () => user.uid,
  gs: () => gs,
  later: rerenderLater,
});
GAMES.push(
  G.zoom,
  G.info,
  G.song,
  G.voice,
  G.number,
  G.dimension,
  G.unit,
  G.elder,
  G.gravity,
  G.objekt,
  G.gg,
  G.nonsense,
  G.vault,
  G.lyric,
  G.next,
  candyGame({
    app,
    arr,
    playOf,
    myWrite,
    finish,
    mkLine,
    top3,
    timeUp,
    resolveNow,
    now,
    uid: () => user.uid,
    gs: () => gs,
  }),
);
["Bridge Crossing", "Chest Finding", "Shovel Flag", "Horror", "Logic Math", "tripleS Quiz"].forEach(
  (n, i) => (GAMES[i].name = n),
);

/* 22 is Dice Bet (added further down), so new games start at 23 */
GAMES[23] = G.assemble;
GAMES[24] = fakeGame({
  app,
  arr,
  ent,
  esc,
  shuffle,
  now,
  playOf,
  myWrite,
  hostWrite,
  finish,
  mkLine,
  timeUp,
  resolveNow,
  memberImg,
  pOf,
  names: NAMES,
  dimensionOf: G.dimensionOf,
  later: rerenderLater,
  uid: () => user.uid,
  gs: () => gs,
});

/* games 25, 26 and 27 */
const N = newGames({
  app,
  arr,
  ent,
  esc,
  shuffle,
  now,
  playOf,
  myWrite,
  hostWrite,
  finish,
  mkLine,
  top3,
  timeUp,
  resolveNow,
  memberImg,
  pOf,
  players: playersList,
  names: NAMES,
  dimensionOf: G.dimensionOf,
  later: rerenderLater,
  uid: () => user.uid,
  gs: () => gs,
});
GAMES[25] = N.pull;
GAMES[26] = N.rooms;
GAMES[27] = N.auction;

/* ---------- player actions ---------- */
function bridgeStep(c) {
  const g = roomData?.game,
    me = playOf(user.uid);
  if (!g || g.phase !== "play" || !me || me.done || now() < (gs.lockUntil || 0)) return;
  const r = me.row || 0,
    ok = arr(g.secret.safe)[r] === c;
  if (ok) {
    const nr = r + 1,
      patch = { row: nr, t: now() };
    if (nr >= g.cfg.rows) patch.done = now();
    gs.msg = null;
    myWrite(patch);
  } else {
    gs.lockUntil = now() + 2000;
    gs.msg = "💥 The panel cracked! Back to the start… (everyone can now see it)";
    myWrite({ row: 0, ["falls/" + r]: c, t: now() });
    rerenderLater(2050);
  }
}
/* each step restarts the row clock; when it runs out the game jumps for you */
function bridgeClock(g) {
  const me = playOf(user.uid);
  if (!g || g.phase !== "play" || !me || me.done) return;
  const limit = lv(12000, 8000, 6000),
    key = me.t || g.startedAt;
  if (gs.rowKey !== key) [gs.rowKey, gs.rowEnds] = [key, Math.max(now(), gs.lockUntil || 0) + limit];
  if (now() >= gs.rowEnds) {
    gs.rowEnds = now() + limit;
    bridgeStep(R(0, 1));
    return;
  }
  const clock = $("#rowClock");
  if (!clock) return;
  const left = Math.ceil((gs.rowEnds - Math.max(now(), gs.lockUntil || 0)) / 1000);
  clock.textContent = `Jump within ${left}s`;
  clock.classList.toggle("low", left <= 3);
}
/* how close chest i is to the badge, counting diagonals as one step */
function chestHeat(g, i) {
  const c = g.cfg.cols,
    k = g.secret.key,
    d = Math.max(Math.abs(Math.floor(i / c) - Math.floor(k / c)), Math.abs((i % c) - (k % c)));
  return d <= 1 ? "Hot" : d === 2 && !lv(false, false, true) ? "Warm" : "Cold";
}
function chestOpen(i) {
  const g = roomData?.game;
  if (
    !g ||
    g.phase !== "play" ||
    spectating(g) ||
    chestBoard()[i] ||
    now() < (gs.nextOpen || 0) ||
    now() < (gs.frozenUntil || 0)
  )
    return;
  gs.nextOpen = now() + 1200;
  if (i === g.secret.key) gs.msg = "🏅 You found the badge chest!";
  else if (arr(g.secret.traps).includes(i)) {
    gs.frozenUntil = now() + 4000;
    gs.msg = "💣 Trap! Frozen for 4 seconds.";
    rerenderLater(4050);
  } else gs.msg = { Hot: "Hot! The badge is touching that chest.", Warm: "Warm. The badge is two chests away.", Cold: "Cold. The badge is further off." }[chestHeat(g, i)];
  myWrite({ ["opens/" + i]: now() });
  rerenderLater(1250);
}
function shovelDig(i) {
  const g = roomData?.game,
    team = teamOfMe();
  if (!g || g.phase !== "play" || g.sub !== "dig" || !team || now() < (gs.nextDig || 0) || teamDigs(team)[i] != null)
    return;
  gs.nextDig = now() + 1000;
  const enemy = g.cfg.teams.find((t) => t !== team);
  gs.msg = i === flagOf(g, enemy) ? "🚩 FOUND THE FLAG!" : "";
  myWrite({ ["digs/" + i]: now() });
  rerenderLater(1050);
}
function quizAnswer(idx, choice, kind, button) {
  const g = roomData?.game,
    me = playOf(user.uid),
    round = gs;
  if (!g || g.phase !== "play" || round.locked || ent(me?.ans).length > idx) return;
  const right = arr(g.secret.answers)[idx],
    ok = right === choice,
    at = now(),
    ms = Math.max(0, at - (round.qStart || at));
  round.locked = true;
  answerEffect(ok, button, app.querySelector(`[data-ans="${right}"]`));
  /* show the effect first, then move to the next question */
  setTimeout(() => {
    round.locked = false;
    if (gs !== round) return;
    gs.fb = { ok, bonus: ok && ms <= bonusMs(), until: now() + 1300 };
    const patch = { ["ans/" + idx]: choice, last: at };
    if (kind === "quiz") patch["ms/" + idx] = ms;
    myWrite(patch);
    rerenderLater(1350);
  }, 600);
}

/* ---------- screens ---------- */
function paint(html, bind, deadline) {
  if (app.dataset.screen !== "game") {
    app.dataset.screen = "game";
    gs.lastHtml = null;
  }
  const sig = html + "|" + (deadline || "");
  if (gs.lastHtml === sig) return;
  gs.lastHtml = sig;
  app.innerHTML = html;
  bindBack(leaveRoom);
  $("#beginGame") && ($("#beginGame").onclick = countThenBegin);
  $("#skipGame") && ($("#skipGame").onclick = skipGame);
  $("#nextGame") && ($("#nextGame").onclick = nextGame);
  $("#resolveBtn") && ($("#resolveBtn").onclick = resolveNow);
  $("#toFinal") && ($("#toFinal").onclick = () => setPhase("final"));
  $("#toLobby") && ($("#toLobby").onclick = backToLobby);
  $("#playAgain") && ($("#playAgain").onclick = playAgain);
  $("#moreGames") && ($("#moreGames").onclick = leaveRoom);
  bind && bind();
  tickTimer();
}
function stage(g, inner, deadline) {
  const def = GAMES[g.id];
  return `${shellBack(practiceId === null ? "Leave room" : "All games")}<div class="game-stage wide kind-${def.kind}"><h2>${def.icon}<span>${def.name}</span></h2><p class="game-meta">${practiceId === null ? `Game ${g.gi + 1} of ${roomData.lineup.length}` : "Practice"}. ${def.mode}.</p>${g.phase === "play" ? `<div class="timer-row"><span class="timer-pill" id="timer" data-deadline="${deadline || ""}">--:--</span>${isHost ? `<button class="btn soft small" id="resolveBtn">End round now</button>` : ""}</div>` : ""}${inner}</div>`;
}
function introHtml(g) {
  const def = GAMES[g.id],
    ps = playersList();
  return `<div class="game-box intro"><ol class="rules">${def.how.map((t) => `<li>${t}</li>`).join("")}</ol><div class="mates">${ps.map((p) => `<span class="team-member"><img src="${memberImg(p.member)}">${esc(p.name)}</span>`).join("")}</div>${isHost ? `<button class="btn primary" id="beginGame">Begin game</button>${g.failed && practiceId === null ? ` <button class="btn ghost" id="skipGame">Skip this game</button>` : ""}` : `<p class="sub">Waiting for the host to begin…</p>`}</div>`;
}
function resultHtml(g) {
  const r = g.result || {},
    winners = arr(r.winners),
    lines = arr(r.lines),
    aw = (r.awards || {})[user.uid] || 0;
  let mine = "";
  if (aw > 0)
    mine += `<div class="badge-awarded">🏅 You earned ${aw} badge${aw > 1 ? "s" : ""} for ${esc(GAMES[g.id].name)}!</div>`;
  if (r.mvp === user.uid) mine += `<div class="badge-awarded">⭐ MVP badge: you dug up the flag!</div>`;
  if (r.bonus === user.uid)
    mine += `<div class="badge-awarded surprise">🎁 SURPRISE! You get a bonus badge for sitting this round out!</div>`;
  if (!mine) mine = `<p class="sub">${winners.length ? "Better luck next game!" : "No badges this round."}</p>`;
  /* the badge winners of this round, on the podium */
  const scores = lines.map((l) => (r.awards || {})[l.uid] || 0),
    best = lines
      .map((l, i) => ({ l, n: scores[i] }))
      .filter((x) => x.n > 0)
      .sort((a, b) => b.n - a.n)
      .map(({ l, n }) => ({ place: placeOf(n, scores), member: l.member, name: esc(l.name), note: `+${n} badge${n > 1 ? "s" : ""}` }));
  const answers = playOf(user.uid) ? GAMES[g.id].recap?.(g) || [] : [];
  const recap = answers.length
    ? `<section class="answers"><h3>Answers</h3><ol>${answers
        .map(
          (x) =>
            `<li class="${x.ok === true ? "hit" : x.ok === false ? "miss" : ""}"><b aria-label="${x.ok === true ? "You got it" : x.ok === false ? "You missed it" : "Not answered"}">${x.ok === true ? "✓" : x.ok === false ? "✗" : "–"}</b>${x.pic ? `<img class="mini-av" src="${x.pic}" alt="">` : ""}<div><p>${esc(x.q).replace(/\n/g, "<br>")}</p><strong>${esc(x.a)}</strong></div></li>`,
        )
        .join("")}</ol></section>`
    : "";
  return `<div class="game-box result">${best.length ? "" : `<div class="trophy">${icon(winners.length ? "trophy" : "draw")}</div>`}<h3>${esc(r.headline || "Round over")}</h3>${podium(best)}${mine}<div class="result-list">${lines.map((l, i) => `<div class="result-row ${winners.includes(l.uid) ? "win" : ""}"><span class="leader-rank">${i + 1}</span>${lineAv(l)}<strong>${esc(l.name)}</strong><small>${esc(l.text)}</small></div>`).join("")}</div>${nextButtons(g)}${recap}</div>`;
}
function nextButtons(g) {
  if (practiceId !== null)
    return `<div class="button-row"><button class="btn primary" id="playAgain">Play again</button><button class="btn ghost" id="moreGames">More games</button></div>`;
  if (!isHost) return `<p class="sub">Waiting for the host to continue…</p>`;
  return `<button class="btn primary" id="nextGame">${g.gi < roomData.lineup.length - 1 ? "Next game" : "See the champion"}</button>`;
}
function playAgain() {
  if (practiceId !== null) hostWrite({ game: makeIntro(0, [practiceId]), history: null });
}
/* season points = badges won in the six games of this season */
function seasonRanking() {
  const pts = {};
  ent(roomData.history).forEach(([i, h]) => ent(h.pts).forEach(([u, n]) => (pts[u] = (pts[u] || 0) + n)));
  const wins = {};
  /* Dice Bet and the coin flip change badges but don't count as games won */
  ent(roomData.history).forEach(([i, h]) => !h.noWin && arr(h.winners).forEach((u) => (wins[u] = (wins[u] || 0) + 1)));
  const ranked = [...playersList()].sort(
    (a, b) =>
      (pts[b.uid] || 0) - (pts[a.uid] || 0) ||
      (wins[b.uid] || 0) - (wins[a.uid] || 0) ||
      String(a.name).localeCompare(String(b.name)),
  );
  return { pts, wins, ranked };
}
function confettiHtml() {
  const c = ["#ff7ac8", "#7cf3ff", "#b6ff6a", "#ffd75e", "#a58bff", "#ffffff"];
  let h = "";
  for (let i = 0; i < 46; i++) {
    const x = (i * 37) % 100,
      d = ((i * 13) % 30) / 10,
      s = 2.6 + ((i * 7) % 20) / 10;
    h += `<i style="left:${x}%;background:${c[i % c.length]};animation-delay:${d}s;animation-duration:${s}s"></i>`;
  }
  return `<div class="confetti">${h}</div>`;
}
/* podium of the season: players with badges, best first */
function seasonPodium() {
  const { pts, ranked } = seasonRanking(),
    all = ranked.map((p) => pts[p.uid] || 0);
  return ranked
    .filter((p) => (pts[p.uid] || 0) > 0)
    .map((p) => ({
      place: placeOf(pts[p.uid], all),
      member: p.member,
      name: esc(p.name),
      note: `S${p.member} · ${pts[p.uid]} badge${pts[p.uid] > 1 ? "s" : ""}`,
    }));
}
function championHtml() {
  const top = seasonPodium();
  return `<div class="champion">${confettiHtml()}<h2 class="champ-title">BADGE WAV champion</h2><div class="crown">${icon("crown")}</div>${top.length ? podium(top) : `<h2>No champion this time</h2>`}<p class="wavs">WAVS NEVER DIE</p>${isHost ? `<button class="btn primary" id="toFinal">See standings</button>` : `<p class="sub">Waiting for the host…</p>`}</div>`;
}
function finalHtml() {
  const hist = ent(roomData.history).sort((a, b) => (isNaN(a[0]) ? 999 : +a[0]) - (isNaN(b[0]) ? 999 : +b[0])),
    { pts, wins, ranked } = seasonRanking(),
    all = ranked.map((p) => pts[p.uid] || 0);
  return `<div class="game-box result">${podium(seasonPodium()) || `<div class="trophy">${icon("draw")}</div>`}<p class="sub">Final standings · total badges</p><div class="result-list">${ranked.map((p) => `<div class="result-row ${(pts[p.uid] || 0) > 0 && placeOf(pts[p.uid], all) === 1 ? "win" : ""}"><span class="leader-rank">${placeOf(pts[p.uid] || 0, all)}</span>${av(p.uid)}<strong>${esc(p.name)}</strong><small>${pts[p.uid] || 0} 🏅 · ${wins[p.uid] || 0} game${(wins[p.uid] || 0) === 1 ? "" : "s"} won</small></div>`).join("")}</div><p class="sub" style="margin-top:22px">Game winners</p><div class="result-list">${hist.map(([i, h]) => `<div class="result-row"><span class="leader-rank">${isNaN(i) ? "–" : +i + 1}</span><strong>${esc(h.title)}</strong><small>${esc(h.winnerNames || "No winner")}</small></div>`).join("")}</div>${isHost ? `<button class="btn primary" id="toLobby">Back to lobby</button>` : `<p class="sub">Waiting for the host…</p>`}</div>`;
}
function renderS1() {
  if (!roomData || !user) return;
  startTimer();
  const g = roomData.game;
  if (!g) {
    paint(`${shellBack("Leave room")}<div class="game-stage"><h2>Getting Season ready…</h2></div>`);
    return;
  }
  if (gs.key !== g.key) gs = { key: g.key };
  const head = (t) => `${shellBack("Leave room")}<div class="game-stage wide">${t}</div>`;
  if (g.phase === "intro") paint(stage(g, introHtml(g)));
  else if (g.phase === "result") paint(stage(g, resultHtml(g)));
  else if (g.phase === "champion") paint(head(championHtml()));
  else if (g.phase === "final")
    paint(head(`<h2>Final standings</h2>${finalHtml()}`));
  else {
    const def = GAMES[g.id];
    let deadline = g.endsAt || 0;
    if (g.id === 3) deadline = horrorState(g).turnStart + TURN_MS;
    if (g.id === 2 && g.sub === "draft") deadline = draftState(g).lastTs + DRAFT_MS;
    const out = def.render(g);
    paint(stage(g, out.html, deadline), out.bind, deadline);
  }
}

GAMES[22] = diceGame({
  app,
  playOf,
  myWrite,
  mkLine,
  finish,
  timeUp,
  resolveNow,
  later: rerenderLater,
  uid: () => user.uid,
  room: () => roomData,
});

/* every game gets the same icon style and a kind, shown on its side strip */
const KIND_OF = {
  members: [5, 6, 7, 10, 11, 12, 13, 23],
  music: [8, 9, 19, 20],
  brain: [4, 15, 16, 17, 18, 26],
  nerve: [0, 1, 2, 3, 21, 22, 25],
  party: [14, 24, 27],
};
Object.entries(KIND_OF).forEach(([kind, ids]) => ids.forEach((i) => (GAMES[i].kind = kind)));
GAMES.forEach((g, i) => (g.icon = icon("g" + i)));

$("#brandHome").onclick = (e) => {
  e.preventDefault();
  if (roomId) {
    if (confirm("Leave this room?")) leaveRoom();
    return;
  }
  stopTimer();
  app.dataset.screen = "home";
  home();
};
await connectFirebase();
if (!(await resume())) home();