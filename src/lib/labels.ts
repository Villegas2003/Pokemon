import type { Section } from '../types';

export const SECTIONS: Section[] = ['pikachu', 'main', 'secret', 'mew', 'classic', 'energy', 'promo'];

export const SECTION_LABEL: Record<Section, string> = {
  main: 'Set principal',
  pikachu: 'Pikachu rare',
  secret: 'Secretas',
  mew: 'Mew RGB rare',
  classic: 'Classic Collection',
  energy: 'Energías básicas foil',
  promo: 'Promos 30 aniversario',
};

export const SECTION_HINT: Record<Section, string> = {
  main: '001–128 sin las Pikachu rare',
  pikachu: '023–052 · 01/30–30/30',
  secret: '129–158 · IR, SIR y Futuristic',
  mew: 'R · G · B',
  classic: '01/30–30/30',
  energy: '8 tipos',
  promo: 'MEP 094–110 · Black Star Promos',
};

interface TypeInfo {
  label: string;
  color: string;
  ink: string;
}

export const TYPES: Record<string, TypeInfo> = {
  Grass: { label: 'Planta', color: '#4f9d3a', ink: '#fff' },
  Fire: { label: 'Fuego', color: '#e2552b', ink: '#fff' },
  Water: { label: 'Agua', color: '#2f80d1', ink: '#fff' },
  Lightning: { label: 'Rayo', color: '#f3c316', ink: '#2b2100' },
  Psychic: { label: 'Psíquico', color: '#9b52c4', ink: '#fff' },
  Fighting: { label: 'Lucha', color: '#b0602a', ink: '#fff' },
  Darkness: { label: 'Oscuridad', color: '#2e3842', ink: '#fff' },
  Metal: { label: 'Metálico', color: '#8593a1', ink: '#fff' },
  Dragon: { label: 'Dragón', color: '#a88a1f', ink: '#fff' },
  Fairy: { label: 'Hada', color: '#e07fb0', ink: '#fff' },
  Colorless: { label: 'Incoloro', color: '#c7bfa9', ink: '#2a261c' },
  Trainer: { label: 'Entrenador', color: '#5f7183', ink: '#fff' },
  Energy: { label: 'Energía', color: '#888', ink: '#fff' },
};

export const typeInfo = (t: string): TypeInfo => TYPES[t] ?? TYPES.Colorless;

export type PocketOption = 4 | 9 | 12 | 16;
export const POCKET_OPTIONS: { value: PocketOption; cols: number; rows: number; label: string }[] = [
  { value: 4, cols: 2, rows: 2, label: '4 (2×2)' },
  { value: 9, cols: 3, rows: 3, label: '9 (3×3)' },
  { value: 12, cols: 3, rows: 4, label: '12 (3×4)' },
  { value: 16, cols: 4, rows: 4, label: '16 (4×4)' },
];
export const gridOf = (p: PocketOption) => POCKET_OPTIONS.find((o) => o.value === p) ?? POCKET_OPTIONS[1];

/** Página física N (1-based): la 1 es el frente de la hoja 1 (lado derecho al abrir la tapa). */
export function pageLabel(pageIndex: number) {
  const n = pageIndex + 1;
  const sheet = Math.ceil(n / 2);
  return { n, sheet, side: n % 2 === 1 ? 'frente' : 'reverso', text: `Pág. ${n} · hoja ${sheet} ${n % 2 === 1 ? 'frente' : 'reverso'}` };
}
