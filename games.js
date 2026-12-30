import { answerEffect } from "./fx.js";
import { level } from "./sfx.js";
import { lv, typeBox, bindType, same, fresh } from "./level.js";
// name | birth date | country
const M =
  `SeoYeon|2003-08-06|KR,HyeRin|2007-04-12|KR,JiWoo|2005-10-24|KR,ChaeYeon|2004-12-04|KR,YooYeon|2001-02-09|KR,SooMin|2007-10-03|KR,NaKyoung|2002-10-13|KR,YuBin|2005-02-03|KR,Kaede|2005-12-20|JP,DaHyun|2003-01-08|KR,Kotone|2004-03-10|JP,YeonJi|2008-01-08|KR,Nien|2003-06-02|TW,SoHyun|2002-10-13|KR,Xinyu|2002-05-25|CN,Mayu|2002-05-12|JP,Lynn|2006-04-12|JP,JooBin|2009-01-16|KR,HaYeon|2007-08-01|KR,ShiOn|2006-04-03|KR,ChaeWon|2007-05-02|KR,Sullin|2006-11-30|TH,SeoAh|2010-06-11|KR,JiYeon|2004-02-13|KR`
    .split(",")
    .map((s, i) => {
      const [n, d, c] = s.split("|");
      return { id: i + 1, n, c, d: d.split("-").map(Number) };
    });
export const NAMES = M.map((m) => m.n);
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
      /* an online picture: "S1|Atom01|https://..." (nothing to upload) */
      const [who, season, url] = String(file).split("|");
      if (/^https:\/\//i.test(url || "")) {
        const n = +who.replace(/\D/g, "");
        if (n >= 1 && n <= 24) (lib[n] = lib[n] || []).push({ src: url, tag: season });
        continue;
      }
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
/* one random objekt per member, used on both cards, so a match is the exact same picture */
function pickPair(id, list, shuffle) {
  const c = shuffle(list)[0],
    card = { m: id, src: c?.src || null, tag: c?.tag || null };
  return [card, { ...card }];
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
  ["What has keys but can't open a door?", "A piano", "A janitor", "A map", "A safe"],
  ["What gets wetter the more it dries?", "A towel", "The rain", "A sponge cake", "A fan"],
  ["What has a neck but no head?", "A bottle", "A giraffe", "A shirt stand", "A ghost"],
  ["What goes up but never comes down?", "Your age", "A balloon", "The rain", "A lift"],
  ["Which month has 28 days?", "All of them", "February", "None of them", "Only leap months"],
  ["What has hands but can't clap?", "A clock", "A statue", "A crab", "A glove"],
  ["What can you catch but not throw?", "A cold", "A ball", "A fish", "A frisbee"],
  ["What has teeth but never eats?", "A comb", "A shark", "A dentist", "A zombie"],
  ["What can travel the world while staying in a corner?", "A stamp", "A pilot", "A spider", "A satellite"],
  ["What has one eye but can't see?", "A needle", "A pirate", "A camera lid", "A potato chip"],
  ["What gets bigger the more you take away?", "A hole", "A debt", "A cake", "A shadow"],
  ["What belongs to you but others use it more?", "Your name", "Your phone", "Your money", "Your charger"],
  ["What has legs but can't walk?", "A table", "A baby bird", "A snake", "A worm"],
  ["What has many holes but still holds water?", "A sponge", "A net", "A bucket", "A strainer"],
  ["What breaks as soon as you say its name?", "Silence", "A promise", "A glass", "A record"],
  ["What goes up when rain comes down?", "An umbrella", "A river fish", "A cloud", "A raincoat price"],
  ["What has cities but no houses?", "A map", "A desert", "A dream", "The moon"],
  ["What can you hold without touching it?", "Your breath", "A ghost", "A shadow", "A laser"],
  ["What has a head and a tail but no body?", "A coin", "A snake", "A comet", "A tadpole"],
  ["What is always in front of you but can't be seen?", "The future", "Your nose", "The wind", "A window"],
  ["What kind of room has no doors or windows?", "A mushroom", "A bathroom", "A darkroom", "A classroom"],
  ["What has an ear but cannot hear?", "Corn", "A statue", "A teapot", "A wall"],
  ["What has branches but no leaves or fruit?", "A bank", "A cactus", "A library card", "A river rock"],
  ["What begins with T, ends with T and has T in it?", "A teapot", "A tent", "A toast", "A ticket"],
  ["What can't be used until it is broken?", "An egg", "A pencil", "A phone", "A seal stamp"],
  ["What has a bed but never sleeps?", "A river", "A hotel", "A baby", "A truck stop"],
  ["What has words but never speaks?", "A book", "A parrot", "A mime", "A radio"],
  ["What can fill a room but takes up no space?", "Light", "Furniture", "Water", "A crowd"],
  ["What runs but never walks?", "Water", "A marathoner", "A cheetah", "A robot"],
  ["What has four wheels and flies?", "A garbage truck", "An airplane", "A skateboard", "A drone"],
  ["How many months have 28 days?", "12", "1", "2", "6"],
  ["What weighs more: a kilo of feathers or a kilo of rocks?", "They weigh the same", "The rocks", "The feathers", "Depends on the bird"],
  ["What comes once in a minute, twice in a moment, never in a thousand years?", "The letter M", "The second hand", "A heartbeat", "A full moon"],
  ["What has a thumb and four fingers but is not alive?", "A glove", "A hand fan", "A mannequin foot", "A fork"],
  ["What goes through towns and hills but never moves?", "A road", "A train", "The wind", "A bus"],
  ["What is so fragile that saying it breaks it?", "Silence", "A secret", "A bubble", "An echo"],
  ["What can you break without touching it?", "A promise", "A window", "A stick", "A plate"],
  ["What gets shorter as it gets older?", "A candle", "A tree", "A shadow at noon", "A river"],
  ["What has a ring but no finger?", "A telephone", "A bride", "A tree stump", "A boxer"],
  ["What has an eye but lives in the sea air?", "A storm", "A lighthouse", "A seagull", "A sailor"],
  ["What has stripes and goes up and down?", "A barcode on a lift", "A tiger on stairs", "A flag", "A zebra crossing"],
  ["What can you serve but never eat?", "A tennis ball", "A salad", "A cake", "Soup"],
  ["What word is spelled wrong in every dictionary?", "Wrong", "Dictionary", "Rhythm", "Misspell"],
  ["What two things can you never eat for breakfast?", "Lunch and dinner", "Rice and soup", "Eggs and bread", "Salt and pepper"],
  ["If a red house is made of red bricks, what is a greenhouse made of?", "Glass", "Green bricks", "Leaves", "Green wood"],
  ["Where does today come before yesterday?", "In a dictionary", "In Australia", "On a plane", "In a time zone"],
  ["What is at the end of a rainbow?", "The letter W", "A pot of gold", "The sun", "A leprechaun"],
  ["What kind of band never plays music?", "A rubber band", "A rock band", "A marching band", "A boy band"],
  ["What building has the most stories?", "A library", "A skyscraper", "A hotel", "A castle"],
  ["What has a tongue but cannot taste?", "A shoe", "A frog statue", "A bell tower", "A robot"],
  ["What goes up and down without moving?", "Stairs", "A lift", "A yo-yo", "A seesaw"],
  ["Which letter holds a lot of water?", "C", "H", "O", "W"],
  ["What has 13 hearts but no organs?", "A deck of cards", "A hospital", "A wedding", "A flower bed"],
  ["What can you put in a bucket to make it lighter?", "A hole", "Feathers", "Air", "A balloon"],
  ["What is black when clean and white when dirty?", "A blackboard", "A sheep", "A tyre", "A panda"],
  ["What has a spine but no bones?", "A book", "A jellyfish", "A worm", "A sofa"],
  ["What gets thrown out when needed and taken back when not?", "An anchor", "A net bag", "A boomerang", "Rubbish"],
  ["What has one head, one foot and four legs?", "A bed", "A dog", "A chair", "A monster"],
  ["What can you keep after giving it to someone?", "Your word", "A gift", "A loan", "A ticket"],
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
const VAULT_WORDS = `WINE WIRE WIND WING STAR STAY STIR SEAT MOON MOOD NOON LOVE LIVE LONE WAVE WARE RISE RIDE ROSE NEON NEAT IDOL SONG SING RING KING GOLD GLOW SNOW SHOW SLOW BLOW LAMP LIMP PINE PILE MILE MILD WILD WILL HALL BALL BELL BEAT BEAR DEAR PEAR PEAL MEAL MEAT HEAT HEART EARTH DREAM CREAM SWEET SWEAT LIGHT NIGHT SIGHT MIGHT RIGHT TIGER TIMER PEARL PETAL METAL MEDAL PIANO PLANT PLANE PLATE SLATE STATE STAGE SHINE SPINE SMILE SMALL STONE STORE STORM OCEAN DANCE LUNAR SOLAR ORBIT MUSIC VOICE QUEEN ROBOT RIVER LEMON MELON MANGO SUGAR HONEY ANGEL DEVIL HOUSE MOUSE HORSE TRAIN BRAIN GRAIN`.split(" ");

const KINDS = [
  ["NewJeans", "aespa", "IVE", "(G)I-DLE", "Red Velvet", "Girls' Generation", "TWICE", "BLACKPINK", "ITZY", "NMIXX", "Wonder Girls", "2NE1", "GFRIEND", "Oh My Girl", "ILLIT", "BABYMONSTER"],
  ["ReVeluv", "FEARNOT", "DIVE", "MIDZY", "MOOMOO", "SONE", "ONCE", "BLINK", "MY"],
  ["Produce 48", "Girls Planet 999", "Produce 101", "Sixteen", "Idol School", "R U Next?", "I-LAND"],
  ["YG", "SM", "JYP", "HYBE", "Cube", "Starship"],
];
/* group | fandom | company | debut song | debut year */
const GROUPS = `TWICE|ONCE|JYP|Like Ooh-Ahh|2015
BLACKPINK|BLINK|YG|BOOMBAYAH|2016
Red Velvet|ReVeluv|SM|Happiness|2014
Girls' Generation|SONE|SM|Into the New World|2007
aespa|MY|SM|Black Mamba|2020
IVE|DIVE|Starship|ELEVEN|2021
LE SSERAFIM|FEARNOT|Source Music|FEARLESS|2022
NewJeans|Bunnies|ADOR|Attention|2022
ITZY|MIDZY|JYP|DALLA DALLA|2019
NMIXX|NSWER|JYP|O.O|2022
MAMAMOO|MooMoo|RBW|Mr. Ambiguous|2014
GFRIEND|Buddy|Source Music|Glass Bead|2015
OH MY GIRL|Miracle|WM|CUPID|2015
STAYC|SWITH|High Up|SO BAD|2020
Kep1er|Kep1ian|WAKEONE|WA DA DA|2022
ILLIT|GLLIT|Belift Lab|Magnetic|2024
KISS OF LIFE|KISSY|S2|Shhh|2023
2NE1|Blackjack|YG|Fire|2009
Wonder Girls|Wonderful|JYP|Irony|2007
(G)I-DLE|Neverland|Cube|LATATA|2018
Apink|Panda|A Cube|I Don't Know|2011`.split("\n").map((r) => r.split("|"));
/* question, right answer, wrong answers */
function girlGroupBank() {
  const mixed = (list) => [...list].sort(() => Math.random() - 0.5),
    n = lv(3, 3, 5),
    wrong = (col, right) => mixed([...new Set(GROUPS.map((g) => g[col]))].filter((x) => x !== right)).slice(0, n),
    row = (q, col, right) => [q, right, ...wrong(col, right)];
  const out = [...GG];
  for (const [name, fans, company, song, year] of GROUPS)
    out.push(
      row(`What is ${name}'s fandom called?`, 1, fans),
      row(`Which group's fandom is called ${fans}?`, 0, name),
      row(`Which company did ${name} debut under?`, 2, company),
      row(`What song did ${name} debut with?`, 3, song),
      row(`Which group debuted with "${song}"?`, 0, name),
      row(`In what year did ${name} debut?`, 4, year),
    );
  for (const a of GROUPS)
    for (const b of GROUPS)
      if (+a[4] < +b[4] && +b[4] - +a[4] <= 2) out.push([`Who debuted first: ${a[0]} or ${b[0]}?`, a[0], b[0], "Same year"]);
  return out;
}
/* a missing objekt file falls back to the portrait */
function portraitFallback(portrait) {
  document.addEventListener(
    "error",
    (e) => {
      const m = e.target.tagName === "IMG" && e.target.src.match(/assets\/objekts\/.*S(\d+)-/i);
      if (m) e.target.src = portrait(+m[1]);
    },
    true,
  );
}
export function guessGames(H) {
  let library = {};
  objektLibrary().then((l) => (library = l));
  portraitFallback(H.memberImg);
  /* a random objekt per member, kept for the whole round so redraws don't flicker */
  const art = (id) => {
    const list = library[id];
    if (!list?.length) return H.memberImg(id);
    const cache = (H.gs().art = H.gs().art || {});
    return (cache[id] = cache[id] || encodeURI(list[Math.floor(Math.random() * list.length)].src));
  };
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
  function make({ name, icon, how, secs = 180, rounds, options = memberOpts, media, review }) {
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
      recap(g) {
        const answers = H.arr(g.secret.answers),
          done = (H.playOf(H.uid()) || {}).d || {};
        return H.arr(g.cfg.rounds).map((r, i) => {
          const choices = r.opts ? H.arr(r.opts) : options(),
            label = choices.find((o) => o.v === answers[i])?.label || "";
          return {
            q: `Round ${i + 1}`,
            a: label,
            ...(review ? review(r, answers[i], label) : {}),
            ok: done[i] == null ? null : done[i] >= 0,
          };
        });
      },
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
          html: `<div class="game-box"><p class="sub">Round ${i + 1} of ${list.length}</p>${v}${name === "Badge Vault" && lv(false, false, true) ? typeBox : `<div class="guess-grid ${opts.length <= 6 ? "few" : ""}">${opts.map((o) => `<button class="choice" data-g="${o.v}" ${missed.includes(o.v) ? "disabled" : ""}>${esc(o.label)}</button>`).join("")}</div>`}<button class="btn ghost small" id="skip">Skip round</button></div>`,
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
  const pics = () => fresh(M.map((m) => m.id), (id) => "face " + id, 5, shuffle).map((id) => ({ show: { id }, ans: id }));
  const info = (a, g) => {
    const x = M[a - 1],
      y = M[g - 1],
      cell = (ok, label, h) => `<td class="${ok ? "hit" : ""}" data-k="${label}">${h}</td>`,
      arrow = (t, u) => (t === u ? "" : `<b>${t > u ? "▲ higher" : "▼ lower"}</b>`),
      shared = Object.keys(UNITS).filter((u) => UNITS[u].includes(a) && UNITS[u].includes(g));
    return `<tr><th>${y.n}</th>${cell(a === g, "S number", `S${g} ${arrow(a, g)}`)}${cell(age(a) === age(g), "Birthday (D/M/Y)", `${y.d[2]}/${y.d[1]}/${y.d[0]} ${age(a) === age(g) ? "" : `<b>${age(a) > age(g) ? "▲ born later" : "▼ born earlier"}</b>`}`)}${cell(x.c === y.c, "Nationality", y.c)}${cell(shared.length, "Same unit", shared.join(", ") || "No shared unit")}</tr>`;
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
  const group = (u) => UNITS[u] || DIMS.find((d) => d[0] === u)[1];
  const unit = make({
    name: "Unit Impostor",
    icon: "🕵️",
    how: "Three members belong to the unit, one does not. Find the impostor.",
    secs: 120,
    rounds: async () =>
      shuffle([...Object.keys(UNITS), ...DIMS.map((d) => d[0])])
        .slice(0, 5)
        .map((u) => {
          const out = shuffle(all.filter((i) => !group(u).includes(i)))[0];
          return { show: { u, opts: names(shuffle([...shuffle(group(u)).slice(0, lv(3, 3, 5)), out])) }, ans: out };
        }),
    media: (r) => `<h3>Who is not in ${esc(r.u)}?</h3>`,
    review: (r) => ({ q: `Who is not in ${r.u}?` }),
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
    review: (r, ans, label) => {
      const [y, m, d] = M[ans - 1].d;
      return {
        q: `Oldest of ${H.arr(r.opts).map((o) => o.label).join(", ")}`,
        a: `${label}, born ${d}/${m}/${y}`,
      };
    },
  });
  function textGame(name, icon, how, bank) {
    return make({
      name,
      icon,
      how,
      secs: 210,
      rounds: async () =>
        fresh(typeof bank === "function" ? bank() : bank, (r) => r[0], 10, shuffle)
          .map(([q, ...o]) => {
            /* hard: top up to 6 choices with answers of the same kind */
            /* riddles only borrow answers when the question is about a thing and every choice is one */
            const thing = (x) => /^(a|an) /i.test(x),
              kind =
                bank === NONSENSE
                  ? /^What (?!kind)/.test(q) && o.every((x) => thing(x) || /^(the|your) /i.test(x)) && bank.map((b) => b[1]).filter(thing)
                  : KINDS.find((k) => k.includes(o[0]));
            if (lv(false, false, true) && kind && !o.some((x) => q.includes(x)))
              o = [...o, ...shuffle([...new Set(kind)].filter((x) => !o.includes(x))).slice(0, 6 - o.length)];
            const m = shuffle(o);
            return { show: { q, opts: m.map((label, v) => ({ v, label })) }, ans: m.indexOf(o[0]) };
          }),
      media: (r) => `<h3>${esc(r.q)}</h3>`,
      review: (r) => ({ q: r.q }),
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
        `<button class="dim-chip ${gs.pick === id ? "picked" : ""}" data-m="${id}"><img src="${art(id)}" alt="" draggable="false"><span>${M[id - 1].n}</span></button>`;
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
                  ghost.src = art(id);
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
      recap(g) {
        const right = H.arr(g.secret.answers),
          mine = (H.playOf(H.uid()) || {}).ans || {};
        return H.arr(g.cfg.rounds).map((r, i) => ({
          q: r.song ? `${r.song}: after “${r.line}”` : r.line,
          a: H.arr(r.opts)[right[i]],
          ok: mine[i] == null ? null : mine[i] === right[i],
        }));
      },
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
          h += `<p class="sub">Question ${i + 1} of ${list.length}</p>${q.song ? `<p class="mode-pill">${esc(q.song)}</p>` : ""}<div class="math-q lyric">${esc(q.line).replace(/\n/g, "<br>")}</div><p class="sub">${kind === "next" ? "What comes next?" : "Which song is this?"}</p><div class="choice-grid lyric-choices">${H.arr(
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
  /* COMO on the winning member -> points. Splitting is safer, going all in pays most */
  const pays = (como) => Math.round(Math.sqrt(como * 10));
  /* everyone's COMO for both members of vote i */
  const gravityTotals = (ps, i) =>
    ps.reduce(
      (t, p) => {
        const x = picks(null, p.uid)[i];
        if (x != null) [t.a, t.b, t.n] = [t.a + x, t.b + 10 - x, t.n + 1];
        return t;
      },
      { a: 0, b: 0, n: 0 },
    );
  /* my points for one vote. Fewer than two voters: no majority to predict */
  const gravityPoints = (t, x) => {
    if (x == null || t.n < 2) return 0;
    return pays(t.a > t.b ? x : t.b > t.a ? 10 - x : Math.max(x, 10 - x));
  };
  const gravity = {
    name: "Grand Gravity",
    icon: "🗳️",
    mode: "Everyone votes",
    how: [
      "Five votes. Split 10 COMO between two members, backing the one you think the room will back most.",
      "The member with more COMO from everyone wins. You score for the COMO you put on her.",
      "All 10 on the winner pays 10 points, but 0 if she loses. Splitting 5 and 5 pays 7 either way.",
      "Top 3 win 3, 2 and 1 badges.",
    ],
    init: () => ({}),
    recap(g) {
      return H.arr(g.cfg.pairs).map((pair, i) => {
        const t = gravityTotals(H.players(), i),
          x = picks(g, H.uid())[i],
          [a, b] = pair.map((id) => M[id - 1].n);
        return {
          q: `${a} or ${b}?`,
          a: `${a} ${t.a}, ${b} ${t.b}${x == null ? "" : ` · you put ${x} and ${10 - x} for ${gravityPoints(t, x)} points`}`,
          ok: x == null ? null : gravityPoints(t, x) >= 7,
        };
      });
    },
    setup() {
      const p = shuffle(all);
      return { secs: 120, cfg: { pairs: [0, 1, 2, 3, 4].map((i) => [p[i * 2], p[i * 2 + 1]]) }, secret: {} };
    },
    render(g) {
      const gs = H.gs(),
        i = ent(picks(g, H.uid())).length,
        pair = H.arr(g.cfg.pairs)[i];
      if (!pair)
        return {
          html: `<div class="game-box"><h3>Votes are in</h3><p class="sub">Waiting for the others…</p></div>`,
          bind() {},
        };
      if (gs.voteRound !== i) [gs.voteRound, gs.como] = [i, 5];
      const side = (id, como, step) =>
        `<div class="gravity-side"><img src="${art(id)}" alt=""><strong>${M[id - 1].n}</strong><b>${como} COMO</b><small>${pays(como)} points if she wins</small><button class="btn soft" data-como="${step}" ${como >= 10 ? "disabled" : ""} aria-label="One more COMO for ${M[id - 1].n}">+1</button></div>`;
      return {
        html: `<div class="game-box"><p class="sub">Vote ${i + 1} of 5</p><h3>Who gets the Gravity?</h3><div class="gravity">${side(pair[0], gs.como, 1)}${side(pair[1], 10 - gs.como, -1)}</div><button class="btn primary" id="castVote">Lock in ${gs.como} and ${10 - gs.como}</button></div>`,
        bind() {
          app.querySelectorAll("[data-como]").forEach(
            (b) =>
              (b.onclick = () => {
                gs.como = Math.min(10, Math.max(0, gs.como + +b.dataset.como));
                H.later(0);
              }),
          );
          app.querySelector("#castVote").onclick = () => {
            if (gs.locked) return;
            gs.locked = true;
            H.myWrite({ ["g/" + i]: gs.como }).then(() => {
              gs.locked = false;
              H.later(0);
            });
          };
        },
      };
    },
    host(g, ps) {
      if ((ps.length && ps.every((p) => ent(picks(g, p.uid)).length >= 5)) || H.timeUp(g)) H.resolveNow();
    },
    resolve(g, ps) {
      const sc = {};
      H.arr(g.cfg.pairs).forEach((pair, i) => {
        const t = gravityTotals(ps, i);
        ps.forEach((p) => (sc[p.uid] = (sc[p.uid] || 0) + gravityPoints(t, picks(g, p.uid)[i])));
      });
      return rank(
        ps,
        (p) => sc[p.uid] || 0,
        (p) => `${sc[p.uid] || 0} of 50 points`,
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
      "Flip two cards to find a matching pair: both show the same Objekt. There are 6 pairs on Easy, 8 on Normal and 10 on Hard.",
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
  /* Assemble!: pick every member of a unit or dimension */
  const teamPicks = (uid) => ent((H.playOf(uid) || {}).a);
  const picksOf = (text) => String(text).split(",").filter(Boolean).map(Number);
  const judge = (team, chosen) => {
    const right = chosen.filter((id) => team.includes(id)).length;
    return {
      right,
      wrong: chosen.length - right,
      missed: team.filter((id) => !chosen.includes(id)),
      points: Math.max(0, right - (chosen.length - right)),
    };
  };
  const teamScore = (g, uid) => {
    const teams = H.arr(g.secret.answers);
    return teamPicks(uid).reduce((n, [i, text]) => n + judge(picksOf(teams[+i]), picksOf(text)).points, 0);
  };
  const assemble = {
    name: "Assemble!",
    icon: "📣",
    mode: "Everyone plays at once",
    how: [
      "A unit or a dimension is called. Tap every member who belongs to it, then press Lock in.",
      "Each right member is +1 and each wrong member is -1. A round never goes below 0, and only locked rounds count.",
      "Easy has 3 rounds, Normal 4 and Hard 5. Hard doesn't tell you how many members to find.",
      "Most points wins. Ties go to whoever finished first. Top 3 win 3, 2 and 1 badges.",
    ],
    init: () => ({}),
    recap(g) {
      const teams = H.arr(g.secret.answers),
        mine = Object.fromEntries(teamPicks(H.uid()));
      return H.arr(g.cfg.rounds).map((r, i) => {
        const team = picksOf(teams[i]),
          result = mine[i] == null ? null : judge(team, picksOf(mine[i]));
        return {
          q: r.name,
          a: team.map((id) => M[id - 1].n).join(", "),
          ok: result ? !result.wrong && !result.missed.length : null,
        };
      });
    },
    setup() {
      let names = [...Object.keys(UNITS), ...DIMS.map((d) => d[0])];
      /* easy: the big units are left out */
      if (lv(true, false, false)) names = names.filter((n) => group(n).length <= 6);
      const called = fresh(names, (n) => "team " + n, lv(3, 4, 5), shuffle);
      return {
        secs: 150,
        cfg: { rounds: called.map((n) => ({ name: n, size: group(n).length, dim: !UNITS[n] })) },
        secret: { answers: called.map((n) => group(n).join(",")) },
      };
    },
    render(g) {
      const gs = H.gs(),
        list = H.arr(g.cfg.rounds),
        teams = H.arr(g.secret.answers),
        done = teamPicks(H.uid()),
        i = done.length,
        round = list[i];
      let recap = "";
      if (i) {
        const last = judge(picksOf(teams[i - 1]), picksOf(done[i - 1][1]));
        recap = `<p class="sub recap">${esc(list[i - 1].name)}: ${last.right} right, ${last.wrong} wrong${last.missed.length ? ` · missed ${last.missed.map((id) => M[id - 1].n).join(", ")}` : " · full lineup!"}</p>`;
      }
      if (!round)
        return {
          html: `<div class="game-box"><h3>All assembled</h3>${recap}<p class="sub">You scored ${teamScore(g, H.uid())} points. Waiting for the others…</p></div>`,
          bind() {},
        };
      if (gs.selRound !== i) [gs.selRound, gs.sel, gs.note] = [i, [], ""];
      const counted = !lv(false, false, true),
        sel = gs.sel;
      const count = counted ? `${sel.length} of ${round.size} picked` : `${sel.length} picked`;
      return {
        html: `<div class="game-box assemble"><p class="sub">Round ${i + 1} of ${list.length}</p>${recap}<h3>Assemble ${round.dim ? "the " + esc(round.name) + " dimension" : esc(round.name)}!</h3><p class="sub">${gs.note || (counted ? `Find all ${round.size} members.` : "Find every member. How many? You tell us.")}</p><div class="pick-grid">${M.map(
          (m) =>
            `<button class="pick ${sel.includes(m.id) ? "on" : ""}" data-pickm="${m.id}" aria-pressed="${sel.includes(m.id)}"><img src="${H.memberImg(m.id)}" alt=""><span>${m.n}</span></button>`,
        ).join(
          "",
        )}</div><div class="pick-bar"><span>${count}</span><button class="btn primary" id="lockTeam">${sel.length ? "Lock in" : "Skip round"}</button></div></div>`,
        bind() {
          app.querySelectorAll("[data-pickm]").forEach(
            (b) =>
              (b.onclick = () => {
                if (gs.locked) return;
                const id = +b.dataset.pickm,
                  at = sel.indexOf(id);
                gs.note = "";
                if (at >= 0) sel.splice(at, 1);
                else if (counted && sel.length >= round.size) gs.note = `You already have ${round.size}. Tap one to remove it.`;
                else sel.push(id);
                H.later(0);
              }),
          );
          const lock = app.querySelector("#lockTeam");
          lock.onclick = () => {
            if (gs.locked || teamPicks(H.uid()).length > i) return;
            gs.locked = true;
            const team = picksOf(teams[i]),
              result = judge(team, sel),
              at = H.now();
            answerEffect(!result.wrong && !result.missed.length, lock);
            setTimeout(() => {
              gs.locked = false;
              if (H.gs() !== gs) return;
              H.myWrite({ ["a/" + i]: sel.join(","), last: at });
              H.later(150);
            }, 600);
          };
        },
      };
    },
    host(g, ps) {
      const n = H.arr(g.cfg.rounds).length;
      if ((ps.length && ps.every((p) => teamPicks(p.uid).length >= n)) || H.timeUp(g)) H.resolveNow();
    },
    resolve(g, ps) {
      const n = H.arr(g.cfg.rounds).length,
        most = H.arr(g.secret.answers).reduce((sum, t) => sum + picksOf(t).length, 0),
        end = (p) => (teamPicks(p.uid).length >= n && (H.playOf(p.uid) || {}).last) || Number.MAX_SAFE_INTEGER;
      return rank(
        ps,
        (p) => teamScore(g, p.uid),
        (p) => `${teamScore(g, p.uid)} of ${most} points`,
        (a, b) => end(a) - end(b),
      );
    },
  };

  /* extra tripleS Quiz questions; the first option is always the right one */
  const tripleQuestions = () => {
    const out = [],
      name = (id) => M[id - 1].n,
      others = (ids) => shuffle(all.filter((i) => !ids.includes(i))).slice(0, 3);
    const ask = (q, right, wrong) => out.push({ q, o: [right, ...wrong], a: 0 });
    for (const id of all) ask(`Which member is S${id}?`, name(id), others([id]).map(name));
    for (const id of all)
      ask(
        `What is ${name(id)}'s S number?`,
        `S${id}`,
        others([id]).map((i) => `S${i}`),
      );
    for (const id of all) {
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
    const hard = hardQuestions();
    return lv(false, false, true) ? hard : [...out, ...hard.filter((x) => !/^(Add|How many)/.test(x.q))];
  };
  /* Hard: hundreds of questions worked out from the member list */
  const hardQuestions = () => {
    const out = [],
      MONTHS = "January February March April May June July August September October November December".split(" "),
      date = (m) => `${m.d[2]} ${MONTHS[m.d[1] - 1]} ${m.d[0]}`,
      born = (m) => m.d[0] * 10000 + m.d[1] * 100 + m.d[2],
      countries = { KR: "Korea", JP: "Japan", TW: "Taiwan", CN: "China", TH: "Thailand" };
    const name = (q, m) =>
      out.push({ q, o: [m.n, ...shuffle(M.filter((x) => x !== m)).slice(0, 3).map((x) => x.n)], a: 0 });
    const num = (q, n, p = "") => out.push({ q, o: [n, n + 1, n + 2, Math.max(0, n - 1)].map((x) => p + x), a: 0 });
    const byAge = [...M].sort((a, b) => born(a) - born(b));
    M.forEach((m) => {
      if (M.filter((x) => born(x) === born(m)).length === 1) {
        name(`Who was born on ${date(m)}?`, m);
        num(`What is the S number of the member born on ${date(m)}?`, m.id, "S");
      }
      if (M.filter((x) => x.c === m.c && x.d[0] === m.d[0]).length === 1)
        name(`Who is the only member from ${countries[m.c]} born in ${m.d[0]}?`, m);
    });
    /* "who is in both" puzzles: only pairs with exactly one right answer */
    const sets = [
      ...Object.entries(UNITS).map(([n, ids]) => ["unit", n, ids]),
      ...DIMS.map(([n, ids]) => ["msnz", `the ${n} dimension`, ids]),
      ...Object.entries(countries).map(([c, n]) => ["from", n, M.filter((m) => m.c === c).map((m) => m.id)]),
    ];
    sets.forEach(([kindA, a, idsA], i) =>
      sets.slice(i + 1).forEach(([kindB, b, idsB]) => {
        const both = idsA.filter((id) => idsB.includes(id));
        if (both.length !== 1 || (kindA === kindB && kindA !== "unit")) return;
        const right = M[both[0] - 1],
          wrong = [...shuffle(idsA.filter((id) => id !== right.id)), ...shuffle(all.filter((id) => !idsA.includes(id)))]
            .slice(0, 3)
            .map((id) => M[id - 1].n);
        const q =
          kindB === "from"
            ? `Who is the only member of ${a} from ${b}?`
            : `Who is the only member in both ${a} and ${b}?`;
        out.push({ q, o: [right.n, ...wrong], a: 0 });
      }),
    );
    return out;
  };
  return {
    tripleQuestions,
    dimensionOf: (id) => DIMS[dimOf(id) - 1][0],
    assemble,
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
    gg: textGame("Girl Group Quiz", "💃", "K-pop girl group general knowledge.", girlGroupBank),
    nonsense: textGame("Nonsense Quiz", "🤪", "Silly riddles. Think sideways.", NONSENSE),
    vault: make({
      name: "Badge Vault",
      icon: "🔐",
      how: "Each box has a colour and a member. Her S number says which letter of the colour to take. Spell the passcode.",
      secs: 240,
      rounds: async () =>
        fresh(
          /* only words that can be spelled from the colour names */
          VAULT_WORDS.filter((w) => [...w].every((ch) => COLOURS.some(([n]) => n.includes(ch)))),
          (w) => "vault " + w,
          4,
          shuffle,
        )
          .map((word) => {
            const boxes = [...word].map((ch) => {
              const c = shuffle(
                COLOURS.flatMap(([n, hex]) => [...n].map((l, i) => ({ n, hex, l, id: i + 1 }))).filter(
                  (o) => o.l === ch && o.id <= 24,
                ),
              );
              return { n: c[0].n, hex: c[0].hex, id: c[0].id };
            });
            const words = shuffle([
              word,
              /* the three words that look most like the answer */
              ...shuffle(VAULT_WORDS.filter((w) => w !== word && w.length === word.length))
                .sort((x, y) => [...y].filter((c, i) => c === word[i]).length - [...x].filter((c, i) => c === word[i]).length)
                .slice(0, lv(3, 3, 5)),
            ]);
            return { show: { boxes, opts: words.map((w, i) => ({ v: i, label: w })) }, ans: words.indexOf(word) };
          }),
      review: (r) => ({ q: `Boxes: ${H.arr(r.boxes).map((b) => b.n).join(", ")}` }),
      media: (r) =>
        `<div class="vault">${H.arr(r.boxes)
          .map(
            (b) =>
              `<figure><figcaption>${b.n}</figcaption><div style="background:${b.hex}"><span class="crop"><img src="${art(b.id)}" alt="member"></span></div></figure>`,
          )
          .join("")}</div>`,
    }),
    zoom: make({
      name: "Zoomed In",
      icon: "🔍",
      how: "Name the member from a close-up. Each wrong guess zooms out.",
      rounds: async () => pics(),
      review: (r) => ({ pic: H.memberImg(r.id) }),
      media: (r, { missed }) =>
        `<div class="zoom"><img src="${art(r.id)}" style="transform:scale(${Math.max(1, lv(3, 6, 10) - missed.length)})" alt="mystery member"></div>`,
    }),
    info: make({
      name: "Member-dle",
      icon: "🧩",
      how: "Find the secret member. Arrows show whether the secret S number or birth date is higher or lower.",
      secs: 240,
      rounds: async () => pics().slice(0, 3),
      review: (r) => ({ pic: H.memberImg(r.id) }),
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
        return fresh(ids, (i) => "song " + songs[i].title, 5, shuffle)
          .map((right) => {
            const wrong = shuffle(ids.filter((i) => i !== right)).slice(0, lv(3, 3, 5));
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
      review: (r) => ({ pic: H.memberImg(r.id) }),
      media: (r) => `<div class="zoom"><img src="${art(r.id)}" alt="member"></div>`,
    }),
  };
}