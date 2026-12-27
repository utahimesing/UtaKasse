import { t } from '../i18n/t.js';
import { useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import Button from './Button.jsx';
import { icon, kit } from '../lib/uiPalette.js';

/**
 * 檔案選擇按鈕
 * 取代瀏覽器原生的「Choose File / No file chosen」：
 * 原生 input 藏起來，改用 secondary 按鈕觸發，旁邊用中文顯示檔名。
 *
 * props
 * - accept    傳給 input 的 accept
 * - label     按鈕文字（預設「選擇檔案」）
 * - disabled  是否停用
 * - onSelect  (file) => void，選到檔案時呼叫
 */
export default function FilePickerButton({ accept, label = t('common.chooseFile'), disabled = false, onSelect }) {
  const inputRef = useRef(null);
  const [fileName, setFileName] = useState('');

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', minWidth: 0 }}>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        disabled={disabled}
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          // 清空 value：同一個檔案改完再選一次也會觸發 onChange
          e.target.value = '';
          if (!f) return;
          setFileName(f.name);
          onSelect?.(f);
        }}
      />
      <Button
        variant="secondary"
        size="md"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
        leftIcon={<Upload size={icon.button} />}
      >
        {label}
      </Button>
      <span
        style={{
          ...kit.caption,
          minWidth: 0, flex: '1 1 120px',
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        }}
      >
        {fileName || t('common.noFile')}
      </span>
    </div>
  );
}
