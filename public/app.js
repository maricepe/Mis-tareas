{
const $=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pad=n=>String(n).padStart(2,"0");
const iso=d=>d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());
const addDays=(ds,n)=>{const [y,m,d]=ds.split("-").map(Number);return iso(new Date(y,m-1,d+n))};
const nowHM=()=>{const n=new Date();return pad(n.getHours())+":"+pad(n.getMinutes())};
const TY={todo:["✓","Tarea","todo","2"],med:["💊","Medicamento","med","4"],call:["📞","Llamada","call","9"],meet:["👥","Reunión","meet","3"],mail:["✉️","Correo","mail","5"]};
const DUR={todo:180,mail:120,call:60,meet:60,med:30};
const REP={none:"",daily:"Todos los días",weekdays:"Lunes a viernes",weekly:"Cada semana"};
const APP=location.origin+"/";
let db=null,mcp=null,tasks=[],notes=[],days={},cfg={hiddenMail:{},setupDone:false,morning:"07:30",night:"20:00",snooze:120},mails=[],editing=null,noteEditing=null,capType="todo",ready=false;

function toast(t,undo){$("toastt").textContent=t;const u=$("toastu");u.hidden=!undo;u.onclick=()=>{undo&&undo();$("toast").classList.remove("on")};$("toast").classList.add("on");clearTimeout(toast.t);toast.t=setTimeout(()=>$("toast").classList.remove("on"),undo?6000:3000)}
function banner(t){const b=$("banner");b.textContent=t||"";b.hidden=!t}
function hm(t){if(!t)return"";let [h,m]=t.split(":").map(Number);const ap=h>=12?"pm":"am";h=h%12||12;return h+(m?":"+pad(m):"")+" "+ap}
function nice(ds){const t=iso(new Date());if(ds===t)return"Hoy";if(ds===addDays(t,1))return"Mañana";const [y,m,d]=ds.split("-").map(Number);const s=new Date(y,m-1,d).toLocaleDateString("es-CO",{weekday:"long",day:"numeric",month:"short"});return s.charAt(0).toUpperCase()+s.slice(1)}
function remTxt(r){r=+r||0;return r===0?"a la hora":r===1440?"1 día antes":r>=60?(r/60)+" h antes":r+" min antes"}
function durTxt(m){m=+m||0;return m>=60?(m/60)+(m===60?" hora":" horas"):m+" min"}
function durOf(t){return t.dur===0||t.dur===""?0:(+t.dur||DUR[t.type]||180)}

/* ---------- guardar ---------- */
const strip=o=>{const c={...o};delete c.id;return c};
async function put(col,id,data){if(db){await db.collection(col).doc(id).set(data)}else{const k="tar-"+col;const all=JSON.parse(localStorage.getItem(k)||"{}");all[id]=data;localStorage.setItem(k,JSON.stringify(all));loadLocal()}}
async function del(col,id){if(db){await db.collection(col).doc(id).delete()}else{const k="tar-"+col;const all=JSON.parse(localStorage.getItem(k)||"{}");delete all[id];localStorage.setItem(k,JSON.stringify(all));loadLocal()}}
async function saveCfg(patch,quiet){Object.assign(cfg,patch);if(db){try{await db.doc("config/main").update(patch)}catch(e){await db.doc("config/main").set({...cfg})}}else localStorage.setItem("tar-cfg",JSON.stringify(cfg));if(!quiet)render()}
function loadLocal(){try{tasks=Object.entries(JSON.parse(localStorage.getItem("tar-tasks")||"{}")).map(([id,v])=>({...v,id}));notes=Object.entries(JSON.parse(localStorage.getItem("tar-notes")||"{}")).map(([id,v])=>({...v,id}));days=JSON.parse(localStorage.getItem("tar-days")||"{}");Object.assign(cfg,JSON.parse(localStorage.getItem("tar-cfg")||"{}"))}catch(e){}render()}
async function saveDay(ds,patch){days[ds]={...(days[ds]||{}),...patch};if(db){await db.collection("days").doc(ds).set(days[ds])}else localStorage.setItem("tar-days",JSON.stringify(days))}

/* ---------- entender lo que escribes ---------- */
function parse(raw){
 let t=" "+raw+" ",date=null,time=null,repeat="none",type=null,dur=null;const today=iso(new Date());
 const cut=re=>{const m=t.match(re);if(m)t=t.replace(m[0]," ");return m};
 if(cut(/\b(todos los d[ií]as|cada d[ií]a|diario|diariamente|al d[ií]a)\b/i))repeat="daily";
 else if(cut(/\b(de lunes a viernes|entre semana)\b/i))repeat="weekdays";
 else if(cut(/\b(cada semana|semanal(mente)?)\b/i))repeat="weekly";
 if(cut(/\bpasado ma[ñn]ana\b/i))date=addDays(today,2);
 else if(cut(/\bma[ñn]ana\b(?! en la| por la)/i))date=addDays(today,1);
 else if(cut(/\bhoy\b/i))date=today;
 else{const w=cut(/\b(?:el |este |pr[oó]ximo )?(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)\b/i);if(w){const k=w[1].toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"");const tg=["domingo","lunes","martes","miercoles","jueves","viernes","sabado"].indexOf(k);let n=(tg-new Date().getDay()+7)%7;if(n===0)n=7;date=addDays(today,n)}}
 const dm=t.match(/\b(\d+(?:[.,]5)?|una|media)\s*(horas?|h\b|minutos|min\b)/i);
 if(dm){const n=dm[1].toLowerCase()==="una"?1:dm[1].toLowerCase()==="media"?.5:parseFloat(dm[1].replace(",","."));dur=Math.round(/^h/i.test(dm[2])?n*60:n);t=t.replace(/\b(por|durante|en)\s+$/i,"")}
 let m=cut(/\ba\s+las?\s+(\d{1,2})(?:[:.](\d{2}))?\s*(a\.?\s?m\.?|p\.?\s?m\.?|de la ma[ñn]ana|de la tarde|de la noche)?/i)||cut(/\b(\d{1,2})[:.](\d{2})\s*(a\.?\s?m\.?|p\.?\s?m\.?)?/i)||cut(/\b(\d{1,2})()\s*(a\.?\s?m\.?|p\.?\s?m\.?)(?=\s)/i);
 if(m){let h=+m[1],mi=+(m[2]||0);const ap=(m[3]||"").toLowerCase().replace(/[\s.]/g,"");
  if(/^p|tarde|noche/.test(ap)&&h<12)h+=12;else if((/^a|mañana|manana/.test(ap))&&h===12)h=0;else if(!ap&&h>=1&&h<=6)h+=12;
  if(h<24&&mi<60)time=pad(h)+":"+pad(mi)}
 if(cut(/\b(en la ma[ñn]ana|por la ma[ñn]ana)\b/i)&&!time)time="08:00";
 if(cut(/\b(en la noche|por la noche)\b/i)&&!time)time="20:00";
 if(/\b(pastilla|medicamento|medicina|vitamina|dosis)/i.test(raw))type="med";
 else if(/\b(llamar|llamada|marcarle)\b/i.test(raw))type="call";
 else if(/\b(reuni[oó]n|meeting|cita|junta|videollamada|zoom|meet)\b/i.test(raw))type="meet";
 else if(/\b(responder|contestar|correo|email|mail)\b/i.test(raw))type="mail";
 if((time||repeat!=="none")&&!date)date=today;
 if(time&&date===today&&repeat==="none"&&time<nowHM())date=addDays(today,1);
 let text=t.replace(/\s+/g," ").replace(/\s+([,.])/g,"$1").replace(/^[\s,.-]+|[\s,.-]+$/g,"").trim();
 if(text)text=text.charAt(0).toUpperCase()+text.slice(1);
 return {text:text||raw.trim(),date,time,repeat,type,dur};
}

/* ---------- reglas ---------- */
const rep=t=>t.repeat&&t.repeat!=="none";
// tareas simples (rutinas, vitaminas, ejercicio): no van al calendario ni a los recordatorios
const simple=t=>rep(t)||t.type==="med"||/vitamin|ejercicio|gimnasio|\bgym\b|tomar agua/i.test(t.text||"");
function occursOn(t,ds){if(!t.date||ds<t.date)return false;if(t.repeat==="daily")return true;
 const d=new Date(ds+"T12:00:00");if(t.repeat==="weekdays"){const w=d.getDay();return w>0&&w<6}
 if(t.repeat==="weekly")return d.getDay()===new Date(t.date+"T12:00:00").getDay();return ds===t.date}
function isDone(t,ds){return rep(t)?(t.doneOn||{})[ds]===true:!!t.done}
function skipped(t,ds){return rep(t)&&(t.doneOn||{})[ds]==="skip"}
function todays(){const td=iso(new Date());return tasks.filter(t=>occursOn(t,td)).sort(byTime)}
function byTime(a,b){return (a.time||"99").localeCompare(b.time||"99")||(a.created||0)-(b.created||0)}
function checkDue(t,td){if(!t.time||durOf(t)===0||isDone(t,td)||skipped(t,td))return false;const at=t.checkDay===td&&t.checkAt?t.checkAt:addMinHM(t.time,durOf(t));return nowHM()>=at||(t.checkDay===td&&t.asked)}
function addMinHM(t,mins){const [h,m]=t.split(":").map(Number);const x=h*60+m+mins;return x>=1440?"23:59":pad(Math.floor(x/60))+":"+pad(x%60)}

/* ---------- pintar ---------- */
function taskLi(t,ds){
 const [ic,lab,cls]=TY[t.type]||TY.todo;const done=isDone(t,ds||t.date);
 const late=!done&&ds===iso(new Date())&&t.time&&t.time<nowHM();
 const bell=t.time&&!simple(t)?(t.gcalId?`<span class="bell">🔔 ${esc(remTxt(t.remind))}${durOf(t)?" · te pregunto en "+esc(durTxt(durOf(t))):""}</span>`:`<span class="bell off">🔕 sin aviso todavía</span>`):"";
 const mail=t.mailUrl&&/^https:\/\//.test(t.mailUrl)?`<a class="bell" href="${esc(t.mailUrl)}" target="_blank" rel="noopener">abrir correo</a>`:"";
 const carry=t.carried?`<span class="carry">↪ pasada ${t.carried===1?"1 vez":esc(t.carried)+" veces"}</span>`:"";
 return `<li class="task${done?" done":""}"><button class="chk" data-done="${esc(t.id)}" data-ds="${esc(ds||"")}" aria-pressed="${done}" aria-label="${done?"Desmarcar":"Marcar hecha"}: ${esc(t.text)}"></button>
 <div><div class="tt">${esc(t.text)}</div><div class="meta">${t.time?`<span class="time${late?" late":""}">${esc(hm(t.time))}</span>`:""}<span class="ty ${cls}">${ic} ${esc(lab)}</span>${rep(t)?`<span>🔁 ${esc(REP[t.repeat])}</span>`:""}${skipped(t,ds)?`<span class="carry">hoy no</span>`:""}${carry}${bell}${mail}</div>${t.note?`<div class="meta">${esc(t.note)}</div>`:""}</div>
 <div class="tact"><button data-edit="${esc(t.id)}" aria-label="Editar ${esc(t.text)}">✎</button><button data-qdel="${esc(t.id)}" aria-label="Borrar ${esc(t.text)}">🗑</button></div></li>`}
function render(){
 const now=new Date(),td=iso(now),h=now.getHours();
 const d=now.toLocaleDateString("es-CO",{weekday:"long",day:"numeric",month:"long"});$("today").textContent=d.charAt(0).toUpperCase()+d.slice(1);
 $("hi").textContent=h<12?"Buenos días, Mariana":h<19?"Buenas tardes, Mariana":"Buenas noches, Mariana";
 const tod=todays();
 // ¿ya lo hiciste?
 const due=tod.filter(t=>checkDue(t,td));
 $("nowCard").hidden=!due.length;$("nowSub").textContent=due.length===1?"1 tarea":due.length+" tareas";
 const sn=+cfg.snooze||120;
 $("nowList").innerHTML=due.map(t=>`<div class="ask"><div class="tt">${esc((TY[t.type]||TY.todo)[0])} ${esc(t.text)}</div><div class="meta">Empezaba a las ${esc(hm(t.time))}${t.snoozes?` · ya la pospusiste ${esc(t.snoozes)} ${t.snoozes===1?"vez":"veces"}`:""}</div><div class="row"><button class="go sm" data-yes="${esc(t.id)}">✓ Ya lo hice</button><button class="sm" data-snooze="${esc(t.id)}">⏰ Avísame en ${esc(durTxt(sn))}</button><button class="sm" data-tmr="${esc(t.id)}">➡ Mañana</button></div></div>`).join("");
 const html=tod.map(t=>taskLi(t,td)).join("");
 $("todayList").innerHTML=html||`<li class="empty">Nada para hoy todavía. Escribe arriba lo que vas a hacer hoy.</li>`;
 const doneN=tod.filter(t=>isDone(t,td)).length,left=tod.filter(t=>!isDone(t,td)&&!skipped(t,td)).length;
 $("sDone").textContent=doneN;$("sLeft").textContent=left;
 const nx=tod.filter(t=>!isDone(t,td)&&t.time&&t.time>=nowHM())[0];$("sNext").textContent=nx?hm(nx.time):"—";
 const loose=tasks.filter(t=>!t.date&&!t.done).sort((a,b)=>(b.created||0)-(a.created||0));
 $("loose").innerHTML=loose.map(t=>taskLi(t,null)).join("")||`<li class="empty">Aquí cae lo que anotas sin día, para "cuando me acuerde".</li>`;
 $("setup").hidden=!!cfg.setupDone;
 let up="";for(let i=1;i<=14;i++){const ds=addDays(td,i);const l=tasks.filter(t=>occursOn(t,ds)&&t.repeat!=="daily").sort(byTime);if(l.length)up+=`<p class="grp">${esc(nice(ds))}</p><ul class="list">${l.map(t=>taskLi(t,ds)).join("")}</ul>`}
 $("upcoming").innerHTML=up||`<p class="empty">No tienes nada agendado en las próximas dos semanas.</p>`;
 $("repeating").innerHTML=tasks.filter(rep).sort(byTime).map(t=>taskLi(t,td)).join("")||`<li class="empty">Escribe por ejemplo "tomar vitamina todos los días a las 8am".</li>`;
 const dl=tasks.filter(t=>!rep(t)&&t.done).sort((a,b)=>(b.doneAt||0)-(a.doneAt||0)).slice(0,40);
 $("doneList").innerHTML=dl.map(t=>taskLi(t,t.date)).join("")||`<li class="empty">Lo que vayas tachando aparece aquí.</li>`;
 const noteCard=n=>`<div class="note${n.kind==="idea"?" idea":n.kind==="resolver"?" res":""}"><p>${esc(n.text)}</p><div class="row"><small>${esc(new Date(n.updated||n.created||Date.now()).toLocaleDateString("es-CO",{day:"numeric",month:"short"}))}</small><span class="row" style="gap:2px">${n.kind==="resolver"?`<button class="sm ghost" data-solved="${esc(n.id)}">✓ Resuelto</button>`:""}<button class="sm ghost" data-totask="${esc(n.id)}">→ Tarea</button><button class="sm ghost" data-note="${esc(n.id)}">Editar</button></span></div></div>`;
 const srt=[...notes].sort((a,b)=>(b.updated||0)-(a.updated||0));let nh="";
 for(const [k,lab] of [["resolver","Por resolver"],["idea","Ideas"],["","Notas"]]){const l=srt.filter(n=>(n.kind||"")===k);if(l.length)nh+=`<p class="kind">${lab} · ${l.length}</p><div class="notes">${l.map(noteCard).join("")}</div>`}
 $("notes").innerHTML=nh||`<p class="empty">Aquí quedan tus ideas y lo que tienes por resolver. Grábalas arriba o en la pestaña Hablar.</p>`;
 renderClose(tod,td);renderMail();
 for(const [id,k] of [["cfgMorning","morning"],["cfgNight","night"],["cfgSnooze","snooze"]])if(document.activeElement!==$(id))$(id).value=cfg[k];
 if(document.activeElement!==$("dayNote"))$("dayNote").value=(days[td]||{}).note||"";
}

/* ---------- cierre del día ---------- */
function dayStats(tod,td){const done=tod.filter(t=>isDone(t,td)),miss=tod.filter(t=>!isDone(t,td));return {done,miss,n:tod.length}}
function advice(st){
 const a=[];const {done,miss,n}=st;
 if(!n)return ["Hoy no anotaste nada. Mañana, apenas abras la app, escribe 3 cosas que sí o sí vas a hacer."];
 if(!miss.length)a.push("Hiciste todo lo que planeaste. Mañana puedes subir un poco la meta.");
 else if(done.length/n<.5)a.push(`Planeaste ${n} y lograste ${done.length}. Mañana elige máximo ${Math.max(3,done.length+1)} cosas importantes y deja el resto en "Cuando puedas".`);
 const stuck=miss.filter(t=>(t.carried||0)>=2).sort((a,b)=>b.carried-a.carried)[0];
 if(stuck)a.push(`"${stuck.text}" ya la has pasado ${stuck.carried} veces. Pártela en un primer paso de 20 minutos, o decide si de verdad la vas a hacer.`);
 const snz=miss.filter(t=>(t.snoozes||0)>=2)[0];if(snz)a.push(`Pospusiste "${snz.text}" ${snz.snoozes} veces. Ponla a primera hora mañana, antes de abrir redes.`);
 const nt=miss.filter(t=>!t.time).length;if(nt>=2)a.push(`${nt} de las que no hiciste no tenían hora. Las tareas con hora te avisan y se cumplen más: ponles hora en la mañana.`);
 const meds=miss.filter(t=>t.type==="med");if(meds.length)a.push("Se te pasó un medicamento o vitamina. Ponlo también en Recordatorios del iPhone como Urgente para que suene como alarma.");
 if(!a.length)a.push(`Lograste ${done.length} de ${n}. Revisa qué te quitó tiempo y protege ese bloque mañana.`);
 return a;
}
function renderClose(tod,td){
 const st=dayStats(tod,td);$("cDate").textContent=nice(td);
 $("cBig").textContent=`${st.done.length} de ${st.n}`;$("cMeter").style.width=(st.n?st.done.length/st.n*100:0)+"%";
 $("cLine").textContent=st.n?(st.miss.length?`Te faltaron ${st.miss.length}. Pásalas a mañana o bórralas si ya no importan.`:"Hiciste todo. Bien."):"No tienes tareas para hoy.";
 $("cDone").innerHTML=st.done.map(t=>`<li class="task done"><span></span><div class="tt">${esc(t.text)}</div><span></span></li>`).join("")||`<li class="empty">Todavía nada.</li>`;
 $("cMiss").innerHTML=st.miss.map(t=>`<li class="task"><span></span><div><div class="tt">${esc(t.text)}</div><div class="meta">${t.time?esc(hm(t.time)):"sin hora"}${skipped(t,td)?" · hoy no":""}</div></div><div class="row" style="gap:4px"><button class="sm" data-tmr="${esc(t.id)}">Mañana</button><button class="sm ghost" data-yes="${esc(t.id)}" aria-label="La hice: ${esc(t.text)}">✓</button></div></li>`).join("")||`<li class="empty">Nada pendiente.</li>`;
 $("allTomorrow").hidden=!st.miss.filter(t=>!rep(t)).length;
 $("advice").innerHTML=advice(st).map(x=>`<li>${esc(x)}</li>`).join("");
}

/* ---------- Google Calendar ---------- */
function setSync(ok,t){const g=$("gsync");g.className="sync "+(ok?"ok":"bad");g.textContent=t}
function gErr(e){const c=e&&e.code;if(c==="needs_reauth")return"Revisa la conexión de Google en Ajustes ⚙︎";if(c==="server_not_connected")return"Conecta Google Calendar en Ajustes ⚙︎";if(c==="approval_required"||c==="not_in_manifest"||c==="consent_required")return"Falta tu permiso para Google Calendar";return"No se pudo crear el aviso ahora"}
function stamp(ds,t,mins){const [y,m,d]=ds.split("-").map(Number),[h,mi]=t.split(":").map(Number);const x=new Date(y,m-1,d,h,mi+(mins||0));return iso(x)+"T"+pad(x.getHours())+":"+pad(x.getMinutes())+":00"}
async function gDel(id){if(!mcp||!id)return;try{await mcp.callTool("Google Calendar","delete_event",{eventId:id,notificationLevel:"NONE"})}catch(e){if(e.code!=="tool_error")setSync(false,gErr(e))}}
async function gNew(o){const r=await mcp.callTool("Google Calendar","create_event",{notificationLevel:"NONE",availability:"AVAILABILITY_FREE",...o});return (r.payload&&r.payload.id)||null}
const link=h=>`\n\nAbre la app: ${APP}${h?"#"+h:""}`;
async function mainEvent(t){
 const [ic]=TY[t.type]||TY.todo;const rr={daily:"RRULE:FREQ=DAILY",weekdays:"RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR",weekly:"RRULE:FREQ=WEEKLY"}[t.repeat];
 const r=+t.remind||0,rem=[{method:"popup",minutes:r}];if(r>0&&r<1440)rem.push({method:"popup",minutes:0});
 const len=Math.max(15,Math.min(durOf(t)||15,240));
 return gNew({summary:`${ic} ${t.text}`,description:`${t.note?t.note+"\n":""}Tienes ${durTxt(durOf(t)||15)} para hacerlo.`+link("hoy"),startTime:stamp(t.date,t.time),endTime:stamp(t.date,t.time,len),overrideReminders:rem,availability:t.type==="meet"?"AVAILABILITY_BUSY":"AVAILABILITY_FREE",colorId:(TY[t.type]||TY.todo)[3],...(rr?{recurrenceData:[rr]}:{})});
}
async function checkEvent(t,ds,at){
 return gNew({summary:`🔔 ¿Ya hiciste: ${t.text}?`,description:"Abre la app y elige: Ya lo hice, Avísame más tarde o Mañana."+link("hoy"),startTime:stamp(ds,at),endTime:stamp(ds,at,10),overrideReminders:[{method:"popup",minutes:0}],colorId:"6"});
}
// crea o rehace los avisos de una tarea. t se modifica y se guarda.
async function syncTask(id,t,old){
 if(!mcp){if(t.time&&!simple(t))setSync(false,"Conecta Google Calendar en Ajustes ⚙︎ para recibir avisos");return}
 if(simple(t)){if(t.gcalId||t.checkId){await gDel(t.gcalId);await gDel(t.checkId);t.gcalId=null;t.checkId=null;await put("tasks",id,t)}return}
 const keys=["text","date","time","repeat","remind","type","note","dur"];
 const same=old&&old.gcalId&&keys.every(k=>String(old[k]??"")===String(t[k]??""));
 try{
  if(!same){if(old&&old.gcalId)await gDel(old.gcalId);t.gcalId=null;if(old&&old.checkId)await gDel(old.checkId);t.checkId=null;t.checkDay=null;t.checkAt=null;t.asked=false;
   if(t.date&&t.time)t.gcalId=await mainEvent(t)}
  await ensureCheck(t);
  await put("tasks",id,t);if(t.gcalId)setSync(true,"Avisos al día en Google Calendar");
 }catch(e){setSync(false,gErr(e))}
}
// el aviso "¿ya lo hiciste?" de hoy (o del día de la tarea)
async function ensureCheck(t){
 if(!mcp||!t.time||!t.date||!durOf(t)||simple(t))return;
 const td=iso(new Date());const ds=rep(t)?td:t.date;
 if(rep(t)&&!occursOn(t,td))return;if(isDone(t,ds)||skipped(t,ds))return;
 if(t.checkId&&t.checkDay===ds)return;
 const at=addMinHM(t.time,durOf(t));if(ds===td&&at<=nowHM())return;
 t.checkId=await checkEvent(t,ds,at);t.checkDay=ds;t.checkAt=at;t.asked=false;
}
async function morningEvent(){
 if(!mcp)return;if(cfg.morningId&&cfg.morningAt===cfg.morning)return;
 try{if(cfg.morningId)await gDel(cfg.morningId);const td=iso(new Date());const start=cfg.morning<=nowHM()?addDays(td,1):td;
  const id=await gNew({summary:"☀️ Planea tu día en Mis tareas",description:"Anota lo que vas a hacer hoy y ponle hora a lo que quedó de ayer."+link("nueva"),startTime:stamp(start,cfg.morning),endTime:stamp(start,cfg.morning,10),recurrenceData:["RRULE:FREQ=DAILY"],overrideReminders:[{method:"popup",minutes:0}],colorId:"5"});
  await saveCfg({morningId:id,morningAt:cfg.morning},true)}catch(e){setSync(false,gErr(e))}
}
function nightText(){const td=iso(new Date()),st=dayStats(todays(),td);
 return {summary:st.n?`🌙 Tu día: hiciste ${st.done.length} de ${st.n}`:"🌙 Cierre del día",
  description:(st.done.length?"Hiciste: "+st.done.map(t=>t.text).join(", ")+".\n":"")+(st.miss.length?"No lograste: "+st.miss.map(t=>t.text).join(", ")+".\n":"")+"\nQué cambiar: "+advice(st)[0]+link("cierre")}}
async function nightEvent(){
 if(!mcp)return;const td=iso(new Date());
 try{
  if(cfg.nightDay===td&&cfg.nightId&&cfg.nightAt===cfg.night){const x=nightText();await mcp.callTool("Google Calendar","update_event",{eventId:cfg.nightId,...x,notificationLevel:"NONE"});return}
  if(cfg.nightDay===td&&cfg.nightId)await gDel(cfg.nightId);
  if(cfg.night<=nowHM())return;
  const x=nightText();const id=await gNew({...x,startTime:stamp(td,cfg.night),endTime:stamp(td,cfg.night,15),overrideReminders:[{method:"popup",minutes:0}],colorId:"1"});
  await saveCfg({nightId:id,nightDay:td,nightAt:cfg.night},true);
 }catch(e){if(e&&e.code==="tool_error"&&cfg.nightDay===td){cfg.nightDay=null;}else setSync(false,gErr(e))}
}
let nightT=null;function nightSoon(){clearTimeout(nightT);nightT=setTimeout(async()=>{await nightEvent();await nagSync()},4000)}

/* ---------- recordatorio cada 2 horas con lo que falta hoy ---------- */
const NAG_FROM=9,NAG_TO=19,NAG_EVERY=2;
function pendingNow(){const td=iso(new Date());return tasks.filter(t=>!simple(t)&&!t.done&&(!t.date||t.date<=td))}
function nagText(list){const n=list.length,names=list.map(t=>t.text);
 let s=`📌 ${n} pendiente${n>1?"s":""}: `+names.join(" · ");if(s.length>95)s=s.slice(0,93)+"…";
 return {summary:s,description:"Lo que te falta hoy:\n"+names.map(x=>"• "+x).join("\n")+"\n\nMárcalas como hechas en la app y dejo de recordártelas."+link("hoy")}}
let nagBusy=false;
async function nagSync(){
 if(!mcp||!ready||nagBusy)return;nagBusy=true;
 try{
  const td=iso(new Date()),now=nowHM(),prev=cfg.nag||{};
  if(prev.day&&prev.day!==td)for(const id of Object.values(prev.ids||{}))await gDel(id);
  const ids=prev.day===td?{...(prev.ids||{})}:{};let key=prev.day===td?prev.key:"";
  const list=pendingNow(),slots=[];
  for(let h=NAG_FROM;h<=NAG_TO;h+=NAG_EVERY){const sl=pad(h)+":00";if(sl>now)slots.push(sl)}
  if(!list.length){for(const sl of Object.keys(ids))if(sl>now){await gDel(ids[sl]);delete ids[sl]}key=""}
  else{const x=nagText(list),k=x.description;
   for(const sl of slots){
    const mk=()=>gNew({...x,startTime:stamp(td,sl),endTime:stamp(td,sl,10),overrideReminders:[{method:"popup",minutes:0}],colorId:"11"});
    if(!ids[sl])ids[sl]=await mk();
    else if(k!==key){try{await mcp.callTool("Google Calendar","update_event",{eventId:ids[sl],...x,notificationLevel:"NONE"})}catch(e){ids[sl]=await mk()}}
   }
   key=k}
  await saveCfg({nag:{day:td,ids,key}},true);
 }catch(e){setSync(false,gErr(e))}finally{nagBusy=false}
}

/* ---------- arreglos del día: pasar lo atrasado, crear avisos que falten ---------- */
let dailyRan=false;
async function daily(){
 if(dailyRan||!ready)return;dailyRan=true;const td=iso(new Date());
 const handled=new Set();
 for(const t of tasks.filter(t=>!rep(t)&&!t.done&&t.date&&t.date<td)){
  handled.add(t.id);const c=strip(t);const old={...c};c.date=td;c.carried=(t.carried||0)+1;c.snoozes=0;if(c.time&&c.time<=nowHM())c.time=null;
  if(c.gcalId&&!c.time){await gDel(c.gcalId);c.gcalId=null}
  if(c.checkId){await gDel(c.checkId);c.checkId=null}
  await put("tasks",t.id,c);if(c.time)await syncTask(t.id,c,old);
 }
 if(mcp){for(const t of tasks){if(t.done||handled.has(t.id))continue;const c=strip(t);
   if(simple(c)){if(c.gcalId||c.checkId){await gDel(c.gcalId);await gDel(c.checkId);c.gcalId=null;c.checkId=null;await put("tasks",t.id,c)}continue}
   if(c.time&&c.date&&!c.gcalId&&(rep(c)||c.date>=td)){await syncTask(t.id,c,null);continue}
   const had=c.checkId;await ensureCheck(c).catch(()=>{});if(c.checkId!==had)await put("tasks",t.id,c)}
  await morningEvent();await nightEvent();await nagSync();}
 if(cfg.lastOpen!==td)saveCfg({lastOpen:td},true);
}

/* ---------- acciones sobre una tarea ---------- */
async function markDone(t,ds,val){
 const c=strip(t);const td=iso(new Date());ds=ds||t.date||td;
 if(rep(t)){c.doneOn={...(t.doneOn||{})};if(val)c.doneOn[ds]=true;else delete c.doneOn[ds]}
 else{c.done=val;c.doneAt=val?Date.now():null}
 if(val&&c.checkId&&(c.checkDay===ds||!rep(t))){await gDel(c.checkId);c.checkId=null;c.checkAt=null}
 if(val&&!rep(t)&&c.gcalId&&c.date&&c.time&&stamp(c.date,c.time)>stamp(td,nowHM())){await gDel(c.gcalId);c.gcalId=null}
 await put("tasks",t.id,c);nightSoon();return c;
}
async function snooze(t){
 const c=strip(t),td=iso(new Date()),mins=+cfg.snooze||120;const at=addMinHM(nowHM(),mins);
 if(c.checkId)await gDel(c.checkId);c.checkId=null;c.checkDay=td;c.checkAt=at;c.asked=false;c.snoozes=(t.snoozes||0)+1;
 if(mcp){try{c.checkId=await checkEvent(c,td,at)}catch(e){setSync(false,gErr(e))}}
 await put("tasks",t.id,c);toast(`Te pregunto otra vez a las ${hm(at)}`);
}
async function toTomorrow(t,silent){
 const c=strip(t),td=iso(new Date());
 if(c.checkId){await gDel(c.checkId);c.checkId=null}
 if(rep(t)){c.doneOn={...(t.doneOn||{})};c.doneOn[td]="skip";await put("tasks",t.id,c);if(!silent)toast("Listo, hoy no. Mañana vuelve normal");nightSoon();return}
 const old={...c};c.date=addDays(td,1);c.carried=(t.carried||0)+1;c.snoozes=0;c.asked=false;
 await put("tasks",t.id,c);if(c.time)await syncTask(t.id,c,old);else if(c.gcalId){await gDel(c.gcalId);c.gcalId=null;await put("tasks",t.id,c)}
 if(!silent)toast("Pasada para mañana");nightSoon();
}

/* ---------- Gmail ---------- */
function sname(s){if(!s)return"";if(typeof s==="string")return s.replace(/<.*>/,"").replace(/"/g,"").trim()||s;return s.displayName||s.name||s.email||""}
const ACC_COL=["#c8f560","#ff4d8d","#3d8bff","#a66bff","#ff9f1c","#2ee6d6"];
const ACC_DEF=[{name:"Mariana",email:"",main:true},{name:"Cabrona",email:"cabronainc@gmail.com"},{name:"Aetheron Labs",email:"@aetheronlabs.com"},{name:"Daimond Studio",email:"+daimond, daimondstudio2026@gmail.com"}];
let accSel="all",mailMain="";
const em=x=>((String(x||"").match(/[^\s<>"(),;]+@[^\s<>"(),;]+/)||[""])[0]).toLowerCase();
function accounts(){return (Array.isArray(cfg.accounts)&&cfg.accounts.length?cfg.accounts:ACC_DEF).map((a,i)=>({...a,i,col:ACC_COL[i%ACC_COL.length]}))}
function accToks(e){return String(e||"").toLowerCase().split(/[\s,;]+/).map(t=>t.trim()).filter(t=>/^@[\w.-]+\.\w+$/.test(t)||/^\+[\w.-]+$/.test(t)||/^[^\s@]+@[\w.-]+\.\w+$/.test(t))}
function accHit(e,x){return accToks(e).some(t=>t[0]==="@"?x.endsWith(t):t[0]==="+"?x.includes(t+"@"):x===t)}
function accOf(to){const ac=accounts();to=(to||[]).map(em).filter(Boolean);
 for(const a of ac)if(a.email&&to.some(x=>accHit(a.email,x)))return a.i;
 if(!to.length||(mailMain&&to.includes(mailMain)))return ac.findIndex(a=>a.main);
 return -1}
function renderAcc(){
 const ac=accounts(),cnt={};for(const m of mails)cnt[m.acc]=(cnt[m.acc]||0)+1;
 $("accChips").innerHTML=`<button class="chip" data-acc="all" aria-pressed="${accSel==="all"}">Todas<b>${mails.length||""}</b></button>`+ac.map(a=>`<button class="chip" style="--ac:${a.col}" data-acc="${a.i}" aria-pressed="${accSel===a.i}">${esc(a.name)}<b>${cnt[a.i]||""}</b></button>`).join("")+(cnt[-1]?`<button class="chip" data-acc="-1" aria-pressed="${accSel===-1}">Otras<b>${cnt[-1]}</b></button>`:"");
 $("accList").innerHTML=ac.map(a=>{const st=a.main?["ok","Conectada"]:!a.email?["no","Falta el correo"]:cnt[a.i]?["ok","Llegando ✓"]:["","Actívale el reenvío"];
  return `<div class="ar" style="--ac:${a.col}"><i></i><div><div class="n">${esc(a.name)}${a.main?" · principal":""}</div><div class="e">${a.main?esc(mailMain||"tu Gmail conectado"):`<input data-accmail="${a.i}" type="text" autocapitalize="off" value="${esc(a.email||"")}" placeholder="escribe su correo" style="min-height:32px;font-size:13px;margin-top:4px">`}</div><div class="st ${st[0]}">${st[1]}</div></div>${a.main?"":`<button class="sm ghost" data-accdel="${a.i}" aria-label="Quitar ${esc(a.name)}">✕</button>`}</div>`}).join("");
}
function saveAccs(list){saveCfg({accounts:list.map(({name,email,main})=>main?{name,email:"",main:true}:{name,email:email||""})},true);renderAcc();renderMail()}
function renderMail(){
 renderAcc();const ac=accounts();
 const list=mails.filter(m=>!(cfg.hiddenMail||{})[m.id]&&(accSel==="all"||m.acc===accSel));
 if(!mails.length){$("mails").innerHTML="";return}
 const tag=m=>{const a=ac[m.acc];return a?`<span class="acc" style="--ac:${a.col}">${esc(a.name)}</span>`:m.toRaw?`<span class="to">para ${esc(m.toRaw)}</span>`:""};
 $("mails").innerHTML=list.map(m=>`<div class="mail"><div class="from"><span>${esc(m.from)}</span>${tag(m)}</div><div class="subj" style="margin-bottom:8px">${esc(m.subject||"(sin asunto)")}</div>${m.snippet?`<div class="snip">${esc(m.snippet)}</div>`:""}<div class="row"><button class="sm go" data-m2t="${esc(m.id)}">+ Tarea</button>${/^https:\/\//.test(m.url||"")?`<a class="btn sm" href="${esc(m.url)}" target="_blank" rel="noopener">Abrir</a>`:""}<button class="sm ghost" data-mhide="${esc(m.id)}">Ya lo vi</button></div></div>`).join("")||`<p class="empty">${accSel==="all"?"Ya revisaste todo lo reciente.":"Nada reciente de esta cuenta."}</p>`;
}
let mailBusy=false;
async function loadMail(){
 if(mailBusy)return;if(!mcp){$("mailInfo").textContent="Conecta tu correo en Ajustes ⚙︎ (arriba a la derecha).";return}
 mailBusy=true;const b=$("mailb");b.disabled=true;b.textContent="Revisando…";
 try{
  const r=await mcp.callTool("Gmail","search_threads",{query:"in:inbox newer_than:3d -category:promotions -category:social -category:forums",pageSize:30,view:"THREAD_VIEW_MINIMAL"},{cache:false});
  const th=(r.payload&&r.payload.threads)||[];const cnt={};
  const raw=th.map(t=>{const m=(t.messages&&t.messages[0])||{};const to=em((m.toRecipients||[])[0]);cnt[to]=(cnt[to]||0)+1;return {t,m,to}});
  const others=new Set(accounts().filter(a=>a.email).map(a=>a.email.toLowerCase()));
  mailMain=Object.entries(cnt).filter(([k])=>k&&!others.has(k)&&!accounts().some(a=>!a.main&&a.email&&accHit(a.email,k))).sort((a,b)=>b[1]-a[1])[0]?.[0]||mailMain;
  mails=raw.map(({t,m,to})=>{const all=(m.toRecipients||[]).concat(m.ccRecipients||[]).map(em);const acc=accOf(all);return {id:t.id,subject:m.subject||"",snippet:m.snippet||"",from:sname(m.sender),acc,toRaw:acc<0&&to?to.split("@")[0]:"",url:t.viewUrl||m.viewUrl||("https://mail.google.com/mail/u/0/#all/"+encodeURIComponent(t.id))}});
  $("mailInfo").textContent=`Revisado a las ${new Date().toLocaleTimeString("es-CO",{hour:"numeric",minute:"2-digit"})} · ${mails.length?mails.length+" correos de los últimos 3 días.":"No llegó nada en los últimos 3 días."} Cada correo dice de qué cuenta es.`;
  renderMail();
 }catch(e){const c=e&&e.code;$("mailInfo").textContent=c==="needs_reauth"?"Revisa la conexión del correo en Ajustes ⚙︎.":c==="server_not_connected"?"Conecta tu correo en Ajustes ⚙︎.":(c==="approval_required"||c==="not_in_manifest"||c==="consent_required")?"Falta tu permiso para leer el correo. Toca Revisar correo para darlo.":"No se pudo revisar el correo ahora."}
 finally{mailBusy=false;b.disabled=false;b.textContent="Revisar correo"}
}

/* ---------- captura ---------- */
const cf=$("cap");let typeTouched=false,pendingMail=null;
function setType(ty){capType=ty;cf.querySelectorAll("[data-ty]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.ty===ty));$("capb").textContent=ty==="note"?"Guardar nota":"Anotar"}
function preview(){
 const v=$("capt").value;if(capType==="note"||!v.trim()){$("guess").innerHTML="";return}
 const p=parse(v);if(p.type&&!typeTouched)setType(p.type);
 const bits=[];if(p.date)bits.push("📅 "+nice(p.date));if(p.time)bits.push("⏰ "+hm(p.time));if(p.repeat!=="none")bits.push("🔁 "+REP[p.repeat]);if(p.time)bits.push("⏳ te pregunto en "+durTxt(p.dur||DUR[capType]||180));
 $("guess").innerHTML=bits.map(b=>`<span class="pill">${esc(b)}</span>`).join("");
}
$("capt").addEventListener("input",preview);
cf.querySelectorAll("[data-ty]").forEach(b=>b.onclick=()=>{typeTouched=true;setType(b.dataset.ty);preview();$("capt").focus()});
$("moreb").onclick=()=>{const m=$("more"),o=m.hidden;m.hidden=!o;$("moreb").setAttribute("aria-expanded",o);if(o&&!cf.date.value){const p=parse($("capt").value);cf.date.value=p.date||"";cf.time.value=p.time||"";cf.repeat.value=p.repeat}};
cf.onsubmit=async e=>{e.preventDefault();const raw=$("capt").value.trim();if(!raw)return;
 if(capType==="note"){const id="n"+Date.now().toString(36);await put("notes",id,{text:raw,created:Date.now(),updated:Date.now()});$("capt").value="";toast("Nota guardada",()=>del("notes",id));return}
 const p=parse(raw),manual=!$("more").hidden;
 const t={text:p.text,type:capType,date:(manual&&cf.date.value)||p.date||null,time:(manual&&cf.time.value)||p.time||null,repeat:manual?cf.repeat.value:p.repeat,remind:+cf.remind.value||0,dur:manual&&cf.dur.value!==""?+cf.dur.value:(p.dur??(DUR[capType]||180)),note:"",done:false,doneOn:{},created:Date.now(),src:pendingMail?"gmail":"app",mailUrl:pendingMail||null};
 if(!t.date)t.date=iso(new Date());
 const id="t"+Date.now().toString(36);
 await put("tasks",id,t);
 $("capt").value="";$("guess").innerHTML="";typeTouched=false;setType("todo");pendingMail=null;cf.date.value="";cf.time.value="";cf.repeat.value="none";cf.dur.value="";$("more").hidden=true;$("moreb").setAttribute("aria-expanded","false");
 toast(t.time?`Anotada: ${nice(t.date).toLowerCase()} a las ${hm(t.time)}`:"Anotada",async()=>{const c=tasks.find(x=>x.id===id);if(c){await gDel(c.gcalId);await gDel(c.checkId)}del("tasks",id)});
 if(t.time)await syncTask(id,t,null);nightSoon();
};

/* ---------- navegación ---------- */
const VIEWS=["hoy","hablar","prox","cierre","notas","correo"];
function show(v,push){if(!VIEWS.includes(v))v="hoy";document.querySelectorAll("nav.tabs button").forEach(x=>x.setAttribute("aria-selected",x.dataset.v===v));document.querySelectorAll(".view").forEach(x=>x.hidden=x.id!=="v-"+v);cf.hidden=v==="cierre"||v==="hablar"||v==="notas";window.scrollTo(0,0);if(push&&location.hash!=="#"+v)history.replaceState(null,"","#"+v);if(v==="correo"){renderAcc();if(!mails.length)loadMail()}}
let pendingShare=false;
function route(){const h=location.hash.slice(1);
 if(/^compartir=/.test(h)){let t="";try{t=decodeURIComponent(h.slice(10).replace(/\+/g," "))}catch(e){t=h.slice(10)}history.replaceState(null,"","#hablar");show("hablar");
  t=t.trim().slice(0,4000);if(t){addText("Esto me llegó por mensaje, saca las tareas: "+t);pendingShare=true;if(sample&&!org)organize()}return}
 if(h==="nueva"){show("hoy");$("capt").focus();return}show(h||"hoy")}
window.addEventListener("hashchange",route);

document.addEventListener("click",async e=>{
 const b=e.target.closest("button");if(!b)return;
 if(b.dataset.v){show(b.dataset.v,true);return}
 const find=id=>tasks.find(x=>x.id===id);
 if(b.dataset.done){const t=find(b.dataset.done);if(!t)return;const ds=b.dataset.ds||iso(new Date());const v=!isDone(t,ds);await markDone(t,ds,v);if(v)toast(rep(t)?"¡Hecho por hoy!":"¡Tachada!");return}
 if(b.dataset.yes){const t=find(b.dataset.yes);if(!t)return;b.disabled=true;await markDone(t,iso(new Date()),true);toast("¡Bien! Tachada");return}
 if(b.dataset.snooze){const t=find(b.dataset.snooze);if(!t)return;b.disabled=true;await snooze(t);return}
 if(b.dataset.tmr){const t=find(b.dataset.tmr);if(!t)return;b.disabled=true;await toTomorrow(t);return}
 if(b.dataset.edit){openEdit(find(b.dataset.edit));return}
 if(b.dataset.qdel){const t=find(b.dataset.qdel);if(!t)return;await del("tasks",t.id);await gDel(t.gcalId);await gDel(t.checkId);nightSoon();toast("Borrada",async()=>{const c={...strip(t),gcalId:null,checkId:null};await put("tasks",t.id,c);if(c.time)syncTask(t.id,c,null)});return}
 if(b.dataset.solved){const n=notes.find(x=>x.id===b.dataset.solved);await del("notes",n.id);toast("Resuelto",()=>put("notes",n.id,strip(n)));return}
 if(b.dataset.drop){const [k,i]=b.dataset.drop.split(":");org[k].splice(+i,1);renderOut();return}
 if(b.dataset.note){const n=notes.find(x=>x.id===b.dataset.note);noteEditing=n;nf.text.value=n.text;$("ndlg").showModal();return}
 if(b.dataset.totask){const n=notes.find(x=>x.id===b.dataset.totask);$("capt").value=n.text.split("\n")[0].slice(0,140);setType("todo");typeTouched=false;preview();show("hoy",true);$("capt").focus();return}
 if(b.dataset.acc!=null){accSel=b.dataset.acc==="all"?"all":+b.dataset.acc;renderMail();return}
 if(b.dataset.accdel!=null){const ac=accounts(),i=+b.dataset.accdel,old=ac[i];saveAccs(ac.filter(a=>a.i!==i));if(accSel===i)accSel="all";toast("Cuenta quitada",()=>{const l=accounts();l.splice(i,0,old);saveAccs(l)});return}
 if(b.dataset.m2t){const m=mails.find(x=>x.id===b.dataset.m2t);$("capt").value="Responder a "+(m.from||"")+": "+(m.subject||"");pendingMail=/^https:\/\//.test(m.url||"")?m.url:null;typeTouched=true;setType("mail");preview();window.scrollTo(0,0);$("capt").focus();toast("Ponle hora si quieres aviso y toca Anotar");return}
 if(b.dataset.mhide){const h={...(cfg.hiddenMail||{})};h[b.dataset.mhide]=Date.now();for(const k in h)if(Date.now()-h[k]>10*864e5)delete h[k];saveCfg({hiddenMail:h});return}
});
$("mailb").onclick=()=>loadMail();
$("hideSetup").onclick=()=>saveCfg({setupDone:true});
$("allTomorrow").onclick=async()=>{const td=iso(new Date());const l=todays().filter(t=>!isDone(t,td)&&!rep(t));$("allTomorrow").disabled=true;for(const t of l)await toTomorrow(t,true);$("allTomorrow").disabled=false;toast(`Pasé ${l.length} a mañana`)};
$("clearDone").onclick=async()=>{const dl=tasks.filter(t=>!rep(t)&&t.done);if(!dl.length)return;for(const t of dl)await del("tasks",t.id);toast(`Borré ${dl.length} tareas hechas`,async()=>{for(const t of dl)await put("tasks",t.id,strip(t))})};
$("dayNote").addEventListener("change",e=>{saveDay(iso(new Date()),{note:e.target.value});toast("Guardado para mañana")});
$("cfgMorning").addEventListener("change",async e=>{if(!e.target.value)return;await saveCfg({morning:e.target.value});await morningEvent();toast("Aviso de la mañana cambiado")});
$("cfgNight").addEventListener("change",async e=>{if(!e.target.value)return;await saveCfg({night:e.target.value});await nightEvent();toast("Hora del cierre cambiada")});
$("cfgSnooze").addEventListener("change",e=>saveCfg({snooze:+e.target.value}));

const ef=$("ef");
function openEdit(t){if(!t)return;editing=t;for(const k of ["text","type","date","time","repeat","remind","note"])ef[k].value=t[k]??(k==="repeat"?"none":k==="remind"?"0":"");ef.dur.value=String(durOf(t));$("dlg").showModal()}
$("cancelb").onclick=()=>$("dlg").close();
ef.onsubmit=async e=>{e.preventDefault();if(!ef.reportValidity())return;const old=editing;$("dlg").close();
 const t={...strip(old),text:ef.text.value.trim(),type:ef.type.value,date:ef.date.value||null,time:ef.time.value||null,repeat:ef.repeat.value,remind:+ef.remind.value||0,dur:+ef.dur.value,note:ef.note.value.trim()};
 if((t.time||rep(t))&&!t.date)t.date=iso(new Date());
 await put("tasks",old.id,t);toast("Guardado");await syncTask(old.id,t,old);nightSoon()};
$("delb").onclick=async()=>{const t=editing;$("dlg").close();if(!t)return;await del("tasks",t.id);await gDel(t.gcalId);await gDel(t.checkId);nightSoon();toast("Borrada",async()=>{const c={...strip(t),gcalId:null,checkId:null};await put("tasks",t.id,c);if(c.time)syncTask(t.id,c,null)})};
const nf=$("nf");
$("ncancel").onclick=()=>$("ndlg").close();
nf.onsubmit=async e=>{e.preventDefault();const n=noteEditing;$("ndlg").close();if(!n)return;await put("notes",n.id,{...strip(n),text:nf.text.value,updated:Date.now()});toast("Nota guardada")};
$("ndel").onclick=async()=>{const n=noteEditing;$("ndlg").close();if(!n)return;await del("notes",n.id);toast("Nota borrada",()=>put("notes",n.id,strip(n)))};

/* ---------- cuentas ---------- */
$("accForm").onsubmit=e=>{e.preventDefault();const f=e.target,n=f.n.value.trim(),m=accToks(f.e.value).join(", ");if(!n)return;const l=accounts();if(m&&l.some(a=>a.email&&a.email.toLowerCase()===m)){toast("Esa cuenta ya está");return}l.push({name:n.slice(0,30),email:m});saveAccs(l);f.reset();toast("Cuenta agregada")};
document.addEventListener("change",e=>{const t=e.target;if(!t.dataset||t.dataset.accmail==null)return;const v=accToks(t.value).join(", ");if(t.value.trim()&&!v){toast("Ese correo no se ve bien");return}const l=accounts();l[+t.dataset.accmail].email=v;saveAccs(l);toast(v?"Guardado. Si ya la reenvías, toca Revisar correo":"Correo quitado")});

/* ---------- ideas por voz ---------- */
const ideat=$("ideat");
try{ideat.value=localStorage.getItem("tar-idea")||""}catch(e){}
ideat.addEventListener("input",()=>{try{localStorage.setItem("tar-idea",ideat.value)}catch(e){}});
function addIdeaText(x){x=(x||"").trim();if(!x)return;ideat.value=(ideat.value.trim()?ideat.value.trim()+" ":"")+x;try{localStorage.setItem("tar-idea",ideat.value)}catch(e){}}
$("ideaClear").onclick=()=>{const old=ideat.value;ideat.value="";try{localStorage.removeItem("tar-idea")}catch(e){}if(old)toast("Borrado",()=>{ideat.value=old})};
$("ideaMic").onclick=()=>{if(!dict)return;if($("ideaMic").getAttribute("aria-pressed")==="true"){dict.stop().catch(()=>{});return}
 dict.start().catch(e=>{if(e&&e.code==="not_granted"){$("ideaMic").hidden=true;$("ideaHint").hidden=false}})};
async function saveIdeas(){
 const text=ideat.value.trim();if(!text){ideat.focus();return}
 const b=$("ideab");b.disabled=true;b.textContent="Guardando…";$("ideaInfo").textContent="";
 let ideas=[],res=[];
 try{
  if(sample){const pr=`Mariana dictó ideas hablando suelto, en español de Colombia. Sepáralas. Cada idea en una frase corta y clara, con sus palabras, sin inventar nada. Lo que sea una duda o una decisión pendiente va en "resolver". Si algo suena a tarea, déjalo igual como idea.\nResponde SOLO con JSON: {"ideas":[""],"resolver":[""]}\n\nLo que dijo:\n"""${text}"""`;
   let v;try{v=await sample.json(pr,{modelTier:"default"})}catch(e){if(e&&(e.code==="not_granted"||e.code==="bad_key"))throw e;const r=await sample(pr);const m=(r.text||"").match(/\{[\s\S]*\}/);v=m?JSON.parse(m[0]):null}
   const cl=x=>Array.isArray(x)?x.map(y=>typeof y==="string"?y.trim():"").filter(Boolean).map(y=>y.slice(0,400)):[];
   if(v){ideas=cl(v.ideas);res=cl(v.resolver)}}
 }catch(e){if(e&&(e.code==="not_granted"||e.code==="bad_key")){$("ideaInfo").textContent=e.code==="bad_key"?"Tu clave de Gemini no funciona. Revísala en Ajustes ⚙︎.":"Necesito tu permiso para separar tus ideas. Toca otra vez y acepta.";b.disabled=false;b.textContent="💡 Guardar en Ideas";return}}
 if(!ideas.length&&!res.length)ideas=[text.slice(0,2000)];
 const base=Date.now(),made=[];
 try{for(const [k,list] of [["idea",ideas],["resolver",res]])for(const [i,x] of list.entries()){const id="n"+(base+i).toString(36)+k[0];await put("notes",id,{text:x,kind:k,created:base+i,updated:base+i,src:"voz"});made.push(id)}}
 finally{b.disabled=false;b.textContent="💡 Guardar en Ideas"}
 const old=ideat.value;ideat.value="";try{localStorage.removeItem("tar-idea")}catch(e){}
 const n=made.length;toast(n===1?"Guardé 1 idea":`Guardé ${n} ideas`,async()=>{for(const id of made)await del("notes",id);ideat.value=old});
}
$("ideab").onclick=saveIdeas;

/* ---------- hablar ---------- */
let sample=null,dict=null,org=null;
const talk=$("talkt");
try{talk.value=localStorage.getItem("tar-talk")||""}catch(e){}
talk.addEventListener("input",()=>{try{localStorage.setItem("tar-talk",talk.value)}catch(e){}});
function addText(x){x=(x||"").trim();if(!x)return;talk.value=(talk.value.trim()?talk.value.trim()+" ":"")+x;try{localStorage.setItem("tar-talk",talk.value)}catch(e){}}
$("micb").onclick=()=>{if(!dict)return;if($("micb").getAttribute("aria-pressed")==="true"){dict.stop().catch(()=>{});return}
 dict.start().catch(e=>{if(e&&e.code==="not_granted"){$("micb").hidden=true;$("iosHint").hidden=false}})};
$("talkClear").onclick=()=>{const old=talk.value;talk.value="";try{localStorage.removeItem("tar-talk")}catch(e){}if(old)toast("Borrado",()=>{talk.value=old})};
const TYPES=["todo","med","call","meet","mail"];
function taskList(){const td=iso(new Date());
 return tasks.filter(t=>!(t.done&&!rep(t))).map(t=>({id:t.id,texto:t.text,tipo:t.type,dia:t.date,hora:t.time,repite:t.repeat||"none",hecha_hoy:isDone(t,td)}))}
function promptFor(text){const now=new Date(),td=iso(now);
 return `Eres el asistente de la app de tareas de Mariana. Ella dictó esto hablando suelto, en español de Colombia. Puede estar pidiendo agregar cosas nuevas Y TAMBIÉN cambiar las tareas que ya tiene: marcarlas como hechas, quitarlas, moverlas a otro día u hora, o renombrarlas.
Hoy es ${now.toLocaleDateString("es-CO",{weekday:"long",day:"numeric",month:"long",year:"numeric"})} (${td}) y son las ${nowHM()}. Mañana es ${addDays(td,1)}.

Sus tareas actuales (usa el id exacto para referirte a ellas):
${JSON.stringify(taskList())}

Devuelve:
- agregar: tareas nuevas. text corto empezando con verbo. date YYYY-MM-DD y time HH:MM (24 h) si los dijo, si no null. dur = minutos si dijo cuánto tiempo, si no null. type: med (medicamentos/vitaminas), call (llamar), meet (reunión/cita), mail (responder correo) o todo. repeat: none, daily, weekdays o weekly.
- hechas: ids de tareas que dice que ya hizo o que quiere tachar/seleccionar como hechas.
- quitar: ids de tareas que quiere borrar o eliminar de verdad ("quítala", "ya no la voy a hacer", "bórrala").
- manana: ids de tareas que quiere pasar para mañana.
- cambiar: [{"id":"","text":null,"date":null,"time":null,"dur":null,"repeat":null}] solo con los campos que pidió cambiar (los demás en null).
- ideas: ideas u ocurrencias (contenido, negocios, mejoras). Una frase cada una.
- resolver: dudas o decisiones pendientes.
- resumen: una frase de lo que entendiste.
Para encontrar una tarea existente compara por significado, no por palabras exactas ("ya me tomé las vitaminas de la mañana" = la tarea de vitaminas después del desayuno). Si no estás segura de cuál es, no la incluyas. No inventes nada que ella no haya dicho. No pongas en agregar algo que ya existe.

Responde SOLO con JSON así: {"agregar":[{"text":"","date":null,"time":null,"dur":null,"type":"todo","repeat":"none"}],"hechas":[],"quitar":[],"manana":[],"cambiar":[],"ideas":[],"resolver":[],"resumen":""}

Lo que dijo:
"""${text}"""`}
async function organize(){
 const text=talk.value.trim();if(!text){talk.focus();return}
 if(!sample){$("orgInfo").textContent="Pon tu clave gratis de Gemini en Ajustes ⚙︎ para que entienda lo que dices.";return}
 const b=$("orgb");b.disabled=true;b.textContent="Entendiendo…";$("orgInfo").textContent="";
 try{
  let v;try{v=await sample.json(promptFor(text),{modelTier:"default"})}catch(e){if(e&&e.code)throw e;const r=await sample(promptFor(text));const m=(r.text||"").match(/\{[\s\S]*\}/);v=m?JSON.parse(m[0]):null}
  if(!v||typeof v!=="object")throw {message:"bad"};
  const str=x=>typeof x==="string"?x.trim():"";const arr=x=>Array.isArray(x)?x:[];
  const D=x=>/^\d{4}-\d{2}-\d{2}$/.test(x||"")?x:null,T=x=>/^\d{2}:\d{2}$/.test(x||"")?x:null,N=x=>Number.isFinite(+x)&&+x>0?Math.round(+x):null,R=x=>["none","daily","weekdays","weekly"].includes(x)?x:null;
  const known=new Set(tasks.map(t=>t.id));const ids=x=>[...new Set(arr(x).filter(i=>known.has(i)))];
  org={tareas:arr(v.agregar).filter(t=>t&&str(t.text)).map(t=>({text:str(t.text).slice(0,200),date:D(t.date),time:T(t.time),dur:N(t.dur),type:TYPES.includes(t.type)?t.type:"todo",repeat:R(t.repeat)||"none"})),
   hechas:ids(v.hechas),quitar:ids(v.quitar),manana:ids(v.manana),
   cambiar:arr(v.cambiar).filter(c=>c&&known.has(c.id)).map(c=>({id:c.id,text:str(c.text)||null,date:D(c.date),time:T(c.time),dur:N(c.dur),repeat:R(c.repeat)})).filter(c=>c.text||c.date||c.time||c.dur||c.repeat),
   ideas:arr(v.ideas).map(str).filter(Boolean),resolver:arr(v.resolver).map(str).filter(Boolean),resumen:str(v.resumen)};
  renderOut();$("outCard").scrollIntoView({behavior:"smooth",block:"start"});
 }catch(e){const c=e&&e.code;$("orgInfo").textContent=c==="not_granted"?"Necesito tu permiso para que Claude entienda lo que dices. Toca otra vez y acepta.":c==="bad_key"?"Tu clave de Gemini no funciona. Revísala en Ajustes ⚙︎ (debe empezar por AIza).":c==="rate_limited"?"Muchas solicitudes seguidas. Espera un minuto y vuelve a intentar.":"No pude entenderlo esta vez. Tu texto sigue ahí, intenta de nuevo."}
 finally{b.disabled=false;b.textContent="✨ Hacer lo que dije"}
}
function renderOut(){
 if(!org){$("outCard").hidden=true;return}$("outCard").hidden=false;$("outSum").textContent=org.resumen||"";
 const name=id=>(tasks.find(t=>t.id===id)||{}).text||"";
 const row=(k,i,ic,title,meta)=>`<div class="oi"><span>${ic}</span><div><div class="tt">${esc(title)}</div>${meta?`<div class="meta">${meta}</div>`:""}</div><button class="sm ghost" data-drop="${k}:${i}" aria-label="No hacer esto">✕</button></div>`;
 const sec=(k,lab,items,f)=>items.length?`<h3>${lab}<span class="sync">${items.length}</span></h3>`+items.map((x,i)=>f(x,i)).join(""):"";
 const h=sec("tareas","➕ Agregar",org.tareas,(x,i)=>row("tareas",i,esc((TY[x.type]||TY.todo)[0]),x.text,[x.date?esc(nice(x.date)):(x.time||x.repeat!=="none")?"Hoy":"Cuando puedas",x.time?esc(hm(x.time)):"",x.repeat!=="none"?"🔁 "+esc(REP[x.repeat]):"",x.dur?"te das "+esc(durTxt(x.dur)):""].filter(Boolean).join(" · ")))
  +sec("hechas","✓ Marcar como hechas",org.hechas,(id,i)=>row("hechas",i,"✓",name(id)))
  +sec("manana","➡ Pasar a mañana",org.manana,(id,i)=>row("manana",i,"➡",name(id)))
  +sec("cambiar","✎ Cambiar",org.cambiar,(c,i)=>row("cambiar",i,"✎",name(c.id),[c.text?"nuevo nombre: "+esc(c.text):"",c.date?esc(nice(c.date)):"",c.time?esc(hm(c.time)):"",c.repeat?esc(REP[c.repeat]||"no se repite"):"",c.dur?"te das "+esc(durTxt(c.dur)):""].filter(Boolean).join(" · ")))
  +sec("quitar","🗑 Borrar",org.quitar,(id,i)=>row("quitar",i,"🗑",name(id)))
  +sec("ideas","💡 Ideas",org.ideas,(x,i)=>row("ideas",i,"💡",x))+sec("resolver","❓ Por resolver",org.resolver,(x,i)=>row("resolver",i,"❓",x));
 $("outList").innerHTML=h||`<p class="empty">No encontré nada que hacer.</p>`;
}
$("orgb").onclick=organize;
$("discardOut").onclick=()=>{org=null;renderOut()};
$("saveOut").onclick=async()=>{if(!org)return;const b=$("saveOut");b.disabled=true;const base=Date.now(),td=iso(new Date());const find=id=>tasks.find(t=>t.id===id);let c=0;
 try{
 for(const [i,x] of org.tareas.entries()){const t={text:x.text,type:x.type,date:x.date||td,time:x.time,repeat:x.repeat,remind:0,dur:x.dur??(DUR[x.type]||180),note:"",done:false,doneOn:{},created:base+i,src:"voz"};const id="t"+(base+i).toString(36);await put("tasks",id,t);if(t.time)await syncTask(id,t,null);c++}
 for(const id of org.hechas){const t=find(id);if(t){await markDone(t,td,true);c++}}
 for(const id of org.manana){const t=find(id);if(t){await toTomorrow(t,true);c++}}
 for(const ch of org.cambiar){const t=find(ch.id);if(!t)continue;const old={...strip(t)},n={...old};for(const k of ["text","date","time","dur","repeat"])if(ch[k]!=null)n[k]=ch[k];if(n.time&&!n.date)n.date=td;await put("tasks",t.id,n);await syncTask(t.id,n,old);c++}
 for(const id of org.quitar){const t=find(id);if(t){await del("tasks",id);await gDel(t.gcalId);await gDel(t.checkId);c++}}
 for(const [k,list] of [["idea",org.ideas],["resolver",org.resolver]])for(const [i,x] of list.entries()){await put("notes","n"+(base+100+i).toString(36)+k[0],{text:x,kind:k,created:base,updated:base,src:"voz"});c++}
 }finally{b.disabled=false}
 org=null;renderOut();talk.value="";try{localStorage.removeItem("tar-talk")}catch(e){}nightSoon();
 toast(c===1?"Listo, hice 1 cambio":`Listo, hice ${c} cambios`)};

/* ---------- arranque ---------- */
render();route();
let lastDay=iso(new Date());
setInterval(()=>{render();const td=iso(new Date());if(td!==lastDay){lastDay=td;dailyRan=false;daily()}},60000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden){render();const td=iso(new Date());if(td!==lastDay){lastDay=td;dailyRan=false;daily()}}});
(async()=>{
 const fail=()=>{banner("No pude conectar con tus datos guardados. Lo que anotes ahora queda solo en este dispositivo.");loadLocal()};
 const timer=setTimeout(()=>{if(!db)fail()},10000);
 let d=null;try{d=await claude.use("db")}catch(e){}
 clearTimeout(timer);
 if(!d)fail();
 else{db=d;let got={t:false,c:false};const err=()=>banner("Se perdió la conexión con tus datos. Recarga la página.");
  const go=()=>{if(got.t&&got.c&&!ready){ready=true;setTimeout(daily,800)}};
  db.collection("tasks").onSnapshot(s=>{tasks=s.docs.map(x=>({...x.data(),id:x.id}));render();if(!s.metadata?.fromCache){got.t=true;go()}},err);
  db.collection("notes").onSnapshot(s=>{notes=s.docs.map(x=>({...x.data(),id:x.id}));render()},err);
  db.collection("days").onSnapshot(s=>{days={};for(const x of s.docs)days[x.id]=x.data();render()},()=>{});
  db.doc("config/main").onSnapshot(s=>{if(s.exists)Object.assign(cfg,s.data());render();if(!s.metadata?.fromCache){got.c=true;go()}},()=>{})}
 try{mcp=await claude.use("mcp")}catch(e){}
 if(mcp)setSync(true,"Conectado con Google Calendar");else setSync(false,"Conecta Google Calendar en Ajustes ⚙︎ para recibir avisos");
 if(ready&&!dailyRan)daily();
 if(mcp&&!$("v-correo").hidden&&!mails.length)loadMail();
 try{sample=await claude.use("sample")}catch(e){}
 if(pendingShare&&sample&&!org)organize();
 try{dict=await claude.use("dictation")}catch(e){}
 if(dict){$("micb").hidden=false;$("iosHint").hidden=true;
  $("ideaMic").hidden=false;$("ideaHint").hidden=true;
  const inIdeas=()=>!$("v-notas").hidden;
  dict.onFinal(({text})=>inIdeas()?addIdeaText(text):addText(text));
  let was=false;window.mtToast=x=>toast(x);dict.onState(({state})=>{const on=state==="listening";const stopped=was&&state==="idle";was=on||state==="transcribing";$("micb").setAttribute("aria-pressed",on);$("micb").textContent=on?"⏹ Parar":state==="transcribing"?"Transcribiendo…":"🎙️ Empezar a hablar";$("ideaMic").setAttribute("aria-pressed",on);$("ideaMic").textContent=on?"⏹ Parar":state==="transcribing"?"Transcribiendo…":"🎙️ Grabar idea";if(stopped&&!inIdeas()&&talk.value.trim()&&sample&&!org)organize()})}
})();
}

/* iPhone (app en pantalla de inicio): después de cerrar el teclado, iOS a veces deja la barra de abajo subida. La bajamos a su sitio. */
(function(){
 const nav=document.querySelector("nav.tabs");if(!nav)return;
 const st=(window.matchMedia&&matchMedia("(display-mode: standalone)").matches)||navigator.standalone;
 if(!st)return;
 const fix=()=>{
  const a=document.activeElement,typing=a&&(/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)||a.isContentEditable);
  let g=typing?0:Math.round(screen.height-window.innerHeight);
  if(g<40||g>screen.height/2)g=0;
  nav.style.transform=g?"translateY("+g+"px)":"";
 };
 const later=()=>{setTimeout(()=>{window.scrollTo(window.scrollX,window.scrollY);fix()},350)};
 window.addEventListener("resize",fix);
 window.visualViewport&&visualViewport.addEventListener("resize",fix);
 document.addEventListener("focusout",later);
 document.addEventListener("focusin",fix);
 window.addEventListener("pageshow",later);
 document.addEventListener("visibilitychange",later);
 fix();
})();
