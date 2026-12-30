// Generuje statyczne podstrony swieto/<slug>/index.html na podstawie
// aktualnej tresci HOLIDAYS_DB wbudowanej w swieto.html.
// Analogiczne do gen_static_pages.js (imieniny), ten sam powod: strony
// osiagane przez ?id=... maja canonical wskazujacy zawsze na gole
// swieto.html, wiec Google nie traktuje ich jako unikalnej tresci.
// Generowane tu statyczne strony /swieto/<slug>/ maja wlasny, poprawny
// canonical i sa realnym celem linkowania wewnetrznego.
//
// Tryby:
//   node scripts/gen_static_swieto_pages.js                 -> pelny przebieg (wszystkie swieta)
//   node scripts/gen_static_swieto_pages.js --dry-run        -> jw. ale bez zapisu
//   node scripts/gen_static_swieto_pages.js --only=slug1,slug2
//   node scripts/gen_static_swieto_pages.js --changed-staged -> tylko swieta zmienione w
//                                                                zastawionym diffie swieto.html
//                                                                (uzywane przez hook pre-commit)

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { execSync } = require('child_process');
const { regenerateRegistry } = require('./swieto_registry');

const ROOT = path.join(__dirname, '..');

// Flaga Polski jako SVG zamiast emoji przy 4 świętach narodowych (Windows nie rysuje flag emoji — pokazuje „PL”;
// orzeł 🦅 myli się z godłem innego kraju). Ta sama grafika i lista w home_main.js (FLAG_PL) i swieto.html (holidayIcon).
const FLAG_PL_SVG = '<svg viewBox="0 0 24 16" aria-hidden="true" focusable="false" style="width:1.3em;height:.87em;vertical-align:-.1em"><rect width="24" height="16" rx="2.5" fill="#fff"/><path d="M0 8h24v5.5a2.5 2.5 0 0 1-2.5 2.5h-19A2.5 2.5 0 0 1 0 13.5z" fill="#DC143C"/><rect x=".5" y=".5" width="23" height="15" rx="2" fill="none" stroke="#000" stroke-opacity=".2"/></svg>';
const FLAG_SLUGS = new Set(['swieto-niepodleglosci', 'konstytucja-3-maja', 'dzien-flagi', 'dzien-polonii']);
const iconOf = (slug, h) => (FLAG_SLUGS.has(slug) ? FLAG_PL_SVG : (h.emoji || ''));

// --- 1. Wczytaj HOLIDAYS_DB wbudowane w swieto.html ---
function loadHolidaysDb(source) {
  const lines = source.split(/\r?\n/);
  const start = lines.findIndex(l => l.trim() === 'const HOLIDAYS_DB = {');
  if (start === -1) throw new Error('Nie znaleziono HOLIDAYS_DB w swieto.html');
  let end = -1;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i].trim() === '};') { end = i; break; }
  }
  if (end === -1) throw new Error('Nie znaleziono konca HOLIDAYS_DB');
  const src = lines.slice(start, end + 1).join('\n');
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(src + '\nthis.__DB__ = HOLIDAYS_DB;', sandbox);
  return sandbox.__DB__;
}

const htmlRaw = fs.readFileSync(path.join(ROOT, 'swieto.html'), 'utf8');
const HOLIDAYS_DB = loadHolidaysDb(htmlRaw);

function esc(s) { return String(s).replace(/"/g, '&quot;'); }

// Przycina opis do ~155 znakow (limit snippetu Google/Bing) na granicy slowa, z wielokropkiem.
function truncateDesc(str, maxLen = 155) {
  if (str.length <= maxLen) return str;
  const cut = str.slice(0, maxLen);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trim() + '…';
}

// Serializuje obiekt do <script type="application/ld+json">, escapujac "<" jako \u003c
// zeby tresc nigdy nie mogla przedwczesnie zamknac tagu <script>.
function jsonLdScript(obj) {
  return `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;
}

// --- Linkowanie wewnętrzne: dotąd tylko 126/902 świąt miało ręcznie skonfigurowane `related`,
// więc 776 stron nie linkowało do żadnej innej strony /swieto/*. Dokładamy trzy warstwy
// generowane automatycznie z danych już w HOLIDAYS_DB (analogicznie do zmiany w
// gen_static_pages.js dla /imieniny/* - diagnoza GSC 27.08.2026: 0 linków zewnętrznych +
// brak wewnętrznej sieci między stronami treściowymi):
// 1) inne święta tego samego dnia (parsowane z pola `date`), 2) sąsiedzi w tej samej
// kategorii `type` (pierścień, K najbliższych po alfabecie - żeby nie skupiać linków zawsze
// na tych samych pierwszych kilku świętach kategorii), 3) globalna nawigacja poprzednie/
// następne (pełny alfabetyczny pierścień po nazwie, jak w /imieniny/*).
const MONTH_NAMES_GEN_H = ['', 'stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];
const DATE_RE = new RegExp('^(\\d{1,2}) (' + MONTH_NAMES_GEN_H.slice(1).join('|') + ')(?: \\d{4})?$');
function parseFixedDate(dateStr) {
  if (!dateStr) return null;
  const m = dateStr.match(DATE_RE);
  if (!m) return null;
  return { day: parseInt(m[1], 10), month: MONTH_NAMES_GEN_H.indexOf(m[2]) };
}

const ALL_HOLIDAY_SLUGS = Object.keys(HOLIDAYS_DB);

// "m-d" -> [slug,...] dla świąt o stałej, parsowalnej dacie (813/902 - reszta to daty
// ruchome/przedziały, dla nich sekcja "tego dnia" po prostu się nie pojawi)
const dayMap = {};
for (const slug of ALL_HOLIDAY_SLUGS) {
  const parsed = parseFixedDate(HOLIDAYS_DB[slug].date);
  if (!parsed) continue;
  const key = `${parsed.month}-${parsed.day}`;
  (dayMap[key] = dayMap[key] || []).push(slug);
}

const TYPE_LABELS = {
  state: 'święta państwowe', religious: 'święta religijne', professional: 'święta branżowe',
  cultural: 'święta kulturalne', historical: 'rocznice historyczne', unofficial: 'święta nieoficjalne',
  local: 'święta lokalne', un: 'dni ONZ', who: 'dni WHO',
};
const typeGroups = {};
for (const slug of ALL_HOLIDAY_SLUGS) {
  const t = HOLIDAYS_DB[slug].type;
  (typeGroups[t] = typeGroups[t] || []).push(slug);
}
for (const t in typeGroups) {
  typeGroups[t].sort((a, b) => HOLIDAYS_DB[a].name.localeCompare(HOLIDAYS_DB[b].name, 'pl'));
}
const typeIndexOf = {};
for (const t in typeGroups) {
  typeGroups[t].forEach((slug, i) => { typeIndexOf[slug] = i; });
}

// Globalny alfabetyczny pierścień (po nazwie) - nawigacja poprzednie/następne
const sortedAllHolidaySlugs = [...ALL_HOLIDAY_SLUGS].sort((a, b) => HOLIDAYS_DB[a].name.localeCompare(HOLIDAYS_DB[b].name, 'pl'));
const holidayPrevNextMap = {};
sortedAllHolidaySlugs.forEach((slug, i) => {
  holidayPrevNextMap[slug] = {
    prev: sortedAllHolidaySlugs[(i - 1 + sortedAllHolidaySlugs.length) % sortedAllHolidaySlugs.length],
    next: sortedAllHolidaySlugs[(i + 1) % sortedAllHolidaySlugs.length],
  };
});

function buildTitle(h) {
  if (h.dayOff === true) return `${h.name} — kiedy wypada i czy to dzień wolny? | DaybyDay`;
  if (h.type === 'state' || h.type === 'religious') return `${h.name} — kiedy wypada? Czy to dzień wolny? | DaybyDay`;
  return `${h.name} — kiedy wypada? | DaybyDay`;
}

function buildPage(slug) {
  const h = HOLIDAYS_DB[slug];
  if (!h) return null;

  const metaDesc = truncateDesc(h.desc && h.desc[0] ? h.desc[0].replace(/<[^>]+>/g, '') : `${h.name} — ${h.date}. Historia, pochodzenie i tradycje.`);
  const descHtml = (h.desc || []).map(p => `<p>${p}</p>`).join('');
  const tradHtml = (h.traditions || []).map(t => `<li>${t}</li>`).join('');
  const relLinks = (h.related || []).map(rslug => {
    const rel = HOLIDAYS_DB[rslug];
    if (!rel) return '';
    const exists = fs.existsSync(path.join(ROOT, 'swieto', rslug));
    const href = exists ? `/swieto/${rslug}/` : `/swieto.html?id=${rslug}`;
    return `<li><a href="${href}">${iconOf(rslug, rel)} ${rel.name}</a></li>`;
  }).join('');

  const MAX_SAMEDAY = 10;
  const MAX_CATEGORY = 6;
  const parsedDate = parseFixedDate(h.date);
  const sameDaySlugs = parsedDate ? (dayMap[`${parsedDate.month}-${parsedDate.day}`] || []).filter(s => s !== slug) : [];
  const usedSlugs = new Set([slug, ...(h.related || []), ...sameDaySlugs]);

  const sameDayHtml = sameDaySlugs.length
    ? `<div class="section-label">Inne święta tego dnia</div><ul>${sameDaySlugs.slice(0, MAX_SAMEDAY).map(s => {
        const rel = HOLIDAYS_DB[s];
        return `<li><a href="/swieto/${s}/">${iconOf(s, rel)} ${rel.name}</a></li>`;
      }).join('')}</ul>`
    : '';

  const group = typeGroups[h.type] || [];
  let categoryHtml = '';
  if (group.length > 1) {
    const idx = typeIndexOf[slug];
    const picks = [];
    for (let step = 1; step <= group.length - 1 && picks.length < MAX_CATEGORY; step++) {
      const candidate = group[(idx + step) % group.length];
      if (!usedSlugs.has(candidate)) { picks.push(candidate); usedSlugs.add(candidate); }
    }
    if (picks.length) {
      categoryHtml = `<div class="section-label">Więcej: ${TYPE_LABELS[h.type] || 'powiązane święta'}</div><ul>${picks.map(s => {
        const rel = HOLIDAYS_DB[s];
        return `<li><a href="/swieto/${s}/">${iconOf(s, rel)} ${rel.name}</a></li>`;
      }).join('')}</ul>`;
    }
  }

  const pn = holidayPrevNextMap[slug];
  const prevNextNav = pn
    ? `<nav class="prevnext" aria-label="Nawigacja alfabetyczna"><a href="/swieto/${pn.prev}/">← ${HOLIDAYS_DB[pn.prev].name}</a><a href="/swieta.html">Wszystkie święta</a><a href="/swieto/${pn.next}/">${HOLIDAYS_DB[pn.next].name} →</a></nav>`
    : '';

  const pageUrl = `https://daybyday.today/swieto/${slug}/`;
  const articleLd = jsonLdScript({
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: h.name,
    description: metaDesc,
    url: pageUrl,
    inLanguage: 'pl',
    isPartOf: { '@type': 'WebSite', name: 'DaybyDay', url: 'https://daybyday.today/' },
  });
  const breadcrumbItems = [
    { name: 'DaybyDay', url: 'https://daybyday.today/' },
    { name: 'Święta', url: 'https://daybyday.today/swieta.html' },
    { name: h.name, url: pageUrl },
  ];
  const breadcrumbLd = jsonLdScript({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: breadcrumbItems.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, item: it.url })),
  });
  const breadcrumbHtml = `<nav class="breadcrumb" aria-label="breadcrumb">${breadcrumbItems.map((it, i) => i === breadcrumbItems.length - 1 ? `<span>${esc(it.name)}</span>` : `<a href="${it.url}">${esc(it.name)}</a>`).join(' › ')}</nav>`;

  return `<!DOCTYPE html>
<html lang="pl">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <!-- Statystyki dopiero po zgodzie -->
  <script src="/consent.js"></script>
  <title>${esc(buildTitle(h))}</title>
  <meta name="description" content="${esc(metaDesc)}">
  <link rel="canonical" href="${pageUrl}">
  <meta property="og:title" content="${esc(h.name)} | DaybyDay">
  <meta property="og:description" content="${esc(metaDesc)}">
  <meta property="og:site_name" content="DaybyDay">
  <meta property="og:url" content="${pageUrl}">
  <meta property="og:type" content="article">
  <meta property="og:image" content="https://daybyday.today/og-image-v5.png">
  <link rel="icon" type="image/svg+xml" href="/favicon.svg">
  ${articleLd}
  ${breadcrumbLd}
  <script>(function(){var s=localStorage.getItem('dbd-theme');var p=window.matchMedia('(prefers-color-scheme:dark)').matches;document.documentElement.setAttribute('data-theme',s||(p?'dark':'light'));})();</script>
  <style>
    :root { --bg:#F8F7F5; --text:#1A1916; --muted:#555; --muted2:#888; --border:#e5e3de; color-scheme: light dark; }
    [data-theme="dark"] { --bg:#111110; --text:#F0EDE8; --muted:#B0ACA4; --muted2:#8A8680; --border:#2C2A27; }
    html { font-size: 112%; }
    body { font-family: Georgia, serif; max-width: 680px; margin: 2rem auto; padding: 0 1rem; color: var(--text); background: var(--bg); line-height: 1.7; }
    h1 { font-size: 2rem; margin-bottom: .25rem; }
    .date { font-size: 1.1rem; color: var(--muted); margin-bottom: 1.5rem; }
    .info { display: flex; gap: 1.5rem; flex-wrap: wrap; margin-bottom: 1.5rem; font-size: .95rem; }
    .info b { display: block; font-size: .72rem; text-transform: uppercase; letter-spacing: .08em; color: var(--muted2); margin-bottom: .2rem; }
    .section-label { font-size: .75rem; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; color: var(--muted2); margin: 1.5rem 0 .5rem; }
    ul { padding-left: 1.2rem; }
    a { color: var(--text); }
    .breadcrumb { font-size: .8rem; color: var(--muted2); margin-bottom: 1rem; }
    .breadcrumb a { color: var(--muted2); }
    .breadcrumb a:hover { color: var(--text); }
    .topnav { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: 1rem 0; margin-bottom: 1.5rem; border-bottom: 1px solid var(--border); flex-wrap: wrap; }
    .topnav .nav-logo { font-weight: 700; color: var(--text); text-decoration: none; font-size: 1.05rem; flex-shrink: 0; }
    .topnav .nav-links { list-style: none; display: flex; gap: 1.1rem; margin: 0; padding: 0; flex-wrap: wrap; flex: 1; }
    .topnav .nav-links a { color: var(--muted); text-decoration: none; font-size: .85rem; }
    .topnav .nav-links a:hover { color: var(--text); }
    @media(max-width:480px){ .topnav .nav-links{gap:.6rem .9rem; font-size:.8rem;} }
    @media(max-width:480px){ .topnav{gap:.2rem 1rem; padding:.7rem 0;} .topnav .nav-links{flex-basis:100%; order:3; gap:.1rem .9rem;} }
    #themeToggle { background: none; border: 1px solid var(--border); border-radius: 8px; width: 32px; height: 32px; cursor: pointer; font-size: 14px; color: var(--muted); font-family: inherit; line-height: 1; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
    #themeToggle:hover { background: var(--border); }
    #themeToggle::before { content: ''; width: 17px; height: 17px; background: currentColor; -webkit-mask: url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z'/></svg>") center/contain no-repeat; mask: url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z'/></svg>") center/contain no-repeat; }
    [data-theme="dark"] #themeToggle::before { -webkit-mask-image: url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><circle cx='12' cy='12' r='4'/><path d='M12 2v2'/><path d='M12 20v2'/><path d='m4.93 4.93 1.41 1.41'/><path d='m17.66 17.66 1.41 1.41'/><path d='M2 12h2'/><path d='M20 12h2'/><path d='m6.34 17.66-1.41 1.41'/><path d='m19.07 4.93-1.41 1.41'/></svg>"); mask-image: url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><circle cx='12' cy='12' r='4'/><path d='M12 2v2'/><path d='M12 20v2'/><path d='m4.93 4.93 1.41 1.41'/><path d='m17.66 17.66 1.41 1.41'/><path d='M2 12h2'/><path d='M20 12h2'/><path d='m6.34 17.66-1.41 1.41'/><path d='m19.07 4.93-1.41 1.41'/></svg>"); }
    .prevnext { display: flex; justify-content: space-between; align-items: center; gap: 1rem; margin-top: 1.5rem; padding-top: 1.25rem; border-top: 1px solid var(--border); font-size: .85rem; flex-wrap: wrap; }
    .prevnext a { text-decoration: none; }
    .prevnext a:hover { text-decoration: underline; }
  </style>
</head>
<body>
  <nav class="topnav">
    <a href="/" class="nav-logo">DaybyDay</a>
    <ul class="nav-links">
      <li><a href="/">Główna</a></li>
      <li><a href="/imieniny.html">Imieniny</a></li>
      <li><a href="/swieta.html">Święta</a></li>
      <li><a href="/kalendarz-szkolny.html">Kalendarz szkolny</a></li>
      <li><a href="/kalkulatory.html">Kalkulatory</a></li>
    </ul>
    <button id="themeToggle" onclick="var d=document.documentElement,t=d.getAttribute('data-theme')==='dark'?'light':'dark';d.setAttribute('data-theme',t);localStorage.setItem('dbd-theme',t);" aria-label="Przełącz tryb ciemny/jasny" title="Tryb ciemny/jasny"></button>
  </nav>
  ${breadcrumbHtml}
  <h1${/\S{16}/.test(h.name) ? ' style="overflow-wrap:anywhere;hyphens:auto"' : ''}>${esc(h.name)} ${iconOf(slug, h)}</h1>
  <p class="date">${esc(h.date)}</p>
  <div class="info">
    <div><b>Pochodzenie</b>${esc(h.origin || '')}</div>
    <div><b>Gdzie obchodzone</b>${esc(h.observed || '')}</div>
  </div>
  <div>${descHtml}</div>
  ${tradHtml ? `<div class="section-label">Tradycje i zwyczaje</div><ul>${tradHtml}</ul>` : ''}
  ${sameDayHtml}
  ${relLinks ? `<div class="section-label">Powiązane święta</div><ul>${relLinks}</ul>` : ''}
  ${categoryHtml}
  ${prevNextNav}
  <p><a href="/swieto.html?id=${slug}">Pełne informacje →</a></p>
  <p><a href="/">← DaybyDay</a></p>
</body>
</html>
`;
}

function namesFromDiff(diffText) {
  const slugs = new Set();
  const re = /^[+-]\s*["']([a-z0-9-]+)["']:\s*\{/;
  for (const line of diffText.split('\n')) {
    if (line.startsWith('+++') || line.startsWith('---')) continue;
    const m = line.match(re);
    if (m) slugs.add(m[1]);
  }
  return [...slugs];
}

function getChangedStagedSlugs() {
  let diff;
  try {
    diff = execSync('git diff --cached -- swieto.html', { cwd: ROOT, encoding: 'utf8', maxBuffer: 1024 * 1024 * 50 });
  } catch (e) {
    diff = '';
  }
  return namesFromDiff(diff);
}

function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const onlyArg = args.find(a => a.startsWith('--only='));
  const changedStaged = args.includes('--changed-staged');
  const quiet = args.includes('--quiet');

  let candidateSlugs;
  if (changedStaged) {
    candidateSlugs = getChangedStagedSlugs();
    if (!quiet) console.log(`Wykryto ${candidateSlugs.length} zmienione święto/święta w zastawionym diffie: ${candidateSlugs.join(', ') || '(brak)'}`);
  } else if (onlyArg) {
    candidateSlugs = onlyArg.split('=')[1].split(',');
  } else {
    candidateSlugs = Object.keys(HOLIDAYS_DB);
  }

  let written = 0, unchanged = 0, skipped = 0;
  const writtenPaths = [];

  for (const slug of candidateSlugs) {
    const page = buildPage(slug);
    if (!page) { skipped++; continue; }
    const folder = path.join(ROOT, 'swieto', slug);
    if (!fs.existsSync(folder)) fs.mkdirSync(folder, { recursive: true });
    const filePath = path.join(folder, 'index.html');
    const existing = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : '';
    if (existing === page) { unchanged++; continue; }
    if (!dryRun) fs.writeFileSync(filePath, page, 'utf8');
    written++;
    writtenPaths.push(path.relative(ROOT, filePath));
  }

  // --- Zregeneruj swieto_slugs.js / swieto_names.js / sitemap-swieto.xml (skan dysku, obejmuje tez lekkie strony) ---
  let registryStats = null;
  if (!dryRun) {
    registryStats = regenerateRegistry(ROOT);
    writtenPaths.push('swieto_slugs.js', 'swieto_names.js', 'sitemap-swieto.xml');
  }

  if (!quiet) {
    console.log(`Kandydatów: ${candidateSlugs.length}`);
    console.log(`Zapisanych/zmienionych: ${written}${dryRun ? ' (DRY RUN — nic nie zapisano)' : ''}`);
    console.log(`Bez zmian: ${unchanged}`);
    console.log(`Pominiętych (brak w HOLIDAYS_DB): ${skipped}`);
    if (registryStats) console.log(`Łącznie stron statycznych /swieto/*/: ${registryStats.slugCount}`);
  }

  if (changedStaged && !dryRun && writtenPaths.length) {
    execSync('git add -- ' + writtenPaths.map(p => `"${p}"`).join(' '), { cwd: ROOT });
    if (!quiet) console.log(`Zastawiono (git add) ${writtenPaths.length} plików.`);
  }
}

main();
