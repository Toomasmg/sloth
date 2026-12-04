const { invoke } = window.__TAURI__.core
const $ = (id) => document.getElementById(id)
// Los avisos se van solos (o al tocarlos): uno viejo en pantalla parece que el problema sigue.
const AVISO_MS = 6000
let avisoFin = null
const decir = (texto) => {
  clearTimeout(avisoFin)
  $('error').textContent = texto
  if (texto) avisoFin = setTimeout(() => decir(''), AVISO_MS)
}

async function intentar(boton, mientras, tarea) {
  const rotulo = boton.querySelector('span') ?? boton
  const antes = rotulo.textContent
  decir('')
  boton.disabled = true
  rotulo.textContent = mientras
  try {
    await tarea()
  } catch (e) {
    decir(String(e?.message ?? e))
    await pintar()
  } finally {
    boton.disabled = false
    rotulo.textContent = antes
  }
}

async function vincular(texto) {
  if (await invoke('es_otra', { texto })) window.SlothAvisos?.apagar()
  await invoke('vincular', { texto })
}

async function escanear() {
  let permiso = await invoke('plugin:barcode-scanner|check_permissions')
  if (permiso.camera !== 'granted') permiso = await invoke('plugin:barcode-scanner|request_permissions')
  if (permiso.camera !== 'granted') throw new Error('Sin permiso de cámara. Podés pegar el enlace a mano.')
  const leido = await invoke('plugin:barcode-scanner|scan', { formats: ['QR_CODE'], windowed: false })
  await vincular(leido.content)
}

async function pintar() {
  const direccion = await invoke('pc')
  $('direccion').textContent = direccion ?? ''
  $('pasos').hidden = Boolean(direccion)
  for (const id of ['vinculada', 'abrir', 'olvidar']) $(id).hidden = !direccion
  $('manual').hidden = Boolean(direccion)
  $('escanear').classList.toggle('principal', !direccion)
  $('escanear').querySelector('span').textContent = direccion ? 'Escanear otro QR' : 'Escanear el QR'
  pintarSolo()
  return direccion
}

const abrir = () => intentar($('abrir'), 'Conectando…', () => invoke('abrir'))

// La animación de inicio se ve entera aunque la PC conteste al instante.
const PORTADA_MS = 2800
let cancelado = false

function mostrarInicio() {
  $('inicio').hidden = false
  $('portada').classList.add('fuera')
  setTimeout(() => { $('portada').hidden = true }, 450)
}

// Buscar, bajar e instalar es cosa de la app de Android: acá solo se muestra cómo va.
const actualizacion = () => window.SlothAvisos?.actualizacion ? JSON.parse(window.SlothAvisos.actualizacion()) : null

function pintarSolo() {
  const estado = actualizacion()
  $('solo').hidden = !estado
  if (estado) $('solo').setAttribute('aria-checked', String(estado.solo))
}
window.slothActualiza = pintarSolo

const FASES = {
  bajando: 'Bajando…',
  instalando: 'Instalando: si Sloth se cierra, volvé a abrirlo.',
  confirmar: 'Aceptá la instalación en el cartel de Android.',
}
let avance = null
function seguir() {
  clearInterval(avance)
  avance = setInterval(() => {
    const { fase, detalle } = actualizacion()
    $('version-estado').textContent = fase === 'error' ? detalle : FASES[fase] ?? ''
    $('version-si').disabled = fase === 'bajando' || fase === 'instalando'
    if (!fase || fase === 'error') clearInterval(avance)
  }, 500)
}

async function entrar() {
  sessionStorage.setItem('abierta', '1')
  try {
    await invoke('abrir')
  } catch (e) {
    sessionStorage.removeItem('abierta')
    mostrarInicio()
    decir(String(e?.message ?? e))
  }
}

function ofrecer(nueva, direccion) {
  mostrarInicio()
  $('version').hidden = false
  $('version-n').textContent = nueva.version
  $('version-si').onclick = () => {
    $('version-si').disabled = true
    window.SlothAvisos.actualizar()
    seguir()
  }
  $('version-no').onclick = () => {
    clearInterval(avance)
    window.SlothAvisos.desistir()
    $('version').hidden = true
    if (direccion) entrar()
  }
}

async function arrancar() {
  const direccion = await pintar()
  if (sessionStorage.getItem('abierta')) {
    // Volver atrás desde la PC cierra la app: mostrar acá la pantalla de vincular confunde a quien ya está vinculado.
    if (direccion) return invoke('salir')
    sessionStorage.removeItem('abierta')
    $('portada').hidden = true
    $('inicio').hidden = false
    return
  }
  await new Promise((listo) => setTimeout(listo, PORTADA_MS))
  if (cancelado) return
  // La búsqueda la arrancó la app al abrirse: si GitHub tarda más que la portada, se entra igual.
  const nueva = actualizacion()
  if (nueva?.pide) return ofrecer(nueva, direccion)
  if (!direccion) return mostrarInicio()
  await entrar()
}

// Salida de emergencia sin botón: si la PC dejó afuera a este celu y su página no ofrece volver a escanear,
// mantener apretado el logo al abrir evita entrar solo.
let apretado = null
$('portada').addEventListener('pointerdown', () => { apretado = setTimeout(() => { cancelado = true; mostrarInicio() }, 700) })
for (const fin of ['pointerup', 'pointercancel']) $('portada').addEventListener(fin, () => clearTimeout(apretado))
window.addEventListener('pageshow', (e) => { if (e.persisted) arrancar().catch((err) => decir(String(err))) })
$('error').addEventListener('click', () => decir(''))
$('abrir').addEventListener('click', abrir)
$('solo').addEventListener('click', () => window.SlothAvisos.actualizarSolo($('solo').getAttribute('aria-checked') !== 'true'))
$('escanear').addEventListener('click', () => intentar($('escanear'), 'Abriendo la cámara…', escanear))
$('pegar').addEventListener('submit', (e) => {
  e.preventDefault()
  intentar(e.submitter, 'Conectando…', () => vincular($('enlace').value))
})
$('olvidar').addEventListener('click', async () => {
  const boton = $('olvidar')
  if (!boton.dataset.seguro) {
    boton.dataset.seguro = '1'
    boton.textContent = 'Tocá de nuevo para cerrar sesión'
    setTimeout(() => { delete boton.dataset.seguro; boton.textContent = 'Cerrar sesión' }, 4000)
    return
  }
  delete boton.dataset.seguro
  boton.textContent = 'Cerrar sesión'
  try {
    await invoke('olvidar')
    window.SlothAvisos?.apagar()
    await pintar()
  } catch (e) {
    decir(String(e))
  }
})
arrancar().catch((e) => { mostrarInicio(); decir(String(e)) })
