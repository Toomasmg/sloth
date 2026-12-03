import { request as requestExportImport } from '../../export-import/bus'
import { Group, Row } from '../ui'
import { Button } from '../../../ui'
import { goAfterClose } from './comunes'

export function BackupSection({ onClose }: { onClose(): void }): React.JSX.Element {
  return (
    <Group id="g-bk" label="Exportar e importar">
      <Row title="Exportar configuración…" hint="Guarda tus ajustes, atajos y plantillas en un archivo. Las sesiones y credenciales nunca viajan.">
        <Button size="sm" aria-label="Exportar configuración…" onClick={goAfterClose(onClose, () => requestExportImport({ kind: 'export' }))}>
          Exportar
        </Button>
      </Row>
      <Row title="Importar configuración…" hint="Reemplaza la actual; antes se guarda un respaldo.">
        <Button size="sm" aria-label="Importar configuración…" onClick={goAfterClose(onClose, () => requestExportImport({ kind: 'import' }))}>
          Importar
        </Button>
      </Row>
    </Group>
  )
}
