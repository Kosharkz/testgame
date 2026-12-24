// name | birth date | country
const M=`SeoYeon|2003-08-06|KR,HyeRin|2007-04-12|KR,JiWoo|2005-10-24|KR,ChaeYeon|2004-12-04|KR,YooYeon|2001-02-09|KR,SooMin|2007-10-03|KR,NaKyoung|2002-10-13|KR,YuBin|2005-02-03|KR,Kaede|2005-12-20|JP,DaHyun|2003-01-08|KR,Kotone|2004-03-10|JP,YeonJi|2008-01-08|KR,Nien|2003-06-02|TW,SoHyun|2002-10-13|KR,Xinyu|2002-05-25|CN,Mayu|2002-05-12|JP,Lynn|2006-04-12|JP,JooBin|2009-01-16|KR,HaYeon|2007-08-01|KR,ShiOn|2006-04-03|KR,ChaeWon|2007-05-02|KR,Sullin|2006-11-30|TH,SeoAh|2010-06-11|KR,JiYeon|2004-02-13|KR`.split(",").map((s,i)=>{const[n,d,c]=s.split("|");return{id:i+1,n,c,d:d.split("-").map(Number)}});
const TITLES=["Generation","Rising","Girls Never Die","Are You Alive","Girls' Capitalism","Cherry Talk","Invincible","Hit the Floor","Inner Dance","Untitled"];

/* official 30s previews from Apple's iTunes Search API */
let songCache=null;
export function loadSongs(){
  if(songCache)return Promise.resolve(songCache);
  return new Promise(done=>{
    const s=document.createElement("script"),end=v=>{clearTimeout(t);s.remove();if(v.length)songCache=v;done(v)},t=setTimeout(()=>end([]),7000);
    window.__songs=r=>end(TITLES.map(title=>{const h=r.results.find(x=>/triples|acid angel|krystal|lovelution|evolution|visionary|glow|aria|nxt/i.test(x.artistName)&&x.previewUrl&&x.trackName.toLowerCase().startsWith(title.toLowerCase()));return h&&{title,url:h.previewUrl}}).filter(Boolean));
    s.onerror=()=>end([]);s.src="https://itunes.apple.com/search?term=tripleS&entity=song&limit=200&callback=__songs";document.head.append(s);
  });
}
const audio=new Audio();let stopT;
export function playClip(url,sec){clearTimeout(stopT);audio.src=url;audio.onplaying=()=>{stopT=setTimeout(()=>audio.pause(),sec*1000)};audio.play().catch(()=>alert("Could not play the audio."))}
export async function findVoices(){const r=await Promise.all(M.map(m=>fetch(`assets/voices/s${m.id}.mp3`,{method:"HEAD"}).then(x=>x.ok?m.id:0).catch(()=>0)));return r.filter(Boolean)}

export function guessGames(H){
  const {app,ent,esc,shuffle}=H;
  const memberOpts=()=>M.map(m=>({v:m.id,label:m.n}));
  const stats=(g,p)=>{const pl=H.playOf(p.uid)||{},done=ent(pl.d);const sum=x=>ent(x).reduce((n,[,v])=>n+(typeof v==="object"?Object.keys(v).length:v),0);return{done:done.length,ok:done.filter(e=>e[1]>=0).length,cost:sum(pl.m)+sum(pl.h),ms:done.reduce((n,e)=>n+Math.max(0,e[1]),0)}};
  function make({name,icon,how,secs=180,rounds,options=memberOpts,media}){
    return{name,icon,mode:"Everyone for themselves",how:[how,"Most correct wins. Ties go to fewer hints and wrong guesses, then the faster time.","Top 3 win 3, 2 and 1 badges."],
    init:()=>({}),
    async setup(){const r=await rounds();return{secs,cfg:{rounds:r.map(x=>x.show),options:r.options||null},secret:{answers:r.map(x=>x.ans)}}},
    render(g){
      const gs=H.gs(),pl=H.playOf(H.uid())||{},i=ent(pl.d).length,list=H.arr(g.cfg.rounds);
      if(i>=list.length){const s=stats(g,{uid:H.uid()});return{html:`<div class="game-box"><h3>Done</h3><p class="sub">${s.ok} of ${list.length} correct. Waiting for the others…</p></div>`,bind(){}}}
      (gs.start=gs.start||{})[i]=gs.start[i]||H.now();
      const missed=Object.keys((pl.m||{})[i]||{}).map(Number),hints=(pl.h||{})[i]||0,opts=g.cfg.options?H.arr(g.cfg.options):options(),ans=H.arr(g.secret.answers)[i];
      const v=media(list[i],{missed,hints,ans});
      return{html:`<div class="game-box"><p class="sub">ROUND ${i+1} OF ${list.length}</p>${v}<div class="guess-grid">${opts.map(o=>`<button class="choice" data-g="${o.v}" ${missed.includes(o.v)?"disabled":""}>${esc(o.label)}</button>`).join("")}</div><button class="btn ghost small" id="skip">Skip round</button></div>`,
      bind(){
        app.querySelectorAll("[data-g]").forEach(b=>b.onclick=()=>{const c=+b.dataset.g;H.myWrite(c===ans?{["d/"+i]:H.now()-gs.start[i]}:{[`m/${i}/${c}`]:1});H.later(150)});
        app.querySelector("#skip").onclick=()=>{H.myWrite({["d/"+i]:-1});H.later(150)};
        app.querySelector("[data-clip]")?.addEventListener("click",e=>playClip(e.target.dataset.clip,+e.target.dataset.sec));
        app.querySelector("#hint")?.addEventListener("click",()=>{H.myWrite({["h/"+i]:hints+1});H.later(150)});
      }};
    },
    host(g,ps){const n=H.arr(g.cfg.rounds).length;if((ps.length&&ps.every(p=>stats(g,p).done>=n))||H.timeUp(g))H.resolveNow()},
    resolve(g,ps){const sorted=[...ps].sort((a,b)=>{const x=stats(g,a),y=stats(g,b);return y.ok-x.ok||x.cost-y.cost||x.ms-y.ms}),aw=H.top3(sorted,p=>stats(g,p).ok>0);
      return H.finish(aw[sorted[0]?.uid]?`${sorted[0].name} wins ${name}!`:"Nobody got one right.",aw,sorted.map(p=>{const s=stats(g,p);return H.mkLine(p,`${s.ok} correct · ${s.cost} hints/misses${aw[p.uid]?` · ${aw[p.uid]} 🏅`:""}`)}))}
    };
  }
  const five=ids=>shuffle(ids).slice(0,5);
  const pics=()=>five(M.map(m=>m.id)).map(id=>({show:{id},ans:id}));
  const info=(a,g)=>{const x=M[a-1],y=M[g-1],c=(t,u)=>t===u?`<td class="hit">${u}</td>`:`<td>${u} ${t>u?"↑":"↓"}</td>`;return`<tr><th>${y.n}</th>${c(x.id,y.id)}${c(x.d[0],y.d[0])}${c(x.d[1],y.d[1])}${c(x.d[2],y.d[2])}<td class="${x.c===y.c?"hit":""}">${y.c}</td></tr>`};
  return{
    zoom:make({name:"Zoomed In",icon:"🔍",how:"Name the member from a close-up. Each wrong guess zooms out.",rounds:async()=>pics(),media:(r,{missed})=>`<div class="zoom"><img src="${H.memberImg(r.id)}" style="transform:scale(${Math.max(1,6-missed.length)})" alt="mystery member"></div>`}),
    info:make({name:"Member-dle",icon:"🧩",how:"Find the secret member. Arrows show whether the secret S number or birth date is higher or lower.",secs:240,rounds:async()=>pics().slice(0,3),media:(r,{missed,ans})=>`<div class="scroll"><table class="dle"><tr><th>Guess</th><th>S</th><th>Year</th><th>Month</th><th>Day</th><th>From</th></tr>${missed.map(g=>info(ans,g)).join("")}</table></div>`}),
    song:make({name:"One-Second Song",icon:"🎧",how:"You hear 1 second of a title track. Each hint adds 5 more seconds.",secs:200,rounds:async()=>{const s=await loadSongs(),r=shuffle(s.map((x,i)=>({show:{url:x.url},ans:i+1}))).slice(0,5);r.options=s.map((x,i)=>({v:i+1,label:x.title}));return r},media:(r,{hints})=>{const sec=1+5*hints;return`<button class="btn primary" data-clip="${r.url}" data-sec="${sec}">▶ Play ${sec}s</button> ${hints<3?`<button class="btn soft" id="hint">Hint: +5s</button>`:""}`}}),
    voice:make({name:"Whose Voice?",icon:"🎙️",how:"Listen to a clip and name the member.",rounds:async()=>five(await findVoices()).map(id=>({show:{url:`assets/voices/s${id}.mp3`},ans:id})),media:r=>`<button class="btn primary" data-clip="${r.url}" data-sec="8">▶ Play voice</button>`}),
    number:make({name:"S Number Rush",icon:"🔢",how:"See a member, tap their S number. Be quick.",secs:90,options:()=>M.map(m=>({v:m.id,label:"S"+m.id})),rounds:async()=>pics(),media:r=>`<div class="zoom"><img src="${H.memberImg(r.id)}" alt="member"></div>`})
  };
}
