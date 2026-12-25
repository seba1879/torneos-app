import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.0/firebase-app.js";
import {
  getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.7.0/firebase-auth.js";
import {
  getFirestore, collection, doc, getDoc, getDocs, setDoc, addDoc,
  updateDoc, deleteDoc, query, orderBy, onSnapshot, serverTimestamp, writeBatch
} from "https://www.gstatic.com/firebasejs/10.7.0/firebase-firestore.js";

// ⚠️ REEMPLAZAR con tus valores del PASO 5
const firebaseConfig = {
  apiKey: "TU_API_KEY",
  authDomain: "TU_PROYECTO.firebaseapp.com",
  projectId: "TU_PROYECTO",
  storageBucket: "TU_PROYECTO.appspot.com",
  messagingSenderId: "TU_SENDER_ID",
  appId: "TU_APP_ID"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

let usuario = null, perfil = null, esAdmin = false, estaAprobado = false;
let notificacionesNoLeidas = 0, unsubscribeNotif = null, vistaActual = "inicio", adminTab = "settings";

function el(id) { return document.getElementById(id); }
function msg(t, tipo = "success") {
  el("message-area").innerHTML = `<div class="${tipo}">${t}</div>`;
  setTimeout(() => { el("message-area").innerHTML = ""; }, 4000);
}
function esc(s) {
  if (s == null) return "";
  return String(s).replace(/[&<>"']/g, m => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[m]));
}
function linkMaps(dir) {
  return dir ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dir)}` : null;
}

onAuthStateChanged(auth, async (user) => {
  usuario = user;
  if (user) {
    const p = await getDoc(doc(db, "users", user.uid));
    perfil = p.exists() ? p.data() : null;
    esAdmin = perfil && perfil.role === "admin";
    estaAprobado = perfil && perfil.approved === true;
    if (estaAprobado) suscribirNotif(user.uid);
  } else {
    perfil = null; esAdmin = false; estaAprobado = false;
    if (unsubscribeNotif) { unsubscribeNotif(); unsubscribeNotif = null; }
    notificacionesNoLeidas = 0;
  }
  render();
});

function suscribirNotif(uid) {
  if (unsubscribeNotif) unsubscribeNotif();
  unsubscribeNotif = onSnapshot(
    query(collection(db, "users", uid, "notifications"), orderBy("createdAt", "desc")),
    snap => { notificacionesNoLeidas = snap.docs.filter(d => !d.data().read).length; renderHeader(); }
  );
}

function renderHeader() {
  const a = el("header-actions");
  if (!usuario) {
    a.innerHTML = `<button class="btn" onclick="irA('login')">Ingresar</button>`;
  } else if (!estaAprobado) {
    a.innerHTML = `<span>Pendiente de aprobación</span> <button class="btn btn-secondary" onclick="salir()">Salir</button>`;
  } else {
    const camp = notificacionesNoLeidas > 0
      ? `<div class="bell" onclick="irA('notificaciones')">🔔<span class="bell-count">${notificacionesNoLeidas}</span></div>`
      : `<div class="bell" onclick="irA('notificaciones')">🔔</div>`;
    a.innerHTML = `${camp}
      ${esAdmin ? `<button class="btn" onclick="irA('admin')">Admin</button>` : ''}
      <button class="btn btn-secondary" onclick="salir()">Salir</button>`;
  }
}

window.irA = (v) => { vistaActual = v; render(); };
window.salir = () => signOut(auth);

function render() {
  renderHeader();
  if (vistaActual === "login") return renderLogin();
  if (vistaActual === "register") return renderRegister();
  if (vistaActual === "notificaciones" && usuario && estaAprobado) return renderNotif();
  if (vistaActual === "admin" && esAdmin) return renderAdmin();
  return renderPublica();
}

async function renderPublica() {
  el("main-area").innerHTML = `<div class="card"><h2>Cargando...</h2></div>`;
  try {
    const [cs, ts, rs] = await Promise.all([
      getDocs(collection(db, "clubs_live")),
      getDocs(collection(db, "tournaments_live")),
      getDoc(doc(db, "settings_live", "points_rules"))
    ]);
    const reglas = rs.exists() ? rs.data() : { win: 3, draw: 1, loss: 0 };
    const clubes = cs.docs.map(d => ({ id: d.id, ...d.data() }));
    const torneos = ts.docs.map(d => ({ id: d.id, ...d.data() }));
    el("main-area").innerHTML = `
      <div class="card">
        <h2>Clubes registrados</h2>
        ${clubes.length ? clubes.map(c => `
          <div style="padding:8px 0;border-bottom:1px solid #eee;">
            <strong>${esc(c.name)}</strong>${c.founded ? ` <small>(${c.founded})</small>` : ""}
            ${c.address ? `<br><a href="${linkMaps(c.address)}" target="_blank">📍 Cómo llegar: ${esc(c.address)}</a>` : ""}
          </div>`).join("") : "<p>Aún no hay clubes cargados.</p>"}
      </div>
      <div class="card">
        <h2>Torneos</h2>
        ${torneos.length ? torneos.map(t => `
          <div style="padding:8px 0;border-bottom:1px solid #eee;">
            <strong>${esc(t.name)}</strong>${t.season ? ` <small>(${esc(t.season)})</small>` : ""}
          </div>`).join("") : "<p>Aún no hay torneos cargados.</p>"}
      </div>
      <div class="card">
        <h2>Sistema de puntuación</h2>
        <p>Victoria: ${reglas.win} pts | Empate: ${reglas.draw} pts | Derrota: ${reglas.loss} pts</p>
      </div>`;
  } catch (e) {
    el("main-area").innerHTML = `<div class="error">Error: ${esc(e.message)}</div>`;
  }
}

function renderLogin() {
  el("main-area").innerHTML = `
    <div class="card" style="max-width:400px;margin:40px auto;">
      <h2>Iniciar sesión</h2>
      <input id="li-e" class="input" type="email" placeholder="Correo">
      <input id="li-p" class="input" type="password" placeholder="Contraseña">
      <button class="btn" onclick="hacerLogin()">Ingresar</button>
      <p><small>¿No tenés cuenta? <a href="#" onclick="irA('register');return false;">Registrate</a></small></p>
      <p><small><a href="#" onclick="irA('inicio');return false;">Volver</a></small></p>
    </div>`;
}
window.hacerLogin = async () => {
  try {
    await signInWithEmailAndPassword(auth, el("li-e").value, el("li-p").value);
    vistaActual = "inicio"; render();
  } catch (e) { msg("Error: " + e.message, "error"); }
};

function renderRegister() {
  el("main-area").innerHTML = `
    <div class="card" style="max-width:400px;margin:40px auto;">
      <h2>Crear cuenta</h2>
      <p><small>Acceso de solo lectura una vez aprobado por el admin.</small></p>
      <label>Correo</label><input id="r-e" class="input" type="email">
      <label>Contraseña</label><input id="r-p" class="input" type="password">
      <label>Tu club</label><select id="r-c" class="input"><option value="">Cargando...</option></select>
      <label>Torneo en el que participás</label><select id="r-t" class="input"><option value="">Cargando...</option></select>
      <button class="btn" onclick="hacerRegistro()">Registrarme</button>
      <p><small><a href="#" onclick="irA('login');return false;">Ya tengo cuenta</a></small></p>
    </div>`;
  (async () => {
    const [c, t] = await Promise.all([getDocs(collection(db, "clubs_live")), getDocs(collection(db, "tournaments_live"))]);
    const sc = el("r-c"), st = el("r-t");
    if (sc) sc.innerHTML = `<option value="">Elegí tu club</option>` + c.docs.map(d => `<option value="${d.id}">${esc(d.data().name)}</option>`).join("");
    if (st) st.innerHTML = `<option value="">Elegí el torneo</option>` + t.docs.map(d => `<option value="${d.id}">${esc(d.data().name)}</option>`).join("");
  })();
}
window.hacerRegistro = async () => {
  const email = el("r-e").value, pass = el("r-p").value;
  if (!email || !pass) return msg("Completá email y contraseña", "error");
  try {
    const cred = await createUserWithEmailAndPassword(auth, email, pass);
    await setDoc(doc(db, "users", cred.user.uid), {
      email, clubId: el("r-c").value || null,
      tournamentIds: el("r-t").value ? [el("r-t").value] : [],
      role: "viewer", approved: false, createdAt: serverTimestamp()
    });
    await signOut(auth);
    msg("Cuenta creada. Esperá la aprobación del admin.");
    vistaActual = "inicio"; render();
  } catch (e) { msg("Error: " + e.message, "error"); }
};

async function renderNotif() {
  const snap = await getDocs(query(collection(db, "users", usuario.uid, "notifications"), orderBy("createdAt", "desc")));
  const noLeidas = snap.docs.filter(d => !d.data().read);
  const leidas = snap.docs.filter(d => d.data().read);
  const renderN = (d, leida) => {
    const n = d.data();
    const f = n.createdAt?.toDate?.()?.toLocaleString("es-AR") || "";
    return `<div class="notification ${leida ? 'read' : ''}">
      <div class="row" style="justify-content:space-between;"><strong>${esc(n.title)}</strong><small>${f}</small></div>
      <p>${esc(n.body || "")}</p>
      ${(n.attachments || []).map(a => `<a href="${esc(a.url)}" target="_blank">📎 ${esc(a.name)}</a>`).join("<br>")}
      <div class="row" style="margin-top:8px;">
        ${!leida ? `<button class="btn btn-small" onclick="marcarLeida('${d.id}')">Marcar leída</button>` : ""}
        <button class="btn btn-small btn-danger" onclick="borrarNotif('${d.id}')">Borrar</button>
      </div></div>`;
  };
  el("main-area").innerHTML = `<div class="card">
    <h2>Notificaciones</h2>
    <h3>No leídas (${noLeidas.length})</h3>
    ${noLeidas.length ? noLeidas.map(d => renderN(d, false)).join("") : "<p><small>Sin notificaciones nuevas.</small></p>"}
    <h3 style="margin-top:24px;">Leídas (${leidas.length})</h3>
    ${leidas.length ? leidas.map(d => renderN(d, true)).join("") : "<p><small>Sin notificaciones leídas.</small></p>"}
    <button class="btn btn-secondary" onclick="irA('inicio')" style="margin-top:16px;">Volver</button>
  </div>`;
}
window.marcarLeida = async (id) => {
  await updateDoc(doc(db, "users", usuario.uid, "notifications", id), { read: true });
  renderNotif();
};
window.borrarNotif = async (id) => {
  await deleteDoc(doc(db, "users", usuario.uid, "notifications", id));
  renderNotif();
};

window.cambiarTabAdmin = (t) => { adminTab = t; renderAdmin(); };
async function renderAdmin() {
  el("main-area").innerHTML = `
    <div class="card">
      <h2>Panel de administrador</h2>
      <div class="tabs">
        <button class="tab ${adminTab==='settings'?'active':''}" onclick="cambiarTabAdmin('settings')">Reglas</button>
        <button class="tab ${adminTab==='clubs'?'active':''}" onclick="cambiarTabAdmin('clubs')">Clubes</button>
        <button class="tab ${adminTab==='tournaments'?'active':''}" onclick="cambiarTabAdmin('tournaments')">Torneos</button>
        <button class="tab ${adminTab==='users'?'active':''}" onclick="cambiarTabAdmin('users')">Usuarios</button>
        <button class="tab ${adminTab==='news'?'active':''}" onclick="cambiarTabAdmin('news')">Noticias</button>
        <button class="tab ${adminTab==='publish'?'active':''}" onclick="cambiarTabAdmin('publish')">Publicar</button>
      </div>
      <div id="admin-content">Cargando...</div>
    </div>`;
  if (adminTab === "settings") return renderAdminSettings();
  if (adminTab === "clubs") return renderAdminClubs();
  if (adminTab === "tournaments") return renderAdminTournaments();
  if (adminTab === "users") return renderAdminUsers();
  if (adminTab === "news") return renderAdminNews();
  if (adminTab === "publish") return renderAdminPublish();
}

async function renderAdminSettings() {
  const s = await getDoc(doc(db, "settings_draft", "points_rules"));
  const r = s.exists() ? s.data() : { win: 3, draw: 1, loss: 0 };
  el("admin-content").innerHTML = `
    <h3>Reglas de puntuación (borrador)</h3>
    <p><small>No son visibles hasta que publiques.</small></p>
    <label>Puntos por victoria</label><input id="s-w" class="input" type="number" value="${r.win}">
    <label>Puntos por empate</label><input id="s-d" class="input" type="number" value="${r.draw}">
    <label>Puntos por derrota</label><input id="s-l" class="input" type="number" value="${r.loss}">
    <button class="btn" onclick="guardarSettings()">Guardar borrador</button>`;
}
window.guardarSettings = async () => {
  await setDoc(doc(db, "settings_draft", "points_rules"), {
    win: parseInt(el("s-w").value) || 0,
    draw: parseInt(el("s-d").value) || 0,
    loss: parseInt(el("s-l").value) || 0,
    updatedAt: serverTimestamp()
  });
  msg("Borrador guardado. Recordá publicar.");
};

async function renderAdminClubs() {
  const snap = await getDocs(collection(db, "clubs_draft"));
  const clubes = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  el("admin-content").innerHTML = `
    <h3>Clubes (borrador)</h3>
    <div class="card">
      <h4>Agregar club</h4>
      <label>Nombre *</label><input id="c-n" class="input">
      <label>Fundación</label><input id="c-f" class="input" type="number" placeholder="1925">
      <label>Dirección</label><input id="c-a" class="input" placeholder="Av. Siempre Viva 742, Springfield">
      <label>URL escudo</label><input id="c-s" class="input" placeholder="https://...">
      <label>Teléfono</label><input id="c-t" class="input">
      <label>Email</label><input id="c-e" class="input" type="email">
      <button class="btn" onclick="guardarClub()">Guardar</button>
    </div>
    <h4>Existentes (${clubes.length})</h4>
    ${clubes.map(c => `<div class="card">
      <div class="row" style="justify-content:space-between;">
        <div><strong>${esc(c.name)}</strong>${c.address ? `<br><small>${esc(c.address)}</small>` : ""}</div>
        <button class="btn btn-small btn-danger" onclick="borrarClub('${c.id}')">Borrar</button>
      </div></div>`).join("")}`;
}
window.guardarClub = async () => {
  if (!el("c-n").value) return msg("Nombre obligatorio", "error");
  await addDoc(collection(db, "clubs_draft"), {
    name: el("c-n").value, founded: parseInt(el("c-f").value) || null,
    address: el("c-a").value || null, shieldUrl: el("c-s").value || null,
    phone: el("c-t").value || null, email: el("c-e").value || null,
    updatedAt: serverTimestamp()
  });
  msg("Club guardado en borrador"); renderAdminClubs();
};
window.borrarClub = async (id) => {
  if (!confirm("¿Borrar club?")) return;
  await deleteDoc(doc(db, "clubs_draft", id)); renderAdminClubs();
};

async function renderAdminTournaments() {
  const snap = await getDocs(collection(db, "tournaments_draft"));
  const ts = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  el("admin-content").innerHTML = `
    <h3>Torneos (borrador)</h3>
    <div class="card">
      <h4>Agregar torneo</h4>
      <label>Nombre *</label><input id="t-n" class="input">
      <label>Temporada</label><input id="t-s" class="input" placeholder="2026">
      <label>Modalidad</label><input id="t-f" class="input" placeholder="Todos contra todos">
      <button class="btn" onclick="guardarTorneo()">Guardar</button>
    </div>
    <h4>Existentes (${ts.length})</h4>
    ${ts.map(t => `<div class="card">
      <div class="row" style="justify-content:space-between;">
        <div><strong>${esc(t.name)}</strong>${t.season ? ` <small>(${esc(t.season)})</small>` : ""}</div>
        <button class="btn btn-small btn-danger" onclick="borrarTorneo('${t.id}')">Borrar</button>
      </div></div>`).join("")}`;
}
window.guardarTorneo = async () => {
  if (!el("t-n").value) return msg("Nombre obligatorio", "error");
  await addDoc(collection(db, "tournaments_draft"), {
    name: el("t-n").value, season: el("t-s").value || null,
    format: el("t-f").value || null, updatedAt: serverTimestamp()
  });
  msg("Torneo guardado en borrador"); renderAdminTournaments();
};
window.borrarTorneo = async (id) => {
  if (!confirm("¿Borrar torneo?")) return;
  await deleteDoc(doc(db, "tournaments_draft", id)); renderAdminTournaments();
};

async function renderAdminUsers() {
  const snap = await getDocs(collection(db, "users"));
  const us = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  const pend = us.filter(u => !u.approved);
  const apr = us.filter(u => u.approved);
  const renderU = (u) => `<div class="card">
    <div class="row" style="justify-content:space-between;">
      <div><strong>${esc(u.email || u.id)}</strong>
        <small>${u.role === "admin" ? "👑 Admin" : "Usuario"} ${u.approved ? "✅" : "⏳"}</small></div>
      <div class="row">
        ${!u.approved ? `<button class="btn btn-small" onclick="aprobar('${u.id}')">Aprobar</button>` : ""}
        ${u.approved && u.role !== "admin" ? `<button class="btn btn-small" onclick="hacerAdmin('${u.id}')">Hacer admin</button>` : ""}
        ${u.role === "admin" && u.id !== usuario.uid ? `<button class="btn btn-small btn-secondary" onclick="quitarAdmin('${u.id}')">Quitar admin</button>` : ""}
        <button class="btn btn-small btn-danger" onclick="borrarUsuario('${u.id}')">Borrar</button>
      </div>
    </div></div>`;
  el("admin-content").innerHTML = `
    <h3>Usuarios</h3>
    <h4>Pendientes (${pend.length})</h4>
    ${pend.length ? pend.map(renderU).join("") : "<p><small>Sin pendientes.</small></p>"}
    <h4>Aprobados (${apr.length})</h4>
    ${apr.length ? apr.map(renderU).join("") : "<p><small>Sin aprobados.</small></p>"}`;
}
window.aprobar = async (uid) => { await updateDoc(doc(db, "users", uid), { approved: true }); msg("Aprobado"); renderAdminUsers(); };
window.hacerAdmin = async (uid) => { if (!confirm("¿Dar admin?")) return; await updateDoc(doc(db, "users", uid), { role: "admin" }); msg("Admin asignado"); renderAdminUsers(); };
window.quitarAdmin = async (uid) => { if (!confirm("¿Quitar admin?")) return; await updateDoc(doc(db, "users", uid), { role: "viewer" }); msg("Admin quitado"); renderAdminUsers(); };
window.borrarUsuario = async (uid) => {
  if (uid === usuario.uid) return msg("No podés borrarte a vos mismo", "error");
  if (!confirm("¿Borrar perfil de usuario?")) return;
  await deleteDoc(doc(db, "users", uid)); msg("Perfil borrado"); renderAdminUsers();
};

async function renderAdminNews() {
  el("admin-content").innerHTML = `
    <h3>Enviar noticia</h3>
    <p><small>Llega a todos los usuarios aprobados con campanita roja.</small></p>
    <label>Título *</label><input id="n-t" class="input">
    <label>Mensaje</label><textarea id="n-b" class="input" rows="4"></textarea>
    <label>URL de archivo adjunto (opcional)</label><input id="n-u" class="input" placeholder="https://...">
    <label>Nombre del archivo</label><input id="n-n" class="input" placeholder="Reglamento.pdf">
    <button class="btn" onclick="enviarNoticia()">Enviar a todos</button>`;
}
window.enviarNoticia = async () => {
  if (!el("n-t").value) return msg("Título obligatorio", "error");
  const users = await getDocs(collection(db, "users"));
  const apr = users.docs.filter(d => d.data().approved === true);
  if (!apr.length) return msg("No hay usuarios aprobados", "error");
  const attachments = el("n-u").value ? [{ url: el("n-u").value, name: el("n-n").value || "Archivo" }] : [];
  const batch = writeBatch(db);
  apr.forEach(d => {
    batch.set(doc(collection(db, "users", d.id, "notifications")), {
      title: el("n-t").value, body: el("n-b").value, attachments, read: false,
      createdAt: serverTimestamp()
    });
  });
  await batch.commit();
  msg(`Noticia enviada a ${apr.length} usuarios`);
  el("n-t").value = ""; el("n-b").value = ""; el("n-u").value = ""; el("n-n").value = "";
};

async function renderAdminPublish() {
  const [sd, sl, cd, cl, td, tl] = await Promise.all([
    getDoc(doc(db, "settings_draft", "points_rules")),
    getDoc(doc(db, "settings_live", "points_rules")),
    getDocs(collection(db, "clubs_draft")),
    getDocs(collection(db, "clubs_live")),
    getDocs(collection(db, "tournaments_draft")),
    getDocs(collection(db, "tournaments_live"))
  ]);
  const cambia = (a, b) => JSON.stringify(a) !== JSON.stringify(b);
  const cCam = cambia(cd.docs.map(d => ({ id: d.id, ...d.data() })).sort((a,b) => a.id.localeCompare(b.id)),
                       cl.docs.map(d => ({ id: d.id, ...d.data() })).sort((a,b) => a.id.localeCompare(b.id)));
  const tCam = cambia(td.docs.map(d => ({ id: d.id, ...d.data() })).sort((a,b) => a.id.localeCompare(b.id)),
                       tl.docs.map(d => ({ id: d.id, ...d.data() })).sort((a,b) => a.id.localeCompare(b.id)));
  const sCam = cambia(sd.data() || {}, sl.data() || {});
  el("admin-content").innerHTML = `
    <h3>Publicar cambios</h3>
    <p><small>Al publicar, los borradores se copian a la versión visible.</small></p>
    <div class="card">
      <h4>Estado</h4>
      <p>Reglas: ${sCam ? "⚠️ Cambios sin publicar" : "✅ Sin cambios"}</p>
      <p>Clubes: ${cCam ? "⚠️ Cambios sin publicar" : "✅ Sin cambios"}</p>
      <p>Torneos: ${tCam ? "⚠️ Cambios sin publicar" : "✅ Sin cambios"}</p>
    </div>
    <button class="btn" onclick="publicarTodo()">🚀 Publicar todos</button>`;
}
window.publicarTodo = async () => {
  if (!confirm("¿Publicar todos los cambios? Los usuarios los verán al instante.")) return;
  try {
    const batch = writeBatch(db);
    const sd = await getDoc(doc(db, "settings_draft", "points_rules"));
    if (sd.exists()) batch.set(doc(db, "settings_live", "points_rules"), sd.data());
    const cl = await getDocs(collection(db, "clubs_live"));
    cl.docs.forEach(d => batch.delete(d.ref));
    const cd = await getDocs(collection(db, "clubs_draft"));
    cd.docs.forEach(d => batch.set(doc(db, "clubs_live", d.id), d.data()));
    const tl = await getDocs(collection(db, "tournaments_live"));
    tl.docs.forEach(d => batch.delete(d.ref));
    const td = await getDocs(collection(db, "tournaments_draft"));
    td.docs.forEach(d => batch.set(doc(db, "tournaments_live", d.id), d.data()));
    await batch.commit();
    msg("✅ Publicado"); renderAdminPublish();
  } catch (e) { msg("Error: " + e.message, "error"); }
};

render();