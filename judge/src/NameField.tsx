import { NAME_MAX } from '../shared/protocol.ts';
import { useLang } from './i18n.tsx';

export function NameField({ value, onChange }: { value: string; onChange: (name: string) => void }) {
  const { t } = useLang();
  return (
    <label className="block text-sm font-bold">
      {t.name}
      <input
        className="field mt-1 font-normal"
        autoComplete="nickname"
        maxLength={NAME_MAX}
        placeholder={t.nameHint}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
