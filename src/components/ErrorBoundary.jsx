import { Component } from 'react'
import BackupRestore from './BackupRestore.jsx'
import Button from './Button.jsx'
import { surface, ui } from '../lib/uiPalette.js'

/**
 * 救援畫面（v1.2.0）：畫面出錯時不要整頁空白。
 * 讓使用者先重新載入；還是不行的話，可以在這裡匯出備份，或用「復原」回到還原前的資料。
 */
export default class ErrorBoundary extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error: error ?? new Error('未知錯誤') }
  }

  componentDidCatch(error) {
    console.error(error)
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    // 救援畫面裡的備份工具自己也出錯時，只顯示文字說明
    if (this.props.fallback !== undefined) return this.props.fallback

    const text = { fontSize: 14, fontWeight: 600, lineHeight: 1.7, color: ui.ink, margin: '0 0 14px' }
    return (
      <main style={{ maxWidth: 520, margin: '0 auto', padding: '24px 18px 40px' }}>
        <div role="alert" style={{ ...surface.card, padding: 18, marginBottom: 20 }}>
          <h1 style={{ fontSize: 20, fontWeight: 800, color: ui.ink, margin: '0 0 10px' }}>畫面出錯了</h1>
          <p style={text}>你的資料還在這台裝置裡。請先按「重新載入」。</p>
          <Button variant="primary" onClick={() => window.location.reload()}>重新載入</Button>
          <p style={{ fontSize: 12, fontWeight: 600, color: ui.muted, margin: '14px 0 0', overflowWrap: 'anywhere' }}>
            錯誤訊息：{String(error?.message ?? error)}
          </p>
        </div>
        <div style={{ ...surface.card, padding: 18 }}>
          <h2 style={{ fontSize: 16, fontWeight: 800, color: ui.ink, margin: '0 0 8px' }}>重新載入還是不行？</h2>
          <p style={text}>
            先按「匯出備份檔」留一份。如果是還原備份之後才壞掉，可以在下方「還原前自動保留的資料」按「復原」。
          </p>
          <ErrorBoundary fallback={<p style={text}>備份工具也打不開，請截圖這個畫面並聯絡開發者。</p>}>
            <BackupRestore rescue />
          </ErrorBoundary>
        </div>
      </main>
    )
  }
}
