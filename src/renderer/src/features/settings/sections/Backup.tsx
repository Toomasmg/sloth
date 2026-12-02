import { request as requestExportImport } from '../../export-import/bus'
import { Group, SectionHint } from '../ui'
import { goAfterClose, ToggleLikeButton } from './comunes'
/* ---------- Copia de seguridad ---------- */

export function BackupSection({ onClose }: { onClose(): void }): React.JSX.Element {
  return (
    <>
      <Group id="g-bk" title="Exportar e importar">
        <ToggleLikeButton
          title="Exportar configuración…"
          hint="Guarda tus ajustes, atajos y plantillas en un archivo .sloth, con tus espacios y reglas de permisos."
          onClick={goAfterClose(onClose, () => requestExportImport({ kind: 'export' }))}
        />
        <ToggleLikeButton
          title="Importar configuración…"
          hint="Reemplaza lo que coincide con lo del archivo; antes te muestra qué va a agregar y guarda un respaldo."
          onClick={goAfterClose(onClose, () => requestExportImport({ kind: 'import' }))}
        />
      </Group>
      <SectionHint>
        Se lleva: espacios, plantillas, apariencia, atajos y reglas de permisos. Las sesiones de Claude nunca se exportan: en la otra PC vas a iniciar sesión de nuevo, y las credenciales de las cuentas tampoco viajan.
      </SectionHint>
    </>
  )
}
