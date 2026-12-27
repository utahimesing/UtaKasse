import { t } from '../i18n/t.js'
import { Component } from 'react'
import BackupRestore from './BackupRestore.jsx'
import Button from './Button.jsx'
import { kit } from '../lib/uiPalette.js'

/**
 * 救援畫面（v1.2.0）：畫面出錯時不要整頁空白。
 * 讓使用者先重新載入；還是不行的話，可以在這裡匯出備份，或用「復原」回到還原前的資料。
 */
export default class ErrorBoundary extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error: error ?? new Error(t('common.unknownError')) }
  }

  componentDidCatch(error) {
    console.error(error)
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    // 救援畫面裡的備份工具自己也出錯時，只顯示文字說明
    if (this.props.fallback !== undefined) return this.props.fallback

    const text = { lineHeight: 1.7, margin: '0 0 14px' }
    return (
      <main style={{ maxWidth: 520, margin: '0 auto', padding: '24px 18px 40px' }}>
        <div role="alert" style={{ ...kit.card, marginBottom: 20 }}>
          <h1 style={{ ...kit.h2, fontSize: 22, marginBottom: 10 }}>{t('crash.title')}</h1>
          <p style={text}>{t('crash.hint')}</p>
          <Button variant="primary" onClick={() => window.location.reload()}>{t('common.reload')}</Button>
          <p style={{ ...kit.caption, margin: '14px 0 0', overflowWrap: 'anywhere' }}>
            {t('crash.message')}{String(error?.message ?? error)}
          </p>
        </div>
        <div style={kit.card}>
          <h2 style={{ ...kit.h2, marginBottom: 8 }}>{t('crash.stillTitle')}</h2>
          <p style={text}>
            {t('crash.stillHint')}
          </p>
          <ErrorBoundary fallback={<p style={text}>{t('crash.backupBroken')}</p>}>
            <BackupRestore rescue />
          </ErrorBoundary>
        </div>
      </main>
    )
  }
}
