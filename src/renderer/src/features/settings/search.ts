import type { SlothIconName } from '../../icons/SlothIcons'
import { SHORTCUT_ACTIONS } from '../../shortcuts'
import type { SectionId } from './bus'
import { visibles } from './sections/atajos-lista'

/** Secciones del panel izquierdo, en el orden del diseño. */
export interface NavItem {
  id: SectionId
  name: string
  sub: string
  /** Color del ícono de la fila (el diseño lo usa como fondo del ícono). */
  color: string
  icon: SlothIconName
  /** Separador antes de esta sección. */
  sepBefore?: boolean
}

export const NAV: readonly NavItem[] = [
  {
    id: 'cuentas',
    name: 'Cuentas',
    sub: 'Tus cuentas de Claude Code: color, plan y tope de cupo. Cada una tiene su terminal y su repo.',
    color: 'var(--tpl-cielo)',
    icon: 'Account'
  },
  { id: 'general', name: 'General', sub: 'Qué pasa cuando abrís y cerrás Sloth, y con qué carpetas y editor trabaja.', color: 'var(--tile-gris)', icon: 'Settings' },
  {
    id: 'perfiles',
    name: 'Perfiles',
    sub: 'Cada perfil guarda sus propias cuentas, espacios y ajustes, para separar por ejemplo el trabajo de lo personal.',
    color: 'var(--tpl-cielo)',
    icon: 'Account'
  },
  { id: 'apariencia', name: 'Apariencia', sub: 'Tema, color de acento y tamaño del texto.', color: 'var(--tpl-lila)', icon: 'Theme' },
  { id: 'terminal', name: 'Terminal', sub: 'Fuente, cursor y shell de cada espacio.', color: 'var(--tpl-hoja)', icon: 'Editor' },
  { id: 'notif', name: 'Notificaciones', sub: 'Qué te avisa Sloth y cómo suena.', color: 'var(--tpl-ambar)', icon: 'Bell' },
  { id: 'atajos', name: 'Atajos', sub: 'Cambiá cualquier atajo a tu gusto.', color: 'var(--tile-plata)', icon: 'Keyboard' },
  {
    id: 'plantillas',
    name: 'Plantillas',
    sub: 'Espacios que se arman solos: carpeta, cuenta, rama y primer mensaje.',
    color: 'var(--tpl-ambar)',
    icon: 'Templates',
    sepBefore: true
  },
  { id: 'tickets', name: 'Tickets', sub: 'De dónde salen tus tickets y con qué cuenta se leen.', color: 'var(--tile-agua)', icon: 'Ticket' },
  {
    id: 'equipo',
    name: 'Equipo y chat',
    sub: 'Conexión del chat del equipo (Supabase) y tu sesión de GitHub.',
    color: 'var(--tpl-lila)',
    icon: 'Team'
  },
  { id: 'rendimiento', name: 'Rendimiento', sub: 'Cuánta RAM y cuántos núcleos usan las terminales, enchufada y a batería.', color: 'var(--tpl-ambar)', icon: 'Gauge' },
  { id: 'updates', name: 'Actualizaciones', sub: 'Cómo se actualiza Sloth.', color: 'var(--tpl-hoja)', icon: 'Update' },
  { id: 'backup', name: 'Copia de seguridad', sub: 'Pasá tu configuración a otra PC o guardala de respaldo.', color: 'var(--tile-agua)', icon: 'Export' },
  { id: 'about', name: 'Acerca de Sloth', sub: 'Varias cuentas de Claude Code, cada una en su terminal y su repo.', color: 'var(--tile-gris)', icon: 'Help', sepBefore: true }
]

export const navOf = (id: SectionId): NavItem => NAV.find((n) => n.id === id) ?? NAV[0]

/** Pasa los nombres de antes a las secciones nuevas. */
export function normalizeTab(t: string | undefined): SectionId {
  if (t === 'comportamiento') return 'general'
  if (t === 'datos') return 'equipo'
  return NAV.some((n) => n.id === t) ? (t as SectionId) : 'apariencia'
}

/** Ajustes que se encuentran desde el buscador: título visible y sección donde están. */
const INDEX: readonly [string, SectionId][] = [
  ['Reabrir los espacios de la última vez', 'general'],
  ['Dejar las terminales vivas al cerrar la ventana', 'general'],
  ['Abrir Sloth al iniciar Windows', 'general'],
  ['Confirmar al cerrar paneles con Claude trabajando', 'general'],
  ['Al cerrar, seguir en la bandeja', 'general'],
  ['Preguntar antes de cerrar Sloth', 'general'],
  ['Dormir espacios inactivos', 'general'],
  ['Editor para «Abrir en editor»', 'general'],
  ['Carpeta de proyectos', 'general'],
  ['Agregar cuenta', 'cuentas'],
  ['Iniciar sesión', 'cuentas'],
  ['Quitar cuenta', 'cuentas'],
  ['Color de cada cuenta', 'cuentas'],
  ['Plan de cada cuenta', 'cuentas'],
  ['Tope de cupo', 'cuentas'],
  ['Perfiles', 'perfiles'],
  ['Crear perfil', 'perfiles'],
  ['Cambiar de perfil', 'perfiles'],
  ['Borrar perfil', 'perfiles'],
  ['Actividad del perfil', 'perfiles'],
  ['Tema oscuro', 'apariencia'],
  ['Más oscuro', 'apariencia'],
  ['Según Windows', 'apariencia'],
  ['Color de acento', 'apariencia'],
  ['Intensidad del acento', 'apariencia'],
  ['Contraste', 'apariencia'],
  ['Fuente de la interfaz', 'apariencia'],
  ['Esquinas', 'apariencia'],
  ['Ancho de la lista de espacios', 'apariencia'],
  ['Nombres bajo los íconos', 'apariencia'],
  ['Perezoso de fondo', 'apariencia'],
  ['Estados de la barra superior', 'apariencia'],
  ['Mostrar la rama en el encabezado', 'apariencia'],
  ['Reducir animaciones', 'apariencia'],
  ['Animar el ícono de Trabajando', 'apariencia'],
  ['Densidad de las listas', 'apariencia'],
  ['Tamaño del texto', 'apariencia'],
  ['Fuente de la terminal', 'terminal'],
  ['Fuente propia de la terminal', 'terminal'],
  ['Tamaño de letra de la terminal', 'terminal'],
  ['Cursor', 'terminal'],
  ['Altura de línea', 'terminal'],
  ['Shell (PowerShell)', 'terminal'],
  ['Paleta de colores de la terminal', 'terminal'],
  ['Copiar al seleccionar', 'terminal'],
  ['RAM máxima de las terminales', 'rendimiento'],
  ['Núcleos del procesador', 'rendimiento'],
  ['Límite con batería (notebook)', 'rendimiento'],
  ...visibles(SHORTCUT_ACTIONS).map((a): [string, SectionId] => ['Atajo: ' + a.name, 'atajos']),
  ['Avisar cuando Claude termina', 'notif'],
  ['Avisar cuando pide permiso', 'notif'],
  ['Avisar de mensajes del equipo', 'notif'],
  ['Avisos del chat', 'notif'],
  ['Sonido al recibir mensajes', 'notif'],
  ['Sonido al enviar mensajes', 'notif'],
  ['No molestar', 'notif'],
  ['No molestar de noche', 'notif'],
  ['Volumen', 'notif'],
  ['Sonido de aviso', 'notif'],
  ['Supabase: URL del proyecto', 'equipo'],
  ['Clave publicable', 'equipo'],
  ['Sesión de GitHub', 'equipo'],
  ['Buscar actualizaciones', 'updates'],
  ['Canal de actualizaciones', 'updates'],
  ['Instalar las actualizaciones al cerrar Sloth', 'updates'],
  ['Novedades', 'updates'],
  ['Versión instalada', 'about'],
  ['Repositorio', 'about'],
  ['Avisar de un problema', 'about'],
  ['Ayuda y atajos', 'about'],
  ['Exportar configuración', 'backup'],
  ['Importar configuración', 'backup'],
  ['Reglas de permisos y decisiones', 'notif'],
  ['Claude en el chat', 'equipo'],
  ['Dejar que Claude use el chat', 'equipo'],
  ['Plantillas del equipo', 'equipo'],
  ['Plantillas de espacio', 'plantillas'],
  ['Nueva plantilla', 'plantillas'],
  ['Editar una plantilla', 'plantillas'],
  ['Conector de tickets', 'tickets'],
  ['Cuenta para consultar tickets', 'tickets'],
  ['Modelo para leer tickets', 'tickets'],
  ['Carpeta del repo de tickets', 'tickets'],
  ['Conectores propios de tickets', 'tickets']
]

const norm = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export interface SearchHit {
  title: string
  section: SectionId
}

/** Busca sin tildes ni mayúsculas. Vacío = sin resultados. */
export function searchSettings(query: string): SearchHit[] {
  const q = norm(query.trim())
  if (!q) return []
  return INDEX.filter(([t]) => norm(t).includes(q))
    .slice(0, 12)
    .map(([title, section]) => ({ title, section }))
}
