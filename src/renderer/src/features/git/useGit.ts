import { useCallback, useEffect, useRef, useState } from 'react'
import { useUi } from '../host'
import { requestRefresh } from './store'
import { errText, type BranchesRes, type GitShared, type SessionPr, type StashRes, type StatusRes, type SyncRes } from './util'

/** El «Traer» de las ramas: avanza la rama actual con `git pull --ff-only`. */
export async function traerRama(invoke: <T>(channel: string, ...args: unknown[]) => Promise<T>, g: GitShared, rama: string | null): Promise<void> {
  const out = await invoke<string>('feat:git:pull', g.wsId)
  g.say(/already up to date|Ya está/i.test(out ?? '') ? `Ya estás al día con origin/${rama}` : `Traído de origin/${rama}`)
  await g.reload()
}

/** Estado git de un espacio, compartido por el cajón y la página «Ramas». `tab` es la pestaña a la vista. */
export function useGit(wsId: string | null, tab: string, nonce = 0) {
  const ui = useUi()
  const [st, setSt] = useState<StatusRes | null>(null)
  const [sync, setSync] = useState<SyncRes | null>(null)
  const [stash, setStash] = useState<StashRes | null>(null)
  const [branches, setBranches] = useState<BranchesRes | null>(null)
  /** Ya llegó la lista que revisa las que entraron con squash o rebase. */
  const [mergeListas, setMergeListas] = useState(false)
  const [rev, setRev] = useState(0)
  const [leidoAt, setLeidoAt] = useState(0)
  const [loadErr, setLoadErr] = useState('')
  const [err, setErr] = useState('')
  const [toast, setToast] = useState('')
  const [prOpen, setPrOpen] = useState(false)
  const [prs, setPrs] = useState<SessionPr[]>([])
  const toastT = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  // Una lectura que llega tarde, cuando ya se mira otro espacio, no puede pisar la del actual.
  const vigenteWs = useRef(wsId)
  vigenteWs.current = wsId

  const say = useCallback((m: string) => {
    setErr('')
    setToast(m)
    clearTimeout(toastT.current)
    toastT.current = setTimeout(() => setToast(''), 2600)
  }, [])

  const fail = useCallback((m: string) => setErr(m), [])

  /** Vuelve a leer todo lo del espacio. Lo llaman las pestañas después de cada operación. */
  const reload = useCallback(async (): Promise<void> => {
    if (!wsId) return
    try {
      const [s, y, t, b] = await Promise.all([
        ui.invoke<StatusRes>('feat:git:status', wsId),
        ui.invoke<SyncRes | null>('feat:git:sync', wsId),
        ui.invoke<StashRes | null>('feat:git:stashInfo', wsId),
        ui.invoke<BranchesRes>('feat:git:branches', wsId)
      ])
      if (vigenteWs.current !== wsId) return
      setSt(s)
      setSync(y)
      setStash(t)
      setBranches(b)
      setMergeListas(false)
      setLoadErr('')
      setLeidoAt(Date.now())
      setRev((r) => r + 1)
      requestRefresh(wsId)
    } catch (e) {
      if (vigenteWs.current === wsId) setLoadErr(errText(e))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wsId])

  useEffect(() => {
    if (!wsId) return
    setSt(null)
    setSync(null)
    setStash(null)
    setBranches(null)
    setLeidoAt(0)
    setErr('')
    setToast('')
    void reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wsId, nonce])

  // Ver qué ramas entraron con squash o rebase tarda unos segundos: se pide aparte y solo con la pestaña a la vista.
  useEffect(() => {
    if (!wsId || tab !== 'ramas') return
    let vigente = true
    ui.invoke<BranchesRes>('feat:git:branches', wsId, true).then(
      (b) => {
        if (!vigente) return
        setBranches(b)
        setMergeListas(true)
      },
      // La lista ya está en pantalla y un error real lo muestra `reload`: acá solo faltarían marcas.
      () => undefined
    )
    return () => {
      vigente = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wsId, tab, rev])

  // Si Claude cambia archivos mientras está a la vista, se vuelve a leer.
  useEffect(() => {
    if (!wsId) return
    let t: ReturnType<typeof setTimeout> | undefined
    const off = ui.on('feat:git:changed', (id: string) => {
      if (id !== wsId) return
      clearTimeout(t)
      t = setTimeout(() => {
        if (document.visibilityState === 'visible') void reload()
      }, 400)
    })
    return () => {
      clearTimeout(t)
      off()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wsId, reload])

  useEffect(() => () => clearTimeout(toastT.current), [])

  const shared: GitShared | null = wsId ? { wsId, reload, say, fail, addPr: (pr) => setPrs((p) => [...p, pr]), prs } : null

  return { st, sync, stash, branches, mergeListas, rev, leidoAt, loadErr, err, setErr, toast, say, shared, reload, prOpen, setPrOpen }
}
