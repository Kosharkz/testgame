/* Fake WAV: everyone sees the secret member except one player, who has to bluff */
import { lv, bindType, same, fresh } from "./level.js";

const VOTE_MS = 60000,
  GUESS_MS = 30000;
const clean = (s) => String(s).toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]/gu, "");

export function fakeGame(H) {
  const { arr, ent, esc, shuffle } = H;
  /* 45s on Easy, 30s on Normal, 20s on Hard */
  const turnSecs = () => lv(45, 30, 20);
  const orderOf = (g) => arr(g.cfg.order);
  const here = (g) => orderOf(g).filter((u) => H.pOf(u));
  const cluesOf = (g) =>
    ent(g.clues)
      .sort((a, b) => a[0] - b[0])
      .map((e) => e[1]);
  const totalTurns = (g) => orderOf(g).length * g.cfg.laps;
  const turnUid = (g, turn) => orderOf(g)[turn % orderOf(g).length];
  const voteOf = (uid) => (H.playOf(uid) || {}).vote;
  const name = (uid) => esc(H.pOf(uid)?.name || "Player");
  const face = (uid) => (H.pOf(uid) ? `<img class="mini-av" src="${H.memberImg(H.pOf(uid).member)}" alt="">` : "");

  function tally(g) {
    const votes = {};
    here(g).forEach((u) => {
      const v = voteOf(u);
      if (v) votes[v] = (votes[v] || 0) + 1;
    });
    const top = Math.max(0, ...Object.values(votes)),
      leaders = Object.keys(votes).filter((u) => votes[u] === top);
    /* caught only with the most votes on their own: a tie lets them slip away */
    return { votes, caught: top > 0 && leaders.length === 1 && leaders[0] === g.secret.fake };
  }

  function card(g, isFake) {
    const id = g.secret.member;
    if (!isFake)
      return `<div class="role-card"><img src="${H.memberImg(id)}" alt=""><div><p>The secret member is</p><h3>${H.names[id - 1]}</h3></div></div>`;
    const hint = lv(true, false, false) ? ` Hint: she is in the ${H.dimensionOf(id)} dimension.` : "";
    return `<div class="role-card fake"><span class="role-unknown">?</span><div><h3>You are the Fake WAV</h3><p>You don't know the member. Read the clues and blend in.${hint}</p></div></div>`;
  }

  function cluesHtml(g) {
    const list = cluesOf(g);
    if (!list.length) return `<p class="sub">No clues yet.</p>`;
    return `<ul class="clue-list">${list.map((c) => `<li>${face(c.uid)}<b>${name(c.uid)}</b><span>${esc(c.text)}</span></li>`).join("")}</ul>`;
  }

  return {
    name: "Fake WAV",
    icon: "🎭",
    mode: "Find the impostor",
    how: [
      "Everyone sees the same secret member, except one player: the Fake WAV.",
      "Take turns giving one short clue about her. Don't say her name or S number. With 3 or 4 players there are two laps.",
      "Then vote for the Fake WAV. A tie lets them escape. If caught, they get one guess at the member.",
      "Escape: the Fake WAV wins 3 badges. Caught but guesses right: 2. Anyone who voted for them wins 1, or 2 if the guess was wrong.",
    ],
    init: () => ({}),
    setup(ps) {
      if (ps.length < 3) throw new Error("Fake WAV needs 3 or more players.");
      const order = shuffle(ps.map((p) => p.uid)),
        fake = order[Math.floor(Math.random() * order.length)];
      /* the Fake WAV never has to speak first */
      if (order[0] === fake) order.push(order.shift());
      const ids = H.names.map((_, i) => i + 1),
        [member] = fresh(ids, (id) => "fake " + id, 1, shuffle),
        /* Hard: the last guess is from all 24 */
        choices = lv(false, false, true)
          ? ids
          : shuffle([member, ...shuffle(ids.filter((i) => i !== member)).slice(0, 5)]);
      return {
        secs: 30,
        sub: "clue",
        cfg: { order, laps: order.length <= 4 ? 2 : 1 },
        secret: { fake, member, choices },
      };
    },
    render(g) {
      const gs = H.gs(),
        me = H.uid(),
        playing = orderOf(g).includes(me),
        isFake = g.secret.fake === me;
      let body = playing ? card(g, isFake) : `<p class="sub">You are watching this round.</p>`;
      let bind = () => {};

      if (g.sub === "clue") {
        const turn = cluesOf(g).length,
          now = turnUid(g, turn),
          mine = now === me && gs.sent !== turn && turn < totalTurns(g);
        body += `<p class="turn-banner ${mine ? "mine" : ""}">${mine ? "Your turn. Give one clue." : now === me ? "Sending your clue…" : `${name(now)} is writing a clue…`}</p>`;
        if (mine) {
          body += `${gs.note ? `<p class="sub">${esc(gs.note)}</p>` : ""}<div class="type-answer"><input data-type maxlength="60" autocomplete="off" placeholder="Your clue" aria-label="Your clue"><button class="btn primary" data-send>Send clue</button></div>`;
          bind = () =>
            bindType(H.app, gs, "clue" + turn, (text) => {
              const line = text.trim().slice(0, 60),
                id = g.secret.member;
              /* only players who know the member are checked, or the block would give her away */
              if (!isFake && (clean(line).includes(clean(H.names[id - 1])) || new RegExp(`\\bs\\s*0?${id}\\b`, "i").test(line))) {
                gs.note = "Don't say her name or S number.";
                return H.later(0);
              }
              gs.note = "";
              gs.sent = turn;
              gs.typed = "";
              H.myWrite({ clue: { t: turn, text: line } });
              H.later(0);
            });
        }
        body += cluesHtml(g);
      } else if (g.sub === "vote") {
        const voted = voteOf(me),
          count = here(g).filter((u) => voteOf(u)).length;
        body += cluesHtml(g);
        body += `<h3>Who is the Fake WAV?</h3><p class="sub">${count} of ${here(g).length} voted. ${voted ? "Your vote is in." : "Talk it over in the chat first."}</p>`;
        if (playing && !voted) {
          body += `<div class="vote-grid">${here(g)
            .filter((u) => u !== me)
            .map((u) => `<button class="choice" data-suspect="${u}">${face(u)}<span>${name(u)}</span></button>`)
            .join("")}</div>`;
          bind = () =>
            H.app.querySelectorAll("[data-suspect]").forEach(
              (b) =>
                (b.onclick = () => {
                  H.myWrite({ vote: b.dataset.suspect });
                  H.later(150);
                }),
            );
        }
      } else {
        body += cluesHtml(g);
        if (isFake && !(H.playOf(me) || {}).guess) {
          body += `<h3>Caught. One guess: who is the member?</h3><div class="guess-grid">${arr(g.secret.choices)
            .map((id) => `<button class="choice" data-member-guess="${id}">${H.names[id - 1]}</button>`)
            .join("")}</div>`;
          bind = () =>
            H.app.querySelectorAll("[data-member-guess]").forEach(
              (b) =>
                (b.onclick = () => {
                  H.myWrite({ guess: +b.dataset.memberGuess });
                  H.later(150);
                }),
            );
        } else body += `<p class="turn-banner">${name(g.secret.fake)} was the Fake WAV and is guessing the member…</p>`;
      }
      return { html: `<div class="game-box fake-game">${body}</div>`, bind };
    },
    host(g, ps) {
      const fake = g.secret.fake;
      if (!H.pOf(fake) || here(g).length < 2) return H.resolveNow();
      const toVote = () => ({ "game/sub": "vote", "game/endsAt": H.now() + VOTE_MS });
      if (g.sub === "clue") {
        const turn = cluesOf(g).length;
        if (turn >= totalTurns(g)) return H.hostWrite(toVote());
        const uid = turnUid(g, turn),
          sent = (H.playOf(uid) || {}).clue,
          ready = sent && sent.t === turn;
        if (!ready && H.pOf(uid) && !H.timeUp(g)) return;
        const last = turn + 1 >= totalTurns(g);
        H.hostWrite({
          ["game/clues/" + turn]: { uid, text: ready ? sent.text : "(no clue)" },
          ...(last ? toVote() : { "game/endsAt": H.now() + turnSecs() * 1000 }),
        });
      } else if (g.sub === "vote") {
        if (!here(g).every((u) => voteOf(u)) && !H.timeUp(g)) return;
        if (tally(g).caught) H.hostWrite({ "game/sub": "guess", "game/endsAt": H.now() + GUESS_MS });
        else H.resolveNow();
      } else if ((H.playOf(fake) || {}).guess || H.timeUp(g)) H.resolveNow();
    },
    resolve(g, ps) {
      const { fake, member } = g.secret,
        who = H.pOf(fake),
        secret = H.names[member - 1],
        order = here(g).map(H.pOf);
      const nothing = (why) =>
        H.finish(
          why,
          {},
          order.map((p) => H.mkLine(p, p.uid === fake ? "Was the Fake WAV" : "No badges")),
        );
      if (!who) return nothing(`The Fake WAV left. The member was ${secret}.`);
      if (g.sub === "clue") return nothing(`Round ended before the vote. The member was ${secret}.`);
      const { votes, caught: most } = tally(g),
        caught = g.sub === "guess" || most;
      if (!Object.keys(votes).length) return nothing(`Nobody voted. The member was ${secret}.`);
      const right = caught && (H.playOf(fake) || {}).guess === member,
        aw = {};
      order.forEach((p) => {
        if (p.uid !== fake && voteOf(p.uid) === fake) aw[p.uid] = caught && !right ? 2 : 1;
      });
      if (!caught) aw[fake] = 3;
      else if (right) aw[fake] = 2;
      const headline = !caught
        ? `${who.name} was the Fake WAV and got away. The member was ${secret}.`
        : right
          ? `${who.name} was caught, but guessed ${secret}.`
          : `${who.name} was the Fake WAV. The member was ${secret}.`;
      return H.finish(
        headline,
        aw,
        order
          .sort((a, b) => (aw[b.uid] || 0) - (aw[a.uid] || 0))
          .map((p) => {
            const v = voteOf(p.uid),
              did = p.uid === fake ? "Fake WAV" : v ? `Voted ${H.pOf(v)?.name || "someone"}` : "Did not vote";
            return H.mkLine(p, `${did}${aw[p.uid] ? ` · ${aw[p.uid]} 🏅` : ""}`);
          }),
      );
    },
  };
}
