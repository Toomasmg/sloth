import { useEffect, useRef, useState } from 'react'
import type { ChatInviteSent, ChatTeam } from '../../../../../shared/chat'
import { useUi } from '../../host'
import { cleanError } from '../../../format'

const LOGIN_RE = /^[A-Za-z0-9-]{1,39}$/

export type InviteBusy = 'invite' | 'code' | 'full' | null

export interface InviteActions {
  login: string
  setLogin(v: string): void
  code: string
  busy: InviteBusy
  err: string | null
  status: string | null
  copied: 'code' | 'full' | null
  confirmCode: boolean
  setConfirmCode(v: boolean): void
  expiryNote: string | null
  invite(): Promise<void>
  copyCode(): void
  copyFull(): Promise<void>
  regenerate(): Promise<void>
  askRegenerate(): void
}

/** Invitar por usuario de GitHub y copiar o regenerar el código: lo comparten el diálogo y el panel de opciones. */
export function useInviteActions(team: ChatTeam): InviteActions {
  const ui = useUi()
  const copyTimer = useRef<number | undefined>(undefined)
  const [login, setLogin] = useState('')
  const [code, setCode] = useState(team.inviteCode ?? '')
  const [busy, setBusy] = useState<InviteBusy>(null)
  const [err, setErr] = useState<string | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [copied, setCopied] = useState<'code' | 'full' | null>(null)
  const [confirmCode, setConfirmCode] = useState(false)

  useEffect(() => () => window.clearTimeout(copyTimer.current), [])

  const expiryNote = ((): string | null => {
    if (team.inviteExpiresAt === undefined) return null
    if (team.inviteExpiresAt <= Date.now() || team.inviteUsesLeft === 0) return 'Este código ya no sirve: generá uno nuevo.'
    const date = new Date(team.inviteExpiresAt).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' })
    return team.inviteUsesLeft === undefined ? `Vence el ${date}` : `Vence el ${date} · quedan ${team.inviteUsesLeft} ingresos`
  })()

  const invite = async (): Promise<void> => {
    const l = login.trim()
    setErr(null)
    setStatus(null)
    if (!LOGIN_RE.test(l)) {
      setErr('Usuario de GitHub no válido. Solo letras, números y guiones, sin @.')
      return
    }
    setBusy('invite')
    try {
      const sent = await ui.invoke<ChatInviteSent>('feat:chat:inviteByLogin', team.id, l)
      setStatus(`Listo: invitaste a ${sent.githubLogin}. Lo va a ver en Sloth.`)
      setLogin('')
    } catch (e) {
      setErr(cleanError(e))
    } finally {
      setBusy(null)
    }
  }

  const markCopied = (what: 'code' | 'full'): void => {
    setErr(null)
    setCopied(what)
    window.clearTimeout(copyTimer.current)
    copyTimer.current = window.setTimeout(() => setCopied(null), 2000)
  }

  const copyCode = (): void => {
    if (!code) return
    window.sloth
      .clipboardWrite(`Entrá a Sloth → Chat → Entrar con código: ${code}`)
      .then(() => markCopied('code'))
      .catch((e) => setErr(`No se pudo copiar: ${cleanError(e)}`))
  }

  const copyFull = async (): Promise<void> => {
    if (!code) return
    setErr(null)
    setStatus(null)
    setBusy('full')
    try {
      const token = await ui.invoke<string>('feat:chat:inviteText', team.id, code)
      await window.sloth.clipboardWrite(`Sumate al chat de «${team.name}» en Sloth: abrí el Chat, tocá «Unirme con una invitación» y pegá este texto entero.

${token}`)
      markCopied('full')
      setStatus('Invitación copiada. Quien la tenga puede entrar al equipo: mandala por privado.')
    } catch (e) {
      setErr(`No se pudo copiar: ${cleanError(e)}`)
    } finally {
      setBusy(null)
    }
  }

  const regenerate = async (): Promise<void> => {
    setErr(null)
    setStatus(null)
    setBusy('code')
    try {
      const next = await ui.invoke<string>('feat:chat:regenerateCode', team.id)
      setCode(next)
      setConfirmCode(false)
      setStatus('Código nuevo listo. El anterior ya no anda.')
    } catch (e) {
      setErr(cleanError(e))
      setConfirmCode(false)
    } finally {
      setBusy(null)
    }
  }

  const askRegenerate = (): void => {
    // Sin código todavía, no hay nada que invalidar: se genera directo.
    if (!code) void regenerate()
    else setConfirmCode(true)
  }

  return { login, setLogin, code, busy, err, status, copied, confirmCode, setConfirmCode, expiryNote, invite, copyCode, copyFull, regenerate, askRegenerate }
}
