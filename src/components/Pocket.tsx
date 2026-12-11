import { memo, useRef, useState } from 'react';
import type { Card } from '../types';
import { typeInfo } from '../lib/labels';
import { IconCheck, IconZoom } from './Icons';

export function CardPlaceholder({ card }: { card: Card }) {
  const t = typeInfo(card.type);
  const isEnergy = card.section === 'energy';
  return (
    <div className="placeholder" style={{ ['--tc' as string]: t.color, ['--ti' as string]: t.ink }}>
      <span className="ph-num">{card.section === 'energy' ? 'Energía' : card.printedNumber}</span>
      {isEnergy ? <span className="ph-energy" aria-hidden /> : <span className="ph-ball" aria-hidden />}
      <span className="ph-name">{isEnergy ? t.label : card.name}</span>
      <span className="ph-type">{isEnergy ? 'Básica foil' : t.label}</span>
    </div>
  );
}

interface PocketProps {
  card: Card;
  owned: boolean;
  highlight: boolean;
  onToggle: (card: Card) => void;
  onZoom: (card: Card) => void;
  /** Etiqueta de cantidad (p. ej. "+2" repetidas, "×3" en el binder de repetidas). */
  countLabel?: string;
  /** "toggle": el click marca/desmarca · "open": el click abre la carta (sólo lectura / repetidas). */
  clickMode?: 'toggle' | 'open';
  /** Etiqueta de precio (p. ej. "$15"). */
  priceLabel?: string;
}

const LONG_PRESS_MS = 450;

/** Imágenes ya descargadas: al volver a montarse (p. ej. al terminar de girar la hoja) aparecen sin fundido. */
const seen = new Set<string>();
export function preloadImage(src: string) {
  if (seen.has(src)) return;
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => seen.add(src);
  img.src = src;
}

export const Pocket = memo(function Pocket({ card, owned, highlight, onToggle, onZoom, countLabel, clickMode = 'toggle', priceLabel }: PocketProps) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(() => !!card.imageSmall && seen.has(card.imageSmall));
  const [instant] = useState(loaded);
  const timer = useRef<number | undefined>(undefined);
  const start = useRef<{ x: number; y: number } | null>(null);
  const longPressed = useRef(false);

  const clear = () => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    start.current = null;
  };

  const showImage = card.imageSmall && !failed;
  const label = `${card.printedNumber} ${card.name}${owned ? ' (la tengo)' : ' (falta)'}${countLabel ? ` · repetidas ${countLabel}` : ''}`;
  const activate = () => (clickMode === 'open' ? onZoom(card) : onToggle(card));

  return (
    <div
      className={`pocket${owned ? ' owned' : ' missing'}${highlight ? ' highlight' : ''}`}
      role="button"
      tabIndex={0}
      aria-pressed={clickMode === 'toggle' ? owned : undefined}
      aria-label={label}
      title={`${card.printedNumber} · ${card.name}\n${clickMode === 'toggle' ? 'Click: marcar · Mantener apretado: ver grande' : 'Click: ver grande'}`}
      data-card-id={card.id}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        longPressed.current = false;
        start.current = { x: e.clientX, y: e.clientY };
        timer.current = window.setTimeout(() => {
          longPressed.current = true;
          clear();
          navigator.vibrate?.(15);
          onZoom(card);
        }, LONG_PRESS_MS);
      }}
      onPointerMove={(e) => {
        if (start.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 10) clear();
      }}
      onPointerUp={clear}
      onPointerLeave={clear}
      onPointerCancel={clear}
      onContextMenu={(e) => e.preventDefault()}
      onClick={() => {
        if (longPressed.current) {
          longPressed.current = false;
          return;
        }
        activate();
      }}
      onKeyDown={(e) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          activate();
        } else if (e.key.toLowerCase() === 'z' || e.key === 'i') {
          onZoom(card);
        }
      }}
    >
      <div className="card-slot">
        {showImage ? (
          <>
            {!loaded && <CardPlaceholder card={card} />}
            <img
              src={card.imageSmall!}
              alt=""
              loading={instant ? 'eager' : 'lazy'}
              decoding={instant ? 'sync' : 'async'}
              draggable={false}
              className={loaded ? 'loaded' : ''}
              onLoad={() => {
                seen.add(card.imageSmall!);
                setLoaded(true);
              }}
              onError={() => setFailed(true)}
            />
          </>
        ) : (
          <CardPlaceholder card={card} />
        )}
      </div>
      <button
        type="button"
        className="zoom-btn"
        aria-label={`Ver ${card.name} en grande`}
        title="Ver en grande"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          onZoom(card);
        }}
      >
        <IconZoom />
      </button>
      {owned && clickMode === 'toggle' && (
        <span className="check" aria-hidden>
          <IconCheck />
        </span>
      )}
      {priceLabel && (
        <span className="price-tag" aria-hidden>
          {priceLabel}
        </span>
      )}
      {countLabel && (
        <span className="dupe-badge" aria-hidden>
          {countLabel}
        </span>
      )}
    </div>
  );
});
