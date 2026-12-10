import { memo, useRef, useState } from 'react';
import type { Card } from '../types';
import { typeInfo } from '../lib/labels';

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
}

const LONG_PRESS_MS = 450;

export const Pocket = memo(function Pocket({ card, owned, highlight, onToggle, onZoom }: PocketProps) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const start = useRef<{ x: number; y: number } | null>(null);
  const longPressed = useRef(false);

  const clear = () => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    start.current = null;
  };

  const showImage = card.imageSmall && !failed;
  const label = `${card.printedNumber} ${card.name}${owned ? ' (la tengo)' : ' (falta)'}`;

  return (
    <div
      className={`pocket${owned ? ' owned' : ' missing'}${highlight ? ' highlight' : ''}`}
      role="button"
      tabIndex={0}
      aria-pressed={owned}
      aria-label={label}
      title={`${card.printedNumber} · ${card.name}\nClick: marcar · Mantener apretado: ver grande`}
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
        onToggle(card);
      }}
      onKeyDown={(e) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onToggle(card);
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
              loading="lazy"
              decoding="async"
              draggable={false}
              className={loaded ? 'loaded' : ''}
              onLoad={() => setLoaded(true)}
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
        <svg viewBox="0 0 24 24" aria-hidden>
          <circle cx="10.5" cy="10.5" r="6" fill="none" stroke="currentColor" strokeWidth="2.6" />
          <path d="M15 15l5 5" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
        </svg>
      </button>
      {owned && (
        <span className="check" aria-hidden>
          ✓
        </span>
      )}
    </div>
  );
});
