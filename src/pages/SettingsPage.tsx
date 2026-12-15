import { useEffect, useState } from 'react'
import { Button, Panel, Toggle } from '../components/ui'
import { backupFileName, exportBackup, importBackup, parseBackup, summarize, type Backup } from '../db/backup'
import { isSoundEnabled, setSoundEnabled } from '../lib/audio/sounds'

const LAST_BACKUP = 'chesspath.lastBackup'

export function SettingsPage() {
  const [sound, setSound] = useState(isSoundEnabled())
  return (
    <div className="mx-auto max-w-3xl space-y-5 p-4">
      <h1 className="text-xl font-bold">Settings</h1>
      <BackupPanel />
      <Panel title="Sound">
        <div className="p-3">
          <Toggle
            checked={sound}
            onChange={(v) => {
              setSound(v)
              setSoundEnabled(v)
            }}
            label="Move and feedback sounds"
          />
        </div>
      </Panel>
      <StoragePanel />
    </div>
  )
}

function BackupPanel() {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, setPending] = useState<Backup | null>(null)
  const [pasted, setPasted] = useState('')
  const [showText, setShowText] = useState<string | null>(null)
  const [last, setLast] = useState(() => localStorage.getItem(LAST_BACKUP))
  const canShareFiles = typeof navigator !== 'undefined' && 'canShare' in navigator

  const markSaved = () => {
    const now = new Date().toISOString()
    localStorage.setItem(LAST_BACKUP, now)
    setLast(now)
  }
  const make = async () => JSON.stringify(await exportBackup())

  const download = async () => {
    const blob = new Blob([await make()], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = backupFileName()
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
    markSaved()
    setMessage({ ok: true, text: `Saved ${a.download} to your downloads.` })
  }
  const share = async () => {
    const file = new File([await make()], backupFileName(), { type: 'application/json' })
    if (!navigator.canShare?.({ files: [file] })) return setMessage({ ok: false, text: 'Sharing files isn’t supported here — use “Copy as text” instead.' })
    try {
      await navigator.share({ files: [file], title: 'ChessPath backup' })
      markSaved()
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setMessage({ ok: false, text: (e as Error).message })
    }
  }
  const copy = async () => {
    const text = await make()
    try {
      await navigator.clipboard.writeText(text)
      markSaved()
      setMessage({ ok: true, text: 'Backup copied. Paste it into a note, an email to yourself, or straight into ChessPath on your other device.' })
    } catch {
      // Some web views block the clipboard: show the text so it can be selected by hand.
      setShowText(text)
    }
  }

  const load = (text: string) => {
    setMessage(null)
    try {
      setPending(parseBackup(text))
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message })
    }
  }
  const confirmRestore = async () => {
    if (!pending) return
    await importBackup(pending)
    setPending(null)
    setPasted('')
    setMessage({ ok: true, text: 'Progress restored. Everything on this device now matches the backup.' })
  }

  const s = pending && summarize(pending)
  return (
    <Panel title="Backup & restore progress">
      <div className="space-y-4 p-3 text-sm" data-testid="backup-panel">
        <p className="text-stone-400">
          Your progress lives on this device only. Save a backup to keep it safe, or to move it between the website, the iPhone app and your other devices.
          {last ? <> Last backup: <span className="text-stone-200">{new Date(last).toLocaleString()}</span>.</> : <> You haven’t made a backup yet.</>}
        </p>
        <div>
          <h3 className="mb-2 font-semibold">Save a backup</h3>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => void download()}>⬇ Download file</Button>
            {canShareFiles && <Button onClick={() => void share()}>Share…</Button>}
            <Button onClick={() => void copy()}>Copy as text</Button>
          </div>
          {showText && (
            <div className="mt-2">
              <p className="text-xs text-stone-400">Copying isn’t allowed here. Select all of this text and copy it:</p>
              <textarea readOnly aria-label="Backup text" value={showText} rows={4} className="mt-1 w-full rounded-md border border-stone-700 bg-stone-950 p-2 font-mono text-[10px]" onFocus={(e) => e.currentTarget.select()} />
            </div>
          )}
        </div>
        <div>
          <h3 className="mb-2 font-semibold">Restore from a backup</h3>
          <div className="flex flex-col gap-2">
            <label className="text-stone-300">
              Choose a backup file:{' '}
              <input
                type="file"
                accept=".json,application/json"
                aria-label="Backup file"
                className="text-xs file:mr-2 file:rounded-md file:border-0 file:bg-stone-700 file:px-3 file:py-1.5 file:text-stone-100"
                onChange={async (e) => {
                  const f = e.target.files?.[0]
                  if (f) load(await f.text())
                  e.target.value = ''
                }}
              />
            </label>
            <div className="flex gap-2">
              <textarea
                aria-label="Paste backup text"
                placeholder="…or paste backup text here"
                value={pasted}
                onChange={(e) => setPasted(e.target.value)}
                rows={2}
                className="min-w-0 flex-1 rounded-md border border-stone-700 bg-stone-950 p-2 font-mono text-xs"
              />
              <Button disabled={!pasted.trim()} onClick={() => load(pasted)}>Check</Button>
            </div>
          </div>
        </div>
        {s && (
          <div role="alertdialog" aria-label="Confirm restore" className="rounded-md border border-amber-700 bg-amber-950/40 p-3">
            <p className="font-semibold text-amber-200">Replace the progress on this device?</p>
            <p className="mt-1 text-stone-300">
              Backup from {new Date(s.exportedAt).toLocaleString()}: {s.streak}-day streak, puzzle rating {s.rating ?? '—'}, {s.cards} review cards, {s.games} games, {s.sessions} daily sessions.
            </p>
            <p className="mt-1 text-xs text-stone-400">Anything on this device that isn’t in the backup will be lost. Tip: save a backup of this device first.</p>
            <div className="mt-2 flex gap-2">
              <Button variant="primary" onClick={() => void confirmRestore()}>Replace and restore</Button>
              <Button variant="ghost" onClick={() => setPending(null)}>Cancel</Button>
            </div>
          </div>
        )}
        {message && (
          <p role="status" className={`rounded-md px-3 py-2 ${message.ok ? 'bg-emerald-950 text-emerald-300' : 'bg-red-950 text-red-300'}`}>
            {message.text}
          </p>
        )}
      </div>
    </Panel>
  )
}

function StoragePanel() {
  const [persisted, setPersisted] = useState<boolean | null>(null)
  useEffect(() => {
    void navigator.storage?.persisted?.().then(setPersisted)
  }, [])
  return (
    <Panel title="Storage on this device">
      <div className="space-y-2 p-3 text-sm text-stone-400">
        <p>
          {persisted
            ? '✓ This browser has agreed to keep ChessPath’s data permanently.'
            : 'The browser may clear ChessPath’s data if the device runs low on space, or (in Safari) if the site isn’t opened for a while.'}
        </p>
        <p>On iPhone, add ChessPath to your Home Screen (Share → Add to Home Screen): installed web apps keep their data. Making regular backups is the safest option.</p>
      </div>
    </Panel>
  )
}
