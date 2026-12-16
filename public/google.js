/* Mis tareas: conexión con Google (Firebase, Gmail, Calendar), Gemini y Groq.
   Le da a app.js las mismas piezas que tenía en Claude: db, mcp, sample y dictation. */
(function(){
"use strict";
const $=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const cfg=window.FIREBASE_CONFIG;
const ready=cfg&&cfg.apiKey&&!/PENDIENTE/.test(cfg.apiKey);

/* ---------- estilos de la pantalla de entrada y de Ajustes ---------- */
const css=document.createElement("style");
css.textContent=`
#gate{position:fixed;inset:0;z-index:50;background:#000;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;padding:32px;text-align:center;font-family:Inter,system-ui,sans-serif}
#gate h1{font-size:34px;font-weight:600;margin:0;background:linear-gradient(90deg,#fff,#c8f560);-webkit-background-clip:text;background-clip:text;color:transparent}
#gate p{color:#9a9a9a;margin:0;max-width:300px;line-height:1.5}
#gate button{background:#c8f560;color:#000;border:0;border-radius:999px;padding:13px 22px;font:600 16px Inter,system-ui,sans-serif}
#gearb{position:fixed;top:calc(env(safe-area-inset-top) + 14px);right:16px;z-index:20;width:38px;height:38px;border-radius:50%;background:#0d0d0d;border:1px solid #262626;color:#bdbdbd;font-size:17px;display:grid;place-items:center;padding:0;min-height:0}
#gdlg{background:#0a0a0a;color:#eee;border:1px solid #262626;border-radius:22px;padding:0;width:min(560px,94vw);max-height:88vh}
#gdlg::backdrop{background:rgba(0,0,0,.7)}
#gdlg form{padding:20px;display:grid;gap:14px}
#gdlg h2{margin:0;font-size:20px}#gdlg h3{margin:8px 0 0;font-size:15px;color:#c8f560}
#gdlg label{display:grid;gap:6px;font-size:13px;color:#a8a8a8}
#gdlg input{background:#111;border:1px solid #2a2a2a;color:#fff;border-radius:12px;padding:10px 12px;font:15px Inter,system-ui,sans-serif;width:100%;box-sizing:border-box}
#gdlg .s{font-size:12px;color:#8a8a8a;line-height:1.5;margin:0}
#gdlg .s a{color:#c8f560}
#gdlg .pr{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,2fr) auto;gap:6px;align-items:center}
#gdlg .row{display:flex;gap:8px;flex-wrap:wrap}
#gdlg .ok{color:#c8f560}#gdlg .no{color:#ff9f1c}
`;
document.head.appendChild(css);

/* ---------- Firebase ---------- */
let fs=null,user=null;
if(ready){firebase.initializeApp(cfg);fs=firebase.firestore();try{fs.enablePersistence({synchronizeTabs:true}).catch(()=>{})}catch(e){}}

const conn={geminiKey:"",groqKey:"",puentes:[]}; // puentes: [{name,url,main}]
let connRef=null;
function loadConn(){try{Object.assign(conn,JSON.parse(localStorage.getItem("mt-conn")||"{}"))}catch(e){}}
async function saveConn(){localStorage.setItem("mt-conn",JSON.stringify(conn));if(connRef)await connRef.set(conn)}
loadConn();

function gate(msg,btn){
 let g=$("gate");if(!g){g=document.createElement("div");g.id="gate";document.body.appendChild(g)}
 g.innerHTML=`<h1>Mis tareas</h1><p>${msg}</p>${btn?`<button id="gateb">${btn}</button>`:""}`;
 return g;
}
function signIn(){
 const p=new firebase.auth.GoogleAuthProvider();p.setCustomParameters({prompt:"select_account"});
 firebase.auth().signInWithPopup(p).catch(e=>{
  if(e&&(e.code==="auth/popup-blocked"||e.code==="auth/operation-not-supported-in-this-environment"))return firebase.auth().signInWithRedirect(p);
  if(e&&e.code!=="auth/popup-closed-by-user")gate("No pude entrar: "+esc(e.message||e.code),"Intentar otra vez").querySelector("#gateb").onclick=signIn;
 });
}

/* ---------- db: lo mismo que usaba app.js, guardado en users/<tu id>/ ---------- */
function scopedDb(uid){
 const base=fs.collection("users").doc(uid);
 return {collection:n=>base.collection(n),doc:p=>{const [c,d]=p.split("/");return base.collection(c).doc(d)}};
}

/* ---------- puentes de Google (Apps Script en cada cuenta) ---------- */
async function bridge(url,body){
 const r=await fetch(url,{method:"POST",headers:{"Content-Type":"text/plain;charset=utf-8"},body:JSON.stringify(body),redirect:"follow"});
 if(!r.ok)throw {code:"tool_error",message:"HTTP "+r.status};
 const j=await r.json();if(j.error)throw {code:j.code||"tool_error",message:j.error};return j;
}
const mainBridge=()=>conn.puentes.find(p=>p.main&&p.url)||conn.puentes.find(p=>p.url);
const mcp={async callTool(server,tool,args){
 if(server==="Google Calendar"){
  const b=mainBridge();if(!b)throw {code:"server_not_connected"};
  const j=await bridge(b.url,{a:"cal."+tool,args});return {payload:j.payload||{}};
 }
 if(server==="Gmail"&&tool==="search_threads"){
  const list=conn.puentes.filter(p=>p.url);if(!list.length)throw {code:"server_not_connected"};
  const res=await Promise.allSettled(list.map(p=>bridge(p.url,{a:"mail.search",args})));
  const threads=[];let ok=0;
  for(const r of res)if(r.status==="fulfilled"){ok++;threads.push(...((r.value.payload&&r.value.payload.threads)||[]))}
  if(!ok)throw res[0].reason;
  threads.sort((x,y)=>(y.date||0)-(x.date||0));
  return {payload:{threads}};
 }
 throw {code:"tool_error",message:"No disponible"};
}};

/* ---------- sample: Gemini (gratis con clave de Google AI Studio) ---------- */
async function gemini(prompt,json){
 if(!conn.geminiKey)throw {code:"no_key"};
 const body=JSON.stringify({contents:[{role:"user",parts:[{text:prompt}]}],generationConfig:{temperature:0.2,...(json?{responseMimeType:"application/json"}:{})}});
 let last="tool_error";
 for(const m of ["gemini-3.5-flash","gemini-3-flash-preview","gemini-3.1-flash-lite","gemini-flash-latest","gemini-3.5-flash-lite","gemini-flash-lite-latest"]){
  let r;try{r=await fetch("https://generativelanguage.googleapis.com/v1beta/models/"+m+":generateContent",{method:"POST",headers:{"Content-Type":"application/json","x-goog-api-key":conn.geminiKey.trim()},body,signal:AbortSignal.timeout?AbortSignal.timeout(30000):undefined})}catch(e){last="tool_error";continue}
  if(r.ok){const j=await r.json();return ((j.candidates||[])[0]?.content?.parts||[]).filter(p=>!p.thought).map(p=>p.text||"").join("")}
  if(r.status===400||r.status===401||r.status===403)throw {code:"bad_key"};
  last=r.status===429?"rate_limited":"tool_error";
  if(r.status===404)continue;await new Promise(z=>setTimeout(z,400));
 }
 throw {code:last};
}
const sample=async p=>({text:await gemini(p,false)});
sample.json=async p=>{const t=await gemini(p,true);try{return JSON.parse(t)}catch(e){const m=t.match(/\{[\s\S]*\}/);if(m)return JSON.parse(m[0]);throw {code:"bad"}}};

/* ---------- dictation: grabar y transcribir con Groq (gratis), o dictado del celular ---------- */
function makeDict(){
 const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
 const canRec=!!(navigator.mediaDevices&&window.MediaRecorder);
 if(!(conn.groqKey&&canRec)&&!SR)return null;
 let finalCb=()=>{},stateCb=()=>{},rec=null,stream=null,chunks=[],recog=null;
 const set=s=>stateCb({state:s});
 async function transcribe(blob){
  if(blob.size<2000){set("idle");return}
  set("transcribing");
  const fd=new FormData();fd.append("file",blob,"nota."+(/mp4/.test(blob.type)?"m4a":"webm"));fd.append("model","whisper-large-v3");fd.append("language","es");fd.append("response_format","json");
  fd.append("prompt","Mariana, Aetheron Labs, Daimond Studio, Cabrona, Claude, Instagram, TikTok, reunión, contenido, tareas.");
  try{const r=await fetch("https://api.groq.com/openai/v1/audio/transcriptions",{method:"POST",headers:{Authorization:"Bearer "+conn.groqKey},body:fd});
   if(r.ok){const j=await r.json();if(j.text)finalCb({text:j.text.trim()})}else window.mtToast&&window.mtToast(r.status===429?"Límite gratis por ahora. Espera unos minutos.":"No pude transcribir ("+r.status+").")}
  catch(e){window.mtToast&&window.mtToast("Sin conexión para transcribir.")}
  set("idle");
 }
 return {
  onFinal(cb){finalCb=cb},onState(cb){stateCb=cb},
  async start(){
   if(conn.groqKey&&canRec){
    try{stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}})}catch(e){throw {code:"not_granted"}}
    const type=["audio/mp4","audio/webm;codecs=opus","audio/webm"].find(t=>MediaRecorder.isTypeSupported(t))||"";
    rec=new MediaRecorder(stream,type?{mimeType:type}:undefined);chunks=[];
    rec.ondataavailable=e=>{if(e.data&&e.data.size)chunks.push(e.data)};
    rec.onstop=()=>{stream.getTracks().forEach(t=>t.stop());transcribe(new Blob(chunks,{type:rec.mimeType||type||"audio/mp4"}))};
    rec.start(1000);set("listening");return}
   recog=new SR();recog.lang="es-CO";recog.continuous=true;recog.interimResults=false;
   recog.onresult=e=>{for(let i=e.resultIndex;i<e.results.length;i++)if(e.results[i].isFinal)finalCb({text:e.results[i][0].transcript})};
   recog.onend=()=>{recog=null;set("idle")};recog.start();set("listening");
  },
  async stop(){if(rec&&rec.state!=="inactive")rec.stop();else if(recog)recog.stop()}
 };
}

/* ---------- lo que app.js pide ---------- */
let dbP=null;
window.claude={async use(k){
 if(k==="db")return dbP;
 if(k==="mcp")return conn.puentes.some(p=>p.url)?mcp:null;
 if(k==="sample")return conn.geminiKey?sample:null;
 if(k==="dictation")return makeDict();
 return null;
}};

/* ---------- Ajustes ---------- */
function settings(){
 let d=$("gdlg");if(!d){d=document.createElement("dialog");d.id="gdlg";document.body.appendChild(d)}
 const rows=conn.puentes.map((p,i)=>`<div class="pr"><input data-pn="${i}" value="${esc(p.name)}" placeholder="Cuenta"><input data-pu="${i}" value="${esc(p.url)}" placeholder="URL del puente (termina en /exec)"><button type="button" class="sm ghost" data-px="${i}">✕</button></div>`).join("");
 d.innerHTML=`<form method="dialog">
 <h2>Ajustes y conexiones</h2>
 <p class="s">Entraste como ${esc(user&&user.email||"")}. Todo esto queda guardado solo en tu cuenta.</p>
 <h3>Correo y Calendar</h3>
 <p class="s">Cada cuenta de correo tiene su "puente" (un pequeño script de Google en esa cuenta). La primera es la principal y crea tus avisos en Google Calendar. Las instrucciones están en el archivo <b>apps-script/LEEME.md</b> de tu repositorio, o pídeselas a Claude.</p>
 ${rows||'<p class="s no">Aún no hay ninguna cuenta conectada.</p>'}
 <div class="row"><button type="button" class="sm" id="padd">+ Agregar cuenta</button></div>
 <h3>Entender lo que dices (Gemini, gratis)</h3>
 <label>Clave de Google AI Studio <input id="kgem" type="password" autocomplete="off" placeholder="${conn.geminiKey?"guardada ✓":"AIza…"}"></label>
 <p class="s">Sácala gratis en <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a> con tu Gmail.</p>
 <h3>Grabar con buena transcripción (Groq, gratis)</h3>
 <label>Clave de Groq <input id="kgroq" type="password" autocomplete="off" placeholder="${conn.groqKey?"guardada ✓":"gsk_…"}"></label>
 <p class="s">Sácala gratis en <a href="https://console.groq.com/keys" target="_blank" rel="noopener">console.groq.com/keys</a>. Sin clave uso el dictado del celular.</p>
 <div class="row"><button class="go" id="gsave" value="save">Guardar</button><button class="ghost sm" value="cancel">Cerrar</button><button type="button" class="ghost sm" id="gout">Salir de la cuenta</button></div>
 </form>`;
 const read=()=>{d.querySelectorAll("[data-pn]").forEach(x=>conn.puentes[+x.dataset.pn].name=x.value.trim());d.querySelectorAll("[data-pu]").forEach(x=>conn.puentes[+x.dataset.pu].url=x.value.trim())};
 d.querySelector("#padd").onclick=()=>{read();conn.puentes.push({name:conn.puentes.length?"":"Mariana",url:"",main:!conn.puentes.length});settings()};
 d.querySelectorAll("[data-px]").forEach(b=>b.onclick=()=>{read();conn.puentes.splice(+b.dataset.px,1);if(conn.puentes.length&&!conn.puentes.some(p=>p.main))conn.puentes[0].main=true;settings()});
 d.querySelector("#gout").onclick=()=>firebase.auth().signOut().then(()=>location.reload());
 d.querySelector("#gsave").onclick=async e=>{e.preventDefault();read();
  const bad=conn.puentes.find(p=>p.url&&!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(p.url));
  if(bad){alertMsg("La URL de "+(bad.name||"una cuenta")+" debe verse como https://script.google.com/macros/s/…/exec");return}
  const g=d.querySelector("#kgem").value.trim(),q=d.querySelector("#kgroq").value.trim();if(g)conn.geminiKey=g;if(q)conn.groqKey=q;
  conn.puentes=conn.puentes.filter(p=>p.url||p.name);
  await saveConn();d.close();location.reload()};
 if(!d.open)d.showModal();
}
function alertMsg(t){const s=$("gdlg").querySelector(".s");s.textContent=t;s.className="s no"}
function gear(){if($("gearb"))return;const b=document.createElement("button");b.id="gearb";b.type="button";b.setAttribute("aria-label","Ajustes");b.textContent="⚙︎";b.onclick=settings;document.body.appendChild(b)}

/* ---------- arranque ---------- */
function startApp(){const s=document.createElement("script");s.src="app.js?v="+(window.APP_VERSION||"1");document.body.appendChild(s)}
document.addEventListener("DOMContentLoaded",()=>{
 if(!ready){gate("Falta terminar la conexión con Firebase. Claude la deja lista en cuanto crees el proyecto.");return}
 gate("Cargando…");
 firebase.auth().onAuthStateChanged(async u=>{
  if(!u){gate("Tu lista de tareas, tus ideas y todos tus correos en un solo lugar.","Entrar con Google").querySelector("#gateb").onclick=signIn;return}
  user=u;connRef=fs.collection("users").doc(u.uid).collection("config").doc("conexiones");
  try{const s=await connRef.get();if(s.exists)Object.assign(conn,s.data());else if(conn.puentes.length||conn.geminiKey||conn.groqKey)await connRef.set(conn);localStorage.setItem("mt-conn",JSON.stringify(conn))}catch(e){}
  dbP=scopedDb(u.uid);
  $("gate").remove();gear();startApp();
  if(location.hash==="#ajustes")setTimeout(settings,300);
 });
});
window.mtSettings=()=>settings();
})();
