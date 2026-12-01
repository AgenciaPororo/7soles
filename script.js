/* ============================================================
   MUNDO PAS — ERP de gestión de seguros (frontend único)
   Índice del archivo:
     1.  Credenciales, sesión y constantes
     2.  Utilidades (texto, fechas, IDs) y capa de datos (DB)
     3.  Navegación, modales, paginación y selectores
     3A. Exportación a Excel
     3B. Sistema de notificaciones
     3C. Compañías
     3D. Comisiones mensuales
     3E. Agenda
     4.  Gestión de asegurados (selector compartido pol/sin)
     5.  Gestión de pólizas
     6.  Carga masiva desde Excel
     7.  Siniestros
     7B. Inicio: recordatorios y pedidos a compañías
     7C. Perfil del PAS y Mi carpeta
     8.  Asistente virtual Poli
     9.  Helpers de formato y fechas (hoisted: usables en todo el archivo)
   Todos los datos se guardan en localStorage del navegador.
   ============================================================ */

// ==========================================
// 1. CREDENCIALES Y SESIÓN
// ==========================================
const VALID_USER = "pasprueba";
const VALID_PASS = "paspororo";

const DEFAULT_COMPANIES = ["San Cristóbal", "Sancor", "Mercantil Andina"];

const RAMOS_LISTA = [
    "Automotor",
    "Motovehículo",
    "Combinado familiar",
    "Integral de comercio",
    "Incendio",
    "Accidentes personales",
    "Seguro técnico",
    "Responsabilidad Civil",
    "ART",
    "Flota",
    "Seguro de vida",
    "Robo",
    "Vida Obligatorio",
    "Vida Colectivo",
    "Consorcio",
    "Casco - Embarcaciones"
];

// Códigos de ramo del reporte "Pólizas y Certificados Vigentes" de Sancor -> ramo del sistema
const SANCOR_RAMO_CODES = {
    "200": "Automotor",
    "600": "Accidentes personales",
    "1000": "Casco - Embarcaciones",
    "1720": "Vida Obligatorio",
    "1730": "Vida Colectivo",
    "2100": "Consorcio",
    "3100": "Motovehículo"
};

const SINIESTRO_ESTADOS = {
    CLEAS: { label: "Cleas", badge: "badge-info", closed: false },
    RECLAMO_TERCERO: { label: "Reclamo de tercero", badge: "badge-warn", closed: false },
    ABIERTO: { label: "Abierto", badge: "badge-manual", closed: false },
    PENDIENTE_PAGO: { label: "Pendiente de pago", badge: "badge-warn", closed: false },
    PENDIENTE_RECEPCION: { label: "Pendiente de recepción", badge: "badge-other-company", closed: false },
    CERRADO_RESUELTO: { label: "Cerrado resuelto", badge: "badge-auto", closed: true },
    CERRADO_RECHAZADO: { label: "Cerrado rechazado", badge: "badge-rejected", closed: true }
};

const MESES_NOMBRE = [
    "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
    "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"
];

const loginForm = document.getElementById("login-form");
const loginScreen = document.getElementById("login-screen");
const appContainer = document.getElementById("app-container");
const loginError = document.getElementById("login-error");

if (sessionStorage.getItem("mundopas_auth") === "true") {
    showApp();
}

loginForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const user = document.getElementById("username").value.trim();
    const pass = document.getElementById("password").value.trim();

    if (user === VALID_USER && pass === VALID_PASS) {
        sessionStorage.setItem("mundopas_auth", "true");
        loginError.textContent = "";
        showApp();
    } else {
        loginError.textContent = "Usuario o contraseña incorrectos.";
    }
});

document.getElementById("btn-logout").addEventListener("click", () => {
    sessionStorage.removeItem("mundopas_auth");
    location.reload();
});

document.addEventListener("click", () => {
    const dd = document.getElementById("notif-dropdown");
    if (dd && !dd.classList.contains("hidden")) {
        dd.classList.add("hidden");
    }
});

function showApp() {
    loginScreen.classList.add("hidden");
    appContainer.classList.remove("hidden");
    initApp();
}

function toggleSidebarMobile() {
    const sb = document.getElementById("main-sidebar");
    const bd = document.getElementById("sidebar-backdrop");
    if (!sb || !bd) return;
    sb.classList.toggle("open");
    bd.classList.toggle("open");
    bd.classList.toggle("hidden", !sb.classList.contains("open"));
}

function closeSidebarMobile() {
    const sb = document.getElementById("main-sidebar");
    const bd = document.getElementById("sidebar-backdrop");
    if (!sb || !bd) return;
    sb.classList.remove("open");
    bd.classList.remove("open");
    bd.classList.add("hidden");
}

// ==========================================
// 2. UTILIDADES DE TEXTO Y BASE DE DATOS
// ==========================================
let idCounter = 0;
function nextUid(prefix) {
    idCounter += 1;
    return `${prefix}-${Date.now()}-${idCounter}-${Math.floor(Math.random() * 10000)}`;
}

function normalizeSearchText(str) {
    return String(str || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .trim();
}

function tokenizeSearch(str) {
    const stopWords = new Set(["el", "la", "los", "las", "un", "una", "unos", "unas", "de", "del", "al", "y", "o", "en", "por", "para", "con", "que", "me", "mi", "mis", "su", "sus", "ver", "buscar", "buscame", "decime", "dame", "cual", "cuales", "hay", "tenes", "tenés"]);
    return normalizeSearchText(str)
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter(tok => tok.length >= 2 && !stopWords.has(tok));
}

function getTodayIsoLocal() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
}

// Catálogo precargado de compañías (nombre, CUIT, web principal)
const CATALOGO_COMPANIAS = [
    { nombre: "Allianz Argentina", cuit: "30-50003721-7", web: "https://www.allianz.com.ar/" },
    { nombre: "Asociart ART", cuit: "30-68627333-0", web: "https://www.asociart.com.ar/" },
    { nombre: "ATM Seguros", cuit: "30-69940815-4", web: "https://atmseguros.com.ar/" },
    { nombre: "BBVA Seguros", cuit: "30-50006423-0", web: "https://www.bbvaseguros.com.ar/" },
    { nombre: "Berkley International Seguros", cuit: "30-50003578-8", web: "https://www.berkley.com.ar/" },
    { nombre: "Cooperación Seguros", cuit: "30-50004717-4", web: "https://www.cooperacionseguros.com.ar/" },
    { nombre: "Experta Seguros", cuit: "30-68715616-8", web: "https://www.experta.com.ar/" },
    { nombre: "Federación Patronal Seguros", cuit: "33-70736658-9", web: "https://www.fedpat.com.ar/" },
    { nombre: "Galicia Seguros", cuit: "30-68714552-2", web: "https://www.galiciaseguros.com.ar/" },
    { nombre: "Integrity Seguros", cuit: "30-70496198-3", web: "https://integrityseguros.com.ar/" },
    { nombre: "La Holando Sudamericana", cuit: "33-50003806-9", web: "https://www.laholando.com/" },
    { nombre: "La Mercantil Andina", cuit: "30-50003691-1", web: "https://mercantilandina.com.ar/" },
    { nombre: "Life Seguros", cuit: "30-50005154-6", web: "https://www.lifeseguros.com.ar/" },
    { nombre: "Mapfre Argentina", cuit: "30-50000753-9", web: "https://www.mapfre.com.ar/" },
    { nombre: "Nación Seguros", cuit: "30-67856116-5", web: "https://www.nacion-seguros.com.ar/" },
    { nombre: "Paraná Seguros", cuit: "30-50005710-2", web: "https://www.paranaseguros.com.ar/" },
    { nombre: "Premiar Seguros", cuit: "30-71652979-3", web: "https://premiar.com.ar/" },
    { nombre: "Prevención ART", cuit: "30-68436191-7", web: "https://prevencionart.com.ar/" },
    { nombre: "Prevención Salud", cuit: "30-71304500-0", web: "https://www.prevencionsalud.com.ar/" },
    { nombre: "Previnca Seguros", cuit: "30-50006614-4", web: "https://www.previncaseguros.com.ar/" },
    { nombre: "Providencia Seguros", cuit: "30-67729047-8", web: "https://www.providencia.com.ar/" },
    { nombre: "Provincia Seguros", cuit: "30-52750816-5", web: "https://www.provinciaseguros.com.ar/" },
    { nombre: "Río Uruguay Seguros", cuit: "30-50006171-1", web: "https://www.rus.com.ar/" },
    { nombre: "San Cristóbal Seguros", cuit: "34-50004533-9", web: "https://www.sancristobal.com.ar/" },
    { nombre: "Sancor Seguros", cuit: "30-50004946-0", web: "https://www.sancorseguros.com.ar/" },
    { nombre: "Triunfo Seguros", cuit: "30-50006577-6", web: "https://triunfoseguros.com/" },
    { nombre: "Zurich Argentina", cuit: "30-50004977-0", web: "https://www.zurich.com.ar/" }
];

function defaultCompanyMeta(name) {
    return {
        name,
        cuit: "",
        web: "",
        codigoPas: "",
        cbuTransferencia: "",
        bancoTransferencia: "",
        telAtencion: "",
        telSiniestros: "",
        telGrua: "",
        portalUsuario: "",
        portalPassword: "",
        portalLink: "",
        linksInteres: [],
        notasRankeadas: [],
        materiales: []
    };
}

function defaultPasProfile() {
    return {
        matricula: "",
        mail: "",
        cbus: [{ id: nextUid("CBU"), banco: "", cbu: "" }],
        carpeta: []
    };
}

const DB = {
    getClientes() {
        try {
            return JSON.parse(localStorage.getItem("mp_clientes")) || [];
        } catch {
            return [];
        }
    },
    saveAllClientes(clientes) {
        localStorage.setItem("mp_clientes", JSON.stringify(clientes));
    },
    upsertCliente(cliente) {
        const clientes = this.getClientes();
        const idx = clientes.findIndex(c => c.id === cliente.id);
        if (idx >= 0) clientes[idx] = cliente;
        else clientes.push(cliente);
        this.saveAllClientes(clientes);
    },
    deleteClientesByIds(ids) {
        const idSet = new Set(ids);
        const remainingClientes = this.getClientes().filter(c => !idSet.has(c.id));
        const remainingPolizas = this.getPolizas().filter(p => !idSet.has(p.clienteId));
        this.saveAllClientes(remainingClientes);
        this.saveAllPolizas(remainingPolizas);
    },
    getPolizas() {
        try {
            return JSON.parse(localStorage.getItem("mp_polizas")) || [];
        } catch {
            return [];
        }
    },
    saveAllPolizas(polizas) {
        localStorage.setItem("mp_polizas", JSON.stringify(polizas));
    },
    upsertPoliza(poliza) {
        const polizas = this.getPolizas();
        const idx = polizas.findIndex(p => p.id === poliza.id);
        if (idx >= 0) polizas[idx] = poliza;
        else polizas.push(poliza);
        this.saveAllPolizas(polizas);
    },
    deletePoliza(id) {
        const polizas = this.getPolizas().filter(p => p.id !== id);
        this.saveAllPolizas(polizas);
    },
    deletePolizasByIds(ids) {
        const idSet = new Set(ids);
        const remaining = this.getPolizas().filter(p => !idSet.has(p.id));
        this.saveAllPolizas(remaining);
    },
    getCompanias() {
        try {
            const raw = localStorage.getItem("mp_companias");
            let list = [...DEFAULT_COMPANIES];
            if (raw) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed) && parsed.length > 0) list = parsed;
            }
            return [...list].sort((a, b) => String(a).localeCompare(String(b), "es", { sensitivity: "base" }));
        } catch {
            return [...DEFAULT_COMPANIES].sort((a, b) => a.localeCompare(b, "es", { sensitivity: "base" }));
        }
    },
    saveAllCompanias(companias) {
        const sorted = [...companias].sort((a, b) => String(a).localeCompare(String(b), "es", { sensitivity: "base" }));
        localStorage.setItem("mp_companias", JSON.stringify(sorted));
    },
    getCompaniasMetaMap() {
        const names = this.getCompanias();
        let stored = {};
        try {
            stored = JSON.parse(localStorage.getItem("mp_companias_meta")) || {};
        } catch {
            stored = {};
        }
        const map = {};
        names.forEach(name => {
            const base = defaultCompanyMeta(name);
            const item = stored[name] || {};
            map[name] = {
                ...base,
                ...item,
                name,
                linksInteres: Array.isArray(item.linksInteres) ? item.linksInteres : [],
                notasRankeadas: Array.isArray(item.notasRankeadas) ? item.notasRankeadas : [],
                materiales: Array.isArray(item.materiales) ? item.materiales : []
            };
        });
        return map;
    },
    saveCompaniaMeta(name, metaObj) {
        let stored = {};
        try {
            stored = JSON.parse(localStorage.getItem("mp_companias_meta")) || {};
        } catch {
            stored = {};
        }
        stored[name] = {
            ...defaultCompanyMeta(name),
            ...metaObj,
            name
        };
        localStorage.setItem("mp_companias_meta", JSON.stringify(stored));
    },
    removeCompaniaMeta(name) {
        let stored = {};
        try {
            stored = JSON.parse(localStorage.getItem("mp_companias_meta")) || {};
        } catch {
            stored = {};
        }
        delete stored[name];
        localStorage.setItem("mp_companias_meta", JSON.stringify(stored));
    },
    getComisiones() {
        try {
            return JSON.parse(localStorage.getItem("mp_comisiones")) || {};
        } catch {
            return {};
        }
    },
    saveAllComisiones(data) {
        localStorage.setItem("mp_comisiones", JSON.stringify(data));
    },
    getSiniestros() {
        try {
            const list = JSON.parse(localStorage.getItem("mp_siniestros")) || [];
            return list.map(s => ({
                ...s,
                gestiones: Array.isArray(s.gestiones) ? s.gestiones : [],
                tramitador: s.tramitador && typeof s.tramitador === "object"
                    ? {
                        nombre: s.tramitador.nombre || "",
                        telefono: s.tramitador.telefono || "",
                        mail: s.tramitador.mail || ""
                    }
                    : {
                        nombre: s.tramitadorNombre || "",
                        telefono: s.tramitadorTelefono || "",
                        mail: s.tramitadorMail || ""
                    }
            }));
        } catch {
            return [];
        }
    },
    saveAllSiniestros(siniestros) {
        localStorage.setItem("mp_siniestros", JSON.stringify(siniestros));
    },
    upsertSiniestro(siniestro) {
        const list = this.getSiniestros();
        const idx = list.findIndex(s => s.id === siniestro.id);
        if (idx >= 0) list[idx] = siniestro;
        else list.push(siniestro);
        this.saveAllSiniestros(list);
    },
    deleteSiniestro(id) {
        const list = this.getSiniestros().filter(s => s.id !== id);
        this.saveAllSiniestros(list);
    },
    getAgendaEventos() {
        try {
            const list = JSON.parse(localStorage.getItem("mp_agenda_eventos")) || [];
            return Array.isArray(list) ? list : [];
        } catch {
            return [];
        }
    },
    saveAllAgendaEventos(list) {
        localStorage.setItem("mp_agenda_eventos", JSON.stringify(list));
    },
    upsertAgendaEvento(ev) {
        const list = this.getAgendaEventos();
        const idx = list.findIndex(item => item.id === ev.id);
        if (idx >= 0) list[idx] = ev;
        else list.push(ev);
        this.saveAllAgendaEventos(list);
    },
    deleteAgendaEvento(id) {
        const list = this.getAgendaEventos().filter(item => item.id !== id);
        this.saveAllAgendaEventos(list);
    },
    getNotificaciones() {
        try {
            return JSON.parse(localStorage.getItem("mp_notificaciones")) || [];
        } catch {
            return [];
        }
    },
    saveAllNotificaciones(notifs) {
        localStorage.setItem("mp_notificaciones", JSON.stringify(notifs));
    },
    getPasProfile() {
        try {
            const raw = JSON.parse(localStorage.getItem("mp_pas_profile"));
            if (!raw) return defaultPasProfile();
            return {
                ...defaultPasProfile(),
                ...raw,
                cbus: Array.isArray(raw.cbus) && raw.cbus.length > 0 ? raw.cbus : [{ id: nextUid("CBU"), banco: "", cbu: "" }],
                carpeta: Array.isArray(raw.carpeta) ? raw.carpeta : []
            };
        } catch {
            return defaultPasProfile();
        }
    },
    savePasProfile(profile) {
        localStorage.setItem("mp_pas_profile", JSON.stringify(profile));
    },
    getHomeNotes() {
        try {
            const raw = JSON.parse(localStorage.getItem("mp_home_notes"));
            if (!raw) return { recordatorios: [], pedidosCompanias: [] };
            return {
                recordatorios: Array.isArray(raw.recordatorios) ? raw.recordatorios : [],
                pedidosCompanias: Array.isArray(raw.pedidosCompanias) ? raw.pedidosCompanias : []
            };
        } catch {
            return { recordatorios: [], pedidosCompanias: [] };
        }
    },
    saveHomeNotes(notes) {
        localStorage.setItem("mp_home_notes", JSON.stringify(notes));
    },
    getDismissedInicioNotices() {
        try {
            return JSON.parse(sessionStorage.getItem("mp_dismissed_inicio_notices")) || [];
        } catch {
            return [];
        }
    },
    saveDismissedInicioNotices(list) {
        sessionStorage.setItem("mp_dismissed_inicio_notices", JSON.stringify(list));
    }
};

// ==========================================
// 3. NAVEGACIÓN, COMPAÑÍAS Y MODALES
// ==========================================
let currentCompanyFilter = "TODAS";
let currentQuickFilter = "TODAS";
let currentSiniestroStatusFilter = "TODOS";
let selectedCompaniaView = null;

let polizasCurrentPage = 1;
let clientesCurrentPage = 1;
let siniestrosCurrentPage = 1;

let expandedClientePolizasIds = new Set();
let expandedClienteHistorialIds = new Set();
let expandedSiniestroGestionesIds = new Set();
let selectedPolizaIds = new Set();
let selectedClienteIds = new Set();

let tempPolizaAdjuntos = [];
let tempSiniestroDocs = [];
let tempSiniestroGestiones = [];
let draftCbusPerfil = [];
let draftExtraLinksCompania = [];
let draggedStickyNoteId = null;

let agendaCurrentYear = new Date().getFullYear();
let agendaCurrentMonth = new Date().getMonth();
let agendaSelectedDate = getTodayIsoLocal();

function getPageSizeValue(selectId) {
    const sel = document.getElementById(selectId);
    const num = sel ? parseInt(sel.value, 10) : 10;
    return [10, 50, 100].includes(num) ? num : 10;
}

function paginateItems(items, page, pageSize) {
    const totalItems = items.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const safePage = Math.min(Math.max(1, page), totalPages);
    const startIdx = (safePage - 1) * pageSize;
    const endIdx = Math.min(totalItems, startIdx + pageSize);
    return {
        pageItems: items.slice(startIdx, endIdx),
        totalItems,
        totalPages,
        currentPage: safePage,
        startIdx,
        endIdx
    };
}

function renderPaginationBar(containerId, paginationInfo, onPageChangeFnName) {
    const bar = document.getElementById(containerId);
    if (!bar) return;

    const { totalItems, totalPages, currentPage, startIdx, endIdx } = paginationInfo;
    if (totalItems === 0) {
        bar.innerHTML = `<span class="muted-text">0 registro(s)</span>`;
        return;
    }

    const pagesToShow = [];
    for (let i = 1; i <= totalPages; i++) {
        if (i === 1 || i === totalPages || (i >= currentPage - 2 && i <= currentPage + 2)) {
            pagesToShow.push(i);
        } else if (pagesToShow[pagesToShow.length - 1] !== "...") {
            pagesToShow.push("...");
        }
    }

    const buttonsHtml = pagesToShow.map(p => {
        if (p === "...") {
            return `<span class="muted-text" style="padding:0 0.25rem;">...</span>`;
        }
        return `<button type="button" class="pagination-page-btn ${p === currentPage ? "active" : ""}" onclick="${onPageChangeFnName}(${p})">${p}</button>`;
    }).join("");

    bar.innerHTML = `
        <span class="muted-text">Mostrando <strong>${startIdx + 1}–${endIdx}</strong> de <strong>${totalItems}</strong></span>
        <div class="pagination-controls">
            <button type="button" class="pagination-page-btn" ${currentPage <= 1 ? "disabled" : ""} onclick="${onPageChangeFnName}(${currentPage - 1})">
                <i class="fa-solid fa-chevron-left"></i> Anterior
            </button>
            ${buttonsHtml}
            <button type="button" class="pagination-page-btn" ${currentPage >= totalPages ? "disabled" : ""} onclick="${onPageChangeFnName}(${currentPage + 1})">
                Siguiente <i class="fa-solid fa-chevron-right"></i>
            </button>
        </div>
    `;
}

function setPolizasPage(page) {
    polizasCurrentPage = page;
    renderPolizas();
}

function setClientesPage(page) {
    clientesCurrentPage = page;
    renderClientesPage();
}

function setSiniestrosPage(page) {
    siniestrosCurrentPage = page;
    renderSiniestros();
}

function onPolizaFilterChange() {
    polizasCurrentPage = 1;
    renderPolizas();
}

function onPolizaPageSizeChange() {
    polizasCurrentPage = 1;
    renderPolizas();
}

function onClienteFilterChange() {
    clientesCurrentPage = 1;
    renderClientesPage();
}

function onClientePageSizeChange() {
    clientesCurrentPage = 1;
    renderClientesPage();
}

function onSiniestroFilterChange() {
    siniestrosCurrentPage = 1;
    renderSiniestros();
}

function onSiniestroPageSizeChange() {
    siniestrosCurrentPage = 1;
    renderSiniestros();
}

function switchMainTab(tab) {
    document.querySelectorAll(".nav-tab").forEach(btn => {
        btn.classList.toggle("active", btn.dataset.tab === tab);
    });
    document.getElementById("view-inicio").classList.toggle("hidden", tab !== "inicio");
    document.getElementById("view-polizas").classList.toggle("hidden", tab !== "polizas");
    document.getElementById("view-clientes").classList.toggle("hidden", tab !== "clientes");
    document.getElementById("view-companias").classList.toggle("hidden", tab !== "companias");
    document.getElementById("view-comisiones").classList.toggle("hidden", tab !== "comisiones");
    document.getElementById("view-siniestros").classList.toggle("hidden", tab !== "siniestros");
    document.getElementById("view-agenda").classList.toggle("hidden", tab !== "agenda");
    document.getElementById("view-perfil").classList.toggle("hidden", tab !== "perfil");

    closeSidebarMobile();

    if (tab === "inicio") {
        renderHomeNotes();
        renderInicioClosableNotices();
    } else if (tab === "siniestros") {
        siniestrosCurrentPage = 1;
        populateSiniestroCompanyFilter();
        renderSiniestros();
    } else if (tab === "agenda") {
        renderAgendaView();
    } else if (tab === "clientes") {
        clientesCurrentPage = 1;
        renderClientesPage();
    } else if (tab === "companias") {
        draftExtraLinksCompania = [];
        renderCompaniasWorkspace();
    } else if (tab === "comisiones") {
        populateComisionesSelectors();
        renderComisionesView();
    } else if (tab === "perfil") {
        renderPerfilView();
    } else {
        polizasCurrentPage = 1;
        renderPolizas();
    }
}

function initApp() {
    const comps = DB.getCompanias();
    if (!selectedCompaniaView || !comps.includes(selectedCompaniaView)) {
        selectedCompaniaView = comps[0] || null;
    }
    draftCbusPerfil = DB.getPasProfile().cbus.map(c => ({ ...c }));
    renderCompanyFiltersAndSelects();
    populateClientesSelect();
    populateRamoSelect();
    renderPolizas();
    renderHomeNotes();
    renderClientesPage();
    renderCompaniasWorkspace();
    populateComisionesSelectors();
    renderComisionesView();
    renderSiniestros();
    renderAgendaView();
    renderPerfilView();
    syncSystemNotifications();
    renderInicioClosableNotices();
    initPoliGreeting();
    initPoliDraggable();
}

function openModal(id) {
    if (id === "modal-masiva") {
        renderCompanyFiltersAndSelects();
    }
    document.getElementById(id).classList.remove("hidden");
}

function closeModal(id) {
    document.getElementById(id).classList.add("hidden");
}

function openFilePreview(titulo, dataUrl, tipo, nombre) {
    if (!dataUrl) {
        alert("Este archivo no tiene vista previa almacenada.");
        return;
    }
    const titleEl = document.getElementById("preview-archivo-titulo");
    const bodyEl = document.getElementById("preview-archivo-body");
    const dlEl = document.getElementById("preview-archivo-download");

    if (titleEl) titleEl.innerHTML = `<i class="fa-solid fa-eye"></i> ${escapeHtml(titulo || nombre)}`;
    if (dlEl) {
        dlEl.href = dataUrl;
        dlEl.download = nombre || "archivo";
    }

    const lowerTipo = String(tipo || "").toLowerCase();
    const lowerName = String(nombre || "").toLowerCase();
    const isImage = lowerTipo.startsWith("image/") || dataUrl.startsWith("data:image/") || /\.(png|jpe?g|gif|webp|bmp)$/i.test(lowerName);
    const isPdf = lowerTipo.includes("pdf") || dataUrl.startsWith("data:application/pdf") || /\.pdf$/i.test(lowerName);

    if (isImage) {
        bodyEl.innerHTML = `<img src="${dataUrl}" alt="${escapeAttr(nombre)}">`;
    } else if (isPdf) {
        bodyEl.innerHTML = `<iframe src="${dataUrl}" title="${escapeAttr(nombre)}"></iframe>`;
    } else {
        bodyEl.innerHTML = `<div style="text-align:center;"><p class="muted-text">Vista previa directa disponible para imágenes y PDF. Podés descargar el archivo con el botón inferior.</p></div>`;
    }

    openModal("modal-preview-archivo");
}

// ==========================================
// 3A. EXPORTACIÓN A EXCEL
// ==========================================
function downloadWorkbookRows(rows, sheetName, fileNamePrefix) {
    if (typeof XLSX === "undefined") {
        alert("No se pudo cargar la librería de Excel.");
        return;
    }
    if (!Array.isArray(rows) || rows.length === 0) {
        alert("No hay datos disponibles para exportar a Excel.");
        return;
    }
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
    const dateStamp = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `${fileNamePrefix}_${dateStamp}.xlsx`);
}

function splitClienteNombreParaExcel(cliente) {
    if (cliente && cliente.tipoCliente === "EMPRESA") {
        return { nombre: "", apellido: cliente.razonSocial || cliente.nombre || "" };
    }
    const raw = String((cliente && cliente.nombre) || "").trim();
    if (cliente && (cliente.apellido || cliente.primerNombre)) {
        return {
            nombre: cliente.primerNombre || "",
            apellido: cliente.apellido || ""
        };
    }
    if (raw.includes(",")) {
        const parts = raw.split(",");
        return {
            apellido: parts[0].trim(),
            nombre: parts.slice(1).join(",").trim()
        };
    }
    const parts = raw.split(/\s+/).filter(Boolean);
    if (parts.length <= 1) {
        return { nombre: parts[0] || "", apellido: "" };
    }
    return {
        apellido: parts[0],
        nombre: parts.slice(1).join(" ")
    };
}

function exportPolizasExcel() {
    const allPolizas = DB.getPolizas();
    const polizas = currentCompanyFilter === "TODAS"
        ? allPolizas
        : allPolizas.filter(p => p.compania === currentCompanyFilter);

    if (polizas.length === 0) {
        alert(currentCompanyFilter === "TODAS"
            ? "No hay pólizas en la cartera para exportar."
            : `No hay pólizas cargadas para la compañía "${currentCompanyFilter}".`);
        return;
    }

    const clientesById = new Map(DB.getClientes().map(c => [c.id, c]));

    const rows = polizas.map(p => {
        const b = p.bien || {};
        const cli = clientesById.get(p.clienteId) || {
            nombre: p.clienteNombre || "",
            dni: p.clienteDni || "",
            domicilio: p.clienteDomicilio || "",
            telefono: p.clienteTelefono || "",
            mail: p.clienteMail || ""
        };
        const { nombre, apellido } = splitClienteNombreParaExcel(cli);

        return {
            "Nombre": nombre,
            "Apellido": apellido,
            "DNI": p.clienteDni || cli.dni || "",
            "Póliza": p.numero || "",
            "Domicilio": p.clienteDomicilio || cli.domicilio || "",
            "Teléfono": p.clienteTelefono || cli.telefono || "",
            "Correo electrónico": p.clienteMail || cli.mail || "",
            "Ramo": p.ramo || b.tipo || "",
            "Marca": b.marca || "",
            "Modelo": b.modelo || "",
            "Año": b.anio || "",
            "Patente": b.patente || "",
            "Motor": b.motor || "",
            "Chasis": b.chasis || "",
            "Cobertura": b.cobertura || b.rubro || b.detalle || "",
            "Compañía": p.compania || "",
            "Inicio Vigencia": formatDate(p.inicioVigencia),
            "Fin Vigencia": formatDate(p.finVigencia),
            "Forma de Pago": p.pago || "",
            "Estado": getPolizaVigenciaStatus(p),
            "Nota": p.nota || ""
        };
    });

    const slugComp = currentCompanyFilter === "TODAS"
        ? "Toda_Cartera"
        : currentCompanyFilter.replace(/[^a-zA-Z0-9]+/g, "_");
    downloadWorkbookRows(rows, "Polizas", `MundoPas_Polizas_${slugComp}`);
}

function exportClientesExcel() {
    const clientes = DB.getClientes();
    const polizas = DB.getPolizas();
    const rows = clientes.map(c => {
        const cliPolizas = polizas.filter(p => p.clienteId === c.id);
        const vigentes = cliPolizas.filter(p => getPolizaVigenciaStatus(p) === "VIGENTE").map(p => `#${p.numero} (${p.compania})`).join(" | ");
        return {
            "Tipo": c.tipoCliente || "PERSONA",
            "Asegurado": c.nombre || "",
            "DNI / CUIT": c.dni || "",
            "Domicilio": c.domicilio || "",
            "Teléfono": c.telefono || "",
            "Email": c.mail || "",
            "Estado Datos": getFaltantesCliente(c).length > 0 ? "Incompleto" : "Completo",
            "Datos Faltantes": getFaltantesCliente(c).join(", ") || "Ninguno",
            "Cantidad Pólizas": cliPolizas.length,
            "Pólizas Vigentes": vigentes,
            "Nota": c.nota || ""
        };
    });
    downloadWorkbookRows(rows, "Asegurados", "MundoPas_Asegurados");
}

function exportSiniestrosExcel() {
    const list = getFilteredSiniestrosList();
    if (list.length === 0) {
        alert("No hay siniestros para exportar con los filtros actuales.");
        return;
    }

    const rows = list.map(s => {
        const stInfo = SINIESTRO_ESTADOS[s.estado] || { label: s.estado, closed: false };
        const tram = s.tramitador || {};
        const dias = getDaysElapsedFromDate(s.fecha);
        const gestResumen = (s.gestiones || []).map(g => `[${g.fechaHora}] ${g.texto}`).join(" | ");
        return {
            "N° Siniestro": s.numero || "",
            "Fecha Siniestro": formatDate(s.fecha),
            "Días Transcurridos": dias !== null ? dias : "",
            "Asegurado / Cliente": s.clienteNombre || "",
            "DNI / CUIT": s.clienteDni || "",
            "Compañía": s.compania || "",
            "N° Póliza": s.polizaNumero || "",
            "Estado": stInfo.label,
            "Tramitador": tram.nombre || "",
            "Tel. Tramitador": tram.telefono || "",
            "Mail Tramitador": tram.mail || "",
            "Detalle": s.detalle || "",
            "Cantidad Gestiones": (s.gestiones || []).length,
            "Gestiones": gestResumen,
            "Aviso": s.avisoTexto || "",
            "Fecha Aviso": s.avisoFecha ? formatDate(s.avisoFecha) : ""
        };
    });

    downloadWorkbookRows(rows, "Siniestros", "MundoPas_Siniestros");
}

function exportComisionesExcel() {
    const allComs = DB.getComisiones();
    const metaMap = DB.getCompaniasMetaMap();
    const compSel = document.getElementById("comision-compania-select")?.value || DB.getCompanias()[0] || "";
    const yearSel = document.getElementById("comision-anio-select")?.value || "2026";

    if (!compSel) {
        alert("Seleccione una compañía para descargar su Excel de comisiones.");
        return;
    }

    const cuit = (metaMap[compSel] && metaMap[compSel].cuit) || "";
    const yearsObj = allComs[compSel] || {};
    const rows = [];

    const yearsToExport = Object.keys(yearsObj).length > 0 ? Object.keys(yearsObj).sort() : [yearSel];
    yearsToExport.forEach(yr => {
        const monthsObj = yearsObj[yr] || {};
        for (let m = 0; m < 12; m++) {
            const entry = monthsObj[m] || {};
            rows.push({
                "Compañía": compSel,
                "CUIT Compañía": cuit,
                "Año": yr,
                "Mes": MESES_NOMBRE[m],
                "Estado Factura": entry.enviada ? "Enviada" : "Pendiente",
                "Fecha y Hora Envío": entry.fechaEnvio || "",
                "Monto Facturado ($)": entry.monto !== "" && entry.monto !== undefined && entry.monto !== null ? Number(entry.monto) : 0,
                "Nota": entry.nota || ""
            });
        }
    });

    const slugComp = compSel.replace(/[^a-zA-Z0-9]+/g, "_");
    downloadWorkbookRows(rows, `Comisiones_${compSel}`, `MundoPas_Comisiones_${slugComp}`);
}

// ==========================================
// 3B. SISTEMA DE NOTIFICACIONES
// ==========================================
function pushNotification({ eventKey, tipo, mensaje, fechaHora = null }) {
    const list = DB.getNotificaciones();
    if (eventKey && list.some(n => n.eventKey === eventKey)) {
        return;
    }
    const nowStr = fechaHora || formatNowDateTime();
    list.unshift({
        id: nextUid("NOTIF"),
        eventKey: eventKey || nextUid("EV"),
        tipo: tipo || "Aviso",
        mensaje,
        fechaHora: nowStr,
        leida: false
    });
    DB.saveAllNotificaciones(list.slice(0, 300));
}

function formatNowDateTime() {
    const d = new Date();
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const yyyy = d.getFullYear();
    const hh = String(d.getHours()).padStart(2, "0");
    const min = String(d.getMinutes()).padStart(2, "0");
    return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

function formatDateTimeInputValue(dateObj = new Date()) {
    const yyyy = dateObj.getFullYear();
    const mm = String(dateObj.getMonth() + 1).padStart(2, "0");
    const dd = String(dateObj.getDate()).padStart(2, "0");
    const hh = String(dateObj.getHours()).padStart(2, "0");
    const min = String(dateObj.getMinutes()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

function formatDateTimeFromInput(isoLocal) {
    if (!isoLocal) return formatNowDateTime();
    const [datePart, timePart] = String(isoLocal).split("T");
    if (!datePart) return formatNowDateTime();
    const [y, m, d] = datePart.split("-");
    const hm = (timePart || "00:00").slice(0, 5);
    if (!y || !m || !d) return formatNowDateTime();
    return `${d}/${m}/${y} ${hm}`;
}

function getAgendaEventosForDate(isoDateStr) {
    if (!isoDateStr) return [];
    return DB.getAgendaEventos()
        .filter(ev => ev.fecha === isoDateStr)
        .sort((a, b) => String(a.hora || "99:99").localeCompare(String(b.hora || "99:99")));
}

function syncSystemNotifications() {
    const todayKey = getTodayIsoLocal();

    DB.getPolizas().forEach(p => {
        if (isCobranzaVenceHoy(p)) {
            pushNotification({
                eventKey: `COB_HOY_${todayKey}_${p.id}`,
                tipo: "Cobranza Efectivo",
                mensaje: `Póliza #${p.numero} de ${p.clienteNombre} (${p.compania}) en efectivo — Vence hoy.`
            });
        }
    });

    DB.getSiniestros().forEach(s => {
        const stInfo = SINIESTRO_ESTADOS[s.estado] || { closed: false };
        if (!stInfo.closed && s.avisoTexto && !s.avisoResuelto) {
            const avisoKey = s.avisoFecha || todayKey;
            pushNotification({
                eventKey: `SIN_AVISO_${s.id}_${avisoKey}_${s.avisoTexto}`,
                tipo: "Siniestro / Reclamo",
                mensaje: `Sin. #${s.numero} (${s.clienteNombre}): ${s.avisoTexto}${s.avisoFecha ? ` (Fecha: ${formatDate(s.avisoFecha)})` : ""}.`
            });
        }
    });

    DB.getPolizas().forEach(p => {
        if (p.estado === "ANULADA" || !p.noRenovacionAuto || !p.finVigencia) return;
        const days = getDaysUntilDate(p.finVigencia);
        if (days !== null && days >= 0 && days <= 15) {
            pushNotification({
                eventKey: `REN_${todayKey}_${p.id}_${days}`,
                tipo: "Renovación",
                mensaje: `Póliza #${p.numero} de ${p.clienteNombre} (${p.compania}) vence en ${days} día(s) (${formatDate(p.finVigencia)}).`
            });
        }
    });

    const agendaHoy = getAgendaEventosForDate(todayKey);
    agendaHoy.forEach(ev => {
        pushNotification({
            eventKey: `AG_HOY_${todayKey}_${ev.id}`,
            tipo: "Agenda Hoy",
            mensaje: `Hoy (${formatDate(todayKey)})${ev.hora ? ` ${ev.hora}` : ""}: ${ev.titulo} [${ev.tipo || "Evento"}].`
        });
    });

    const agendaBadge = document.getElementById("agenda-today-badge");
    if (agendaBadge) {
        if (agendaHoy.length > 0) {
            agendaBadge.textContent = agendaHoy.length;
            agendaBadge.classList.remove("hidden");
        } else {
            agendaBadge.classList.add("hidden");
        }
    }

    const incompletos = DB.getClientes().filter(isClienteIncompleto);
    const navBadge = document.getElementById("clientes-incomplete-badge");
    if (navBadge) {
        if (incompletos.length > 0) {
            navBadge.textContent = incompletos.length;
            navBadge.classList.remove("hidden");
        } else {
            navBadge.classList.add("hidden");
        }
    }

    renderNotificationBell();
}

function dismissInicioNotice(noticeKey) {
    const dismissed = new Set(DB.getDismissedInicioNotices());
    dismissed.add(noticeKey);
    DB.saveDismissedInicioNotices(Array.from(dismissed));
    renderInicioClosableNotices();
}

function renderInicioClosableNotices() {
    const container = document.getElementById("inicio-closable-notices");
    if (!container) return;

    const dismissed = new Set(DB.getDismissedInicioNotices());
    const todayKey = getTodayIsoLocal();
    const agendaHoy = getAgendaEventosForDate(todayKey);
    const polizas = DB.getPolizas();
    const siniestros = DB.getSiniestros();
    const incompletos = DB.getClientes().filter(isClienteIncompleto);

    const cobranzas = polizas.filter(p => {
        if (getPolizaVigenciaStatus(p) !== "VIGENTE") return false;
        if (!normalizeSearchText(p.pago).includes("efectivo")) return false;
        if (p.avisoCobranzaActivo === false) return false;
        const days = getDaysUntilDate(getEffectiveCobranzaDate(p));
        return days !== null && days >= -2 && days <= 5;
    });

    const sinAvisos = siniestros.filter(s =>
        !(SINIESTRO_ESTADOS[s.estado]?.closed) && s.avisoTexto && !s.avisoResuelto
    );

    const renovaciones = polizas.filter(p => {
        if (p.estado === "ANULADA" || !p.noRenovacionAuto || !p.finVigencia) return false;
        const days = getDaysUntilDate(p.finVigencia);
        return days !== null && days <= 15 && days >= -5;
    });

    const cards = [];

    if (agendaHoy.length > 0 && !dismissed.has(`agenda_hoy_${todayKey}`)) {
        cards.push(`
            <div class="closable-notice-card notice-agenda">
                <div>
                    <div class="closable-notice-title" style="color:#0369a1;">
                        <i class="fa-solid fa-calendar-day"></i> Eventos programados para hoy (${formatDate(todayKey)}): ${agendaHoy.length}
                    </div>
                    <div class="closable-notice-items">
                        ${agendaHoy.map(ev => {
                            const href = normalizeUrl(ev.link);
                            const linkPart = href ? ` <a href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer" class="agenda-meeting-link"><i class="fa-solid fa-video"></i> Abrir enlace</a>` : "";
                            return `• ${ev.hora ? `<strong>${escapeHtml(ev.hora)}</strong> — ` : ""}<strong>${escapeHtml(ev.titulo)}</strong> <span class="muted-text">(${escapeHtml(ev.tipo || "Evento")})</span>${linkPart}${ev.notas ? ` — ${escapeHtml(ev.notas)}` : ""}`;
                        }).join("<br>")}
                    </div>
                </div>
                <div class="actions-cell">
                    <button type="button" class="btn-primary btn-xs" onclick="switchMainTab('agenda')">Ver Agenda</button>
                    <button type="button" class="btn-outline-dark btn-xs" onclick="dismissInicioNotice('agenda_hoy_${todayKey}')" title="Cerrar aviso">
                        <i class="fa-solid fa-xmark"></i> Cerrar
                    </button>
                </div>
            </div>
        `);
    }

    if (incompletos.length > 0 && !dismissed.has("incomplete_clients")) {
        cards.push(`
            <div class="closable-notice-card notice-info">
                <div>
                    <div class="closable-notice-title" style="color:#1d4ed8;">
                        <i class="fa-solid fa-user-pen"></i> Asegurados incompletos / con datos faltantes (${incompletos.length})
                    </div>
                    <div class="closable-notice-items">
                        Hay asegurados con datos incompletos (falta domicilio, teléfono o correo electrónico). Podés cerrar este aviso y consultarlo en la campanita.
                    </div>
                </div>
                <div class="actions-cell">
                    <button type="button" class="btn-warning btn-xs" onclick="switchMainTab('clientes'); setClientIncompleteFilter(true);">
                        Revisar
                    </button>
                    <button type="button" class="btn-outline-dark btn-xs" onclick="dismissInicioNotice('incomplete_clients')" title="Cerrar aviso">
                        <i class="fa-solid fa-xmark"></i> Cerrar
                    </button>
                </div>
            </div>
        `);
    }

    if (cobranzas.length > 0 && !dismissed.has("cobranza_efectivo")) {
        cards.push(`
            <div class="closable-notice-card notice-cobranza">
                <div>
                    <div class="closable-notice-title" style="color:#047857;">
                        <i class="fa-solid fa-money-bill-transfer"></i> Avisos de Cobranza en Efectivo (${cobranzas.length})
                    </div>
                    <div class="closable-notice-items">
                        ${cobranzas.map(p => `• <strong>${escapeHtml(p.clienteNombre)}</strong> — Póliza #${escapeHtml(p.numero)} (${escapeHtml(p.compania)}) • Vto: ${formatDate(getEffectiveCobranzaDate(p))}`).join("<br>")}
                    </div>
                </div>
                <div class="actions-cell">
                    <button type="button" class="btn-secondary btn-xs" onclick="goToCobranzaEfectivo()">Ver en Pólizas</button>
                    <button type="button" class="btn-outline-dark btn-xs" onclick="dismissInicioNotice('cobranza_efectivo')" title="Cerrar aviso">
                        <i class="fa-solid fa-xmark"></i> Cerrar
                    </button>
                </div>
            </div>
        `);
    }

    if (sinAvisos.length > 0 && !dismissed.has("siniestros_avisos")) {
        cards.push(`
            <div class="closable-notice-card notice-siniestro">
                <div>
                    <div class="closable-notice-title" style="color:#b91c1c;">
                        <i class="fa-solid fa-clipboard-list"></i> Recordatorios de Siniestros (${sinAvisos.length})
                    </div>
                    <div class="closable-notice-items">
                        ${sinAvisos.map(s => `• <strong>Sin. #${escapeHtml(s.numero)}</strong> (${escapeHtml(s.clienteNombre)}): ${escapeHtml(s.avisoTexto)}`).join("<br>")}
                    </div>
                </div>
                <div class="actions-cell">
                    <button type="button" class="btn-danger btn-xs" onclick="switchMainTab('siniestros')">Ir a Siniestros</button>
                    <button type="button" class="btn-outline-dark btn-xs" onclick="dismissInicioNotice('siniestros_avisos')" title="Cerrar aviso">
                        <i class="fa-solid fa-xmark"></i> Cerrar
                    </button>
                </div>
            </div>
        `);
    }

    if (renovaciones.length > 0 && !dismissed.has("renovaciones_15d")) {
        cards.push(`
            <div class="closable-notice-card">
                <div>
                    <div class="closable-notice-title" style="color:#b45309;">
                        <i class="fa-solid fa-bell"></i> Renovaciones próximas (15 días - No automáticas: ${renovaciones.length})
                    </div>
                    <div class="closable-notice-items">
                        ${renovaciones.map(p => `• <strong>${escapeHtml(p.clienteNombre)}</strong> — Póliza #${escapeHtml(p.numero)} (${escapeHtml(p.compania)}) vence el ${formatDate(p.finVigencia)}`).join("<br>")}
                    </div>
                </div>
                <div class="actions-cell">
                    <button type="button" class="btn-primary btn-xs" onclick="switchMainTab('polizas')">Ver Pólizas</button>
                    <button type="button" class="btn-outline-dark btn-xs" onclick="dismissInicioNotice('renovaciones_15d')" title="Cerrar aviso">
                        <i class="fa-solid fa-xmark"></i> Cerrar
                    </button>
                </div>
            </div>
        `);
    }

    container.innerHTML = cards.join("");
}

function renderNotificationBell() {
    const list = DB.getNotificaciones();
    const unread = list.filter(n => !n.leida);
    const badge = document.getElementById("notif-unread-badge");
    const ddList = document.getElementById("notif-dropdown-list");

    if (badge) {
        if (unread.length > 0) {
            badge.textContent = unread.length > 99 ? "99+" : unread.length;
            badge.classList.remove("hidden");
        } else {
            badge.classList.add("hidden");
        }
    }

    if (ddList) {
        if (list.length === 0) {
            ddList.innerHTML = `<div class="notif-dropdown-item"><span class="muted-text">No hay notificaciones registradas todavía.</span></div>`;
        } else {
            ddList.innerHTML = list.slice(0, 8).map(n => `
                <div class="notif-dropdown-item ${n.leida ? "" : "unread"}" onclick="markSingleNotifRead('${n.id}')">
                    <div style="display:flex; justify-content:space-between; gap:0.4rem;">
                        <strong>${escapeHtml(n.tipo)}</strong>
                        <span class="muted-text" style="font-size:0.7rem;">${escapeHtml(n.fechaHora)}</span>
                    </div>
                    <div>${escapeHtml(n.mensaje)}</div>
                </div>
            `).join("");
        }
    }
}

function toggleNotifDropdown(ev) {
    ev.stopPropagation();
    const dd = document.getElementById("notif-dropdown");
    if (!dd) return;
    renderNotificationBell();
    dd.classList.toggle("hidden");
}

function markSingleNotifRead(id) {
    const list = DB.getNotificaciones().map(n => n.id === id ? { ...n, leida: true } : n);
    DB.saveAllNotificaciones(list);
    renderNotificationBell();
    renderAllNotificationsModal();
}

function markAllNotifRead() {
    const list = DB.getNotificaciones().map(n => ({ ...n, leida: true }));
    DB.saveAllNotificaciones(list);
    renderNotificationBell();
    renderAllNotificationsModal();
}

function clearNotifHistory() {
    if (!confirm("¿Desea borrar todo el historial de notificaciones?")) return;
    DB.saveAllNotificaciones([]);
    renderNotificationBell();
    renderAllNotificationsModal();
}

function openAllNotificationsModal() {
    const dd = document.getElementById("notif-dropdown");
    if (dd) dd.classList.add("hidden");
    renderAllNotificationsModal();
    openModal("modal-notificaciones");
}

function renderAllNotificationsModal() {
    const tbody = document.getElementById("all-notifications-tbody");
    const counter = document.getElementById("notif-total-counter");
    if (!tbody) return;

    const list = DB.getNotificaciones();
    if (counter) counter.textContent = `${list.length} notificación(es) registrada(s)`;

    if (list.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:1.5rem; color:#6b7280;">No hay notificaciones en el historial.</td></tr>`;
        return;
    }

    tbody.innerHTML = list.map(n => `
        <tr style="${n.leida ? "" : "background:#eff6ff;"}">
            <td><strong>${escapeHtml(n.fechaHora)}</strong></td>
            <td><span class="badge badge-info">${escapeHtml(n.tipo)}</span></td>
            <td>${escapeHtml(n.mensaje)}</td>
            <td>${n.leida ? `<span class="badge badge-rejected">Leída</span>` : `<span class="badge badge-warn">Nueva</span>`}</td>
            <td>
                ${n.leida
                    ? `<span class="muted-text">—</span>`
                    : `<button type="button" class="btn-outline-dark btn-xs" onclick="markSingleNotifRead('${n.id}')">Marcar leída</button>`}
            </td>
        </tr>
    `).join("");
}

function renderCompanyFiltersAndSelects() {
    const companias = DB.getCompanias();
    if (currentCompanyFilter !== "TODAS" && !companias.includes(currentCompanyFilter)) {
        currentCompanyFilter = "TODAS";
    }

    const filterSelect = document.getElementById("filter-pol-compania");
    if (filterSelect) {
        filterSelect.innerHTML = `<option value="TODAS">Todas</option>`;
        companias.forEach(comp => {
            const opt = document.createElement("option");
            opt.value = comp;
            opt.textContent = comp;
            if (currentCompanyFilter === comp) opt.selected = true;
            filterSelect.appendChild(opt);
        });
    }

    const ramoSelect = document.getElementById("filter-pol-ramo");
    if (ramoSelect) {
        const prevRamo = ramoSelect.value || "TODOS";
        const polizasRamos = DB.getPolizas().map(p => (p.ramo || (p.bien && p.bien.tipo) || "").trim()).filter(Boolean);
        const allRamos = Array.from(new Set([...RAMOS_LISTA, ...polizasRamos])).sort((a, b) => a.localeCompare(b, "es"));
        ramoSelect.innerHTML = `<option value="TODOS">Todos</option>`;
        allRamos.forEach(r => {
            const opt = document.createElement("option");
            opt.value = r;
            opt.textContent = r;
            if (r === prevRamo) opt.selected = true;
            ramoSelect.appendChild(opt);
        });
    }

    fillCompanySelect("pol-compania", companias);
    fillCompanySelect("masiva-compania", companias);
    populateSiniestroCompanyFilter();
    populateComisionesSelectors();
}

function onSelectFilterCompania() {
    const sel = document.getElementById("filter-pol-compania");
    currentCompanyFilter = sel ? sel.value : "TODAS";
    polizasCurrentPage = 1;
    renderPolizas();
}

function selectCompanyFilter(company) {
    currentCompanyFilter = company;
    polizasCurrentPage = 1;
    const sel = document.getElementById("filter-pol-compania");
    if (sel) sel.value = company;
    renderPolizas();
}

function fillCompanySelect(selectId, companias, selectedVal = "") {
    const sel = document.getElementById(selectId);
    if (!sel) return;
    const prev = selectedVal || sel.value;
    sel.innerHTML = "";
    if (companias.length === 0) {
        const opt = document.createElement("option");
        opt.value = "";
        opt.textContent = "Sin compañías (agregue una)";
        sel.appendChild(opt);
        return;
    }
    companias.forEach(c => {
        const opt = document.createElement("option");
        opt.value = c;
        opt.textContent = c;
        if (c === prev) opt.selected = true;
        sel.appendChild(opt);
    });
}

// ==========================================
// 3C. COMPAÑÍAS
// ==========================================
let companiaSuggestionsActive = [];

function onNuevaCompaniaInput() {
    const inp = document.getElementById("nueva-compania-nombre");
    const box = document.getElementById("nueva-compania-suggestions");
    if (!inp || !box) return;

    const q = normalizeSearchText(inp.value);
    if (!q) {
        box.classList.add("hidden");
        box.innerHTML = "";
        return;
    }

    const yaAgregadas = new Set(DB.getCompanias().map(normalizeSearchText));
    companiaSuggestionsActive = CATALOGO_COMPANIAS.filter(c =>
        !yaAgregadas.has(normalizeSearchText(c.nombre)) &&
        (normalizeSearchText(c.nombre).includes(q) || normalizeSearchText(c.cuit).includes(q))
    ).slice(0, 8);

    if (companiaSuggestionsActive.length === 0) {
        box.classList.add("hidden");
        box.innerHTML = "";
        return;
    }

    box.innerHTML = companiaSuggestionsActive.map((c, idx) => `
        <button type="button" class="compania-suggestion-btn" onmousedown="event.preventDefault(); pickSuggestedCompania(${idx})">
            <div>
                <strong>${escapeHtml(c.nombre)}</strong>
                <div class="muted-text" style="font-size:0.7rem;">CUIT: ${escapeHtml(c.cuit)}</div>
            </div>
            <a href="${escapeAttr(c.web)}" target="_blank" rel="noopener noreferrer" onmousedown="event.stopPropagation();" onclick="event.stopPropagation();" class="btn-secondary btn-xs" style="text-decoration:none;" title="Abrir web principal">
                <i class="fa-solid fa-arrow-up-right-from-square"></i>
            </a>
        </button>
    `).join("");
    box.classList.remove("hidden");
}

function hideCompaniaSuggestions() {
    const box = document.getElementById("nueva-compania-suggestions");
    if (box) {
        box.classList.add("hidden");
        box.innerHTML = "";
    }
}

function pickSuggestedCompania(idx) {
    const c = companiaSuggestionsActive[idx];
    if (!c) return;
    document.getElementById("nueva-compania-nombre").value = c.nombre;
    document.getElementById("nueva-compania-cuit").value = c.cuit;
    document.getElementById("nueva-compania-web").value = c.web;
    hideCompaniaSuggestions();
}

document.getElementById("form-nueva-compania").addEventListener("submit", (e) => {
    e.preventDefault();
    const inputNombre = document.getElementById("nueva-compania-nombre");
    const inputCuit = document.getElementById("nueva-compania-cuit");
    const inputWeb = document.getElementById("nueva-compania-web");
    const inputCodigo = document.getElementById("nueva-compania-codigo");

    const nombre = inputNombre.value.trim();
    const cuit = inputCuit.value.trim();
    const web = (inputWeb.value || "").trim();
    const codigoPas = inputCodigo.value.trim();
    if (!nombre) return;

    // Si el nombre coincide con una del catálogo, completar CUIT y web que falten
    const catMatch = CATALOGO_COMPANIAS.find(c => normalizeSearchText(c.nombre) === normalizeSearchText(nombre));
    const finalCuit = cuit || (catMatch ? catMatch.cuit : "");
    const finalWeb = web || (catMatch ? catMatch.web : "");

    const companias = DB.getCompanias();
    if (companias.some(c => normalizeSearchText(c) === normalizeSearchText(nombre))) {
        alert("Esa compañía ya existe.");
        return;
    }

    companias.push(nombre);
    DB.saveAllCompanias(companias);
    DB.saveCompaniaMeta(nombre, {
        ...defaultCompanyMeta(nombre),
        cuit: finalCuit,
        web: finalWeb,
        codigoPas
    });

    selectedCompaniaView = nombre;
    draftExtraLinksCompania = [];
    inputNombre.value = "";
    inputCuit.value = "";
    inputWeb.value = "";
    inputCodigo.value = "";
    hideCompaniaSuggestions();
    renderCompanyFiltersAndSelects();
    renderCompaniasWorkspace();
});

function eliminarCompania(nombre) {
    if (!confirm(`¿Seguro que desea eliminar la compañía "${nombre}"?`)) return;
    const updated = DB.getCompanias().filter(c => c !== nombre);
    DB.saveAllCompanias(updated);
    DB.removeCompaniaMeta(nombre);
    if (currentCompanyFilter === nombre) currentCompanyFilter = "TODAS";
    if (selectedCompaniaView === nombre) selectedCompaniaView = updated[0] || null;
    draftExtraLinksCompania = [];
    renderCompanyFiltersAndSelects();
    renderCompaniasWorkspace();
    renderPolizas();
}

function getPolizaVigenciaStatus(p) {
    if (p.estado === "ANULADA") return "ANULADA";
    const days = getDaysUntilDate(p.finVigencia);
    if (days !== null && days < 0) return "VENCIDA";
    return "VIGENTE";
}

function getCompaniaStats(companiaName) {
    const polizas = DB.getPolizas().filter(p => p.compania === companiaName);
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    const hace30Dias = new Date(hoy);
    hace30Dias.setDate(hace30Dias.getDate() - 30);

    let vigentes = 0;
    let anuladasUltimos30 = 0;
    let anuladasTotal = 0;

    polizas.forEach(p => {
        const st = getPolizaVigenciaStatus(p);
        if (st === "ANULADA") {
            anuladasTotal++;
            const fAnul = p.fechaAnulacion || p.finVigencia || "";
            if (fAnul) {
                const parts = fAnul.split("-").map(Number);
                if (parts.length === 3) {
                    const dAnul = new Date(parts[0], parts[1] - 1, parts[2]);
                    if (dAnul >= hace30Dias && dAnul <= new Date(hoy.getTime() + 86400000)) {
                        anuladasUltimos30++;
                    }
                }
            }
        } else if (st === "VIGENTE") {
            vigentes++;
        }
    });

    return { vigentes, anuladasUltimos30, anuladasTotal, totalCargadas: polizas.length };
}

function toggleSecretInputVisibility(inputId, btnEl) {
    const inp = document.getElementById(inputId);
    if (!inp) return;
    const show = inp.type === "password";
    inp.type = show ? "text" : "password";
    if (btnEl) {
        btnEl.innerHTML = show ? `<i class="fa-solid fa-eye-slash"></i>` : `<i class="fa-solid fa-eye"></i>`;
    }
}

function normalizeUrl(url) {
    const u = String(url || "").trim();
    if (!u) return "";
    if (/^https?:\/\//i.test(u)) return u;
    return `https://${u}`;
}

function onStickyDragStart(ev, noteId) {
    draggedStickyNoteId = noteId;
    if (ev.dataTransfer) {
        ev.dataTransfer.effectAllowed = "move";
        ev.dataTransfer.setData("text/plain", noteId);
    }
    ev.currentTarget.classList.add("dragging");
}

function onStickyDragOver(ev) {
    ev.preventDefault();
    if (ev.dataTransfer) ev.dataTransfer.dropEffect = "move";
    ev.currentTarget.classList.add("drag-over");
}

function onStickyDragLeave(ev) {
    ev.currentTarget.classList.remove("drag-over");
}

function onStickyDrop(ev, compName, targetNoteId) {
    ev.preventDefault();
    ev.currentTarget.classList.remove("drag-over");
    const sourceId = draggedStickyNoteId || (ev.dataTransfer && ev.dataTransfer.getData("text/plain"));
    draggedStickyNoteId = null;
    if (!sourceId || sourceId === targetNoteId) return;

    const meta = DB.getCompaniasMetaMap()[compName] || defaultCompanyMeta(compName);
    const notas = [...meta.notasRankeadas];
    const fromIdx = notas.findIndex(n => n.id === sourceId);
    const toIdx = notas.findIndex(n => n.id === targetNoteId);
    if (fromIdx === -1 || toIdx === -1) return;

    const temp = notas[fromIdx];
    notas[fromIdx] = notas[toIdx];
    notas[toIdx] = temp;

    meta.notasRankeadas = notas;
    DB.saveCompaniaMeta(compName, meta);
    renderCompaniasWorkspace();
}

function onStickyDragEnd(ev) {
    draggedStickyNoteId = null;
    ev.currentTarget.classList.remove("dragging");
    document.querySelectorAll(".sticky-note-card.drag-over").forEach(el => el.classList.remove("drag-over"));
}

function renderCompaniasWorkspace() {
    const listEl = document.getElementById("companias-cards-list");
    const panelEl = document.getElementById("compania-detail-panel");
    if (!listEl || !panelEl) return;

    const companias = DB.getCompanias();
    const metaMap = DB.getCompaniasMetaMap();

    if (!selectedCompaniaView || !companias.includes(selectedCompaniaView)) {
        selectedCompaniaView = companias[0] || null;
    }

    listEl.innerHTML = "";
    if (companias.length === 0) {
        listEl.innerHTML = `<p class="muted-text">No hay compañías registradas.</p>`;
        panelEl.innerHTML = `<p class="muted-text">Agregá una compañía para comenzar.</p>`;
        return;
    }

    companias.forEach(comp => {
        const stats = getCompaniaStats(comp);
        const meta = metaMap[comp];
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `compania-card-btn ${selectedCompaniaView === comp ? "active" : ""}`;
        btn.onclick = () => {
            selectedCompaniaView = comp;
            draftExtraLinksCompania = [];
            renderCompaniasWorkspace();
        };
        btn.innerHTML = `
            <div>
                <div style="font-weight:700; font-size:0.86rem;">${escapeHtml(comp)}</div>
                <div class="muted-text" style="font-size:0.72rem;">
                    CUIT: ${meta.cuit ? `<strong>${escapeHtml(meta.cuit)}</strong>` : "Sin CUIT"} • PAS: ${meta.codigoPas ? `<strong>${escapeHtml(meta.codigoPas)}</strong>` : "S/C"}
                </div>
            </div>
            <span class="badge badge-auto">${stats.vigentes} vig.</span>
        `;
        listEl.appendChild(btn);
    });

    const activeComp = selectedCompaniaView;
    const meta = metaMap[activeComp];
    const stats = getCompaniaStats(activeComp);
    const catComp = CATALOGO_COMPANIAS.find(c => normalizeSearchText(c.nombre) === normalizeSearchText(activeComp));
    const portalHref = normalizeUrl(meta.portalLink);
    const webHref = normalizeUrl(meta.web) || (catComp ? normalizeUrl(catComp.web) : null);

    const savedLinksHtml = meta.linksInteres.length > 0
        ? meta.linksInteres.map(l => {
            const href = normalizeUrl(l.url);
            return `
                <div class="link-item-row">
                    <div>
                        <strong><i class="fa-solid fa-link"></i> ${escapeHtml(l.titulo)}</strong>
                        <div class="muted-text" style="font-size:0.72rem; word-break:break-all;">${escapeHtml(href)}</div>
                    </div>
                    <div class="actions-cell">
                        <a href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer" class="btn-primary btn-xs" style="text-decoration:none;">
                            <i class="fa-solid fa-arrow-up-right-from-square"></i> Abrir
                        </a>
                        <button type="button" class="btn-outline-xs" style="color:#ef4444; border-color:#fecaca;" onclick="eliminarLinkInteres('${escapeAttr(activeComp)}', '${l.id}')">
                            <i class="fa-solid fa-trash"></i>
                        </button>
                    </div>
                </div>
            `;
        }).join("")
        : `<p class="muted-text">No hay links adicionales guardados todavía.</p>`;

    const extraDraftHtml = draftExtraLinksCompania.map((item, idx) => `
        <div class="inline-form" style="margin-bottom:0.45rem;">
            <input type="text" id="extra-link-url-${idx}" value="${escapeAttr(item.url)}" placeholder="Pegar link aquí (https://...)" oninput="syncDraftExtraLink(${idx})">
            <input type="text" id="extra-link-ref-${idx}" value="${escapeAttr(item.titulo)}" placeholder="Referencia (Ej: Cobranzas, mesa de ayuda, etc.)" oninput="syncDraftExtraLink(${idx})">
            <button type="button" class="btn-secondary btn-xs" onclick="guardarDraftExtraLink('${escapeAttr(activeComp)}', ${idx})">
                <i class="fa-solid fa-check"></i> Guardar link
            </button>
            <button type="button" class="btn-outline-xs" style="color:#ef4444; border-color:#fecaca;" onclick="quitarDraftExtraLink(${idx})">
                <i class="fa-solid fa-xmark"></i>
            </button>
        </div>
    `).join("");

    const notasHtml = meta.notasRankeadas.length > 0
        ? `<div class="sticky-notes-grid">${meta.notasRankeadas.map((n, idx) => {
            const cIdx = typeof n.colorIdx === "number" ? (n.colorIdx % 5) : (idx % 5);
            return `
                <div class="sticky-note-card sticky-color-${cIdx}"
                     draggable="true"
                     ondragstart="onStickyDragStart(event, '${n.id}')"
                     ondragover="onStickyDragOver(event)"
                     ondragleave="onStickyDragLeave(event)"
                     ondrop="onStickyDrop(event, '${escapeAttr(activeComp)}', '${n.id}')"
                     ondragend="onStickyDragEnd(event)"
                     title="Arrastrá para intercambiar lugar">
                    <i class="fa-solid fa-grip-vertical sticky-drag-grip"></i>
                    <span class="sticky-note-text">${escapeHtml(n.texto)}</span>
                    <button type="button" class="sticky-close-x" onclick="event.stopPropagation(); eliminarNotaRank('${escapeAttr(activeComp)}', '${n.id}')" title="Eliminar">×</button>
                </div>
            `;
        }).join("")}</div>`
        : `<p class="muted-text">Aún no pegaste papelitos de notas para esta compañía.</p>`;

    const materialesHtml = meta.materiales.length > 0
        ? meta.materiales.map(m => `
            <div class="material-item">
                <div>
                    <strong><i class="fa-regular fa-file-lines"></i> ${escapeHtml(m.nombre)}</strong>
                    <div class="muted-text" style="font-size:0.72rem;">Subido: ${formatDate(m.fecha)} ${m.tamano ? `• ${escapeHtml(m.tamano)}` : ""}</div>
                </div>
                <div class="actions-cell">
                    ${m.dataUrl ? `
                        <button type="button" class="btn-outline-dark btn-xs" onclick="openFilePreview('${escapeAttr(m.nombre)}', '${escapeAttr(m.dataUrl)}', '${escapeAttr(m.tipo || "")}', '${escapeAttr(m.nombre)}')">
                            <i class="fa-solid fa-eye"></i> Ver
                        </button>
                        <a class="btn-primary btn-xs" style="text-decoration:none;" href="${m.dataUrl}" download="${escapeAttr(m.nombre)}">
                            <i class="fa-solid fa-download"></i> Bajar
                        </a>
                    ` : ""}
                    <button type="button" class="btn-outline-xs" style="color:#ef4444; border-color:#fecaca;" onclick="eliminarMaterialCompania('${escapeAttr(activeComp)}', '${m.id}')">
                        <i class="fa-solid fa-trash"></i>
                    </button>
                </div>
            </div>
        `).join("")
        : `<p class="muted-text">No hay formularios o manuales de suscripción subidos para esta compañía.</p>`;

    panelEl.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; gap:0.5rem; flex-wrap:wrap;">
            <div>
                <h3 style="font-size:1.1rem; color:var(--primary);">${escapeHtml(activeComp)}</h3>
                <span class="muted-text">
                    CUIT para facturar: <strong>${meta.cuit ? escapeHtml(meta.cuit) : "No cargado"}</strong> • Código PAS: <strong>${meta.codigoPas ? escapeHtml(meta.codigoPas) : "No cargado"}</strong>
                </span>
            </div>
            <div class="actions-cell">
                ${webHref ? `<a href="${escapeAttr(webHref)}" target="_blank" rel="noopener noreferrer" class="btn-secondary btn-xs" style="text-decoration:none;" title="Web principal de la compañía">
                    <i class="fa-solid fa-globe"></i> Web
                </a>` : ""}
                <button type="button" class="btn-secondary btn-xs" onclick="openComisionesForCompany('${escapeAttr(activeComp)}')">
                    <i class="fa-solid fa-coins"></i> Comisiones
                </button>
                <button type="button" class="btn-outline-dark btn-xs" onclick="selectCompanyFilter('${escapeAttr(activeComp)}'); switchMainTab('polizas');">
                    <i class="fa-solid fa-filter"></i> Ver pólizas
                </button>
                ${companias.length > 1 ? `<button type="button" class="btn-outline-xs" style="color:#ef4444; border-color:#fecaca;" onclick="eliminarCompania('${escapeAttr(activeComp)}')">
                    <i class="fa-solid fa-trash"></i> Eliminar
                </button>` : ""}
            </div>
        </div>

        <div class="stats-row">
            <div class="stat-box">
                <div class="stat-num">${stats.vigentes}</div>
                <div class="stat-label">Pólizas vigentes en la compañía</div>
            </div>
            <div class="stat-box stat-danger">
                <div class="stat-num">${stats.anuladasUltimos30}</div>
                <div class="stat-label">Anuladas en los últimos 30 días</div>
            </div>
            <div class="stat-box">
                <div class="stat-num">${stats.anuladasTotal}</div>
                <div class="stat-label">Anuladas históricas registradas</div>
            </div>
        </div>

        <div class="comp-section-block" style="margin-top:0.4rem; padding-top:0.6rem; background:#f0fdf4; border:1px solid #bbf7d0; border-radius:8px; padding:0.75rem 0.9rem;">
            <h4 style="color:#166534; margin-bottom:0.45rem;"><i class="fa-solid fa-landmark"></i> Datos Bancarios para Transferencias de Clientes</h4>
            <div class="form-grid">
                <div class="input-group" style="margin-bottom:0;">
                    <label>Banco / Titular / Alias de referencia</label>
                    <input type="text" id="comp-banco-transf-input" value="${escapeAttr(meta.bancoTransferencia || "")}" placeholder="Ej: Banco Nación / Cta. Recaudadora">
                </div>
                <div class="input-group" style="margin-bottom:0;">
                    <label>CBU para transferir (22 dígitos)</label>
                    <div class="secret-field-row">
                        <input type="text" id="comp-cbu-transf-input" value="${escapeAttr(meta.cbuTransferencia || "")}" placeholder="Ingrese el CBU donde transfieren los clientes">
                        <button type="button" class="btn-outline-dark btn-xs" onclick="copyTextValue(document.getElementById('comp-cbu-transf-input')?.value || '', this)" title="Copiar CBU">
                            <i class="fa-regular fa-copy"></i> Copiar
                        </button>
                    </div>
                </div>
            </div>
        </div>

        <div class="comp-section-block" style="margin-top:0.75rem; padding-top:0.75rem;">
            <h4><i class="fa-solid fa-phone-volume"></i> Teléfonos 0800 de la Compañía</h4>
            <div class="form-grid" style="grid-template-columns: repeat(3, 1fr);">
                <div class="input-group">
                    <label>0800 Atención al Asegurado</label>
                    <input type="text" id="comp-0800-atencion-input" value="${escapeAttr(meta.telAtencion || "")}" placeholder="Ej: 0800-...">
                </div>
                <div class="input-group">
                    <label>0800 Siniestros</label>
                    <input type="text" id="comp-0800-siniestros-input" value="${escapeAttr(meta.telSiniestros || "")}" placeholder="Ej: 0800-...">
                </div>
                <div class="input-group">
                    <label>0800 Grúa</label>
                    <input type="text" id="comp-0800-grua-input" value="${escapeAttr(meta.telGrua || "")}" placeholder="Ej: 0800-...">
                </div>
            </div>
        </div>

        <div class="comp-section-block">
            <h4><i class="fa-solid fa-key"></i> Datos de Facturación y Credenciales del Portal PAS</h4>
            <div class="form-grid">
                <div class="input-group">
                    <label>CUIT de la Compañía (para facturar)</label>
                    <input type="text" id="comp-cuit-input" value="${escapeAttr(meta.cuit || (catComp ? catComp.cuit : "") || "")}" placeholder="Ej: 30-50000000-7">
                </div>
                <div class="input-group">
                    <label>Código de PAS</label>
                    <input type="text" id="comp-codigo-pas-input" value="${escapeAttr(meta.codigoPas || "")}" placeholder="Código de productor / organizador">
                </div>
                <div class="input-group">
                    <label>Usuario del Portal PAS</label>
                    <div class="secret-field-row">
                        <input type="password" id="comp-portal-user-input" value="${escapeAttr(meta.portalUsuario || "")}" placeholder="Usuario del portal">
                        <button type="button" class="eye-btn" onclick="toggleSecretInputVisibility('comp-portal-user-input', this)" title="Mostrar / ocultar usuario">
                            <i class="fa-solid fa-eye"></i>
                        </button>
                    </div>
                </div>
                <div class="input-group">
                    <label>Contraseña del Portal PAS</label>
                    <div class="secret-field-row">
                        <input type="password" id="comp-portal-pass-input" value="${escapeAttr(meta.portalPassword || "")}" placeholder="Contraseña del portal">
                        <button type="button" class="eye-btn" onclick="toggleSecretInputVisibility('comp-portal-pass-input', this)" title="Mostrar / ocultar contraseña">
                            <i class="fa-solid fa-eye"></i>
                        </button>
                    </div>
                </div>
                <div class="input-group full-col">
                    <label>Web principal de la compañía</label>
                    <div class="inline-form">
                        <input type="text" id="comp-web-input" value="${escapeAttr(meta.web || (catComp ? catComp.web : "") || "")}" placeholder="https://www.compania.com.ar">
                        ${webHref ? `<a href="${escapeAttr(webHref)}" target="_blank" rel="noopener noreferrer" class="btn-secondary btn-xs" style="text-decoration:none; align-items:center;">
                            <i class="fa-solid fa-arrow-up-right-from-square"></i> Ir a la web
                        </a>` : ""}
                    </div>
                </div>
                <div class="input-group full-col">
                    <label>Link de acceso directo al Portal de Productores</label>
                    <div class="inline-form">
                        <input type="text" id="comp-portal-link-input" value="${escapeAttr(meta.portalLink || "")}" placeholder="https://portalproductores.compania.com">
                        ${portalHref ? `<a href="${escapeAttr(portalHref)}" target="_blank" rel="noopener noreferrer" class="btn-secondary btn-xs" style="text-decoration:none; align-items:center;">
                            <i class="fa-solid fa-arrow-up-right-from-square"></i> Ir al Portal
                        </a>` : ""}
                    </div>
                    <div style="margin-top:0.45rem;">
                        <button type="button" class="btn-outline-dark btn-xs" onclick="agregarSlotLinkCompania()">
                            <i class="fa-solid fa-plus"></i> Agregar otro link
                        </button>
                    </div>
                </div>
            </div>

            ${extraDraftHtml ? `<div style="margin-top:0.5rem;">${extraDraftHtml}</div>` : ""}

            <div style="margin-top:0.6rem;">
                <button type="button" class="btn-primary btn-xs" onclick="guardarDatosCompania('${escapeAttr(activeComp)}')">
                    <i class="fa-solid fa-floppy-disk"></i> Guardar Datos de Compañía
                </button>
            </div>
        </div>

        <div class="comp-section-block">
            <h4><i class="fa-solid fa-link"></i> Accesos y Referencias Guardadas</h4>
            <div>${savedLinksHtml}</div>
        </div>

        <div class="comp-section-block">
            <h4><i class="fa-solid fa-note-sticky"></i> Papelitos de Notas <span class="muted-text" style="font-weight:400;">(Arrastrá para intercambiar lugar)</span></h4>
            <div class="inline-form" style="margin-bottom:0.65rem;">
                <input type="text" id="comp-nueva-nota-input" placeholder='Pegar un papelito: ej. "Uber" o "Mejor costo en autos"...'>
                <button type="button" class="btn-secondary btn-xs" onclick="agregarNotaRank('${escapeAttr(activeComp)}')">
                    <i class="fa-solid fa-plus"></i> Pegar Nota
                </button>
            </div>
            <div>${notasHtml}</div>
        </div>

        <div class="comp-section-block">
            <h4><i class="fa-solid fa-folder-open"></i> Material de la Compañía (Formularios, Manuales de Suscripción, etc.)</h4>
            <div class="inline-form" style="margin-bottom:0.6rem;">
                <input type="file" id="comp-material-file" style="font-size:0.78rem;">
                <button type="button" class="btn-primary btn-xs" onclick="subirMaterialCompania('${escapeAttr(activeComp)}')">
                    <i class="fa-solid fa-upload"></i> Subir Material
                </button>
            </div>
            <div>${materialesHtml}</div>
        </div>
    `;
}

function agregarSlotLinkCompania() {
    draftExtraLinksCompania.push({ id: nextUid("DLK"), titulo: "", url: "" });
    renderCompaniasWorkspace();
}

function syncDraftExtraLink(idx) {
    if (!draftExtraLinksCompania[idx]) return;
    draftExtraLinksCompania[idx].url = document.getElementById(`extra-link-url-${idx}`)?.value || "";
    draftExtraLinksCompania[idx].titulo = document.getElementById(`extra-link-ref-${idx}`)?.value || "";
}

function quitarDraftExtraLink(idx) {
    draftExtraLinksCompania.splice(idx, 1);
    renderCompaniasWorkspace();
}

function guardarDraftExtraLink(compName, idx) {
    syncDraftExtraLink(idx);
    const item = draftExtraLinksCompania[idx];
    if (!item || !item.url.trim()) {
        alert("Pegá un link antes de guardar.");
        return;
    }
    const meta = DB.getCompaniasMetaMap()[compName] || defaultCompanyMeta(compName);
    meta.linksInteres.push({
        id: nextUid("LINK"),
        titulo: item.titulo.trim() || "Acceso directo",
        url: normalizeUrl(item.url.trim())
    });
    DB.saveCompaniaMeta(compName, meta);
    draftExtraLinksCompania.splice(idx, 1);
    renderCompaniasWorkspace();
}

function guardarDatosCompania(compName) {
    const meta = DB.getCompaniasMetaMap()[compName] || defaultCompanyMeta(compName);
    meta.cuit = document.getElementById("comp-cuit-input")?.value.trim() || "";
    meta.web = document.getElementById("comp-web-input")?.value.trim() || "";
    meta.codigoPas = document.getElementById("comp-codigo-pas-input")?.value.trim() || "";
    meta.bancoTransferencia = document.getElementById("comp-banco-transf-input")?.value.trim() || "";
    meta.cbuTransferencia = document.getElementById("comp-cbu-transf-input")?.value.trim() || "";
    meta.telAtencion = document.getElementById("comp-0800-atencion-input")?.value.trim() || "";
    meta.telSiniestros = document.getElementById("comp-0800-siniestros-input")?.value.trim() || "";
    meta.telGrua = document.getElementById("comp-0800-grua-input")?.value.trim() || "";
    meta.portalUsuario = document.getElementById("comp-portal-user-input")?.value || "";
    meta.portalPassword = document.getElementById("comp-portal-pass-input")?.value || "";
    meta.portalLink = document.getElementById("comp-portal-link-input")?.value.trim() || "";

    draftExtraLinksCompania.forEach((d, idx) => {
        const u = (document.getElementById(`extra-link-url-${idx}`)?.value || d.url || "").trim();
        const r = (document.getElementById(`extra-link-ref-${idx}`)?.value || d.titulo || "").trim();
        if (u) {
            meta.linksInteres.push({
                id: nextUid("LINK"),
                titulo: r || "Acceso directo",
                url: normalizeUrl(u)
            });
        }
    });
    draftExtraLinksCompania = [];

    DB.saveCompaniaMeta(compName, meta);
    renderCompaniasWorkspace();
    renderComisionesView();
    alert("Datos de la compañía guardados.");
}

function eliminarLinkInteres(compName, linkId) {
    const meta = DB.getCompaniasMetaMap()[compName] || defaultCompanyMeta(compName);
    meta.linksInteres = meta.linksInteres.filter(l => l.id !== linkId);
    DB.saveCompaniaMeta(compName, meta);
    renderCompaniasWorkspace();
}

function agregarNotaRank(compName) {
    const input = document.getElementById("comp-nueva-nota-input");
    if (!input) return;
    const texto = input.value.trim();
    if (!texto) return;
    const meta = DB.getCompaniasMetaMap()[compName] || defaultCompanyMeta(compName);
    const colorIdx = meta.notasRankeadas.length % 5;
    meta.notasRankeadas.push({
        id: nextUid("NOTE"),
        texto,
        colorIdx
    });
    DB.saveCompaniaMeta(compName, meta);
    renderCompaniasWorkspace();
}

function eliminarNotaRank(compName, noteId) {
    const meta = DB.getCompaniasMetaMap()[compName] || defaultCompanyMeta(compName);
    meta.notasRankeadas = meta.notasRankeadas.filter(n => n.id !== noteId);
    DB.saveCompaniaMeta(compName, meta);
    renderCompaniasWorkspace();
}

function subirMaterialCompania(compName) {
    const fileInput = document.getElementById("comp-material-file");
    if (!fileInput || !fileInput.files.length) {
        alert("Seleccioná un archivo (formulario, manual de suscripción, PDF, Excel, etc.).");
        return;
    }
    const file = fileInput.files[0];
    const maxBytes = 2.5 * 1024 * 1024;
    const todayStr = getTodayIsoLocal();
    const sizeLabel = file.size < 1024 * 1024
        ? `${Math.max(1, Math.round(file.size / 1024))} KB`
        : `${(file.size / (1024 * 1024)).toFixed(1)} MB`;

    const meta = DB.getCompaniasMetaMap()[compName] || defaultCompanyMeta(compName);

    if (file.size <= maxBytes) {
        const reader = new FileReader();
        reader.onload = function (evt) {
            meta.materiales.unshift({
                id: nextUid("MAT"),
                nombre: file.name,
                tipo: file.type || "archivo",
                tamano: sizeLabel,
                fecha: todayStr,
                dataUrl: evt.target.result
            });
            DB.saveCompaniaMeta(compName, meta);
            renderCompaniasWorkspace();
        };
        reader.readAsDataURL(file);
    } else {
        meta.materiales.unshift({
            id: nextUid("MAT"),
            nombre: file.name,
            tipo: file.type || "archivo",
            tamano: `${sizeLabel} (referencia)`,
            fecha: todayStr,
            dataUrl: ""
        });
        DB.saveCompaniaMeta(compName, meta);
        alert("El archivo supera 2.5 MB para almacenamiento local directo; se guardó el registro de referencia en la compañía.");
        renderCompaniasWorkspace();
    }
}

function eliminarMaterialCompania(compName, matId) {
    const meta = DB.getCompaniasMetaMap()[compName] || defaultCompanyMeta(compName);
    meta.materiales = meta.materiales.filter(m => m.id !== matId);
    DB.saveCompaniaMeta(compName, meta);
    renderCompaniasWorkspace();
}

// ==========================================
// 3D. COMISIONES MENSUALES
// ==========================================
function openComisionesForCompany(compName) {
    switchMainTab("comisiones");
    const sel = document.getElementById("comision-compania-select");
    if (sel && compName) {
        sel.value = compName;
        renderComisionesView();
    }
}

function populateComisionesSelectors() {
    const compSel = document.getElementById("comision-compania-select");
    const yearSel = document.getElementById("comision-anio-select");
    if (!compSel || !yearSel) return;

    const comps = DB.getCompanias();
    const prevComp = compSel.value;
    compSel.innerHTML = "";
    comps.forEach(c => {
        const opt = document.createElement("option");
        opt.value = c;
        opt.textContent = c;
        if (c === prevComp) opt.selected = true;
        compSel.appendChild(opt);
    });

    const maxYear = Math.max(2027, new Date().getFullYear());
    const years = [];
    for (let y = 2026; y <= maxYear; y++) {
        years.push(y);
    }

    const prevYear = yearSel.value;
    yearSel.innerHTML = "";
    years.forEach(y => {
        const opt = document.createElement("option");
        opt.value = String(y);
        opt.textContent = String(y);
        if (String(y) === prevYear) opt.selected = true;
        yearSel.appendChild(opt);
    });
    if (!yearSel.value && years.length > 0) {
        yearSel.value = String(years[0]);
    }
}

function formatMoneyARS(val) {
    const num = Number(val);
    if (!Number.isFinite(num) || (num === 0 && (val === "" || val === null || val === undefined))) return "-";
    return num.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 });
}

function renderComisionesView() {
    const tbody = document.getElementById("comisiones-tbody");
    const compSel = document.getElementById("comision-compania-select");
    const yearSel = document.getElementById("comision-anio-select");
    const banner = document.getElementById("comision-cuit-banner");
    const summaryRow = document.getElementById("comisiones-summary-row");
    if (!tbody || !compSel || !yearSel) return;

    const comp = compSel.value || DB.getCompanias()[0] || "";
    const year = yearSel.value || "2026";
    const meta = DB.getCompaniasMetaMap()[comp];
    const catCompCom = CATALOGO_COMPANIAS.find(c => normalizeSearchText(c.nombre) === normalizeSearchText(comp));
    const cuitDisp = (meta && meta.cuit) || (catCompCom ? catCompCom.cuit : "");

    if (banner) {
        banner.innerHTML = cuitDisp
            ? `Facturar a <strong>${escapeHtml(comp)}</strong> — CUIT: <strong>${escapeHtml(cuitDisp)}</strong>`
            : `Compañía: <strong>${escapeHtml(comp)}</strong> — <span style="color:#d97706;">Sin CUIT cargado</span>`;
    }

    const allComs = DB.getComisiones();
    if (!allComs[comp]) allComs[comp] = {};
    if (!allComs[comp][year]) allComs[comp][year] = {};
    const yearData = allComs[comp][year];

    let totalAnual = 0;
    let mesesEnviados = 0;

    for (let m = 0; m < 12; m++) {
        const entry = yearData[m] || {};
        const monto = parseFloat(entry.monto);
        if (Number.isFinite(monto) && monto > 0) {
            totalAnual += monto;
        }
        if (entry.enviada) mesesEnviados++;
    }

    if (summaryRow) {
        summaryRow.innerHTML = `
            <div class="stat-box">
                <div class="stat-num">${mesesEnviados} / 12</div>
                <div class="stat-label">Meses marcados como "Enviada" en ${year}</div>
            </div>
            <div class="stat-box">
                <div class="stat-num" style="font-size:1.15rem;">${formatMoneyARS(totalAnual)}</div>
                <div class="stat-label">Total facturado acumulado en ${year}</div>
            </div>
            <div class="stat-box">
                <div class="stat-num" style="font-size:1.05rem;">${cuitDisp ? escapeHtml(cuitDisp) : "Sin CUIT"}</div>
                <div class="stat-label">CUIT de facturación (${escapeHtml(comp)})</div>
            </div>
        `;
    }

    tbody.innerHTML = "";
    for (let m = 0; m < 12; m++) {
        const entry = yearData[m] || { enviada: false, fechaEnvio: "", monto: "", nota: "" };
        const nFact = Array.isArray(entry.facturas) ? entry.facturas.length : 0;
        const montoActual = entry.monto !== "" && entry.monto !== undefined ? parseFloat(entry.monto) : null;

        let prevEntry = null;
        if (m > 0) {
            prevEntry = (yearData[m - 1]) || null;
        } else {
            const prevYear = String(Number(year) - 1);
            prevEntry = (allComs[comp] && allComs[comp][prevYear] && allComs[comp][prevYear][11]) || null;
        }
        const montoPrev = prevEntry && prevEntry.monto !== "" && prevEntry.monto !== undefined ? parseFloat(prevEntry.monto) : null;

        let compHtml = `<span class="muted-text">Sin dato anterior</span>`;
        if (montoActual !== null && Number.isFinite(montoActual) && montoPrev !== null && Number.isFinite(montoPrev) && montoPrev > 0) {
            const diff = montoActual - montoPrev;
            const pct = ((diff / montoPrev) * 100).toFixed(1);
            if (diff >= 0) {
                compHtml = `<span class="badge badge-auto"><i class="fa-solid fa-arrow-trend-up"></i> +${formatMoneyARS(diff)} (+${pct}%)</span>`;
            } else {
                compHtml = `<span class="badge badge-manual"><i class="fa-solid fa-arrow-trend-down"></i> ${formatMoneyARS(diff)} (${pct}%)</span>`;
            }
        } else if (montoActual !== null && Number.isFinite(montoActual)) {
            compHtml = `<span class="muted-text">Primer registro</span>`;
        }

        const estadoBtnHtml = entry.enviada
            ? `
                <button type="button" class="btn-secondary btn-xs" onclick="cancelarEnvioComision('${escapeAttr(comp)}', '${year}', ${m})" title="Hacé clic para cancelar el envío y volver a Pendiente">
                    <i class="fa-solid fa-check"></i> Enviada
                </button>
                <button type="button" class="btn-outline-xs" style="color:#b91c1c; border-color:#fecaca;" onclick="cancelarEnvioComision('${escapeAttr(comp)}', '${year}', ${m})" title="Cancelar envío">
                    <i class="fa-solid fa-xmark"></i> Cancelar envío
                </button>
            `
            : `
                <button type="button" class="btn-neutral-send btn-xs" onclick="marcarEnviadaComision('${escapeAttr(comp)}', '${year}', ${m})">
                    <i class="fa-solid fa-paper-plane"></i> Enviar
                </button>
            `;

        const tr = document.createElement("tr");
        tr.innerHTML = `
            <td><strong>${MESES_NOMBRE[m]} ${year}</strong></td>
            <td>
                ${entry.enviada
                    ? `<span class="badge badge-auto"><i class="fa-solid fa-check"></i> Enviada</span>`
                    : `<span class="badge badge-warn">Pendiente</span>`}
            </td>
            <td>${entry.fechaEnvio ? `<strong>${escapeHtml(entry.fechaEnvio)}</strong>` : `<span class="muted-text">-</span>`}</td>
            <td>
                <input type="number" step="0.01" min="0" id="com-monto-${m}" value="${escapeAttr(entry.monto ?? "")}" placeholder="0.00" style="width:125px; padding:0.35rem 0.5rem; border:1px solid #cbd5e1; border-radius:6px; font-size:0.8rem;">
            </td>
            <td>${compHtml}</td>
            <td>
                <input type="text" id="com-nota-${m}" value="${escapeAttr(entry.nota || "")}" placeholder="Nota / N° factura..." style="width:150px; padding:0.35rem 0.5rem; border:1px solid #cbd5e1; border-radius:6px; font-size:0.8rem;">
            </td>
            <td>
                <div class="actions-cell">
                    ${estadoBtnHtml}
                    <button type="button" class="btn-outline-dark btn-xs" onclick="openFacturasComision('${escapeAttr(comp)}', '${year}', ${m})" title="Facturas adjuntas del período">
                        <i class="fa-solid fa-paperclip"></i>${nFact > 0 ? ` ${nFact}` : ""}
                    </button>
                    <button type="button" class="btn-outline-dark btn-xs" onclick="guardarFilaComision('${escapeAttr(comp)}', '${year}', ${m})" title="Guardar">
                        <i class="fa-solid fa-floppy-disk"></i>
                    </button>
                </div>
            </td>
        `;
        tbody.appendChild(tr);
    }
}

function guardarFilaComision(comp, year, monthIdx, forceEnviada = null) {
    const montoVal = document.getElementById(`com-monto-${monthIdx}`)?.value ?? "";
    const notaVal = document.getElementById(`com-nota-${monthIdx}`)?.value.trim() ?? "";

    const allComs = DB.getComisiones();
    if (!allComs[comp]) allComs[comp] = {};
    if (!allComs[comp][year]) allComs[comp][year] = {};

    const prev = allComs[comp][year][monthIdx] || {};
    const enviada = forceEnviada !== null ? forceEnviada : !!prev.enviada;
    let fechaEnvio = prev.fechaEnvio || "";
    if (forceEnviada === true) {
        fechaEnvio = formatNowDateTime();
    } else if (forceEnviada === false) {
        fechaEnvio = "";
    }

    allComs[comp][year][monthIdx] = {
        enviada,
        fechaEnvio,
        monto: montoVal,
        nota: notaVal,
        facturas: Array.isArray(prev.facturas) ? prev.facturas : []
    };

    DB.saveAllComisiones(allComs);
    renderComisionesView();
}

function marcarEnviadaComision(comp, year, monthIdx) {
    guardarFilaComision(comp, year, monthIdx, true);
    pushNotification({
        eventKey: `COM_ENV_${comp}_${year}_${monthIdx}_${Date.now()}`,
        tipo: "Comisiones",
        mensaje: `Marcó como "Enviada" la comisión de ${comp} (${MESES_NOMBRE[monthIdx]} ${year}).`
    });
    renderNotificationBell();
}

function cancelarEnvioComision(comp, year, monthIdx) {
    guardarFilaComision(comp, year, monthIdx, false);
}

// --- Facturas adjuntas por período de comisión ---
let comisionFacturasTarget = null;

function getComisionEntryFacturas(comp, year, monthIdx) {
    const allComs = DB.getComisiones();
    const entry = allComs[comp] && allComs[comp][year] && allComs[comp][year][monthIdx];
    return Array.isArray(entry && entry.facturas) ? entry.facturas : [];
}

function openFacturasComision(comp, year, monthIdx) {
    comisionFacturasTarget = { comp, year, monthIdx };
    const titulo = document.getElementById("facturas-comision-titulo");
    if (titulo) titulo.textContent = `Facturas — ${comp} (${MESES_NOMBRE[monthIdx]} ${year})`;
    renderFacturasComision();
    openModal("modal-facturas-comision");
}

function renderFacturasComision() {
    const listEl = document.getElementById("facturas-comision-list");
    if (!listEl || !comisionFacturasTarget) return;
    const facturas = getComisionEntryFacturas(comisionFacturasTarget.comp, comisionFacturasTarget.year, comisionFacturasTarget.monthIdx);

    if (facturas.length === 0) {
        listEl.innerHTML = `<p class="muted-text">Todavía no hay facturas adjuntas para este período.</p>`;
        return;
    }

    listEl.innerHTML = facturas.map(f => `
        <div class="material-item">
            <div>
                <strong><i class="fa-regular fa-file-lines"></i> ${escapeHtml(f.nombre)}</strong>
                <div class="muted-text" style="font-size:0.72rem;">Adjuntada: ${formatDate(f.fecha)} ${f.tamano ? `• ${escapeHtml(f.tamano)}` : ""}</div>
            </div>
            <div class="actions-cell">
                ${f.dataUrl ? `
                    <button type="button" class="btn-outline-dark btn-xs" onclick="openFilePreview('${escapeAttr(f.nombre)}', '${escapeAttr(f.dataUrl)}', '${escapeAttr(f.tipo || "")}', '${escapeAttr(f.nombre)}')">
                        <i class="fa-solid fa-eye"></i> Ver
                    </button>
                    <a href="${f.dataUrl}" download="${escapeAttr(f.nombre)}" class="btn-primary btn-xs" style="text-decoration:none;">
                        <i class="fa-solid fa-download"></i> Bajar
                    </a>
                ` : `<span class="muted-text">Sin archivo</span>`}
                <button type="button" class="btn-outline-xs" style="color:#ef4444; border-color:#fecaca;" onclick="eliminarFacturaComision('${f.id}')">
                    <i class="fa-solid fa-trash"></i>
                </button>
            </div>
        </div>
    `).join("");
}

function subirFacturaComision() {
    const fileInp = document.getElementById("factura-comision-file");
    if (!fileInp || !fileInp.files.length || !comisionFacturasTarget) {
        alert("Seleccioná una factura para adjuntar (imagen o PDF).");
        return;
    }

    const file = fileInp.files[0];
    const maxBytes = 2.5 * 1024 * 1024;
    const todayStr = getTodayIsoLocal();
    const sizeLabel = file.size < 1024 * 1024
        ? `${Math.max(1, Math.round(file.size / 1024))} KB`
        : `${(file.size / (1024 * 1024)).toFixed(1)} MB`;

    const { comp, year, monthIdx } = comisionFacturasTarget;
    const allComs = DB.getComisiones();
    if (!allComs[comp]) allComs[comp] = {};
    if (!allComs[comp][year]) allComs[comp][year] = {};
    if (!allComs[comp][year][monthIdx]) allComs[comp][year][monthIdx] = { enviada: false, fechaEnvio: "", monto: "", nota: "" };
    if (!Array.isArray(allComs[comp][year][monthIdx].facturas)) allComs[comp][year][monthIdx].facturas = [];

    const finish = (dataUrl) => {
        allComs[comp][year][monthIdx].facturas.unshift({
            id: nextUid("FACT"),
            nombre: file.name,
            tipo: file.type || "archivo",
            tamano: sizeLabel,
            fecha: todayStr,
            dataUrl
        });
        DB.saveAllComisiones(allComs);
        fileInp.value = "";
        renderFacturasComision();
        renderComisionesView();
    };

    if (file.size <= maxBytes) {
        const reader = new FileReader();
        reader.onload = function (evt) { finish(evt.target.result); };
        reader.readAsDataURL(file);
    } else {
        finish("");
        alert("La factura supera 2.5 MB; se guardó solo la referencia (nombre y fecha).");
    }
}

function eliminarFacturaComision(facturaId) {
    if (!comisionFacturasTarget) return;
    const { comp, year, monthIdx } = comisionFacturasTarget;
    const allComs = DB.getComisiones();
    const entry = allComs[comp] && allComs[comp][year] && allComs[comp][year][monthIdx];
    if (entry && Array.isArray(entry.facturas)) {
        entry.facturas = entry.facturas.filter(f => f.id !== facturaId);
        DB.saveAllComisiones(allComs);
    }
    renderFacturasComision();
    renderComisionesView();
}

// ==========================================
// 3E. AGENDA (CALENDARIO GRANDE + EVENTOS + HIPERVÍNCULOS)
// ==========================================
function agendaPrevMonth() {
    agendaCurrentMonth -= 1;
    if (agendaCurrentMonth < 0) {
        agendaCurrentMonth = 11;
        agendaCurrentYear -= 1;
    }
    renderAgendaView();
}

function agendaNextMonth() {
    agendaCurrentMonth += 1;
    if (agendaCurrentMonth > 11) {
        agendaCurrentMonth = 0;
        agendaCurrentYear += 1;
    }
    renderAgendaView();
}

function agendaGoToday() {
    const now = new Date();
    agendaCurrentYear = now.getFullYear();
    agendaCurrentMonth = now.getMonth();
    agendaSelectedDate = getTodayIsoLocal();
    renderAgendaView();
}

function selectAgendaDate(isoDateStr) {
    agendaSelectedDate = isoDateStr;
    renderAgendaView();
}

function openAgendaEventModal(prefillDate = null, eventId = null) {
    const form = document.getElementById("form-agenda-evento");
    if (!form) return;
    form.reset();
    document.getElementById("ag-ev-id").value = "";
    document.getElementById("ag-ev-link").value = "";

    if (eventId) {
        const ev = DB.getAgendaEventos().find(item => item.id === eventId);
        if (ev) {
            document.getElementById("modal-agenda-title").innerHTML = `<i class="fa-solid fa-pen"></i> Editar Evento de Agenda`;
            document.getElementById("ag-ev-id").value = ev.id;
            document.getElementById("ag-ev-fecha").value = ev.fecha || getTodayIsoLocal();
            document.getElementById("ag-ev-hora").value = ev.hora || "";
            document.getElementById("ag-ev-tipo").value = ev.tipo || "Reunión";
            document.getElementById("ag-ev-titulo").value = ev.titulo || "";
            document.getElementById("ag-ev-link").value = ev.link || "";
            document.getElementById("ag-ev-notas").value = ev.notas || "";
        }
    } else {
        document.getElementById("modal-agenda-title").innerHTML = `<i class="fa-solid fa-calendar-plus"></i> Nuevo Evento en Agenda`;
        document.getElementById("ag-ev-fecha").value = prefillDate || agendaSelectedDate || getTodayIsoLocal();
        document.getElementById("ag-ev-tipo").value = "Reunión";
    }

    openModal("modal-agenda-evento");
}

document.getElementById("form-agenda-evento").addEventListener("submit", (e) => {
    e.preventDefault();
    const existingId = document.getElementById("ag-ev-id").value;
    const fecha = document.getElementById("ag-ev-fecha").value;
    const hora = document.getElementById("ag-ev-hora").value;
    const tipo = document.getElementById("ag-ev-tipo").value || "Reunión";
    const titulo = document.getElementById("ag-ev-titulo").value.trim();
    const rawLink = document.getElementById("ag-ev-link").value.trim();
    const link = rawLink ? normalizeUrl(rawLink) : "";
    const notas = document.getElementById("ag-ev-notas").value.trim();

    if (!fecha || !titulo) {
        alert("Completá la fecha y el título del evento.");
        return;
    }

    const evObj = {
        id: existingId || nextUid("AGE"),
        fecha,
        hora,
        tipo,
        titulo,
        link,
        notas
    };

    DB.upsertAgendaEvento(evObj);
    agendaSelectedDate = fecha;

    const parts = fecha.split("-").map(Number);
    if (parts.length === 3) {
        agendaCurrentYear = parts[0];
        agendaCurrentMonth = parts[1] - 1;
    }

    const dismissed = new Set(DB.getDismissedInicioNotices());
    dismissed.delete(`agenda_hoy_${getTodayIsoLocal()}`);
    DB.saveDismissedInicioNotices(Array.from(dismissed));

    closeModal("modal-agenda-evento");
    renderAgendaView();
    syncSystemNotifications();
    renderInicioClosableNotices();
});

function eliminarAgendaEvento(id) {
    if (!confirm("¿Desea eliminar este evento de la agenda?")) return;
    DB.deleteAgendaEvento(id);
    renderAgendaView();
    syncSystemNotifications();
    renderInicioClosableNotices();
}

function getAgendaPillClass(tipo) {
    const t = normalizeSearchText(tipo);
    if (t.includes("reunion")) return "tipo-reunion";
    if (t.includes("fecha") || t.includes("importante") || t.includes("vencimiento")) return "tipo-fecha";
    return "";
}

function renderAgendaLinkBadge(link) {
    const href = normalizeUrl(link);
    if (!href) return "";
    return `
        <div class="agenda-link-row">
            <a href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer" class="agenda-meeting-link" onclick="event.stopPropagation()">
                <i class="fa-solid fa-arrow-up-right-from-square"></i> ${escapeHtml(href)}
            </a>
        </div>
    `;
}

function renderAgendaView() {
    const gridEl = document.getElementById("agenda-calendar-grid");
    const monthTitleEl = document.getElementById("agenda-month-title");
    const todayPillEl = document.getElementById("agenda-today-summary-pill");
    const selLabelEl = document.getElementById("agenda-selected-date-label");
    const selEventsEl = document.getElementById("agenda-selected-day-events");
    const upcomingEl = document.getElementById("agenda-upcoming-events");
    if (!gridEl || !monthTitleEl) return;

    const todayKey = getTodayIsoLocal();
    const allEvents = DB.getAgendaEventos();
    const eventsByDate = new Map();
    allEvents.forEach(ev => {
        if (!ev.fecha) return;
        if (!eventsByDate.has(ev.fecha)) eventsByDate.set(ev.fecha, []);
        eventsByDate.get(ev.fecha).push(ev);
    });

    const hoyEvents = eventsByDate.get(todayKey) || [];
    if (todayPillEl) {
        todayPillEl.textContent = `${hoyEvents.length} evento(s) hoy`;
    }

    monthTitleEl.textContent = `${MESES_NOMBRE[agendaCurrentMonth]} ${agendaCurrentYear}`;

    const firstDayOfMonth = new Date(agendaCurrentYear, agendaCurrentMonth, 1);
    const jsDay = firstDayOfMonth.getDay();
    const mondayOffset = jsDay === 0 ? 6 : jsDay - 1;
    const startCalendarDate = new Date(agendaCurrentYear, agendaCurrentMonth, 1 - mondayOffset);

    let cellsHtml = "";
    for (let i = 0; i < 42; i++) {
        const d = new Date(startCalendarDate.getFullYear(), startCalendarDate.getMonth(), startCalendarDate.getDate() + i);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, "0");
        const dayNum = String(d.getDate()).padStart(2, "0");
        const isoDate = `${y}-${m}-${dayNum}`;

        const isOtherMonth = d.getMonth() !== agendaCurrentMonth;
        const isToday = isoDate === todayKey;
        const isSelected = isoDate === agendaSelectedDate;
        const dayEvs = (eventsByDate.get(isoDate) || []).sort((a, b) =>
            String(a.hora || "99:99").localeCompare(String(b.hora || "99:99"))
        );

        const pillsHtml = dayEvs.slice(0, 3).map(ev => `
            <div class="agenda-event-pill ${getAgendaPillClass(ev.tipo)}" title="${escapeAttr(`${ev.hora ? ev.hora + " - " : ""}${ev.titulo}${ev.link ? " (" + ev.link + ")" : ""}`)}">
                ${ev.hora ? `${escapeHtml(ev.hora)} ` : ""}${ev.link ? `<i class="fa-solid fa-link"></i> ` : ""}${escapeHtml(ev.titulo)}
            </div>
        `).join("");

        const moreHtml = dayEvs.length > 3
            ? `<div class="muted-text" style="font-size:0.66rem; font-weight:700;">+${dayEvs.length - 3} más</div>`
            : "";

        cellsHtml += `
            <div class="agenda-day-cell ${isOtherMonth ? "other-month" : ""} ${isToday ? "is-today" : ""} ${isSelected ? "is-selected" : ""}"
                 onclick="selectAgendaDate('${isoDate}')">
                <div class="agenda-day-top">
                    <div style="display:flex; align-items:center; gap:0.25rem;">
                        <span class="agenda-day-num">${d.getDate()}</span>
                        ${isToday ? `<span class="agenda-today-tag">Hoy</span>` : ""}
                    </div>
                    <button type="button" class="agenda-day-add-mini" onclick="event.stopPropagation(); openAgendaEventModal('${isoDate}')" title="Agregar evento el ${formatDate(isoDate)}">
                        <i class="fa-solid fa-plus"></i>
                    </button>
                </div>
                <div class="agenda-day-events-stack">
                    ${pillsHtml}
                    ${moreHtml}
                </div>
            </div>
        `;
    }
    gridEl.innerHTML = cellsHtml;

    if (selLabelEl) {
        selLabelEl.textContent = formatDate(agendaSelectedDate) + (agendaSelectedDate === todayKey ? " (Hoy)" : "");
    }

    if (selEventsEl) {
        const dayEvs = (eventsByDate.get(agendaSelectedDate) || []).sort((a, b) =>
            String(a.hora || "99:99").localeCompare(String(b.hora || "99:99"))
        );
        if (dayEvs.length === 0) {
            selEventsEl.innerHTML = `<p class="muted-text">No hay eventos cargados para este día. Hacé clic en <strong>+ Agregar</strong> para cargar reuniones o fechas importantes.</p>`;
        } else {
            selEventsEl.innerHTML = dayEvs.map(ev => `
                <div class="agenda-event-card">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:0.4rem;">
                        <span class="badge badge-info">${escapeHtml(ev.tipo || "Evento")}</span>
                        <span class="muted-text" style="font-weight:700;">${ev.hora ? escapeHtml(ev.hora) : "Todo el día"}</span>
                    </div>
                    <div class="agenda-event-card-title">${escapeHtml(ev.titulo)}</div>
                    ${renderAgendaLinkBadge(ev.link)}
                    ${ev.notas ? `<div class="agenda-event-card-notes">${escapeHtml(ev.notas)}</div>` : ""}
                    <div class="actions-cell" style="margin-top:0.45rem;">
                        <button type="button" class="btn-outline-dark btn-xs" onclick="openAgendaEventModal(null, '${ev.id}')">
                            <i class="fa-solid fa-pen"></i> Editar
                        </button>
                        <button type="button" class="btn-outline-xs" style="color:#ef4444; border-color:#fecaca;" onclick="eliminarAgendaEvento('${ev.id}')">
                            <i class="fa-solid fa-trash"></i> Eliminar
                        </button>
                    </div>
                </div>
            `).join("");
        }
    }

    if (upcomingEl) {
        const futureOrToday = allEvents
            .filter(ev => ev.fecha >= todayKey)
            .sort((a, b) => `${a.fecha} ${a.hora || "99:99"}`.localeCompare(`${b.fecha} ${b.hora || "99:99"}`))
            .slice(0, 6);

        if (futureOrToday.length === 0) {
            upcomingEl.innerHTML = `<p class="muted-text">No hay eventos próximos programados.</p>`;
        } else {
            upcomingEl.innerHTML = futureOrToday.map(ev => {
                const esHoy = ev.fecha === todayKey;
                return `
                    <div class="agenda-event-card" style="${esHoy ? "border-color:#38bdf8; background:#f0f9ff;" : ""}">
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:0.4rem;">
                            <strong>${formatDate(ev.fecha)} ${ev.hora ? `• ${escapeHtml(ev.hora)}` : ""}</strong>
                            ${esHoy ? `<span class="badge badge-auto">Hoy</span>` : `<span class="badge badge-info">${escapeHtml(ev.tipo || "Evento")}</span>`}
                        </div>
                        <div class="agenda-event-card-title">${escapeHtml(ev.titulo)}</div>
                        ${renderAgendaLinkBadge(ev.link)}
                    </div>
                `;
            }).join("");
        }
    }
}

// ==========================================
// 4. GESTIÓN DE ASEGURADOS
// ==========================================
function isClienteIncompleto(c) {
    return !c.domicilio || !c.domicilio.trim() ||
           !c.telefono || !c.telefono.trim() ||
           !c.mail || !c.mail.trim();
}

function getFaltantesCliente(c) {
    const faltan = [];
    if (!c.domicilio || !c.domicilio.trim()) faltan.push("Domicilio");
    if (!c.telefono || !c.telefono.trim()) faltan.push("Teléfono");
    if (!c.mail || !c.mail.trim()) faltan.push("Email");
    return faltan;
}

function setClientIncompleteFilter(checked) {
    const cb = document.getElementById("filter-only-incomplete-page");
    if (cb) {
        cb.checked = checked;
        clientesCurrentPage = 1;
        renderClientesPage();
    }
}

const searchClientesPageEl = document.getElementById("search-clientes-page");
if (searchClientesPageEl) {
    searchClientesPageEl.addEventListener("input", () => {
        clientesCurrentPage = 1;
        renderClientesPage();
    });
}

function getFilteredClientesPage() {
    const onlyIncomplete = document.getElementById("filter-only-incomplete-page")?.checked || false;
    const term = normalizeSearchText(document.getElementById("search-clientes-page")?.value || "");

    let clientes = DB.getClientes().sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
    if (onlyIncomplete) clientes = clientes.filter(isClienteIncompleto);
    if (term) {
        clientes = clientes.filter(c =>
            normalizeSearchText(c.nombre).includes(term) ||
            normalizeSearchText(c.dni).includes(term) ||
            normalizeSearchText(c.nota).includes(term) ||
            normalizeSearchText(c.domicilio).includes(term) ||
            normalizeSearchText(c.mail).includes(term) ||
            normalizeSearchText(c.telefono).includes(term)
        );
    }
    return clientes;
}

function toggleClienteVigentes(clienteId) {
    if (expandedClientePolizasIds.has(clienteId)) {
        expandedClientePolizasIds.delete(clienteId);
    } else {
        expandedClientePolizasIds.add(clienteId);
    }
    renderClientesPage();
}

function toggleClienteHistorial(clienteId) {
    if (expandedClienteHistorialIds.has(clienteId)) {
        expandedClienteHistorialIds.delete(clienteId);
    } else {
        expandedClienteHistorialIds.add(clienteId);
    }
    renderClientesPage();
}

function getClienteVigentesYHistorialHtml(clienteId) {
    const polizas = DB.getPolizas().filter(p => p.clienteId === clienteId);
    if (polizas.length === 0) {
        return `<span class="muted-text">Sin pólizas cargadas</span>`;
    }

    const vigentes = polizas.filter(p => getPolizaVigenciaStatus(p) === "VIGENTE");
    const historial = polizas.filter(p => getPolizaVigenciaStatus(p) !== "VIGENTE");

    const isVigentesOpen = expandedClientePolizasIds.has(clienteId);
    let vigentesSectionHtml = "";
    if (vigentes.length > 0) {
        const listHtml = isVigentesOpen
            ? `<div class="client-status-group">${vigentes.map(p => {
                const ramoLabel = p.ramo || (p.bien && p.bien.tipo) || "Riesgo";
                const extraRiesgo = p.bien && p.bien.patente ? ` (${p.bien.patente})` : "";
                return `
                    <div class="client-poliza-pill">
                        <span>
                            <span class="badge badge-auto">Vigente</span>
                            <strong>#${escapeHtml(p.numero)}</strong> • ${escapeHtml(p.compania)} • ${escapeHtml(ramoLabel)}${escapeHtml(extraRiesgo)}
                            <small class="muted-text">(${formatDate(p.inicioVigencia)} → ${formatDate(p.finVigencia)})</small>
                        </span>
                        <button type="button" class="btn-primary btn-mini-action" onclick="verDetalle('${p.id}')" title="Ver detalle de la póliza"><i class="fa-solid fa-eye"></i></button>
                    </div>
                `;
            }).join("")}</div>`
            : "";

        vigentesSectionHtml = `
            <div>
                <span class="badge badge-auto"><i class="fa-solid fa-shield-check"></i> Tiene ${vigentes.length} póliza(s) vigente(s)</span>
                <button type="button" class="btn-outline-dark btn-mini-action" style="margin-left:0.35rem;" onclick="toggleClienteVigentes('${clienteId}')" title="${isVigentesOpen ? "Ocultar pólizas vigentes" : "Ver pólizas vigentes"}">
                    <i class="fa-solid fa-eye"></i>
                </button>
                ${listHtml}
            </div>
        `;
    } else {
        vigentesSectionHtml = `<div class="muted-text" style="font-size:0.75rem;">Sin pólizas vigentes actualmente.</div>`;
    }

    const isHistOpen = expandedClienteHistorialIds.has(clienteId);
    const historialBtnHtml = historial.length > 0
        ? `<div style="margin-top:0.3rem;">
            <button type="button" class="btn-outline-dark btn-mini-action" onclick="toggleClienteHistorial('${clienteId}')">
                <i class="fa-solid fa-clock-rotate-left"></i> ${isHistOpen ? "Ocultar historial" : `Historial (${historial.length})`}
            </button>
           </div>`
        : "";

    let historialDetalleHtml = "";
    if (isHistOpen && historial.length > 0) {
        historialDetalleHtml = `
            <div class="client-status-group">
                <div class="client-status-title">
                    <span>Historial (Vencidas y Anuladas)</span>
                    <span class="badge badge-vencida">${historial.length}</span>
                </div>
                ${historial.map(p => {
                    const st = getPolizaVigenciaStatus(p);
                    const ramoLabel = p.ramo || (p.bien && p.bien.tipo) || "Riesgo";
                    const stBadge = st === "ANULADA"
                        ? `<span class="badge badge-anulada">Anulada${p.motivoAnulacion ? `: ${escapeHtml(p.motivoAnulacion)}` : ""}</span>`
                        : `<span class="badge badge-vencida">Vencida</span>`;
                    return `
                        <div class="client-poliza-pill">
                            <span>
                                ${stBadge}
                                <strong>#${escapeHtml(p.numero)}</strong> • ${escapeHtml(p.compania)} • ${escapeHtml(ramoLabel)}
                                <small class="muted-text">(${formatDate(p.inicioVigencia)} → ${formatDate(p.finVigencia)})</small>
                            </span>
                            <button type="button" class="btn-outline-dark btn-mini-action" onclick="verDetalle('${p.id}')" title="Ver detalle de la póliza"><i class="fa-solid fa-eye"></i></button>
                        </div>
                    `;
                }).join("")}
            </div>
        `;
    }

    return `${vigentesSectionHtml}${historialBtnHtml}${historialDetalleHtml}`;
}

function updateClientesSelectedCount() {
    const el = document.getElementById("clientes-selected-count");
    if (el) el.textContent = `${selectedClienteIds.size} asegurado(s) seleccionado(s)`;
}

function toggleClienteSelection(id, checked) {
    if (checked) selectedClienteIds.add(id);
    else selectedClienteIds.delete(id);
    updateClientesSelectedCount();
    syncSelectAllClientesPageCheckbox();
}

function toggleSelectAllClientesPage(checked) {
    const allFiltered = getFilteredClientesPage();
    const pageSize = getPageSizeValue("page-size-clientes");
    const { pageItems } = paginateItems(allFiltered, clientesCurrentPage, pageSize);
    pageItems.forEach(c => {
        if (checked) selectedClienteIds.add(c.id);
        else selectedClienteIds.delete(c.id);
    });
    updateClientesSelectedCount();
    renderClientesPage();
}

function seleccionarClientesConFaltantes() {
    const incompletos = DB.getClientes().filter(isClienteIncompleto);
    if (incompletos.length === 0) {
        alert("No hay asegurados con datos faltantes.");
        return;
    }
    incompletos.forEach(c => selectedClienteIds.add(c.id));
    updateClientesSelectedCount();
    renderClientesPage();
}

function syncSelectAllClientesPageCheckbox() {
    const cb = document.getElementById("select-all-clientes-page");
    if (!cb) return;
    const allFiltered = getFilteredClientesPage();
    const pageSize = getPageSizeValue("page-size-clientes");
    const { pageItems } = paginateItems(allFiltered, clientesCurrentPage, pageSize);
    cb.checked = pageItems.length > 0 && pageItems.every(c => selectedClienteIds.has(c.id));
}

function eliminarClientesSeleccionados() {
    if (selectedClienteIds.size === 0) {
        alert("Seleccione al menos un asegurado para eliminar.");
        return;
    }
    const count = selectedClienteIds.size;
    if (!confirm(`¿Seguro que desea eliminar ${count} asegurado(s) seleccionado(s)? También se eliminarán sus pólizas asociadas.`)) {
        return;
    }

    DB.deleteClientesByIds(Array.from(selectedClienteIds));
    selectedClienteIds.clear();
    updateClientesSelectedCount();
    populateClientesSelect();
    renderClientesPage();
    renderPolizas();
    renderSiniestros();
    renderCompaniasWorkspace();
    syncSystemNotifications();
    renderInicioClosableNotices();
}

function renderClientesPage() {
    const tbody = document.getElementById("clientes-page-tbody");
    if (!tbody) return;
    const allClientes = getFilteredClientesPage();
    const pageSize = getPageSizeValue("page-size-clientes");
    const pagination = paginateItems(allClientes, clientesCurrentPage, pageSize);
    clientesCurrentPage = pagination.currentPage;
    const clientes = pagination.pageItems;

    tbody.innerHTML = "";
    if (clientes.length === 0) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding: 1.5rem; color:#6b7280;">No hay asegurados para mostrar con este filtro.</td></tr>`;
        syncSelectAllClientesPageCheckbox();
        renderPaginationBar("clientes-pagination-bar", pagination, "setClientesPage");
        return;
    }

    clientes.forEach(c => {
        const faltantes = getFaltantesCliente(c);
        const tipoBadge = c.tipoCliente === "EMPRESA"
            ? ` <span class="badge badge-info">Empresa</span>`
            : "";
        const estadoHtml = faltantes.length > 0
            ? `<div style="margin-top:0.2rem;"><span class="badge badge-warn"><i class="fa-solid fa-triangle-exclamation"></i> Incompleto — Falta: ${faltantes.join(", ")}</span></div>`
            : `<div style="margin-top:0.2rem;"><span class="badge badge-auto"><i class="fa-solid fa-check"></i> Datos completos</span></div>`;

        const notaHtml = c.nota ? `<div class="note-preview"><i class="fa-regular fa-note-sticky"></i> ${escapeHtml(c.nota)}</div>` : "";
        const checked = selectedClienteIds.has(c.id) ? "checked" : "";
        const polizasHtml = getClienteVigentesYHistorialHtml(c.id);

        const tr = document.createElement("tr");
        tr.innerHTML = `
            <td class="col-check">
                <input type="checkbox" ${checked} onchange="toggleClienteSelection('${c.id}', this.checked)">
            </td>
            <td>
                <strong>${escapeHtml(c.nombre)}</strong>${tipoBadge}
                ${estadoHtml}
                ${notaHtml}
            </td>
            <td>${escapeHtml(c.dni)}</td>
            <td>
                <div><i class="fa-solid fa-phone" style="color:#6b7280;"></i> ${c.telefono ? escapeHtml(c.telefono) : "<span class='muted-text'>Sin tel.</span>"}</div>
                <div><i class="fa-solid fa-envelope" style="color:#6b7280;"></i> ${c.mail ? escapeHtml(c.mail) : "<span class='muted-text'>Sin mail</span>"}</div>
                <div><i class="fa-solid fa-location-dot" style="color:#6b7280;"></i> ${c.domicilio ? escapeHtml(c.domicilio) : "<span class='muted-text'>Sin domicilio</span>"}</div>
            </td>
            <td style="min-width:290px;">${polizasHtml}</td>
            <td>
                <div class="actions-cell">
                    <button class="btn-primary btn-xs" onclick="openClienteModal('${c.id}')" title="Editar asegurado">
                        <i class="fa-solid fa-pen"></i>
                    </button>
                    <button class="btn-secondary btn-xs" onclick="openPolizaModal(null, '${c.id}')" title="Agregar póliza">
                        <i class="fa-solid fa-plus"></i>
                    </button>
                </div>
            </td>
        `;
        tbody.appendChild(tr);
    });

    syncSelectAllClientesPageCheckbox();
    renderPaginationBar("clientes-pagination-bar", pagination, "setClientesPage");
}

function toggleClienteTipoFields() {
    const tipo = document.getElementById("cli-tipo")?.value || "PERSONA";
    const isEmpresa = tipo === "EMPRESA";
    document.getElementById("cli-persona-fields").classList.toggle("hidden", isEmpresa);
    document.getElementById("cli-empresa-fields").classList.toggle("hidden", !isEmpresa);
}

function openClienteModal(clienteId = null) {
    const form = document.getElementById("form-cliente");
    form.reset();
    document.getElementById("cli-id").value = "";
    const polSection = document.getElementById("cliente-polizas-section");
    const polList = document.getElementById("cliente-polizas-list");

    if (clienteId) {
        const c = DB.getClientes().find(item => item.id === clienteId);
        if (c) {
            document.getElementById("modal-cliente-title").innerHTML = `<i class="fa-solid fa-user-pen"></i> Editar Asegurado`;
            document.getElementById("cli-id").value = c.id;
            const tipo = c.tipoCliente === "EMPRESA" ? "EMPRESA" : "PERSONA";
            document.getElementById("cli-tipo").value = tipo;
            toggleClienteTipoFields();

            if (tipo === "EMPRESA") {
                document.getElementById("cli-razon-social").value = c.razonSocial || c.nombre || "";
                document.getElementById("cli-cuit").value = c.dni || "";
            } else {
                let ape = c.apellido || "";
                let nom = c.primerNombre || "";
                if (!ape && !nom && c.nombre) {
                    if (c.nombre.includes(",")) {
                        const parts = c.nombre.split(",");
                        ape = parts[0].trim();
                        nom = parts.slice(1).join(",").trim();
                    } else {
                        const parts = c.nombre.trim().split(/\s+/);
                        ape = parts[0] || "";
                        nom = parts.slice(1).join(" ") || "";
                    }
                }
                document.getElementById("cli-apellido").value = ape;
                document.getElementById("cli-primer-nombre").value = nom;
                document.getElementById("cli-dni").value = c.dni || "";
            }

            document.getElementById("cli-domicilio").value = c.domicilio || "";
            document.getElementById("cli-telefono").value = c.telefono || "";
            document.getElementById("cli-mail").value = c.mail || "";
            document.getElementById("cli-nota").value = c.nota || "";

            polSection.classList.remove("hidden");
            polList.innerHTML = getClienteVigentesYHistorialHtml(c.id);
            document.getElementById("btn-nueva-poliza-cliente").onclick = () => {
                closeModal("modal-cliente");
                openPolizaModal(null, c.id);
            };
        }
    } else {
        document.getElementById("modal-cliente-title").innerHTML = `<i class="fa-solid fa-user-plus"></i> Nuevo Asegurado`;
        document.getElementById("cli-tipo").value = "PERSONA";
        toggleClienteTipoFields();
        polSection.classList.add("hidden");
    }

    openModal("modal-cliente");
}

document.getElementById("form-cliente").addEventListener("submit", (e) => {
    e.preventDefault();
    const existingId = document.getElementById("cli-id").value;
    const tipo = document.getElementById("cli-tipo").value || "PERSONA";

    let nombreFormateado = "";
    let dniCuit = "";
    let apellido = "";
    let primerNombre = "";
    let razonSocial = "";

    if (tipo === "EMPRESA") {
        razonSocial = document.getElementById("cli-razon-social").value.trim().toUpperCase();
        dniCuit = document.getElementById("cli-cuit").value.trim();
        if (!razonSocial || !dniCuit) {
            alert("Completá la Razón Social y el CUIT de la empresa.");
            return;
        }
        nombreFormateado = razonSocial;
    } else {
        apellido = document.getElementById("cli-apellido").value.trim().toUpperCase();
        primerNombre = document.getElementById("cli-primer-nombre").value.trim().toUpperCase();
        dniCuit = document.getElementById("cli-dni").value.trim();
        if (!apellido || !primerNombre || !dniCuit) {
            alert("Completá Apellido, Nombre y DNI/CUIT.");
            return;
        }
        nombreFormateado = `${apellido}, ${primerNombre}`;
    }

    const clienteData = {
        id: existingId || nextUid("CLI"),
        tipoCliente: tipo,
        apellido,
        primerNombre,
        razonSocial,
        nombre: nombreFormateado,
        dni: dniCuit,
        domicilio: document.getElementById("cli-domicilio").value.trim(),
        telefono: document.getElementById("cli-telefono").value.trim(),
        mail: document.getElementById("cli-mail").value.trim(),
        nota: document.getElementById("cli-nota").value.trim()
    };

    DB.upsertCliente(clienteData);

    const polizas = DB.getPolizas().map(p => {
        if (p.clienteId === clienteData.id) {
            return {
                ...p,
                clienteNombre: clienteData.nombre,
                clienteDni: clienteData.dni,
                clienteDomicilio: clienteData.domicilio,
                clienteTelefono: clienteData.telefono,
                clienteMail: clienteData.mail,
                clienteNota: clienteData.nota
            };
        }
        return p;
    });
    DB.saveAllPolizas(polizas);

    closeModal("modal-cliente");
    populateClientesSelect(clienteData.id);
    renderPolizas();
    renderClientesPage();
    syncSystemNotifications();
    renderInicioClosableNotices();
});

// ==========================================
// 5. GESTIÓN DE PÓLIZAS
// ==========================================
function populateRamoSelect(selectedRamo = "Automotor") {
    const sel = document.getElementById("pol-ramo");
    if (!sel) return;
    sel.innerHTML = "";
    RAMOS_LISTA.forEach(r => {
        const opt = document.createElement("option");
        opt.value = r;
        opt.textContent = r;
        if (r === selectedRamo) opt.selected = true;
        sel.appendChild(opt);
    });
}

function populateRenuevaDeSelect(clienteId, currentPolizaId = "", selectedRenuevaId = "") {
    const sel = document.getElementById("pol-renueva-de");
    if (!sel) return;
    const candidatos = DB.getPolizas().filter(p =>
        p.id !== currentPolizaId && (!clienteId || p.clienteId === clienteId)
    );
    sel.innerHTML = `<option value="">No (Póliza nueva / sin hilo)</option>`;
    candidatos.forEach(p => {
        const opt = document.createElement("option");
        opt.value = p.id;
        opt.textContent = `Renueva Póliza #${p.numero} (${p.compania} • ${p.ramo || "Riesgo"} • Vto ${formatDate(p.finVigencia)})`;
        if (p.id === selectedRenuevaId) opt.selected = true;
        sel.appendChild(opt);
    });
}

function onRamoChange() {
    const ramo = document.getElementById("pol-ramo").value;
    const isVehiculo = ["Automotor", "Motovehículo", "Flota"].includes(ramo);
    const isInmueble = ["Combinado familiar", "Integral de comercio", "Incendio"].includes(ramo);

    document.getElementById("fields-vehiculo").classList.toggle("hidden", !isVehiculo);
    document.getElementById("fields-inmueble").classList.toggle("hidden", !isInmueble);
    document.getElementById("fields-otro-ramo").classList.toggle("hidden", isVehiculo || isInmueble);
}

function toggleEfectivoCobranzaBox() {
    const pago = document.getElementById("pol-pago").value;
    const isEfectivo = normalizeSearchText(pago).includes("efectivo");
    document.getElementById("box-efectivo-cobranza").classList.toggle("hidden", !isEfectivo);
}

function toggleAnulacionFields() {
    const estado = document.getElementById("pol-estado").value;
    const isAnulada = estado === "ANULADA";
    document.getElementById("anulacion-motivo-group").classList.toggle("hidden", !isAnulada);
    const fechaInput = document.getElementById("pol-fecha-anulacion");
    fechaInput.classList.toggle("hidden", !isAnulada);
    if (isAnulada && !fechaInput.value) {
        fechaInput.value = getTodayIsoLocal();
    }
}

// ---- Selector de asegurado compartido (Pólizas "pol" / Siniestros "sin") ----
const CLIENTE_PICKER_HINT = "Escriba el nombre o DNI/CUIT del asegurado para mostrar coincidencias.";

function setClientePickerHint(prefix, text) {
    const hint = document.getElementById(`${prefix}-cliente-hint`);
    if (hint) {
        hint.textContent = text;
        hint.classList.remove("hidden");
    }
}

function populateClientePicker(prefix, selectedId = "") {
    const select = document.getElementById(`${prefix}-cliente`);
    const searchInput = document.getElementById(`${prefix}-cliente-search`);
    const clientes = DB.getClientes().sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

    select.innerHTML = "";
    clientes.forEach(c => {
        const opt = document.createElement("option");
        opt.value = c.id;
        opt.textContent = `${c.nombre} — DNI/CUIT: ${c.dni}`;
        opt.dataset.search = normalizeSearchText(`${c.nombre} ${c.dni}`);
        if (c.id === selectedId) {
            opt.selected = true;
            if (searchInput) searchInput.value = c.nombre;
        }
        select.appendChild(opt);
    });

    select.value = selectedId || "";
    if (selectedId) {
        select.classList.add("hidden");
        const c = clientes.find(item => item.id === selectedId);
        setClientePickerHint(prefix, c ? `Seleccionado: ${c.nombre} (${c.dni})` : CLIENTE_PICKER_HINT);
    } else {
        if (searchInput) searchInput.value = "";
        select.classList.add("hidden");
        setClientePickerHint(prefix, CLIENTE_PICKER_HINT);
    }
}

function filterClientePickerOptions(prefix) {
    const term = normalizeSearchText(document.getElementById(`${prefix}-cliente-search`).value);
    const select = document.getElementById(`${prefix}-cliente`);

    if (!term) {
        select.classList.add("hidden");
        select.value = "";
        setClientePickerHint(prefix, CLIENTE_PICKER_HINT);
        return;
    }

    select.classList.remove("hidden");
    let visibleCount = 0;
    Array.from(select.options).forEach(opt => {
        const match = (opt.dataset.search || normalizeSearchText(opt.textContent)).includes(term);
        opt.hidden = !match;
        if (match) visibleCount++;
    });

    setClientePickerHint(prefix, visibleCount === 0
        ? "No se encontraron asegurados con ese nombre o DNI."
        : "Haga clic sobre el asegurado en la lista para seleccionarlo.");
}

function handleClientePicked(prefix) {
    const select = document.getElementById(`${prefix}-cliente`);
    const opt = select.options[select.selectedIndex];
    if (!opt || opt.hidden || !opt.value) return null;
    const cliente = DB.getClientes().find(c => c.id === opt.value);
    if (!cliente) return null;

    document.getElementById(`${prefix}-cliente-search`).value = cliente.nombre;
    select.classList.add("hidden");
    setClientePickerHint(prefix, `Seleccionado: ${cliente.nombre} (${cliente.dni})`);
    return cliente;
}

function populateClientesSelect(selectedId = "") {
    populateClientePicker("pol", selectedId);
    if (selectedId) {
        populateRenuevaDeSelect(selectedId, document.getElementById("pol-id").value);
    }
}

function filterPolizaClienteOptions() {
    filterClientePickerOptions("pol");
}

function onSelectPolizaCliente() {
    const cliente = handleClientePicked("pol");
    if (cliente) {
        populateRenuevaDeSelect(cliente.id, document.getElementById("pol-id").value);
    }
}

function readFilesAsAttachments(fileList, targetArray, renderCallback) {
    const maxBytes = 2.5 * 1024 * 1024;
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    files.forEach(file => {
        const sizeLabel = file.size < 1024 * 1024
            ? `${Math.max(1, Math.round(file.size / 1024))} KB`
            : `${(file.size / (1024 * 1024)).toFixed(1)} MB`;

        if (file.size <= maxBytes) {
            const reader = new FileReader();
            reader.onload = function (evt) {
                targetArray.push({
                    id: nextUid("ATT"),
                    nombre: file.name,
                    tipo: file.type || "archivo",
                    tamano: sizeLabel,
                    dataUrl: evt.target.result
                });
                renderCallback();
            };
            reader.readAsDataURL(file);
        } else {
            targetArray.push({
                id: nextUid("ATT"),
                nombre: file.name,
                tipo: file.type || "archivo",
                tamano: `${sizeLabel} (sin vista previa)`,
                dataUrl: ""
            });
            renderCallback();
        }
    });
}

function agregarAdjuntosPolizaTemp() {
    const inp = document.getElementById("pol-adjuntos-input");
    if (!inp || !inp.files.length) {
        alert("Seleccioná uno o más archivos (fotos del auto, factura de bici, etc.).");
        return;
    }
    readFilesAsAttachments(inp.files, tempPolizaAdjuntos, renderTempPolizaAdjuntos);
    inp.value = "";
}

function eliminarAdjuntoPolizaTemp(id) {
    tempPolizaAdjuntos = tempPolizaAdjuntos.filter(a => a.id !== id);
    renderTempPolizaAdjuntos();
}

// ---- Renderizador de adjuntos temporales compartido (Pólizas y Siniestros) ----
function renderTempAttachmentList(arr, boxId, fileIcon, deleteFnName) {
    const box = document.getElementById(boxId);
    if (!box) return;
    if (arr.length === 0) {
        box.innerHTML = `<span class="muted-text">Sin archivos adjuntos cargados.</span>`;
        return;
    }
    box.innerHTML = arr.map(a => {
        const isImg = String(a.tipo || "").startsWith("image/") && a.dataUrl;
        return `
            <div class="attachment-row">
                <div style="display:flex; align-items:center; gap:0.5rem;">
                    ${isImg ? `<img src="${a.dataUrl}" class="attachment-thumb" alt="">` : `<i class="${fileIcon}"></i>`}
                    <div>
                        <strong>${escapeHtml(a.nombre)}</strong>
                        <div class="muted-text" style="font-size:0.7rem;">${escapeHtml(a.tamano || "")}</div>
                    </div>
                </div>
                <button type="button" class="btn-outline-xs" style="color:#ef4444; border-color:#fecaca;" onclick="${deleteFnName}('${a.id}')">
                    <i class="fa-solid fa-trash"></i>
                </button>
            </div>
        `;
    }).join("");
}

function renderTempPolizaAdjuntos() {
    renderTempAttachmentList(tempPolizaAdjuntos, "pol-adjuntos-list", "fa-regular fa-file", "eliminarAdjuntoPolizaTemp");
}

function openPolizaModal(polizaId = null, prefillClienteId = "") {
    renderCompanyFiltersAndSelects();
    const form = document.getElementById("form-poliza");
    form.reset();
    document.getElementById("pol-id").value = "";
    tempPolizaAdjuntos = [];

    if (polizaId) {
        const p = DB.getPolizas().find(item => item.id === polizaId);
        if (!p) return;

        document.getElementById("modal-poliza-title").innerHTML = `<i class="fa-solid fa-pen-to-square"></i> Editar Póliza N° ${escapeHtml(p.numero)}`;
        document.getElementById("pol-id").value = p.id;
        populateClientesSelect(p.clienteId);
        fillCompanySelect("pol-compania", DB.getCompanias(), p.compania);
        document.getElementById("pol-numero").value = p.numero;

        const ramoVal = p.ramo || (p.bien && p.bien.tipo) || "Automotor";
        populateRamoSelect(RAMOS_LISTA.includes(ramoVal) ? ramoVal : "Automotor");
        populateRenuevaDeSelect(p.clienteId, p.id, p.renuevaDeId || "");

        document.getElementById("pol-pago").value = p.pago;
        document.getElementById("pol-nota").value = p.nota || "";
        document.getElementById("pol-inicio").value = p.inicioVigencia;
        document.getElementById("pol-fin").value = p.finVigencia;
        document.getElementById("pol-no-auto").checked = !!p.noRenovacionAuto;

        document.getElementById("pol-vencimiento-efectivo").value = p.vencimientoEfectivo || "";
        document.getElementById("pol-aviso-efectivo").checked = p.avisoCobranzaActivo !== false;
        document.getElementById("pol-nota-cobranza").value = p.notaCobranza || "";

        document.getElementById("pol-estado").value = p.estado || "VIGENTE";
        document.getElementById("pol-motivo-anulacion").value = p.motivoAnulacion || "Falta de pago";
        document.getElementById("pol-fecha-anulacion").value = p.fechaAnulacion || "";

        tempPolizaAdjuntos = Array.isArray(p.adjuntos) ? [...p.adjuntos] : [];
        onRamoChange();

        if (p.bien) {
            document.getElementById("auto-marca").value = p.bien.marca || "";
            document.getElementById("auto-modelo").value = p.bien.modelo || "";
            document.getElementById("auto-anio").value = p.bien.anio || "";
            document.getElementById("auto-patente").value = p.bien.patente || "";
            document.getElementById("auto-motor").value = p.bien.motor || "";
            document.getElementById("auto-chasis").value = p.bien.chasis || "";
            document.getElementById("auto-cobertura").value = p.bien.cobertura || "";

            document.getElementById("inm-rubro").value = p.bien.rubro || "";
            document.getElementById("inm-domicilio").value = p.bien.domicilio || "";
            document.getElementById("otro-ramo-detalle").value = p.bien.detalle || "";
        }
    } else {
        document.getElementById("modal-poliza-title").innerHTML = `<i class="fa-solid fa-file-shield"></i> Cargar Nueva Póliza`;
        populateClientesSelect(prefillClienteId);
        fillCompanySelect("pol-compania", DB.getCompanias());
        populateRamoSelect("Automotor");
        populateRenuevaDeSelect(prefillClienteId, "", "");
        document.getElementById("pol-estado").value = "VIGENTE";
        document.getElementById("pol-aviso-efectivo").checked = true;
        onRamoChange();
    }

    renderTempPolizaAdjuntos();
    toggleEfectivoCobranzaBox();
    toggleAnulacionFields();
    openModal("modal-poliza");
}

document.getElementById("form-poliza").addEventListener("submit", (e) => {
    e.preventDefault();
    const clienteId = document.getElementById("pol-cliente").value;
    const cliente = DB.getClientes().find(c => c.id === clienteId);

    if (!cliente) {
        alert("Escriba el nombre o DNI del asegurado y selecciónelo en la lista desplegable.");
        return;
    }

    const compania = document.getElementById("pol-compania").value;
    if (!compania) {
        alert("Seleccione una compañía aseguradora.");
        return;
    }

    const ramo = document.getElementById("pol-ramo").value || "Automotor";
    const isVehiculo = ["Automotor", "Motovehículo", "Flota"].includes(ramo);
    const isInmueble = ["Combinado familiar", "Integral de comercio", "Incendio"].includes(ramo);

    let datosBien = {};
    if (isVehiculo) {
        datosBien = {
            tipoKey: "auto",
            tipo: ramo,
            marca: document.getElementById("auto-marca").value.trim(),
            modelo: document.getElementById("auto-modelo").value.trim(),
            anio: document.getElementById("auto-anio").value.trim(),
            patente: document.getElementById("auto-patente").value.trim().toUpperCase(),
            motor: document.getElementById("auto-motor").value.trim(),
            chasis: document.getElementById("auto-chasis").value.trim(),
            cobertura: document.getElementById("auto-cobertura").value.trim()
        };
    } else if (isInmueble) {
        datosBien = {
            tipoKey: "casa",
            tipo: ramo,
            rubro: document.getElementById("inm-rubro").value.trim(),
            domicilio: document.getElementById("inm-domicilio").value.trim()
        };
    } else {
        datosBien = {
            tipoKey: "otro",
            tipo: ramo,
            detalle: document.getElementById("otro-ramo-detalle").value.trim()
        };
    }

    const estado = document.getElementById("pol-estado").value || "VIGENTE";
    const motivoAnulacion = estado === "ANULADA" ? document.getElementById("pol-motivo-anulacion").value : "";
    const fechaAnulacion = estado === "ANULADA"
        ? (document.getElementById("pol-fecha-anulacion").value || getTodayIsoLocal())
        : "";

    const existingPolId = document.getElementById("pol-id").value;
    const polizaData = {
        id: existingPolId || nextUid("POL"),
        clienteId: cliente.id,
        clienteNombre: cliente.nombre,
        clienteDni: cliente.dni,
        clienteTelefono: cliente.telefono,
        clienteMail: cliente.mail,
        clienteDomicilio: cliente.domicilio,
        clienteNota: cliente.nota || "",
        compania,
        ramo,
        renuevaDeId: document.getElementById("pol-renueva-de").value || "",
        numero: document.getElementById("pol-numero").value.trim(),
        pago: document.getElementById("pol-pago").value,
        vencimientoEfectivo: document.getElementById("pol-vencimiento-efectivo").value,
        avisoCobranzaActivo: document.getElementById("pol-aviso-efectivo").checked,
        notaCobranza: document.getElementById("pol-nota-cobranza").value.trim(),
        estado,
        motivoAnulacion,
        fechaAnulacion,
        nota: document.getElementById("pol-nota").value.trim(),
        inicioVigencia: document.getElementById("pol-inicio").value,
        finVigencia: document.getElementById("pol-fin").value,
        bien: datosBien,
        adjuntos: [...tempPolizaAdjuntos],
        noRenovacionAuto: document.getElementById("pol-no-auto").checked
    };

    DB.upsertPoliza(polizaData);
    closeModal("modal-poliza");
    renderPolizas();
    renderClientesPage();
    renderCompaniasWorkspace();
    syncSystemNotifications();
    renderInicioClosableNotices();
});

function getPolizaHilo(polizaId) {
    const all = DB.getPolizas();
    const mapById = new Map(all.map(p => [p.id, p]));
    const current = mapById.get(polizaId);
    if (!current) return [];

    let root = current;
    const visitedUp = new Set([root.id]);
    while (root.renuevaDeId && mapById.has(root.renuevaDeId) && !visitedUp.has(root.renuevaDeId)) {
        root = mapById.get(root.renuevaDeId);
        visitedUp.add(root.id);
    }

    const chain = [root];
    const visitedDown = new Set([root.id]);
    let foundNext = true;
    while (foundNext) {
        foundNext = false;
        const tail = chain[chain.length - 1];
        const nextPol = all.find(p => p.renuevaDeId === tail.id && !visitedDown.has(p.id));
        if (nextPol) {
            chain.push(nextPol);
            visitedDown.add(nextPol.id);
            foundNext = true;
        }
    }
    return chain.length > 1 ? chain : [];
}

function openAnularPolizaModal(polizaId) {
    const p = DB.getPolizas().find(item => item.id === polizaId);
    if (!p) return;
    document.getElementById("anular-pol-id").value = p.id;
    document.getElementById("anular-pol-resumen").innerHTML = `Póliza <strong>#${escapeHtml(p.numero)}</strong> del asegurado <strong>${escapeHtml(p.clienteNombre)}</strong> (${escapeHtml(p.compania)}).`;
    document.getElementById("anular-motivo").value = p.motivoAnulacion || "Falta de pago";
    document.getElementById("anular-fecha").value = p.fechaAnulacion || getTodayIsoLocal();
    openModal("modal-anular-poliza");
}

document.getElementById("form-anular-poliza").addEventListener("submit", (e) => {
    e.preventDefault();
    const polId = document.getElementById("anular-pol-id").value;
    const motivo = document.getElementById("anular-motivo").value;
    const fecha = document.getElementById("anular-fecha").value || getTodayIsoLocal();

    const polizas = DB.getPolizas().map(p => {
        if (p.id === polId) {
            return { ...p, estado: "ANULADA", motivoAnulacion: motivo, fechaAnulacion: fecha };
        }
        return p;
    });

    DB.saveAllPolizas(polizas);
    closeModal("modal-anular-poliza");
    renderPolizas();
    renderClientesPage();
    renderCompaniasWorkspace();
    renderInicioClosableNotices();
});

function reactivarPoliza(polizaId) {
    if (!confirm("¿Desea volver a marcar esta póliza como Vigente?")) return;
    const polizas = DB.getPolizas().map(p => {
        if (p.id === polizaId) {
            return { ...p, estado: "VIGENTE", motivoAnulacion: "", fechaAnulacion: "" };
        }
        return p;
    });
    DB.saveAllPolizas(polizas);
    renderPolizas();
    renderClientesPage();
    renderCompaniasWorkspace();
    syncSystemNotifications();
    renderInicioClosableNotices();
}

function getEffectiveCobranzaDate(p) {
    if (p.vencimientoEfectivo) return p.vencimientoEfectivo;
    return p.finVigencia || "";
}

function isCobranzaVenceHoy(p) {
    if (getPolizaVigenciaStatus(p) !== "VIGENTE") return false;
    if (!normalizeSearchText(p.pago).includes("efectivo")) return false;
    if (p.avisoCobranzaActivo === false) return false;
    const effDate = getEffectiveCobranzaDate(p);
    if (!effDate) return false;
    return getDaysUntilDate(effDate) === 0;
}

function goToCobranzaEfectivo() {
    switchMainTab("polizas");
    const chk = document.getElementById("filter-pol-efectivo");
    if (chk) chk.checked = true;
    const allChip = document.querySelector('#view-polizas .chip-btn[data-quick="TODAS"]');
    setQuickFilter("COBRANZAS_HOY", allChip);
}

function setQuickFilter(filter, btnEl) {
    currentQuickFilter = filter;
    polizasCurrentPage = 1;
    document.querySelectorAll('#view-polizas .chip-btn[data-quick]').forEach(b => b.classList.remove("active"));
    if (btnEl) {
        btnEl.classList.add("active");
    } else {
        const target = document.querySelector(`#view-polizas .chip-btn[data-quick="${filter}"]`);
        if (target) target.classList.add("active");
    }
    renderPolizas();
}

function applyEstadoQuickFilter(estadoVal) {
    const sel = document.getElementById("filter-pol-estado");
    if (sel) sel.value = estadoVal;
    currentQuickFilter = "TODAS";
    polizasCurrentPage = 1;
    document.querySelectorAll('#view-polizas .chip-btn[data-quick]').forEach(b => {
        b.classList.toggle("active", b.dataset.quick === "TODAS");
    });
    renderPolizas();
    const tbody = document.getElementById("policies-tbody");
    if (tbody) tbody.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function applyQuickFilterFromPanel(mode) {
    polizasCurrentPage = 1;
    if (mode === "EFECTIVO") {
        const chk = document.getElementById("filter-pol-efectivo");
        if (chk) chk.checked = true;
        currentQuickFilter = "TODAS";
        document.querySelectorAll('#view-polizas .chip-btn[data-quick]').forEach(b => {
            b.classList.toggle("active", b.dataset.quick === "TODAS");
        });
    } else {
        setQuickFilter(mode, null);
    }
    renderPolizas();
    const tbody = document.getElementById("policies-tbody");
    if (tbody) tbody.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function limpiarTodosFiltrosPolizas() {
    currentCompanyFilter = "TODAS";
    currentQuickFilter = "TODAS";
    polizasCurrentPage = 1;
    const searchInp = document.getElementById("search-input");
    if (searchInp) searchInp.value = "";
    const clearBtn = document.getElementById("btn-clear-search");
    if (clearBtn) clearBtn.classList.add("hidden");

    const compSel = document.getElementById("filter-pol-compania");
    if (compSel) compSel.value = "TODAS";

    const ramoSel = document.getElementById("filter-pol-ramo");
    if (ramoSel) ramoSel.value = "TODOS";

    const estSel = document.getElementById("filter-pol-estado");
    if (estSel) estSel.value = "TODOS";

    const efChk = document.getElementById("filter-pol-efectivo");
    if (efChk) efChk.checked = false;

    const sortSel = document.getElementById("sort-polizas");
    if (sortSel) sortSel.value = "DEFAULT";

    document.querySelectorAll('#view-polizas .chip-btn[data-quick]').forEach(b => {
        b.classList.toggle("active", b.dataset.quick === "TODAS");
    });

    renderPolizas();
}

function clearPolizasSearch() {
    const inp = document.getElementById("search-input");
    if (inp) inp.value = "";
    const clearBtn = document.getElementById("btn-clear-search");
    if (clearBtn) clearBtn.classList.add("hidden");
    polizasCurrentPage = 1;
    renderPolizas();
}

document.getElementById("search-input").addEventListener("input", (e) => {
    const clearBtn = document.getElementById("btn-clear-search");
    if (clearBtn) clearBtn.classList.toggle("hidden", !e.target.value.trim());
    polizasCurrentPage = 1;
    renderPolizas();
});

function getFilteredPolizasList() {
    const allPolizas = DB.getPolizas();
    const term = normalizeSearchText(document.getElementById("search-input")?.value || "");
    const ramoFilter = document.getElementById("filter-pol-ramo")?.value || "TODOS";
    const estadoFilter = document.getElementById("filter-pol-estado")?.value || "TODOS";
    const soloEfectivo = !!document.getElementById("filter-pol-efectivo")?.checked;
    const sortBy = document.getElementById("sort-polizas")?.value || "DEFAULT";

    let list = currentCompanyFilter === "TODAS"
        ? [...allPolizas]
        : allPolizas.filter(p => p.compania === currentCompanyFilter);

    if (ramoFilter !== "TODOS") {
        list = list.filter(p => {
            const r = (p.ramo || (p.bien && p.bien.tipo) || "").trim();
            return normalizeSearchText(r) === normalizeSearchText(ramoFilter);
        });
    }

    if (estadoFilter !== "TODOS") {
        list = list.filter(p => getPolizaVigenciaStatus(p) === estadoFilter);
    }

    if (soloEfectivo) {
        list = list.filter(p => normalizeSearchText(p.pago).includes("efectivo"));
    }

    if (currentQuickFilter === "PROXIMAS") {
        list = list.filter(p => {
            if (getPolizaVigenciaStatus(p) !== "VIGENTE") return false;
            const d = getDaysUntilDate(p.finVigencia);
            return d !== null && d >= 0 && d <= 30;
        });
    } else if (currentQuickFilter === "COBRANZAS_HOY") {
        list = list.filter(isCobranzaVenceHoy);
    }

    if (term) {
        list = list.filter(p => {
            const b = p.bien || {};
            const blob = normalizeSearchText([
                p.numero, p.clienteNombre, p.clienteDni, p.compania,
                p.ramo, p.pago, p.nota, p.notaCobranza, p.motivoAnulacion,
                b.tipo, b.marca, b.modelo, b.anio, b.patente, b.motor, b.chasis, b.cobertura, b.rubro, b.domicilio, b.detalle
            ].join(" "));
            return blob.includes(term);
        });
    }

    if (sortBy === "ALFABETICO_ASC") {
        list.sort((a, b) => String(a.clienteNombre || "").localeCompare(String(b.clienteNombre || ""), "es", { sensitivity: "base" }));
    } else if (sortBy === "ALFABETICO_DESC") {
        list.sort((a, b) => String(b.clienteNombre || "").localeCompare(String(a.clienteNombre || ""), "es", { sensitivity: "base" }));
    } else if (sortBy === "VENCIMIENTO_ASC") {
        list.sort((a, b) => String(a.finVigencia || "9999-12-31").localeCompare(String(b.finVigencia || "9999-12-31")));
    }

    return list;
}

function renderPolizasPanelSummary(allPolizas) {
    const carteraPill = document.getElementById("polizas-cartera-pill");
    const vigCountEl = document.getElementById("kpi-vigentes-count");
    const vigSubEl = document.getElementById("kpi-vigentes-sub");
    const proxCountEl = document.getElementById("kpi-proximas-count");
    const efCountEl = document.getElementById("kpi-efectivo-count");
    const cobHoyCountEl = document.getElementById("kpi-cobranzas-hoy-count");
    const anulCountEl = document.getElementById("kpi-anuladas-count");
    const vencCountEl = document.getElementById("kpi-vencidas-count");
    const distListEl = document.getElementById("distribucion-companias-list");
    const distTotalLabelEl = document.getElementById("distribucion-total-label");

    const basePolizas = currentCompanyFilter === "TODAS"
        ? allPolizas
        : allPolizas.filter(p => p.compania === currentCompanyFilter);

    const vigentes = basePolizas.filter(p => getPolizaVigenciaStatus(p) === "VIGENTE");
    const proximas30 = vigentes.filter(p => {
        const d = getDaysUntilDate(p.finVigencia);
        return d !== null && d >= 0 && d <= 30;
    });
    const efectivoCount = basePolizas.filter(p => normalizeSearchText(p.pago).includes("efectivo")).length;
    const cobranzasHoyCount = basePolizas.filter(isCobranzaVenceHoy).length;
    const anuladasCount = basePolizas.filter(p => getPolizaVigenciaStatus(p) === "ANULADA").length;
    const vencidasCount = basePolizas.filter(p => getPolizaVigenciaStatus(p) === "VENCIDA").length;

    if (carteraPill) {
        carteraPill.textContent = currentCompanyFilter === "TODAS"
            ? `${allPolizas.length} en cartera`
            : `${basePolizas.length} en ${currentCompanyFilter}`;
    }
    if (vigCountEl) vigCountEl.textContent = String(vigentes.length);
    if (vigSubEl) {
        vigSubEl.textContent = currentCompanyFilter === "TODAS"
            ? `${allPolizas.length} póliza(s) cargada(s) en total`
            : `En ${currentCompanyFilter} (${basePolizas.length} cargada(s))`;
    }
    if (proxCountEl) proxCountEl.textContent = `${proximas30.length} ›`;
    if (efCountEl) efCountEl.textContent = `${efectivoCount} ›`;
    if (cobHoyCountEl) cobHoyCountEl.textContent = `${cobranzasHoyCount} ›`;
    if (anulCountEl) anulCountEl.textContent = `${anuladasCount} ›`;
    if (vencCountEl) vencCountEl.textContent = `${vencidasCount} ›`;

    if (distListEl) {
        const companias = DB.getCompanias();
        const totalAll = Math.max(1, allPolizas.length);
        if (distTotalLabelEl) {
            distTotalLabelEl.textContent = `${allPolizas.length} póliza(s) en el sistema`;
        }
        if (companias.length === 0) {
            distListEl.innerHTML = `<p class="muted-text">No hay compañías cargadas.</p>`;
        } else {
            distListEl.innerHTML = companias.map(comp => {
                const count = allPolizas.filter(p => p.compania === comp).length;
                const pct = allPolizas.length > 0 ? Math.max(count > 0 ? 4 : 0, Math.round((count / totalAll) * 100)) : 0;
                const isSelected = currentCompanyFilter === comp;
                return `
                    <div class="distribucion-item" style="cursor:pointer; ${isSelected ? "font-weight:800;" : ""}" onclick="selectCompanyFilter('${escapeAttr(comp)}')">
                        <span class="distribucion-name" title="${escapeAttr(comp)}">${escapeHtml(comp)}</span>
                        <div class="distribucion-track">
                            <div class="distribucion-fill" style="width:${pct}%;"></div>
                        </div>
                        <span class="distribucion-count">${count}</span>
                    </div>
                `;
            }).join("");
        }
    }
}

function updatePolizasBulkBar() {
    const bar = document.getElementById("polizas-bulk-bar");
    const countEl = document.getElementById("polizas-selected-count");
    if (!bar || !countEl) return;
    countEl.textContent = selectedPolizaIds.size;
    bar.classList.toggle("hidden", selectedPolizaIds.size === 0);
}

function togglePolizaSelection(id, checked) {
    if (checked) selectedPolizaIds.add(id);
    else selectedPolizaIds.delete(id);
    updatePolizasBulkBar();
    syncSelectAllPolizasCheckbox();
}

function toggleSelectAllPolizas(checked) {
    const allFiltered = getFilteredPolizasList();
    const pageSize = getPageSizeValue("page-size-polizas");
    const { pageItems } = paginateItems(allFiltered, polizasCurrentPage, pageSize);
    pageItems.forEach(p => {
        if (checked) selectedPolizaIds.add(p.id);
        else selectedPolizaIds.delete(p.id);
    });
    updatePolizasBulkBar();
    renderPolizas();
}

function syncSelectAllPolizasCheckbox() {
    const cb = document.getElementById("select-all-polizas");
    if (!cb) return;
    const allFiltered = getFilteredPolizasList();
    const pageSize = getPageSizeValue("page-size-polizas");
    const { pageItems } = paginateItems(allFiltered, polizasCurrentPage, pageSize);
    cb.checked = pageItems.length > 0 && pageItems.every(p => selectedPolizaIds.has(p.id));
}

function eliminarPolizasSeleccionadas() {
    if (selectedPolizaIds.size === 0) return;
    const count = selectedPolizaIds.size;
    if (!confirm(`¿Seguro que desea eliminar ${count} póliza(s) seleccionada(s)? Esta acción no se puede deshacer.`)) {
        return;
    }

    DB.deletePolizasByIds(Array.from(selectedPolizaIds));
    selectedPolizaIds.clear();
    updatePolizasBulkBar();
    renderPolizas();
    renderClientesPage();
    renderCompaniasWorkspace();
    syncSystemNotifications();
    renderInicioClosableNotices();
}

function getEstadoPolizaSimpleHtml(p) {
    const st = getPolizaVigenciaStatus(p);
    if (st === "ANULADA") {
        return `<span class="badge badge-anulada">Anulada</span>`;
    }
    if (st === "VENCIDA") {
        return `<span class="badge badge-vencida">Vencida</span>`;
    }
    return `<span class="badge badge-auto">Vigente</span>`;
}

function renderPolizas() {
    const allPolizas = DB.getPolizas();
    renderPolizasPanelSummary(allPolizas);

    const tbody = document.getElementById("policies-tbody");
    const allFiltered = getFilteredPolizasList();
    const pageSize = getPageSizeValue("page-size-polizas");
    const pagination = paginateItems(allFiltered, polizasCurrentPage, pageSize);
    polizasCurrentPage = pagination.currentPage;
    const polizas = pagination.pageItems;

    tbody.innerHTML = "";
    if (polizas.length === 0) {
        tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding: 2rem; color: #64748b;">No se encontraron pólizas con los filtros actuales.</td></tr>`;
        syncSelectAllPolizasCheckbox();
        renderPaginationBar("polizas-pagination-bar", pagination, "setPolizasPage");
        return;
    }

    polizas.forEach(p => {
        const compBadge = getCompanyBadgeClass(p.compania);
        const daysLeft = getDaysUntilDate(p.finVigencia);
        const vigStatus = getPolizaVigenciaStatus(p);

        let finClass = "fin-vigencia-tag";
        let avisoVenc = "";
        if (vigStatus === "VIGENTE" && daysLeft !== null) {
            if (daysLeft < 0) {
                finClass += " fin-vigencia-expired";
                avisoVenc = `<div style="font-size:0.7rem; color:#dc2626; font-weight:700;">Vencida hace ${Math.abs(daysLeft)}d</div>`;
            } else if (daysLeft <= 15) {
                finClass += " fin-vigencia-soon";
                avisoVenc = `<div style="font-size:0.7rem; color:#b45309; font-weight:700;">Vence en ${daysLeft}d</div>`;
            } else if (daysLeft <= 30) {
                finClass += " fin-vigencia-soon";
                avisoVenc = `<div style="font-size:0.7rem; color:#b45309; font-weight:600;">Próxima (${daysLeft}d)</div>`;
            }
        }

        const estadoSimpleHtml = getEstadoPolizaSimpleHtml(p);

        const b = p.bien || {};
        const ramoTexto = p.ramo || b.tipo || "Riesgo";
        let bienDetalle = "";
        if (b.tipoKey === "auto") {
            const vehDesc = [b.marca, b.modelo, b.anio].filter(Boolean).join(" ");
            const patDesc = b.patente ? `Patente: <strong>${escapeHtml(b.patente)}</strong>` : "";
            const cobDesc = b.cobertura ? ` • ${escapeHtml(b.cobertura)}` : "";
            bienDetalle = `<div>${escapeHtml(vehDesc)}${cobDesc}</div>${patDesc ? `<div style="font-size:0.74rem; color:#334155;">${patDesc}</div>` : ""}`;
        } else if (b.tipoKey === "casa") {
            bienDetalle = `<div style="font-size:0.75rem; color:#334155;">${escapeHtml([b.rubro, b.domicilio].filter(Boolean).join(" — "))}</div>`;
        } else if (b.detalle) {
            bienDetalle = `<div style="font-size:0.75rem; color:#334155;">${escapeHtml(b.detalle)}</div>`;
        }

        const notaHtml = p.nota
            ? `<div class="note-preview"><i class="fa-regular fa-note-sticky"></i> ${escapeHtml(p.nota)}</div>`
            : "";

        const venceHoy = isCobranzaVenceHoy(p);
        const effCobDate = getEffectiveCobranzaDate(p);
        const cobranzaBadge = venceHoy
            ? `<div class="cobranza-today-tag"><i class="fa-solid fa-bell"></i> Cobranza vence hoy${p.notaCobranza ? `: ${escapeHtml(p.notaCobranza)}` : ""}</div>`
            : (normalizeSearchText(p.pago).includes("efectivo") && effCobDate && vigStatus === "VIGENTE"
                ? `<div class="muted-text" style="font-size:0.7rem;">Vto. efectivo: ${formatDate(effCobDate)}</div>`
                : "");

        const checked = selectedPolizaIds.has(p.id) ? "checked" : "";
        const anularBtn = vigStatus !== "ANULADA"
            ? `<button class="btn-outline-xs btn-pol-action" style="color:#b91c1c; border-color:#fecaca;" onclick="openAnularPolizaModal('${p.id}')" title="Anular póliza"><i class="fa-solid fa-ban"></i> Anular</button>`
            : `<button class="btn-secondary btn-pol-action" onclick="reactivarPoliza('${p.id}')" title="Reactivar póliza"><i class="fa-solid fa-rotate-left"></i> Activar</button>`;

        const tr = document.createElement("tr");
        tr.innerHTML = `
            <td class="col-check">
                <input type="checkbox" ${checked} onchange="togglePolizaSelection('${p.id}', this.checked)">
            </td>
            <td><strong>#${escapeHtml(p.numero)}</strong></td>
            <td>
                <div><strong>${escapeHtml(p.clienteNombre)}</strong></div>
                <div class="muted-text">DNI/CUIT: ${escapeHtml(p.clienteDni)}</div>
            </td>
            <td>
                <span class="badge badge-info">${escapeHtml(ramoTexto)}</span>
                <div style="margin-top:0.2rem;">${bienDetalle}</div>
            </td>
            <td><span class="badge ${compBadge}">${escapeHtml(p.compania)}</span></td>
            <td>
                <span class="${finClass}">${formatDate(p.finVigencia)}</span>
                ${avisoVenc}
            </td>
            <td>
                <div>${escapeHtml(p.pago)}</div>
                ${cobranzaBadge}
                ${notaHtml}
            </td>
            <td>${estadoSimpleHtml}</td>
            <td>
                <div class="actions-cell-nowrap">
                    <button class="btn-primary btn-pol-action" onclick="verDetalle('${p.id}')" title="Ver detalle"><i class="fa-solid fa-eye"></i> Ver</button>
                    <button class="btn-outline-dark btn-pol-action" onclick="openPolizaModal('${p.id}')" title="Editar póliza"><i class="fa-solid fa-pen"></i> Editar</button>
                    ${anularBtn}
                </div>
            </td>
        `;
        tbody.appendChild(tr);
    });

    syncSelectAllPolizasCheckbox();
    renderPaginationBar("polizas-pagination-bar", pagination, "setPolizasPage");
}

function verDetalle(id) {
    const p = DB.getPolizas().find(item => item.id === id);
    if (!p) return;

    const b = p.bien || {};
    let bienHtml = "";
    if (b.tipoKey === "auto") {
        bienHtml = `
            <p><strong>Vehículo:</strong> ${escapeHtml(b.marca || "-")} ${escapeHtml(b.modelo || "-")} (${escapeHtml(b.anio || "-")})</p>
            <p><strong>Patente / Dominio:</strong> ${escapeHtml(b.patente || "-")}</p>
            <p><strong>N° Motor:</strong> ${escapeHtml(b.motor || "-")} | <strong>N° Chasis:</strong> ${escapeHtml(b.chasis || "-")}</p>
            <p><strong>Cobertura:</strong> ${escapeHtml(b.cobertura || "-")}</p>
        `;
    } else if (b.tipoKey === "casa") {
        bienHtml = `
            <p><strong>Rubro / Uso:</strong> ${escapeHtml(b.rubro || "-")}</p>
            <p><strong>Domicilio del Riesgo:</strong> ${escapeHtml(b.domicilio || "-")}</p>
        `;
    } else {
        bienHtml = `<p><strong>Detalle del Riesgo:</strong> ${escapeHtml(b.detalle || "-")}</p>`;
    }

    const vigStatus = getPolizaVigenciaStatus(p);
    const estadoDetalle = vigStatus === "ANULADA"
        ? `<span class="badge badge-anulada">Anulada</span> (${escapeHtml(p.motivoAnulacion || "Sin motivo")} el ${formatDate(p.fechaAnulacion)})`
        : vigStatus === "VENCIDA"
            ? `<span class="badge badge-vencida">Vencida</span>`
            : `<span class="badge badge-auto">Vigente</span>`;

    const hilo = getPolizaHilo(p.id);
    const hiloHtml = hilo.length > 0
        ? `<hr><p><strong><i class="fa-solid fa-link"></i> Hilo de Renovaciones de esta Póliza:</strong></p>` +
          hilo.map(h => `<div style="font-size:0.8rem; margin-bottom:0.25rem;">• Póliza <strong>#${escapeHtml(h.numero)}</strong> (${escapeHtml(h.compania)}) — ${formatDate(h.inicioVigencia)} al ${formatDate(h.finVigencia)} [${getPolizaVigenciaStatus(h)}]</div>`).join("")
        : "";

    const adjuntos = Array.isArray(p.adjuntos) ? p.adjuntos : [];
    const adjuntosHtml = adjuntos.length > 0
        ? `<hr><p><strong><i class="fa-solid fa-paperclip"></i> Adjuntos de la póliza (${adjuntos.length}):</strong></p>` +
          adjuntos.map(a => `
            <div class="material-item">
                <span><strong>${escapeHtml(a.nombre)}</strong> <small class="muted-text">(${escapeHtml(a.tamano || "")})</small></span>
                <div class="actions-cell">
                    ${a.dataUrl ? `
                        <button type="button" class="btn-outline-dark btn-xs" onclick="openFilePreview('${escapeAttr(a.nombre)}', '${escapeAttr(a.dataUrl)}', '${escapeAttr(a.tipo || "")}', '${escapeAttr(a.nombre)}')">
                            <i class="fa-solid fa-eye"></i> Ver
                        </button>
                        <a href="${a.dataUrl}" download="${escapeAttr(a.nombre)}" class="btn-primary btn-xs" style="text-decoration:none;">
                            <i class="fa-solid fa-download"></i> Bajar
                        </a>
                    ` : `<span class="muted-text">Sin archivo</span>`}
                </div>
            </div>
          `).join("")
        : "";

    document.getElementById("detalle-body").innerHTML = `
        <p><strong>Compañía:</strong> ${escapeHtml(p.compania)} | <strong>Póliza N°:</strong> ${escapeHtml(p.numero)} | <strong>Ramo:</strong> ${escapeHtml(p.ramo || b.tipo || "-")}</p>
        <p><strong>Estado:</strong> ${estadoDetalle}</p>
        <p><strong>Asegurado:</strong> ${escapeHtml(p.clienteNombre)} (DNI/CUIT: ${escapeHtml(p.clienteDni)})</p>
        <p><strong>Contacto:</strong> Tel: ${escapeHtml(p.clienteTelefono || "-")} | Mail: ${escapeHtml(p.clienteMail || "-")} | Domicilio: ${escapeHtml(p.clienteDomicilio || "-")}</p>
        ${p.clienteNota ? `<p><strong>Nota del asegurado:</strong> ${escapeHtml(p.clienteNota)}</p>` : ""}
        <hr>
        ${bienHtml}
        <hr>
        <p><strong>Vigencia:</strong> Desde ${formatDate(p.inicioVigencia)} hasta ${formatDate(p.finVigencia)}</p>
        <p><strong>Forma de Pago:</strong> ${escapeHtml(p.pago)}</p>
        ${normalizeSearchText(p.pago).includes("efectivo") ? `<p><strong>Cobranza en efectivo:</strong> Vence ${formatDate(getEffectiveCobranzaDate(p))} ${p.notaCobranza ? `• Nota: ${escapeHtml(p.notaCobranza)}` : ""}</p>` : ""}
        <p><strong>Renovación Automática:</strong> ${p.noRenovacionAuto ? "NO (avisa 15 días antes)" : "Sí"}</p>
        ${p.nota ? `<p><strong>Nota de la póliza:</strong> ${escapeHtml(p.nota)}</p>` : ""}
        ${hiloHtml}
        ${adjuntosHtml}
    `;

    document.getElementById("btn-detalle-editar").onclick = () => {
        closeModal("modal-detalle");
        openPolizaModal(p.id);
    };

    document.getElementById("btn-detalle-anular").onclick = () => {
        closeModal("modal-detalle");
        openAnularPolizaModal(p.id);
    };

    document.getElementById("btn-detalle-siniestro").onclick = () => {
        closeModal("modal-detalle");
        openSiniestroModal(null, p);
    };

    openModal("modal-detalle");
}

// ==========================================
// 6. CARGA MASIVA DESDE EXCEL (.XLSX / .XLS)
// ==========================================
const SPREADSHEET_TEMPLATE_COLUMNS = [
    "Nombre",
    "Apellido",
    "DNI",
    "Póliza",
    "Domicilio",
    "Teléfono",
    "Correo electrónico",
    "Ramo",
    "Marca",
    "Modelo",
    "Año",
    "Patente",
    "Motor",
    "Chasis",
    "Cobertura"
];

document.getElementById("form-masiva").addEventListener("submit", (e) => {
    e.preventDefault();
    const compania = document.getElementById("masiva-compania").value;
    const pagoDefault = document.getElementById("masiva-pago").value;
    const fileInput = document.getElementById("masiva-file");

    if (typeof XLSX === "undefined") {
        alert("La librería de Excel (XLSX) no se cargó. Verificá tu conexión a internet o si el bloqueador la detuvo.");
        return;
    }
    if (!compania) {
        alert("Seleccione una compañía aseguradora.");
        return;
    }
    if (!fileInput.files.length) {
        alert("Seleccione un archivo Excel.");
        return;
    }

    const file = fileInput.files[0];
    const reader = new FileReader();

    reader.onload = function (evt) {
        try {
            const data = new Uint8Array(evt.target.result);
            const workbook = XLSX.read(data, { type: "array", cellDates: false });

            let rawRows = [];
            for (const sheetName of workbook.SheetNames) {
                const worksheet = workbook.Sheets[sheetName];
                const extracted = extractSheetRowsAutoHeader(worksheet);
                if (extracted.length > 0) {
                    rawRows = extracted;
                    break;
                }
            }

            if (!rawRows.length) {
                alert("El archivo Excel está vacío o no tiene filas de datos.");
                return;
            }

            const normalizedRows = rawRows.map(r => normalizeExcelRowToPolicySchema(r, compania, pagoDefault));
            const validRows = normalizedRows.filter(item => {
                const nom = normalizeSearchText(item.nombreAsegurado);
                const pol = normalizeSearchText(item.numeroPoliza);
                const isSummaryRow = /^(total|totales|subtotal|subtotales|cantidad|registros)\b/.test(nom) ||
                                     /^(total|totales|subtotal|subtotales)\b/.test(pol);
                return !isSummaryRow && item.nombreAsegurado && (item.numeroPoliza || item.dni);
            });

            if (validRows.length === 0) {
                alert("No se encontraron filas válidas con número de póliza, asegurado o DNI/CUIT en el Excel.");
                return;
            }

            let clientes = DB.getClientes();
            let polizas = DB.getPolizas();
            let clientesCreados = 0;
            let clientesActualizados = 0;
            let polizasCreadas = 0;
            let polizasActualizadas = 0;

            validRows.forEach((item, idx) => {
                const dniClean = String(item.dni || "").trim();
                const nombreClean = String(item.nombreAsegurado || "").trim();

                let cliente = clientes.find(c =>
                    (dniClean && String(c.dni).trim().toLowerCase() === dniClean.toLowerCase()) ||
                    (!dniClean && nombreClean && normalizeSearchText(c.nombre) === normalizeSearchText(nombreClean))
                );

                if (!cliente) {
                    cliente = {
                        id: nextUid(`CLI-XLS-${idx}`),
                        tipoCliente: item.tipoCliente || "PERSONA",
                        apellido: item.apellido || "",
                        primerNombre: item.primerNombre || "",
                        razonSocial: item.tipoCliente === "EMPRESA" ? (nombreClean || item.apellido || "") : "",
                        nombre: nombreClean || `Asegurado DNI ${dniClean || idx + 1}`,
                        dni: dniClean || `S/D-${idx + 1}`,
                        domicilio: item.domicilio || "",
                        telefono: item.telefono || "",
                        mail: item.mail || "",
                        nota: item.nota || ""
                    };
                    clientes.push(cliente);
                    clientesCreados++;
                } else {
                    let touched = false;
                    if (nombreClean && (!cliente.nombre || cliente.nombre.startsWith("Asegurado DNI") || cliente.nombre !== nombreClean)) {
                        cliente.nombre = nombreClean;
                        touched = true;
                    }
                    if (item.apellido && !cliente.apellido) {
                        cliente.apellido = item.apellido;
                        touched = true;
                    }
                    if (item.primerNombre && !cliente.primerNombre) {
                        cliente.primerNombre = item.primerNombre;
                        touched = true;
                    }
                    if (item.domicilio && item.domicilio !== cliente.domicilio) {
                        cliente.domicilio = item.domicilio;
                        touched = true;
                    }
                    if (item.telefono && item.telefono !== cliente.telefono) {
                        cliente.telefono = item.telefono;
                        touched = true;
                    }
                    if (item.mail && item.mail !== cliente.mail) {
                        cliente.mail = item.mail;
                        touched = true;
                    }
                    if (touched) clientesActualizados++;
                }

                const numeroPol = String(item.numeroPoliza || `IMP-${idx + 1}`).trim();
                const bienObj = {
                    tipoKey: item.esVehiculo ? "auto" : (item.esInmueble ? "casa" : "otro"),
                    tipo: item.ramo || "Automotor",
                    marca: item.marca || "",
                    modelo: item.modelo || "",
                    anio: item.anio || "",
                    patente: String(item.patente || "").trim().toUpperCase(),
                    motor: String(item.motor || "").trim(),
                    chasis: String(item.chasis || "").trim(),
                    cobertura: item.cobertura || "",
                    rubro: item.rubro || "",
                    domicilio: item.domicilioRiesgo || item.domicilio || "",
                    detalle: item.detalleRiesgo || item.cobertura || ""
                };

                const existingPolIdx = polizas.findIndex(
                    p => String(p.numero).trim().toLowerCase() === numeroPol.toLowerCase() && p.compania === compania
                );

                const polizaObj = {
                    id: existingPolIdx >= 0 ? polizas[existingPolIdx].id : nextUid(`POL-XLS-${idx}`),
                    clienteId: cliente.id,
                    clienteNombre: cliente.nombre,
                    clienteDni: cliente.dni,
                    clienteTelefono: cliente.telefono,
                    clienteMail: cliente.mail,
                    clienteDomicilio: cliente.domicilio,
                    clienteNota: cliente.nota || "",
                    compania,
                    ramo: item.ramo || "Automotor",
                    renuevaDeId: existingPolIdx >= 0 ? (polizas[existingPolIdx].renuevaDeId || "") : "",
                    numero: numeroPol,
                    pago: item.pago || pagoDefault,
                    estado: existingPolIdx >= 0 ? (polizas[existingPolIdx].estado || "VIGENTE") : "VIGENTE",
                    motivoAnulacion: existingPolIdx >= 0 ? (polizas[existingPolIdx].motivoAnulacion || "") : "",
                    fechaAnulacion: existingPolIdx >= 0 ? (polizas[existingPolIdx].fechaAnulacion || "") : "",
                    nota: item.nota || (existingPolIdx >= 0 ? polizas[existingPolIdx].nota || "" : ""),
                    inicioVigencia: item.inicioVigencia || getTodayIsoLocal(),
                    finVigencia: item.finVigencia || getTodayIsoLocal(),
                    bien: bienObj,
                    adjuntos: existingPolIdx >= 0 && Array.isArray(polizas[existingPolIdx].adjuntos) ? polizas[existingPolIdx].adjuntos : [],
                    noRenovacionAuto: false
                };

                if (existingPolIdx >= 0) {
                    polizas[existingPolIdx] = polizaObj;
                    polizasActualizadas++;
                } else {
                    polizas.push(polizaObj);
                    polizasCreadas++;
                }
            });

            // Sincronizar datos del cliente en todas sus pólizas existentes por si una fila posterior completó datos
            const clientesMap = new Map(clientes.map(c => [c.id, c]));
            polizas = polizas.map(p => {
                const c = clientesMap.get(p.clienteId);
                if (!c) return p;
                return {
                    ...p,
                    clienteNombre: c.nombre,
                    clienteDni: c.dni,
                    clienteTelefono: c.telefono || p.clienteTelefono || "",
                    clienteMail: c.mail || p.clienteMail || "",
                    clienteDomicilio: c.domicilio || p.clienteDomicilio || "",
                    clienteNota: c.nota || p.clienteNota || ""
                };
            });

            DB.saveAllClientes(clientes);
            DB.saveAllPolizas(polizas);

            closeModal("modal-masiva");
            document.getElementById("form-masiva").reset();
            populateClientesSelect();
            renderCompanyFiltersAndSelects();
            renderPolizas();
            renderClientesPage();
            renderCompaniasWorkspace();
            syncSystemNotifications();
            renderInicioClosableNotices();

            alert(
                `Importación completada para ${compania}:\n` +
                `• Asegurados nuevos: ${clientesCreados} (${clientesActualizados} actualizados)\n` +
                `• Pólizas nuevas: ${polizasCreadas}\n` +
                `• Pólizas actualizadas: ${polizasActualizadas}`
            );
        } catch (err) {
            console.error(err);
            alert("No se pudo leer el archivo Excel. Verifique que sea un .xlsx o .xls válido.");
        }
    };

    reader.readAsArrayBuffer(file);
});

function extractSheetRowsAutoHeader(worksheet) {
    const matrix = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: "" });
    if (!Array.isArray(matrix) || matrix.length === 0) return [];

    const headerKeywords = [
        "nombre", "apellido", "dni", "cuit", "cuil", "documento",
        "poliza", "póliza", "nro poliza", "numero de poliza", "certificado",
        "domicilio", "direccion", "dirección", "telefono", "teléfono",
        "correo", "correo electronico", "correo electrónico", "mail", "email",
        "ramo", "riesgo", "marca", "modelo", "año", "anio", "ano",
        "patente", "dominio", "motor", "chasis", "cobertura",
        "asegurado", "cliente", "titular", "razon social", "vigencia", "vencimiento"
    ];

    let headerRowIndex = 0;
    let bestScore = -1;

    const scanLimit = Math.min(matrix.length, 15);
    for (let i = 0; i < scanLimit; i++) {
        const rowCells = matrix[i].map(c => normalizeSearchText(c)).filter(Boolean);
        if (rowCells.length === 0) continue;
        let score = 0;
        rowCells.forEach(cell => {
            if (headerKeywords.some(kw => cell === kw || cell.includes(kw))) {
                score++;
            }
        });
        if (score > bestScore) {
            bestScore = score;
            headerRowIndex = i;
        }
    }

    const rawHeaders = matrix[headerRowIndex].map((h, idx) => {
        const clean = String(h ?? "").trim();
        return clean || SPREADSHEET_TEMPLATE_COLUMNS[idx] || `Columna_${idx + 1}`;
    });

    const dataRows = [];
    for (let r = headerRowIndex + 1; r < matrix.length; r++) {
        const rowArr = matrix[r];
        const hasAnyValue = rowArr.some(v => String(v ?? "").trim() !== "");
        if (!hasAnyValue) continue;

        const obj = {};
        SPREADSHEET_TEMPLATE_COLUMNS.forEach(tplCol => {
            obj[tplCol] = "";
        });
        rawHeaders.forEach((h, idx) => {
            obj[h] = rowArr[idx] !== undefined ? rowArr[idx] : "";
        });
        dataRows.push(obj);
    }

    return dataRows;
}

// Extrae un documento real (DNI 7-8 dígitos o CUIT XX-XXXXXXXX-X / J30-XXXXXXXX-X)
// de la columna "Cliente" de los reportes. Devuelve "" si es un código interno
// (ej: "D0000032218226") o cualquier otra cosa que no sea un documento.
function extraerDocumentoDeCliente(rawVal) {
    const s = String(rawVal || "").trim();
    if (!s) return "";
    if (/^\d{7,8}$/.test(s)) return s;
    if (/^[A-Za-z]?\d{2}-\d{8}-\d$/.test(s)) return s;
    return "";
}

function normalizeExcelRowToPolicySchema(row, compania, pagoDefault) {
    const entries = Object.entries(row).map(([k, v]) => [normalizeSearchText(k), String(v ?? "").trim()]);
    const findVal = (candidates) => {
        for (const cand of candidates) {
            const normCand = normalizeSearchText(cand);
            const exact = entries.find(([k, val]) => k === normCand && val !== "");
            if (exact) return exact[1];
        }
        for (const cand of candidates) {
            const normCand = normalizeSearchText(cand);
            const partial = entries.find(([k, val]) => k.includes(normCand) && val !== "");
            if (partial) return partial[1];
        }
        return "";
    };

    const dniDirecto = findVal(["dni", "cuit", "cuil", "documento", "nro doc", "n doc", "identificacion"]);
    const clienteCol = findVal(["cliente"]);
    const docDeCliente = extraerDocumentoDeCliente(clienteCol);
    const esCuitDeCliente = /^[A-Za-z]?\d{2}-\d{8}-\d$/.test(String(docDeCliente).trim());
    const dni = dniDirecto || docDeCliente;

    let apellido = findVal(["apellido", "apellidos"]);
    let nombreSolo = findVal(["nombre", "nombres", "primer nombre"]);
    // Nombre real: Denominación primero; "Cliente" solo si NO es un nro./CUIT/código interno
    const denominacion = findVal(["denominacion", "denominacia3n", "asegurado", "nombre y apellido", "apellido y nombre", "titular", "razon social"]);

    let nombreAsegurado = denominacion;
    if (!nombreAsegurado && (apellido || nombreSolo)) {
        nombreAsegurado = apellido && nombreSolo
            ? `${apellido.toUpperCase()}, ${nombreSolo.toUpperCase()}`
            : (apellido || nombreSolo).toUpperCase();
    }
    if (!nombreAsegurado && clienteCol) {
        const esCodigoInterno = /^[A-Za-z]\d{8,}$/.test(clienteCol) || /^\d+$/.test(clienteCol);
        if (!docDeCliente && !esCodigoInterno) {
            nombreAsegurado = clienteCol;
        }
    }

    let tipoCliente = /s\.?a\.?|s\.?r\.?l\.?|empresa|sociedad|transport|comercio|sa\b|srl\b|consorcio/i.test(nombreAsegurado)
        ? "EMPRESA"
        : "PERSONA";
    if (esCuitDeCliente) tipoCliente = "EMPRESA";

    // Denominación completa ("MAINELLA GABRIEL GUSTAVO") -> "APELLIDO, NOMBRE"
    if (tipoCliente === "PERSONA" && nombreAsegurado && !apellido && !nombreSolo && !nombreAsegurado.includes(",")) {
        const partes = nombreAsegurado.trim().split(/\s+/);
        if (partes.length > 1) {
            apellido = partes[0].toUpperCase();
            nombreSolo = partes.slice(1).join(" ").toUpperCase();
            nombreAsegurado = `${apellido}, ${nombreSolo}`;
        }
    }

    const mail = findVal(["correo electronico", "correo electrónico", "correo", "mail", "email", "e-mail"]);
    const telefono = findVal(["telefono", "teléfono", "tel", "celular", "cel", "whatsapp", "movil"]);
    const domicilio = findVal(["domicilio", "direccion", "dirección", "calle", "localidad"]);
    const numeroPoliza = findVal(["poliza", "pa3liza", "póliza", "nro poliza", "n poliza", "numero de poliza", "num poliza", "certificado"]);
    const ramoRaw = findVal(["ramo", "riesgo", "tipo de seguro", "seccion", "sección"]);

    const marca = findVal(["marca", "marca vehiculo", "marca auto"]);
    const modelo = findVal(["modelo", "modelo vehiculo", "version", "versión", "descripcion"]);
    const anio = findVal(["anio", "año", "ano", "modelo ano"]);
    const patente = findVal(["patente", "dominio", "chapapatente", "nro patente"]);
    const motor = findVal(["motor", "nro motor", "n motor", "numero de motor"]);
    const chasis = findVal(["chasis", "nro chasis", "n chasis", "bastidor", "numero de chasis"]);
    const cobertura = findVal(["cobertura", "plan", "producto", "suma asegurada"]);

    const rubro = findVal(["rubro", "uso", "destino"]);
    const domicilioRiesgo = findVal(["domicilio riesgo", "ubicacion", "ubicación"]);
    const detalleRiesgo = findVal(["detalle", "observaciones riesgo", "bien"]);
    const nota = findVal(["nota", "observacion", "observación", "observaciones", "comentario"]);
    const pago = findVal(["forma de pago", "pago", "medio de pago", "cobranza"]) || pagoDefault;

    const inicioRaw = findVal(["inicio", "inicio vigencia", "desde", "vigencia desde", "fecha inicio", "alta"]);
    const finRaw = findVal(["fin", "fin vigencia", "hasta", "vigencia hasta", "vencimiento", "vto", "fecha vencimiento"]);

    const ramoCodeRaw = String(ramoRaw || "").trim();
    const esArchivoSancor = normalizeSearchText(compania).includes("sancor");
    let ramoNorm;
    if (esArchivoSancor && SANCOR_RAMO_CODES[ramoCodeRaw]) {
        ramoNorm = SANCOR_RAMO_CODES[ramoCodeRaw];
    } else if (esArchivoSancor && /^\d+$/.test(ramoCodeRaw)) {
        ramoNorm = `Ramo ${ramoCodeRaw}`;
    } else {
        ramoNorm = mapExcelRamo(ramoRaw, patente, motor, chasis, marca);
    }
    const esVehiculo = ["Automotor", "Motovehículo", "Flota"].includes(ramoNorm) || Boolean(patente || motor || chasis);
    const esInmueble = ["Combinado familiar", "Integral de comercio", "Incendio"].includes(ramoNorm);

    return {
        compania,
        tipoCliente,
        apellido: apellido.toUpperCase(),
        primerNombre: nombreSolo.toUpperCase(),
        dni,
        nombreAsegurado,
        mail,
        telefono,
        domicilio,
        numeroPoliza,
        ramo: ramoNorm,
        esVehiculo,
        esInmueble,
        marca,
        modelo,
        anio,
        patente,
        motor,
        chasis,
        cobertura,
        rubro,
        domicilioRiesgo,
        detalleRiesgo,
        nota,
        pago,
        inicioVigencia: parseExcelDateToIso(inicioRaw) || getTodayIsoLocal(),
        finVigencia: parseExcelDateToIso(finRaw) || getTodayIsoLocal()
    };
}

function mapExcelRamo(raw, patente, motor, chasis, marca) {
    const t = normalizeSearchText(raw);
    if (t.includes("moto")) return "Motovehículo";
    if (t.includes("flota")) return "Flota";
    if (t.includes("combinado") || t.includes("hogar") || t.includes("familiar")) return "Combinado familiar";
    if (t.includes("comercio") || t.includes("integral")) return "Integral de comercio";
    if (t.includes("incendio")) return "Incendio";
    if (t.includes("accidente")) return "Accidentes personales";
    if (t.includes("tecnico") || t.includes("técnico")) return "Seguro técnico";
    if (t.includes("responsabilidad") || t.includes("rc")) return "Responsabilidad Civil";
    if (t.includes("art")) return "ART";
    if (t.includes("vida")) return "Seguro de vida";
    if (t.includes("robo")) return "Robo";
    if (t.includes("auto") || t.includes("vehiculo") || t.includes("vehículo") || patente || motor || chasis || marca) {
        return "Automotor";
    }
    return raw || "Automotor";
}

function parseExcelDateToIso(val) {
    if (!val) return "";
    const numVal = Number(String(val).replace(",", "."));
    if (Number.isFinite(numVal) && numVal > 20000 && numVal < 80000) {
        const utcDays = Math.floor(numVal - 25569);
        const dateObj = new Date(utcDays * 86400 * 1000);
        if (!isNaN(dateObj.getTime())) return dateObj.toISOString().slice(0, 10);
    }
    const str = String(val).trim().split(/\s+/)[0];
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
    const matchLatam = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
    if (matchLatam) {
        const d = matchLatam[1].padStart(2, "0");
        const m = matchLatam[2].padStart(2, "0");
        let y = matchLatam[3];
        if (y.length === 2) y = Number(y) > 50 ? `19${y}` : `20${y}`;
        return `${y}-${m}-${d}`;
    }
    const parsed = new Date(str);
    if (!isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
    return "";
}

// ==========================================
// 7. SINIESTROS (CON TRAMITADOR, GESTIONES, DÍAS RESALTADOS Y DOCS)
// ==========================================
function populateSiniestroCompanyFilter() {
    const sel = document.getElementById("filter-siniestro-compania");
    if (!sel) return;
    const prev = sel.value || "TODAS";
    const comps = DB.getCompanias();
    sel.innerHTML = `<option value="TODAS">Todas las compañías</option>`;
    comps.forEach(c => {
        const opt = document.createElement("option");
        opt.value = c;
        opt.textContent = c;
        if (c === prev) opt.selected = true;
        sel.appendChild(opt);
    });
}

function setSiniestroStatusFilter(status, btnEl) {
    currentSiniestroStatusFilter = status;
    siniestrosCurrentPage = 1;
    document.querySelectorAll('[data-siniestro-status]').forEach(b => b.classList.remove("active"));
    if (btnEl) btnEl.classList.add("active");

    const sortWrap = document.getElementById("siniestro-gestion-sort-wrap");
    if (sortWrap) {
        sortWrap.classList.toggle("hidden", status !== "ACTIVOS");
    }
    renderSiniestros();
}

document.getElementById("search-siniestros").addEventListener("input", () => {
    siniestrosCurrentPage = 1;
    renderSiniestros();
});

function populateSiniestroClientesSelect(selectedId = "") {
    populateClientePicker("sin", selectedId);
}

function filterSiniestroClienteOptions() {
    filterClientePickerOptions("sin");
}

function onSelectSiniestroCliente() {
    const cliente = handleClientePicked("sin");
    if (cliente) {
        populateSiniestroPolizasSelect(cliente.id, "");
    }
}

function onSiniestroCompaniaChange() {
    const clienteId = document.getElementById("sin-cliente").value;
    const currentPolId = document.getElementById("sin-poliza").value;
    populateSiniestroPolizasSelect(clienteId, currentPolId);
}

function populateSiniestroPolizasSelect(clienteId, selectedPolizaId = "") {
    const polSelect = document.getElementById("sin-poliza");
    if (!polSelect) return;

    if (!clienteId) {
        polSelect.innerHTML = `<option value="">Seleccione primero un asegurado...</option>`;
        return;
    }

    const compFilter = document.getElementById("sin-compania")?.value || "";
    const vigentesCliente = DB.getPolizas().filter(p =>
        p.clienteId === clienteId &&
        getPolizaVigenciaStatus(p) === "VIGENTE" &&
        (!compFilter || p.compania === compFilter || p.id === selectedPolizaId)
    );

    if (vigentesCliente.length === 0) {
        polSelect.innerHTML = `<option value="">Este asegurado no tiene pólizas vigentes asociadas</option>`;
        return;
    }

    polSelect.innerHTML = "";
    vigentesCliente.forEach(p => {
        const opt = document.createElement("option");
        opt.value = p.id;
        const ramoStr = p.ramo || (p.bien && p.bien.tipo) || "Riesgo";
        const patStr = p.bien && p.bien.patente ? ` • ${p.bien.patente}` : "";
        opt.textContent = `Póliza #${p.numero} (${p.compania} • ${ramoStr}${patStr}) — Vto ${formatDate(p.finVigencia)}`;
        if (p.id === selectedPolizaId) opt.selected = true;
        polSelect.appendChild(opt);
    });
}

function agregarGestionSiniestroTemp() {
    const txtInp = document.getElementById("sin-nueva-gestion-texto");
    const dtInp = document.getElementById("sin-nueva-gestion-fechahora");
    if (!txtInp) return;

    const texto = txtInp.value.trim();
    if (!texto) {
        alert("Escribí el detalle de la gestión realizada.");
        return;
    }

    const fechaHora = dtInp && dtInp.value ? formatDateTimeFromInput(dtInp.value) : formatNowDateTime();
    tempSiniestroGestiones.unshift({
        id: nextUid("GES"),
        fechaHora,
        texto
    });

    txtInp.value = "";
    if (dtInp) dtInp.value = formatDateTimeInputValue(new Date());
    renderTempSiniestroGestiones();
}

function eliminarGestionSiniestroTemp(id) {
    tempSiniestroGestiones = tempSiniestroGestiones.filter(g => g.id !== id);
    renderTempSiniestroGestiones();
}

function renderTempSiniestroGestiones() {
    const box = document.getElementById("sin-gestiones-list");
    if (!box) return;
    if (tempSiniestroGestiones.length === 0) {
        box.innerHTML = `<span class="muted-text">Aún no se cargaron gestiones para este siniestro.</span>`;
        return;
    }

    box.innerHTML = tempSiniestroGestiones.map(g => `
        <div class="gestion-item-row">
            <div>
                <div class="gestion-item-time"><i class="fa-regular fa-clock"></i> ${escapeHtml(g.fechaHora)}</div>
                <div class="gestion-item-text">${escapeHtml(g.texto)}</div>
            </div>
            <button type="button" class="btn-outline-xs" style="color:#ef4444; border-color:#fecaca;" onclick="eliminarGestionSiniestroTemp('${g.id}')">
                <i class="fa-solid fa-trash"></i>
            </button>
        </div>
    `).join("");
}

function agregarDocsSiniestroTemp() {
    const inp = document.getElementById("sin-docs-input");
    if (!inp || !inp.files.length) {
        alert("Seleccioná uno o más documentos (denuncia policial, fotos, presupuestos, etc.).");
        return;
    }
    readFilesAsAttachments(inp.files, tempSiniestroDocs, renderTempSiniestroDocs);
    inp.value = "";
}

function eliminarDocSiniestroTemp(id) {
    tempSiniestroDocs = tempSiniestroDocs.filter(d => d.id !== id);
    renderTempSiniestroDocs();
}

function renderTempSiniestroDocs() {
    renderTempAttachmentList(tempSiniestroDocs, "sin-docs-list", "fa-regular fa-file-pdf", "eliminarDocSiniestroTemp");
}

function openSiniestroModal(siniestroId = null, prefillPoliza = null) {
    populateSiniestroCompanyFilter();
    const comps = DB.getCompanias();
    fillCompanySelect("sin-compania", comps);

    const form = document.getElementById("form-siniestro");
    form.reset();
    document.getElementById("sin-id").value = "";
    tempSiniestroDocs = [];
    tempSiniestroGestiones = [];
    const dtInp = document.getElementById("sin-nueva-gestion-fechahora");
    if (dtInp) dtInp.value = formatDateTimeInputValue(new Date());

    if (siniestroId) {
        const s = DB.getSiniestros().find(item => item.id === siniestroId);
        if (!s) return;

        document.getElementById("modal-siniestro-title").innerHTML = `<i class="fa-solid fa-pen-to-square"></i> Editar Siniestro N° ${escapeHtml(s.numero)}`;
        document.getElementById("sin-id").value = s.id;
        populateSiniestroClientesSelect(s.clienteId || "");
        if (!s.clienteId && s.clienteNombre) {
            document.getElementById("sin-cliente-search").value = s.clienteNombre;
        }
        fillCompanySelect("sin-compania", comps, s.compania);
        populateSiniestroPolizasSelect(s.clienteId || "", s.polizaId || "");

        document.getElementById("sin-numero").value = s.numero;
        document.getElementById("sin-fecha").value = s.fecha;
        document.getElementById("sin-estado").value = SINIESTRO_ESTADOS[s.estado] ? s.estado : "ABIERTO";

        const tram = s.tramitador || {};
        document.getElementById("sin-tramitador-nombre").value = tram.nombre || "";
        document.getElementById("sin-tramitador-tel").value = tram.telefono || "";
        document.getElementById("sin-tramitador-mail").value = tram.mail || "";

        document.getElementById("sin-detalle").value = s.detalle || "";
        document.getElementById("sin-aviso-texto").value = s.avisoTexto || "";
        document.getElementById("sin-aviso-fecha").value = s.avisoFecha || "";
        document.getElementById("sin-aviso-resuelto").checked = !!s.avisoResuelto;

        tempSiniestroGestiones = Array.isArray(s.gestiones) ? [...s.gestiones] : [];
        tempSiniestroDocs = Array.isArray(s.documentos) ? [...s.documentos] : [];
    } else if (prefillPoliza) {
        document.getElementById("modal-siniestro-title").innerHTML = `<i class="fa-solid fa-car-burst"></i> Nuevo Siniestro para Póliza #${escapeHtml(prefillPoliza.numero)}`;
        populateSiniestroClientesSelect(prefillPoliza.clienteId || "");
        fillCompanySelect("sin-compania", comps, prefillPoliza.compania);
        populateSiniestroPolizasSelect(prefillPoliza.clienteId || "", prefillPoliza.id);
        document.getElementById("sin-fecha").value = getTodayIsoLocal();
        document.getElementById("sin-estado").value = "ABIERTO";
    } else {
        document.getElementById("modal-siniestro-title").innerHTML = `<i class="fa-solid fa-car-burst"></i> Nuevo Siniestro`;
        populateSiniestroClientesSelect("");
        document.getElementById("sin-fecha").value = getTodayIsoLocal();
        document.getElementById("sin-estado").value = "ABIERTO";
    }

    renderTempSiniestroGestiones();
    renderTempSiniestroDocs();
    openModal("modal-siniestro");
}

document.getElementById("form-siniestro").addEventListener("submit", (e) => {
    e.preventDefault();
    const existingId = document.getElementById("sin-id").value;
    const clienteId = document.getElementById("sin-cliente").value;
    const clienteSearchRaw = document.getElementById("sin-cliente-search").value.trim();
    const clienteObj = DB.getClientes().find(c => c.id === clienteId);

    const clienteNombre = clienteObj ? clienteObj.nombre : clienteSearchRaw;
    const clienteDni = clienteObj ? clienteObj.dni : "";

    if (!clienteNombre) {
        alert("Seleccione o escriba el nombre del asegurado/cliente.");
        return;
    }

    const compania = document.getElementById("sin-compania").value;
    const polizaId = document.getElementById("sin-poliza").value;
    const polizaObj = DB.getPolizas().find(p => p.id === polizaId);

    if (!polizaObj) {
        alert("Seleccione una póliza vigente asociada al asegurado.");
        return;
    }

    const numero = document.getElementById("sin-numero").value.trim();
    const fecha = document.getElementById("sin-fecha").value;
    const estado = document.getElementById("sin-estado").value;
    const detalle = document.getElementById("sin-detalle").value.trim();
    const avisoTexto = document.getElementById("sin-aviso-texto").value.trim();
    const avisoFecha = document.getElementById("sin-aviso-fecha").value;
    const avisoResuelto = document.getElementById("sin-aviso-resuelto").checked;

    const tramitador = {
        nombre: document.getElementById("sin-tramitador-nombre").value.trim(),
        telefono: document.getElementById("sin-tramitador-tel").value.trim(),
        mail: document.getElementById("sin-tramitador-mail").value.trim()
    };

    const gestionesFinales = [...tempSiniestroGestiones];
    const pendienteTexto = document.getElementById("sin-nueva-gestion-texto")?.value.trim();
    const pendienteDt = document.getElementById("sin-nueva-gestion-fechahora")?.value;
    if (pendienteTexto) {
        gestionesFinales.unshift({
            id: nextUid("GES"),
            fechaHora: pendienteDt ? formatDateTimeFromInput(pendienteDt) : formatNowDateTime(),
            texto: pendienteTexto
        });
    }

    const siniestroObj = {
        id: existingId || nextUid("SIN"),
        clienteId: clienteObj ? clienteObj.id : "",
        clienteNombre,
        clienteDni,
        compania: compania || polizaObj.compania,
        polizaId: polizaObj.id,
        polizaNumero: polizaObj.numero,
        numero,
        fecha,
        estado,
        tramitador,
        detalle,
        gestiones: gestionesFinales,
        documentos: [...tempSiniestroDocs],
        avisoTexto,
        avisoFecha,
        avisoResuelto
    };

    DB.upsertSiniestro(siniestroObj);

    if (avisoTexto && !avisoResuelto && !(SINIESTRO_ESTADOS[estado]?.closed)) {
        pushNotification({
            eventKey: `SIN_AVISO_${siniestroObj.id}_${avisoFecha || getTodayIsoLocal()}_${avisoTexto}`,
            tipo: "Siniestro / Reclamo",
            mensaje: `Sin. #${numero} (${clienteNombre}): ${avisoTexto}${avisoFecha ? ` (Fecha: ${formatDate(avisoFecha)})` : ""}.`
        });
    }

    closeModal("modal-siniestro");
    renderSiniestros();
    syncSystemNotifications();
    renderInicioClosableNotices();
});

function toggleSiniestroGestionesInline(id) {
    if (expandedSiniestroGestionesIds.has(id)) {
        expandedSiniestroGestionesIds.delete(id);
    } else {
        expandedSiniestroGestionesIds.add(id);
    }
    renderSiniestros();
}

function verHistorialSiniestroModal(id) {
    const s = DB.getSiniestros().find(item => item.id === id);
    if (!s) return;

    const stInfo = SINIESTRO_ESTADOS[s.estado] || { label: s.estado, badge: "badge-info", closed: false };
    const tram = s.tramitador || {};
    const gestiones = Array.isArray(s.gestiones) ? s.gestiones : [];
    const docs = Array.isArray(s.documentos) ? s.documentos : [];
    const dias = getDaysElapsedFromDate(s.fecha);

    document.getElementById("historial-siniestro-titulo").innerHTML = `<i class="fa-solid fa-eye"></i> Historial Siniestro #${escapeHtml(s.numero)}`;

    const tramHtml = (tram.nombre || tram.telefono || tram.mail)
        ? `<p><strong>Tramitador asignado:</strong> ${escapeHtml(tram.nombre || "-")} ${tram.telefono ? `• Tel: ${escapeHtml(tram.telefono)}` : ""} ${tram.mail ? `• Mail: ${escapeHtml(tram.mail)}` : ""}</p>`
        : `<p><strong>Tramitador asignado:</strong> <span class="muted-text">No cargado</span></p>`;

    const gestHtml = gestiones.length > 0
        ? gestiones.map(g => `
            <div class="gestion-item-row">
                <div>
                    <div class="gestion-item-time"><i class="fa-regular fa-clock"></i> ${escapeHtml(g.fechaHora)}</div>
                    <div class="gestion-item-text">${escapeHtml(g.texto)}</div>
                </div>
            </div>
        `).join("")
        : `<p class="muted-text">No hay gestiones registradas.</p>`;

    const docsHtml = docs.length > 0
        ? docs.map(d => `
            <div class="material-item">
                <span><strong>${escapeHtml(d.nombre)}</strong> <small class="muted-text">(${escapeHtml(d.tamano || "")})</small></span>
                <div class="actions-cell">
                    ${d.dataUrl ? `
                        <button type="button" class="btn-outline-dark btn-xs" onclick="openFilePreview('${escapeAttr(d.nombre)}', '${escapeAttr(d.dataUrl)}', '${escapeAttr(d.tipo || "")}', '${escapeAttr(d.nombre)}')">
                            <i class="fa-solid fa-eye"></i> Ver
                        </button>
                        <a href="${d.dataUrl}" download="${escapeAttr(d.nombre)}" class="btn-primary btn-xs" style="text-decoration:none;">
                            <i class="fa-solid fa-download"></i> Bajar
                        </a>
                    ` : `<span class="muted-text">Sin archivo</span>`}
                </div>
            </div>
        `).join("")
        : `<p class="muted-text">No hay documentación adjunta.</p>`;

    document.getElementById("historial-siniestro-body").innerHTML = `
        <p><strong>Siniestro N°:</strong> ${escapeHtml(s.numero)} | <strong>Fecha:</strong> ${formatDate(s.fecha)} ${dias !== null ? `(${dias} día(s) transcurridos)` : ""} | <strong>Estado:</strong> <span class="badge ${stInfo.badge}">${escapeHtml(stInfo.label)}</span></p>
        <p><strong>Asegurado / Cliente:</strong> ${escapeHtml(s.clienteNombre)} ${s.clienteDni ? `(DNI/CUIT: ${escapeHtml(s.clienteDni)})` : ""}</p>
        <p><strong>Compañía:</strong> ${escapeHtml(s.compania)} | <strong>Póliza N°:</strong> ${escapeHtml(s.polizaNumero)}</p>
        ${tramHtml}
        ${s.detalle ? `<p><strong>Detalle inicial:</strong> ${escapeHtml(s.detalle)}</p>` : ""}
        ${s.avisoTexto ? `<p><strong>Aviso programado:</strong> ${escapeHtml(s.avisoTexto)} ${s.avisoFecha ? `(Fecha: ${formatDate(s.avisoFecha)})` : ""} ${s.avisoResuelto ? `<span class="badge badge-auto">Realizado</span>` : `<span class="badge badge-warn">Pendiente</span>`}</p>` : ""}
        <hr>
        <p><strong><i class="fa-solid fa-timeline"></i> Gestiones (${gestiones.length}):</strong></p>
        <div class="gestiones-timeline">${gestHtml}</div>
        <hr>
        <p><strong><i class="fa-solid fa-folder-open"></i> Documentación (${docs.length}):</strong></p>
        <div>${docsHtml}</div>
    `;

    document.getElementById("btn-historial-editar-sin").onclick = () => {
        closeModal("modal-historial-siniestro");
        openSiniestroModal(s.id);
    };

    openModal("modal-historial-siniestro");
}

function getFilteredSiniestrosList() {
    const term = normalizeSearchText(document.getElementById("search-siniestros")?.value || "");
    const compFilter = document.getElementById("filter-siniestro-compania")?.value || "TODAS";
    const sortGestion = document.getElementById("sort-siniestros-gestion")?.value || "ANTIGUO_ASC";

    let list = DB.getSiniestros();

    if (currentSiniestroStatusFilter === "ACTIVOS") {
        list = list.filter(s => !(SINIESTRO_ESTADOS[s.estado]?.closed));
    } else if (currentSiniestroStatusFilter === "CERRADO_RESUELTO") {
        list = list.filter(s => s.estado === "CERRADO_RESUELTO");
    } else if (currentSiniestroStatusFilter === "CERRADO_RECHAZADO") {
        list = list.filter(s => s.estado === "CERRADO_RECHAZADO");
    }

    if (compFilter !== "TODAS") {
        list = list.filter(s => s.compania === compFilter);
    }

    if (term) {
        list = list.filter(s => {
            const tram = s.tramitador || {};
            const gestTxt = (s.gestiones || []).map(g => `${g.fechaHora} ${g.texto}`).join(" ");
            const blob = normalizeSearchText([
                s.numero, s.polizaNumero, s.clienteNombre, s.clienteDni,
                s.compania, s.detalle, s.avisoTexto, tram.nombre, tram.telefono, tram.mail, gestTxt
            ].join(" "));
            return blob.includes(term);
        });
    }

    if (currentSiniestroStatusFilter === "ACTIVOS") {
        list.sort((a, b) => {
            const da = String(a.fecha || "9999-12-31");
            const db = String(b.fecha || "9999-12-31");
            return sortGestion === "NUEVO_DESC" ? db.localeCompare(da) : da.localeCompare(db);
        });
    } else {
        list.sort((a, b) => String(b.fecha || "").localeCompare(String(a.fecha || "")));
    }

    return list;
}

function renderSiniestros() {
    const allSiniestros = DB.getSiniestros();
    const activosCount = allSiniestros.filter(s => !(SINIESTRO_ESTADOS[s.estado]?.closed)).length;
    const badge = document.getElementById("siniestros-open-badge");
    if (badge) {
        if (activosCount > 0) {
            badge.textContent = activosCount;
            badge.classList.remove("hidden");
        } else {
            badge.classList.add("hidden");
        }
    }

    const tbody = document.getElementById("siniestros-tbody");
    const allFiltered = getFilteredSiniestrosList();
    const pageSize = getPageSizeValue("page-size-siniestros");
    const pagination = paginateItems(allFiltered, siniestrosCurrentPage, pageSize);
    siniestrosCurrentPage = pagination.currentPage;
    const list = pagination.pageItems;

    tbody.innerHTML = "";
    if (list.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding: 2rem; color: #64748b;">No hay siniestros registrados con este filtro.</td></tr>`;
        renderPaginationBar("siniestros-pagination-bar", pagination, "setSiniestrosPage");
        return;
    }

    list.forEach(s => {
        const stInfo = SINIESTRO_ESTADOS[s.estado] || { label: s.estado, badge: "badge-info", closed: false };
        const compBadge = getCompanyBadgeClass(s.compania);
        const gestiones = Array.isArray(s.gestiones) ? s.gestiones : [];
        const docs = Array.isArray(s.documentos) ? s.documentos : [];
        const tram = s.tramitador || {};
        const diasTranscurridos = getDaysElapsedFromDate(s.fecha);

        const diasResaltadoHtml = (!stInfo.closed && diasTranscurridos !== null && diasTranscurridos > 7)
            ? `<div class="siniestro-dias-resaltado"><i class="fa-solid fa-clock"></i> En gestión hace ${diasTranscurridos} día(s)</div>`
            : "";

        let flagHtml = "";
        if (!stInfo.closed && s.avisoTexto && !s.avisoResuelto) {
            flagHtml = `<div class="siniestro-flag siniestro-flag-active"><i class="fa-solid fa-bell"></i> Aviso: ${escapeHtml(s.avisoTexto)}${s.avisoFecha ? ` (${formatDate(s.avisoFecha)})` : ""}</div>`;
        } else if (stInfo.closed) {
            flagHtml = `<div class="siniestro-flag siniestro-flag-resolved"><i class="fa-solid fa-circle-check"></i> ${escapeHtml(stInfo.label)}</div>`;
        }

        const isGestExpanded = expandedSiniestroGestionesIds.has(s.id);
        const gestionesLinesHtml = isGestExpanded && gestiones.length > 0
            ? gestiones.map(g => `
                <div class="inline-gestion-line">
                    <span class="inline-gestion-date">[${escapeHtml(g.fechaHora)}]</span>
                    <span class="inline-gestion-desc">${escapeHtml(g.texto)}</span>
                </div>
            `).join("")
            : "";

        const gestionesCompactHtml = `
            <div class="inline-gestiones-box">
                <div class="inline-gestiones-header">
                    <span><i class="fa-solid fa-timeline"></i> Gestiones (${gestiones.length})</span>
                    ${gestiones.length > 0
                        ? `<button type="button" class="inline-link-toggle" onclick="toggleSiniestroGestionesInline('${s.id}')">${isGestExpanded ? "Ocultar" : "Ver todas"}</button>`
                        : `<span class="muted-text" style="font-weight:400;">Sin gestiones</span>`}
                </div>
                ${gestionesLinesHtml}
            </div>
        `;

        const docsBadgeHtml = docs.length > 0
            ? `<div class="muted-text" style="font-size:0.72rem; margin-top:0.25rem;"><i class="fa-solid fa-paperclip"></i> Doc: <strong>${docs.length}</strong> archivo(s)</div>`
            : "";

        const tramitadorColHtml = (tram.nombre || tram.telefono || tram.mail)
            ? `<div class="tramitador-inline-box"><i class="fa-solid fa-user-headset"></i> <strong>Tramitador:</strong> ${escapeHtml(tram.nombre || "-")}${tram.telefono ? ` • ${escapeHtml(tram.telefono)}` : ""}${tram.mail ? ` • ${escapeHtml(tram.mail)}` : ""}</div>`
            : `<div class="muted-text" style="font-size:0.72rem; margin-top:0.25rem;"><i class="fa-solid fa-user-headset"></i> Tramitador: Sin asignar</div>`;

        const tr = document.createElement("tr");
        tr.innerHTML = `
            <td><strong>#${escapeHtml(s.numero)}</strong></td>
            <td>
                <div>${formatDate(s.fecha)}</div>
                ${diasResaltadoHtml}
            </td>
            <td>
                <div><strong>${escapeHtml(s.clienteNombre)}</strong></div>
                ${s.clienteDni ? `<div class="muted-text">DNI/CUIT: ${escapeHtml(s.clienteDni)}</div>` : ""}
            </td>
            <td>
                <div><span class="badge ${compBadge}">${escapeHtml(s.compania)}</span></div>
                <div style="margin-top:0.25rem;">Póliza <strong>#${escapeHtml(s.polizaNumero)}</strong></div>
                ${tramitadorColHtml}
            </td>
            <td style="min-width:250px; max-width:360px;">
                ${s.detalle ? `<div style="font-size:0.79rem;">${escapeHtml(s.detalle)}</div>` : ""}
                ${gestionesCompactHtml}
                ${docsBadgeHtml}
                ${flagHtml}
            </td>
            <td><span class="badge ${stInfo.badge}">${escapeHtml(stInfo.label)}</span></td>
            <td>
                <div class="actions-cell">
                    <button class="btn-primary btn-xs" onclick="verHistorialSiniestroModal('${s.id}')" title="Ver historial completo, gestiones y documentos"><i class="fa-solid fa-eye"></i></button>
                    <button class="btn-outline-dark btn-xs" onclick="openSiniestroModal('${s.id}')" title="Editar / agregar gestión"><i class="fa-solid fa-pen"></i></button>
                    <button class="btn-outline-xs" style="color:#ef4444; border-color:#fecaca;" onclick="eliminarSiniestro('${s.id}')" title="Eliminar"><i class="fa-solid fa-trash"></i></button>
                </div>
            </td>
        `;
        tbody.appendChild(tr);
    });

    renderPaginationBar("siniestros-pagination-bar", pagination, "setSiniestrosPage");
}

function eliminarSiniestro(id) {
    if (!confirm("¿Seguro que desea eliminar este registro de siniestro?")) return;
    DB.deleteSiniestro(id);
    expandedSiniestroGestionesIds.delete(id);
    renderSiniestros();
    syncSystemNotifications();
    renderInicioClosableNotices();
}

// ==========================================
// 7B. INICIO: RECORDATORIOS Y PEDIDOS A COMPAÑÍAS
// ==========================================
function renderHomeNotes() {
    const recList = document.getElementById("home-recordatorios-list");
    const pedList = document.getElementById("home-pedidos-list");
    if (!recList || !pedList) return;

    const notes = DB.getHomeNotes();

    if (notes.recordatorios.length === 0) {
        recList.innerHTML = `<p class="muted-text">No hay recordatorios cargados.</p>`;
    } else {
        recList.innerHTML = notes.recordatorios.map(r => `
            <div class="home-note-row ${r.hecho ? "done" : ""}">
                <label class="checkbox-label" style="margin:0; flex:1;">
                    <input type="checkbox" ${r.hecho ? "checked" : ""} onchange="toggleRecordatorioHome('${r.id}')">
                    <span>${escapeHtml(r.texto)}</span>
                </label>
                <button type="button" class="btn-outline-xs" style="color:#ef4444; border-color:#fecaca;" onclick="eliminarRecordatorioHome('${r.id}')" title="Eliminar">
                    <i class="fa-solid fa-trash"></i>
                </button>
            </div>
        `).join("");
    }

    if (notes.pedidosCompanias.length === 0) {
        pedList.innerHTML = `<p class="muted-text">No hay pedidos realizados a compañías registrados.</p>`;
    } else {
        pedList.innerHTML = notes.pedidosCompanias.map(p => `
            <div class="home-note-row ${p.hecho ? "done" : ""}">
                <label class="checkbox-label" style="margin:0; flex:1;">
                    <input type="checkbox" ${p.hecho ? "checked" : ""} onchange="togglePedidoCompaniaHome('${p.id}')">
                    <span>
                        ${p.compania ? `<span class="badge badge-info">${escapeHtml(p.compania)}</span> ` : ""}
                        ${escapeHtml(p.texto)}
                        ${p.fecha ? `<small class="muted-text">(${escapeHtml(p.fecha)})</small>` : ""}
                    </span>
                </label>
                <button type="button" class="btn-outline-xs" style="color:#ef4444; border-color:#fecaca;" onclick="eliminarPedidoCompaniaHome('${p.id}')" title="Eliminar">
                    <i class="fa-solid fa-trash"></i>
                </button>
            </div>
        `).join("");
    }
}

function agregarRecordatorioHome() {
    const inp = document.getElementById("home-recordatorio-input");
    if (!inp) return;
    const texto = inp.value.trim();
    if (!texto) return;
    const notes = DB.getHomeNotes();
    notes.recordatorios.unshift({ id: nextUid("REC"), texto, hecho: false });
    DB.saveHomeNotes(notes);
    inp.value = "";
    renderHomeNotes();
}

function toggleRecordatorioHome(id) {
    const notes = DB.getHomeNotes();
    notes.recordatorios = notes.recordatorios.map(r => r.id === id ? { ...r, hecho: !r.hecho } : r);
    DB.saveHomeNotes(notes);
    renderHomeNotes();
}

function eliminarRecordatorioHome(id) {
    const notes = DB.getHomeNotes();
    notes.recordatorios = notes.recordatorios.filter(r => r.id !== id);
    DB.saveHomeNotes(notes);
    renderHomeNotes();
}

function agregarPedidoCompaniaHome() {
    const compInp = document.getElementById("home-pedido-comp");
    const txtInp = document.getElementById("home-pedido-input");
    if (!txtInp) return;
    const texto = txtInp.value.trim();
    const compania = compInp ? compInp.value.trim() : "";
    if (!texto) return;
    const notes = DB.getHomeNotes();
    notes.pedidosCompanias.unshift({
        id: nextUid("PED"),
        compania,
        texto,
        fecha: formatDate(getTodayIsoLocal()),
        hecho: false
    });
    DB.saveHomeNotes(notes);
    if (compInp) compInp.value = "";
    txtInp.value = "";
    renderHomeNotes();
}

function togglePedidoCompaniaHome(id) {
    const notes = DB.getHomeNotes();
    notes.pedidosCompanias = notes.pedidosCompanias.map(p => p.id === id ? { ...p, hecho: !p.hecho } : p);
    DB.saveHomeNotes(notes);
    renderHomeNotes();
}

function eliminarPedidoCompaniaHome(id) {
    const notes = DB.getHomeNotes();
    notes.pedidosCompanias = notes.pedidosCompanias.filter(p => p.id !== id);
    DB.saveHomeNotes(notes);
    renderHomeNotes();
}

// ==========================================
// 7C. PERFIL DEL PAS Y MI CARPETA
// ==========================================
function getPasProfile() {
    return DB.getPasProfile();
}

function copyTextValue(text, btnEl) {
    const val = String(text || "").trim();
    if (!val || val === "-") {
        alert("No hay dato cargado para copiar.");
        return;
    }

    const onCopied = () => {
        if (!btnEl) return;
        const prevHtml = btnEl.innerHTML;
        btnEl.innerHTML = `<i class="fa-solid fa-check"></i> Copiado`;
        setTimeout(() => {
            btnEl.innerHTML = prevHtml;
        }, 1400);
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(val).then(onCopied).catch(() => {
            fallbackCopyText(val);
            onCopied();
        });
    } else {
        fallbackCopyText(val);
        onCopied();
    }
}

function fallbackCopyText(text) {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
}

function toggleInlineProfileField(fieldKey, showEdit) {
    const viewRow = document.getElementById(`row-pas-${fieldKey}`);
    const editRow = document.getElementById(`edit-row-pas-${fieldKey}`);
    const inlineInp = document.getElementById(`inline-input-${fieldKey}`);
    if (!viewRow || !editRow) return;

    const prof = DB.getPasProfile();
    if (showEdit) {
        if (inlineInp) {
            inlineInp.value = fieldKey === "matricula" ? (prof.matricula || "") : (prof.mail || "");
        }
        viewRow.classList.add("hidden");
        editRow.classList.remove("hidden");
        if (inlineInp) inlineInp.focus();
    } else {
        editRow.classList.add("hidden");
        viewRow.classList.remove("hidden");
    }
}

function saveInlineProfileField(fieldKey) {
    const inlineInp = document.getElementById(`inline-input-${fieldKey}`);
    if (!inlineInp) return;
    const val = inlineInp.value.trim();

    const prof = DB.getPasProfile();
    if (fieldKey === "matricula") {
        prof.matricula = val;
    } else if (fieldKey === "mail") {
        prof.mail = val;
    }
    DB.savePasProfile(prof);
    toggleInlineProfileField(fieldKey, false);
    renderPerfilView();
}

function renderPerfilView() {
    const prof = DB.getPasProfile();

    const dispMat = document.getElementById("display-pas-matricula");
    const dispMail = document.getElementById("display-pas-mail");
    if (dispMat) dispMat.textContent = prof.matricula || "Sin cargar";
    if (dispMail) dispMail.textContent = prof.mail || "Sin cargar";

    draftCbusPerfil = (prof.cbus && prof.cbus.length > 0 ? prof.cbus : [{ id: nextUid("CBU"), banco: "", cbu: "" }]).map(c => ({ ...c }));
    renderDraftCbusPerfil();

    const carpList = document.getElementById("mi-carpeta-list");
    if (carpList) {
        if (!prof.carpeta || prof.carpeta.length === 0) {
            carpList.innerHTML = `<p class="muted-text">Aún no subiste documentos a Mi carpeta.</p>`;
        } else {
            carpList.innerHTML = prof.carpeta.map(item => `
                <div class="material-item">
                    <div>
                        <strong><i class="fa-regular fa-file-lines"></i> ${escapeHtml(item.etiqueta || item.nombre)}</strong>
                        <div class="muted-text" style="font-size:0.72rem;">${escapeHtml(item.nombre)} • Subido: ${formatDate(item.fecha)} ${item.tamano ? `• ${escapeHtml(item.tamano)}` : ""}</div>
                    </div>
                    <div class="actions-cell">
                        ${item.dataUrl ? `
                            <button type="button" class="btn-outline-dark btn-xs" onclick="openFilePreview('${escapeAttr(item.etiqueta || item.nombre)}', '${escapeAttr(item.dataUrl)}', '${escapeAttr(item.tipo || "")}', '${escapeAttr(item.nombre)}')">
                                <i class="fa-solid fa-eye"></i> Ver
                            </button>
                            <a href="${item.dataUrl}" download="${escapeAttr(item.nombre)}" class="btn-primary btn-xs" style="text-decoration:none;">
                                <i class="fa-solid fa-download"></i> Bajar
                            </a>
                        ` : `<span class="muted-text">Sin archivo</span>`}
                        <button type="button" class="btn-outline-xs" style="color:#ef4444; border-color:#fecaca;" onclick="eliminarArchivoMiCarpeta('${item.id}')">
                            <i class="fa-solid fa-trash"></i>
                        </button>
                    </div>
                </div>
            `).join("");
        }
    }
}

function renderDraftCbusPerfil() {
    const box = document.getElementById("pas-cbu-list");
    if (!box) return;

    box.innerHTML = draftCbusPerfil.map((item, idx) => `
        <div class="cbu-row-card">
            <input type="text" placeholder="Banco / Alias (Ej: Macro Comisiones)" value="${escapeAttr(item.banco || "")}" oninput="updateDraftCbu(${idx}, 'banco', this.value)" style="max-width:190px;">
            <input type="text" placeholder="CBU (22 dígitos)" value="${escapeAttr(item.cbu || "")}" oninput="updateDraftCbu(${idx}, 'cbu', this.value)" style="flex:1; min-width:210px;">
            <button type="button" class="btn-outline-dark btn-xs" onclick="copyTextValue(draftCbusPerfil[${idx}]?.cbu || '', this)">
                <i class="fa-regular fa-copy"></i> Copiar CBU
            </button>
            ${draftCbusPerfil.length > 1 ? `
                <button type="button" class="btn-outline-xs" style="color:#ef4444; border-color:#fecaca;" onclick="eliminarFilaCbuPerfil(${idx})" title="Quitar CBU">
                    <i class="fa-solid fa-trash"></i>
                </button>
            ` : ""}
        </div>
    `).join("");
}

function agregarFilaCbuPerfil() {
    draftCbusPerfil.push({ id: nextUid("CBU"), banco: "", cbu: "" });
    renderDraftCbusPerfil();
}

function updateDraftCbu(idx, field, val) {
    if (!draftCbusPerfil[idx]) return;
    draftCbusPerfil[idx][field] = val;
}

function eliminarFilaCbuPerfil(idx) {
    if (draftCbusPerfil.length <= 1) return;
    draftCbusPerfil.splice(idx, 1);
    renderDraftCbusPerfil();
}

function guardarCbusPerfil() {
    const prof = DB.getPasProfile();
    prof.cbus = draftCbusPerfil.map(c => ({
        id: c.id || nextUid("CBU"),
        banco: String(c.banco || "").trim(),
        cbu: String(c.cbu || "").trim()
    }));
    DB.savePasProfile(prof);
    renderPerfilView();
    alert("CBUs del perfil guardados.");
}

function subirArchivoMiCarpeta() {
    const etqInp = document.getElementById("mi-carpeta-etiqueta");
    const fileInp = document.getElementById("mi-carpeta-file");
    if (!fileInp || !fileInp.files.length) {
        alert("Seleccioná un archivo (DNI, CIPAS, Matrícula, IIBB, etc.).");
        return;
    }

    const file = fileInp.files[0];
    const etiqueta = (etqInp && etqInp.value.trim()) || file.name;
    const maxBytes = 2.5 * 1024 * 1024;
    const todayStr = getTodayIsoLocal();
    const sizeLabel = file.size < 1024 * 1024
        ? `${Math.max(1, Math.round(file.size / 1024))} KB`
        : `${(file.size / (1024 * 1024)).toFixed(1)} MB`;

    const prof = DB.getPasProfile();

    if (file.size <= maxBytes) {
        const reader = new FileReader();
        reader.onload = function (evt) {
            prof.carpeta.unshift({
                id: nextUid("CARP"),
                etiqueta,
                nombre: file.name,
                tipo: file.type || "archivo",
                tamano: sizeLabel,
                fecha: todayStr,
                dataUrl: evt.target.result
            });
            DB.savePasProfile(prof);
            if (etqInp) etqInp.value = "";
            fileInp.value = "";
            renderPerfilView();
        };
        reader.readAsDataURL(file);
    } else {
        prof.carpeta.unshift({
            id: nextUid("CARP"),
            etiqueta,
            nombre: file.name,
            tipo: file.type || "archivo",
            tamano: `${sizeLabel} (sin vista previa)`,
            fecha: todayStr,
            dataUrl: ""
        });
        DB.savePasProfile(prof);
        if (etqInp) etqInp.value = "";
        fileInp.value = "";
        alert("El archivo supera 2.5 MB; se guardó su referencia.");
        renderPerfilView();
    }
}

function eliminarArchivoMiCarpeta(id) {
    const prof = DB.getPasProfile();
    prof.carpeta = (prof.carpeta || []).filter(item => item.id !== id);
    DB.savePasProfile(prof);
    renderPerfilView();
}

// ==========================================
// 8. ASISTENTE VIRTUAL POLI (CONVERSACIONAL + ARRASTRABLE)
// ==========================================
let poliInitialized = false;
let poliConversationHistory = [];
let poliWasDragged = false;
let poliCustomOffset = { x: 0, y: 0 };

function initPoliGreeting() {
    const box = document.getElementById("poli-chat-messages");
    if (!box) return;
    if (!poliInitialized) {
        box.innerHTML = "";
        appendPoliMessage(
            "bot",
            "¡Hola! Soy <strong>Poli</strong> 👋. Podés pedirme datos de asegurados, pólizas, vencimientos, cobranzas en efectivo, siniestros, comisiones, agenda o compañías, y seguir preguntándome sobre el mismo tema."
        );
        poliInitialized = true;
    }
}

function handlePoliFabClick() {
    if (poliWasDragged) {
        poliWasDragged = false;
        return;
    }
    togglePoliChat();
}

function togglePoliChat() {
    const win = document.getElementById("poli-chat-window");
    if (!win) return;
    const isOpening = win.classList.contains("hidden");
    win.classList.toggle("hidden");
    if (isOpening) {
        initPoliGreeting();
        const inp = document.getElementById("poli-input");
        if (inp) inp.focus();
    }
}

function clearPoliChat() {
    poliConversationHistory = [];
    poliInitialized = false;
    initPoliGreeting();
}

function applyPoliTransform() {
    const widget = document.getElementById("poli-widget");
    if (!widget) return;
    widget.style.transform = `translate(${poliCustomOffset.x}px, ${poliCustomOffset.y}px)`;
}

function resetPoliPosition() {
    poliCustomOffset = { x: 0, y: 0 };
    applyPoliTransform();
}

function initPoliDraggable() {
    const widget = document.getElementById("poli-widget");
    const fab = document.getElementById("poli-fab");
    const header = document.getElementById("poli-drag-handle");
    if (!widget) return;

    let dragging = false;
    let startX = 0;
    let startY = 0;
    let baseX = 0;
    let baseY = 0;

    const startDrag = (clientX, clientY) => {
        dragging = true;
        poliWasDragged = false;
        startX = clientX;
        startY = clientY;
        baseX = poliCustomOffset.x;
        baseY = poliCustomOffset.y;
    };

    const moveDrag = (clientX, clientY) => {
        if (!dragging) return;
        const dx = clientX - startX;
        const dy = clientY - startY;
        if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
            poliWasDragged = true;
        }
        const maxX = Math.max(120, window.innerWidth - 90);
        const maxY = Math.max(120, window.innerHeight - 90);
        poliCustomOffset.x = Math.max(-20, Math.min(maxX, baseX + dx));
        poliCustomOffset.y = Math.max(-maxY, Math.min(40, baseY + dy));
        applyPoliTransform();
    };

    const endDrag = () => {
        dragging = false;
    };

    const attachHandle = (el) => {
        if (!el) return;
        el.addEventListener("pointerdown", (e) => {
            if (e.target.closest("button")) return;
            startDrag(e.clientX, e.clientY);
        });
    };

    attachHandle(fab);
    attachHandle(header);

    window.addEventListener("pointermove", (e) => moveDrag(e.clientX, e.clientY));
    window.addEventListener("pointerup", endDrag);
}

function appendPoliMessage(sender, htmlText) {
    const box = document.getElementById("poli-chat-messages");
    if (!box) return;
    const div = document.createElement("div");
    div.className = `poli-msg poli-msg-${sender}`;
    div.innerHTML = htmlText;
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
}

function sendPoliQuick(topic) {
    const win = document.getElementById("poli-chat-window");
    if (win && win.classList.contains("hidden")) {
        win.classList.remove("hidden");
        initPoliGreeting();
    }
    const labels = {
        resumen: "Dame un resumen general de la cartera",
        siniestros: "¿Qué siniestros activos tenemos?",
        vencimientos: "¿Qué pólizas están próximas a vencer?"
    };
    const text = labels[topic] || topic;
    appendPoliMessage("user", escapeHtml(text));
    const reply = buildPoliReply(text);
    poliConversationHistory.push({ q: text, a: reply });
    appendPoliMessage("bot", reply);
}

function handlePoliSubmit(e) {
    e.preventDefault();
    const inp = document.getElementById("poli-input");
    if (!inp) return;
    const text = inp.value.trim();
    if (!text) return;

    appendPoliMessage("user", escapeHtml(text));
    inp.value = "";
    const reply = buildPoliReply(text);
    poliConversationHistory.push({ q: text, a: reply });
    appendPoliMessage("bot", reply);
}

function buildPoliReply(rawText) {
    const norm = normalizeSearchText(rawText);
    const tokens = tokenizeSearch(rawText);
    const clientes = DB.getClientes();
    const polizas = DB.getPolizas();
    const siniestros = DB.getSiniestros();
    const companias = DB.getCompanias();
    const agendaHoy = getAgendaEventosForDate(getTodayIsoLocal());

    const lastTurn = poliConversationHistory.length > 0 ? poliConversationHistory[poliConversationHistory.length - 1] : null;
    const isFollowUp = /^(y |y de |y el |y la |y los |y las |y su |y sus |de ese |de esa |de eso |tambien |también |mas detalle|más detalle|que patente|qué patente|que vencimiento|qué vencimiento|que telefono|qué teléfono|que mail|qué correo|que siniestro|qué siniestro)/i.test(norm);

    let effectiveQuery = norm;
    let effectiveTokens = [...tokens];
    if (isFollowUp && lastTurn && lastTurn.q) {
        const prevTokens = tokenizeSearch(lastTurn.q);
        effectiveTokens = Array.from(new Set([...prevTokens, ...tokens]));
        effectiveQuery = `${lastTurn.q} ${norm}`;
    }

    if (norm.includes("resumen") || (norm.includes("cuantas") && norm.includes("poliza")) || norm.includes("estado general")) {
        const vigentes = polizas.filter(p => getPolizaVigenciaStatus(p) === "VIGENTE").length;
        const vencidas = polizas.filter(p => getPolizaVigenciaStatus(p) === "VENCIDA").length;
        const anuladas = polizas.filter(p => getPolizaVigenciaStatus(p) === "ANULADA").length;
        const sinActivos = siniestros.filter(s => !(SINIESTRO_ESTADOS[s.estado]?.closed)).length;
        const incompletos = clientes.filter(isClienteIncompleto).length;
        return `📊 <strong>Resumen del portal:</strong><br>• Asegurados: <strong>${clientes.length}</strong> (${incompletos} con datos faltantes)<br>• Pólizas: <strong>${polizas.length}</strong> total (<strong>${vigentes}</strong> vigentes, ${vencidas} vencidas, ${anuladas} anuladas)<br>• Siniestros en gestión: <strong>${sinActivos}</strong><br>• Eventos en agenda hoy: <strong>${agendaHoy.length}</strong><br>• Compañías: ${companias.join(", ") || "Ninguna"}`;
    }

    if (norm.includes("siniestro") || norm.includes("choque") || norm.includes("reclamo") || norm.includes("perito") || norm.includes("tramitador")) {
        const matchedSin = siniestros.filter(s => {
            const tram = s.tramitador || {};
            const blob = normalizeSearchText(`${s.numero} ${s.polizaNumero} ${s.clienteNombre} ${s.compania} ${s.detalle} ${s.avisoTexto} ${tram.nombre}`);
            return effectiveTokens.some(t => !["siniestro", "siniestros", "activo", "activos", "gestion", "gestión", "tramitador"].includes(t) && blob.includes(t));
        });

        if (matchedSin.length > 0) {
            return matchedSin.slice(0, 5).map(s => {
                const st = SINIESTRO_ESTADOS[s.estado]?.label || s.estado;
                const dias = getDaysElapsedFromDate(s.fecha);
                const tramNombre = s.tramitador && s.tramitador.nombre ? ` • Tramitador: ${escapeHtml(s.tramitador.nombre)}` : "";
                return `🚨 <strong>Sin. #${escapeHtml(s.numero)}</strong> — ${escapeHtml(s.clienteNombre)} (${escapeHtml(s.compania)}, Pól. #${escapeHtml(s.polizaNumero)})<br>Estado: <strong>${escapeHtml(st)}</strong>${dias !== null && !(SINIESTRO_ESTADOS[s.estado]?.closed) ? ` (${dias}d en gestión)` : ""}${tramNombre}${s.detalle ? `<br>Detalle: ${escapeHtml(s.detalle)}` : ""}`;
            }).join("<hr>");
        }

        const activos = siniestros.filter(s => !(SINIESTRO_ESTADOS[s.estado]?.closed));
        if (activos.length === 0) {
            return "✅ No hay siniestros en gestión actualmente.";
        }
        return `🚨 <strong>Siniestros en gestión (${activos.length}):</strong><br>` + activos.slice(0, 6).map(s => {
            const dias = getDaysElapsedFromDate(s.fecha);
            return `• <strong>#${escapeHtml(s.numero)}</strong> (${escapeHtml(s.clienteNombre)} • ${escapeHtml(s.compania)}) — ${escapeHtml(SINIESTRO_ESTADOS[s.estado]?.label || s.estado)}${dias !== null ? ` • <strong>${dias}d</strong>` : ""}`;
        }).join("<br>");
    }

    if (norm.includes("vencer") || norm.includes("vencimiento") || norm.includes("renovar") || norm.includes("renovacion") || norm.includes("renovación")) {
        const prox = polizas.filter(p => {
            if (getPolizaVigenciaStatus(p) !== "VIGENTE") return false;
            const d = getDaysUntilDate(p.finVigencia);
            return d !== null && d >= 0 && d <= 30;
        });
        if (prox.length === 0) {
            return "👍 No hay pólizas vigentes que venzan en los próximos 30 días.";
        }
        return `⏳ <strong>Próximas a vencer (${prox.length}):</strong><br>` + prox.slice(0, 6).map(p => {
            const d = getDaysUntilDate(p.finVigencia);
            return `• <strong>${escapeHtml(p.clienteNombre)}</strong> — Pól. #${escapeHtml(p.numero)} (${escapeHtml(p.compania)}) vence el <strong>${formatDate(p.finVigencia)}</strong> (${d}d)`;
        }).join("<br>");
    }

    if (norm.includes("efectivo") || norm.includes("cobranza") || norm.includes("cobrar")) {
        const efList = polizas.filter(p => normalizeSearchText(p.pago).includes("efectivo"));
        if (efList.length === 0) return "No hay pólizas registradas con forma de pago en efectivo.";
        return `💵 <strong>Pólizas en efectivo (${efList.length}):</strong><br>` + efList.slice(0, 6).map(p =>
            `• <strong>${escapeHtml(p.clienteNombre)}</strong> — Pól. #${escapeHtml(p.numero)} (${escapeHtml(p.compania)}) • Vto: ${formatDate(getEffectiveCobranzaDate(p))}`
        ).join("<br>");
    }

    if (norm.includes("agenda") || norm.includes("reunion") || norm.includes("reunión") || norm.includes("hoy")) {
        if (agendaHoy.length === 0) {
            return "📅 No tenés eventos cargados en la agenda para hoy.";
        }
        return `📅 <strong>Eventos de hoy (${agendaHoy.length}):</strong><br>` + agendaHoy.map(ev =>
            `• ${ev.hora ? `<strong>${escapeHtml(ev.hora)}</strong> — ` : ""}<strong>${escapeHtml(ev.titulo)}</strong>${ev.link ? ` (<a href="${escapeAttr(normalizeUrl(ev.link))}" target="_blank" rel="noopener noreferrer">Enlace</a>)` : ""}`
        ).join("<br>");
    }

    const matchedPolizas = polizas.filter(p => {
        const b = p.bien || {};
        const blob = normalizeSearchText(`${p.numero} ${p.clienteNombre} ${p.clienteDni} ${p.compania} ${p.ramo} ${p.pago} ${p.nota} ${b.patente} ${b.marca} ${b.modelo} ${b.cobertura}`);
        if (effectiveTokens.length === 0) return blob.includes(effectiveQuery);
        return effectiveTokens.every(tok => blob.includes(tok)) || effectiveTokens.some(tok => tok.length >= 4 && blob.includes(tok));
    });

    const matchedClientes = clientes.filter(c => {
        const blob = normalizeSearchText(`${c.nombre} ${c.dni} ${c.telefono} ${c.mail} ${c.domicilio} ${c.nota}`);
        if (effectiveTokens.length === 0) return blob.includes(effectiveQuery);
        return effectiveTokens.every(tok => blob.includes(tok)) || effectiveTokens.some(tok => tok.length >= 4 && blob.includes(tok));
    });

    if (matchedPolizas.length > 0 || matchedClientes.length > 0) {
        let out = "";
        if (matchedClientes.length > 0) {
            out += `👤 <strong>Asegurado(s) (${matchedClientes.length}):</strong><br>` + matchedClientes.slice(0, 3).map(c =>
                `• <strong>${escapeHtml(c.nombre)}</strong> — DNI/CUIT: ${escapeHtml(c.dni)}${c.telefono ? ` • Tel: ${escapeHtml(c.telefono)}` : ""}${c.mail ? ` • Mail: ${escapeHtml(c.mail)}` : ""}${c.domicilio ? ` • Dom: ${escapeHtml(c.domicilio)}` : ""}`
            ).join("<br>");
        }
        if (matchedPolizas.length > 0) {
            if (out) out += "<hr>";
            out += `📄 <strong>Póliza(s) (${matchedPolizas.length}):</strong><br>` + matchedPolizas.slice(0, 4).map(p => {
                const b = p.bien || {};
                const pat = b.patente ? ` • Patente: <strong>${escapeHtml(b.patente)}</strong>` : "";
                const veh = (b.marca || b.modelo) ? ` • ${escapeHtml([b.marca, b.modelo, b.anio].filter(Boolean).join(" "))}` : "";
                return `• <strong>#${escapeHtml(p.numero)}</strong> — ${escapeHtml(p.clienteNombre)} (${escapeHtml(p.compania)} • ${escapeHtml(p.ramo || b.tipo || "Riesgo")})${veh}${pat}<br>  Estado: <strong>${getPolizaVigenciaStatus(p)}</strong> • Vence: <strong>${formatDate(p.finVigencia)}</strong> • Pago: ${escapeHtml(p.pago)}`;
            }).join("<br>");
        }
        return out;
    }

    return `No encontré coincidencias exactas para "<strong>${escapeHtml(rawText)}</strong>". Podés preguntarme por nombre de asegurado, DNI/CUIT, patente, N° de póliza, siniestros, vencimientos, cobranzas en efectivo, agenda o pedirme un <em>resumen general</em>.`;
}

// ==========================================
// 9. HELPERS DE FORMATO Y FECHAS
// ==========================================
function formatDate(dateStr) {
    if (!dateStr) return "-";
    const clean = String(dateStr).split("T")[0];
    const parts = clean.split("-");
    if (parts.length !== 3) return dateStr;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function getDaysUntilDate(dateStr) {
    if (!dateStr) return null;
    const clean = String(dateStr).split("T")[0];
    const parts = clean.split("-");
    if (parts.length !== 3) return null;
    const target = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    if (isNaN(target.getTime())) return null;
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.round((target - today) / (1000 * 60 * 60 * 24));
}

function getDaysElapsedFromDate(dateStr) {
    const diff = getDaysUntilDate(dateStr);
    if (diff === null) return null;
    return Math.max(0, -diff);
}

function getCompanyBadgeClass(company) {
    const n = normalizeSearchText(company);
    if (n.includes("san cristobal")) return "badge-sc";
    if (n.includes("sancor")) return "badge-sancor";
    if (n.includes("mercantil")) return "badge-mercantil";
    return "badge-other-company";
}

function escapeHtml(str) {
    return String(str || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function escapeAttr(str) {
    return String(str || "")
        .replace(/&/g, "&amp;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
}