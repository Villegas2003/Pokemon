import { useMemo, useRef, useState } from 'react';
import type { Card } from '../types';
import { searchCards } from '../lib/search';
import { SECTION_LABEL } from '../lib/labels';
import { IconSearch } from './Icons';

interface Props {
  cards: Card[];
  owned: Set<string>;
  onPick: (card: Card) => void;
}

export function SearchBox({ cards, owned, onPick }: Props) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const results = useMemo(() => searchCards(cards, q), [cards, q]);

  const pick = (c: Card | undefined) => {
    if (!c) return;
    onPick(c);
    setOpen(false);
    inputRef.current?.blur();
  };

  return (
    <div className="search" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      <IconSearch className="search-icon" width={18} height={18} />
      <input
        ref={inputRef}
        type="search"
        inputMode="search"
        placeholder="Buscar carta: pikachu, 25, 01/30, R…"
        aria-label="Buscar carta"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive((a) => Math.min(results.length - 1, a + 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((a) => Math.max(0, a - 1));
          } else if (e.key === 'Enter') {
            e.preventDefault();
            pick(results[active]);
          } else if (e.key === 'Escape') {
            setOpen(false);
            inputRef.current?.blur();
          }
        }}
      />
      {open && q.trim() && (
        <ul className="search-results" role="listbox">
          {results.length === 0 && <li className="empty">Sin resultados</li>}
          {results.map((c, i) => (
            <li key={c.id} role="option" aria-selected={i === active}>
              <button
                type="button"
                className={i === active ? 'active' : ''}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(c)}
              >
                <span className="r-num">{c.printedNumber}</span>
                <span className="r-name">
                  {c.name}
                  {c.altNumber && <small> · {c.altNumber}</small>}
                </span>
                <span className="r-sec">{SECTION_LABEL[c.section]}</span>
                <span className={`r-own${owned.has(c.id) ? ' yes' : ''}`}>{owned.has(c.id) ? '✓' : '·'}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
