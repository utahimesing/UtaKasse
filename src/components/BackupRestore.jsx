import { t, tf } from '../i18n/t.js'
import { useEffect, useState } from 'react'
import { getAccessToken, backupToDrive, restoreFromDrive } from '../lib/googleDrive'
import { exportAllData } from '../db'
import {
  SAFETY_FAILED, backupFileName, findBackupProblem,
  listSafetySnapshots, restoreSafetySnapshot, restoreWithSafety,
} from '../lib/safetyBackup.js'
import { downloadArrayBuffer } from '../lib/exportXlsx.js'
import { getDateKey, getTimeHMS } from '../lib/zonedTime.js'
import Button from './Button.jsx'
import FilePickerButton from './FilePickerButton.jsx'
import { border, kit } from '../lib/uiPalette.js'

const CONFIRM_RESTORE = t('backup.confirmRestore')

function errorText(e) {
  return e instanceof Error && e.message ? e.message : t('common.unknownError')
}

function formatSavedAt(ms) {
  const d = new Date(ms)
  return `${getDateKey(d)} ${getTimeHMS(d).slice(0, 5)}`
}

/** rescue：救援畫面用。資料可能已經壞掉，不提供雲端備份，避免蓋掉雲端那份好的 */
export default function BackupRestore({ rescue = false }) {
  const [status, setStatus] = useState(null) // null | loading | success | error
  const [message, setMessage] = useState('')
  const [needReload, setNeedReload] = useState(false)
  const [snapshots, setSnapshots] = useState([])

  const busy = status === 'loading'

  useEffect(() => {
    listSafetySnapshots().then(setSnapshots).catch((e) => console.error(e))
  }, [])

  /** 共用外殼：顯示進行中／成功／失敗。job 回傳成功訊息，回傳 null 代表使用者取消 */
  async function run(loadingText, failText, job) {
    setStatus('loading')
    setMessage(loadingText)
    try {
      const okText = await job()
      setStatus(okText ? 'success' : null)
      setMessage(okText ?? '')
    } catch (e) {
      console.error(e)
      setStatus('error')
      setMessage(`${failText}：${errorText(e)}`)
    }
    await listSafetySnapshots().then(setSnapshots).catch((e) => console.error(e))
  }

  function doneText(data, okText) {
    const problem = findBackupProblem(data)
    return problem ? tf('backup.withProblem', { okText, problem }) : okText
  }

  /** 還原：保留不了目前資料時，問過使用者才繼續 */
  async function restore(data) {
    try {
      await restoreWithSafety(data)
    } catch (e) {
      if (e?.code !== SAFETY_FAILED) throw e
      if (!window.confirm(tf('backup.confirmNoSnapshot', { message: e.message }))) return null
      await restoreWithSafety(data, { skipSafety: true })
    }
    setNeedReload(true)
    return t('backup.restored')
  }

  function handleDriveBackup() {
    return run(t('backup.saving'), t('backup.saveFailed'), async () => {
      const token = await getAccessToken()
      const data = await exportAllData()
      await backupToDrive(data, token)
      return doneText(data, t('backup.savedToDrive'))
    })
  }

  function handleDriveRestore() {
    if (!window.confirm(CONFIRM_RESTORE)) return
    run(t('backup.restoring'), t('backup.restoreFailed'), async () => restore(await restoreFromDrive(await getAccessToken())))
  }

  function handleFileBackup() {
    return run(t('backup.exporting'), t('backup.exportFailed'), async () => {
      const data = await exportAllData()
      const name = backupFileName()
      downloadArrayBuffer(JSON.stringify(data, null, 2), name, 'application/json')
      return doneText(data, tf('backup.exported', { name }))
    })
  }

  function handleFileRestore(file) {
    if (!window.confirm(CONFIRM_RESTORE)) return
    run(t('backup.reading'), t('backup.restoreFailed'), async () => {
      let data
      try {
        data = JSON.parse(await file.text())
      } catch {
        throw new Error(t('backup.notJson'))
      }
      return restore(data)
    })
  }

  function handleUndo(snap) {
    if (!window.confirm(tf('backup.confirmUndo', { formatSavedAt: formatSavedAt(snap.savedAt) }))) return
    run(t('backup.undoing'), t('backup.undoFailed'), async () => {
      await restoreSafetySnapshot(snap.id)
      setNeedReload(true)
      return t('backup.undone')
    })
  }

  const heading = { ...kit.h2, fontSize: 16, marginBottom: 4 }
  const hint = { ...kit.caption, marginBottom: 12 }

  return (
    <div>

      {/* Google Drive */}
      <div style={heading}>{t('backup.driveTitle')}</div>
      <div style={hint}>{t('backup.driveHint')}</div>
      <div style={{ display: 'flex', gap: 10, marginBottom: 28, flexWrap: 'wrap' }}>
        {rescue ? null : (
          <Button variant="primary" onClick={handleDriveBackup} disabled={busy}>
            {t('backup.toDrive')}
          </Button>
        )}
        <Button variant="secondary" onClick={handleDriveRestore} disabled={busy}>
          {t('backup.fromDrive')}
        </Button>
      </div>

      {/* 本地檔案 */}
      <div style={heading}>{t('backup.fileTitle')}</div>
      <div style={hint}>
        {t('backup.fileHint')}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 12 }}>
        <Button variant="secondary" onClick={handleFileBackup} disabled={busy}>
          {t('backup.exportFile')}
        </Button>
        <FilePickerButton
          accept=".json,application/json"
          label={t('backup.chooseFile')}
          disabled={busy}
          onSelect={handleFileRestore}
        />
      </div>

      {/* 狀態訊息 */}
      {message && (
        <div
          role="status"
          style={{
            ...kit.notice(status === 'error' ? 'error' : status === 'loading' ? 'info' : 'ok'),
            marginTop: 16, fontWeight: 700, whiteSpace: 'pre-line', overflowWrap: 'anywhere',
          }}
        >
          {message}
        </div>
      )}
      {needReload && !busy ? (
        <Button variant="primary" onClick={() => window.location.reload()} style={{ marginTop: 12 }}>
          {t('common.reload')}
        </Button>
      ) : null}

      {/* 還原點 */}
      {snapshots.length > 0 ? (
        <div style={{ marginTop: 28 }}>
          <div style={heading}>{t('backup.snapshotTitle')}</div>
          <div style={hint}>{t('backup.snapshotHint')}</div>
          {snapshots.map((s) => (
            <div
              key={s.id}
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
                padding: '10px 0', borderTop: border.line,
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 700 }}>{formatSavedAt(s.savedAt)}</div>
                <div style={kit.caption}>
                  {tf('backup.counts', { tx: s.counts.transactions, preorder: s.counts.preOrders, product: s.counts.products })}
                </div>
              </div>
              <Button variant="secondary" size="sm" onClick={() => handleUndo(s)} disabled={busy}>
                {t('backup.undo')}
              </Button>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}
