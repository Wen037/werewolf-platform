/** Which picture belongs to which role. A role that is missing here shows a card without a picture. */
const files: Record<string, string> = {
  wolf: 'wolf-pack',
  wolfKing: 'wolfking',
  wolfBeauty: 'beauty',
  nightmare: 'nightmare',
  bloodMoon: 'moon',
  phantomKing: 'thief',
  awakenedGargoyle: 'awakened-gargoyle',
  gargoyle: 'gargoyle',
  hiddenWolf: 'hidden',
  lurkingWolf: 'hidden',
  masker: 'masker',
  seer: 'seer',
  lampSeer: 'seer',
  witch: 'witch',
  hunter: 'hunter',
  idiot: 'idiot',
  guard: 'guard',
  knight: 'knight',
  magician: 'magician',
  dreamer: 'dreamer',
  mirror: 'mirror',
  gravekeeper: 'keeper',
  witcher: 'witcher',
  detective: 'detective',
  dog: 'dog',
  dancer: 'dancer',
  merchant: 'merchant',
  lonelyGirl: 'lonely-girl',
  villager: 'villager',
  scapegoat: 'villager',
  copycat: 'villager',
};

export const artOf = (role: string): string | null => (files[role] ? `/art/${files[role]}.webp` : null);
/** Only the head, for a round seat. */
export const headOf = (role: string): string | null => (files[role] ? `/avatars/${files[role] === 'wolf-pack' ? 'wolf' : files[role]}.webp` : null);
/** The gold frame around the big pictures (`framed` in index.css). */
export const frameFiles = ['/art/frame.webp', '/art/frame-sun.webp'];
