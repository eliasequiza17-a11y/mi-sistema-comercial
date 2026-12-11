/* Módulo Seguimiento. Se integra con el db y las funciones del script.js existente. */

const TASK_TYPES_DEFAULT = ["Llamada","WhatsApp","Visita","Demostración","Otro"];
let followupView = "today";
let followupLayout = "table";
let baseRenderProfile = renderProfile;

db.tasks = db.tasks || [];
db.activityTypes = db.activityTypes || [...TASK_TYPES_DEFAULT];

// Convierte la próxima acción del contacto en una tarea automática.
function syncContactNextActionTasks() {
  if (!Array.isArray(db.tasks)) db.tasks = [];

  db.contacts.forEach(c => {
    const action = String(c.nextAction || "").trim();
    const date = String(c.nextDate || "").trim();

    const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date);
    const validAction = action && !/^pendiente$/i.test(action);

    const eligible = !c.archived && validAction && validDate;

    let task = db.tasks.find(t =>
      t.autoFromContact === true && t.contactId === c.id
    );

    // Si ya no corresponde tener una tarea pendiente, la quitamos.
    if (!eligible) {
      if (task && task.status !== "done") {
        db.tasks = db.tasks.filter(t => t !== task);
      }
      return;
    }

    // Adaptamos el nombre de la acción al tipo de actividad.
    const lower = action.toLowerCase();
    let type = action;

    if (/whats|mensaje/.test(lower)) type = "WhatsApp";
    else if (/llam/.test(lower)) type = "Llamada";
    else if (/visit/.test(lower)) type = "Visita";
    else if (/demostr/.test(lower)) type = "Demostración";

    const signature = action + "|" + date;

    if (task) {
      // Si la acción o la fecha cambiaron, actualizamos la misma tarea.
      if (task.autoSignature !== signature) {
        const oldDate = task.date;

        task.type = type;
        task.date = date;
        task.description = "Próxima acción del contacto: " + action;
        task.status = "pending";
        task.result = "";
        task.completedAt = "";
        task.autoSignature = signature;

        task.history = task.history || [];
        task.history.push({
          at: dateNow(),
          action: "Próxima acción actualizada",
          detail: "Fecha: " + followupDate(oldDate) +
                  " → " + followupDate(date)
        });
      }

      return;
    }

    // Si todavía no existe, creamos una tarea automática.
    db.tasks.push({
      id: uid(),
      contactId: c.id,
      type,
      date,
      description: "Próxima acción del contacto: " + action,
      status: "pending",
      autoFromContact: true,
      autoSignature: signature,
      createdAt: dateNow(),
      history: [{
        at: dateNow(),
        action: "Actividad creada automáticamente",
        detail: action + " · " + followupDate(date)
      }]
    });
  });
}

// Integramos la sincronización con todos los guardados del sistema.
const originalSaveDB = saveDB;

saveDB = function() {
  syncContactNextActionTasks();
  originalSaveDB();
};

// También incorpora los contactos que ya estaban cargados.
saveDB();


function followupToday(){const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10)}
function followupDate(v){if(!v)return "—";const d=new Date(v+"T12:00:00");return isNaN(d)?v:d.toLocaleDateString("es-AR")}
function getTaskState(t){if(t.status==="done")return "done";return t.date&&t.date<followupToday()?"overdue":"pending"}
function getTaskBadge(t){const s=getTaskState(t);return s==="done"?'<span class="badge green">Realizada</span>':s==="overdue"?'<span class="badge red">Atrasada</span>':'<span class="badge yellow">Pendiente</span>'}
function setFollowupNav(active){["navContacts","navFollowup","navArchived"].forEach(id=>el(id).classList.toggle("active",id===active))}
function openFollowup(){followupView="today";el("taskSearch").value="";renderFollowup()}
function renderFollowup(){
  ["homeScreen","listScreen","profileScreen","archivedScreen","followupScreen"].forEach(id=>el(id).classList.add("hidden"));
  el("followupScreen").classList.remove("hidden");setFollowupNav("navFollowup");el("breadcrumb").textContent="Seguimiento";
  const pending=db.tasks.filter(t=>t.status!=="done");
  const today=pending.filter(t=>t.date===followupToday()).length;
  const overdue=pending.filter(t=>getTaskState(t)==="overdue").length;
  const upcoming=pending.filter(t=>t.date>followupToday()).length;
  el("followupSummary").innerHTML=`<div class="summary-card"><span>Pendientes para hoy</span><strong>${today}</strong></div><div class="summary-card"><span>Actividades atrasadas</span><strong>${overdue}</strong></div><div class="summary-card"><span>Próximas actividades</span><strong>${upcoming}</strong></div><div class="summary-card"><span>Total de actividades</span><strong>${db.tasks.length}</strong></div>`;
  document.querySelectorAll("[data-task-view]").forEach(b=>b.classList.toggle("active",b.dataset.taskView===followupView));
  const q=el("taskSearch").value.trim().toLowerCase();
  let tasks=db.tasks.filter(t=>{
    const s=getTaskState(t);
    if(followupView==="today")return t.status!=="done"&&t.date===followupToday();
    if(followupView==="overdue")return s==="overdue";
    if(followupView==="upcoming")return t.status!=="done"&&t.date>followupToday();
    if(followupView==="messages")return t.status!=="done"&&/whats|mensaje/i.test(t.type);
    if(followupView==="demos")return /demostr/i.test(t.type);
    if(followupView==="history")return t.status==="done";
    return true;
  }).filter(t=>{const c=db.contacts.find(x=>x.id===t.contactId);return !q||((c?.name||"")+" "+t.type+" "+(t.description||"")+" "+(t.result||"")).toLowerCase().includes(q)});
  tasks.sort((a,b)=>followupView==="history"?String(b.completedAt||"").localeCompare(String(a.completedAt||"")):String(a.date||"9999").localeCompare(String(b.date||"9999")));
  el("tasksTable").innerHTML=tasks.length?`<table class="data-table"><thead><tr><th>Contacto</th><th>Actividad</th><th>Fecha</th><th>Estado</th><th>Resultado / detalle</th><th></th></tr></thead><tbody>${tasks.map(t=>{const c=db.contacts.find(x=>x.id===t.contactId);return `<tr data-task-open="${t.id}"><td class="person-cell">${esc(c?.name||"Contacto eliminado")}</td><td>${esc(t.type)}</td><td>${esc(followupDate(t.date))}</td><td>${getTaskBadge(t)}</td><td class="task-result">${esc(t.result||t.description||"—")}</td><td><button class="row-more">›</button></td></tr>`}).join("")}</tbody></table>`:"";
  el("tasksCards").innerHTML=tasks.map(t=>{const c=db.contacts.find(x=>x.id===t.contactId);return `<article class="task-card" data-task-open="${t.id}"><div class="task-card-top"><div><h3>${esc(c?.name||"Contacto eliminado")}</h3><p>${esc(t.type)} · ${esc(followupDate(t.date))}</p></div>${getTaskBadge(t)}</div><p>${esc(t.result||t.description||"Sin detalle adicional")}</p><div class="task-card-bottom"><span>${t.status==="done"?"Completada":getTaskState(t)==="overdue"?"Requiere atención":"Pendiente"}</span><strong>Ver actividad →</strong></div></article>`}).join("");
  el("tasksTable").classList.toggle("hidden",followupLayout!=="table"||!tasks.length);
  el("tasksCards").classList.toggle("hidden",followupLayout!=="cards"||!tasks.length);
  el("tasksEmpty").classList.toggle("hidden",tasks.length>0);
  el("taskTableBtn").classList.toggle("active",followupLayout==="table");el("taskCardsBtn").classList.toggle("active",followupLayout==="cards");
  document.querySelectorAll("[data-task-open]").forEach(n=>n.onclick=()=>openTaskDetail(n.dataset.taskOpen));
}
function openTaskModal(contactId=null,editingTask=null){
  const chosen=contactId||editingTask?.contactId||"";
  const contactOptions=db.contacts.filter(c=>!c.archived).map(c=>`<option value="${c.id}" ${c.id===chosen?"selected":""}>${esc(c.name)} · ${esc(c.phone)}</option>`).join("");
  const typeOptions=db.activityTypes.map(t=>`<option ${t===editingTask?.type?"selected":""}>${esc(t)}</option>`).join("");
  openModal(editingTask?"Editar actividad":"Nueva actividad",`<form id="taskForm">
    <div class="field"><label>Contacto</label><select name="contactId" required ${contactId?"disabled":""}><option value="">Seleccioná un contacto...</option>${contactOptions}</select>${contactId?`<input type="hidden" name="contactId" value="${esc(contactId)}">`:""}</div>
    <div class="field"><label>Tipo de actividad</label><div class="type-select-row"><select name="type" required>${typeOptions}</select><button type="button" class="button" id="manageTaskTypes">＋ Tipos</button></div></div>
    <div class="field"><label>Fecha programada</label><input type="date" name="date" required value="${esc(editingTask?.date||followupToday())}"></div>
    <div class="field"><label>Detalle o recordatorio (opcional)</label><textarea name="description" placeholder="Ej. Llamar después de las 19, consultar si pudo hablar con su marido...">${esc(editingTask?.description||"")}</textarea></div>
    <div class="form-actions"><button type="button" class="button" id="cancelModal">Cancelar</button><button class="button primary">${editingTask?"Guardar cambios":"Crear actividad"}</button></div></form>`,"SEGUIMIENTO");
  el("cancelModal").onclick=closeModal;
  el("manageTaskTypes").onclick=()=>openTaskTypes(()=>openTaskModal(contactId,editingTask));
  el("taskForm").onsubmit=e=>{e.preventDefault();const f=new FormData(e.target);const cId=contactId||f.get("contactId");if(!cId)return;
    if(editingTask){const oldDate=editingTask.date;editingTask.type=f.get("type");editingTask.date=f.get("date");editingTask.description=f.get("description").trim();editingTask.history=editingTask.history||[];editingTask.history.push({at:dateNow(),action:"Actividad editada",detail:"Fecha: "+followupDate(oldDate)+" → "+followupDate(editingTask.date)});}
    else{db.tasks.push({id:uid(),contactId:cId,type:f.get("type"),date:f.get("date"),description:f.get("description").trim(),status:"pending",createdAt:dateNow(),history:[{at:dateNow(),action:"Actividad creada",detail:"Programada para "+followupDate(f.get("date"))}]});}
    saveDB();closeModal();if(!el("profileScreen").classList.contains("hidden"))renderProfile();if(!el("followupScreen").classList.contains("hidden"))renderFollowup();toast(editingTask?"Actividad actualizada":"Actividad creada",editingTask?"Se guardaron los cambios.":"Ya aparece en Seguimiento.");
  };
}
function openTaskTypes(returnTo){
  const rows=db.activityTypes.map((t,i)=>`<div class="settings-row"><span>${esc(t)}</span><div><button class="text-button" data-type-rename="${i}">Renombrar</button> <button data-type-delete="${i}">Eliminar</button></div></div>`).join("");
  openModal("Tipos de actividades",`<p class="muted" style="font-size:12px;margin-bottom:14px">Podés agregar, renombrar o eliminar tipos. Las actividades anteriores conservan su nombre.</p><div class="settings-list">${rows}</div><form class="inline-add" id="newTypeForm"><input name="name" required placeholder="Nuevo tipo..."><button class="button">＋ Agregar</button></form><div class="form-actions"><button class="button primary" id="closeTypes">Listo</button></div>`,"PERSONALIZACIÓN");
  el("closeTypes").onclick=returnTo;
  el("newTypeForm").onsubmit=e=>{e.preventDefault();const name=new FormData(e.target).get("name").trim();if(name&&!db.activityTypes.some(x=>x.toLowerCase()===name.toLowerCase())){db.activityTypes.push(name);saveDB();openTaskTypes(returnTo)}};
  document.querySelectorAll("[data-type-rename]").forEach(b=>b.onclick=()=>{const i=+b.dataset.typeRename;const value=prompt("Nuevo nombre:",db.activityTypes[i]);if(value?.trim()){db.activityTypes[i]=value.trim();saveDB();openTaskTypes(returnTo)}});
  document.querySelectorAll("[data-type-delete]").forEach(b=>b.onclick=()=>{const i=+b.dataset.typeDelete;if(!confirm("¿Eliminar este tipo de la lista? Las actividades existentes lo conservarán."))return;db.activityTypes.splice(i,1);if(!db.activityTypes.length)db.activityTypes.push("Otro");saveDB();openTaskTypes(returnTo)});
}
function openTaskDetail(id){
  const t=db.tasks.find(x=>x.id===id);if(!t)return;const c=db.contacts.find(x=>x.id===t.contactId);
  const history=(t.history||[]).map(h=>`<div class="activity-item"><div class="activity-date">${esc(h.at)}</div><div class="activity-title">${esc(h.action)}</div><div class="activity-note">${esc(h.detail||"")}</div></div>`).join("");
  openModal("Detalle de actividad",`<div class="detail-list"><div class="detail-row"><span>Contacto</span><strong>${esc(c?.name||"Contacto no disponible")}</strong></div><div class="detail-row"><span>Tipo</span><strong>${esc(t.type)}</strong></div><div class="detail-row"><span>Fecha</span><strong>${esc(followupDate(t.date))}</strong></div><div class="detail-row"><span>Estado</span>${getTaskBadge(t)}</div></div><div class="notice" style="margin-top:14px">${esc(t.description||"Sin detalle adicional.")}</div>${t.result?`<div class="panel" style="padding:13px;margin-bottom:12px"><strong>Resultado</strong><p class="muted" style="margin-top:6px">${esc(t.result)}</p></div>`:""}<h3>Historial de la actividad</h3><div class="activity-list">${history||'<p class="hint">Sin movimientos.</p>'}</div><div class="form-actions" style="justify-content:space-between;flex-wrap:wrap"><button class="button danger-ghost" id="deleteTask">Eliminar</button><div style="display:flex;gap:7px;flex-wrap:wrap"><button class="button" id="editTask">Editar</button>${t.status==="done"?'<button class="button" id="reopenTask">Reabrir</button>':'<button class="button" id="rescheduleTask">Reprogramar</button><button class="button primary" id="completeTask">Marcar realizada</button>'}</div></div>`,"SEGUIMIENTO");
  el("deleteTask").onclick=()=>{if(!confirm("¿Eliminar esta actividad definitivamente?"))return;db.tasks=db.tasks.filter(x=>x.id!==id);saveDB();closeModal();refreshTaskViews()};
  el("editTask").onclick=()=>openTaskModal(null,t);
  if(el("rescheduleTask"))el("rescheduleTask").onclick=()=>{const v=prompt("Nueva fecha (AAAA-MM-DD):",t.date);if(!v)return;if(!/^\\d{4}-\\d{2}-\\d{2}$/.test(v)){alert("Usá el formato AAAA-MM-DD.");return;}const old=t.date;t.date=v;t.history=t.history||[];t.history.push({at:dateNow(),action:"Actividad reprogramada",detail:followupDate(old)+" → "+followupDate(v)});saveDB();openTaskDetail(id);refreshTaskViews()};
  if(el("completeTask"))el("completeTask").onclick=()=>openCompleteTask(t);
  if(el("reopenTask"))el("reopenTask").onclick=()=>{t.status="pending";t.result="";t.completedAt="";t.history=t.history||[];t.history.push({at:dateNow(),action:"Actividad reabierta",detail:"Volvió a quedar pendiente."});saveDB();openTaskDetail(id);refreshTaskViews()};
}
function openCompleteTask(t){
  openModal("Completar actividad",`<form id="completeTaskForm"><div class="notice">Vas a marcar como realizada: <strong>${esc(t.type)}</strong>.</div><div class="field"><label>¿Qué pasó? Resultado de la actividad</label><textarea name="result" required placeholder="Escribí libremente el resultado de la llamada, WhatsApp, visita o demostración..."></textarea></div><div class="form-actions"><button type="button" class="button" id="cancelComplete">Cancelar</button><button class="button primary">Guardar resultado</button></div></form>`,"SEGUIMIENTO");
  el("cancelComplete").onclick=()=>openTaskDetail(t.id);
  el("completeTaskForm").onsubmit=e=>{e.preventDefault();const result=new FormData(e.target).get("result").trim();if(!result)return;t.status="done";t.result=result;t.completedAt=dateNow();t.history=t.history||[];t.history.push({at:dateNow(),action:"Actividad realizada",detail:result});const c=db.contacts.find(x=>x.id===t.contactId);if(c)c.activities.push({id:uid(),type:t.type+" realizada",note:result,at:dateNow()});saveDB();closeModal();refreshTaskViews();toast("Actividad completada","El resultado quedó guardado en el historial del contacto.")};
}
function refreshTaskViews(){if(!el("followupScreen").classList.contains("hidden"))renderFollowup();if(!el("profileScreen").classList.contains("hidden"))renderProfile()}
function extendedRenderProfile(){baseRenderProfile();const c=db.contacts.find(x=>x.id===currentContactId);if(!c)return;const tasks=db.tasks.filter(t=>t.contactId===c.id).sort((a,b)=>String(a.date).localeCompare(String(b.date)));const panel=document.createElement("div");panel.className="panel";panel.style.marginTop="15px";panel.innerHTML=`<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><h3 style="margin:0">Actividades programadas</h3><button class="button primary" id="profileNewTask">＋ Agregar actividad</button></div>${tasks.map(t=>`<div class="settings-row" style="margin-top:9px"><div><strong>${esc(t.type)}</strong><div class="hint">${esc(followupDate(t.date))} · ${getTaskState(t)==="overdue"?"Atrasada":t.status==="done"?"Realizada":"Pendiente"}</div></div><button class="text-button" data-profile-task="${t.id}">Abrir</button></div>`).join("")||'<p class="profile-empty" style="margin-top:13px">Todavía no hay actividades programadas.</p>'}`;
  el("profileContent").appendChild(panel);el("profileNewTask").onclick=()=>openTaskModal(c.id);panel.querySelectorAll("[data-profile-task]").forEach(b=>b.onclick=()=>openTaskDetail(b.dataset.profileTask));
  const oldBtn=el("registerActivityBtn");if(oldBtn)oldBtn.onclick=()=>openTaskModal(c.id);
}
renderProfile=extendedRenderProfile;

el("navFollowup").onclick=e=>{e.preventDefault();openFollowup()};
el("navContacts").onclick=e=>{e.preventDefault();renderHome();setFollowupNav("navContacts")};
el("navArchived").onclick=e=>{e.preventDefault();renderArchived();setFollowupNav("navArchived")};
el("newTaskBtn").onclick=()=>openTaskModal();el("emptyTaskBtn").onclick=()=>openTaskModal();
el("taskSearch").addEventListener("input",renderFollowup);
el("taskTableBtn").onclick=()=>{followupLayout="table";renderFollowup()};
el("taskCardsBtn").onclick=()=>{followupLayout="cards";renderFollowup()};
document.querySelectorAll("[data-task-view]").forEach(b=>b.onclick=()=>{followupView=b.dataset.taskView;renderFollowup()});
