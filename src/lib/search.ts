import type { Card } from '../types';

export const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9/]+/g, ' ')
    .trim();

const num = (s: string) => (/^\d+$/.test(s) ? parseInt(s, 10) : NaN);

/** Busca por nombre ("pika", "mew ex") o número ("23", "023/128", "01/30", "R", "MEP 104"). */
export function searchCards(cards: Card[], query: string, limit = 12): Card[] {
  const q = normalize(query);
  if (!q) return [];
  const scored: { card: Card; score: number }[] = [];

  const frac = q.match(/^(\d+)\s*\/\s*(\d+)$/);
  const single = num(q);
  const mep = q.match(/^mep\s*(\d+)$/);

  for (const card of cards) {
    let score = 0;
    const printed = card.printedNumber.split('/');
    const alt = card.altNumber?.match(/^(\d+)\/(\d+)$/);

    if (mep) {
      if (card.section === 'promo' && num(card.number) === parseInt(mep[1], 10)) score = 100;
    } else if (/^promos?$/.test(q)) {
      if (card.section === 'promo') score = 40;
    } else if (frac) {
      const [a, b] = [parseInt(frac[1]), parseInt(frac[2])];
      if (num(printed[0]) === a && num(printed[1] ?? '') === b) score = 100;
      else if (alt && parseInt(alt[1]) === a && parseInt(alt[2]) === b) score = 95;
    } else if (!Number.isNaN(single)) {
      if (num(card.number) === single) score = card.section === 'classic' ? 80 : 100;
      else if (alt && parseInt(alt[1]) === single) score = 70;
      else if (card.number.startsWith(q)) score = 20;
    } else if (/^[rgb]$/.test(q) && card.section === 'mew' && card.number.toLowerCase() === q) {
      score = 100;
    }

    if (!score && q.length >= 1 && !/^\d/.test(q)) {
      const name = normalize(card.name);
      if (name === q) score = 60;
      else if (name.startsWith(q)) score = 50;
      else if (name.split(' ').some((w) => w.startsWith(q))) score = 40;
      else if (name.includes(q)) score = 30;
    }
    if (score) scored.push({ card, score });
  }
  return scored
    .sort((a, b) => b.score - a.score || a.card.order - b.card.order)
    .slice(0, limit)
    .map((s) => s.card);
}
