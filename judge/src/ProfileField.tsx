import { NAME_MAX } from '../shared/protocol.ts';
import { randomAvatar, type Profile } from './api.ts';
import { Avatar } from './Avatar.tsx';
import { useLang } from './i18n.tsx';

export function ProfileField({ value, onChange }: { value: Profile; onChange: (p: Profile) => void }) {
  const { t } = useLang();
  return (
    <div className="flex items-end gap-3">
      <button type="button" onClick={() => onChange({ ...value, avatar: randomAvatar() })} className="flex flex-none flex-col items-center text-xs font-bold underline">
        <Avatar seed={value.avatar} label={t.avatarOf} className="size-13" />
        {t.newAvatar}
      </button>
      <label className="block min-w-0 flex-1 text-sm font-bold">
        {t.name}
        <input
          className="field mt-1 font-normal"
          autoComplete="nickname"
          maxLength={NAME_MAX}
          placeholder={t.nameHint}
          value={value.name}
          onChange={(e) => onChange({ ...value, name: e.target.value })}
        />
      </label>
    </div>
  );
}
