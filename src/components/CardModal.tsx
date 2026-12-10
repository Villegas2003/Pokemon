import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Card } from '../types';
import { SECTION_LABEL, typeInfo } from '../lib/labels';
import { CardPlaceholder } from './Pocket';
import { IconCheck, IconChevronLeft, IconChevronRight, IconClose } from './Icons';

interface Props {
  card: Card;
  owned: boolean;
  location: string;
  onClose: () => void;
  onToggle: (card: Card) => void;
  onNav: (delta: number) => void;
}

const HOLO = /rare|holo|legend|prime|ultra|secret|illustration|futuristic|amazing|vmax|vstar|gx|ex|break|lv\.x/i;

export function CardModal({ card, owned, location, onClose, onToggle, onNav }: Props) {
  const [largeOk, setLargeOk] = useState(false);
  const [largeFailed, setLargeFailed] = useState(false);
  const [smallFailed, setSmallFailed] = useState(false);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 30, on: false });
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setLargeOk(false);
    setLargeFailed(false);
    setSmallFailed(false);
  }, [card.id]);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft') onNav(-1);
      else if (e.key === 'ArrowRight') onNav(1);
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose, onNav]);

  const t = typeInfo(card.type);
  const holo = card.section === 'promo' || (card.section !== 'energy' && HOLO.test(card.rarity) && card.rarity !== 'Common');
  const showImg = card.imageSmall && !(smallFailed && (largeFailed || !card.imageLarge));

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    setTilt({ rx: (0.5 - y) * 14, ry: (x - 0.5) * 16, gx: x * 100, gy: y * 100, on: true });
  };

  const cardStyle = {
    '--rx': `${tilt.rx}deg`,
    '--ry': `${tilt.ry}deg`,
    '--gx': `${tilt.gx}%`,
    '--gy': `${tilt.gy}%`,
  } as CSSProperties;

  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div className="modal" role="dialog" aria-modal="true" aria-label={card.name} onClick={(e) => e.stopPropagation()}>
        <button ref={closeRef} type="button" className="modal-close" onClick={onClose} aria-label="Cerrar">
          <IconClose />
        </button>
        <div className="modal-media">
          <button type="button" className="modal-nav" onClick={() => onNav(-1)} aria-label="Carta anterior">
            <IconChevronLeft />
          </button>
          <div
            className={`modal-card-wrap${tilt.on ? ' tilting' : ''}`}
            onPointerMove={onMove}
            onPointerLeave={() => setTilt({ rx: 0, ry: 0, gx: 50, gy: 30, on: false })}
          >
            <div className={`modal-card${holo ? ' holo' : ''}`} style={cardStyle}>
              {showImg ? (
                <>
                  <img src={card.imageSmall!} alt="" className="modal-low" draggable={false} onError={() => setSmallFailed(true)} />
                  {card.imageLarge && !largeFailed && (
                    <img
                      src={card.imageLarge}
                      alt={card.name}
                      className={`modal-high${largeOk ? ' loaded' : ''}`}
                      onLoad={() => setLargeOk(true)}
                      onError={() => setLargeFailed(true)}
                      draggable={false}
                    />
                  )}
                </>
              ) : (
                <CardPlaceholder card={card} />
              )}
              <span className="glare" aria-hidden />
            </div>
          </div>
          <button type="button" className="modal-nav" onClick={() => onNav(1)} aria-label="Carta siguiente">
            <IconChevronRight />
          </button>
        </div>

        <div className="modal-info">
          <div className="modal-kicker">
            <span className="num">{card.printedNumber}</span>
            {card.altNumber && <span className="alt">{card.altNumber}</span>}
          </div>
          <h2>{card.name}</h2>
          <div className="chips">
            <span className="chip type" style={{ '--tc': t.color } as CSSProperties}>
              <span className="dot" />
              {t.label}
            </span>
            <span className="chip">{card.rarity}</span>
            <span className="chip">{SECTION_LABEL[card.section]}</span>
          </div>
          <div className="where">
            <span className="where-label">Ubicación en el binder</span>
            <span className="where-value">{location}</span>
          </div>
          <div className={`status ${owned ? 'yes' : 'no'}`}>
            {owned ? (
              <>
                <IconCheck width={16} height={16} /> En tu colección
              </>
            ) : (
              'Te falta esta carta'
            )}
          </div>
          {!card.imageSmall && <p className="muted small">Sin imagen en las fuentes públicas: se muestra un placeholder.</p>}
          <button type="button" className={`btn big ${owned ? 'ghost' : 'accent'}`} onClick={() => onToggle(card)}>
            {owned ? 'Quitar de mi colección' : 'Marcar como conseguida'}
          </button>
          <p className="modal-hint muted small">← → para recorrer · Esc para cerrar</p>
        </div>
      </div>
    </div>
  );
}
