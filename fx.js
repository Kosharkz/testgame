/* effects for right and wrong answers: button colour, screen flash, confetti, sound and vibration */
let audio;
function tone(freq, start, length, type) {
  const osc = audio.createOscillator(),
    vol = audio.createGain(),
    at = audio.currentTime + start;
  osc.type = type;
  osc.frequency.value = freq;
  vol.gain.setValueAtTime(0.12, at);
  vol.gain.exponentialRampToValueAtTime(0.001, at + length);
  osc.connect(vol).connect(audio.destination);
  osc.start(at);
  osc.stop(at + length);
}
function sound(ok) {
  try {
    /* the speaker button also silences the effects */
    if (localStorage.getItem("bw_music") === "off") return;
  } catch (e) {}
  try {
    audio = audio || new AudioContext();
    audio.resume();
    if (ok) [660, 880, 1320].forEach((f, i) => tone(f, i * 0.08, 0.2, "triangle"));
    else [220, 155].forEach((f, i) => tone(f, i * 0.12, 0.22, "sawtooth"));
  } catch (e) {}
}
function add(className, text, style = {}) {
  const el = document.createElement("div");
  el.className = className;
  el.textContent = text;
  Object.assign(el.style, style);
  document.body.append(el);
  setTimeout(() => el.remove(), 900);
  return el;
}
export function answerEffect(ok, button, rightButton) {
  const box = button.getBoundingClientRect();
  button.classList.add(ok ? "fx-good" : "fx-bad");
  rightButton?.classList.add("fx-good");
  add(`fx-flash ${ok ? "good" : "bad"}`, ok ? "✓" : "✗");
  if (ok) {
    const colours = ["#d8ff4f", "#7cf3ff", "#ff7ac8", "#ffd75e", "#a58bff"];
    for (let i = 0; i < 24; i++) {
      const bit = add("fx-bit", "", {
        left: `${box.left + box.width / 2}px`,
        top: `${box.top + box.height / 2}px`,
        background: colours[i % colours.length],
      });
      const angle = (i / 24) * Math.PI * 2,
        reach = 60 + Math.random() * 90;
      bit.style.setProperty("--x", `${Math.cos(angle) * reach}px`);
      bit.style.setProperty("--y", `${Math.sin(angle) * reach}px`);
    }
  }
  sound(ok);
  navigator.vibrate?.(ok ? 40 : [80, 60, 80]);
}
