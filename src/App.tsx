import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import cardsData from './data/cards.json';
import type { Card, Section } from './types';
import { Binder, buildViews, viewOfPage, type BinderHandle } from './components/Binder';
import { CardModal } from './components/CardModal';
import { Panel, type Theme } from './components/Panel';
import { SearchBox } from './components/SearchBox';
import { ShareDialog } from './components/ShareDialog';
import {
  IconBook,
  IconClose,
  IconDownload,
  IconLink,
  IconChart,
  IconEye,
  IconGrid,
  IconLayers,
  IconMoon,
  IconShare,
  IconSun,
  IconSwap,
  IconUndo,
  IconChevronLeft,
  IconChevronRight,
  PokeBall,
} from './components/Icons';
import { usePersisted, useMediaQuery } from './lib/hooks';
import { gridOf, pageLabel, POCKET_OPTIONS, SECTIONS, type PocketOption } from './lib/labels';
import { dupeCount, readShareHash, type Dupes, type SharedBinder } from './lib/share';
import { fmtUsd, sumUsd, usePrices, updatedText } from './lib/prices';

const CARDS = (cardsData as Card[]).slice().sort((a, b) => a.order - b.order);
const VALID_IDS = new Set(CARDS.map((c) => c.id));
const HISTORY_MAX = 50;

type Change = { id: string; prev: boolean };
const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
const isPocket = (v: unknown): v is PocketOption => POCKET_OPTIONS.some((o) => o.value === v);
const isTheme = (v: unknown): v is Theme => v === 'auto' || v === 'light' || v === 'dark';
const isString = (v: unknown): v is string => typeof v === 'string';
const isDupes = (v: unknown): v is Dupes =>
  !!v && typeof v === 'object' && !Array.isArray(v) && Object.values(v).every((n) => Number.isInteger(n) && n >= 0);
const cleanDupes = (d: Dupes): Dupes =>
  Object.fromEntries(Object.entries(d).filter(([id, n]) => VALID_IDS.has(id) && n > 0).map(([id, n]) => [id, Math.min(99, n)]));
type Mode = 'main' | 'dupes';

export default function App() {
  const [ownedList, setOwnedList] = usePersisted<string[]>('binder30:owned', [], isStringArray);
  const [pockets, setPockets] = usePersisted<PocketOption>('binder30:pockets', 9, isPocket);
  const [theme, setTheme] = usePersisted<Theme>('binder30:theme', 'auto', isTheme);
  const [dupesRaw, setDupesRaw] = usePersisted<Dupes>('binder30:dupes', {}, isDupes);
  const [dupesPockets, setDupesPockets] = usePersisted<PocketOption>('binder30:dupesPockets', 4, isPocket);
  const [alias, setAlias] = usePersisted<string>('binder30:name', '', isString);
  const [showPrices, setShowPrices] = usePersisted<boolean>('binder30:showPrices', true, (v): v is boolean => typeof v === 'boolean');
  const prices = usePrices();
  const [mode, setMode] = useState<Mode>('main');
  const [shared, setShared] = useState<SharedBinder | null>(() => readShareHash());
  const [shareOpen, setShareOpen] = useState(false);
  const [history, setHistory] = useState<Change[][]>([]);
  const [zoomId, setZoomId] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const binderRef = useRef<BinderHandle>(null);

  const owned = useMemo(() => new Set(ownedList.filter((id) => VALID_IDS.has(id))), [ownedList]);
  const myDupes = useMemo(() => cleanDupes(dupesRaw), [dupesRaw]);

  // ---- binder compartido (link #b=…): se muestra en sólo lectura, sin tocar tu progreso ----
  useEffect(() => {
    const on = () => {
      setShared(readShareHash());
      setMode('main');
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const readOnly = !!shared;
  const viewOwned = shared ? shared.owned : owned;
  const viewDupes = useMemo(() => (shared ? cleanDupes(shared.dupes) : myDupes), [shared, myDupes]);
  const exitShared = useCallback(() => {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    setShared(null);
    setMode('main');
  }, []);
  /** Copia el binder del link a este dispositivo (p. ej. para pasar tu colección de la compu al celular). */
  const saveShared = () => {
    if (!shared) return;
    const ids = new Set([...shared.owned].filter((id) => VALID_IDS.has(id)));
    const d = cleanDupes(shared.dupes);
    const msg =
      owned.size || dupeCount(myDupes)
        ? `¿Reemplazar lo guardado en este dispositivo (${owned.size} cartas, ${dupeCount(myDupes)} repetidas) por este binder (${ids.size} cartas, ${dupeCount(d)} repetidas)?\nLas cartas marcadas se pueden deshacer con ↶.`
        : `¿Guardar este binder (${ids.size} cartas, ${dupeCount(d)} repetidas) como tu colección en este dispositivo?\nDespués podés seguir marcando desde acá.`;
    if (!window.confirm(msg)) return;
    applyChanges(new Map(CARDS.map((c) => [c.id, ids.has(c.id)])));
    setDupesRaw(d);
    if (shared.name) setAlias(shared.name);
    exitShared();
    notify(`Guardado en este dispositivo: ${ids.size} cartas`);
  };
  const [hintClosed, setHintClosed] = useState(false);
  const showEmptyHint = !shared && !hintClosed && owned.size === 0 && dupeCount(myDupes) === 0;

  useEffect(() => {
    document.title = shared ? `Binder de ${shared.name || 'otra persona'} · 30th Celebration` : 'Binder 30th Celebration';
  }, [shared]);
  const double = useMediaQuery('(min-width: 860px) and (min-aspect-ratio: 5/4)');

  // ---- tema ----
  const prefersDark = useMediaQuery('(prefers-color-scheme: dark)');
  const dark = theme === 'dark' || (theme === 'auto' && prefersDark);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#141518' : '#f4f2ee');
  }, [dark]);

  // ---- toast ----
  const toastTimer = useRef<number | undefined>(undefined);
  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2200);
  }, []);

  // ---- cambios con historial ----
  const ownedRef = useRef(owned);
  ownedRef.current = owned;
  const applyChanges = useCallback(
    (target: Map<string, boolean>) => {
      const cur = ownedRef.current;
      const changes: Change[] = [];
      target.forEach((val, id) => {
        if (cur.has(id) !== val) changes.push({ id, prev: cur.has(id) });
      });
      if (!changes.length) return 0;
      const next = new Set(cur);
      target.forEach((val, id) => (val ? next.add(id) : next.delete(id)));
      ownedRef.current = next;
      setOwnedList(CARDS.filter((c) => next.has(c.id)).map((c) => c.id));
      setHistory((h) => [...h.slice(-(HISTORY_MAX - 1)), changes]);
      return changes.length;
    },
    [setOwnedList],
  );

  const toggle = useCallback((card: Card) => applyChanges(new Map([[card.id, !ownedRef.current.has(card.id)]])), [applyChanges]);
  const setDupes = useCallback(
    (card: Card, n: number) => {
      const v = Math.max(0, Math.min(99, Math.round(n)));
      setDupesRaw((d) => {
        const next = { ...d };
        if (v > 0) next[card.id] = v;
        else delete next[card.id];
        return next;
      });
    },
    [setDupesRaw],
  );
  const setPage = useCallback(
    (cards: Card[], value: boolean) => {
      const n = applyChanges(new Map(cards.map((c) => [c.id, value])));
      if (n) notify(value ? `Página completa: +${n}` : `Página desmarcada: −${n}`);
    },
    [applyChanges, notify],
  );

  const historyRef = useRef(history);
  historyRef.current = history;
  const undo = useCallback(() => {
    const h = historyRef.current;
    const last = h[h.length - 1];
    if (!last) return;
    const next = new Set(ownedRef.current);
    for (const { id, prev } of last) {
      if (prev) next.add(id);
      else next.delete(id);
    }
    ownedRef.current = next;
    historyRef.current = h.slice(0, -1);
    setOwnedList(CARDS.filter((c) => next.has(c.id)).map((c) => c.id));
    setHistory(historyRef.current);
    notify(`Deshecho (${last.length} ${last.length === 1 ? 'carta' : 'cartas'})`);
  }, [setOwnedList, notify]);

  // ---- páginas y vistas (binder principal o mini binder de repetidas) ----
  const dupeCards = useMemo(() => CARDS.filter((c) => (viewDupes[c.id] ?? 0) > 0), [viewDupes]);
  const listFor = useCallback((m: Mode) => (m === 'dupes' ? dupeCards : CARDS), [dupeCards]);
  const pocketsFor = useCallback((m: Mode) => (m === 'dupes' ? dupesPockets : pockets), [dupesPockets, pockets]);
  const list = listFor(mode);
  const curPockets = pocketsFor(mode);
  const setCurPockets = mode === 'dupes' ? setDupesPockets : setPockets;
  const pages = useMemo(() => {
    const out: Card[][] = [];
    for (let i = 0; i < list.length; i += curPockets) out.push(list.slice(i, i + curPockets));
    return out;
  }, [list, curPockets]);
  const views = useMemo(() => buildViews(pages.length, double), [pages.length, double]);

  // La vista actual se recuerda como "posición de la primera carta visible" para sobrevivir a cambios de bolsillos/modo.
  // Sólo tu binder principal la guarda; el de repetidas y los binders compartidos usan una posición temporal.
  const [mainAnchor, setMainAnchor] = usePersisted<number>('binder30:anchor', -1, (v): v is number => typeof v === 'number');
  const [tempAnchors, setTempAnchors] = useState<Record<string, number>>({});
  const anchorKey = useCallback((m: Mode) => `${readOnly ? 'shared' : 'me'}-${m}`, [readOnly]);
  const setAnchorFor = useCallback(
    (m: Mode, v: number) => {
      const k = anchorKey(m);
      if (k === 'me-main') setMainAnchor(v);
      else setTempAnchors((t) => ({ ...t, [k]: v }));
    },
    [anchorKey, setMainAnchor],
  );
  const anchor = anchorKey(mode) === 'me-main' ? mainAnchor : tempAnchors[anchorKey(mode)] ?? -1;
  const view = useMemo(() => {
    if (anchor < 0 || !pages.length) return 0;
    const pageIdx = Math.min(pages.length - 1, Math.floor(anchor / curPockets));
    return Math.min(views.length - 1, viewOfPage(pageIdx, double));
  }, [anchor, curPockets, pages.length, views.length, double]);

  const firstOrderOfView = useCallback(
    (v: number) => {
      const item = views[v]?.find((i) => i.kind === 'page');
      if (v === 0) return -1;
      return item && item.kind === 'page' ? item.index * curPockets : list.length - 1;
    },
    [views, curPockets, list.length],
  );
  const onViewChange = useCallback((v: number) => setAnchorFor(mode, firstOrderOfView(v)), [firstOrderOfView, setAnchorFor, mode]);
  const goToView = useCallback(
    (v: number, animate = true) => {
      const clamped = Math.max(0, Math.min(views.length - 1, v));
      binderRef.current?.goTo(clamped, animate);
      setAnchorFor(mode, firstOrderOfView(clamped));
    },
    [views.length, view, firstOrderOfView, setAnchorFor, mode],
  );

  const jumpTo = useCallback(
    (card: Card) => {
      // En el binder de repetidas, una carta sin repetidas se busca en el binder principal.
      const target: Mode = mode === 'dupes' && !(viewDupes[card.id] > 0) ? 'main' : mode;
      const idx = listFor(target).findIndex((c) => c.id === card.id);
      if (idx < 0) return;
      if (target === mode) {
        const v = viewOfPage(Math.floor(idx / pocketsFor(target)), double);
        binderRef.current?.goTo(v, true);
      } else setMode(target);
      setAnchorFor(target, idx);
      setHighlightId(card.id);
      window.setTimeout(() => setHighlightId((h) => (h === card.id ? null : h)), 4200);
    },
    [mode, viewDupes, listFor, pocketsFor, double, view, setAnchorFor],
  );

  // ---- teclado global ----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = el.closest('input, textarea, select, [contenteditable="true"]');
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typing) {
        e.preventDefault();
        if (!readOnly) undo();
        return;
      }
      if (typing || zoomId || panelOpen || shareOpen) {
        if (e.key === 'Escape' && panelOpen) setPanelOpen(false);
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        goToView(view + 1);
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        goToView(view - 1);
      } else if (e.key === 'Home') goToView(0);
      else if (e.key === 'End') goToView(views.length - 1);
      else if (e.key === '/') {
        e.preventDefault();
        document.querySelector<HTMLInputElement>('.search input')?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, goToView, view, views.length, zoomId, panelOpen, shareOpen, readOnly]);

  // ---- estadísticas ----
  const stats = useMemo(() => {
    const s = Object.fromEntries(SECTIONS.map((k) => [k, { owned: 0, total: 0 }])) as Record<Section, { owned: number; total: number }>;
    for (const c of CARDS) {
      s[c.section].total++;
      if (viewOwned.has(c.id)) s[c.section].owned++;
    }
    return s;
  }, [viewOwned]);
  const totalOwned = viewOwned.size;
  // Valor de mercado (TCGplayer, USD) de lo que tenés, de las repetidas y del set.
  const value = useMemo(() => {
    if (!prices) return null;
    const ids = CARDS.map((c) => c.id);
    return {
      owned: sumUsd(ids.filter((id) => viewOwned.has(id)), prices).total,
      dupes: sumUsd(Object.keys(viewDupes), prices, (id) => viewDupes[id] ?? 0).total,
      total: sumUsd(ids, prices).total,
    };
  }, [prices, viewOwned, viewDupes]);
  const pct = Math.round((totalOwned / CARDS.length) * 1000) / 10;

  // ---- respaldo ----
  const exportJson = () => {
    const data = {
      app: 'binder-30th-celebration',
      version: 2,
      exportedAt: new Date().toISOString(),
      total: CARDS.length,
      pocketsPerPage: pockets,
      name: alias,
      owned: [...owned],
      dupes: myDupes,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `binder-30th-respaldo-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    notify('Respaldo exportado');
  };

  const importJson = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text());
      const list: unknown = Array.isArray(parsed) ? parsed : parsed?.owned;
      if (!isStringArray(list)) throw new Error('formato');
      const ids = new Set(list.filter((id) => VALID_IDS.has(id)));
      if (!window.confirm(`¿Reemplazar tu progreso actual (${owned.size} cartas) por el del archivo (${ids.size} cartas)?\nPodés deshacerlo con ↶.`))
        return;
      applyChanges(new Map(CARDS.map((c) => [c.id, ids.has(c.id)])));
      if (isPocket(parsed?.pocketsPerPage)) setPockets(parsed.pocketsPerPage);
      if (isDupes(parsed?.dupes)) setDupesRaw(cleanDupes(parsed.dupes));
      if (isString(parsed?.name) && parsed.name.trim()) setAlias(parsed.name.trim().slice(0, 40));
      notify(`Importadas ${ids.size} cartas${isDupes(parsed?.dupes) ? ` y ${dupeCount(cleanDupes(parsed.dupes))} repetidas` : ''}`);
    } catch {
      notify('No pude leer ese archivo JSON');
    }
  };

  const resetAll = () => {
    if (!window.confirm('¿Desmarcar todas las cartas? (se puede deshacer con ↶)')) return;
    applyChanges(new Map(CARDS.map((c) => [c.id, false])));
    notify('Progreso borrado');
  };

  const copy = async (text: string, message = 'Lista copiada al portapapeles') => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    notify(message);
  };

  // ---- modal ----
  const zoomCard = zoomId ? CARDS.find((c) => c.id === zoomId) ?? null : null;
  const openZoom = useCallback((c: Card) => setZoomId(c.id), []);
  const navZoom = useCallback(
    (d: number) => {
      setZoomId((id) => {
        const nav = mode === 'dupes' && dupeCards.length ? dupeCards : CARDS;
        const i = nav.findIndex((c) => c.id === id);
        if (i < 0) {
          // la carta salió de la lista (p. ej. se quitaron sus repetidas): seguimos desde su posición
          const order = CARDS.find((c) => c.id === id)?.order ?? 0;
          const next = d > 0 ? nav.find((c) => c.order > order) ?? nav[0] : [...nav].reverse().find((c) => c.order < order) ?? nav[nav.length - 1];
          return next.id;
        }
        return nav[(i + d + nav.length) % nav.length].id;
      });
    },
    [mode, dupeCards],
  );
  const closeZoom = useCallback(() => setZoomId(null), []);
  const location = (c: Card) => {
    const p = Math.floor(c.order / pockets);
    const pos = (c.order % pockets) + 1;
    const { cols } = gridOf(pockets);
    return `${pageLabel(p).text} · bolsillo ${pos} (fila ${Math.ceil(pos / cols)}, col. ${((pos - 1) % cols) + 1})`;
  };

  // ---- indicador de páginas ----
  const pageIdxs = (views[view] ?? []).flatMap((i) => (i.kind === 'page' ? [i.index] : []));
  const pagerMain = pageIdxs.length
    ? pageIdxs.length === 2
      ? `Págs. ${pageIdxs[0] + 1}–${pageIdxs[1] + 1}`
      : `Pág. ${pageIdxs[0] + 1}`
    : 'Tapa';
  const pagerSub = pageIdxs.length
    ? pageIdxs.map((i) => `hoja ${pageLabel(i).sheet} ${pageLabel(i).side}`).join(' · ') + ` · de ${pages.length}`
    : 'Binder cerrado · tocá la tapa para abrir';
  const myCopies = dupeCount(viewDupes);

  const onSearchPick = (c: Card) => {
    // En el binder de repetidas, buscar una carta que no está abre la carta para sumarle copias.
    if (mode === 'dupes' && !(viewDupes[c.id] > 0)) setZoomId(c.id);
    else jumpTo(c);
  };

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <PokeBall size={32} />
          <div className="brand-text">
            <h1>30th Celebration</h1>
            <span>Binder tracker</span>
          </div>
        </div>
        <SearchBox cards={CARDS} owned={viewOwned} onPick={onSearchPick} />
        <div className="actions">
          {!readOnly && (
            <button
              type="button"
              className="tool-btn"
              onClick={undo}
              disabled={!history.length}
              title={`Deshacer (Ctrl+Z) · ${history.length} cambios`}
              aria-label="Deshacer"
            >
              <IconUndo />
              {history.length > 0 && <span className="badge">{history.length}</span>}
            </button>
          )}
          <label className="tool-select" title={mode === 'dupes' ? 'Bolsillos por página (repetidas)' : 'Bolsillos por página'}>
            <IconGrid width={18} height={18} />
            <span className="sr-only">Bolsillos por página</span>
            <select value={curPockets} onChange={(e) => setCurPockets(Number(e.target.value) as PocketOption)}>
              {POCKET_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="tool-btn theme-btn"
            onClick={() => setTheme(dark ? 'light' : 'dark')}
            title={dark ? 'Modo claro' : 'Modo oscuro'}
            aria-label="Cambiar tema"
          >
            {dark ? <IconSun /> : <IconMoon />}
          </button>
          {!readOnly && (
            <button type="button" className="tool-btn" onClick={() => setShareOpen(true)} title="Compartir mi binder" aria-label="Compartir">
              <IconShare />
            </button>
          )}
          <button
            type="button"
            className="progress-btn"
            onClick={() => setPanelOpen(true)}
            title={`Progreso, faltantes y respaldo${value ? ` · valor de mercado ${fmtUsd(value.owned)}` : ''}`}
          >
            <span className="mini-ring" style={{ ['--p' as string]: (totalOwned / CARDS.length) * 100 }} aria-hidden />
            <span className="progress-btn-text">
              <b>{pct}%</b>
              <small>
                {totalOwned}/{CARDS.length}
              </small>
            </span>
            <IconChart className="progress-btn-icon" width={18} height={18} />
          </button>
        </div>
        {shared && (
          <div className="viewer-bar">
            <IconEye width={18} height={18} />
            <span className="viewer-text">
              <span className="hide-sm">Estás viendo el binder de </span>
              <span className="show-sm">Binder de </span>
              <b>{shared.name || 'otra persona'}</b>
              <span className="muted">
                {' '}
                · {totalOwned}/{CARDS.length} · sólo lectura
              </span>
            </span>
            <button type="button" className="btn small" onClick={() => setPanelOpen(true)}>
              <IconSwap width={16} height={16} /> <span className="hide-sm">Cambios posibles</span>
            </button>
            <button type="button" className="btn small" onClick={saveShared} title="Usar este binder como tu colección en este dispositivo">
              <IconDownload width={16} height={16} /> Guardar<span className="hide-sm"> en este dispositivo</span>
            </button>
            <button type="button" className="btn small accent" onClick={exitShared}>
              <span className="hide-sm">Volver a mi binder</span>
              <span className="show-sm">Salir</span>
            </button>
          </div>
        )}
        {showEmptyHint && (
          <div className="viewer-bar hint-bar">
            <IconLink width={18} height={18} />
            <span className="viewer-text wrap">
              <b>¿Tu colección está en otro dispositivo?</b> Allá tocá <b>Compartir → Copiar link</b>, abrí ese link acá y tocá{' '}
              <b>Guardar</b>.
            </span>
            <button type="button" className="icon-btn" onClick={() => setHintClosed(true)} aria-label="Cerrar aviso">
              <IconClose width={16} height={16} />
            </button>
          </div>
        )}
        <div className="progress-line" aria-hidden>
          <span style={{ width: `${(totalOwned / CARDS.length) * 100}%` }} />
        </div>
      </header>

      <main className={`main${mode === 'dupes' ? ' mini' : ''}`}>
        {mode === 'dupes' && dupeCards.length === 0 ? (
          <div className="empty-dupes">
            <div className="empty-binder" aria-hidden>
              <span>Para cambio</span>
            </div>
            {readOnly ? (
              <>
                <h2>{shared?.name || 'Esta persona'} no cargó repetidas</h2>
                <p className="muted">Volvé al binder para ver su colección.</p>
              </>
            ) : (
              <>
                <h2>Tu binder de repetidas está vacío</h2>
                <ol className="muted">
                  <li>Buscá una carta arriba, o abrila desde el binder con la lupa (o manteniéndola apretada).</li>
                  <li>
                    En <b>Repetidas</b>, tocá <b>+</b> por cada copia extra que tengas.
                  </li>
                  <li>Aparece acá, ordenada como en el binder, lista para mostrar o compartir.</li>
                </ol>
                <button type="button" className="btn accent" onClick={() => document.querySelector<HTMLInputElement>('.search input')?.focus()}>
                  Buscar una carta
                </button>
              </>
            )}
          </div>
        ) : (
          <Binder
            key={`${mode}-${readOnly}`}
            ref={binderRef}
            pages={pages}
            views={views}
            double={double}
            pockets={curPockets}
            owned={viewOwned}
            highlightId={highlightId}
            view={view}
            onViewChange={onViewChange}
            onToggle={readOnly ? openZoom : toggle}
            onZoom={openZoom}
            onSetPage={setPage}
            sectionStats={stats}
            totalOwned={mode === 'dupes' ? dupeCards.length : totalOwned}
            total={mode === 'dupes' ? dupeCards.length : CARDS.length}
            variant={mode}
            readOnly={readOnly}
            counts={viewDupes}
            ownerName={shared?.name || (readOnly ? 'otra persona' : undefined)}
            prices={prices}
            showPrices={showPrices}
            value={value ? { owned: mode === 'dupes' ? value.dupes : value.owned, total: value.total } : null}
          />
        )}
      </main>

      <footer className="bottombar">
        <div className="mode-switch" role="tablist" aria-label="Binder">
          <button type="button" role="tab" aria-selected={mode === 'main'} className={mode === 'main' ? 'on' : ''} onClick={() => setMode('main')}>
            <IconBook width={17} height={17} /> <span>Binder</span>
          </button>
          <button type="button" role="tab" aria-selected={mode === 'dupes'} className={mode === 'dupes' ? 'on' : ''} onClick={() => setMode('dupes')}>
            <IconLayers width={17} height={17} /> <span>Repetidas</span>
            {myCopies > 0 && <span className="mode-count">{myCopies}</span>}
          </button>
        </div>
        <button type="button" className="pager-btn" onClick={() => goToView(view - 1)} disabled={view <= 0} aria-label="Anterior">
          <IconChevronLeft />
        </button>
        <div className="pager">
          <div className="pager-text">
            <b>{pagerMain}</b>
            <span>{pagerSub}</span>
          </div>
          <input
            type="range"
            min={0}
            max={views.length - 1}
            value={view}
            onChange={(e) => goToView(Number(e.target.value), false)}
            aria-label="Ir a página"
            style={{ ['--fill' as string]: `${views.length > 1 ? (view / (views.length - 1)) * 100 : 0}%` }}
          />
        </div>
        <button
          type="button"
          className="pager-btn"
          onClick={() => goToView(view + 1)}
          disabled={view >= views.length - 1}
          aria-label="Siguiente"
        >
          <IconChevronRight />
        </button>
      </footer>

      {zoomCard && (
        <CardModal
          card={zoomCard}
          owned={viewOwned.has(zoomCard.id)}
          location={location(zoomCard)}
          onClose={closeZoom}
          onToggle={toggle}
          onNav={navZoom}
          dupes={viewDupes[zoomCard.id] ?? 0}
          onDupes={readOnly ? undefined : setDupes}
          readOnly={readOnly}
          ownerName={shared?.name}
          mine={readOnly ? { owned: owned.has(zoomCard.id), dupes: myDupes[zoomCard.id] ?? 0 } : undefined}
          price={prices?.cards[zoomCard.id]}
          priceUpdated={updatedText(prices)}
        />
      )}

      {panelOpen && (
        <Panel
          cards={CARDS}
          owned={viewOwned}
          dupes={viewDupes}
          readOnly={readOnly}
          ownerName={shared?.name}
          mine={readOnly ? { owned, dupes: myDupes } : undefined}
          prices={prices}
          showPrices={showPrices}
          onShowPrices={setShowPrices}
          onShare={
            readOnly
              ? undefined
              : () => {
                  setPanelOpen(false);
                  setShareOpen(true);
                }
          }
          stats={stats}
          pockets={pockets}
          theme={theme}
          onPockets={setPockets}
          onTheme={setTheme}
          onJump={(c) => {
            setPanelOpen(false);
            jumpTo(c);
          }}
          onExport={exportJson}
          onImport={importJson}
          onReset={resetAll}
          onCopy={copy}
          onClose={() => setPanelOpen(false)}
        />
      )}

      {shareOpen && (
        <ShareDialog
          cards={CARDS}
          owned={owned}
          dupes={myDupes}
          prices={prices}
          name={alias}
          onName={setAlias}
          onCopy={copy}
          notify={notify}
          onClose={() => setShareOpen(false)}
        />
      )}

      <div className={`toast${toast ? ' show' : ''}`} role="status" aria-live="polite">
        {toast}
      </div>
    </div>
  );
}
