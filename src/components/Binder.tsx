import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import type { Card, PriceData, Section } from '../types';
import { fmtUsd, fmtUsd0, priceTag } from '../lib/prices';
import { gridOf, pageLabel, SECTION_LABEL, SECTIONS, type PocketOption } from '../lib/labels';
import { useElementSize, useMediaQuery } from '../lib/hooks';
import { Pocket, preloadImage } from './Pocket';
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
/** Un giro: siempre entre dos vistas lo < hi. q = 0 muestra lo, q = 1 muestra hi. */
type Turn = { lo: number; hi: number; kind: 'page' | 'cover'; leaves: number; manual: boolean };
type Anim = { from: number; to: number; start: number; dur: number; ease: (t: number) => number };
type Drag = {
  id: number;
  x: number;
  y: number;
  active: boolean;
  dir: 1 | -1;
  lastX: number;
  lastT: number;
  vx: number;
};

const HEADER_PX = 30;
const PAD_K = 0.075; // margen de la hoja, en anchos de bolsillo
const GAP_K = 0.055;
const RATIO = 88 / 63;
const MAX_LEAVES = 5;
const EMPTY_COUNTS: Record<string, number> = {};

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const easeInOut = (t: number) => 0.5 - Math.cos(Math.PI * t) / 2;
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
/** Progreso de la hoja i en un hojeo de k hojas (cada una arranca un poco después). */
function leafProgress(q: number, i: number, k: number) {
  if (k <= 1) return q;
  const w = 0.5;
  const d = (1 - w) / (k - 1);
  return clamp01((q - i * d) / w);
}

export const Binder = forwardRef<BinderHandle, Props>(function Binder(props, ref) {
  const { pages, views, double, pockets, owned, highlightId, view, onToggle, onZoom, onSetPage } = props;
  const variant = props.variant ?? 'main';
  const counts = props.counts ?? EMPTY_COUNTS;
  const canMark = variant === 'main' && !props.readOnly;
  const priceCards = props.showPrices && props.prices ? props.prices.cards : null;
  const stageRef = useRef<HTMLDivElement>(null);
  const { width, height } = useElementSize(stageRef);
  const { cols, rows } = gridOf(pockets);
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');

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
  const pageW = pocketW * (cols + (cols - 1) * GAP_K + 2 * PAD_K);

  // ---------- estado del giro ----------
  // `view` (prop) es el destino; `shown` es la vista que está apoyada sobre la mesa.
  const [shown, setShown] = useState(view);
  const [turn, setTurn] = useState<Turn | null>(null);
  const shownRef = useRef(view);
  const targetRef = useRef(view);
  const animateRef = useRef(true);
  const turnRef = useRef<Turn | null>(null);
  const qRef = useRef(0);
  const animRef = useRef<Anim | null>(null);
  const pendingAnim = useRef<{ to: number; dur: number; ease: (t: number) => number } | null>(null);
  const rafId = useRef(0);
  const leafEls = useRef<(HTMLDivElement | null)[]>([]);
  const castL = useRef<HTMLSpanElement>(null);
  const castR = useRef<HTMLSpanElement>(null);
  const bookRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const suppressClick = useRef(0);
  const live = useRef({ props, views, double, reducedMotion, pageW });
  live.current = { props, views, double, reducedMotion, pageW };

  /** Pinta el progreso q sin re-renderizar (transform y sombras por estilo directo). */
  const apply = useCallback((q: number) => {
    const t = turnRef.current;
    if (!t) return;
    const single = !live.current.double;
    const k = t.leaves;
    let qFirst = q;
    let qLast = q;
    for (let i = 0; i < k; i++) {
      const qi = leafProgress(q, i, k);
      if (i === 0) qFirst = qi;
      if (i === k - 1) qLast = qi;
      const el = leafEls.current[i];
      if (!el) continue;
      const angle = single ? -92 * qi : -180 * qi;
      const lift = Math.sin(Math.PI * qi) * (single ? 4 : 10);
      el.style.transform = `translateZ(${lift.toFixed(2)}px) rotateY(${angle.toFixed(3)}deg)`;
      el.style.setProperty('--q', qi.toFixed(4));
      el.style.zIndex = String(single || qi < 0.5 ? 10 + k - i : 10 + i);
      el.style.visibility = single && qi >= 0.999 ? 'hidden' : '';
    }
    if (castR.current) {
      // sombra que proyecta la hoja levantada sobre la página de abajo
      const o = single ? Math.sin(Math.PI * qLast) * 0.5 : qLast < 0.5 ? Math.sin(Math.PI * qLast) * 0.6 : 0;
      castR.current.style.opacity = o.toFixed(3);
    }
    if (castL.current) castL.current.style.opacity = (qFirst > 0.5 ? Math.sin(Math.PI * qFirst) * 0.6 : 0).toFixed(3);
    if (bookRef.current && t.kind === 'cover' && !single) {
      // el binder cerrado está centrado sobre su mitad derecha; al abrirse se corre al centro
      bookRef.current.style.transform = `translateX(${(-25 * (1 - easeInOut(q))).toFixed(3)}%)`;
    }
  }, []);

  const cancelTurn = useCallback(() => {
    cancelAnimationFrame(rafId.current);
    animRef.current = null;
    pendingAnim.current = null;
    turnRef.current = null;
    drag.current = null;
    setTurn(null);
  }, []);

  const runAnim = useCallback(
    (to: number, dur: number, ease: (t: number) => number) => {
      cancelAnimationFrame(rafId.current);
      animRef.current = { from: qRef.current, to, start: performance.now(), dur: Math.max(60, dur), ease };
      const tick = (now: number) => {
        const a = animRef.current;
        if (!a) return;
        const t = Math.min(1, (now - a.start) / a.dur);
        qRef.current = a.from + (a.to - a.from) * a.ease(t);
        apply(qRef.current);
        if (t < 1) rafId.current = requestAnimationFrame(tick);
        else {
          animRef.current = null;
          finishRef.current();
        }
      };
      rafId.current = requestAnimationFrame(tick);
    },
    [apply],
  );

  const beginTurn = useCallback((t: Turn, q0: number) => {
    turnRef.current = t;
    qRef.current = q0;
    leafEls.current = [];
    setTurn(t);
  }, []);

  /** Da el siguiente paso hacia el destino: tapa, una hoja o un hojeo de varias. */
  const step = useCallback(() => {
    if (turnRef.current) return;
    const from = shownRef.current;
    const to = targetRef.current;
    if (from === to) return;
    const { reducedMotion: rm } = live.current;
    if (!animateRef.current || rm || document.hidden) {
      shownRef.current = to;
      setShown(to);
      return;
    }
    const dir = to > from ? 1 : -1;
    let t: Turn;
    if (from === 0 || (to === 0 && from === 1)) t = { lo: 0, hi: 1, kind: 'cover', leaves: 1, manual: false };
    else {
      const lo = Math.max(1, Math.min(from, to));
      const hi = Math.max(from, to);
      t = { lo, hi, kind: 'page', leaves: Math.min(hi - lo, MAX_LEAVES), manual: false };
    }
    const dur = t.kind === 'cover' ? 880 : t.leaves === 1 ? 720 : 760 + 90 * t.leaves;
    pendingAnim.current = { to: dir > 0 ? 1 : 0, dur, ease: easeInOut };
    beginTurn(t, dir > 0 ? 0 : 1);
  }, [beginTurn]);

  const finish = () => {
    const t = turnRef.current;
    if (!t) return;
    const ns = qRef.current >= 0.5 ? t.hi : t.lo;
    turnRef.current = null;
    setTurn(null);
    shownRef.current = ns;
    setShown(ns);
    if (t.manual) {
      if (ns !== targetRef.current) {
        targetRef.current = ns;
        live.current.props.onViewChange(ns);
      }
    } else step();
  };
  const finishRef = useRef(finish);
  finishRef.current = finish;

  // Al montar las hojas del giro: pintar el estado inicial y arrancar la animación.
  useLayoutEffect(() => {
    if (!turn) return;
    apply(qRef.current);
    const p = pendingAnim.current;
    if (p) {
      pendingAnim.current = null;
      runAnim(p.to, p.dur, p.ease);
    }
  }, [turn, apply, runAnim]);

  useEffect(() => () => cancelAnimationFrame(rafId.current), []);

  const goTo = useCallback(
    (v: number, smooth = true) => {
      const n = live.current.views.length;
      targetRef.current = Math.max(0, Math.min(n - 1, v));
      animateRef.current = smooth;
      if (!smooth && turnRef.current && !drag.current) {
        cancelTurn();
        shownRef.current = targetRef.current;
        setShown(targetRef.current);
        return;
      }
      step();
    },
    [step, cancelTurn],
  );
  useImperativeHandle(ref, () => ({ goTo }), [goTo]);

  /** Navegación propia del binder (flechas, esquinas, tapa): avisa a la app y gira. */
  const navigate = (v: number) => {
    const n = views.length;
    const c = Math.max(0, Math.min(n - 1, v));
    goTo(c, true);
    props.onViewChange(c);
  };

  // Cambios de vista que no vienen de goTo (modo, bolsillos, tamaño): sin animación.
  useEffect(() => {
    if (view !== targetRef.current) {
      cancelTurn();
      targetRef.current = view;
      shownRef.current = view;
      setShown(view);
    }
  }, [view, cancelTurn]);
  const layoutKey = `${double}-${pockets}-${views.length}`;
  const lastLayout = useRef(layoutKey);
  useEffect(() => {
    if (lastLayout.current === layoutKey) return;
    lastLayout.current = layoutKey;
    cancelTurn();
    const v = Math.min(views.length - 1, live.current.props.view);
    targetRef.current = v;
    shownRef.current = v;
    setShown(v);
  }, [layoutKey, views.length, cancelTurn]);

  // Precargar las imágenes de las páginas vecinas para que no aparezcan vacías al girar.
  useEffect(() => {
    const ids = new Set<number>();
    for (let v = Math.max(1, shown - 2); v <= Math.min(views.length - 1, shown + 2); v++)
      for (const it of views[v]) if (it.kind === 'page') ids.add(it.index);
    const t = window.setTimeout(() => {
      for (const i of ids) for (const c of pages[i] ?? []) if (c.imageSmall) preloadImage(c.imageSmall);
    }, 120);
    return () => window.clearTimeout(t);
  }, [shown, views, pages]);

  // ---------- arrastrar para dar vuelta la hoja ----------
  const dragProgress = (dx: number, dir: 1 | -1) => {
    const d = Math.max(0, -dir * dx);
    const W = Math.max(80, live.current.pageW);
    // la punta de la hoja sigue al dedo: su proyección es W·cos(ángulo)
    if (live.current.double) return Math.acos(Math.max(-1, Math.min(1, 1 - d / W))) / Math.PI;
    return dir > 0 ? Math.acos(Math.max(0, 1 - d / W)) / (Math.PI / 2) : 1 - Math.acos(Math.min(1, d / W)) / (Math.PI / 2);
  };

  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.button !== 0 || animRef.current || turnRef.current) return;
    const el = e.target as HTMLElement;
    if (el.closest('button:not(.binder), input, a')) return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, active: false, dir: 1, lastX: e.clientX, lastT: e.timeStamp, vx: 0 };
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.active) {
      if (Math.abs(dy) > 16 && Math.abs(dy) > Math.abs(dx)) {
        drag.current = null;
        return;
      }
      if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      const dir: 1 | -1 = dx < 0 ? 1 : -1;
      const from = shownRef.current;
      const to = from + dir;
      if (to < 0 || to > views.length - 1) {
        drag.current = null;
        return;
      }
      d.active = true;
      d.dir = dir;
      stageRef.current?.setPointerCapture(e.pointerId);
      const lo = Math.min(from, to);
      beginTurn({ lo, hi: lo + 1, kind: lo === 0 ? 'cover' : 'page', leaves: 1, manual: true }, dir > 0 ? 0 : 1);
    }
    const dt = Math.max(1, e.timeStamp - d.lastT);
    d.vx = 0.7 * d.vx + 0.3 * ((e.clientX - d.lastX) / dt);
    d.lastX = e.clientX;
    d.lastT = e.timeStamp;
    const p = dragProgress(dx, d.dir);
    qRef.current = d.dir > 0 ? p : 1 - p;
    apply(qRef.current);
  };
  const endDrag = (e: ReactPointerEvent, cancelled: boolean) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (!d.active) return;
    suppressClick.current = performance.now();
    const p = d.dir > 0 ? qRef.current : 1 - qRef.current;
    const flick = -d.dir * d.vx; // > 0: moviéndose en el sentido del giro
    const threshold = live.current.double ? 0.28 : 0.4;
    const complete = !cancelled && (flick > 0.35 || (p > threshold && flick > -0.25));
    const goal = complete ? (d.dir > 0 ? 1 : 0) : d.dir > 0 ? 0 : 1;
    const remaining = Math.abs(goal - qRef.current);
    runAnim(goal, (complete ? 520 : 380) * Math.max(0.35, remaining), easeOut);
  };
  const onClickCapture = (e: ReactMouseEvent) => {
    if (performance.now() - suppressClick.current < 350) {
      e.stopPropagation();
      e.preventDefault();
    }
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

  const copies = useMemo(() => pages.flat().reduce((a, c) => a + (counts[c.id] ?? 0), 0), [pages, counts]);

  const renderItem = (item: ViewItem, side: Side, opts: { near: boolean; interactive: boolean; vi?: number }) => {
    const stack = opts.vi != null ? stackFor(opts.vi) : null;
    const shadow = stack ? pageShadow(side === 'left' ? stack.left : stack.right, side === 'left' ? -1 : 1) : undefined;
    if (item.kind === 'inside') return variant === 'dupes' ? <DupesInside key="inside" {...props} /> : <InsideCover key="inside" {...props} />;
    if (item.kind === 'back')
      return <BackInside key="back" total={props.total} totalOwned={props.totalOwned} variant={variant} cards={pages.flat()} counts={counts} />;
    if (item.kind === 'front') return null;
    return (
      <Page
        key={`p${item.index}`}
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

  const cover = (inert: boolean) => (
    <ClosedCover
      key="closed"
      double={double}
      totalOwned={props.totalOwned}
      total={props.total}
      variant={variant}
      ownerName={props.ownerName}
      copies={copies}
      value={props.value}
      inert={inert}
      onOpen={() => navigate(1)}
    />
  );

  const setLeaf = (i: number) => (el: HTMLDivElement | null) => {
    leafEls.current[i] = el;
    if (el) el.setAttribute('inert', '');
  };
  const leaf = (i: number, cls: string, front: ReactNode, back?: ReactNode) => (
    <div className={`leaf ${cls}`} ref={setLeaf(i)} key={`leaf${i}`} aria-hidden>
      <div className="face front">
        {front}
        <span className="shade" />
      </div>
      {back !== undefined && (
        <div className="face back">
          {back}
          <span className="shade" />
        </div>
      )}
    </div>
  );

  /** Lo que queda apoyado: la vista actual, sin hojas en el aire. */
  const renderStatic = (vi: number) => {
    const items = views[vi] ?? views[0];
    if (items[0].kind === 'front') return cover(false);
    const o = { near: true, interactive: true, vi };
    const corner = (dir: 1 | -1) => {
      const to = vi + dir;
      if (to < 0 || to > views.length - 1) return null;
      return (
        <span
          className={`corner ${dir > 0 ? 'next' : 'prev'}`}
          onClick={() => navigate(to)}
          title={dir > 0 ? 'Pasar la hoja' : 'Volver la hoja'}
          aria-hidden
        />
      );
    };
    return (
      <BinderShell key="shell" className={double ? 'double' : 'single'}>
        {double ? (
          <>
            <div className="slot left">
              {renderItem(items[0], 'left', o)}
              {corner(-1)}
            </div>
            <div className="spine" />
            <div className="slot right">
              {renderItem(items[1], 'right', o)}
              {corner(1)}
            </div>
          </>
        ) : (
          <div className="slot single">
            {renderItem(items[0], 'single', o)}
            {corner(1)}
          </div>
        )}
      </BinderShell>
    );
  };

  /** Hojas intermedias de un hojeo largo: vistas repartidas entre lo y hi. */
  const riffleViews = (t: Turn) => {
    const span = t.hi - t.lo;
    return Array.from({ length: t.leaves + 1 }, (_, i) => (span <= t.leaves ? t.lo + i : Math.round(t.lo + (i * span) / t.leaves)));
  };

  const renderTurn = (t: Turn) => {
    const ghost = { near: false, interactive: false };
    const real = { near: true, interactive: false };
    if (t.kind === 'cover') {
      const v1 = views[1];
      if (!v1) return cover(false);
      if (!double) {
        return (
          <div key="book-s" className="book single">
            <BinderShell className="single">
              <div className="slot single">
                {renderItem(v1[0], 'single', { ...real, vi: 1 })}
                <span className="cast r" ref={castR} />
              </div>
            </BinderShell>
            {leaf(0, 'cover-leaf single', cover(true))}
          </div>
        );
      }
      return (
        <div key="book-d" className="book double" ref={bookRef}>
          <BinderShell className="double cover-base">
            <div className="slot left">
              <div className="page-void" />
            </div>
            <div className="spine" />
            <div className="slot right">
              {renderItem(v1[1], 'right', { ...real, vi: 1 })}
              <span className="cast r" ref={castR} />
            </div>
          </BinderShell>
          {leaf(
            0,
            'cover-leaf double',
            cover(true),
            <div className="cover-back">
              <BinderShell className="double">
                <div className="slot left">{renderItem(v1[0], 'left', real)}</div>
                <div className="spine" />
                <div className="slot right">
                  <div className="page-void" />
                </div>
              </BinderShell>
            </div>,
          )}
        </div>
      );
    }
    const rv = riffleViews(t);
    const near = (vi: number) => (vi === t.lo || vi === t.hi || t.hi - t.lo <= t.leaves ? real : ghost);
    if (!double) {
      return (
        <BinderShell key="shell" className="single turning">
          <div className="slot single">
            {renderItem(views[t.hi][0], 'single', { ...real, vi: t.hi })}
            <span className="cast r" ref={castR} />
            {Array.from({ length: t.leaves }, (_, i) => leaf(i, 'page-leaf single', renderItem(views[rv[i]][0], 'single', near(rv[i]))))}
          </div>
        </BinderShell>
      );
    }
    return (
      <BinderShell key="shell" className="double turning">
        <div className="slot left">
          {renderItem(views[t.lo][0], 'left', { ...real, vi: t.lo })}
          <span className="cast l" ref={castL} />
        </div>
        <div className="spine" />
        <div className="slot right">
          {renderItem(views[t.hi][1], 'right', { ...real, vi: t.hi })}
          <span className="cast r" ref={castR} />
          {Array.from({ length: t.leaves }, (_, i) =>
            leaf(
              i,
              'page-leaf double',
              renderItem(views[rv[i]][1], 'right', near(rv[i])),
              renderItem(views[rv[i + 1]][0], 'left', near(rv[i + 1])),
            ),
          )}
        </div>
      </BinderShell>
    );
  };

  return (
    <div className="stage-wrap" style={styleVars}>
      <button type="button" className="nav-arrow prev" aria-label="Página anterior" disabled={view <= 0} onClick={() => navigate(targetRef.current - 1)}>
        <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden>
          <path d="m15 18-6-6 6-6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <div
        className={`stage ${double ? 'double' : 'single'}${turn ? ' is-turning' : ''}`}
        ref={stageRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => endDrag(e, false)}
        onPointerCancel={(e) => endDrag(e, true)}
        onLostPointerCapture={(e) => endDrag(e, false)}
        onClickCapture={onClickCapture}
      >
        {pocketW > 0 && (turn ? renderTurn(turn) : renderStatic(shown))}
      </div>
      <button
        type="button"
        className="nav-arrow next"
        aria-label="Página siguiente"
        disabled={view >= views.length - 1}
        onClick={() => navigate(targetRef.current + 1)}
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
  /** Dentro de una hoja que está girando: no enfocable. */
  inert?: boolean;
  onOpen: () => void;
}

function ClosedCover({ double, totalOwned, total, variant, ownerName, copies, value, inert, onOpen }: CoverProps) {
  const pct = total ? Math.round((totalOwned / total) * 100) : 0;
  if (variant === 'dupes') {
    return (
      <button type="button" className={`binder closed mini ${double ? 'double' : 'single'}`} tabIndex={inert ? -1 : undefined} onClick={onOpen} aria-label="Abrir el binder de repetidas">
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
    <button type="button" className={`binder closed ${double ? 'double' : 'single'}`} tabIndex={inert ? -1 : undefined} onClick={onOpen} aria-label="Abrir el binder">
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
