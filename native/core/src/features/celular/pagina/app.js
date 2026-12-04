(function () {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var CADA_MS = 1500;
  var ARCO = 335.1, CIRC = 502.7;
  var ESTADOS = {
    waiting: { t: 'Te necesita', c: '#FFB067', f: 'rgba(255,159,67,0.16)' },
    done: { t: 'Terminó', c: '#5BE3A6', f: 'rgba(61,220,151,0.14)' },
    working: { t: 'Trabajando', c: '#8CC2FF', f: 'rgba(90,169,255,0.16)' },
    idle: { t: 'Listo', c: '#B0B5BA', f: 'rgba(154,160,166,0.14)' },
    sleeping: { t: 'Dormido', c: '#9AA0A6', f: 'rgba(154,160,166,0.10)' },
    exited: { t: 'Cerrado', c: '#9AA0A6', f: 'rgba(154,160,166,0.10)' }
  };
  var MAX_RESPUESTA = 262144;
  var HORA_CORRIDA = 'Revisá la hora del celu: está corrida respecto de la PC.';
  var $ = function (id) { return document.getElementById(id); };
  var guardar = function (k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* sin almacenamiento */ } };
  var leer = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
  // La versión remota define window.slothFetch: se busca en cada pedido, no al cargar. En el Wi-Fi
  // los pedidos van sellados con la clave del QR (window.slothSello).
  // Derivar la clave y precalcular el MAC cuesta: se hace una vez por clave, no en cada pedido.
  var cacheClaves = { t: null, c: null };
  var clavesDe = function (t) {
    if (cacheClaves.t !== t || !cacheClaves.c) cacheClaves = { t: t, c: window.slothSello.abrirClave(t) };
    return cacheClaves.c;
  };
  var sellado = function (ruta, objeto, senal, alIrse) {
    return new Promise(function (resolve, reject) {
      var claves = clavesDe(token);
      if (!claves) { resolve({ ok: false, status: 401 }); return; }
      var s = window.slothSello.sellarPedido(claves, ruta, objeto);
      var opciones = { method: 'POST', cache: 'no-store', headers: { 'content-type': 'text/plain' }, body: s.sobre };
      if (senal) opciones.signal = senal;
      if (alIrse) opciones.keepalive = true;
      fetch(ruta, opciones)
        .then(function (r) {
          if (r.status !== 200 && r.status !== 400 && r.status !== 403 && r.status !== 404 && r.status !== 409) return { ok: false, status: r.status };
          return r.text().then(function (texto) {
            if (texto.length > MAX_RESPUESTA) throw new Error('grande');
            var plano = window.slothSello.abrirRespuesta(claves, s.iv, texto);
            if (plano === null) throw new Error('sello');
            return { ok: r.ok, status: r.status, json: function () { return Promise.resolve(JSON.parse(plano)); } };
          });
        })
        .then(resolve, reject);
    });
  };
  var pedirApi = function (ruta, objeto, senal, alIrse) {
    if (window.slothFetch) return window.slothFetch(ruta, objeto ? { method: 'POST', cache: 'no-store', headers: { 'content-type': 'application/json' }, body: JSON.stringify(objeto) } : { cache: 'no-store' });
    return sellado(ruta, objeto || {}, senal, alIrse);
  };

  var viejo = leer('sloth-token');
  var enlace = new URLSearchParams(location.hash.slice(1)).get('k');
  var enlaceMalo = false;
  // La clave del QR solo sirve para pedir entrar: este celu genera la suya y la PC la acepta cuando alguien toca «Dejar entrar».
  var remota = viejo === 'remoto' || !!window.slothFetch;
  if (enlace) {
    if (window.slothSello.abrirClave(enlace)) guardar(remota ? 'sloth-clave' : 'sloth-qr', enlace);
    else enlaceMalo = true;
    try { history.replaceState(null, '', location.pathname); } catch (e) { /* sin historial */ }
  }
  var qr = remota || enlaceMalo ? null : leer('sloth-qr');
  var token = viejo === 'remoto' ? viejo : (enlaceMalo ? null : (remota && enlace) || leer('sloth-clave'));
  if (viejo && viejo !== 'remoto') guardar('sloth-token', null);
  var cuentaElegida = leer('sloth-cuenta');
  var ultimo = null, desfase = 0, ultimoOk = 0, timer = null, avisoHora = false;

  function el(tag, clase, texto) {
    var n = document.createElement(tag);
    if (clase) n.className = clase;
    if (texto !== undefined) n.textContent = texto;
    return n;
  }
  function svg(tag, attrs) {
    var n = document.createElementNS(NS, tag);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    return n;
  }
  var ahoraPc = function () { return Date.now() + desfase; };
  function hace(ms) {
    var s = Math.max(0, Math.round(ms / 1000));
    if (s < 45) return 'recién';
    var m = Math.round(s / 60);
    if (m < 60) return m + ' min';
    var h = Math.floor(m / 60);
    if (h < 24) return h + ' h';
    return Math.floor(h / 24) + ' d';
  }
  var haceTexto = function (ms) { var h = hace(ms); return h === 'recién' ? h : 'hace ' + h; };
  function reinicio(ms) {
    if (ms === null) return 'Sin hora de reinicio';
    var falta = ms - ahoraPc();
    if (falta <= 0) return 'Reiniciando…';
    var min = Math.round(falta / 60000);
    if (min < 60) return 'Reinicia en ' + min + ' min';
    if (falta < 24 * 3600000) return 'Reinicia en ' + Math.floor(min / 60) + ' h ' + (min % 60) + ' min';
    var d = new Date(ms);
    var dia = d.toLocaleDateString('es-AR', { weekday: 'short' }).replace('.', '');
    var hora = d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
    return 'Reinicia el ' + dia + ' ' + hora;
  }
  function tokens(n) {
    if (n >= 1e6) return (n / 1e6).toFixed(1).replace('.', ',') + ' M';
    if (n >= 1e3) return Math.round(n / 1e3) + ' k';
    return String(n);
  }

  function armarReloj(cont, etiqueta) {
    var s = svg('svg', { viewBox: '0 0 200 175', role: 'img' });
    s.appendChild(svg('circle', { cx: 100, cy: 100, r: 94, fill: 'none', stroke: '#FF6B5B', 'stroke-width': 4, 'stroke-dasharray': '0 334.6 59.1 1000', transform: 'rotate(150 100 100)', opacity: 0.8 }));
    s.appendChild(svg('circle', { cx: 100, cy: 100, r: 80, fill: 'none', stroke: '#1E2228', 'stroke-width': 14, 'stroke-linecap': 'round', 'stroke-dasharray': ARCO + ' ' + CIRC, transform: 'rotate(150 100 100)' }));
    var valor = svg('circle', { cx: 100, cy: 100, r: 80, fill: 'none', stroke: '#7CC4FF', 'stroke-width': 14, 'stroke-linecap': 'round', 'stroke-dasharray': '0 ' + CIRC, transform: 'rotate(150 100 100)', 'class': 'valor' });
    s.appendChild(valor);
    var g = svg('g', { 'stroke-linecap': 'round' });
    for (var i = 0; i <= 10; i++) {
      var mayor = i % 2 === 0;
      g.appendChild(svg('line', { x1: mayor ? 150 : 156, y1: 100, x2: 163, y2: 100, stroke: mayor ? '#5A606A' : '#3A3F47', 'stroke-width': mayor ? 2.5 : 2, transform: 'rotate(' + (150 + i * 24) + ' 100 100)' }));
    }
    s.appendChild(g);
    // Abajo del porcentaje: la aguja barre de 150° a 390° y nunca baja de y=130, así no tacha el rótulo.
    var tag = svg('text', { x: 100, y: 172, 'text-anchor': 'middle', fill: '#9AA0A6', 'font-size': 11, 'font-weight': 600, 'letter-spacing': 2, 'font-family': 'Inter, sans-serif' });
    tag.textContent = etiqueta;
    s.appendChild(tag);
    var aguja = svg('line', { x1: 100, y1: 100, x2: 158, y2: 100, stroke: '#F1F3F4', 'stroke-width': 4, 'stroke-linecap': 'round', 'class': 'aguja' });
    s.appendChild(aguja);
    s.appendChild(svg('circle', { cx: 100, cy: 100, r: 9, fill: '#F1F3F4' }));
    s.appendChild(svg('circle', { cx: 100, cy: 100, r: 3.5, fill: '#08090B' }));
    var pct = svg('text', { x: 100, y: 156, 'text-anchor': 'middle', fill: '#F1F3F4', 'font-size': 34, 'font-weight': 700, 'font-family': 'JetBrains Mono, monospace' });
    s.appendChild(pct);
    var pie = el('span', 'pie');
    cont.appendChild(s);
    cont.appendChild(pie);
    return { s: s, valor: valor, aguja: aguja, pct: pct, pie: pie, etiqueta: etiqueta };
  }
  var relojes = { g5: armarReloj($('g5'), '5 HORAS'), g7: armarReloj($('g7'), 'SEMANA') };

  var colorDe = function (f) { return f >= 0.85 ? '#FF6B5B' : f >= 0.6 ? '#FFB547' : '#7CC4FF'; };
  function pintarReloj(r, v, nombreLargo, quien) {
    var antes = quien ? quien + ' · ' : '';
    if (!v) {
      r.valor.setAttribute('stroke-dasharray', '0 ' + CIRC);
      r.valor.setAttribute('opacity', '0');
      r.aguja.style.transform = 'rotate(150deg)';
      r.aguja.setAttribute('opacity', '0.35');
      r.pct.textContent = '—';
      r.pie.textContent = antes + 'Sin datos todavía';
      r.s.setAttribute('aria-label', nombreLargo + ': sin datos todavía. Aparece cuando Claude responda en esta cuenta.');
      return;
    }
    var f = Math.max(0, Math.min(1, v.pct / 100));
    var color = colorDe(f);
    r.valor.setAttribute('stroke', color);
    r.valor.setAttribute('opacity', '1');
    r.valor.setAttribute('stroke-dasharray', (ARCO * f).toFixed(1) + ' ' + CIRC);
    r.aguja.style.transform = 'rotate(' + (150 + 240 * f).toFixed(1) + 'deg)';
    r.aguja.setAttribute('opacity', '1');
    r.pct.textContent = Math.round(v.pct) + '%';
    var texto = reinicio(v.reiniciaEn);
    r.pie.textContent = antes + texto;
    r.s.setAttribute('aria-label', nombreLargo + ': ' + Math.round(v.pct) + ' % usado. ' + texto);
  }

  var TODAS = 'todas';
  var FILTROS = { waiting: 'Te necesita', done: 'Terminaron', working: 'Trabajando' };
  var filtroEstado = null;
  var PALETA = ['#8b5cf6', '#0891b2', '#e0813b', '#3fa66b', '#d0549a', '#6b7fd7'];
  // Siempre un valor de la paleta: el id de la cuenta nunca llega crudo al estilo.
  function colorCuenta(id) {
    var h = 0, t = String(id || '');
    for (var i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) % 9973;
    return PALETA[h % PALETA.length];
  }
  var nombreCuenta = function (e, id) { var c = e.cuentas.filter(function (x) { return x.id === id; })[0]; return c ? c.nombre : ''; };
  var cuentasEnVista = function (e) { return cuentaElegida === TODAS ? e.cuentas : e.cuentas.filter(function (c) { return c.id === cuentaElegida; }); };
  // Con una cuenta (o ninguna con datos) no hay selector: se ven todas las sesiones, aunque alguna sea de una cuenta que no vino.
  var deLaCuenta = function (e) { return cuentaElegida === TODAS || e.cuentas.length < 2 ? e.sesiones : e.sesiones.filter(function (s) { return s.cuentaId === cuentaElegida; }); };
  var pctDe = function (v) { return v ? v.pct : -1; };

  var cuentasClave = '';
  function elegirCuenta(id) {
    cuentaElegida = id;
    guardar('sloth-cuenta', id);
    pintar();
  }
  function armarHoja(hoja, asa, cruz) {
    var cerrar = function () { if (hoja.open) hoja.close(); };
    cruz.addEventListener('click', cerrar);
    // Safari todavía no entiende closedby: tocar afuera de la hoja la cierra igual.
    hoja.addEventListener('click', function (ev) {
      if (ev.target === hoja && ev.clientY < hoja.getBoundingClientRect().top) cerrar();
    });
    // Arrastrar el encabezado hacia abajo la cierra, como cualquier hoja del teléfono.
    var arrastre = null;
    asa.addEventListener('touchstart', function (ev) { arrastre = ev.touches[0].clientY; hoja.classList.add('arrastrando'); }, { passive: true });
    asa.addEventListener('touchmove', function (ev) {
      if (arrastre !== null) hoja.style.translate = '0 ' + Math.max(0, ev.touches[0].clientY - arrastre) + 'px';
    }, { passive: true });
    var soltar = function (ev) {
      var bajo = arrastre === null || !ev.changedTouches.length ? 0 : ev.changedTouches[0].clientY - arrastre;
      arrastre = null;
      hoja.classList.remove('arrastrando');
      hoja.style.translate = '';
      if (bajo > 70) cerrar();
    };
    asa.addEventListener('touchend', soltar, { passive: true });
    asa.addEventListener('touchcancel', soltar, { passive: true });
    return cerrar;
  }
  var hoja = $('hoja');
  var cerrarHoja = armarHoja(hoja, $('hoja-asa'), $('hoja-cerrar'));
  $('cuentas').addEventListener('click', function () { if (!hoja.open) hoja.showModal(); });

  // La app de Android marca su navegador: solo ahí hay una pantalla propia a la que volver para escanear otro QR.
  var enSlothApp = / SlothApp\b/.test(navigator.userAgent), SALIDA = 'https://salir.sloth.invalid/';
  var ajustes = $('ajustes'), botonSalir = $('aj-salir'), seguro = null;
  function armarSalida(si) {
    clearTimeout(seguro);
    botonSalir.classList.toggle('seguro', si);
    var directo = ajustes.classList.contains('solo-salir');
    botonSalir.textContent = si ? (directo ? 'Sí, cerrar sesión' : 'Tocá de nuevo para cerrar sesión') : 'Cerrar sesión en este celu';
    if (si) seguro = setTimeout(function () { armarSalida(false); }, 5000);
  }
  var cerrarAjustes = armarHoja(ajustes, $('ajustes-asa'), $('ajustes-cerrar'));
  var vibrar = leer('sloth-vibrar') !== 'no', textoGrande = leer('sloth-texto') === 'grande', animar = leer('sloth-animar') !== 'no';
  function aplicarPrefs() {
    var html = document.documentElement.classList;
    html.toggle('texto-grande', textoGrande);
    html.toggle('quieto', !animar);
    $('aj-vibrar').setAttribute('aria-checked', String(vibrar));
    $('aj-avisos').setAttribute('aria-checked', String(!!avisos && avisos.activo()));
    $('aj-prueba').hidden = !avisos || !avisos.activo() || !avisos.probar;
    $('aj-bloqueo').hidden = !bloqueoApp || !bloqueoApp.puedeBloquear();
    $('aj-bloqueo').setAttribute('aria-checked', String(!!bloqueoApp && bloqueoApp.bloqueo()));
    $('aj-solo').hidden = !actualizaApp;
    $('aj-solo').setAttribute('aria-checked', String(!!actualizaApp && actualizaApp.actualizaSolo()));
    $('aj-animar').setAttribute('aria-checked', String(animar));
    var elegida = { 'aj-texto': textoGrande ? 'grande' : 'normal', 'aj-letra': leer(claveZoom) || '' };
    Object.keys(elegida).forEach(function (id) {
      [].forEach.call($(id).querySelectorAll('button'), function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-v') === elegida[id])); });
    });
  }
  // Solo la app de Android avisa con todo cerrado, y solo cuando habla directo con la PC (no por «Desde cualquier red»).
  var avisos = !remota && window.SlothAvisos ? window.SlothAvisos : null;
  $('aj-avisos').hidden = !avisos;
  $('aj-fuera').hidden = !enSlothApp || remota;
  $('aj-avisos').addEventListener('click', function () {
    if (avisos.activo()) avisos.apagar();
    else if (token) avisos.vigilar(token);
    // Android contesta por su cuenta: se vuelve a preguntar cómo quedó.
    setTimeout(aplicarPrefs, 400);
  });
  // El bloqueo es de la app entera, así que vale también por «Desde cualquier red». Android confirma cada cambio.
  var bloqueoApp = window.SlothAvisos && typeof window.SlothAvisos.bloqueo === 'function' ? window.SlothAvisos : null;
  $('aj-bloqueo').addEventListener('click', function () {
    bloqueoApp.bloquear(!bloqueoApp.bloqueo());
    setTimeout(aplicarPrefs, 400);
  });
  var actualizaApp = window.SlothAvisos && typeof window.SlothAvisos.actualizaSolo === 'function' ? window.SlothAvisos : null;
  $('aj-solo').addEventListener('click', function () { actualizaApp.actualizarSolo(!actualizaApp.actualizaSolo()); });
  // La app confirma el cambio con un cartel suyo y avisa cuando quedó.
  window.slothActualiza = aplicarPrefs;
  window.addEventListener('focus', aplicarPrefs);
  $('aj-probar').addEventListener('click', function () { avisos.probar(); });
  $('aj-cartel').addEventListener('click', function () { avisos.ajustes(); });
  $('aj-vibrar').hidden = !navigator.vibrate;
  $('aj-vibrar').addEventListener('click', function () {
    vibrar = !vibrar;
    guardar('sloth-vibrar', vibrar ? 'si' : 'no');
    if (vibrar && navigator.vibrate) navigator.vibrate(60);
    aplicarPrefs();
  });
  $('aj-animar').addEventListener('click', function () {
    animar = !animar;
    guardar('sloth-animar', animar ? 'si' : 'no');
    aplicarPrefs();
  });
  $('aj-texto').addEventListener('click', function (ev) {
    var v = ev.target.getAttribute('data-v');
    if (v === null) return;
    textoGrande = v === 'grande';
    guardar('sloth-texto', v);
    aplicarPrefs();
  });
  // Es la misma preferencia que deja la pinza sobre la terminal.
  $('aj-letra').addEventListener('click', function (ev) {
    var v = ev.target.getAttribute('data-v');
    if (v === null) return;
    termZoom = v ? Number(v) : null;
    guardar(claveZoom, v);
    aplicarPrefs();
  });
  // Vibra solo por lo que aparece: lo que ya estaba esperando al abrir no cuenta.
  var yaEsperaban = null;
  function avisarSiTeNecesita(e) {
    var ahora = e.pedidos.map(function (p) { return 'p' + p.id; })
      .concat(e.sesiones.filter(function (s) { return s.estado === 'waiting'; }).map(function (s) { return 's' + s.id; }));
    var nuevo = yaEsperaban !== null && ahora.some(function (id) { return yaEsperaban.indexOf(id) < 0; });
    yaEsperaban = ahora;
    if (nuevo && vibrar && navigator.vibrate) navigator.vibrate([120, 80, 120]);
  }
  function abrirAjustes(paraSalir) {
    aplicarPrefs();
    ajustes.classList.toggle('solo-salir', paraSalir);
    $('ajustes-t').textContent = paraSalir ? 'Cerrar sesión' : 'Ajustes';
    $('aj-conexion').textContent = $('conexion-texto').textContent;
    $('aj-direccion').textContent = remota ? 'Desde cualquier red' : location.host;
    $('aj-permiso').textContent = !ultimo ? 'Sin datos todavía' : ultimo.terminal ? 'Ver, aprobar y usar terminales' : ultimo.aprobar ? 'Ver y aprobar' : 'Solo ver';
    armarSalida(paraSalir);
    if (!ajustes.open) ajustes.showModal();
  }
  function cerrarSesion() {
    clearTimeout(timer);
    if (avisos) avisos.apagar();
    token = null;
    qr = null;
    ['sloth-clave', 'sloth-par', 'sloth-qr', 'sloth-token'].forEach(function (k) { guardar(k, null); });
    if (enSlothApp) { window.location.href = SALIDA; return; }
    sinToken('Cerraste la sesión', 'Para volver a entrar, escaneá el QR de Sloth.');
  }
  $('marca').addEventListener('click', function () { abrirAjustes(false); });
  $('salir').addEventListener('click', function () { abrirAjustes(true); });
  ajustes.addEventListener('close', function () { armarSalida(false); });
  botonSalir.addEventListener('click', function () {
    if (!botonSalir.classList.contains('seguro')) return armarSalida(true);
    cerrarAjustes();
    cerrarSesion();
  });
  $('aj-actualizar').addEventListener('click', function () { cerrarAjustes(); if (!actualizando) recargar(); });
  $('sin-salir').hidden = !enSlothApp;
  $('sin-salir').addEventListener('click', cerrarSesion);

  var opciones = [];
  function armarOpciones(e) {
    var lista = $('hoja-lista');
    lista.textContent = '';
    opciones = [{ id: TODAS, nombre: 'Todas las cuentas' }].concat(e.cuentas).map(function (c) {
      var li = el('li');
      var b = el('button', 'opcion');
      b.type = 'button';
      if (c.id !== TODAS) b.style.setProperty('--c', colorCuenta(c.id));
      var punto = el('span', 'cdot');
      punto.setAttribute('aria-hidden', 'true');
      var texto = el('span', 'o-texto');
      var dato = el('span', 'o-dato');
      texto.appendChild(el('span', 'o-nombre', c.nombre));
      texto.appendChild(dato);
      b.appendChild(punto);
      b.appendChild(texto);
      b.addEventListener('click', function () { elegirCuenta(c.id); cerrarHoja(); });
      li.appendChild(b);
      lista.appendChild(li);
      return { id: c.id, boton: b, dato: dato };
    });
  }
  function datoDeOpcion(e, id) {
    var suyas = e.sesiones.filter(function (s) { return id === TODAS || s.cuentaId === id; });
    var texto = suyas.length + (suyas.length === 1 ? ' sesión' : ' sesiones');
    var c = e.cuentas.filter(function (x) { return x.id === id; })[0];
    return c && c.cincoHoras ? texto + ' · 5 h al ' + Math.round(c.cincoHoras.pct) + ' %' : texto;
  }

  function pintarCuentas(e) {
    var cont = $('cuentas');
    var varias = e.cuentas.length > 1;
    var existe = e.cuentas.some(function (c) { return c.id === cuentaElegida; });
    if (cuentaElegida === TODAS ? !varias : !existe) cuentaElegida = varias ? TODAS : (e.cuentas[0] || { id: null }).id;
    cont.hidden = !varias;
    // Se rearma solo si cambiaron las cuentas: rearmar en cada consulta le saca el foco a la hoja abierta.
    var clave = JSON.stringify(e.cuentas.map(function (c) { return [c.id, c.nombre]; }));
    if (clave !== cuentasClave) {
      cuentasClave = clave;
      armarOpciones(e);
    }
    if (!varias) cerrarHoja();
    opciones.forEach(function (o) {
      o.boton.setAttribute('aria-pressed', o.id === cuentaElegida ? 'true' : 'false');
      o.dato.textContent = datoDeOpcion(e, o.id);
    });
    var puesta = e.cuentas.filter(function (c) { return c.id === cuentaElegida; })[0];
    var rotulo = puesta ? puesta.nombre : 'Todas las cuentas';
    cont.value = cuentaElegida || '';
    cont.setAttribute('value', cont.value);
    cont.setAttribute('aria-label', 'Cuenta: ' + rotulo);
    $('cuentas-n').textContent = rotulo;
    var enVista = cuentasEnVista(e);
    // Acostado entran dos relojes: con «Todas», los de la cuenta más cerca del límite de 5 h.
    var actual = enVista.slice().sort(function (a, b) { return pctDe(b.cincoHoras) - pctDe(a.cincoHoras); })[0];
    var quien = cuentaElegida === TODAS && actual ? actual.nombre : '';
    pintarReloj(relojes.g5, actual && actual.cincoHoras, 'Límite de 5 horas' + (quien ? ' de ' + quien : ''), quien);
    pintarReloj(relojes.g7, actual && actual.semana, 'Límite semanal' + (quien ? ' de ' + quien : ''), quien);
    var hoy = enVista.filter(function (c) { return c.hoy; });
    var tk = 0, msj = 0;
    hoy.forEach(function (c) { tk += c.hoy.tokens; msj += c.hoy.mensajes; });
    var pie = $('hoy');
    pie.textContent = '';
    pie.classList.toggle('hoy-pie', hoy.length > 0);
    if (!hoy.length) pie.textContent = 'Hoy: sin datos';
    else if (!tk && !msj) pie.textContent = 'Hoy: sin uso todavía';
    else {
      var elegida = cuentaElegida === TODAS ? 'Todas' : (enVista[0] ? enVista[0].nombre : 'Todas');
      pie.appendChild(el('span', 'hoy-quien', 'HOY · ' + elegida));
      pie.appendChild(el('span', 'hoy-datos', tokens(tk) + ' tokens · ' + msj + (msj === 1 ? ' mensaje' : ' mensajes')));
    }
    var sel = $('cuentas');
    if (cuentaElegida === TODAS) sel.style.removeProperty('--c');
    else sel.style.setProperty('--c', colorCuenta(cuentaElegida));
  }

  // Un dedo de costado pasa a la cuenta de al lado (Todas, cuenta 1, cuenta 2... y vuelve a Todas). Con la terminal abierta
  // no corre: ahí un dedo es para desplazar el texto.
  var gestoCuenta = null;
  var raiz = $('app');
  raiz.addEventListener('touchstart', function (ev) {
    var uno = ev.touches.length === 1 && $('term').hidden && !(ev.target.closest && ev.target.closest('select, input, textarea'));
    gestoCuenta = uno ? { x: ev.touches[0].clientX, y: ev.touches[0].clientY } : null;
  }, { passive: true });
  raiz.addEventListener('touchcancel', function () { gestoCuenta = null; }, { passive: true });
  raiz.addEventListener('touchend', function (ev) {
    var g = gestoCuenta;
    gestoCuenta = null;
    if (!g || !ultimo || ultimo.cuentas.length < 2 || !ev.changedTouches.length) return;
    var dx = ev.changedTouches[0].clientX - g.x, dy = ev.changedTouches[0].clientY - g.y;
    if (Math.abs(dx) < 60 || Math.abs(dx) < 1.5 * Math.abs(dy)) return;
    var ids = [TODAS].concat(ultimo.cuentas.map(function (c) { return c.id; }));
    var i = Math.max(0, ids.indexOf(cuentaElegida));
    elegirCuenta(ids[(i + (dx < 0 ? 1 : -1) + ids.length) % ids.length]);
  }, { passive: true });

  // Seguir deslizando estando arriba de todo vuelve a traer todo, sin recargar la página: recargarla parpadea y, si la PC
  // no contesta, deja la pantalla de error del teléfono.
  // La carga dura un mínimo aunque la PC conteste al instante: si no, el efecto es un parpadeo.
  var TIRON = 130, CARGA_MIN_MS = 900, ENTRADA_MS = 800, tiron = null, actualizando = false;
  function avisoTiron(texto, bajada) {
    var t = $('tirar');
    t.hidden = !texto;
    $('tirar-texto').textContent = texto;
    t.style.translate = '-50% ' + (bajada || 0) + 'px';
  }
  function correrApp(px) {
    $('app').style.translate = px ? '0 ' + px + 'px' : '';
  }
  function recargar() {
    var app = $('app'), desde = Date.now();
    actualizando = true;
    clearTimeout(timer);
    app.classList.remove('tirando');
    app.classList.add('recargando');
    app.setAttribute('aria-busy', 'true');
    $('tirar').classList.add('girando');
    correrApp(44);
    avisoTiron('Actualizando…', 52);
    var terminar = function (nuevo) {
      setTimeout(function () {
        $('tirar').classList.remove('girando');
        app.classList.remove('recargando');
        app.removeAttribute('aria-busy');
        correrApp(0);
        if (!nuevo) {
          avisoTiron('Sin conexión con la PC', 52);
          setTimeout(function () { actualizando = false; avisoTiron(''); }, 2500);
          consultar();
          return;
        }
        avisoTiron('');
        ultimo = nuevo.estado || ultimo;
        if (nuevo.estado) {
          desfase = ultimo.ahora - Date.now();
          ultimoOk = Date.now();
          firmaPedidos = '';
          cuentasClave = '';
          app.classList.add('entrando');
          pintar();
        }
        setTimeout(function () { app.classList.remove('entrando'); actualizando = false; consultar(); }, ENTRADA_MS);
      }, Math.max(0, CARGA_MIN_MS - (Date.now() - desde)));
    };
    pedirApi('/api/estado').then(function (r) {
      // Sin acceso o con la hora corrida no hay datos nuevos: la consulta de siempre muestra el motivo.
      if (!r.ok) return terminar(r.status === 401 || r.status === 409 ? {} : null);
      return r.json().then(function (e) { terminar({ estado: e }); });
    }).catch(function () { terminar(null); });
  }
  raiz.addEventListener('touchstart', function (ev) {
    var arriba = document.scrollingElement.scrollTop <= 0;
    tiron = arriba && !actualizando && ev.touches.length === 1 && $('term').hidden ? { x: ev.touches[0].clientX, y: ev.touches[0].clientY, d: 0 } : null;
  }, { passive: true });
  raiz.addEventListener('touchmove', function (ev) {
    if (!tiron) return;
    var dx = ev.touches[0].clientX - tiron.x, dy = ev.touches[0].clientY - tiron.y;
    tiron.d = dy > 1.5 * Math.abs(dx) && document.scrollingElement.scrollTop <= 0 ? dy : 0;
    var visible = tiron.d >= 20;
    $('app').classList.toggle('tirando', visible);
    // La pantalla acompaña al dedo cada vez menos, como una goma.
    correrApp(visible ? Math.round(70 * (1 - Math.exp(-tiron.d / 160))) : 0);
    if (!visible) avisoTiron('');
    else avisoTiron(tiron.d >= TIRON ? 'Soltá para actualizar' : 'Seguí para actualizar', Math.min(52, tiron.d / 2.5));
  }, { passive: true });
  var finTiron = function (soltado) {
    var d = tiron ? tiron.d : 0;
    tiron = null;
    if (actualizando) return;
    $('app').classList.remove('tirando');
    if (soltado && d >= TIRON) return recargar();
    correrApp(0);
    avisoTiron('');
  };
  raiz.addEventListener('touchend', function () { finTiron(true); }, { passive: true });
  raiz.addEventListener('touchcancel', function () { finTiron(false); }, { passive: true });

  function ventanaCompacta(nombre, v) {
    var cel = el('div', 'lim-v');
    cel.appendChild(el('span', 'lim-n', nombre));
    var barra = el('span', 'barra');
    var relleno = el('i');
    if (v) {
      var f = Math.max(0, Math.min(1, v.pct / 100));
      relleno.style.width = (f * 100).toFixed(1) + '%';
      relleno.style.background = colorDe(f);
    }
    barra.appendChild(relleno);
    cel.appendChild(barra);
    cel.appendChild(el('span', 'lim-pct', v ? Math.round(v.pct) + ' %' : '—'));
    return cel;
  }

  // Parado, los límites van en una franja (una fila por cuenta) para que lo urgente quede arriba sin bajar.
  function pintarLimites(e) {
    var cont = $('limites');
    cont.textContent = '';
    var lista = cuentasEnVista(e);
    cont.hidden = !lista.length;
    var varias = lista.length > 1;
    var cuando = function (nombre, v) {
      if (!v) return nombre + ' sin datos';
      var r = reinicio(v.reiniciaEn);
      return nombre + ' ' + r.charAt(0).toLowerCase() + r.slice(1);
    };
    var pct = function (v) { return v ? Math.round(v.pct) + ' % usado' : 'sin datos'; };
    lista.forEach(function (c) {
      var fila = el('div', varias ? 'lim con-cuenta' : 'lim');
      if (varias) fila.appendChild(el('span', 'lim-cuenta', c.nombre));
      fila.appendChild(ventanaCompacta('5 h', c.cincoHoras));
      fila.appendChild(ventanaCompacta('Semana', c.semana));
      var pie = !c.cincoHoras && !c.semana ? 'Sin datos todavía: aparecen cuando Claude responda en esta cuenta.' : cuando('5 h', c.cincoHoras) + ' · ' + cuando('Semana', c.semana);
      if (!varias) fila.appendChild(el('span', 'lim-pie', pie));
      fila.setAttribute('role', 'img');
      fila.setAttribute('aria-label', c.nombre + '. Límite de 5 horas: ' + pct(c.cincoHoras) + '. Semanal: ' + pct(c.semana) + '. ' + pie);
      cont.appendChild(fila);
    });
  }

  function botonTerminal(e, s, soloIcono) {
    var enWifi = e.terminal && !window.slothFetch;
    var soloWifi = !!window.slothFetch && !!e.terminalEnWifi;
    if (!(enWifi || soloWifi) || s.estado === 'exited') return null;
    var bt = el('button', soloIcono ? 's-term s-term-ico' : 's-term');
    if (soloIcono) {
      var ico = svg('svg', { viewBox: '0 0 24 24', width: 20, height: 20, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' });
      ico.appendChild(svg('path', { d: 'm5 8 4 4-4 4M12 17h7' }));
      bt.appendChild(ico);
    } else {
      bt.appendChild(el('span', 's-term-ico', '>_'));
      bt.appendChild(el('span', '', 'Terminal'));
    }
    bt.type = 'button';
    if (soloWifi) {
      bt.disabled = true;
      bt.setAttribute('aria-label', 'Terminal de ' + s.nombre + ': escaneá el QR del Wi-Fi de casa para abrirla');
      bt.setAttribute('aria-describedby', 'term-nota');
      bt.title = 'Escaneá el QR del Wi-Fi de casa';
    } else {
      bt.title = 'Abrir la terminal';
      bt.setAttribute('aria-label', 'Abrir la terminal de ' + s.nombre);
      bt.addEventListener('click', function () { abrirTerminal(s.id, s.nombre, nombreCuenta(e, s.cuentaId)); });
    }
    return bt;
  }

  function textoError(error) {
    if (error === 'reloj') return HORA_CORRIDA;
    if (error === 'repetido') return 'No se pudo responder. Probá de nuevo.';
    return error;
  }

  // Cada pedido con su tarjeta y sus botones: se puede responder cualquiera, no solo el primero.
  var enviandoId = null, errores = {}, expandidos = {}, confirmar = { id: null, hasta: 0 }, respondidos = [], vistos = {}, firmaPedidos = '';
  var CONFIRMAR_MS = 5000, LARGO_MAX = 300, LINEAS_MAX = 6;
  var confirmando = function (p) { return confirmar.id === p.id && Date.now() < confirmar.hasta; };
  var esLargo = function (p) { return p.texto.length > LARGO_MAX || p.texto.split(String.fromCharCode(10)).length > LINEAS_MAX; };

  function anunciar(texto) {
    var a = $('aviso-nuevo');
    a.textContent = '';
    setTimeout(function () { a.textContent = texto; }, 50);
  }

  function decidir(p, decision) {
    if (enviandoId) return;
    enviandoId = p.id;
    delete errores[p.id];
    pintar();
    pedirApi('/api/permiso', { id: p.id, decision: decision })
      .then(function (r) {
        if (r.ok) return null;
        return r.json().then(function (j) { return j && j.error ? textoError(j.error) : 'No se pudo responder.'; }, function () { return 'No se pudo responder.'; });
      })
      .then(function (err) {
        if (err) { errores[p.id] = err; return; }
        respondidos.unshift({ aprobado: decision === 'allow', sesion: p.sesion, texto: p.texto, hora: Date.now() });
        respondidos = respondidos.slice(0, 3);
        anunciar((decision === 'allow' ? 'Aprobado: ' : 'Rechazado: ') + p.sesion);
      }, function () { errores[p.id] = 'Sin conexión con la PC. Probá de nuevo.'; })
      .then(function () { enviandoId = null; confirmar.id = null; consultar(); });
  }

  function tarjetaPedido(e, p, i) {
    var li = el('li', 'pedido' + (p.destructivo ? ' destructivo' : ''));
    var cab = el('div', 'p-cab');
    var reloj = svg('svg', { viewBox: '0 0 24 24', width: 16, height: 16, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' });
    reloj.appendChild(svg('path', { d: 'M7 3.5h10M7 20.5h10M8 3.5v3a4 4 0 0 0 1.5 3L12 12l2.5-2.5A4 4 0 0 0 16 6.5v-3M8 20.5v-3a4 4 0 0 1 1.5-3L12 12l2.5 2.5A4 4 0 0 1 16 17.5v3' }));
    cab.appendChild(reloj);
    var ses = e.sesiones.filter(function (s) { return s.id === p.sesionId; })[0];
    var cuenta = e.cuentas.length > 1 && ses ? '  ·  ' + nombreCuenta(e, ses.cuentaId) : '';
    cab.appendChild(el('span', 'p-nombre', p.sesion + cuenta));
    cab.appendChild(el('span', 'p-hace', hace(ahoraPc() - p.desde)));
    li.appendChild(cab);
    li.appendChild(el('span', 'p-titulo', (p.titulo || 'Claude pide permiso') + (e.pedidos.length > 1 ? '  ·  ' + (i + 1) + ' de ' + e.pedidos.length : '')));
    if (p.destructivo) li.appendChild(el('span', 'p-marca', 'Destructivo: ' + p.destructivo));
    var largo = esLargo(p), abierto = !!expandidos[p.id];
    li.appendChild(el('pre', 'p-cmd p-cmd-linea' + (largo && !abierto ? ' corto' : ''), p.texto));
    if (largo) {
      var ver = el('button', 'p-ver', abierto ? 'Ver menos' : 'Ver todo (' + p.texto.length + ' caracteres)');
      ver.type = 'button';
      ver.setAttribute('aria-expanded', abierto ? 'true' : 'false');
      ver.addEventListener('click', function () { expandidos[p.id] = !abierto; pintar(); });
      li.appendChild(ver);
    }
    if (e.aprobar) {
      var botones = el('div', 'p-botones');
      var no = el('button', 'b-rechazar', 'Rechazar');
      var dos = confirmando(p);
      var si = el('button', p.destructivo ? 'b-aprobar-peligro' : 'b-aprobar', enviandoId === p.id ? 'Enviando…' : dos ? 'Tocá de nuevo para aprobar' : 'Aprobar');
      no.type = si.type = 'button';
      no.disabled = !!enviandoId;
      // Lo que no se vio entero no se aprueba: primero «Ver todo».
      si.disabled = !!enviandoId || (largo && !abierto) || !!p.cortado;
      no.addEventListener('click', function () { decidir(p, 'deny'); });
      si.addEventListener('click', function () {
        if (p.destructivo && !confirmando(p)) {
          confirmar = { id: p.id, hasta: Date.now() + CONFIRMAR_MS };
          pintar();
          setTimeout(pintar, CONFIRMAR_MS + 50);
          return;
        }
        decidir(p, 'allow');
      });
      botones.appendChild(no);
      botones.appendChild(si);
      li.appendChild(botones);
      if (p.cortado) li.appendChild(el('span', 'p-nota', 'Es demasiado largo para verlo entero en el celu: para aprobarlo, respondelo en la PC.'));
      else if (largo && !abierto) li.appendChild(el('span', 'p-nota', 'Para aprobar, mirá el pedido entero con «Ver todo».'));
      else if (dos) li.appendChild(el('span', 'p-nota', 'Es destructivo: tocá «Aprobar» otra vez en 5 s para confirmarlo.'));
    } else if (i === 0) {
      li.appendChild(el('span', 'p-nota', 'Respondelo en la PC. Para hacerlo desde acá, prendé «Aprobar desde el celu» en Sloth.'));
    }
    if (errores[p.id]) li.appendChild(el('span', 'p-error', errores[p.id]));
    return li;
  }

  function pintarPedidos(e) {
    var nuevos = e.pedidos.filter(function (p) { return !vistos[p.id]; });
    e.pedidos.forEach(function (p) { vistos[p.id] = true; });
    if (nuevos.length) anunciar(nuevos.length === 1 ? 'Pedido de permiso en ' + nuevos[0].sesion + ': ' + (nuevos[0].titulo || nuevos[0].texto) + (nuevos[0].destructivo ? '. Destructivo.' : '.') : nuevos.length + ' pedidos de permiso nuevos.');
    // Se rearma solo si cambió algo: rearmar cada 1,5 s le saca el foco al botón que se está por tocar.
    var firma = JSON.stringify([e.aprobar, e.cuentas.length, enviandoId, confirmar.id && confirmando({ id: confirmar.id }) ? confirmar.id : null, expandidos, errores, e.pedidos.map(function (p) { return [p.id, p.texto, p.destructivo, hace(ahoraPc() - p.desde)]; })]);
    if (firma !== firmaPedidos) {
      firmaPedidos = firma;
      var cont = $('pedidos');
      cont.textContent = '';
      e.pedidos.forEach(function (p, i) { cont.appendChild(tarjetaPedido(e, p, i)); });
    }
    var lista = $('respondidos');
    lista.textContent = '';
    respondidos.filter(function (r) { return Date.now() - r.hora < 15 * 60000; }).forEach(function (r) {
      var hora = new Date(r.hora).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
      var li = el('li', r.aprobado ? 'r-si' : 'r-no', (r.aprobado ? '✓ Aprobaste' : '✕ Rechazaste') + ' a las ' + hora + ' · ' + r.sesion + ' · ' + r.texto);
      lista.appendChild(li);
    });
  }

  // «Te necesita» sin pedido de permiso: Claude preguntó algo o espera que sigas. Va arriba, con el mensaje entero.
  function pintarEsperan(e) {
    var cont = $('esperan');
    cont.textContent = '';
    var conPedido = {};
    e.pedidos.forEach(function (p) { conPedido[p.sesionId] = true; });
    var esperan = e.sesiones.filter(function (s) { return s.estado === 'waiting' && !conPedido[s.id]; });
    var nuevas = esperan.filter(function (s) { return !vistos[s.id + ':' + s.desde]; });
    esperan.forEach(function (s) { vistos[s.id + ':' + s.desde] = true; });
    if (nuevas.length) anunciar(nuevas.map(function (s) { return s.nombre + ' te necesita'; }).join('. ') + '.');
    esperan.forEach(function (s) {
      var li = el('li');
      var cab = el('div', 'e-cab');
      cab.appendChild(el('span', 'e-nombre', s.nombre));
      cab.appendChild(el('span', 'e-hace', hace(ahoraPc() - s.desde)));
      li.appendChild(cab);
      if (e.cuentas.length > 1) li.appendChild(el('span', 'e-cuenta', nombreCuenta(e, s.cuentaId)));
      li.appendChild(el('span', 'e-msj', s.detalle || 'Claude espera tu respuesta.'));
      li.appendChild(botonTerminal(e, s) || el('span', 'e-nota', 'Respondé en la PC.'));
      cont.appendChild(li);
    });
    var hay = e.pedidos.length > 0 || esperan.length > 0;
    $('calma').hidden = hay;
    if (!hay) {
      var ultimaListo = e.sesiones.filter(function (s) { return s.estado === 'done'; }).sort(function (a, b) { return b.desde - a.desde; })[0];
      $('calma-s').textContent = ultimaListo ? ultimaListo.nombre + ' terminó ' + haceTexto(ahoraPc() - ultimaListo.desde) : 'Ningún permiso ni pregunta pendiente.';
    }
  }

  function pintarLista(e) {
    var lista = $('lista');
    lista.textContent = '';
    // La de la tarjeta de arriba (el pedido o, si no hay, la primera que espera) va al final: acostado se oculta.
    var conPedido = e.pedidos[0] ? e.pedidos[0].sesionId : null;
    if (!conPedido) conPedido = (e.sesiones.filter(function (s) { return s.estado === 'waiting'; })[0] || { id: null }).id;
    var base = deLaCuenta(e);
    var visibles = filtroEstado ? base.filter(function (s) { return s.estado === filtroEstado; }) : base;
    var conCuenta = e.cuentas.length > 1 && cuentaElegida === TODAS;
    if (!e.sesiones.length) lista.appendChild(el('li', 'vacio', 'No hay espacios abiertos en la PC.'));
    else if (!visibles.length) lista.appendChild(el('li', 'vacio', filtroEstado ? 'Ninguna sesión en «' + FILTROS[filtroEstado] + '»' + (cuentaElegida === TODAS ? '' : ' en esta cuenta') + '.' : 'Esta cuenta no tiene espacios abiertos.'));
    var orden = visibles.filter(function (s) { return s.id !== conPedido; }).concat(visibles.filter(function (s) { return s.id === conPedido; }));
    orden.forEach(function (s) {
      var st = ESTADOS[s.estado] || ESTADOS.idle;
      var li = el('li', s.id === conPedido ? 'del-pedido' : '');
      var avatar = el('span', 'avatar', s.nombre.charAt(0).toUpperCase());
      avatar.setAttribute('aria-hidden', 'true');
      avatar.style.setProperty('--c', colorCuenta(s.cuentaId));
      var punto = el('span', 'punto');
      punto.style.background = st.c;
      var texto = el('div', 's-texto');
      texto.appendChild(el('span', 's-nombre', s.nombre));
      var partes = [];
      if (conCuenta) partes.push(nombreCuenta(e, s.cuentaId));
      if (s.detalle) partes.push(s.detalle);
      if (partes.length) texto.appendChild(el('span', 's-detalle', partes.join(' · ')));
      var lado = el('div', 's-lado');
      var chip = el('span', 's-estado', st.t);
      chip.style.color = st.c;
      chip.style.background = st.f;
      var fila = el('div', 's-fila');
      punto.setAttribute('aria-hidden', 'true');
      fila.appendChild(punto);
      fila.appendChild(chip);
      lado.appendChild(fila);
      lado.appendChild(el('span', 's-hace', hace(ahoraPc() - s.desde)));
      li.appendChild(avatar);
      li.appendChild(texto);
      li.appendChild(lado);
      var bt = botonTerminal(e, s, true);
      if (bt) li.appendChild(bt);
      lista.appendChild(li);
    });
    var n = function (k) { return base.filter(function (s) { return s.estado === k; }).length; };
    $('n-espera').textContent = n('waiting');
    $('f-waiting').classList.toggle('hay', n('waiting') > 0);
    $('n-listo').textContent = n('done');
    $('n-trabaja').textContent = n('working');
    for (var k in FILTROS) $('f-' + k).setAttribute('aria-pressed', filtroEstado === k ? 'true' : 'false');
    $('term-nota').hidden = !(window.slothFetch && e.terminalEnWifi);
    var abiertas = e.sesiones.length + (e.sesiones.length === 1 ? ' abierta' : ' abiertas');
    $('resumen').textContent = !e.sesiones.length ? '' : visibles.length === e.sesiones.length ? abiertas : visibles.length + ' de ' + abiertas;
  }
  // Acostado la lista tiene el alto que sobra: se muestran las filas que entran enteras y el resto se cuenta.
  function recortarLista() {
    var lista = $('lista'), mas = $('lista-mas');
    var filas = lista.children ? Array.prototype.slice.call(lista.children) : [];
    filas.forEach(function (li) { li.classList.remove('fuera'); });
    mas.hidden = true;
    if (!esHorizontal() || !filas.length || !lista.getBoundingClientRect) return;
    var desbordan = function () {
      var fondo = lista.getBoundingClientRect().bottom + 0.5;
      return filas.filter(function (li) { return li.offsetParent !== null && li.getBoundingClientRect().bottom > fondo; });
    };
    if (!desbordan().length) return;
    mas.hidden = false;
    mas.textContent = '+';
    desbordan().forEach(function (li) { li.classList.add('fuera'); });
    var n = filas.filter(function (li) { return li.classList.contains('fuera'); }).length;
    mas.textContent = '+' + n + ' más · parado se ven todas';
  }
  window.addEventListener('resize', function () { recortarLista(); });

  Object.keys(FILTROS).forEach(function (k) {
    $('f-' + k).addEventListener('click', function () { filtroEstado = filtroEstado === k ? null : k; pintar(); });
  });

  function pintarConexion() {
    var c = $('conexion');
    var t = $('conexion-texto');
    var lejos = Date.now() - ultimoOk;
    c.classList.toggle('ok', !avisoHora && !!ultimoOk && lejos < 6000);
    c.classList.toggle('mal', avisoHora || !ultimoOk || lejos >= 6000);
    if (avisoHora) t.textContent = HORA_CORRIDA;
    else if (!ultimoOk) t.textContent = 'Buscando la PC…';
    else if (lejos < 6000) t.textContent = 'PC conectada';
    else t.textContent = 'Sin conexión con la PC · ' + haceTexto(lejos);
  }

  function pintar() {
    pintarConexion();
    pintarAdjuntos();
    if (!ultimo) return;
    pintarCuentas(ultimo);
    pintarLimites(ultimo);
    pintarPedidos(ultimo);
    pintarEsperan(ultimo);
    pintarLista(ultimo);
    pintarNueva(ultimo);
    recortarLista();
  }

  // Sesión nueva: a la PC solo viajan los ids de la cuenta y de la sesión cuya carpeta se usa.
  var nueva = $('nueva'), abriendo = false;
  var cerrarNueva = armarHoja(nueva, $('nueva-asa'), $('nueva-cerrar'));
  function pintarNueva(e) {
    var puede = !!e.abre && !window.slothFetch && e.cuentas.length > 0 && !!e.carpetas && e.carpetas.length > 0;
    $('nueva-abrir').hidden = !puede;
    if (!puede) cerrarNueva();
  }
  function llenar(select, lista) {
    select.textContent = '';
    lista.forEach(function (x) {
      var o = el('option', '', x.nombre);
      o.value = x.id;
      select.appendChild(o);
    });
  }
  // La carpeta propuesta es de una sesión de la cuenta elegida, si tiene alguna.
  function proponerBase() {
    var cuenta = $('nueva-cuenta').value;
    var suyas = (ultimo.carpetas || []).filter(function (s) { return s.cuentaId === cuenta; }).map(function (s) { return s.id; });
    var base = $('nueva-base');
    if (!suyas.length || suyas.indexOf(base.value) >= 0) return;
    base.value = [].map.call(base.options, function (o) { return o.value; }).filter(function (id) { return suyas.indexOf(id) >= 0; })[0];
  }
  function errorNueva(texto) {
    $('nueva-error').textContent = texto;
    $('nueva-error').hidden = !texto;
  }
  function ocupadaNueva(si) {
    abriendo = si;
    $('nueva-ok').disabled = si;
    $('nueva-ok').textContent = si ? 'Abriendo…' : 'Abrir';
  }
  function rechazoDeSesion(r) {
    var generico = 'La PC no pudo abrir la sesión. Fijate en la PC.';
    if (r.status === 429) return errorNueva('Esperá un momento y probá de nuevo.');
    if (!r.json) return errorNueva(generico);
    return r.json().then(function (j) {
      var motivo = j && j.error;
      errorNueva(motivo === 'reloj' ? HORA_CORRIDA : motivo === 'repetido' ? 'La PC ya había recibido el pedido: fijate en la lista.' : motivo || generico);
    });
  }
  $('nueva-abrir').addEventListener('click', function () {
    llenar($('nueva-cuenta'), ultimo.cuentas);
    llenar($('nueva-base'), (ultimo.carpetas || []).slice().sort(function (a, b) { return a.nombre.localeCompare(b.nombre, 'es'); }));
    if (nombreCuenta(ultimo, cuentaElegida)) $('nueva-cuenta').value = cuentaElegida;
    proponerBase();
    errorNueva('');
    nueva.showModal();
  });
  $('nueva-cuenta').addEventListener('change', proponerBase);
  // Sin reintento solo: si la respuesta se pierde, la sesión puede haber quedado abierta.
  $('nueva-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    if (abriendo) return;
    var cuenta = $('nueva-cuenta').value, nombreDeCuenta = nombreCuenta(ultimo, cuenta);
    ocupadaNueva(true);
    errorNueva('');
    pedirApi('/api/sesion', { cuenta: cuenta, espacio: $('nueva-base').value })
      .then(function (r) {
        if (r.status === 401) return cerrarNueva();
        if (!r.ok) return rechazoDeSesion(r);
        return r.json().then(function (j) {
          // Si cerraron la hoja mientras tanto, no se les cambia la pantalla.
          if (!nueva.open) return;
          cerrarNueva();
          abrirTerminal(j.id, j.nombre, nombreDeCuenta);
        });
      })
      .then(null, function () { errorNueva('No pude hablar con la PC. Fijate en la lista antes de probar de nuevo.'); })
      .then(function () { ocupadaNueva(false); consultar(); });
  });

  var perdioEscrito = false;
  function sinToken(titulo, texto) {
    cerrarHoja();
    cerrarAjustes();
    cerrarNueva();
    $('app').hidden = true;
    $('sin-token').hidden = false;
    if (titulo) $('sin-token-titulo').textContent = titulo;
    if (texto) $('sin-token-texto').textContent = texto + (perdioEscrito ? ' Lo que escribiste en la terminal y no había llegado a la PC se perdió.' : '');
  }

  function consultar() {
    clearTimeout(timer);
    if (qr) return emparejar();
    if (!token) return enlaceMalo ? sinToken('No se pudo conectar', 'El QR no se leyó bien: escanealo de nuevo, de cerca y con buena luz.') : viejo ? sinToken('Hay que volver a conectar este celu', 'Escaneá el QR de nuevo en Sloth.') : sinToken();
    pedirApi('/api/estado')
      .then(function (r) {
        if (r.status === 401) {
          guardar('sloth-token', null);
          guardar('sloth-clave', null);
          token = null;
          sinToken('Este celu ya no tiene acceso', 'Lo sacaron desde la PC, se regeneró el código o pasó un mes sin usarse. Escaneá el QR de Sloth para pedir entrar de nuevo.');
          return null;
        }
        if (r.status === 409) {
          return r.json().then(function (j) {
            avisoHora = !!j && j.error === 'reloj';
            throw new Error('http 409');
          });
        }
        if (!r.ok) throw new Error('http ' + r.status);
        return r.json();
      })
      .then(function (e) {
        if (!e) return;
        avisoHora = false;
        if (!ultimo) {
          if (avisos && avisos.activo()) avisos.vigilar(token);
          $('app').classList.add('entrando');
          setTimeout(function () { $('app').classList.remove('entrando'); }, 800);
        }
        ultimo = e;
        desfase = e.ahora - Date.now();
        ultimoOk = Date.now();
        pintar();
        avisarSiTeNecesita(e);
      }, function () { pintarConexion(); })
      .then(function () { if (token && !document.hidden) timer = setTimeout(consultar, CADA_MS); });
  }

  var PAR_CADA_MS = 2000, parPidio = false;
  // 32 bytes al azar en base64url (43 letras), como las que arma la PC.
  var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  function claveNueva() {
    var b = new Uint8Array(32), t = '';
    window.crypto.getRandomValues(b);
    for (var i = 0; i < 32; i += 3) {
      var n = (b[i] << 16) | ((b[i + 1] || 0) << 8) | (b[i + 2] || 0);
      t += B64.charAt((n >> 18) & 63) + B64.charAt((n >> 12) & 63) + (i + 1 < 32 ? B64.charAt((n >> 6) & 63) : '') + (i + 2 < 32 ? B64.charAt(n & 63) : '');
    }
    return t;
  }
  function finEmparejar() {
    guardar('sloth-qr', null);
    guardar('sloth-par', null);
    qr = null;
    parPidio = false;
    $('emparejando').hidden = true;
  }
  function sinEntrar(titulo, texto) {
    finEmparejar();
    token = leer('sloth-clave');
    if (token) { consultar(); return; }
    sinToken(titulo, texto);
  }
  function entro(clave) {
    finEmparejar();
    guardar('sloth-clave', clave);
    token = clave;
    $('sin-token').hidden = true;
    $('app').hidden = false;
    consultar();
  }
  // Pide entrar con la clave del QR y después pregunta cada 2 s cómo va. Un celu que ya tenía clave la reusa: no suma otro a la lista.
  function emparejar() {
    clearTimeout(timer);
    var propia = leer('sloth-par') || leer('sloth-clave') || claveNueva();
    guardar('sloth-par', propia);
    token = qr;
    // La app abre siempre el enlace del QR. Un celu que ya entró no tiene que ver la pantalla de vincular cada vez:
    // aparece solo si la PC pide aprobarlo de nuevo.
    var conocido = !!leer('sloth-clave');
    var verEspera = function (si) { $('app').hidden = si; $('emparejando').hidden = !si; };
    if (!parPidio) verEspera(!conocido);
    $('sin-token').hidden = true;
    pedirApi('/api/emparejar', parPidio ? { clave: propia, consultar: true } : { clave: propia })
      .then(function (r) {
        if (r.status === 401) { guardar('sloth-par', null); sinEntrar('Este QR ya no sirve', 'En Sloth se regeneró el código. Escaneá el QR nuevo.'); return null; }
        if (!r.json) throw new Error('http ' + r.status);
        return r.json().then(function (j) {
          if (r.ok && j && j.ya === true) { entro(qr); return null; }
          if (r.status === 409 && j && j.error === 'reloj') { $('par-estado').textContent = HORA_CORRIDA; return true; }
          if (!r.ok) { guardar('sloth-par', null); sinEntrar('No se pudo pedir entrar', (j && j.error) || 'La PC no aceptó el pedido.'); return null; }
          if (j.codigo) $('par-codigo').textContent = j.codigo;
          parPidio = true;
          if (j.estado === 'listo') { entro(propia); return null; }
          if (j.estado === 'rechazado') { guardar('sloth-par', null); sinEntrar('No te dejaron entrar', 'En la PC tocaron «No». Si fue un error, escaneá el QR de nuevo.'); return null; }
          if (j.estado === 'vencido') { guardar('sloth-par', null); sinEntrar('Se venció el pedido', 'Pasaron 5 minutos sin respuesta en la PC. Escaneá el QR de nuevo.'); return null; }
          verEspera(true);
          $('par-estado').textContent = 'Esperando la respuesta de la PC…';
          return true;
        });
      })
      .then(null, function () {
        $('par-estado').textContent = 'Sin conexión con la PC. Reintentando…';
        return true;
      })
      .then(function (seguir) { if (seguir && qr && !document.hidden) timer = setTimeout(emparejar, PAR_CADA_MS); });
  }

  var enApp = window.matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || navigator.standalone === true;
  if (!enApp && /iP(hone|od)/.test(navigator.userAgent) && !leer('sloth-pista-ios')) {
    $('pista-ios').hidden = false;
    $('pista-ok').addEventListener('click', function () { $('pista-ios').hidden = true; guardar('sloth-pista-ios', '1'); });
  }


  // Terminal, con dos lazos. «Mirar» deja un pedido abierto en la PC (hasta 20 s) que contesta apenas hay salida
  // nueva; «escribir» manda lo que se teclea en pedidos aparte, de a uno y en orden, y la PC contesta ya.
  // Todo sellado por el mismo canal que el estado. xterm se carga recién al abrirla (pesa ~500 kB).
  var TECLAS = {
    esc: '\x1b', escesc: ['\x1b', '\x1b'], tab: '\t', shifttab: '\x1b[Z', arriba: '\x1b[A', abajo: '\x1b[B', der: '\x1b[C', izq: '\x1b[D',
    ctrlc: '\x03', ctrld: '\x04', enter: '\r', barra: '/', inicio: '\x1b[H', fin: '\x1b[F', repag: '\x1b[5~', avpag: '\x1b[6~'
  };
  // Solo en memoria: lo que se le dice a Claude puede tener datos que no conviene dejar guardados en el celu.
  var TERM_HIST_MAX = 20, termHist = [], termHistI = -1;
  var TERM_MAX = 1500, TERM_ESPERA = 20000, TERM_MARGEN = 8000, TERM_ESCRIBIR_MAX = 10000;
  var term = null, termId = null, termDesde = -1, termCola = [], termTam = null;
  var termCerrada = false, xtermCargando = null, conHistoria = false;
  var termVista = 'pc', termHoriz = false, termAlto = 0, botonesTecla = [];
  var TERM_SEGUIR_INMEDIATO = 8000;
  var TERM_FUENTE_MIN = 8, TERM_FUENTE_MAX = 15, TERM_FUENTE_CELU = 13.5;
  // Con dos dedos la letra se agranda o achica a mano (más allá del ajuste automático); «Vista PC/celu» vuelve al automático.
  var TERM_ZOOM_MIN = 6, TERM_ZOOM_MAX = 28, claveZoom = 'sloth-term-zoom';
  var termZoom = (function () { var z = parseFloat(leer(claveZoom)); return z >= TERM_ZOOM_MIN && z <= TERM_ZOOM_MAX ? z : null; })();
  // «Ajustar» le pide a la PC que angoste la terminal al ancho del celu mientras se la mira. Apagado de fábrica.
  var claveAjustar = 'sloth-term-ajustar', termAjustar = leer(claveAjustar) === 'si';
  // termCols: lo último pedido (0: no hay nada que devolver). termCedido: la PC tomó el control, queda apagado hasta reabrir.
  var termCols = 0, termCedido = false, termTamN = 0, termTamTok = 0, termTamHora = 0, termTamTimer = null, termAjusteTimer = null;
  var TERM_REPEDIR_MS = 3000;
  var ajustando = function () { return termAjustar && !termCedido; };
  aplicarPrefs();
  var termMas = false, termParada = false, termTipo = '', termIguales = 0;
  var termGen = 0, termCtl = null, termMirando = false, termFallas = 0, termPausa = 0, termMirarTimer = null, termWatchdog = null;
  var termEscribiendo = false, termEscFallas = 0, termEscTok = 0, termEscTimer = null, termEscCtl = null, termEscWatchdog = null, termN = 0;
  var TERM_PESO = 3000, TERM_IGUALES = 3;
  // La PC recuerda 10 min los números de escritura que hizo: pasado bastante menos que eso lo que no se confirmó se descarta, nunca se reenvía.
  var TERM_ESCRITURA_MAX_MS = 120000;
  var termNota = '';
  // Identifica a esta página ante la PC: con el número de cada escritura, un reintento no se escribe dos veces.
  var TERM_SESION = (function () {
    var abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789', r = '', b = null;
    try { b = new Uint8Array(16); window.crypto.getRandomValues(b); } catch (e) { b = null; }
    for (var i = 0; i < 16; i++) r += abc.charAt((b ? b[i] : Math.floor(Math.random() * 62)) % 62);
    return r;
  })();

  function cargarXterm() {
    if (window.Terminal) return Promise.resolve();
    if (xtermCargando) return xtermCargando;
    xtermCargando = new Promise(function (resolve, reject) {
      var css = document.createElement('link');
      css.rel = 'stylesheet';
      css.href = '/xterm.css';
      document.head.appendChild(css);
      var js = document.createElement('script');
      js.src = '/xterm.js';
      js.onload = function () { resolve(); };
      js.onerror = function () { xtermCargando = null; reject(new Error('xterm')); };
      document.head.appendChild(js);
    });
    return xtermCargando;
  }

  // xterm mide la celda con la letra que haya al abrirse: si la suya llega después, las letras quedan encimadas.
  function fuenteLista() {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    var espera = new Promise(function (listo) { setTimeout(listo, 1500); });
    return Promise.race([document.fonts.load('12px "JetBrains Mono"').then(null, function () { /* queda la del sistema */ }), espera]);
  }

  function avisoTerm(texto) {
    $('term-aviso').hidden = !texto;
    $('term-aviso').textContent = texto || '';
  }

  // La celda se mide en lo que dibujó xterm (redondea a píxeles de la pantalla); a ojo, el texto se corta.
  function celda() {
    var pantalla = $('term-pantalla').querySelector('.xterm-screen');
    if (!pantalla || !term.cols) return null;
    return { w: pantalla.offsetWidth / term.cols, h: pantalla.offsetHeight / term.rows };
  }
  // Lo que queda para las columnas: el padding y la barra de scroll de xterm.
  var anchoUtil = function () { return $('term-pantalla').clientWidth - 8 - 14; };

  // Sin «Ajustar», la terminal de la PC no cambia de tamaño y el celu solo elige cómo mirarla. «PC» muestra todas las
  // columnas con la letra que entre (con un piso legible; si ni así entran, se desliza de costado). «Celu» usa una letra
  // cómoda y la ventana recorre la pantalla de la PC. Con «Ajustar», letra cómoda y la PC angosta las columnas.
  function encajar(quieto) {
    if (!term || !termTam) return;
    if (term.cols !== termTam.cols || term.rows !== termTam.rows) term.resize(termTam.cols, termTam.rows);
    var px = term.options.fontSize;
    for (var i = 0; i < 3; i++) {
      var c = celda();
      if (!c || !c.w) break;
      var nuevo = termZoom ? termZoom : ajustando() || termVista === 'celu' ? TERM_FUENTE_CELU : Math.max(TERM_FUENTE_MIN, Math.min(TERM_FUENTE_MAX, Math.floor(px * anchoUtil() / (c.w * termTam.cols) * 10) / 10));
      if (Math.abs(nuevo - px) < 0.1) break;
      term.options.fontSize = px = nuevo;
    }
    if (!quieto) seguirCursor();
  }

  // El cursor tiene que verse sin que la pantalla salte: solo se mueve lo que falta para que entre en la ventana.
  function seguirCursor() {
    if (!term || !termTam || !term.buffer) return;
    var c = celda(), p = $('term-pantalla'), s = p.querySelector('.xterm-screen');
    if (!c || !c.w || !s || !p.getBoundingClientRect) return;
    var b = term.buffer.active, pr = p.getBoundingClientRect(), sr = s.getBoundingClientRect();
    var x = sr.left - pr.left + p.scrollLeft + b.cursorX * c.w, y = sr.top - pr.top + p.scrollTop + b.cursorY * c.h;
    var mx = c.w * 2, my = c.h;
    if (x - mx < p.scrollLeft) p.scrollLeft = Math.max(0, x - mx);
    else if (x + c.w + mx > p.scrollLeft + p.clientWidth) p.scrollLeft = x + c.w + mx - p.clientWidth;
    if (y - my < p.scrollTop) p.scrollTop = Math.max(0, y - my);
    else if (y + c.h + my > p.scrollTop + p.clientHeight) p.scrollTop = y + c.h + my - p.clientHeight;
  }

  function alFondo() {
    if (!term) return;
    term.scrollToBottom();
    seguirCursor();
  }

  function columnasQueEntran() {
    var c = celda(), p = $('term-pantalla');
    if (!c || !c.w) return 0;
    var s = window.getComputedStyle(p);
    var util = p.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) - 14;
    return Math.max(20, Math.min(500, Math.floor(util / c.w)));
  }

  // El ancho viaja aparte de lo tipeado y con su propia numeración: la PC descarta uno atrasado que llegue después.
  function enviarTam(tam, fallas) {
    var id = termId, tok = ++termTamTok;
    clearTimeout(termTamTimer);
    termTamHora = Date.now();
    var reintentar = function () {
      if (tok !== termTamTok || termId !== id || document.hidden) return;
      var n = (fallas || 0) + 1;
      termTamTimer = setTimeout(function () { enviarTam(tam, n); }, retardoTerm(n));
    };
    pedirApi('/api/terminal', { id: id, desde: termDesde, soloEscribir: true, sesion: TERM_SESION, n: ++termTamN, tam: tam }, null, tam === 'pc')
      .then(function (r) {
        if (!r.json) throw new Error('http ' + r.status);
        return r.json().then(function (j) {
          if (!r.ok || tok !== termTamTok || termId !== id) return;
          aplicarTam(j);
          if (j.pcMando && tam !== 'pc') cederALaPc();
        });
      })
      .then(null, reintentar);
  }

  function pedirAjuste(forzar) {
    clearTimeout(termAjusteTimer);
    if (!termId || !term || !termTam || !ajustando() || termCerrada || termParada || document.hidden) return;
    var cols = columnasQueEntran();
    if (!cols || (!forzar && cols === termCols)) return;
    termCols = cols;
    enviarTam({ cols: cols, rows: Math.max(5, Math.min(200, termTam.rows)) });
  }

  // Al girar el celu o abrir el teclado la ventana cambia varias veces seguidas: se pide cuando se queda quieta.
  function reajustar() {
    clearTimeout(termAjusteTimer);
    if (termCols) termAjusteTimer = setTimeout(function () { pedirAjuste(false); }, 200);
  }

  function soltarAjuste() {
    clearTimeout(termAjusteTimer);
    if (!termCols) return;
    termCols = 0;
    enviarTam('pc');
  }

  function pintarAjuste() {
    $('term-ajustar').setAttribute('aria-pressed', String(ajustando()));
    // Ajustada, la terminal entra entera con letra cómoda: no hay otra vista que elegir.
    $('term-vista').hidden = ajustando();
  }

  function cederALaPc() {
    termCedido = true;
    soltarAjuste();
    termNota = 'La PC cambió el tamaño de la terminal: «Ajustar» quedó apagado por esta vez.';
    avisoTerm(termNota);
    pintarAjuste();
    encajar();
  }

  // Lo que dice cada respuesta de mirar: si la PC recuperó el control se le cede; si el ancho se perdió (venció, se cortó la red) se repide.
  function conciliarAjuste(j) {
    if (!ajustando()) return;
    if (!termCols) pedirAjuste(true);
    else if (j.pcMando) cederALaPc();
    else if (!j.ajustado && Date.now() - termTamHora > TERM_REPEDIR_MS) pedirAjuste(true);
  }

  var esHorizontal = function () { return !!(window.matchMedia && window.matchMedia('(orientation: landscape)').matches); };
  var claveVista = function () { return 'sloth-term-vista-' + (termHoriz ? 'h' : 'v'); };
  function pintarVista() {
    var b = $('term-vista');
    b.textContent = termVista === 'celu' ? 'Vista celu' : 'Vista PC';
    b.setAttribute('data-vista', termVista);
    b.setAttribute('aria-label', termVista === 'celu' ? 'Vista celu. Tocá para ver la pantalla entera de la PC' : 'Vista PC. Tocá para ver con letra grande');
  }
  // La elección se recuerda por orientación: acostado conviene otra que parado.
  function elegirVista() {
    var guardada = leer(claveVista());
    // En la app y parado, ajustar todas las columnas de la PC deja una letra ilegible: se arranca con la cómoda.
    termVista = guardada === 'celu' || (!guardada && enSlothApp && !termHoriz) ? 'celu' : 'pc';
    pintarVista();
  }

  // La terminal ocupa solo lo que se ve: con el teclado virtual abierto, la ventana visible es más baja que la página.
  function cajaVisible() {
    var el = $('term'), vv = window.visualViewport;
    el.style.top = (vv ? vv.offsetTop : 0) + 'px';
    el.style.height = (vv ? vv.height : window.innerHeight) + 'px';
    el.style.bottom = 'auto';
    var alto = vv ? vv.height : window.innerHeight;
    // Con poca altura (teclado abierto, celu acostado) no entran el cuadro y la botonera: queda el que se está usando.
    if (el.classList) el.classList.toggle('bajo', alto < 420);
    return alto;
  }

  function alCambiarVentana() {
    if (!termId || !term) return;
    var alto = cajaVisible();
    var h = esHorizontal();
    if (h !== termHoriz) { termHoriz = h; elegirVista(); }
    encajar();
    reajustar();
    if (alto < termAlto) alFondo();
    termAlto = alto;
  }

  // Lo que sale de teclear en xterm no es todo del usuario: contesta solo a las consultas del programa (posición del
  // cursor, atributos, colores) y avisa foco y toques de mouse. A la terminal de la PC solo va lo que se tipeó.
  // Se deja pasar ESC[1;2R a ESC[1;8R (F3 con modificador: no se distingue de una posición en la fila 1) y la rueda del mouse
  // (ESC[<64;x;yM y ESC[<65;x;yM), que es el usuario deslizando en un programa que pidió mouse.
  var AUTOMATICAS = /(\x1b\[200~[\s\S]*?(?:\x1b\[201~|$))|\x1b\[[?>=]?[\d;:]*\$y|\x1b\[(?!1;[2-8]R)\??\d+;\d+R|\x1b\[[?>=][\d;]*c|\x1b\[\??\d+(?:;\d+)*n|\x1b\[\d+(?:;\d+)*t|\x1b\[[IO]|\x1b\[<(?!6[45];)\d+;\d+;\d+[Mm]|\x1b\[M[\x20-\uffff]{3}|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1bP[^\x1b]*\x1b\\/g;
  // Dos veces o más: al sacar una secuencia pueden juntarse los restos y formar otra.
  function sinAutomaticas(t) {
    for (var i = 0; i < 16; i++) {
      var r = t.replace(AUTOMATICAS, function (m, pegado) { return pegado ? m : ''; });
      if (r === t) break;
      t = r;
    }
    return t;
  }

  // Cuánto ocupa lo que se escribe dentro del JSON del pedido (bytes UTF-8 ya escapados): la PC no acepta
  // sobres de más de 8192 y un ESC pegado pesa 6, una letra con tilde 2.
  function unidades(t, i) {
    var c = t.charCodeAt(i), d = t.charCodeAt(i + 1);
    return c >= 0xd800 && c < 0xdc00 && d >= 0xdc00 && d < 0xe000 ? 2 : 1;
  }
  function pesoCar(t, i, u) {
    var c = t.charCodeAt(i);
    if (u === 2) return 4;
    if (c === 34 || c === 92 || c === 8 || c === 9 || c === 10 || c === 12 || c === 13) return 2;
    if (c < 32) return 6;
    if (c < 128) return 1;
    if (c < 2048) return 2;
    if (c >= 0xd800 && c < 0xe000) return 6;
    return 3;
  }

  function encolar(texto, aparte) {
    if (termCerrada || !texto) return;
    var i = 0;
    while (i < texto.length) {
      var ult = termCola[termCola.length - 1];
      var junta = !aparte && !!ult && !ult.aparte && !ult.n;
      var p = junta ? ult.p : 0, largo = junta ? ult.t.length : 0, ini = i;
      while (i < texto.length) {
        var u = unidades(texto, i), w = pesoCar(texto, i, u);
        if (p + w > TERM_PESO || largo + (i - ini) + u > TERM_MAX) break;
        p += w;
        i += u;
      }
      if (i === ini) { termCola.push({ t: '', p: 0, aparte: false }); continue; }
      if (junta) { ult.t += texto.slice(ini, i); ult.p = p; }
      else termCola.push({ t: texto.slice(ini, i), p: p, aparte: !!aparte });
    }
    pintarCola();
    enviarEscritura();
  }

  var retardoTerm = function (fallas) { return fallas ? Math.min(4000, 250 * Math.pow(2, fallas - 1)) : 0; };
  var botonesTerm = function () {
    for (var i = 0; i < botonesTecla.length; i++) botonesTecla[i].disabled = termCerrada || termParada;
    pintarCola();
  };

  // Lo que no llega se ve y se puede tirar: si no, con la red caída cada toque se acumula y sale todo junto al volver.
  var aVista = function (t) {
    return t.replace(/\r/g, '⏎').replace(/\x1b\[[\d;]*[A-Za-z~]|\x1b/g, '⎋').replace(/[\x00-\x1f\x7f]/g, '');
  };
  function pintarCola() {
    var hay = termCola.length > 0 && termEscFallas > 0 && !termCerrada && !termParada;
    $('term-cola').hidden = !hay;
    if (!hay) return;
    var t = '';
    for (var i = 0; i < termCola.length && t.length < 60; i++) t += aVista(termCola[i].t);
    if (t.length > 60) t = t.slice(0, 59) + '…';
    $('term-cola-texto').textContent = 'Sin llegar a la PC: ' + (t || 'teclas');
  }

  function descartarCola() {
    var viajaba = !!(termCola[0] && termCola[0].n);
    soltarEscribir();
    termCola = [];
    termEscFallas = 0;
    termNota = viajaba ? 'Descartado. Lo primero ya había salido: puede que haya llegado a la PC.' : '';
    avisoTerm(termNota);
    pintarCola();
  }

  function limpiarTexto(t) {
    return t.replace(/[\x00-\x1f\x7f]+/g, ' ');
  }

  // El cuadro propio deja usar el dictado y el autocorrector del celu, que en la terminal no andan. El Enter va
  // en otro pedido, igual que al tipear en la terminal, para que Claude no lo tome como parte de lo pegado.
  function mandarTexto() {
    var campo = $('term-texto');
    var t = limpiarTexto(campo.value || '');
    if (termCerrada || termParada || !termId || !t.trim()) return;
    encolar(t, true);
    encolar(TECLAS.enter, true);
    if (termHist[termHist.length - 1] !== t) termHist.push(t);
    if (termHist.length > TERM_HIST_MAX) termHist.shift();
    termHistI = -1;
    campo.value = '';
    $('term-hist').disabled = false;
  }

  // Cada toque trae uno más viejo; después del primero vuelve el cuadro vacío.
  function historialAnterior() {
    if (!termHist.length) return;
    termHistI = termHistI < 0 ? termHist.length - 1 : termHistI - 1;
    $('term-texto').value = termHistI < 0 ? '' : termHist[termHistI];
  }

  // Solo una app de Android que sepa grabar, y con la PC diciendo que este celu puede.
  function pintarAdjuntos() {
    var hay = !!(avisos && typeof avisos.grabar === 'function' && ultimo && ultimo.adjuntos);
    $('term-audio').hidden = !hay;
    $('term-foto').hidden = !hay;
    if (!hay) elegirFoto(false);
  }

  function elegirFoto(si) {
    $('term-foto-de').hidden = !si;
    $('term-foto').setAttribute('aria-expanded', String(si));
  }

  function mandandoAdjunto(texto) {
    $('term-mandando').hidden = !texto;
    $('term-mandando').textContent = texto || '';
  }

  function soltarAdjuntos() {
    mandandoAdjunto('');
    elegirFoto(false);
  }

  function puedeAdjuntar() {
    return !!termId && !termCerrada && !termParada && $('term-mandando').hidden;
  }

  function notaTerm(texto) {
    termNota = texto;
    avisoTerm(texto);
  }

  // Lo que vuelve de la PC se suma al cuadro y no se manda: primero lo revisa la persona.
  function sumarAlCuadro(texto) {
    var campo = $('term-texto');
    var junto = campo.value && !/\s$/.test(campo.value) ? campo.value + ' ' + texto : campo.value + texto;
    if (junto.length > campo.maxLength) return notaTerm('No entra en el cuadro: mandá lo que tenés escrito y probá de nuevo.');
    campo.value = junto;
  }

  // Lo llama la app de Android con cómo va el audio o la foto. La grabación la muestra y la corta la app.
  window.slothAdjunto = function (a) {
    if (!a || !termId || a.id !== termId) return;
    // Rechazó un segundo pedido: el anterior sigue en curso.
    if (a.estado === 'ocupado') return notaTerm(a.error);
    var audio = a.tipo === 'audio';
    mandandoAdjunto(a.estado === 'mandando' ? (audio ? 'Pasando el audio a texto…' : 'Mandando la foto…') : '');
    if (a.estado === 'error') notaTerm(a.error);
    else if (a.estado === 'listo') sumarAlCuadro(audio ? a.texto : 'Mirá esta imagen: "' + a.ruta + '" ');
  };

  // Lo que llegue de un pedido de mirar anterior a esto ya no vale: se compara termGen.
  function soltarMirar() {
    termGen++;
    clearTimeout(termMirarTimer);
    clearTimeout(termWatchdog);
    if (termCtl) { try { termCtl.abort(); } catch (e) { /* ya estaba cortado */ } termCtl = null; }
    termMirando = false;
  }

  function soltarEscribir() {
    termEscTok++;
    clearTimeout(termEscTimer);
    termEscTimer = null;
    clearTimeout(termEscWatchdog);
    if (termEscCtl) { try { termEscCtl.abort(); } catch (e) { /* ya estaba cortado */ } termEscCtl = null; }
    termEscribiendo = false;
  }

  function aplicarTam(j) {
    var cambio = !termTam || termTam.cols !== j.cols || termTam.rows !== j.rows;
    if (cambio) { termTam = { cols: j.cols, rows: j.rows }; encajar(); }
    return cambio;
  }

  function aplicarEstado(j) {
    termCerrada = !j.viva;
    avisoTerm(termCerrada ? 'La terminal está cerrada en la PC. Abrila ahí para seguir desde acá.' : termNota);
    botonesTerm();
  }

  var tipoDeError = function (err) {
    var m = err && err.message;
    return m === 'grande' || m === 'sello' ? m : m === 'http 429' ? 'ocupada' : 'red';
  };

  function rechazoDeLaPc(j) {
    termCerrada = true;
    termCola = [];
    avisoTerm(j && j.error === 'reloj' ? HORA_CORRIDA : (j && j.error) || 'La PC no dejó abrir la terminal.');
    botonesTerm();
  }

  function falloMirar(tipo) {
    termMas = false;
    termFallas++;
    termPausa = retardoTerm(termFallas);
    if (tipo === 'red' || tipo === 'ocupada') {
      termTipo = '';
      termIguales = 0;
      if (termFallas >= 2) avisoTerm(tipo === 'ocupada' ? 'La PC está ocupada. Reintentando…' : 'Sin conexión con la PC. Reintentando…');
      return;
    }
    // La PC sí contestó: lo que se mira no cambia nada allá, se pide de nuevo desde el mismo punto.
    termIguales = tipo === termTipo ? termIguales + 1 : 1;
    termTipo = tipo;
    var motivo = tipo === 'grande' ? 'La respuesta de la PC era demasiado grande para el celu.' : 'No pude leer la respuesta de la PC.';
    if (termIguales >= TERM_IGUALES) {
      termParada = true;
      termCola = [];
      avisoTerm(motivo + ' Volvé a las sesiones y abrí la terminal de nuevo.');
    } else avisoTerm(motivo + ' Reintentando…');
  }

  function programarMirar() {
    if (termParada) return;
    if (termPausa > 0) termMirarTimer = setTimeout(mirar, termPausa);
    else mirar();
  }

  function mirar() {
    clearTimeout(termMirarTimer);
    if (!termId || !term || termMirando || termParada || document.hidden) return;
    var id = termId, gen = termGen;
    var espera = termDesde < 0 || termMas ? 0 : TERM_ESPERA;
    var ctl = window.AbortController ? new AbortController() : null;
    var t0 = Date.now();
    termCtl = ctl;
    termMirando = true;
    termWatchdog = setTimeout(function () {
      if (gen !== termGen) return;
      soltarMirar();
      falloMirar('red');
      programarMirar();
    }, espera + TERM_MARGEN);
    pedirApi('/api/terminal', { id: id, desde: termDesde, espera: espera, sesion: TERM_SESION }, ctl ? ctl.signal : null)
      .then(function (r) {
        if (gen !== termGen) return null;
        if (r.status === 401) { perdioEscrito = termCola.length > 0 || termEscribiendo; cerrarTerminal(false); consultar(); return null; }
        if (!r.json) throw new Error('http ' + r.status);
        return r.json().then(function (j) { return { r: r, j: j }; });
      })
      .then(function (x) {
        if (!x || gen !== termGen) return;
        termFallas = 0;
        termTipo = '';
        termIguales = 0;
        termPausa = 0;
        if (!x.r.ok) {
          rechazoDeLaPc(x.j);
          termPausa = 2000;
          return;
        }
        var j = x.j;
        // Primero el tamaño: lo que llega se dibujó para ese ancho.
        var cambio = aplicarTam(j);
        if (j.reinicio) term.reset();
        // Con la PC más ancha que el celu, lo que llega puede dejar el cursor fuera de la ventana: se lo sigue siempre. Con una pantalla
        // entera (la foto al abrir) medir el cursor en el callback fuerza un layout de más sobre miles de líneas: se hace un rato después.
        if (j.datos) {
          var grande = j.datos.length > TERM_SEGUIR_INMEDIATO;
          term.write(j.datos, function () {
            if (cambio || j.reinicio) term.scrollToBottom();
            if (grande) setTimeout(seguirCursor, 150); else seguirCursor();
          });
        }
        termDesde = j.hasta;
        termMas = !!j.mas;
        aplicarEstado(j);
        conciliarAjuste(j);
        // Una respuesta vacía casi enseguida (la PC soltó la espera) no puede volverse un lazo apretado.
        if (termCerrada) termPausa = 2000;
        else if (espera > 0 && !j.datos && !j.reinicio && !j.mas && !cambio && Date.now() - t0 < 400) termPausa = 500;
      }, function (err) {
        if (gen !== termGen) return;
        falloMirar(tipoDeError(err));
      })
      .then(function () {
        if (gen !== termGen) return;
        clearTimeout(termWatchdog);
        termCtl = null;
        termMirando = false;
        botonesTerm();
        programarMirar();
      });
  }

  function quitarEscrito(item) {
    if (termCola[0] === item) termCola.shift();
    pintarCola();
  }

  function programarEscritura() {
    if (!termEscFallas) enviarEscritura();
    else termEscTimer = setTimeout(function () { termEscTimer = null; enviarEscritura(); }, retardoTerm(termEscFallas));
  }

  function falloEscribir(tipo) {
    termEscFallas++;
    if (termEscFallas >= 2) avisoTerm(tipo === 'ocupada' ? 'La PC está ocupada. Reintentando…' : 'Sin conexión con la PC. Reintentando…');
    pintarCola();
  }

  // Un pedido por vez y en orden. Mientras no haya respuesta el item sigue en la cola con su número: si la
  // red falla se reenvía igual y la PC, que ya lo hizo, no lo repite.
  function enviarEscritura() {
    // Con un reintento esperando su backoff, teclear más no lo adelanta.
    if (termEscTimer || !termId || !term || termEscribiendo || termParada || termCerrada || document.hidden) return;
    var item = termCola[0];
    if (!item) return;
    if (!item.n) {
      item.n = ++termN;
      item.env = Date.now();
    } else if (Date.now() - item.env > TERM_ESCRITURA_MAX_MS) {
      quitarEscrito(item);
      termEscFallas = 0;
      if (item.t) termNota = 'No sé si llegó lo último que escribiste desde el celu. Revisá la terminal.';
      avisoTerm(termNota);
      enviarEscritura();
      return;
    }
    var pedido = { id: termId, desde: termDesde, soloEscribir: true, sesion: TERM_SESION, n: item.n };
    pedido.escribir = item.t;
    var tok = ++termEscTok;
    var ctl = window.AbortController ? new AbortController() : null;
    termEscCtl = ctl;
    termEscribiendo = true;
    termEscWatchdog = setTimeout(function () {
      if (tok !== termEscTok) return;
      soltarEscribir();
      falloEscribir('red');
      programarEscritura();
    }, TERM_ESCRIBIR_MAX);
    pedirApi('/api/terminal', pedido, ctl ? ctl.signal : null)
      .then(function (r) {
        if (tok !== termEscTok) return null;
        if (r.status === 401) { perdioEscrito = true; cerrarTerminal(false); consultar(); return null; }
        if (!r.json) throw new Error('http ' + r.status);
        return r.json().then(function (j) { return { r: r, j: j }; });
      })
      .then(function (x) {
        if (!x || tok !== termEscTok) return;
        termEscFallas = 0;
        if (!x.r.ok) { rechazoDeLaPc(x.j); return; }
        termNota = '';
        quitarEscrito(item);
        aplicarTam(x.j);
        aplicarEstado(x.j);
      }, function (err) {
        if (tok !== termEscTok) return;
        if (err && (err.message === 'grande' || err.message === 'sello')) {
          // La PC sí contestó (y ya escribió lo que iba): no se reenvía, o se escribiría dos veces.
          quitarEscrito(item);
          avisoTerm('No pude leer la respuesta de la PC: puede que lo último que escribiste no haya llegado.');
        } else falloEscribir(tipoDeError(err));
      })
      .then(function () {
        if (tok !== termEscTok) return;
        clearTimeout(termEscWatchdog);
        termEscCtl = null;
        termEscribiendo = false;
        programarEscritura();
      });
  }

  function reanudarTerm() {
    if (!termId || !term) return;
    soltarMirar();
    clearTimeout(termEscTimer);
    termEscTimer = null;
    mirar();
    enviarEscritura();
    pedirAjuste(true);
  }

  function abrirTerminal(id, nombre, cuenta) {
    soltarMirar();
    soltarEscribir();
    termId = id;
    termDesde = -1;
    termCola = [];
    termTam = null;
    termCerrada = false;
    termFallas = 0;
    termEscFallas = 0;
    termPausa = 0;
    termMas = false;
    termParada = false;
    termTipo = '';
    termIguales = 0;
    termNota = '';
    termHistI = -1;
    termCols = 0;
    termCedido = false;
    pintarAjuste();
    soltarAdjuntos();
    pintarAdjuntos();
    $('term-texto').value = '';
    $('term-nombre').textContent = nombre;
    $('term-sub').textContent = cuenta || '';
    $('term-sub').hidden = !cuenta;
    $('term').hidden = false;
    botonesTerm();
    if (raiz.classList) raiz.classList.add('con-term');
    termHoriz = esHorizontal();
    elegirVista();
    termAlto = cajaVisible();
    avisoTerm('Abriendo la terminal…');
    if (!conHistoria) {
      conHistoria = true;
      window.addEventListener('popstate', function () { if (termId) cerrarTerminal(true); });
    }
    try { history.pushState({ terminal: id }, ''); } catch (e) { /* sin historial */ }
    Promise.all([cargarXterm(), fuenteLista()]).then(function () {
      if (termId !== id) return;
      if (!term) {
        term = new window.Terminal({
          fontFamily: '"JetBrains Mono", ui-monospace, "Cascadia Mono", Menlo, monospace',
          fontSize: 12, scrollback: 5000, cursorBlink: true,
          theme: { background: '#0B0D10', foreground: '#E8EAED', cursor: '#8CC2FF', selectionBackground: '#2A3A4F' }
        });
        term.open($('term-pantalla'));
        term.onData(function (d) {
          var t = sinAutomaticas(d);
          // El Enter va en otro pedido: pegado al texto, Claude lo toma como parte de lo pegado y no lo manda. Lo que empieza con ESC
          // (flechas, Esc) tampoco se junta con lo que sigue: ESC y después «[I» tecleados aparte no tienen que parecer un reporte de foco.
          if (t) encolar(t, t === '\r' || t.charAt(0) === '\x1b');
        });
        window.addEventListener('resize', alCambiarVentana);
        window.addEventListener('orientationchange', alCambiarVentana);
        if (window.visualViewport) {
          window.visualViewport.addEventListener('resize', alCambiarVentana);
          window.visualViewport.addEventListener('scroll', alCambiarVentana);
        }
      } else term.reset();
      alCambiarVentana();
      mirar();
      enviarEscritura();
    }, function () { avisoTerm('No se pudo cargar la terminal. Revisá la conexión con la PC.'); });
  }

  function cerrarTerminal(desdeHistoria) {
    if (!termId) return;
    soltarAjuste();
    if (avisos && avisos.cancelar) avisos.cancelar();
    soltarAdjuntos();
    termId = null;
    termCola = [];
    soltarMirar();
    soltarEscribir();
    var el = $('term');
    el.hidden = true;
    el.style.top = el.style.height = el.style.bottom = '';
    if (raiz.classList) raiz.classList.remove('con-term');
    if (!desdeHistoria) { try { history.back(); } catch (e) { /* sin historial */ } }
  }

  $('term-volver').addEventListener('click', function () { cerrarTerminal(false); });
  $('term-vista').addEventListener('click', function () {
    termVista = termVista === 'celu' ? 'pc' : 'celu';
    guardar(claveVista(), termVista);
    termZoom = null;
    guardar(claveZoom, '');
    pintarVista();
    encajar();
  });
  $('term-ajustar').addEventListener('click', function () {
    termAjustar = !ajustando();
    termCedido = false;
    guardar(claveAjustar, termAjustar ? 'si' : 'no');
    termNota = '';
    if (!termCerrada) avisoTerm('');
    pintarAjuste();
    if (!termAjustar) soltarAjuste();
    encajar();
    pedirAjuste(true);
  });
  var pinza = null;
  var entreDedos = function (t) { return Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY); };
  $('term-pantalla').addEventListener('touchstart', function (ev) {
    pinza = term && ev.touches.length === 2 ? { d: entreDedos(ev.touches) || 1, f: term.options.fontSize } : null;
  }, { passive: true });
  $('term-pantalla').addEventListener('touchmove', function (ev) {
    if (!pinza || !term || ev.touches.length !== 2) return;
    var f = Math.max(TERM_ZOOM_MIN, Math.min(TERM_ZOOM_MAX, Math.round(pinza.f * entreDedos(ev.touches) / pinza.d * 10) / 10));
    var antes = term.options.fontSize;
    if (f === antes) return;
    termZoom = f;
    encajar(true);
    // La pantalla de la PC no cambia: al crecer la letra, lo que se miraba se queda en su lugar.
    var p = $('term-pantalla'), r = term.options.fontSize / antes;
    p.scrollLeft *= r;
    p.scrollTop *= r;
  }, { passive: true });
  var soltarPinza = function (ev) {
    if (ev.touches.length >= 2) return;
    if (pinza && termZoom) { guardar(claveZoom, String(termZoom)); reajustar(); }
    pinza = null;
  };
  $('term-pantalla').addEventListener('touchend', soltarPinza, { passive: true });
  $('term-pantalla').addEventListener('touchcancel', soltarPinza, { passive: true });
  // El foco tiene que salir de un toque del usuario (iOS no abre el teclado si no): xterm enfoca su textarea oculto y de ahí sale lo tipeado.
  $('term-pantalla').addEventListener('click', function () { if (term && !termCerrada) term.focus(); });
  $('term-pantalla').addEventListener('focusin', function () { setTimeout(alFondo, 350); });
  if (document.querySelectorAll) {
    [].forEach.call(document.querySelectorAll('[data-tecla]'), function (b) {
      botonesTecla.push(b);
      // Con el dedo sobre una tecla el foco no se mueve: si se movía, el teclado se cerraba en cada toque.
      b.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
      b.addEventListener('click', function () {
        var v = TECLAS[b.getAttribute('data-tecla')];
        var lista = typeof v === 'string' ? [v] : v || [];
        for (var i = 0; i < lista.length; i++) encolar(lista[i], true);
      });
    });
  }
  botonesTecla.push($('term-texto'), $('term-mandar'), $('term-a-texto'), $('term-audio'), $('term-foto'));
  $('term-audio').addEventListener('click', function () {
    if (!puedeAdjuntar()) return;
    elegirFoto(false);
    avisos.anotar(token);
    avisos.grabar(termId);
  });
  $('term-foto').addEventListener('click', function () { if (puedeAdjuntar()) elegirFoto($('term-foto-de').hidden); });
  [].forEach.call($('term-foto-de').querySelectorAll('button'), function (b) {
    b.addEventListener('click', function () {
      elegirFoto(false);
      if (!puedeAdjuntar()) return;
      avisos.anotar(token);
      avisos.foto(termId, b.getAttribute('data-origen'));
    });
  });
  ['term-audio', 'term-foto'].forEach(function (id) {
    $(id).addEventListener('mousedown', function (ev) { ev.preventDefault(); });
  });
  $('term-escribir').addEventListener('submit', function (ev) { ev.preventDefault(); mandarTexto(); });
  // Mandar y el historial no se llevan el foco: el teclado del celu queda abierto para seguir escribiendo.
  $('term-mandar').addEventListener('mousedown', function (ev) { ev.preventDefault(); });
  $('term-hist').addEventListener('mousedown', function (ev) { ev.preventDefault(); });
  $('term-hist').addEventListener('click', historialAnterior);
  $('term-descartar').addEventListener('click', descartarCola);
  // Con poca altura el cuadro se esconde detrás de este botón; el foco sale del mismo toque, o iOS no abre el teclado.
  $('term-a-texto').addEventListener('click', function () {
    if ($('term').classList) $('term').classList.add('escribiendo');
    $('term-texto').focus();
  });
  $('term-texto').addEventListener('focus', function () { if ($('term').classList) $('term').classList.add('escribiendo'); });
  $('term-texto').addEventListener('blur', function () { if ($('term').classList) $('term').classList.remove('escribiendo'); });

  document.addEventListener('visibilitychange', function () {
    // La lista desplegada de un select es una ventana aparte del WebView y podría quedar encima del bloqueo de la app.
    if (document.hidden && document.activeElement && document.activeElement.tagName === 'SELECT') document.activeElement.blur();
    if (document.hidden) { clearTimeout(timer); soltarAjuste(); soltarMirar(); clearTimeout(termEscTimer); termEscTimer = null; }
    else { consultar(); reanudarTerm(); }
  });
  window.addEventListener('online', reanudarTerm);
  window.addEventListener('pageshow', reanudarTerm);
  consultar();
})();
