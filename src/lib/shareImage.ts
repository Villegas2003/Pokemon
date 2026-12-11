import type { Card } from '../types';
import { SECTION_LABEL, SECTIONS, typeInfo } from './labels';

/**
 * Genera una imagen (JPEG) con la grilla de cartas, para publicar en grupos o redes.
 * Las imágenes de images.scrydex.com permiten CORS, así que el canvas se puede exportar.
 */
export interface ImageOpts {
  title: string;
  subtitle: string;
  cards: Card[];
  counts?: Record<string, number>;
  footer?: string;
  accent?: string;
}

const loadImage = (src: string) =>
  new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    const t = window.setTimeout(() => resolve(null), 12_000);
    img.onload = () => {
      window.clearTimeout(t);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(t);
      resolve(null);
    };
    img.src = src;
  });

async function loadAll(cards: Card[], onProgress?: (done: number, total: number) => void) {
  const out = new Map<string, HTMLImageElement | null>();
  const queue = [...cards];
  let done = 0;
  const worker = async () => {
    for (let c = queue.shift(); c; c = queue.shift()) {
      out.set(c.id, c.imageSmall ? await loadImage(c.imageSmall) : null);
      onProgress?.(++done, cards.length);
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  return out;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

const label = (c: Card) => (c.section === 'pikachu' && c.altNumber ? c.altNumber : c.printedNumber);

export async function renderCardsImage(opts: ImageOpts, onProgress?: (done: number, total: number) => void): Promise<Blob> {
  const { title, subtitle, counts, footer, accent = '#cf2129' } = opts;
  // Mismo orden que el binder, agrupado por sección.
  const cards = SECTIONS.flatMap((s) => opts.cards.filter((c) => c.section === s));
  await document.fonts?.ready;
  const images = await loadAll(cards, onProgress);

  const n = cards.length;
  const cols = n <= 12 ? Math.max(3, Math.min(6, n)) : n <= 40 ? 8 : n <= 90 ? 10 : 12;
  const tw = 150;
  const th = Math.round((tw * 88) / 63);
  const gap = 14;
  const labelH = 24;
  const margin = 36;
  const headH = 150;
  const secH = 40;

  // Distribución: un título por sección y sus cartas debajo.
  // Con pocas cartas va todo en una sola grilla (sin títulos de sección) para que la imagen no quede angosta.
  type Block = { section: string; items: Card[] };
  const blocks: Block[] =
    n <= 18
      ? n
        ? [{ section: '', items: cards }]
        : []
      : SECTIONS.map((s) => ({ section: SECTION_LABEL[s], items: cards.filter((c) => c.section === s) })).filter((b) => b.items.length);
  const rowH = th + labelH + gap;
  const bodyH = blocks.reduce((a, b) => a + (b.section ? secH : 10) + Math.ceil(b.items.length / cols) * rowH, 0);
  const width = margin * 2 + cols * tw + (cols - 1) * gap;
  const height = headH + margin + Math.max(bodyH, 80) + 70;

  const scale = 1;
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);

  // fondo
  ctx.fillStyle = '#f5f4ef';
  ctx.fillRect(0, 0, width, height);
  // cabecera
  const grad = ctx.createLinearGradient(0, 0, width, headH);
  grad.addColorStop(0, accent);
  grad.addColorStop(1, shade(accent, -0.45));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, headH);
  ctx.fillStyle = '#ffcb05';
  ctx.fillRect(0, headH - 6, width, 6);

  // Poké Ball
  const bx = margin + 34;
  const by = headH / 2 - 4;
  ctx.save();
  ctx.beginPath();
  ctx.arc(bx, by, 32, 0, Math.PI * 2);
  ctx.fillStyle = '#fff';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(bx, by, 32, Math.PI, 0);
  ctx.fillStyle = '#e3262e';
  ctx.fill();
  ctx.fillStyle = '#17181c';
  ctx.fillRect(bx - 32, by - 4, 64, 8);
  ctx.beginPath();
  ctx.arc(bx, by, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(bx, by, 6, 0, Math.PI * 2);
  ctx.fillStyle = '#fff';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#17181c';
  ctx.beginPath();
  ctx.arc(bx, by, 32, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `800 ${width < 700 ? 34 : 44}px Archivo, Inter, sans-serif`;
  ctx.fillText(title, bx + 54, by + 4, width - bx - 54 - margin);
  ctx.font = '600 19px Inter, system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,240,215,.92)';
  ctx.fillText(subtitle, bx + 54, by + 34, width - bx - 54 - margin);

  // cuerpo
  let y = headH + margin - 8;
  if (!blocks.length) {
    ctx.fillStyle = '#696c74';
    ctx.font = '600 22px Inter, system-ui, sans-serif';
    ctx.fillText('Sin cartas en esta lista.', margin, y + 40);
  }
  for (const b of blocks) {
    if (b.section) {
      ctx.fillStyle = '#17181c';
      ctx.font = '800 21px Archivo, Inter, sans-serif';
      ctx.fillText(`${b.section} · ${b.items.length}`, margin, y + 26);
      y += secH;
    } else y += 10;
    b.items.forEach((c, i) => {
      const x = margin + (i % cols) * (tw + gap);
      const yy = y + Math.floor(i / cols) * rowH;
      // sombra de la carta
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,.25)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 3;
      roundRect(ctx, x, yy, tw, th, 8);
      ctx.fillStyle = '#ddd';
      ctx.fill();
      ctx.restore();
      ctx.save();
      roundRect(ctx, x, yy, tw, th, 8);
      ctx.clip();
      const img = images.get(c.id);
      if (img) ctx.drawImage(img, x, yy, tw, th);
      else {
        const t = typeInfo(c.type);
        ctx.fillStyle = t.color;
        ctx.fillRect(x, yy, tw, th);
        ctx.fillStyle = t.ink;
        ctx.font = '800 18px Archivo, Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(label(c), x + tw / 2, yy + th / 2 - 6, tw - 12);
        ctx.font = '600 14px Inter, sans-serif';
        ctx.fillText(c.name, x + tw / 2, yy + th / 2 + 16, tw - 12);
        ctx.textAlign = 'start';
      }
      ctx.restore();
      // cantidad (repetidas)
      const q = counts?.[c.id] ?? 0;
      if (q > 1) {
        const txt = `×${q}`;
        ctx.font = '800 20px Archivo, Inter, sans-serif';
        const w = ctx.measureText(txt).width + 16;
        roundRect(ctx, x + tw - w - 6, yy + 6, w, 30, 15);
        ctx.fillStyle = '#ffcb05';
        ctx.fill();
        ctx.fillStyle = '#251c00';
        ctx.fillText(txt, x + tw - w + 2, yy + 28);
      }
      // número debajo
      ctx.fillStyle = '#17181c';
      ctx.font = '700 15px Archivo, Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${label(c)} · ${c.name}`, x + tw / 2, yy + th + 18, tw);
      ctx.textAlign = 'start';
    });
    y += Math.ceil(b.items.length / cols) * rowH;
  }

  // pie
  ctx.fillStyle = '#696c74';
  ctx.font = '500 15px Inter, system-ui, sans-serif';
  ctx.fillText(footer ?? '', margin, height - 30, width - margin * 2);

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('No se pudo generar la imagen'))), 'image/jpeg', 0.9),
  );
}

/** Oscurece (k<0) o aclara (k>0) un color #rrggbb. */
function shade(hex: string, k: number) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k);
  const r = f(n >> 16);
  const g = f((n >> 8) & 255);
  const b = f(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}
