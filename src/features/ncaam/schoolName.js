/**
 * "Duke Blue Devils" is "Duke" in a sentence. Takes the mascot off a full
 * team name, including the two-word ones.
 */
const TWO_WORD = new Set([
  'blue devils', 'tar heels', 'fighting illini', 'red storm', 'crimson tide', 'golden bears', 'demon deacons', 'sun devils',
  'horned frogs', 'red raiders', 'golden eagles', 'scarlet knights', 'nittany lions', 'yellow jackets', 'fighting irish',
  'golden gophers', 'mean green', 'rainbow warriors', 'golden flashes', 'black bears', 'red wolves', 'big green', 'big red',
  'blue hens', 'golden hurricane', 'runnin’ rebels', "runnin' rebels", 'wolf pack', 'green wave', 'blue raiders',
  'screaming eagles', 'great danes', 'purple aces', 'golden griffins', 'red foxes', 'mountain hawks', 'river hawks',
  'delta devils', 'golden lions', 'ragin’ cajuns', "ragin' cajuns", 'thundering herd', 'fighting hawks', 'golden panthers',
  'purple eagles', 'blue demons', 'red flash', 'fighting camels', 'golden grizzlies', 'black knights', 'blue hose', 'red hawks',
]);

export function schoolName(fullName) {
  const words = String(fullName || '').trim().split(/\s+/);
  if (words.length <= 1) return words[0] || '';
  const lastTwo = words.slice(-2).join(' ').toLowerCase();
  const drop = words.length > 2 && TWO_WORD.has(lastTwo) ? 2 : 1;
  return words.slice(0, -drop).join(' ');
}
