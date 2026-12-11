import { useEffect, useMemo, useState } from 'react';
import type { Card, PriceData } from '../types';
import { communityPost, dupeCount, shareUrl, type Dupes } from '../lib/share';
import { renderCardsImage } from '../lib/shareImage';
import { IconClose, IconCopy, IconDownload, IconEye, IconImage, IconLink, IconShare } from './Icons';

interface Props {
  cards: Card[];
  owned: Set<string>;
  dupes: Dupes;
  prices: PriceData | null;
  name: string;
  onName: (name: string) => void;
  onCopy: (text: string, message: string) => void;
  notify: (message: string) => void;
  onClose: () => void;
}

type Img = { kind: 'missing' | 'dupes'; url: string; blob: Blob };

const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

async function nativeShare(data: ShareData) {
  try {
    await navigator.share(data);
    return true;
  } catch (e) {
    return (e as DOMException)?.name === 'AbortError'; // cancelado por la persona: no es error
  }
}

export function ShareDialog({ cards, owned, dupes, prices, name, onName, onCopy, notify, onClose }: Props) {
  const [inc, setInc] = useState({ missing: true, dupes: true, link: true, prices: false });
  const [img, setImg] = useState<Img | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const link = useMemo(() => shareUrl(owned, dupes, name), [owned, dupes, name]);
  const missing = useMemo(() => cards.filter((c) => !owned.has(c.id)), [cards, owned]);
  const extra = useMemo(() => cards.filter((c) => (dupes[c.id] ?? 0) > 0), [cards, dupes]);
  const copies = dupeCount(dupes);
  const post = useMemo(
    () =>
      communityPost({
        cards,
        owned,
        dupes,
        name,
        link: inc.link ? link : undefined,
        include: { missing: inc.missing, dupes: inc.dupes, prices: inc.prices },
        prices,
      }),
    [cards, owned, dupes, name, link, inc, prices],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  useEffect(() => () => (img ? URL.revokeObjectURL(img.url) : undefined), [img]);

  const makeImage = async (kind: Img['kind']) => {
    const list = kind === 'missing' ? missing : extra;
    setBusy('Cargando imágenes…');
    try {
      const who = name.trim() ? ` · ${name.trim()}` : '';
      const blob = await renderCardsImage(
        {
          title: kind === 'missing' ? `Busco · ${list.length} cartas` : `Tengo para cambio · ${copies}`,
          subtitle: `Pokémon TCG 30th Celebration${who} · llevo ${owned.size} de ${cards.length}`,
          cards: list,
          counts: kind === 'dupes' ? dupes : undefined,
          footer: `Generado con Binder 30th Celebration · ${new Date().toLocaleDateString('es')}`,
          accent: kind === 'missing' ? '#cf2129' : '#1d4fa8',
        },
        (d, t) => setBusy(`Cargando imágenes ${d}/${t}…`),
      );
      setImg({ kind, blob, url: URL.createObjectURL(blob) });
    } catch {
      notify('No pude generar la imagen');
    } finally {
      setBusy(null);
    }
  };

  const fileName = (k: Img['kind']) => `30th-${k === 'missing' ? 'busco' : 'para-cambio'}-${new Date().toISOString().slice(0, 10)}.jpg`;
  const download = (i: Img) => {
    const a = document.createElement('a');
    a.href = i.url;
    a.download = fileName(i.kind);
    a.click();
  };
  const shareImage = async (i: Img) => {
    const file = new File([i.blob], fileName(i.kind), { type: 'image/jpeg' });
    if (navigator.canShare?.({ files: [file] })) {
      await nativeShare({ files: [file], title: 'Pokémon TCG 30th Celebration' });
    } else download(i);
  };

  return (
    <div className="panel-backdrop" onClick={onClose} role="presentation">
      <aside className="panel share" role="dialog" aria-label="Compartir" onClick={(e) => e.stopPropagation()}>
        <header className="panel-head">
          <div>
            <span className="panel-kicker">Compartir</span>
            <h2>Mostrá tu binder</h2>
            <span className="panel-sub">
              Faltan {missing.length} · {copies} {copies === 1 ? 'repetida' : 'repetidas'} para cambio
            </span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar">
            <IconClose />
          </button>
        </header>

        <section className="panel-sec">
          <label className="field">
            <span>Tu nombre o alias (aparece en el link, la publicación y la imagen)</span>
            <input
              className="text-input"
              value={name}
              maxLength={40}
              placeholder="p. ej. Juan · Rosario"
              onChange={(e) => onName(e.target.value)}
            />
          </label>
        </section>

        <section className="panel-sec">
          <h3>
            <IconLink width={18} height={18} /> Link de tu binder
          </h3>
          <p className="muted small">
            Quien lo abra ve tu binder tal cual, con tus faltantes y repetidas, en modo sólo lectura (no toca su propio progreso) y
            puede compararlo con el suyo. También sirve para pasar tu colección al celular: abrilo ahí y tocá <b>Guardar</b>. El link es
            una foto de este momento: si marcás cartas nuevas, copiá el link otra vez.
          </p>
          <p className="share-warn small">
            Mandá <b>este</b> link, no la dirección de la barra del navegador: tu colección viaja dentro del link (la parte después de{' '}
            <code>#</code>).
          </p>
          <input className="text-input mono" readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label="Link" />
          <div className="row">
            <button type="button" className="btn small accent" onClick={() => onCopy(link, 'Link copiado')}>
              <IconCopy width={16} height={16} /> Copiar link
            </button>
            {canShare && (
              <button
                type="button"
                className="btn small"
                onClick={() => nativeShare({ title: 'Mi binder 30th Celebration', url: link })}
              >
                <IconShare width={16} height={16} /> Compartir…
              </button>
            )}
            <a className="btn small" href={link} target="_blank" rel="noopener">
              <IconEye width={16} height={16} /> Ver cómo se ve
            </a>
          </div>
        </section>

        <section className="panel-sec">
          <h3>Publicación para grupos</h3>
          <p className="muted small">Texto listo para pegar en WhatsApp, Discord, Facebook o Reddit.</p>
          <div className="checks">
            <label>
              <input type="checkbox" checked={inc.missing} onChange={(e) => setInc({ ...inc, missing: e.target.checked })} /> Busco
            </label>
            <label>
              <input type="checkbox" checked={inc.dupes} onChange={(e) => setInc({ ...inc, dupes: e.target.checked })} /> Tengo para
              cambio
            </label>
            <label>
              <input type="checkbox" checked={inc.link} onChange={(e) => setInc({ ...inc, link: e.target.checked })} /> Link del binder
            </label>
            {prices && (
              <label>
                <input type="checkbox" checked={inc.prices} onChange={(e) => setInc({ ...inc, prices: e.target.checked })} /> Precios en
                repetidas
              </label>
            )}
          </div>
          <textarea className="text-input post" readOnly value={post} rows={9} aria-label="Publicación" />
          <div className="row">
            <button type="button" className="btn small accent" onClick={() => onCopy(post, 'Publicación copiada')}>
              <IconCopy width={16} height={16} /> Copiar texto
            </button>
            {canShare && (
              <button type="button" className="btn small" onClick={() => nativeShare({ text: post })}>
                <IconShare width={16} height={16} /> Compartir…
              </button>
            )}
          </div>
          {inc.dupes && copies === 0 && (
            <p className="muted small">Todavía no cargaste repetidas: abrí una carta y usá − / + en “Repetidas”.</p>
          )}
        </section>

        <section className="panel-sec">
          <h3>
            <IconImage width={18} height={18} /> Imagen con las cartas
          </h3>
          <p className="muted small">Una imagen con las cartas y sus números, ideal para historias o grupos.</p>
          <div className="row">
            <button type="button" className="btn small" disabled={!!busy || missing.length === 0} onClick={() => makeImage('missing')}>
              Busco ({missing.length})
            </button>
            <button type="button" className="btn small" disabled={!!busy || extra.length === 0} onClick={() => makeImage('dupes')}>
              Para cambio ({copies})
            </button>
          </div>
          {busy && <p className="muted small">{busy}</p>}
          {img && !busy && (
            <div className="img-preview">
              <img src={img.url} alt={img.kind === 'missing' ? 'Imagen de cartas que busco' : 'Imagen de cartas para cambio'} />
              <div className="row">
                <button type="button" className="btn small accent" onClick={() => download(img)}>
                  <IconDownload width={16} height={16} /> Descargar
                </button>
                {canShare && (
                  <button type="button" className="btn small" onClick={() => shareImage(img)}>
                    <IconShare width={16} height={16} /> Compartir…
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      </aside>
    </div>
  );
}
