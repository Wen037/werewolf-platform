import { useState, type ReactNode } from 'react';
import { NAME_MAX, type MyAccount } from '../shared/protocol.ts';
import type { Profile } from './api.ts';
import { Avatar } from './Avatar.tsx';
import { AvatarPicker } from './AvatarPicker.tsx';
import { useLang } from './i18n.tsx';

/** `me` is the account in use, if any. Once it has a name, the name is only shown. `optional` says so in the empty field. `onPicking` says when the pictures open or close, and `onUpload` that the person has pressed Save for a picture of their own. `children` go at the end of the first row. */
export function ProfileField({ value, me = null, optional = false, onChange, onPicking, onUpload = onChange, children }: { value: Profile; me?: MyAccount | null; optional?: boolean; onChange: (p: Profile) => void; onPicking?: (open: boolean) => void; onUpload?: (p: Profile) => void; children?: ReactNode }) {
  const { t } = useLang();
  const [picking, setPicking] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-end gap-3">
        <button type="button" aria-expanded={picking} onClick={() => { setPicking(!picking); onPicking?.(!picking); }} className="flex flex-none flex-col items-center text-xs font-bold underline">
          <Avatar seed={value.avatar} label={t.avatarOf} className="size-13" />
          {t.newAvatar}
        </button>
        {me?.named ? (
          <strong className="min-w-0 flex-1 self-center truncate text-lg">{me.name}</strong>
        ) : (
          <label className="block min-w-0 flex-1 text-sm font-bold">
            {t.name}
            <input
              className="field mt-1 font-normal"
              autoComplete="nickname"
              maxLength={NAME_MAX}
              placeholder={optional ? t.nameOptional : t.nameHint}
              value={value.name}
              onChange={(e) => onChange({ ...value, name: e.target.value })}
            />
          </label>
        )}
        {children}
      </div>
      {me && !me.named && !me.admin && <p className="text-sm">{t.nameOnce}</p>}
      {picking && <AvatarPicker value={value.avatar} onPick={(avatar) => onChange({ ...value, avatar })} onUpload={(avatar) => onUpload({ ...value, avatar })} />}
    </div>
  );
}
