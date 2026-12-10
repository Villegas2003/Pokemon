import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import cardsData from './data/cards.json';
import type { Card, Section } from './types';
import { Binder, buildViews, viewOfPage, type BinderHandle } from './components/Binder';
import { CardModal } from './components/CardModal';
import { Panel, type Theme } from './components/Panel';
import { SearchBox } from './components/SearchBox';
import { IconChart, IconGrid, IconMoon, IconSun, IconUndo, IconChevronLeft, IconChevronRight, PokeBall } from './components/Icons';
import { usePersisted, useMediaQuery } from './lib/hooks';
import { gridOf, pageLabel, POCKET_OPTIONS, SECTIONS, type PocketOption } from './lib/labels';

const CARDS = (cardsData as Card[]).slice().sort((a, b) => a.order - b.order);
const VALID_IDS = new Set(CARDS.map((c) => c.id));
const HISTORY_MAX = 50;

type Change = { id: string; prev: boolean };
const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
const isPocket = (v: unknown): v is PocketOption => POCKET_OPTIONS.some((o) => o.value === v);
const isTheme = (v: unknown): v is Theme => v === 'auto' || v === 'light' || v === 'dark';

export default function App() {
  const [ownedList, setOwnedList] = usePersisted<string[]>('binder30:owned', [], isStringArray);
  const [pockets, setPockets] = usePersisted<PocketOption>('binder30:pockets', 9, isPocket);
  const [theme, setTheme] = usePersisted<Theme>('binder30:theme', 'auto', isTheme);
  const [history, setHistory] = useState<Change[][]>([]);
  const [zoomId, setZoomId] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const binderRef = useRef<BinderHandle>(null);

  const owned = useMemo(() => new Set(ownedList.filter((id) => VALID_IDS.has(id))), [ownedList]);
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

  // ---- páginas y vistas ----
  const pages = useMemo(() => {
    const out: Card[][] = [];
    for (let i = 0; i < CARDS.length; i += pockets) out.push(CARDS.slice(i, i + pockets));
    return out;
  }, [pockets]);
  const views = useMemo(() => buildViews(pages.length, double), [pages.length, double]);

  // La vista actual se recuerda como "primera carta visible" para sobrevivir a cambios de bolsillos/modo.
  const [anchorOrder, setAnchorOrder] = usePersisted<number>('binder30:anchor', -1, (v): v is number => typeof v === 'number');
  const view = useMemo(() => {
    if (anchorOrder < 0) return 0;
    const pageIdx = Math.min(pages.length - 1, Math.floor(anchorOrder / pockets));
    return Math.min(views.length - 1, viewOfPage(pageIdx, double));
  }, [anchorOrder, pockets, pages.length, views.length, double]);

  const firstOrderOfView = useCallback(
    (v: number) => {
      const item = views[v]?.find((i) => i.kind === 'page');
      if (v === 0) return -1;
      return item && item.kind === 'page' ? item.index * pockets : CARDS.length - 1;
    },
    [views, pockets],
  );
  const onViewChange = useCallback((v: number) => setAnchorOrder(firstOrderOfView(v)), [firstOrderOfView, setAnchorOrder]);
  const goToView = useCallback(
    (v: number, animate = true) => {
      const clamped = Math.max(0, Math.min(views.length - 1, v));
      binderRef.current?.goTo(clamped, animate && Math.abs(clamped - view) <= 2);
      setAnchorOrder(firstOrderOfView(clamped));
    },
    [views.length, view, firstOrderOfView, setAnchorOrder],
  );

  const jumpTo = useCallback(
    (card: Card) => {
      const pageIdx = Math.floor(card.order / pockets);
      const v = viewOfPage(pageIdx, double);
      binderRef.current?.goTo(v, Math.abs(v - view) <= 2);
      setAnchorOrder(card.order);
      setHighlightId(card.id);
      window.setTimeout(() => setHighlightId((h) => (h === card.id ? null : h)), 2600);
    },
    [pockets, double, view, setAnchorOrder],
  );

  // ---- teclado global ----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = el.closest('input, textarea, select, [contenteditable="true"]');
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typing) {
        e.preventDefault();
        undo();
        return;
      }
      if (typing || zoomId || panelOpen) {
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
  }, [undo, goToView, view, views.length, zoomId, panelOpen]);

  // ---- estadísticas ----
  const stats = useMemo(() => {
    const s = Object.fromEntries(SECTIONS.map((k) => [k, { owned: 0, total: 0 }])) as Record<Section, { owned: number; total: number }>;
    for (const c of CARDS) {
      s[c.section].total++;
      if (owned.has(c.id)) s[c.section].owned++;
    }
    return s;
  }, [owned]);
  const totalOwned = owned.size;
  const pct = Math.round((totalOwned / CARDS.length) * 1000) / 10;

  // ---- respaldo ----
  const exportJson = () => {
    const data = {
      app: 'binder-30th-celebration',
      version: 1,
      exportedAt: new Date().toISOString(),
      total: CARDS.length,
      pocketsPerPage: pockets,
      owned: [...owned],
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
      notify(`Importadas ${ids.size} cartas`);
    } catch {
      notify('No pude leer ese archivo JSON');
    }
  };

  const resetAll = () => {
    if (!window.confirm('¿Desmarcar todas las cartas? (se puede deshacer con ↶)')) return;
    applyChanges(new Map(CARDS.map((c) => [c.id, false])));
    notify('Progreso borrado');
  };

  const copy = async (text: string) => {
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
    notify('Lista copiada al portapapeles');
  };

  // ---- modal ----
  const zoomCard = zoomId ? CARDS.find((c) => c.id === zoomId) ?? null : null;
  const openZoom = useCallback((c: Card) => setZoomId(c.id), []);
  const navZoom = useCallback(
    (d: number) => {
      setZoomId((id) => {
        const i = CARDS.findIndex((c) => c.id === id);
        return CARDS[(i + d + CARDS.length) % CARDS.length].id;
      });
    },
    [],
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
        <SearchBox cards={CARDS} owned={owned} onPick={jumpTo} />
        <div className="actions">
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
          <label className="tool-select" title="Bolsillos por página">
            <IconGrid width={18} height={18} />
            <span className="sr-only">Bolsillos por página</span>
            <select value={pockets} onChange={(e) => setPockets(Number(e.target.value) as PocketOption)}>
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
          <button type="button" className="progress-btn" onClick={() => setPanelOpen(true)} title="Progreso, faltantes y respaldo">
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
        <div className="progress-line" aria-hidden>
          <span style={{ width: `${(totalOwned / CARDS.length) * 100}%` }} />
        </div>
      </header>

      <main className="main">
        <Binder
          ref={binderRef}
          pages={pages}
          views={views}
          double={double}
          pockets={pockets}
          owned={owned}
          highlightId={highlightId}
          view={view}
          onViewChange={onViewChange}
          onToggle={toggle}
          onZoom={openZoom}
          onSetPage={setPage}
          sectionStats={stats}
          totalOwned={totalOwned}
          total={CARDS.length}
        />
      </main>

      <footer className="bottombar">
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
          owned={owned.has(zoomCard.id)}
          location={location(zoomCard)}
          onClose={closeZoom}
          onToggle={toggle}
          onNav={navZoom}
        />
      )}

      {panelOpen && (
        <Panel
          cards={CARDS}
          owned={owned}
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

      <div className={`toast${toast ? ' show' : ''}`} role="status" aria-live="polite">
        {toast}
      </div>
    </div>
  );
}
