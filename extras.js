/* countdown, round progress bar and the end-of-season tiebreaker */
import { beep } from "./sfx.js";
let H, seenCount, seenFlip, lastHtml;
const el = (cls) => Object.assign(document.body.appendChild(document.createElement("div")), { className: cls, hidden: true });
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const rnd = (n) => Math.floor(Math.random() * n);
const totals = (room) => {
  const t = {};
  Object.values(room.history || {}).forEach((h) => Object.entries(h.pts || {}).forEach(([u, n]) => (t[u] = (t[u] || 0) + n)));
  return t;
};
const leaders = (room) => {
  const t = totals(room),
    ids = Object.values(room.players || {}).map((p) => p.uid),
    top = Math.max(...ids.map((u) => t[u] || 0));
  return ids.filter((u) => (t[u] || 0) === top);
};
const stage = (phase, tied, round, extra = {}) => ({ phase, tied, round, until: H.now() + 20000, ...extra });

/* called by the host after the last game. true = a tiebreaker started */
export function startTiebreak() {
  const { room } = H.get(),
    tied = leaders(room);
  if (tied.length < 2) return false;
  H.hostWrite({ "game/tb": stage("coin", tied, 1) });
  return true;
}

function hostStep(room, tb) {
  const here = tb.tied.filter((u) => room.players?.[u]),
    pick = (u) => {
      const m = room.players[u].tb;
      return m && m.id === `${room.game.key}-${tb.phase}${tb.round}` ? m : null;
    },
    late = H.now() >= tb.until;
  if (tb.phase === "coin" && (late || here.every(pick))) {
    const coin = rnd(2) ? "heads" : "tails";
    let left = here.filter((u) => (pick(u)?.call || (rnd(2) ? "heads" : "tails")) === coin);
    if (!left.length) left = here;
    /* three flips with nobody knocked out: draw at random so it always ends */
    const stuck = left.length === here.length ? (tb.stuck || 0) + 1 : 0;
    if (stuck >= 3) left = [left[rnd(left.length)]];
    H.hostWrite({ "game/tb": { phase: "flipped", tied: left, round: tb.round, coin, stuck, until: H.now() + 3500 } });
  } else if (tb.phase === "flipped" && late) {
    if (here.length > 1) H.hostWrite({ "game/tb": stage("coin", here, tb.round + 1, { stuck: tb.stuck }) });
    else H.hostWrite({ "history/tbcoin": { title: "Coin flip", pts: { [here[0]]: 1 }, winners: here, headline: "Tiebreaker won", noWin: true, winnerNames: room.players[here[0]].name || "Player" }, "game/tb": null, "game/phase": "champion" });
  }
}

export function initExtras(helpers) {
  H = helpers;
  const bar = el("round-bar"),
    count = el("countdown"),
    box = el("tiebreak");
  setInterval(() => {
    const { room, isHost, uid } = H.get(),
      g = room?.status === "playing" ? room.game : null;

    /* progress: time only, nothing about other players */
    bar.hidden = !g || !["intro", "play", "result"].includes(g.phase);
    if (!bar.hidden) {
      const total = room.lineup?.length || 1,
        timed = g.phase === "play" && g.endsAt,
        part = g.phase === "result" ? 1 : timed ? Math.min(1, (H.now() - g.startedAt) / (g.endsAt - g.startedAt)) : 0,
        pct = Math.round(((g.gi + part) / total) * 100),
        secs = timed ? Math.max(0, Math.ceil((g.endsAt - H.now()) / 1000)) : 0,
        state = timed ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")} left` : g.phase === "play" ? "in progress" : g.phase === "intro" ? "starting soon" : "round over";
      bar.innerHTML = `<span>${(room.level || "normal").replace(/^./, (c) => c.toUpperCase())} · Game ${g.gi + 1} of ${total} · ${pct}% · ${state}</span><i class="${g.phase === "play" && !timed ? "busy" : ""}" style="width:${pct}%"></i>`;
    }

    /* 3, 2, 1 */
    if (g?.phase === "intro" && g.count && seenCount !== g.count) {
      seenCount = g.count;
      count.hidden = false;
      [3, 2, 1].forEach((n, i) =>
        setTimeout(() => {
          count.textContent = n;
          beep(520, 0.15);
        }, i * 500),
      );
      setTimeout(() => {
        beep(1040, 0.25);
        count.hidden = true;
      }, 1500);
    }

    const tb = g?.tb;
    box.hidden = !tb;
    if (!tb) return (lastHtml = "");
    tb.tied = Object.values(tb.tied || {});
    if (isHost && !H.someoneAway()) hostStep(room, tb);
    const id = `${g.key}-${tb.phase}${tb.round}`,
      me = room.players?.[uid],
      mine = me?.tb?.id === id ? me.tb : null,
      mineTurn = tb.tied.includes(uid),
      names = tb.tied.map((u) => esc(room.players?.[u]?.name || "Player")).join(", ");
    if (seenFlip !== id && tb.phase === "flipped") {
      seenFlip = id;
      [300, 420, 560].forEach((f, i) => beep(f, 0.12, "square", i * 0.1));
    }
    let body;
    if (tb.phase === "flipped") body = `<h2>🪙 ${tb.coin === "heads" ? "Heads" : "Tails"}</h2><p>${tb.tied.length > 1 ? `Still tied: ${names}` : `${names} wins the tiebreaker!`}</p>`;
    else if (!mineTurn || mine) body = `<h2>Tiebreaker</h2><p>Waiting for ${names}…</p>`;
    else body = `<h2>Coin flip</h2><p>Only one can win. Call it.</p><button data-call="heads">Heads</button> <button data-call="tails">Tails</button>`;
    if (body !== lastHtml) {
      lastHtml = body;
      box.innerHTML = `<section>${body}</section>`;
      box.querySelectorAll("button").forEach(
        (b) => (b.onclick = () => H.writeMe({ tb: { id, call: b.dataset.call || "" } })),
      );
    }
  }, 300);
}

/* the betting game: always the last round of a season */
export function diceGame(D) {
  const have = (uid) => Math.max(0, totals(D.room())[uid] || 0),
    choice = (uid) => D.playOf(uid) || {},
    bet = (uid) => Math.min(choice(uid).bet || 0, 3, have(uid)),
    done = (uid) => !have(uid) || choice(uid).bet != null;
  return {
    name: "Dice Bet",
    icon: "🎲",
    mode: "Final round · betting",
    how: [
      "Always the last game. Bet 1, 2 or 3 of your badges on whether two dice add up to odd or even.",
      "Right: you gain what you bet. Wrong: you lose it.",
      "You can also choose not to gamble.",
    ],
    init: () => ({}),
    setup: () => ({ secs: 30, cfg: { dice: true }, secret: { dice: [1 + rnd(6), 1 + rnd(6)] } }),
    render() {
      const uid = D.uid(),
        mine = have(uid);
      const body = done(uid)
        ? `<h3>${mine ? "Choice locked in" : "No badges to bet"}</h3><p class="sub">Waiting for the dice…</p>`
        : `<h3>You have ${mine} badges</h3>${[1, 2, 3]
            .filter((n) => n <= mine)
            .map((n) => `<p>Bet ${n}: <button class="btn soft small" data-bet="${n}" data-side="odd">Odd</button> <button class="btn soft small" data-bet="${n}" data-side="even">Even</button></p>`)
            .join("")}<button class="btn ghost" data-bet="0">Don’t gamble</button>`;
      return {
        html: `<div class="game-box">${body}</div>`,
        bind() {
          D.app.querySelectorAll("[data-bet]").forEach(
            (b) =>
              (b.onclick = () => {
                D.myWrite({ bet: +b.dataset.bet, side: b.dataset.side || "" });
                D.later(150);
              }),
          );
        },
      };
    },
    host(g, ps) {
      if ((ps.length && ps.every((p) => done(p.uid))) || D.timeUp(g)) D.resolveNow();
    },
    resolve(g, ps) {
      const dice = Object.values(g.secret.dice),
        side = (dice[0] + dice[1]) % 2 ? "odd" : "even",
        pts = {},
        lines = ps.map((p) => {
          const n = bet(p.uid);
          if (n) pts[p.uid] = choice(p.uid).side === side ? n : -n;
          return D.mkLine(p, n ? `Bet ${n} on ${choice(p.uid).side} · ${pts[p.uid] > 0 ? "+" : ""}${pts[p.uid]}` : "Did not gamble");
        });
      const out = D.finish(`🎲 ${dice[0]} + ${dice[1]} = ${side}`, {}, lines, { pts });
      out.winners = Object.keys(pts).filter((u) => pts[u] > 0);
      out.noWin = true;
      return out;
    },
  };
}