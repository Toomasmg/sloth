const { invoke } = window.__TAURI__.core
const $ = (id) => document.getElementById(id)
const decir = (texto) => { $('error').textContent = texto }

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

async function escanear() {
  let permiso = await invoke('plugin:barcode-scanner|check_permissions')
  if (permiso.camera !== 'granted') permiso = await invoke('plugin:barcode-scanner|request_permissions')
  if (permiso.camera !== 'granted') throw new Error('Sin permiso de cámara. Podés pegar el enlace a mano.')
  const leido = await invoke('plugin:barcode-scanner|scan', { formats: ['QR_CODE'], windowed: false })
  await invoke('vincular', { texto: leido.content })
}

async function pintar() {
  const direccion = await invoke('pc')
  $('direccion').textContent = direccion ?? ''
  $('pasos').hidden = Boolean(direccion)
  for (const id of ['vinculada', 'abrir', 'olvidar']) $(id).hidden = !direccion
  $('escanear').querySelector('span').textContent = direccion ? 'Escanear otro QR' : 'Escanear el QR'
  return direccion
}

const abrir = () => intentar($('abrir'), 'Conectando…', () => invoke('abrir'))

async function arrancar() {
  // Solo al abrir la app: al volver atrás desde la PC hay que poder quedarse en esta pantalla.
  if ((await pintar()) && !sessionStorage.getItem('abierta')) {
    sessionStorage.setItem('abierta', '1')
    await abrir()
  }
}

$('abrir').addEventListener('click', abrir)
$('escanear').addEventListener('click', () => intentar($('escanear'), 'Abriendo la cámara…', escanear))
$('pegar').addEventListener('submit', (e) => {
  e.preventDefault()
  intentar(e.submitter, 'Conectando…', () => invoke('vincular', { texto: $('enlace').value }))
})
$('olvidar').addEventListener('click', async () => {
  const boton = $('olvidar')
  if (!boton.dataset.seguro) {
    boton.dataset.seguro = '1'
    boton.textContent = 'Tocá de nuevo para olvidarla'
    setTimeout(() => { delete boton.dataset.seguro; boton.textContent = 'Olvidar esta PC' }, 4000)
    return
  }
  delete boton.dataset.seguro
  boton.textContent = 'Olvidar esta PC'
  try {
    await invoke('olvidar')
    await pintar()
  } catch (e) {
    decir(String(e))
  }
})
arrancar().catch((e) => decir(String(e)))
