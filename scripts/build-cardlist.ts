/**
 * Genera src/data/cards.json con las 216 cartas del binder "30th Celebration"
 * (199 del set + 17 promos MEP 094–110 con el sello de los 30 años).
 *
 * Fuentes, en orden (por carta: se queda con la primera que la tenga):
 *   a) Pokémon TCG API v2  (api.pokemontcg.io)   → images.small / images.large
 *   b) TCGdex              (api.tcgdex.net)       → {image}/low.webp / {image}/high.webp
 *   c) Patrón de URL       (images.pokemoncard.io) → sólo si se verifica con varias cartas
 *   d) Placeholder          (número + nombre + color del tipo)
 *
 * TCGdex además aporta el orden oficial 01/30–30/30 de la Classic Collection
 * (la Pokémon TCG API la numera con el número de la carta original).
 *
 * Promos (MEP Black Star Promos 094–110) y energías básicas foil (MEE 009–016, las que
 * llevan el logo de los 30 años): datos de TCGdex (sets "mep" y "mee") e imagen de
 * images.scrydex.com/pokemon/{mep|mee}-N, verificada carta por carta.
 *
 * Uso:  npm run cards          (opcional: POKEMONTCG_API_KEY en .env)
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Card, CardSource, Section } from '../src/types';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(ROOT, 'src/data/cards.json');

// ---------- .env (opcional) ----------
const envPath = resolve(ROOT, '.env');
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
const API_KEY = process.env.POKEMONTCG_API_KEY?.trim();

// ---------- utilidades ----------
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function getJson<T>(url: string, headers: Record<string, string> = {}, tries = 6): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(90_000) });
      if (res.ok) return (await res.json()) as T;
      lastErr = new Error(`HTTP ${res.status} en ${url}`);
      if (res.status < 500 && res.status !== 429) break;
    } catch (e) {
      lastErr = e;
    }
    await sleep(1500 * (i + 1));
  }
  throw lastErr;
}

async function isImage(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { method: 'GET', signal: AbortSignal.timeout(20_000) });
    const ok = res.ok && (res.headers.get('content-type') ?? '').startsWith('image/');
    await res.body?.cancel();
    return ok;
  } catch {
    return false;
  }
}

const pad = (n: number, w = 3) => String(n).padStart(w, '0');
const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/lv\.?x/g, '')
    .replace(/[^a-z0-9]/g, '');

// ---------- esqueleto del binder: 216 bolsillos esperados ----------
interface Slot {
  key: string; // clave interna de búsqueda: "n:23", "l:R", "c:1", "e:Fire"
  card: Card;
  filled: boolean; // tiene nombre real (no placeholder)
}

const ENERGY_TYPES = ['Grass', 'Fire', 'Water', 'Lightning', 'Psychic', 'Fighting', 'Darkness', 'Metal'];
// Energías foil de la colección: MEE 009–016 (mismo orden que ENERGY_TYPES).
const ENERGY_FIRST = 9;

// Orden 01/30–30/30 de la Classic Collection (respaldo si TCGdex no responde).
const CLASSIC_ORDER_FALLBACK = [
  'Charizard', 'Delcatty', 'Metagross', 'Genesect EX', 'Misty', 'Dark Tyranitar', 'Sneasel',
  'Pikachu & Zekrom GX', 'Greninja BREAK', 'Uxie', 'Crobat G', 'Raikou', 'Buzzwole GX', 'Pikachu',
  "Erika's Jigglypuff", 'Rayquaza EX', 'Solgaleo GX', 'Gengar', 'Darkrai & Cresselia LEGEND',
  'Darkrai & Cresselia LEGEND', 'N', 'Palkia', 'M Gardevoir EX', 'Shining Celebi', 'Scizor ex',
  'Mew VMAX', 'Arceus VSTAR', 'Zacian V', 'Lugia', 'Magikarp',
];

// Promos MEP con el sello de los 30 años (respaldo si TCGdex no responde): número → [nombre, tipo].
const PROMO_FALLBACK: Record<number, [string, string]> = {
  94: ['Alolan Exeggutor', 'Grass'], 95: ['Lucario', 'Fighting'], 96: ['Moltres', 'Fire'],
  97: ['Articuno', 'Water'], 98: ['Zapdos', 'Lightning'], 99: ['Greninja ex', 'Water'],
  100: ['Sylveon ex', 'Psychic'], 101: ['Nidorina', 'Darkness'], 102: ['Victini', 'Fire'],
  103: ['Zeraora', 'Lightning'], 104: ['Mewtwo', 'Psychic'], 105: ['Mew', 'Psychic'],
  106: ['Ditto', 'Colorless'], 107: ['Pikachu ex', 'Lightning'], 108: ['Espeon ex', 'Psychic'],
  109: ['Pikachu ex', 'Lightning'], 110: ['Umbreon ex', 'Darkness'],
};
const PROMO_FIRST = 94;
const PROMO_LAST = 110;

function blank(partial: Partial<Card> & Pick<Card, 'id' | 'number' | 'printedNumber' | 'section'>): Card {
  return {
    order: 0,
    name: '',
    type: 'Colorless',
    rarity: '',
    imageSmall: null,
    imageLarge: null,
    source: 'placeholder',
    ...partial,
  };
}

const slots: Slot[] = [];
for (let n = 1; n <= 158; n++) {
  const section: Section = n >= 129 ? 'secret' : n >= 23 && n <= 52 ? 'pikachu' : 'main';
  slots.push({
    key: `n:${n}`,
    filled: false,
    card: blank({
      id: `30c-${pad(n)}`,
      number: pad(n),
      printedNumber: `${pad(n)}/128`,
      altNumber: section === 'pikachu' ? `${pad(n - 22, 2)}/30` : undefined,
      section,
      rarity: section === 'pikachu' ? 'Pikachu Rare' : '',
    }),
  });
}
for (const l of ['R', 'G', 'B']) {
  slots.push({
    key: `l:${l}`,
    filled: false,
    card: blank({ id: `30c-${l}`, number: l, printedNumber: l, section: 'mew', name: 'Mew', type: 'Psychic' }),
  });
}
for (let n = 1; n <= 30; n++) {
  slots.push({
    key: `c:${n}`,
    filled: false,
    card: blank({ id: `30cc-${pad(n, 2)}`, number: pad(n, 2), printedNumber: `${pad(n, 2)}/30`, section: 'classic' }),
  });
}
for (const [i, t] of ENERGY_TYPES.entries()) {
  slots.push({
    key: `e:${t}`,
    filled: false,
    card: blank({
      id: `energy-${t.toLowerCase()}`,
      number: pad(ENERGY_FIRST + i),
      printedNumber: `MEE ${pad(ENERGY_FIRST + i)}`,
      section: 'energy',
      name: `Basic ${t} Energy`,
      type: t,
      rarity: 'Energía básica foil',
    }),
  });
}
for (let n = PROMO_FIRST; n <= PROMO_LAST; n++) {
  const [name, type] = PROMO_FALLBACK[n] ?? ['', 'Colorless'];
  slots.push({
    key: `p:${n}`,
    filled: false,
    card: blank({
      id: `promo-${pad(n)}`,
      number: pad(n),
      printedNumber: `MEP ${pad(n)}`,
      section: 'promo',
      name,
      type,
      rarity: 'Promo',
    }),
  });
}
// Orden del binder: primero las 30 Pikachu rare (023–052), después el resto en su orden.
slots.sort((a, b) => Number(b.card.section === 'pikachu') - Number(a.card.section === 'pikachu'));
slots.forEach((s, i) => (s.card.order = i));
const byKey = new Map(slots.map((s) => [s.key, s]));

function fill(key: string, data: Partial<Card>, source: CardSource) {
  const slot = byKey.get(key);
  if (!slot || slot.filled) return false;
  Object.assign(slot.card, Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined && v !== '')));
  slot.card.source = data.imageSmall ? source : 'placeholder';
  slot.filled = true;
  return true;
}
function setImage(key: string, small: string, large: string, source: CardSource) {
  const slot = byKey.get(key);
  if (!slot || slot.card.imageSmall) return;
  slot.card.imageSmall = small;
  slot.card.imageLarge = large;
  slot.card.source = source;
}
const missingImage = () => slots.filter((s) => !s.card.imageSmall);

// Clave de bolsillo a partir del número del set principal.
function mainKey(num: string): string | null {
  if (/^\d+$/.test(num)) return `n:${parseInt(num, 10)}`;
  if (/^[RGB]$/i.test(num)) return `l:${num.toUpperCase()}`;
  return null;
}

// ---------- orden Classic Collection ----------
let classicOrder = CLASSIC_ORDER_FALLBACK;
let classicOrderSource = 'respaldo incluido en el script';

/** Asigna a cada carta de la Classic su posición 1..30 por nombre (los duplicados, por número original). */
function classicPositions<T extends { name: string; sortNum: number }>(cards: T[]): Map<T, number> {
  const out = new Map<T, number>();
  const used = new Set<number>();
  const sorted = [...cards].sort((a, b) => a.sortNum - b.sortNum);
  for (const c of sorted) {
    const n = norm(c.name);
    let idx = classicOrder.findIndex((o, i) => !used.has(i) && norm(o) === n);
    if (idx < 0) idx = classicOrder.findIndex((o, i) => !used.has(i) && (n.startsWith(norm(o)) || norm(o).startsWith(n)));
    if (idx >= 0) {
      used.add(idx);
      out.set(c, idx + 1);
    }
  }
  return out;
}

// ---------- TCGdex: lista de sets (también da el orden Classic) ----------
const TCGDEX = 'https://api.tcgdex.net/v2/en';
interface TdxSetBrief { id: string; name: string }
interface TdxCardBrief { id: string; localId: string; name: string; image?: string }
interface TdxSet { id: string; name: string; cards: TdxCardBrief[] }
interface TdxCard { id: string; localId: string; name: string; image?: string; rarity?: string; types?: string[]; category?: string }

let tdxMain: TdxSet | null = null;
let tdxClassic: TdxSet | null = null;
let tdxPromo: TdxSet | null = null;
let tdxEnergy: TdxSet | null = null;
try {
  const sets = await getJson<TdxSetBrief[]>(`${TCGDEX}/sets`);
  const main = sets.find((s) => s.name === '30th Celebration');
  const classic = sets.find((s) => /30th/i.test(s.name) && /classic/i.test(s.name));
  if (main) tdxMain = await getJson<TdxSet>(`${TCGDEX}/sets/${main.id}`);
  if (classic) tdxClassic = await getJson<TdxSet>(`${TCGDEX}/sets/${classic.id}`);
  const promo = sets.find((s) => s.id === 'mep' || /^MEP Black Star Promos$/i.test(s.name));
  if (promo) tdxPromo = await getJson<TdxSet>(`${TCGDEX}/sets/${promo.id}`);
  const energy = sets.find((s) => s.id === 'mee' || /^Mega Evolution Energy$/i.test(s.name));
  if (energy) tdxEnergy = await getJson<TdxSet>(`${TCGDEX}/sets/${energy.id}`);
  if (tdxClassic?.cards.length === 30) {
    classicOrder = [...tdxClassic.cards].sort((a, b) => parseInt(a.localId) - parseInt(b.localId)).map((c) => c.name);
    classicOrderSource = `TCGdex (${tdxClassic.id})`;
  }
} catch (e) {
  console.warn('⚠ TCGdex no respondió:', (e as Error).message);
}

// ---------- a) Pokémon TCG API v2 ----------
const PTCG = 'https://api.pokemontcg.io/v2';
interface PtcgSet { id: string; name: string; total: number }
interface PtcgCard {
  id: string;
  name: string;
  number: string;
  supertype: string;
  types?: string[];
  rarity?: string;
  images: { small: string; large: string };
}
const ptcgHeaders: Record<string, string> = API_KEY ? { 'X-Api-Key': API_KEY } : {};
const found: Record<string, Record<string, number>> = {};
const bump = (src: string, sec: string) => {
  found[src] ??= {};
  found[src][sec] = (found[src][sec] ?? 0) + 1;
};

async function ptcgCards(setId: string): Promise<PtcgCard[]> {
  const all: PtcgCard[] = [];
  for (let page = 1; page < 10; page++) {
    const r = await getJson<{ data: PtcgCard[]; totalCount: number }>(
      `${PTCG}/cards?q=set.id:${setId}&pageSize=100&page=${page}`,
      ptcgHeaders,
    );
    all.push(...r.data);
    if (all.length >= r.totalCount || r.data.length === 0) break;
  }
  return all;
}

const typeOf = (supertype: string, types?: string[]) =>
  types?.[0] ?? (/trainer/i.test(supertype) ? 'Trainer' : /energy/i.test(supertype) ? 'Energy' : 'Colorless');

let ptcgSets: PtcgSet[] = [];
try {
  ({ data: ptcgSets } = await getJson<{ data: PtcgSet[] }>(
    `${PTCG}/sets?q=${encodeURIComponent('name:"30th Celebration*"')}`,
    ptcgHeaders,
  ));
} catch (e) {
  console.warn('⚠ Pokémon TCG API (sets) no respondió:', (e as Error).message);
}
{
  const main = ptcgSets.find((s) => s.name === '30th Celebration');
  const classic = ptcgSets.find((s) => /classic collection/i.test(s.name));
  console.log(`Pokémon TCG API: set principal ${main?.id ?? '—'} (${main?.total ?? 0}), Classic ${classic?.id ?? '—'} (${classic?.total ?? 0})`);

  if (main) try {
    for (const c of await ptcgCards(main.id)) {
      const key = mainKey(c.number);
      if (!key) continue;
      const data = { name: c.name, type: typeOf(c.supertype, c.types), rarity: c.rarity, imageSmall: c.images.small, imageLarge: c.images.large, sourceId: c.id };
      if (fill(key, data, 'pokemontcg')) bump('pokemontcg', byKey.get(key)!.card.section);
    }
  } catch (e) {
    console.warn(`⚠ Pokémon TCG API (${main.id}) no respondió:`, (e as Error).message);
  }
  if (classic) try {
    const cards = (await ptcgCards(classic.id)).map((c) => ({ ...c, sortNum: parseInt(c.number) || 0 }));
    const pos = classicPositions(cards);
    for (const c of cards) {
      const p = pos.get(c);
      if (!p) {
        console.warn(`  ⚠ Classic: no pude ubicar "${c.name}" (#${c.number}) en el orden 01–30`);
        continue;
      }
      const data = {
        name: c.name,
        type: typeOf(c.supertype, c.types),
        rarity: c.rarity,
        altNumber: `Orig. #${c.number}`,
        imageSmall: c.images.small,
        imageLarge: c.images.large,
        sourceId: c.id,
      };
      if (fill(`c:${p}`, data, 'pokemontcg')) bump('pokemontcg', 'classic');
    }
  } catch (e) {
    console.warn(`⚠ Pokémon TCG API (${classic.id}) no respondió:`, (e as Error).message);
  }
}

// ---------- b) TCGdex (sólo para lo que falte) ----------
async function tdxFill(set: TdxSet | null, keyFor: (c: TdxCardBrief) => string | null) {
  if (!set) return;
  for (const brief of set.cards) {
    const key = keyFor(brief);
    const slot = key ? byKey.get(key) : undefined;
    if (!slot || (slot.filled && slot.card.imageSmall)) continue;
    let detail: TdxCard = brief;
    try {
      detail = await getJson<TdxCard>(`${TCGDEX}/cards/${encodeURIComponent(brief.id)}`);
    } catch {
      /* usamos el resumen */
    }
    const img = detail.image ?? brief.image;
    const data: Partial<Card> = {
      name: detail.name,
      type: detail.types?.[0] ?? (detail.category === 'Trainer' ? 'Trainer' : undefined),
      rarity: detail.rarity && detail.rarity !== 'None' ? detail.rarity : undefined,
      imageSmall: img ? `${img}/low.webp` : undefined,
      imageLarge: img ? `${img}/high.webp` : undefined,
      sourceId: detail.id,
    };
    if (!slot.filled) {
      if (fill(key!, data, 'tcgdex')) bump(img ? 'tcgdex' : 'tcgdex (sin imagen)', slot.card.section);
    } else if (img) {
      setImage(key!, data.imageSmall!, data.imageLarge!, 'tcgdex');
      bump('tcgdex (sólo imagen)', slot.card.section);
    }
  }
}
if (missingImage().length) {
  await tdxFill(tdxMain, (c) => mainKey(c.localId));
  await tdxFill(tdxClassic, (c) => (/^\d+$/.test(c.localId) ? `c:${parseInt(c.localId)}` : null));
  await tdxFill(tdxPromo, (c) => {
    const n = /^\d+$/.test(c.localId) ? parseInt(c.localId, 10) : NaN;
    return n >= PROMO_FIRST && n <= PROMO_LAST ? `p:${n}` : null;
  });
  await tdxFill(tdxEnergy, (c) => {
    const i = (/^\d+$/.test(c.localId) ? parseInt(c.localId, 10) : NaN) - ENERGY_FIRST;
    return i >= 0 && i < ENERGY_TYPES.length ? `e:${ENERGY_TYPES[i]}` : null;
  });
}

// ---------- promos y energías: imagen de images.scrydex.com (mismo host que usa la Pokémon TCG API) ----------
{
  const SCRYDEX_SET: Partial<Record<Section, string>> = { promo: 'mep', energy: 'mee' };
  const pending = missingImage().filter((s) => SCRYDEX_SET[s.card.section]);
  const results = await Promise.all(
    pending.map(async (s) => {
      const id = `${SCRYDEX_SET[s.card.section]}-${parseInt(s.card.number, 10)}`;
      return { s, id, ok: await isImage(`https://images.scrydex.com/pokemon/${id}/small`) };
    }),
  );
  for (const { s, id, ok } of results) {
    if (!ok) continue;
    setImage(s.key, `https://images.scrydex.com/pokemon/${id}/small`, `https://images.scrydex.com/pokemon/${id}/large`, 'pattern');
    if (!s.card.sourceId) s.card.sourceId = id;
    bump(`scrydex (${s.card.section})`, s.card.section);
  }
}

// ---------- c) patrón de URL images.pokemoncard.io ----------
const PATTERN = {
  main: (n: string) => `https://images.pokemoncard.io/images/me55/me55-${n}.png`,
  classic: (n: string) => `https://images.pokemoncard.io/images/me55c/me55c-${n}.png`,
};
if (missingImage().length) {
  const samples = [PATTERN.main('1'), PATTERN.main('23'), PATTERN.main('129'), PATTERN.classic('1')];
  const ok = (await Promise.all(samples.map(isImage))).filter(Boolean).length;
  console.log(`Patrón pokemoncard.io: ${ok}/${samples.length} URLs de prueba devolvieron una imagen`);
  if (ok >= 3) {
    for (const s of missingImage()) {
      if (s.card.section !== 'main' && s.card.section !== 'pikachu' && s.card.section !== 'secret' && s.card.section !== 'mew' && s.card.section !== 'classic') continue;
      const n = s.card.section === 'classic' ? String(parseInt(s.card.number)) : s.card.number.replace(/^0+/, '');
      const url = s.card.section === 'classic' ? PATTERN.classic(n) : PATTERN.main(n);
      setImage(s.key, url, url, 'pattern');
      bump('patrón URL', s.card.section);
    }
  }
}

// ---------- d) placeholders ----------
for (const s of slots) {
  if (!s.card.name) s.card.name = s.card.section === 'classic' ? `Classic ${s.card.printedNumber}` : `Carta ${s.card.printedNumber}`;
  if (!s.card.rarity) s.card.rarity = '—';
  if (s.card.section === 'energy') s.card.rarity = 'Energía básica foil';
}

// ---------- salida ----------
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(slots.map((s) => s.card), null, 2) + '\n');

const SECTION_LABEL: Record<Section, string> = {
  main: 'Set principal (sin Pikachu)',
  pikachu: 'Pikachu rare 023–052',
  secret: 'Secretas 129–158',
  mew: 'Mew RGB',
  classic: 'Classic Collection',
  energy: 'Energías básicas foil (MEE)',
  promo: 'Promos 30 aniversario (MEP)',
};
const rows = (Object.keys(SECTION_LABEL) as Section[]).map((sec) => {
  const cs = slots.filter((s) => s.card.section === sec).map((s) => s.card);
  return {
    Sección: SECTION_LABEL[sec],
    Esperadas: cs.length,
    'Con datos': cs.filter((c) => slots[c.order].filled).length,
    'Con imagen': cs.filter((c) => c.imageSmall).length,
    Placeholder: cs.filter((c) => !c.imageSmall).length,
  };
});
console.log(`\nOrden de la Classic Collection: ${classicOrderSource}`);
console.log('Cartas por fuente:', JSON.stringify(found));
console.table(rows);
const missing = slots.filter((s) => !s.card.imageSmall);
console.log(`\nTotal: ${slots.length} cartas, ${slots.length - missing.length} con imagen, ${missing.length} con placeholder.`);
if (missing.length) {
  console.log('Sin imagen (quedan como placeholder):');
  for (const s of missing) console.log(`  · ${s.card.printedNumber.padEnd(8)} ${s.card.name}`);
}
console.log(`\n✔ Escrito ${OUT}`);
