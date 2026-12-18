/* ============================================================
   GH PRO — app.js
   Lógica principal — usa Supabase como backend
   ============================================================ */
'use strict';

// ── Date helpers (Zona horaria Colombia: America/Bogota) ───────
const today = (date = new Date()) => {
  const d = date instanceof Date ? date : new Date(date);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
};

const horaActual = (date = new Date()) => {
  const d = date instanceof Date ? date : new Date(date);
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Bogota',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(d);
};

const daysUntil = (dateStr) => {
  if (!dateStr) return null;
  const diff = new Date(dateStr + 'T12:00:00') - new Date(today() + 'T12:00:00');
  return Math.ceil(diff / 86400000);
};

const fmtDate = (d) => {
  if (!d) return '—';
  const [y, m, dd] = d.split('T')[0].split('-');
  return `${dd}/${m}/${y}`;
};

const fmtDateLong = (d) => {
  if (!d) return '';
  return new Date(d + 'T12:00:00').toLocaleDateString('es-CO', {
    timeZone: 'America/Bogota',
    year: 'numeric', month: 'long', day: 'numeric',
  });
};

// ── Avatar color ───────────────────────────────────────────────
const avatarColors = ['#6c63ff', '#ff6584', '#43e97b', '#f7971e', '#1e90ff', '#ff9f43', '#a29bfe', '#fd79a8'];
const avatarColor = (str) => avatarColors[(str || '').charCodeAt(0) % avatarColors.length];

// ── Badge helpers ──────────────────────────────────────────────
function estadoBadge(days) {
  if (days === null) return '<span class="badge badge-neutral">Sin fecha</span>';
  if (days < 0) return '<span class="badge badge-danger"><span class="dot"></span>Vencido</span>';
  if (days <= 7) return '<span class="badge badge-danger"><span class="dot"></span>Crítico</span>';
  if (days <= 30) return '<span class="badge badge-warning"><span class="dot"></span>Por vencer</span>';
  return '<span class="badge badge-success"><span class="dot"></span>Vigente</span>';
}

function diasBadge(days) {
  if (days === null) return '—';
  if (days < 0) return `<span style="color:var(--danger);font-weight:700">${Math.abs(days)}d venc.</span>`;
  if (days <= 7) return `<span style="color:var(--danger);font-weight:700">${days}d</span>`;
  if (days <= 30) return `<span style="color:var(--warning);font-weight:700">${days}d</span>`;
  return `<span style="color:var(--success)">${days}d</span>`;
}

function getDocEstado(days) {
  if (days === null) return 'sin_fecha';
  if (days < 0) return 'vencido';
  if (days <= 7) return 'critico';
  if (days <= 30) return 'proximo';
  return 'vigente';
}

// ── In-memory cache (evita refetch en cada render) ─────────────
const Cache = {
  trabajadores: null,
  dotacion: null,
  entregas: null,
  bpm: null,
  vehiculos: null,
  vacaciones: null,
  examenes: null,
  invalidate(key) { if (key) this[key] = null; else Object.keys(this).forEach(k => this[k] = null); },
};

// ═══════════════════════════════════════════
// NAVEGACIÓN
// ═══════════════════════════════════════════
function navigate(pageId) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  const page = document.getElementById('page-' + pageId);
  if (page) page.classList.add('active');
  document.querySelectorAll(`[data-page="${pageId}"]`).forEach(n => n.classList.add('active'));

  const renders = {
    dashboard: renderDashboard,
    trabajadores: renderTrabajadores,
    dotacion: renderDotacion,
    entregas: renderEntregas,
    documentos: renderBPM,
    vehiculos: renderVehiculos,
    incapacidades: renderIncapacidades,
    vacaciones: renderVacaciones,
    examenes: renderExamenes,
    alertas: renderAlertas,
    asistencia: renderAsistencia,
    visitas: renderVisitas,
    prendas: renderDotacionPrendas,
    solicitudes: renderSolicitudes,
    contratacion: () => { if (typeof renderContratacion === 'function') renderContratacion(); },
    'entrevista-retiro': renderEntrevistasRetiro,
  };
  if (renders[pageId]) renders[pageId]();
  if (window.innerWidth <= 768) closeSidebar();
}

// ═══════════════════════════════════════════
// MODAL HELPERS
// ═══════════════════════════════════════════
function openModal(id) {
  if (id === 'modalEntrega') {
    iniciarModalEntrega();
  }
  if (id === 'modalBPM') poblarSelectTrabajadores('bTrabajador');
  if (id === 'modalVehiculo') { poblarSelectTrabajadores('vConductor'); toggleVehiculoFields(); }
  if (id === 'modalIncapacidad') { poblarSelectTrabajadores('iTrabajador'); }
  if (id === 'modalVacacion') { poblarSelectTrabajadores('vacTrabajador'); }
  if (id === 'modalExamenMedico') {
    poblarSelectTrabajadores('exTrabajador');
    if (!document.getElementById('exId').value) {
      resetExamenForm();
    }
  }
  if (id === 'modalTrabajador' && !document.getElementById('tId').value) resetTrabajadorForm();
  document.getElementById(id).classList.add('open');
  document.body.style.overflow = 'hidden';
}

function closeModal(id) {
  document.getElementById(id).classList.remove('open');
  document.body.style.overflow = '';
}

document.addEventListener('click', (e) => {
  if (e.target.classList.contains('modal-overlay')) {
    e.target.classList.remove('open');
    document.body.style.overflow = '';
  }
});

// ═══════════════════════════════════════════
// TOAST
// ═══════════════════════════════════════════
function toast(msg, type = 'success', duration = 3500) {
  const icons = { success: '✅', error: '❌', warning: '⚠️', info: 'ℹ️' };
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `<span class="toast-icon">${icons[type] || 'ℹ️'}</span><span class="toast-msg">${msg}</span>`;
  document.getElementById('toastContainer').appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0'; el.style.transform = 'translateX(100px)'; el.style.transition = '0.3s';
    setTimeout(() => el.remove(), 300);
  }, duration);
}

// ═══════════════════════════════════════════
// SIDEBAR MOBILE
// ═══════════════════════════════════════════
function closeSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('mobileOverlay').classList.remove('show');
}

function _initSidebarAndNav() {
  const hamburger = document.getElementById('hamburgerBtn');
  const overlay = document.getElementById('mobileOverlay');

  if (hamburger) {
    hamburger.addEventListener('click', () => {
      document.getElementById('sidebar').classList.toggle('open');
      document.getElementById('mobileOverlay').classList.toggle('show');
    });
  }
  if (overlay) {
    overlay.addEventListener('click', closeSidebar);
  }

  document.querySelectorAll('.nav-item[data-page]').forEach(item => {
    item.addEventListener('click', () => navigate(item.dataset.page));
  });
}

// Tabs vehiculos
document.addEventListener('click', (e) => {
  const tab = e.target.closest('[data-tab]');
  if (!tab) return;
  const parent = tab.closest('.tabs');
  if (!parent) return;
  parent.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  tab.classList.add('active');
  document.querySelectorAll('.tab-content').forEach(tc => tc.classList.remove('active'));
  const target = document.getElementById(tab.dataset.tab);
  if (target) target.classList.add('active');
});

// ═══════════════════════════════════════════
// DASHBOARD
// ═══════════════════════════════════════════
async function renderDashboard() {
  showLoading(true);
  try {
    if (!Cache.trabajadores) Cache.trabajadores = await Trabajadores.getAll();
    if (!Cache.entregas) Cache.entregas = await Entregas.getAll();
    const alertas = await Alertas.getAll();

    const trabajadores = Cache.trabajadores;
    const entregas = Cache.entregas;

    const now = new Date();
    document.getElementById('dashDate').textContent = now.toLocaleDateString('es-CO', {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
    });

    const alertCount = alertas.filter(a => a.days !== null && a.days <= 30).length;
    updateAlertBadge(alertCount);
    EntrevistasRetiro.getAll().then(actualizarBadgeRetiro);

    const activos = trabajadores.filter(t => t.estado === 'activo').length;
    const ciudades = [...new Set(trabajadores.map(t => t.ciudad).filter(Boolean))].length;

    document.getElementById('statsGrid').innerHTML = [
      { icon: '👥', value: trabajadores.length, label: 'Trabajadores', color: 'var(--accent)' },
      { icon: '✅', value: activos, label: 'Activos', color: 'var(--success)' },
      { icon: '📍', value: ciudades, label: 'Ciudades', color: 'var(--info)' },
      { icon: '📦', value: entregas.length, label: 'Entregas', color: 'var(--accent4)' },
      { icon: '🔔', value: alertCount, label: 'Alertas', color: alertCount > 0 ? 'var(--danger)' : 'var(--success)' },
    ].map(s => `
      <div class="stat-card" style="--card-color:${s.color}">
        <div class="stat-icon">${s.icon}</div>
        <div class="stat-value">${s.value}</div>
        <div class="stat-label">${s.label}</div>
      </div>`).join('');

    // Últimos ingresos — 5 trabajadores más recientes
    const ultimos = [...trabajadores]
      .filter(t => t.fecha_ingreso)
      .sort((a, b) => new Date(b.fecha_ingreso) - new Date(a.fecha_ingreso))
      .slice(0, 5);
    const colores = ['#2563eb','#7c3aed','#0ea5e9','#16a34a','#d97706'];
    document.getElementById('dashIngresos').innerHTML = ultimos.length
      ? '<div style="display:flex;flex-direction:column;gap:10px">' + ultimos.map((t, i) => `
          <div style="display:flex;align-items:center;gap:12px;padding:10px 12px;background:#f8fafc;border-radius:8px;border:1px solid #e8edf4">
            <div style="width:38px;height:38px;border-radius:50%;background:${colores[i%colores.length]};display:flex;align-items:center;justify-content:center;font-size:14px;font-weight:800;color:#fff;flex-shrink:0">
              ${(t.nombre||'?')[0].toUpperCase()}
            </div>
            <div style="flex:1;min-width:0">
              <div style="font-weight:700;font-size:13px;color:#0f172a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${t.nombre}</div>
              <div style="font-size:11.5px;color:#64748b;margin-top:1px">${t.cargo||'—'} · ${t.ciudad||'—'}</div>
            </div>
            <div style="font-size:11px;color:#94a3b8;white-space:nowrap">${fmtDate(t.fecha_ingreso)}</div>
          </div>`).join('') + '</div>'
      : '<div class="empty-state"><div class="empty-state-icon">👥</div><div class="empty-state-text">Sin ingresos registrados</div></div>';

    // Periodos de prueba próximos a vencer (≤ 30 días)
    const hoy = new Date(); hoy.setHours(0,0,0,0);
    const conPrueba = trabajadores
      .filter(t => t.estado === 'activo' && t.fecha_ingreso && t.periodo_prueba_dias > 0)
      .map(t => {
        const ingreso = new Date(t.fecha_ingreso);
        const vence   = new Date(ingreso);
        vence.setDate(vence.getDate() + (t.periodo_prueba_dias - 1));
        const diasRestantes = Math.ceil((vence - hoy) / 86400000);
        return { ...t, diasRestantes, vence };
      })
      .filter(t => t.diasRestantes >= 0 && t.diasRestantes <= 30)
      .sort((a, b) => a.diasRestantes - b.diasRestantes);
    document.getElementById('dashPeriodos').innerHTML = conPrueba.length
      ? '<div style="display:flex;flex-direction:column;gap:10px">' + conPrueba.map(t => {
          const urgente = t.diasRestantes <= 7;
          const pronto  = t.diasRestantes <= 15;
          const color   = urgente ? '#dc2626' : pronto ? '#d97706' : '#2563eb';
          const bg      = urgente ? 'rgba(220,38,38,0.05)' : pronto ? 'rgba(217,119,6,0.05)' : '#f8fafc';
          const border  = urgente ? 'rgba(220,38,38,0.2)' : pronto ? 'rgba(217,119,6,0.2)' : '#e8edf4';
          return `<div style="display:flex;align-items:center;gap:12px;padding:10px 12px;background:${bg};border-radius:8px;border:1px solid ${border}">
            <div style="width:38px;height:38px;border-radius:50%;background:${color};display:flex;align-items:center;justify-content:center;font-size:14px;font-weight:800;color:#fff;flex-shrink:0">
              ${(t.nombre||'?')[0].toUpperCase()}
            </div>
            <div style="flex:1;min-width:0">
              <div style="font-weight:700;font-size:13px;color:#0f172a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${t.nombre}</div>
              <div style="font-size:11.5px;color:#64748b;margin-top:1px">${t.cargo||'—'}</div>
            </div>
            <div style="text-align:right;flex-shrink:0">
              <div style="font-size:13px;font-weight:800;color:${color}">${t.diasRestantes}d</div>
              <div style="font-size:10.5px;color:#94a3b8">${fmtDate(t.vence.toISOString().split('T')[0])}</div>
            </div>
          </div>`;
        }).join('') + '</div>'
      : '<div class="empty-state"><div class="empty-state-icon">✅</div><div class="empty-state-text">Sin periodos de prueba próximos</div></div>';
    if (window.innerWidth <= 768)
      document.getElementById('dashCards').style.gridTemplateColumns = '1fr';

  } finally { showLoading(false); }
}

// ═══════════════════════════════════════════
// TRABAJADORES
// ═══════════════════════════════════════════
async function renderTrabajadores() {
  showLoading(true);
  try {
    if (!Cache.trabajadores) Cache.trabajadores = await Trabajadores.getAll();
    const trabajadores = Cache.trabajadores;

    // Populate filter dropdowns once
    const repoblar = (selId, vals) => {
      const sel = document.getElementById(selId);
      if (!sel || sel.options.length > 1) return;
      [...vals].sort().forEach(v => sel.appendChild(new Option(v, v)));
    };
    repoblar('filterCiudad', [...new Set(trabajadores.map(t => t.ciudad).filter(Boolean))]);
    repoblar('filterMarca', [...new Set(trabajadores.map(t => t.marca).filter(Boolean))]);
    repoblar('filterCargo', [...new Set(trabajadores.map(t => t.cargo).filter(Boolean))]);

    // Datalists for modal
    const dl = (id, arr) => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = arr.map(v => `<option value="${v}">`).join('');
    };
    dl('marcasDatalist', [...new Set(trabajadores.map(t => t.marca).filter(Boolean))]);
    dl('cargosDatalist', [...new Set(trabajadores.map(t => t.cargo).filter(Boolean))]);
    dl('jefesDatalist', trabajadores.map(t => t.nombre));

    _renderTrabajadoresFiltered(trabajadores);
  } finally { showLoading(false); }
}

function _renderTrabajadoresFiltered(trabajadores) {
  const q = (document.getElementById('searchTrabajador')?.value || '').toLowerCase();
  const filterMarca = document.getElementById('filterMarca')?.value || '';
  const filterCargo = document.getElementById('filterCargo')?.value || '';
  const filterCiud = document.getElementById('filterCiudad')?.value || '';

  const filtered = trabajadores.filter(t => {
    const txt = [t.nombre, t.cargo, t.marca, t.cedula, t.ciudad, t.unidad_organizacional, t.jefe].join(' ').toLowerCase();
    return (!q || txt.includes(q))
      && (!filterMarca || t.marca === filterMarca)
      && (!filterCargo || t.cargo === filterCargo)
      && (!filterCiud || t.ciudad === filterCiud);
  });

  const tbody = document.getElementById('tablaTrabajadores');
  const empty = document.getElementById('emptyTrabajadores');
  const count = document.getElementById('trabajadoresCount');
  if (count) count.textContent = `${filtered.length} de ${trabajadores.length} trabajadores`;

  if (filtered.length === 0) { tbody.innerHTML = ''; empty.style.display = ''; return; }
  empty.style.display = 'none';

  const estadoMap = { activo: 'badge-success', inactivo: 'badge-neutral', licencia: 'badge-warning' };
  const ciudadIcon = { Pereira: '🟣', Manizales: '🟡', Armenia: '🟢' };

  tbody.innerHTML = filtered.map(t => `
    <tr>
      <td>
        <div style="display:flex;align-items:center;gap:10px">
          <div class="avatar" style="background:${avatarColor(t.nombre)}">${(t.nombre || '?').slice(0, 2).toUpperCase()}</div>
          <div>
            <div style="font-weight:600;display:flex;align-items:center;gap:6px">${t.nombre}${(t.empresa||"").toUpperCase()==="TAT"?'<span style="background:#e6a817;color:#1a1a1a;font-size:10px;font-weight:800;padding:1px 6px;border-radius:4px">TAT</span>':""}</div>
            <div style="font-size:11px;color:var(--text-muted)">CC ${t.cedula || ''}${t.fecha_ingreso ? ' · Ingreso: ' + fmtDate(t.fecha_ingreso) : ''}</div>
          </div>
        </div>
      </td>
      <td><span style="font-size:12px">${t.cargo || '—'}</span></td>
      <td><span class="chip">${t.marca || 'General'}</span></td>
      <td><span class="chip">${ciudadIcon[t.ciudad] || '📍'} ${t.ciudad || '—'}</span></td>
      <td>${t.jefe || '<span style="color:var(--text-muted)">—</span>'}</td>
      <td><span class="badge ${estadoMap[t.estado] || 'badge-neutral'}">${t.estado || 'activo'}</span></td>
      <td><div class="td-actions">
        ${t.estado === 'inactivo' ? `<button class="btn btn-secondary btn-sm btn-icon" title="Enviar entrevista de retiro" onclick="abrirModalEnviarRetiroPorId('${t.id}')">🚪</button>` : ''}
        <button class="btn btn-secondary btn-sm btn-icon" title="Editar"   onclick="editarTrabajador('${t.id}')">✏️</button>
        <button class="btn btn-danger btn-sm btn-icon"   title="Eliminar" onclick="eliminarTrabajador('${t.id}')">🗑️</button>
      </div></td>
    </tr>`).join('');
}

async function guardarTrabajador() {
  const id = document.getElementById('tId').value;
  const nombre = document.getElementById('tNombre').value.trim();
  const cedula = document.getElementById('tCedula').value.trim();
  const prevEstado = id ? ((Cache.trabajadores || []).find(x => x.id === id)?.estado || 'activo') : 'activo';
  const nuevoEstado = document.getElementById('tEstado').value;
  if (!nombre) return toast('El nombre es obligatorio', 'error');

  const row = {
    nombre, cedula,
    cargo: document.getElementById('tCargo').value.trim(),
    marca: document.getElementById('tMarca').value.trim(),
    ciudad: document.getElementById('tCiudad')?.value.trim() || '',
    jefe: document.getElementById('tJefe').value.trim(),
    fecha_ingreso: document.getElementById('tFechaIngreso').value || null,
    telefono: document.getElementById('tTelefono').value.trim(),
    estado: document.getElementById('tEstado').value,
    obs: document.getElementById('tObs').value.trim(),
    tipo_id: 'CC',
    unidad_organizacional: '',
  };

  showLoading(true);
  const result = id
    ? await Trabajadores.update(id, row)
    : await Trabajadores.insert(row);
  showLoading(false);

  if (!result) return;
  Cache.invalidate('trabajadores');
  closeModal('modalTrabajador');
  resetTrabajadorForm();
  await renderTrabajadores();
  toast(id ? 'Trabajador actualizado ✅' : 'Trabajador registrado ✅');

  if (nuevoEstado === 'inactivo' && prevEstado !== 'inactivo') {
    abrirModalEnviarRetiro(result);
  }
}

function editarTrabajador(id) {
  const t = (Cache.trabajadores || []).find(x => x.id === id);
  if (!t) return;
  document.getElementById('tId').value = t.id;
  document.getElementById('tNombre').value = t.nombre;
  document.getElementById('tCedula').value = t.cedula || '';
  document.getElementById('tCargo').value = t.cargo || '';
  document.getElementById('tMarca').value = t.marca || '';
  const tCiudad = document.getElementById('tCiudad');
  if (tCiudad) tCiudad.value = t.ciudad || '';
  document.getElementById('tJefe').value = t.jefe || '';
  document.getElementById('tFechaIngreso').value = t.fecha_ingreso ? t.fecha_ingreso.split('T')[0] : '';
  document.getElementById('tTelefono').value = t.telefono || '';
  document.getElementById('tEstado').value = t.estado || 'activo';
  document.getElementById('tObs').value = t.obs || '';
  document.getElementById('modalTrabajadorTitle').textContent = '✏️ Editar Trabajador';
  openModal('modalTrabajador');
}

async function eliminarTrabajador(id) {
  if (!confirm('¿Eliminar este trabajador? Esta acción no se puede deshacer.')) return;
  showLoading(true);
  const ok = await Trabajadores.delete(id);
  showLoading(false);
  if (!ok) return;
  Cache.invalidate('trabajadores');
  await renderTrabajadores();
  toast('Trabajador eliminado', 'warning');
}

function resetTrabajadorForm() {
  ['tId', 'tNombre', 'tCedula', 'tCargo', 'tMarca', 'tCiudad', 'tJefe', 'tFechaIngreso', 'tTelefono', 'tObs']
    .forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  const est = document.getElementById('tEstado'); if (est) est.value = 'activo';
  document.getElementById('modalTrabajadorTitle').textContent = '👤 Nuevo Trabajador';
}

async function exportarTrabajadores() {
  if (!Cache.trabajadores) Cache.trabajadores = await Trabajadores.getAll();
  const data = Cache.trabajadores;
  if (!data.length) return toast('No hay datos para exportar', 'warning');
  const headers = ['Nombre', 'Cédula', 'Cargo', 'Proveedor', 'Ciudad', 'Jefe', 'Fecha Ingreso', 'Teléfono', 'Estado', 'Unidad Organizacional'];
  const rows = data.map(t => [t.nombre, t.cedula, t.cargo, t.marca, t.ciudad, t.jefe, t.fecha_ingreso, t.telefono, t.estado, t.unidad_organizacional]);
  downloadCSV('trabajadores', headers, rows);
}

// ═══════════════════════════════════════════
// DOTACION — INVENTARIO
// ═══════════════════════════════════════════
const dotacionIcons = { ropa: '👕', calzado: '👟', epp: '⛑️', accesorio: '🎒', otro: '📦' };

async function renderDotacion() {
  showLoading(true);
  try {
    if (!Cache.dotacion) Cache.dotacion = await Dotacion.getAll();
    const items = Cache.dotacion;
    const grid = document.getElementById('gridDotacion');
    const empty = document.getElementById('emptyDotacion');

    if (!items.length) { grid.innerHTML = ''; empty.style.display = ''; return; }
    empty.style.display = 'none';

    grid.innerHTML = items.map(d => {
      const pct = d.stock_min > 0 ? Math.min(100, Math.round((d.stock / d.stock_min) * 50)) : 80;
      const lowStock = d.stock <= (d.stock_min || 5);
      return `
      <div class="dotacion-card" style="${lowStock ? 'border-color:rgba(255,165,2,0.4)' : ''}">
        <div style="display:flex;justify-content:space-between;align-items:flex-start">
          <div class="dotacion-card-icon">${d.emoji || dotacionIcons[d.categoria] || '📦'}</div>
          ${lowStock ? '<span class="badge badge-warning">Stock bajo</span>' : ''}
        </div>
        <div class="dotacion-card-name">${d.nombre}</div>
        <div style="margin:6px 0">
          <span class="dotacion-card-stock">${d.stock}</span>
          <span class="dotacion-card-unit">${d.unidad || 'und'}</span>
        </div>
        <div class="dotacion-progress">
          <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--text-muted)">
            <span>Mín: ${d.stock_min || 0}</span><span>${d.categoria || 'otro'}</span>
          </div>
          <div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>
        </div>
        <div style="display:flex;gap:6px;margin-top:14px">
          <button class="btn btn-secondary btn-sm" onclick="editarDotacion('${d.id}')">✏️ Editar</button>
          <button class="btn btn-success btn-sm"   onclick="ajustarStock('${d.id}',1)">+</button>
          <button class="btn btn-danger btn-sm"    onclick="ajustarStock('${d.id}',-1)">−</button>
          <button class="btn btn-danger btn-sm btn-icon" onclick="eliminarDotacion('${d.id}')">🗑️</button>
        </div>
      </div>`;
    }).join('');
  } finally { showLoading(false); }
}

async function guardarDotacion() {
  const id = document.getElementById('dId').value;
  const nombre = document.getElementById('dNombre').value.trim();
  if (!nombre) return toast('El nombre es obligatorio', 'error');

  const row = {
    nombre,
    categoria: document.getElementById('dCategoria').value,
    stock: parseInt(document.getElementById('dStock').value) || 0,
    stock_min: parseInt(document.getElementById('dStockMin').value) || 0,
    unidad: document.getElementById('dUnidad').value.trim() || 'und',
    emoji: document.getElementById('dEmoji').value.trim(),
    descripcion: document.getElementById('dDesc').value.trim(),
  };

  showLoading(true);
  const result = id ? await Dotacion.update(id, row) : await Dotacion.insert(row);
  showLoading(false);
  if (!result) return;
  Cache.invalidate('dotacion');
  closeModal('modalDotacion');
  resetDotacionForm();
  await renderDotacion();
  toast(id ? 'Ítem actualizado ✅' : 'Ítem agregado al inventario ✅');
}

async function ajustarStock(id, delta) {
  showLoading(true);
  const result = await Dotacion.updateStock(id, delta);
  showLoading(false);
  if (!result) return;
  Cache.invalidate('dotacion');
  await renderDotacion();
}

function editarDotacion(id) {
  const d = (Cache.dotacion || []).find(x => x.id === id);
  if (!d) return;
  document.getElementById('dId').value = d.id;
  document.getElementById('dNombre').value = d.nombre;
  document.getElementById('dCategoria').value = d.categoria || 'ropa';
  document.getElementById('dStock').value = d.stock;
  document.getElementById('dStockMin').value = d.stock_min || '';
  document.getElementById('dUnidad').value = d.unidad || '';
  document.getElementById('dEmoji').value = d.emoji || '';
  document.getElementById('dDesc').value = d.descripcion || '';
  document.getElementById('modalDotacionTitle').textContent = '✏️ Editar Ítem';
  openModal('modalDotacion');
}

async function eliminarDotacion(id) {
  if (!confirm('¿Eliminar este ítem?')) return;
  showLoading(true);
  const ok = await Dotacion.delete(id);
  showLoading(false);
  if (!ok) return;
  Cache.invalidate('dotacion');
  await renderDotacion();
  toast('Ítem eliminado', 'warning');
}

function resetDotacionForm() {
  ['dId', 'dNombre', 'dStock', 'dStockMin', 'dUnidad', 'dEmoji', 'dDesc'].forEach(id => {
    const el = document.getElementById(id); if (el) el.value = '';
  });
  const cat = document.getElementById('dCategoria'); if (cat) cat.value = 'ropa';
  document.getElementById('modalDotacionTitle').textContent = '👕 Nuevo Ítem de Dotación';
}

// ═══════════════════════════════════════════
// ENTREGAS DE DOTACION (Prendas del Stock)
// ═══════════════════════════════════════════
let vistaEntregasModo = 'agrupada'; // 'agrupada' (por entrega consolidada) o 'detallada' (por prenda)

function cambiarVistaEntregas(modo) {
  vistaEntregasModo = modo;
  const btnAgr = document.getElementById('btnVistaAgrupada');
  const btnDet = document.getElementById('btnVistaDetallada');
  const thead = document.getElementById('theadEntregas');

  if (btnAgr && btnDet) {
    if (modo === 'agrupada') {
      btnAgr.className = 'btn btn-sm btn-primary';
      btnDet.className = 'btn btn-sm btn-secondary';
    } else {
      btnAgr.className = 'btn btn-sm btn-secondary';
      btnDet.className = 'btn btn-sm btn-primary';
    }
  }

  if (thead) {
    if (modo === 'agrupada') {
      thead.innerHTML = `
        <tr>
          <th>Fecha</th>
          <th>Trabajador</th>
          <th>Prendas Entregadas</th>
          <th style="text-align:center;">Total</th>
          <th>Entregado por</th>
          <th>Observaciones</th>
          <th style="text-align:center;">Acciones</th>
        </tr>`;
    } else {
      thead.innerHTML = `
        <tr>
          <th>Fecha</th>
          <th>Trabajador</th>
          <th>Artículo</th>
          <th style="text-align:center;">Cantidad</th>
          <th>Talla</th>
          <th>Entregado por</th>
          <th>Observaciones</th>
          <th style="text-align:center;">Acciones</th>
        </tr>`;
    }
  }

  renderEntregas();
}

// ── Agrupador inteligente de entregas ─────────────────────────
function agruparEntregas(lista) {
  const grupos = {};

  // Ordenar cronológicamente descendente
  const ordenados = [...lista].sort((a, b) => new Date(b.created_at || b.fecha) - new Date(a.created_at || a.fecha));

  ordenados.forEach(e => {
    // Agrupar por trabajador, fecha, responsable de entrega y bloque de 10 minutos
    const tTime = e.created_at ? Math.floor(new Date(e.created_at).getTime() / (10 * 60 * 1000)) : 0;
    const normResp = (e.entregado_por || '').trim().toLowerCase();
    const normTrab = (e.trabajador_id || e.trabajador_nombre || '').trim();
    const key = `${normTrab}_${e.fecha}_${normResp}_${tTime}`;

    if (!grupos[key]) {
      const obsLimpia = (e.obs || '').replace(/\[Ítem\s+\d+\/\d+\]/g, '').trim();
      grupos[key] = {
        grupoId: key,
        trabajador_id: e.trabajador_id,
        trabajador_nombre: e.trabajador_nombre,
        fecha: e.fecha,
        entregado_por: e.entregado_por || '—',
        obs: obsLimpia,
        created_at: e.created_at,
        totalCantidad: 0,
        items: []
      };
    }

    grupos[key].totalCantidad += (e.cantidad || 1);

    // Icono según tipo de prenda
    let icono = '📦';
    const artLower = (e.articulo_nombre || '').toLowerCase();
    if (artLower.includes('camisa') || artLower.includes('polo') || artLower.includes('oxford')) icono = '👕';
    else if (artLower.includes('pantalon') || artLower.includes('jean')) icono = '👖';
    else if (artLower.includes('chaqueta')) icono = '🧥';
    else if (artLower.includes('bota') || artLower.includes('calzado')) icono = '🥾';
    else if (artLower.includes('chaleco')) icono = '🦺';
    else if (artLower.includes('casco') || artLower.includes('guante') || artLower.includes('epp')) icono = '⛑️';

    let nombreCorto = (e.articulo_nombre || '').split('(')[0].trim();
    if (!nombreCorto) nombreCorto = e.articulo_nombre;

    grupos[key].items.push({
      id: e.id,
      articulo_id: e.articulo_id,
      articulo_nombre: e.articulo_nombre,
      nombreCorto,
      icono,
      talla: e.talla || '—',
      cantidad: e.cantidad || 1,
      obs: e.obs || '',
      raw: e
    });
  });

  return Object.values(grupos);
}

// ── Render Principal de Entregas ──────────────────────────────
async function renderEntregas() {
  showLoading(true);
  try {
    if (!Cache.entregas) Cache.entregas = await Entregas.getAll();
    if (!Cache.trabajadores) Cache.trabajadores = await Trabajadores.getAll();
    if (!Cache.prendas) Cache.prendas = await DotacionPrendas.getAll();

    poblarSelectTrabajadores('eTrabajador');
    poblarSelectTrabajadores('filterEntregaTrabajador', true);

    const q = (document.getElementById('searchEntrega')?.value || '').toLowerCase();
    const filterT = document.getElementById('filterEntregaTrabajador')?.value || '';

    const filtered = Cache.entregas.filter(e => {
      const txt = [e.trabajador_nombre, e.articulo_nombre, e.talla, e.entregado_por, e.obs].join(' ').toLowerCase();
      return (!q || txt.includes(q)) && (!filterT || e.trabajador_id === filterT);
    });

    const tbody = document.getElementById('tablaEntregas');
    const empty = document.getElementById('emptyEntregas');
    if (!filtered.length) { tbody.innerHTML = ''; empty.style.display = ''; return; }
    empty.style.display = 'none';

    // ── VISTA AGRUPADA (Por entrega consolidada) ──────────────
    if (vistaEntregasModo === 'agrupada') {
      const grupos = agruparEntregas(filtered);
      window._gruposEntregasCache = grupos;

      tbody.innerHTML = grupos.map(g => `
        <tr>
          <td style="white-space:nowrap;font-weight:600;">${fmtDate(g.fecha)}</td>
          <td>
            <div style="display:flex;align-items:center;gap:10px">
              <div class="avatar" style="background:${avatarColor(g.trabajador_nombre)};width:32px;height:32px;font-size:12px;font-weight:700;">
                ${(g.trabajador_nombre || '?').slice(0, 2).toUpperCase()}
              </div>
              <div>
                <div style="font-weight:600;color:var(--text-primary);display:flex;align-items:center;gap:6px">${g.trabajador_nombre}${((Cache.trabajadores||[]).find(t=>t.id===g.trabajador_id)||{}).empresa?.toUpperCase()==="TAT"?'<span style="background:#e6a817;color:#1a1a1a;font-size:10px;font-weight:800;padding:1px 6px;border-radius:4px">TAT</span>':""}</div>
                <div style="font-size:11px;color:var(--text-muted);">${g.items.length} tipo(s) de prenda</div>
              </div>
            </div>
          </td>
          <td>
            <div style="display:flex;flex-wrap:wrap;gap:6px;max-width:380px;">
              ${g.items.map(it => `
                <span style="display:inline-flex;align-items:center;gap:4px;padding:3px 8px;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.1);border-radius:6px;font-size:12px;" title="${it.articulo_nombre}">
                  <span>${it.icono}</span>
                  <span style="color:var(--text-primary);font-weight:500;">${it.nombreCorto}</span>
                  <span style="color:var(--accent3);font-weight:700;">(${it.talla})</span>
                  <span style="background:rgba(58,130,200,0.22);color:var(--accent3);border-radius:4px;padding:0 5px;font-size:11px;font-weight:700;">×${it.cantidad}</span>
                </span>
              `).join('')}
            </div>
          </td>
          <td style="text-align:center;">
            <strong style="font-size:14px;color:var(--accent3);">${g.totalCantidad}</strong>
            <div style="font-size:10px;color:var(--text-muted);text-transform:uppercase;">unds</div>
          </td>
          <td>
            <div style="display:flex;align-items:center;gap:6px;">
              <span style="font-size:14px;">👤</span>
              <span style="font-weight:600;color:var(--text-primary);">${g.entregado_por}</span>
            </div>
          </td>
          <td style="max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;color:var(--text-muted);" title="${g.obs || ''}">
            ${g.obs || '—'}
          </td>
          <td>
            <div class="td-actions" style="display:flex;gap:6px;justify-content:center;">
              <button class="btn btn-primary btn-sm btn-icon" onclick="imprimirActaEntregaGrupo('${g.grupoId}')" title="Imprimir Acta de Entrega (PDF)" style="background:linear-gradient(135deg,#1a5c99,#2a8a6e);border:none;color:#fff;">🖨️</button>
              <button class="btn btn-secondary btn-sm btn-icon" onclick="editarEntregaGrupo('${g.grupoId}')" title="Editar esta entrega">✏️</button>
              <button class="btn btn-danger btn-sm btn-icon" onclick="eliminarEntregaGrupo('${g.grupoId}')" title="Eliminar entrega y restaurar stock">🗑️</button>
            </div>
          </td>
        </tr>`).join('');
    } else {
      // ── VISTA DETALLADA (Línea por línea de prenda) ───────────
      tbody.innerHTML = filtered.map(e => `
        <tr>
          <td style="white-space:nowrap;">${fmtDate(e.fecha)}</td>
          <td>
            <div style="display:flex;align-items:center;gap:8px">
              <div class="avatar" style="background:${avatarColor(e.trabajador_nombre)};width:28px;height:28px;font-size:11px">${(e.trabajador_nombre || '?').slice(0, 2).toUpperCase()}</div>
              <span style="font-weight:600;display:inline-flex;align-items:center;gap:6px">${e.trabajador_nombre}${((Cache.trabajadores||[]).find(t=>t.id===e.trabajador_id)||{}).empresa?.toUpperCase()==="TAT"?'<span style="background:#e6a817;color:#1a1a1a;font-size:10px;font-weight:800;padding:1px 6px;border-radius:4px">TAT</span>':""}</span>
            </div>
          </td>
          <td>${e.articulo_nombre}</td>
          <td style="text-align:center;"><strong>${e.cantidad}</strong></td>
          <td>${e.talla || '—'}</td>
          <td>
            <div style="display:flex;align-items:center;gap:6px;">
              <span>👤</span>
              <span>${e.entregado_por || '—'}</span>
            </div>
          </td>
          <td style="max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${e.obs || ''}">${e.obs || '—'}</td>
          <td>
            <div class="td-actions" style="display:flex;gap:6px;justify-content:center;">
              <button class="btn btn-primary btn-sm btn-icon" onclick="imprimirActaEntregaIndividual('${e.id}')" title="Imprimir Acta de Entrega (PDF)" style="background:linear-gradient(135deg,#1a5c99,#2a8a6e);border:none;color:#fff;">🖨️</button>
              <button class="btn btn-secondary btn-sm btn-icon" onclick="editarEntregaIndividual('${e.id}')" title="Editar esta prenda">✏️</button>
              <button class="btn btn-danger btn-sm btn-icon" onclick="eliminarEntrega('${e.id}')" title="Eliminar entrega y restaurar stock">🗑️</button>
            </div>
          </td>
        </tr>`).join('');
    }
  } finally { showLoading(false); }
}

// ── Inicializar Modal de Entrega (Nueva Entrega) ──────────────
async function iniciarModalEntrega() {
  const f = document.getElementById('eFecha');
  if (f && !f.value) f.value = today();
  poblarSelectTrabajadores('eTrabajador');

  const contenedor = document.getElementById('contenedorPrendasEntrega');
  if (contenedor) contenedor.innerHTML = '';

  if (!Cache.prendas) {
    showLoading(true);
    Cache.prendas = await DotacionPrendas.getAll();
    showLoading(false);
  }

  // Iniciar con al menos una fila de prendas
  agregarFilaPrendaEntrega();
}

// ── Generar Opciones agrupadas de Prendas ─────────────────────
function _generarOptgroupsPrendas(prendaSelTipoRef = '') {
  const lista = Cache.prendas || [];
  const tipos = ['camisa', 'pantalon', 'chaqueta', 'calzado', 'epp', 'chaleco'];
  const meta = DotacionPrendas.TIPO_LABEL;

  let optgroupsHtml = '<option value="">Seleccionar artículo...</option>';
  tipos.forEach(tipo => {
    const items = lista.filter(r => r.tipo === tipo);
    if (!items.length) return;

    const refs = {};
    items.forEach(r => {
      if (!refs[r.referencia]) refs[r.referencia] = { stockTotal: 0, tipo: r.tipo, referencia: r.referencia };
      refs[r.referencia].stockTotal += (r.stock || 0);
    });

    const m = meta[tipo] || { icon: '📦', label: tipo };
    optgroupsHtml += `<optgroup label="${m.icon} ${m.label}">`;
    Object.values(refs).forEach(r => {
      const stockBadge = r.stockTotal > 0 ? `(Stock total: ${r.stockTotal})` : '(Sin stock)';
      const val = `${r.tipo}|${r.referencia}`;
      const isSel = val === prendaSelTipoRef ? 'selected' : '';
      optgroupsHtml += `<option value="${val}" ${isSel}>${r.referencia} ${stockBadge}</option>`;
    });
    optgroupsHtml += `</optgroup>`;
  });
  return optgroupsHtml;
}

// ── Agregar fila dinámica de prenda (Nueva Entrega) ───────────
function agregarFilaPrendaEntrega() {
  const contenedor = document.getElementById('contenedorPrendasEntrega');
  if (!contenedor) return;

  const optgroupsHtml = _generarOptgroupsPrendas();

  const filaDiv = document.createElement('div');
  filaDiv.className = 'entrega-prenda-fila';
  filaDiv.style.cssText = 'background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.09);border-radius:12px;padding:12px 14px;';

  filaDiv.innerHTML = `
    <div style="display:grid;grid-template-columns:minmax(180px, 1.3fr) minmax(160px, 1.2fr) 95px 36px;gap:10px;align-items:end;">
      <div class="form-group">
        <label style="font-size:11px;font-weight:700;">Prenda / Referencia *</label>
        <select class="ep-prenda" onchange="entregaPrendaCambiada(this)">
          ${optgroupsHtml}
        </select>
      </div>
      <div class="form-group">
        <label style="font-size:11px;font-weight:700;">Género y Talla *</label>
        <select class="ep-talla" onchange="entregaTallaCambiada(this)">
          <option value="">Selecciona prenda primero</option>
        </select>
      </div>
      <div class="form-group">
        <label style="font-size:11px;font-weight:700;">Cantidad *</label>
        <input type="number" class="ep-cantidad" min="1" value="1" oninput="entregaCantidadCambiada(this)">
      </div>
      <div style="padding-bottom:1px;">
        <button type="button" class="btn btn-danger btn-sm" onclick="eliminarFilaPrendaEntrega(this)" title="Quitar prenda de esta entrega" style="padding:0;border-radius:8px;font-size:14px;width:100%;height:38px;display:flex;align-items:center;justify-content:center;">✕</button>
      </div>
    </div>
    <div class="ep-stock-info" style="font-size:12px;margin-top:8px;color:var(--text-muted);display:flex;align-items:center;gap:6px;">
      <span>ℹ️ Selecciona prenda y talla para consultar el stock disponible en bodega.</span>
    </div>
  `;

  contenedor.appendChild(filaDiv);
}

// ── Cambio de prenda en una fila ──────────────────────────────
function entregaPrendaCambiada(selPrenda) {
  const fila = selPrenda.closest('.entrega-prenda-fila');
  if (!fila) return;
  const selTalla = fila.querySelector('.ep-talla');
  const val = selPrenda.value; // "tipo|referencia"
  if (!val) {
    selTalla.innerHTML = '<option value="">Selecciona prenda primero</option>';
    entregaTallaCambiada(selTalla);
    return;
  }

  const [tipo, ...refParts] = val.split('|');
  const ref = refParts.join('|');
  const lista = Cache.prendas || [];
  const variantes = lista.filter(p => p.tipo === tipo && p.referencia === ref);

  let opts = '<option value="">Seleccionar género / talla...</option>';
  variantes.forEach(p => {
    const genLabel = prendaGeneroLabel(p.genero);
    const stock = p.stock || 0;
    const stockTxt = stock > 0 ? `(Stock: ${stock})` : `(Agotado - 0)`;
    opts += `<option value="${p.id}" data-stock="${stock}">${genLabel} · Talla ${p.talla} ${stockTxt}</option>`;
  });

  selTalla.innerHTML = opts;
  entregaTallaCambiada(selTalla);
}

// ── Cambio de talla en una fila ───────────────────────────────
function entregaTallaCambiada(selTalla) {
  const fila = selTalla.closest('.entrega-prenda-fila');
  if (!fila) return;
  const inputCant = fila.querySelector('.ep-cantidad');
  const infoEl = fila.querySelector('.ep-stock-info');
  const opt = selTalla.selectedOptions?.[0];
  const prendaId = selTalla.value;

  if (!prendaId || !opt) {
    if (infoEl) infoEl.innerHTML = '<span>ℹ️ Selecciona prenda y talla para consultar el stock disponible en bodega.</span>';
    if (inputCant) inputCant.max = '';
    return;
  }

  const stock = parseInt(opt.getAttribute('data-stock') || 0);
  if (inputCant) inputCant.max = stock > 0 ? stock : 1;

  if (stock <= 0) {
    infoEl.innerHTML = `<span style="color:var(--danger);font-weight:600;display:flex;align-items:center;gap:4px;">⚠️ Sin stock disponible en bodega (0 unidades).</span>`;
  } else {
    infoEl.innerHTML = `<span style="color:var(--success);font-weight:600;display:flex;align-items:center;gap:4px;">✅ Stock disponible en bodega: ${stock} unidad(es).</span>`;
  }

  entregaCantidadCambiada(inputCant);
}

// ── Validación de cantidad en una fila ────────────────────────
function entregaCantidadCambiada(inputCant) {
  const fila = inputCant.closest('.entrega-prenda-fila');
  if (!fila) return;
  const selTalla = fila.querySelector('.ep-talla');
  const infoEl = fila.querySelector('.ep-stock-info');
  const opt = selTalla?.selectedOptions?.[0];
  const stock = parseInt(opt?.getAttribute('data-stock') || 0);
  const cant = parseInt(inputCant.value) || 0;

  if (!selTalla?.value) return;

  if (stock <= 0) {
    infoEl.innerHTML = `<span style="color:var(--danger);font-weight:600;">⚠️ Agotado: No hay stock disponible de esta talla.</span>`;
    return;
  }

  if (cant > stock) {
    infoEl.innerHTML = `<span style="color:var(--danger);font-weight:600;">❌ La cantidad solicitada (${cant}) supera el stock disponible (${stock} unid.).</span>`;
  } else if (cant >= 1) {
    const restante = stock - cant;
    infoEl.innerHTML = `<span style="color:var(--success);font-weight:600;">✅ Cantidad válida. Quedarán ${restante} unidad(es) en inventario tras la entrega.</span>`;
  }
}

// ── Quitar fila de prendas (Nueva Entrega) ────────────────────
function eliminarFilaPrendaEntrega(btn) {
  const contenedor = document.getElementById('contenedorPrendasEntrega');
  if (!contenedor) return;
  const filas = contenedor.querySelectorAll('.entrega-prenda-fila');
  if (filas.length <= 1) {
    return toast('Debes incluir al menos una prenda en la entrega', 'warning');
  }
  const fila = btn.closest('.entrega-prenda-fila');
  if (fila) fila.remove();
}

// ── Guardar Entrega (Nueva) ───────────────────────────────────
async function guardarEntrega() {
  const trabajadorId = document.getElementById('eTrabajador').value;
  const fecha = document.getElementById('eFecha').value;
  const entregadoPor = document.getElementById('eEntregadoPor').value.trim();
  const obsGeneral = document.getElementById('eObs').value.trim();

  if (!trabajadorId) return toast('Selecciona un trabajador', 'error');
  if (!fecha) return toast('La fecha de entrega es obligatoria', 'error');

  const filas = document.querySelectorAll('#contenedorPrendasEntrega .entrega-prenda-fila');
  if (!filas.length) return toast('Agrega al menos una prenda a la entrega', 'error');

  const itemsAEntregar = [];
  for (let i = 0; i < filas.length; i++) {
    const fila = filas[i];
    const selPrenda = fila.querySelector('.ep-prenda');
    const selTalla = fila.querySelector('.ep-talla');
    const inputCant = fila.querySelector('.ep-cantidad');
    const prendaId = selTalla?.value;
    const cantidad = parseInt(inputCant?.value) || 0;

    if (!selPrenda?.value) {
      return toast(`En la prenda #${i + 1}: selecciona un artículo`, 'error');
    }
    if (!prendaId) {
      return toast(`En la prenda #${i + 1}: selecciona el género y talla`, 'error');
    }
    if (cantidad < 1) {
      return toast(`En la prenda #${i + 1}: la cantidad debe ser mayor a 0`, 'error');
    }

    const prenda = (Cache.prendas || []).find(p => p.id === prendaId);
    if (!prenda) {
      return toast(`No se encontró la prenda seleccionada en la fila #${i + 1}`, 'error');
    }

    itemsAEntregar.push({ prenda, cantidad });
  }

  // Validar stock total acumulado si se repite alguna prenda
  const stockAcumulado = {};
  for (const item of itemsAEntregar) {
    stockAcumulado[item.prenda.id] = (stockAcumulado[item.prenda.id] || 0) + item.cantidad;
  }
  for (const [pId, cantTotal] of Object.entries(stockAcumulado)) {
    const prenda = (Cache.prendas || []).find(p => p.id === pId);
    if (prenda && (prenda.stock || 0) < cantTotal) {
      return toast(`Stock insuficiente para ${prenda.referencia} (Talla ${prenda.talla}). Solicitado: ${cantTotal}, disponible: ${prenda.stock || 0}`, 'error');
    }
  }

  const trabajador = (Cache.trabajadores || []).find(t => t.id === trabajadorId);
  const trabajadorNombre = trabajador?.nombre || '';

  showLoading(true);
  let totalExitosos = 0;

  for (let i = 0; i < itemsAEntregar.length; i++) {
    const { prenda, cantidad } = itemsAEntregar[i];
    const genLabel = prendaGeneroPlain(prenda.genero);
    const tipoLabel = DotacionPrendas.TIPO_LABEL[prenda.tipo]?.label || prenda.tipo;
    const articuloNombre = `${prenda.referencia} (${tipoLabel} - ${genLabel})`;

    const row = {
      trabajador_id: trabajadorId,
      trabajador_nombre: trabajadorNombre,
      articulo_id: prenda.id,
      articulo_nombre: articuloNombre,
      cantidad: cantidad,
      fecha: fecha,
      talla: prenda.talla,
      entregado_por: entregadoPor,
      obs: obsGeneral,
    };

    const res = await Entregas.insert(row);
    if (!res) {
      showLoading(false);
      return;
    }
    totalExitosos++;
  }

  showLoading(false);

  Cache.invalidate('entregas');
  Cache.prendas = null;
  closeModal('modalEntrega');
  resetEntregaForm();
  await renderEntregas();
  if (document.getElementById('page-prendas')?.classList.contains('active')) {
    await renderDotacionPrendas();
  }
  toast(`Entrega registrada ✅ (${totalExitosos} prenda(s) entregadas y descontadas del stock)`);

  // 🖨️ Generar e imprimir automáticamente el Acta de Entrega en PDF
  try {
    generarActaEntregaPDF({
      trabajadorId: trabajadorId,
      trabajadorNombre: trabajadorNombre,
      fecha: fecha,
      entregadoPor: entregadoPor,
      obs: obsGeneral,
      items: itemsAEntregar.map(it => {
        const genLabel = prendaGeneroPlain(it.prenda.genero);
        const tipoLabel = DotacionPrendas.TIPO_LABEL[it.prenda.tipo]?.label || it.prenda.tipo;
        return {
          referencia: it.prenda.referencia,
          tipoLabel: tipoLabel,
          generoLabel: genLabel,
          articulo_nombre: `${it.prenda.referencia} (${tipoLabel} - ${genLabel})`,
          talla: it.prenda.talla,
          cantidad: it.cantidad
        };
      })
    });
  } catch (errPdf) {
    console.error('Error al generar Acta de Entrega en PDF:', errPdf);
  }
}

// ═══════════════════════════════════════════════════════════════
// EDICIÓN DE ENTREGAS
// ═══════════════════════════════════════════════════════════════

// ── Abrir Modal de Edición para una Entrega Agrupada ───────────
function editarEntregaGrupo(grupoId) {
  const grupos = window._gruposEntregasCache || agruparEntregas(Cache.entregas || []);
  const grupo = grupos.find(g => g.grupoId === grupoId);
  if (!grupo) return toast('No se encontró la información de la entrega', 'error');

  window._grupoEnEdicion = JSON.parse(JSON.stringify(grupo));

  document.getElementById('eeTrabajadorNombre').value = grupo.trabajador_nombre;
  document.getElementById('eeTrabajadorId').value = grupo.trabajador_id;
  document.getElementById('eeFecha').value = grupo.fecha;
  document.getElementById('eeEntregadoPor').value = grupo.entregado_por === '—' ? '' : grupo.entregado_por;
  document.getElementById('eeObs').value = grupo.obs || '';

  const contenedor = document.getElementById('contenedorPrendasEdicion');
  if (contenedor) contenedor.innerHTML = '';

  grupo.items.forEach(it => {
    agregarFilaPrendaEdicion(it);
  });

  document.getElementById('modalEditarEntrega').classList.add('open');
  document.body.style.overflow = 'hidden';
}

// ── Abrir Edición para una Fila Individual ────────────────────
function editarEntregaIndividual(entregaId) {
  const grupos = window._gruposEntregasCache || agruparEntregas(Cache.entregas || []);
  const grupo = grupos.find(g => g.items.some(it => it.id === entregaId));
  if (grupo) {
    editarEntregaGrupo(grupo.grupoId);
  }
}

// ── Agregar Fila de Prenda en el Modal de Edición ─────────────
function agregarFilaPrendaEdicion(itemData = null) {
  const contenedor = document.getElementById('contenedorPrendasEdicion');
  if (!contenedor) return;

  const lista = Cache.prendas || [];
  let prendaSelTipoRef = '';
  let selTallaId = '';
  let cantidadVal = itemData ? itemData.cantidad : 1;
  let rawId = itemData ? itemData.id : '';

  if (itemData) {
    const prenda = lista.find(p => p.id === itemData.articulo_id)
      || lista.find(p => itemData.articulo_nombre.includes(p.referencia) && p.talla === itemData.talla);
    if (prenda) {
      prendaSelTipoRef = `${prenda.tipo}|${prenda.referencia}`;
      selTallaId = prenda.id;
    }
  }

  const optgroupsHtml = _generarOptgroupsPrendas(prendaSelTipoRef);

  const filaDiv = document.createElement('div');
  filaDiv.className = 'entrega-prenda-fila';
  filaDiv.style.cssText = 'background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.09);border-radius:12px;padding:12px 14px;';
  if (rawId) filaDiv.setAttribute('data-entrega-id', rawId);
  if (selTallaId) filaDiv.setAttribute('data-original-prenda-id', selTallaId);
  filaDiv.setAttribute('data-original-cant', cantidadVal);

  filaDiv.innerHTML = `
    <div style="display:grid;grid-template-columns:minmax(180px, 1.3fr) minmax(160px, 1.2fr) 95px 36px;gap:10px;align-items:end;">
      <div class="form-group">
        <label style="font-size:11px;font-weight:700;">Prenda / Referencia *</label>
        <select class="ep-prenda" onchange="entregaPrendaCambiada(this)">
          ${optgroupsHtml}
        </select>
      </div>
      <div class="form-group">
        <label style="font-size:11px;font-weight:700;">Género y Talla *</label>
        <select class="ep-talla" onchange="entregaTallaCambiada(this)">
          <option value="">Selecciona prenda primero</option>
        </select>
      </div>
      <div class="form-group">
        <label style="font-size:11px;font-weight:700;">Cantidad *</label>
        <input type="number" class="ep-cantidad" min="1" value="${cantidadVal}" oninput="entregaCantidadCambiada(this)">
      </div>
      <div style="padding-bottom:1px;">
        <button type="button" class="btn btn-danger btn-sm" onclick="eliminarFilaPrendaEdicion(this)" title="Quitar prenda de esta entrega" style="padding:0;border-radius:8px;font-size:14px;width:100%;height:38px;display:flex;align-items:center;justify-content:center;">✕</button>
      </div>
    </div>
    <div class="ep-stock-info" style="font-size:12px;margin-top:8px;color:var(--text-muted);display:flex;align-items:center;gap:6px;">
      <span>ℹ️ Selecciona prenda y talla para consultar el stock disponible en bodega.</span>
    </div>
  `;

  contenedor.appendChild(filaDiv);

  // Preseleccionar si viene con datos
  const selP = filaDiv.querySelector('.ep-prenda');
  if (prendaSelTipoRef && selP) {
    entregaPrendaCambiada(selP);
    const selT = filaDiv.querySelector('.ep-talla');
    if (selTallaId && selT) {
      selT.value = selTallaId;
      entregaTallaCambiada(selT);
    }
  }
}

// ── Quitar Fila en Edición ────────────────────────────────────
function eliminarFilaPrendaEdicion(btn) {
  const contenedor = document.getElementById('contenedorPrendasEdicion');
  if (!contenedor) return;
  const filas = contenedor.querySelectorAll('.entrega-prenda-fila');
  if (filas.length <= 1) {
    return toast('Debes mantener al menos una prenda en la entrega', 'warning');
  }
  const fila = btn.closest('.entrega-prenda-fila');
  if (fila) fila.remove();
}

// ── Guardar Cambios de la Edición de Entrega ───────────────────
async function guardarEdicionEntrega() {
  const grupoOriginal = window._grupoEnEdicion;
  if (!grupoOriginal) return toast('Error: no hay información de entrega en edición', 'error');

  const fecha = document.getElementById('eeFecha').value;
  const entregadoPor = document.getElementById('eeEntregadoPor').value.trim();
  const obs = document.getElementById('eeObs').value.trim();

  if (!fecha) return toast('La fecha es obligatoria', 'error');

  const filas = document.querySelectorAll('#contenedorPrendasEdicion .entrega-prenda-fila');
  if (!filas.length) return toast('Debes incluir al menos una prenda', 'error');

  const itemsNuevos = [];
  for (let i = 0; i < filas.length; i++) {
    const fila = filas[i];
    const entregaId = fila.getAttribute('data-entrega-id') || null;
    const origPrendaId = fila.getAttribute('data-original-prenda-id') || null;
    const origCant = parseInt(fila.getAttribute('data-original-cant')) || 0;
    const selTalla = fila.querySelector('.ep-talla');
    const inputCant = fila.querySelector('.ep-cantidad');
    const prendaId = selTalla?.value;
    const cantidad = parseInt(inputCant?.value) || 0;

    if (!prendaId) return toast(`En la prenda #${i + 1}: selecciona artículo y talla`, 'error');
    if (cantidad < 1) return toast(`En la prenda #${i + 1}: la cantidad debe ser mayor a 0`, 'error');

    const prenda = (Cache.prendas || []).find(p => p.id === prendaId);
    if (!prenda) return toast(`No se encontró la prenda seleccionada #${i + 1}`, 'error');

    itemsNuevos.push({
      entregaId,
      origPrendaId,
      origCant,
      prendaId,
      prenda,
      cantidad
    });
  }

  // Validar stock para incrementos
  for (const it of itemsNuevos) {
    const stockBodega = it.prenda.stock || 0;
    if (it.entregaId && it.origPrendaId === it.prendaId) {
      const delta = it.cantidad - it.origCant;
      if (delta > 0 && stockBodega < delta) {
        return toast(`Stock insuficiente para aumentar ${it.prenda.referencia} (${it.prenda.talla}). Disponible: ${stockBodega}, necesitas: ${delta}`, 'error');
      }
    } else if (!it.entregaId || it.origPrendaId !== it.prendaId) {
      if (stockBodega < it.cantidad) {
        return toast(`Stock insuficiente para ${it.prenda.referencia} (${it.prenda.talla}). Disponible: ${stockBodega}, necesitas: ${it.cantidad}`, 'error');
      }
    }
  }

  showLoading(true);

  // 1. Identificar registros originales eliminados
  const idsNuevos = itemsNuevos.map(it => it.entregaId).filter(Boolean);
  const itemsEliminados = grupoOriginal.items.filter(it => !idsNuevos.includes(it.id));

  for (const itElim of itemsEliminados) {
    await Entregas.delete(itElim.id);
  }

  // 2. Procesar actualizaciones e inserciones
  for (const it of itemsNuevos) {
    const genLabel = prendaGeneroPlain(it.prenda.genero);
    const tipoLabel = DotacionPrendas.TIPO_LABEL[it.prenda.tipo]?.label || it.prenda.tipo;
    const articuloNombre = `${it.prenda.referencia} (${tipoLabel} - ${genLabel})`;

    if (it.entregaId) {
      // Registro existente
      if (it.origPrendaId === it.prendaId) {
        const delta = it.cantidad - it.origCant;
        if (delta !== 0) {
          await DotacionPrendas.ajustarStock(it.prendaId, -delta);
        }
      } else {
        if (it.origPrendaId) {
          await DotacionPrendas.ajustarStock(it.origPrendaId, it.origCant);
        }
        await DotacionPrendas.ajustarStock(it.prendaId, -it.cantidad);
      }

      await Entregas.update(it.entregaId, {
        articulo_id: it.prendaId,
        articulo_nombre: articuloNombre,
        talla: it.prenda.talla,
        cantidad: it.cantidad,
        fecha: fecha,
        entregado_por: entregadoPor,
        obs: obs
      });
    } else {
      // Nueva fila agregada durante la edición
      const newRow = {
        trabajador_id: grupoOriginal.trabajador_id,
        trabajador_nombre: grupoOriginal.trabajador_nombre,
        articulo_id: it.prendaId,
        articulo_nombre: articuloNombre,
        cantidad: it.cantidad,
        fecha: fecha,
        talla: it.prenda.talla,
        entregado_por: entregadoPor,
        obs: obs
      };
      await Entregas.insert(newRow);
    }
  }

  showLoading(false);

  Cache.invalidate('entregas');
  Cache.prendas = null;
  closeModal('modalEditarEntrega');
  await renderEntregas();
  if (document.getElementById('page-prendas')?.classList.contains('active')) {
    await renderDotacionPrendas();
  }
  toast('Entrega actualizada con éxito ✅');
}

// ── Eliminar Entrega Completa (Grupo) y Restaurar Stock ───────
async function eliminarEntregaGrupo(grupoId) {
  const grupos = window._gruposEntregasCache || agruparEntregas(Cache.entregas || []);
  const grupo = grupos.find(g => g.grupoId === grupoId);
  if (!grupo) return toast('No se encontró la entrega', 'error');

  const msg = `¿Eliminar la entrega de ${grupo.trabajador_nombre} (${grupo.items.length} prenda(s), ${grupo.totalCantidad} unidad(es) en total)? El stock de todas las prendas será restaurado en el inventario.`;
  if (!confirm(msg)) return;

  showLoading(true);
  for (const it of grupo.items) {
    await Entregas.delete(it.id);
  }
  showLoading(false);

  Cache.invalidate('entregas');
  Cache.prendas = null;
  await renderEntregas();
  if (document.getElementById('page-prendas')?.classList.contains('active')) {
    await renderDotacionPrendas();
  }
  toast('Entrega eliminada y stock restaurado en el inventario ✅', 'warning');
}

// ── Eliminar Entrega Individual ───────────────────────────────
async function eliminarEntrega(id) {
  const entrega = (Cache.entregas || []).find(e => e.id === id);
  const infoExtra = entrega ? ` (${entrega.cantidad} und. de ${entrega.articulo_nombre || 'prenda'})` : '';
  if (!confirm(`¿Eliminar este registro de entrega? El stock${infoExtra} será restaurado en el inventario.`)) return;

  showLoading(true);
  const ok = await Entregas.delete(id);
  showLoading(false);
  if (!ok) return;

  Cache.invalidate('entregas');
  Cache.prendas = null;
  await renderEntregas();
  if (document.getElementById('page-prendas')?.classList.contains('active')) {
    await renderDotacionPrendas();
  }
  toast('Entrega eliminada y stock restaurado ✅', 'warning');
}

function resetEntregaForm() {
  const f = document.getElementById('eFecha'); if (f) f.value = today();
  const selT = document.getElementById('eTrabajador'); if (selT) selT.value = '';
  const ePor = document.getElementById('eEntregadoPor'); if (ePor) ePor.value = '';
  const eObs = document.getElementById('eObs'); if (eObs) eObs.value = '';
  const contenedor = document.getElementById('contenedorPrendasEntrega');
  if (contenedor) contenedor.innerHTML = '';
}

async function exportarEntregas() {
  if (!Cache.entregas) Cache.entregas = await Entregas.getAll();
  const data = Cache.entregas;
  if (!data.length) return toast('No hay datos para exportar', 'warning');
  const headers = ['Fecha', 'Trabajador', 'Artículo', 'Cantidad', 'Talla/Ref', 'Entregado por', 'Observaciones'];
  const rows = data.map(e => [e.fecha, e.trabajador_nombre, e.articulo_nombre, e.cantidad, e.talla, e.entregado_por, e.obs]);
  downloadCSV('entregas_dotacion', headers, rows);
}

// ── Select helpers ─────────────────────────────────────────────
function poblarSelectTrabajadores(selId, keepFirst = false) {
  const sel = document.getElementById(selId);
  if (!sel) return;
  const val = sel.value;
  const list = Cache.trabajadores || [];
  if (!keepFirst) {
    sel.innerHTML = '<option value="">Seleccionar...</option>';
  } else if (sel.options.length > 1) {
    sel.value = val; return;
  } else {
    sel.innerHTML = '<option value="">Todos los trabajadores</option>';
  }
  list.forEach(t => sel.appendChild(new Option(t.nombre, t.id)));
  sel.value = val;
}

function poblarSelectDotacion(selId) {
  const sel = document.getElementById(selId);
  if (!sel) return;
  const val = sel.value;
  const lista = Cache.prendas || [];

  sel.innerHTML = '<option value="">Seleccionar artículo...</option>';

  // Agrupar por tipo para mostrar optgroups
  const tipos = ['camisa', 'pantalon', 'chaqueta', 'calzado', 'epp', 'chaleco'];
  const meta = DotacionPrendas.TIPO_LABEL;

  tipos.forEach(tipo => {
    const items = lista.filter(r => r.tipo === tipo);
    if (!items.length) return;

    const grupo = document.createElement('optgroup');
    grupo.label = `${meta[tipo].icon} ${meta[tipo].label}`;

    // Agrupar por referencia y mostrar stock total
    const refs = {};
    items.forEach(r => {
      if (!refs[r.referencia]) refs[r.referencia] = { stock: 0, id: r.id, tipo: r.tipo, referencia: r.referencia };
      refs[r.referencia].stock += r.stock;
    });

    Object.values(refs).forEach(r => {
      // Usamos "tipo|referencia" como valor para identificar el artículo
      const opt = new Option(`${r.referencia} (stock: ${r.stock})`, `${r.tipo}|${r.referencia}`);
      grupo.appendChild(opt);
    });

    sel.appendChild(grupo);
  });

  sel.value = val;
}

// ═══════════════════════════════════════════
// BPM — CARNET
// ═══════════════════════════════════════════
async function renderBPM() {
  showLoading(true);
  try {
    if (!Cache.bpm) Cache.bpm = await BPM.getAll();
    if (!Cache.trabajadores) Cache.trabajadores = await Trabajadores.getAll();
    poblarSelectTrabajadores('bTrabajador');

    const q = (document.getElementById('searchBPM')?.value || '').toLowerCase();
    const filterEst = document.getElementById('filterBPMEstado')?.value || '';

    const filtered = Cache.bpm.filter(b => {
      const days = daysUntil(b.vencimiento);
      const estado = getDocEstado(days);
      const txt = [b.trabajador_nombre, b.numero, b.entidad, b.capacitacion].join(' ').toLowerCase();
      return (!q || txt.includes(q)) && (!filterEst || estado === filterEst);
    });

    const tbody = document.getElementById('tablaBPM');
    const empty = document.getElementById('emptyBPM');
    if (!filtered.length) { tbody.innerHTML = ''; empty.style.display = ''; return; }
    empty.style.display = 'none';

    tbody.innerHTML = filtered.map(b => {
      const days = daysUntil(b.vencimiento);
      return `<tr>
        <td>
          <div style="display:flex;align-items:center;gap:8px">
            <div class="avatar" style="background:${avatarColor(b.trabajador_nombre)};width:28px;height:28px;font-size:11px">${(b.trabajador_nombre || '?').slice(0, 2).toUpperCase()}</div>
            ${b.trabajador_nombre}
          </div>
        </td>
        <td>${b.numero || '—'}</td>
        <td>${fmtDate(b.emision)}</td>
        <td>${fmtDate(b.vencimiento)}</td>
        <td>${estadoBadge(days)}</td>
        <td>${diasBadge(days)}</td>
        <td><div class="td-actions">
          <button class="btn btn-secondary btn-sm btn-icon" onclick="editarBPM('${b.id}')">✏️</button>
          <button class="btn btn-danger btn-sm btn-icon"   onclick="eliminarBPM('${b.id}')">🗑️</button>
        </div></td>
      </tr>`;
    }).join('');
  } finally { showLoading(false); }
}

async function guardarBPM() {
  const id = document.getElementById('bId').value;
  const trabajadorId = document.getElementById('bTrabajador').value;
  const vencimiento = document.getElementById('bVencimiento').value;
  if (!trabajadorId) return toast('Selecciona un trabajador', 'error');
  if (!vencimiento) return toast('La fecha de vencimiento es obligatoria', 'error');


  // Entidad: si eligio 'Otro', usar el campo libre
  const entidadSel = document.getElementById('bEntidad').value;
  const entidad = entidadSel === 'Otro'
    ? (document.getElementById('bEntidadOtro')?.value.trim() || 'Otro')
    : entidadSel;
  const trabajador = (Cache.trabajadores || []).find(t => t.id === trabajadorId);
  const row = {
    trabajador_id: trabajadorId,
    trabajador_nombre: trabajador?.nombre || '',
    numero: '',
        vencimiento,
    entidad,
    capacitacion: document.getElementById('bCapacitacion').value.trim() || 'Plan de Capacitacion Anual',
    obs: document.getElementById('bObs').value.trim(),
  };

  showLoading(true);
  const result = id ? await BPM.update(id, row) : await BPM.insert(row);
  showLoading(false);
  if (!result) return;
  Cache.invalidate('bpm');
  closeModal('modalBPM');
  resetBPMForm();
  await renderBPM();
  toast(id ? 'Carnet actualizado ✅' : 'Carnet registrado ✅');
}

function editarBPM(id) {
  const b = (Cache.bpm || []).find(x => x.id === id);
  if (!b) return;
  document.getElementById('bId').value = b.id;
  document.getElementById('bTrabajador').value = b.trabajador_id;
  // numero eliminado
  document.getElementById('bVencimiento').value = b.vencimiento ? b.vencimiento.split('T')[0] : '';
  const entidadSelE = document.getElementById('bEntidad');
  const entidadOtroGrpE = document.getElementById('bEntidadOtroGrp');
  const entidadOtroInpE = document.getElementById('bEntidadOtro');
  const opcionesE = ['', 'BPM CONSULTING', 'Otro'];
  if (b.entidad && !opcionesE.includes(b.entidad)) {
    entidadSelE.value = 'Otro';
    if (entidadOtroInpE) entidadOtroInpE.value = b.entidad;
    if (entidadOtroGrpE) entidadOtroGrpE.style.display = '';
  } else {
    entidadSelE.value = b.entidad || '';
    if (entidadOtroGrpE) entidadOtroGrpE.style.display = 'none';
  }
  document.getElementById('bCapacitacion').value = b.capacitacion || 'Plan de Capacitacion Anual';
  document.getElementById('bObs').value = b.obs || '';
  document.getElementById('modalBPMTitle').textContent = '✏️ Editar Carnet BPM';
  openModal('modalBPM');
}

async function eliminarBPM(id) {
  if (!confirm('¿Eliminar este carnet?')) return;
  showLoading(true);
  const ok = await BPM.delete(id);
  showLoading(false);
  if (!ok) return;
  Cache.invalidate('bpm');
  await renderBPM();
  toast('Carnet eliminado', 'warning');
}

function resetBPMForm() {
  ['bId', 'bVencimiento', 'bObs'].forEach(id => {
    const el = document.getElementById(id); if (el) el.value = '';
  });
  const sel = document.getElementById('bTrabajador'); if (sel) sel.value = '';
  const entSel = document.getElementById('bEntidad'); if (entSel) entSel.value = '';
  const entOtro = document.getElementById('bEntidadOtro'); if (entOtro) entOtro.value = '';
  const entOtroGrp = document.getElementById('bEntidadOtroGrp'); if (entOtroGrp) entOtroGrp.style.display = 'none';
  const cap = document.getElementById('bCapacitacion'); if (cap) cap.value = 'Plan de Capacitacion Anual';
}

async function exportarBPM() {
  if (!Cache.bpm) Cache.bpm = await BPM.getAll();
  const data = Cache.bpm;
  if (!data.length) return toast('No hay datos para exportar', 'warning');
  const headers = ['Trabajador', 'N° Carnet', 'Vencimiento', 'Estado', 'Días', 'Entidad', 'Capacitación'];
  const rows = data.map(b => {
    const days = daysUntil(b.vencimiento);
    return [b.trabajador_nombre, b.numero, b.vencimiento, getDocEstado(days), days || '', b.entidad, b.capacitacion];
  });
  downloadCSV('bpm_carnets', headers, rows);
}

// ═══════════════════════════════════════════
// VEHICULOS
// ═══════════════════════════════════════════
async function renderVehiculos() {
  showLoading(true);
  try {
    if (!Cache.vehiculos) Cache.vehiculos = await Vehiculos.getAll();
    if (!Cache.trabajadores) Cache.trabajadores = await Trabajadores.getAll();
    poblarSelectTrabajadores('vConductor');

    const veh = Cache.vehiculos;
    const soat = veh.filter(v => v.tipo === 'soat');
    const tecno = veh.filter(v => v.tipo === 'tecno');
    const propiedad = veh.filter(v => v.tipo === 'propiedad');
    const licencia = veh.filter(v => v.tipo === 'licencia');

    _renderVehTable('tablaSOAT', 'emptySOAT', soat);
    _renderVehTable('tablaTecno', 'emptyTecno', tecno);
    _renderPropTable('tablaPropiedad', 'emptyPropiedad', propiedad);
    _renderLicTable('tablaLicencia', 'emptyLicencia', licencia);
    _renderTodosTable(veh);
  } finally { showLoading(false); }
}

function _renderVehTable(tbodyId, emptyId, data) {
  const tbody = document.getElementById(tbodyId);
  const empty = document.getElementById(emptyId);
  if (!data.length) { tbody.innerHTML = ''; empty.style.display = ''; return; }
  empty.style.display = 'none';
  tbody.innerHTML = data.map(v => {
    const days = daysUntil(v.vencimiento);
    return `<tr>
      <td><strong>${v.placa || '—'}</strong></td>
      <td>${v.conductor_nombre || '—'}</td>
      <td>${fmtDate(v.vencimiento)}</td>
      <td>${estadoBadge(days)}</td>
      <td>${diasBadge(days)}</td>
      <td><div class="td-actions">
        <button class="btn btn-secondary btn-sm btn-icon" onclick="editarVehiculo('${v.id}')">✏️</button>
        <button class="btn btn-danger btn-sm btn-icon"   onclick="eliminarVehiculo('${v.id}')">🗑️</button>
      </div></td>
    </tr>`;
  }).join('');
}

function _renderPropTable(tbodyId, emptyId, data) {
  const tbody = document.getElementById(tbodyId);
  const empty = document.getElementById(emptyId);
  if (!data.length) { tbody.innerHTML = ''; empty.style.display = ''; return; }
  empty.style.display = 'none';
  tbody.innerHTML = data.map(v => `
    <tr>
      <td><strong>${v.placa || '—'}</strong></td>
      <td>${v.conductor_nombre || '—'}</td>
      <td>${[v.marca_carro, v.modelo].filter(Boolean).join(' ') || '—'}</td>
      <td>${v.anio || '—'}</td>
      <td><span class="badge badge-info">Vigente</span></td>
      <td><div class="td-actions">
        <button class="btn btn-secondary btn-sm btn-icon" onclick="editarVehiculo('${v.id}')">✏️</button>
        <button class="btn btn-danger btn-sm btn-icon"   onclick="eliminarVehiculo('${v.id}')">🗑️</button>
      </div></td>
    </tr>`).join('');
}

function _renderLicTable(tbodyId, emptyId, data) {
  const tbody = document.getElementById(tbodyId);
  const empty = document.getElementById(emptyId);
  if (!data.length) { tbody.innerHTML = ''; empty.style.display = ''; return; }
  empty.style.display = 'none';
  tbody.innerHTML = data.map(v => {
    const days = daysUntil(v.vencimiento);
    return `<tr>
      <td>${v.conductor_nombre || '—'}</td>
      <td>${v.num_licencia || '—'}</td>
      <td><span class="badge badge-info">${v.categoria || '—'}</span></td>
      <td>${fmtDate(v.vencimiento)}</td>
      <td>${estadoBadge(days)}</td>
      <td>${diasBadge(days)}</td>
      <td><div class="td-actions">
        <button class="btn btn-secondary btn-sm btn-icon" onclick="editarVehiculo('${v.id}')">✏️</button>
        <button class="btn btn-danger btn-sm btn-icon"   onclick="eliminarVehiculo('${v.id}')">🗑️</button>
      </div></td>
    </tr>`;
  }).join('');
}

function _renderTodosTable(vehiculos) {
  const tipoLabel = { soat: '🛡️ SOAT', tecno: '🔧 TECNO', propiedad: '📄 T.Propiedad', licencia: '🪪 Licencia' };
  document.getElementById('tablaTodos').innerHTML = vehiculos.map(v => {
    const days = daysUntil(v.vencimiento);
    const ident = v.tipo === 'licencia' ? v.conductor_nombre : (v.placa || v.conductor_nombre);
    return `<tr>
      <td>${tipoLabel[v.tipo] || v.tipo}</td>
      <td>${ident || '—'}</td>
      <td>${fmtDate(v.vencimiento)}</td>
      <td>${estadoBadge(days)}</td>
      <td>${diasBadge(days)}</td>
    </tr>`;
  }).join('');
}

async function guardarVehiculo() {
  const id = document.getElementById('vId').value;
  const tipo = document.getElementById('vTipo').value;
  const conductorId = document.getElementById('vConductor').value;
  if (!conductorId) return toast('Selecciona un conductor/propietario', 'error');

  const conductor = (Cache.trabajadores || []).find(t => t.id === conductorId);
  const row = {
    tipo, conductor_id: conductorId,
    conductor_nombre: conductor?.nombre || '',
    placa: (document.getElementById('vPlaca')?.value || '').trim().toUpperCase(),
    vencimiento: document.getElementById('vVencimiento')?.value || null,
    poliza: document.getElementById('vPoliza')?.value.trim() || '',
    aseguradora: document.getElementById('vAseguradora')?.value.trim() || '',
    marca_carro: document.getElementById('vMarcaCarro')?.value.trim() || '',
    modelo: document.getElementById('vModelo')?.value.trim() || '',
    anio: document.getElementById('vAnio')?.value || '',
    num_licencia: document.getElementById('vNumLicencia')?.value.trim() || '',
    categoria: document.getElementById('vCategoria')?.value || '',
    obs: document.getElementById('vObs')?.value.trim() || '',
  };

  showLoading(true);
  const result = id ? await Vehiculos.update(id, row) : await Vehiculos.insert(row);
  showLoading(false);
  if (!result) return;
  Cache.invalidate('vehiculos');
  closeModal('modalVehiculo');
  resetVehiculoForm();
  await renderVehiculos();
  toast(id ? 'Documento actualizado ✅' : 'Documento registrado ✅');
}

function editarVehiculo(id) {
  const v = (Cache.vehiculos || []).find(x => x.id === id);
  if (!v) return;
  document.getElementById('vId').value = v.id;
  document.getElementById('vTipo').value = v.tipo;
  toggleVehiculoFields();
  document.getElementById('vConductor').value = v.conductor_id || '';
  document.getElementById('vPlaca').value = v.placa || '';
  document.getElementById('vVencimiento').value = v.vencimiento ? v.vencimiento.split('T')[0] : '';
  document.getElementById('vPoliza').value = v.poliza || '';
  document.getElementById('vAseguradora').value = v.aseguradora || '';
  document.getElementById('vMarcaCarro').value = v.marca_carro || '';
  document.getElementById('vModelo').value = v.modelo || '';
  document.getElementById('vAnio').value = v.anio || '';
  document.getElementById('vNumLicencia').value = v.num_licencia || '';
  document.getElementById('vCategoria').value = v.categoria || 'B1';
  document.getElementById('vObs').value = v.obs || '';
  document.getElementById('modalVehiculoTitle').textContent = '✏️ Editar Documento';
  openModal('modalVehiculo');
}

async function eliminarVehiculo(id) {
  if (!confirm('¿Eliminar este documento?')) return;
  showLoading(true);
  const ok = await Vehiculos.delete(id);
  showLoading(false);
  if (!ok) return;
  Cache.invalidate('vehiculos');
  await renderVehiculos();
  toast('Documento eliminado', 'warning');
}

function resetVehiculoForm() {
  ['vId', 'vPlaca', 'vVencimiento', 'vPoliza', 'vAseguradora', 'vMarcaCarro', 'vModelo', 'vAnio', 'vNumLicencia', 'vObs']
    .forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  const tipo = document.getElementById('vTipo'); if (tipo) tipo.value = 'soat';
  const sel = document.getElementById('vConductor'); if (sel) sel.value = '';
  document.getElementById('modalVehiculoTitle').textContent = '🚗 Vehículo / Documento';
  toggleVehiculoFields();
}

function toggleVehiculoFields() {
  const tipo = document.getElementById('vTipo')?.value || 'soat';
  document.querySelectorAll('.veh-field').forEach(el => {
    el.style.display = el.classList.contains(tipo) ? '' : 'none';
  });
}

async function exportarVehiculos() {
  if (!Cache.vehiculos) Cache.vehiculos = await Vehiculos.getAll();
  const data = Cache.vehiculos;
  if (!data.length) return toast('No hay datos para exportar', 'warning');
  const headers = ['Tipo', 'Placa', 'Conductor/Propietario', 'Vencimiento', 'Estado', 'Días', 'N° Póliza/Licencia', 'Aseguradora/CDA'];
  const rows = data.map(v => {
    const days = daysUntil(v.vencimiento);
    return [v.tipo, v.placa, v.conductor_nombre, v.vencimiento, getDocEstado(days), days || '', v.poliza || v.num_licencia, v.aseguradora];
  });
  downloadCSV('vehiculos_documentos', headers, rows);
}

// ═══════════════════════════════════════════
// ALERTAS
// ═══════════════════════════════════════════
function alertCard(a) {
  const estado = getDocEstado(a.days);
  const classMap = { vencido: 'danger', critico: 'danger', proximo: 'warning', vigente: 'info', sin_fecha: 'info' };
  const iconMap = { vencido: '🚨', critico: '⚠️', proximo: '⏰', vigente: 'ℹ️', sin_fecha: 'ℹ️' };
  return `<div class="alert-item ${classMap[estado] || 'info'}">
    <div class="alert-icon">${iconMap[estado]}</div>
    <div class="alert-content">
      <div class="alert-title">${a.tipo} — ${a.persona || '—'}</div>
      <div class="alert-desc">${a.desc}</div>
      <div class="alert-date">Vence: ${fmtDateLong(a.vencimiento)} · ${diasBadge(a.days)}</div>
    </div>
  </div>`;
}

async function renderAlertas() {
  showLoading(true);
  try {
    Cache.invalidate('bpm');
    Cache.invalidate('vehiculos');
    const alertas = await Alertas.getAll();
    const filterVal = document.getElementById('filterAlerta')?.value || '';
    const filtered = filterVal
      ? alertas.filter(a => getDocEstado(a.days) === filterVal)
      : alertas;

    const vencidos = alertas.filter(a => a.days !== null && a.days < 0).length;
    const criticos = alertas.filter(a => a.days !== null && a.days >= 0 && a.days <= 7).length;
    const proximos = alertas.filter(a => a.days !== null && a.days > 7 && a.days <= 30).length;
    const vigentes = alertas.filter(a => a.days !== null && a.days > 30).length;

    updateAlertBadge(vencidos + criticos + proximos);

    const statsEl = document.getElementById('alertStats');
    if (statsEl) {
      statsEl.innerHTML = [
        { icon: '🚨', value: vencidos, label: 'Vencidos', color: 'var(--danger)' },
        { icon: '⚠️', value: criticos, label: 'Críticos ≤7d', color: 'var(--warning)' },
        { icon: '⏰', value: proximos, label: 'Próximos ≤30d', color: 'var(--accent4)' },
        { icon: '✅', value: vigentes, label: 'Vigentes', color: 'var(--success)' },
      ].map(s => `
        <div class="stat-card" style="--card-color:${s.color}">
          <div class="stat-icon">${s.icon}</div>
          <div class="stat-value">${s.value}</div>
          <div class="stat-label">${s.label}</div>
        </div>`).join('');
    }

    const lista = document.getElementById('listaAlertas');
    lista.innerHTML = filtered.length
      ? filtered.map(alertCard).join('')
      : '<div class="empty-state"><div class="empty-state-icon">✅</div><div class="empty-state-text">No hay alertas en esta categoría</div></div>';

  } finally { showLoading(false); }
}

function updateAlertBadge(count) {
  const badge = document.getElementById('alertBadge');
  const badgeMobile = document.getElementById('alertBadgeMobile');
  if (badge) { badge.textContent = count; badge.style.display = count > 0 ? '' : 'none'; }
  if (badgeMobile) { badgeMobile.textContent = count; badgeMobile.style.display = count > 0 ? '' : 'none'; }
}

async function solicitarNotificaciones() {
  if (!('Notification' in window)) return toast('Tu navegador no soporta notificaciones', 'warning');
  const perm = await Notification.requestPermission();
  if (perm === 'granted') {
    toast('Notificaciones activadas 🔔', 'success');
    const alertas = await Alertas.getAll();
    const pendientes = alertas.filter(a => a.days !== null && a.days >= 0 && a.days <= 30);
    if (pendientes.length > 0) {
      new Notification('GH Pro — Alertas pendientes', {
        body: `Tienes ${pendientes.length} documento(s) próximo(s) a vencer`,
        icon: 'icons/icon-192.png',
      });
    }
  } else {
    toast('Permisos de notificación denegados', 'warning');
  }
}

// ═══════════════════════════════════════════
// EXPORTACIÓN EXCEL (.XLSX) Y CSV
// ═══════════════════════════════════════════
function downloadExcel(name, headers, rows, sheetName = 'Datos') {
  if (typeof XLSX !== 'undefined') {
    const wb = XLSX.utils.book_new();
    const wsData = [headers, ...rows];
    const ws = XLSX.utils.aoa_to_sheet(wsData);

    // Ajustar automáticamente el ancho de cada columna según el contenido
    const colWidths = headers.map((h, colIdx) => {
      const maxLen = Math.max(
        String(h).length,
        ...rows.map(r => String((r[colIdx] != null ? r[colIdx] : '')).length)
      );
      return { wch: Math.min(50, Math.max(12, maxLen + 3)) };
    });
    ws['!cols'] = colWidths;

    XLSX.utils.book_append_sheet(wb, ws, sheetName);

    const baseName = name.replace(/\.xlsx$/i, '');
    const fileName = baseName.includes(today()) ? `${baseName}.xlsx` : `${baseName}_${today()}.xlsx`;
    const wbOut = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });

    // Usar File y application/octet-stream para evitar que Edge/Chrome intercepten
    // el archivo con el visor de Office y le asignen un UUID sin extensión
    const file = new File([wbOut], fileName, { type: 'application/octet-stream' });
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.setAttribute('download', fileName);
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    // Esperar 60 segundos antes de revocar para no interrumpir la descarga en segundo plano
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    toast(`Archivo Excel descargado: ${fileName} 📊`);
  } else {
    // Fallback a CSV si la librería XLSX no está cargada
    downloadCSV(name, headers, rows);
  }
}

function downloadCSV(name, headers, rows) {
  // Si SheetJS (XLSX) está disponible, exportar automáticamente en formato .xlsx nativo
  if (typeof XLSX !== 'undefined') {
    return downloadExcel(name, headers, rows, name);
  }
  const escape = (v) => `"${String(v != null ? v : '').replace(/"/g, '""')}"`;
  const csv = [headers, ...rows].map(r => r.map(escape).join(',')).join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `${name}_${today()}.csv`;
  document.body.appendChild(a); a.click();
  document.body.removeChild(a); URL.revokeObjectURL(url);
  toast('Archivo descargado 📥');
}

// ═══════════════════════════════════════════
// PWA — Service Worker & Install prompt
// ═══════════════════════════════════════════
let deferredPrompt = null;

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  const btn = document.getElementById('installBtn');
  if (btn) btn.classList.add('show');
});

document.getElementById('installBtn')?.addEventListener('click', async () => {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  const { outcome } = await deferredPrompt.userChoice;
  deferredPrompt = null;
  document.getElementById('installBtn').classList.remove('show');
  if (outcome === 'accepted') toast('¡App instalada! 🎉', 'success');
});

window.addEventListener('appinstalled', () => {
  toast('GH Pro instalada exitosamente 🚀', 'success');
  deferredPrompt = null;
});

// Registrar SW solo bajo HTTPS real (no en localhost ni file://)
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const isLocalhost = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
    const isHttps = location.protocol === 'https:';
    if (!isLocalhost && isHttps) {
      navigator.serviceWorker.register('./sw.js')
        .then(reg => console.log('[SW] Registrado:', reg.scope))
        .catch(err => console.warn('[SW] Error:', err));
    } else {
      // En desarrollo: desregistrar cualquier SW previo para evitar interferencias
      navigator.serviceWorker.getRegistrations().then(regs => {
        regs.forEach(r => { r.unregister(); console.log('[SW] Desregistrado para desarrollo'); });
      });
    }
  });
}

// ═══════════════════════════════════════════
// INIT
// ═══════════════════════════════════════════
document.addEventListener('DOMContentLoaded', async () => {
  // Inicializar sidebar mobile y nav items
  _initSidebarAndNav();

  // Seed si las tablas están vacías (primera vez)
  await checkAndSeed();

  // Cargar dashboard inicial
  await renderDashboard();

  // Calcular badge de incapacidades al arrancar
  (async () => {
    try {
      const incap = await Incapacidades.getAll();
      Cache.incapacidades = incap;
      const pendientes = incap.filter(i => !i.tiene_fisico || !i.historia_clinica).length;
      const badge = document.getElementById('incapBadge');
      if (badge) { badge.textContent = pendientes; badge.style.display = pendientes > 0 ? '' : 'none'; }
    } catch (_) { /* silencioso */ }
  })();

  // Calcular badge de vacaciones pendientes al arrancar
  (async () => {
    try {
      const vac = await Vacaciones.getAll();
      Cache.vacaciones = vac;
      const pend = vac.filter(v => v.status === 'en_proceso').length;
      updateVacBadge(pend);
    } catch (_) { /* silencioso */ }
  })();

  // Refresh badge de alertas cada 5 minutos
  setInterval(async () => {
    Cache.invalidate('bpm');
    Cache.invalidate('vehiculos');
    Cache.invalidate('incapacidades');
    const alertas = await Alertas.getAll();
    const count = alertas.filter(a => a.days !== null && a.days <= 30).length;
    updateAlertBadge(count);
    // Refrescar badge de incapacidades también
    const incap = Cache.incapacidades || await Incapacidades.getAll();
    Cache.incapacidades = incap;
    const pend = incap.filter(i => !i.tiene_fisico || !i.historia_clinica).length;
    const badge = document.getElementById('incapBadge');
    if (badge) { badge.textContent = pend; badge.style.display = pend > 0 ? '' : 'none'; }
  }, 5 * 60 * 1000);

  // Badge inicial de prendas con stock bajo
  (async () => {
    try {
      const prendas = await DotacionPrendas.getAll();
      Cache.prendas = prendas;
      const bajo = DotacionPrendas.stockBajo(prendas).length;
      const badge = document.getElementById('prendasBadge');
      if (badge) { badge.textContent = bajo; badge.style.display = bajo > 0 ? '' : 'none'; }
    } catch (_) { /* silencioso */ }
  })();

});

// ═══════════════════════════════════════════
// INCAPACIDADES — helpers de presentación
// ═══════════════════════════════════════════

// Cache propio para incapacidades
Cache.incapacidades = null;

const INCAP_STATUS = {
  ingresada: { label: 'Ingresada', cls: 'badge-neutral', icon: '📥' },
  cobrada: { label: 'Cobrada', cls: 'badge-info', icon: '📤' },
  transcrita: { label: 'Transcrita', cls: 'badge-warning', icon: '📝' },
  pagada: { label: 'Pagada', cls: 'badge-success', icon: '✅' },
  en_tramite: { label: 'En trámite', cls: 'badge-warning', icon: '⏳' },
  radicada: { label: 'Radicada', cls: 'badge-info', icon: '📂' },
};

const INCAP_TIPO = {
  EG: { label: 'Enfermedad General', short: 'EG', color: '#6c63ff' },
  EP: { label: 'Enfermedad Profesional', short: 'EP', color: '#f7971e' },
  AT: { label: 'Accidente de Trabajo', short: 'AT', color: '#ff6584' },
  LM: { label: 'Licencia Maternidad', short: 'LM', color: '#43e97b' },
};

function statusBadgeIncap(status) {
  const s = INCAP_STATUS[status] || { label: status, cls: 'badge-neutral', icon: '•' };
  return `<span class="badge ${s.cls}">${s.icon} ${s.label}</span>`;
}

function tipoBadgeIncap(tipo) {
  const t = INCAP_TIPO[tipo] || { short: tipo, color: 'var(--text-muted)' };
  return `<span class="badge" style="background:${t.color}22;color:${t.color};border:1px solid ${t.color}44">${t.short}</span>`;
}

function fmtPeso(n) {
  if (!n && n !== 0) return '—';
  return new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(n);
}

function iconCheck(val, siText = 'Sí', noText = 'No') {
  return val
    ? `<span style="color:var(--success);font-weight:600">✔ ${siText}</span>`
    : `<span style="color:var(--danger);font-weight:600">✘ ${noText}</span>`;
}

// ═══════════════════════════════════════════
// INCAPACIDADES — render principal
// ═══════════════════════════════════════════
async function renderIncapacidades() {
  showLoading(true);
  try {
    if (!Cache.incapacidades) Cache.incapacidades = await Incapacidades.getAll();
    if (!Cache.trabajadores) Cache.trabajadores = await Trabajadores.getAll();
    poblarSelectTrabajadores('iTrabajador');

    const lista = Cache.incapacidades;

    // ── Stats ───────────────────────────────
    const totalDias = lista.reduce((s, i) => s + (i.dias || 0), 0);
    const sinFisico = lista.filter(i => !i.tiene_fisico).length;
    const sinHC = lista.filter(i => !i.historia_clinica).length;
    const enTramite = lista.filter(i => i.status === 'en_tramite' || i.status === 'radicada').length;

    const statsEl = document.getElementById('incapStats');
    if (statsEl) {
      statsEl.innerHTML = [
        { icon: '🏥', value: lista.length, label: 'Total', color: 'var(--accent)' },
        { icon: '📅', value: totalDias, label: 'Días acum.', color: 'var(--info)' },
        { icon: '⏳', value: enTramite, label: 'En gestión', color: 'var(--warning)' },
        { icon: '📂', value: sinFisico, label: 'Sin físico', color: sinFisico > 0 ? 'var(--danger)' : 'var(--success)' },
        { icon: '🗂️', value: sinHC, label: 'Sin HC', color: sinHC > 0 ? 'var(--danger)' : 'var(--success)' },
      ].map(s => `
        <div class="stat-card" style="--card-color:${s.color}">
          <div class="stat-icon">${s.icon}</div>
          <div class="stat-value">${s.value}</div>
          <div class="stat-label">${s.label}</div>
        </div>`).join('');
    }

    // Badge en sidebar
    const pendientes = sinFisico + sinHC;
    const incapBadge = document.getElementById('incapBadge');
    if (incapBadge) { incapBadge.textContent = pendientes; incapBadge.style.display = pendientes > 0 ? '' : 'none'; }

    // ── Aplicar filtros ─────────────────────
    const q = (document.getElementById('searchIncap')?.value || '').toLowerCase();
    const fStatus = document.getElementById('filterIncapStatus')?.value || '';
    const fTipo = document.getElementById('filterIncapTipo')?.value || '';
    const fFisico = document.getElementById('filterIncapFisico')?.value || '';
    const fHC = document.getElementById('filterIncapHC')?.value || '';

    const filtered = lista.filter(i => {
      const txt = [i.trabajador_nombre, i.diagnostico, i.codigo_dx, i.radicado, i.entidad, i.observaciones].join(' ').toLowerCase();
      return (!q || txt.includes(q))
        && (!fStatus || i.status === fStatus)
        && (!fTipo || i.tipo === fTipo)
        && (!fFisico || (fFisico === 'si' ? i.tiene_fisico : !i.tiene_fisico))
        && (!fHC || (fHC === 'si' ? i.historia_clinica : !i.historia_clinica));
    });

    // ── Tab listado ─────────────────────────
    _renderTablaIncap(filtered);

    // ── Tab pendientes ──────────────────────
    _renderPendientes(lista);

    // ── Tab por trabajador ──────────────────
    _renderResumenTrabajador(lista);

  } finally { showLoading(false); }
}

function _renderTablaIncap(filtered) {
  const tbody = document.getElementById('tablaIncapacidades');
  const empty = document.getElementById('emptyIncapacidades');
  if (!filtered.length) { tbody.innerHTML = ''; empty.style.display = ''; return; }
  empty.style.display = 'none';

  tbody.innerHTML = filtered.map(i => `
    <tr>
      <td>
        <div style="display:flex;align-items:center;gap:8px">
          <div class="avatar" style="background:${avatarColor(i.trabajador_nombre)};width:30px;height:30px;font-size:11px;flex-shrink:0">
            ${(i.trabajador_nombre || '?').slice(0, 2).toUpperCase()}
          </div>
          <span style="font-weight:600;font-size:13px">${i.trabajador_nombre}</span>
        </div>
      </td>
      <td>${fmtDate(i.fecha_inicio)}</td>
      <td>${fmtDate(i.fecha_fin)}</td>
      <td>
        ${i.dias != null
      ? `<span style="font-weight:700;color:var(--accent)">${i.dias}d</span>`
      : '<span style="color:var(--text-muted)">—</span>'}
      </td>
      <td>${tipoBadgeIncap(i.tipo)}</td>
      <td>
        <div style="max-width:160px">
          ${i.codigo_dx ? `<span style="font-size:11px;color:var(--accent);font-weight:600">${i.codigo_dx}</span> ` : ''}
          <span style="font-size:12px;color:var(--text-secondary)">${i.diagnostico || '—'}</span>
        </div>
      </td>
      <td>
        <div style="display:flex;flex-direction:column;gap:4px;align-items:flex-start">
          ${statusBadgeIncap(i.status)}
          <select class="filter-select" style="font-size:11px;padding:3px 6px;margin-top:2px"
            onchange="cambiarStatusIncap('${i.id}', this.value)">
            ${Object.entries(INCAP_STATUS).map(([k, v]) =>
        `<option value="${k}" ${i.status === k ? 'selected' : ''}>${v.icon} ${v.label}</option>`
      ).join('')}
          </select>
        </div>
      </td>
      <td style="text-align:center">${iconCheck(i.tiene_fisico, 'Sí', 'No')}</td>
      <td style="text-align:center">${iconCheck(i.historia_clinica, 'Sí', 'No')}</td>
      <td style="font-size:12px;color:var(--text-muted)">${i.radicado || '—'}</td>
      <td>
        <div class="td-actions">
          <button class="btn btn-secondary btn-sm btn-icon" title="Editar"   onclick="editarIncapacidad('${i.id}')">✏️</button>
          <button class="btn btn-danger btn-sm btn-icon"   title="Eliminar" onclick="eliminarIncapacidad('${i.id}')">🗑️</button>
        </div>
      </td>
    </tr>`).join('');
}

function _renderPendientes(lista) {
  const sinFisico = lista.filter(i => !i.tiene_fisico);
  const sinHC = lista.filter(i => !i.historia_clinica);

  const renderMini = (arr) => arr.length === 0
    ? '<div class="empty-state" style="padding:30px"><div class="empty-state-icon">✅</div><div class="empty-state-text">Todo en orden</div></div>'
    : arr.map(i => `
        <div class="alert-item info" style="margin-bottom:8px">
          <div class="alert-icon">🏥</div>
          <div class="alert-content" style="flex:1">
            <div class="alert-title" style="font-size:13px">${i.trabajador_nombre}</div>
            <div class="alert-desc">${fmtDate(i.fecha_inicio)}${i.fecha_fin ? ' → ' + fmtDate(i.fecha_fin) : ''} · ${tipoBadgeIncap(i.tipo)}</div>
          </div>
          <button class="btn btn-secondary btn-sm" onclick="editarIncapacidad('${i.id}')">✏️</button>
        </div>`).join('');

  const sf = document.getElementById('listaSinFisico');
  const sh = document.getElementById('listaSinHC');
  if (sf) sf.innerHTML = renderMini(sinFisico);
  if (sh) sh.innerHTML = renderMini(sinHC);

  // Responsive
  const grid = document.getElementById('pendientesGrid');
  if (grid && window.innerWidth <= 768) grid.style.gridTemplateColumns = '1fr';
}

function _renderResumenTrabajador(lista) {
  const resumen = Incapacidades.resumenPorTrabajador(lista);
  const tbody = document.getElementById('tablaIncapPorTrabajador');
  if (!tbody) return;
  if (!resumen.length) { tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:var(--text-muted);padding:30px">Sin datos</td></tr>'; return; }

  tbody.innerHTML = resumen.map(r => `
    <tr>
      <td>
        <div style="display:flex;align-items:center;gap:8px">
          <div class="avatar" style="background:${avatarColor(r.trabajador_nombre)};width:30px;height:30px;font-size:11px">
            ${(r.trabajador_nombre || '?').slice(0, 2).toUpperCase()}
          </div>
          <span style="font-weight:600">${r.trabajador_nombre}</span>
        </div>
      </td>
      <td><strong>${r.total}</strong></td>
      <td><span style="color:var(--accent);font-weight:700">${r.total_dias}d</span></td>
      <td>${r.pagadas > 0 ? `<span class="badge badge-success">${r.pagadas}</span>` : '<span style="color:var(--text-muted)">0</span>'}</td>
      <td>${r.en_tramite > 0 ? `<span class="badge badge-warning">${r.en_tramite}</span>` : '<span style="color:var(--text-muted)">0</span>'}</td>
      <td>${r.sin_fisico > 0 ? `<span class="badge badge-danger">${r.sin_fisico}</span>` : '<span style="color:var(--success)">✔</span>'}</td>
      <td>${r.sin_historia > 0 ? `<span class="badge badge-danger">${r.sin_historia}</span>` : '<span style="color:var(--success)">✔</span>'}</td>
      <td style="font-size:12px;color:var(--text-muted)">${fmtDate(r.ultima_fecha)}</td>
    </tr>`).join('');
}

// ═══════════════════════════════════════════
// INCAPACIDADES — CRUD
// ═══════════════════════════════════════════
async function guardarIncapacidad() {
  const id = document.getElementById('iId').value;
  const trabajadorId = document.getElementById('iTrabajador').value;
  const fechaInicio = document.getElementById('iFechaInicio').value;
  if (!trabajadorId) return toast('Selecciona un trabajador', 'error');
  if (!fechaInicio) return toast('La fecha de inicio es obligatoria', 'error');

  const trabajador = (Cache.trabajadores || []).find(t => t.id === trabajadorId);
  const fechaFin = document.getElementById('iFechaFin').value || null;
  const valor = parseFloat(document.getElementById('iValor').value) || null;

  const row = {
    trabajador_id: trabajadorId,
    trabajador_nombre: trabajador?.nombre || '',
    fecha_inicio: fechaInicio,
    fecha_fin: fechaFin,
    tipo: document.getElementById('iTipo').value,
    entidad: document.getElementById('iEntidad').value.trim(),
    codigo_dx: document.getElementById('iCodigoDx').value.trim().toUpperCase(),
    diagnostico: document.getElementById('iDiagnostico').value.trim(),
    status: document.getElementById('iStatus').value,
    radicado: document.getElementById('iRadicado').value.trim(),
    valor,
    tiene_fisico: document.getElementById('iFisico').checked,
    historia_clinica: document.getElementById('iHistoria').checked,
    observaciones: document.getElementById('iObs').value.trim(),
  };

  showLoading(true);
  const result = id ? await Incapacidades.update(id, row) : await Incapacidades.insert(row);
  showLoading(false);
  if (!result) return;

  Cache.incapacidades = null;
  closeModal('modalIncapacidad');
  resetIncapacidadForm();
  await renderIncapacidades();
  toast(id ? 'Incapacidad actualizada ✅' : 'Incapacidad registrada ✅');
}

function editarIncapacidad(id) {
  const i = (Cache.incapacidades || []).find(x => x.id === id);
  if (!i) return;
  document.getElementById('iId').value = i.id;
  document.getElementById('iTrabajador').value = i.trabajador_id;
  document.getElementById('iFechaInicio').value = i.fecha_inicio ? i.fecha_inicio.split('T')[0] : '';
  document.getElementById('iFechaFin').value = i.fecha_fin ? i.fecha_fin.split('T')[0] : '';
  document.getElementById('iTipo').value = i.tipo || 'EG';
  document.getElementById('iEntidad').value = i.entidad || '';
  document.getElementById('iCodigoDx').value = i.codigo_dx || '';
  document.getElementById('iDiagnostico').value = i.diagnostico || '';
  document.getElementById('iStatus').value = i.status || 'ingresada';
  document.getElementById('iRadicado').value = i.radicado || '';
  document.getElementById('iValor').value = i.valor || '';
  document.getElementById('iFisico').checked = !!i.tiene_fisico;
  document.getElementById('iHistoria').checked = !!i.historia_clinica;
  document.getElementById('iObs').value = i.observaciones || '';
  _updateFisicoLabel(); _updateHistoriaLabel();
  document.getElementById('modalIncapTitle').textContent = '✏️ Editar Incapacidad';
  openModal('modalIncapacidad');
}

async function eliminarIncapacidad(id) {
  if (!confirm('¿Eliminar esta incapacidad? La acción no se puede deshacer.')) return;
  showLoading(true);
  const ok = await Incapacidades.delete(id);
  showLoading(false);
  if (!ok) return;
  Cache.incapacidades = null;
  await renderIncapacidades();
  toast('Incapacidad eliminada', 'warning');
}

async function cambiarStatusIncap(id, status) {
  showLoading(true);
  const result = await Incapacidades.updateStatus(id, status);
  showLoading(false);
  if (!result) return;
  // Actualizar cache en lugar de recargar todo
  if (Cache.incapacidades) {
    const idx = Cache.incapacidades.findIndex(x => x.id === id);
    if (idx > -1) Cache.incapacidades[idx].status = status;
  }
  toast(`Estado → ${INCAP_STATUS[status]?.label || status} ✅`);
  // Re-render solo los stats y tabla sin refetch
  _renderTablaIncap(Cache.incapacidades || []);
  _renderPendientes(Cache.incapacidades || []);
  _renderResumenTrabajador(Cache.incapacidades || []);
}

function resetIncapacidadForm() {
  ['iId', 'iFechaInicio', 'iFechaFin', 'iEntidad', 'iCodigoDx', 'iDiagnostico', 'iRadicado', 'iValor', 'iObs']
    .forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  const selT = document.getElementById('iTrabajador'); if (selT) selT.value = '';
  const tipo = document.getElementById('iTipo'); if (tipo) tipo.value = 'EG';
  const stat = document.getElementById('iStatus'); if (stat) stat.value = 'ingresada';
  const fis = document.getElementById('iFisico'); if (fis) fis.checked = false;
  const hc = document.getElementById('iHistoria'); if (hc) hc.checked = false;
  _updateFisicoLabel(); _updateHistoriaLabel();
  document.getElementById('modalIncapTitle').textContent = '🏥 Nueva Incapacidad';
}

// Labels dinámicos para checkboxes
function _updateFisicoLabel() {
  const el = document.getElementById('iFisicoLabel');
  if (el) el.textContent = document.getElementById('iFisico')?.checked ? 'Recibido ✔' : 'No recibido';
}
function _updateHistoriaLabel() {
  const el = document.getElementById('iHistoriaLabel');
  if (el) el.textContent = document.getElementById('iHistoria')?.checked ? 'Recibida ✔' : 'No recibida';
}

// Listeners checkboxes del modal
document.getElementById('iFisico')?.addEventListener('change', _updateFisicoLabel);
document.getElementById('iHistoria')?.addEventListener('change', _updateHistoriaLabel);

// Registrar incapacidades en el mapa de navegación
// (sobreescribe el navigate existente para incluir el nuevo módulo)
const _navigateOrig = navigate;
window.navigate = function (pageId) {
  if (pageId === 'incapacidades') {
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    const page = document.getElementById('page-incapacidades');
    if (page) page.classList.add('active');
    document.querySelectorAll('[data-page="incapacidades"]').forEach(n => n.classList.add('active'));
    renderIncapacidades();
    if (window.innerWidth <= 768) closeSidebar();
    return;
  }
  if (pageId === 'vacaciones') {
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    const page = document.getElementById('page-vacaciones');
    if (page) page.classList.add('active');
    document.querySelectorAll('[data-page="vacaciones"]').forEach(n => n.classList.add('active'));
    renderVacaciones();
    if (window.innerWidth <= 768) closeSidebar();
    return;
  }
  if (pageId === 'solicitudes') {
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    const page = document.getElementById('page-solicitudes');
    if (page) page.classList.add('active');
    document.querySelectorAll('[data-page="solicitudes"]').forEach(n => n.classList.add('active'));
    renderSolicitudes();
    if (window.innerWidth <= 768) closeSidebar();
    return;
  }
  _navigateOrig(pageId);
};

// ═══════════════════════════════════════════
// INCAPACIDADES — exportar CSV
// ═══════════════════════════════════════════
async function exportarIncapacidades() {
  if (!Cache.incapacidades) Cache.incapacidades = await Incapacidades.getAll();
  const data = Cache.incapacidades;
  if (!data.length) return toast('No hay datos para exportar', 'warning');
  const headers = [
    'Trabajador', 'Fecha Inicio', 'Fecha Fin', 'Días', 'Tipo', 'Diagnóstico',
    'Código CIE-10', 'Entidad', 'Estado', 'Radicado', 'Valor', 'Físico', 'Historia Clínica', 'Observaciones'
  ];
  const rows = data.map(i => [
    i.trabajador_nombre, i.fecha_inicio, i.fecha_fin, (i.dias != null ? i.dias : ''),
    INCAP_TIPO[i.tipo]?.label || i.tipo, i.diagnostico, i.codigo_dx,
    i.entidad, INCAP_STATUS[i.status]?.label || i.status, i.radicado,
    (i.valor != null ? i.valor : ''), i.tiene_fisico ? 'Sí' : 'No', i.historia_clinica ? 'Sí' : 'No', i.observaciones
  ]);
  downloadCSV('incapacidades', headers, rows);
}

// ═══════════════════════════════════════════
// VACACIONES — constantes de presentación
// ═══════════════════════════════════════════
Cache.vacaciones = null;

const VAC_STATUS = {
  en_proceso: { label: 'En proceso', cls: 'badge-neutral', icon: '⏳' },
  aprobada: { label: 'Aprobada', cls: 'badge-success', icon: '✅' },
  no_aprobada: { label: 'No aprobada', cls: 'badge-danger', icon: '❌' },
};

const VAC_TIPO = {
  vacaciones: { label: 'Vacaciones', color: '#6c63ff' },
  licencia_remunerada: { label: 'Lic. Remunerada', color: '#43e97b' },
  licencia_no_remunerada: { label: 'Lic. No Remunerada', color: '#f7971e' },
  permiso: { label: 'Permiso', color: '#1e90ff' },
  calamidad: { label: 'Calamidad', color: '#ff6584' },
  otro: { label: 'Otro', color: '#a0a0c0' },
};

function statusBadgeVac(status) {
  const s = VAC_STATUS[status] || { label: status, cls: 'badge-neutral', icon: '•' };
  return `<span class="badge ${s.cls}">${s.icon} ${s.label}</span>`;
}

function tipoBadgeVac(tipo) {
  const t = VAC_TIPO[tipo] || { label: tipo, color: 'var(--text-muted)' };
  return `<span class="badge" style="background:${t.color}22;color:${t.color};border:1px solid ${t.color}44">${t.label}</span>`;
}

function updateVacBadge(count) {
  const badge = document.getElementById('vacBadge');
  if (badge) { badge.textContent = count; badge.style.display = count > 0 ? '' : 'none'; }
}

// ═══════════════════════════════════════════
// VACACIONES — render principal
// ═══════════════════════════════════════════
async function renderVacaciones() {
  showLoading(true);
  try {
    if (!Cache.vacaciones) Cache.vacaciones = await Vacaciones.getAll();
    if (!Cache.trabajadores) Cache.trabajadores = await Trabajadores.getAll();
    poblarSelectTrabajadores('vacTrabajador');

    const lista = Cache.vacaciones;

    // ── Stats ───────────────────────────────
    const totalDias = lista.reduce((s, v) => s + (v.dias || 0), 0);
    const pendientes = lista.filter(v => v.status === 'en_proceso').length;
    const aprobadas = lista.filter(v => v.status === 'aprobada').length;
    const noAprobadas = lista.filter(v => v.status === 'no_aprobada').length;

    updateVacBadge(pendientes);

    const statsEl = document.getElementById('vacStats');
    if (statsEl) {
      statsEl.innerHTML = [
        { icon: '🏖️', value: lista.length, label: 'Total solicitudes', color: 'var(--accent)' },
        { icon: '📅', value: totalDias, label: 'Días acumulados', color: 'var(--info)' },
        { icon: '⏳', value: pendientes, label: 'En proceso', color: pendientes > 0 ? 'var(--warning)' : 'var(--success)' },
        { icon: '✅', value: aprobadas, label: 'Aprobadas', color: 'var(--success)' },
        { icon: '❌', value: noAprobadas, label: 'No aprobadas', color: 'var(--danger)' },
      ].map(s => `
        <div class="stat-card" style="--card-color:${s.color}">
          <div class="stat-icon">${s.icon}</div>
          <div class="stat-value">${s.value}</div>
          <div class="stat-label">${s.label}</div>
        </div>`).join('');
    }

    // ── Tab: Listado con filtros ────────────
    const q = (document.getElementById('searchVac')?.value || '').toLowerCase();
    const fStatus = document.getElementById('filterVacStatus')?.value || '';
    const fTipo = document.getElementById('filterVacTipo')?.value || '';

    const filtered = lista.filter(v => {
      const txt = [v.trabajador_nombre, v.aprobado_por, v.observaciones].join(' ').toLowerCase();
      return (!q || txt.includes(q))
        && (!fStatus || v.status === fStatus)
        && (!fTipo || v.tipo === fTipo);
    });

    _renderTablaVac('tablaVacaciones', 'emptyVacaciones', filtered, true);

    // ── Tab: Pendientes ─────────────────────
    const pend = lista.filter(v => v.status === 'en_proceso');
    _renderTablaVac('tablaVacPendientes', 'emptyVacPendientes', pend, false);

    // ── Tab: Resumen por trabajador ─────────
    const resumen = Vacaciones.resumenPorTrabajador(lista, Cache.trabajadores);
    _renderResumenVac(resumen);

  } finally { showLoading(false); }
}

function _renderTablaVac(tbodyId, emptyId, data, showAprobador) {
  const tbody = document.getElementById(tbodyId);
  const empty = document.getElementById(emptyId);
  if (!tbody) return;
  if (!data.length) { tbody.innerHTML = ''; if (empty) empty.style.display = ''; return; }
  if (empty) empty.style.display = 'none';

  tbody.innerHTML = data.map(v => {
    // Detalle extra para permisos
    const esPermiso = v.tipo === 'permiso';
    let detalleExtra = '';
    if (esPermiso) {
      const horas = (v.hora_inicio && v.hora_fin)
        ? `<br><span style="font-size:11px;color:var(--text-muted)">🕐 ${v.hora_inicio.slice(0, 5)}–${v.hora_fin.slice(0, 5)}</span>`
        : '';
      const rem = v.es_remunerado === true
        ? `<span style="font-size:10px;color:var(--success);margin-left:4px">✅ Rem.</span>`
        : v.es_remunerado === false
          ? `<span style="font-size:10px;color:var(--warning);margin-left:4px">❌ No rem.</span>`
          : '';
      detalleExtra = horas + rem;
    }
    const motivoHtml = v.motivo
      ? `<br><span style="font-size:11px;color:var(--text-muted);font-style:italic" title="${v.motivo}">💬 ${v.motivo.length > 40 ? v.motivo.slice(0, 40) + '…' : v.motivo}</span>`
      : '';
    // Ícono si viene del portal
    const portalIcon = v.solicitado_en
      ? `<span title="Enviado desde el portal del trabajador" style="font-size:12px;margin-left:4px">📲</span>`
      : '';

    return `
    <tr>
      <td>
        <div style="display:flex;align-items:center;gap:8px">
          <div class="avatar" style="background:${avatarColor(v.trabajador_nombre)};width:28px;height:28px;font-size:11px">
            ${(v.trabajador_nombre || '?').slice(0, 2).toUpperCase()}
          </div>
          <span style="font-weight:600">${v.trabajador_nombre}</span>${portalIcon}
        </div>
      </td>
      <td>${tipoBadgeVac(v.tipo)}${detalleExtra}</td>
      <td>${fmtDate(v.fecha_inicio)}</td>
      <td>${fmtDate(v.fecha_fin)}</td>
      <td><strong>${(v.dias != null ? v.dias : '—')}</strong>${motivoHtml}</td>
      <td>
        <select class="form-control" style="padding:4px 8px;font-size:12px;width:auto"
          onchange="cambiarStatusVac('${v.id}', this.value)">
          ${Object.entries(VAC_STATUS).map(([k, s]) =>
      `<option value="${k}" ${v.status === k ? 'selected' : ''}>${s.icon} ${s.label}</option>`
    ).join('')}
        </select>
      </td>
      ${showAprobador ? `<td style="font-size:12px;color:var(--text-secondary)">${v.aprobado_por || '—'}</td>` : ''}
      <td>
        <div class="td-actions">
          <button class="btn btn-secondary btn-sm btn-icon" title="Editar"   onclick="editarVacacion('${v.id}')">✏️</button>
          <button class="btn btn-danger   btn-sm btn-icon" title="Eliminar" onclick="eliminarVacacion('${v.id}')">🗑️</button>
        </div>
      </td>
    </tr>`;
  }).join('');
}

function _renderResumenVac(resumen) {
  const tbody = document.getElementById('tablaVacResumen');
  const empty = document.getElementById('emptyVacResumen');
  if (!tbody) return;
  if (!resumen.length) { tbody.innerHTML = ''; if (empty) empty.style.display = ''; return; }
  if (empty) empty.style.display = 'none';

  tbody.innerHTML = resumen.map(r => {
    const disponibles = r.dias_disponibles !== null ? r.dias_disponibles : '—';
    const saldo = r.dias_disponibles !== null ? r.dias_disponibles - r.dias_aprobados : null;
    const saldoColor = saldo !== null ? (saldo < 0 ? 'var(--danger)' : saldo <= 5 ? 'var(--warning)' : 'var(--success)') : '';
    return `
    <tr>
      <td>
        <div style="display:flex;align-items:center;gap:8px">
          <div class="avatar" style="background:${avatarColor(r.trabajador_nombre)};width:28px;height:28px;font-size:11px">
            ${(r.trabajador_nombre || '?').slice(0, 2).toUpperCase()}
          </div>
          <span style="font-weight:600">${r.trabajador_nombre}</span>
        </div>
      </td>
      <td><strong>${r.dias_tomados}</strong></td>
      <td>${r.dias_aprobados}</td>
      <td>${disponibles}${saldo !== null ? ` <span style="font-size:11px;color:${saldoColor}">(saldo: ${saldo})</span>` : ''}</td>
      <td>${r.pendientes > 0 ? `<span class="badge badge-warning">⏳ ${r.pendientes}</span>` : '<span style="color:var(--text-muted)">—</span>'}</td>
      <td style="font-size:12px;color:var(--text-secondary)">${fmtDate(r.ultima_fecha)}</td>
    </tr>`;
  }).join('');
}

// ═══════════════════════════════════════════
// VACACIONES — CRUD
// ═══════════════════════════════════════════
async function guardarVacacion() {
  const id = document.getElementById('vacId').value;
  const trabajadorId = document.getElementById('vacTrabajador').value;
  const fechaInicio = document.getElementById('vacInicio').value;
  const fechaFin = document.getElementById('vacFin').value;
  const tipo = document.getElementById('vacTipo').value;

  if (!trabajadorId) return toast('Selecciona un trabajador', 'error');
  if (!fechaInicio) return toast('La fecha de inicio es obligatoria', 'error');
  if (!fechaFin) return toast('La fecha de fin es obligatoria', 'error');
  if (fechaFin < fechaInicio) return toast('La fecha de fin no puede ser anterior al inicio', 'error');

  const trabajador = (Cache.trabajadores || []).find(t => t.id === trabajadorId);

  // Campos extra para permisos
  const esPermiso = tipo === 'permiso';
  const remVal = document.getElementById('vacRemunerado')?.value;
  const esRemun = remVal === 'true' ? true : remVal === 'false' ? false : null;

  const row = {
    trabajador_id: trabajadorId,
    trabajador_nombre: trabajador?.nombre || '',
    fecha_inicio: fechaInicio,
    fecha_fin: fechaFin,
    tipo,
    status: document.getElementById('vacStatus').value,
    aprobado_por: document.getElementById('vacAprobadoPor').value.trim(),
    observaciones: document.getElementById('vacObs').value.trim() || null,
  };

  const motivo = document.getElementById('vacMotivo')?.value.trim();
  if (motivo) row.motivo = motivo;

  if (esPermiso) {
    const hIni = document.getElementById('vacHoraInicio')?.value;
    const hFin = document.getElementById('vacHoraFin')?.value;
    if (hIni) row.hora_inicio = hIni;
    if (hFin) row.hora_fin = hFin;
    if (esRemun !== null) row.es_remunerado = esRemun;
  }

  showLoading(true);
  const result = id ? await Vacaciones.update(id, row) : await Vacaciones.insert(row);
  showLoading(false);
  if (!result) return;

  Cache.invalidate('vacaciones');
  Cache.solicitudes = null;
  closeModal('modalVacacion');
  _resetVacForm();
  await renderVacaciones();
  if (typeof renderSolicitudes === 'function') await renderSolicitudes();
  toast(id ? 'Solicitud actualizada ✅' : 'Solicitud registrada ✅');
}

async function cambiarStatusVac(id, status) {
  showLoading(true);
  const result = await Vacaciones.updateStatus(id, status);
  showLoading(false);
  if (!result) return;
  Cache.invalidate('vacaciones');
  await renderVacaciones();
  toast(`Estado actualizado: ${VAC_STATUS[status]?.label || status}`, 'info');
}

function editarVacacion(id) {
  const v = (Cache.vacaciones || []).find(x => x.id === id);
  if (!v) return;
  document.getElementById('vacId').value = v.id;
  document.getElementById('vacTrabajador').value = v.trabajador_id || '';
  document.getElementById('vacTipo').value = v.tipo || 'vacaciones';
  document.getElementById('vacInicio').value = v.fecha_inicio ? v.fecha_inicio.split('T')[0] : '';
  document.getElementById('vacFin').value = v.fecha_fin ? v.fecha_fin.split('T')[0] : '';
  document.getElementById('vacStatus').value = v.status || 'en_proceso';
  document.getElementById('vacAprobadoPor').value = v.aprobado_por || '';
  document.getElementById('vacObs').value = v.observaciones || '';

  // Campos extra de permiso
  if (document.getElementById('vacMotivo')) document.getElementById('vacMotivo').value = v.motivo || '';
  if (document.getElementById('vacHoraInicio')) document.getElementById('vacHoraInicio').value = v.hora_inicio || '';
  if (document.getElementById('vacHoraFin')) document.getElementById('vacHoraFin').value = v.hora_fin || '';
  if (document.getElementById('vacRemunerado')) {
    const r = v.es_remunerado;
    document.getElementById('vacRemunerado').value = r === true ? 'true' : r === false ? 'false' : '';
  }

  // Badge "desde portal"
  const badge = document.getElementById('vacPortalBadge');
  if (badge) {
    if (v.solicitado_en) {
      badge.style.display = 'block';
      const fechaStr = new Date(v.solicitado_en).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' });
      const span = document.getElementById('vacPortalFecha');
      if (span) span.textContent = `(${fechaStr})`;
    } else {
      badge.style.display = 'none';
    }
  }

  document.getElementById('modalVacTitle').textContent = '✏️ Editar Solicitud';
  // Activar toggle de campos extra según tipo
  if (typeof onVacTipoChange === 'function') onVacTipoChange();
  openModal('modalVacacion');
}

async function eliminarVacacion(id) {
  if (!confirm('¿Eliminar esta solicitud de vacaciones?')) return;
  showLoading(true);
  const ok = await Vacaciones.delete(id);
  showLoading(false);
  if (!ok) return;
  Cache.invalidate('vacaciones');
  await renderVacaciones();
  toast('Solicitud eliminada', 'warning');
}

function _resetVacForm() {
  ['vacId', 'vacAprobadoPor', 'vacObs'].forEach(id => {
    const el = document.getElementById(id); if (el) el.value = '';
  });
  const sel = document.getElementById('vacTrabajador'); if (sel) sel.value = '';
  const tipo = document.getElementById('vacTipo'); if (tipo) tipo.value = 'vacaciones';
  const stat = document.getElementById('vacStatus'); if (stat) stat.value = 'en_proceso';
  const ini = document.getElementById('vacInicio'); if (ini) ini.value = '';
  const fin = document.getElementById('vacFin'); if (fin) fin.value = '';
  // Campos extra de permiso
  ['vacMotivo', 'vacHoraInicio', 'vacHoraFin'].forEach(id => {
    const el = document.getElementById(id); if (el) el.value = '';
  });
  const rem = document.getElementById('vacRemunerado'); if (rem) rem.value = '';
  const extra = document.getElementById('vacPermisoExtra'); if (extra) extra.style.display = 'none';
  const mg = document.getElementById('vacMotivoGroup'); if (mg) mg.style.display = 'none';
  const badge = document.getElementById('vacPortalBadge'); if (badge) badge.style.display = 'none';
  document.getElementById('modalVacTitle').textContent = '🏖️ Nueva Solicitud';
}

// Abrir modal pre-cargado
const _openModalOrig = openModal;
window.openModal = function (id) {
  if (id === 'modalVacacion' && !document.getElementById('vacId').value) {
    _resetVacForm();
    poblarSelectTrabajadores('vacTrabajador');
  }
  _openModalOrig(id);
};

// ═══════════════════════════════════════════
// VACACIONES — exportar CSV
// ═══════════════════════════════════════════
async function exportarVacaciones() {
  if (!Cache.vacaciones) Cache.vacaciones = await Vacaciones.getAll();
  const data = Cache.vacaciones;
  if (!data.length) return toast('No hay datos para exportar', 'warning');
  const headers = ['Trabajador', 'Tipo', 'Fecha Inicio', 'Fecha Fin', 'Días', 'Estado', 'Aprobado por', 'Observaciones'];
  const rows = data.map(v => [
    v.trabajador_nombre,
    VAC_TIPO[v.tipo]?.label || v.tipo,
    v.fecha_inicio, v.fecha_fin,
    (v.dias != null ? v.dias : ''),
    VAC_STATUS[v.status]?.label || v.status,
    v.aprobado_por || '',
    v.observaciones || '',
  ]);
  downloadCSV('vacaciones', headers, rows);
}


// ═══════════════════════════════════════════════════════════════
// ASISTENCIA — historial (app principal)
// El QR rotativo vive en asistencia-qr.html
// El login de trabajador vive en asistencia-login.html
// ═══════════════════════════════════════════════════════════════

Cache.asistencia = null;

// ── Helpers ────────────────────────────────────────────────────
function fmtHora(h) {
  if (!h) return '—';
  return h.slice(0, 5); // HH:MM
}

// ── Helpers de Fechas y Rangos ─────────────────────────────────
function _calcularFechasRango(preset) {
  const hoyStr = today();
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dia = d.getDate();

  switch (preset) {
    case 'hoy':
      return { desde: hoyStr, hasta: hoyStr };
    case 'quincena': {
      if (dia <= 15) {
        return { desde: `${yyyy}-${mm}-01`, hasta: `${yyyy}-${mm}-15` };
      } else {
        const ultDia = new Date(yyyy, d.getMonth() + 1, 0).getDate();
        return { desde: `${yyyy}-${mm}-16`, hasta: `${yyyy}-${mm}-${ultDia}` };
      }
    }
    case 'quincena_ant': {
      if (dia <= 15) {
        const prevMonthDate = new Date(yyyy, d.getMonth(), 0);
        const pYear = prevMonthDate.getFullYear();
        const pMm = String(prevMonthDate.getMonth() + 1).padStart(2, '0');
        const pUlt = prevMonthDate.getDate();
        return { desde: `${pYear}-${pMm}-16`, hasta: `${pYear}-${pMm}-${pUlt}` };
      } else {
        return { desde: `${yyyy}-${mm}-01`, hasta: `${yyyy}-${mm}-15` };
      }
    }
    case 'mes': {
      const ultDia = new Date(yyyy, d.getMonth() + 1, 0).getDate();
      return { desde: `${yyyy}-${mm}-01`, hasta: `${yyyy}-${mm}-${ultDia}` };
    }
    case 'mes_ant': {
      const prevMonthDate = new Date(yyyy, d.getMonth(), 0);
      const pYear = prevMonthDate.getFullYear();
      const pMm = String(prevMonthDate.getMonth() + 1).padStart(2, '0');
      const pUlt = prevMonthDate.getDate();
      return { desde: `${pYear}-${pMm}-01`, hasta: `${pYear}-${pMm}-${pUlt}` };
    }
    case 'todos':
      return { desde: '2024-01-01', hasta: hoyStr };
    default:
      return { desde: hoyStr, hasta: hoyStr };
  }
}

function setRangoAsistenciaRapido(preset) {
  const { desde, hasta } = _calcularFechasRango(preset);
  const elD = document.getElementById('asistFiltroDesde');
  const elH = document.getElementById('asistFiltroHasta');
  if (elD) elD.value = desde;
  if (elH) elH.value = hasta;
  renderTablaAsistencia();
  _actualizarStatsHoy();
}

function setRangoExportAsist(preset) {
  const { desde, hasta } = _calcularFechasRango(preset);
  const elD = document.getElementById('exportAsistDesde');
  const elH = document.getElementById('exportAsistHasta');
  if (elD) elD.value = desde;
  if (elH) elH.value = hasta;
}

// ── Stats del día / rango ──────────────────────────────────────
async function _actualizarStatsHoy() {
  const desde = document.getElementById('asistFiltroDesde')?.value || document.getElementById('asistFiltroFecha')?.value || '';
  const hasta = document.getElementById('asistFiltroHasta')?.value || desde || today();
  const fDesde = desde || today();
  const fHasta = hasta || today();

  let registros = [];
  try {
    if (fDesde === fHasta) {
      registros = await Asistencia.getByFecha(fDesde);
    } else {
      registros = await Asistencia.getByRango(fDesde, fHasta);
    }
  } catch (err) {
    console.error('Error al actualizar stats de asistencia:', err);
  }

  const entradas = registros.filter(r => r.tipo === 'entrada').length;
  const salidasAlmuerzo = registros.filter(r => r.tipo === 'salida_almuerzo').length;
  const regresosAlm = registros.filter(r => r.tipo === 'regreso_almuerzo').length;
  const salidas = registros.filter(r => r.tipo === 'salida').length;
  const unicos = new Set(registros.map(r => r.cedula)).size;
  const porQR = registros.filter(r => r.metodo === 'qr').length;

  const subtitleEl = document.getElementById('asistFecha');
  if (subtitleEl) {
    if (fDesde === fHasta && fDesde === today()) {
      subtitleEl.textContent = new Date().toLocaleDateString('es-CO', {
        timeZone: 'America/Bogota',
        weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
      });
    } else if (fDesde === fHasta) {
      subtitleEl.textContent = `Registros del ${fDesde}`;
    } else {
      subtitleEl.textContent = `Registros del ${fDesde} al ${fHasta} (${registros.length} marcas)`;
    }
  }

  const statsEl = document.getElementById('asistStats');
  if (!statsEl) return;
  statsEl.innerHTML = [
    { icon: '🟢', value: entradas, label: 'Entradas', color: 'var(--accent3)' },
    { icon: '🟠', value: salidasAlmuerzo, label: 'Sal. Almuerzo', color: '#f7971e' },
    { icon: '🔵', value: regresosAlm, label: 'Reg. Almuerzo', color: '#1e90ff' },
    { icon: '🔴', value: salidas, label: 'Salidas', color: 'var(--danger)' },
    { icon: '👤', value: unicos, label: 'Trabajadores', color: 'var(--accent)' },
    { icon: '📲', value: porQR, label: 'Vía QR', color: 'var(--accent4)' },
  ].map(s => `
    <div class="stat-card" style="--card-color:${s.color}">
      <div class="stat-icon">${s.icon}</div>
      <div class="stat-value">${s.value}</div>
      <div class="stat-label">${s.label}</div>
    </div>`).join('');
}

// ── Render tabla ───────────────────────────────────────────────
const _TIPO_LABEL_ASIST = {
  entrada: 'Entrada',
  salida_almuerzo: 'Sal. Almuerzo',
  regreso_almuerzo: 'Reg. Almuerzo',
  salida: 'Salida',
};

function _rowAsistHTML(r, mostrarFecha = false) {
  const metodoIcon = r.metodo === 'qr' ? '📲' : '🪪';
  const tipoLabel = _TIPO_LABEL_ASIST[r.tipo] || r.tipo;
  const fechaCol = mostrarFecha
    ? `<td style="font-size:12px;color:var(--text-muted);white-space:nowrap">${r.fecha || '—'}</td>`
    : '';
  return `<tr>
    ${fechaCol}
    <td><strong>${fmtHora(r.hora)}</strong></td>
    <td><span class="asist-log-tipo ${r.tipo}">${tipoLabel}</span></td>
    <td>${r.trabajador_nombre || '—'}</td>
    <td class="hide-mobile" style="font-variant-numeric:tabular-nums">${r.cedula || '—'}</td>
    <td class="hide-mobile">${r.cargo || '—'}</td>
    <td class="hide-mobile">${r.ciudad || '—'}</td>
    <td class="hide-mobile">${metodoIcon} ${r.metodo}</td>
    <td><button class="btn btn-danger btn-sm btn-icon"
      onclick="eliminarRegistroAsist('${r.id}')">🗑️</button></td>
  </tr>`;
}

async function renderTablaAsistencia() {
  const desde = document.getElementById('asistFiltroDesde')?.value || document.getElementById('asistFiltroFecha')?.value || '';
  const hasta = document.getElementById('asistFiltroHasta')?.value || '';
  const q = (document.getElementById('asistSearch')?.value || '').trim();
  const fTipo = document.getElementById('asistFiltroTipo')?.value || '';
  const tbody = document.getElementById('asistTbody');
  const empty = document.getElementById('asistLogEmpty');
  if (!tbody) return;

  const buscandoPorNombre = q.length > 0;
  const tieneRango = Boolean(desde && hasta && desde !== hasta);

  let todos = [];
  if (tieneRango) {
    todos = await Asistencia.getByRango(desde, hasta);
  } else if (desde) {
    todos = await Asistencia.getByFecha(desde);
  } else if (buscandoPorNombre) {
    todos = await Asistencia.getByNombre(q);
  } else {
    todos = await Asistencia.getByFecha(today());
  }

  const filtrados = todos.filter(r => {
    const txt = [(r.trabajador_nombre || ''), (r.cedula || ''), (r.cargo || ''), (r.ciudad || '')].join(' ').toLowerCase();
    const coincideTexto = !q || txt.includes(q.toLowerCase());
    const coincideFecha = !desde || (desde && !hasta && r.fecha === desde) || (desde && hasta && r.fecha >= desde && r.fecha <= hasta);
    const coincideTipo = !fTipo || r.tipo === fTipo;
    return coincideTexto && coincideFecha && coincideTipo;
  });

  const thFecha = document.getElementById('asistThFecha');
  const mostrarFecha = buscandoPorNombre || tieneRango || (!desde && !hasta);
  if (thFecha) thFecha.style.display = mostrarFecha ? '' : 'none';

  if (!filtrados.length) {
    tbody.innerHTML = '';
    if (empty) {
      empty.querySelector('.empty-state-text').textContent =
        buscandoPorNombre ? `Sin registros para "${q}"` : 'Sin registros para los filtros seleccionados';
      empty.style.display = '';
    }
    return;
  }
  if (empty) empty.style.display = 'none';
  tbody.innerHTML = filtrados.map(r => _rowAsistHTML(r, mostrarFecha)).join('');
}

// ── Eliminar registro ──────────────────────────────────────────
async function eliminarRegistroAsist(id) {
  if (!confirm('¿Eliminar este registro de asistencia?')) return;
  showLoading(true);
  const ok = await Asistencia.delete(id);
  showLoading(false);
  if (!ok) return;
  Cache.asistencia = null;
  await renderTablaAsistencia();
  await _actualizarStatsHoy();
  toast('Registro eliminado', 'warning');
}

// ── Render principal ───────────────────────────────────────────
async function renderAsistencia() {
  showLoading(true);
  try {
    const elD = document.getElementById('asistFiltroDesde');
    const elH = document.getElementById('asistFiltroHasta');
    const fHoy = today();
    if (elD && !elD.value) elD.value = fHoy;
    if (elH && !elH.value) elH.value = fHoy;

    const fechaInput = document.getElementById('asistFiltroFecha');
    if (fechaInput) fechaInput.value = fHoy;

    await _actualizarStatsHoy();
    await renderTablaAsistencia();
  } finally { showLoading(false); }
}

// ── Modal y Descarga de Informe de Asistencia (Excel .xlsx) ────
function abrirModalExportarAsistencia() {
  const elD = document.getElementById('exportAsistDesde');
  const elH = document.getElementById('exportAsistHasta');
  const tablaDesde = document.getElementById('asistFiltroDesde')?.value;
  const tablaHasta = document.getElementById('asistFiltroHasta')?.value;

  if (tablaDesde && tablaHasta && elD && elH) {
    elD.value = tablaDesde;
    elH.value = tablaHasta;
  } else if (elD && elH) {
    const { desde } = _calcularFechasRango('mes');
    elD.value = desde;
    elH.value = today();
  }

  const qTabla = (document.getElementById('asistSearch')?.value || '').trim();
  const elTrab = document.getElementById('exportAsistTrabajador');
  if (elTrab) elTrab.value = qTabla;

  const tipoTabla = document.getElementById('asistFiltroTipo')?.value || '';
  const elTipo = document.getElementById('exportAsistTipo');
  if (elTipo) elTipo.value = tipoTabla;

  openModal('modalExportarAsistencia');
}

// Compatibilidad con invocaciones directas
function exportarAsistencia() {
  abrirModalExportarAsistencia();
}

async function ejecutarExportarAsistencia() {
  const desde = document.getElementById('exportAsistDesde')?.value;
  const hasta = document.getElementById('exportAsistHasta')?.value;
  const fTipo = document.getElementById('exportAsistTipo')?.value || '';
  const fCiudad = document.getElementById('exportAsistCiudad')?.value || '';
  const qTrab = (document.getElementById('exportAsistTrabajador')?.value || '').trim().toLowerCase();
  const btn = document.getElementById('btnDescargarAsistExcel');

  if (!desde || !hasta) {
    return toast('Debes seleccionar las fechas Desde y Hasta', 'warning');
  }
  if (desde > hasta) {
    return toast('La fecha Desde no puede ser posterior a la fecha Hasta', 'error');
  }

  const originalText = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '⏳ Generando reporte...';
  }
  showLoading(true);

  try {
    let registros;
    if (desde === hasta) {
      registros = await Asistencia.getByFecha(desde);
    } else {
      registros = await Asistencia.getByRango(desde, hasta);
    }

    const filtrados = (registros || []).filter(r => {
      if (fTipo && r.tipo !== fTipo) return false;
      if (fCiudad && (r.ciudad || '').toLowerCase() !== fCiudad.toLowerCase()) return false;
      if (qTrab) {
        const txt = [(r.trabajador_nombre || ''), (r.cedula || '')].join(' ').toLowerCase();
        if (!txt.includes(qTrab)) return false;
      }
      return true;
    });

    if (!filtrados.length) {
      return toast('No hay registros de asistencia en el rango y filtros seleccionados', 'warning');
    }

    const headers = [
      'Fecha',
      'Hora',
      'Tipo Marcación',
      'Colaborador',
      'Cédula',
      'Cargo',
      'Ciudad / Sede',
      'Método de Registro',
      'Dispositivo / Observaciones',
    ];

    const rows = filtrados.map(r => [
      r.fecha,
      fmtHora(r.hora),
      _TIPO_LABEL_ASIST[r.tipo] || r.tipo,
      r.trabajador_nombre || '',
      r.cedula || '',
      r.cargo || '',
      r.ciudad || '',
      r.metodo === 'qr' ? '📲 Código QR' : '🪪 Manual / Cédula',
      r.obs || r.device_id || '',
    ]);

    const nombreArchivo = desde === hasta
      ? `asistencia_${desde}`
      : `asistencia_${desde}_al_${hasta}`;

    downloadExcel(nombreArchivo, headers, rows, 'Asistencia');
    closeModal('modalExportarAsistencia');
    toast(`Reporte descargado: ${filtrados.length} registros 📊`, 'success');
  } catch (err) {
    console.error('Error al exportar asistencia:', err);
    toast('Error al generar el informe de asistencia', 'error');
  } finally {
    showLoading(false);
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = originalText;
    }
  }
}

// ═══════════════════════════════════════════════════════════════
// EXAMENES MEDICOS OCUPACIONALES — LÓGICA Y RENDER
// ═══════════════════════════════════════════════════════════════

const EXAM_TIPOS = {
  ingreso: { label: 'Ingreso', badge: 'badge-info', icon: '📥' },
  periodico: { label: 'Periódico', badge: 'badge-primary', icon: '🔄' },
  egreso: { label: 'Egreso', badge: 'badge-neutral', icon: '📤' },
  post_incapacidad: { label: 'Reintegro / Post', badge: 'badge-warning', icon: '🏥' },
  reubicacion: { label: 'Reubicación', badge: 'badge-warning', icon: '🔀' },
  otro: { label: 'Otro', badge: 'badge-neutral', icon: '📄' },
};

const EXAM_CONCEPTOS = {
  apto: { label: 'Apto', badge: 'badge-success', icon: '🟢' },
  apto_con_restricciones: { label: 'Apto con restricciones', badge: 'badge-warning', icon: '🟡' },
  no_apto: { label: 'No apto', badge: 'badge-danger', icon: '🔴' },
  aplazado: { label: 'Aplazado', badge: 'badge-neutral', icon: '⚪' },
};

function tipoBadgeExamen(tipo) {
  const t = EXAM_TIPOS[tipo] || { label: tipo, badge: 'badge-neutral', icon: '📄' };
  return `<span class="badge ${t.badge}">${t.icon} ${t.label}</span>`;
}

function conceptoBadgeExamen(concepto) {
  const c = EXAM_CONCEPTOS[concepto] || { label: concepto, badge: 'badge-neutral', icon: '⚪' };
  return `<span class="badge ${c.badge}">${c.icon} ${c.label}</span>`;
}

function autoCalcularVencimientoExamen() {
  const tipo = document.getElementById('exTipo')?.value;
  const fecha = document.getElementById('exFecha')?.value;
  const venc = document.getElementById('exVencimiento');
  if (!venc) return;

  if (tipo === 'periodico' && fecha && !venc.value) {
    const d = new Date(fecha + 'T12:00:00');
    d.setFullYear(d.getFullYear() + 1);
    venc.value = d.toISOString().split('T')[0];
  }
}

// ── Render Principal de Exámenes ─────────────────────────────────
async function renderExamenes() {
  showLoading(true);
  try {
    if (!Cache.trabajadores) Cache.trabajadores = await Trabajadores.getAll();
    const lista = await ExamenesMedicos.getAll();
    Cache.examenes = lista;

    // Actualizar badge en sidebar
    _actualizarBadgeExamenes(lista);

    // Actualizar stats cards
    _actualizarStatsExamenes(lista);

    // Filtros
    const q = (document.getElementById('searchExam')?.value || '').toLowerCase();
    const fTipo = document.getElementById('filterExamTipo')?.value || '';
    const fConcepto = document.getElementById('filterExamConcepto')?.value || '';
    const fFisico = document.getElementById('filterExamFisico')?.value || '';

    const filtered = lista.filter(e => {
      const txt = [e.trabajador_nombre, e.entidad, e.enfasis, e.restricciones, e.observaciones].filter(Boolean).join(' ').toLowerCase();
      return (!q || txt.includes(q))
        && (!fTipo || e.tipo_examen === fTipo)
        && (!fConcepto || e.concepto === fConcepto)
        && (!fFisico || (fFisico === 'si' ? e.tiene_concepto_fisico : !e.tiene_concepto_fisico));
    });

    _renderTablaExamenes(filtered);
    _renderVencimientosExamenes(lista);
    _renderRestriccionesExamenes(lista);
    _renderResumenTrabajadoresExamenes(lista);

  } finally {
    showLoading(false);
  }
}

// ── Badge de alerta en sidebar ──────────────────────────────────
function _actualizarBadgeExamenes(lista) {
  const badge = document.getElementById('examBadge');
  if (!badge) return;
  const porVencer = lista.filter(e => {
    if (!e.fecha_vencimiento) return false;
    const d = daysUntil(e.fecha_vencimiento);
    return d !== null && d <= 30;
  }).length;

  if (porVencer > 0) {
    badge.textContent = porVencer;
    badge.style.display = '';
  } else {
    badge.style.display = 'none';
  }
}

// ── Stats Cards ──────────────────────────────────────────────────
function _actualizarStatsExamenes(lista) {
  const total = lista.length;
  const aptos = lista.filter(e => e.concepto === 'apto').length;
  const restricciones = lista.filter(e => e.concepto === 'apto_con_restricciones' || e.concepto === 'no_apto').length;
  const vencidosOVencer = lista.filter(e => {
    if (!e.fecha_vencimiento) return false;
    const d = daysUntil(e.fecha_vencimiento);
    return d !== null && d <= 30;
  }).length;

  const el = document.getElementById('examStats');
  if (!el) return;

  el.innerHTML = [
    { icon: '🩺', value: total, label: 'Total Exámenes', color: 'var(--accent)' },
    { icon: '🟢', value: aptos, label: 'Aptos', color: 'var(--success)' },
    { icon: '⚠️', value: restricciones, label: 'Con Restricciones / No', color: 'var(--warning)' },
    { icon: '⏳', value: vencidosOVencer, label: 'Por Vencer / Vencidos', color: vencidosOVencer > 0 ? 'var(--danger)' : 'var(--success)' },
  ].map(s => `
    <div class="stat-card" style="--card-color:${s.color}">
      <div class="stat-icon">${s.icon}</div>
      <div class="stat-value">${s.value}</div>
      <div class="stat-label">${s.label}</div>
    </div>`).join('');
}

// ── Tab 1: Tabla de Listado ──────────────────────────────────────
function _renderTablaExamenes(filtered) {
  const tbody = document.getElementById('tablaExamenes');
  const empty = document.getElementById('emptyExamenes');
  if (!tbody) return;

  if (!filtered.length) {
    tbody.innerHTML = '';
    if (empty) empty.style.display = '';
    return;
  }
  if (empty) empty.style.display = 'none';

  tbody.innerHTML = filtered.map(e => {
    const days = daysUntil(e.fecha_vencimiento);
    return `
      <tr>
        <td>
          <div style="display:flex;align-items:center;gap:8px">
            <div class="avatar" style="background:${avatarColor(e.trabajador_nombre)};width:30px;height:30px;font-size:11px;flex-shrink:0">
              ${(e.trabajador_nombre || '?').slice(0, 2).toUpperCase()}
            </div>
            <span style="font-weight:600;font-size:13px">${e.trabajador_nombre}</span>
          </div>
        </td>
        <td>${tipoBadgeExamen(e.tipo_examen)}</td>
        <td>${fmtDate(e.fecha_examen)}</td>
        <td>
          ${e.fecha_vencimiento ? `
            <div style="display:flex;flex-direction:column;gap:2px">
              <span style="font-size:12px;font-weight:600">${fmtDate(e.fecha_vencimiento)}</span>
              <span>${diasBadge(days)}</span>
            </div>` : '<span style="color:var(--text-muted)">—</span>'}
        </td>
        <td><span style="font-size:12px">${e.entidad || '—'}</span></td>
        <td><span style="font-size:12px;color:var(--text-secondary)">${e.enfasis || 'General'}</span></td>
        <td>${conceptoBadgeExamen(e.concepto)}</td>
        <td>
          <div style="max-width:180px;font-size:12px;color:var(--text-secondary);line-height:1.3">
            ${e.restricciones || '<span style="color:var(--text-muted)">Ninguna</span>'}
          </div>
        </td>
        <td style="text-align:center">${iconCheck(e.tiene_concepto_fisico, 'Sí', 'No')}</td>
        <td>
          <div class="td-actions">
            <button class="btn btn-secondary btn-sm btn-icon" title="Editar" onclick="editarExamenMedico('${e.id}')">✏️</button>
            <button class="btn btn-danger btn-sm btn-icon" title="Eliminar" onclick="eliminarExamenMedico('${e.id}')">🗑️</button>
          </div>
        </td>
      </tr>`;
  }).join('');
}

// ── Tab 2: Vencimientos y Periódicos ─────────────────────────────
function _renderVencimientosExamenes(lista) {
  const tbody = document.getElementById('tablaExamVencimientos');
  const empty = document.getElementById('emptyExamVencimientos');
  if (!tbody) return;

  const conVencimiento = lista
    .filter(e => e.fecha_vencimiento)
    .sort((a, b) => new Date(a.fecha_vencimiento) - new Date(b.fecha_vencimiento));

  if (!conVencimiento.length) {
    tbody.innerHTML = '';
    if (empty) empty.style.display = '';
    return;
  }
  if (empty) empty.style.display = 'none';

  tbody.innerHTML = conVencimiento.map(e => {
    const days = daysUntil(e.fecha_vencimiento);
    return `
      <tr>
        <td>
          <div style="display:flex;align-items:center;gap:8px">
            <div class="avatar" style="background:${avatarColor(e.trabajador_nombre)};width:30px;height:30px;font-size:11px;flex-shrink:0">
              ${(e.trabajador_nombre || '?').slice(0, 2).toUpperCase()}
            </div>
            <span style="font-weight:600">${e.trabajador_nombre}</span>
          </div>
        </td>
        <td>${tipoBadgeExamen(e.tipo_examen)}</td>
        <td>${fmtDate(e.fecha_examen)}</td>
        <td><strong>${fmtDate(e.fecha_vencimiento)}</strong></td>
        <td>${estadoBadge(days)} ${diasBadge(days)}</td>
        <td>${e.entidad || '—'}</td>
        <td>
          <div class="td-actions">
            <button class="btn btn-secondary btn-sm btn-icon" title="Editar" onclick="editarExamenMedico('${e.id}')">✏️</button>
          </div>
        </td>
      </tr>`;
  }).join('');
}

// ── Tab 3: Con Restricciones ─────────────────────────────────────
function _renderRestriccionesExamenes(lista) {
  const tbody = document.getElementById('tablaExamRestricciones');
  const empty = document.getElementById('emptyExamRestricciones');
  if (!tbody) return;

  const conRestricciones = lista.filter(e =>
    e.concepto === 'apto_con_restricciones' || e.concepto === 'no_apto' || (e.restricciones && e.restricciones.trim())
  );

  if (!conRestricciones.length) {
    tbody.innerHTML = '';
    if (empty) empty.style.display = '';
    return;
  }
  if (empty) empty.style.display = 'none';

  tbody.innerHTML = conRestricciones.map(e => `
    <tr>
      <td>
        <div style="display:flex;align-items:center;gap:8px">
          <div class="avatar" style="background:${avatarColor(e.trabajador_nombre)};width:30px;height:30px;font-size:11px;flex-shrink:0">
            ${(e.trabajador_nombre || '?').slice(0, 2).toUpperCase()}
          </div>
          <span style="font-weight:600">${e.trabajador_nombre}</span>
        </div>
      </td>
      <td>${fmtDate(e.fecha_examen)}</td>
      <td><span style="font-size:12px;color:var(--text-secondary)">${e.enfasis || 'General'}</span></td>
      <td>${conceptoBadgeExamen(e.concepto)}</td>
      <td>
        <div style="background:rgba(255,255,255,0.03);padding:8px 12px;border-radius:8px;border-left:3px solid var(--warning);font-size:13px;line-height:1.4">
          ${e.restricciones || 'Sin detalle de restricciones'}
        </div>
      </td>
      <td>
        <div class="td-actions">
          <button class="btn btn-secondary btn-sm btn-icon" title="Editar" onclick="editarExamenMedico('${e.id}')">✏️</button>
        </div>
      </td>
    </tr>`).join('');
}

// ── Tab 4: Resumen por Trabajador ────────────────────────────────
function _renderResumenTrabajadoresExamenes(lista) {
  const tbody = document.getElementById('tablaExamPorTrabajador');
  const empty = document.getElementById('emptyExamTrabajador');
  if (!tbody) return;

  const resumen = ExamenesMedicos.resumenPorTrabajador(lista);
  if (!resumen.length) {
    tbody.innerHTML = '';
    if (empty) empty.style.display = '';
    return;
  }
  if (empty) empty.style.display = 'none';

  tbody.innerHTML = resumen.map(r => `
    <tr>
      <td>
        <div style="display:flex;align-items:center;gap:8px">
          <div class="avatar" style="background:${avatarColor(r.trabajador_nombre)};width:30px;height:30px;font-size:11px;flex-shrink:0">
            ${(r.trabajador_nombre || '?').slice(0, 2).toUpperCase()}
          </div>
          <span style="font-weight:600">${r.trabajador_nombre}</span>
        </div>
      </td>
      <td><strong>${r.total_examenes}</strong></td>
      <td><span class="badge badge-success">${r.aptos}</span></td>
      <td>${r.con_restricciones > 0 ? `<span class="badge badge-warning">${r.con_restricciones}</span>` : '<span style="color:var(--text-muted)">0</span>'}</td>
      <td>${r.no_aptos > 0 ? `<span class="badge badge-danger">${r.no_aptos}</span>` : '<span style="color:var(--text-muted)">0</span>'}</td>
      <td>${r.sin_fisico > 0 ? `<span class="badge badge-danger">${r.sin_fisico}</span>` : '<span style="color:var(--success)">✔</span>'}</td>
      <td>${fmtDate(r.ultimo_examen)} ${r.ultimo_concepto ? conceptoBadgeExamen(r.ultimo_concepto) : ''}</td>
      <td>${r.proximo_venc ? `<strong>${fmtDate(r.proximo_venc)}</strong> ${diasBadge(daysUntil(r.proximo_venc))}` : '<span style="color:var(--text-muted)">—</span>'}</td>
    </tr>`).join('');
}

// ── Guardar / Editar Examen ──────────────────────────────────────
async function guardarExamenMedico() {
  const id = document.getElementById('exId').value;
  const trabajadorId = document.getElementById('exTrabajador').value;
  const fechaExamen = document.getElementById('exFecha').value;

  if (!trabajadorId) return toast('Selecciona un trabajador', 'error');
  if (!fechaExamen) return toast('La fecha del examen es obligatoria', 'error');

  const trabajador = (Cache.trabajadores || []).find(t => t.id === trabajadorId);
  const costo = parseFloat(document.getElementById('exCosto').value) || null;

  const row = {
    trabajador_id: trabajadorId,
    trabajador_nombre: trabajador?.nombre || '',
    tipo_examen: document.getElementById('exTipo').value,
    fecha_examen: fechaExamen,
    fecha_vencimiento: document.getElementById('exVencimiento').value || null,
    entidad: document.getElementById('exEntidad').value.trim(),
    concepto: document.getElementById('exConcepto').value,
    enfasis: document.getElementById('exEnfasis').value.trim(),
    restricciones: document.getElementById('exRestricciones').value.trim(),
    tiene_concepto_fisico: document.getElementById('exFisico').checked,
    costo,
    observaciones: document.getElementById('exObs').value.trim(),
  };

  showLoading(true);
  const result = id
    ? await ExamenesMedicos.update(id, row)
    : await ExamenesMedicos.insert(row);
  showLoading(false);

  if (!result) return;

  Cache.examenes = null;
  closeModal('modalExamenMedico');
  toast(id ? 'Examen médico actualizado' : 'Examen médico registrado con éxito');
  await renderExamenes();
}

function editarExamenMedico(id) {
  const exam = (Cache.examenes || []).find(e => e.id === id);
  if (!exam) return;

  poblarSelectTrabajadores('exTrabajador');

  document.getElementById('modalExamTitle').textContent = '✏️ Editar Examen Médico';
  document.getElementById('exId').value = exam.id;
  document.getElementById('exTrabajador').value = exam.trabajador_id || '';
  document.getElementById('exTipo').value = exam.tipo_examen || 'periodico';
  document.getElementById('exFecha').value = exam.fecha_examen || '';
  document.getElementById('exVencimiento').value = exam.fecha_vencimiento || '';
  document.getElementById('exEntidad').value = exam.entidad || '';
  document.getElementById('exConcepto').value = exam.concepto || 'apto';
  document.getElementById('exEnfasis').value = exam.enfasis || '';
  document.getElementById('exRestricciones').value = exam.restricciones || '';
  document.getElementById('exCosto').value = exam.costo || '';
  document.getElementById('exFisico').checked = !!exam.tiene_concepto_fisico;
  document.getElementById('exObs').value = exam.observaciones || '';

  openModal('modalExamenMedico');
}

async function eliminarExamenMedico(id) {
  if (!confirm('¿Eliminar este examen médico? Esta acción no se puede deshacer.')) return;
  showLoading(true);
  const ok = await ExamenesMedicos.delete(id);
  showLoading(false);
  if (!ok) return;

  Cache.examenes = null;
  toast('Examen médico eliminado', 'warning');
  await renderExamenes();
}

function resetExamenForm() {
  document.getElementById('modalExamTitle').textContent = '🩺 Nuevo Examen Médico';
  document.getElementById('exId').value = '';
  const selT = document.getElementById('exTrabajador'); if (selT) selT.value = '';
  document.getElementById('exTipo').value = 'periodico';
  document.getElementById('exFecha').value = today();
  document.getElementById('exVencimiento').value = '';
  document.getElementById('exEntidad').value = '';
  document.getElementById('exConcepto').value = 'apto';
  document.getElementById('exEnfasis').value = '';
  document.getElementById('exRestricciones').value = '';
  document.getElementById('exCosto').value = '';
  document.getElementById('exFisico').checked = false;
  document.getElementById('exObs').value = '';
  autoCalcularVencimientoExamen();
}

// ── Exportar CSV de Exámenes ─────────────────────────────────────
async function exportarExamenes() {
  showLoading(true);
  const lista = await ExamenesMedicos.getAll();
  showLoading(false);
  if (!lista.length) return toast('No hay exámenes médicos para exportar', 'warning');

  const headers = [
    'Trabajador', 'Tipo de Examen', 'Fecha Examen', 'Vencimiento',
    'IPS / Entidad', 'Énfasis', 'Concepto', 'Restricciones',
    'Concepto Físico', 'Costo', 'Observaciones'
  ];

  const rows = lista.map(e => [
    e.trabajador_nombre,
    EXAM_TIPOS[e.tipo_examen]?.label || e.tipo_examen,
    fmtDate(e.fecha_examen),
    fmtDate(e.fecha_vencimiento),
    e.entidad || '',
    e.enfasis || '',
    EXAM_CONCEPTOS[e.concepto]?.label || e.concepto,
    e.restricciones || '',
    e.tiene_concepto_fisico ? 'Sí' : 'No',
    e.costo != null ? e.costo : '',
    e.observaciones || '',
  ]);

  downloadCSV('examenes_medicos', headers, rows);
}



// ═══════════════════════════════════════════════════════════════
// DOTACIÓN DE PRENDAS — Camisas · Pantalones · Chaquetas · Calzado
// ═══════════════════════════════════════════════════════════════

Cache.prendas = null;

// ── Render principal ───────────────────────────────────────────
// Metadatos de agrupacion (genero / area / unisex)
const PRENDA_GRUPO_META = {
  hombre:      { icon: '👨', label: 'HOMBRE',       pretty: 'Hombre',      color: 'background:linear-gradient(135deg,rgba(58,130,200,0.25),rgba(58,130,200,0.1))' },
  mujer:       { icon: '👩', label: 'MUJER',        pretty: 'Mujer',       color: 'background:linear-gradient(135deg,rgba(200,58,150,0.25),rgba(200,58,150,0.1))' },
  unisex:      { icon: '🦺', label: 'UNISEX',       pretty: 'Unisex',      color: 'background:linear-gradient(135deg,rgba(220,140,40,0.25),rgba(220,140,40,0.1))' },
  bodega:      { icon: '🏭', label: 'BODEGA',       pretty: 'Bodega',      color: 'background:linear-gradient(135deg,rgba(58,200,130,0.25),rgba(58,200,130,0.1))' },
  cuarto_frio: { icon: '❄️', label: 'CUARTO FRíO', pretty: 'Cuarto Frío', color: 'background:linear-gradient(135deg,rgba(58,180,220,0.25),rgba(58,180,220,0.1))' },
};

function prendaGeneroLabel(g) {
  const m = PRENDA_GRUPO_META[g];
  return m ? m.icon + ' ' + m.pretty : g;
}

function prendaGeneroPlain(g) {
  return PRENDA_GRUPO_META[g]?.pretty || g;
}

async function renderDotacionPrendas() {
  showLoading(true);
  try {
    Cache.prendas = await DotacionPrendas.getAll();   // siempre fresco
    const lista = Cache.prendas;

    _renderPrendasStats(lista);

    // Renderizar cada tipo en su tab
    ['camisa', 'pantalon', 'chaqueta', 'calzado', 'epp', 'chaleco'].forEach(tipo => {
      const subtipo = lista.filter(r => r.tipo === tipo);
      _renderPrendasTabla(tipo, subtipo);
    });

  } finally { showLoading(false); }
}

// ── Stats cards ────────────────────────────────────────────────
function _renderPrendasStats(lista) {
  const el = document.getElementById('prendasStats');
  if (!el) return;

  const tipos = ['camisa', 'pantalon', 'chaqueta', 'calzado', 'epp', 'chaleco'];
  const stockBajo = DotacionPrendas.stockBajo(lista).length;

  el.innerHTML = tipos.map(tipo => {
    const sub = lista.filter(r => r.tipo === tipo);
    const total = sub.reduce((s, r) => s + r.stock, 0);
    const meta = DotacionPrendas.TIPO_LABEL[tipo];
    return `
      <div class="stat-card" style="--card-color:var(--accent)">
        <div class="stat-icon">${meta.icon}</div>
        <div class="stat-value">${total}</div>
        <div class="stat-label">${meta.label}</div>
      </div>`;
  }).join('') + `
    <div class="stat-card" style="--card-color:${stockBajo > 0 ? 'var(--warning)' : 'var(--success)'}">
      <div class="stat-icon">⚠️</div>
      <div class="stat-value">${stockBajo}</div>
      <div class="stat-label">Stock Bajo</div>
    </div>`;
}

// ── Tabla tipo matriz: refs × tallas, separada por género ──────
function _renderPrendasTabla(tipo, lista) {
  const contenedor = document.getElementById(`prendas-grid-${tipo}`);
  const empty = document.getElementById(`prendas-empty-${tipo}`);
  if (!contenedor) return;

  if (!lista.length) {
    contenedor.innerHTML = '';
    if (empty) empty.style.display = '';
    return;
  }
  if (empty) empty.style.display = 'none';

  const tallasDef = DotacionPrendas.TALLAS[tipo];
  const agrupado = DotacionPrendas.agrupar(lista);
  const referencias = [...new Set(lista.map(r => r.referencia))];

  // Para pantalones los géneros tienen tallas distintas → tabla separada por género
  const generarTablaGenero = (genero, tallas, refs) => {
    // Filtrar referencias que no tienen datos para este genero (fix: CROCS y Conjunto Antifluido)
    refs = refs.filter(ref => agrupado[ref]?.[genero] !== undefined);
    if (!refs.length) return '';
    const gMeta = PRENDA_GRUPO_META[genero] || { icon: '📦', label: String(genero).toUpperCase(), pretty: genero };
    const colorHeader = gMeta.color;
    const iconoGenero = gMeta.icon;
    const tituloGenero = gMeta.label;
    
    return `
      <div class="prenda-tabla-wrap">
        <div class="prenda-tabla-header" style="${colorHeader}">
          ${iconoGenero} ${tituloGenero}
        </div>
        <div style="overflow-x:auto">
          <table class="prenda-tabla">
            <thead>
              <tr>
                <th style="text-align:left;min-width:180px">Referencia</th>
                ${tallas.map(t => `<th>${t}</th>`).join('')}
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              ${refs.map(ref => {
      const celdas = tallas.map(talla => {
        const row = agrupado[ref]?.[genero]?.[talla];
        if (!row) return `<td class="prenda-cell">—</td>`;
        const bajo = row.stock <= row.stock_min;
        const cls = bajo ? 'prenda-cell bajo' : 'prenda-cell';
        return `<td class="${cls}" id="ptd-${row.id}">
                    <input
                      type="number" min="0"
                      class="prenda-stock-input${bajo ? ' bajo' : ''}"
                      id="ps-${row.id}"
                      value="${row.stock}"
                      onchange="prendasSetStock('${row.id}', this.value, this)"
                      onkeydown="if(event.key==='Enter'){this.blur()}"
                    >
                    <div class="prenda-btns">
                      <button onclick="prendasAjustar('${row.id}',1)"  title="+ stock">＋</button>
                      <button onclick="prendasAjustar('${row.id}',-1)" title="- stock">－</button>
                    </div>
                  </td>`;
      }).join('');
      const totalRef = tallas.reduce((s, talla) => {
        return s + (agrupado[ref]?.[genero]?.[talla]?.stock || 0);
      }, 0);
      return `<tr>
                  <td class="prenda-ref-cell" title="${ref}">${ref}</td>
                  ${celdas}
                  <td class="prenda-total-cell"><strong>${totalRef}</strong></td>
                </tr>`;
    }).join('')}
              <tr style="border-top:2px solid rgba(255,255,255,0.12);background:rgba(255,255,255,0.04)">
                <td class="prenda-ref-cell" style="font-weight:700;color:var(--text-primary);font-size:12px;letter-spacing:.5px;text-transform:uppercase">TOTAL</td>
                ${tallas.map(talla => {
      const sumTalla = refs.reduce((s, ref) => s + (agrupado[ref]?.[genero]?.[talla]?.stock || 0), 0);
      return `<td class="prenda-total-cell" style="font-weight:700;color:var(--accent3)">${sumTalla}</td>`;
    }).join('')}
                <td class="prenda-total-cell" style="font-weight:800;color:var(--accent3);font-size:15px">${refs.reduce((total, ref) =>
      total + tallas.reduce((s, talla) => s + (agrupado[ref]?.[genero]?.[talla]?.stock || 0), 0)
      , 0)
      }</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>`;
  };

  let html = '';
  if (tipo === 'pantalon') {
    // Pantalones: géneros con tallas distintas → dos tablas separadas
    html = generarTablaGenero('hombre', tallasDef.hombre, referencias);
    html += generarTablaGenero('mujer', tallasDef.mujer, referencias);
  } else if (tipo === 'epp') {
    // EPP: áreas (bodega / cuarto_frio) en lugar de géneros
    const generarTablaArea = (area, tallas, refs) => {
      const areaLabel = area === 'bodega' ? '🏭 BODEGA' : '❄️ CUARTO FRÍO';
      const colorHeader = area === 'bodega'
        ? 'background:linear-gradient(135deg,rgba(58,200,130,0.25),rgba(58,200,130,0.1))'
        : 'background:linear-gradient(135deg,rgba(58,180,220,0.25),rgba(58,180,220,0.1))';
      // Re-usar agrupado pero con el campo genero mapeado a área
      const agrupadoArea = {};
      lista.forEach(row => {
        if (row.genero !== area) return;
        if (!agrupadoArea[row.referencia]) agrupadoArea[row.referencia] = {};
        agrupadoArea[row.referencia][row.talla] = row;
      });
      return `
        <div class="prenda-tabla-wrap">
          <div class="prenda-tabla-header" style="${colorHeader}">${areaLabel}</div>
          <div style="overflow-x:auto">
            <table class="prenda-tabla">
              <thead>
                <tr>
                  <th style="text-align:left;min-width:180px">Artículo</th>
                  ${tallas.map(t => `<th>${t}</th>`).join('')}
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                ${refs.map(ref => {
        const celdas = tallas.map(talla => {
          const row = agrupadoArea[ref]?.[talla];
          if (!row) return `<td class="prenda-cell">—</td>`;
          const bajo = row.stock <= row.stock_min;
          const cls = bajo ? 'prenda-cell bajo' : 'prenda-cell';
          return `<td class="${cls}" id="ptd-${row.id}">
                      <input type="number" min="0"
                        class="prenda-stock-input${bajo ? ' bajo' : ''}"
                        id="ps-${row.id}"
                        value="${row.stock}"
                        onchange="prendasSetStock('${row.id}', this.value, this)"
                        onkeydown="if(event.key==='Enter'){this.blur()}"
                      >
                      <div class="prenda-btns">
                        <button onclick="prendasAjustar('${row.id}',1)"  title="+ stock">＋</button>
                        <button onclick="prendasAjustar('${row.id}',-1)" title="- stock">－</button>
                      </div>
                    </td>`;
        }).join('');
        const totalRef = tallas.reduce((s, talla) => s + (agrupadoArea[ref]?.[talla]?.stock || 0), 0);
        return `<tr>
                    <td class="prenda-ref-cell" title="${ref}">${ref}</td>
                    ${celdas}
                    <td class="prenda-total-cell"><strong>${totalRef}</strong></td>
                  </tr>`;
      }).join('')}
                <tr style="border-top:2px solid rgba(255,255,255,0.12);background:rgba(255,255,255,0.04)">
                  <td class="prenda-ref-cell" style="font-weight:700;color:var(--text-primary);font-size:12px;letter-spacing:.5px;text-transform:uppercase">TOTAL</td>
                  ${tallas.map(talla => {
        const sumTalla = refs.reduce((s, ref) => s + (agrupadoArea[ref]?.[talla]?.stock || 0), 0);
        return `<td class="prenda-total-cell" style="font-weight:700;color:var(--accent3)">${sumTalla}</td>`;
      }).join('')}
                  <td class="prenda-total-cell" style="font-weight:800;color:var(--accent3);font-size:15px">${refs.reduce((total, ref) =>
        total + tallas.reduce((s, talla) => s + (agrupadoArea[ref]?.[talla]?.stock || 0), 0)
        , 0)
        }</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>`;
    };
    html = generarTablaArea('bodega', tallasDef.bodega, referencias);
    html += generarTablaArea('cuarto_frio', tallasDef.cuarto_frio, referencias);
  } else if (tipo === 'chaleco') {
    // Chalecos brigadistas: prenda unisex, una sola tabla
    html = generarTablaGenero('unisex', tallasDef.unisex, referencias);
  } else {
    // Camisas, chaquetas, calzado: mismas tallas → una tabla con sección por género
    html = generarTablaGenero('hombre', tallasDef.hombre, referencias);
    html += generarTablaGenero('mujer', tallasDef.mujer, referencias);
  }

  contenedor.innerHTML = html;
}

// ── Guardar stock escrito directamente en el input ────────────
async function prendasSetStock(id, valor, inputEl) {
  const nuevo = Math.max(0, parseInt(valor) || 0);
  inputEl.value = nuevo; // corregir si pusieron negativo o letras
  showLoading(true);
  const result = await DotacionPrendas.updateStock(id, nuevo);
  showLoading(false);
  if (!result) return;

  if (Cache.prendas) {
    const idx = Cache.prendas.findIndex(r => r.id === id);
    if (idx > -1) Cache.prendas[idx] = result;
  }

  const bajo = result.stock <= result.stock_min;
  inputEl.classList.toggle('bajo', bajo);
  const td = document.getElementById(`ptd-${id}`);
  if (td) td.classList.toggle('bajo', bajo);

  _renderPrendasStats(Cache.prendas || []);
}

// ── Ajuste rápido de stock (+ / −) ────────────────────────────
async function prendasAjustar(id, delta) {
  showLoading(true);
  const result = await DotacionPrendas.ajustarStock(id, delta);
  showLoading(false);
  if (!result) return;

  // Actualizar cache local
  if (Cache.prendas) {
    const idx = Cache.prendas.findIndex(r => r.id === id);
    if (idx > -1) Cache.prendas[idx] = result;
  }

  // Actualizar solo la celda sin re-renderizar todo
  const input = document.getElementById(`ps-${id}`);
  if (input) {
    input.value = result.stock;
    const bajo = result.stock <= result.stock_min;
    input.classList.toggle('bajo', bajo);
    const td = document.getElementById(`ptd-${id}`);
    if (td) td.classList.toggle('bajo', bajo);
  }

  // Actualizar stats
  _renderPrendasStats(Cache.prendas || []);
}

// ── Modal de edición de observaciones / stock_min ──────────────
function prendasEditar(id) {
  const row = (Cache.prendas || []).find(r => r.id === id);
  if (!row) return;

  document.getElementById('peId').value = row.id;
  document.getElementById('peInfo').textContent =
    `${DotacionPrendas.TIPO_LABEL[row.tipo]?.icon || ''} ${row.referencia} · ${prendaGeneroLabel(row.genero)} · Talla ${row.talla}`;
  document.getElementById('peStock').value = row.stock;
  document.getElementById('peStockMin').value = row.stock_min;
  document.getElementById('peObs').value = row.obs || '';

  document.getElementById('modalPrendaEdit').classList.add('open');
  document.body.style.overflow = 'hidden';
}

async function prendasGuardarEdicion() {
  const id = document.getElementById('peId').value;
  const stock = parseInt(document.getElementById('peStock').value) || 0;
  const stockMin = parseInt(document.getElementById('peStockMin').value) || 2;
  const obs = document.getElementById('peObs').value.trim();

  showLoading(true);
  const result = await DotacionPrendas.updateStock(id, stock);
  // También actualizar stock_min y obs
  if (result) {
    await sb.from('dotacion_prendas').update({ stock_min: stockMin, obs }).eq('id', id);
  }
  showLoading(false);
  if (!result) return;

  Cache.prendas = null; // Forzar recarga completa
  document.getElementById('modalPrendaEdit').classList.remove('open');
  document.body.style.overflow = '';
  await renderDotacionPrendas();
  toast('Stock actualizado ✅');
}

// ── Exportar CSV ───────────────────────────────────────────────
async function exportarPrendas() {
  if (!Cache.prendas) Cache.prendas = await DotacionPrendas.getAll();
  const data = Cache.prendas;
  if (!data.length) return toast('No hay datos para exportar', 'warning');

  const headers = ['Tipo', 'Referencia', 'Género', 'Talla', 'Stock', 'Stock Mínimo', 'Observaciones'];
  const rows = data.map(r => [
    DotacionPrendas.TIPO_LABEL[r.tipo]?.label || r.tipo,
    r.referencia, prendaGeneroPlain(r.genero), r.talla,
    r.stock, r.stock_min, r.obs || '',
  ]);
  downloadCSV('dotacion_prendas', headers, rows);
}


// ═══════════════════════════════════════════════════════════════
// SOLICITUDES — Bandeja admin (vacaciones + permisos + licencias)
// Los datos viven en la tabla 'vacaciones' (mismo modelo)
// ═══════════════════════════════════════════════════════════════

Cache.solicitudes = null;

const SOLIC_TIPO_LABEL = {
  vacaciones: { icon: '🏖️', label: 'Vacaciones' },
  permiso: { icon: '🕐', label: 'Permiso' },
  licencia_remunerada: { icon: '✅', label: 'Lic. Remunerada' },
  licencia_no_remunerada: { icon: '📋', label: 'Lic. No Remunerada' },
  calamidad: { icon: '🚨', label: 'Calamidad' },
  otro: { icon: '📄', label: 'Otro' },
};

const SOLIC_STATUS = {
  en_proceso: { label: 'En proceso', cls: 'badge-warning', icon: '⏳' },
  aprobada: { label: 'Aprobada', cls: 'badge-success', icon: '✅' },
  rechazada: { label: 'Rechazada', cls: 'badge-danger', icon: '❌' },
};

function _solicStatusBadge(status) {
  const norm = (status === 'solicitada' || status === 'en_curso') ? 'en_proceso'
    : (status === 'no_aprobada') ? 'rechazada'
      : (status === 'finalizada') ? 'aprobada'
        : status;
  const s = SOLIC_STATUS[norm] || { label: status, cls: 'badge-neutral', icon: '•' };
  return `<span class="badge ${s.cls}">${s.icon} ${s.label}</span>`;
}

function _solicTipoBadge(tipo) {
  const t = SOLIC_TIPO_LABEL[tipo] || { icon: '📄', label: tipo };
  return `<span class="chip">${t.icon} ${t.label}</span>`;
}

function _solicFmtFechas(v) {
  const ini = fmtDate(v.fecha_inicio);
  const fin = fmtDate(v.fecha_fin);
  if (v.tipo === 'permiso') {
    const horas = (v.hora_inicio && v.hora_fin)
      ? ` · ${v.hora_inicio.slice(0, 5)}–${v.hora_fin.slice(0, 5)}`
      : '';
    return `${ini}${horas}`;
  }
  return ini === fin ? ini : `${ini} → ${fin}`;
}

// ── Badge sidebar ──────────────────────────────────────────────
function updateSolicBadge(count) {
  const b = document.getElementById('solicBadge');
  if (b) { b.textContent = count; b.style.display = count > 0 ? '' : 'none'; }
}

// ── Render principal ───────────────────────────────────────────
async function renderSolicitudes() {
  showLoading(true);
  try {
    // Siempre refrescar desde la BD
    const { data, error } = await sb
      .from('vacaciones')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) { toast('Error al cargar solicitudes', 'error'); return; }
    Cache.solicitudes = data || [];

    const lista = Cache.solicitudes;

    // Aplicar filtros de búsqueda / tipo / estado
    const q = (document.getElementById('searchSolic')?.value || '').toLowerCase();
    const fStatus = document.getElementById('filterSolicStatus')?.value || '';
    const fTipo = document.getElementById('filterSolicTipo')?.value || '';

    const filtered = lista.filter(v => {
      const txt = [v.trabajador_nombre, v.motivo, v.observaciones].join(' ').toLowerCase();
      const norm = (v.status === 'solicitada' || v.status === 'en_curso') ? 'en_proceso'
        : (v.status === 'no_aprobada') ? 'rechazada'
          : (v.status === 'finalizada') ? 'aprobada'
            : v.status;
      return (!q || txt.includes(q))
        && (!fStatus || norm === fStatus)
        && (!fTipo || v.tipo === fTipo);
    });

    // ── Stats ────────────────────────────────────────────────
    const pendientes = lista.filter(v => ['en_proceso', 'solicitada', 'en_curso'].includes(v.status)).length;
    const aprobadas = lista.filter(v => ['aprobada', 'finalizada'].includes(v.status)).length;
    const rechazadas = lista.filter(v => ['rechazada', 'no_aprobada'].includes(v.status)).length;

    updateSolicBadge(pendientes);

    const statsEl = document.getElementById('solicStats');
    if (statsEl) {
      statsEl.innerHTML = [
        { icon: '⏳', value: pendientes, label: 'En proceso', color: pendientes > 0 ? 'var(--warning)' : 'var(--success)' },
        { icon: '✅', value: aprobadas, label: 'Aprobadas', color: 'var(--success)' },
        { icon: '❌', value: rechazadas, label: 'Rechazadas', color: 'var(--danger)' },
        { icon: '📋', value: lista.length, label: 'Total', color: 'var(--text-muted)' },
      ].map(s => `
        <div class="stat-card" style="--card-color:${s.color}">
          <div class="stat-icon">${s.icon}</div>
          <div class="stat-value">${s.value}</div>
          <div class="stat-label">${s.label}</div>
        </div>`).join('');
    }

    // Contador en tab
    const countEl = document.getElementById('solicPendCount');
    if (countEl) countEl.textContent = pendientes > 0 ? `(${pendientes})` : '';

    // ── Tab pendientes ────────────────────────────────────────
    const pendList = lista.filter(v => ['solicitada', 'en_proceso', 'en_curso'].includes(v.status));
    const listaPend = document.getElementById('listaSolicPendientes');
    const emptyPend = document.getElementById('emptySolicPendientes');

    if (!pendList.length) {
      if (listaPend) listaPend.innerHTML = '';
      if (emptyPend) emptyPend.style.display = '';
    } else {
      if (emptyPend) emptyPend.style.display = 'none';
      if (listaPend) listaPend.innerHTML = pendList.map(_solicCardHTML).join('');
    }

    // ── Tab todas ─────────────────────────────────────────────
    _renderTablaSolicTodas(filtered);

  } finally { showLoading(false); }
}

// ── Tarjeta de solicitud pendiente ─────────────────────────────
function _solicCardHTML(v) {
  const tipo = SOLIC_TIPO_LABEL[v.tipo] || { icon: '📄', label: v.tipo };
  const fechas = _solicFmtFechas(v);
  const dias = v.dias != null ? `${v.dias} día${v.dias !== 1 ? 's' : ''}` : '';
  const solEn = v.solicitado_en || v.created_at
    ? new Date(v.solicitado_en || v.created_at).toLocaleDateString('es-CO', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    })
    : '';

  const rem = v.tipo === 'permiso' && v.es_remunerado != null
    ? `<span class="chip" style="font-size:11px">${v.es_remunerado ? '✅ Remunerado' : '❌ No remunerado'}</span>`
    : '';

  const motivoHtml = v.motivo
    ? `<div class="solic-motivo">💬 ${v.motivo}</div>`
    : '';

  const obsHtml = v.observaciones
    ? `<div style="font-size:12px;color:var(--text-muted);margin-bottom:8px">📎 ${v.observaciones}</div>`
    : '';

  return `
    <div class="solic-card ${v.status}" id="solic-card-${v.id}">
      <div class="solic-avatar" style="background:${avatarColor(v.trabajador_nombre)};color:#fff">
        ${(v.trabajador_nombre || '?').slice(0, 2).toUpperCase()}
      </div>
      <div class="solic-body">
        <div class="solic-top">
          <span class="solic-nombre">${v.trabajador_nombre}</span>
          ${_solicTipoBadge(v.tipo)}
          ${_solicStatusBadge(v.status)}
          ${rem}
        </div>
        <div class="solic-meta">
          <span>📅 ${fechas}</span>
          ${dias ? `<span>⏱ ${dias}</span>` : ''}
          ${solEn ? `<span>🕐 Solicitado: ${solEn}</span>` : ''}
        </div>
        ${motivoHtml}
        ${obsHtml}
        <textarea
          class="solic-nota-input"
          id="nota-${v.id}"
          rows="2"
          placeholder="Nota interna (opcional — será visible para el trabajador)..."
        ></textarea>
        <div class="solic-actions">
          <button class="btn btn-success btn-sm"
            onclick="abrirAprobacion('${v.id}')">
            ✅ Aprobar
          </button>
          <button class="btn btn-danger btn-sm"
            onclick="gestionarSolicitud('${v.id}','rechazada')">
            ❌ Rechazar
          </button>
          <button class="btn btn-secondary btn-sm" onclick="abrirAprobacion('${v.id}')">
            📋 Formulario
          </button>
        </div>
      </div>
    </div>`;
}

// ── Tabla "Todas" ──────────────────────────────────────────────
function _renderTablaSolicTodas(lista) {
  const tbody = document.getElementById('tablaSolicTodas');
  const empty = document.getElementById('emptySolicTodas');
  if (!tbody) return;

  if (!lista.length) {
    tbody.innerHTML = '';
    if (empty) empty.style.display = '';
    return;
  }
  if (empty) empty.style.display = 'none';

  tbody.innerHTML = lista.map(v => {
    const fechas = _solicFmtFechas(v);
    const dias = v.dias != null ? `<strong>${v.dias}d</strong>` : '—';
    const solEn = v.solicitado_en || v.created_at
      ? new Date(v.solicitado_en || v.created_at).toLocaleDateString('es-CO', {
        day: '2-digit', month: 'short', year: 'numeric',
      })
      : '—';
    return `<tr>
      <td>
        <div style="display:flex;align-items:center;gap:8px">
          <div class="avatar" style="background:${avatarColor(v.trabajador_nombre)}">${(v.trabajador_nombre || '?').slice(0, 2).toUpperCase()}</div>
          <span style="font-weight:600">${v.trabajador_nombre}</span>
        </div>
      </td>
      <td>${_solicTipoBadge(v.tipo)}</td>
      <td style="font-size:12px">${fechas}</td>
      <td>${dias}</td>
      <td style="max-width:160px;font-size:12px;color:var(--text-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${v.motivo || ''}">
        ${v.motivo || '—'}
      </td>
      <td>${_solicStatusBadge(v.status)}</td>
      <td style="font-size:12px;color:var(--text-muted)">${solEn}</td>
      <td>
        <div class="td-actions">
          ${['solicitada', 'en_proceso', 'en_curso'].includes(v.status) ? `
            <button class="btn btn-success btn-sm btn-icon" title="Aprobar"    onclick="abrirAprobacion('${v.id}')">✅</button>
            <button class="btn btn-danger  btn-sm btn-icon" title="Rechazar"   onclick="gestionarSolicitud('${v.id}','rechazada')">❌</button>
          ` : ''}
          <button class="btn btn-secondary btn-sm btn-icon" title="Ver / Generar PDF" onclick="abrirAprobacion('${v.id}')">📋</button>
          <button class="btn btn-secondary btn-sm btn-icon" title="Cambiar estado" onclick="abrirCambioEstadoSolic('${v.id}')">✏️</button>
        </div>
      </td>
    </tr>`;
  }).join('');
}

// ── Gestionar: aprobar / rechazar / en_curso ───────────────────
async function gestionarSolicitud(id, nuevoStatus) {
  const nota = document.getElementById(`nota-${id}`)?.value.trim() || '';

  showLoading(true);
  const updateData = { status: nuevoStatus };
  if (nota) updateData.aprobado_por = nota; // reutilizamos aprobado_por para la nota

  const { error } = await sb
    .from('vacaciones')
    .update(updateData)
    .eq('id', id);
  showLoading(false);

  if (error) { toast('Error al actualizar: ' + error.message, 'error'); return; }

  const labels = { aprobada: 'Aprobada ✅', rechazada: 'Rechazada ❌', no_aprobada: 'No aprobada ❌', en_proceso: 'En proceso ⏳', en_curso: 'En curso 🔄' };
  toast(`Solicitud ${labels[nuevoStatus] || nuevoStatus}`, 'success');

  // Invalidar cache de vacaciones también (comparten tabla)
  Cache.invalidate('vacaciones');
  Cache.solicitudes = null;

  await renderSolicitudes();
}

// ── Cambio de estado rápido desde tabla "Todas" ────────────────
function abrirCambioEstadoSolic(id) {
  const v = (Cache.solicitudes || []).find(x => x.id === id);
  if (!v) return;

  // Crear modal inline si no existe
  let overlay = document.getElementById('modalCambioEstadoSolic');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'modalCambioEstadoSolic';
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `
      <div class="modal" style="max-width:360px">
        <div class="modal-header">
          <span class="modal-title">✏️ Cambiar estado</span>
          <button class="modal-close" onclick="document.getElementById('modalCambioEstadoSolic').classList.remove('open'); document.body.style.overflow = '';">✕</button>
        </div>
        <div class="modal-body">
          <div style="font-weight:600;margin-bottom:12px" id="csNombre"></div>
          <div class="form-group">
            <label>Nuevo estado</label>
            <select id="csStatus"></select>
          </div>
          <div class="form-group" style="margin-top:12px">
            <label>Nota para el trabajador (opcional)</label>
            <textarea id="csNota" rows="3" placeholder="Ej: Aprobado por gerencia. Coordinar con jefe directo..."></textarea>
          </div>
        </div>
        <div class="modal-footer">
          <button class="btn btn-secondary" onclick="document.getElementById('modalCambioEstadoSolic').classList.remove('open'); document.body.style.overflow = '';">Cancelar</button>
          <button class="btn btn-primary" onclick="_confirmarCambioEstado()">💾 Guardar</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);
  }

  // Siempre reconstruir las opciones con únicamente los 3 estados permitidos
  const sel = document.getElementById('csStatus');
  if (sel) {
    sel.innerHTML = Object.entries(SOLIC_STATUS).map(([k, s]) => `<option value="${k}">${s.icon} ${s.label}</option>`).join('');
  }

  const currentStatus = (v.status === 'solicitada' || v.status === 'en_curso') ? 'en_proceso'
    : (v.status === 'no_aprobada') ? 'rechazada'
      : (v.status === 'finalizada') ? 'aprobada'
        : (v.status || 'en_proceso');

  document.getElementById('csNombre').textContent = `${v.trabajador_nombre} — ${SOLIC_TIPO_LABEL[v.tipo]?.label || v.tipo}`;
  document.getElementById('csStatus').value = currentStatus;
  document.getElementById('csNota').value = v.aprobado_por || '';
  overlay.dataset.solicId = id;
  overlay.classList.add('open');
  document.body.style.overflow = 'hidden';

  overlay.onclick = (e) => {
    if (e.target === overlay) { overlay.classList.remove('open'); document.body.style.overflow = ''; }
  };
}

async function _confirmarCambioEstado() {
  const overlay = document.getElementById('modalCambioEstadoSolic');
  const id = overlay?.dataset.solicId;
  const status = document.getElementById('csStatus').value;
  const nota = document.getElementById('csNota').value.trim();
  if (!id) return;

  showLoading(true);
  const { error } = await sb
    .from('vacaciones')
    .update({ status, aprobado_por: nota || null })
    .eq('id', id);
  showLoading(false);

  if (error) { toast('Error: ' + error.message, 'error'); return; }

  overlay.classList.remove('open');
  document.body.style.overflow = '';
  Cache.invalidate('vacaciones');
  Cache.solicitudes = null;
  toast('Estado actualizado ✅', 'success');
  await renderSolicitudes();
}

// ── Inicialización: badge al arrancar, realtime y auto-refresco ──────
(function _initSolicitudes() {
  async function _refrescarBadgeYVista() {
    try {
      const { data } = await sb
        .from('vacaciones')
        .select('id')
        .in('status', ['solicitada', 'en_proceso', 'en_curso']);
      updateSolicBadge((data || []).length);

      const page = document.getElementById('page-solicitudes');
      if (page && page.classList.contains('active')) {
        Cache.solicitudes = null;
        await renderSolicitudes();
      }
    } catch (_) { }
  }

  // Cargar badge al arrancar
  document.addEventListener('DOMContentLoaded', _refrescarBadgeYVista);

  // Auto-refrescar cuando el usuario vuelve a la pestaña
  window.addEventListener('focus', _refrescarBadgeYVista);

  // Polling cada 20 segundos por si Realtime no está activo en Postgres
  setInterval(_refrescarBadgeYVista, 20000);

  // Suscripción Realtime: actualizar en vivo cuando llegan nuevas solicitudes
  sb.channel('solicitudes-realtime')
    .on('postgres_changes', {
      event: '*',
      schema: 'public',
      table: 'vacaciones',
    }, async () => {
      await _refrescarBadgeYVista();
    })
    .subscribe();
})();


// ═══════════════════════════════════════════════════════════════
// APROBACIÓN DE VACACIONES — Formulario oficial
// ═══════════════════════════════════════════════════════════════

// ── Helpers de formato de fecha ────────────────────────────────
function _fmtDateInput(d) {
  // Convierte 'YYYY-MM-DD' o Date a 'YYYY-MM-DD' para input[type=date]
  if (!d) return '';
  if (d instanceof Date) {
    return d.toISOString().split('T')[0];
  }
  return String(d).split('T')[0];
}

function _splitNombre(nombreCompleto) {
  // Intenta separar nombre(s) y apellido(s) heurísticamente
  // Asume que los 2 últimos tokens son apellidos
  const parts = (nombreCompleto || '').trim().split(/\s+/);
  if (parts.length <= 1) return { nombres: nombreCompleto || '', apellidos: '' };
  if (parts.length === 2) return { nombres: parts[0], apellidos: parts[1] };
  // 3+ palabras: últimas 2 como apellidos
  const apellidos = parts.slice(-2).join(' ');
  const nombres = parts.slice(0, -2).join(' ');
  return { nombres, apellidos };
}

// ── Abrir modal de aprobación ──────────────────────────────────
async function abrirAprobacion(id) {
  // Buscar en cache o cargar
  let v = (Cache.vacaciones || []).find(x => x.id === id)
    || (Cache.solicitudes || []).find(x => x.id === id);

  if (!v) {
    showLoading(true);
    const { data } = await sb.from('vacaciones').select('*').eq('id', id).single();
    showLoading(false);
    if (!data) return toast('No se encontró la solicitud', 'error');
    v = data;
  }

  // Buscar datos del trabajador para ciudad y cédula
  const trabajador = (Cache.trabajadores || []).find(t => t.id === v.trabajador_id) || {};

  // Separar nombre en nombres y apellidos
  const { nombres, apellidos } = _splitNombre(v.trabajador_nombre);

  // Poblar campos de solo lectura
  document.getElementById('aprobVacId').value = v.id;
  document.getElementById('aprobVacCiudad').textContent = trabajador.ciudad || '—';
  document.getElementById('aprobVacNombres').textContent = nombres || '—';
  document.getElementById('aprobVacApellidos').textContent = apellidos || '—';
  document.getElementById('aprobVacCedula').textContent = trabajador.cedula || v.cedula || '—';
  document.getElementById('aprobVacCargo').textContent = trabajador.cargo || v.cargo || '—';

  // Subtitle
  const VAC_TIPO_MAP = {
    vacaciones: 'Vacaciones',
    licencia_remunerada: 'Licencia Remunerada',
    licencia_no_remunerada: 'Licencia No Remunerada',
    permiso: 'Permiso',
    calamidad: 'Calamidad',
    otro: 'Otro',
  };
  const sub = document.getElementById('aprobVacSubtitle');
  if (sub) sub.textContent = VAC_TIPO_MAP[v.tipo] || v.tipo || '';

  // Poblar inputs editables con datos ya guardados o valores por defecto
  const hoy = _fmtDateInput(new Date());

  document.getElementById('aprobFechaSolicitud').value = _fmtDateInput(v.fecha_solicitud) || _fmtDateInput(v.created_at) || hoy;
  document.getElementById('aprobFechaAprobacion').value = _fmtDateInput(v.fecha_aprobacion) || hoy;
  document.getElementById('aprobDiasSolicitados').value = (v.dias_solicitados != null ? v.dias_solicitados : (v.dias != null ? v.dias : ''));
  document.getElementById('aprobDiasCalendario').value = (v.dias_calendario != null ? v.dias_calendario : '');
  document.getElementById('aprobFechaInicio').value = _fmtDateInput(v.fecha_inicio);
  document.getElementById('aprobPeriodoInicio').value = _fmtDateInput(v.periodo_inicio) || '';
  document.getElementById('aprobPeriodoFin').value = _fmtDateInput(v.periodo_fin) || '';
  document.getElementById('aprobFirmaColab').value = v.firma_colaborador || v.trabajador_nombre || '';
  document.getElementById('aprobDiasDinero').value = (v.dias_dinero != null ? v.dias_dinero : 0);
  document.getElementById('aprobDiasHabAprobados').value = (v.dias_habiles_aprobados != null ? v.dias_habiles_aprobados : (v.dias != null ? v.dias : ''));
  document.getElementById('aprobFirmaJefe').value = v.firma_jefe || v.aprobado_por || '';
  document.getElementById('aprobFechaReintegro').value = _fmtDateInput(v.fecha_reintegro) || '';
  document.getElementById('aprobFechaInicioDefinitiva').value = _fmtDateInput(v.fecha_inicio_definitiva) || _fmtDateInput(v.fecha_inicio) || '';

  // Espejo de días hábiles aprobados y fecha reintegro (fila 5)
  _actualizarEspejos();

  document.getElementById('aprobVacStatus').value = v.status === 'aprobada' ? 'aprobada' : 'aprobada';
  const notaTarjeta = document.getElementById(`nota-${v.id}`)?.value?.trim();
  const obsFinal = v.observaciones || notaTarjeta || (v.motivo ? `Motivo: ${v.motivo}` : '') || '';
  document.getElementById('aprobVacObs').value = obsFinal;

  // Listeners para el espejo en tiempo real
  ['aprobDiasHabAprobados', 'aprobFechaReintegro'].forEach(elId => {
    const el = document.getElementById(elId);
    if (el) {
      el.oninput = _actualizarEspejos;
      el.onchange = _actualizarEspejos;
    }
  });

  openModal('modalAprobarVac');
}

// ── Actualizar los campos espejo de la fila 5 ─────────────────
function _actualizarEspejos() {
  const dias = document.getElementById('aprobDiasHabAprobados')?.value || '—';
  const reintegro = document.getElementById('aprobFechaReintegro')?.value;

  const elDias = document.getElementById('aprobDiasHabAprobadosRepeat');
  const elRei = document.getElementById('aprobFechaReintegroRepeat');

  if (elDias) elDias.textContent = dias || '—';
  if (elRei) elRei.textContent = reintegro
    ? new Date(reintegro + 'T12:00:00').toLocaleDateString('es-CO', { day: '2-digit', month: '2-digit', year: 'numeric' })
    : '—';
}

// ── Guardar aprobación ─────────────────────────────────────────
async function guardarAprobacion() {
  const id = document.getElementById('aprobVacId').value;
  if (!id) return toast('Error: sin ID de solicitud', 'error');

  const n = (sel) => document.getElementById(sel)?.value || null;

  const row = {
    status: n('aprobVacStatus') || 'aprobada',
    observaciones: n('aprobVacObs'),
    fecha_solicitud: n('aprobFechaSolicitud') || null,
    fecha_aprobacion: n('aprobFechaAprobacion') || null,
    dias_solicitados: n('aprobDiasSolicitados') ? parseInt(n('aprobDiasSolicitados')) : null,
    dias_calendario: n('aprobDiasCalendario') ? parseInt(n('aprobDiasCalendario')) : null,
    fecha_inicio: n('aprobFechaInicio') || null,
    periodo_inicio: n('aprobPeriodoInicio') || null,
    periodo_fin: n('aprobPeriodoFin') || null,
    firma_colaborador: n('aprobFirmaColab') || null,
    dias_dinero: n('aprobDiasDinero') ? parseInt(n('aprobDiasDinero')) : 0,
    dias_habiles_aprobados: n('aprobDiasHabAprobados') ? parseInt(n('aprobDiasHabAprobados')) : null,
    firma_jefe: n('aprobFirmaJefe') || null,
    fecha_reintegro: n('aprobFechaReintegro') || null,
    fecha_inicio_definitiva: n('aprobFechaInicioDefinitiva') || null,
    aprobado_por: n('aprobFirmaJefe') || null,
  };

  // Eliminar nulls, strings vacíos y undefined para no tocar columnas que no cambian
  // NUNCA enviar 'dias' porque es columna generada (GENERATED ALWAYS AS)
  Object.keys(row).forEach(k => {
    if (row[k] === null || row[k] === undefined || row[k] === '') delete row[k];
  });

  showLoading(true);
  console.log('guardarAprobacion → row:', JSON.stringify(row, null, 2));
  const { data: result, error: updateError } = await sb
    .from('vacaciones')
    .update(row)
    .eq('id', id)
    .select()
    .single();
  showLoading(false);

  if (updateError) {
    console.error('guardarAprobacion error:', updateError);

    // Si el error es por columna inexistente, intentar con solo los campos base
    if (updateError.message && updateError.message.includes('column')) {
      toast(`⚠️ Faltan columnas en la BD. Ejecuta migration_aprobacion_vac.sql en Supabase primero.\n\nError: ${updateError.message}`, 'warning', 10000);
    } else {
      toast(`❌ Error al guardar: ${updateError.message}`, 'error', 8000);
    }
    return;
  }

  toast('✅ Aprobación guardada correctamente', 'success', 4000);
  closeModal('modalAprobarVac');
  Cache.invalidate('vacaciones');
  Cache.solicitudes = null;
  await renderSolicitudes();
  // Si el módulo de vacaciones está abierto, refrescar también
  const pageVac = document.getElementById('page-vacaciones');
  if (pageVac && pageVac.classList.contains('active')) await renderVacaciones();
}

// ═══════════════════════════════════════════════════════════════
// GENERADOR DE PDF — Solicitud de Vacaciones
// Abre una ventana con HTML/CSS puro y lanza window.print()
// El usuario elige "Guardar como PDF" en el diálogo del navegador.
// ═══════════════════════════════════════════════════════════════
function generarPDFVacaciones() {

  const v = (id) => document.getElementById(id)?.value?.trim() || '';
  const tx = (id) => document.getElementById(id)?.textContent?.trim() || '';

  const ciudad = tx('aprobVacCiudad');
  const nombres = tx('aprobVacNombres');
  const apellidos = tx('aprobVacApellidos');
  const cedula = tx('aprobVacCedula');
  const cargo = tx('aprobVacCargo');
  const tipoDoc = document.getElementById('aprobVacSubtitle')?.textContent?.trim() || 'Vacaciones';

  const fmtD = (val) => {
    if (!val) return '&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;';
    const d = new Date(val + 'T12:00:00');
    return d.toLocaleDateString('es-CO', { day: '2-digit', month: '2-digit', year: 'numeric' });
  };

  const fechaSolic = fmtD(v('aprobFechaSolicitud'));
  const fechaAprob = fmtD(v('aprobFechaAprobacion'));
  const diasHabSol = v('aprobDiasSolicitados') || '&mdash;';
  const diasCal = v('aprobDiasCalendario') || '&mdash;';
  const fechaInicio = fmtD(v('aprobFechaInicio'));
  const periodoIni = fmtD(v('aprobPeriodoInicio'));
  const periodoFin = fmtD(v('aprobPeriodoFin'));
  const firmaColab = v('aprobFirmaColab') || '&nbsp;';
  const diasDinero = v('aprobDiasDinero') || '0';
  const diasHabAprob = v('aprobDiasHabAprobados') || '&mdash;';
  const firmaJefe = v('aprobFirmaJefe') || '&nbsp;';
  const fechaReint = fmtD(v('aprobFechaReintegro'));
  const fechaIniDef = fmtD(v('aprobFechaInicioDefinitiva'));
  const obs = v('aprobVacObs');

  const logoUrl = location.origin + (location.pathname.replace(/\/[^/]*$/, '/')) + 'icons/logo_tym.png';

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<title>Solicitud de ${tipoDoc} — ${nombres} ${apellidos}</title>
<style>
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap');
  *{box-sizing:border-box;margin:0;padding:0}
  body{
    font-family:'Inter',Arial,sans-serif;
    font-size:10.5px;color:#1a1a2e;
    background:#fff;
    padding:28px 32px;
    line-height:1.4;
  }

  /* ── Encabezado ── */
  .hdr{
    display:flex;align-items:center;
    background:linear-gradient(135deg,#1a3a5c 0%,#1a5c99 60%,#2a8a6e 100%);
    border-radius:12px;
    padding:16px 22px;
    margin-bottom:20px;
    gap:18px;
    color:#fff;
  }
  .hdr img{
    width:64px;height:64px;
    object-fit:contain;
    background:#fff;
    border-radius:10px;
    padding:4px;
    flex-shrink:0;
  }
  .hdr-centro{flex:1;text-align:center}
  .hdr-empresa{font-size:15px;font-weight:900;letter-spacing:.5px;text-transform:uppercase;margin-bottom:3px}
  .hdr-nit{font-size:11px;font-weight:500;opacity:.85;margin-bottom:6px}
  .hdr-doc{
    display:inline-block;
    background:rgba(255,255,255,0.2);
    border:1px solid rgba(255,255,255,0.35);
    border-radius:20px;
    padding:4px 16px;
    font-size:12px;font-weight:700;
    letter-spacing:1px;text-transform:uppercase;
  }
  .hdr-fecha{font-size:10px;opacity:.75;margin-top:4px}

  /* ── Secciones ── */
  .seccion{margin-bottom:14px}
  .sec-titulo{
    font-size:9px;font-weight:800;text-transform:uppercase;
    letter-spacing:1.2px;color:#1a5c99;
    border-bottom:2px solid #1a5c99;
    padding-bottom:4px;margin-bottom:10px;
  }

  /* ── Grid de campos ── */
  .campos{display:grid;gap:8px}
  .campos-4{grid-template-columns:repeat(4,1fr)}
  .campos-3{grid-template-columns:2fr 1fr 1fr}
  .campos-2{grid-template-columns:1fr 1fr}
  .campo{
    background:#f4f8fc;
    border:1px solid #d0e4f4;
    border-radius:8px;
    padding:8px 12px;
  }
  .campo-lbl{
    font-size:8.5px;font-weight:700;
    text-transform:uppercase;letter-spacing:.7px;
    color:#6b8aaa;margin-bottom:3px;
  }
  .campo-val{
    font-size:12px;font-weight:700;color:#1a1a2e;
    min-height:16px;
  }
  .campo-val.big{
    font-size:26px;font-weight:900;color:#1a5c99;
    text-align:center;line-height:1;
  }
  .campo-val.big-green{
    font-size:26px;font-weight:900;color:#2a7a5c;
    text-align:center;line-height:1;
  }
  .campo.accent{
    background:linear-gradient(135deg,#eaf4ff,#e0f2f7);
    border-color:#1a5c99;
  }
  .campo.accent-green{
    background:linear-gradient(135deg,#e8f8f0,#e0f7f2);
    border-color:#2a7a5c;
  }

  /* ── Separador de sección aprobación ── */
  .sep-aprob{
    background:linear-gradient(90deg,#1a5c99,#2a7a5c);
    color:#fff;font-size:9px;font-weight:800;
    text-transform:uppercase;letter-spacing:1.2px;
    padding:6px 14px;border-radius:6px;
    margin:16px 0 12px;
    display:flex;align-items:center;gap:8px;
  }

  /* ── Firmas ── */
  .firmas{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-top:20px}
  .firma-card{
    border:1px solid #d0e4f4;
    border-radius:10px;
    overflow:hidden;
  }
  .firma-header{
    background:linear-gradient(135deg,#1a3a5c,#1a5c99);
    color:#fff;font-size:9px;font-weight:800;
    text-transform:uppercase;letter-spacing:.8px;
    padding:7px 12px;
  }
  .firma-body{
    padding:10px 12px;
    min-height:75px;
    display:flex;flex-direction:column;justify-content:space-between;
    background:#fafcff;
  }
  .firma-nombre{
    font-size:11px;font-weight:700;color:#1a1a2e;min-height:16px;
  }
  .firma-linea{
    border-bottom:1.5px solid #b0c8e4;
    margin:20px 0 6px;
  }
  .firma-pie{
    font-size:8.5px;color:#8aa0bc;text-align:center;
  }

  /* ── Pie de página ── */
  .doc-pie{
    margin-top:20px;
    display:flex;align-items:center;justify-content:space-between;
    border-top:1px solid #d0e4f4;
    padding-top:10px;
    font-size:9px;color:#8aa0bc;
  }
  .doc-pie-logo{width:22px;height:22px;object-fit:contain;opacity:.4}
  .doc-numero{
    font-size:9px;color:#8aa0bc;
  }

  @media print{
    body{padding:10px 14px}
    @page{margin:.8cm;size:letter portrait}
  }
</style>
</head>
<body>

<!-- ── Encabezado empresa ── -->
<div class="hdr">
  <img src="${logoUrl}" alt="Logo" onerror="this.style.display='none'">
  <div class="hdr-centro">
    <div class="hdr-empresa">Tiendas y Marcas Eje Cafetero</div>
    <div class="hdr-nit">NIT 900.973.932-9</div>
    <div class="hdr-doc">Solicitud de ${tipoDoc}</div>
  </div>
</div>

<!-- ── Datos del colaborador ── -->
<div class="seccion">
  <div class="sec-titulo">👤 Datos del colaborador</div>
  <div class="campos campos-4">
    <div class="campo">
      <div class="campo-lbl">Ciudad</div>
      <div class="campo-val">${ciudad}</div>
    </div>
    <div class="campo">
      <div class="campo-lbl">Nombre(s)</div>
      <div class="campo-val">${nombres}</div>
    </div>
    <div class="campo">
      <div class="campo-lbl">Apellido(s)</div>
      <div class="campo-val">${apellidos}</div>
    </div>
    <div class="campo">
      <div class="campo-lbl">Identificación</div>
      <div class="campo-val">${cedula}</div>
    </div>
  </div>
  <div class="campos campos-3" style="margin-top:8px">
    <div class="campo">
      <div class="campo-lbl">Cargo</div>
      <div class="campo-val">${cargo}</div>
    </div>
    <div class="campo">
      <div class="campo-lbl">Fecha de solicitud</div>
      <div class="campo-val">${fechaSolic}</div>
    </div>
    <div class="campo">
      <div class="campo-lbl">Fecha de aprobación</div>
      <div class="campo-val">${fechaAprob}</div>
    </div>
  </div>
</div>

<!-- ── Solicitud ── -->
<div class="seccion">
  <div class="sec-titulo">📅 Solicitud de vacaciones</div>
  <div class="campos" style="grid-template-columns:90px 90px 1fr 1fr">
    <div class="campo accent">
      <div class="campo-lbl">Días hábiles solicitados</div>
      <div class="campo-val big">${diasHabSol}</div>
    </div>
    <div class="campo accent">
      <div class="campo-lbl">Días calendario</div>
      <div class="campo-val big">${diasCal}</div>
    </div>
    <div class="campo">
      <div class="campo-lbl">Fecha inicio de vacaciones</div>
      <div class="campo-val">${fechaInicio}</div>
    </div>
    <div class="campo">
      <div class="campo-lbl">Período</div>
      <div class="campo-val">${periodoIni} &ndash; ${periodoFin}</div>
    </div>
  </div>
</div>

<!-- ── Aprobación ── -->
<div class="sep-aprob">
  <span>✅</span> Sección de aprobación
</div>

<div class="seccion">
  <div class="campos" style="grid-template-columns:100px 110px 1fr 140px">
    <div class="campo">
      <div class="campo-lbl">Solicitud días en dinero</div>
      <div class="campo-val big" style="font-size:22px">${diasDinero}</div>
    </div>
    <div class="campo accent-green">
      <div class="campo-lbl">Días hábiles aprobados</div>
      <div class="campo-val big-green">${diasHabAprob}</div>
    </div>
    <div class="campo">
      <div class="campo-lbl">Fecha de inicio definitiva</div>
      <div class="campo-val">${fechaIniDef}</div>
    </div>
    <div class="campo">
      <div class="campo-lbl">Fecha de reintegro</div>
      <div class="campo-val">${fechaReint}</div>
    </div>
  </div>
</div>

<!-- ── Observaciones ── -->
<div class="seccion" style="margin-top:10px">
  <div class="sec-titulo">📝 Observaciones</div>
  <div class="campo" style="background:#fafcff;border:1px solid #d0e4f4;padding:8px 12px;border-radius:8px">
    <div style="font-size:10.5px;font-weight:500;color:#1a1a2e;line-height:1.45;min-height:18px;white-space:pre-wrap">${obs || 'Sin observaciones adicionales.'}</div>
  </div>
</div>

<!-- ── Firmas ── -->
<div class="firmas">
  <div class="firma-card">
    <div class="firma-header">✍️ Firma del colaborador</div>
    <div class="firma-body">
      <div class="firma-nombre">${firmaColab}</div>
      <div>
        <div class="firma-linea"></div>
        <div class="firma-pie">Firma y nombre</div>
      </div>
    </div>
  </div>
  <div class="firma-card">
    <div class="firma-header">✍️ Firma del jefe inmediato</div>
    <div class="firma-body">
      <div class="firma-nombre">${firmaJefe}</div>
      <div>
        <div class="firma-linea"></div>
        <div class="firma-pie">Firma y nombre</div>
      </div>
    </div>
  </div>
  <div class="firma-card">
    <div class="firma-header">🏢 Gestión Humana</div>
    <div class="firma-body">
      <div class="firma-nombre">&nbsp;</div>
      <div>
        <div class="firma-linea"></div>
        <div class="firma-pie">Sello y firma</div>
      </div>
    </div>
  </div>
</div>

<!-- ── Pie ── -->
<div class="doc-pie">
  <img class="doc-pie-logo" src="${logoUrl}" alt="" onerror="this.style.display='none'">
  <span>Tiendas y Marcas Eje Cafetero &nbsp;·&nbsp; NIT 900.973.932-9 &nbsp;·&nbsp; Documento generado por GH Pro</span>
  <span class="doc-numero">Fecha impresión: ${new Date().toLocaleDateString('es-CO')}</span>
</div>

<script>window.onload=function(){window.print()};<\/script>
</body></html>`;

  const win = window.open('', '_blank', 'width=900,height=720');
  if (!win) {
    toast('Permite las ventanas emergentes de este sitio para generar el PDF.', 'warning', 6000);
    return;
  }
  win.document.write(html);
  win.document.close();
}

// ═══════════════════════════════════════════════════════════════
// GENERADOR DE PDF — ACTA DE ENTREGA DE DOTACIÓN Y EPP
// Genera e imprime un acta corporativa formal con logo, datos del
// trabajador, responsable, tabla de prendas, compromiso y firmas con huella.
// ═══════════════════════════════════════════════════════════════

function _iconoPrendaEntrega(nombre) {
  const n = (nombre || '').toLowerCase();
  if (n.includes('camisa') || n.includes('polo') || n.includes('oxford') || n.includes('camiseta')) return '👕';
  if (n.includes('pantalon') || n.includes('jean') || n.includes('drill')) return '👖';
  if (n.includes('chaqueta') || n.includes('chaleco') || n.includes('buzo') || n.includes('impermeable')) return '🧥';
  if (n.includes('bota') || n.includes('calzado') || n.includes('zapato')) return '🥾';
  if (n.includes('casco') || n.includes('guante') || n.includes('gorra') || n.includes('monogafa') || n.includes('tapaoído') || n.includes('epp')) return '⛑️';
  return '📦';
}

async function generarActaEntregaPDF(datos) {
  if (!datos) return;

  // Asegurar caché de trabajadores para datos completos (cédula, cargo, ciudad, etc.)
  if (!Cache.trabajadores || !Cache.trabajadores.length) {
    try {
      Cache.trabajadores = await Trabajadores.getAll();
    } catch (e) {
      console.warn('[generarActaEntregaPDF] No se pudieron cargar trabajadores:', e);
    }
  }

  const listaTrabajadores = Cache.trabajadores || [];
  const trabId = datos.trabajadorId || '';
  const trabNom = (datos.trabajadorNombre || '').trim().toLowerCase();

  const trabajador = listaTrabajadores.find(t =>
    (trabId && t.id === trabId) ||
    (t.nombre && t.nombre.trim().toLowerCase() === trabNom)
  ) || {};

  const nombreTrabajador = trabajador.nombre || datos.trabajadorNombre || 'Colaborador';
  const cedulaTrabajador = trabajador.cedula || '—';
  const cargoTrabajador = trabajador.cargo || '—';
  const ciudadTrabajador = trabajador.ciudad || '—';
  const marcaTrabajador = trabajador.marca || trabajador.unidad_organizacional || '—';
  const empresaTrabajador = (trabajador.empresa || '').toUpperCase();
  const ingresoTrabajador = trabajador.fecha_ingreso ? fmtDate(trabajador.fecha_ingreso) : '—';
  const telefonoTrabajador = trabajador.telefono || '—';

  const entregadoPor = (datos.entregadoPor && datos.entregadoPor !== '—') ? datos.entregadoPor : 'Gestión Humana';
  const obsEntrega = datos.obs || 'Entrega regular de dotación de trabajo en óptimas condiciones.';
  const fechaRaw = datos.fecha || today();

  let fechaFormateada = fechaRaw;
  try {
    const d = new Date(fechaRaw + 'T12:00:00');
    fechaFormateada = d.toLocaleDateString('es-CO', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    fechaFormateada = fechaFormateada.charAt(0).toUpperCase() + fechaFormateada.slice(1);
  } catch (e) {
    fechaFormateada = fechaRaw;
  }

  // Consecutivo único institucional
  const numCed = (cedulaTrabajador || '0000').replace(/[^0-9]/g, '').slice(-4) || '0001';
  const numFmt = fechaRaw.replace(/[^0-9]/g, '') || '2026';
  const consecutivo = `ACT-DOT-${numFmt}-${numCed}`;

  // Normalizar prendas
  const rawItems = Array.isArray(datos.items) && datos.items.length ? datos.items : [];
  let totalUnidades = 0;

  const itemsProcesados = rawItems.map((it, idx) => {
    const cant = parseInt(it.cantidad) || 1;
    totalUnidades += cant;
    const desc = it.articulo_nombre || it.referencia || 'Prenda de Dotación';
    const icono = it.icono || _iconoPrendaEntrega(desc);
    const talla = it.talla || '—';
    return {
      index: idx + 1,
      icono,
      descripcion: desc,
      talla,
      cantidad: cant,
      estado: 'Nuevo / Conforme'
    };
  });

  // ── Branding condicional por marca ──────────────────────────
  const esTAT = empresaTrabajador === 'TAT';
  const esFamilia = esTAT || (marcaTrabajador || '').toUpperCase().includes('FAMILIA');
  const _baseUrl = location.origin + (location.pathname.replace(/\/[^/]*$/, '/'));

  const logoUrl       = esFamilia ? _baseUrl + 'icons/logo_tat.jpg'                  : _baseUrl + 'icons/logo_tym.png';
  const empresaNombre = esFamilia ? 'T.A.T. Distribuciones del Eje Cafetero'         : 'Tiendas y Marcas Eje Cafetero S.A.S.';
  const empresaNit    = esFamilia ? 'NIT 901.568.117-1'                               : 'NIT 900.973.932-9';
  const logoAlt       = esFamilia ? 'Logo T.A.T.'                                    : 'Logo Tiendas y Marcas';
  const docCodigo     = esFamilia ? 'FOR-SST-008'                                    : 'FOR-SST-024';
  const docVersion    = esFamilia ? '3'                                               : '4';
  const docFechaVer   = '10/10/2023';
  const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<title>Acta de Entrega de Dotación — ${nombreTrabajador}</title>
<style>
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap');
  *{box-sizing:border-box;margin:0;padding:0}
  body{
    font-family:'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;
    font-size:10.5px;
    color:#1e293b;
    background:#e2e8f0;
    padding:0;
    margin:0;
    line-height:1.45;
    -webkit-print-color-adjust:exact;
    print-color-adjust:exact;
  }

  /* ── Barra de acciones en pantalla ── */
  .preview-bar{
    position:sticky;
    top:0;
    z-index:9999;
    background:#0f172a;
    color:#fff;
    padding:12px 24px;
    display:flex;
    align-items:center;
    justify-content:space-between;
    box-shadow:0 4px 12px rgba(0,0,0,0.25);
    border-bottom:1px solid rgba(255,255,255,0.1);
  }
  .preview-bar-left{
    display:flex;
    align-items:center;
    gap:12px;
  }
  .preview-bar-badge{
    background:linear-gradient(135deg,#1a5c99,#2a8a6e);
    color:#fff;
    padding:4px 10px;
    border-radius:6px;
    font-size:11px;
    font-weight:700;
    letter-spacing:.5px;
    text-transform:uppercase;
  }
  .preview-bar-title{
    font-size:13px;
    font-weight:600;
    color:#f8fafc;
  }
  .preview-bar-actions{
    display:flex;
    align-items:center;
    gap:10px;
  }
  .btn-print{
    background:linear-gradient(135deg,#2563eb,#1d4ed8);
    color:#fff;
    border:none;
    padding:8px 18px;
    border-radius:8px;
    font-weight:700;
    font-size:12px;
    cursor:pointer;
    display:inline-flex;
    align-items:center;
    gap:6px;
    box-shadow:0 2px 6px rgba(37,99,235,0.35);
    transition:all .15s ease;
  }
  .btn-print:hover{
    background:linear-gradient(135deg,#1d4ed8,#1e40af);
    transform:translateY(-1px);
  }
  .btn-close{
    background:rgba(255,255,255,0.12);
    color:#e2e8f0;
    border:1px solid rgba(255,255,255,0.2);
    padding:8px 14px;
    border-radius:8px;
    font-weight:600;
    font-size:12px;
    cursor:pointer;
    transition:all .15s ease;
  }
  .btn-close:hover{
    background:rgba(255,255,255,0.2);
    color:#fff;
  }

  /* ── Contenedor de la hoja ── */
  .hoja{
    width:215.9mm;
    min-height:279.4mm;
    margin:20px auto;
    background:#fff;
    padding:16px 24px;
    box-shadow:0 8px 30px rgba(0,0,0,0.12);
    border-radius:4px;
    position:relative;
  }

  /* ── Encabezado Corporativo ── */
  .hdr{
    display:flex;
    align-items:center;
    background:linear-gradient(135deg,#1a3a5c 0%,#1a5c99 55%,#2a8a6e 100%);
    border-radius:12px;
    padding:10px 16px;
    margin-bottom:10px;
    gap:16px;
    color:#fff;
  }
  .hdr-logo-box{
    width:56px;
    height:56px;
    background:#fff;
    border-radius:10px;
    padding:5px;
    display:flex;
    align-items:center;
    justify-content:center;
    flex-shrink:0;
    box-shadow:0 4px 10px rgba(0,0,0,0.15);
  }
  .hdr-logo-box img{
    width:100%;
    height:100%;
    object-fit:contain;
  }
  .hdr-centro{
    flex:1;
    text-align:center;
  }
  .hdr-empresa{
    font-size:16px;
    font-weight:900;
    letter-spacing:.6px;
    text-transform:uppercase;
    margin-bottom:2px;
    text-shadow:0 1px 2px rgba(0,0,0,0.2);
  }
  .hdr-nit{
    font-size:11px;
    font-weight:500;
    opacity:.9;
    margin-bottom:6px;
  }
  .hdr-doc{
    display:inline-block;
    background:rgba(255,255,255,0.22);
    border:1px solid rgba(255,255,255,0.4);
    border-radius:20px;
    padding:4px 18px;
    font-size:12px;
    font-weight:800;
    letter-spacing:1px;
    text-transform:uppercase;
  }
  .hdr-subdoc{
    font-size:9.5px;
    opacity:.85;
    margin-top:4px;
  }
  .hdr-doc-tag{
    flex-shrink:0;
    background:#ffffff;
    border:1px solid #d0e4f4;
    border-radius:10px;
    overflow:hidden;
    box-shadow:0 3px 10px rgba(0,0,0,0.12);
    min-width:175px;
  }
  .tag-row{
    display:flex;
    justify-content:space-between;
    align-items:center;
    padding:4px 11px;
    border-bottom:1px solid #edf2f7;
    font-size:9px;
  }
  .tag-row:last-child{
    border-bottom:none;
  }
  .tag-row.shaded{
    background:#f8fafc;
  }
  .tag-lbl{
    font-weight:700;
    color:#64748b;
    font-size:8px;
    text-transform:uppercase;
    letter-spacing:.4px;
  }
  .tag-val{
    font-weight:800;
    color:#1a3a5c;
    font-size:9.5px;
  }

  /* ── Secciones ── */
  .seccion{
    margin-bottom:8px;
  }
  .sec-header{
    display:flex;
    align-items:center;
    justify-content:space-between;
    border-bottom:2px solid #1a5c99;
    padding-bottom:3px;
    margin-bottom:8px;
  }
  .sec-titulo{
    font-size:9.5px;
    font-weight:800;
    text-transform:uppercase;
    letter-spacing:1px;
    color:#1a5c99;
    display:flex;
    align-items:center;
    gap:6px;
  }
  .sec-badge{
    font-size:8.5px;
    font-weight:700;
    background:#e0f2fe;
    color:#0369a1;
    padding:2px 8px;
    border-radius:12px;
  }

  /* ── Grids de Datos ── */
  .campos-grid{
    display:grid;
    gap:6px;
  }
  .grid-4{ grid-template-columns:repeat(4,1fr); }
  .grid-3{ grid-template-columns:repeat(3,1fr); }
  .grid-2{ grid-template-columns:1fr 1fr; }

  .campo{
    background:#f8fafc;
    border:1px solid #cbd5e1;
    border-radius:6px;
    padding:6px 10px;
  }
  .campo-lbl{
    font-size:8px;
    font-weight:700;
    text-transform:uppercase;
    letter-spacing:.6px;
    color:#64748b;
    margin-bottom:2px;
  }
  .campo-val{
    font-size:11px;
    font-weight:700;
    color:#0f172a;
    min-height:14px;
    word-break:break-word;
  }
  .campo-val.accent{
    color:#1a5c99;
  }

  /* ── Tabla de Prendas ── */
  .tabla-prendas{
    width:100%;
    border-collapse:collapse;
    margin-top:4px;
    font-size:10px;
    border-radius:8px;
    overflow:hidden;
    border:1px solid #cbd5e1;
  }
  .tabla-prendas thead th{
    background:#1a3a5c;
    color:#fff;
    padding:7px 10px;
    text-align:left;
    font-weight:800;
    font-size:8.5px;
    text-transform:uppercase;
    letter-spacing:.7px;
    border-right:1px solid rgba(255,255,255,0.12);
  }
  .tabla-prendas thead th:last-child{
    border-right:none;
  }
  .tabla-prendas tbody td{
    padding:7px 10px;
    border-bottom:1px solid #e2e8f0;
    border-right:1px solid #e2e8f0;
    vertical-align:middle;
  }
  .tabla-prendas tbody td:last-child{
    border-right:none;
  }
  .tabla-prendas tbody tr:nth-child(even){
    background:#f8fafc;
  }
  .badge-talla{
    display:inline-block;
    background:#eff6ff;
    color:#1d4ed8;
    border:1px solid #bfdbfe;
    font-weight:800;
    font-size:10px;
    padding:2px 8px;
    border-radius:4px;
    text-align:center;
  }
  .badge-cant{
    display:inline-block;
    background:#dcfce7;
    color:#15803d;
    border:1px solid #bbf7d0;
    font-weight:900;
    font-size:11px;
    padding:2px 10px;
    border-radius:4px;
    text-align:center;
  }
  .badge-estado{
    display:inline-block;
    background:#f1f5f9;
    color:#334155;
    font-weight:600;
    font-size:8.5px;
    padding:2px 6px;
    border-radius:4px;
  }
  .tabla-prendas tfoot td{
    background:#f1f5f9;
    padding:8px 10px;
    font-weight:800;
    border-top:2px solid #cbd5e1;
  }

  /* ── Cláusula Legal CST ── */
  .clausula-box{
    background:#f8fafc;
    border:1px solid #cbd5e1;
    border-left:4px solid #1a5c99;
    border-radius:6px;
    padding:8px 12px;
    font-size:8.5px;
    color:#334155;
    text-align:justify;
    line-height:1.45;
  }
  .clausula-box p{
    margin-bottom:4px;
  }
  .clausula-box p:last-child{
    margin-bottom:0;
  }
  .clausula-box strong{
    color:#0f172a;
  }

  /* ── Sección de Firma del Trabajador ── */
  .firmas-container{
    margin-top:8px;
    display:flex;
    justify-content:center;
  }
  .firma-card{
    border:1px solid #cbd5e1;
    border-radius:8px;
    overflow:hidden;
    background:#fff;
    width:100%;
    max-width:440px;
    box-shadow:0 1px 3px rgba(0,0,0,0.05);
  }
  .firma-card-header{
    background:linear-gradient(135deg,#1a3a5c,#1a5c99);
    color:#fff;
    font-size:9px;
    font-weight:800;
    text-transform:uppercase;
    letter-spacing:.6px;
    padding:7px 12px;
    text-align:center;
  }
  .firma-card-body{
    padding:16px 24px 14px;
    background:#fafcff;
    text-align:center;
  }
  .firma-espacio{
    height:32px;
  }
  .firma-linea{
    border-bottom:1.5px solid #475569;
    margin-bottom:6px;
  }
  .firma-nombre-tit{
    font-size:11px;
    font-weight:800;
    color:#0f172a;
    line-height:1.3;
  }
  .firma-subtit{
    font-size:9px;
    color:#64748b;
    line-height:1.3;
  }

  /* ── Pie de documento ── */
  .doc-pie{
    margin-top:8px;
    display:flex;
    align-items:center;
    justify-content:space-between;
    border-top:1px solid #cbd5e1;
    padding-top:8px;
    font-size:8.5px;
    color:#64748b;
  }
  .doc-pie-logo{
    width:20px;
    height:20px;
    object-fit:contain;
    opacity:.5;
  }

  /* ── Reglas de Impresión ── */
  @media print{
    body{
      background:#fff;
      padding:0;
    }
    .preview-bar{
      display:none !important;
    }
    .hoja{
      width:100%;
      min-height:auto;
      margin:0;
      padding:0;
      box-shadow:none;
      border-radius:0;
    }
    .seccion, .firmas-grid, .tabla-prendas, .hdr{
      page-break-inside:avoid;
    }
    @page{
      size:letter portrait;
      margin:8mm 10mm 8mm 10mm;
    }
  }
</style>
</head>
<body>

<!-- ── Barra flotante de acciones para pantalla ── -->
<div class="preview-bar">
  <div class="preview-bar-left">
    <span class="preview-bar-badge">Oficial</span>
    <span class="preview-bar-title">Acta de Entrega de Dotación — ${nombreTrabajador}</span>
  </div>
  <div class="preview-bar-actions">
    <button class="btn-print" onclick="window.print()">
      <span>🖨️</span> Imprimir / Guardar como PDF
    </button>
    <button class="btn-close" onclick="window.close()">✕ Cerrar</button>
  </div>
</div>

<div class="hoja">

  <!-- ── Encabezado Corporativo ── -->
  <div class="hdr">
    <div class="hdr-logo-box">
      <img src="${logoUrl}" alt="${logoAlt}" onerror="this.style.display='none'">
    </div>
    <div class="hdr-centro">
      <div class="hdr-empresa">${empresaNombre}</div>
      <div class="hdr-nit">${empresaNit}</div>
      <div class="hdr-doc">Acta de Entrega de Dotación y EPP</div>
      <div class="hdr-subdoc">Conforme a los Arts. 58 (num. 3 y 7), 230, 232 y 233 del CST & Sistema SG-SST</div>
    </div>
    <div class="hdr-doc-tag">
      <div class="tag-row">
        <span class="tag-lbl">Código:</span>
        <span class="tag-val">${docCodigo}</span>
      </div>
      <div class="tag-row shaded">
        <span class="tag-lbl">Versión:</span>
        <span class="tag-val">${docVersion}</span>
      </div>
      <div class="tag-row">
        <span class="tag-lbl">Fecha Versión:</span>
        <span class="tag-val">${docFechaVer}</span>
      </div>
    </div>
  </div>

  <!-- ── 1. Datos del Colaborador ── -->
  <div class="seccion">
    <div class="sec-header">
      <div class="sec-titulo">👤 1. Información del Colaborador Beneficiario</div>
      <span class="sec-badge">Personal Activo</span>
    </div>
    <div class="campos-grid grid-4">
      <div class="campo" style="grid-column:span 2">
        <div class="campo-lbl">Nombre Completo</div>
        <div class="campo-val accent">${nombreTrabajador}</div>
      </div>
      <div class="campo">
        <div class="campo-lbl">Identificación (C.C.)</div>
        <div class="campo-val">${cedulaTrabajador}</div>
      </div>
      <div class="campo">
        <div class="campo-lbl">Cargo / Puesto</div>
        <div class="campo-val">${cargoTrabajador}</div>
      </div>
      <div class="campo">
        <div class="campo-lbl">Ciudad / Sede</div>
        <div class="campo-val">${ciudadTrabajador}</div>
      </div>
      <div class="campo">
        <div class="campo-lbl">Marca / Área</div>
        <div class="campo-val">${marcaTrabajador}</div>
      </div>
      <div class="campo">
        <div class="campo-lbl">Fecha de Ingreso</div>
        <div class="campo-val">${ingresoTrabajador}</div>
      </div>
      <div class="campo">
        <div class="campo-lbl">Teléfono</div>
        <div class="campo-val">${telefonoTrabajador}</div>
      </div>
    </div>
  </div>

  <!-- ── 2. Datos de la Entrega ── -->
  <div class="seccion">
    <div class="sec-header">
      <div class="sec-titulo">📦 2. Datos de la Entrega y Asignación</div>
      <span class="sec-badge">Dotación Legal</span>
    </div>
    <div class="campos-grid grid-3">
      <div class="campo">
        <div class="campo-lbl">Fecha de Entrega</div>
        <div class="campo-val accent">${fechaFormateada}</div>
      </div>
      <div class="campo" style="background:#eff6ff;border-color:#bfdbfe;">
        <div class="campo-lbl" style="color:#1d4ed8;font-weight:800;">Entregado Por (Responsable)</div>
        <div class="campo-val" style="color:#1e40af;font-size:12px;">👤 ${entregadoPor}</div>
      </div>
      <div class="campo">
        <div class="campo-lbl">Motivo de Asignación</div>
        <div class="campo-val">Dotación Periódica Legal (CST Art. 230)</div>
      </div>
      <div class="campo" style="grid-column:span 3">
        <div class="campo-lbl">Observaciones / Justificación</div>
        <div class="campo-val" style="font-weight:500;">${obsEntrega}</div>
      </div>
    </div>
  </div>

  <!-- ── 3. Detalle de Prendas Entregadas ── -->
  <div class="seccion">
    <div class="sec-header">
      <div class="sec-titulo">👔 3. Relación de Prendas y Elementos Entregados</div>
      <span class="sec-badge">${totalUnidades} Unidad(es) en Total</span>
    </div>

    <table class="tabla-prendas">
      <thead>
        <tr>
          <th style="width:30px;text-align:center;">#</th>
          <th style="width:130px;">Elemento</th>
          <th>Descripción / Referencia</th>
          <th style="width:75px;text-align:center;">Talla</th>
          <th style="width:80px;text-align:center;">Cantidad</th>
          <th style="width:110px;text-align:center;">Estado</th>
        </tr>
      </thead>
      <tbody>
        ${itemsProcesados.length ? itemsProcesados.map(it => `
          <tr>
            <td style="text-align:center;font-weight:700;color:#64748b;">${it.index}</td>
            <td>
              <span style="font-size:13px;margin-right:4px;">${it.icono}</span>
              <strong style="color:#0f172a;">${it.descripcion.split('(')[0].trim()}</strong>
            </td>
            <td style="color:#334155;">${it.descripcion}</td>
            <td style="text-align:center;"><span class="badge-talla">${it.talla}</span></td>
            <td style="text-align:center;"><span class="badge-cant">${it.cantidad} und</span></td>
            <td style="text-align:center;"><span class="badge-estado">✅ ${it.estado}</span></td>
          </tr>
        `).join('') : `
          <tr>
            <td colspan="6" style="text-align:center;padding:16px;color:#94a3b8;">No se registraron prendas en esta entrega.</td>
          </tr>
        `}
      </tbody>
      <tfoot>
        <tr>
          <td colspan="4" style="text-align:right;text-transform:uppercase;letter-spacing:.6px;font-size:9px;">
            Total de Elementos de Dotación Entregados:
          </td>
          <td style="text-align:center;">
            <span class="badge-cant" style="font-size:12px;background:#22c55e;color:#fff;border-color:#16a34a;">
              ${totalUnidades} unds
            </span>
          </td>
          <td style="text-align:center;font-size:8.5px;color:#15803d;font-weight:700;">
            100% Conforme
          </td>
        </tr>
      </tfoot>
    </table>
  </div>

  <!-- ── 4. Compromiso Legal CST y SG-SST ── -->
  <div class="seccion">
    <div class="clausula-box">
      <p>
        <strong>DECLARACIÓN DE RECIBIDO E INSTRUCCIONES:</strong> Expresamente declaro que he recibido a mi entera satisfacción, en perfecto estado de conservación, higiene y confección, y en mi talla adecuada, los elementos de calzado, vestido de labor y/o elementos de protección personal (EPP) asignados al cargo que desempeño, descritos en la presente acta. Así mismo, <strong>declaro haber recibido las instrucciones necesarias y acordes al uso, cuidado y mantenimiento, así como las características de prevención</strong> de los elementos entregados.
      </p>
      <p>
        <strong>OBLIGACIONES LEGALES Y SG-SST (ART. 58 CST NUM. 3 Y 7 / ARTS. 230, 232 Y 233):</strong> De conformidad con el <strong>Art. 58 del Código Sustantivo del Trabajo (numerales 3° y 7°)</strong> —obligación especial del trabajador de observar con suma diligencia las instrucciones y órdenes preventivas de accidentes o enfermedades laborales y acatar las medidas preventivas higiénicas—, los <strong>Artículos 230, 232 y 233 del CST</strong> y las normas del <strong>SG-SST (Decreto 1072 de 2015)</strong>, el trabajador se compromete formalmente a: <strong>1)</strong> Destinar la dotación y EPP de manera <em>exclusiva y obligatoria</em> al desempeño de sus funciones durante la jornada de trabajo; <strong>2)</strong> Velar por su adecuado uso, cuidado, limpieza y mantenimiento; <strong>3)</strong> Abstenerse de ceder, transferir o comercializar estos elementos. El no uso de la dotación suministrada exime al empleador de las sanciones de ley y constituye falta a sus obligaciones laborales.
      </p>
    </div>
  </div>

  <!-- ── 5. Firma de Recibido del Trabajador ── -->
  <div class="seccion">
    <div class="firmas-container">
      <div class="firma-card">
        <div class="firma-card-header">✍️ Firma del Trabajador / Colaborador (Recibí Conforme)</div>
        <div class="firma-card-body">
          <div class="firma-espacio"></div>
          <div>
            <div class="firma-linea"></div>
            <div class="firma-nombre-tit">${nombreTrabajador}</div>
            <div class="firma-subtit">C.C. ${cedulaTrabajador} &nbsp;·&nbsp; ${cargoTrabajador}</div>
            <div class="firma-subtit" style="margin-top:4px;color:#64748b;font-size:8.5px;">Fecha de recibido: ${fechaRaw} &nbsp;·&nbsp; Dotación entregada por: <strong>${entregadoPor}</strong></div>
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- ── Pie de Documento ── -->
  <div class="doc-pie">
    <div style="display:flex;align-items:center;gap:8px;">
      <img class="doc-pie-logo" src="${logoUrl}" alt="" onerror="this.style.display='none'">
      <span>${empresaNombre} &nbsp;·&nbsp; ${empresaNit} &nbsp;·&nbsp; GH Pro</span>
    </div>
    <div style="text-align:right;">
      <span>Código: ${docCodigo} (v.${docVersion}) &nbsp;·&nbsp; Impreso: ${new Date().toLocaleDateString('es-CO')} ${new Date().toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}</span>
    </div>
  </div>

</div>

<script>
  window.onload = function() {
    window.print();
  };
<\/script>
</body>
</html>`;

  const win = window.open('', '_blank', 'width=950,height=750');
  if (!win) {
    toast('Por favor permite las ventanas emergentes en tu navegador para generar el PDF del Acta.', 'warning', 7000);
    return;
  }
  win.document.write(html);
  win.document.close();
}

// ── Funciones auxiliares para reimpresión de actas ─────────────
async function imprimirActaEntregaGrupo(grupoId) {
  const grupos = window._gruposEntregasCache || agruparEntregas(Cache.entregas || []);
  const grupo = grupos.find(g => g.grupoId === grupoId);
  if (!grupo) return toast('No se encontró la información de la entrega', 'error');

  await generarActaEntregaPDF({
    trabajadorId: grupo.trabajador_id,
    trabajadorNombre: grupo.trabajador_nombre,
    fecha: grupo.fecha,
    entregadoPor: grupo.entregado_por === '—' ? '' : grupo.entregado_por,
    obs: grupo.obs || '',
    items: grupo.items.map(it => ({
      referencia: it.nombreCorto || it.articulo_nombre,
      articulo_nombre: it.articulo_nombre,
      talla: it.talla,
      cantidad: it.cantidad,
      icono: it.icono
    }))
  });
}

async function imprimirActaEntregaIndividual(entregaId) {
  const grupos = window._gruposEntregasCache || agruparEntregas(Cache.entregas || []);
  const grupo = grupos.find(g => g.items && g.items.some(it => it.id === entregaId));
  if (grupo) {
    return imprimirActaEntregaGrupo(grupo.grupoId);
  }

  const entrega = (Cache.entregas || []).find(e => e.id === entregaId);
  if (!entrega) return toast('No se encontró el registro de la entrega', 'error');

  await generarActaEntregaPDF({
    trabajadorId: entrega.trabajador_id,
    trabajadorNombre: entrega.trabajador_nombre,
    fecha: entrega.fecha,
    entregadoPor: entrega.entregado_por || '',
    obs: entrega.obs || '',
    items: [{
      referencia: entrega.articulo_nombre,
      articulo_nombre: entrega.articulo_nombre,
      talla: entrega.talla || '—',
      cantidad: entrega.cantidad || 1
    }]
  });
}

function imprimirActaDesdeEdicion() {
  if (!window._grupoEnEdicion) return toast('No hay entrega seleccionada en edición', 'warning');
  imprimirActaEntregaGrupo(window._grupoEnEdicion.grupoId);
}



// ═══════════════════════════════════════════
// VISITAS — Registro y control de visitantes
// ═══════════════════════════════════════════
async function renderVisitas() {
  showLoading(true);
  try {
    const elD = document.getElementById('visitasFiltroDesde');
    const elH = document.getElementById('visitasFiltroHasta');
    if (elD && !elD.value) {
      const fHoy = today();
      elD.value = fHoy;
      if (elH) elH.value = fHoy;
    }
    await renderTablaVisitas();
    await _actualizarStatsVisitas();
  } finally {
    showLoading(false);
  }
}

async function _actualizarStatsVisitas() {
  const cont = document.getElementById('visitasStats');
  if (!cont) return;
  const fecha = document.getElementById('visitasFiltroDesde') ? document.getElementById('visitasFiltroDesde').value || today() : today();
  const todas = await Visitas.getByFecha(fecha);
  const stats = [
    { icon: '&#x1F9D1;&#x200D;&#x1F4BC;', label: 'Total Hoy', value: todas.length, color: 'var(--accent)' },
  ];
  cont.innerHTML = stats.map(function(s) { return '<div class="stat-card" style="--card-color:' + s.color + '"><div class="stat-icon">' + s.icon + '</div><div class="stat-value">' + s.value + '</div><div class="stat-label">' + s.label + '</div></div>'; }).join('');
}

async function renderTablaVisitas() {
  const elDesde  = document.getElementById('visitasFiltroDesde');
  const elHasta  = document.getElementById('visitasFiltroHasta');
  const elSearch = document.getElementById('visitasSearch');
  const desde  = elDesde  ? elDesde.value  : '';
  const hasta  = elHasta  ? elHasta.value  : '';
  const q      = elSearch ? elSearch.value.trim() : '';
  const tbody = document.getElementById('visitasTbody');
  const empty = document.getElementById('visitasEmpty');
  if (!tbody) return;

  let todas = [];
  if (desde && hasta && desde !== hasta) {
    todas = await Visitas.getByRango(desde, hasta);
  } else if (desde) {
    todas = await Visitas.getByFecha(desde);
  } else {
    todas = await Visitas.getAll();
  }

  const filtrados = todas.filter(function(v) {
    const txt = [
      v.nombre_completo || '', v.cedula || '', v.empresa || '',
      v.visita_a_nombre || '', v.telefono || ''
    ].join(' ').toLowerCase();
    const coincideTexto = !q || txt.indexOf(q.toLowerCase()) >= 0;
    return coincideTexto;
  });

  if (!filtrados.length) {
    tbody.innerHTML = '';
    if (empty) {
      const txt = empty.querySelector('.empty-state-text');
      if (txt) txt.textContent = q ? 'Sin resultados para "' + q + '"' : 'Sin visitas registradas para este rango';
      empty.style.display = '';
    }
    return;
  }
  if (empty) empty.style.display = 'none';
  tbody.innerHTML = filtrados.map(function(v) {
    const hora = (v.hora || '').slice(0, 5) || '&#8212;';
    return '<tr>'
      + '<td style="font-size:12px">' + (v.fecha || '&#8212;') + '</td>'
      + '<td><strong>' + hora + '</strong></td>'
      + '<td>' + (v.nombre_completo || '&#8212;') + '</td>'
      + '<td class="hide-mobile" style="font-variant-numeric:tabular-nums">' + (v.cedula || '&#8212;') + '</td>'
      + '<td class="hide-mobile">' + (v.empresa || '&#8212;') + '</td>'
      + '<td>' + (v.visita_a_nombre || '&#8212;') + '</td>'
      + '<td class="hide-mobile">' + (v.telefono || '&#8212;') + '</td>'
      + '<td style="display:flex;gap:4px;align-items:center">'
        + '<button class="btn btn-danger btn-sm btn-icon" onclick="eliminarVisitaApp(\'' + v.id + '\')" title="Eliminar">&#x1F5D1;</button>'
      + '</td>'
      + '</tr>';
  }).join('');
}

function setRangoVisitasRapido(rango) {
  const elD = document.getElementById('visitasFiltroDesde');
  const elH = document.getElementById('visitasFiltroHasta');
  if (!elD || !elH) return;
  const fHoy = today();
  if (rango === 'hoy') {
    elD.value = fHoy; elH.value = fHoy;
  } else if (rango === 'semana') {
    const d = new Date();
    const dia = d.getDay() || 7;
    const lunes = new Date(d);
    lunes.setDate(d.getDate() - dia + 1);
    elD.value = today(lunes);
    elH.value = fHoy;
  } else if (rango === 'mes') {
    const d = new Date();
    elD.value = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-01';
    elH.value = fHoy;
  } else if (rango === 'todos') {
    elD.value = ''; elH.value = '';
  }
  renderTablaVisitas();
  _actualizarStatsVisitas();
}


async function eliminarVisitaApp(id) {
  if (!confirm('Eliminar este registro de visita?')) return;
  showLoading(true);
  const ok = await Visitas.delete(id);
  showLoading(false);
  if (!ok) { toast('Error al eliminar', 'error'); return; }
  await renderTablaVisitas();
  await _actualizarStatsVisitas();
  toast('Visita eliminada', 'warning');
}

async function abrirModalVisitaApp() {
  const sel = document.getElementById('visAppAQuien');
  if (sel && sel.options.length <= 1) {
    const trabajadores = await Trabajadores.getAll();
    sel.innerHTML = '<option value="">Seleccione un trabajador...</option>';
    trabajadores.filter(function(t) { return t.estado === 'activo'; }).forEach(function(t) {
      const txt = t.nombre + ' — ' + (t.cedula || '');
      const opt = document.createElement('option');
      opt.value = t.id + '|' + t.nombre;
      opt.textContent = txt + (t.cargo ? ' (' + t.cargo + ')' : '');
      sel.appendChild(opt);
    });
  }
  document.getElementById('modalVisitaApp').classList.add('open');
  document.body.style.overflow = 'hidden';

  // Adjuntar listener de autocomplete por cédula (una sola vez)
  const cedulaInput = document.getElementById('visAppCedula');
  if (cedulaInput && !cedulaInput._autocompleteAttached) {
    cedulaInput._autocompleteAttached = true;
    let _acTimer = null;
    cedulaInput.addEventListener('input', function() {
      clearTimeout(_acTimer);
      const val = this.value.trim();
      if (val.length < 4) {
        _ocultarSugerenciaVisita();
        return;
      }
      _acTimer = setTimeout(function() { _autocompletarVisitante(val); }, 500);
    });
    cedulaInput.addEventListener('blur', function() {
      // pequeño delay para que el click en la sugerencia pueda ejecutarse
      setTimeout(_ocultarSugerenciaVisita, 200);
    });
  }
}

function _ocultarSugerenciaVisita() {
  const hint = document.getElementById('visAppAutoHint');
  if (hint) hint.style.display = 'none';
}

async function _autocompletarVisitante(cedula) {
  const prev = await Visitas.getByCedula(cedula);
  const hint = document.getElementById('visAppAutoHint');
  if (!prev || !hint) return;

  hint.style.display = '';
  hint.innerHTML = '<span style="font-size:12px;color:var(--text-muted)">Visitante anterior encontrado: </span>'
    + '<strong style="color:var(--accent)">' + (prev.nombre_completo || '') + '</strong>'
    + (prev.empresa ? ' &mdash; ' + prev.empresa : '')
    + ' <button type="button" class="btn btn-secondary btn-sm" style="padding:2px 10px;font-size:11px;margin-left:8px" '
    + 'onclick="_aplicarAutocompletarVisita()">Autocompletar</button>';

  // Guardamos los datos para poder aplicarlos
  hint._data = prev;
}

function _aplicarAutocompletarVisita() {
  const hint = document.getElementById('visAppAutoHint');
  if (!hint || !hint._data) return;
  const d = hint._data;

  const set = function(id, val) {
    const el = document.getElementById(id);
    if (el && val) el.value = val;
  };
  set('visAppNombre',              d.nombre_completo);
  set('visAppEmpresa',             d.empresa);
  set('visAppEps',                 d.eps);
  set('visAppArl',                 d.arl);
  set('visAppTelefono',            d.telefono);
  set('visAppContactoNombre',      d.contacto_nombre);
  set('visAppContactoEmergencia',  d.contacto_emergencia);

  // Si el visitante siempre visita a la misma persona, preseleccionar
  if (d.visita_a_id) {
    const sel = document.getElementById('visAppAQuien');
    if (sel) {
      for (var i = 0; i < sel.options.length; i++) {
        if (sel.options[i].value.startsWith(d.visita_a_id)) {
          sel.value = sel.options[i].value;
          break;
        }
      }
    }
  }

  hint.style.display = 'none';
  toast('Datos completados desde visita anterior', 'info', 2500);
}

function cerrarModalVisitaApp() {
  document.getElementById('modalVisitaApp').classList.remove('open');
  document.body.style.overflow = '';
  ['visAppCedula','visAppNombre','visAppEmpresa','visAppEps','visAppArl',
   'visAppTelefono','visAppContactoNombre','visAppContactoEmergencia'].forEach(function(id) {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const sel = document.getElementById('visAppAQuien');
  if (sel) sel.value = '';
  _ocultarSugerenciaVisita();
}

async function registrarVisitaApp() {
  const cedula    = document.getElementById('visAppCedula').value.trim();
  const nombre    = document.getElementById('visAppNombre').value.trim();
  const empresa   = document.getElementById('visAppEmpresa').value.trim();
  const aQuien    = document.getElementById('visAppAQuien').value;
  const eps       = document.getElementById('visAppEps').value.trim();
  const arl       = document.getElementById('visAppArl').value.trim();
  const telefono  = document.getElementById('visAppTelefono').value.trim();
  const contactoNombre     = document.getElementById('visAppContactoNombre').value.trim();
  const contactoEmergencia = document.getElementById('visAppContactoEmergencia').value.trim();

  if (!cedula) return toast('Ingresa la cedula', 'warning');
  if (!nombre) return toast('Ingresa el nombre completo', 'warning');
  if (!aQuien) return toast('Selecciona a quien visita', 'warning');

  const partes = aQuien.split('|');
  const visitaAId = partes[0];
  const visitaANombre = partes.slice(1).join('|');

  showLoading(true);
  const row = {
    cedula: cedula,
    nombre_completo: nombre,
    empresa: empresa || null,
    visita_a_id: visitaAId,
    visita_a_nombre: visitaANombre,
    eps: eps || null,
    arl: arl || null,
    telefono: telefono || null,
    contacto_nombre: contactoNombre || null,
    contacto_emergencia: contactoEmergencia || null,
    fecha: today(),
    hora: horaActual(),
  };
  const result = await Visitas.insert(row);
  showLoading(false);
  if (!result) { toast('Error al registrar la visita', 'error'); return; }
  toast('Visitante registrado correctamente', 'success');
  cerrarModalVisitaApp();
  await renderTablaVisitas();
  await _actualizarStatsVisitas();
}

function exportarVisitas() {
  const rows = [];
  document.querySelectorAll('#visitasTbody tr').forEach(function(tr) {
    const tds = tr.querySelectorAll('td');
    rows.push({
      Fecha:          tds[0] ? tds[0].textContent.trim() : '',
      Hora:           tds[1] ? tds[1].textContent.trim() : '',
      Visitante:      tds[2] ? tds[2].textContent.trim() : '',
      Cedula:         tds[3] ? tds[3].textContent.trim() : '',
      Empresa:        tds[4] ? tds[4].textContent.trim() : '',
      'Visita a':     tds[5] ? tds[5].textContent.trim() : '',
      Telefono:       tds[6] ? tds[6].textContent.trim() : '',
      Estado:         tds[7] ? tds[7].textContent.trim() : '',
      'Hora Salida':  tds[8] ? tds[8].textContent.trim() : '',
    });
  });
  if (!rows.length) return toast('No hay datos para exportar', 'warning');
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Visitas');
  XLSX.writeFile(wb, 'visitas_' + today() + '.xlsx');
  toast('Exportado correctamente', 'success');
}


// ═══════════════════════════════════════════
// ENTREVISTAS DE RETIRO
// ═══════════════════════════════════════════
const RETIRO_LIKERT_LABELS = {
  salario: '1. Salario frente a las funciones del cargo',
  beneficios: '2. Beneficios (tarjeta de alimentación, auxilios, otros)',
  pago_oportuno: '3. Pago oportuno de nómina y prestaciones',
  induccion: '4. Inducción al ingresar',
  capacitacion: '5. Capacitación y entrenamiento',
  claridad_funciones: '6. Claridad de las funciones del cargo',
  carga_trabajo: '7. Carga de trabajo',
  horarios_turnos: '8. Horarios y turnos',
  herramientas_dot: '9. Herramientas, equipos y dotación',
  sst: '10. Seguridad y salud en el trabajo',
  liderazgo_jefe: '11. Trato y liderazgo del jefe inmediato',
  companeros: '12. Relación con los compañeros',
  comunicacion: '13. Comunicación interna',
  reconocimiento: '14. Reconocimiento por el trabajo realizado',
  crecimiento: '15. Oportunidades de crecimiento',
  atencion_gh: '16. Atención de Gestión Humana',
};

let _retirosCache = [];

function _retiroBaseUrl() {
  return (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
    ? 'https://ghprotym.vercel.app'
    : window.location.origin;
}

function _inferirSedePorCiudad(ciudad) {
  const c = (ciudad || '').toLowerCase();
  if (c.includes('armenia') || c.includes('quind') || c.includes('calarc') || c.includes('montenegro') || c.includes('quimbaya')) return 'Quindío';
  if (c.includes('manizales') || c.includes('caldas') || c.includes('chinchin') || c.includes('villamar')) return 'Caldas';
  return 'Risaralda';
}

function _inferirEmpresa(t) {
  return (t?.empresa || '').toUpperCase().includes('TAT')
    ? 'TAT Distribuciones del Eje Cafetero'
    : 'Tiendas y Marcas del Eje Cafetero (TYM)';
}

function _calcularTiempoLaborado(inicio, fin) {
  if (!inicio || !fin) return '—';
  const d1 = new Date(String(inicio).split('T')[0] + 'T00:00:00');
  const d2 = new Date(String(fin).split('T')[0] + 'T00:00:00');
  const diffDays = Math.round((d2 - d1) / 86400000);
  if (isNaN(diffDays) || diffDays < 0) return '—';
  const meses = Math.floor(diffDays / 30);
  const dias = diffDays % 30;
  if (meses >= 12) {
    const anios = Math.floor(meses / 12);
    const mRest = meses % 12;
    return `${anios} año${anios > 1 ? 's' : ''}${mRest ? ` ${mRest} mes${mRest > 1 ? 'es' : ''}` : ''} (${diffDays} d)`;
  }
  if (meses > 0) return `${meses} mes${meses > 1 ? 'es' : ''} ${dias} d`;
  return `${diffDays} días`;
}

async function abrirModalEnviarRetiroPorId(trabajadorId) {
  if (!Cache.trabajadores) Cache.trabajadores = await Trabajadores.getAll();
  const t = (Cache.trabajadores || []).find(x => x.id === trabajadorId);
  abrirModalEnviarRetiro(t || null);
}

async function abrirModalEnviarRetiro(trabajador = null) {
  const wrap = document.getElementById('erSelectorWrap');
  const sel = document.getElementById('erTrabajadorSelect');

  if (!trabajador) {
    if (!Cache.trabajadores) Cache.trabajadores = await Trabajadores.getAll();
    const lista = [...(Cache.trabajadores || [])].sort((a, b) => (a.nombre || '').localeCompare(b.nombre || ''));
    sel.innerHTML = `<option value="">-- Seleccionar trabajador --</option>` +
      lista.map(t => `<option value="${t.id}">${t.nombre} (${t.estado || 'activo'})</option>`).join('');
    wrap.style.display = '';
    _llenarFormRetiro(null);
  } else {
    wrap.style.display = 'none';
    _llenarFormRetiro(trabajador);
  }
  openModal('modalEnviarRetiro');
}

function cargarTrabajadorEnRetiro(id) {
  const t = (Cache.trabajadores || []).find(x => x.id === id) || null;
  _llenarFormRetiro(t);
}

function _llenarFormRetiro(t) {
  document.getElementById('erTrabajadorId').value = t?.id || '';
  document.getElementById('erNombre').value = t?.nombre || '';
  document.getElementById('erCedula').value = t?.cedula || '';
  document.getElementById('erEmpresa').value = _inferirEmpresa(t);
  document.getElementById('erSede').value = _inferirSedePorCiudad(t?.ciudad);
  document.getElementById('erCargo').value = t?.cargo || '';
  document.getElementById('erArea').value = '';
  document.getElementById('erJefe').value = t?.jefe || '';
  document.getElementById('erTelefono').value = t?.telefono || '';
  document.getElementById('erFechaIngreso').value = t?.fecha_ingreso ? String(t.fecha_ingreso).split('T')[0] : '';
  document.getElementById('erUltimoDia').value = today();
  document.getElementById('erTipoContrato').value = '';
  document.getElementById('erFormaRetiro').value = '';
}

async function _crearOActualizarRegistroRetiro() {
  const nombre = document.getElementById('erNombre').value.trim();
  const cedula = document.getElementById('erCedula').value.trim();
  const cargo = document.getElementById('erCargo').value.trim();
  const ultimoDia = document.getElementById('erUltimoDia').value;
  if (!nombre || !cedula || !cargo || !ultimoDia) {
    toast('Completa nombre, cédula, cargo y último día laborado', 'error');
    return null;
  }

  const trabajadorId = document.getElementById('erTrabajadorId').value || null;
  const telefono = document.getElementById('erTelefono').value.trim();

  const existente = trabajadorId ? await EntrevistasRetiro.getByTrabajador(trabajadorId) : null;
  const payload = {
    trabajador_id: trabajadorId,
    telefono: telefono || null,
    empresa: document.getElementById('erEmpresa').value,
    nombre_completo: nombre,
    cedula,
    cargo,
    area: document.getElementById('erArea').value || null,
    sede: document.getElementById('erSede').value,
    jefe_inmediato: document.getElementById('erJefe').value.trim() || null,
    fecha_ingreso: document.getElementById('erFechaIngreso').value || null,
    ultimo_dia_laborado: ultimoDia,
    tipo_contrato: document.getElementById('erTipoContrato').value || null,
    forma_retiro: document.getElementById('erFormaRetiro').value || null,
    fecha_envio: new Date().toISOString(),
  };

  showLoading(true);
  const res = (existente && existente.estado === 'pendiente')
    ? await EntrevistasRetiro.update(existente.id, payload)
    : await EntrevistasRetiro.insert(payload);
  showLoading(false);

  if (!res) return null;
  if (document.getElementById('page-entrevista-retiro')?.classList.contains('active')) {
    renderEntrevistasRetiro();
  }
  return res;
}

async function generarYCopiarRetiro() {
  const reg = await _crearOActualizarRegistroRetiro();
  if (!reg) return;
  const link = `${_retiroBaseUrl()}/entrevista-retiro.html?t=${reg.token}`;
  try {
    await navigator.clipboard.writeText(link);
    toast('Link de entrevista copiado ✅');
  } catch (e) {
    prompt('Copia este link para enviarlo al trabajador:', link);
  }
}

async function generarYEnviarWhatsAppRetiro() {
  const reg = await _crearOActualizarRegistroRetiro();
  if (!reg) return;

  let tel = reg.telefono || '';
  if (!tel) {
    tel = prompt(`Ingresa el número de WhatsApp de ${reg.nombre_completo.split(' ')[0]}:`);
    if (!tel || !tel.trim()) return;
    tel = tel.trim();
    await EntrevistasRetiro.update(reg.id, { telefono: tel });
  }

  const telLimpio = tel.replace(/\D/g, '');
  const telFinal = telLimpio.startsWith('57') ? telLimpio : '57' + telLimpio;
  const primerNombre = reg.nombre_completo.split(' ')[0];
  const link = `${_retiroBaseUrl()}/entrevista-retiro.html?t=${reg.token}`;

  const msg = encodeURIComponent(
    `Hola ${primerNombre}, gracias por el tiempo que trabajaste con nosotros.\n\n` +
    `Queremos conocer tu opinión confidencial sobre tu experiencia en la empresa para seguir mejorando. ` +
    `Responder te tomará unos 10 minutos y no afecta tu liquidación ni certificado laboral:\n\n` +
    `${link}\n\n` +
    `Gestión Humana — Tiendas y Marcas / TAT Distribuciones`
  );
  window.open(`https://wa.me/${telFinal}?text=${msg}`, '_blank');
  closeModal('modalEnviarRetiro');
  toast('Entrevista lista y enviada a WhatsApp ✅');
}

async function renderEntrevistasRetiro() {
  showLoading(true);
  _retirosCache = await EntrevistasRetiro.getAll();
  showLoading(false);

  const total = _retirosCache.length;
  const respondidas = _retirosCache.filter(r => r.estado === 'respondida').length;
  const pendientes = _retirosCache.filter(r => r.estado === 'pendiente').length;
  const alertas = _retirosCache.filter(r => r.alerta_convivencia && !r.revisada_gh).length;
  const conCalif = _retirosCache.filter(r => r.calificacion_general);
  const prom = conCalif.length
    ? (conCalif.reduce((s, r) => s + Number(r.calificacion_general), 0) / conCalif.length).toFixed(1)
    : '—';

  const statsEl = document.getElementById('retiroStats');
  if (statsEl) {
    statsEl.innerHTML = `
      <div class="stat-card"><div class="stat-value">${total}</div><div class="stat-label">Total enviadas</div></div>
      <div class="stat-card"><div class="stat-value" style="color:var(--success)">${respondidas}</div><div class="stat-label">Respondidas</div></div>
      <div class="stat-card"><div class="stat-value" style="color:var(--warning)">${pendientes}</div><div class="stat-label">Pendientes</div></div>
      <div class="stat-card"><div class="stat-value" style="color:#f5b942">${prom === '—' ? '—' : prom + ' ★'}</div><div class="stat-label">Calificación prom.</div></div>
      ${alertas ? `<div class="stat-card" style="border-color:var(--danger)"><div class="stat-value" style="color:var(--danger)">${alertas}</div><div class="stat-label">🚨 Alertas convivencia</div></div>` : ''}
    `;
  }
  actualizarBadgeRetiro(_retirosCache);
  renderTablaRetiro();
}

function actualizarBadgeRetiro(lista) {
  const badge = document.getElementById('retiroBadge');
  if (!badge) return;
  const sinRevisar = (lista || []).filter(r => (r.estado === 'respondida' && !r.revisada_gh) || (r.alerta_convivencia && !r.revisada_gh)).length;
  badge.textContent = sinRevisar;
  badge.style.display = sinRevisar > 0 ? '' : 'none';
}

function renderTablaRetiro() {
  const q = (document.getElementById('retiroSearch')?.value || '').toLowerCase().trim();
  const est = document.getElementById('retiroFiltroEstado')?.value || '';

  const filtered = _retirosCache.filter(r => {
    const matchQ = !q || (r.nombre_completo || '').toLowerCase().includes(q) || (r.cedula || '').includes(q) || (r.cargo || '').toLowerCase().includes(q);
    const matchE = !est || (est === 'alerta' ? r.alerta_convivencia : r.estado === est);
    return matchQ && matchE;
  });

  const tbody = document.getElementById('tablaRetiro');
  const empty = document.getElementById('emptyRetiro');
  if (!tbody) return;

  if (!filtered.length) {
    tbody.innerHTML = '';
    if (empty) empty.style.display = '';
    return;
  }
  if (empty) empty.style.display = 'none';

  const badgeEstado = {
    pendiente: '<span class="badge badge-warning">⏳ Pendiente</span>',
    respondida: '<span class="badge badge-success">✅ Respondida</span>',
    no_autorizada: '<span class="badge badge-neutral">🚫 No autorizó</span>',
  };

  tbody.innerHTML = filtered.map(r => {
    const tiempo = _calcularTiempoLaborado(r.fecha_ingreso, r.ultimo_dia_laborado);
    const alertaHtml = r.alerta_convivencia
      ? `<span class="badge badge-danger" style="margin-left:4px">🚨 Convivencia</span>`
      : '';
    return `
      <tr>
        <td>
          <div style="font-weight:600">${r.nombre_completo || '—'}</div>
          <div style="font-size:11px;color:var(--text-muted)">CC ${r.cedula || '—'} · ${r.cargo || '—'}</div>
        </td>
        <td>
          <div style="font-size:12px">${(r.empresa || '').includes('TAT') ? 'TAT Distribuciones' : 'TYM'}</div>
          <div style="font-size:11px;color:var(--text-muted)">${r.sede || '—'}${r.area ? ' · ' + r.area : ''}</div>
        </td>
        <td>
          <div style="font-size:12px">${r.ultimo_dia_laborado ? fmtDate(r.ultimo_dia_laborado) : '—'}</div>
          <div style="font-size:11px;color:var(--text-muted)">${tiempo}</div>
        </td>
        <td style="max-width:190px;font-size:12px">${r.motivo_principal || '<span style="color:var(--text-muted)">—</span>'}</td>
        <td>${r.calificacion_general ? `<strong style="color:#f5b942">${r.calificacion_general} ★</strong>` : '—'}</td>
        <td>${badgeEstado[r.estado] || r.estado}${alertaHtml}</td>
        <td><div class="td-actions">
          ${r.estado === 'pendiente'
            ? `<button class="btn btn-secondary btn-sm btn-icon" title="Reenviar WhatsApp" onclick="reenviarWhatsAppRetiro('${r.id}')">💬</button>
               <button class="btn btn-secondary btn-sm btn-icon" title="Copiar link" onclick="copiarLinkRetiro('${r.token}')">🔗</button>`
            : `<button class="btn btn-primary btn-sm" onclick="verDetalleRetiro('${r.id}')">👁️ Ver</button>`}
          <button class="btn btn-danger btn-sm btn-icon" title="Eliminar" onclick="eliminarEntrevistaRetiro('${r.id}')">🗑️</button>
        </div></td>
      </tr>`;
  }).join('');
}

function copiarLinkRetiro(token) {
  const link = `${_retiroBaseUrl()}/entrevista-retiro.html?t=${token}`;
  navigator.clipboard.writeText(link).then(
    () => toast('Link copiado ✅'),
    () => prompt('Copia este link:', link)
  );
}

function reenviarWhatsAppRetiro(id) {
  const r = _retirosCache.find(x => x.id === id);
  if (!r) return;
  let tel = r.telefono || '';
  if (!tel) {
    tel = prompt(`Ingresa el WhatsApp de ${r.nombre_completo.split(' ')[0]}:`);
    if (!tel || !tel.trim()) return;
    tel = tel.trim();
    EntrevistasRetiro.update(r.id, { telefono: tel });
  }
  const telLimpio = tel.replace(/\D/g, '');
  const telFinal = telLimpio.startsWith('57') ? telLimpio : '57' + telLimpio;
  const link = `${_retiroBaseUrl()}/entrevista-retiro.html?t=${r.token}`;
  const msg = encodeURIComponent(
    `Hola ${r.nombre_completo.split(' ')[0]}, te compartimos nuevamente el enlace confidencial de tu entrevista de retiro:\n\n${link}\n\nGestión Humana — TYM / TAT Distribuciones`
  );
  window.open(`https://wa.me/${telFinal}?text=${msg}`, '_blank');
}

async function verDetalleRetiro(id) {
  const r = _retirosCache.find(x => x.id === id);
  if (!r) return;
  if (!r.revisada_gh) {
    await EntrevistasRetiro.marcarRevisada(r.id, true);
    r.revisada_gh = true;
    actualizarBadgeRetiro(_retirosCache);
  }

  document.getElementById('modalDetalleRetiroTitle').textContent = `🚪 ${r.nombre_completo}`;
  const exp = r.experiencia || {};
  const likertHtml = Object.entries(RETIRO_LIKERT_LABELS).map(([k, lbl]) => `
    <div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid rgba(255,255,255,0.06);font-size:12.5px">
      <span>${lbl}</span>
      <strong>${exp[k] || '—'}</strong>
    </div>`).join('');

  document.getElementById('modalDetalleRetiroBody').innerHTML = `
    ${r.alerta_convivencia ? `
      <div style="background:rgba(224,85,85,0.16);border:1px solid var(--danger);border-radius:10px;padding:12px;margin-bottom:14px">
        <strong>🚨 ALERTA — Conflicto / Maltrato / Acoso reportado</strong><br>
        <span style="font-size:12.5px">Escalar el mismo día al Comité de Convivencia Laboral o SST. Teléfono confidencial: <strong>${r.celular_contacto_confidencial || 'No dejó número'}</strong></span>
      </div>` : ''}
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin-bottom:14px;font-size:12.5px">
      <div><strong>Cédula:</strong> ${r.cedula || '—'}</div>
      <div><strong>Empresa:</strong> ${r.empresa || '—'}</div>
      <div><strong>Cargo:</strong> ${r.cargo || '—'}</div>
      <div><strong>Área:</strong> ${r.area || '—'}</div>
      <div><strong>Sede:</strong> ${r.sede || '—'}</div>
      <div><strong>Jefe:</strong> ${r.jefe_inmediato || '—'}</div>
      <div><strong>Ingreso:</strong> ${r.fecha_ingreso ? fmtDate(r.fecha_ingreso) : '—'}</div>
      <div><strong>Último día:</strong> ${r.ultimo_dia_laborado ? fmtDate(r.ultimo_dia_laborado) : '—'}</div>
      <div><strong>Tiempo laborado:</strong> ${_calcularTiempoLaborado(r.fecha_ingreso, r.ultimo_dia_laborado)}</div>
      <div><strong>Contrato:</strong> ${r.tipo_contrato || '—'}</div>
      <div><strong>Forma retiro:</strong> ${r.forma_retiro || '—'}</div>
      <div><strong>Calificación:</strong> ${r.calificacion_general ? r.calificacion_general + ' / 5 ★' : '—'}</div>
    </div>
    <hr style="border-color:rgba(255,255,255,0.08);margin:12px 0">
    <div style="font-size:13px;display:grid;gap:8px;margin-bottom:14px">
      <div><strong>Motivo principal:</strong> ${r.motivo_principal || '—'}${r.motivo_principal_otro ? ' (' + r.motivo_principal_otro + ')' : ''}</div>
      <div><strong>Razón en sus palabras:</strong> ${r.razon_palabras || '—'}</div>
      <div><strong>¿Qué pudo haber hecho la empresa?:</strong> ${r.que_hubiera_hecho_quedar || '—'}</div>
      <div><strong>Lo que más le gustó:</strong> ${r.mas_gusto || '—'}</div>
      <div><strong>Lo que menos le gustó:</strong> ${r.menos_gusto || '—'}</div>
      <div><strong>¿Funciones correspondieron?:</strong> ${r.funciones_correspondieron || '—'}</div>
      <div><strong>¿Qué mejorar del jefe?:</strong> ${r.mejorar_jefe || '—'}</div>
      <div><strong>¿Qué cambiaría del área/cargo?:</strong> ${r.cambiaria_area_cargo || '—'}</div>
      <div><strong>¿Ofrece el nuevo empleo?:</strong> ${r.ofrece_nuevo_empleo || '—'}</div>
      <div><strong>¿Recomendaría la empresa?:</strong> ${r.recomendaria_empresa || '—'} · <strong>¿Volvería?:</strong> ${r.volveria_trabajar || '—'}</div>
      <div><strong>Comentarios finales:</strong> ${r.agregar_algo_mas || '—'}</div>
    </div>
    <div style="font-weight:700;font-size:13px;margin-bottom:6px">Calificación de aspectos (Sección 4)</div>
    <div>${likertHtml}</div>
  `;
  openModal('modalDetalleRetiro');
}

async function eliminarEntrevistaRetiro(id) {
  if (!confirm('¿Eliminar esta entrevista de retiro?')) return;
  showLoading(true);
  const ok = await EntrevistasRetiro.delete(id);
  showLoading(false);
  if (!ok) return;
  toast('Entrevista eliminada', 'warning');
  renderEntrevistasRetiro();
}

function exportarEntrevistasRetiro() {
  if (!_retirosCache.length) return toast('No hay entrevistas para exportar', 'warning');
  const rows = _retirosCache.map(r => {
    const exp = r.experiencia || {};
    const base = {
      Estado: r.estado,
      Empresa: r.empresa || '',
      Nombre: r.nombre_completo || '',
      Cedula: r.cedula || '',
      Cargo: r.cargo || '',
      Area: r.area || '',
      Sede: r.sede || '',
      Jefe_Inmediato: r.jefe_inmediato || '',
      Fecha_Ingreso: r.fecha_ingreso || '',
      Ultimo_Dia: r.ultimo_dia_laborado || '',
      Tiempo_Laborado: _calcularTiempoLaborado(r.fecha_ingreso, r.ultimo_dia_laborado),
      Tipo_Contrato: r.tipo_contrato || '',
      Forma_Retiro: r.forma_retiro || '',
      Motivo_Principal: r.motivo_principal || '',
      Motivo_Otro: r.motivo_principal_otro || '',
      Razon_Palabras: r.razon_palabras || '',
      Que_Hubiera_Hecho_Quedar: r.que_hubiera_hecho_quedar || '',
      Mas_Gusto: r.mas_gusto || '',
      Menos_Gusto: r.menos_gusto || '',
      Funciones_Correspondieron: r.funciones_correspondieron || '',
      Mejorar_Jefe: r.mejorar_jefe || '',
      Cambiaria_Area_Cargo: r.cambiaria_area_cargo || '',
      Conflicto_Maltrato_Acoso: r.situacion_conflicto_acoso || '',
      Celular_Confidencial: r.celular_contacto_confidencial || '',
      Ofrece_Nuevo_Empleo: r.ofrece_nuevo_empleo || '',
      Recomendaria: r.recomendaria_empresa || '',
      Volveria: r.volveria_trabajar || '',
      Calificacion_General: r.calificacion_general || '',
      Comentarios_Finales: r.agregar_algo_mas || '',
    };
    Object.entries(RETIRO_LIKERT_LABELS).forEach(([k, lbl]) => {
      base[lbl] = exp[k] || '';
    });
    return base;
  });
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'EntrevistasRetiro');
  XLSX.writeFile(wb, 'entrevistas_retiro_' + today() + '.xlsx');
  toast('Excel exportado correctamente ✅');
}
