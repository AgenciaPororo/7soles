// ==========================================
// 1. CREDENCIALES Y SESIÓN
// ==========================================
const VALID_USER = "pasprueba";
const VALID_PASS = "paspororo";

const DEFAULT_COMPANIES = ["San Cristóbal", "Sancor", "Mercantil Andina"];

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

function showApp() {
    loginScreen.classList.add("hidden");
    appContainer.classList.remove("hidden");
    initApp();
}

// ==========================================
// 2. CAPA DE BASE DE DATOS (LocalStorage)
// ==========================================
let idCounter = 0;
function nextUid(prefix) {
    idCounter += 1;
    return `${prefix}-${Date.now()}-${idCounter}-${Math.floor(Math.random() * 10000)}`;
}

function defaultCompanyMeta(name) {
    return {
        name,
        codigoPas: "",
        notasRankeadas: [], // [{ id, texto }]
        materiales: []      // [{ id, nombre, tipo, tamano, fecha, dataUrl }]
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
        if (idx >= 0) {
            clientes[idx] = cliente;
        } else {
            clientes.push(cliente);
        }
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
        if (idx >= 0) {
            polizas[idx] = poliza;
        } else {
            polizas.push(poliza);
        }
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
            if (!raw) {
                localStorage.setItem("mp_companias", JSON.stringify(DEFAULT_COMPANIES));
                return [...DEFAULT_COMPANIES];
            }
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) && parsed.length > 0 ? parsed : [...DEFAULT_COMPANIES];
        } catch {
            return [...DEFAULT_COMPANIES];
        }
    },
    saveAllCompanias(companias) {
        localStorage.setItem("mp_companias", JSON.stringify(companias));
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
    getSiniestros() {
        try {
            return JSON.parse(localStorage.getItem("mp_siniestros")) || [];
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
        if (idx >= 0) {
            list[idx] = siniestro;
        } else {
            list.push(siniestro);
        }
        this.saveAllSiniestros(list);
    },
    deleteSiniestro(id) {
        const list = this.getSiniestros().filter(s => s.id !== id);
        this.saveAllSiniestros(list);
    }
};

// ==========================================
// 3. NAVEGACIÓN, COMPAÑÍAS Y MODALES
// ==========================================
let currentCompanyFilter = "TODAS";
let currentQuickFilter = "TODAS";
let currentSiniestroStatusFilter = "TODOS";
let selectedCompaniaView = null;

let selectedPolizaIds = new Set();
let selectedClienteIds = new Set();

function switchMainTab(tab) {
    document.querySelectorAll(".nav-tab").forEach(btn => {
        btn.classList.toggle("active", btn.dataset.tab === tab);
    });
    document.getElementById("view-polizas").classList.toggle("hidden", tab !== "polizas");
    document.getElementById("view-clientes").classList.toggle("hidden", tab !== "clientes");
    document.getElementById("view-companias").classList.toggle("hidden", tab !== "companias");
    document.getElementById("view-siniestros").classList.toggle("hidden", tab !== "siniestros");

    if (tab === "siniestros") {
        populateSiniestroCompanyFilter();
        renderSiniestros();
    } else if (tab === "clientes") {
        renderClientesPage();
    } else if (tab === "companias") {
        renderCompaniasWorkspace();
    } else {
        renderPolizas();
    }
}

function initApp() {
    const comps = DB.getCompanias();
    if (!selectedCompaniaView || !comps.includes(selectedCompaniaView)) {
        selectedCompaniaView = comps[0] || null;
    }
    renderCompanyFiltersAndSelects();
    populateClientesSelect();
    renderPolizas();
    renderClientesPage();
    renderCompaniasWorkspace();
    renderSiniestros();
    checkRenovaciones();
    checkCobranzaEfectivo();
    checkSiniestrosAvisos();
    checkIncompleteClientes();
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

function renderCompanyFiltersAndSelects() {
    const companias = DB.getCompanias();
    if (currentCompanyFilter !== "TODAS" && !companias.includes(currentCompanyFilter)) {
        currentCompanyFilter = "TODAS";
    }

    const filterContainer = document.getElementById("company-filters");
    filterContainer.innerHTML = "";

    const allBtn = document.createElement("button");
    allBtn.type = "button";
    allBtn.className = `filter-btn ${currentCompanyFilter === "TODAS" ? "active" : ""}`;
    allBtn.dataset.company = "TODAS";
    allBtn.textContent = "Todas";
    allBtn.addEventListener("click", () => selectCompanyFilter("TODAS"));
    filterContainer.appendChild(allBtn);

    companias.forEach(comp => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `filter-btn ${currentCompanyFilter === comp ? "active" : ""}`;
        btn.dataset.company = comp;
        btn.textContent = comp;
        btn.addEventListener("click", () => selectCompanyFilter(comp));
        filterContainer.appendChild(btn);
    });

    fillCompanySelect("pol-compania", companias);
    fillCompanySelect("masiva-compania", companias);
    populateSiniestroCompanyFilter();
}

function selectCompanyFilter(company) {
    currentCompanyFilter = company;
    document.querySelectorAll("#company-filters .filter-btn").forEach(b => {
        b.classList.toggle("active", b.dataset.company === company);
    });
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
// 3B. COMPAÑÍAS: ESTADÍSTICAS, CÓDIGO PAS, MATERIAL Y RANKING
// ==========================================
document.getElementById("form-nueva-compania").addEventListener("submit", (e) => {
    e.preventDefault();
    const inputNombre = document.getElementById("nueva-compania-nombre");
    const inputCodigo = document.getElementById("nueva-compania-codigo");
    const nombre = inputNombre.value.trim();
    const codigoPas = inputCodigo.value.trim();
    if (!nombre) return;

    const companias = DB.getCompanias();
    const exists = companias.some(c => c.toLowerCase() === nombre.toLowerCase());
    if (exists) {
        alert("Esa compañía ya existe.");
        return;
    }

    companias.push(nombre);
    DB.saveAllCompanias(companias);
    DB.saveCompaniaMeta(nombre, {
        ...defaultCompanyMeta(nombre),
        codigoPas
    });

    selectedCompaniaView = nombre;
    inputNombre.value = "";
    inputCodigo.value = "";
    renderCompanyFiltersAndSelects();
    renderCompaniasWorkspace();
});

function eliminarCompania(nombre) {
    if (!confirm(`¿Seguro que desea eliminar la compañía "${nombre}"?`)) return;
    const updated = DB.getCompanias().filter(c => c !== nombre);
    DB.saveAllCompanias(updated);
    DB.removeCompaniaMeta(nombre);
    if (currentCompanyFilter === nombre) {
        currentCompanyFilter = "TODAS";
    }
    if (selectedCompaniaView === nombre) {
        selectedCompaniaView = updated[0] || null;
    }
    renderCompanyFiltersAndSelects();
    renderCompaniasWorkspace();
    renderPolizas();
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
        if (p.estado === "ANULADA") {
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
        } else {
            const days = getDaysUntilDate(p.finVigencia);
            if (days === null || days >= 0) {
                vigentes++;
            }
        }
    });

    return { vigentes, anuladasUltimos30, anuladasTotal, totalCargadas: polizas.length };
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
            renderCompaniasWorkspace();
        };
        btn.innerHTML = `
            <div>
                <div style="font-weight:700; font-size:0.86rem;">${escapeHtml(comp)}</div>
                <div class="muted-text" style="font-size:0.72rem;">
                    PAS: ${meta.codigoPas ? `<strong>${escapeHtml(meta.codigoPas)}</strong>` : "Sin código"}
                </div>
            </div>
            <span class="badge badge-auto">${stats.vigentes} vig.</span>
        `;
        listEl.appendChild(btn);
    });

    const activeComp = selectedCompaniaView;
    const meta = metaMap[activeComp];
    const stats = getCompaniaStats(activeComp);

    const notasHtml = meta.notasRankeadas.length > 0
        ? meta.notasRankeadas.map((n, idx) => `
            <div class="ranked-note-item">
                <div>
                    <span class="rank-pos">#${idx + 1}</span>
                    <span>${escapeHtml(n.texto)}</span>
                </div>
                <div class="actions-cell">
                    <button type="button" class="btn-outline-dark btn-xs" onclick="moverNotaRank('${escapeAttr(activeComp)}', '${n.id}', -1)" ${idx === 0 ? "disabled" : ""} title="Subir preferencia">
                        <i class="fa-solid fa-arrow-up"></i>
                    </button>
                    <button type="button" class="btn-outline-dark btn-xs" onclick="moverNotaRank('${escapeAttr(activeComp)}', '${n.id}', 1)" ${idx === meta.notasRankeadas.length - 1 ? "disabled" : ""} title="Bajar preferencia">
                        <i class="fa-solid fa-arrow-down"></i>
                    </button>
                    <button type="button" class="btn-outline btn-xs" style="color:#ef4444; border-color:#fecaca;" onclick="eliminarNotaRank('${escapeAttr(activeComp)}', '${n.id}')" title="Eliminar nota">
                        <i class="fa-solid fa-trash"></i>
                    </button>
                </div>
            </div>
        `).join("")
        : `<p class="muted-text">Aún no cargaste notas para rankear (ej: "Mejor costo en autos", "Toma fuera de pautas").</p>`;

    const materialesHtml = meta.materiales.length > 0
        ? meta.materiales.map(m => `
            <div class="material-item">
                <div>
                    <strong><i class="fa-regular fa-file-lines"></i> ${escapeHtml(m.nombre)}</strong>
                    <div class="muted-text" style="font-size:0.72rem;">Subido: ${formatDate(m.fecha)} ${m.tamano ? `• ${escapeHtml(m.tamano)}` : ""}</div>
                </div>
                <div class="actions-cell">
                    ${m.dataUrl ? `<a class="btn-primary btn-xs" style="text-decoration:none;" href="${m.dataUrl}" download="${escapeAttr(m.nombre)}"><i class="fa-solid fa-download"></i> Bajar</a>` : ""}
                    <button type="button" class="btn-outline btn-xs" style="color:#ef4444; border-color:#fecaca;" onclick="eliminarMaterialCompania('${escapeAttr(activeComp)}', '${m.id}')" title="Eliminar material">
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
                <span class="muted-text">Estadísticas de cartera, código de productor, material y preferencias</span>
            </div>
            <div class="actions-cell">
                <button type="button" class="btn-outline-dark btn-xs" onclick="currentCompanyFilter='${escapeAttr(activeComp)}'; switchMainTab('polizas'); renderCompanyFiltersAndSelects(); renderPolizas();">
                    <i class="fa-solid fa-filter"></i> Ver sus pólizas
                </button>
                ${companias.length > 1 ? `<button type="button" class="btn-outline btn-xs" style="color:#ef4444; border-color:#fecaca;" onclick="eliminarCompania('${escapeAttr(activeComp)}')">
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

        <!-- Código de PAS -->
        <div class="comp-section-block" style="margin-top:0.4rem; padding-top:0.6rem;">
            <h4><i class="fa-solid fa-id-badge"></i> Código de PAS en ${escapeHtml(activeComp)}</h4>
            <div class="inline-form">
                <input type="text" id="comp-codigo-pas-input" value="${escapeAttr(meta.codigoPas || "")}" placeholder="Ingresá tu código de productor / organizador...">
                <button type="button" class="btn-primary btn-xs" onclick="guardarCodigoPas('${escapeAttr(activeComp)}')">
                    <i class="fa-solid fa-floppy-disk"></i> Guardar Código
                </button>
            </div>
        </div>

        <!-- Ranking de Notas -->
        <div class="comp-section-block">
            <h4><i class="fa-solid fa-ranking-star"></i> Notas </h4>
            <div class="inline-form" style="margin-bottom:0.6rem;">
                <input type="text" id="comp-nueva-nota-input" placeholder='Ej: "Mejor costo en autos" o "Toma fuera de pautas"...'>
                <button type="button" class="btn-secondary btn-xs" onclick="agregarNotaRank('${escapeAttr(activeComp)}')">
                    <i class="fa-solid fa-plus"></i> Agregar Nota
                </button>
            </div>
            <div>${notasHtml}</div>
        </div>

        <!-- Material (Formularios, Manuales de suscripción, etc.) -->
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

function guardarCodigoPas(compName) {
    const input = document.getElementById("comp-codigo-pas-input");
    if (!input) return;
    const meta = DB.getCompaniasMetaMap()[compName] || defaultCompanyMeta(compName);
    meta.codigoPas = input.value.trim();
    DB.saveCompaniaMeta(compName, meta);
    renderCompaniasWorkspace();
}

function agregarNotaRank(compName) {
    const input = document.getElementById("comp-nueva-nota-input");
    if (!input) return;
    const texto = input.value.trim();
    if (!texto) return;
    const meta = DB.getCompaniasMetaMap()[compName] || defaultCompanyMeta(compName);
    meta.notasRankeadas.push({
        id: nextUid("NOTE"),
        texto
    });
    DB.saveCompaniaMeta(compName, meta);
    input.value = "";
    renderCompaniasWorkspace();
}

function moverNotaRank(compName, noteId, delta) {
    const meta = DB.getCompaniasMetaMap()[compName] || defaultCompanyMeta(compName);
    const idx = meta.notasRankeadas.findIndex(n => n.id === noteId);
    if (idx < 0) return;
    const targetIdx = idx + delta;
    if (targetIdx < 0 || targetIdx >= meta.notasRankeadas.length) return;
    const temp = meta.notasRankeadas[idx];
    meta.notasRankeadas[idx] = meta.notasRankeadas[targetIdx];
    meta.notasRankeadas[targetIdx] = temp;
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
    const todayStr = new Date().toISOString().slice(0, 10);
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

function toggleBienFields() {
    const tipo = document.getElementById("pol-tipo-bien").value;
    document.getElementById("fields-auto").classList.toggle("hidden", tipo !== "auto");
    document.getElementById("fields-casa").classList.toggle("hidden", tipo !== "casa");
    document.getElementById("fields-negocio").classList.toggle("hidden", tipo !== "negocio");
    document.getElementById("fields-otro").classList.toggle("hidden", tipo !== "otro");
}

function toggleEfectivoCobranzaBox() {
    const pago = document.getElementById("pol-pago").value;
    const isEfectivo = String(pago).toLowerCase().includes("efectivo");
    document.getElementById("box-efectivo-cobranza").classList.toggle("hidden", !isEfectivo);
}

function toggleAnulacionFields() {
    const estado = document.getElementById("pol-estado").value;
    const isAnulada = estado === "ANULADA";
    document.getElementById("anulacion-motivo-group").classList.toggle("hidden", !isAnulada);
    const fechaInput = document.getElementById("pol-fecha-anulacion");
    fechaInput.classList.toggle("hidden", !isAnulada);
    if (isAnulada && !fechaInput.value) {
        fechaInput.value = new Date().toISOString().slice(0, 10);
    }
}

// Buscador interactivo de cliente al cargar/editar póliza
function populateClientesSelect(selectedId = "") {
    const select = document.getElementById("pol-cliente");
    const searchInput = document.getElementById("pol-cliente-search");
    const clientes = DB.getClientes().sort((a, b) => a.nombre.localeCompare(b.nombre));

    select.innerHTML = "";
    clientes.forEach(c => {
        const opt = document.createElement("option");
        opt.value = c.id;
        opt.textContent = `${c.nombre} — DNI/CUIT: ${c.dni}`;
        opt.dataset.search = `${c.nombre} ${c.dni}`.toLowerCase();
        if (c.id === selectedId) {
            opt.selected = true;
            searchInput.value = c.nombre;
        }
        select.appendChild(opt);
    });

    if (!selectedId) {
        searchInput.value = "";
    }
    filterPolizaClienteOptions(false);
}

function filterPolizaClienteOptions(autoSelectFirst = true) {
    const term = document.getElementById("pol-cliente-search").value.toLowerCase().trim();
    const select = document.getElementById("pol-cliente");
    let firstVisible = null;

    Array.from(select.options).forEach(opt => {
        const match = !term || (opt.dataset.search || opt.textContent.toLowerCase()).includes(term);
        opt.hidden = !match;
        if (match && !firstVisible) {
            firstVisible = opt;
        }
    });

    if (autoSelectFirst && firstVisible && (!select.value || select.options[select.selectedIndex]?.hidden)) {
        firstVisible.selected = true;
    }
}

function syncClienteSearchFromSelect() {
    const select = document.getElementById("pol-cliente");
    const opt = select.options[select.selectedIndex];
    if (opt && !opt.hidden) {
        const cliente = DB.getClientes().find(c => c.id === opt.value);
        if (cliente) {
            document.getElementById("pol-cliente-search").value = cliente.nombre;
        }
    }
}

// ==========================================
// 4. GESTIÓN DE CLIENTES (LISTADO TOTAL, FILTRO, EDICIÓN Y PÓLIZAS VIGENTES)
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

function checkIncompleteClientes() {
    const clientes = DB.getClientes();
    const incompletos = clientes.filter(isClienteIncompleto);
    const panel = document.getElementById("incomplete-clients-panel");
    const countSpan = document.getElementById("incomplete-count");
    const navBadge = document.getElementById("clientes-incomplete-badge");

    if (incompletos.length > 0) {
        countSpan.textContent = incompletos.length;
        panel.classList.remove("hidden");
        if (navBadge) {
            navBadge.textContent = incompletos.length;
            navBadge.classList.remove("hidden");
        }
    } else {
        panel.classList.add("hidden");
        if (navBadge) {
            navBadge.classList.add("hidden");
        }
    }
}

function setClientIncompleteFilter(checked) {
    const cb = document.getElementById("filter-only-incomplete-page");
    if (cb) {
        cb.checked = checked;
        renderClientesPage();
    }
}

const searchClientesPageEl = document.getElementById("search-clientes-page");
if (searchClientesPageEl) {
    searchClientesPageEl.addEventListener("input", renderClientesPage);
}

function getFilteredClientesPage() {
    const onlyIncomplete = document.getElementById("filter-only-incomplete-page")?.checked || false;
    const term = (document.getElementById("search-clientes-page")?.value || "").toLowerCase().trim();

    let clientes = DB.getClientes().sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
    if (onlyIncomplete) {
        clientes = clientes.filter(isClienteIncompleto);
    }
    if (term) {
        clientes = clientes.filter(c =>
            String(c.nombre || "").toLowerCase().includes(term) ||
            String(c.dni || "").toLowerCase().includes(term) ||
            String(c.nota || "").toLowerCase().includes(term)
        );
    }
    return clientes;
}

function getClientePolizasVigentesPorCompaniaHtml(clienteId) {
    const polizas = DB.getPolizas().filter(p => p.clienteId === clienteId);
    if (polizas.length === 0) {
        return `<span class="muted-text">Sin pólizas cargadas</span>`;
    }

    const vigentes = polizas.filter(p => p.estado !== "ANULADA");
    if (vigentes.length === 0) {
        return `<span class="badge badge-anulada">Sin pólizas vigentes (${polizas.length} anulada/s)</span>`;
    }

    const byComp = new Map();
    vigentes.forEach(p => {
        const comp = p.compania || "Sin compañía";
        if (!byComp.has(comp)) byComp.set(comp, []);
        byComp.get(comp).push(p);
    });

    return Array.from(byComp.entries()).map(([comp, list]) => {
        const items = list.map(p => {
            const riesgo = p.bien && p.bien.patente
                ? `${p.bien.tipo} (${p.bien.patente})`
                : (p.bien && (p.bien.detalle || p.bien.domicilio || p.bien.tipo)) || "Riesgo";
            return `
                <div class="client-poliza-pill">
                    <span><strong>#${escapeHtml(p.numero)}</strong> — ${escapeHtml(riesgo)} <small class="muted-text">(Vence ${formatDate(p.finVigencia)})</small></span>
                    <button type="button" class="btn-outline-dark btn-xs" onclick="verDetalle('${p.id}')">Ver</button>
                </div>
            `;
        }).join("");

        return `
            <div class="client-company-group">
                <div class="client-company-group-title">${escapeHtml(comp)} (${list.length} vigente${list.length > 1 ? "s" : ""})</div>
                ${items}
            </div>
        `;
    }).join("");
}

function updateClientesSelectedCount() {
    const el = document.getElementById("clientes-selected-count");
    if (el) el.textContent = `${selectedClienteIds.size} seleccionado(s)`;
}

function toggleClienteSelection(id, checked) {
    if (checked) {
        selectedClienteIds.add(id);
    } else {
        selectedClienteIds.delete(id);
    }
    updateClientesSelectedCount();
    syncSelectAllClientesPageCheckbox();
}

function toggleSelectAllClientesPage(checked) {
    const visible = getFilteredClientesPage();
    visible.forEach(c => {
        if (checked) selectedClienteIds.add(c.id);
        else selectedClienteIds.delete(c.id);
    });
    updateClientesSelectedCount();
    renderClientesPage();
}

function seleccionarClientesConFaltantes() {
    const incompletos = DB.getClientes().filter(isClienteIncompleto);
    if (incompletos.length === 0) {
        alert("No hay clientes con datos faltantes.");
        return;
    }
    incompletos.forEach(c => selectedClienteIds.add(c.id));
    updateClientesSelectedCount();
    renderClientesPage();
}

function syncSelectAllClientesPageCheckbox() {
    const cb = document.getElementById("select-all-clientes-page");
    if (!cb) return;
    const visible = getFilteredClientesPage();
    cb.checked = visible.length > 0 && visible.every(c => selectedClienteIds.has(c.id));
}

function eliminarClientesSeleccionados() {
    if (selectedClienteIds.size === 0) {
        alert("Seleccione al menos un cliente para eliminar.");
        return;
    }
    const count = selectedClienteIds.size;
    if (!confirm(`¿Seguro que desea eliminar ${count} cliente(s) seleccionado(s)? También se eliminarán sus pólizas asociadas.`)) {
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
    checkIncompleteClientes();
    checkRenovaciones();
    checkCobranzaEfectivo();
}

function renderClientesPage() {
    const tbody = document.getElementById("clientes-page-tbody");
    if (!tbody) return;
    const clientes = getFilteredClientesPage();

    tbody.innerHTML = "";
    if (clientes.length === 0) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding: 1.5rem; color:#6b7280;">No hay clientes para mostrar con este filtro.</td></tr>`;
        syncSelectAllClientesPageCheckbox();
        return;
    }

    clientes.forEach(c => {
        const faltantes = getFaltantesCliente(c);
        const estadoHtml = faltantes.length > 0
            ? `<div style="margin-top:0.2rem;"><span class="badge badge-warn"><i class="fa-solid fa-triangle-exclamation"></i> Falta: ${faltantes.join(", ")}</span></div>`
            : `<div style="margin-top:0.2rem;"><span class="badge badge-auto"><i class="fa-solid fa-check"></i> Datos completos</span></div>`;

        const notaHtml = c.nota ? `<div class="note-preview"><i class="fa-regular fa-note-sticky"></i> ${escapeHtml(c.nota)}</div>` : "";
        const checked = selectedClienteIds.has(c.id) ? "checked" : "";
        const polizasHtml = getClientePolizasVigentesPorCompaniaHtml(c.id);

        const tr = document.createElement("tr");
        tr.innerHTML = `
            <td class="col-check">
                <input type="checkbox" ${checked} onchange="toggleClienteSelection('${c.id}', this.checked)">
            </td>
            <td>
                <strong>${escapeHtml(c.nombre)}</strong>
                ${estadoHtml}
                ${notaHtml}
            </td>
            <td>${escapeHtml(c.dni)}</td>
            <td>
                <div><i class="fa-solid fa-phone" style="color:#6b7280;"></i> ${c.telefono ? escapeHtml(c.telefono) : "<span class='muted-text'>Sin tel.</span>"}</div>
                <div><i class="fa-solid fa-envelope" style="color:#6b7280;"></i> ${c.mail ? escapeHtml(c.mail) : "<span class='muted-text'>Sin mail</span>"}</div>
                <div><i class="fa-solid fa-location-dot" style="color:#6b7280;"></i> ${c.domicilio ? escapeHtml(c.domicilio) : "<span class='muted-text'>Sin domicilio</span>"}</div>
            </td>
            <td style="min-width:250px;">${polizasHtml}</td>
            <td>
                <div class="actions-cell">
                    <button class="btn-primary btn-xs" onclick="openClienteModal('${c.id}')">
                        <i class="fa-solid fa-pen"></i> Editar
                    </button>
                    <button class="btn-secondary btn-xs" onclick="openPolizaModal(null, '${c.id}')">
                        <i class="fa-solid fa-plus"></i> Póliza
                    </button>
                </div>
            </td>
        `;
        tbody.appendChild(tr);
    });

    syncSelectAllClientesPageCheckbox();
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
            document.getElementById("modal-cliente-title").innerHTML = `<i class="fa-solid fa-user-pen"></i> Editar Cliente`;
            document.getElementById("cli-id").value = c.id;
            document.getElementById("cli-nombre").value = c.nombre || "";
            document.getElementById("cli-dni").value = c.dni || "";
            document.getElementById("cli-domicilio").value = c.domicilio || "";
            document.getElementById("cli-telefono").value = c.telefono || "";
            document.getElementById("cli-mail").value = c.mail || "";
            document.getElementById("cli-nota").value = c.nota || "";

            polSection.classList.remove("hidden");
            polList.innerHTML = getClientePolizasVigentesPorCompaniaHtml(c.id);
            document.getElementById("btn-nueva-poliza-cliente").onclick = () => {
                closeModal("modal-cliente");
                openPolizaModal(null, c.id);
            };
        }
    } else {
        document.getElementById("modal-cliente-title").innerHTML = `<i class="fa-solid fa-user-plus"></i> Nuevo Cliente`;
        polSection.classList.add("hidden");
    }

    openModal("modal-cliente");
}

document.getElementById("form-cliente").addEventListener("submit", (e) => {
    e.preventDefault();
    const existingId = document.getElementById("cli-id").value;
    const clienteData = {
        id: existingId || nextUid("CLI"),
        nombre: document.getElementById("cli-nombre").value.trim(),
        dni: document.getElementById("cli-dni").value.trim(),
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
    checkIncompleteClientes();
});

// ==========================================
// 5. GESTIÓN DE PÓLIZAS (CREAR, EDITAR, ANULAR Y BORRADO MÚLTIPLE)
// ==========================================
function openPolizaModal(polizaId = null, prefillClienteId = "") {
    renderCompanyFiltersAndSelects();
    const form = document.getElementById("form-poliza");
    form.reset();
    document.getElementById("pol-id").value = "";

    if (polizaId) {
        const p = DB.getPolizas().find(item => item.id === polizaId);
        if (!p) return;

        document.getElementById("modal-poliza-title").innerHTML = `<i class="fa-solid fa-pen-to-square"></i> Editar Póliza N° ${escapeHtml(p.numero)}`;
        document.getElementById("pol-id").value = p.id;
        populateClientesSelect(p.clienteId);
        fillCompanySelect("pol-compania", DB.getCompanias(), p.compania);
        document.getElementById("pol-numero").value = p.numero;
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

        const tipoKey = p.bien.tipoKey || (p.bien.tipo === "Automotor" ? "auto" : p.bien.tipo === "Casa / Hogar" ? "casa" : p.bien.tipo === "Negocio / Comercio" ? "negocio" : "otro");
        document.getElementById("pol-tipo-bien").value = tipoKey;
        toggleBienFields();

        if (tipoKey === "auto") {
            document.getElementById("auto-marca").value = p.bien.marca || "";
            document.getElementById("auto-modelo").value = p.bien.modelo || "";
            document.getElementById("auto-anio").value = p.bien.anio || "";
            document.getElementById("auto-patente").value = p.bien.patente || "";
            document.getElementById("auto-motor").value = p.bien.motor || "";
            document.getElementById("auto-chasis").value = p.bien.chasis || "";
            document.getElementById("auto-cobertura").value = p.bien.cobertura || "";
        } else if (tipoKey === "casa") {
            document.getElementById("casa-domicilio").value = p.bien.domicilio || "";
        } else if (tipoKey === "negocio") {
            document.getElementById("negocio-tipo").value = p.bien.rubro || "";
            document.getElementById("negocio-domicilio").value = p.bien.domicilio || "";
        } else {
            document.getElementById("otro-detalle").value = p.bien.detalle || "";
        }
    } else {
        document.getElementById("modal-poliza-title").innerHTML = `<i class="fa-solid fa-file-shield"></i> Cargar Nueva Póliza`;
        populateClientesSelect(prefillClienteId);
        fillCompanySelect("pol-compania", DB.getCompanias());
        document.getElementById("pol-estado").value = "VIGENTE";
        document.getElementById("pol-aviso-efectivo").checked = true;
        document.getElementById("pol-tipo-bien").value = "auto";
        toggleBienFields();
    }

    toggleEfectivoCobranzaBox();
    toggleAnulacionFields();
    openModal("modal-poliza");
}

document.getElementById("form-poliza").addEventListener("submit", (e) => {
    e.preventDefault();
    const clienteId = document.getElementById("pol-cliente").value;
    const cliente = DB.getClientes().find(c => c.id === clienteId);

    if (!cliente) {
        alert("Por favor, busque y seleccione un cliente primero.");
        return;
    }

    const compania = document.getElementById("pol-compania").value;
    if (!compania) {
        alert("Seleccione una compañía aseguradora.");
        return;
    }

    const tipoBien = document.getElementById("pol-tipo-bien").value;
    let datosBien = {};

    if (tipoBien === "auto") {
        datosBien = {
            tipoKey: "auto",
            tipo: "Automotor",
            marca: document.getElementById("auto-marca").value.trim(),
            modelo: document.getElementById("auto-modelo").value.trim(),
            anio: document.getElementById("auto-anio").value.trim(),
            patente: document.getElementById("auto-patente").value.trim().toUpperCase(),
            motor: document.getElementById("auto-motor").value.trim(),
            chasis: document.getElementById("auto-chasis").value.trim(),
            cobertura: document.getElementById("auto-cobertura").value.trim()
        };
    } else if (tipoBien === "casa") {
        datosBien = {
            tipoKey: "casa",
            tipo: "Casa / Hogar",
            domicilio: document.getElementById("casa-domicilio").value.trim()
        };
    } else if (tipoBien === "negocio") {
        datosBien = {
            tipoKey: "negocio",
            tipo: "Negocio / Comercio",
            rubro: document.getElementById("negocio-tipo").value.trim(),
            domicilio: document.getElementById("negocio-domicilio").value.trim()
        };
    } else {
        datosBien = {
            tipoKey: "otro",
            tipo: "Otro Riesgo",
            detalle: document.getElementById("otro-detalle").value.trim()
        };
    }

    const estado = document.getElementById("pol-estado").value || "VIGENTE";
    const motivoAnulacion = estado === "ANULADA" ? document.getElementById("pol-motivo-anulacion").value : "";
    const fechaAnulacion = estado === "ANULADA"
        ? (document.getElementById("pol-fecha-anulacion").value || new Date().toISOString().slice(0, 10))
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
        noRenovacionAuto: document.getElementById("pol-no-auto").checked
    };

    DB.upsertPoliza(polizaData);
    closeModal("modal-poliza");
    renderPolizas();
    renderClientesPage();
    renderCompaniasWorkspace();
    checkRenovaciones();
    checkCobranzaEfectivo();
});

function openAnularPolizaModal(polizaId) {
    const p = DB.getPolizas().find(item => item.id === polizaId);
    if (!p) return;
    document.getElementById("anular-pol-id").value = p.id;
    document.getElementById("anular-pol-resumen").innerHTML = `Póliza <strong>#${escapeHtml(p.numero)}</strong> de <strong>${escapeHtml(p.clienteNombre)}</strong> (${escapeHtml(p.compania)}).`;
    document.getElementById("anular-motivo").value = p.motivoAnulacion || "Falta de pago";
    document.getElementById("anular-fecha").value = p.fechaAnulacion || new Date().toISOString().slice(0, 10);
    openModal("modal-anular-poliza");
}

document.getElementById("form-anular-poliza").addEventListener("submit", (e) => {
    e.preventDefault();
    const polId = document.getElementById("anular-pol-id").value;
    const motivo = document.getElementById("anular-motivo").value;
    const fecha = document.getElementById("anular-fecha").value || new Date().toISOString().slice(0, 10);

    const polizas = DB.getPolizas().map(p => {
        if (p.id === polId) {
            return {
                ...p,
                estado: "ANULADA",
                motivoAnulacion: motivo,
                fechaAnulacion: fecha
            };
        }
        return p;
    });

    DB.saveAllPolizas(polizas);
    closeModal("modal-anular-poliza");
    renderPolizas();
    renderClientesPage();
    renderCompaniasWorkspace();
    checkRenovaciones();
    checkCobranzaEfectivo();
});

function reactivarPoliza(polizaId) {
    if (!confirm("¿Desea volver a marcar esta póliza como Vigente?")) return;
    const polizas = DB.getPolizas().map(p => {
        if (p.id === polizaId) {
            return {
                ...p,
                estado: "VIGENTE",
                motivoAnulacion: "",
                fechaAnulacion: ""
            };
        }
        return p;
    });
    DB.saveAllPolizas(polizas);
    renderPolizas();
    renderClientesPage();
    renderCompaniasWorkspace();
    checkRenovaciones();
    checkCobranzaEfectivo();
}

function updatePolizasBulkBar() {
    const bar = document.getElementById("polizas-bulk-bar");
    const countSpan = document.getElementById("polizas-selected-count");
    countSpan.textContent = selectedPolizaIds.size;
    bar.classList.toggle("hidden", selectedPolizaIds.size === 0);
}

function togglePolizaSelection(id, checked) {
    if (checked) selectedPolizaIds.add(id);
    else selectedPolizaIds.delete(id);
    updatePolizasBulkBar();
    syncSelectAllPolizasCheckbox();
}

function toggleSelectAllPolizas(checked) {
    const visible = getFilteredAndSortedPolizas();
    visible.forEach(p => {
        if (checked) selectedPolizaIds.add(p.id);
        else selectedPolizaIds.delete(p.id);
    });
    updatePolizasBulkBar();
    renderPolizas();
}

function syncSelectAllPolizasCheckbox() {
    const cb = document.getElementById("select-all-polizas");
    if (!cb) return;
    const visible = getFilteredAndSortedPolizas();
    cb.checked = visible.length > 0 && visible.every(p => selectedPolizaIds.has(p.id));
}

function eliminarPolizasSeleccionadas() {
    if (selectedPolizaIds.size === 0) return;
    const count = selectedPolizaIds.size;
    if (!confirm(`¿Seguro que desea eliminar ${count} póliza(s) seleccionada(s)?`)) return;

    DB.deletePolizasByIds(Array.from(selectedPolizaIds));
    selectedPolizaIds.clear();
    updatePolizasBulkBar();
    renderPolizas();
    renderClientesPage();
    renderCompaniasWorkspace();
    checkRenovaciones();
    checkCobranzaEfectivo();
}

// ==========================================
// 6. CARGA MASIVA DESDE EXCEL
// ==========================================
function normalizeHeader(val) {
    return String(val || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^A-Z0-9]+/gi, " ")
        .trim()
        .toUpperCase();
}

function findHeaderRow(rows) {
    let bestRow = -1;
    let bestScore = 0;

    const policyKeys = ["POLIZA", "NRO POLIZA", "NUMERO POLIZA", "NO POLIZA", "REFERENCIA"];
    const clientKeys = ["CLIENTE", "DENOMINACION", "ASEGURADO", "TOMADOR", "NOMBRE", "NOMBRE Y APELLIDO", "RAZON SOCIAL"];

    const limit = Math.min(rows.length, 30);
    for (let i = 0; i < limit; i++) {
        const normCells = (rows[i] || []).map(normalizeHeader).filter(Boolean);
        if (normCells.length < 2) continue;

        let score = 0;
        const hasPolicy = normCells.some(h => policyKeys.some(k => h === k || h.includes("POLIZA")));
        const hasClient = normCells.some(h => clientKeys.some(k => h === k || h.includes("DENOMINACION") || h.includes("ASEGURADO") || h.includes("CLIENTE") || h.includes("NOMBRE")));
        const hasDates = normCells.some(h => h.includes("VIGENCIA") || h.includes("INICIO") || h.includes("FIN") || h.includes("VENCIMIENTO"));

        if (hasPolicy) score += 3;
        if (hasClient) score += 2;
        if (hasDates) score += 1;

        if (score > bestScore && hasPolicy) {
            bestScore = score;
            bestRow = i;
        }
    }
    return bestRow;
}

function getColumnIndex(headers, candidates) {
    for (const cand of candidates) {
        const normCand = normalizeHeader(cand);
        const exactIdx = headers.findIndex(h => h === normCand);
        if (exactIdx !== -1) return exactIdx;
    }
    for (const cand of candidates) {
        const normCand = normalizeHeader(cand);
        const partialIdx = headers.findIndex(h => h.includes(normCand));
        if (partialIdx !== -1) return partialIdx;
    }
    return -1;
}

function resolveRamoLabel(rawRamo, rawProducto) {
    const r = String(rawRamo || "").trim();
    const p = String(rawProducto || "").trim();
    const rLower = r.toLowerCase();

    if (!r) return p ? `Producto ${p}` : "General";
    if (r === "200") return p ? `Automotor (Prod. ${p})` : "Automotor";
    if (r === "3100") return p ? `Moto (Prod. ${p})` : "Moto";
    if (r === "2100") return p ? `Integral / Consorcio (Prod. ${p})` : "Integral / Consorcio";
    if (r === "600") return p ? `Vida / Personas (Prod. ${p})` : "Vida / Personas";
    if (r === "1720" || r === "1730") return p ? `Accidentes Personales / Salud (Prod. ${p})` : "Accidentes Personales";

    if (rLower.includes("auto")) return "Automotor";
    if (rLower.includes("moto")) return "Moto";
    if (rLower.includes("hogar") || rLower.includes("casa") || rLower.includes("incendio")) return "Hogar";
    if (rLower.includes("comercio") || rLower.includes("negocio") || rLower.includes("integral")) return "Integral de Comercio";
    return p ? `${r} - ${p}` : r;
}

function buildBienFromRow(ramoLabel, riesgoDesc, patente, producto, rawRamo) {
    const combined = `${ramoLabel} ${rawRamo || ""} ${riesgoDesc || ""}`.toLowerCase();

    if (combined.includes("automotor") || combined.includes("moto") || combined.includes("vehiculo") || String(rawRamo).trim() === "200" || String(rawRamo).trim() === "3100" || patente) {
        const cleanDesc = String(riesgoDesc || "").trim();
        const partes = cleanDesc ? cleanDesc.split(/\s+/) : [];
        const marca = partes[0] || (String(rawRamo).trim() === "3100" ? "Moto" : "Automotor");
        const modelo = partes.slice(1).join(" ") || cleanDesc;
        return {
            tipoKey: "auto",
            tipo: "Automotor",
            marca,
            modelo,
            anio: "",
            patente: String(patente || "").trim().toUpperCase(),
            motor: "",
            chasis: "",
            cobertura: producto ? `${ramoLabel} - Plan ${producto}` : ramoLabel
        };
    }

    if (combined.includes("hogar") || combined.includes("casa") || combined.includes("incendio")) {
        return {
            tipoKey: "casa",
            tipo: "Casa / Hogar",
            domicilio: String(riesgoDesc || "").trim() || "Domicilio a completar"
        };
    }

    if (combined.includes("comercio") || combined.includes("negocio") || combined.includes("consorcio") || combined.includes("integral")) {
        return {
            tipoKey: "negocio",
            tipo: "Negocio / Comercio",
            rubro: String(riesgoDesc || "").trim() || ramoLabel,
            domicilio: "Domicilio comercial a completar"
        };
    }

    return {
        tipoKey: "otro",
        tipo: "Otro Riesgo",
        detalle: `${ramoLabel}${riesgoDesc ? " - " + String(riesgoDesc).trim() : ""}`
    };
}

document.getElementById("form-masiva").addEventListener("submit", (e) => {
    e.preventDefault();
    const fileInput = document.getElementById("masiva-file");
    const compania = document.getElementById("masiva-compania").value;
    const pagoDefault = document.getElementById("masiva-pago").value;

    if (!compania) {
        alert("Seleccione una compañía aseguradora.");
        return;
    }
    if (!fileInput.files.length) return;

    const file = fileInput.files[0];
    const reader = new FileReader();

    reader.onload = function (evt) {
        try {
            const data = new Uint8Array(evt.target.result);
            const workbook = XLSX.read(data, { type: "array", cellDates: true });

            let rows = null;
            let headerIdx = -1;
            for (const sheetName of workbook.SheetNames) {
                const candidateRows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1, defval: "" });
                const idx = findHeaderRow(candidateRows);
                if (idx !== -1) {
                    rows = candidateRows;
                    headerIdx = idx;
                    break;
                }
            }

            if (!rows || headerIdx === -1) {
                alert("No se encontró una fila de encabezados con columna de Póliza en el archivo.");
                return;
            }

            const headers = (rows[headerIdx] || []).map(normalizeHeader);

            const idxNombreAp = getColumnIndex(headers, ["NOMBRE Y APELLIDO", "APELLIDO Y NOMBRE", "DENOMINACION", "RAZON SOCIAL", "ASEGURADO", "TOMADOR"]);
            const idxClienteCol = getColumnIndex(headers, ["CLIENTE", "NOMBRE CLIENTE", "NOMBRE"]);
            const idxDniCol = getColumnIndex(headers, ["DNI CUIT", "DNI", "CUIT", "CUIL", "DOCUMENTO"]);
            const idxDomicilioCol = getColumnIndex(headers, ["DOMICILIO", "DIRECCION", "CALLE", "UBICACION"]);

            let idxNombreCliente = idxNombreAp !== -1 ? idxNombreAp : idxClienteCol;
            let idxDniCliente = idxDniCol;
            if (idxDniCliente === -1 && idxNombreAp !== -1 && idxClienteCol !== -1) {
                idxDniCliente = idxClienteCol;
            }

            const idxPoliza = getColumnIndex(headers, ["N DE POLIZA", "NRO DE POLIZA", "NUMERO DE POLIZA", "POLIZA", "NRO POLIZA", "REFERENCIA"]);
            const idxCertificado = getColumnIndex(headers, ["CERTIFICADO", "NRO CERTIFICADO", "CERT"]);
            const idxRamo = getColumnIndex(headers, ["RAMO", "COD RAMO", "CODIGO RAMO"]);
            const idxProducto = getColumnIndex(headers, ["PRODUCTO", "PLAN", "COBERTURA"]);
            const idxPatente = getColumnIndex(headers, ["PATENTE", "DOMINIO"]);
            const idxRiesgo = getColumnIndex(headers, ["RIESGO", "DATOS DEL RIESGO", "VEHICULO", "BIEN ASEGURADO", "DESCRIPCION"]);
            const idxInicio = getColumnIndex(headers, ["FECHA INICIO VIGENCIA", "INICIO VIGENCIA", "FECHA INICIO", "INICIO", "DESDE"]);
            const idxFin = getColumnIndex(headers, ["FECHA FIN VIGENCIA", "FIN VIGENCIA", "FECHA FIN", "FIN", "VENCIMIENTO", "HASTA"]);

            let clientesActuales = DB.getClientes();
            let polizasActuales = DB.getPolizas();
            let polizasNuevas = 0;
            let clientesNuevos = 0;

            for (let i = headerIdx + 1; i < rows.length; i++) {
                const r = rows[i];
                if (!Array.isArray(r) || r.every(cell => String(cell || "").trim() === "")) continue;

                const rawPoliza = idxPoliza !== -1 ? String(r[idxPoliza] || "").trim() : "";
                if (!rawPoliza || /^total/i.test(rawPoliza)) continue;

                const rawCert = idxCertificado !== -1 ? String(r[idxCertificado] || "").trim() : "";
                const numPoliza = rawCert && rawCert !== "0" && rawCert !== "1"
                    ? `${rawPoliza} (Cert. ${rawCert})`
                    : rawPoliza;

                let nombreCli = idxNombreCliente !== -1 ? String(r[idxNombreCliente] || "").trim() : "";
                let dniCli = idxDniCliente !== -1 ? String(r[idxDniCliente] || "").trim() : "";
                const domicilioCli = idxDomicilioCol !== -1 ? String(r[idxDomicilioCol] || "").trim() : "";

                if (!nombreCli && dniCli) {
                    nombreCli = `Cliente ${dniCli}`;
                }
                if (!nombreCli) continue;

                const rawRamo = idxRamo !== -1 ? r[idxRamo] : "";
                const producto = idxProducto !== -1 ? String(r[idxProducto] || "").trim() : "";
                const patente = idxPatente !== -1 ? String(r[idxPatente] || "").trim() : "";
                const riesgoDesc = idxRiesgo !== -1 ? String(r[idxRiesgo] || "").trim() : "";
                const inicioVig = idxInicio !== -1 ? parseExcelDate(r[idxInicio]) : "";
                const finVig = idxFin !== -1 ? parseExcelDate(r[idxFin]) : "";

                const normDni = dniCli.replace(/[^0-9A-Z]/gi, "").toUpperCase();
                let cliente = clientesActuales.find(c => {
                    const cNormDni = String(c.dni || "").replace(/[^0-9A-Z]/gi, "").toUpperCase();
                    return (normDni && normDni !== "SINDNI" && cNormDni === normDni) ||
                           String(c.nombre || "").trim().toUpperCase() === nombreCli.toUpperCase();
                });

                if (!cliente) {
                    cliente = {
                        id: nextUid("CLI"),
                        nombre: nombreCli,
                        dni: dniCli || "Sin DNI",
                        domicilio: domicilioCli,
                        telefono: "",
                        mail: "",
                        nota: ""
                    };
                    clientesActuales.push(cliente);
                    clientesNuevos++;
                } else if (domicilioCli && !cliente.domicilio) {
                    cliente.domicilio = domicilioCli;
                }

                const uniquePolKey = `${compania.toUpperCase()}|${numPoliza.toUpperCase()}`;
                const yaExiste = polizasActuales.some(p =>
                    `${String(p.compania || "").toUpperCase()}|${String(p.numero || "").toUpperCase()}` === uniquePolKey
                );
                if (yaExiste) continue;

                const ramoLabel = resolveRamoLabel(rawRamo, producto);
                const datosBien = buildBienFromRow(ramoLabel, riesgoDesc, patente, producto, rawRamo);

                polizasActuales.push({
                    id: nextUid("POL"),
                    clienteId: cliente.id,
                    clienteNombre: cliente.nombre,
                    clienteDni: cliente.dni,
                    clienteTelefono: cliente.telefono,
                    clienteMail: cliente.mail,
                    clienteDomicilio: cliente.domicilio,
                    clienteNota: cliente.nota || "",
                    compania,
                    numero: numPoliza,
                    pago: pagoDefault,
                    vencimientoEfectivo: "",
                    avisoCobranzaActivo: true,
                    notaCobranza: "",
                    estado: "VIGENTE",
                    motivoAnulacion: "",
                    fechaAnulacion: "",
                    nota: "",
                    inicioVigencia: inicioVig,
                    finVigencia: finVig,
                    bien: datosBien,
                    noRenovacionAuto: false
                });
                polizasNuevas++;
            }

            DB.saveAllClientes(clientesActuales);
            DB.saveAllPolizas(polizasActuales);

            e.target.reset();
            closeModal("modal-masiva");
            initApp();

            const incompletosCount = clientesActuales.filter(isClienteIncompleto).length;
            let msg = `Importación finalizada:\n• ${polizasNuevas} póliza(s) cargada(s).\n• ${clientesNuevos} cliente(s) nuevo(s) creado(s).`;
            if (incompletosCount > 0) {
                msg += `\n\nATENCIÓN: Hay ${incompletosCount} cliente(s) con datos faltantes (domicilio, teléfono o mail). Usa el aviso superior para completarlos o eliminarlos.`;
            }
            alert(msg);

        } catch (err) {
            console.error(err);
            alert("Hubo un error al procesar el archivo Excel. Verifica que sea un archivo .xlsx o .xls válido.");
        }
    };

    reader.readAsArrayBuffer(file);
});

function parseExcelDate(val) {
    if (!val) return "";
    if (val instanceof Date && !isNaN(val)) {
        const y = val.getFullYear();
        const m = String(val.getMonth() + 1).padStart(2, "0");
        const d = String(val.getDate()).padStart(2, "0");
        return `${y}-${m}-${d}`;
    }
    if (typeof val === "number") {
        const utcDays = Math.floor(val - 25569);
        const date = new Date(utcDays * 86400 * 1000);
        const y = date.getUTCFullYear();
        const m = String(date.getUTCMonth() + 1).padStart(2, "0");
        const d = String(date.getUTCDate()).padStart(2, "0");
        return `${y}-${m}-${d}`;
    }
    const str = String(val).trim();
    if (str.includes("/")) {
        const parts = str.split(" ")[0].split("/");
        if (parts.length === 3) {
            const [d, m, y] = parts;
            return `${y.length === 2 ? "20" + y : y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
        }
    }
    if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
        return str.slice(0, 10);
    }
    return "";
}

function escapeHtml(str) { return String(str || "") .replace(/&/g, "&amp;") .replace(/</g, "&lt;") .replace(/>/g, "&gt;") .replace(/"/g, "&quot;") .replace(/'/g, "&#39;"); }
function escapeAttr(str) {
    return String(str || "").replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

// ==========================================
// 7. RENDERIZADO, BUSCADOR, FILTROS Y ORDEN DE PÓLIZAS
// ==========================================
document.getElementById("search-input").addEventListener("input", renderPolizas);

function setQuickFilter(filterKey, btnEl) {
    currentQuickFilter = filterKey;
    document.querySelectorAll("#view-polizas .quick-filters .chip-btn").forEach(b => b.classList.remove("active"));
    if (btnEl) btnEl.classList.add("active");
    renderPolizas();
}

function goToCobranzaEfectivo() {
    switchMainTab("polizas");
    const chip = document.querySelector('#view-polizas .chip-btn[data-quick="EFECTIVO"]');
    setQuickFilter("EFECTIVO", chip);
}

function getDaysUntilDate(dateStr) {
    if (!dateStr) return null;
    const parts = dateStr.split("-");
    if (parts.length !== 3) return null;
    const [y, m, d] = parts.map(Number);
    const target = new Date(y, m - 1, d);
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    return Math.ceil((target - hoy) / (1000 * 60 * 60 * 24));
}

function getEffectiveCobranzaDate(p) {
    return p.vencimientoEfectivo || p.finVigencia || "";
}

function isCobranzaVenceHoy(p) {
    if (p.estado === "ANULADA") return false;
    if (!String(p.pago || "").toLowerCase().includes("efectivo")) return false;
    const targetDate = getEffectiveCobranzaDate(p);
    if (!targetDate) return false;
    const days = getDaysUntilDate(targetDate);
    return days === 0;
}

function getFilteredAndSortedPolizas() {
    const searchTerm = document.getElementById("search-input").value.toLowerCase().trim();
    const sortMode = document.getElementById("sort-polizas").value;
    const polizas = DB.getPolizas();

    const filtradas = polizas.filter(p => {
        const matchCompania = currentCompanyFilter === "TODAS" || p.compania === currentCompanyFilter;
        const patente = p.bien && p.bien.patente ? p.bien.patente.toLowerCase() : "";
        const notaPol = String(p.nota || "").toLowerCase();
        const notaCli = String(p.clienteNota || "").toLowerCase();
        const notaCob = String(p.notaCobranza || "").toLowerCase();

        const matchTexto =
            String(p.numero || "").toLowerCase().includes(searchTerm) ||
            String(p.clienteDni || "").toLowerCase().includes(searchTerm) ||
            String(p.clienteNombre || "").toLowerCase().includes(searchTerm) ||
            patente.includes(searchTerm) ||
            notaPol.includes(searchTerm) ||
            notaCli.includes(searchTerm) ||
            notaCob.includes(searchTerm);

        if (!matchCompania || !matchTexto) return false;

        if (currentQuickFilter === "VIGENTES") {
            return p.estado !== "ANULADA";
        }
        if (currentQuickFilter === "ANULADAS") {
            return p.estado === "ANULADA";
        }
        if (currentQuickFilter === "PROXIMAS") {
            if (p.estado === "ANULADA") return false;
            const days = getDaysUntilDate(p.finVigencia);
            return days !== null && days >= 0 && days <= 30;
        }
        if (currentQuickFilter === "EFECTIVO") {
            return String(p.pago || "").toLowerCase().includes("efectivo");
        }
        if (currentQuickFilter === "VENCE_HOY_EFECTIVO") {
            return isCobranzaVenceHoy(p);
        }

        return true;
    });

    if (sortMode === "ALFABETICO_ASC") {
        filtradas.sort((a, b) => String(a.clienteNombre || "").localeCompare(String(b.clienteNombre || ""), "es"));
    } else if (sortMode === "ALFABETICO_DESC") {
        filtradas.sort((a, b) => String(b.clienteNombre || "").localeCompare(String(a.clienteNombre || ""), "es"));
    } else if (sortMode === "VENCIMIENTO_ASC") {
        filtradas.sort((a, b) => {
            if (!a.finVigencia && !b.finVigencia) return 0;
            if (!a.finVigencia) return 1;
            if (!b.finVigencia) return -1;
            return a.finVigencia.localeCompare(b.finVigencia);
        });
    }

    return filtradas;
}

function getPolizaSiniestroBadgeHtml(polizaId) {
    const siniestros = DB.getSiniestros().filter(s => s.polizaId === polizaId);
    if (siniestros.length === 0) return "";

    const hasActive = siniestros.some(s => s.estado === "EN_CURSO");
    if (hasActive) {
        return `<span class="siniestro-flag siniestro-flag-active" title="Tiene siniestro en curso"><i class="fa-solid fa-car-burst"></i> Siniestro activo</span>`;
    }

    const hasResolved = siniestros.some(s => s.estado === "RESUELTO");
    if (hasResolved) {
        return `<span class="siniestro-flag siniestro-flag-resolved" title="Tuvo siniestro resuelto"><i class="fa-solid fa-circle-check"></i> Siniestro resuelto</span>`;
    }

    return `<span class="siniestro-flag siniestro-flag-resolved" title="Siniestro cerrado"><i class="fa-solid fa-file-circle-check"></i> Siniestro cerrado</span>`;
}

function renderPolizas() {
    const tbody = document.getElementById("policies-tbody");
    const filtradas = getFilteredAndSortedPolizas();
    const clientesMap = new Map(DB.getClientes().map(c => [c.id, c]));

    tbody.innerHTML = "";

    if (filtradas.length === 0) {
        tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding: 2rem; color: #6b7280;">No se encontraron pólizas registradas con esos criterios.</td></tr>`;
        updatePolizasBulkBar();
        syncSelectAllPolizasCheckbox();
        return;
    }

    filtradas.forEach(p => {
        let badgeClass = "badge-other-company";
        if (p.compania === "San Cristóbal") badgeClass = "badge-sc";
        if (p.compania === "Sancor") badgeClass = "badge-sancor";
        if (p.compania === "Mercantil Andina") badgeClass = "badge-ma";

        let resumenBien = "";
        if (p.bien.tipo === "Automotor") {
            const vehiculo = `${p.bien.marca || ""} ${p.bien.modelo || ""}`.trim() || "Vehículo";
            resumenBien = `<strong>${escapeHtml(vehiculo)}</strong> ${p.bien.anio ? `(${escapeHtml(p.bien.anio)})` : ""}<br><small>Patente: ${escapeHtml(p.bien.patente || "S/D")}</small>`;
        } else if (p.bien.tipo === "Casa / Hogar") {
            resumenBien = `<strong>Hogar / Casa</strong><br><small>${escapeHtml(p.bien.domicilio || "-")}</small>`;
        } else if (p.bien.tipo === "Negocio / Comercio") {
            resumenBien = `<strong>Negocio (${escapeHtml(p.bien.rubro || "-")})</strong><br><small>${escapeHtml(p.bien.domicilio || "-")}</small>`;
        } else {
            resumenBien = `<strong>${escapeHtml(p.bien.detalle || p.bien.tipo || "Riesgo")}</strong>`;
        }

        const cliObj = clientesMap.get(p.clienteId);
        const faltaDatoIcon = cliObj && isClienteIncompleto(cliObj)
            ? ` <i class="fa-solid fa-circle-exclamation" style="color:#f59e0b; cursor:pointer;" title="Cliente con datos faltantes (clic para editar)" onclick="openClienteModal('${cliObj.id}')"></i>`
            : "";

        const notaCombined = p.nota || (cliObj && cliObj.nota) || p.clienteNota || "";
        const notaHtml = notaCombined
            ? `<div class="note-preview"><i class="fa-regular fa-note-sticky"></i> ${escapeHtml(notaCombined)}</div>`
            : "";

        const siniestroFlagHtml = getPolizaSiniestroBadgeHtml(p.id);

        const daysLeft = getDaysUntilDate(p.finVigencia);
        let finClass = "fin-vigencia-tag";
        if (daysLeft !== null) {
            if (daysLeft < 0) finClass += " fin-vigencia-expired";
            else if (daysLeft <= 30) finClass += " fin-vigencia-soon";
        }

        const isEfectivo = String(p.pago || "").toLowerCase().includes("efectivo");
        const venceHoyCob = isCobranzaVenceHoy(p);
        const cobDate = getEffectiveCobranzaDate(p);
        let pagoExtraHtml = "";
        if (isEfectivo) {
            if (venceHoyCob) {
                pagoExtraHtml = `<div class="cobranza-today-tag"><i class="fa-solid fa-bell"></i> Esta póliza vence hoy, ver pagos</div>`;
            } else if (cobDate) {
                pagoExtraHtml = `<div class="muted-text" style="font-size:0.72rem; margin-top:0.2rem;">Vto. pago: ${formatDate(cobDate)}</div>`;
            }
            if (p.notaCobranza) {
                pagoExtraHtml += `<div class="note-preview">${escapeHtml(p.notaCobranza)}</div>`;
            }
        }

        let estadoAvisoHtml = "";
        if (p.estado === "ANULADA") {
            estadoAvisoHtml = `
                <span class="badge badge-anulada"><i class="fa-solid fa-ban"></i> Anulada</span>
                <div class="muted-text" style="font-size:0.72rem; margin-top:0.2rem;">${escapeHtml(p.motivoAnulacion || "Sin motivo")} (${formatDate(p.fechaAnulacion)})</div>
            `;
        } else {
            estadoAvisoHtml = p.noRenovacionAuto
                ? `<span class="badge badge-manual"><i class="fa-solid fa-clock"></i> Manual (15d)</span>`
                : `<span class="badge badge-auto">Vigente • Auto</span>`;
        }

        const checked = selectedPolizaIds.has(p.id) ? "checked" : "";

        const tr = document.createElement("tr");
        tr.innerHTML = `
            <td class="col-check">
                <input type="checkbox" ${checked} onchange="togglePolizaSelection('${p.id}', this.checked)">
            </td>
            <td><span class="badge ${badgeClass}">${escapeHtml(p.compania)}</span></td>
            <td>
                <strong>${escapeHtml(p.numero)}</strong>
                ${siniestroFlagHtml ? `<br>${siniestroFlagHtml}` : ""}
            </td>
            <td>
                ${escapeHtml(p.clienteNombre)}${faltaDatoIcon}<br>
                <small>DNI/CUIT: ${escapeHtml(p.clienteDni)}</small>
                ${notaHtml ? `<br>${notaHtml}` : ""}
            </td>
            <td>${resumenBien}</td>
            <td>
                <small>Inicio: ${formatDate(p.inicioVigencia)}</small><br>
                <span class="${finClass}" title="Fecha de fin de vigencia"><i class="fa-regular fa-calendar-xmark"></i> Fin: ${formatDate(p.finVigencia)}</span>
            </td>
            <td>
                ${escapeHtml(p.pago)}
                ${pagoExtraHtml}
            </td>
            <td>${estadoAvisoHtml}</td>
            <td>
                <div class="actions-cell">
                    <button class="btn-primary btn-xs" onclick="verDetalle('${p.id}')" title="Ver ficha completa">
                        <i class="fa-solid fa-eye"></i>
                    </button>
                    <button class="btn-outline-dark btn-xs" onclick="openPolizaModal('${p.id}')" title="Editar póliza">
                        <i class="fa-solid fa-pen"></i>
                    </button>
                    ${p.estado === "ANULADA"
                        ? `<button class="btn-secondary btn-xs" onclick="reactivarPoliza('${p.id}')" title="Marcar como Vigente"><i class="fa-solid fa-rotate-left"></i></button>`
                        : `<button class="btn-outline btn-xs" onclick="openAnularPolizaModal('${p.id}')" title="Marcar como Anulada" style="color:#d97706; border-color:#fde68a;"><i class="fa-solid fa-ban"></i></button>`
                    }
                    <button class="btn-outline btn-xs" onclick="eliminarPoliza('${p.id}')" title="Eliminar" style="color:#ef4444; border-color:#fecaca;">
                        <i class="fa-solid fa-trash"></i>
                    </button>
                </div>
            </td>
        `;
        tbody.appendChild(tr);
    });

    updatePolizasBulkBar();
    syncSelectAllPolizasCheckbox();
}

// ==========================================
// 8. AVISOS DE COBRANZA EN EFECTIVO Y RENOVACIÓN
// ==========================================
function checkCobranzaEfectivo() {
    const polizas = DB.getPolizas();
    const panel = document.getElementById("cobranza-alerts-panel");
    const list = document.getElementById("cobranza-alerts-list");
    if (!panel || !list) return;

    const items = polizas.filter(p => {
        if (p.estado === "ANULADA") return false;
        if (!String(p.pago || "").toLowerCase().includes("efectivo")) return false;
        if (p.avisoCobranzaActivo === false) return false;
        const targetDate = getEffectiveCobranzaDate(p);
        const days = getDaysUntilDate(targetDate);
        return days !== null && days >= -2 && days <= 5;
    });

    if (items.length === 0) {
        panel.classList.add("hidden");
        return;
    }

    panel.classList.remove("hidden");
    list.innerHTML = "";

    items.forEach(p => {
        const targetDate = getEffectiveCobranzaDate(p);
        const days = getDaysUntilDate(targetDate);
        const isToday = days === 0;
        const msgEstado = isToday
            ? `<strong style="color:#047857;">Esta póliza vence hoy, ver pagos</strong>`
            : days < 0
                ? `<strong style="color:#dc2626;">Venció hace ${Math.abs(days)} día(s) — Ver pagos</strong>`
                : `Vence en <strong>${days} día(s)</strong> (${formatDate(targetDate)})`;

        const card = document.createElement("div");
        card.className = `alert-card ${isToday ? "alert-card-today" : ""}`;
        card.innerHTML = `
            <div>
                <strong>${escapeHtml(p.clienteNombre)}</strong> (${escapeHtml(p.compania)})<br>
                <small>Póliza #${escapeHtml(p.numero)} • Efectivo</small><br>
                <span>${msgEstado}</span>
                ${p.notaCobranza ? `<div class="muted-text" style="font-size:0.72rem;">${escapeHtml(p.notaCobranza)}</div>` : ""}
            </div>
            <button class="btn-secondary btn-xs" onclick="verDetalle('${p.id}')">Ver pagos</button>
        `;
        list.appendChild(card);
    });
}

function checkRenovaciones() {
    const polizas = DB.getPolizas();
    const alertsPanel = document.getElementById("alerts-panel");
    const alertsList = document.getElementById("alerts-list");

    const proximasAVencer = polizas.filter(p => {
        if (p.estado === "ANULADA") return false;
        if (!p.noRenovacionAuto || !p.finVigencia) return false;
        const diffDays = getDaysUntilDate(p.finVigencia);
        return diffDays !== null && diffDays <= 15 && diffDays >= -5;
    });

    if (proximasAVencer.length === 0) {
        alertsPanel.classList.add("hidden");
        return;
    }

    alertsPanel.classList.remove("hidden");
    alertsList.innerHTML = "";

    proximasAVencer.forEach(p => {
        const diffDays = getDaysUntilDate(p.finVigencia);

        const textoDias = diffDays < 0
            ? `<strong style="color:#dc2626;">Venció hace ${Math.abs(diffDays)} día(s)</strong>`
            : diffDays === 0
                ? `<strong style="color:#dc2626;">¡Vence HOY!</strong>`
                : `Faltan <strong>${diffDays} día(s)</strong>`;

        const card = document.createElement("div");
        card.className = "alert-card";
        card.innerHTML = `
            <div>
                <strong>${escapeHtml(p.clienteNombre)}</strong> (${escapeHtml(p.compania)})<br>
                <small>Póliza: ${escapeHtml(p.numero)} | Vence: ${formatDate(p.finVigencia)}</small><br>
                <span>${textoDias} — Pedir renovación</span>
            </div>
            <button class="btn-primary btn-xs" onclick="verDetalle('${p.id}')">Ver</button>
        `;
        alertsList.appendChild(card);
    });
}

// ==========================================
// 9. DETALLE Y ELIMINACIÓN DE PÓLIZAS
// ==========================================
function verDetalle(id) {
    const p = DB.getPolizas().find(item => item.id === id);
    if (!p) return;

    const cliObj = DB.getClientes().find(c => c.id === p.clienteId);
    const notaCli = (cliObj && cliObj.nota) || p.clienteNota || "";

    let bienHtml = "";
    if (p.bien.tipo === "Automotor") {
        bienHtml = `
            <p><strong>Tipo de Bien:</strong> Automotor / Moto</p>
            <p><strong>Vehículo:</strong> ${escapeHtml(p.bien.marca || "")} ${escapeHtml(p.bien.modelo || "")} ${p.bien.anio ? `(${escapeHtml(p.bien.anio)})` : ""}</p>
            <p><strong>Patente:</strong> ${escapeHtml(p.bien.patente || "Sin informar")}</p>
            <p><strong>Motor:</strong> ${escapeHtml(p.bien.motor || "-")} | <strong>Chasis:</strong> ${escapeHtml(p.bien.chasis || "-")}</p>
            <p><strong>Cobertura:</strong> ${escapeHtml(p.bien.cobertura || "-")}</p>
        `;
    } else if (p.bien.tipo === "Casa / Hogar") {
        bienHtml = `
            <p><strong>Tipo de Bien:</strong> Casa / Hogar</p>
            <p><strong>Domicilio Asegurado:</strong> ${escapeHtml(p.bien.domicilio || "-")}</p>
        `;
    } else if (p.bien.tipo === "Negocio / Comercio") {
        bienHtml = `
            <p><strong>Tipo de Bien:</strong> Negocio / Comercio</p>
            <p><strong>Rubro:</strong> ${escapeHtml(p.bien.rubro || "-")}</p>
            <p><strong>Domicilio Comercial:</strong> ${escapeHtml(p.bien.domicilio || "-")}</p>
        `;
    } else {
        bienHtml = `
            <p><strong>Riesgo:</strong> ${escapeHtml(p.bien.detalle || p.bien.tipo || "-")}</p>
        `;
    }

    const estadoDetalle = p.estado === "ANULADA"
        ? `<span class="badge badge-anulada">Anulada — ${escapeHtml(p.motivoAnulacion || "Sin motivo")} (${formatDate(p.fechaAnulacion)})</span>`
        : `<span class="badge badge-auto">Vigente</span>`;

    const cobDate = getEffectiveCobranzaDate(p);
    const efectivoDetalle = String(p.pago || "").toLowerCase().includes("efectivo")
        ? `<p><strong>Vencimiento / Cobranza Efectivo:</strong> ${formatDate(cobDate)} ${isCobranzaVenceHoy(p) ? "<span class='cobranza-today-tag'>Esta póliza vence hoy, ver pagos</span>" : ""} ${p.notaCobranza ? `— <em>${escapeHtml(p.notaCobranza)}</em>` : ""}</p>`
        : "";

    document.getElementById("detalle-body").innerHTML = `
        <p><strong>Compañía:</strong> ${escapeHtml(p.compania)} ${estadoDetalle}</p>
        <p><strong>Número de Póliza:</strong> ${escapeHtml(p.numero)}</p>
        <p><strong>Vigencia:</strong> Del ${formatDate(p.inicioVigencia)} al <strong>${formatDate(p.finVigencia)}</strong></p>
        <p><strong>Forma de Pago:</strong> ${escapeHtml(p.pago)}</p>
        ${efectivoDetalle}
        <p><strong>Renovación:</strong> ${p.noRenovacionAuto ? "NO Automática (Aviso 15 días antes)" : "Automática"}</p>
        <p><strong>Nota de Póliza:</strong> ${p.nota ? escapeHtml(p.nota) : "<span class='muted-text'>Sin nota</span>"}</p>
        <hr>
        <div style="display:flex; justify-content:space-between; align-items:center;">
            <h4>Datos del Asegurado</h4>
            <button class="btn-outline-dark btn-xs" onclick="closeModal('modal-detalle'); openClienteModal('${p.clienteId}')">
                <i class="fa-solid fa-user-pen"></i> Editar Cliente
            </button>
        </div>
        <p><strong>Nombre y Apellido:</strong> ${escapeHtml(p.clienteNombre)}</p>
        <p><strong>DNI / CUIT:</strong> ${escapeHtml(p.clienteDni)}</p>
        <p><strong>Teléfono:</strong> ${p.clienteTelefono ? escapeHtml(p.clienteTelefono) : "<span style='color:#d97706;'>Falta cargar</span>"}</p>
        <p><strong>Email:</strong> ${p.clienteMail ? escapeHtml(p.clienteMail) : "<span style='color:#d97706;'>Falta cargar</span>"}</p>
        <p><strong>Domicilio:</strong> ${p.clienteDomicilio ? escapeHtml(p.clienteDomicilio) : "<span style='color:#d97706;'>Falta cargar</span>"}</p>
        <p><strong>Nota de Cliente:</strong> ${notaCli ? escapeHtml(notaCli) : "<span class='muted-text'>Sin nota</span>"}</p>
        <hr>
        <h4>Datos del Riesgo Asegurado</h4>
        ${bienHtml}
    `;

    document.getElementById("btn-detalle-editar").onclick = () => {
        closeModal("modal-detalle");
        openPolizaModal(p.id);
    };

    document.getElementById("btn-detalle-anular").onclick = () => {
        closeModal("modal-detalle");
        if (p.estado === "ANULADA") reactivarPoliza(p.id);
        else openAnularPolizaModal(p.id);
    };
    document.getElementById("btn-detalle-anular").innerHTML = p.estado === "ANULADA"
        ? `<i class="fa-solid fa-rotate-left"></i> Reactivar`
        : `<i class="fa-solid fa-ban"></i> Anular`;

    document.getElementById("btn-detalle-siniestro").onclick = () => {
        closeModal("modal-detalle");
        openSiniestroModal(null, p.id);
    };

    openModal("modal-detalle");
}

function eliminarPoliza(id) {
    if (confirm("¿Seguro que desea eliminar esta póliza?")) {
        selectedPolizaIds.delete(id);
        DB.deletePoliza(id);
        renderPolizas();
        renderClientesPage();
        renderCompaniasWorkspace();
        checkRenovaciones();
        checkCobranzaEfectivo();
    }
}

function formatDate(dateStr) {
    if (!dateStr) return "-";
    const [y, m, d] = dateStr.split("-");
    if (!y || !m || !d) return dateStr;
    return `${d}/${m}/${y}`;
}

// ==========================================
// 10. GESTIÓN DE SINIESTROS Y AVISOS DE SEGUIMIENTO
// ==========================================
document.getElementById("search-siniestros").addEventListener("input", renderSiniestros);

function setSiniestroStatusFilter(status, btnEl) {
    currentSiniestroStatusFilter = status;
    document.querySelectorAll("[data-siniestro-status]").forEach(b => {
        b.classList.toggle("active", b.dataset.siniestroStatus === status);
    });
    renderSiniestros();
}

function populateSiniestroCompanyFilter() {
    const sel = document.getElementById("filter-siniestro-compania");
    if (!sel) return;
    const prev = sel.value || "TODAS";
    const allCompanias = new Set([
        ...DB.getCompanias(),
        ...DB.getPolizas().map(p => p.compania).filter(Boolean),
        ...DB.getSiniestros().map(s => s.compania).filter(Boolean)
    ]);

    sel.innerHTML = `<option value="TODAS">Todas las compañías</option>`;
    Array.from(allCompanias).forEach(comp => {
        const opt = document.createElement("option");
        opt.value = comp;
        opt.textContent = comp;
        if (comp === prev) opt.selected = true;
        sel.appendChild(opt);
    });
}

function updateSiniestrosBadge() {
    const badge = document.getElementById("siniestros-open-badge");
    const openCount = DB.getSiniestros().filter(s => s.estado === "EN_CURSO").length;
    if (openCount > 0) {
        badge.textContent = openCount;
        badge.classList.remove("hidden");
    } else {
        badge.classList.add("hidden");
    }
}

function checkSiniestrosAvisos() {
    const panel = document.getElementById("siniestros-alerts-panel");
    const list = document.getElementById("siniestros-alerts-list");
    if (!panel || !list) return;

    const pendientes = DB.getSiniestros().filter(s =>
        s.estado === "EN_CURSO" &&
        s.avisoTexto &&
        String(s.avisoTexto).trim() !== "" &&
        !s.avisoResuelto
    );

    if (pendientes.length === 0) {
        panel.classList.add("hidden");
        return;
    }

    panel.classList.remove("hidden");
    list.innerHTML = "";

    pendientes.forEach(s => {
        const days = getDaysUntilDate(s.avisoFecha);
        const fechaLabel = s.avisoFecha
            ? (days === 0 ? `<strong style="color:#dc2626;">Hoy (${formatDate(s.avisoFecha)})</strong>` : days < 0 ? `<strong style="color:#dc2626;">Vencido (${formatDate(s.avisoFecha)})</strong>` : `Para el ${formatDate(s.avisoFecha)}`)
            : "Seguimiento pendiente";

        const card = document.createElement("div");
        card.className = "alert-card";
        card.innerHTML = `
            <div>
                <strong><i class="fa-solid fa-bell" style="color:#d97706;"></i> ${escapeHtml(s.avisoTexto)}</strong><br>
                <small>Sin. #${escapeHtml(s.numero)} • ${escapeHtml(s.clienteNombre)} (${escapeHtml(s.compania)})</small><br>
                <span>${fechaLabel}</span>
            </div>
            <div class="actions-cell">
                <button class="btn-outline-dark btn-xs" onclick="openSiniestroModal('${s.id}')" title="Editar"><i class="fa-solid fa-pen"></i></button>
                <button class="btn-secondary btn-xs" onclick="marcarAvisoSiniestroResuelto('${s.id}')" title="Marcar hecho"><i class="fa-solid fa-check"></i></button>
            </div>
        `;
        list.appendChild(card);
    });
}

function marcarAvisoSiniestroResuelto(siniestroId) {
    const updated = DB.getSiniestros().map(s => {
        if (s.id === siniestroId) {
            return { ...s, avisoResuelto: true };
        }
        return s;
    });
    DB.saveAllSiniestros(updated);
    renderSiniestros();
    checkSiniestrosAvisos();
}

function openSiniestroModal(siniestroId = null, prefillPolizaId = "") {
    const form = document.getElementById("form-siniestro");
    form.reset();
    document.getElementById("sin-id").value = "";

    const clientes = DB.getClientes().sort((a, b) => a.nombre.localeCompare(b.nombre));
    const sinCliSel = document.getElementById("sin-cliente");
    sinCliSel.innerHTML = `<option value="">Seleccione un cliente...</option>`;
    clientes.forEach(c => {
        const opt = document.createElement("option");
        opt.value = c.id;
        opt.textContent = `${c.nombre} (${c.dni})`;
        sinCliSel.appendChild(opt);
    });

    const companias = new Set([...DB.getCompanias(), ...DB.getPolizas().map(p => p.compania).filter(Boolean)]);
    const sinCompSel = document.getElementById("sin-compania");
    sinCompSel.innerHTML = `<option value="">Seleccione compañía...</option>`;
    Array.from(companias).forEach(comp => {
        const opt = document.createElement("option");
        opt.value = comp;
        opt.textContent = comp;
        sinCompSel.appendChild(opt);
    });

    if (siniestroId) {
        const s = DB.getSiniestros().find(item => item.id === siniestroId);
        if (!s) return;
        document.getElementById("modal-siniestro-title").innerHTML = `<i class="fa-solid fa-pen"></i> Editar Siniestro N° ${escapeHtml(s.numero)}`;
        document.getElementById("sin-id").value = s.id;
        sinCliSel.value = s.clienteId;
        sinCompSel.value = s.compania;
        populateSiniestroPolizaOptions(s.clienteId, s.compania, s.polizaId);
        document.getElementById("sin-numero").value = s.numero;
        document.getElementById("sin-fecha").value = s.fecha;
        document.getElementById("sin-estado").value = s.estado;
        document.getElementById("sin-detalle").value = s.detalle || "";
        document.getElementById("sin-aviso-texto").value = s.avisoTexto || "";
        document.getElementById("sin-aviso-fecha").value = s.avisoFecha || "";
        document.getElementById("sin-aviso-resuelto").checked = !!s.avisoResuelto;
    } else {
        document.getElementById("modal-siniestro-title").innerHTML = `<i class="fa-solid fa-car-burst"></i> Nuevo Siniestro`;
        document.getElementById("sin-fecha").value = new Date().toISOString().slice(0, 10);
        document.getElementById("sin-estado").value = "EN_CURSO";
        document.getElementById("sin-aviso-resuelto").checked = false;

        if (prefillPolizaId) {
            const pol = DB.getPolizas().find(p => p.id === prefillPolizaId);
            if (pol) {
                sinCliSel.value = pol.clienteId;
                sinCompSel.value = pol.compania;
                populateSiniestroPolizaOptions(pol.clienteId, pol.compania, pol.id);
            } else {
                populateSiniestroPolizaOptions("", "");
            }
        } else {
            populateSiniestroPolizaOptions("", "");
        }
    }

    openModal("modal-siniestro");
}

function onSiniestroClienteChange() {
    const cliId = document.getElementById("sin-cliente").value;
    const comp = document.getElementById("sin-compania").value;
    populateSiniestroPolizaOptions(cliId, comp);
}

function onSiniestroCompaniaChange() {
    const cliId = document.getElementById("sin-cliente").value;
    const comp = document.getElementById("sin-compania").value;
    populateSiniestroPolizaOptions(cliId, comp);
}

function populateSiniestroPolizaOptions(clienteId, compania, selectedPolizaId = "") {
    const sel = document.getElementById("sin-poliza");
    const polizas = DB.getPolizas().filter(p => {
        const matchCli = !clienteId || p.clienteId === clienteId;
        const matchComp = !compania || p.compania === compania;
        return matchCli && matchComp;
    });

    sel.innerHTML = `<option value="">Seleccione una póliza...</option>`;
    polizas.forEach(p => {
        const opt = document.createElement("option");
        opt.value = p.id;
        opt.textContent = `Póliza ${p.numero} — ${p.compania} (${p.clienteNombre})`;
        if (p.id === selectedPolizaId) opt.selected = true;
        sel.appendChild(opt);
    });
}

document.getElementById("form-siniestro").addEventListener("submit", (e) => {
    e.preventDefault();
    const clienteId = document.getElementById("sin-cliente").value;
    const compania = document.getElementById("sin-compania").value;
    const polizaId = document.getElementById("sin-poliza").value;

    const cliente = DB.getClientes().find(c => c.id === clienteId);
    const poliza = DB.getPolizas().find(p => p.id === polizaId);

    if (!cliente || !compania || !poliza) {
        alert("Seleccione cliente, compañía y póliza.");
        return;
    }

    const existingId = document.getElementById("sin-id").value;
    const siniestroData = {
        id: existingId || nextUid("SIN"),
        clienteId: cliente.id,
        clienteNombre: cliente.nombre,
        compania,
        polizaId: poliza.id,
        polizaNumero: poliza.numero,
        numero: document.getElementById("sin-numero").value.trim(),
        fecha: document.getElementById("sin-fecha").value,
        estado: document.getElementById("sin-estado").value,
        detalle: document.getElementById("sin-detalle").value.trim(),
        avisoTexto: document.getElementById("sin-aviso-texto").value.trim(),
        avisoFecha: document.getElementById("sin-aviso-fecha").value,
        avisoResuelto: document.getElementById("sin-aviso-resuelto").checked
    };

    DB.upsertSiniestro(siniestroData);
    closeModal("modal-siniestro");
    renderSiniestros();
    renderPolizas();
    checkSiniestrosAvisos();
});

function renderSiniestros() {
    updateSiniestrosBadge();
    checkSiniestrosAvisos();
    const tbody = document.getElementById("siniestros-tbody");
    if (!tbody) return;

    const term = document.getElementById("search-siniestros").value.toLowerCase().trim();
    const compFilter = document.getElementById("filter-siniestro-compania").value || "TODAS";

    const lista = DB.getSiniestros().filter(s => {
        const matchStatus = currentSiniestroStatusFilter === "TODOS" || s.estado === currentSiniestroStatusFilter;
        const matchComp = compFilter === "TODAS" || s.compania === compFilter;
        const matchText =
            String(s.numero || "").toLowerCase().includes(term) ||
            String(s.polizaNumero || "").toLowerCase().includes(term) ||
            String(s.clienteNombre || "").toLowerCase().includes(term) ||
            String(s.detalle || "").toLowerCase().includes(term) ||
            String(s.avisoTexto || "").toLowerCase().includes(term);

        return matchStatus && matchComp && matchText;
    });

    tbody.innerHTML = "";
    if (lista.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding: 2rem; color: #6b7280;">No hay siniestros para mostrar con estos filtros.</td></tr>`;
        return;
    }

    lista.forEach(s => {
        let estadoBadge = `<span class="badge badge-manual">En curso</span>`;
        if (s.estado === "RESUELTO") {
            estadoBadge = `<span class="badge badge-auto">Cerrado resuelto</span>`;
        } else if (s.estado === "RECHAZADO") {
            estadoBadge = `<span class="badge badge-rejected">Cerrado rechazado</span>`;
        }

        let avisoHtml = "";
        if (s.avisoTexto) {
            const avisoBadge = s.avisoResuelto
                ? `<span class="badge badge-auto"><i class="fa-solid fa-check"></i> Aviso hecho: ${escapeHtml(s.avisoTexto)}</span>`
                : `<span class="badge badge-warn"><i class="fa-solid fa-bell"></i> Aviso: ${escapeHtml(s.avisoTexto)}${s.avisoFecha ? ` (${formatDate(s.avisoFecha)})` : ""}</span>`;
            avisoHtml = `<div style="margin-top:0.3rem;">${avisoBadge}</div>`;
        }

        const tr = document.createElement("tr");
        tr.innerHTML = `
            <td><strong>${escapeHtml(s.numero)}</strong></td>
            <td>${formatDate(s.fecha)}</td>
            <td>${escapeHtml(s.clienteNombre)}</td>
            <td>
                <strong>${escapeHtml(s.compania)}</strong><br>
                <small>Póliza #${escapeHtml(s.polizaNumero)}</small>
            </td>
            <td>
                ${s.detalle ? escapeHtml(s.detalle) : "<span class='muted-text'>-</span>"}
                ${avisoHtml}
            </td>
            <td>${estadoBadge}</td>
            <td>
                <div class="actions-cell">
                    <button class="btn-outline-dark btn-xs" onclick="openSiniestroModal('${s.id}')" title="Editar siniestro y aviso">
                        <i class="fa-solid fa-pen"></i>
                    </button>
                    <button class="btn-outline btn-xs" onclick="eliminarSiniestro('${s.id}')" title="Eliminar siniestro" style="color:#ef4444; border-color:#fecaca;">
                        <i class="fa-solid fa-trash"></i>
                    </button>
                </div>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

function eliminarSiniestro(id) {
    if (!confirm("¿Seguro que desea eliminar este siniestro?")) return;
    DB.deleteSiniestro(id);
    renderSiniestros();
    renderPolizas();
    checkSiniestrosAvisos();
}