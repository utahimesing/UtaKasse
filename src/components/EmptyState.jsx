import { Inbox } from 'lucide-react';
import { kit, ui } from '../lib/uiPalette.js';

export default function EmptyState({ icon: Icon = Inbox, title, subtitle, action }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', padding: '32px 16px', gap: 6 }}>
      <Icon size={32} color={ui.lineStrong} strokeWidth={1.75} />
      <div style={{ fontWeight: 700, fontSize: 16 }}>{title}</div>
      {subtitle ? <div style={kit.caption}>{subtitle}</div> : null}
      {action ? <div style={{ marginTop: 8 }}>{action}</div> : null}
    </div>
  );
}
