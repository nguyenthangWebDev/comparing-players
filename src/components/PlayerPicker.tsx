import { useState } from 'preact/hooks';
import { compareHref } from '../lib/pairs';
import { href } from '../lib/paths';
import { t } from '../i18n';

interface Option { slug: string; name: string; currentTeam: string }

export default function PlayerPicker({ players, left, right }: { players: Option[]; left: string; right: string }) {
  const [a, setA] = useState(left);
  const [b, setB] = useState(right);
  const same = a === b;

  const select = (id: string, label: string, value: string, set: (v: string) => void) => (
    <label class="picker-field">
      <span class="muted small">{label}</span>
      <select id={id} value={value} onChange={(e) => set((e.target as HTMLSelectElement).value)}>
        {players.map((p) => (
          <option value={p.slug} key={p.slug}>{p.name} — {p.currentTeam}</option>
        ))}
      </select>
    </label>
  );

  return (
    <form
      class="picker card"
      onSubmit={(e) => {
        e.preventDefault();
        if (!same) location.href = href(compareHref(a, b));
      }}
    >
      <span class="dot dot-a" aria-hidden="true" />
      {select('pick-a', t('picker.left'), a, setA)}
      <button type="button" class="btn" title={t('picker.swap')} aria-label={t('picker.swap')} onClick={() => { setA(b); setB(a); }}>⇄</button>
      <span class="dot dot-b" aria-hidden="true" />
      {select('pick-b', t('picker.right'), b, setB)}
      <button type="submit" class="btn btn-primary" disabled={same}>{same ? t('picker.same') : t('picker.go')}</button>
      <style>{`
        .picker { display:flex; flex-wrap:wrap; align-items:flex-end; gap:10px; }
        .picker .dot { align-self:center; margin-top:18px; }
        .picker-field { display:flex; flex-direction:column; gap:4px; flex:1 1 200px; }
        .picker-field select { width:100%; }
      `}</style>
    </form>
  );
}
