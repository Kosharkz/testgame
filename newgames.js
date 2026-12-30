/* Objekt Pull, Haus Rooms and COMO Auction */
import { lv } from "./level.js";
import { answerEffect } from "./fx.js";
import { OBJEKTS } from "./objekts.js";

export function newGames(H) {
  const { app, arr, ent, esc, shuffle } = H;
  const name = (id) => H.names[id - 1];
  const ids = () => H.names.map((_, i) => i + 1);
  /* one Objekt per member, kept for the whole round so redraws don't change it */
  function art(id) {
    const cache = (H.gs().art = H.gs().art || {});
    if (!cache[id]) {
      const list = OBJEKTS.filter((f) => new RegExp(`(^|/)S${id}-`, "i").test(f));
      cache[id] = list.length ? encodeURI(`assets/objekts/${list[Math.floor(Math.random() * list.length)]}`) : H.memberImg(id);
    }
    return cache[id];
  }
  const img = (id) => `<img src="${art(id)}" onerror="this.onerror=null;this.src='${H.memberImg(id)}'" alt="${name(id)}">`;
  const playerName = (uid) => esc(H.pOf(uid)?.name || "Player");
  function ranked(ps, score, text, tie, win) {
    const sorted = [...ps].sort((a, b) => score(b) - score(a) || tie(a, b)),
      aw = H.top3(sorted, (p) => score(p) > 0);
    return H.finish(
      aw[sorted[0]?.uid] ? `${sorted[0].name} ${win}` : "Nobody scored.",
      aw,
      sorted.map((p) => H.mkLine(p, `${text(p)}${aw[p.uid] ? ` · ${aw[p.uid]} 🏅` : ""}`)),
    );
  }
  const lastMove = (p) => H.playOf(p.uid)?.last || Infinity;

  /* ===== Objekt Pull: push your luck ===== */
  const RUNS = 3;
  /* the k-th card of a run is worth k */
  const worth = (n) => (n * (n + 1)) / 2;
  const runOf = (uid, r) => (H.playOf(uid) || {})["r" + r] || { n: 0 };
  const banked = (uid) =>
    [0, 1, 2].reduce((sum, r) => sum + (runOf(uid, r).end === "bank" ? worth(runOf(uid, r).n) : 0), 0);
  const currentRun = (uid) => [0, 1, 2].find((r) => !runOf(uid, r).end) ?? RUNS;
  const deckOf = (g, uid, r) => String(g.secret.decks?.[uid]?.["r" + r] || "").split(",").filter(Boolean).map(Number);

  const pull = {
    name: "Objekt Pull",
    mode: "Push your luck",
    how: [
      "Pull Objekts one at a time. Each new member adds more: the 1st is worth 1, the 2nd 2, the 3rd 3, and so on.",
      "Bank to keep the run's points. Pull a member you already have in this run and the whole run is lost.",
      "You get 3 runs. Easy draws from 24 members, Normal from 16, Hard from 10.",
      "Only banked points count. Most points wins, and the top 3 win 3, 2 and 1 badges.",
    ],
    init: () => ({}),
    setup(ps) {
      const pool = shuffle(ids()).slice(0, lv(24, 16, 10)),
        draw = () => {
          const deck = [];
          for (;;) {
            const c = pool[Math.floor(Math.random() * pool.length)],
              repeat = deck.includes(c);
            deck.push(c);
            if (repeat) return deck.join(",");
          }
        };
      return {
        secs: 150,
        cfg: { pool: pool.length },
        secret: { decks: Object.fromEntries(ps.map((p) => [p.uid, { r0: draw(), r1: draw(), r2: draw() }])) },
      };
    },
    render(g) {
      const gs = H.gs(),
        me = H.uid(),
        r = currentRun(me),
        playing = !!g.secret.decks?.[me];
      const table = `<div class="result-list">${[...H.players()]
        .sort((a, b) => banked(b.uid) - banked(a.uid))
        .map(
          (p) =>
            `<div class="result-row"><img class="mini-av" src="${H.memberImg(p.member)}" alt=""><strong>${esc(p.name)}</strong><small>${banked(p.uid)} banked · ${currentRun(p.uid) >= RUNS ? "done" : `run ${currentRun(p.uid) + 1}`}</small></div>`,
        )
        .join("")}</div>`;
      let last = "";
      if (playing && r > 0) {
        const prev = runOf(me, r - 1),
          deck = deckOf(g, me, r - 1);
        last =
          prev.end === "bank"
            ? `<p class="run-note good">Run ${r}: you banked ${worth(prev.n)} points.</p>`
            : `<p class="run-note bad">Run ${r}: ${name(deck[prev.n - 1])} came twice. Run lost.</p>`;
      }
      if (!playing || r >= RUNS)
        return {
          html: `<div class="game-box pull">${last}<h3>${playing ? `${banked(me)} points banked` : "You are watching this round."}</h3><p class="sub">Waiting for the others…</p>${table}</div>`,
          bind() {},
        };
      const run = runOf(me, r),
        cards = deckOf(g, me, r).slice(0, run.n);
      return {
        html: `<div class="game-box pull"><p class="sub">Run ${r + 1} of ${RUNS} · ${g.cfg.pool} members in the draw · ${banked(me)} banked</p>${last}<div class="pull-row">${
          cards.map((id) => `<figure>${img(id)}<figcaption>${name(id)}</figcaption></figure>`).join("") ||
          `<p class="sub">No cards yet. Your first pull is always safe.</p>`
        }</div><p class="pull-total">${worth(run.n)} at risk · next new card adds ${run.n + 1}</p><div class="button-row"><button class="btn primary" id="pullCard">Pull</button><button class="btn soft" id="bankRun" ${run.n ? "" : "disabled"}>Bank ${worth(run.n)}</button></div>${table}</div>`,
        bind() {
          const act = (patch) => {
            if (gs.locked) return;
            gs.locked = true;
            H.myWrite({ ...patch, last: H.now() }).then(() => {
              gs.locked = false;
              H.later(0);
            });
          };
          app.querySelector("#pullCard").onclick = () => {
            const deck = deckOf(g, me, r),
              card = deck[run.n],
              bust = deck.slice(0, run.n).includes(card);
            if (bust) answerEffect(false, app.querySelector("#pullCard"));
            act({ ["r" + r]: bust ? { n: run.n + 1, end: "bust" } : { n: run.n + 1 } });
          };
          app.querySelector("#bankRun").onclick = () => act({ ["r" + r]: { n: run.n, end: "bank" } });
        },
      };
    },
    host(g, ps) {
      const playing = ps.filter((p) => g.secret.decks?.[p.uid]);
      if ((playing.length && playing.every((p) => currentRun(p.uid) >= RUNS)) || H.timeUp(g)) H.resolveNow();
    },
    resolve(g, ps) {
      return ranked(
        ps,
        (p) => banked(p.uid),
        (p) => `${banked(p.uid)} points`,
        (a, b) => lastMove(a) - lastMove(b),
        "pulled the best set!",
      );
    },
  };

  /* ===== Haus Rooms: remember who moved where ===== */
  const answersIn = (uid, r) => Object.fromEntries(ent((H.playOf(uid) || {}).a?.[r]));
  const askOf = (g, r) => arr(arr(g.cfg.rounds)[r].ask);
  const roomsOf = (g, r) => arr(arr(g.secret.answers)[r]);
  const correct = (g, uid) =>
    arr(g.cfg.rounds).reduce(
      (sum, _, r) => sum + askOf(g, r).filter((__, k) => answersIn(uid, r)[k] === roomsOf(g, r)[k]).length,
      0,
    );
  const asked = (g) => arr(g.cfg.rounds).reduce((sum, _, r) => sum + askOf(g, r).length, 0);
  const answered = (g, uid) =>
    arr(g.cfg.rounds).reduce((sum, _, r) => sum + Object.keys(answersIn(uid, r)).length, 0);

  const rooms = {
    name: "Haus Rooms",
    mode: "Memory",
    how: [
      "Members move into the Haus one by one. Each door opens only for a moment, so remember who went where.",
      "On Normal and Hard some members then swap rooms. Keep track.",
      "When the doors close, tap the room of each member you are asked about.",
      "3 rounds, each with one more member. Most correct wins, and the top 3 win 3, 2 and 1 badges.",
    ],
    init: () => ({}),
    setup() {
      const size = lv(6, 8, 9),
        counts = lv([3, 4, 5], [4, 5, 6], [5, 6, 7]),
        swaps = lv([0, 0, 0], [0, 1, 1], [1, 2, 2]);
      const rounds = counts.map((n, r) => {
        const who = shuffle(ids()).slice(0, n),
          where = shuffle([...Array(size).keys()]).slice(0, n),
          steps = who.map((id, i) => ({ id, room: where[i] }));
        for (let s = 0; s < swaps[r]; s++) {
          const [a, b] = shuffle([...where.keys()]).slice(0, 2);
          steps.push({ a: where[a], b: where[b] });
          [where[a], where[b]] = [where[b], where[a]];
        }
        const order = shuffle([...who.keys()]);
        return { steps, ask: order.map((i) => who[i]), rooms: order.map((i) => where[i]) };
      });
      return {
        secs: 210,
        cfg: { size, rounds: rounds.map(({ steps, ask }) => ({ steps, ask })) },
        secret: { answers: rounds.map((x) => x.rooms) },
      };
    },
    recap(g) {
      return arr(g.cfg.rounds).map((_, r) => {
        const mine = answersIn(H.uid(), r),
          ask = askOf(g, r),
          right = roomsOf(g, r);
        return {
          q: `Round ${r + 1}`,
          a: ask
            .map((id, k) => ({ id, room: right[k] }))
            .sort((a, b) => a.room - b.room)
            .map((x) => `Room ${x.room + 1} ${name(x.id)}`)
            .join(", "),
          ok: Object.keys(mine).length ? ask.every((_, k) => mine[k] === right[k]) : null,
        };
      });
    },
    render(g) {
      const gs = H.gs(),
        me = H.uid(),
        list = arr(g.cfg.rounds),
        r = list.findIndex((_, i) => Object.keys(answersIn(me, i)).length < askOf(g, i).length);
      const haus = (cell) =>
        `<div class="haus" style="grid-template-columns:repeat(${g.cfg.size > 6 && g.cfg.size < 9 ? 4 : 3},minmax(0,1fr))">${[
          ...Array(g.cfg.size).keys(),
        ]
          .map(cell)
          .join("")}</div>`;
      const room = (n, inside = "", cls = "") =>
        `<div class="haus-room ${cls}"><small>Room ${n + 1}</small>${inside}</div>`;
      const face = (id) => `<img src="${H.memberImg(id)}" alt=""><span>${name(id)}</span>`;
      const prev = (r < 0 ? list.length : r) - 1;
      const note =
        prev >= 0
          ? `<p class="run-note ${askOf(g, prev).every((_, k) => answersIn(me, prev)[k] === roomsOf(g, prev)[k]) ? "good" : ""}">Round ${prev + 1}: ${askOf(g, prev).filter((_, k) => answersIn(me, prev)[k] === roomsOf(g, prev)[k]).length} of ${askOf(g, prev).length} right.</p>`
          : "";
      if (r < 0)
        return {
          html: `<div class="game-box">${note}<h3>${correct(g, me)} of ${asked(g)} correct</h3><p class="sub">Waiting for the others…</p></div>`,
          bind() {},
        };
      const steps = arr(list[r].steps),
        length = lv(1600, 1300, 1100);
      if (gs.watch?.r !== r) {
        return {
          html: `<div class="game-box">${note}<p class="sub">Round ${r + 1} of ${list.length} · ${askOf(g, r).length} members</p>${haus((n) => room(n))}<button class="btn primary" id="watchMoves">Watch them move in</button></div>`,
          bind() {
            app.querySelector("#watchMoves").onclick = () => {
              gs.watch = { r, at: H.now() };
              H.later(0);
            };
          },
        };
      }
      const step = Math.floor((H.now() - gs.watch.at) / length);
      if (step < steps.length) {
        /* one redraw per step */
        if (gs.timed !== `${r}:${step}`) {
          gs.timed = `${r}:${step}`;
          H.later(gs.watch.at + (step + 1) * length - H.now() + 30);
        }
        const s = steps[step],
          swap = s.a != null;
        return {
          html: `<div class="game-box"><p class="sub">Round ${r + 1} of ${list.length} · step ${step + 1} of ${steps.length}</p><h3>${swap ? `Rooms ${s.a + 1} and ${s.b + 1} swap` : `${name(s.id)} moves in`}</h3>${haus((n) =>
            swap ? room(n, "", n === s.a || n === s.b ? "lit" : "") : room(n, n === s.room ? face(s.id) : "", n === s.room ? "lit" : ""),
          )}</div>`,
          bind() {},
        };
      }
      const mine = answersIn(me, r),
        k = Object.keys(mine).length,
        ask = askOf(g, r),
        right = roomsOf(g, r),
        /* members already asked about are shown where they really are */
        shown = Object.fromEntries(ask.slice(0, k).map((id, i) => [right[i], id]));
      return {
        html: `<div class="game-box"><p class="sub">Round ${r + 1} of ${list.length} · question ${k + 1} of ${ask.length}</p><h3>Where is ${name(ask[k])}?</h3><img class="haus-who" src="${H.memberImg(ask[k])}" alt="">${haus((n) =>
          shown[n] ? room(n, face(shown[n])) : `<button class="haus-room" data-room="${n}"><small>Room ${n + 1}</small></button>`,
        )}</div>`,
        bind() {
          app.querySelectorAll("[data-room]").forEach(
            (b) =>
              (b.onclick = () => {
                if (gs.locked) return;
                gs.locked = true;
                const n = +b.dataset.room,
                  at = H.now();
                answerEffect(n === right[k], b, app.querySelector(`[data-room="${right[k]}"]`));
                setTimeout(() => {
                  gs.locked = false;
                  if (H.gs() !== gs) return;
                  H.myWrite({ [`a/${r}/${k}`]: n, last: at });
                  H.later(150);
                }, 600);
              }),
          );
        },
      };
    },
    host(g, ps) {
      if ((ps.length && ps.every((p) => answered(g, p.uid) >= asked(g))) || H.timeUp(g)) H.resolveNow();
    },
    resolve(g, ps) {
      return ranked(
        ps,
        (p) => correct(g, p.uid),
        (p) => `${correct(g, p.uid)} of ${asked(g)} correct`,
        (a, b) => lastMove(a) - lastMove(b),
        "remembers every room best!",
      );
    },
  };

  /* ===== COMO Auction: secret bids, build the best set ===== */
  const BUDGET = 100;
  /* cards from one dimension are worth more together: 1, 3, 6, 10 */
  const wonList = (g) =>
    ent(g.won)
      .sort((a, b) => a[0] - b[0])
      .map((e) => e[1]);
  const cardsOf = (g, uid) => arr(g.cfg.lots).filter((_, i) => wonList(g)[i]?.uid === uid);
  const comoLeft = (g, uid) => BUDGET - wonList(g).reduce((sum, w) => sum + (w.uid === uid ? w.price : 0), 0);
  const setPoints = (g, uid) => {
    const count = {};
    cardsOf(g, uid).forEach((c) => (count[c.dim] = (count[c.dim] || 0) + 1));
    return Object.values(count).reduce((sum, n) => sum + worth(n), 0);
  };
  const bidOf = (uid, lot) => {
    const b = H.playOf(uid)?.bid;
    return b && b.lot === lot ? b : null;
  };
  const chip = (c) => `<span class="dim-tag dim-${c.dim.toLowerCase()}">${c.dim}</span>`;

  const auction = {
    name: "COMO Auction",
    mode: "Secret bids",
    how: [
      "Everyone starts with 100 COMO. Objekts are sold one at a time.",
      "Bid in secret. The highest bid wins the Objekt and pays it. Equal bids go to whoever bid first.",
      "Collect one dimension: 1 card is worth 1 point, 2 are worth 3, 3 are worth 6 and 4 are worth 10.",
      "Most points wins, then most COMO left. The top 3 win 3, 2 and 1 badges.",
    ],
    init: () => ({}),
    setup(ps) {
      if (ps.length < 2) throw new Error("COMO Auction needs 2 or more players.");
      const dims = shuffle(["Sun", "Moon", "Neptune", "Zenith"]);
      const lots = shuffle(
        lv([3, 3, 2], [3, 3, 2], [4, 3, 3]).flatMap((n, i) =>
          shuffle(ids().filter((id) => H.dimensionOf(id) === dims[i]))
            .slice(0, n)
            .map((id) => ({ id, dim: dims[i] })),
        ),
      );
      return { secs: 20, sub: "bid", cfg: { lots, seconds: lv(30, 20, 13) }, secret: {} };
    },
    recap(g) {
      return arr(g.cfg.lots).map((c, i) => {
        const w = wonList(g)[i];
        return {
          q: `Lot ${i + 1}: ${name(c.id)}, ${c.dim}`,
          a: w?.uid ? `${H.pOf(w.uid)?.name || "A player who left"} paid ${w.price}` : "Not sold",
          ok: w?.uid === H.uid() ? true : null,
        };
      });
    },
    render(g) {
      const gs = H.gs(),
        me = H.uid(),
        lots = arr(g.cfg.lots),
        won = wonList(g),
        i = won.length,
        lot = lots[i];
      const table = `<div class="auction-table">${H.players()
        .map(
          (p) =>
            `<div class="auction-row"><img class="mini-av" src="${H.memberImg(p.member)}" alt=""><strong>${esc(p.name)}</strong><small>${comoLeft(g, p.uid)} COMO · ${setPoints(g, p.uid)} points</small><div>${cardsOf(g, p.uid)
              .map((c) => `<span class="dim-tag dim-${c.dim.toLowerCase()}">${name(c.id)}</span>`)
              .join("")}</div></div>`,
        )
        .join("")}</div>`;
      if (!lot) return { html: `<div class="game-box"><h3>Sold out</h3>${table}</div>`, bind() {} };
      const prev = won[i - 1],
        note = prev
          ? `<p class="run-note ${prev.uid === me ? "good" : ""}">${prev.uid ? `${playerName(prev.uid)} won ${name(lots[i - 1].id)} for ${prev.price} COMO.` : `Nobody bid on ${name(lots[i - 1].id)}.`}</p>`
          : "";
      const left = comoLeft(g, me),
        bid = bidOf(me, i);
      if (gs.bidLot !== i) [gs.bidLot, gs.amount] = [i, Math.min(10, left)];
      gs.amount = Math.min(gs.amount, left);
      /* Hard only shows the next lot */
      const coming = lots.slice(i + 1, lv(false, false, true) ? i + 2 : lots.length);
      const controls = bid
        ? `<p class="turn-banner">Your bid is in: ${bid.n ? `${bid.n} COMO` : "pass"}. Waiting for the others…</p>`
        : !H.playOf(me) || left <= 0
          ? `<p class="turn-banner">${left <= 0 ? "You are out of COMO." : "You are watching this round."}</p>`
          : `<div class="bid-amount"><button class="btn ghost" data-add="-5">−5</button><button class="btn ghost" data-add="-1">−1</button><b>${gs.amount}</b><button class="btn ghost" data-add="1">+1</button><button class="btn ghost" data-add="5">+5</button></div><div class="button-row"><button class="btn primary" id="placeBid" ${gs.amount ? "" : "disabled"}>Bid ${gs.amount} COMO</button><button class="btn soft" id="passBid">Pass</button></div>`;
      return {
        html: `<div class="game-box auction"><p class="sub">Lot ${i + 1} of ${lots.length} · you have ${left} COMO</p>${note}<figure class="lot">${img(lot.id)}<figcaption><strong>${name(lot.id)}</strong>${chip(lot)}</figcaption></figure>${controls}${
          coming.length
            ? `<p class="sub coming">Coming up: ${coming.map((c) => `<span class="dim-tag dim-${c.dim.toLowerCase()}">${name(c.id)} · ${c.dim}</span>`).join("")}</p>`
            : ""
        }${table}</div>`,
        bind() {
          const send = (n) => {
            if (gs.locked || bidOf(me, i)) return;
            gs.locked = true;
            H.myWrite({ bid: { lot: i, n, ts: H.now() } }).then(() => {
              gs.locked = false;
              H.later(0);
            });
          };
          app.querySelectorAll("[data-add]").forEach(
            (b) =>
              (b.onclick = () => {
                gs.amount = Math.min(left, Math.max(0, gs.amount + +b.dataset.add));
                H.later(0);
              }),
          );
          app.querySelector("#placeBid")?.addEventListener("click", () => send(gs.amount));
          app.querySelector("#passBid")?.addEventListener("click", () => send(0));
        },
      };
    },
    host(g, ps) {
      const i = wonList(g).length;
      if (i >= arr(g.cfg.lots).length) return H.resolveNow();
      if (!H.timeUp(g) && !ps.every((p) => comoLeft(g, p.uid) <= 0 || bidOf(p.uid, i))) return;
      const best = ps
        .map((p) => ({ uid: p.uid, n: Math.min(bidOf(p.uid, i)?.n || 0, comoLeft(g, p.uid)), ts: bidOf(p.uid, i)?.ts }))
        .filter((b) => b.n > 0)
        .sort((a, b) => b.n - a.n || a.ts - b.ts)[0];
      H.hostWrite({
        ["game/won/" + i]: { uid: best?.uid || "", price: best?.n || 0 },
        "game/endsAt": H.now() + g.cfg.seconds * 1000,
      });
    },
    resolve(g, ps) {
      return ranked(
        ps,
        (p) => setPoints(g, p.uid),
        (p) => `${setPoints(g, p.uid)} points · ${comoLeft(g, p.uid)} COMO left`,
        (a, b) => comoLeft(g, b.uid) - comoLeft(g, a.uid),
        "built the best set!",
      );
    },
  };
  return { pull, rooms, auction };
}
