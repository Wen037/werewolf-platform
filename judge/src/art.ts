/** Which picture belongs to which role. A role that is missing here shows a card without a picture. */
const files: Record<string, string> = {
  wolf: 'wolf-pack',
  wolfKing: 'wolfking',
  wolfBeauty: 'beauty',
  bloodMoon: 'moon',
  phantomKing: 'thief',
  hiddenWolf: 'hidden',
  lurkingWolf: 'hidden',
  seer: 'seer',
  lampSeer: 'seer',
  witch: 'witch',
  hunter: 'hunter',
  idiot: 'idiot',
  knight: 'knight',
  magician: 'magician',
  mirror: 'mirror',
  gravekeeper: 'keeper',
  witcher: 'witcher',
  detective: 'detective',
  dog: 'dog',
  villager: 'villager',
};

export const artOf = (role: string): string | null => (files[role] ? `/art/${files[role]}.webp` : null);
