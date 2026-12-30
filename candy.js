import { lv } from "./level.js";
/* Candy Tracing (Squid Game): trace the lines of assets/triples-logo.png without cracking the candy */
const LOGO = "assets/triples-logo.png",
  SIZE = 500,
  PAD = 30,
  GOAL = 0.9,
  MAX_CRACKS = 3,
  MAX_SPEED = 1.2; /* px per millisecond */
const shapes = {};

/* turn the logo picture into the list of line pixels the player has to trace */
function loadShape() {
  /* how far from a line still counts: kept per difficulty */
  const r = lv(20, 14, 10);
  return (
    shapes[r] ||
    (shapes[r] = new Promise((done, fail) => {
      const img = new Image();
      img.onerror = () => {
        delete shapes[r];
        fail(new Error("missing logo"));
      };
      img.onload = () => {
        const w = img.naturalWidth,
          h = img.naturalHeight,
          c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        const x = c.getContext("2d");
        x.drawImage(img, 0, 0);
        const px = x.getImageData(0, 0, w, h).data,
          ink = new Uint8Array(w * h);
        for (let i = 0; i < w * h; i++)
          ink[i] = px[i * 4 + 3] > 128 && px[i * 4] * 0.3 + px[i * 4 + 1] * 0.59 + px[i * 4 + 2] * 0.11 < 128 ? 1 : 0;
        /* drop tiny specks, then find the area the logo really covers */
        const seen = new Uint8Array(w * h);
        let x0 = w,
          y0 = h,
          x1 = 0,
          y1 = 0;
        for (let i = 0; i < w * h; i++) {
          if (!ink[i] || seen[i]) continue;
          const part = [i];
          seen[i] = 1;
          for (let k = 0; k < part.length; k++) {
            const p = part[k],
              col = p % w;
            for (const q of [p - w, p + w, col ? p - 1 : -1, col < w - 1 ? p + 1 : -1])
              if (q >= 0 && q < w * h && ink[q] && !seen[q]) {
                seen[q] = 1;
                part.push(q);
              }
          }
          if (part.length < 80) {
            part.forEach((p) => (ink[p] = 0));
            continue;
          }
          for (const p of part) {
            const a = p % w,
              b = (p / w) | 0;
            x0 = Math.min(x0, a);
            y0 = Math.min(y0, b);
            x1 = Math.max(x1, a);
            y1 = Math.max(y1, b);
          }
        }
        if (x1 <= x0) return fail(new Error("empty logo"));
        const k = (SIZE - PAD * 2) / Math.max(x1 - x0, y1 - y0),
          W = Math.round((x1 - x0) * k) + PAD * 2,
          H = Math.round((y1 - y0) * k) + PAD * 2;
        const at = (a, b) => {
          const u = Math.round(x0 + (a - PAD) / k),
            v = Math.round(y0 + (b - PAD) / k);
          return u >= 0 && v >= 0 && u < w && v < h ? ink[v * w + u] : 0;
        };
        const pts = [];
        for (let b = 1; b < H - 1; b++)
          for (let a = 1; a < W - 1; a++)
            if (at(a, b) && !(at(a - 1, b) && at(a + 1, b) && at(a, b - 1) && at(a, b + 1))) pts.push(a, b);
        /* near = every pixel where the needle is still "on the line" */
        const near = new Uint8Array(W * H);
        for (let i = 0; i < pts.length; i += 2) disc(W, H, pts[i], pts[i + 1], r, (j) => (near[j] = 1));
        const index = new Map();
        for (let i = 0; i < pts.length; i += 2) index.set(pts[i + 1] * W + pts[i], i / 2);
        done({ W, H, pts, near, index, r });
      };
      img.src = LOGO;
    }))
  );
}
function disc(W, H, cx, cy, r, fn) {
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++) {
      const a = cx + dx,
        b = cy + dy;
      if (dx * dx + dy * dy <= r * r && a >= 0 && b >= 0 && a < W && b < H) fn(b * W + a);
    }
}

export function candyGame(H) {
  const mine = () => H.playOf(H.uid()) || {};
  const pct = (st) => (st.shape ? Math.min(100, Math.floor((100 * st.count) / ((st.shape.pts.length / 2) * GOAL))) : 0);

  function start(canvas, info) {
    const gs = H.gs(),
      saved = mine();
    const st = (gs.candy = gs.candy || { count: 0, cracks: saved.cr || 0, lines: [], done: false, sent: 0 });
    loadShape()
      .then((shape) => {
        if (!canvas.isConnected) return;
        st.shape = shape;
        st.hit = st.hit || new Uint8Array(shape.pts.length / 2);
        const { W, H: Ht, pts, near, index } = shape;
        canvas.width = W;
        canvas.height = Ht;
        const ctx = canvas.getContext("2d");
        const dot = (i) => {
          ctx.fillStyle = st.hit[i] ? "#fff7c2" : "#7a4310";
          ctx.fillRect(pts[i * 2] - 1, pts[i * 2 + 1] - 1, 3, 3);
        };
        const crackLine = (line) => {
          ctx.strokeStyle = "#3b1d05";
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          line.forEach(([a, b], i) => (i ? ctx.lineTo(a, b) : ctx.moveTo(a, b)));
          ctx.stroke();
        };
        const label = (msg) =>
          (info.textContent = `${pct(st)}% carved · cracks ${st.cracks}/${lv(5, 3, 1)}${msg ? " · " + msg : ""}`);
        ctx.fillStyle = "#d99a3d";
        ctx.fillRect(0, 0, W, Ht);
        for (let i = 0; i < pts.length / 2; i++) dot(i);
        st.lines.forEach(crackLine);
        label("Trace the lines slowly");

        const save = () => {
          st.sent = Date.now();
          H.myWrite({ cp: pct(st), cr: st.cracks });
        };
        const carve = (a, b) =>
          disc(W, Ht, a, b, shape.r, (j) => {
            const i = index.get(j);
            if (i !== undefined && !st.hit[i]) {
              st.hit[i] = 1;
              st.count++;
              dot(i);
            }
          });
        let pid = null,
          last = null,
          windowStart = 0,
          travelled = 0;
        const where = (e) => {
          const r = canvas.getBoundingClientRect();
          return [((e.clientX - r.left) * W) / r.width, ((e.clientY - r.top) * Ht) / r.height];
        };
        const on = (a, b) => a >= 0 && b >= 0 && a < W && b < Ht && near[Math.round(b) * W + Math.round(a)];
        const lift = () => {
          pid = null;
          last = null;
        };
        const crack = (p, why) => {
          lift();
          st.cracks++;
          for (let n = 0; n < 3; n++) {
            let [a, b] = p,
              dir = Math.random() * 7;
            const line = [[a, b]];
            for (let s = 0; s < 4; s++) {
              dir += Math.random() - 0.5;
              a += Math.cos(dir) * 18;
              b += Math.sin(dir) * 18;
              line.push([a, b]);
            }
            st.lines.push(line);
            crackLine(line);
          }
          navigator.vibrate?.(150);
          label(st.cracks >= lv(5, 3, 1) ? "The candy broke!" : why);
          save();
        };
        canvas.onpointerdown = (e) => {
          e.preventDefault();
          if (pid !== null || st.done || st.cracks >= lv(5, 3, 1)) return;
          const p = where(e);
          if (!on(...p)) return label("Start on a line");
          pid = e.pointerId;
          canvas.setPointerCapture(pid);
          last = p;
          windowStart = e.timeStamp;
          travelled = 0;
          carve(Math.round(p[0]), Math.round(p[1]));
        };
        canvas.onpointermove = (e) => {
          if (e.pointerId !== pid || st.done) return;
          const p = where(e),
            len = Math.hypot(p[0] - last[0], p[1] - last[1]),
            steps = Math.max(1, Math.ceil(len / 4));
          for (let s = 1; s <= steps; s++) {
            const a = last[0] + ((p[0] - last[0]) * s) / steps,
              b = last[1] + ((p[1] - last[1]) * s) / steps;
            if (!on(a, b)) return crack([a, b], "You slipped off the line");
            carve(Math.round(a), Math.round(b));
          }
          last = p;
          travelled += len;
          const dt = e.timeStamp - windowStart;
          if (dt >= 150) {
            if (travelled / dt > MAX_SPEED) return crack(p, "Too fast!");
            windowStart = e.timeStamp;
            travelled = 0;
          }
          label();
          if (pct(st) >= 100) {
            st.done = true;
            lift();
            H.myWrite({ cp: 100, cr: st.cracks, done: H.now() });
          } else if (Date.now() - st.sent > 2000) save();
        };
        canvas.onpointerup = canvas.onpointercancel = (e) => {
          if (e.pointerId === pid) {
            lift();
            save();
          }
        };
      })
      .catch((e) => {
        console.error(e);
        info.textContent = "Could not load assets/triples-logo.png";
      });
  }

  return {
    name: "Candy Tracing",
    icon: "🍪",
    mode: "Everyone plays at once",
    how: [
      "Carve the tripleS logo out of the candy: press on a line and trace along it. You can lift your finger any time.",
      "Slipping off the line or moving too fast cracks the candy. It breaks after 5 cracks on Easy, 3 on Normal and 1 on Hard.",
      "Carve 90% of the lines to finish.",
      "The first 3 to finish win 3, 2 and 1 badges.",
    ],
    init: () => ({}),
    setup: () => ({ secs: 150, cfg: { v: 1 }, secret: {} }),
    render() {
      const p = mine();
      if (p.done)
        return {
          html: `<div class="game-box"><h3>Candy carved!</h3><p class="sub">Waiting for the others…</p></div>`,
          bind() {},
        };
      if ((p.cr || 0) >= lv(5, 3, 1))
        return {
          html: `<div class="game-box"><h3>💥 Your candy broke</h3><p class="sub">You are out this round. Waiting for the others…</p></div>`,
          bind() {},
        };
      /* this HTML never changes while carving, so the screen is not redrawn under your finger */
      return {
        html: `<div class="game-box"><p class="sub" id="candyInfo">Loading the candy…</p><canvas id="candy" class="candy" width="500" height="500"></canvas></div>`,
        bind() {
          start(H.app.querySelector("#candy"), H.app.querySelector("#candyInfo"));
        },
      };
    },
    host(g, ps) {
      const done = ps.filter((p) => H.playOf(p.uid)?.done).length,
        over = (p) => {
          const x = H.playOf(p.uid);
          return x && (x.done || (x.cr || 0) >= lv(5, 3, 1));
        };
      if ((ps.length && (done >= Math.min(3, ps.length) || ps.every(over))) || H.timeUp(g)) H.resolveNow();
    },
    resolve(g, ps) {
      const play = (p) => H.playOf(p.uid) || {},
        end = (p) => play(p).done || Infinity;
      const sorted = [...ps].sort((a, b) =>
          end(a) !== end(b) ? (end(a) < end(b) ? -1 : 1) : (play(b).cp || 0) - (play(a).cp || 0),
        ),
        aw = H.top3(sorted, (p) => !!play(p).done);
      return H.finish(
        aw[sorted[0]?.uid] ? `${sorted[0].name} carved the candy first!` : "Nobody finished their candy.",
        aw,
        sorted.map((p) =>
          H.mkLine(
            p,
            play(p).done
              ? `Finished${aw[p.uid] ? ` · ${aw[p.uid]} 🏅` : ""}`
              : (play(p).cr || 0) >= lv(5, 3, 1)
                ? "Candy broke"
                : `${play(p).cp || 0}% carved`,
          ),
        ),
      );
    },
  };
}