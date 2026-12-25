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
/** Any other short text is a seed, which stands for one of the random faces. */
const SEED = /^[\w-]{1,20}$/;

/**
 * An avatar is a short text: `art:witch`, `pic:<id>`, or a seed. It never holds an address,
 * so nobody can make other people's phones load a picture from somewhere else.
 */
export const isAvatar = (raw: unknown): raw is string => typeof raw === 'string' && avatarUrl(raw) !== null;

const ANIMALS = [
  'bear', 'buffalo', 'chick', 'chicken', 'cow', 'crocodile', 'dog', 'duck', 'elephant', 'frog', 'giraffe', 'goat', 'gorilla', 'hippo', 'horse',
  'monkey', 'moose', 'narwhal', 'owl', 'panda', 'parrot', 'penguin', 'pig', 'rabbit', 'rhino', 'sloth', 'snake', 'walrus', 'whale', 'zebra',
];
const PEOPLE = 30;
/** Files in public/avatars/random. Changing the order or the number gives people another face. */
export const randomFaces = [...ANIMALS.map((a) => `animal-${a}`), ...Array.from({ length: PEOPLE }, (_, i) => `person-${i + 1}`)];

/** One text always gives the same face. */
export function randomFaceUrl(text: string): string {
  let hash = 0x811c9dc5;
  for (const c of text) hash = Math.imul(hash ^ c.codePointAt(0)!, 0x01000193) >>> 0;
  // Mixes once more, or texts like bot-1 and bot-2 would all get animals.
  hash = Math.imul(hash ^ (hash >>> 15), 0x85ebca6b) >>> 0;
  hash = (hash ^ (hash >>> 13)) >>> 0;
  return `/avatars/random/${randomFaces[hash % randomFaces.length]}.webp`;
}

/** The same avatar, or a seed for another face when someone at the table already has this random one. */
export function unlikeOthers(avatar: string, others: readonly string[]): string {
  if (avatar === ROBOT || !SEED.test(avatar)) return avatar;
  const taken = new Set(others.map(avatarUrl));
  if (taken.size >= randomFaces.length) return avatar;
  let next = avatar;
  for (let n = 1; n < 1000 && taken.has(avatarUrl(next)); n++) next = `${avatar.slice(0, 16)}-${n}`;
  return next;
}

/** Null for a text that is not an avatar. */
export function avatarUrl(avatar: string): string | null {
  if (avatar === ROBOT) return '/avatars/robot.svg';
  if (SEED.test(avatar)) return randomFaceUrl(avatar);
  const [kind, id = ''] = avatar.split(':', 2);
  if (kind === 'art' && avatar === `art:${id}` && Object.hasOwn(CHARACTERS, id)) return `/avatars/${id}.webp`;
  if (kind === 'pic' && avatar === `pic:${id}` && PICTURE_ID.test(id)) return `/api/pictures/${id}`;
  return null;
}

/** In bytes, after the browser has made the picture small. */
export const PICTURE_MAX = 100_000;
/** `badPicture` also means too big. */
export type PictureError = 'badPicture' | 'tooManyPictures' | 'signInFirst';
