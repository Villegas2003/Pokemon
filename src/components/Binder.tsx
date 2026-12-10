import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Card, Section } from '../types';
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
}

type Side = 'left' | 'right' | 'single';
type Flip = { from: number; to: number; key: number };

const HEADER_PX = 30;
const PAD_K = 0.075; // margen de la hoja, en anchos de bolsillo
const GAP_K = 0.055;
const RATIO = 88 / 63;
const FLIP_MS = 720;

export const Binder = forwardRef<BinderHandle, Props>(function Binder(props, ref) {
  const { pages, views, double, pockets, owned, highlightId, view, onViewChange, onToggle, onZoom, onSetPage } = props;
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
    if (item.kind === 'inside') return <InsideCover {...props} />;
    if (item.kind === 'back') return <BackInside total={props.total} totalOwned={props.totalOwned} />;
    if (item.kind === 'front') return null;
    return (
      <Page
        side={side}
        index={item.index}
        cards={pages[item.index]}
        slots={pockets}
        near={opts.near}
        interactive={opts.interactive}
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
  owned: Set<string>;
  highlightId: string | null;
  onToggle: (card: Card) => void;
  onZoom: (card: Card) => void;
  onSetPage: (cards: Card[], value: boolean) => void;
  style?: CSSProperties;
}

function Page({ side, index, cards, slots, near, interactive, owned, highlightId, onToggle, onZoom, onSetPage, style }: PageProps) {
  const { n, sheet, side: face } = pageLabel(index);
  const have = cards.filter((c) => owned.has(c.id)).length;
  const complete = have === cards.length;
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
          {have}/{cards.length}
        </span>
        {interactive && (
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
          if (!near) return <div className={`pocket shell${owned.has(card.id) ? ' owned' : ''}`} key={card.id} />;
          return (
            <Pocket
              key={card.id}
              card={card}
              owned={owned.has(card.id)}
              highlight={interactive && highlightId === card.id}
              onToggle={onToggle}
              onZoom={onZoom}
            />
          );
        })}
      </div>
    </section>
  );
}

function ClosedCover({ double, totalOwned, total, onOpen }: { double: boolean; totalOwned: number; total: number; onOpen: () => void }) {
  const pct = total ? Math.round((totalOwned / total) * 100) : 0;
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
          <span className="cover-sub">Card binder · {total} cartas</span>
          <span className="cover-progress">
            <span className="cover-bar">
              <span style={{ width: `${pct}%` }} />
            </span>
            {totalOwned} / {total} · {pct}%
          </span>
          <span className="cover-open">
            Abrir binder <IconChevronRight width={16} height={16} />
          </span>
        </span>
      </span>
    </button>
  );
}

function InsideCover({ sectionStats, totalOwned, total }: Props) {
  const pct = total ? Math.round((totalOwned / total) * 100) : 0;
  return (
    <section className="page lining left" aria-label="Interior de la tapa">
      <div className="insert-card">
        <div className="insert-head">
          <span className="insert-kicker">Checklist</span>
          <h2>Mi colección</h2>
        </div>
        <div className="insert-ring" style={{ '--p': pct } as CSSProperties}>
          <span>
            <b>{pct}%</b>
            <small>
              {totalOwned}/{total}
            </small>
          </span>
        </div>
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
        <p className="insert-tip">Tocá una carta para marcarla · mantené apretado para verla grande</p>
      </div>
    </section>
  );
}

function BackInside({ total, totalOwned }: { total: number; totalOwned: number }) {
  return (
    <section className="page lining right" aria-label="Contratapa">
      <div className="back-note">
        <span className="back-emblem" aria-hidden />
        <h2>{totalOwned === total ? '¡Binder completo!' : 'Fin del binder'}</h2>
        <p>
          {totalOwned} de {total} cartas
        </p>
      </div>
    </section>
  );
}
