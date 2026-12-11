import type { Card, PriceData } from '../types';
import { priceText, sumUsd, fmtUsd } from './prices';
import { SECTION_LABEL, SECTIONS } from './labels';

/**
 * Link para compartir el binder sin servidor: el estado viaja en el # de la URL.
 *
 *   #b=<datos>&n=<alias>
 *
 * <datos> = base64url de: [versión=1] [cantidad de cartas (2 bytes)] [bitmap de cartas que tenés]
 *           [repetidas: índice (2 bytes) + cantidad (1 byte)]…
 * El índice de cada carta sale de SHARE_IDS. IMPORTANTE: esa lista sólo crece al final; si se reordena,
 * los links viejos se leerían mal.
 */
const pad = (n: number, w: number) => String(n).padStart(w, '0');
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

export const SHARE_IDS: string[] = [
  ...range(1, 158).map((n) => `30c-${pad(n, 3)}`),
  '30c-R',
  '30c-G',
  '30c-B',
  ...range(1, 30).map((n) => `30cc-${pad(n, 2)}`),
  ...['grass', 'fire', 'water', 'lightning', 'psychic', 'fighting', 'darkness', 'metal'].map((t) => `energy-${t}`),
  ...range(94, 110).map((n) => `promo-${pad(n, 3)}`),
  // ← cartas nuevas: agregarlas SÓLO acá, al final.
];
const INDEX = new Map(SHARE_IDS.map((id, i) => [id, i]));
const VERSION = 1;

export type Dupes = Record<string, number>;
export interface SharedBinder {
  owned: Set<string>;
  dupes: Dupes;
  name: string;
}

const toB64url = (bytes: Uint8Array) => {
  let s = '';
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64url = (s: string) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

export function encodeBinder(owned: Set<string>, dupes: Dupes): string {
  const count = SHARE_IDS.length;
  const head = 3 + Math.ceil(count / 8);
  const dupeList = Object.entries(dupes).filter(([id, n]) => n > 0 && INDEX.has(id));
  const bytes = new Uint8Array(head + dupeList.length * 3);
  bytes[0] = VERSION;
  bytes[1] = count >> 8;
  bytes[2] = count & 255;
  owned.forEach((id) => {
    const i = INDEX.get(id);
    if (i != null) bytes[3 + (i >> 3)] |= 1 << (i & 7);
  });
  dupeList.forEach(([id, n], k) => {
    const i = INDEX.get(id)!;
    const o = head + k * 3;
    bytes[o] = i >> 8;
    bytes[o + 1] = i & 255;
    bytes[o + 2] = Math.min(255, n);
  });
  return toB64url(bytes);
}

export function decodeBinder(data: string): Omit<SharedBinder, 'name'> | null {
  try {
    const bytes = fromB64url(data);
    if (bytes[0] !== VERSION || bytes.length < 3) return null;
    // Un link viejo trae menos cartas: el bitmap se lee con la cantidad que dice el propio link.
    const count = (bytes[1] << 8) | bytes[2];
    const head = 3 + Math.ceil(count / 8);
    if (bytes.length < head) return null;
    const owned = new Set<string>();
    for (let i = 0; i < Math.min(count, SHARE_IDS.length); i++) if (bytes[3 + (i >> 3)] & (1 << (i & 7))) owned.add(SHARE_IDS[i]);
    const dupes: Dupes = {};
    for (let o = head; o + 2 < bytes.length; o += 3) {
      const id = SHARE_IDS[(bytes[o] << 8) | bytes[o + 1]];
      if (id && bytes[o + 2]) dupes[id] = bytes[o + 2];
    }
    return { owned, dupes };
  } catch {
    return null;
  }
}

/** Lee el binder compartido del # de la URL (o null si no hay). */
export function readShareHash(hash = window.location.hash): SharedBinder | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const data = params.get('b');
  if (!data) return null;
  const parsed = decodeBinder(data);
  if (!parsed) return null;
  return { ...parsed, name: (params.get('n') ?? '').trim().slice(0, 40) };
}

export function shareUrl(owned: Set<string>, dupes: Dupes, name: string): string {
  const params = new URLSearchParams({ b: encodeBinder(owned, dupes) });
  if (name.trim()) params.set('n', name.trim().slice(0, 40));
  return `${window.location.origin}${window.location.pathname}#${params.toString()}`;
}

// ---------- textos para la comunidad ----------
// Las 30 Pikachu rare se llaman todas "Pikachu": alcanza con su número 01/30–30/30.
const short = (c: Card) => (c.section === 'pikachu' && c.altNumber ? c.altNumber : `${c.printedNumber.replace('/128', '')} ${c.name}`);

/** Agrupa una lista de cartas por sección en líneas compactas. */
function grouped(cards: Card[], fmt: (c: Card) => string) {
  const lines: string[] = [];
  for (const s of SECTIONS) {
    const list = cards.filter((c) => c.section === s);
    if (list.length) lines.push(`▸ ${SECTION_LABEL[s]} (${list.length}): ${list.map(fmt).join(' · ')}`);
  }
  return lines;
}

export const dupeCount = (dupes: Dupes) => Object.values(dupes).reduce((a, n) => a + (n > 0 ? n : 0), 0);

/** Publicación lista para pegar en WhatsApp, Discord, Facebook, Reddit… */
export function communityPost(opts: {
  cards: Card[];
  owned: Set<string>;
  dupes: Dupes;
  name: string;
  link?: string;
  include: { missing: boolean; dupes: boolean; prices?: boolean };
  prices?: PriceData | null;
}) {
  const { cards, owned, dupes, name, link, include } = opts;
  const pc = include.prices && opts.prices ? opts.prices.cards : null;
  const withPrice = (c: Card, txt: string) => (pc && pc[c.id] ? `${txt} (${priceText(pc[c.id])})` : txt);
  const missing = cards.filter((c) => !owned.has(c.id));
  const extra = cards.filter((c) => (dupes[c.id] ?? 0) > 0);
  const out: string[] = [];
  out.push(`Pokémon TCG 30th Celebration${name.trim() ? ` · ${name.trim()}` : ''}`);
  out.push(`Llevo ${cards.length - missing.length} de ${cards.length} cartas.`);
  if (include.missing) {
    out.push('');
    if (missing.length) {
      out.push(`🔎 BUSCO (${missing.length}):`);
      out.push(...grouped(missing, short));
    } else out.push('🔎 BUSCO: ¡nada, binder completo! 🎉');
  }
  if (include.dupes && extra.length) {
    out.push('');
    out.push(`🔁 TENGO PARA CAMBIO (${dupeCount(dupes)}):`);
    out.push(...grouped(extra, (c) => withPrice(c, `${short(c)}${dupes[c.id] > 1 ? ` ×${dupes[c.id]}` : ''}`)));
    if (pc) {
      const v = sumUsd(extra.map((c) => c.id), opts.prices!, (id) => dupes[id] ?? 0);
      if (v.total) out.push(`Valor aprox. (TCGplayer): ${fmtUsd(v.total)}`);
    }
  }
  if (link) {
    out.push('');
    out.push(`📒 Mirá mi binder: ${link}`);
  }
  return out.join('\n');
}
