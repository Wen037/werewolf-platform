/** The characters people can pick as a face: files in public/avatars, and the role each one shows. */
export const CHARACTERS = {
  beauty: 'wolfBeauty', detective: 'detective', dog: 'dog', hunter: 'hunter', idiot: 'idiot', keeper: 'gravekeeper', knight: 'knight', magician: 'magician',
  mirror: 'mirror', moon: 'bloodMoon', seer: 'seer', thief: 'phantomKing', villager: 'villager', witch: 'witch', witcher: 'witcher', wolfking: 'wolfKing',
};
export type Character = keyof typeof CHARACTERS;
export const characters = Object.keys(CHARACTERS) as Character[];

/** The robot player's own face. */
export const ROBOT = 'robot';

/** A picture is kept under the start of its own SHA-256 hash. */
export const PICTURE_ID = /^[0-9a-f]{32}$/;
/** Any other short text is the seed of a drawn pixel face. */
const SEED = /^[\w-]{1,20}$/;

/**
 * An avatar is a short text: `art:witch`, `pic:<id>`, or a seed. It never holds an address,
 * so nobody can make other people's phones load a picture from somewhere else.
 */
export const isAvatar = (raw: unknown): raw is string => typeof raw === 'string' && (SEED.test(raw) || avatarUrl(raw) !== null);

/** Null for a pixel face, which is drawn in the browser. */
export function avatarUrl(avatar: string): string | null {
  if (avatar === ROBOT) return '/avatars/robot.svg';
  const [kind, id = ''] = avatar.split(':', 2);
  if (kind === 'art' && avatar === `art:${id}` && Object.hasOwn(CHARACTERS, id)) return `/avatars/${id}.webp`;
  if (kind === 'pic' && avatar === `pic:${id}` && PICTURE_ID.test(id)) return `/api/pictures/${id}`;
  return null;
}

/** In bytes, after the browser has made the picture small. */
export const PICTURE_MAX = 100_000;
/** `badPicture` also means too big. */
export type PictureError = 'badPicture' | 'tooManyPictures' | 'signInFirst';
