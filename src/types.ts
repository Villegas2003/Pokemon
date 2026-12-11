export type Section = 'main' | 'pikachu' | 'secret' | 'mew' | 'classic' | 'energy' | 'promo';

export type CardSource = 'pokemontcg' | 'tcgdex' | 'pattern' | 'placeholder';

export interface Card {
  /** Id estable propio (no depende de la fuente): se usa para guardar el progreso. */
  id: string;
  /** Posición en el binder (0..215). */
  order: number;
  /** Número corto: "023", "R", "01". */
  number: string;
  /** Número tal como va impreso: "023/128", "129/128", "R", "01/30", "MEP 104". */
  printedNumber: string;
  /** Numeración alternativa: "01/30" para las Pikachu rare, "Orig. #4" para la Classic. */
  altNumber?: string;
  name: string;
  /** Tipo en inglés (Grass, Fire, …, Trainer, Energy). */
  type: string;
  rarity: string;
  section: Section;
  imageSmall: string | null;
  imageLarge: string | null;
  /** De dónde salió la imagen. */
  source: CardSource;
  /** Id en la API de origen (me55-23, 30th-c-001…). */
  sourceId?: string;
}

/** Precio de mercado de una carta (public/prices.json, generado por scripts/build-prices.ts). */
export interface PriceEntry {
  /** TCGplayer market price (USD). */
  usd?: number;
  low?: number;
  high?: number;
  /** Variante de TCGplayer usada (holofoil, normal…). */
  variant?: string;
  /** Producto en TCGplayer, para el link. */
  tcgplayerId?: number;
  /** Cardmarket: tendencia (EUR), respaldo para cartas sin precio en TCGplayer. */
  eur?: number;
}
export interface PriceData {
  updated: string;
  source: string;
  cards: Record<string, PriceEntry>;
}
