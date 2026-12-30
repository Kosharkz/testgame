/* looping background music: put your file at assets/bgm.mp3 */
import { clipPlaying } from "./games.js";
import { icon } from "./icons.js";

const read = (key, fallback) => {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch (e) {
    return fallback;
  }
};
const write = (key, value) => {
  try {
    localStorage.setItem(key, value);
  } catch (e) {}
};

const bg = new Audio("assets/bgm.mp3");
bg.loop = true;
let on = read("bw_music", "on") !== "off",
  volume = Math.min(100, Math.max(0, Number(read("bw_volume", 25)) || 0)),
  touched = false,
  missing = false,
  context,
  gain;

/* iPhones and iPads ignore audio.volume, so those need a Web Audio volume control instead */
const probe = new Audio();
probe.volume = 0.5;
const volumeLocked = probe.volume !== 0.5;

const btn = document.querySelector("#soundBtn");
const slider = document.createElement("input");
Object.assign(slider, { type: "range", min: 0, max: 100, value: volume, className: "volume" });
slider.setAttribute("aria-label", "Music volume");
btn.before(slider);

function applyVolume() {
  if (gain) gain.gain.value = volume / 100;
  else bg.volume = volume / 100;
}
function connectGain() {
  if (!volumeLocked || context) return;
  context = new AudioContext();
  gain = context.createGain();
  context.createMediaElementSource(bg).connect(gain).connect(context.destination);
  applyVolume();
}
function sync() {
  const audible = on && volume > 0;
  if (btn.dataset.state !== String(audible)) {
    btn.dataset.state = String(audible);
    btn.innerHTML = icon(audible ? "soundOn" : "soundOff");
  }
  btn.title = on ? "Music on" : "Music off";
  /* silent when the page is in the background, or while a music round or clip is on screen */
  const want =
    audible && touched && !missing && !document.hidden && !clipPlaying() && !document.querySelector("[data-clip]");
  if (want && context && context.state !== "running") context.resume().catch(() => {});
  if (want && bg.paused) bg.play().catch(() => {});
  if (!want && !bg.paused) bg.pause();
}
bg.onerror = () => {
  missing = true;
};
/* browsers only allow sound after the first tap or key press */
["pointerdown", "keydown"].forEach((type) =>
  addEventListener(type, () => {
    touched = true;
    connectGain();
    sync();
  }),
);
btn.onclick = () => {
  on = !on;
  write("bw_music", on ? "on" : "off");
  sync();
};
slider.oninput = () => {
  volume = Number(slider.value);
  write("bw_volume", volume);
  if (volume > 0 && !on) {
    on = true;
    write("bw_music", "on");
  }
  applyVolume();
  sync();
};
document.addEventListener("visibilitychange", sync);
addEventListener("pagehide", () => bg.pause());
applyVolume();
setInterval(sync, 400);
sync();