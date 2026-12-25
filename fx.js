/* effects for right and wrong answers: button colour, screen flash, confetti, sound and vibration */
import { beep } from "./sfx.js";
function sound(ok) {
  if (ok) [660, 880, 1320].forEach((f, i) => beep(f, 0.2, "triangle", i * 0.08));
  else [220, 155].forEach((f, i) => beep(f, 0.22, "sawtooth", i * 0.12));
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