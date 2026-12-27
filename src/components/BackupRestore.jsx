import { useEffect, useState } from 'react'
import { getAccessToken, backupToDrive, restoreFromDrive } from '../lib/googleDrive'
import { exportAllData } from '../db'
import {
  SAFETY_FAILED, backupFileName, findBackupProblem,
  listSafetySnapshots, restoreSafetySnapshot, restoreWithSafety,
} from '../lib/safetyBackup.js'
import { downloadArrayBuffer } from '../lib/exportXlsx.js'
import { getTaipeiDateKey, getTaipeiTimeHMS } from '../lib/dateTaipei.js'
import Button from './Button.jsx'
import FilePickerButton from './FilePickerButton.jsx'
import { border, ui } from '../lib/uiPalette.js'

const CONFIRM_RESTORE = '還原會覆蓋目前所有資料，確定繼續？\n（會先自動保留一份目前的資料，選錯了可以復原）'

function errorText(e) {
  return e instanceof Error && e.message ? e.message : '未知錯誤'
}

function formatSavedAt(ms) {
  const d = new Date(ms)
  return `${getTaipeiDateKey(d)} ${getTaipeiTimeHMS(d).slice(0, 5)}`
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
      setMessage(`❌ ${failText}：${errorText(e)}`)
    }
    await listSafetySnapshots().then(setSnapshots).catch((e) => console.error(e))
  }

  function doneText(data, okText) {
    const problem = findBackupProblem(data)
    return problem ? `${okText}\n⚠️ 但這份備份之後可能無法還原，請先修正：${problem}` : okText
  }

  /** 還原：保留不了目前資料時，問過使用者才繼續 */
  async function restore(data) {
    try {
      await restoreWithSafety(data)
    } catch (e) {
      if (e?.code !== SAFETY_FAILED) throw e
      if (!window.confirm(`${e.message}。\n繼續還原的話，目前的資料會救不回來，確定要繼續？`)) return null
      await restoreWithSafety(data, { skipSafety: true })
    }
    setNeedReload(true)
    return '✅ 還原成功！請按下方按鈕重新載入。'
  }

  function handleDriveBackup() {
    return run('備份中⋯', '備份失敗', async () => {
      const token = await getAccessToken()
      const data = await exportAllData()
      await backupToDrive(data, token)
      return doneText(data, '✅ 備份成功！資料已存到 Google Drive')
    })
  }

  function handleDriveRestore() {
    if (!window.confirm(CONFIRM_RESTORE)) return
    run('還原中⋯', '還原失敗', async () => restore(await restoreFromDrive(await getAccessToken())))
  }

  function handleFileBackup() {
    return run('匯出中⋯', '匯出失敗', async () => {
      const data = await exportAllData()
      const name = backupFileName()
      downloadArrayBuffer(JSON.stringify(data, null, 2), name, 'application/json')
      return doneText(data, `✅ 已匯出 ${name}`)
    })
  }

  function handleFileRestore(file) {
    if (!window.confirm(CONFIRM_RESTORE)) return
    run('讀取檔案中⋯', '還原失敗', async () => {
      let data
      try {
        data = JSON.parse(await file.text())
      } catch {
        throw new Error('這個檔案不是 JSON 備份檔')
      }
      return restore(data)
    })
  }

  function handleUndo(snap) {
    if (!window.confirm(`要回到 ${formatSavedAt(snap.savedAt)} 還原前的資料嗎？\n（目前的資料也會先保留一份）`)) return
    run('復原中⋯', '復原失敗', async () => {
      await restoreSafetySnapshot(snap.id)
      setNeedReload(true)
      return '✅ 已復原！請按下方按鈕重新載入。'
    })
  }

  const caption = { fontSize: 12, color: ui.muted, fontWeight: 600, marginBottom: 8 }
  const hint = { fontSize: 12, color: ui.muted, fontWeight: 500, marginBottom: 10, lineHeight: 1.6 }

  return (
    <div style={{ padding: '4px 0 0' }}>

      {/* Google Drive */}
      <div style={caption}>Google Drive 備份</div>
      <div style={{ display: 'flex', gap: 12, marginBottom: 20, flexWrap: 'wrap' }}>
        {rescue ? null : (
          <Button variant="primary" onClick={handleDriveBackup} disabled={busy}>
            備份到 Google Drive
          </Button>
        )}
        <Button variant="success" onClick={handleDriveRestore} disabled={busy}>
          從 Google Drive 還原
        </Button>
      </div>

      {/* 本地檔案 */}
      <div style={caption}>備份檔（.json）</div>
      <div style={hint}>
        沒有網路也能備份。備份檔裡有買家資料，請自己保管好。還原會覆蓋目前所有資料。
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 12 }}>
        <Button variant="primary" onClick={handleFileBackup} disabled={busy}>
          匯出備份檔
        </Button>
        <FilePickerButton
          accept=".json,application/json"
          label="選擇備份檔還原"
          disabled={busy}
          onSelect={handleFileRestore}
        />
      </div>

      {/* 狀態訊息 */}
      {message && (
        <div
          role="status"
          style={{
            marginTop: 16,
            padding: '10px 12px',
            border: border.solidSm,
            borderRadius: 10,
            fontWeight: 700,
            whiteSpace: 'pre-line',
            overflowWrap: 'anywhere',
            background: status === 'error' ? ui.rose : status === 'loading' ? ui.white : ui.teal,
            color: status === 'error' ? ui.white : ui.ink,
          }}
        >
          {message}
        </div>
      )}
      {needReload && !busy ? (
        <Button variant="primary" onClick={() => window.location.reload()} style={{ marginTop: 12 }}>
          重新載入
        </Button>
      ) : null}

      {/* 還原點 */}
      {snapshots.length > 0 ? (
        <div style={{ marginTop: 20 }}>
          <div style={caption}>還原前自動保留的資料</div>
          <div style={hint}>還原錯檔案時可以從這裡救回來。只存在這台裝置，最多留 3 份。</div>
          {snapshots.map((s) => (
            <div
              key={s.id}
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
                padding: '8px 0', borderTop: `1px solid ${ui.lineSoft}`,
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 800, fontSize: 13 }}>{formatSavedAt(s.savedAt)}</div>
                <div style={{ fontSize: 12, color: ui.muted, fontWeight: 600 }}>
                  交易 {s.counts.transactions} 筆・預購 {s.counts.preOrders} 筆・商品 {s.counts.products} 個
                </div>
              </div>
              <Button variant="secondary" size="sm" onClick={() => handleUndo(s)} disabled={busy}>
                復原
              </Button>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}
