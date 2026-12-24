import { useState } from 'react';
import { NAME_MAX, type MyAccount } from '../shared/protocol.ts';
import type { Profile } from './api.ts';
import { Avatar } from './Avatar.tsx';
import { AvatarPicker } from './AvatarPicker.tsx';
import { useLang } from './i18n.tsx';

/** `me` is the account in use, if any. Once it has a name, the name is only shown. */
export function ProfileField({ value, me = null, onChange }: { value: Profile; me?: MyAccount | null; onChange: (p: Profile) => void }) {
  const { t } = useLang();
  const [picking, setPicking] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-end gap-3">
        <button type="button" aria-expanded={picking} onClick={() => setPicking(!picking)} className="flex flex-none flex-col items-center text-xs font-bold underline">
          <Avatar seed={value.avatar} label={t.avatarOf} className="size-13" />
          {t.newAvatar}
        </button>
        {me?.named ? (
          <p className="min-w-0 flex-1 text-sm">
            <strong className="block truncate text-lg">{me.name}</strong>
            {t.nameFixed}
          </p>
        ) : (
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
        )}
      </div>
      {me && !me.named && !me.admin && <p className="text-sm">{t.nameOnce}</p>}
      {picking && <AvatarPicker value={value.avatar} onPick={(avatar) => onChange({ ...value, avatar })} />}
    </div>
  );
}
