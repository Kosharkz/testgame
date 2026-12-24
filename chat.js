/* room chat: lives outside #app so game screens never wipe what you are typing */
let box,list,input,btn,send,seen=0,count=0;
function build(){
  box=document.createElement("div");box.className="chat";box.hidden=true;
  box.innerHTML=`<section class="chat-panel" hidden><div class="chat-list" aria-live="polite"></div><form><input maxlength="200" placeholder="Message the room" aria-label="Message"><button class="btn primary small">Send</button></form></section><button class="btn primary chat-toggle" type="button">Chat</button>`;
  document.body.append(box);
  list=box.querySelector(".chat-list");input=box.querySelector("input");btn=box.querySelector(".chat-toggle");
  const panel=box.querySelector("section");
  btn.onclick=()=>{panel.hidden=!panel.hidden;if(!panel.hidden){seen=count;label();list.scrollTop=list.scrollHeight;input.focus()}else label()};
  box.querySelector("form").onsubmit=e=>{e.preventDefault();const t=input.value.trim();if(t&&send){send(t);input.value=""}};
}
function label(){const open=!box.querySelector("section").hidden,n=count-seen;btn.textContent=open?"Close chat":n>0?`Chat (${n} new)`:"Chat"}
export function updateChat(messages,myUid,onSend){
  if(!box)build();
  send=onSend;box.hidden=false;
  const all=Object.values(messages||{}).sort((a,b)=>a.at-b.at);
  if(all.length!==count){
    count=all.length;
    list.replaceChildren(...all.slice(-50).map(m=>{const p=document.createElement("p"),b=document.createElement("b");p.className=m.uid===myUid?"me":"";b.textContent=m.name+": ";p.append(b,m.text);return p}));
    list.scrollTop=list.scrollHeight;
  }
  if(!box.querySelector("section").hidden)seen=count;
  label();
}
export function hideChat(){if(!box)return;box.hidden=true;box.querySelector("section").hidden=true;list.replaceChildren();input.value="";seen=count=0}
