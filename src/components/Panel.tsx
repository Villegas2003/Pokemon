import { useRef, useState } from 'react';
import type { Card, PriceData, Section } from '../types';
import { fmtUsd, priceText, sumUsd, updatedText } from '../lib/prices';
import { IconClose, IconCopy, IconDownload, IconShare, IconSwap, IconTrash, IconUpload } from './Icons';
import type { Dupes } from '../lib/share';
import { POCKET_OPTIONS, SECTION_HINT, SECTION_LABEL, SECTIONS, type PocketOption } from '../lib/labels';

export type Theme = 'auto' | 'light' | 'dark';

interface Props {
  cards: Card[];
  owned: Set<string>;
  stats: Record<Section, { owned: number; total: number }>;
  pockets: PocketOption;
  theme: Theme;
  onPockets: (p: PocketOption) => void;
  onTheme: (t: Theme) => void;
  onJump: (card: Card) => void;
  onExport: () => void;
  onImport: (file: File) => void;
  onReset: () => void;
  onCopy: (text: string) => void;
  onClose: () => void;
  dupes: Dupes;
  onShare?: () => void;
  /** Binder compartido de otra persona. */
  readOnly?: boolean;
  ownerName?: string;
  /** En sólo lectura: tu propia colección, para ver cambios posibles. */
  mine?: { owned: Set<string>; dupes: Dupes };
  prices: PriceData | null;
  showPrices: boolean;
  onShowPrices: (v: boolean) => void;
}

export function missingText(cards: Card[], owned: Set<string>) {
  const miss = cards.filter((c) => !owned.has(c.id));
  const lines = [`Faltantes — Pokémon TCG 30th Celebration (${miss.length} de ${cards.length})`, ''];
  for (const s of SECTIONS) {
    const list = miss.filter((c) => c.section === s);
    if (!list.length) continue;
    lines.push(`${SECTION_LABEL[s]} (${list.length}):`);
    for (const c of list) lines.push(`  ${c.printedNumber}${c.altNumber ? ` [${c.altNumber}]` : ''} ${c.name}`);
    lines.push('');
  }
  if (!miss.length) lines.push('¡No falta ninguna! 🎉');
  return lines.join('\n').trimEnd();
}

export function Panel(p: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [prefetch, setPrefetch] = useState<{ done: number; total: number } | null>(null);
  const totalOwned = SECTIONS.reduce((a, s) => a + p.stats[s].owned, 0);
  const total = p.cards.length;
  const missing = p.cards.filter((c) => !p.owned.has(c.id));
  const extra = p.cards.filter((c) => (p.dupes[c.id] ?? 0) > 0);
  const copies = extra.reduce((a, c) => a + p.dupes[c.id], 0);
  // Cambios posibles con el binder que estás viendo.
  const canGive = p.mine ? p.cards.filter((c) => (p.dupes[c.id] ?? 0) > 0 && !p.mine!.owned.has(c.id)) : [];
  const canGet = p.mine ? p.cards.filter((c) => (p.mine!.dupes[c.id] ?? 0) > 0 && !p.owned.has(c.id)) : [];
  const who = p.ownerName || 'esta persona';
  // Valor de mercado (TCGplayer, USD)
  const ids = p.cards.map((c) => c.id);
  const vOwned = sumUsd(ids.filter((id) => p.owned.has(id)), p.prices);
  const vMissing = sumUsd(ids.filter((id) => !p.owned.has(id)), p.prices);
  const vDupes = sumUsd(extra.map((c) => c.id), p.prices, (id) => p.dupes[id] ?? 0);
  const vAll = sumUsd(ids, p.prices);
  const top = p.prices
    ? [...p.cards].filter((c) => p.prices!.cards[c.id]?.usd).sort((a, b) => p.prices!.cards[b.id].usd! - p.prices!.cards[a.id].usd!).slice(0, 10)
    : [];

  const prefetchAll = async () => {
    const urls = p.cards.flatMap((c) => (c.imageSmall ? [c.imageSmall] : []));
    setPrefetch({ done: 0, total: urls.length });
    let done = 0;
    const queue = [...urls];
    const worker = async () => {
      for (let u = queue.shift(); u; u = queue.shift()) {
        try {
          await fetch(u, { mode: 'cors', credentials: 'omit' });
        } catch {
          /* seguimos */
        }
        setPrefetch({ done: ++done, total: urls.length });
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
  };

  return (
    <div className="panel-backdrop" onClick={p.onClose} role="presentation">
      <aside className="panel" role="dialog" aria-label="Progreso y ajustes" onClick={(e) => e.stopPropagation()}>
        <header className="panel-head">
          <div>
            <span className="panel-kicker">{p.readOnly ? `Colección de ${p.ownerName || 'otra persona'}` : 'Tu colección'}</span>
            <h2>
              {Math.round((totalOwned / total) * 100)}%<small> completo</small>
            </h2>
            <span className="panel-sub">
              {totalOwned} de {total} cartas · faltan {total - totalOwned}
            </span>
          </div>
          <button type="button" className="icon-btn" onClick={p.onClose} aria-label="Cerrar panel">
            <IconClose />
          </button>
        </header>

        {p.onShare && (
          <section className="panel-sec">
            <button type="button" className="btn accent wide" onClick={p.onShare}>
              <IconShare width={17} height={17} /> Compartir: link, publicación e imagen
            </button>
          </section>
        )}

        {p.mine && (
          <section className="panel-sec">
            <h3>
              <IconSwap width={18} height={18} /> Cambios posibles
            </h3>
            <TradeList title={`Te puede dar (${canGive.length})`} hint={`Repetidas de ${who} que a vos te faltan`} list={canGive} dupes={p.dupes} onJump={p.onJump} />
            <TradeList title={`Le podés dar (${canGet.length})`} hint={`Tus repetidas que a ${who} le faltan`} list={canGet} dupes={p.mine.dupes} onJump={p.onJump} />
          </section>
        )}

        <section className="panel-sec">
          <Bar label="Total" hint="" owned={totalOwned} total={total} big />
          {SECTIONS.map((s) => (
            <Bar key={s} label={SECTION_LABEL[s]} hint={SECTION_HINT[s]} owned={p.stats[s].owned} total={p.stats[s].total} />
          ))}
        </section>

        {p.prices && (
          <section className="panel-sec">
            <div className="sec-title">
              <h3>Valor de mercado</h3>
              <small className="muted">TCGplayer · {updatedText(p.prices)}</small>
            </div>
            <div className="value-grid">
              <div className="value-card main">
                <span>{p.readOnly ? 'Su colección' : 'Tu colección'}</span>
                <b>{fmtUsd(vOwned.total)}</b>
                <small className="muted">{vOwned.priced} cartas</small>
              </div>
              <div className="value-card">
                <span>{p.readOnly ? 'Le falta' : 'Te falta'}</span>
                <b>{fmtUsd(vMissing.total)}</b>
                <small className="muted">{vMissing.priced} cartas</small>
              </div>
              <div className="value-card">
                <span>Repetidas</span>
                <b>{fmtUsd(vDupes.total)}</b>
                <small className="muted">
                  {copies} {copies === 1 ? 'copia' : 'copias'}
                </small>
              </div>
              <div className="value-card">
                <span>Set completo</span>
                <b>{fmtUsd(vAll.total)}</b>
                <small className="muted">{vAll.priced} cartas</small>
              </div>
            </div>
            <details className="missing-group">
              <summary>Las más caras</summary>
              <ul>
                {top.map((c) => (
                  <li key={c.id}>
                    <button type="button" onClick={() => p.onJump(c)} title="Ir a la página">
                      <span className={`r-own${p.owned.has(c.id) ? ' yes' : ''}`}>{p.owned.has(c.id) ? '✓' : '·'}</span>
                      <span className="r-num">{c.printedNumber}</span> {c.name}
                      <b className="qty">{priceText(p.prices!.cards[c.id])}</b>
                    </button>
                  </li>
                ))}
              </ul>
            </details>
            {vAll.unpriced > 0 && (
              <p className="muted small">
                {vAll.unpriced} cartas no figuran en TCGplayer (las energías y algunas secretas): no suman al total y en la carta se
                muestra su precio de Cardmarket en euros.
              </p>
            )}
          </section>
        )}

        <section className="panel-sec">
          <div className="sec-title">
            <h3>Faltantes ({missing.length})</h3>
            <button type="button" className="btn small accent" onClick={() => p.onCopy(missingText(p.cards, p.owned))}>
              <IconCopy width={16} height={16} /> Copiar lista
            </button>
          </div>
          {missing.length === 0 ? (
            <p className="muted">¡Completaste el binder! 🎉</p>
          ) : (
            SECTIONS.map((s) => {
              const list = missing.filter((c) => c.section === s);
              if (!list.length) return null;
              return (
                <details key={s} className="missing-group" open={list.length <= 12}>
                  <summary>
                    {SECTION_LABEL[s]} <span className="muted">({list.length})</span>
                  </summary>
                  <ul>
                    {list.map((c) => (
                      <li key={c.id}>
                        <button type="button" onClick={() => p.onJump(c)} title="Ir a la página">
                          <span className="r-num">{c.printedNumber}</span> {c.name}
                          {c.altNumber && <small className="muted"> · {c.altNumber}</small>}
                        </button>
                      </li>
                    ))}
                  </ul>
                </details>
              );
            })
          )}
        </section>

        <section className="panel-sec">
          <div className="sec-title">
            <h3>Repetidas ({copies})</h3>
          </div>
          {extra.length === 0 ? (
            <p className="muted small">
              {p.readOnly ? 'No cargó repetidas.' : 'Abrí una carta (lupa o mantener apretado) y sumá copias con + en “Repetidas”.'}
            </p>
          ) : (
            <ul className="dupe-list">
              {extra.map((c) => (
                <li key={c.id}>
                  <button type="button" onClick={() => p.onJump(c)} title="Ir a la página">
                    <span className="r-num">{c.printedNumber}</span> {c.name}
                    <b className="qty">×{p.dupes[c.id]}</b>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="panel-sec">
          <h3>Ajustes</h3>
          <div className="field">
            <span>Bolsillos por página</span>
            <div className="seg">
              {POCKET_OPTIONS.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  className={p.pockets === o.value ? 'on' : ''}
                  onClick={() => p.onPockets(o.value)}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <span>Tema</span>
            <div className="seg">
              {(['auto', 'light', 'dark'] as Theme[]).map((t) => (
                <button key={t} type="button" className={p.theme === t ? 'on' : ''} onClick={() => p.onTheme(t)}>
                  {t === 'auto' ? 'Automático' : t === 'light' ? 'Claro' : 'Oscuro'}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <span>Precios en el binder</span>
            <div className="seg">
              <button type="button" className={p.showPrices ? 'on' : ''} onClick={() => p.onShowPrices(true)}>
                Mostrar
              </button>
              <button type="button" className={!p.showPrices ? 'on' : ''} onClick={() => p.onShowPrices(false)}>
                Ocultar
              </button>
            </div>
          </div>
          <div className="field">
            <span>Imágenes sin conexión</span>
            <button type="button" className="btn small" onClick={prefetchAll} disabled={!!prefetch && prefetch.done < prefetch.total}>
              {prefetch
                ? prefetch.done < prefetch.total
                  ? `Descargando ${prefetch.done}/${prefetch.total}…`
                  : `✓ ${prefetch.total} imágenes en caché`
                : 'Precargar todas'}
            </button>
          </div>
        </section>

        {!p.readOnly && <section className="panel-sec">
          <h3>Respaldo</h3>
          <p className="muted small">
            El progreso (y las repetidas) se guarda sólo en este navegador. Exportá un JSON para pasarlo a otro dispositivo.
          </p>
          <div className="row">
            <button type="button" className="btn small" onClick={p.onExport}>
              <IconDownload width={16} height={16} /> Exportar JSON
            </button>
            <button type="button" className="btn small" onClick={() => fileRef.current?.click()}>
              <IconUpload width={16} height={16} /> Importar JSON
            </button>
            <button type="button" className="btn small danger" onClick={p.onReset}>
              <IconTrash width={16} height={16} /> Borrar todo
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) p.onImport(f);
                e.target.value = '';
              }}
            />
          </div>
        </section>}

        <footer className="panel-foot muted small">
          Imágenes: Pokémon TCG API y TCGdex (images.scrydex.com). Precios: TCGplayer (market price, USD) y Cardmarket (EUR)
          vía TCGdex, actualizados una vez por día; son orientativos. Atajos: ←/→ páginas · Ctrl+Z deshacer · Esc cerrar.
        </footer>
      </aside>
    </div>
  );
}

function Bar({ label, hint, owned, total, big }: { label: string; hint: string; owned: number; total: number; big?: boolean }) {
  const pct = total ? (owned / total) * 100 : 0;
  return (
    <div className={`bar${big ? ' big' : ''}${owned === total ? ' done' : ''}`}>
      <div className="bar-top">
        <span>
          {label} {hint && <small className="muted">{hint}</small>}
        </span>
        <b>
          {owned}/{total}
        </b>
      </div>
      <div className="bar-track">
        <div className="bar-fill" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function TradeList({ title, hint, list, dupes, onJump }: { title: string; hint: string; list: Card[]; dupes: Dupes; onJump: (c: Card) => void }) {
  return (
    <details className="missing-group" open={list.length > 0 && list.length <= 12}>
      <summary>
        {title} <small className="muted">· {hint}</small>
      </summary>
      {list.length === 0 ? (
        <p className="muted small">Ninguna por ahora.</p>
      ) : (
        <ul>
          {list.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => onJump(c)} title="Ir a la página">
                <span className="r-num">{c.printedNumber}</span> {c.name}
                {dupes[c.id] > 1 && <b className="qty">×{dupes[c.id]}</b>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
