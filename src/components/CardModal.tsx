import { useEffect, useRef, useState } from 'react';
import type { Card } from '../types';
import { SECTION_LABEL, typeInfo } from '../lib/labels';
import { CardPlaceholder } from './Pocket';

interface Props {
  card: Card;
  owned: boolean;
  location: string;
  onClose: () => void;
  onToggle: (card: Card) => void;
  onNav: (delta: number) => void;
}

export function CardModal({ card, owned, location, onClose, onToggle, onNav }: Props) {
  const [largeOk, setLargeOk] = useState(false);
  const [largeFailed, setLargeFailed] = useState(false);
  const [smallFailed, setSmallFailed] = useState(false);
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
  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div className="modal" role="dialog" aria-modal="true" aria-label={card.name} onClick={(e) => e.stopPropagation()}>
        <button ref={closeRef} type="button" className="modal-close" onClick={onClose} aria-label="Cerrar">
          ×
        </button>
        <div className="modal-media">
          <button type="button" className="modal-nav prev" onClick={() => onNav(-1)} aria-label="Carta anterior">
            ‹
          </button>
          <div className={`modal-card${owned ? '' : ' is-missing'}`}>
            {card.imageSmall && !(smallFailed && (largeFailed || !card.imageLarge)) ? (
              <>
                <img src={card.imageSmall} alt="" className="modal-low" draggable={false} onError={() => setSmallFailed(true)} />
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
          </div>
          <button type="button" className="modal-nav next" onClick={() => onNav(1)} aria-label="Carta siguiente">
            ›
          </button>
        </div>
        <div className="modal-info">
          <h2>{card.name}</h2>
          <dl>
            <dt>Número</dt>
            <dd>
              {card.printedNumber}
              {card.altNumber && <span className="muted"> · {card.altNumber}</span>}
            </dd>
            <dt>Rareza</dt>
            <dd>{card.rarity}</dd>
            <dt>Sección</dt>
            <dd>{SECTION_LABEL[card.section]}</dd>
            <dt>Tipo</dt>
            <dd>
              <span className="type-dot" style={{ background: t.color }} /> {t.label}
            </dd>
            <dt>En el binder</dt>
            <dd>{location}</dd>
          </dl>
          {!card.imageSmall && <p className="muted small">Sin imagen en las fuentes públicas: se muestra un placeholder.</p>}
          <button type="button" className={`btn big ${owned ? 'ghost' : 'accent'}`} onClick={() => onToggle(card)}>
            {owned ? '✓ La tengo — desmarcar' : 'Marcar como conseguida'}
          </button>
        </div>
      </div>
    </div>
  );
}
