/**
 * Genera public/prices.json con el precio de mercado de cada carta del binder.
 *
 * Fuente: TCGdex (api.tcgdex.net), que publica los precios de TCGplayer (USD) y Cardmarket (EUR).
 *   · TCGplayer "market price" de la variante holofoil (o la que exista).
 *   · Si una carta no figura en TCGplayer, se guarda la tendencia de Cardmarket en euros.
 *
 * La app lee este archivo al abrir. El workflow de GitHub Pages lo regenera todos los días.
 *
 * Uso:  npm run prices
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Card, PriceData, PriceEntry } from '../src/types';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(ROOT, 'public/prices.json');
const CARDS = JSON.parse(readFileSync(resolve(ROOT, 'src/data/cards.json'), 'utf8')) as Card[];
const TCGDEX = 'https://api.tcgdex.net/v2/en';
const ENERGY_ORDER = ['grass', 'fire', 'water', 'lightning', 'psychic', 'fighting', 'darkness', 'metal'];

/** Id de TCGdex para cada id propio del binder. */
function tcgdexId(id: string): string | null {
  let m: RegExpMatchArray | null;
  if ((m = id.match(/^30c-(\d{3}|[RGB])$/))) return `30th-${m[1]}`;
  if ((m = id.match(/^30cc-(\d{2})$/))) return `30th-c-${m[1].padStart(3, '0')}`;
  if ((m = id.match(/^promo-(\d{3})$/))) return `mep-${m[1]}`;
  if ((m = id.match(/^energy-(\w+)$/))) {
    const i = ENERGY_ORDER.indexOf(m[1]);
    return i >= 0 ? `mee-${String(9 + i).padStart(3, '0')}` : null;
  }
  return null;
}

interface TcgVariant {
  productId?: number;
  lowPrice?: number | null;
  midPrice?: number | null;
  highPrice?: number | null;
  marketPrice?: number | null;
}
interface Pricing {
  tcgplayer?: ({ unit?: string; updated?: string } & Record<string, TcgVariant | string | undefined>) | null;
  cardmarket?: { unit?: string; updated?: string; trend?: number | null; avg?: number | null; low?: number | null; avg30?: number | null } | null;
}

const VARIANT_PREF = ['holofoil', 'normal', 'reverse-holofoil', 'reverseHolofoil', '1st-edition-holofoil'];
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : undefined);

async function getJson<T>(url: string, tries = 4): Promise<T> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      if (res.ok) return (await res.json()) as T;
      last = new Error(`HTTP ${res.status} en ${url}`);
      if (res.status < 500 && res.status !== 429) break;
    } catch (e) {
      last = e;
    }
    await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
  }
  throw last;
}

function entryFrom(p: Pricing | undefined): PriceEntry | null {
  if (!p) return null;
  const e: PriceEntry = {};
  const tcg = p.tcgplayer;
  if (tcg) {
    const keys = Object.keys(tcg).filter((k) => k !== 'unit' && k !== 'updated' && typeof tcg[k] === 'object');
    const key = VARIANT_PREF.find((k) => keys.includes(k)) ?? keys[0];
    const v = key ? (tcg[key] as TcgVariant) : undefined;
    if (v) {
      e.usd = num(v.marketPrice) ?? num(v.midPrice);
      e.low = num(v.lowPrice);
      e.high = num(v.highPrice);
      e.variant = key;
      if (v.productId) e.tcgplayerId = v.productId;
    }
  }
  e.eur = num(p.cardmarket?.trend) ?? num(p.cardmarket?.avg30) ?? num(p.cardmarket?.avg);
  return e.usd || e.eur ? e : null;
}

const prices: Record<string, PriceEntry> = {};
let failed = 0;
const queue = [...CARDS];
await Promise.all(
  Array.from({ length: 10 }, async () => {
    for (let c = queue.shift(); c; c = queue.shift()) {
      const tid = tcgdexId(c.id);
      if (!tid) continue;
      try {
        const card = await getJson<{ pricing?: Pricing }>(`${TCGDEX}/cards/${tid}`);
        const e = entryFrom(card.pricing);
        if (e) prices[c.id] = e;
      } catch {
        failed++;
      }
    }
  }),
);

const ordered = Object.fromEntries(CARDS.filter((c) => prices[c.id]).map((c) => [c.id, prices[c.id]]));
const withUsd = Object.values(ordered).filter((e) => e.usd).length;
const onlyEur = Object.values(ordered).filter((e) => !e.usd && e.eur).length;

// Si casi todo falló (API caída), no pisamos el archivo anterior.
if (withUsd < CARDS.length * 0.5) {
  console.error(`✖ Sólo ${withUsd} cartas con precio (fallaron ${failed}). Se mantiene el prices.json anterior.`);
  process.exit(1);
}

mkdirSync(dirname(OUT), { recursive: true });
const data: PriceData = { updated: new Date().toISOString(), source: 'TCGdex · TCGplayer (USD) / Cardmarket (EUR)', cards: ordered };
writeFileSync(OUT, JSON.stringify(data) + '\n');
const total = Object.values(ordered).reduce((a, e) => a + (e.usd ?? 0), 0);
console.log(`✔ ${withUsd} cartas con precio TCGplayer, ${onlyEur} sólo Cardmarket, ${CARDS.length - withUsd - onlyEur} sin precio.`);
console.log(`  Valor del set completo (TCGplayer): US$ ${total.toFixed(2)}`);
console.log(`  Escrito ${OUT}`);
