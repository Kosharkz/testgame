/* YOUR FIRST CLASS OBJEKTS for Objekt Match.

   1. Put the pictures in assets/objekts/, one folder per season if you like.
   2. List each file below, path written from assets/objekts/.
   The file name must contain the member number: S1 to S24.
   The folder name is shown on the card as the season.

     "Atom01/S1-101Z.jpg",
     "Atom01/S1-102Z.jpg",
     "Binary01/S1-101Z.jpg",

   Names are case-sensitive on GitHub Pages.
   A member with nothing listed uses assets/objekts/s1.jpg (etc.), or the portrait.
*/
/* Divine02: every member (S1 to S24), objekts 101Z to 108Z */
export const OBJEKTS = [];
for (let s = 1; s <= 24; s++)
  for (let n = 101; n <= 108; n++) OBJEKTS.push(`Divine02/S${s}-${n}Z.jpg`);