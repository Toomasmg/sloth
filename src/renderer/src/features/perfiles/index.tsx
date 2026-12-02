import { TeamIcon } from '../../icons/SlothIcons'
import type { Command, FeatureUi } from '../host'
import { openSettings } from '../settings/bus'
import { PerfilChip } from './PerfilChip'
import './perfiles.css'

const commands = (): Command[] => [
  {
    id: 'perfiles:cambiar',
    title: 'Cambiar de perfil',
    subtitle: 'Elegí otro perfil o administrá los tuyos',
    group: 'Acciones',
    keywords: 'perfil usuario cuenta cambiar administrar',
    icon: <TeamIcon size={16} />,
    run: () => openSettings('perfiles')
  }
]

const feature: FeatureUi = { name: 'perfiles', Titlebar: PerfilChip, commands }

export default feature
