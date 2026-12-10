import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import type { Card, Section } from '../types';
import { gridOf, pageLabel, SECTION_LABEL, SECTIONS, type PocketOption } from '../lib/labels';
import { useElementSize } from '../lib/hooks';
import { Pocket } from './Pocket';

export type ViewItem = { kind: 'page'; index: number } | { kind: 'cover' } | { kind: 'back' };

export function buildViews(pageCount: number, double: boolean): ViewItem[][] {
  const pages: ViewItem[] = Array.from({ length: pageCount }, (_, index) => ({ kind: 'page', index }));
  if (!double) return pages.map((p) => [p]);
  const list: ViewItem[] = [{ kind: 'cover' }, ...pages];
  if (list.length % 2) list.push({ kind: 'back' });
  const views: ViewItem[][] = [];
  for (let i = 0; i < list.length; i += 2) views.push([list[i], list[i + 1]]);
  return views;
}
export const viewOfPage = (pageIndex: number, double: boolean) => (double ? Math.floor((pageIndex + 1) / 2) : pageIndex);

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

const HEADER_PX = 30;
const SPINE_PX = 26;
const PAD_K = 0.07; // padding de la hoja en unidades de ancho de bolsillo
const GAP_K = 0.05;
const RATIO = 88 / 63;

export const Binder = forwardRef<BinderHandle, Props>(function Binder(props, ref) {
  const { pages, views, double, pockets, owned, highlightId, view, onViewChange, onToggle, onZoom, onSetPage } = props;
  const stageRef = useRef<HTMLDivElement>(null);
  const { width, height } = useElementSize(stageRef);
  const { cols, rows } = gridOf(pockets);

  // Tamaño de bolsillo que hace entrar la(s) hoja(s) en pantalla.
  const pocketW = useMemo(() => {
    if (!width || !height) return 0;
    const per = double ? 2 : 1;
    const sideGutter = double ? 100 : 34; // flechas laterales + bordes de la hoja
    const availW = (width - sideGutter - (double ? SPINE_PX : 0)) / per;
    const availH = height - 20;
    const kW = cols + (cols - 1) * GAP_K + 2 * PAD_K;
    const kH = rows * RATIO + (rows - 1) * GAP_K + 2 * PAD_K;
    return Math.max(40, Math.floor(Math.min(availW / kW, (availH - HEADER_PX) / kH)));
  }, [width, height, double, cols, rows]);

  const goTo = useCallback((v: number, smooth = true) => {
    const el = stageRef.current;
    if (!el) return;
    el.scrollTo({ left: v * el.clientWidth, behavior: smooth ? 'smooth' : 'auto' });
  }, []);
  useImperativeHandle(ref, () => ({ goTo }), [goTo]);

  // Mantener la vista actual al cambiar tamaño / modo.
  const viewRef = useRef(view);
  viewRef.current = view;
  useEffect(() => {
    goTo(viewRef.current, false);
  }, [width, views.length, pockets, double, goTo]);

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
    ['--pw' as string]: `${pocketW}px`,
    ['--cols' as string]: cols,
    ['--rows' as string]: rows,
  };

  return (
    <div className="stage-wrap">
      <button
        type="button"
        className="nav-arrow prev"
        aria-label="Página anterior"
        disabled={view <= 0}
        onClick={() => goTo(view - 1)}
      >
        ‹
      </button>
      <div className={`stage ${double ? 'double' : 'single'}`} ref={stageRef} onScroll={onScroll} style={styleVars}>
        {views.map((items, vi) => {
          const near = Math.abs(vi - view) <= 1;
          return (
            <div className="view" key={vi} aria-hidden={vi !== view}>
              <div className="spread">
                {items.map((item, ii) => {
                  const side = double ? (ii === 0 ? 'left' : 'right') : 'single';
                  const spine = double && ii === 1 ? <Spine key="spine" /> : null;
                  let content: React.ReactNode;
                  if (item.kind === 'cover') {
                    content = <InsideCover key="cover" {...props} />;
                  } else if (item.kind === 'back') {
                    content = <BackCover key="back" total={props.total} totalOwned={props.totalOwned} />;
                  } else {
                    content = (
                      <Page
                        key={item.index}
                        side={side}
                        index={item.index}
                        cards={pages[item.index]}
                        slots={pockets}
                        near={near}
                        owned={owned}
                        highlightId={highlightId}
                        onToggle={onToggle}
                        onZoom={onZoom}
                        onSetPage={onSetPage}
                      />
                    );
                  }
                  return spine ? [spine, content] : content;
                })}
              </div>
            </div>
          );
        })}
      </div>
      <button
        type="button"
        className="nav-arrow next"
        aria-label="Página siguiente"
        disabled={view >= views.length - 1}
        onClick={() => goTo(view + 1)}
      >
        ›
      </button>
    </div>
  );
});

function Spine() {
  return (
    <div className="spine" aria-hidden>
      <span className="ring" />
      <span className="ring" />
      <span className="ring" />
    </div>
  );
}

interface PageProps {
  side: 'left' | 'right' | 'single';
  index: number;
  cards: Card[];
  slots: number;
  near: boolean;
  owned: Set<string>;
  highlightId: string | null;
  onToggle: (card: Card) => void;
  onZoom: (card: Card) => void;
  onSetPage: (cards: Card[], value: boolean) => void;
}

function Page({ side, index, cards, slots, near, owned, highlightId, onToggle, onZoom, onSetPage }: PageProps) {
  const { text } = pageLabel(index);
  const have = cards.filter((c) => owned.has(c.id)).length;
  const complete = have === cards.length;
  return (
    <section className={`page ${side}${complete ? ' complete' : ''}`} aria-label={text}>
      <header className="page-head">
        <span className="page-title">{text}</span>
        <span className="page-count">
          {have}/{cards.length}
        </span>
        <button
          type="button"
          className="page-btn"
          onClick={() => onSetPage(cards, !complete)}
          title={complete ? 'Desmarcar todas las cartas de esta página' : 'Marcar todas las cartas de esta página'}
        >
          {complete ? 'Desmarcar' : '✓ Página'}
        </button>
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
              highlight={highlightId === card.id}
              onToggle={onToggle}
              onZoom={onZoom}
            />
          );
        })}
      </div>
    </section>
  );
}

function InsideCover({ sectionStats, totalOwned, total }: Props) {
  const pct = total ? Math.round((totalOwned / total) * 100) : 0;
  return (
    <section className="page cover left" aria-label="Interior de la tapa">
      <div className="cover-inner">
        <div className="cover-ball" aria-hidden />
        <h2>
          30th Celebration
          <small>Binder · {total} cartas</small>
        </h2>
        <div className="ring-progress" style={{ ['--p' as string]: pct }}>
          <span>{pct}%</span>
        </div>
        <ul className="cover-stats">
          {SECTIONS.map((s) => (
            <li key={s}>
              <span>{SECTION_LABEL[s]}</span>
              <b>
                {sectionStats[s].owned}/{sectionStats[s].total}
              </b>
            </li>
          ))}
        </ul>
        <p className="cover-tip">Click en una carta para marcarla · mantené apretado (o 🔍) para verla grande</p>
      </div>
    </section>
  );
}

function BackCover({ total, totalOwned }: { total: number; totalOwned: number }) {
  return (
    <section className="page cover right" aria-label="Contratapa">
      <div className="cover-inner">
        <div className="cover-ball" aria-hidden />
        <h2>
          {totalOwned === total ? '¡Binder completo!' : 'Fin del binder'}
          <small>
            {totalOwned} de {total} cartas
          </small>
        </h2>
      </div>
    </section>
  );
}
