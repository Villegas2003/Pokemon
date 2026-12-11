import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Card, PriceData, Section } from '../types';
import { fmtUsd, fmtUsd0, priceTag } from '../lib/prices';
import { gridOf, pageLabel, SECTION_LABEL, SECTIONS, type PocketOption } from '../lib/labels';
import { useElementSize, useMediaQuery } from '../lib/hooks';
import { Pocket } from './Pocket';
import { IconCheck, IconChevronRight } from './Icons';

export type ViewItem = { kind: 'page'; index: number } | { kind: 'front' } | { kind: 'inside' } | { kind: 'back' };

/** Vista 0 = binder cerrado. Doble: [tapa interior | pág. 1], [2 | 3]… · Simple: una página por vista. */
export function buildViews(pageCount: number, double: boolean): ViewItem[][] {
  const pages: ViewItem[] = Array.from({ length: pageCount }, (_, index) => ({ kind: 'page', index }));
  const views: ViewItem[][] = [[{ kind: 'front' }]];
  if (!double) return [...views, ...pages.map((p) => [p])];
  const list: ViewItem[] = [{ kind: 'inside' }, ...pages];
  if (list.length % 2) list.push({ kind: 'back' });
  for (let i = 0; i < list.length; i += 2) views.push([list[i], list[i + 1]]);
  return views;
}
export const viewOfPage = (pageIndex: number, double: boolean) => (double ? Math.floor((pageIndex + 1) / 2) : pageIndex) + 1;

export interface BinderHandle {
  goTo: (view: number, smooth?: boolean) => void;
}

interface Props {
  pages: Card[][];
  views: ViewItem[][];
  double: boolean;
  pockets: PocketOption;
  owned: Set<string>;
  highlightId: string | null;
  view: number;
  onViewChange: (v: number) => void;
  onToggle: (card: Card) => void;
  onZoom: (card: Card) => void;
  onSetPage: (cards: Card[], value: boolean) => void;
  sectionStats: Record<Section, { owned: number; total: number }>;
  totalOwned: number;
  total: number;
  /** "main": el binder de la colección · "dupes": el mini binder de repetidas. */
  variant?: 'main' | 'dupes';
  /** Sólo lectura (binder compartido de otra persona): sin marcar ni "Marcar página". */
  readOnly?: boolean;
  /** Repetidas por carta. */
  counts?: Record<string, number>;
  /** Nombre de quien compartió el binder (modo sólo lectura). */
  ownerName?: string;
  /** Precios de mercado (null mientras cargan o si no hay). */
  prices?: PriceData | null;
  showPrices?: boolean;
  /** Valor de mercado (USD, TCGplayer): de lo que tenés (o de las repetidas) y del set completo. */
  value?: { owned: number; total: number } | null;
}

type Side = 'left' | 'right' | 'single';
type Flip = { from: number; to: number; key: number };

const HEADER_PX = 30;
const PAD_K = 0.075; // margen de la hoja, en anchos de bolsillo
const GAP_K = 0.055;
const RATIO = 88 / 63;
const FLIP_MS = 720;
const EMPTY_COUNTS: Record<string, number> = {};

export const Binder = forwardRef<BinderHandle, Props>(function Binder(props, ref) {
  const { pages, views, double, pockets, owned, highlightId, view, onViewChange, onToggle, onZoom, onSetPage } = props;
  const variant = props.variant ?? 'main';
  const counts = props.counts ?? EMPTY_COUNTS;
  const canMark = variant === 'main' && !props.readOnly;
  const priceCards = props.showPrices && props.prices ? props.prices.cards : null;
  const stageRef = useRef<HTMLDivElement>(null);
  const { width, height } = useElementSize(stageRef);
  const { cols, rows } = gridOf(pockets);
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const [flip, setFlip] = useState<Flip | null>(null);

  // Medidas del binder: cierre, margen de tapa y lomo se achican en pantallas chicas.
  const frame = useMemo(() => {
    const small = width < 560;
    return { zip: small ? 6 : 9, cpad: small ? 8 : 15, spine: 26, arrow: double ? 60 : 0, stack: small ? 8 : 14 };
  }, [width, double]);

  const pocketW = useMemo(() => {
    if (!width || !height) return 0;
    const f = frame.zip + frame.cpad;
    const availW = double
      ? (width - 2 * frame.arrow - 2 * f - frame.spine - 2 * frame.stack) / 2
      : width - 16 - 2 * f - frame.stack;
    const availH = height - 2 * f - 28;
    const kW = cols + (cols - 1) * GAP_K + 2 * PAD_K;
    const kH = rows * RATIO + (rows - 1) * GAP_K + 2 * PAD_K;
    return Math.max(36, Math.floor(Math.min(availW / kW, (availH - HEADER_PX) / kH)));
  }, [width, height, double, cols, rows, frame]);

  const viewRef = useRef(view);
  viewRef.current = view;

  const goTo = useCallback(
    (v: number, smooth = true) => {
      const el = stageRef.current;
      if (!el) return;
      const cur = viewRef.current;
      const canFlip = smooth && !reducedMotion && Math.abs(v - cur) === 1 && cur > 0 && v > 0;
      if (canFlip) {
        setFlip({ from: cur, to: v, key: Date.now() });
        el.scrollTo({ left: v * el.clientWidth, behavior: 'auto' });
        return;
      }
      el.scrollTo({ left: v * el.clientWidth, behavior: smooth ? 'smooth' : 'auto' });
    },
    [reducedMotion],
  );
  useImperativeHandle(ref, () => ({ goTo }), [goTo]);

  // Mantener la vista al cambiar tamaño, bolsillos o modo.
  useEffect(() => {
    stageRef.current?.scrollTo({ left: viewRef.current * (stageRef.current?.clientWidth ?? 0), behavior: 'auto' });
  }, [width, views.length, pockets, double]);

  // Fin del giro de página (con respaldo por si no llega animationend).
  useEffect(() => {
    if (!flip) return;
    const t = window.setTimeout(() => setFlip(null), FLIP_MS + 250);
    return () => window.clearTimeout(t);
  }, [flip]);

  const raf = useRef(0);
  const onScroll = () => {
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => {
      const el = stageRef.current;
      if (!el || !el.clientWidth) return;
      const v = Math.round(el.scrollLeft / el.clientWidth);
      if (v !== viewRef.current) onViewChange(Math.max(0, Math.min(views.length - 1, v)));
    });
  };

  const styleVars = {
    '--pw': `${pocketW}px`,
    '--cols': cols,
    '--rows': rows,
    '--zip': `${frame.zip}px`,
    '--cpad': `${frame.cpad}px`,
    '--spine': `${frame.spine}px`,
  } as CSSProperties;

  // Grosor de hojas visibles en cada canto, según por dónde vas.
  const stackFor = (vi: number) => {
    const frac = views.length > 2 ? (vi - 1) / (views.length - 2) : 0;
    const left = Math.round(frac * 6);
    return { left, right: 6 - left };
  };

  const renderItem = (item: ViewItem, side: Side, opts: { near: boolean; interactive: boolean; vi?: number }) => {
    const stack = opts.vi != null ? stackFor(opts.vi) : null;
    const shadow = stack ? pageShadow(side === 'left' ? stack.left : stack.right, side === 'left' ? -1 : 1) : undefined;
    if (item.kind === 'inside') return variant === 'dupes' ? <DupesInside {...props} /> : <InsideCover {...props} />;
    if (item.kind === 'back')
      return <BackInside total={props.total} totalOwned={props.totalOwned} variant={variant} cards={pages.flat()} counts={counts} />;
    if (item.kind === 'front') return null;
    return (
      <Page
        side={side}
        index={item.index}
        cards={pages[item.index]}
        slots={pockets}
        near={opts.near}
        interactive={opts.interactive}
        canMark={canMark}
        variant={variant}
        prices={pocketW >= 58 ? priceCards : null}
        counts={counts}
        owned={owned}
        highlightId={highlightId}
        onToggle={onToggle}
        onZoom={onZoom}
        onSetPage={onSetPage}
        style={shadow ? { boxShadow: shadow } : undefined}
      />
    );
  };

  const renderGhost = (f: Flip) => {
    const from = views[f.from];
    const to = views[f.to];
    if (!from || !to) return null;
    const next = f.to > f.from;
    const done = () => setFlip((cur) => (cur?.key === f.key ? null : cur));
    const o = { near: true, interactive: false };
    if (double) {
      const leaf = next ? (
        <Leaf key={f.key} cls="turn-next" front={renderItem(from[1], 'right', o)} back={renderItem(to[0], 'left', o)} onDone={done} />
      ) : (
        <Leaf key={f.key} cls="turn-prev" front={renderItem(from[0], 'left', o)} back={renderItem(to[1], 'right', o)} onDone={done} />
      );
      return (
        <div className="ghost-wrap" aria-hidden>
          <div className="binder open double ghost">
            <div className="slot left">{next ? renderItem(from[0], 'left', o) : leaf}</div>
            <div className="spine" />
            <div className="slot right">{next ? leaf : renderItem(from[1], 'right', o)}</div>
          </div>
        </div>
      );
    }
    return (
      <div className="ghost-wrap" aria-hidden>
        <div className="binder open single ghost">
          <div className="slot single">
            {next ? (
              <Leaf key={f.key} cls="peel-next" front={renderItem(from[0], 'single', o)} onDone={done} />
            ) : (
              <>
                <div className="ghost-static">{renderItem(from[0], 'single', o)}</div>
                <Leaf key={f.key} cls="peel-prev" front={renderItem(to[0], 'single', o)} onDone={done} />
              </>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="stage-wrap" style={styleVars}>
      <button type="button" className="nav-arrow prev" aria-label="Página anterior" disabled={view <= 0} onClick={() => goTo(view - 1)}>
        <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden>
          <path d="m15 18-6-6 6-6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <div className={`stage ${double ? 'double' : 'single'}`} ref={stageRef} onScroll={onScroll}>
        {views.map((items, vi) => {
          const near = Math.abs(vi - view) <= 1;
          const first = items[0];
          return (
            <div className="view" key={vi} aria-hidden={vi !== view}>
              {first.kind === 'front' ? (
                <ClosedCover
                  double={double}
                  totalOwned={props.totalOwned}
                  total={props.total}
                  variant={variant}
                  ownerName={props.ownerName}
                  copies={pages.flat().reduce((a, c) => a + (counts[c.id] ?? 0), 0)}
                  value={props.value}
                  onOpen={() => goTo(1)}
                />
              ) : (
                <BinderShell className={double ? 'double' : 'single'}>
                  {double ? (
                    <>
                      <div className="slot left">{renderItem(items[0], 'left', { near, interactive: true, vi })}</div>
                      <div className="spine" />
                      <div className="slot right">{renderItem(items[1], 'right', { near, interactive: true, vi })}</div>
                    </>
                  ) : (
                    <div className="slot single">{renderItem(first, 'single', { near, interactive: true, vi })}</div>
                  )}
                </BinderShell>
              )}
            </div>
          );
        })}
      </div>
      {flip && renderGhost(flip)}
      <button
        type="button"
        className="nav-arrow next"
        aria-label="Página siguiente"
        disabled={view >= views.length - 1}
        onClick={() => goTo(view + 1)}
      >
        <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden>
          <path d="m9 18 6-6-6-6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
    </div>
  );
});

/** Sombra de la hoja + canto de las hojas apiladas debajo. */
function pageShadow(n: number, dir: -1 | 1) {
  const layers: string[] = [];
  for (let i = 1; i <= n; i++) layers.push(`${dir * i * 1.8}px ${i * 0.45}px 0 -0.5px var(${i % 2 ? '--sheet-a' : '--sheet-b'})`);
  layers.push(`${dir * (n * 1.8 + 1)}px ${n * 0.45 + 3}px 8px -2px rgba(0,0,0,.35)`);
  return layers.join(', ');
}

function BinderShell({ className, children }: { className: string; children: ReactNode }) {
  return (
    <div className={`binder open ${className}`}>
      <span className="zip" aria-hidden />
      <span className="stitch" aria-hidden />
      <span className="zip-pull" aria-hidden />
      {children}
    </div>
  );
}

function Leaf({ cls, front, back, onDone }: { cls: string; front: ReactNode; back?: ReactNode; onDone: () => void }) {
  return (
    <div className={`leaf3d ${cls}`} onAnimationEnd={(e) => e.target === e.currentTarget && onDone()}>
      <div className="face front">
        {front}
        <span className="shade" />
      </div>
      {back && (
        <div className="face back">
          {back}
          <span className="shade" />
        </div>
      )}
    </div>
  );
}

interface PageProps {
  side: Side;
  index: number;
  cards: Card[];
  slots: number;
  near: boolean;
  interactive: boolean;
  canMark: boolean;
  variant: 'main' | 'dupes';
  prices: PriceData['cards'] | null;
  counts: Record<string, number>;
  owned: Set<string>;
  highlightId: string | null;
  onToggle: (card: Card) => void;
  onZoom: (card: Card) => void;
  onSetPage: (cards: Card[], value: boolean) => void;
  style?: CSSProperties;
}

function Page(props: PageProps) {
  const { side, index, cards, slots, near, interactive, canMark, variant, prices, counts, owned, highlightId, onToggle, onZoom, onSetPage, style } = props;
  const { n, sheet, side: face } = pageLabel(index);
  const dupes = variant === 'dupes';
  const have = dupes ? cards.length : cards.filter((c) => owned.has(c.id)).length;
  const complete = !dupes && have === cards.length;
  const copies = dupes ? cards.reduce((a, c) => a + (counts[c.id] ?? 0), 0) : 0;
  return (
    <section className={`page ${side}${complete ? ' complete' : ''}`} aria-label={`Página ${n}`} style={style}>
      <header className="page-head">
        <span className="page-title">
          <b>Pág. {n}</b>
          <span className="page-sheet">
            hoja {sheet} · {face}
          </span>
        </span>
        <span className={`page-count${complete ? ' done' : ''}`}>
          {complete && <IconCheck width={12} height={12} />}
          {dupes ? `${copies} ${copies === 1 ? 'copia' : 'copias'}` : `${have}/${cards.length}`}
        </span>
        {interactive && canMark && (
          <button
            type="button"
            className="page-btn"
            onClick={() => onSetPage(cards, !complete)}
            title={complete ? 'Desmarcar todas las cartas de esta página' : 'Marcar todas las cartas de esta página'}
          >
            {complete ? 'Desmarcar' : 'Marcar página'}
          </button>
        )}
      </header>
      <div className="grid">
        {Array.from({ length: slots }, (_, i) => {
          const card = cards[i];
          if (!card) return <div className="pocket empty" key={`e${i}`} aria-hidden />;
          const isOwned = dupes || owned.has(card.id);
          if (!near) return <div className={`pocket shell${isOwned ? ' owned' : ''}`} key={card.id} />;
          const q = counts[card.id] ?? 0;
          return (
            <Pocket
              key={card.id}
              card={card}
              owned={isOwned}
              highlight={interactive && highlightId === card.id}
              onToggle={onToggle}
              onZoom={onZoom}
              clickMode={canMark ? 'toggle' : 'open'}
              countLabel={q > 0 ? (dupes ? `×${q}` : `+${q}`) : undefined}
              priceLabel={prices ? priceTag(prices[card.id]) || undefined : undefined}
            />
          );
        })}
      </div>
    </section>
  );
}

interface CoverProps {
  double: boolean;
  totalOwned: number;
  total: number;
  variant: 'main' | 'dupes';
  ownerName?: string;
  copies: number;
  value?: { owned: number; total: number } | null;
  onOpen: () => void;
}

function ClosedCover({ double, totalOwned, total, variant, ownerName, copies, value, onOpen }: CoverProps) {
  const pct = total ? Math.round((totalOwned / total) * 100) : 0;
  if (variant === 'dupes') {
    return (
      <button type="button" className={`binder closed mini ${double ? 'double' : 'single'}`} onClick={onOpen} aria-label="Abrir el binder de repetidas">
        <span className="zip" aria-hidden />
        <span className="stitch" aria-hidden />
        <span className="zip-pull" aria-hidden />
        <span className="cover-spine" aria-hidden />
        <span className="mini-label" aria-hidden>
          <span className="mini-label-kicker">{ownerName ? `Repetidas de ${ownerName}` : 'Pokémon TCG · 30th'}</span>
          <span className="mini-label-title">Para cambio</span>
          <span className="mini-label-lines" />
        </span>
        <span className="cover-face">
          <span />
          <span className="cover-meta">
            <span className="cover-sub">
              {total} {total === 1 ? 'carta' : 'cartas'} · {copies} {copies === 1 ? 'copia' : 'copias'}
            </span>
            {value && value.owned > 0 && (
              <span className="cover-value">
                Valor de mercado <b>{fmtUsd0(value.owned)}</b>
              </span>
            )}
            <span className="cover-open">
              Abrir <IconChevronRight width={16} height={16} />
            </span>
          </span>
        </span>
      </button>
    );
  }
  return (
    <button type="button" className={`binder closed ${double ? 'double' : 'single'}`} onClick={onOpen} aria-label="Abrir el binder">
      <span className="zip" aria-hidden />
      <span className="stitch" aria-hidden />
      <span className="zip-pull" aria-hidden />
      <span className="emblem-band" aria-hidden />
      <span className="emblem-button" aria-hidden>
        <span>30</span>
      </span>
      <span className="cover-spine" aria-hidden />
      <span className="cover-face">
        <span className="cover-title">
          <span className="cover-kicker">Pokémon TCG</span>
          <span className="cover-name">30th Celebration</span>
        </span>
        <span className="cover-meta">
          <span className="cover-sub">{ownerName ? `Binder de ${ownerName}` : 'Card binder'} · {total} cartas</span>
          <span className="cover-progress">
            <span className="cover-bar">
              <span style={{ width: `${pct}%` }} />
            </span>
            {totalOwned} / {total} · {pct}%
          </span>
          {value && (
            <span className="cover-value">
              Valor de mercado <b>{fmtUsd0(value.owned)}</b>
              <span> de {fmtUsd0(value.total)}</span>
            </span>
          )}
          <span className="cover-open">
            Abrir binder <IconChevronRight width={16} height={16} />
          </span>
        </span>
      </span>
    </button>
  );
}

function InsideCover({ sectionStats, totalOwned, total, ownerName, readOnly, value }: Props) {
  const pct = total ? Math.round((totalOwned / total) * 100) : 0;
  return (
    <section className="page lining left" aria-label="Interior de la tapa">
      <div className="insert-card">
        <div className="insert-head">
          <span className="insert-kicker">Checklist</span>
          <h2>{readOnly ? (ownerName ? `Colección de ${ownerName}` : 'Colección compartida') : 'Mi colección'}</h2>
        </div>
        <div className="insert-ring" style={{ '--p': pct } as CSSProperties}>
          <span>
            <b>{pct}%</b>
            <small>
              {totalOwned}/{total}
            </small>
          </span>
        </div>
        {value && (
          <div className="insert-value">
            <span>Valor de mercado · TCGplayer</span>
            <b>{fmtUsd(value.owned)}</b>
            <small>de {fmtUsd(value.total)} del set completo</small>
          </div>
        )}
        <ul className="insert-stats">
          {SECTIONS.map((s) => {
            const st = sectionStats[s];
            return (
              <li key={s} className={st.owned === st.total ? 'done' : ''}>
                <span>{SECTION_LABEL[s]}</span>
                <span className="insert-bar">
                  <span style={{ width: `${(st.owned / st.total) * 100}%` }} />
                </span>
                <b>
                  {st.owned}/{st.total}
                </b>
              </li>
            );
          })}
        </ul>
        <p className="insert-tip">
          {readOnly ? 'Vista de sólo lectura · tocá una carta para verla grande' : 'Tocá una carta para marcarla · mantené apretado para verla grande'}
        </p>
      </div>
    </section>
  );
}

function BackInside(p: { total: number; totalOwned: number; variant: 'main' | 'dupes'; cards: Card[]; counts: Record<string, number> }) {
  const copies = p.cards.reduce((a, c) => a + (p.counts[c.id] ?? 0), 0);
  return (
    <section className="page lining right" aria-label="Contratapa">
      <div className="back-note">
        <span className="back-emblem" aria-hidden />
        {p.variant === 'dupes' ? (
          <>
            <h2>Fin de las repetidas</h2>
            <p>
              {p.cards.length} cartas · {copies} copias
            </p>
          </>
        ) : (
          <>
            <h2>{p.totalOwned === p.total ? '¡Binder completo!' : 'Fin del binder'}</h2>
            <p>
              {p.totalOwned} de {p.total} cartas
            </p>
          </>
        )}
      </div>
    </section>
  );
}

/** Interior de tapa del mini binder: resumen de repetidas por sección. */
function DupesInside({ pages, counts, readOnly, ownerName, value }: Props) {
  const cards = pages.flat();
  const c = counts ?? EMPTY_COUNTS;
  const copies = cards.reduce((a, x) => a + (c[x.id] ?? 0), 0);
  return (
    <section className="page lining left" aria-label="Interior de la tapa">
      <div className="insert-card">
        <div className="insert-head">
          <span className="insert-kicker">Para cambio</span>
          <h2>{readOnly && ownerName ? `Repetidas de ${ownerName}` : 'Repetidas'}</h2>
        </div>
        <div className="insert-big">
          <b>{copies}</b>
          <span>
            {copies === 1 ? 'copia' : 'copias'} de {cards.length} {cards.length === 1 ? 'carta' : 'cartas'}
          </span>
        </div>
        {value && value.owned > 0 && (
          <div className="insert-value">
            <span>Valor de mercado · TCGplayer</span>
            <b>{fmtUsd(value.owned)}</b>
          </div>
        )}
        <ul className="insert-stats">
          {SECTIONS.map((s) => {
            const list = cards.filter((x) => x.section === s);
            if (!list.length) return null;
            return (
              <li key={s}>
                <span>{SECTION_LABEL[s]}</span>
                <span />
                <b>{list.reduce((a, x) => a + (c[x.id] ?? 0), 0)}</b>
              </li>
            );
          })}
        </ul>
        <p className="insert-tip">
          {readOnly ? 'Tocá una carta para verla grande' : 'Sumá o quitá copias desde la carta grande (botones − / +)'}
        </p>
      </div>
    </section>
  );
}
