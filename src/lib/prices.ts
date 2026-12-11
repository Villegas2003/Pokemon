import { useEffect, useState } from 'react';
import type { PriceData, PriceEntry } from '../types';

/** Carga public/prices.json (se regenera a diario en el deploy). */
export function usePrices() {
  const [data, setData] = useState<PriceData | null>(null);
  useEffect(() => {
    let alive = true;
    fetch(`${import.meta.env.BASE_URL}prices.json`, { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: PriceData | null) => {
        if (alive && d && typeof d === 'object' && d.cards) setData(d);
      })
      .catch(() => {
        /* sin precios: la app funciona igual */
      });
    return () => {
      alive = false;
    };
  }, []);
  return data;
}

const usdFmt = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const eurFmt = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const intFmt = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });
const decFmt = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const usd0Fmt = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
export const fmtUsd = (v: number) => usdFmt.format(v);
/** Sin centavos (para montos grandes en la tapa). */
export const fmtUsd0 = (v: number) => (v >= 100 ? usd0Fmt.format(v) : usdFmt.format(v));
export const fmtEur = (v: number) => eurFmt.format(v);

/** Precio principal de una carta: TCGplayer en USD, o Cardmarket en EUR si no hay. */
export function mainPrice(e: PriceEntry | undefined): { value: number; currency: 'USD' | 'EUR' } | null {
  if (e?.usd) return { value: e.usd, currency: 'USD' };
  if (e?.eur) return { value: e.eur, currency: 'EUR' };
  return null;
}

/** Texto largo: "US$ 15,11" o "3,91 € (Cardmarket)". */
export function priceText(e: PriceEntry | undefined) {
  const p = mainPrice(e);
  if (!p) return '';
  return p.currency === 'USD' ? fmtUsd(p.value) : `${fmtEur(p.value)}`;
}

/** Texto corto para la etiqueta del bolsillo: "$0,42", "$15", "$4,2 mil", "€0,06". */
export function priceTag(e: PriceEntry | undefined) {
  const p = mainPrice(e);
  if (!p) return '';
  const sym = p.currency === 'USD' ? '$' : '€';
  const v = p.value;
  if (v >= 1000) return `${sym}${decFmt.format(Math.round(v / 100) / 10).replace(/,0+$/, '').replace(/(,\d)0$/, '$1')} mil`;
  if (v >= 10) return `${sym}${intFmt.format(Math.round(v))}`;
  return `${sym}${decFmt.format(v)}`;
}

export const tcgplayerUrl = (e: PriceEntry | undefined) => (e?.tcgplayerId ? `https://www.tcgplayer.com/product/${e.tcgplayerId}` : null);

/** Suma en USD de una lista de ids (sólo los que tienen precio TCGplayer). */
export function sumUsd(ids: Iterable<string>, data: PriceData | null, qty?: (id: string) => number) {
  let total = 0;
  let priced = 0;
  let unpriced = 0;
  if (!data) return { total, priced, unpriced };
  for (const id of ids) {
    const v = data.cards[id]?.usd;
    const q = qty ? qty(id) : 1;
    if (v) {
      total += v * q;
      priced++;
    } else unpriced++;
  }
  return { total, priced, unpriced };
}

export const updatedText = (data: PriceData | null) =>
  data ? new Date(data.updated).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
