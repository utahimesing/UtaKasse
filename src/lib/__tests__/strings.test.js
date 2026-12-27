import { describe, it, expect } from 'vitest';
import strings from '../../i18n/strings.js';

const files = import.meta.glob(['/src/**/*.{js,jsx}', '!/src/**/__tests__/**', '!/src/i18n/strings.js'], { query: '?raw', import: 'default', eager: true });

/** 去掉註解，只留程式 */
function codeOf(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '');
}

describe('介面文字集中在 src/i18n/strings.js', () => {
  it('程式用到的 key 都存在', () => {
    const missing = Object.entries(files).flatMap(([file, source]) => [...codeOf(source).matchAll(/\btf?\(\s*'([^']+)'/g)]
      .filter(([, key]) => !(key in strings))
      .map(([, key]) => `${file}: ${key}`));
    expect(missing).toEqual([]);
  });
  it('其他檔案不寫死中文（Google 雲端硬碟的資料夾名稱除外，改了會找不到舊備份）', () => {
    const found = Object.entries(files).flatMap(([file, source]) => codeOf(source).split('\n')
      .filter((line) => /[\u4e00-\u9fff]/.test(line) && !line.includes('FOLDER_NAME'))
      .map((line) => `${file}: ${line.trim()}`));
    expect(found).toEqual([]);
  });
});
