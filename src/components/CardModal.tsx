import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Card, PriceEntry } from '../types';
import { fmtEur, fmtUsd, tcgplayerUrl } from '../lib/prices';
import { SECTION_LABEL, typeInfo } from '../lib/labels';
import { CardPlaceholder } from './Pocket';
import { IconCheck, IconChevronLeft, IconChevronRight, IconClose, IconMinus, IconPlus } from './Icons';

interface Props {
  card: Card;
  owned: boolean;
  location: string;
  onClose: () => void;
  onToggle: (card: Card) => void;
  onNav: (delta: number) => void;
  /** Copias repetidas de esta carta. */
  dupes: number;
  /** Cambia la cantidad de repetidas (sin esto, sólo lectura). */
  onDupes?: (card: Card, n: number) => void;
  /** Binder compartido de otra persona: no se puede marcar. */
  readOnly?: boolean;
  ownerName?: string;
  /** En sólo lectura: cómo está la carta en TU colección. */
  mine?: { owned: boolean; dupes: number };
  /** Precio de mercado y fecha de actualización. */
  price?: PriceEntry;
  priceUpdated?: string;
}

const HOLO = /rare|holo|legend|prime|ultra|secret|illustration|futuristic|amazing|vmax|vstar|gx|ex|break|lv\.x/i;

export function CardModal(props: Props) {
  const { card, owned, location, onClose, onToggle, onNav, dupes, onDupes, readOnly, ownerName, mine, price, priceUpdated } = props;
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
  const holo = card.section === 'promo' || card.section === 'energy' || (HOLO.test(card.rarity) && card.rarity !== 'Common');
  const who = ownerName || 'Esta persona';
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
          {price && (price.usd || price.eur) && <PriceBox price={price} updated={priceUpdated} dupes={readOnly ? 0 : dupes} />}
          {readOnly ? (
            <>
              <div className={`status ${owned ? 'yes' : 'no'}`}>
                {owned ? (
                  <>
                    <IconCheck width={16} height={16} /> {who} la tiene{dupes > 0 ? ` · ${dupes} repetida${dupes > 1 ? 's' : ''}` : ''}
                  </>
                ) : (
                  `A ${ownerName || 'esta persona'} le falta`
                )}
              </div>
              {mine && (
                <div className={`status mine ${mine.owned ? 'yes' : 'no'}`}>
                  Vos: {mine.owned ? 'la tenés' : 'te falta'}
                  {mine.dupes > 0 ? ` · ${mine.dupes} repetida${mine.dupes > 1 ? 's' : ''}` : ''}
                  {!mine.owned && dupes > 0 && <b className="trade-hint"> · ¡te la puede cambiar!</b>}
                  {!owned && mine.dupes > 0 && <b className="trade-hint"> · ¡se la podés cambiar!</b>}
                </div>
              )}
            </>
          ) : (
            <>
              <div className={`status ${owned ? 'yes' : 'no'}`}>
                {owned ? (
                  <>
                    <IconCheck width={16} height={16} /> En tu colección
                  </>
                ) : (
                  'Te falta esta carta'
                )}
              </div>
              <button type="button" className={`btn big ${owned ? 'ghost' : 'accent'}`} onClick={() => onToggle(card)}>
                {owned ? 'Quitar de mi colección' : 'Marcar como conseguida'}
              </button>
              {onDupes && (
                <div className="dupes-row">
                  <span>
                    <b>Repetidas</b>
                    <small className="muted">copias extra para cambiar</small>
                  </span>
                  <div className="stepper">
                    <button type="button" onClick={() => onDupes(card, dupes - 1)} disabled={dupes <= 0} aria-label="Una repetida menos">
                      <IconMinus width={18} height={18} />
                    </button>
                    <output aria-live="polite">{dupes}</output>
                    <button type="button" onClick={() => onDupes(card, dupes + 1)} disabled={dupes >= 99} aria-label="Una repetida más">
                      <IconPlus width={18} height={18} />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
          {!card.imageSmall && <p className="muted small">Sin imagen en las fuentes públicas: se muestra un placeholder.</p>}
          <p className="modal-hint muted small">← → para recorrer · Esc para cerrar</p>
        </div>
      </div>
    </div>
  );
}

function PriceBox({ price, updated, dupes }: { price: PriceEntry; updated?: string; dupes: number }) {
  const url = tcgplayerUrl(price);
  const usd = price.usd;
  const details = [
    usd && price.low ? `bajo ${fmtUsd(price.low)}` : '',
    usd && price.high ? `alto ${fmtUsd(price.high)}` : '',
    usd && price.eur ? `Cardmarket ${fmtEur(price.eur)}` : '',
  ].filter(Boolean);
  return (
    <div className="price-box">
      <div className="price-top">
        <span className="where-label">{usd ? 'Precio de mercado · TCGplayer' : 'Precio de mercado · Cardmarket (tendencia)'}</span>
        {url && (
          <a href={url} target="_blank" rel="noopener noreferrer" className="price-link">
            Ver en TCGplayer ↗
          </a>
        )}
      </div>
      <span className="price-main">
        {usd ? fmtUsd(usd) : fmtEur(price.eur!)}
        {usd && dupes > 0 && (
          <small className="muted">
            {' '}
            · {dupes === 1 ? 'tu repetida' : `tus ${dupes} repetidas`}: {fmtUsd(usd * dupes)}
          </small>
        )}
      </span>
      {(details.length > 0 || updated) && (
        <span className="muted small">
          {details.join(' · ')}
          {updated ? `${details.length ? ' · ' : ''}act. ${updated}` : ''}
        </span>
      )}
    </div>
  );
}
