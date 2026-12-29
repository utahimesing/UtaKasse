import { describe, it, expect } from 'vitest';
import strings from '../../i18n/strings.js';
import ja from '../../i18n/locales/ja.js';
import en from '../../i18n/locales/en.js';
import th from '../../i18n/locales/th.js';
import ko from '../../i18n/locales/ko.js';

const files = import.meta.glob(['/src/**/*.{js,jsx}', '!/src/**/__tests__/**', '!/src/i18n/strings.js', '!/src/i18n/locales/**'], { query: '?raw', import: 'default', eager: true });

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

describe('多語言文案（src/i18n/locales）', () => {
  const placeholders = (text) => (text.match(/\{[a-zA-Z]+\}/g) || []).sort().join(',');
  for (const [name, dict] of Object.entries({ ja, en, th, ko })) {
    it(`${name} 與中文 key 一一對應`, () => {
      expect(Object.keys(dict).sort()).toEqual(Object.keys(strings).sort());
    });
    it(`${name} 佔位符（{amount} 等）與中文一致`, () => {
      const bad = Object.keys(strings).filter((k) => placeholders(strings[k]) !== placeholders(dict[k]));
      expect(bad).toEqual([]);
    });
    it(`${name} 沒有空白文案`, () => {
      expect(Object.keys(strings).filter((k) => !String(dict[k] ?? '').trim())).toEqual([]);
    });
  }
});
