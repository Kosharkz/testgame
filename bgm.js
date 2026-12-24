/* looping background music: put your file at assets/bgm.mp3 */
import { clipPlaying } from "./games.js";
const bg=new Audio("assets/bgm.mp3");bg.loop=true;bg.volume=0.25;
let on=true,touched=false,missing=false;
try{on=localStorage.getItem("bw_music")!=="off"}catch(e){}
const btn=document.querySelector("#soundBtn");
function sync(){
  btn.textContent=on?"🔊":"🔇";btn.title=on?"Music on":"Music off";
  /* stay quiet while a music round or a clip is on screen */
  const want=on&&touched&&!missing&&!clipPlaying()&&!document.querySelector("[data-clip]");
  if(want&&bg.paused)bg.play().catch(()=>{});
  if(!want&&!bg.paused)bg.pause();
}
bg.onerror=()=>{missing=true};
/* browsers only allow sound after the first tap or key press */
["pointerdown","keydown"].forEach(t=>addEventListener(t,()=>{touched=true;sync()}));
btn.onclick=()=>{on=!on;try{localStorage.setItem("bw_music",on?"on":"off")}catch(e){}sync()};
setInterval(sync,400);sync();
