/* one volume for everything: the music slider in the header */
export const level = () => {
  try {
    return Math.min(100, Math.max(0, Number(localStorage.getItem("bw_volume") ?? 25))) / 100;
  } catch (e) {
    return 0.25;
  }
};
export const muted = () => {
  try {
    return localStorage.getItem("bw_music") === "off";
  } catch (e) {
    return false;
  }
};
let ctx;
export function beep(freq, length = 0.2, type = "triangle", start = 0, end = freq) {
  const v = muted() ? 0 : 0.5 * level();
  if (!v) return;
  try {
    ctx = ctx || new AudioContext();
    ctx.resume();
    const o = ctx.createOscillator(),
      g = ctx.createGain(),
      at = ctx.currentTime + start;
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    o.frequency.exponentialRampToValueAtTime(end, at + length);
    g.gain.setValueAtTime(v, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + length);
    o.connect(g).connect(ctx.destination);
    o.start(at);
    o.stop(at + length);
  } catch (e) {}
}
