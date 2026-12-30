/* results and champion podium: each member's Objekt on a gold, silver or bronze step */
import { OBJEKTS } from "./objekts.js";

/* the first Objekt listed for this member, or her portrait if she has none */
function photo(member) {
  const file = OBJEKTS.find((f) => new RegExp(`(^|/)S${member}-`, "i").test(f));
  return file ? encodeURI(`assets/objekts/${file}`) : `assets/s${member}.jpg`;
}
/* entries: [{ place: 1|2|3, member, name, note }], best first. name and note must already be escaped */
export function podium(entries) {
  const top = entries.slice(0, 3);
  if (!top.length) return "";
  /* second on the left, first in the middle, third on the right */
  const order = [top[1], top[0], top[2]].filter(Boolean);
  return `<div class="podium">${order
    .map(
      (e) =>
        `<figure class="step place-${e.place}"><img src="${photo(e.member)}" onerror="this.onerror=null;this.src='assets/s${e.member}.jpg'" alt="S${e.member}"><figcaption><strong>${e.name}</strong><small>${e.note}</small></figcaption><div class="block"><b>${e.place}</b></div></figure>`,
    )
    .join("")}</div>`;
}
/* equal scores share a place (1, 1, 3) */
export const placeOf = (score, all) => 1 + all.filter((s) => s > score).length;
