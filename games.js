import { answerEffect } from "./fx.js";
import { level } from "./sfx.js";
import { lv, typeBox, bindType, same } from "./level.js";
// name | birth date | country
const M =
  `SeoYeon|2003-08-06|KR,HyeRin|2007-04-12|KR,JiWoo|2005-10-24|KR,ChaeYeon|2004-12-04|KR,YooYeon|2001-02-09|KR,SooMin|2007-10-03|KR,NaKyoung|2002-10-13|KR,YuBin|2005-02-03|KR,Kaede|2005-12-20|JP,DaHyun|2003-01-08|KR,Kotone|2004-03-10|JP,YeonJi|2008-01-08|KR,Nien|2003-06-02|TW,SoHyun|2002-10-13|KR,Xinyu|2002-05-25|CN,Mayu|2002-05-12|JP,Lynn|2006-04-12|JP,JooBin|2009-01-16|KR,HaYeon|2007-08-01|KR,ShiOn|2006-04-03|KR,ChaeWon|2007-05-02|KR,Sullin|2006-11-30|TH,SeoAh|2010-06-11|KR,JiYeon|2004-02-13|KR`
    .split(",")
    .map((s, i) => {
      const [n, d, c] = s.split("|");
      return { id: i + 1, n, c, d: d.split("-").map(Number) };
    });
const TITLES = [
  "Generation",
  "Rising",
  "Girls Never Die",
  "Are You Alive",
  "Girls' Capitalism",
  "Cherry Talk",
  "Invincible",
  "Hit the Floor",
  "Inner Dance",
  "Untitled",
];

/* official 30s previews from Apple's iTunes Search API */
let songCache = null,
  rawSongs = [];
export async function loadBsides() {
  await loadApple();
  const seen = new Map();
  for (const x of rawSongs) {
    const t = x.trackName;
    if (
      x.previewUrl &&
      /triples|acid angel|krystal|lovelution|evolution|visionary|glow|aria|nxt/i.test(x.artistName) &&
      !/inst|remix|ver\b|version/i.test(t) &&
      !TITLES.some((k) => t.toLowerCase().startsWith(k.toLowerCase()))
    )
      seen.set(t.toLowerCase(), { title: t, url: x.previewUrl });
  }
  return [...seen.values()];
}
const slug = (t) => t.toLowerCase().replace(/'/g, "").replace(/ /g, "-");
/* your own files in assets/songs/ win over the online previews */
export async function loadSongs() {
  const [mine, online] = await Promise.all([
    Promise.all(
      TITLES.map((title) => {
        const url = `assets/songs/${slug(title)}.mp3`;
        return fetch(url, { method: "HEAD" })
          .then((r) => (r.ok ? { title, url, own: true } : null))
          .catch(() => null);
      }),
    ),
    loadApple(),
  ]);
  return TITLES.map((t, i) => mine[i] || online.find((s) => s.title === t)).filter(Boolean);
}
function loadApple() {
  if (songCache) return Promise.resolve(songCache);
  return new Promise((done) => {
    const s = document.createElement("script"),
      end = (v) => {
        clearTimeout(t);
        s.remove();
        if (v.length) songCache = v;
        done(v);
      },
      t = setTimeout(() => end([]), 7000);
    window.__songs = (r) => (
      (rawSongs = r.results),
      end(
        TITLES.map((title) => {
          const h = r.results.find(
            (x) =>
              /triples|acid angel|krystal|lovelution|evolution|visionary|glow|aria|nxt/i.test(x.artistName) &&
              x.previewUrl &&
              x.trackName.toLowerCase().startsWith(title.toLowerCase()),
          );
          return h && { title, url: h.previewUrl };
        }).filter(Boolean),
      )
    );
    s.onerror = () => end([]);
    s.src = "https://itunes.apple.com/search?term=tripleS&entity=song&limit=200&callback=__songs";
    document.head.append(s);
  });
}
const audio = new Audio();
/* stop song and voice clips when the page goes to the background */
document.addEventListener("visibilitychange", () => document.hidden && audio.pause());
let stopT;
export const clipPlaying = () => !!audio.src && !audio.paused && !audio.ended;
export function playClip(url, sec) {
  clearTimeout(stopT);
  audio.src = url;
  audio.volume = level();
  audio.onplaying = () => {
    stopT = setTimeout(() => audio.pause(), sec * 1000);
  };
  audio.play().catch(() => alert("Could not play the audio."));
}
export async function findVoices() {
  const r = await Promise.all(
    M.map((m) =>
      fetch(`assets/voices/s${m.id}.mp3`, { method: "HEAD" })
        .then((x) => (x.ok ? m.id : 0))
        .catch(() => 0),
    ),
  );
  return r.filter(Boolean);
}

/* ---------- lyrics (from lyrics.js) ---------- */
/* compare lines ignoring capitals, punctuation and (backing vocals) */
const letters = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const norm = (t) => letters(t.replace(/\([^)]*\)/g, "")) || letters(t);
/* lines that are mostly "la la" or "oh yeah" make poor questions */
const FILLER = /^(la|na|oh|ooh|ah|ha|yeah|woo|wah|ayy|boom|bling)$/i;
const isFiller = (t) => {
  const w = t.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return w.filter((x) => FILLER.test(x)).length * 2 >= w.length;
};
async function readLyrics() {
  try {
    const { LYRICS } = await import("./lyrics.js");
    return (LYRICS || [])
      .map((s) => ({
        song: String(s.song || "").trim(),
        lines: (s.lines || []).map((l) => String(l).trim()).filter(Boolean),
      }))
      .filter((s) => s.song && s.lines.length);
  } catch (e) {
    console.error("lyrics.js has a mistake:", e);
    return [];
  }
}
function buildRounds(songs, kind, shuffle) {
  const out = [];
  if (kind === "guess") {
    const owners = {};
    songs.forEach((s) => s.lines.forEach((l) => (owners[norm(l)] = owners[norm(l)] || new Set()).add(s.song)));
    const titles = [...new Set(songs.map((s) => s.song))];
    if (titles.length < 4) return out;
    for (const s of songs) {
      const unique = s.lines.filter((l) => owners[norm(l)].size === 1 && !isFiller(l)),
        hidden = unique.filter((l) => !norm(l).includes(norm(s.song)));
      for (const line of shuffle(hidden.length ? hidden : unique).slice(0, 3)) {
        const opts = shuffle([s.song, ...shuffle(titles.filter((t) => t !== s.song)).slice(0, lv(2, 3, 5))]);
        out.push({ line, song: null, opts, ans: opts.indexOf(s.song), from: s.song });
      }
    }
  } else {
    const every = songs.flatMap((s) => s.lines);
    for (const s of songs) {
      for (const i of shuffle(s.lines.map((_, i) => i).slice(0, -1)).slice(0, 6)) {
        const line = s.lines[i],
          right = s.lines[i + 1];
        /* a repeated line (chorus) can have several real "next" lines: never offer those as wrong answers */
        const used = new Set([
          norm(line),
          ...s.lines.filter((_, k) => k && norm(s.lines[k - 1]) === norm(line)).map(norm),
        ]);
        if (norm(line) === norm(right) || isFiller(line)) continue;
        const wrong = [];
        for (const c of [...shuffle(s.lines), ...shuffle(every)]) {
          if (wrong.length < 3 && !used.has(norm(c))) {
            wrong.push(c);
            used.add(norm(c));
          }
        }
        if (wrong.length < 3) continue;
        const opts = shuffle([right, ...wrong]);
        out.push({ line, song: s.song, opts, ans: opts.indexOf(right), from: s.song });
      }
    }
  }
  return out;
}
/* 8 questions, spread over as many songs as possible */
async function lyricRounds(kind, shuffle) {
  const bySong = {};
  shuffle(buildRounds(await readLyrics(), kind, shuffle)).forEach((r) =>
    (bySong[r.from] = bySong[r.from] || []).push(r),
  );
  const out = [];
  while (out.length < 8 && Object.values(bySong).some((a) => a.length))
    for (const a of shuffle(Object.values(bySong))) if (a.length && out.length < 8) out.push(a.pop());
  return out;
}
export async function lyricStatus() {
  const songs = await readLyrics(),
    same = (a) => a;
  return {
    songs: songs.length,
    guess: buildRounds(songs, "guess", same).length > 0,
    next: buildRounds(songs, "next", same).length > 0,
  };
}
/* ---------- objekts (from objekts.js) ---------- */
async function objektLibrary() {
  const lib = {};
  try {
    const { OBJEKTS } = await import("./objekts.js");
    for (const file of OBJEKTS || []) {
      const parts = String(file).split("/"),
        name = parts.pop(),
        m = name.match(/(?:^|[^a-z])s(\d{1,2})(?!\d)/i),
        id = m ? +m[1] : 0;
      if (id >= 1 && id <= 24) (lib[id] = lib[id] || []).push({ src: `assets/objekts/${file}`, tag: parts.join(" ") });
      else console.warn("objekts.js: no member number (S1 to S24) in", file);
    }
  } catch (e) {
    console.error("objekts.js has a mistake:", e);
  }
  return lib;
}
/* two cards for one member: different objekts when there are several, from different seasons when possible */
function pickPair(id, list, shuffle) {
  const [a, ...rest] = shuffle(list),
    b = rest.find((x) => x.tag !== a.tag) || rest[0] || a;
  return [a, b].map((c) => ({ m: id, src: c?.src || null, tag: c?.tag || null }));
}

// question, correct answer, three wrong answers
const GG = [
  ["Which group released 'Super Shy'?", "NewJeans", "IVE", "aespa", "ILLIT"],
  ["Which group released 'Next Level'?", "aespa", "ITZY", "NMIXX", "STAYC"],
  ["Which group released 'LOVE DIVE'?", "IVE", "Kep1er", "NewJeans", "LE SSERAFIM"],
  ["Which group released 'TOMBOY' in 2022?", "(G)I-DLE", "BLACKPINK", "Red Velvet", "MAMAMOO"],
  ["Which group released 'Psycho'?", "Red Velvet", "TWICE", "GFRIEND", "Apink"],
  ["Which group released 'Gee'?", "Girls' Generation", "KARA", "Wonder Girls", "2NE1"],
  ["Which group released 'FANCY'?", "TWICE", "ITZY", "IZ*ONE", "Oh My Girl"],
  ["Which group released 'Kill This Love'?", "BLACKPINK", "2NE1", "EVERGLOW", "(G)I-DLE"],
  ["Which group released 'WANNABE'?", "ITZY", "aespa", "STAYC", "Weeekly"],
  ["Which group debuted with 'O.O'?", "NMIXX", "Kep1er", "IVE", "Billlie"],
  ["Which group released 'Nobody'?", "Wonder Girls", "SISTAR", "KARA", "T-ARA"],
  ["Which group released 'I Am the Best'?", "2NE1", "4Minute", "f(x)", "miss A"],
  ["Which group released 'Rough'?", "GFRIEND", "Lovelyz", "Apink", "AOA"],
  ["Which group released 'Dolphin'?", "Oh My Girl", "fromis_9", "WJSN", "LOONA"],
  ["Which group released 'Magnetic'?", "ILLIT", "BABYMONSTER", "KISS OF LIFE", "MEOVV"],
  ["Which group released 'Cupid'?", "FIFTY FIFTY", "STAYC", "tripleS", "PURPLE KISS"],
  ["Which group released 'SHEESH'?", "BABYMONSTER", "ILLIT", "NMIXX", "EVERGLOW"],
  ["Which group released 'Supernova' in 2024?", "aespa", "IVE", "ITZY", "LE SSERAFIM"],
  ["How many members does TWICE have?", "9", "7", "8", "12"],
  ["What is Red Velvet's fandom called?", "ReVeluv", "ONCE", "MOOMOO", "FEARNOT"],
  ["What is LE SSERAFIM's fandom called?", "FEARNOT", "DIVE", "MIDZY", "SWITH"],
  ["What is IVE's fandom called?", "DIVE", "Bunnies", "MY", "NSWER"],
  ["What is ITZY's fandom called?", "MIDZY", "Neverland", "BLINK", "ReVeluv"],
  ["What is MAMAMOO's fandom called?", "MOOMOO", "SONE", "DIVE", "MY"],
  ["Which group is Karina the leader of?", "aespa", "IVE", "ITZY", "NMIXX"],
  ["Which group is Jang Wonyoung in?", "IVE", "LE SSERAFIM", "Kep1er", "NewJeans"],
  ["Which group is Rosé in?", "BLACKPINK", "TWICE", "Red Velvet", "(G)I-DLE"],
  ["Which survival show formed IZ*ONE?", "Produce 48", "Sixteen", "Girls Planet 999", "I-LAND"],
  ["Which survival show formed Kep1er?", "Girls Planet 999", "Produce 48", "R U Next?", "Queendom"],
  ["Which survival show formed I.O.I?", "Produce 101", "Idol School", "Sixteen", "MIXNINE"],
  ["Which company manages BLACKPINK as a group?", "YG", "SM", "JYP", "HYBE"],
  ["Which survival show formed TWICE?", "Sixteen", "Produce 101", "Idol School", "R U Next?"],
  ["What was NewJeans' first music video release?", "Attention", "Ditto", "OMG", "ETA"],
  ["What is the virtual world in aespa's story?", "Kwangya", "Loona-verse", "Wonderland", "Neverland"],
  ["What was IVE's debut single?", "ELEVEN", "LOVE DIVE", "After LIKE", "I AM"],
  ["LE SSERAFIM is an anagram of which phrase?", "I'm fearless", "Free mirrors", "Fire flames", "Female stars"],
  ["What was Red Velvet's debut song?", "Happiness", "Ice Cream Cake", "Dumb Dumb", "Russian Roulette"],
  ["Who is the leader of (G)I-DLE (now i-dle)?", "Soyeon", "Miyeon", "Yuqi", "Minnie"],
  ["What was ITZY's debut song?", "DALLA DALLA", "ICY", "WANNABE", "LOCO"],
  ["What is Girls' Generation's fandom called?", "SONE", "ONCE", "BLINK", "MY"],
];
const NONSENSE = [
  ["What has to be broken before you can use it?", "An egg", "A phone", "A chair", "A pencil"],
  ["What has one eye but cannot see?", "A needle", "A pirate", "A camera", "A potato chip"],
  ["What can travel around the world while staying in a corner?", "A stamp", "A plane", "A spider", "A globe"],
  ["What has a thumb and four fingers but is not alive?", "A glove", "A statue", "A fork", "A rake"],
  ["What gets bigger the more you take away from it?", "A hole", "A cake", "A bank account", "A shadow"],
  ["What has many teeth but cannot bite?", "A zipper", "A dog", "A crocodile", "A baby"],
  ["What has a head and a tail but no body?", "A coin", "A snake", "A comet", "A fish"],
  ["What belongs to you but others use it more?", "Your name", "Your phone", "Your money", "Your bed"],
  ["What can you hold without using your hands?", "Your breath", "A cup", "A grudge jar", "A spoon"],
  ["What has legs but cannot walk?", "A table", "A puppy", "A robot", "A runner"],
  ["What goes up and down but never moves?", "Stairs", "A lift", "A yo-yo", "A bird"],
  ["What is full of holes but still holds water?", "A sponge", "A net", "A bucket", "A sieve"],
  ["What has words but never speaks?", "A book", "A parrot", "A radio", "A teacher"],
  ["What can fill a room but takes up no space?", "Light", "Water", "A sofa", "A balloon"],
  ["What has a face and two hands but no arms?", "A clock", "A doll", "A mirror", "A mime"],
  ["What runs but never walks?", "A river", "A turtle", "A baby", "A chair"],
  ["What breaks if you say its name?", "Silence", "Glass", "A promise", "A record"],
  ["The more of them you take, the more you leave behind. What are they?", "Footsteps", "Photos", "Coins", "Breaths"],
  ["What has a bed but never sleeps?", "A river", "A nurse", "A cat", "A hotel"],
  ["What has four wheels and flies?", "A garbage truck", "An aeroplane", "A sports car", "A skateboard"],
  ["How many months have 30 days or more?", "11", "4", "7", "12"],
  [
    "A rooster lays an egg on a roof. Which way does it roll?",
    "Roosters don't lay eggs",
    "Left",
    "Right",
    "With the wind",
  ],
  [
    "What weighs more: a kilo of feathers or a kilo of steel?",
    "They weigh the same",
    "Steel",
    "Feathers",
    "It depends on the colour",
  ],
  [
    "What comes once in a minute, twice in a moment, never in a thousand years?",
    "The letter M",
    "A second",
    "A blink",
    "A birthday",
  ],
  ["What has keys but can't open a door?", "A piano", "A janitor", "A map", "A safe"],
  ["What gets wetter the more it dries?", "A towel", "The sun", "A desert", "A fan"],
  ["What has a neck but no head?", "A bottle", "A giraffe", "A king", "A ghost"],
  ["What goes up but never comes down?", "Your age", "A ball", "Rain", "A lift"],
  ["Which month has 28 days?", "All of them", "February", "None", "Only leap years"],
  ["What has hands but can't clap?", "A clock", "A baby", "A crab", "A glove"],
  ["What can you catch but not throw?", "A cold", "A ball", "A fish", "A frisbee"],
  ["What has teeth but never eats?", "A comb", "A shark", "A dentist", "A zombie"],
];
const COLOURS = [
  ["RED", "#c81d2b"],
  ["BLUE", "#2563eb"],
  ["GREEN", "#1f9d55"],
  ["YELLOW", "#d9e04a"],
  ["ORANGE", "#d68a22"],
  ["WHITE", "#eee"],
  ["PURPLE", "#7c3aed"],
  ["SILVER", "#b9bec6"],
  ["MAGENTA", "#c026a6"],
  ["LAVENDER", "#b9a7e8"],
  ["TURQUOISE", "#22b8b0"],
  ["EMERALD", "#0f8a63"],
];
const VAULT = {
  WINE: ["WIRE", "WING", "WIND"],
  STAR: ["STAY", "STIR", "SEAT"],
  MOON: ["MOOD", "MOAN", "NOON"],
  LOVE: ["LIVE", "LOAN", "LONE"],
  WAVE: ["WAVY", "WARE", "WOVE"],
  RISE: ["RICE", "RIDE", "ROSE"],
  NEON: ["NOON", "NEAT", "NEWT"],
};

const KINDS = [
  ["NewJeans", "aespa", "IVE", "(G)I-DLE", "Red Velvet", "Girls' Generation", "TWICE", "BLACKPINK", "ITZY", "NMIXX", "Wonder Girls", "2NE1", "GFRIEND", "Oh My Girl", "ILLIT", "BABYMONSTER"],
  ["ReVeluv", "FEARNOT", "DIVE", "MIDZY", "MOOMOO", "SONE", "ONCE", "BLINK", "MY"],
  ["Produce 48", "Girls Planet 999", "Produce 101", "Sixteen", "Idol School", "R U Next?", "I-LAND"],
  ["YG", "SM", "JYP", "HYBE", "Cube", "Starship"],
];
export function guessGames(H) {
  const { app, ent, esc, shuffle } = H;
  const memberOpts = () => M.map((m) => ({ v: m.id, label: m.n }));
  const stats = (g, p) => {
    const pl = H.playOf(p.uid) || {},
      done = ent(pl.d);
    const sum = (x) => ent(x).reduce((n, [, v]) => n + (typeof v === "object" ? Object.keys(v).length : v), 0);
    return {
      done: done.length,
      ok: done.filter((e) => e[1] >= 0).length,
      cost: sum(pl.m) + sum(pl.h),
      ms: done.reduce((n, e) => n + Math.max(0, e[1]), 0),
    };
  };
  function make({ name, icon, how, secs = 180, rounds, options = memberOpts, media }) {
    return {
      name,
      icon,
      mode: "Everyone for themselves",
      how: [
        how,
        "Most correct wins. Ties go to fewer hints and wrong guesses, then the faster time.",
        "Top 3 win 3, 2 and 1 badges.",
      ],
      init: () => ({}),
      async setup() {
        const r = await rounds();
        return {
          secs,
          cfg: { rounds: r.map((x) => x.show), options: r.options || null },
          secret: { answers: r.map((x) => x.ans) },
        };
      },
      render(g) {
        const gs = H.gs(),
          pl = H.playOf(H.uid()) || {},
          i = ent(pl.d).length,
          list = H.arr(g.cfg.rounds);
        if (i >= list.length) {
          const s = stats(g, { uid: H.uid() });
          return {
            html: `<div class="game-box"><h3>Done</h3><p class="sub">${s.ok} of ${list.length} correct. Waiting for the others…</p></div>`,
            bind() {},
          };
        }
        (gs.start = gs.start || {})[i] = gs.start[i] || H.now();
        const missed = Object.keys((pl.m || {})[i] || {}).map(Number),
          hints = (pl.h || {})[i] || 0,
          choices = list[i].opts ? H.arr(list[i].opts) : g.cfg.options ? H.arr(g.cfg.options) : options(),
          ans = H.arr(g.secret.answers)[i];
        let opts = choices;
        /* easy: fewer choices, kept the same between redraws */
        const narrow = (gs.narrow = gs.narrow || {});
        if (lv(true, false, false))
          opts = narrow[i] = narrow[i] || shuffle([opts.find((o) => o.v === ans), ...shuffle(opts.filter((o) => o.v !== ans)).slice(0, opts.length > 4 ? 5 : 2)]);
        const v = media(list[i], { missed, hints, ans });
        return {
          html: `<div class="game-box"><p class="sub">ROUND ${i + 1} OF ${list.length}</p>${v}${name === "Badge Vault" && lv(false, false, true) ? typeBox : `<div class="guess-grid ${opts.length <= 6 ? "few" : ""}">${opts.map((o) => `<button class="choice" data-g="${o.v}" ${missed.includes(o.v) ? "disabled" : ""}>${esc(o.label)}</button>`).join("")}</div>`}<button class="btn ghost small" id="skip">Skip round</button></div>`,
          bind() {
            /* show the effect first, then move on */
            const reply = (patch) => {
              gs.locked = true;
              setTimeout(() => {
                gs.locked = false;
                if (H.gs() !== gs) return;
                H.myWrite(patch);
                H.later(150);
              }, 600);
            };
            app.querySelectorAll("[data-g]").forEach(
              (b) =>
                (b.onclick = () => {
                  if (gs.locked) return;
                  const c = +b.dataset.g;
                  answerEffect(c === ans, b);
                  reply(c === ans ? { ["d/" + i]: H.now() - gs.start[i] } : { [`m/${i}/${c}`]: 1, ...(lv(false, false, missed.length + 1 >= ({ "Zoomed In": 3, "Member-dle": 5, "One-Second Song": 2 }[name] || 1)) ? { ["d/" + i]: -1 } : {}) });
                }),
            );
            bindType(app, gs, i, (text, button) => {
              if (gs.locked) return;
              const c = same(text, opts.find((o) => o.v === ans).label) ? ans : -1;
              answerEffect(c === ans, button);
              reply(c === ans ? { ["d/" + i]: H.now() - gs.start[i] } : { [`m/${i}/${c}`]: 1, ["d/" + i]: -1 });
            });
            app.querySelector("#skip").onclick = () => {
              if (gs.locked) return;
              H.myWrite({ ["d/" + i]: -1 });
              H.later(150);
            };
            app
              .querySelector("[data-clip]")
              ?.addEventListener("click", (e) => playClip(e.target.dataset.clip, +e.target.dataset.sec));
            app.querySelector("#hint")?.addEventListener("click", () => {
              H.myWrite({ ["h/" + i]: hints + 1 });
              H.later(150);
            });
          },
        };
      },
      host(g, ps) {
        const n = H.arr(g.cfg.rounds).length;
        if ((ps.length && ps.every((p) => stats(g, p).done >= n)) || H.timeUp(g)) H.resolveNow();
      },
      resolve(g, ps) {
        const sorted = [...ps].sort((a, b) => {
            const x = stats(g, a),
              y = stats(g, b);
            return y.ok - x.ok || x.cost - y.cost || x.ms - y.ms;
          }),
          aw = H.top3(sorted, (p) => stats(g, p).ok > 0);
        return H.finish(
          aw[sorted[0]?.uid] ? `${sorted[0].name} wins ${name}!` : "Nobody got one right.",
          aw,
          sorted.map((p) => {
            const s = stats(g, p);
            return H.mkLine(p, `${s.ok} correct · ${s.cost} hints/misses${aw[p.uid] ? ` · ${aw[p.uid]} 🏅` : ""}`);
          }),
        );
      },
    };
  }
  const five = (ids) => shuffle(ids).slice(0, 5);
  const pics = () => five(M.map((m) => m.id)).map((id) => ({ show: { id }, ans: id }));
  const info = (a, g) => {
    const x = M[a - 1],
      y = M[g - 1],
      cell = (ok, h) => `<td class="${ok ? "hit" : ""}">${h}</td>`,
      arrow = (t, u) => (t === u ? "" : `<b>${t > u ? "▲ higher" : "▼ lower"}</b>`),
      shared = Object.keys(UNITS).filter((u) => UNITS[u].includes(a) && UNITS[u].includes(g));
    return `<tr><th>${y.n}</th>${cell(a === g, `S${g} ${arrow(a, g)}`)}${cell(age(a) === age(g), `${y.d[2]}/${y.d[1]}/${y.d[0]} ${age(a) === age(g) ? "" : `<b>${age(a) > age(g) ? "▲ born later" : "▼ born earlier"}</b>`}`)}${cell(x.c === y.c, y.c)}${cell(shared.length, shared.join(", ") || "No shared unit")}</tr>`;
  };
  const names = (ids) => ids.map((id) => ({ v: id, label: M[id - 1].n }));
  const DIMS = [
    ["Sun", [2, 4, 5, 15, 16, 21]],
    ["Moon", [9, 14, 17, 20, 22, 24]],
    ["Neptune", [1, 7, 10, 11, 13, 23]],
    ["Zenith", [3, 6, 8, 12, 18, 19]],
  ];
  const UNITS = {
    "Acid Angel from Asia": [2, 5, 7, 8],
    "+(KR)ystal Eyes": [1, 3, 4, 6],
    LOVElution: [1, 2, 8, 9, 10, 13, 14, 15],
    EVOLution: [3, 4, 5, 6, 7, 11, 12, 16],
    NXT: [17, 18, 19, 20],
    Aria: [3, 4, 9, 10, 13],
    Glow: [21, 22, 23, 24],
  };
  const all = M.map((m) => m.id),
    age = (id) => M[id - 1].d[0] * 10000 + M[id - 1].d[1] * 100 + M[id - 1].d[2];
  const unit = make({
    name: "Unit Impostor",
    icon: "🕵️",
    how: "Three members belong to the unit, one does not. Find the impostor.",
    secs: 120,
    rounds: async () =>
      shuffle(Object.keys(UNITS))
        .slice(0, 5)
        .map((u) => {
          const out = shuffle(all.filter((i) => !UNITS[u].includes(i)))[0];
          return { show: { u, opts: names(shuffle([...shuffle(UNITS[u]).slice(0, lv(3, 3, 5)), out])) }, ans: out };
        }),
    media: (r) => `<h3>Who is not in ${esc(r.u)}?</h3>`,
  });
  const elder = make({
    name: "Haus Elder",
    icon: "🎂",
    how: "Tap the oldest member.",
    secs: 90,
    rounds: async () =>
      [1, 2, 3, 4, 5].map(() => {
        const ids = [];
        for (const i of shuffle(all)) {
          if (ids.length < lv(4, 4, 6) && !ids.some((j) => age(j) === age(i))) ids.push(i);
        }
        return { show: { opts: names(ids) }, ans: ids.reduce((a, b) => (age(b) < age(a) ? b : a)) };
      }),
    media: () => `<h3>Who is the oldest?</h3>`,
  });
  function textGame(name, icon, how, bank) {
    return make({
      name,
      icon,
      how,
      secs: 210,
      rounds: async () =>
        shuffle(bank)
          .slice(0, 10)
          .map(([q, ...o]) => {
            /* hard: top up to 6 choices with answers of the same kind */
            const kind = bank === NONSENSE ? bank.map((b) => b[1]) : KINDS.find((k) => k.includes(o[0]));
            if (lv(false, false, true) && kind)
              o = [...o, ...shuffle([...new Set(kind)].filter((x) => !o.includes(x))).slice(0, 6 - o.length)];
            const m = shuffle(o);
            return { show: { q, opts: m.map((label, v) => ({ v, label })) }, ans: m.indexOf(o[0]) };
          }),
      media: (r) => `<h3>${esc(r.q)}</h3>`,
    });
  }
  /* Dimension Sort: drag all 24 members into the four dimensions (mouse, pen or touch; tap-then-tap also works) */
  const dimOf = (id) => DIMS.findIndex((d) => d[1].includes(id)) + 1;
  const placed = (uid) => Object.fromEntries(ent((H.playOf(uid) || {}).p));
  const dimScore = (uid) => Object.entries(placed(uid)).filter(([id, b]) => dimOf(+id) === b).length;
  const dimension = {
    name: "Dimension Sort",
    icon: "🪐",
    mode: "Everyone for themselves",
    how: [
      "Drag all 24 members into Sun, Moon, Neptune or Zenith. You can also tap a member, then tap a box.",
      "You can move members around until you press Submit.",
      "Most correct wins. Ties go to whoever submitted first.",
      "Top 3 win 3, 2 and 1 badges.",
    ],
    init: () => ({}),
    setup() {
      return { secs: 180, cfg: { order: shuffle(all) }, secret: {} };
    },
    render(g) {
      const gs = H.gs(),
        me = H.playOf(H.uid()) || {};
      if (me.done)
        return {
          html: `<div class="game-box"><h3>Submitted</h3><p class="sub">Waiting for the others…</p></div>`,
          bind() {},
        };
      const p = placed(H.uid()),
        order = H.arr(g.cfg.order),
        count = Object.keys(p).length;
      const chip = (id) =>
        `<button class="dim-chip ${gs.pick === id ? "picked" : ""}" data-m="${id}"><img src="${H.memberImg(id)}" alt="" draggable="false"><span>${M[id - 1].n}</span></button>`;
      return {
        html: `<div class="game-box dim-game"><p class="sub">${count} of 24 placed</p><div class="dim-pool" data-bin="0">${
          order
            .filter((id) => !p[id])
            .map(chip)
            .join("") || "All placed!"
        }</div><div class="dim-bins">${DIMS.map(
          (d, i) =>
            `<div class="dim-bin" data-bin="${i + 1}"><h3>${d[0]} <small>${order.filter((id) => p[id] === i + 1).length}</small></h3><div>${order
              .filter((id) => p[id] === i + 1)
              .map(chip)
              .join("")}</div></div>`,
        ).join(
          "",
        )}</div><button class="btn primary" id="dimSubmit" ${count < 24 ? "disabled" : ""}>Submit</button></div>`,
        bind() {
          const root = app.querySelector(".dim-game");
          app.querySelector("#dimSubmit").onclick = () => H.myWrite({ done: H.now() });
          const place = (id, bin) => {
            gs.pick = null;
            H.myWrite({ ["p/" + id]: bin || null });
            H.later(0);
          };
          root.onpointerdown = (e) => {
            if (e.button > 0 || gs.dragging) return;
            const chipEl = e.target.closest("[data-m]"),
              bin = e.target.closest("[data-bin]"),
              id = chipEl ? +chipEl.dataset.m : null;
            const x0 = e.clientX,
              y0 = e.clientY,
              pid = e.pointerId,
              stop = new AbortController();
            let ghost = null,
              x = x0,
              y = y0,
              raf = 0;
            const under = () => document.elementFromPoint(x, y)?.closest("[data-bin]");
            const mark = (el) =>
              app.querySelectorAll("[data-bin]").forEach((n) => n.classList.toggle("over", n === el));
            /* scroll the page while dragging near the top or bottom of the screen */
            const scroll = () => {
              if (y < 70) window.scrollBy(0, -10);
              else if (y > window.innerHeight - 70) window.scrollBy(0, 10);
              if (ghost) mark(under());
              raf = requestAnimationFrame(scroll);
            };
            const end = () => {
              stop.abort();
              cancelAnimationFrame(raf);
              ghost?.remove();
              gs.dragging = false;
              mark(null);
            };
            gs.dragging = true;
            addEventListener(
              "pointermove",
              (ev) => {
                if (ev.pointerId !== pid) return;
                x = ev.clientX;
                y = ev.clientY;
                if (!ghost && id && Math.hypot(x - x0, y - y0) > 6) {
                  ghost = document.createElement("img");
                  ghost.className = "dim-ghost";
                  ghost.src = H.memberImg(id);
                  document.body.append(ghost);
                  raf = requestAnimationFrame(scroll);
                }
                if (ghost) {
                  ghost.style.left = x + "px";
                  ghost.style.top = y + "px";
                }
              },
              { signal: stop.signal },
            );
            addEventListener(
              "pointerup",
              (ev) => {
                if (ev.pointerId !== pid) return;
                x = ev.clientX;
                y = ev.clientY;
                const dragged = !!ghost,
                  target = dragged ? under() : bin;
                end();
                if (!root.isConnected) return;
                if (dragged) {
                  if (target) place(id, +target.dataset.bin);
                } else if (id) {
                  gs.pick = gs.pick === id ? null : id;
                  app
                    .querySelectorAll("[data-m]")
                    .forEach((n) => n.classList.toggle("picked", +n.dataset.m === gs.pick));
                } else if (gs.pick && target) place(gs.pick, +target.dataset.bin);
              },
              { signal: stop.signal },
            );
            addEventListener(
              "pointercancel",
              (ev) => {
                if (ev.pointerId === pid) end();
              },
              { signal: stop.signal },
            );
          };
        },
      };
    },
    host(g, ps) {
      if ((ps.length && ps.every((p) => (H.playOf(p.uid) || {}).done)) || H.timeUp(g)) H.resolveNow();
    },
    resolve(g, ps) {
      return rank(
        ps,
        (p) => dimScore(p.uid),
        (p) => `${dimScore(p.uid)} of 24 correct`,
        (a, b) => time(a.uid) - time(b.uid),
      );
    },
  };

  /* Lyric games: the lines come from lyrics.js, which you fill in yourself */
  function lyricGame({ name, icon, how, kind }) {
    const score = (g, uid) => {
      const a = H.arr(g.secret.answers);
      return ent((H.playOf(uid) || {}).ans).filter(([i, v]) => a[+i] === v).length;
    };
    const answered = (uid) => ent((H.playOf(uid) || {}).ans).length;
    return {
      name,
      icon,
      mode: "Everyone plays at once",
      how: [
        how,
        "4 choices and one try per question.",
        "Most correct wins. Ties go to the faster player.",
        "Top 3 win 3, 2 and 1 badges.",
      ],
      init: () => ({}),
      async setup() {
        const r = await lyricRounds(kind, shuffle);
        if (!r.length) throw new Error("Add more songs to lyrics.js to play this game.");
        return {
          secs: 150,
          cfg: { rounds: r.map((x) => ({ line: x.line, song: x.song, opts: x.opts })) },
          secret: { answers: r.map((x) => x.ans) },
        };
      },
      render(g) {
        const gs = H.gs(),
          list = H.arr(g.cfg.rounds),
          i = answered(H.uid()),
          fb = gs.fb && H.now() < gs.fb.until ? gs.fb : null,
          q = list[i];
        let h = `<div class="game-box">${fb ? `<div class="feedback ${fb.ok ? "good" : "bad"}">${fb.ok ? "✅ Correct!" : "❌ Answer: " + esc(fb.right)}</div>` : ""}`;
        if (!q)
          h += `<h3>All done!</h3><p class="sub">${score(g, H.uid())} of ${list.length} correct. Waiting for the others…</p>`;
        else
          h += `<p class="sub">QUESTION ${i + 1} OF ${list.length}</p>${q.song ? `<p class="mode-pill">${esc(q.song)}</p>` : ""}<div class="math-q lyric">${esc(q.line).replace(/\n/g, "<br>")}</div><p class="sub">${kind === "next" ? "What comes next?" : "Which song is this?"}</p><div class="choice-grid lyric-choices">${H.arr(
            q.opts,
          )
            .map((o, k) => `<button class="choice" data-ly="${k}">${esc(o)}</button>`)
            .join("")}</div>`;
        return {
          html: h + `</div>`,
          bind() {
            app.querySelectorAll("[data-ly]").forEach(
              (b) =>
                (b.onclick = () => {
                  if (gs.locked || answered(H.uid()) > i) return;
                  const k = +b.dataset.ly,
                    right = H.arr(g.secret.answers)[i],
                    at = H.now();
                  gs.locked = true;
                  answerEffect(k === right, b, app.querySelector(`[data-ly="${right}"]`));
                  setTimeout(() => {
                    gs.locked = false;
                    if (H.gs() !== gs) return;
                    gs.fb = { ok: k === right, right: H.arr(q.opts)[right], until: H.now() + 1800 };
                    H.myWrite({ ["ans/" + i]: k, last: at });
                    H.later(1850);
                  }, 600);
                }),
            );
          },
        };
      },
      host(g, ps) {
        const n = H.arr(g.cfg.rounds).length;
        if ((ps.length && ps.every((p) => answered(p.uid) >= n)) || H.timeUp(g)) H.resolveNow();
      },
      resolve(g, ps) {
        const n = H.arr(g.cfg.rounds).length,
          last = (p) => (H.playOf(p.uid) || {}).last || Infinity;
        return rank(
          ps,
          (p) => score(g, p.uid),
          (p) => `${score(g, p.uid)} of ${n} correct`,
          (a, b) => last(a) - last(b),
        );
      },
    };
  }
  const picks = (g, uid) => (H.playOf(uid) || {}).g || {};
  const gravity = {
    name: "Grand Gravity",
    icon: "🗳️",
    mode: "Everyone votes",
    how: [
      "Five votes. Pick the member you think MOST players will pick.",
      "You score when your vote matches the majority.",
      "Top 3 win 3, 2 and 1 badges.",
    ],
    init: () => ({}),
    setup() {
      const p = shuffle(all);
      return { secs: 90, cfg: { pairs: [0, 1, 2, 3, 4].map((i) => [p[i * 2], p[i * 2 + 1]]) }, secret: {} };
    },
    render(g) {
      const i = ent(picks(g, H.uid())).length,
        pair = H.arr(g.cfg.pairs)[i];
      return {
        html: `<div class="game-box">${pair ? `<p class="sub">VOTE ${i + 1} OF 5</p><h3>Who gets the Gravity?</h3><div class="guess-grid few">${pair.map((id) => `<button class="choice" data-v="${id}"><img class="vote-pic" src="${H.memberImg(id)}" alt="">${M[id - 1].n}</button>`).join("")}</div>` : `<h3>Votes are in</h3><p class="sub">Waiting for the others…</p>`}</div>`,
        bind() {
          app.querySelectorAll("[data-v]").forEach(
            (b) =>
              (b.onclick = () => {
                H.myWrite({ ["g/" + i]: +b.dataset.v });
                H.later(150);
              }),
          );
        },
      };
    },
    host(g, ps) {
      if ((ps.length && ps.every((p) => ent(picks(g, p.uid)).length >= 5)) || H.timeUp(g)) H.resolveNow();
    },
    resolve(g, ps) {
      const sc = {};
      H.arr(g.cfg.pairs).forEach((pair, i) => {
        const n = pair.map((id) => ps.filter((p) => picks(g, p.uid)[i] === id).length);
        ps.forEach((p) => {
          const k = pair.indexOf(picks(g, p.uid)[i]);
          if (k >= 0 && n[k] === Math.max(...n) && n[k] > 1) sc[p.uid] = (sc[p.uid] || 0) + 1;
        });
      });
      return rank(
        ps,
        (p) => sc[p.uid] || 0,
        (p) => `${sc[p.uid] || 0} of 5 with the majority`,
      );
    },
  };
  const found = (uid) => ent((H.playOf(uid) || {}).f).length,
    time = (uid) => (H.playOf(uid) || {}).done || Infinity;
  const objekt = {
    name: "Objekt Match",
    icon: "🃏",
    mode: "Everyone for themselves",
    how: [
      "Flip two Objekt cards to find the same member. There are 8 pairs. The two cards can be different objekts, even from different seasons.",
      "Most pairs wins. Ties go to whoever finished first.",
      "Top 3 win 3, 2 and 1 badges.",
    ],
    init: () => ({}),
    async setup() {
      const lib = await objektLibrary(),
        ids = shuffle(all).slice(0, lv(6, 8, 10));
      return {
        secs: 120,
        cfg: { cards: shuffle(ids.flatMap((id) => pickPair(id, lib[id] || [], shuffle))) },
        secret: {},
      };
    },
    render(g) {
      const gs = H.gs(),
        open = (gs.open = gs.open || []),
        f = (H.playOf(H.uid()) || {}).f || {},
        cards = H.arr(g.cfg.cards);
      return {
        html: `<div class="game-box"><p class="sub">${found(H.uid())} of ${g.cfg.cards.length / 2} pairs</p><div class="objekts">${cards
          .map((c, i) => {
            const id = c.m,
              up = f["m" + id] || open.includes(i);
            return `<button data-c="${i}" ${up ? "disabled" : ""}>${up ? `<img src="${esc(encodeURI(c.src || `assets/objekts/s${id}.jpg`))}" onerror="this.onerror=null;this.src='${H.memberImg(id)}'" alt="${M[id - 1].n}"><em>${M[id - 1].n}${c.tag ? " · " + esc(c.tag) : ""}</em>` : "tripleS"}</button>`;
          })
          .join("")}</div></div>`,
        bind() {
          app.querySelectorAll("[data-c]").forEach(
            (b) =>
              (b.onclick = () => {
                if (open.length > 1) return;
                open.push(+b.dataset.c);
                if (open.length === 2) {
                  const [x, y] = open.map((i) => cards[i].m);
                  if (x === y) {
                    open.length = 0;
                    H.myWrite({ ["f/m" + x]: 1, ...(found(H.uid()) >= g.cfg.cards.length / 2 - 1 ? { done: H.now() } : {}) });
                  } else
                    setTimeout(() => {
                      open.length = 0;
                      H.later(0);
                    }, 900);
                }
                H.later(0);
              }),
          );
        },
      };
    },
    host(g, ps) {
      if ((ps.length && ps.every((p) => found(p.uid) >= g.cfg.cards.length / 2)) || H.timeUp(g)) H.resolveNow();
    },
    resolve(g, ps) {
      return rank(
        ps,
        (p) => found(p.uid),
        (p) => `${found(p.uid)} of ${g.cfg.cards.length / 2} pairs`,
        (a, b) => time(a.uid) - time(b.uid),
      );
    },
  };
  function rank(ps, score, text, tie = () => 0) {
    const sorted = [...ps].sort((a, b) => score(b) - score(a) || tie(a, b)),
      aw = H.top3(sorted, (p) => score(p) > 0);
    return H.finish(
      aw[sorted[0]?.uid] ? `${sorted[0].name} comes first!` : "Nobody scored.",
      aw,
      sorted.map((p) => H.mkLine(p, `${text(p)}${aw[p.uid] ? ` · ${aw[p.uid]} 🏅` : ""}`)),
    );
  }
  /* extra tripleS Quiz questions; the first option is always the right one */
  const tripleQuestions = () => {
    const out = [],
      name = (id) => M[id - 1].n,
      others = (ids) => shuffle(all.filter((i) => !ids.includes(i))).slice(0, 3);
    const ask = (q, right, wrong) => out.push({ q, o: [right, ...wrong], a: 0 });
    for (const id of shuffle(all).slice(0, 8)) ask(`Which member is S${id}?`, name(id), others([id]).map(name));
    for (const id of shuffle(all).slice(0, 8))
      ask(
        `What is ${name(id)}'s S number?`,
        `S${id}`,
        others([id]).map((i) => `S${i}`),
      );
    for (const id of shuffle(all).slice(0, 6)) {
      const right = dimOf(id) - 1;
      ask(
        `Which msnz dimension is ${name(id)} in?`,
        DIMS[right][0],
        DIMS.filter((_, i) => i !== right).map((x) => x[0]),
      );
    }
    for (const [unitName, ids] of Object.entries(UNITS)) {
      const id = shuffle(ids)[0];
      ask(`Which of these members is in ${unitName}?`, name(id), others(ids).map(name));
    }
    return out;
  };
  return {
    tripleQuestions,
    dimension,
    unit,
    elder,
    gravity,
    objekt,
    lyric: lyricGame({ name: "Guess the Lyrics", icon: "🎤", kind: "guess", how: "Read a line and name the song." }),
    next: lyricGame({
      name: "What Comes Next",
      icon: "⏭️",
      kind: "next",
      how: "You see the song name and a line. Pick the line that comes after it.",
    }),
    gg: textGame("Girl Group Quiz", "💃", "K-pop girl group general knowledge.", GG),
    nonsense: textGame("Nonsense Quiz", "🤪", "Silly riddles. Think sideways.", NONSENSE),
    vault: make({
      name: "Badge Vault",
      icon: "🔐",
      how: "Each box has a colour and a member. Her S number says which letter of the colour to take. Spell the passcode.",
      secs: 240,
      rounds: async () =>
        shuffle(Object.keys(VAULT))
          .slice(0, 4)
          .map((word) => {
            const boxes = [...word].map((ch) => {
              const c = shuffle(
                COLOURS.flatMap(([n, hex]) => [...n].map((l, i) => ({ n, hex, l, id: i + 1 }))).filter(
                  (o) => o.l === ch && o.id <= 24,
                ),
              );
              return { n: c[0].n, hex: c[0].hex, id: c[0].id };
            });
            const words = shuffle([word, ...VAULT[word]]);
            return { show: { boxes, opts: words.map((w, i) => ({ v: i, label: w })) }, ans: words.indexOf(word) };
          }),
      media: (r) =>
        `<div class="vault">${H.arr(r.boxes)
          .map(
            (b) =>
              `<figure><figcaption>${b.n}</figcaption><div style="background:${b.hex}"><img src="${H.memberImg(b.id)}" alt="member"></div></figure>`,
          )
          .join("")}</div>`,
    }),
    zoom: make({
      name: "Zoomed In",
      icon: "🔍",
      how: "Name the member from a close-up. Each wrong guess zooms out.",
      rounds: async () => pics(),
      media: (r, { missed }) =>
        `<div class="zoom"><img src="${H.memberImg(r.id)}" style="transform:scale(${Math.max(1, lv(3, 6, 10) - missed.length)})" alt="mystery member"></div>`,
    }),
    info: make({
      name: "Member-dle",
      icon: "🧩",
      how: "Find the secret member. Arrows show whether the secret S number or birth date is higher or lower.",
      secs: 240,
      rounds: async () => pics().slice(0, 3),
      media: (r, { missed, ans }) =>
        `<div class="scroll"><table class="dle"><tr><th>Guess</th><th>S number</th><th>Birthday (D/M/Y)</th><th>Nationality</th><th>Same unit</th></tr>${missed.map((g) => info(ans, g)).join("")}</table></div>`,
    }),
    song: make({
      name: "One-Second Song",
      icon: "🎧",
      how: "You hear 1 second of a b-side. Each hint adds 5 more seconds.",
      secs: 200,
      rounds: async () => {
        const songs = await loadBsides();
        if (songs.length < 4) throw new Error("Song previews did not load. Check your connection and try again.");
        const ids = [...songs.keys()];
        return shuffle(ids)
          .slice(0, 5)
          .map((right) => {
            const wrong = shuffle(ids.filter((i) => i !== right)).slice(0, 3);
            const opts = shuffle([right, ...wrong]).map((i) => ({ v: i + 1, label: songs[i].title }));
            return { show: { url: songs[right].url, opts }, ans: right + 1 };
          });
      },
      media: (r, { hints }) => {
        const sec = lv(3, 1, 1) + 5 * hints;
        return `<button class="btn primary" data-clip="${r.url}" data-sec="${sec}">▶ Play ${sec}s</button> ${hints < lv(3, 3, 1) ? `<button class="btn soft" id="hint">Hint: +5s</button>` : ""}`;
      },
    }),
    voice: make({
      name: "Whose Voice?",
      icon: "🎙️",
      how: "Listen to a clip and name the member.",
      rounds: async () =>
        five(await findVoices()).map((id) => ({ show: { url: `assets/voices/s${id}.mp3` }, ans: id })),
      media: (r) => `<button class="btn primary" data-clip="${r.url}" data-sec="8">▶ Play voice</button>`,
    }),
    number: make({
      name: "S Number Rush",
      icon: "🔢",
      how: "See a member, tap their S number. Be quick.",
      secs: 90,
      options: () => M.map((m) => ({ v: m.id, label: "S" + m.id })),
      rounds: async () => pics(),
      media: (r) => `<div class="zoom"><img src="${H.memberImg(r.id)}" alt="member"></div>`,
    }),
  };
}