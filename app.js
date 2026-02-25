/* ===================== DADOS / PROJETO ===================== */
const APP_VERSION = "1.0.15";
const BASE_INICIAL = {

"Asteráceas / Compostas":{
 "Alcachofra":{variedades:[],companheiras:[],antagonicas:[]},
 "Alface":{
  variedades:["4 Estações","Cerbiatta","Cocarde","Little Leprechaun",
  "Red Salad Bowl","Salad Bowl","Barlach roxa","Hawking RZ","Tralex RZ",
  "Blonde Amaroza","Bionda a foglia riccia","Expertise verde","Grego"],
  companheiras:["Cenoura","Rabanete","Cebolinho"],
  antagonicas:["Salsa"]
 },
 "Camomila":{variedades:[],companheiras:["Couve"],antagonicas:[]},
 "Canónigos / alface-cordeiro":{variedades:[],companheiras:["Cenoura"],antagonicas:[]},
 "Estragão":{variedades:[],companheiras:["Beringela"],antagonicas:[]}
},

"Boraginaceae":{
 "Borragem":{variedades:[],companheiras:["Morango","Tomate"],antagonicas:[]}
},

"Brássicas / Crucíferas":{
 "Brócolo":{variedades:[],companheiras:["Cebola","Alecrim"],antagonicas:["Morango"]},
 "Couve":{
  variedades:["Portuguesa","Toscana","Kale","Kale roxa","Frisada"],
  companheiras:["Alho","Cebola","Alecrim"],
  antagonicas:["Morango"]
 },
 "Rabanete":{
  variedades:["Roxo","Verde","Cores"],
  companheiras:["Alface","Cenoura"],
  antagonicas:["Hissopo"]
 }
},

"Solanáceas":{
 "Tomate":{
  variedades:["Coração de boi","Moneymaker"],
  companheiras:["Manjericão","Cenoura","Alface"],
  antagonicas:["Batata","Funcho"]
 },
 "Batata":{
  variedades:["Branca","Electra"],
  companheiras:["Feijão","Couve"],
  antagonicas:["Tomate","Pepino"]
 },
 "Pimento":{
  variedades:["d'Asti rosso","d'Asti giallo"],
  companheiras:["Manjericão","Cenoura"],
  antagonicas:["Funcho"]
 }
},

"Leguminosas":{
 "Feijão":{
  variedades:["Verde","Verde amarelo","Verde vermelho","Catarino","Preto","Vermelho"],
  companheiras:["Milho","Abóbora"],
  antagonicas:["Alho"]
 },
 "Ervilha":{
  variedades:["Ervilhas","Ervilhas quebra"],
  companheiras:["Cenoura","Rabanete"],
  antagonicas:["Cebola"]
 }
}

};

function deepClone(obj){
  if(typeof structuredClone==="function") return structuredClone(obj);
  return JSON.parse(JSON.stringify(obj));
}
function nowISO(){ return new Date().toISOString(); }
function norm(s){ return String(s||"").trim().replace(/\s+/g," "); }
function cmp(s){ return norm(s).toLowerCase(); }
function uniqList(arr){
  const seen=new Set(); const out=[];
  for(const x of arr){
    const t=norm(x);
    if(!t) continue;
    const k=cmp(t);
    if(seen.has(k)) continue;
    seen.add(k); out.push(t);
  }
  return out;
}
function parseLista(csv){ return uniqList(String(csv||"").split(",").map(s=>s.trim())); }
function hasText(v){ return v!==undefined && v!==null && String(v).trim()!==""; }
const gerarID = ()=> (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : (Date.now().toString(36)+Math.random().toString(36).slice(2));

/* ===================== UI (Simples / Avançado) ===================== */
let uiAdvanced = false;

function applyUiPrefs(){
  try{ document.body.classList.toggle("show-adv", !!uiAdvanced); }catch(_e){}
  const b = document.getElementById("btnAdv");
  if(b) b.textContent = uiAdvanced ? "⚙️ Simples" : "⚙️ Avançado";
}

function loadUiPrefs(){
  try{
    const v = localStorage.getItem("qc_ui_adv");
    if(v === "1") uiAdvanced = true;
    else if(v === "0") uiAdvanced = false;
  }catch(_e){}
  // Por defeito: modo simples (especialmente em telemóvel)
  applyUiPrefs();
}

function toggleAdvanced(){
  uiAdvanced = !uiAdvanced;
  try{ localStorage.setItem("qc_ui_adv", uiAdvanced ? "1" : "0"); }catch(_e){}
  applyUiPrefs();
}

let data = {
  app:"bio_suite",
  version: APP_VERSION,
  meta:{created_at: nowISO(), updated_at: nowISO()},
  base: deepClone(BASE_INICIAL),
  culturas: [],      // {id,familia,especie,variedade, ops:[...]}
  tratamentos: [],  // {id, culturaIds:[], ... , fotos:[ref,...]}
  calendar: null,  // {name, ref, inline}
  ops_tasks: []    // {id, categoria, tipo, data, parcela, culturaId, medida, metodo, obs}
};

let projectDirHandle = null;
let projectFileName = "bio_suite.json";
let pendingProjectDirHandle = null; // pasta lembrada mas ainda sem permissão (precisa gesto do utilizador)

let dirty = false;
let autosaveTimer = null;
let autosaveEnabled = true;
let lastSavedAt = null; // Date
const LOCAL_DRAFT_KEY = "bio_suite_local_draft_v1";
const LOCAL_DRAFT_META_KEY = "bio_suite_local_draft_meta_v1";

// Base de dados local (IndexedDB) para rascunho + fotos (modo telemóvel/offline)
const LOCAL_DB_NAME = "bio_suite_localdb_v1";
const LOCAL_KV_STORE = "kv";
const LOCAL_PHOTO_STORE = "photos";
const LOCAL_DRAFT_ID = "draft";

const ORIGIN_KEY = "bio_suite_origin_v1";
let originWarning = "";
// guardar "handle" da pasta do projeto (só a referência/permissão; os dados continuam no bio_suite.json)
const HANDLE_DB_NAME = "bio_suite_handles_v1";
const HANDLE_STORE = "handles";
const HANDLE_KEY = "project_dir";

function idbOpenHandleDB(){
  return new Promise((resolve,reject)=>{
    try{
      const req = indexedDB.open(HANDLE_DB_NAME, 1);
      req.onupgradeneeded = ()=> {
        const db = req.result;
        if(!db.objectStoreNames.contains(HANDLE_STORE)){
          db.createObjectStore(HANDLE_STORE, {keyPath:"id"});
        }
      };
      req.onsuccess = ()=> resolve(req.result);
      req.onerror = ()=> reject(req.error || new Error("Falha ao abrir DB de handles."));
    }catch(err){ reject(err); }
  });
}

async function rememberProjectDir(handle){
  if(!("indexedDB" in window)) return;
  try{
    const db = await idbOpenHandleDB();
    await new Promise((resolve,reject)=>{
      const tx = db.transaction(HANDLE_STORE, "readwrite");
      tx.oncomplete = ()=> resolve();
      tx.onerror = ()=> reject(tx.error || new Error("Falha ao gravar handle."));
      tx.objectStore(HANDLE_STORE).put({id: HANDLE_KEY, handle});
    });
    db.close();
  }catch(err){
    console.warn("Não foi possível lembrar a pasta (ignorado):", err);
  }
}

async function loadRememberedProjectDir(){
  if(!("indexedDB" in window)) return null;
  try{
    const db = await idbOpenHandleDB();
    const rec = await new Promise((resolve,reject)=>{
      const tx = db.transaction(HANDLE_STORE, "readonly");
      const req = tx.objectStore(HANDLE_STORE).get(HANDLE_KEY);
      req.onsuccess = ()=> resolve(req.result || null);
      req.onerror = ()=> reject(req.error || new Error("Falha ao ler handle."));
    });
    db.close();
    return rec?.handle || null;
  }catch(err){
    console.warn("Não foi possível ler pasta lembrada (ignorado):", err);
    return null;
  }
}

async function clearRememberedProjectDir(){
  if(!("indexedDB" in window)) return;
  try{
    const db = await idbOpenHandleDB();
    await new Promise((resolve,reject)=>{
      const tx = db.transaction(HANDLE_STORE, "readwrite");
      tx.oncomplete = ()=> resolve();
      tx.onerror = ()=> reject(tx.error || new Error("Falha ao limpar handle."));
      tx.objectStore(HANDLE_STORE).delete(HANDLE_KEY);
    });
    db.close();
  }catch(err){
    console.warn("Não foi possível limpar pasta lembrada (ignorado):", err);
  }
}


/* ===================== ARMAZENAMENTO LOCAL (IndexedDB) ===================== */
function idbOpenLocalDB(){
  return new Promise((resolve,reject)=>{
    try{
      const req = indexedDB.open(LOCAL_DB_NAME, 1);
      req.onupgradeneeded = ()=> {
        const db = req.result;
        if(!db.objectStoreNames.contains(LOCAL_KV_STORE)){
          db.createObjectStore(LOCAL_KV_STORE, {keyPath:"id"});
        }
        if(!db.objectStoreNames.contains(LOCAL_PHOTO_STORE)){
          db.createObjectStore(LOCAL_PHOTO_STORE, {keyPath:"id"});
        }
      };
      req.onsuccess = ()=> resolve(req.result);
      req.onerror = ()=> reject(req.error || new Error("Falha ao abrir DB local."));
    }catch(err){ reject(err); }
  });
}

async function idbKvPut(id, value){
  if(!("indexedDB" in window)) return false;
  const db = await idbOpenLocalDB();
  await new Promise((resolve,reject)=>{
    const tx = db.transaction(LOCAL_KV_STORE, "readwrite");
    tx.oncomplete = ()=> resolve();
    tx.onerror = ()=> reject(tx.error || new Error("Falha ao gravar KV."));
    tx.objectStore(LOCAL_KV_STORE).put({id, value});
  });
  db.close();
  return true;
}

async function idbKvGet(id){
  if(!("indexedDB" in window)) return null;
  const db = await idbOpenLocalDB();
  const rec = await new Promise((resolve,reject)=>{
    const tx = db.transaction(LOCAL_KV_STORE, "readonly");
    const req = tx.objectStore(LOCAL_KV_STORE).get(id);
    req.onsuccess = ()=> resolve(req.result || null);
    req.onerror = ()=> reject(req.error || new Error("Falha ao ler KV."));
  });
  db.close();
  return rec?.value ?? null;
}

async function idbKvDel(id){
  if(!("indexedDB" in window)) return false;
  const db = await idbOpenLocalDB();
  await new Promise((resolve,reject)=>{
    const tx = db.transaction(LOCAL_KV_STORE, "readwrite");
    tx.oncomplete = ()=> resolve();
    tx.onerror = ()=> reject(tx.error || new Error("Falha ao apagar KV."));
    tx.objectStore(LOCAL_KV_STORE).delete(id);
  });
  db.close();
  return true;
}

async function idbPhotoPut(id, blob, meta){
  if(!("indexedDB" in window)) return false;
  const db = await idbOpenLocalDB();
  await new Promise((resolve,reject)=>{
    const tx = db.transaction(LOCAL_PHOTO_STORE, "readwrite");
    tx.oncomplete = ()=> resolve();
    tx.onerror = ()=> reject(tx.error || new Error("Falha ao gravar foto."));
    tx.objectStore(LOCAL_PHOTO_STORE).put({id, blob, meta: meta||null});
  });
  db.close();
  return true;
}

async function idbPhotoGet(id){
  if(!("indexedDB" in window)) return null;
  const db = await idbOpenLocalDB();
  const rec = await new Promise((resolve,reject)=>{
    const tx = db.transaction(LOCAL_PHOTO_STORE, "readonly");
    const req = tx.objectStore(LOCAL_PHOTO_STORE).get(id);
    req.onsuccess = ()=> resolve(req.result || null);
    req.onerror = ()=> reject(req.error || new Error("Falha ao ler foto."));
  });
  db.close();
  return rec || null;
}

async function idbPhotoDel(id){
  if(!("indexedDB" in window)) return false;
  const db = await idbOpenLocalDB();
  await new Promise((resolve,reject)=>{
    const tx = db.transaction(LOCAL_PHOTO_STORE, "readwrite");
    tx.oncomplete = ()=> resolve();
    tx.onerror = ()=> reject(tx.error || new Error("Falha ao apagar foto."));
    tx.objectStore(LOCAL_PHOTO_STORE).delete(id);
  });
  db.close();
  return true;
}

function setLocalDraftMeta(ts){
  try{ localStorage.setItem(LOCAL_DRAFT_META_KEY, JSON.stringify({saved_at: ts})); }catch(_e){}
}
function clearLocalDraftMeta(){
  try{ localStorage.removeItem(LOCAL_DRAFT_META_KEY); }catch(_e){}
}

async function syncDraftMetaFromIDB(){
  // Mantém um "sinal" pequeno em localStorage para o UI conseguir mostrar o botão de restaurar.
  try{
    const payload = await idbKvGet(LOCAL_DRAFT_ID);
    if(payload?.saved_at) setLocalDraftMeta(payload.saved_at);
  }catch(_e){}
}



async function reauthorizeProjectDir(){
  if(projectDirHandle) return;
  try{
    let remembered = pendingProjectDirHandle;
    if(!remembered && window.showDirectoryPicker){
      remembered = await loadRememberedProjectDir();
    }
    if(!remembered) return alert("Não há pasta lembrada. Use 📁 Abrir / criar projeto (pasta).");

    const ok = await ensurePermission(remembered, "readwrite"); // precisa de gesto do utilizador
    if(!ok) return alert("Permissão não concedida para a pasta.");

    projectDirHandle = remembered;
    pendingProjectDirHandle = null;
    await rememberProjectDir(remembered);

    revokeAllPhotoUrls();
    await ensureDir(projectDirHandle, ["photos","campo"]);
    await ensureDir(projectDirHandle, ["photos","fito"]);
    await ensureDir(projectDirHandle, ["calendar"]);

    const loaded = await safeLoadProjectFromDir(projectDirHandle);
    if(!loaded){
      // iniciar novo projeto
      data = {
        app:"bio_suite",
        version: APP_VERSION,
        meta:{created_at: nowISO(), updated_at: nowISO()},
        base: deepClone(BASE_INICIAL),
        culturas: [],
        tratamentos: [],
        calendar: null,
        ops_tasks: []
      };
      dirty = true;
      await saveProject(true);
    } else {
      dirty = false;
    }
    refreshAllUI();
    updateStatus();
  }catch(err){
    console.error(err);
    alert("Falha ao reautorizar pasta: " + (err?.message||err));
  }
}

function stampForFile(){
  const d=new Date();
  const y=d.getFullYear();
  const m=String(d.getMonth()+1).padStart(2,"0");
  const day=String(d.getDate()).padStart(2,"0");
  const hh=String(d.getHours()).padStart(2,"0");
  const mm=String(d.getMinutes()).padStart(2,"0");
  const ss=String(d.getSeconds()).padStart(2,"0");
  return `${y}${m}${day}_${hh}${mm}${ss}`;
}


// cache de objectURLs para fotos
const photoUrlCache = new Map(); // ref -> objectURL

function setStatus(msg){ document.getElementById("status").textContent = msg; }
function fmtTime(d){
  try{
    const hh=String(d.getHours()).padStart(2,"0");
    const mm=String(d.getMinutes()).padStart(2,"0");
    const ss=String(d.getSeconds()).padStart(2,"0");
    return `${hh}:${mm}:${ss}`;
  }catch(_e){ return ""; }
}
function hasLocalDraft(){
  try{ return !!localStorage.getItem(LOCAL_DRAFT_META_KEY) || !!localStorage.getItem(LOCAL_DRAFT_KEY); }catch(_e){ return false; }
}
function updateStatus(){
  const parts=[];
  parts.push("Caderno de Campo Quintal do Cravinho v"+APP_VERSION);
  if(originWarning) parts.push(originWarning);
  if(projectDirHandle) parts.push("Projeto: "+(projectDirHandle.name||"(pasta)"));
  else parts.push("Sem pasta (modo exportar/importar)");
  if(!projectDirHandle && pendingProjectDirHandle) parts.push("🔓 reautorizar pasta");

  // estado de gravação
  if(dirty){
    parts.push("⚠️ por guardar");
    if(autosaveEnabled){
      parts.push(projectDirHandle ? "Auto‑guardar: ON" : "Auto‑guardar: local (telemóvel)");
    } else {
      parts.push("Auto‑guardar: OFF");
    }
  } else {
    if(lastSavedAt) parts.push("✅ guardado "+fmtTime(lastSavedAt));
    if(autosaveEnabled) parts.push(projectDirHandle ? "Auto‑guardar: ON" : "Auto‑guardar: local (telemóvel)");
    else parts.push("Auto‑guardar: OFF");
  }

  setStatus(parts.join(" | "));

  // refletir toggle + botões de rascunho
  const tgl=document.getElementById("autosaveToggle");
  if(tgl) tgl.checked = !!autosaveEnabled;

  const hasDraft = hasLocalDraft();
  const btnR=document.getElementById("btnRestoreDraft");
  const btnC=document.getElementById("btnClearDraft");
  if(btnR) btnR.style.display = (!projectDirHandle && hasDraft) ? "" : "none";
  if(btnC) btnC.style.display = (!projectDirHandle && hasDraft) ? "" : "none";
  const btnRe=document.getElementById("btnReauth");
  if(btnRe) btnRe.style.display = (!projectDirHandle && pendingProjectDirHandle) ? "" : "none";


  document.getElementById("btnSave").disabled = false;
}
function setAutosave(enabled){
  autosaveEnabled = !!enabled;
  updateStatus();
  if(autosaveEnabled && dirty) scheduleAutosave();
}


async function saveLocalDraft(silent=true){
  const ts = nowISO();
  const payload = { saved_at: ts, data };

  // 1) Preferir IndexedDB (mais robusto e com muito mais quota no telemóvel)
  try{
    if("indexedDB" in window){
      await idbKvPut(LOCAL_DRAFT_ID, payload);
      setLocalDraftMeta(ts);
      return ts;
    }
  }catch(err){
    console.warn("Falha ao gravar rascunho em IndexedDB (fallback para localStorage):", err);
  }

  // 2) Fallback localStorage (pode falhar se houver muitas fotos/base64)
  try{
    localStorage.setItem(LOCAL_DRAFT_KEY, JSON.stringify(payload));
    setLocalDraftMeta(ts);
    return ts;
  }catch(err){
    console.error(err);
    if(!silent) alert("Não foi possível guardar rascunho local (sem espaço).");
    return null;
  }
}



async function restoreLocalDraft(){
  try{
    let payload = null;

    // 1) Tenta IndexedDB
    try{
      payload = await idbKvGet(LOCAL_DRAFT_ID);
    }catch(_e){ payload = null; }

    // 2) Fallback (rascunho antigo em localStorage)
    if(!payload){
      const raw = localStorage.getItem(LOCAL_DRAFT_KEY);
      if(raw) payload = JSON.parse(raw);
    }

    if(!payload || !payload.data) return alert("Não há rascunho para restaurar.");
    if(!confirm("Restaurar o rascunho local? Isto substitui os dados atuais no ecrã.")) return;
    loadFromObject(payload.data);
    dirty = true;
    refreshAllUI();
    updateStatus();
  }catch(err){
    console.error(err);
    alert("Falha ao restaurar rascunho.");
  }
}



async function clearLocalDraft(silent=true){
  try{ await idbKvDel(LOCAL_DRAFT_ID); }catch(_e){}
  try{ localStorage.removeItem(LOCAL_DRAFT_KEY); }catch(_e){}
  clearLocalDraftMeta();
  if(!silent) alert("Rascunho removido.");
  updateStatus();
}



async function autoRestoreLocalDraftIfAny(){
  if(projectDirHandle) return false;

  let payload = null;
  try{ payload = await idbKvGet(LOCAL_DRAFT_ID); }catch(_e){ payload = null; }

  if(!payload){
    let raw=null;
    try{ raw = localStorage.getItem(LOCAL_DRAFT_KEY); }catch(_e){ raw=null; }
    if(raw){
      try{ payload = JSON.parse(raw); }catch(_e){ payload = null; }
    }
  }

  if(!payload || !payload.data) return false;

  try{
    const emptyNow =
      (!Array.isArray(data.culturas) || data.culturas.length===0) &&
      (!Array.isArray(data.tratamentos) || data.tratamentos.length===0) &&
      (!Array.isArray(data.ops_tasks) || data.ops_tasks.length===0) &&
      (!data.calendar);

    if(!emptyNow) return false;

    loadFromObject(payload.data);
    dirty = false;
    if(payload.saved_at){
      try{ lastSavedAt = new Date(payload.saved_at); }catch(_e){ lastSavedAt = new Date(); }
    } else {
      lastSavedAt = new Date();
    }
    updateStatus();
    return true;
  }catch(err){
    console.warn("Rascunho local inválido (ignorado):", err);
    return false;
  }
}



function scheduleAutosave(){
  if(!autosaveEnabled) return;
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(async ()=>{
    if(!dirty) return;

    // 1) salva sempre um rascunho local como rede de segurança
    const ts = await saveLocalDraft(true);

    // 2) se não há pasta, consideramos o rascunho como "guardado"
    if(!projectDirHandle){
      if(ts){
        dirty = false;
        lastSavedAt = new Date(ts);
      }
      updateStatus();
      return;
    }

    // 3) se há pasta, tenta guardar no bio_suite.json
    await saveProject(true);
  }, 250);
}

async function flushAutosaveNow(){
  if(!dirty) return;
  // salva sempre um rascunho local como rede de segurança
  const ts = await saveLocalDraft(true);

  if(!projectDirHandle){
    if(ts){
      dirty = false;
      lastSavedAt = new Date(ts);
    }
    updateStatus();
    return;
  }

  await saveProject(true);
}

function autosaveNowSoon(){
  if(!autosaveEnabled) return;
  clearTimeout(autosaveTimer);
  // tenta guardar já (útil no telemóvel quando o utilizador fecha logo a seguir)
  autosaveTimer = setTimeout(()=>{ flushAutosaveNow().catch(()=>{}); }, 10);
}



function markDirty(){
  dirty = true;
  data.meta.updated_at = nowISO();
  updateStatus();
  scheduleAutosave();
}

function showTab(name){
  const tabs=["especies","campo","fito","ops","cal","rel"];
  tabs.forEach(t=>{
    document.getElementById("view_"+t).classList.toggle("hidden", t!==name);
    document.getElementById("tab_"+t).classList.toggle("active", t===name);
  });
}


 // tenta guardar quando a aba fica em segundo plano
document.addEventListener("visibilitychange", ()=>{
  if(document.visibilityState==="hidden" && dirty && autosaveEnabled){
    // Não dá para "await" aqui. Fazemos best‑effort (rascunho local + tentativa de guardar em pasta).
    saveLocalDraft(true).then((ts)=>{
      try{
        if(!projectDirHandle){
          if(ts){
            dirty = false;
            lastSavedAt = new Date(ts);
          }
          updateStatus();
        } else {
          saveProject(true);
        }
      }catch(_e){}
    }).catch(()=>{});
  }
});

function revokeAllPhotoUrls(){
  for(const url of photoUrlCache.values()){ try{ URL.revokeObjectURL(url); }catch(_e){} }
  photoUrlCache.clear();
}

async function ensurePermission(handle, mode="readwrite"){
  if(!handle?.queryPermission) return true;
  let perm = await handle.queryPermission({mode});
  if(perm==="granted") return true;
  perm = await handle.requestPermission({mode});
  return perm==="granted";
}

async function ensureDir(baseDir, parts){
  let cur = baseDir;
  for(const p of parts){
    cur = await cur.getDirectoryHandle(p, {create:true});
  }
  return cur;
}


async function ensureWritableFile(fileHandle){
  // Em alguns dispositivos (sobretudo Android), o createWritable pode falhar se a permissão não estiver bem atribuída ao ficheiro.
  try{
    if(fileHandle?.queryPermission){
      let perm = await fileHandle.queryPermission({mode:"readwrite"});
      if(perm!=="granted") perm = await fileHandle.requestPermission({mode:"readwrite"});
    }
  }catch(_e){}
  return true;
}

async function getFileHandleFromRef(ref){
  // ref tipo "photos/campo/abc.jpg"
  const clean = String(ref||"").replace(/\\/g,"/").replace(/^\/+/, "");
  const parts = clean.split("/").filter(Boolean);
  if(!parts.length) throw new Error("Referência inválida");
  let dir = projectDirHandle;
  for(let i=0;i<parts.length-1;i++) dir = await dir.getDirectoryHandle(parts[i], {create:false});
  const fh = await dir.getFileHandle(parts[parts.length-1], {create:false});
  return fh;
}

async function loadPhotoUrl(ref){
  if(!ref) return null;
  if(String(ref).startsWith("data:")) return ref;

  // Fotos guardadas em IndexedDB (modo telemóvel/offline)
  if(String(ref).startsWith("idbphoto:")){
    if(photoUrlCache.has(ref)) return photoUrlCache.get(ref);
    try{
      const key = String(ref).slice("idbphoto:".length);
      const rec = await idbPhotoGet(key);
      const blob = rec?.blob || null;
      if(!blob) return null;
      const url = URL.createObjectURL(blob);
      photoUrlCache.set(ref, url);
      return url;
    }catch(err){
      console.warn("Foto (IndexedDB) em falta:", ref, err);
      return null;
    }
  }

  if(!projectDirHandle) return null;
  if(photoUrlCache.has(ref)) return photoUrlCache.get(ref);

  try{
    const fh = await getFileHandleFromRef(ref);
    const file = await fh.getFile();
    const url = URL.createObjectURL(file);
    photoUrlCache.set(ref, url);
    return url;
  }catch(err){
    console.warn("Foto em falta:", ref, err);
    return null;
  }
}

async function removePhotoFile(ref){
  try{
    if(!ref || String(ref).startsWith("data:")) return;

    // IndexedDB
    if(String(ref).startsWith("idbphoto:")){
      const key = String(ref).slice("idbphoto:".length);
      try{ await idbPhotoDel(key); }catch(_e){}
      const url = photoUrlCache.get(ref);
      if(url){ try{URL.revokeObjectURL(url);}catch(_e){} }
      photoUrlCache.delete(ref);
      return;
    }

    if(!projectDirHandle) return;
    const clean = String(ref||"").replace(/\\/g,"/").replace(/^\/+/, "");
    const parts = clean.split("/").filter(Boolean);
    if(parts.length<2) return;

    // navegar até ao diretório pai
    let dir = projectDirHandle;
    for(let i=0;i<parts.length-1;i++) dir = await dir.getDirectoryHandle(parts[i], {create:false});
    const name = parts[parts.length-1];
    if(dir.removeEntry) {
      try{ await dir.removeEntry(name); }catch(_e){}
    }

    // limpar cache
    const url = photoUrlCache.get(ref);
    if(url){ try{URL.revokeObjectURL(url);}catch(_e){} }
    photoUrlCache.delete(ref);
  }catch(_e){
    // não falhar o resto da app se a foto/pasta já não existir
  }
}

async function compressToJpeg(file, maxW=1200, maxH=1200, quality=0.85){
  const dataUrl = await new Promise((res,rej)=>{
    const fr=new FileReader();
    fr.onload=()=>res(fr.result);
    fr.onerror=()=>rej(new Error("Falha ao ler ficheiro"));
    fr.readAsDataURL(file);
  });
  const img = await new Promise((res,rej)=>{
    const im=new Image();
    im.onload=()=>res(im);
    im.onerror=()=>rej(new Error("Imagem inválida"));
    im.src=dataUrl;
  });
  let w=img.width, h=img.height;
  const r=Math.min(maxW/w, maxH/h, 1);
  w=Math.round(w*r); h=Math.round(h*r);
  const c=document.createElement("canvas");
  c.width=w; c.height=h;
  const ctx=c.getContext("2d");
  ctx.drawImage(img,0,0,w,h);
  const blob = await new Promise(res=>c.toBlob(res,"image/jpeg",quality));
  return blob;
}

async function blobToDataURL(blob){
  return await new Promise((res,rej)=>{
    const fr=new FileReader();
    fr.onload=()=>res(fr.result);
    fr.onerror=()=>rej(new Error("Falha a converter foto"));
    fr.readAsDataURL(blob);
  });
}


async function storePhoto(section, recordId, index, file){
  // devolve ref (path relativo) / idbphoto:KEY / dataURL (fallback)
  const {blob, ext} = await compressImageToWebpOrJpeg(file, 1024, 1024, 0.62, 260*1024);

  if(projectDirHandle && window.showDirectoryPicker){
    const ok = await ensurePermission(projectDirHandle,"readwrite");
    if(!ok) throw new Error("Sem permissão para escrever na pasta.");
    const photosDir = await ensureDir(projectDirHandle, ["photos", section]);
    const stamp = Date.now();
    const fname = `${section}_${recordId}_${index+1}_${stamp}.${ext}`;
    const fh = await photosDir.getFileHandle(fname, {create:true});
    const w = await fh.createWritable();
    await w.write(blob);
    await w.close();
    return `photos/${section}/${fname}`;
  }

  // modo telemóvel/offline: guardar blob em IndexedDB e devolver referência leve
  try{
    if("indexedDB" in window){
      const key = `p_${section}_${recordId}_${index+1}_${Date.now()}`;
      await idbPhotoPut(key, blob, {section, recordId, index, created_at: nowISO()});
      return `idbphoto:${key}`;
    }
  }catch(err){
    console.warn("Falha ao guardar foto em IndexedDB (fallback base64):", err);
  }

  const dataUrl = await blobToDataURL(blob);
  return dataUrl;
}



async function safeLoadProjectFromDir(dir){
  // tenta carregar: bio_suite.json -> bio_suite.tmp.json -> backup mais recente
  const main = projectFileName;
  const tmp = projectFileName.replace(/\.json$/i, ".tmp.json");
  async function tryRead(name){
    const fh = await dir.getFileHandle(name, {create:false});
    const f = await fh.getFile();
    const txt = await f.text();
    return {txt, lastModified: f.lastModified};
  }

  // 1) main
  try{
    const r = await tryRead(main);
    const parsed = JSON.parse(r.txt);
    loadFromObject(parsed);
    lastSavedAt = new Date(r.lastModified);
    return true;
  }catch(eMain){}

  // 2) tmp
  try{
    const r = await tryRead(tmp);
    const parsed = JSON.parse(r.txt);
    loadFromObject(parsed);
    lastSavedAt = new Date(r.lastModified);
    return true;
  }catch(eTmp){}

  // 3) backups (mais recente)
  try{
    const bdir = await dir.getDirectoryHandle("backups", {create:false});
    const files = [];
    for await (const [name, handle] of bdir.entries()){
      if(handle.kind==="file" && /\.json$/i.test(name)) files.push(name);
    }
    files.sort(); // nomes têm timestamp, logo sort dá o mais recente no fim
    const last = files[files.length-1];
    if(!last) return false;
    const fh = await bdir.getFileHandle(last, {create:false});
    const f = await fh.getFile();
    const txt = await f.text();
    const parsed = JSON.parse(txt);
    loadFromObject(parsed);
    lastSavedAt = new Date(f.lastModified);
    return true;
  }catch(_eBackup){}
  return false;
}

async function writeProjectAtomically(dir){
  // escreve em tmp, faz backup do anterior, depois escreve o ficheiro principal
  const ok = await ensurePermission(dir, "readwrite");
  if(!ok) throw new Error("Sem permissão para escrever na pasta.");

  const main = projectFileName;
  const tmp = projectFileName.replace(/\.json$/i, ".tmp.json");

  // backup do principal (se existir)
  try{
    const fhOld = await dir.getFileHandle(main, {create:false});
    const fOld = await fhOld.getFile();
    const oldTxt = await fOld.text();

    const bdir = await ensureDir(dir, ["backups"]);
    const bname = `bio_suite_${stampForFile()}.json`;
    const fhB = await bdir.getFileHandle(bname, {create:true});
    await ensureWritableFile(fhB);
    const wB = await fhB.createWritable();
    await wB.write(new Blob([oldTxt], {type:"application/json"}));
    await wB.close();
  }catch(_eOld){ /* se não existir, ignora */ }

  // escreve tmp
  {
    const fhT = await dir.getFileHandle(tmp, {create:true});
    await ensureWritableFile(fhT);
    const wT = await fhT.createWritable();
    await wT.write(new Blob([JSON.stringify(data,null,2)], {type:"application/json"}));
    await wT.close();
  }

  // escreve principal
  {
    const fh = await dir.getFileHandle(main, {create:true});
    await ensureWritableFile(fh);
    const w = await fh.createWritable();
    await w.write(new Blob([JSON.stringify(data,null,2)], {type:"application/json"}));
    await w.close();
  }
}

async function openProject(){
  if(!window.showDirectoryPicker){
    alert("O seu browser não permite escolher uma pasta. Para guardar fotos fora do JSON, use um browser compatível (ex.: Chrome/Edge) e abra a app através de um servidor local (localhost). Em alternativa, use Exportar/Importar pacote (ZIP) ou JSON.");
    return;
  }
  try{
    const dir = await window.showDirectoryPicker({mode:"readwrite", id:"qc-bio-suite", startIn:"documents"});
    const ok = await ensurePermission(dir, "readwrite");
    if(!ok) return alert("Sem permissão para aceder à pasta.");
    projectDirHandle = dir;
    await rememberProjectDir(dir);
    revokeAllPhotoUrls();
    await ensureDir(projectDirHandle, ["photos","campo"]);
    await ensureDir(projectDirHandle, ["photos","fito"]);
    await ensureDir(projectDirHandle, ["calendar"]);

    // carregar bio_suite.json se existir
    let loaded=false;
    try{
      const fh = await projectDirHandle.getFileHandle(projectFileName, {create:false});
      const f = await fh.getFile();
      lastSavedAt = new Date(f.lastModified);
      const txt = await f.text();
      const parsed = JSON.parse(txt);
      loadFromObject(parsed);
      loaded=true;
    }catch(_e){ /* não existe */ }

    if(!loaded){
      // inicializar novo projeto e guardar já
      data = {
        app:"bio_suite",
        version: APP_VERSION,
        meta:{created_at: nowISO(), updated_at: nowISO()},
        base: deepClone(BASE_INICIAL),
        culturas: [],
        tratamentos: [],
        calendar: null,
        ops_tasks: []
      };
      dirty = true;
      await saveProject(true);
    } else {
      dirty = false;
    }
    refreshAllUI();
    updateStatus();
  }catch(err){
    console.error(err);
    alert("Não foi possível abrir/criar projeto: " + (err?.message||err));
  }
}

async function saveProject(silent=false){
  try{
    // Se houver uma pasta lembrada mas ainda não ativa (Android costuma perder a permissão ao refrescar),
    // tenta reautorizar automaticamente quando o utilizador carrega em "Guardar".
    if(!projectDirHandle && !silent && window.showDirectoryPicker){
      try{
        if(!pendingProjectDirHandle){
          const remembered = await loadRememberedProjectDir();
          if(remembered) pendingProjectDirHandle = remembered;
        }
        if(pendingProjectDirHandle) await reauthorizeProjectDir();
      }catch(_e){}
    }
    if(projectDirHandle && window.showDirectoryPicker){
      const ok = await ensurePermission(projectDirHandle,"readwrite");
      if(!ok){
        // Mesmo sem permissão, mantemos um rascunho local para não perder trabalho
        saveLocalDraft(true);
        updateStatus();
        if(!silent) alert("Sem permissão para guardar na pasta. Mantive um rascunho local.");
        return;
      }
      await writeProjectAtomically(projectDirHandle);
      dirty=false;
      lastSavedAt = new Date();
      updateStatus();
      if(!silent) alert("Projeto guardado (bio_suite.json).");
    } else {
      // Sem pasta: não dá para gravar ficheiro automaticamente. Mantemos rascunho local e oferecemos export.
      saveLocalDraft(true);
      updateStatus();
      if(!silent) alert("Sem pasta associada: os dados ficam guardados como rascunho local. Para ter um ficheiro, use Exportar JSON.");
    }
  }catch(err){
    console.error(err);
    // fallback: rascunho local
    saveLocalDraft(true);
    updateStatus();
    const msg = String(err?.message||err);
    if(!silent){
      if(msg.toLowerCase().includes("read-only")){
        alert("A pasta/ficheiro selecionado parece estar só de leitura.\n\nEscolha uma pasta no Armazenamento interno (Downloads/Documentos) e confirme \"Usar esta pasta\" + \"Permitir\".\n\nDepois carregue em 📁 Abrir / criar projeto (pasta) novamente.");
      } else {
        alert("Erro ao guardar na pasta. Mantive um rascunho local. Erro: " + msg);
      }
    }
  }
}




/* ===================== PACOTE (ZIP) — 1 ficheiro (data.json + fotos reduzidas) ===================== */
// Objetivo: modo fiável (telemóvel + PC) com 1 ficheiro para copiar/arquivar.
// ZIP "STORE" (sem compressão). As fotos já seguem compactas (WEBP quando possível).

const _zipEnc = new TextEncoder();
const _zipDec = new TextDecoder();

// CRC32 (necessário para ZIP)
const _crcTable = (()=>{
  const t = new Uint32Array(256);
  for(let i=0;i<256;i++){
    let c=i;
    for(let k=0;k<8;k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[i]=c>>>0;
  }
  return t;
})();
function _crc32(u8){
  let c = 0xFFFFFFFF;
  for(let i=0;i<u8.length;i++) c = _crcTable[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function _dosTimeDate(d){
  const dt = d || new Date();
  const time = ((dt.getHours() & 31) << 11) | ((dt.getMinutes() & 63) << 5) | ((Math.floor(dt.getSeconds()/2)) & 31);
  const date = (((dt.getFullYear() - 1980) & 127) << 9) | (((dt.getMonth()+1) & 15) << 5) | (dt.getDate() & 31);
  return {time, date};
}

function _concatU8(chunks){
  let total = 0;
  for(const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let off = 0;
  for(const c of chunks){ out.set(c, off); off += c.length; }
  return out;
}

function zipStore(fileEntries){
  // fileEntries: [{name, data:Uint8Array, mtime?:Date}]
  const chunks = [];
  const central = [];
  let offset = 0;
  const now = new Date();

  for(const f of fileEntries){
    const nameBytes = _zipEnc.encode(f.name);
    const data = f.data;
    const crc = _crc32(data);
    const size = data.length;
    const {time, date} = _dosTimeDate(f.mtime || now);

    const lh = new Uint8Array(30);
    const dv = new DataView(lh.buffer);
    dv.setUint32(0, 0x04034b50, true);
    dv.setUint16(4, 20, true);
    dv.setUint16(6, 0, true);
    dv.setUint16(8, 0, true); // STORE
    dv.setUint16(10, time, true);
    dv.setUint16(12, date, true);
    dv.setUint32(14, crc, true);
    dv.setUint32(18, size, true);
    dv.setUint32(22, size, true);
    dv.setUint16(26, nameBytes.length, true);
    dv.setUint16(28, 0, true);

    chunks.push(lh, nameBytes, data);

    const ch = new Uint8Array(46);
    const cdv = new DataView(ch.buffer);
    cdv.setUint32(0, 0x02014b50, true);
    cdv.setUint16(4, 20, true);
    cdv.setUint16(6, 20, true);
    cdv.setUint16(8, 0, true);
    cdv.setUint16(10, 0, true); // STORE
    cdv.setUint16(12, time, true);
    cdv.setUint16(14, date, true);
    cdv.setUint32(16, crc, true);
    cdv.setUint32(20, size, true);
    cdv.setUint32(24, size, true);
    cdv.setUint16(28, nameBytes.length, true);
    cdv.setUint16(30, 0, true);
    cdv.setUint16(32, 0, true);
    cdv.setUint16(34, 0, true);
    cdv.setUint16(36, 0, true);
    cdv.setUint32(38, 0, true);
    cdv.setUint32(42, offset, true);

    central.push(ch, nameBytes);

    offset += 30 + nameBytes.length + size;
  }

  const centralOffset = offset;
  const centralBytes = _concatU8(central);

  const eocd = new Uint8Array(22);
  const edv = new DataView(eocd.buffer);
  edv.setUint32(0, 0x06054b50, true);
  edv.setUint16(4, 0, true);
  edv.setUint16(6, 0, true);
  edv.setUint16(8, fileEntries.length, true);
  edv.setUint16(10, fileEntries.length, true);
  edv.setUint32(12, centralBytes.length, true);
  edv.setUint32(16, centralOffset, true);
  edv.setUint16(20, 0, true);

  return new Blob([...chunks, centralBytes, eocd], {type:"application/zip"});
}

function unzipStore(arrayBuffer){
  const u8 = new Uint8Array(arrayBuffer);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);

  // localizar EOCD (até 64k do fim)
  let eocd = -1;
  const start = Math.max(0, u8.length - 65536);
  for(let i=u8.length-22; i>=start; i--){
    if(u8[i]===0x50 && u8[i+1]===0x4b && u8[i+2]===0x05 && u8[i+3]===0x06){ eocd=i; break; }
  }
  if(eocd < 0) throw new Error("ZIP inválido (fim de diretório não encontrado).");

  const cdCount = dv.getUint16(eocd+10, true);
  const cdOffset = dv.getUint32(eocd+16, true);

  const files = new Map();
  let p = cdOffset;

  for(let i=0;i<cdCount;i++){
    if(dv.getUint32(p, true) !== 0x02014b50) throw new Error("ZIP inválido (central directory).");
    const method = dv.getUint16(p+10, true);
    const csize = dv.getUint32(p+20, true);
    const nlen = dv.getUint16(p+28, true);
    const xlen = dv.getUint16(p+30, true);
    const clen = dv.getUint16(p+32, true);
    const lhoff = dv.getUint32(p+42, true);

    const name = _zipDec.decode(u8.slice(p+46, p+46+nlen));

    if(method !== 0) throw new Error("ZIP: método de compressão não suportado (use pacote exportado pela app).");

    if(dv.getUint32(lhoff, true) !== 0x04034b50) throw new Error("ZIP inválido (local header).");
    const lnlen = dv.getUint16(lhoff+26, true);
    const lxlen = dv.getUint16(lhoff+28, true);
    const dataStart = lhoff + 30 + lnlen + lxlen;

    files.set(name, u8.slice(dataStart, dataStart + csize));
    p = p + 46 + nlen + xlen + clen;
  }

  return files;
}

function _downloadBlob(blob, filename){
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(()=>{ try{ URL.revokeObjectURL(a.href); }catch(_e){} }, 2000);
}

async function _blobFromDataUrl(dataUrl){
  const res = await fetch(dataUrl);
  return await res.blob();
}

async function getPhotoBlob(ref){
  if(!ref) return null;
  const r = String(ref);
  if(r.startsWith('data:')) return await _blobFromDataUrl(r);
  if(r.startsWith('idbphoto:')){
    try{
      const key = r.slice('idbphoto:'.length);
      const rec = await idbPhotoGet(key);
      return rec?.blob || null;
    }catch(_e){ return null; }
  }
  if(projectDirHandle){
    try{
      const fh = await getFileHandleFromRef(r);
      const f = await fh.getFile();
      return f;
    }catch(_e){ return null; }
  }
  return null;
}


function stampForFileCompact(){
  const d = new Date();
  const pad = (n)=> String(n).padStart(2,'0');
  return `${d.getFullYear()}${pad(d.getMonth()+1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}`;
}

async function exportPackage(){
  try{
    // garantir rascunho recente
    try{ await saveLocalDraft(true); }catch(_e){}

    const out = deepClone(data);
    const files = new Map();

    async function handlePhotosArray(arr, section, recId){
      if(!Array.isArray(arr)) return;
      for(let i=0;i<arr.length;i++){
        const ref = arr[i];
        const b = await getPhotoBlob(ref);
        if(!b) continue;

        // reduzir para pacote
        const {blob: rb, ext} = await async function compressImageToWebpOrJpeg(fileOrBlob, maxW=1024, maxH=1024, quality=0.62, maxBytes=260*1024){
  // devolve {blob, ext} — redução agressiva (para ficheiros pequenos e fiáveis)
  const inBlob = (fileOrBlob instanceof Blob) ? fileOrBlob : new Blob([fileOrBlob]);
  const url = URL.createObjectURL(inBlob);

  const toBlob = (canvas, type, q)=> new Promise(res=>canvas.toBlob(res, type, q));

  try{
    const img = await new Promise((res,rej)=>{
      const im = new Image();
      im.onload = ()=>res(im);
      im.onerror = ()=>rej(new Error('Imagem inválida'));
      im.src = url;
    });

    let w = img.width, h = img.height;
    const r = Math.min(maxW / w, maxH / h, 1);
    w = Math.max(1, Math.round(w * r));
    h = Math.max(1, Math.round(h * r));

    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);

    // tentar WEBP (se suportado)
    let type = 'image/webp';
    let ext = 'webp';
    let q = quality;
    let outBlob = await toBlob(c, type, q);

    if(!outBlob){
      // fallback JPEG
      type = 'image/jpeg';
      ext = 'jpg';
      q = Math.min(0.80, quality + 0.10);
      outBlob = await toBlob(c, type, q);
    }

    const minQ = (type === 'image/webp') ? 0.45 : 0.50;
    while(outBlob && outBlob.size > maxBytes && q > minQ){
      q = Math.max(minQ, q - 0.07);
      outBlob = await toBlob(c, type, q);
    }

    return {blob: outBlob, ext};
  } finally {
    try{ URL.revokeObjectURL(url); }catch(_e){}
  }
}
b, 1200, 1200, 0.78);
        const fname = `${section}_${recId}_${i+1}.${ext}`;
        const path = `photos/${section}/${fname}`;
        if(!files.has(path)){
          files.set(path, new Uint8Array(await rb.arrayBuffer()));
        }
        arr[i] = path;
      }
    }

    for(const c of (out.culturas||[])){
      for(const op of (c.ops||[])){
        await handlePhotosArray(op.fotos||[], 'campo', op.id || gerarID());
      }
    }
    for(const t of (out.tratamentos||[])){
      await handlePhotosArray(t.fotos||[], 'fito', t.id || gerarID());
    }

    const meta = {
      app: 'bio_suite',
      version: APP_VERSION,
      exported_at: nowISO(),
      note: 'Pacote gerado pela app (data.json + fotos reduzidas).'
    };

    out.version = APP_VERSION;
    out.meta = out.meta || {};
    out.meta.exported_at = meta.exported_at;

    files.set('data.json', _zipEnc.encode(JSON.stringify(out, null, 2)));
    files.set('meta.json', _zipEnc.encode(JSON.stringify(meta, null, 2)));
    files.set('README.txt', _zipEnc.encode(
      'Caderno QC — Pacote (ZIP)\n\nConteúdo:\n- data.json (dados)\n- photos/* (fotos reduzidas)\n- meta.json\n\nPara abrir: na app use "Importar pacote (ZIP)".\n\nDica: guarde o ZIP num local seguro (Drive/OneDrive/PC).\n'
    ));

    const entries = [];
    for(const [name, u8] of files.entries()) entries.push({name, data:u8});

    const zipBlob = zipStore(entries);
    const filename = `caderno_qc_${stampForFileCompact()}.zip`;
    _downloadBlob(zipBlob, filename);

    lastSavedAt = new Date();
    dirty = false;
    updateStatus();
  }catch(err){
    console.error(err);
    alert('Falha ao exportar pacote: ' + (err?.message || err));
  }
}

async function importPackage(){
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.zip,application/zip';
  input.onchange = async ()=>{
    const file = input.files && input.files[0];
    if(!file) return;

    try{
      const ab = await file.arrayBuffer();
      const z = unzipStore(ab);

      const dataBytes = z.get('data.json') || z.get('bio_suite.json');
      if(!dataBytes) throw new Error('ZIP sem data.json.');

      const txt = _zipDec.decode(dataBytes);
      const obj = JSON.parse(txt);

      loadFromObject(obj);

      // reimportar fotos para o armazenamento atual (pasta do projeto se disponível; caso contrário IndexedDB)
      async function storeImportedPhoto(path, bytes){
        const ext = (path.split('.').pop() || '').toLowerCase();
        const mime = ext==='webp' ? 'image/webp' : (ext==='png' ? 'image/png' : 'image/jpeg');
        const blob = new Blob([bytes], {type:mime});

        if(projectDirHandle && window.showDirectoryPicker){
          const ok = await ensurePermission(projectDirHandle,'readwrite');
          if(ok){
            const clean = String(path).replace(/\\/g,'/');
            const parts = clean.split('/').filter(Boolean);
            const fname = parts.pop();
            const dir = await ensureDir(projectDirHandle, parts);
            const fh = await dir.getFileHandle(fname, {create:true});
            const w = await fh.createWritable();
            await w.write(blob);
            await w.close();
            return clean;
          }
        }

        const key = `p_import_${Date.now()}_${Math.random().toString(36).slice(2)}`;
        await idbPhotoPut(key, blob, {imported_from:path, created_at: nowISO()});
        return `idbphoto:${key}`;
      }

      async function fixArray(arr){
        if(!Array.isArray(arr)) return;
        for(let i=0;i<arr.length;i++){
          const ref = arr[i];
          if(ref && String(ref).startsWith('photos/')){
            const bytes = z.get(String(ref));
            if(bytes){
              arr[i] = await storeImportedPhoto(String(ref), bytes);
            }
          }
        }
      }

      for(const c of (data.culturas||[])){
        for(const op of (c.ops||[])) await fixArray(op.fotos||[]);
      }
      for(const t of (data.tratamentos||[])) await fixArray(t.fotos||[]);

      revokeAllPhotoUrls();
      refreshAllUI();
      markDirty();
      await saveLocalDraft(true);

      alert('Importação do pacote concluída.');
    }catch(err){
      console.error(err);
      alert('Falha ao importar pacote: ' + (err?.message || err));
    }
  };
  input.click();
}

/* ===================== RELATÓRIO (Imprimir/PDF) ===================== */
function rel_setDefaults(){
  const to = new Date();
  const from = new Date();
  from.setDate(to.getDate()-30);
  const fmt = (d)=> d.toISOString().slice(0,10);
  const elFrom = document.getElementById('r_from');
  const elTo = document.getElementById('r_to');
  if(elFrom) elFrom.value = fmt(from);
  if(elTo) elTo.value = fmt(to);
  const hint = document.getElementById('r_hint');
  if(hint) hint.textContent = 'Dica: exporta o pacote (ZIP) regularmente para ter cópia/backup.';
  const elMonth = document.getElementById('r_month');
  if(elMonth) elMonth.value = to.toISOString().slice(0,7);
}

document.addEventListener('DOMContentLoaded', ()=>{ try{ rel_setDefaults(); }catch(_e){} });

function _parseDateInput(v){
  if(!v) return null;
  const d = new Date(v + 'T00:00:00');
  return isNaN(d.getTime()) ? null : d;
}

async function _photoRefToDataUrl(ref){
  if(!ref) return null;
  const r = String(ref);
  if(r.startsWith('data:')) return r;
  try{
    const b = await getPhotoBlob(r);
    if(!b) return null;
    return await blobToDataURL(b);
  }catch(_e){ return null; }
}

async function rel_print(){
  const from = _parseDateInput(document.getElementById('r_from')?.value);
  const to = _parseDateInput(document.getElementById('r_to')?.value);
  if(!from || !to){
    alert('Indica as datas (De / Até).');
    return;
  }
  if(to < from){
    alert('A data "Até" tem de ser >= "De".');
    return;
  }

  const includePhotos = (document.getElementById('r_photos')?.value || 'no') === 'yes';

  const fromISO = from.toISOString().slice(0,10);
  const toISO = to.toISOString().slice(0,10);

  function inRange(dateStr){
    if(!dateStr) return false;
    const d = new Date(dateStr + 'T00:00:00');
    if(isNaN(d.getTime())) return false;
    return d >= from && d <= to;
  }

  const culturaNome = (cid)=>{
    const c = (data.culturas||[]).find(x=>x.id===cid);
    if(!c) return '—';
    return `${c.familia} — ${c.especie}${c.variedade?(' / '+c.variedade):''}`;
  };

  let html = `<!doctype html><html><head><meta charset="utf-8"><title>Relatório</title>
  <style>
    body{font-family:Arial, sans-serif; padding:18px;}
    h1{margin:0 0 8px; color:#1b5e20;}
    h2{margin:22px 0 8px;}
    .meta{color:#555; margin-bottom:14px;}
    table{width:100%; border-collapse:collapse;}
    th,td{border:1px solid #ddd; padding:6px; vertical-align:top; font-size:12px;}
    th{background:#f4f6f4;}
    .photos img{width:120px; height:120px; object-fit:cover; margin:4px; border:1px solid #ddd; border-radius:8px;}
    @media print{ button{display:none;} }
  </style>
  </head><body>
  <h1>Relatório — Caderno QC (BIO)</h1>
  <div class="meta">Período: <b>${fromISO}</b> a <b>${toISO}</b> • Gerado em ${new Date().toLocaleString()}</div>
  `;

  // Campo
  html += `<h2>Caderno de Campo</h2>`;
  html += `<table><thead><tr><th>Cultura</th><th>Operação</th><th>Data</th><th>Quantidade</th><th>Parcelas</th><th>Meses</th><th>Obs</th><th>Fotos</th></tr></thead><tbody>`;
  for(const c of (data.culturas||[])){
    for(const o of (c.ops||[])){
      if(!inRange(o.data)) continue;
      let photosHtml = '';
      if(includePhotos && Array.isArray(o.fotos) && o.fotos.length){
        const imgs = [];
        for(const ref of o.fotos){
          const durl = await _photoRefToDataUrl(ref);
          if(durl) imgs.push(`<img src="${durl}">`);
        }
        if(imgs.length) photosHtml = `<div class="photos">${imgs.join('')}</div>`;
      }
      const cname = `${c.familia} — ${c.especie}${c.variedade?(' / '+c.variedade):''}`;
      html += `<tr><td>${cname}</td><td>${o.tipo||'—'}</td><td>${o.data||'—'}</td><td>${hasText(o.qtd)?o.qtd:'—'}</td><td>${(o.parcelas||[]).join(', ')||'—'}</td><td>${(o.meses||[]).join(', ')||'—'}</td><td>${hasText(o.obs)?String(o.obs).replace(/\n/g,'<br>'):'—'}</td><td>${photosHtml||'—'}</td></tr>`;
    }
  }
  html += `</tbody></table>`;

  // Fitofarm
  html += `<h2>Fitofarmacêuticos</h2>`;
  html += `<table><thead><tr><th>Data</th><th>Local</th><th>Culturas</th><th>Tipo intervenção</th><th>Tipo produto</th><th>Produto</th><th>Dose</th><th>Modo</th><th>Motivo</th><th>Obs</th><th>Fotos</th></tr></thead><tbody>`;
  for(const t of (data.tratamentos||[])){
    if(!inRange(t.data)) continue;
    let photosHtml = '';
    if(includePhotos && Array.isArray(t.fotos) && t.fotos.length){
      const imgs = [];
      for(const ref of t.fotos){
        const durl = await _photoRefToDataUrl(ref);
        if(durl) imgs.push(`<img src="${durl}">`);
      }
      if(imgs.length) photosHtml = `<div class="photos">${imgs.join('')}</div>`;
    }
    const culturas = (t.culturaIds||[]).map(culturaNome).join('; ') || '—';
    html += `<tr><td>${t.data||'—'}</td><td>${t.local||'—'}</td><td>${culturas}</td><td>${t.tipoInt||'—'}</td><td>${t.tipoProd||'—'}</td><td>${t.produto||'—'}</td><td>${t.dose||'—'}</td><td>${t.modo||'—'}</td><td>${t.motivo||'—'}</td><td>${hasText(t.obs)?String(t.obs).replace(/\n/g,'<br>'):'—'}</td><td>${photosHtml||'—'}</td></tr>`;
  }
  html += `</tbody></table>`;

  // Operações & Tarefas
  html += `<h2>Operações &amp; Tarefas</h2>`;
  html += `<table><thead><tr><th>Data</th><th>Categoria</th><th>Tipo</th><th>Parcela</th><th>Cultura</th><th>Medida</th><th>Método</th><th>Obs</th></tr></thead><tbody>`;
  for(const o of (data.ops_tasks||[])){
    if(!inRange(o.data)) continue;
    html += `<tr><td>${o.data||'—'}</td><td>${o.categoria||'—'}</td><td>${o.tipo||'—'}</td><td>${o.parcela||'—'}</td><td>${o.culturaId?culturaNome(o.culturaId):'—'}</td><td>${o.medida||'—'}</td><td>${o.metodo||'—'}</td><td>${hasText(o.obs)?String(o.obs).replace(/\n/g,'<br>'):'—'}</td></tr>`;
  }
  html += `</tbody></table>`;

  html += `</body></html>`;

  const win = window.open('', '_blank');
  if(!win) return alert('O browser bloqueou a janela do relatório. Ativa pop-ups para esta app e tenta novamente.');
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(()=>{ try{ win.print(); }catch(_e){} }, 450);
}

async function rel_monthMap(){
  const ym = document.getElementById('r_month')?.value;
  if(!ym) return alert('Escolhe o mês.');
  const parts = ym.split('-');
  if(parts.length!==2) return alert('Mês inválido.');
  const Y = parseInt(parts[0],10);
  const M = parseInt(parts[1],10);
  if(!Y || !M) return alert('Mês inválido.');

  const from = new Date(Y, M-1, 1);
  const to = new Date(Y, M, 0);
  const includePhotos = (document.getElementById('r_photos')?.value || 'no') === 'yes';

  const fromISO = from.toISOString().slice(0,10);
  const toISO = to.toISOString().slice(0,10);

  const dowPt = ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];

  function inRange(dateStr){
    if(!dateStr) return false;
    const d = new Date(dateStr + 'T00:00:00');
    if(isNaN(d.getTime())) return false;
    return d >= from && d <= to;
  }

  const culturaNome = (cid)=>{
    const c = (data.culturas||[]).find(x=>x.id===cid);
    if(!c) return '—';
    return `${c.familia} — ${c.especie}${c.variedade?(' / '+c.variedade):''}`;
  };

  const dayMap = new Map(); // 'YYYY-MM-DD' -> {campo:[], fito:[], ops:[]}
  const ensureDay = (k)=>{
    if(!dayMap.has(k)) dayMap.set(k, {campo:[], fito:[], ops:[]});
    return dayMap.get(k);
  };

  // Campo (culturas/ops)
  for(const c of (data.culturas||[])){
    const cname = `${c.familia} — ${c.especie}${c.variedade?(' / '+c.variedade):''}`;
    for(const o of (c.ops||[])){
      if(!inRange(o.data)) continue;

      let photosHtml = '';
      if(includePhotos && Array.isArray(o.fotos) && o.fotos.length){
        const imgs = [];
        for(const ref of o.fotos){
          const durl = await _photoRefToDataUrl(ref);
          if(durl) imgs.push(`<img src="${durl}">`);
        }
        if(imgs.length) photosHtml = `<div class="photos">${imgs.join('')}</div>`;
      }

      const bits = [];
      bits.push(`<b>${cname}</b> — ${o.tipo||'—'}`);
      if(hasText(o.qtd)) bits.push(`· ${o.qtd}`);
      if((o.parcelas||[]).length) bits.push(`· ${(o.parcelas||[]).join(', ')}`);
      if((o.meses||[]).length) bits.push(`· ${(o.meses||[]).join(', ')}`);

      let extra = '';
      if(hasText(o.obs)) extra = `<div class="small">${String(o.obs).replace(/\n/g,'<br>')}</div>`;

      ensureDay(o.data).campo.push(`<div>${bits.join(' ')}${extra}${photosHtml}</div>`);
    }
  }

  // Tratamentos
  for(const t of (data.tratamentos||[])){
    if(!inRange(t.data)) continue;

    let photosHtml = '';
    if(includePhotos && Array.isArray(t.fotos) && t.fotos.length){
      const imgs = [];
      for(const ref of t.fotos){
        const durl = await _photoRefToDataUrl(ref);
        if(durl) imgs.push(`<img src="${durl}">`);
      }
      if(imgs.length) photosHtml = `<div class="photos">${imgs.join('')}</div>`;
    }

    const culturasTxt = (t.culturaIds||[]).map(id=>culturaNome(id)).join(', ') || '—';
    const line = `<div><b>${t.produto||t.tipoProd||'Tratamento'}</b> — ${t.tipo||'—'}${hasText(t.dose)?(' · '+t.dose):''}${hasText(t.local)?(' · '+t.local):''}
      <div class="small">Culturas: ${culturasTxt}${hasText(t.modo)?(' · Método: '+t.modo):''}${hasText(t.motivo)?(' · Motivo: '+t.motivo):''}</div>
      ${hasText(t.obs)?('<div class="small">'+String(t.obs).replace(/\n/g,'<br>')+'</div>'):''}
      ${photosHtml}
    </div>`;
    ensureDay(t.data).fito.push(line);
  }

  // Operações & Tarefas
  for(const o of (data.ops_tasks||[])){
    if(!inRange(o.data)) continue;

    const bits = [];
    bits.push(`<b>${o.categoria||'—'}</b> — ${o.tipo||'—'}`);
    if(hasText(o.parcela)) bits.push(`· ${o.parcela}`);
    if(o.culturaId) bits.push(`· ${culturaNome(o.culturaId)}`);
    if(hasText(o.medida)) bits.push(`· ${o.medida}`);
    if(hasText(o.metodo)) bits.push(`· ${o.metodo}`);

    const extra = hasText(o.obs) ? `<div class="small">${String(o.obs).replace(/\n/g,'<br>')}</div>` : '';
    ensureDay(o.data).ops.push(`<div>${bits.join(' ')}${extra}</div>`);
  }

  let html = `<!doctype html><html><head><meta charset="utf-8"><title>Mapa mensal</title>
  <style>
    body{font-family:Arial, sans-serif; padding:18px;}
    h1{margin:0 0 8px; color:#1b5e20;}
    .meta{color:#555; margin-bottom:14px;}
    table{width:100%; border-collapse:collapse;}
    th,td{border:1px solid #bbb; padding:8px; vertical-align:top; font-size:12px;}
    th{background:#f0f2f1; text-align:left;}
    .day{white-space:nowrap; width:140px;}
    .sec{margin-top:6px; font-weight:bold;}
    .small{color:#555; font-size:11px;}
    .photos{display:flex; gap:6px; flex-wrap:wrap; margin-top:6px;}
    .photos img{max-width:140px; max-height:140px; border:1px solid #ccc; border-radius:6px;}
    @media print{ .noprint{display:none;} }
  </style></head><body>
    <h1>🗓️ Mapa mensal</h1>
    <div class="meta"><b>Período:</b> ${fromISO} → ${toISO} &nbsp; | &nbsp; <b>Gerado:</b> ${new Date().toISOString().slice(0,19).replace('T',' ')}</div>
    <div class="small noprint">Dica: no diálogo de impressão escolha <b>Guardar como PDF</b>.</div>

    <table>
      <thead><tr><th class="day">Dia</th><th>Registos do dia</th></tr></thead>
      <tbody>
  `;

  // iterar dias do mês (mesmo sem registos, para "mapa")
  for(let d = new Date(from); d <= to; d.setDate(d.getDate()+1)){
    const key = d.toISOString().slice(0,10);
    const dow = dowPt[d.getDay()];
    const pack = dayMap.get(key);

    let cell = '';
    if(pack){
      if(pack.campo.length) cell += `<div class="sec">🌱 Campo</div>` + pack.campo.join('');
      if(pack.fito.length) cell += `<div class="sec">🧪 Tratamentos</div>` + pack.fito.join('');
      if(pack.ops.length) cell += `<div class="sec">🛠️ Operações & Tarefas</div>` + pack.ops.join('');
    } else {
      cell = `<div class="small">— sem registos —</div>`;
    }

    html += `<tr><td class="day"><b>${key}</b> <span class="small">(${dow})</span></td><td>${cell}</td></tr>`;
  }

  html += `</tbody></table></body></html>`;

  const win = window.open('', '_blank');
  if(!win) return alert('O browser bloqueou a janela do relatório. Ativa pop-ups para esta app e tenta novamente.');
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(()=>{ try{ win.print(); }catch(_e){} }, 450);
}


/* ===================== PDF por impressão (fallback para botões existentes) ===================== */
function _printHtmlNode(title, node){
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>
  <style>body{font-family:Arial, sans-serif; padding:18px;} h2{color:#1b5e20;} div{font-size:12px;}</style>
  </head><body>${node.outerHTML}</body></html>`;
  const win = window.open('', '_blank');
  if(!win) return alert('Ativa pop-ups para exportar PDF.');
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(()=>{ try{ win.print(); }catch(_e){} }, 350);
}

async function exportJSON(){
  // Export portável: se houver refs idbphoto:, converte para dataURL no ficheiro exportado
  const stamp = new Date().toISOString().slice(0,10);
  const filename = "bio_suite_"+stamp+".json";

  const out = deepClone(data);

  async function convertArray(arr){
    if(!Array.isArray(arr)) return;
    for(let i=0;i<arr.length;i++){
      const ref = arr[i];
      if(ref && String(ref).startsWith("idbphoto:")){
        try{
          const key = String(ref).slice("idbphoto:".length);
          const rec = await idbPhotoGet(key);
          const blob = rec?.blob || null;
          if(blob){
            arr[i] = await blobToDataURL(blob);
          }
        }catch(_e){}
      }
    }
  }

  for(const c of (out.culturas||[])){
    for(const op of (c.ops||[])){
      await convertArray(op.fotos||[]);
    }
  }
  for(const t of (out.tratamentos||[])){
    await convertArray(t.fotos||[]);
  }

  const blob = new Blob([JSON.stringify(out,null,2)], {type:"application/json"});
  const a=document.createElement("a");
  a.href=URL.createObjectURL(blob);
  a.download=filename;
  a.click();
  lastSavedAt = new Date();
  dirty = false;
  updateStatus();
  setTimeout(()=>URL.revokeObjectURL(a.href), 1500);
}


function loadFromObject(obj){
  // valida minimamente e completa faltas
  if(!obj || typeof obj!=="object") throw new Error("JSON inválido.");
  const base = obj.base || obj.data || obj.base_especies || null;
  data = {
    app:"bio_suite",
    version: APP_VERSION,
    meta: obj.meta || {created_at: nowISO(), updated_at: nowISO()},
    base: base ? base : deepClone(BASE_INICIAL),
    culturas: Array.isArray(obj.culturas) ? obj.culturas : (obj.campo?.culturas || []),
    tratamentos: Array.isArray(obj.tratamentos) ? obj.tratamentos : (obj.fitofarm?.tratamentos || []),
    calendar: obj.calendar || null,
    ops_tasks: Array.isArray(obj.ops_tasks) ? obj.ops_tasks : (obj.ops?.items || [])
  };
  // normalizações
  if(!data.meta.created_at) data.meta.created_at = nowISO();
  if(!data.meta.updated_at) data.meta.updated_at = nowISO();
  if(!data.base || typeof data.base!=="object") data.base = deepClone(BASE_INICIAL);
  if(!Array.isArray(data.culturas)) data.culturas=[];
  if(!Array.isArray(data.tratamentos)) data.tratamentos=[];
  if(!Array.isArray(data.ops_tasks)) data.ops_tasks=[];
}

function importMenu(){
  const input=document.createElement("input");
  input.type="file";
  input.accept=".json,application/json";
  input.onchange=()=>{
    const file=input.files && input.files[0];
    if(!file) return;
    const fr=new FileReader();
    fr.onload=()=>{
      try{
        const obj=JSON.parse(String(fr.result||""));
        // menu simples: detectar tipo e importar
        if(obj.app==="fitofarm_bio") importFitState(obj);
        else if(obj.app==="caderno_bio" || obj.culturas || obj.base) importCampoOrSuite(obj);
        else if(obj.data && obj.meta) importEspecies(obj);
        else importCampoOrSuite(obj);
        refreshAllUI();
        markDirty();
        alert("Importação concluída (dados mesclados).");
      }catch(e){ console.error(e); alert("JSON inválido."); }
    };
    fr.readAsText(file);
  };
  input.click();
}

function importEspecies(obj){
  // Espera {meta, data:base}
  const b=obj.data || obj.base || obj.base_especies;
  if(b && typeof b==="object") data.base = b;
}
function importCampoOrSuite(obj){
  // pode ser suite completa {base,culturas,tratamentos,ops_tasks} ou caderno {meta,culturas,base}
  const b=obj.base || obj.data || obj.base_especies || null;
  if(b && typeof b==="object") data.base = b;

  const cults = obj.culturas || obj.campo?.culturas || [];
  mergeCulturas(cults);

  const tr = obj.tratamentos || obj.fitofarm?.tratamentos || [];
  mergeTratamentos(tr);

  const ops = obj.ops_tasks || obj.ops?.items || [];
  mergeOpsTasks(ops);

  if(obj.calendar) data.calendar = obj.calendar;
}
function importFitState(obj){
  // obj = {culturas, tratamentos}
  mergeCulturas(obj.culturas||[]);
  mergeTratamentos(obj.tratamentos||[]);
}
function mergeCulturas(cults){
  if(!Array.isArray(cults)) return;
  const map=new Map(data.culturas.map(c=>[c.id,c]));
  for(const c of cults){
    if(!c || !c.id) continue;
    if(map.has(c.id)){
      const cur=map.get(c.id);
      cur.familia = cur.familia || c.familia;
      cur.especie = cur.especie || c.especie;
      cur.variedade = cur.variedade || c.variedade;
      if(Array.isArray(c.ops) && (!Array.isArray(cur.ops) || !cur.ops.length)) cur.ops = c.ops;
    } else {
      data.culturas.push({id:c.id, familia:c.familia, especie:c.especie, variedade:c.variedade||"", ops:Array.isArray(c.ops)?c.ops:[] });
      map.set(c.id, data.culturas[data.culturas.length-1]);
    }
  }
}
function mergeTratamentos(trats){
  if(!Array.isArray(trats)) return;
  const ids=new Set(data.tratamentos.map(t=>t.id));
  for(const t of trats){
    if(!t) continue;
    let id=t.id || gerarID();
    if(ids.has(id)) id=gerarID();
    ids.add(id);
    data.tratamentos.push({...t, id});
  }
}


function mergeOpsTasks(items){
  if(!Array.isArray(items)) return;
  const ids=new Set((data.ops_tasks||[]).map(x=>x.id));
  for(const it of items){
    if(!it) continue;
    let id=it.id || gerarID();
    if(ids.has(id)) id=gerarID();
    ids.add(id);
    (data.ops_tasks||[]).push({...it, id});
  }
}

/* ===================== MODAL IMAGENS ===================== */
const imgModal = document.getElementById("imgModal");
const imgModalImg = document.getElementById("imgModalImg");
function openModal(url){ if(!url) return; imgModal.style.display="flex"; imgModalImg.src=url; }

/* ===================== ESPÉCIES ===================== */
const e_famSel = document.getElementById("e_famSel");
const e_espSel = document.getElementById("e_espSel");
const e_varSel = document.getElementById("e_varSel");
const e_famInput = document.getElementById("e_famInput");
const e_espInput = document.getElementById("e_espInput");
const e_varInput = document.getElementById("e_varInput");
const e_compInput = document.getElementById("e_compInput");
const e_antInput = document.getElementById("e_antInput");

function e_refreshFamilias(preserve=true){
  const prev={f:e_famSel.value,e:e_espSel.value,v:e_varSel.value};
  e_famSel.replaceChildren();
  const fams=Object.keys(data.base||{}).sort();
  if(!fams.length) {
    const opt=document.createElement("option"); opt.value=""; opt.textContent="— (sem dados)"; e_famSel.appendChild(opt);
    e_espSel.replaceChildren(); e_espSel.appendChild(new Option("—",""));
    e_varSel.replaceChildren(); e_varSel.appendChild(new Option("—",""));
    return;
  }
  fams.forEach(f=>e_famSel.appendChild(new Option(f,f)));
  if(preserve && prev.f && fams.includes(prev.f)) e_famSel.value=prev.f;
  e_refreshEspecies(preserve?prev.e:null, preserve?prev.v:null);
}
function e_refreshEspecies(preferEsp=null, preferVar=null){
  e_espSel.replaceChildren();
  const f=e_famSel.value;
  const fam=data.base?.[f];
  if(!fam) {
    e_espSel.appendChild(new Option("—",""));
    e_varSel.replaceChildren(); e_varSel.appendChild(new Option("—",""));
    return;
  }
  const especies=Object.keys(fam).sort();
  if(!especies.length) e_espSel.appendChild(new Option("—",""));
  else especies.forEach(e=>e_espSel.appendChild(new Option(e,e)));
  if(preferEsp && especies.includes(preferEsp)) e_espSel.value=preferEsp;
  e_refreshVariedades(preferVar);
}
function e_refreshVariedades(preferVar=null){
  e_varSel.replaceChildren();
  const f=e_famSel.value, e=e_espSel.value;
  const node=data.base?.[f]?.[e];
  const vars = Array.isArray(node?.variedades) ? node.variedades : [];
  if(!vars.length) {
    e_varSel.appendChild(new Option("—",""));
    return;
  }
  vars.forEach(v=>e_varSel.appendChild(new Option(v,v)));
  if(preferVar && vars.includes(preferVar)) e_varSel.value=preferVar;
}
e_famSel.onchange=()=>e_refreshEspecies();
e_espSel.onchange=()=>e_refreshVariedades();

function e_limpar(){ e_famInput.value=""; e_espInput.value=""; e_varInput.value=""; e_compInput.value=""; e_antInput.value=""; }

function e_editar(){
  const f=e_famSel.value, e=e_espSel.value;
  const node=data.base?.[f]?.[e];
  if(!node) return alert("Selecione uma espécie válida.");
  const v=e_varSel.value;
  e_famInput.value=f||"";
  e_espInput.value=e||"";
  e_varInput.value=(v && v!=="—")?v:"";
  e_compInput.value=(node.companheiras||[]).join(", ");
  e_antInput.value=(node.antagonicas||[]).join(", ");
}

function e_guardar(){
  const f=norm(e_famInput.value);
  const e=norm(e_espInput.value);
  const v=norm(e_varInput.value);
  if(!f||!e) return alert("Família e Espécie obrigatórias.");

  if(!data.base[f]) data.base[f]={};
  if(!data.base[f][e]) data.base[f][e]={variedades:[],companheiras:[],antagonicas:[]};
  if(v && !(data.base[f][e].variedades||[]).some(x=>cmp(x)===cmp(v))) data.base[f][e].variedades.push(v);

  data.base[f][e].companheiras = parseLista(e_compInput.value);
  data.base[f][e].antagonicas  = parseLista(e_antInput.value);

  e_refreshFamilias(false);
  e_famSel.value=f;
  e_refreshEspecies(e, v);
  e_limpar();
  markDirty();
  autosaveNowSoon();
  // refrescar dropdowns do Campo (porque dependem da base)
  c_refreshFamilias();
}

function e_apagarVar(){ 
  const f=e_famSel.value, e=e_espSel.value, v=e_varSel.value;
  if(!f||!e) return alert("Selecione família e espécie.");
  if(!v || v==="—") return alert("Selecione uma variedade.");
  if(!confirm(`Apagar a variedade "${v}" de "${e}"?`)) return;
  const node=data.base?.[f]?.[e];
  node.variedades = (node.variedades||[]).filter(x=>cmp(x)!==cmp(v));
  e_refreshFamilias();
  markDirty();
}
function e_apagarEsp(){
  const f=e_famSel.value, e=e_espSel.value;
  if(!f||!e) return alert("Selecione família e espécie.");
  if(!confirm(`Apagar a espécie "${e}" (família "${f}")?`)) return;
  delete data.base[f][e];
  if(Object.keys(data.base[f]).length===0) delete data.base[f];
  e_refreshFamilias(false);
  markDirty();
  c_refreshFamilias();
}
function e_apagarFam(){
  const f=e_famSel.value;
  if(!f) return alert("Selecione uma família.");
  if(!confirm(`Apagar a família "${f}" inteira?`)) return;
  delete data.base[f];
  e_refreshFamilias(false);
  markDirty();
  c_refreshFamilias();
}

function resetToInitial(){
  if(!confirm("Repor base inicial? Isto substitui a base atual.")) return;
  data.base = deepClone(BASE_INICIAL);
  e_refreshFamilias(false);
  c_refreshFamilias();
  markDirty();
}

/* ===================== CAMPO ===================== */
const c_famSel=document.getElementById("c_famSel");
const c_espSel=document.getElementById("c_espSel");
const c_varSel=document.getElementById("c_varSel");
const c_varManual=document.getElementById("c_varManual");

const c_tipoOp=document.getElementById("c_tipoOp");
const c_parcelasSel=document.getElementById("c_parcelasSel");
const c_mesesSel=document.getElementById("c_mesesSel");
const c_dataOp=document.getElementById("c_dataOp");
const c_qtdOp=document.getElementById("c_qtdOp");
const c_obsSug=document.getElementById("c_obsSug");
const c_obsOp=document.getElementById("c_obsOp");
const c_fotoInput=document.getElementById("c_fotoInput");
const c_fotosEdicao=document.getElementById("c_fotosEdicao");
const c_estadoEdicao=document.getElementById("c_estadoEdicao");
const c_lista=document.getElementById("c_lista");

let c_culturaSel=null;
let c_opSel=null;
let c_editMode=false;
let c_fotosBuffer=[]; // refs atuais da operação em edição (paths ou dataURL)

function c_refreshFamilias(){
  c_famSel.replaceChildren();
  const fams=Object.keys(data.base||{}).sort();
  if(!fams.length) {
    c_famSel.appendChild(new Option("—",""));
    c_espSel.replaceChildren(); c_espSel.appendChild(new Option("—",""));
    c_varSel.replaceChildren(); c_varSel.appendChild(new Option("—",""));
    return;
  }
  fams.forEach(f=>c_famSel.appendChild(new Option(f,f)));
  c_refreshEspecies();
  c_refreshVariedades();
}
function c_refreshEspecies(){
  const f=c_famSel.value;
  c_espSel.replaceChildren();
  const fam=data.base?.[f];
  const especies=fam?Object.keys(fam).sort():[];
  if(!especies.length) c_espSel.appendChild(new Option("—",""));
  else especies.forEach(e=>c_espSel.appendChild(new Option(e,e)));
  c_refreshVariedades();
}
function c_refreshVariedades(){
  const f=c_famSel.value, e=c_espSel.value;
  c_varSel.replaceChildren();
  const node=data.base?.[f]?.[e];
  const vars = Array.isArray(node?.variedades) ? node.variedades : [];
  if(!vars.length) c_varSel.appendChild(new Option("—",""));
  else vars.forEach(v=>c_varSel.appendChild(new Option(v,v)));
}
c_famSel.onchange=()=>c_refreshEspecies();
c_espSel.onchange=()=>c_refreshVariedades();

function c_ajustarCampos(){
  const colheita = c_tipoOp.value==="Colheita";
  document.getElementById("c_boxParcelas").classList.toggle("hidden", colheita);
  document.getElementById("c_boxMeses").classList.toggle("hidden", !colheita);
  if(colheita) [...c_parcelasSel.options].forEach(o=>o.selected=false);
  else [...c_mesesSel.options].forEach(o=>o.selected=false);
}

function c_renderFotosEdicao(){
  c_fotosEdicao.replaceChildren();
  if(!c_fotosBuffer.length){
    const d=document.createElement("div");
    d.className="small";
    d.textContent="Sem fotos nesta operação.";
    c_fotosEdicao.appendChild(d);
    return;
  }
  c_fotosBuffer.forEach((ref, idx)=>{
    const wrap=document.createElement("span"); wrap.className="imgwrap";
    const img=document.createElement("img"); img.className="thumb";
    img.alt="foto";
    img.onclick=async()=>{ const url=await loadPhotoUrl(ref); if(url) openModal(url); };
    (async()=>{ const url=await loadPhotoUrl(ref); if(url) img.src=url; else img.title="Foto não encontrada"; })();
    const del=document.createElement("span"); del.className="delimg"; del.textContent="×";
    del.onclick=async(e)=>{
      e.stopPropagation();
      if(!confirm("Remover esta foto (não guarda até gravar)?")) return;
      await removePhotoFile(ref);
      c_fotosBuffer.splice(idx,1);
      c_renderFotosEdicao();
      markDirty();
    };
    wrap.appendChild(img); wrap.appendChild(del);
    c_fotosEdicao.appendChild(wrap);
  });
}

async function c_criarCultura(){
  const familia=c_famSel.value, especie=c_espSel.value;
  let variedade=(c_varSel.value||"").trim();
  if(!familia || !especie || familia==="—" || especie==="—") return alert("Escolha Família e Espécie.");
  if(variedade==="—") variedade="";
  const manual=norm(c_varManual.value);
  if(manual) variedade=manual;

  const nova={id:gerarID(), familia, especie, variedade, ops:[]};
  data.culturas.unshift(nova);
  c_culturaSel=nova;
  c_opSel=null; c_editMode=false;
  c_fotosBuffer=[]; c_renderFotosEdicao();
  c_estadoEdicao.textContent="";
  c_varManual.value="";
  markDirty();
  refreshCulturasSelects();
  c_atualizar();
}

function c_apagarCultura(){
  if(!c_culturaSel) return alert("Selecione uma cultura na lista abaixo.");
  if(!confirm("Apagar a cultura selecionada e todas as operações?")) return;
  (c_culturaSel.ops||[]).forEach(op=>{
    (op.fotos||[]).forEach(ref=>removePhotoFile(ref));
  });
  const id=c_culturaSel.id;
  data.tratamentos = data.tratamentos.filter(t=>!(t.culturaIds||[]).includes(id));
  data.culturas = data.culturas.filter(c=>c!==c_culturaSel);
  c_culturaSel=null; c_opSel=null;
  c_editMode=false; c_fotosBuffer=[]; c_renderFotosEdicao();
  c_estadoEdicao.textContent="";
  markDirty();
  refreshCulturasSelects();
  c_atualizar();
  f_atualizar();
}

function c_apagarTodasCulturas(){
  if(!data.culturas.length) return alert("Não há culturas.");
  if(!confirm("Apagar TODAS as culturas, operações e tratamentos associados?")) return;
  for(const c of data.culturas) {
    (c.ops||[]).forEach(op=> (op.fotos||[]).forEach(ref=>removePhotoFile(ref)));
  }
  for(const t of data.tratamentos) {
    (t.fotos||[]).forEach(ref=>removePhotoFile(ref));
  }
  data.culturas=[];
  data.tratamentos=[];
  c_culturaSel=null; c_opSel=null; c_editMode=false;
  c_fotosBuffer=[]; c_renderFotosEdicao();
  c_estadoEdicao.textContent="";
  markDirty();
  refreshCulturasSelects();
  c_atualizar();
  f_atualizar();
}

function c_limparFormulario(){
  c_tipoOp.value="Sementeira"; c_ajustarCampos();
  c_dataOp.value=""; c_qtdOp.value=""; c_obsSug.value=""; c_obsOp.value="";
  c_fotoInput.value="";
  c_opSel=null; c_editMode=false;
  c_fotosBuffer=[]; c_renderFotosEdicao();
  c_estadoEdicao.textContent="";
}

function c_editarOpSel(){
  if(!c_culturaSel) return alert("Selecione uma cultura.");
  if(!c_opSel) return alert("Clique numa operação na lista.");
  const op = (c_culturaSel.ops||[]).find(x=>x.id===c_opSel);
  if(!op) return alert("Operação não encontrada.");
  c_editMode=true;
  c_estadoEdicao.textContent = `✏️ A editar: ${op.tipo} — ${op.data}`;
  c_tipoOp.value=op.tipo||"Sementeira";
  c_ajustarCampos();
  [...c_parcelasSel.options].forEach(o=>o.selected=(op.parcelas||[]).includes(o.value));
  [...c_mesesSel.options].forEach(o=>o.selected=(op.meses||[]).includes(o.value));
  c_dataOp.value=op.data||"";
  c_qtdOp.value=(op.qtd ?? "");
  c_obsSug.value="";
  c_obsOp.value=op.obs||"";
  c_fotoInput.value="";
  c_fotosBuffer=[...(op.fotos||[])];
  c_renderFotosEdicao();
}

async function c_guardarOperacao(){
  if(!c_culturaSel) return alert("Selecione uma cultura.");
  if(!c_dataOp.value) return alert("Indique a data.");

  const tipo=c_tipoOp.value;
  const parcelas = tipo==="Colheita" ? [] : [...c_parcelasSel.selectedOptions].map(o=>o.value);
  const meses = tipo==="Colheita" ? [...c_mesesSel.selectedOptions].map(o=>o.value) : [];
  const qtd = String(c_qtdOp.value ?? "").trim();
  const obs = (c_obsSug.value+" "+c_obsOp.value).trim();

  const files=[...c_fotoInput.files||[]];
  if(files.length>2) return alert("Máximo 2 fotos.");
  let fotosFinal=[];
  let id = c_opSel || gerarID();

  if(c_editMode){
    if(files.length===0) fotosFinal=[...c_fotosBuffer];
    else {
      for(const ref of c_fotosBuffer) await removePhotoFile(ref);
      fotosFinal=[];
      for(let i=0;i<files.length;i++) fotosFinal.push(await storePhoto("campo", id, i, files[i]));
    }
  } else {
    for(let i=0;i<files.length;i++) fotosFinal.push(await storePhoto("campo", id, i, files[i]));
  }

  const novo={id, tipo, parcelas, meses, data:c_dataOp.value, qtd, obs, fotos:fotosFinal};

  if(c_editMode){
    const alvo = (c_culturaSel.ops||[]).find(x=>x.id===id);
    if(alvo) Object.assign(alvo, novo);
  } else {
    c_culturaSel.ops = c_culturaSel.ops || [];
    c_culturaSel.ops.unshift(novo);
  }

  c_limparFormulario();
  markDirty();
  autosaveNowSoon();
  c_atualizar();
}

function c_apagarOpSel(){
  if(!c_culturaSel) return alert("Selecione uma cultura.");
  if(!c_opSel) return alert("Selecione uma operação (clique).");
  if(!confirm("Apagar a operação selecionada?")) return;
  const op = (c_culturaSel.ops||[]).find(x=>x.id===c_opSel);
  if(op) (op.fotos||[]).forEach(ref=>removePhotoFile(ref));
  c_culturaSel.ops = (c_culturaSel.ops||[]).filter(o=>o.id!==c_opSel);
  c_opSel=null;
  c_editMode=false;
  c_fotosBuffer=[]; c_renderFotosEdicao();
  c_estadoEdicao.textContent="";
  markDirty();
  c_atualizar();
}

function appendMultiline(el, text){
  el.replaceChildren();
  const lines=String(text||"").split(/\n/);
  lines.forEach((line,i)=>{
    el.appendChild(document.createTextNode(line));
    if(i<lines.length-1) el.appendChild(document.createElement("br"));
  });
}

function c_atualizar(){
  c_lista.replaceChildren();
  data.culturas.forEach((c,ci)=>{
    const d=document.createElement("div");
    d.className="list"+(c===c_culturaSel?" active":"");

    const cab=document.createElement("div");
    cab.className="cabecalho";
    const titulo=document.createElement("span");
    titulo.textContent = `${ci+1}. ${c.familia} — ${c.especie}${c.variedade?(" / "+c.variedade):""}`;
    const count=document.createElement("span");
    count.className="small";
    count.textContent = `${(c.ops||[]).length} operação(ões)`;
    cab.appendChild(titulo); cab.appendChild(count);
    cab.onclick=()=>{
      c_culturaSel=c;
      c_opSel=null;
      c_editMode=false;
      c_fotosBuffer=[];
      c_renderFotosEdicao();
      c_estadoEdicao.textContent="";
      c_atualizar();
    };
    d.appendChild(cab);

    (c.ops||[]).forEach((o,oi)=>{
      const op=document.createElement("div");
      op.className="item"+(o.id===c_opSel?" selected":"");

      const head=document.createElement("div");
      head.className="row";
      head.style.alignItems="center";
      const left=document.createElement("div");
      left.style.flex="3";
      const b=document.createElement("b");
      b.textContent = `${ci+1}.${oi+1} ${o.tipo}`;
      left.appendChild(b);
      left.appendChild(document.createTextNode(` — ${o.data||""}`));
      if(hasText(o.qtd)) left.appendChild(document.createTextNode(` — ${o.qtd}`));
      head.appendChild(left);

      const right=document.createElement("div");
      right.style.flex="2";
      right.style.display="flex";
      right.style.justifyContent="flex-end";
      right.style.gap="6px";
      const btnE=document.createElement("button");
      btnE.className="purp";
      btnE.textContent="Editar";
      btnE.onclick=(e)=>{e.stopPropagation(); c_opSel=o.id; c_editarOpSel();};
      const btnD=document.createElement("button");
      btnD.className="warn";
      btnD.textContent="Apagar";
      btnD.onclick=(e)=>{e.stopPropagation(); c_opSel=o.id; c_apagarOpSel();};
      right.appendChild(btnE); right.appendChild(btnD);
      head.appendChild(right);
      op.appendChild(head);

      const meta=document.createElement("div");
      meta.className="small";
      const p=(o.parcelas||[]).length?("Parcelas: "+o.parcelas.join(", ")):"";
      const m=(o.meses||[]).length?("Meses: "+o.meses.join(", ")):"";
      meta.textContent=[p,m].filter(Boolean).join(" • ");
      if(meta.textContent) op.appendChild(meta);

      if(hasText(o.obs)){
        const obs=document.createElement("div");
        appendMultiline(obs, o.obs);
        op.appendChild(obs);
      }

      if((o.fotos||[]).length){
        const fotosDiv=document.createElement("div");
        (o.fotos||[]).forEach((ref,idx)=>{
          const wrap=document.createElement("span"); wrap.className="imgwrap";
          const img=document.createElement("img"); img.className="thumb";
          (async()=>{ const url=await loadPhotoUrl(ref); if(url) img.src=url; else img.title="Foto não encontrada"; })();
          img.onclick=async(e)=>{e.stopPropagation(); const url=await loadPhotoUrl(ref); if(url) openModal(url);};
          const del=document.createElement("span"); del.className="delimg"; del.textContent="×";
          del.onclick=async(e)=>{
            e.stopPropagation();
            if(!confirm("Remover esta foto da operação?")) return;
            await removePhotoFile(ref);
            o.fotos.splice(idx,1);
            markDirty();
            c_atualizar();
          };
          wrap.appendChild(img); wrap.appendChild(del);
          fotosDiv.appendChild(wrap);
        });
        op.appendChild(fotosDiv);
      }

      op.onclick=()=>{ c_opSel=o.id; c_atualizar(); };
      d.appendChild(op);
    });

    c_lista.appendChild(d);
  });
}

function c_buildPdfNode(){
  const wrap=document.createElement("div");
  wrap.style.fontFamily="Arial, sans-serif";
  const h2=document.createElement("h2");
  h2.style.textAlign="center";
  h2.style.color="#1b5e20";
  h2.textContent="Caderno de Campo BIO";
  wrap.appendChild(h2);

  data.culturas.forEach((c,ci)=>{
    const cTitle = `${ci+1}. ${c.familia} — ${c.especie}${c.variedade?(" / "+c.variedade):""}`;
    const block=document.createElement("div");
    block.style.border="1px solid #ddd";
    block.style.borderRadius="8px";
    block.style.padding="10px";
    block.style.margin="10px 0";
    const t=document.createElement("div");
    t.style.fontWeight="bold";
    t.style.marginBottom="6px";
    t.textContent=cTitle;
    block.appendChild(t);

    (c.ops||[]).forEach((o,oi)=>{
      const line=document.createElement("div");
      line.style.borderTop="1px solid #eee";
      line.style.padding="8px";

      const b=document.createElement("b");
      b.textContent=`${ci+1}.${oi+1} ${o.tipo}`;
      line.appendChild(b);
      line.appendChild(document.createElement("br"));
      line.appendChild(document.createTextNode("Data: "+(o.data||"—")+" | Quantidade: "+(hasText(o.qtd)?o.qtd:"—")));
      line.appendChild(document.createElement("br"));
      line.appendChild(document.createTextNode("Parcelas: "+((o.parcelas||[]).length?o.parcelas.join(", "):"—")));
      line.appendChild(document.createElement("br"));
      line.appendChild(document.createTextNode("Meses: "+((o.meses||[]).length?o.meses.join(", "):"—")));
      line.appendChild(document.createElement("br"));
      const obs = hasText(o.obs)?o.obs:"—";
      line.appendChild(document.createTextNode("Obs: "+obs));
      block.appendChild(line);
    });

    wrap.appendChild(block);
  });
  return wrap;
}

function c_exportarPDF(){
  const node=c_buildPdfNode();
  _printHtmlNode("caderno_campo", node);
}

/* ===================== FITO ===================== */
const f_culturaSel=document.getElementById("f_culturaSel");
const f_tipoInt=document.getElementById("f_tipoInt");
const f_tipoProd=document.getElementById("f_tipoProd");
const f_produto=document.getElementById("f_produto");
const f_local=document.getElementById("f_local");
const f_dataOp=document.getElementById("f_dataOp");
const f_dose=document.getElementById("f_dose");
const f_modo=document.getElementById("f_modo");
const f_motivo=document.getElementById("f_motivo");
const f_obs=document.getElementById("f_obs");
const f_fotoInput=document.getElementById("f_fotoInput");
const f_fotosEdicao=document.getElementById("f_fotosEdicao");
const f_estadoEdicao=document.getElementById("f_estadoEdicao");
const f_lista=document.getElementById("f_lista");

let f_editId=null;
let f_fotosBuffer=[]; // refs atuais em edição (paths ou dataURL)
let f_checks=new Set();

function refreshCulturasSelects(){
  // Fitofarmacêuticos
  f_culturaSel.replaceChildren();
  data.culturas.forEach((c,i)=>{
    const nome = `${i+1}. ${c.familia} — ${c.especie}${c.variedade?(" / "+c.variedade):""}`;
    const opt=new Option(nome, c.id);
    f_culturaSel.appendChild(opt);
  });

  // Operações & Tarefas (opcional)
  o_culturaSel.replaceChildren();
  o_culturaSel.appendChild(new Option("—", ""));
  data.culturas.forEach((c,i)=>{
    const nome = `${i+1}. ${c.familia} — ${c.especie}${c.variedade?(" / "+c.variedade):""}`;
    const opt=new Option(nome, c.id);
    o_culturaSel.appendChild(opt);
  });
}

function f_limparSelecao(){ [...f_culturaSel.options].forEach(o=>o.selected=false); }
function f_resetar(){ if(!confirm("Apagar todos os tratamentos?")) return; data.tratamentos.forEach(t=> (t.fotos||[]).forEach(ref=>removePhotoFile(ref))); data.tratamentos=[]; f_checks.clear(); f_editId=null; f_fotosBuffer=[]; f_renderFotos(); f_estadoEdicao.textContent=""; markDirty(); f_atualizar(); }

function f_renderFotos(){
  f_fotosEdicao.replaceChildren();
  if(!f_fotosBuffer.length){
    const d=document.createElement("div");
    d.className="small";
    d.textContent="Sem fotos neste tratamento.";
    f_fotosEdicao.appendChild(d);
    return;
  }
  f_fotosBuffer.forEach((ref, idx)=>{
    const wrap=document.createElement("span"); wrap.className="imgwrap";
    const img=document.createElement("img"); img.className="thumb";
    (async()=>{ const url=await loadPhotoUrl(ref); if(url) img.src=url; else img.title="Foto não encontrada"; })();
    img.onclick=async()=>{ const url=await loadPhotoUrl(ref); if(url) openModal(url); };
    const del=document.createElement("span"); del.className="delimg"; del.textContent="×";
    del.onclick=async(e)=>{
      e.stopPropagation();
      if(!confirm("Remover esta foto (não guarda até gravar)?")) return;
      await removePhotoFile(ref);
      f_fotosBuffer.splice(idx,1);
      f_renderFotos();
  cal_render();
  o_syncSubtipos();
  o_render();
      markDirty();
    };
    wrap.appendChild(img); wrap.appendChild(del);
    f_fotosEdicao.appendChild(wrap);
  });
}

function f_limparForm(){
  f_tipoInt.value="Prevenção";
  f_tipoProd.value="Calda bordalesa";
  f_produto.value="";
  f_local.value="";
  f_dataOp.value="";
  f_dose.value="";
  f_modo.value="Pulverização";
  f_motivo.value="Míldio";
  f_obs.value="";
  f_fotoInput.value="";
  f_editId=null;
  f_fotosBuffer=[];
  f_renderFotos();
  cal_render();
  o_syncSubtipos();
  o_render();
  f_estadoEdicao.textContent="";
}

function f_getSelectedCulturaIds(){
  return [...f_culturaSel.selectedOptions].map(o=>String(o.value));
}

async function f_guardar(){
  const culturaIds = f_getSelectedCulturaIds();
  if(!culturaIds.length) return alert("Selecione pelo menos 1 cultura.");
  if(!f_dataOp.value) return alert("Indique a data.");
  const files=[...f_fotoInput.files||[]];
  if(files.length>2) return alert("Máximo 2 fotos.");

  let fotosFinal=[];
  const recordId = f_editId || gerarID();

  if(f_editId){
    if(files.length===0) fotosFinal=[...f_fotosBuffer];
    else {
      for(const ref of f_fotosBuffer) await removePhotoFile(ref);
      for(let i=0;i<files.length;i++) fotosFinal.push(await storePhoto("fito", recordId, i, files[i]));
    }
  } else {
    for(let i=0;i<files.length;i++) fotosFinal.push(await storePhoto("fito", recordId, i, files[i]));
  }

  const t={
    id: recordId,
    culturaIds,
    tipo: f_tipoInt.value,
    tipoProd: f_tipoProd.value,
    produto: norm(f_produto.value),
    local: norm(f_local.value),
    data: f_dataOp.value,
    dose: norm(f_dose.value),
    modo: f_modo.value,
    motivo: f_motivo.value,
    obs: String(f_obs.value||"").trim(),
    fotos: fotosFinal
  };

  if(f_editId){
    const alvo = data.tratamentos.find(x=>x.id===recordId);
    if(alvo) Object.assign(alvo, t);
  } else {
    data.tratamentos.unshift(t);
  }

  f_limparForm();
  markDirty();
  autosaveNowSoon();
  f_atualizar();
}

function f_findNomeCultura(id){
  const c = data.culturas.find(x=>x.id===id);
  if(!c) return "(cultura removida)";
  return `${c.familia} — ${c.especie}${c.variedade?(" / "+c.variedade):""}`;
}

function f_editarSel(){
  if(!f_editId) return alert("Selecione um tratamento (clique na lista).");
  const t=data.tratamentos.find(x=>x.id===f_editId);
  if(!t) return alert("Tratamento não encontrado.");
  [...f_culturaSel.options].forEach(o=>o.selected=(t.culturaIds||[]).includes(String(o.value)));
  f_tipoInt.value=t.tipo||"Prevenção";
  f_tipoProd.value=t.tipoProd||"Calda bordalesa";
  f_produto.value=t.produto||"";
    f_local.value = t.local || ((t.parcelas||[]).join(", "));
f_dataOp.value=t.data||"";
  f_dose.value=t.dose||"";
  f_modo.value=t.modo||"Pulverização";
  f_motivo.value=t.motivo||"Míldio";
  f_obs.value=t.obs||"";
  f_fotoInput.value="";
  f_fotosBuffer=[...(t.fotos||[])];
  f_renderFotos();
  cal_render();
  o_syncSubtipos();
  o_render();
  f_estadoEdicao.textContent=`✏️ A editar tratamento de ${t.data}`;
}

function f_apagarSel(){
  if(!f_editId) return alert("Selecione um tratamento.");
  if(!confirm("Apagar o tratamento selecionado?")) return;
  const t=data.tratamentos.find(x=>x.id===f_editId);
  if(t) (t.fotos||[]).forEach(ref=>removePhotoFile(ref));
  data.tratamentos = data.tratamentos.filter(x=>x.id!==f_editId);
  f_checks.delete(f_editId);
  f_editId=null;
  f_fotosBuffer=[]; f_renderFotos(); f_estadoEdicao.textContent="";
  markDirty();
  f_atualizar();
}

function f_apagarMarcados(){
  if(!f_checks.size) return alert("Nenhum marcado.");
  if(!confirm("Apagar todos os tratamentos marcados?")) return;
  const delIds=new Set(f_checks);
  data.tratamentos.forEach(t=>{ if(delIds.has(t.id)) (t.fotos||[]).forEach(ref=>removePhotoFile(ref)); });
  data.tratamentos = data.tratamentos.filter(t=>!delIds.has(t.id));
  f_checks.clear();
  f_editId=null;
  f_fotosBuffer=[]; f_renderFotos(); f_estadoEdicao.textContent="";
  markDirty();
  f_atualizar();
}

function f_atualizar(){
  f_lista.replaceChildren();
  const list=[...data.tratamentos].sort((a,b)=>String(b.data||"").localeCompare(String(a.data||"")));
  list.forEach((t, idx)=>{
    const card=document.createElement("div");
    card.className="item"+(t.id===f_editId?" selected":"");
    const top=document.createElement("div");
    top.className="row";
    top.style.alignItems="center";

    const left=document.createElement("div");
    left.style.flex="3";
    const chk=document.createElement("input");
    chk.type="checkbox";
    chk.className="chk";
    chk.checked=f_checks.has(t.id);
    chk.onchange=(e)=>{ if(e.target.checked) f_checks.add(t.id); else f_checks.delete(t.id); };
    left.appendChild(chk);

    const b=document.createElement("b");
    b.textContent = `${idx+1}. ${t.tipo||"Tratamento"}`;
    left.appendChild(b);
    left.appendChild(document.createTextNode(` — ${t.data||""}`));
    if(hasText(t.produto)) left.appendChild(document.createTextNode(` — ${t.produto}`));
    top.appendChild(left);

    const right=document.createElement("div");
    right.style.flex="2";
    right.style.display="flex";
    right.style.justifyContent="flex-end";
    right.style.gap="6px";
    const btnE=document.createElement("button");
    btnE.className="purp";
    btnE.textContent="Editar";
    btnE.onclick=(e)=>{ e.stopPropagation(); f_editId=t.id; f_editarSel(); };
    const btnD=document.createElement("button");
    btnD.className="warn";
    btnD.textContent="Apagar";
    btnD.onclick=(e)=>{ e.stopPropagation(); f_editId=t.id; f_apagarSel(); };
    right.appendChild(btnE); right.appendChild(btnD);
    top.appendChild(right);

    card.appendChild(top);

    const cult=document.createElement("div");
    cult.className="small";
    const nomes=(t.culturaIds||[]).map(id=>f_findNomeCultura(id)).join("; ");
    cult.textContent = "Culturas: " + (nomes||"—");
    card.appendChild(cult);

    const meta=document.createElement("div");
    meta.className="small";
        const local = hasText(t.local) ? ("Local: "+t.local) : ((t.parcelas||[]).length?("Local: "+t.parcelas.join(", ")):"");
const dose=hasText(t.dose)?("Dose: "+t.dose):"";
    const motivo=hasText(t.motivo)?("Motivo: "+t.motivo):"";
    meta.textContent=[local,dose,motivo].filter(Boolean).join(" • ");
    if(meta.textContent) card.appendChild(meta);

    if(hasText(t.obs)){
      const obs=document.createElement("div");
      appendMultiline(obs, t.obs);
      card.appendChild(obs);
    }

    if((t.fotos||[]).length){
      const fotosDiv=document.createElement("div");
      (t.fotos||[]).forEach((ref, i)=>{
        const wrap=document.createElement("span"); wrap.className="imgwrap";
        const img=document.createElement("img"); img.className="thumb";
        (async()=>{ const url=await loadPhotoUrl(ref); if(url) img.src=url; else img.title="Foto não encontrada"; })();
        img.onclick=async(e)=>{e.stopPropagation(); const url=await loadPhotoUrl(ref); if(url) openModal(url); };
        const del=document.createElement("span"); del.className="delimg"; del.textContent="×";
        del.onclick=async(e)=>{
          e.stopPropagation();
          if(!confirm("Remover esta foto do tratamento?")) return;
          await removePhotoFile(ref);
          t.fotos.splice(i,1);
          markDirty();
          f_atualizar();
        };
        wrap.appendChild(img); wrap.appendChild(del);
        fotosDiv.appendChild(wrap);
      });
      card.appendChild(fotosDiv);
    }

    card.onclick=()=>{ f_editId=t.id; f_atualizar(); };
    f_lista.appendChild(card);
  });
}

function f_buildPdfNode(){
  const wrap=document.createElement("div");
  wrap.style.fontFamily="Arial, sans-serif";
  const h2=document.createElement("h2");
  h2.style.textAlign="center";
  h2.style.color="#1b5e20";
  h2.textContent="Fitofarmacêuticos & Combate Natural — BIO";
  wrap.appendChild(h2);

  const list=[...data.tratamentos].sort((a,b)=>String(b.data||"").localeCompare(String(a.data||"")));
  list.forEach((t, idx)=>{
    const block=document.createElement("div");
    block.style.border="1px solid #ddd";
    block.style.borderRadius="8px";
    block.style.padding="10px";
    block.style.margin="10px 0";

    const title=document.createElement("div");
    title.style.fontWeight="bold";
    title.textContent = `${idx+1}. ${t.tipo||"Tratamento"} — ${t.data||""}`;
    block.appendChild(title);

    const cult=document.createElement("div");
    cult.textContent="Culturas: " + ((t.culturaIds||[]).map(id=>f_findNomeCultura(id)).join("; ")||"—");
    block.appendChild(cult);

    const prod=document.createElement("div");
    prod.textContent="Produto: " + (t.produto||"—") + " | Tipo: " + (t.tipoProd||"—");
    block.appendChild(prod);

    const meta=document.createElement("div");
    const local = hasText(t.local) ? t.local : ((t.parcelas||[]).length?t.parcelas.join(", "):"—");
    meta.textContent="Local: " + local + " | Dose: " + (hasText(t.dose)?t.dose:"—");
    block.appendChild(meta);

    const obs=document.createElement("div");
    obs.textContent="Obs: " + (hasText(t.obs)?t.obs:"—");
    block.appendChild(obs);

    wrap.appendChild(block);
  });
  return wrap;
}

function f_exportarPDF(){
  const node=f_buildPdfNode();
  _printHtmlNode("fitofarm", node);
}



// Operações & Tarefas
const o_categoriaSel=document.getElementById("o_categoria");
const o_tipoSel=document.getElementById("o_tipo");
const o_data=document.getElementById("o_data");
const o_parcela=document.getElementById("o_parcela");
const o_culturaSel=document.getElementById("o_cultura");
const o_medida=document.getElementById("o_medida");
const o_metodo=document.getElementById("o_metodo");
const o_obs=document.getElementById("o_obs");
const o_estado=document.getElementById("o_estado");
const o_lista=document.getElementById("o_lista");
let o_editId=null;
let o_checks=new Set();


/* ===================== OPERAÇÕES & TAREFAS ===================== */
const OPS_TIPOS = {
  operacao: [
    "Retancha","Poda","Monda","Mobilização","Sacha","Trituração de resíduos",
    "Cobertura vegetal","Valas de escoamento","Rega","Fertilização","Tutoramento","Desbaste","Outro"
  ],
  solo: [
    "Não mobilização","Mobilização mínima","Trituração de resíduos da poda/vegetação espontânea",
    "Cobertura vegetal","Mulching","Valas de escoamento","Curvas de nível","Terraços","Outro"
  ],
  protecao: [
    "Monda térmica","Mulching","Combate de infestantes pelo fogo","Sachas","Largada de auxiliares",
    "Armadilhas","Barreiras físicas","Outro"
  ]
};

function o_syncSubtipos(){
  const cat = o_categoriaSel.value || "operacao";
  const arr = OPS_TIPOS[cat] || OPS_TIPOS.operacao;
  o_tipoSel.replaceChildren();
  arr.forEach(t=> o_tipoSel.appendChild(new Option(t,t)));
}

function o_limpar(){
  o_editId=null;
  o_categoriaSel.value="operacao";
  o_syncSubtipos();
  o_data.value="";
  o_parcela.value="";
  o_culturaSel.value="";
  o_medida.value="";
  o_metodo.value="";
  o_obs.value="";
  o_estado.textContent="";
}

function o_guardar(){
  if(!o_data.value) return alert("Indique a data.");
  const item = {
    id: o_editId || gerarID(),
    categoria: o_categoriaSel.value,
    tipo: o_tipoSel.value,
    data: o_data.value,
    parcela: o_parcela.value || "",
    culturaId: o_culturaSel.value || "",
    medida: (o_medida.value||"").trim(),
    metodo: (o_metodo.value||"").trim(),
    obs: (o_obs.value||"").trim()
  };

  if(o_editId){
    const idx = data.ops_tasks.findIndex(x=>x.id===o_editId);
    if(idx>=0) data.ops_tasks[idx]=item;
  } else {
    data.ops_tasks.unshift(item);
  }
  o_editId=null;
  o_estado.textContent="";
  markDirty();
  autosaveNowSoon();
  o_render();
  o_limpar();
}

function o_apagarSelecionados(){
  if(!o_checks.size) return alert("Nenhum registo marcado.");
  if(!confirm("Apagar os registos marcados?")) return;
  data.ops_tasks = data.ops_tasks.filter(x=>!o_checks.has(x.id));
  o_checks.clear();
  markDirty();
  o_render();
}

function o_findCulturaName(id){
  if(!id) return "";
  const idx = data.culturas.findIndex(c=>c.id===id);
  if(idx<0) return "";
  const c=data.culturas[idx];
  return `${idx+1}. ${c.familia} — ${c.especie}${c.variedade?(" / "+c.variedade):""}`;
}

function o_render(){
  if(!o_lista) return;

  // garantir tipos no dropdown
  if(!o_tipoSel.options.length) o_syncSubtipos();

  o_lista.replaceChildren();
  const items = Array.isArray(data.ops_tasks) ? [...data.ops_tasks] : [];
  items.sort((a,b)=> String(b.data||"").localeCompare(String(a.data||"")));

  if(!items.length){
    const d=document.createElement("div");
    d.className="small";
    d.textContent="Sem registos ainda.";
    o_lista.appendChild(d);
    return;
  }

  const wrap=document.createElement("div");
  wrap.className="list";

  items.forEach((it,i)=>{
    const row=document.createElement("div");
    row.className="item";
    const head=document.createElement("div");
    head.className="row";
    head.style.alignItems="center";
    head.style.justifyContent="space-between";

    const left=document.createElement("div");
    left.style.flex="1";
    left.style.minWidth="240px";
    const chk=document.createElement("input");
    chk.type="checkbox";
    chk.className="chk";
    chk.checked=o_checks.has(it.id);
    chk.onchange=(e)=>{
      if(e.target.checked) o_checks.add(it.id);
      else o_checks.delete(it.id);
    };
    left.appendChild(chk);

    const title=document.createElement("span");
    const b=document.createElement("b");
    b.textContent = `${it.data || ""} — ${it.tipo || ""}`;
    title.appendChild(b);
    const tagParts=[];
    if(it.parcela) tagParts.push(it.parcela);
    const cultName=o_findCulturaName(it.culturaId);
    if(cultName) tagParts.push(cultName);
    if(tagParts.length){
      title.appendChild(document.createTextNode(" "));
      const badge=document.createElement("span");
      badge.className="badge";
      badge.textContent=tagParts.join(" • ");
      title.appendChild(badge);
    }
    left.appendChild(title);

    const right=document.createElement("div");
    right.style.display="flex";
    right.style.gap="8px";

    const btnE=document.createElement("button");
    btnE.className="purp";
    btnE.textContent="Editar";
    btnE.onclick=(e)=>{e.stopPropagation(); o_carregarEditar(it.id);};

    const btnD=document.createElement("button");
    btnD.className="warn";
    btnD.textContent="Apagar";
    btnD.onclick=(e)=>{e.stopPropagation(); o_checks=new Set([it.id]); o_apagarSelecionados();};

    right.appendChild(btnE);
    right.appendChild(btnD);

    head.appendChild(left);
    head.appendChild(right);
    row.appendChild(head);

    const meta=document.createElement("div");
    meta.className="small";
    const cats = {operacao:"Operações culturais", solo:"Conservação do solo / erosão", protecao:"Medidas de proteção"};
    meta.textContent = (cats[it.categoria] || it.categoria || "");
    row.appendChild(meta);

    const details=[];
    if(it.medida) details.push("Medida: "+it.medida);
    if(it.metodo) details.push("Método: "+it.metodo);
    if(details.length){
      const d=document.createElement("div");
      d.className="small";
      d.textContent=details.join(" | ");
      row.appendChild(d);
    }

    if(it.obs){
      const d=document.createElement("div");
      appendMultilineText(d, it.obs);
      row.appendChild(d);
    }

    wrap.appendChild(row);
  });

  o_lista.appendChild(wrap);
}

function o_carregarEditar(id){
  const it = data.ops_tasks.find(x=>x.id===id);
  if(!it) return;
  o_editId=id;
  o_categoriaSel.value=it.categoria||"operacao";
  o_syncSubtipos();
  o_tipoSel.value=it.tipo||o_tipoSel.value;
  o_data.value=it.data||"";
  o_parcela.value=it.parcela||"";
  o_culturaSel.value=it.culturaId||"";
  o_medida.value=it.medida||"";
  o_metodo.value=it.metodo||"";
  o_obs.value=it.obs||"";
  o_estado.textContent="✏️ A editar registo (guardar para aplicar alterações).";
  showTab("ops");
}

/* ===================== CALENDÁRIO (.ics) ===================== */
const cal_icsInput = document.getElementById("cal_icsInput");
const cal_status = document.getElementById("cal_status");
const cal_list = document.getElementById("cal_list");

function cal_setStatus(msg){ if(cal_status) cal_status.textContent = msg || ""; }

function icsUnfold(text){
  const raw = String(text||"").replace(/\r\n/g,"\n").replace(/\r/g,"\n").split("\n");
  const out=[];
  for(const line of raw){
    if(!line) { out.push(""); continue; }
    if((line.startsWith(" ") || line.startsWith("\t")) && out.length){
      out[out.length-1] += line.slice(1);
    } else {
      out.push(line);
    }
  }
  return out.join("\n");
}

function parseIcsDate(val){
  const s=String(val||"").trim();
  if(!s) return null;
  if(/^\d{8}$/.test(s)){
    const y=+s.slice(0,4), m=+s.slice(4,6), d=+s.slice(6,8);
    return new Date(y, m-1, d);
  }
  const m = s.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/);
  if(m){
    const y=+m[1], mo=+m[2], d=+m[3], hh=+m[4], mm=+m[5], ss=+m[6];
    if(m[7]) return new Date(Date.UTC(y, mo-1, d, hh, mm, ss));
    return new Date(y, mo-1, d, hh, mm, ss);
  }
  return null;
}

function fmtDate(dt, raw){
  if(!(dt instanceof Date) || isNaN(dt)) return raw || "—";
  const pad=n=>String(n).padStart(2,"0");
  const d = pad(dt.getDate())+"/"+pad(dt.getMonth()+1)+"/"+dt.getFullYear();
  const t = (dt.getHours()||dt.getMinutes()||dt.getSeconds()) ? (" "+pad(dt.getHours())+":"+pad(dt.getMinutes())) : "";
  return d+t;
}

function parseICS(text){
  const unfolded = icsUnfold(text);
  const lines = unfolded.split("\n");
  const events=[];
  let cur=null;

  for(const line of lines){
    const ln = line.trimEnd();
    if(ln==="BEGIN:VEVENT"){ cur={}; continue; }
    if(ln==="END:VEVENT"){
      if(cur){
        const start = parseIcsDate(cur.DTSTART_raw);
        const end = parseIcsDate(cur.DTEND_raw);
        events.push({
          start, end,
          startRaw: cur.DTSTART_raw||"",
          endRaw: cur.DTEND_raw||"",
          summary: cur.SUMMARY||"",
          location: cur.LOCATION||"",
          description: cur.DESCRIPTION||""
        });
      }
      cur=null;
      continue;
    }
    if(!cur) continue;
    const idx = ln.indexOf(":");
    if(idx<0) continue;
    const left = ln.slice(0,idx);
    const value = ln.slice(idx+1);
    const key = left.split(";")[0].toUpperCase();
    if(key==="DTSTART") cur.DTSTART_raw=value;
    else if(key==="DTEND") cur.DTEND_raw=value;
    else if(key==="SUMMARY") cur.SUMMARY=value;
    else if(key==="LOCATION") cur.LOCATION=value;
    else if(key==="DESCRIPTION") cur.DESCRIPTION=value.replace(/\\n/g,"\n");
  }

  events.sort((a,b)=>{
    const ta = a.start ? a.start.getTime() : 0;
    const tb = b.start ? b.start.getTime() : 0;
    return ta - tb;
  });
  return events;
}

async function cal_getText(){
  if(!data.calendar) return null;
  if(data.calendar.inline) return data.calendar.inline;
  if(data.calendar.ref && projectDirHandle){
    try{
      const fh = await getFileHandleFromRef(data.calendar.ref);
      const f = await fh.getFile();
      return await f.text();
    }catch(e){ console.warn(e); return null; }
  }
  return null;
}

async function cal_render(){
  if(!cal_list) return;
  cal_list.replaceChildren();

  if(!data.calendar){
    cal_setStatus("Sem calendário importado.");
    return;
  }
  const txt = await cal_getText();
  if(!txt){
    cal_setStatus("Calendário referenciado mas não foi possível ler o ficheiro.");
    return;
  }

  const events = parseICS(txt);
  cal_setStatus(`${data.calendar.name||"calendário.ics"} • ${events.length} evento(s)`);

  if(!events.length){
    const d=document.createElement("div");
    d.className="small";
    d.textContent="Nenhum evento encontrado.";
    cal_list.appendChild(d);
    return;
  }

  const groups=new Map();
  for(const ev of events){
    const dt = ev.start;
    const key = (dt instanceof Date && !isNaN(dt)) ? (dt.getFullYear()+"-"+String(dt.getMonth()+1).padStart(2,"0")) : "sem_data";
    if(!groups.has(key)) groups.set(key, []);
    groups.get(key).push(ev);
  }

  const keys=[...groups.keys()].sort();
  keys.forEach(k=>{
    const title=document.createElement("div");
    title.style.fontWeight="bold";
    title.style.margin="10px 0 6px";
    if(k==="sem_data") title.textContent="Sem data";
    else {
      const [y,m]=k.split("-");
      const nomes=["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
      title.textContent = `${nomes[Number(m)-1]} ${y}`;
    }
    cal_list.appendChild(title);

    const box=document.createElement("div");
    box.className="list";
    groups.get(k).forEach(ev=>{
      const item=document.createElement("div");
      item.className="item";
      const line1=document.createElement("div");
      const b=document.createElement("b");
      b.textContent = ev.summary || "(sem título)";
      line1.appendChild(b);
      item.appendChild(line1);

      const line2=document.createElement("div");
      line2.className="small";
      line2.textContent = `Início: ${fmtDate(ev.start, ev.startRaw)}${ev.endRaw?(" • Fim: "+fmtDate(ev.end, ev.endRaw)):""}`;
      item.appendChild(line2);

      if(ev.location){
        const l=document.createElement("div");
        l.className="small";
        l.textContent = "Local: "+ev.location;
        item.appendChild(l);
      }
      if(ev.description){
        const d=document.createElement("div");
        d.className="small";
        appendMultiline(d, ev.description);
        item.appendChild(d);
      }
      box.appendChild(item);
    });
    cal_list.appendChild(box);
  });
}

async function cal_import(){
  const file = cal_icsInput && cal_icsInput.files && cal_icsInput.files[0];
  if(!file) return alert("Escolha um ficheiro .ics.");
  const nameRaw = file.name || "calendario.ics";
  const safeName = nameRaw.replace(/[^a-zA-Z0-9._-]+/g,"_");
  const text = await file.text();

  if(projectDirHandle && window.showDirectoryPicker){
    const ok = await ensurePermission(projectDirHandle,"readwrite");
    if(!ok) return alert("Sem permissão para guardar na pasta.");
    const calDir = await ensureDir(projectDirHandle, ["calendar"]);
    const fh = await calDir.getFileHandle(safeName, {create:true});
    const w = await fh.createWritable();
    await w.write(new Blob([text], {type:"text/calendar"}));
    await w.close();
    data.calendar = {name: safeName, ref: `calendar/${safeName}`, inline: null};
  } else {
    data.calendar = {name: safeName, ref: null, inline: text};
  }

  if(cal_icsInput) cal_icsInput.value="";
  markDirty();
  await cal_render();
  alert("Calendário importado.");
}

async function cal_export(){
  if(!data.calendar) return alert("Sem calendário para exportar.");
  const txt = await cal_getText();
  if(!txt) return alert("Não foi possível obter o conteúdo do calendário.");
  const name = data.calendar.name || "calendario.ics";
  const blob = new Blob([txt], {type:"text/calendar"});
  const a=document.createElement("a");
  a.href=URL.createObjectURL(blob);
  a.download=name;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href), 1500);
}

async function cal_clear(){
  if(!data.calendar) return;
  if(!confirm("Remover o calendário da app? (não apaga o ficheiro da pasta)")) return;
  data.calendar=null;
  markDirty();
  await cal_render();
}


/* ===================== INIT / REFRESH ===================== */

async function autoOpenRememberedProject(){
  if(projectDirHandle) return false;
  if(!window.showDirectoryPicker) return false; // sem suporte
  const remembered = await loadRememberedProjectDir();
  if(!remembered) return false;

  // tenta reabrir automaticamente apenas se já tiver permissão (sem pedir pop‑ups no arranque)
  let perm = "granted";
  try{ perm = await remembered.queryPermission({mode:"readwrite"}); }catch(_e){ perm = "granted"; }
  if(perm!=="granted"){
    // precisa de gesto do utilizador para pedir permissão (botão "Reautorizar pasta")
    pendingProjectDirHandle = remembered;
    updateStatus();
    return false;
  }

  projectDirHandle = remembered;
  pendingProjectDirHandle = null;
  revokeAllPhotoUrls();
  await ensureDir(projectDirHandle, ["photos","campo"]);
  await ensureDir(projectDirHandle, ["photos","fito"]);
  await ensureDir(projectDirHandle, ["calendar"]);

  const loaded = await safeLoadProjectFromDir(projectDirHandle);
  if(!loaded){
    // iniciar novo projeto
    data = {
      app:"bio_suite",
      version: APP_VERSION,
      meta:{created_at: nowISO(), updated_at: nowISO()},
      base: deepClone(BASE_INICIAL),
      culturas: [],
      tratamentos: [],
      calendar: null,
      ops_tasks: []
    };
    dirty = true;
    await saveProject(true);
  } else {
    dirty = false;
  }
  return true;
}

function refreshAllUI(){
  e_refreshFamilias(false);
  c_refreshFamilias();
  refreshCulturasSelects();
  c_atualizar();
  f_atualizar();
  c_ajustarCampos();
  c_renderFotosEdicao();
  f_renderFotos();
  cal_render();
  o_syncSubtipos();
  o_render();
}

(async function init(){

  // Aviso de origem: dados/permissões são por endereço (host+porta).
  try{
    const cur = location.origin;
    const prev = localStorage.getItem(ORIGIN_KEY);
    if(!prev) localStorage.setItem(ORIGIN_KEY, cur);
    else if(prev !== cur) originWarning = `⚠️ Endereço diferente (${cur}). Use o mesmo onde instalou (${prev}) para ver os mesmos dados/permissões.`;
  }catch(_e){}
  try{ if(originWarning){ alert(originWarning + "\n\nDica: use sempre o MESMO endereço (mesma porta) para manter permissões e dados."); } }catch(_e){}
  try{ loadUiPrefs(); }catch(_e){}
  try{
    await syncDraftMetaFromIDB();
  }catch(_e){}
  try{
    await autoOpenRememberedProject();
  }catch(err){
    console.warn("Auto‑abrir projeto falhou (ignorado):", err);
  }

  // Se não há pasta/projeto, tenta restaurar automaticamente o rascunho local
  try{
    await autoRestoreLocalDraftIfAny();
  }catch(_e){}

  refreshAllUI();
  updateStatus();
})();// ===================== PWA (Instalar + Offline) =====================
let _deferredInstallPrompt = null;
function initPWA(){
  try{
    if("serviceWorker" in navigator){
      navigator.serviceWorker.register("sw.js").catch(()=>{});
      try{ if(navigator.storage && navigator.storage.persist){ navigator.storage.persist(); } }catch(_e){}
    }
    const btn = document.getElementById("btnInstall");
    window.addEventListener("beforeinstallprompt",(e)=>{
      e.preventDefault();
      _deferredInstallPrompt = e;
      if(btn) btn.style.display="inline-block";
    });
    window.addEventListener("appinstalled",()=>{
      _deferredInstallPrompt = null;
      if(btn) btn.style.display="none";
      setStatus("✅ App instalada");
    });
  }catch(_e){}
}
async function installPWA(){
  const btn = document.getElementById("btnInstall");
  if(!_deferredInstallPrompt){
    alert("Para instalar como app é preciso abrir por HTTPS (ou http://localhost). Se na barra aparecer content:// ou file://, não dá instalar. No Chrome: menu ⋮ → 'Instalar app' (ou 'Adicionar ao ecrã inicial').");
    return;
  }
  _deferredInstallPrompt.prompt();
  try{ await _deferredInstallPrompt.userChoice; }catch(_e){}
  _deferredInstallPrompt = null;
  if(btn) btn.style.display="none";
}
window.addEventListener("load", initPWA);

