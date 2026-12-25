import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const ok = (body) => ({ ok: true, status: 200, json: async () => body, text: async () => '' });
const fail = (status) => ({ ok: false, status, json: async () => ({ error: {} }), text: async () => 'err' });
let drive;

beforeEach(async () => {
  vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'test-client');
  vi.resetModules();
  drive = await import('../googleDrive.js');
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

function stubGoogle(act) {
  vi.stubGlobal('google', { accounts: { oauth2: { initTokenClient: (cfg) => ({ requestAccessToken: () => act(cfg) }) } } });
}

describe('Google 登入', () => {
  it('成功拿到 token', async () => {
    stubGoogle((cfg) => cfg.callback({ access_token: 'tok' }));
    await expect(drive.getAccessToken()).resolves.toBe('tok');
  });
  it('關掉登入視窗會結束並說明，不會一直等', async () => {
    stubGoogle((cfg) => cfg.error_callback({ type: 'popup_closed' }));
    await expect(drive.getAccessToken()).rejects.toThrow('被關閉');
  });
  it('拒絕授權、沒有網路都有看得懂的訊息', async () => {
    stubGoogle((cfg) => cfg.callback({ error: 'access_denied' }));
    await expect(drive.getAccessToken()).rejects.toThrow('access_denied');
    vi.unstubAllGlobals();
    await expect(drive.getAccessToken()).rejects.toThrow('網路');
  });
});

describe('Google Drive 備份', () => {
  it('已有備份檔 → 更新同一個檔案', async () => {
    const f = vi.fn()
      .mockResolvedValueOnce(ok({ files: [{ id: 'folder' }] }))
      .mockResolvedValueOnce(ok({ files: [{ id: 'file' }] }))
      .mockResolvedValueOnce(ok({}));
    vi.stubGlobal('fetch', f);
    await drive.backupToDrive({ a: 1 }, 'tok');
    expect(f.mock.calls[2][0]).toContain('/files/file?');
    expect(f.mock.calls[2][1].method).toBe('PATCH');
  });
  it('查詢失敗時停下來，不會誤建新資料夾或新檔案', async () => {
    const f = vi.fn().mockResolvedValue(fail(500));
    vi.stubGlobal('fetch', f);
    await expect(drive.backupToDrive({ a: 1 }, 'tok')).rejects.toThrow('500');
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('還原：下載失敗不會把錯誤內容當成備份', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(ok({ files: [{ id: 'folder' }] }))
      .mockResolvedValueOnce(ok({ files: [{ id: 'file' }] }))
      .mockResolvedValueOnce(fail(403)));
    await expect(drive.restoreFromDrive('tok')).rejects.toThrow('403');
  });
});
