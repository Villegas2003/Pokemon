# Binder 30th Celebration

App web local para ordenar el binder de Pokémon TCG **30th Celebration** (inglés, 16/09/2026):
216 bolsillos (199 del set + 17 promos) con la imagen real de cada carta, progreso, faltantes y respaldo.

## Correr

```bash
npm install
npm run dev
```

Abrí http://localhost:5173. Para usarla desde el celular en la misma red Wi-Fi:

```bash
npm run dev -- --host
```

y abrí en el celular la dirección `Network:` que muestra la terminal (p. ej. `http://192.168.0.10:5173`).
Por esa vía (http sin localhost) el navegador no activa el service worker, pero igual guarda
las imágenes en su caché normal (el servidor las marca como cacheables por 1 año).

## Orden del binder (216)

| Sección | Cartas | Notas |
|---|---|---|
| Pikachu rare | 023–052 (30) | van primero en el binder; numeradas también 01/30–30/30 |
| Set principal | 001–022 y 053–128 (98) | |
| Secretas | 129–158 | IR, SIR y Futuristic Rare (157 Mewtwo ex, 158 Mew ex) |
| Mew RGB rare | R, G, B | |
| Classic Collection | 01/30–30/30 | orden oficial de TCGdex; se muestra también el número original |
| Energías básicas foil | 8 | **placeholder**: no figuran en ninguna API pública |
| Promos 30 aniversario | MEP 094–110 (17) | Black Star Promos con el sello de los 30 años (incluye 104 Mewtwo y 105 Mew) |

## Datos de las cartas

`src/data/cards.json` ya viene generado. Para regenerarlo:

```bash
npm run cards
```

El script `scripts/build-cardlist.ts` prueba, por carta, en este orden:

1. **Pokémon TCG API v2** (`me55` y `me55c`) → `images.small` / `images.large` (servidas por images.scrydex.com).
2. **TCGdex** (`30th`, `30th-c`) → `…/low.webp` / `…/high.webp`. También aporta el orden 01–30 de la Classic Collection.
3. **Patrón de URL** `images.pokemoncard.io/images/me55/me55-{n}.png`: sólo se usa si 3 de 4 URLs de prueba devuelven una imagen (hoy responde con un desafío de Cloudflare, así que queda descartado).
4. **Placeholder** con número, nombre y color del tipo.

Las promos (MEP 094–110) no están en la Pokémon TCG API: el nombre y el tipo salen de TCGdex (set `mep`)
y la imagen de `images.scrydex.com/pokemon/mep-{n}`, verificada carta por carta.

Clave opcional de la Pokémon TCG API: copiá `.env.example` a `.env` y completá `POKEMONTCG_API_KEY`.
La API a veces devuelve HTTP 500: el script reintenta y, si falla, usa TCGdex.

Los ids guardados (`30c-023`, `30cc-01`, `energy-fire`, `promo-104`…) no dependen de la fuente, así que regenerar no borra tu progreso.

## Uso

- **Click / tap** en una carta: marcar o desmarcar.
- **Mantener apretado** o la **lupa** 🔍: ver la carta grande (←/→ para recorrer).
- **✓ Página**: marca la página completa (si ya está completa, la desmarca).
- **↶ / Ctrl+Z**: deshacer (últimos 50 cambios).
- **Buscador** (o `/`): nombre (`pikachu`, `mew ex`) o número (`25`, `023/128`, `01/30`, `R`, `MEP 104`); salta a la página y resalta la carta.
- **←/→**, PageUp/PageDown, Inicio/Fin, flechas ‹ › o deslizar: cambiar de página.
- **Progreso**: avance total y por sección, lista de faltantes (con *Copiar lista*), bolsillos por página (4, 9, 12, 16), tema, precarga de imágenes y respaldo JSON.

Cada página indica `Pág. N · hoja X frente/reverso`: la página 1 es el frente de la hoja 1 (lado derecho al abrir la tapa), la 2 es su reverso, y así.

El progreso se guarda en `localStorage` de cada navegador: usá **Exportar/Importar JSON** para pasarlo entre dispositivos.

## Publicar en GitHub Pages

1. Creá un repo en GitHub y subí esta carpeta a la rama `main`.
2. En el repo: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. El workflow `.github/workflows/deploy.yml` compila y publica en cada push. La URL queda en `https://<usuario>.github.io/<repo>/`.

Sobre "solo para mí": un sitio de GitHub Pages es **público** para quien tenga la URL, aunque el repo sea privado
(Pages desde repos privados requiere GitHub Pro; el control de acceso real sólo existe en GitHub Enterprise Cloud).
Lo que sí queda privado es tu progreso: vive en el `localStorage` de tu navegador y nunca se sube a ningún lado.
