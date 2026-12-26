/* difficulty picked by the host in the lobby. lv(easy, normal, hard) */
let read = () => null;
export const useRoomLevel = (fn) => (read = fn);
export const lv = (easy, normal, hard) => ({ easy, hard })[read()] ?? normal;

/* typed answers for Hard mode. Spaces, capitals and punctuation don't matter */
const norm = (s) => String(s).toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]/gu, "");
export const same = (a, b) => norm(a) === norm(b);
export const typeBox = `<div class="type-answer"><input data-type maxlength="60" autocomplete="off" placeholder="Type your answer" aria-label="Your answer"><button class="btn primary" data-send>Answer</button></div>`;
export function bindType(root, gs, key, submit) {
  const input = root.querySelector("[data-type]");
  if (!input) return;
  const button = root.querySelector("[data-send]");
  if (gs.typedKey !== key) [gs.typedKey, gs.typed] = [key, ""];
  /* keep what was typed when the screen redraws */
  input.value = gs.typed;
  input.oninput = () => (gs.typed = input.value);
  button.onclick = () => input.value.trim() && submit(input.value, button);
  /* braces matter: a handler that returns false cancels the key press */
  input.onkeydown = (e) => {
    if (e.key === "Enter" && !e.isComposing) button.click();
  };
  input.focus();
}