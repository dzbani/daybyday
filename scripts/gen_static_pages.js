// Generuje statyczne podstrony imieniny/<slug>/index.html na podstawie
// aktualnej treści name_descriptions_rich.js + dat z imieniny.html.
//
// Tryby:
//   node scripts/gen_static_pages.js                    -> pełny przebieg (wszystkie imiona)
//   node scripts/gen_static_pages.js --dry-run           -> jw. ale bez zapisu
//   node scripts/gen_static_pages.js --only=Imie1,Imie2  -> tylko wskazane imiona
//   node scripts/gen_static_pages.js --changed-staged    -> tylko imiona, których wpis
//                                                            zmienił się w zastawionym (staged)
//                                                            diffie name_descriptions_rich.js
//                                                            (używane przez hook pre-commit)

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { execSync } = require('child_process');

const ROOT = path.join(__dirname, '..');

// --- 0. Wczytaj NAME_GENITIVE (dopelniacz, uzupelniany partiami - fallback: mianownik) ---
let genitiveRaw = fs.readFileSync(path.join(ROOT, 'name_genitive.js'), 'utf8').replace(/^﻿/, '');
const genitiveSandbox = {};
vm.createContext(genitiveSandbox);
vm.runInContext(genitiveRaw + '\nthis.__RESULT__ = NAME_GENITIVE;', genitiveSandbox);
const NAME_GENITIVE = genitiveSandbox.__RESULT__;

// --- 1. Wczytaj NAME_DESCRIPTIONS_RICH ---
let richRaw = fs.readFileSync(path.join(ROOT, 'name_descriptions_rich.js'), 'utf8').replace(/^﻿/, '');
const richSandbox = {};
vm.createContext(richSandbox);
vm.runInContext(richRaw + '\nthis.__RESULT__ = NAME_DESCRIPTIONS_RICH;', richSandbox);
const RICH = richSandbox.__RESULT__;

// --- 1a. Zdrobnienia (sekcja Zdrobnienia w RICH) + ich dopełniacze, do fraz typu "imieniny Tomka" ---
// Zdrobnienie w tytule/nagłówku dostaje tylko jedna strona: najpopularniejsze imię, które je podaje
// (Tomek -> Tomasz, nie Tomir/Tomisław; Aga -> Agnieszka). Reguły odmiany i filtr form: scripts/name_forms.js.
const { dimGenitive, parseDiminutives, buildDimOwners } = require('./name_forms.js');
const popSandbox = {};
vm.createContext(popSandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'name_popularity.js'), 'utf8').replace(/^﻿/, '') + '\nthis.__RESULT__ = NAME_POPULARITY;', popSandbox);
const NAME_POPULARITY = popSandbox.__RESULT__;
const dimPrimary = {};
for (const [form, owners] of Object.entries(buildDimOwners(RICH))) {
  dimPrimary[form] = owners.slice().sort((a, b) => (NAME_POPULARITY[b] || 0) - (NAME_POPULARITY[a] || 0) || a.localeCompare(b, 'pl'))[0];
}
// --- 1a'. Blok "Ile osób nosi imię X?" (liczba nosicieli + miejsce w rankingu wg PESEL) dla POP_BLOCK_TOP najpopularniejszych imion ---
// Ta sama informacja jest w wyszukiwarce imion (imieniny.html: "Popularność: imię X nosi N osób"), ale tam dopisuje ją skrypt w
// przeglądarce; strony statyczne (to je indeksuje Google) jej nie miały, a kalbi i kalendarzswiat podają ją w HTML.
// Ranking jak w imieniny.html (getNameRank): miejsce na liście żeńskiej/męskiej wg liczby nosicieli, lepsze z dwóch; ranga ukryta
// przy remisie > TIE_THRESHOLD imion (dla top 100 nie zachodzi). Zakres zmienia stała POP_BLOCK_TOP.
const POP_BLOCK_TOP = 100;
const TIE_THRESHOLD = 15;
const genderSandbox = {};
vm.createContext(genderSandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'name_popularity_gender.js'), 'utf8').replace(/^﻿/, '') + '\nthis.__F__ = NAME_POPULARITY_FEMALE; this.__M__ = NAME_POPULARITY_MALE;', genderSandbox);
function buildRankMap(src) {
  const entries = Object.entries(src), counts = {}, rank = {}, tie = {};
  entries.forEach(([n, v], i) => { rank[n] = i + 1; counts[v] = (counts[v] || 0) + 1; });
  entries.forEach(([n, v]) => { tie[n] = counts[v]; });
  return { rank, tie };
}
const RANK_F = buildRankMap(genderSandbox.__F__), RANK_M = buildRankMap(genderSandbox.__M__);
function genderRank(name) {
  const rf = RANK_F.rank[name] || Infinity, rm = RANK_M.rank[name] || Infinity;
  if (rf === Infinity && rm === Infinity) return null;
  const female = rf <= rm;
  if ((female ? RANK_F.tie[name] : RANK_M.tie[name]) > TIE_THRESHOLD) return null;
  return { rank: female ? rf : rm, gender: female ? 'żeńskich' : 'męskich' };
}
const POP_TOP = new Set(Object.entries(NAME_POPULARITY).sort((a, b) => b[1] - a[1]).slice(0, POP_BLOCK_TOP).map(e => e[0]));

// --- 1a''. Linia „Wspomnienia patronów opisanych poniżej: 29 czerwca (św. Piotr Apostoł), …” dla POP_TOP (19.11.2026) ---
// Dla imion z wieloma datami (Piotr ma ich 63) sama lista dat nie mówi, która za czym stoi. Linia powtarza daty patronów, którzy są
// już opisani niżej na stronie (sekcja patronów z NAME_DESCRIPTIONS_RICH albo NAME_DB.patron), więc nie dodaje nowych faktów
// ani nie wskazuje „głównej” daty. Pierwszych PATRON_DATES_MAX patronów, w kolejności z opisu.
// „Najbardziej znana data imienin” — ręcznie zweryfikowana lista (19.11.2026, plik roboczy glowne_daty_imienin_do_wdrozenia.txt).
// Każda data jest w bazie dat imienia i w tradycyjnych kalendarzach; podstawa to duże święto kościelne albo opisany zwyczaj.
// Celowo „najbardziej znana”, nie „najczęściej obchodzona” (tego nie da się zmierzyć). Imiona bez wpisu (np. Krystyna — dwie
// równorzędne daty, Bożena) nie mają tej linii. Zofia 15.05 to zwyczaj ludowy (zimna Zośka), nie wspomnienie patronki.
const MAIN_DATE = {
  Agnieszka: ['21 stycznia', 'wspomnienie św. Agnieszki Rzymianki'],
  Józef: ['19 marca', 'uroczystość św. Józefa, Oblubieńca NMP'],
  Zofia: ['15 maja', 'tzw. zimna Zośka, zwyczaj ludowy'],
  Jan: ['24 czerwca', 'uroczystość Narodzenia św. Jana Chrzciciela, noc świętojańska'],
  Piotr: ['29 czerwca', 'uroczystość Świętych Apostołów Piotra i Pawła'],
  Paweł: ['29 czerwca', 'uroczystość Świętych Apostołów Piotra i Pawła'],
  Krzysztof: ['25 lipca', 'dzień św. Krzysztofa, patrona kierowców'],
  Anna: ['26 lipca', 'wspomnienie św. Anny, matki Maryi'],
  Michał: ['29 września', 'święto Archaniołów, w tym św. Michała'],
  Marcin: ['11 listopada', 'wspomnienie św. Marcina z Tours'],
  Katarzyna: ['25 listopada', 'wspomnienie św. Katarzyny Aleksandryjskiej, Katarzynki'],
  Andrzej: ['30 listopada', 'święto św. Andrzeja Apostoła; Andrzejki przypadają dzień wcześniej, 29 listopada wieczorem'],
  Barbara: ['4 grudnia', 'wspomnienie św. Barbary, Barbórka'],
  Mikołaj: ['6 grudnia', 'wspomnienie św. Mikołaja, Mikołajki'],
  Adam: ['24 grudnia', 'Wigilia, w polskiej tradycji dzień Adama i Ewy'],
  Ewa: ['24 grudnia', 'Wigilia, w polskiej tradycji dzień Adama i Ewy'],
  Sylwester: ['31 grudnia', 'wspomnienie św. Sylwestra I, papieża'],
  // Partia 2 (19.11.2026): święta liturgiczne apostoła/ewangelisty/Marii Magdaleny; data jest w bazie imienia.
  Jakub: ['25 lipca', 'święto św. Jakuba Apostoła'],
  Magdalena: ['22 lipca', 'święto św. Marii Magdaleny'],
  Łukasz: ['18 października', 'święto św. Łukasza Ewangelisty'],
};
// Imiona z >= 10 tys. nosicieli, które mają DOKŁADNIE JEDNĄ datę potwierdzoną jednocześnie w obu tradycyjnych kalendarzach
// (Wikipedia „Imieniny – <miesiąc>” + imieniny.rky.pl; migawka scripts/imieniny_tradycyjne_zrodla.json) dostają linię
// „Data podawana zarówno w Wikipedii, jak i w kalendarzu imieniny.rky.pl”. Mechaniczne i weryfikowalne (bez oceny „która najbardziej znana”).
// Nie dotyczy imion z ręcznego słownika MAIN_DATE. Imię może mieć dodatkowe daty znane tylko z jednego źródła.
const TRAD_SRC = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts', 'imieniny_tradycyjne_zrodla.json'), 'utf8').replace(/^﻿/, '')).dni;
const TRAD_MIN_CARRIERS = 10000;
const PATRON_DATES_MAX = 4;
const PD_MONTHS = '(?:stycznia|lutego|marca|kwietnia|maja|czerwca|lipca|sierpnia|września|października|listopada|grudnia)';
const PD_DATE_RE = new RegExp('\\b(\\d{1,2}) ' + PD_MONTHS, 'g');
const pdShort = n => n.replace(/^Święty\s+/, 'św. ').replace(/^Święta\s+/, 'św. ').replace(/^Święci\s+/, 'św. ')
  .replace(/^Błogosławiony\s+/, 'bł. ').replace(/^Błogosławiona\s+/, 'bł. ').replace(/<[^>]+>/g, '').trim();
function patronDatesLine(name, rich, dbEntry) {
  let items = [];
  if (rich) {
    const h = rich.search(/<h3>(Świę|Patron)/);
    if (h >= 0) {
      const re = new RegExp('<strong>([^<]{3,90})</strong>\\s*\\(([^)]*' + PD_MONTHS + '[^)]*)\\)', 'g');
      let m;
      while ((m = re.exec(rich.slice(h)))) {
        const ds = [...m[2].matchAll(PD_DATE_RE)].map(x => x[0]);
        if (ds.length) items.push({ who: pdShort(m[1]), dates: ds });
      }
    }
  }
  if (!items.length && dbEntry && dbEntry.patron) {
    for (const part of dbEntry.patron.split(';')) {
      const ds = [...part.matchAll(PD_DATE_RE)].map(x => x[0]);
      if (ds.length) items.push({ who: pdShort(part.split(/[,(]/)[0].trim()), dates: [ds[ds.length - 1]] });
    }
  }
  if (!items.length) return '';
  return items.slice(0, PATRON_DATES_MAX).map(i => `${i.dates.join(', ')} (${i.who})`).join(', ');
}
const MAIN_DIM = require('./name_main_diminutive.js');
const joinPl = a =>a.length > 1 ? a.slice(0, -1).join(', ') + ' i ' + a[a.length - 1] : a[0];

// --- 1b. Wczytaj NAME_TRENDS (nadania noworodkom 2000-2025, dane.gov.pl) ---
let trendsRaw = fs.readFileSync(path.join(ROOT, 'name_trends.js'), 'utf8').replace(/^﻿/, '');
const trendsSandbox = {};
vm.createContext(trendsSandbox);
vm.runInContext(trendsRaw + '\nthis.__RESULT__ = NAME_TRENDS;', trendsSandbox);
const NAME_TRENDS = trendsSandbox.__RESULT__;

// --- 2. Wczytaj tablicę NAMES wbudowaną w imieniny.html ---
const htmlRaw = fs.readFileSync(path.join(ROOT, 'imieniny.html'), 'utf8');
const namesMatch = htmlRaw.match(/const NAMES=\r?\n(\[[\s\S]*?\r?\n\]);/);
if (!namesMatch) throw new Error('Nie znaleziono tablicy NAMES w imieniny.html');
const NAMES = eval(namesMatch[1]);

// --- 3. Wczytaj NAME_DB (dane o patronach dla starszych ~300 imion) ---
const htmlLines = htmlRaw.split(/\r?\n/);
const dbStart = htmlLines.findIndex(l => l.trim() === 'const NAME_DB = {');
if (dbStart === -1) throw new Error('Nie znaleziono NAME_DB w imieniny.html');
let dbEnd = -1;
for (let i = dbStart + 1; i < htmlLines.length; i++) {
  if (htmlLines[i].trim() === '};') { dbEnd = i; break; }
}
if (dbEnd === -1) throw new Error('Nie znaleziono końca NAME_DB');
const dbSrc = htmlLines.slice(dbStart, dbEnd + 1).join('\n');
const dbSandbox = {};
vm.createContext(dbSandbox);
vm.runInContext(dbSrc + '\nthis.__DB__ = NAME_DB;', dbSandbox);
const NAME_DB = dbSandbox.__DB__;

// --- 4. Zbuduj mapę: imię -> lista dat {m,d} ---
const dateMap = {};
for (const [m, d, names] of NAMES) {
  for (const n of names) {
    (dateMap[n] = dateMap[n] || []).push({ m, d });
  }
}

// --- 4b. Zbuduj mapę odwrotną: "m-d" -> lista imion obchodzonych tego dnia
// (do sekcji "kto jeszcze obchodzi imieniny tego dnia" na stronie imienia) ---
const dayNames = {};
for (const [m, d, names] of NAMES) {
  dayNames[`${m}-${d}`] = names;
}

function nameSlug(n) {
  return n.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l').replace(/[^a-z0-9-]/g, '');
}
function normalize(s) {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l');
}

const MONTH_NAMES_GEN = ['', 'stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];
const MONTH_SLUGS = ['', 'styczen', 'luty', 'marzec', 'kwiecien', 'maj', 'czerwiec', 'lipiec', 'sierpien', 'wrzesien', 'pazdziernik', 'listopad', 'grudzien'];
const MONTH_NAMES_LOC = ['', 'w styczniu', 'w lutym', 'w marcu', 'w kwietniu', 'w maju', 'w czerwcu', 'w lipcu', 'w sierpniu', 'we wrześniu', 'w październiku', 'w listopadzie', 'w grudniu'];
const PATRON_HEADERS = ['Patron', 'Święty patron', 'Święta patronka', 'Święci patroni', 'Święte patronki'];

// Nagłówki sekcji z imieniem (frazy typu "znaczenie imienia Maciej", "pochodzenie imienia Maciej"). Zmiana tylko w HTML
// strony: wpisy w NAME_DESCRIPTIONS_RICH zostają z <h3>Znaczenie imienia</h3> (po nich rozpoznaje sekcje reszta generatora).
const SECTION_HEADING = {
  'Znaczenie imienia': n => 'Znaczenie i pochodzenie imienia ' + n,
  'Historia': n => 'Historia imienia ' + n,
  'Zdrobnienia': n => 'Zdrobnienia imienia ' + n,
};
function transformRich(html, name) {
  // Etykiety sekcji to nagłówki <h2> (hierarchia h1 > h2 bez przeskoku); wygląd ustala klasa .name-desc-label
  return html
    .replace(/<h3>([^<]*)<\/h3>/g, (m, t) => '<h3>' + (SECTION_HEADING[t] ? SECTION_HEADING[t](name) : t) + '</h3>')
    .replace(/<h3>/g, '<h2 class="name-desc-label">').replace(/<\/h3>/g, '</h2>');
}

// Serializuje obiekt do <script type="application/ld+json">, escapujac "<" jako \u003c
// zeby tresc (np. cudzysłowy/HTML w opisie) nigdy nie mogla przedwczesnie zamknac tagu <script>.
function jsonLdScript(obj) {
  return `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;
}

// --- 5. Rozwiąż kolizje slugów: wybierz imię BEZ wiodącego "Ł", jeśli jest dokładnie jeden taki wariant ---
const bySlug = {};
for (const name of Object.keys(RICH)) {
  const slug = nameSlug(name);
  (bySlug[slug] = bySlug[slug] || []).push(name);
}
const slugOwner = {}; // slug -> wybrane imię
const collisionLog = [];
for (const [slug, names] of Object.entries(bySlug)) {
  if (names.length === 1) { slugOwner[slug] = names[0]; continue; }
  const nonL = names.filter(n => !n.startsWith('Ł'));
  if (nonL.length === 1) {
    slugOwner[slug] = nonL[0];
  } else {
    slugOwner[slug] = names.sort()[0];
  }
  collisionLog.push(`${slug}: [${names.join(', ')}] -> wybrano "${slugOwner[slug]}"`);
}

// --- 5b. Uniwersum imion, które faktycznie dostają własną stronę (folder + daty + opis) —
// potrzebne do nawigacji poprzednie/następne (pełny alfabetyczny pierścień) i do odfiltrowania
// z "kto jeszcze obchodzi imieniny tego dnia" imion bez wygenerowanej strony (kolizje slugów,
// brak opisu w RICH). Kryteria muszą być identyczne z tym, co realnie generuje buildPage().
const allValidNames = Object.values(slugOwner).filter(name => {
  const slug = nameSlug(name);
  return !!RICH[name] && fs.existsSync(path.join(ROOT, 'imieniny', slug)) && (dateMap[name] || []).length > 0;
});
const allValidNamesSet = new Set(allValidNames);
// „Kto jeszcze obchodzi imieniny”: wszystkie imiona z własną stroną, także bez opisu w RICH (25.11.2026).
// slugOwner obejmuje tylko imiona z RICH, dlatego właściciela sluga bierzemy ze slugOwnerOf().
function hasOwnPage(name) {
  const slug = nameSlug(name);
  return (dateMap[name] || []).length > 0 && slugOwnerOf(slug) === name &&
    fs.existsSync(path.join(ROOT, 'imieniny', slug, 'index.html'));
}
const sortedAllNames = [...allValidNames].sort((a, b) => a.localeCompare(b, 'pl'));
const prevNextMap = {};
sortedAllNames.forEach((name, i) => {
  prevNextMap[name] = {
    prev: sortedAllNames[(i - 1 + sortedAllNames.length) % sortedAllNames.length],
    next: sortedAllNames[(i + 1) % sortedAllNames.length],
  };
});

// Skopiowane 1:1 z imieniny.html (buildTrendChart/trendOdmiana/buildTrendNarrative) -
// ta sama logika renderowania wykresu trendu popularnosci, tylko uruchamiana w Node
// przy generowaniu statycznych stron zamiast w przegladarce.
function buildTrendChart(name) {
  if (typeof NAME_TRENDS === 'undefined' || !NAME_TRENDS[name]) return '';
  const data = NAME_TRENDS[name];
  const years = [];
  for (let y = 2000; y <= 2025; y++) years.push(y);
  const vals = years.map(y => data[y] || 0);
  const maxVal = Math.max(...vals);
  if (maxVal === 0) return '';

  const W = 320, H = 110, PL = 42, PR = 12, PT = 14, PB = 28;
  const cW = W - PL - PR, cH = H - PT - PB;

  const xPos = i => PL + (i / (years.length - 1)) * cW;
  const yPos = v => PT + cH - (v / maxVal) * cH;

  // Line path
  const pts = vals.map((v, i) => `${xPos(i).toFixed(1)},${yPos(v).toFixed(1)}`);
  const linePath = 'M' + pts.join('L');

  // Fill path
  const fillPath = linePath + `L${xPos(years.length-1).toFixed(1)},${(PT+cH).toFixed(1)}L${xPos(0).toFixed(1)},${(PT+cH).toFixed(1)}Z`;

  // Y-axis labels (max and ~half)
  const yLabels = [
    { v: maxVal, y: yPos(maxVal) },
    { v: Math.round(maxVal / 2), y: yPos(maxVal / 2) },
    { v: 0, y: yPos(0) }
  ];

  // Dots and x-labels only every 5 years (+ first/last) - 25 punktów byłoby za gęste
  const lastIdx = years.length - 1;
  const labelIdx = years.map((y, i) => (y % 5 === 0 || i === lastIdx) ? i : -1).filter(i => i >= 0);
  const dots = labelIdx.map(i => `<circle cx="${xPos(i).toFixed(1)}" cy="${yPos(vals[i]).toFixed(1)}" r="2.5" fill="var(--accent,#2563eb)" stroke="white" stroke-width="1.5"/>`).join('');
  const xLabels = labelIdx.map(i => `<text x="${xPos(i).toFixed(1)}" y="${H-6}" text-anchor="middle" font-size="10" fill="var(--muted)">${years[i]}</text>`).join('');
  const yLabelsSvg = yLabels.map(l => `<text x="${PL-5}" y="${l.y+3}" text-anchor="end" font-size="9" fill="var(--muted)">${l.v >= 1000 ? (l.v/1000).toFixed(l.v%1000===0?0:1)+'k' : l.v}</text>`).join('');
  const gridLines = yLabels.map(l => `<line x1="${PL}" y1="${l.y.toFixed(1)}" x2="${W-PR}" y2="${l.y.toFixed(1)}" stroke="var(--border)" stroke-width="0.5"/>`).join('');

  const narrative = buildTrendNarrative(name, vals, years);

  return `<div style="margin:1rem 0;padding:1rem;background:var(--tag-bg);border-radius:8px">
    <h2 style="font-size:.72rem;font-weight:600;letter-spacing:.1em;text-transform:uppercase;color:var(--muted);margin:0 0 .6rem">Trend popularności (nadania nowych imion 2000–2025)</h2>
    <svg viewBox="0 0 ${W} ${H}" width="100%" style="overflow:visible;display:block">
      <defs><linearGradient id="tg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="var(--accent,#2563eb)" stop-opacity="0.18"/><stop offset="100%" stop-color="var(--accent,#2563eb)" stop-opacity="0.02"/></linearGradient></defs>
      ${gridLines}
      <path d="${fillPath}" fill="url(#tg)"/>
      <path d="${linePath}" fill="none" stroke="var(--accent,#2563eb)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
      ${dots}
      ${xLabels}
      ${yLabelsSvg}
    </svg>
    <div style="font-size:.7rem;color:var(--muted);margin-top:.25rem">źródło: dane.gov.pl · imiona pierwsze nadawane noworodkom</div>${vals.some(v => v === 0) ? '<div style="font-size:.7rem;color:var(--muted)">Dane pomijają imiona nadane w roku mniej niż 5 razy (od 2013 r. mniej niż 2 razy); takie lata pokazano jako 0.</div>' : ''}
    ${narrative ? `<div style="font-size:.85rem;line-height:1.6;color:var(--text);margin-top:.85rem;padding-top:.85rem;border-top:1px solid var(--border)">${narrative}</div>` : ''}
  </div>`;
}

function trendOdmiana(n) { return n === 1 ? 'raz' : 'razy'; }

function osobyOdmiana(n) {
  if (n === 1) return 'osoba';
  const d = n % 10, h = n % 100;
  return (d >= 2 && d <= 4 && (h < 12 || h > 14)) ? 'osoby' : 'osób';
}

function buildTrendNarrative(name, vals, years) {
  const val2000 = vals[0], val2024 = vals[vals.length - 1];
  const lastYear = years[years.length - 1];
  let peakVal = -1, peakYear = years[0];
  vals.forEach((v, i) => { if (v > peakVal) { peakVal = v; peakYear = years[i]; } });
  const firstYear = years[vals.findIndex(v => v > 0)];
  const pct = val2000 > 0 ? Math.round((val2024 - val2000) / val2000 * 100) : null;
  const fmt = n => n.toLocaleString('pl-PL');
  // „w 2025 roku 3 razy” albo „w 2025 roku nie nadano go ani razu” (nigdy „0 razy”)
  // dane pomijają imiona nadane mniej niż 5 razy w roku (od 2013: 2), więc 0 to nie „ani razu”
  const atMost = y => y >= 2013 ? 'najwyżej raz' : 'najwyżej 4 razy';
  const inLast = val2024 ? `w ${lastYear} roku ${fmt(val2024)} ${trendOdmiana(val2024)}` : `w ${lastYear} roku nadano je ${atMost(lastYear)}`;

  let sentence;
  const nonZeroYears = vals.filter(v => v > 0).length;
  const fallenFromPeak = peakYear < lastYear && val2024 < peakVal * 0.7;

  if (nonZeroYears === 1 && val2000 === 0 && val2024 === 0) {
    return `W danych o nadaniach imion z lat 2000–${lastYear} imię <strong>${name}</strong> figuruje tylko w ${peakYear} roku (${fmt(peakVal)} ${trendOdmiana(peakVal)}).`;
  } else if (val2000 >= 3 && pct !== null && pct >= 30 && fallenFromPeak) {
    return `W 2000 roku imię <strong>${name}</strong> nadano ${fmt(val2000)} ${trendOdmiana(val2000)}, a w ${lastYear} roku ${fmt(val2024)} ${trendOdmiana(val2024)}. Szczyt popularności przypadł na ${peakYear} rok (${fmt(peakVal)} ${trendOdmiana(peakVal)}) i od tego czasu nadań jest wyraźnie mniej.`;
  } else if (val2000 === 0 && val2024 === 0 && peakVal >= 2 && peakYear > 2000 && peakYear < lastYear) {
    const peakText = firstYear === peakYear
      ? `i wtedy nadano je najczęściej (${fmt(peakVal)} ${trendOdmiana(peakVal)})`
      : `, a najczęściej nadano je w ${peakYear} roku (${fmt(peakVal)} ${trendOdmiana(peakVal)})`;
    return `W danych o nadaniach imion z lat 2000–${lastYear} imię <strong>${name}</strong> po raz pierwszy figuruje w ${firstYear} roku${peakText.startsWith(',') ? '' : ' '}${peakText}; ${inLast}.`;
  } else if (val2000 === 0 && val2024 >= 5 && firstYear > 2000) {
    sentence = `W danych o nadaniach imion z lat 2000–${lastYear} imię <strong>${name}</strong> po raz pierwszy figuruje w ${firstYear} roku, a w ${lastYear} roku nadano je ${fmt(val2024)} ${trendOdmiana(val2024)}.`;
  } else if (val2000 >= 10 && val2024 <= 2) {
    sentence = `W ciągu ostatnich ${lastYear - 2000} lat imię <strong>${name}</strong> niemal całkowicie zniknęło z polskich metryk — w 2000 roku nadano je ${fmt(val2000)} ${trendOdmiana(val2000)}, a ${val2024 ? `w ${lastYear} roku zaledwie ${fmt(val2024)} ${trendOdmiana(val2024)}` : inLast}.`;
  } else if (val2000 >= 10 && pct !== null && pct <= -50) {
    sentence = `W ciągu ostatnich ${lastYear - 2000} lat popularność imienia <strong>${name}</strong> drastycznie spadła — w 2000 roku nadano je ${fmt(val2000)} ${trendOdmiana(val2000)}, podczas gdy w ${lastYear} roku już tylko ${fmt(val2024)} ${trendOdmiana(val2024)} (spadek o ${Math.abs(pct)}%).`;
  } else if (val2000 >= 10 && pct !== null && pct <= -20) {
    sentence = `W 2000 roku imię <strong>${name}</strong> nadano ${fmt(val2000)} ${trendOdmiana(val2000)}, a w ${lastYear} roku ${fmt(val2024)} ${trendOdmiana(val2024)} — o ${Math.abs(pct)}% mniej.`;
  } else if (val2000 >= 3 && pct !== null && pct >= 100) {
    const multiplier = val2024 / val2000;
    const whole = Math.floor(multiplier), rest = multiplier - whole;
    const growthText = multiplier >= 3 ? (rest === 0 ? `${whole}-krotny` : rest < 0.5 ? `ponad ${whole}-krotny` : `niemal ${whole + 1}-krotny`) : `o ${pct}%`;
    const zaledwie = val2000 < 500 ? 'zaledwie ' : '';
    sentence = `Popularność imienia <strong>${name}</strong> gwałtownie wzrosła w ciągu ostatnich ${lastYear - 2000} lat — z ${zaledwie}${fmt(val2000)} ${trendOdmiana(val2000)} w 2000 roku do ${fmt(val2024)} ${trendOdmiana(val2024)} w ${lastYear} roku (wzrost ${growthText}).`;
  } else if (val2000 >= 3 && pct !== null && pct >= 30) {
    sentence = `Imię <strong>${name}</strong> zyskuje na popularności — w 2000 roku nadano je ${fmt(val2000)} ${trendOdmiana(val2000)}, a w ${lastYear} roku już ${fmt(val2024)} ${trendOdmiana(val2024)}.`;
  } else if (val2000 === 0) {
    // start od zera: „stabilna… wtedy 0 razy” brzmiało absurdalnie (audyt 19.11.2026)
    sentence = `Imię <strong>${name}</strong> nadawane jest sporadycznie — w 2000 roku nadano je ${atMost(2000)}, a ${inLast}.`;
  } else if (Math.min(...vals) > 0 && Math.max(...vals) <= Math.min(...vals) * 1.3) {
    // „stabilna” tylko wtedy, gdy KAZDY rok miesci sie w waskim przedziale, nie tylko pierwszy i ostatni
    sentence = `Popularność imienia <strong>${name}</strong> pozostaje względnie stabilna od 2000 roku — wtedy nadano je ${fmt(val2000)} ${trendOdmiana(val2000)}, a w ${lastYear} roku ${fmt(val2024)} ${trendOdmiana(val2024)}.`;
  } else {
    sentence = `W 2000 roku imię <strong>${name}</strong> nadano ${fmt(val2000)} ${trendOdmiana(val2000)}, a ${inLast}.`;
  }

  if (peakYear !== 2000 && peakYear !== lastYear && peakVal >= Math.max(val2000, val2024, 5) * 1.4) {
    sentence += ` Szczyt popularności imię osiągnęło w ${peakYear} roku, gdy nadano je ${fmt(peakVal)} ${trendOdmiana(peakVal)}.`;
  }

  return sentence;
}

// Warianty pisowni tego samego imienia dzielace slug (Jarmila/Jarmiła, Lucjan/Łucjan): jedna strona
// /imieniny/<slug>/ na wszystkie warianty. Wlasciciel sluga = imie z RICH (patrz slugOwner), a gdy
// zadne nie ma RICH - pierwszy alfabetycznie. Strona wlasciciela pokazuje SUME dat wszystkich
// wariantow (np. Jarmila 4 lutego + Jarmiła 14 marca) - wczesniej tylko daty wlasnego zapisu, wiec
// link z kalendarza dla drugiego wariantu prowadzil do strony bez jego daty (audyt 7.10.2026).
const variantsBySlug = {};
for (const n of Object.keys(dateMap)) (variantsBySlug[nameSlug(n)] = variantsBySlug[nameSlug(n)] || []).push(n);
function slugOwnerOf(slug) {
  return slugOwner[slug] || (variantsBySlug[slug] || []).slice().sort()[0];
}

// Strony z noindex (decyzja 16.12.2026) - lista slugow w imiona_noindex.json; te same slugi pomija gen_sitemap_imieniny.js.
const NOINDEX = new Set(require('./imiona_noindex.json').slugs);

function buildPage(name) {
  const ownerName = slugOwnerOf(nameSlug(name));
  if (ownerName && ownerName !== name) return null; // wariant pisowni - strone buduje wlasciciel sluga
  const variants = (variantsBySlug[nameSlug(name)] || [name]).filter(v => v !== name);
  const datesSeen = new Set();
  const dates = [name, ...variants].flatMap(v => dateMap[v] || [])
    .filter(x => { const k = x.m + "-" + x.d; if (datesSeen.has(k)) return false; datesSeen.add(k); return true; })
    .sort((a, b) => a.m !== b.m ? a.m - b.m : a.d - b.d);
  if (!dates.length) return null;
  const rich = RICH[name];
  // Imiona bez wpisu w NAME_DESCRIPTIONS_RICH (zwykle brak realnych nosicieli) nadal dostają
  // stronę - okrojoną (bez sekcji Znaczenie/Historia/Patron/wykresu popularności), ale ZAWSZE
  // z pełną nawigacją (topnav/breadcrumb/link do miesiąca/współsolenizanci). Naprawia bug
  // "strona-kikut bez żadnej nawigacji" (CLAUDE.md, audyt 2026-08-31: Optat/Prymian/
  // Solidariusz/Teodot). Nawigacja poprzednie/następne zostaje pominięta dla takich imion -
  // pierścień alfabetyczny (prevNextMap) obejmuje tylko imiona z RICH, żeby nie przesuwać
  // wskaźników prev/next na wszystkich sąsiednich, już poprawnych stronach.

  const datesStr = dates.map(x => `${x.d} ${MONTH_NAMES_GEN[x.m]}`).join(', ');
  const metaDatesStr = dates.length > 3
    ? dates.slice(0, 3).map(x => `${x.d} ${MONTH_NAMES_GEN[x.m]}`).join(', ') + ' i inne'
    : datesStr;
  const freqStr = dates.length === 1 ? 'raz w roku' : `${dates.length} razy w roku`;
  const descHtml = rich ? transformRich(rich, name) : '';
  const trendHtml = buildTrendChart(name);
  const genitive = NAME_GENITIVE[name] || name;
  // Zdrobnienia do fraz "imieniny Tomka", "kiedy imieniny Tomka": główne z ręcznej listy (name_main_diminutive.js) idzie
  // do tytułu/h1/opisu; do akapitu trafia max 3 formy: główne + takie z RICH, dla których TA strona jest główna
  // (najpopularniejsze imię, które je podaje) i które umiemy odmienić.
  const mainDim = NAME_GENITIVE[name] && MAIN_DIM[name] && dimGenitive(MAIN_DIM[name]) ? MAIN_DIM[name] : null;
  // Formy RICH tylko dla imion z >= 10 tys. nosicieli (zdrobnienia rzadkich imion bywają sztuczne: "Tomirko", "Aleksek"; i nikt
  // ich nie szuka) i bez form, które mają własną stronę imienia (Lena, Magda) — inaczej dwie strony walczyłyby o to samo zapytanie.
  const dimExtra = (NAME_POPULARITY[name] || 0) >= 10000
    ? parseDiminutives(rich, [name, ...variants]).filter(f => dimPrimary[f.toLowerCase()] === name && dimGenitive(f)
      && f.toLowerCase() !== (mainDim || '').toLowerCase() && !variantsBySlug[nameSlug(f)])
    : [];
  const dimUse = !NAME_GENITIVE[name] ? [] : [...(mainDim ? [mainDim] : []), ...dimExtra].slice(0, 3);
  const dimGen = [...new Set(dimUse.map(dimGenitive))]; // bez powtórzeń (Grzesiek i Grześko → oba „Grześka”)
  const mainGen = mainDim ? dimGenitive(mainDim) : null;
  const richHasPatron = !!rich && PATRON_HEADERS.some(h => rich.includes('<h3>' + h + '</h3>'));
  const dbEntry = NAME_DB[normalize(name)];
  // Opis meta obiecuje wyłącznie sekcje, które strona faktycznie ma (wcześniej: "życzenia imieninowe" bez takiej sekcji)
  const hasSec = h => !!rich && rich.includes('<h3>' + h + '</h3>');
  const promised = [
    hasSec('Znaczenie imienia') && 'znaczenie imienia',
    hasSec('Historia') && 'historię',
    hasSec('Zdrobnienia') && 'zdrobnienia',
    (richHasPatron || (dbEntry && dbEntry.patron)) && 'świętych patronów',
  ].filter(Boolean);
  const promisedStr = promised.length > 1 ? promised.slice(0, -1).join(', ') + ' i ' + promised[promised.length - 1] : promised[0];
  const metaTail = promisedStr ? `Sprawdź ${promisedStr}.` : 'Zobacz, kto jeszcze obchodzi imieniny tego dnia.';
  const metaDesc = mainDim
    ? `Kiedy są imieniny ${genitive} i ${mainGen}? ${name} obchodzi je ${freqStr}: ${metaDatesStr}. ${metaTail}`
    : `${name} obchodzi imieniny ${freqStr}: ${metaDatesStr}. ${metaTail}`;
  const dimBlock = dimUse.length
    ? `\n  <div class="name-desc-section dim-note">\n    <h2 class="name-desc-label">Kiedy są imieniny ${genitive}${mainDim ? ` i ${mainGen}` : ''}?</h2>\n    <p>${joinPl(dimUse)} ${dimUse.length > 1 ? 'to zdrobnienia' : 'to zdrobnienie'} imienia ${name}, więc imieniny ${joinPl(dimGen)} przypadają w ${dates.length === 1 ? 'ten sam dzień' : 'te same dni'} co imieniny ${genitive}: ${dates.length > 3 ? metaDatesStr + ' (pełna lista powyżej)' : datesStr}.</p>\n  </div>`
    : '';
  const patronDates = POP_TOP.has(name) ? patronDatesLine(name, rich, dbEntry) : '';
  const patronDatesHtml = patronDates
    ? `\n  <p class="patron-dates" style="font-size:.95rem;color:var(--muted)"><strong>Wspomnienia patronów opisanych poniżej:</strong> ${patronDates}.</p>`
    : '';
  let mainDateHtml = '';
  if (MAIN_DATE[name]) {
    const [mdDate, mdBasis] = MAIN_DATE[name];
    // zabezpieczenie: data musi być jedną z dat tego imienia (inaczej błąd w słowniku — nie publikujemy)
    if (dates.some(x => `${x.d} ${MONTH_NAMES_GEN[x.m]}` === mdDate)) {
      mainDateHtml = `\n  <p class="main-date" style="font-size:.95rem;color:var(--muted)"><strong>Najbardziej znana data imienin:</strong> ${mdDate} (${mdBasis}).</p>`;
    } else {
      console.warn(`UWAGA: MAIN_DATE dla ${name}: „${mdDate}” nie jest datą tego imienia — pominięto`);
    }
  }
  if (!mainDateHtml && !MAIN_DATE[name] && (NAME_POPULARITY[name] || 0) >= TRAD_MIN_CARRIERS) {
    const both = (dateMap[name] || []).filter(x => { const s = TRAD_SRC[`${x.m}-${x.d}`]; return s && s.wikipedia.includes(name) && s.rky.includes(name); });
    if (both.length === 1) {
      mainDateHtml = `\n  <p class="main-date" style="font-size:.95rem;color:var(--muted)"><strong>Data potwierdzona w obu tradycyjnych kalendarzach</strong> (Wikipedia i imieniny.rky.pl): ${both[0].d} ${MONTH_NAMES_GEN[both[0].m]}.</p>`;
    }
  }
  const popCount = NAME_POPULARITY[name] || 0;
  const popRank = POP_TOP.has(name) && popCount > 0 ? genderRank(name) : null;
  const popBlock = POP_TOP.has(name) && popCount > 0
    ? `\n  <div class="name-desc-section pop-note">\n    <h2 class="name-desc-label">Ile osób nosi imię ${name}?</h2>\n    <p>Imię <strong>${name}</strong> ${osobyOdmiana(popCount) === 'osoby' ? 'noszą' : 'nosi'} <strong>${popCount.toLocaleString('pl-PL')}</strong> ${osobyOdmiana(popCount)} w Polsce${popRank ? `, co daje <strong>${popRank.rank}. miejsce</strong> wśród imion ${popRank.gender}` : ''}.<br><span style="font-size:.8rem;color:var(--muted)">wg rejestru PESEL, stan na 20.01.2026 · źródło: dane.gov.pl</span></p>\n  </div>`
    : '';
  // Odliczanie do najbliższych imienin liczy przeglądarka z new Date() (strona jest statyczna, więc bez zamrożenia po dacie granicznej)
  const cdDates = dates.map(x => `${x.m}-${x.d}`).join(',');
  const countdownHtml = `<p class="countdown" id="cd" data-dates="${cdDates}" data-name="${name.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"></p>`;
  // Dodawanie do kalendarza: Google Calendar (wydarzenie całodniowe powtarzane co roku, link per data) i plik .ics ze wszystkimi
  // datami (tworzony w przeglądarce — bez tysięcy plików w repozytorium). Rok startu liczy przeglądarka (najbliższe wystąpienie);
  // statyczny href (bez JS) używa roku generowania.
  const calTitle = 'Imieniny ' + genitive, calUrl = 'https://daybyday.today/imieniny/' + nameSlug(name) + '/';
  const calYear = new Date().getFullYear();
  const calYmd = dt => dt.getUTCFullYear() + String(dt.getUTCMonth() + 1).padStart(2, '0') + String(dt.getUTCDate()).padStart(2, '0');
  const gcalHref = x => 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(calTitle)
    + '&dates=' + calYmd(new Date(Date.UTC(calYear, x.m - 1, x.d))) + '/' + calYmd(new Date(Date.UTC(calYear, x.m - 1, x.d + 1)))
    + '&details=' + encodeURIComponent(calUrl) + '&recur=' + encodeURIComponent('RRULE:FREQ=YEARLY') + '&trp=false';
  const attr = v => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  const calAddHtml = '\n  <div class="cal-add">\n    <h2 class="name-desc-label">Dodaj imieniny do kalendarza</h2>\n    <p>Wydarzenie całodniowe powtarzane co roku. Google Calendar:</p>\n    <div class="cal-chips">'
    + dates.map(x => '<a class="cal-chip" data-m="' + x.m + '" data-d="' + x.d + '" href="' + attr(gcalHref(x)) + '" target="_blank" rel="noopener">' + x.d + ' ' + MONTH_NAMES_GEN[x.m] + '</a>').join('')
    + '</div>\n    <div id="icsWrap" hidden>\n      <p>Apple Kalendarz, Outlook i inne programy (jeden plik ze wszystkimi datami):</p>\n      <div class="cal-chips"><button type="button" class="cal-chip" id="icsBtn">Pobierz plik .ics</button></div>\n    </div>\n  </div>';
  const jsStr = v => JSON.stringify(v).replace(/</g, '\\u003c');
  const countdownScript = '<script>(function(){try{var L=["stycznia","lutego","marca","kwietnia","maja","czerwca","lipca","sierpnia","września","października","listopada","grudnia"],n=new Date(),t=new Date(n.getFullYear(),n.getMonth(),n.getDate());'
    + 'function nx(m,d){for(var k=0;k<5;k++){var c=new Date(t.getFullYear()+k,m-1,d);if(c.getMonth()!==m-1)continue;if(c>=t)return c;}return null;}'
    + 'function p2(x){return(x<10?"0":"")+x;}function ymd(c){return c.getFullYear()+p2(c.getMonth()+1)+p2(c.getDate());}function en(c){return new Date(c.getFullYear(),c.getMonth(),c.getDate()+1);}'
    + 'var e=document.getElementById("cd");if(e){var b=null;e.getAttribute("data-dates").split(",").forEach(function(s){var p=s.split("-"),c=nx(+p[0],+p[1]);if(c&&(!b||c<b.c))b={c:c,m:+p[0],d:+p[1]};});'
    + 'if(b){var x=Math.round((b.c-t)/864e5),w=b.d+" "+L[b.m-1];e.textContent=x===0?"Dziś imieniny obchodzi "+e.getAttribute("data-name")+" ("+w+")!":x===1?"Najbliższe imieniny: jutro ("+w+")":"Najbliższe imieniny: "+w+" — za "+x+" dni";}}'
    + 'var T=' + jsStr(calTitle) + ',U=' + jsStr(calUrl) + ',S=' + jsStr(nameSlug(name)) + ',ch=document.querySelectorAll(".cal-chip[data-m]");'
    + 'for(var i=0;i<ch.length;i++){var a=ch[i],c=nx(+a.getAttribute("data-m"),+a.getAttribute("data-d"));if(c)a.href="https://calendar.google.com/calendar/render?action=TEMPLATE&text="+encodeURIComponent(T)+"&dates="+ymd(c)+"/"+ymd(en(c))+"&details="+encodeURIComponent(U)+"&recur="+encodeURIComponent("RRULE:FREQ=YEARLY")+"&trp=false";}'
    + 'var btn=document.getElementById("icsBtn"),wr=document.getElementById("icsWrap");if(btn&&wr){wr.hidden=false;btn.onclick=function(){var d=new Date(),st=d.getUTCFullYear()+p2(d.getUTCMonth()+1)+p2(d.getUTCDate())+"T"+p2(d.getUTCHours())+p2(d.getUTCMinutes())+p2(d.getUTCSeconds())+"Z",o=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//DaybyDay//Imieniny//PL","CALSCALE:GREGORIAN"];'
    + 'for(var j=0;j<ch.length;j++){var m=+ch[j].getAttribute("data-m"),dd=+ch[j].getAttribute("data-d"),c=nx(m,dd);if(!c)continue;o.push("BEGIN:VEVENT","UID:imieniny-"+S+"-"+m+"-"+dd+"@daybyday.today","DTSTAMP:"+st,"DTSTART;VALUE=DATE:"+ymd(c),"DTEND;VALUE=DATE:"+ymd(en(c)),"RRULE:FREQ=YEARLY","SUMMARY:"+T,"URL:"+U,"TRANSP:TRANSPARENT","END:VEVENT");}'
    + 'o.push("END:VCALENDAR");var bl=new Blob([o.join("\\r\\n")+"\\r\\n"],{type:"text/calendar;charset=utf-8"}),u=URL.createObjectURL(bl),l=document.createElement("a");l.href=u;l.download="imieniny-"+S+".ics";document.body.appendChild(l);l.click();setTimeout(function(){URL.revokeObjectURL(u);l.parentNode.removeChild(l);},1000);};}'
    + '}catch(_){}})();</script>';
  const patronBlock = (!richHasPatron && dbEntry && dbEntry.patron)
    ? `\n  <div class="patron-section">\n    <h2>Patron / Patronka</h2>\n    <p>${dbEntry.patron}</p>\n  </div>`
    : '';

  // --- Linkowanie wewnętrzne: link do strony miesiąca + kto jeszcze obchodzi imieniny tego
  // dnia + nawigacja poprzednie/następne imię. Bez tego strona nie miała ŻADNEGO linku do
  // innej strony /imieniny/<slug>/ — była wyspą widoczną tylko z sitemap.xml (diagnoza GSC
  // 27.08.2026: 0 linków zewnętrznych + brak wewnętrznej sieci między stronami imion).
  const monthsSeen = new Set();
  const monthLinks = [];
  for (const d of dates) {
    if (monthsSeen.has(d.m)) continue;
    monthsSeen.add(d.m);
    monthLinks.push(`<a href="/imieniny/miesiac/${MONTH_SLUGS[d.m]}/">Wszystkie imieniny ${MONTH_NAMES_LOC[d.m]}</a>`);
  }
  const monthLinksHtml = monthLinks.length
    ? `\n  <p class="month-links">${monthLinks.join(' · ')}</p>`
    : '';

  // Zakres ograniczony (max 3 daty x 12 współ-solenizantów) - imiona z wieloma datami
  // w roku (np. Jacek: 9 dat) inaczej generowałyby ścianę 100+ linków w jednej sekcji.
  const MAX_SAMEDAY_DATES = 3;
  const MAX_COCELEBRANTS_PER_DATE = 12;
  const sameDayParas = dates.slice(0, MAX_SAMEDAY_DATES).map(d => {
    let co = (dayNames[`${d.m}-${d.d}`] || []).filter(n => n !== name && hasOwnPage(n));
    const truncated = co.length > MAX_COCELEBRANTS_PER_DATE;
    co = co.slice(0, MAX_COCELEBRANTS_PER_DATE);
    if (!co.length) return '';
    const coLinks = co.map(n => `<a href="/imieniny/${nameSlug(n)}/">${n}</a>`).join(', ');
    return `<p><strong>${d.d} ${MONTH_NAMES_GEN[d.m]}:</strong> ${coLinks}${truncated ? ' i inni' : ''}</p>`;
  }).filter(Boolean);
  const sameDaySection = sameDayParas.length
    ? `\n  <div class="related-section">\n    <h2>Kto jeszcze obchodzi imieniny tego dnia</h2>\n    ${sameDayParas.join('\n    ')}\n  </div>`
    : '';

  const pn = prevNextMap[name];
  const prevNextNav = pn
    ? `\n  <nav class="prevnext" aria-label="Nawigacja alfabetyczna">\n    <a href="/imieniny/${nameSlug(pn.prev)}/">← ${pn.prev}</a>\n    <a href="/imieniny.html">Wszystkie imiona A–Z</a>\n    <a href="/imieniny/${nameSlug(pn.next)}/">${pn.next} →</a>\n  </nav>`
    : '';

  const slug = nameSlug(name);
  const pageUrl = `https://daybyday.today/imieniny/${slug}/`;
  const articleLd = jsonLdScript({
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: mainDim ? `Imieniny ${genitive} i ${mainGen}` : `Imieniny ${name}`,
    description: metaDesc,
    url: pageUrl,
    inLanguage: 'pl',
    isPartOf: { '@type': 'WebSite', name: 'DaybyDay', url: 'https://daybyday.today/' },
  });
  const breadcrumbItems = [
    { name: 'DaybyDay', url: 'https://daybyday.today/' },
    { name: 'Imieniny', url: 'https://daybyday.today/imieniny.html' },
    { name: name, url: pageUrl },
  ];
  const breadcrumbLd = jsonLdScript({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: breadcrumbItems.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, item: it.url })),
  });
  const breadcrumbHtml = `<nav class="breadcrumb" aria-label="breadcrumb">${breadcrumbItems.map((it, i) => i === breadcrumbItems.length - 1 ? `<span>${it.name}</span>` : `<a href="${it.url}">${it.name}</a>`).join(' › ')}</nav>`;

  return `<!DOCTYPE html>
<html lang="pl">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <!-- Statystyki dopiero po zgodzie -->
  <script src="/consent.js"></script>
  <title>${mainDim ? `Imieniny ${genitive} i ${mainGen} — kiedy są? | DaybyDay` : `Imieniny ${name} — kiedy są imieniny ${genitive}? | DaybyDay`}</title>
  <meta name="description" content="${metaDesc}">
  <link rel="canonical" href="${pageUrl}">${NOINDEX.has(nameSlug(name)) ? '\n  <meta name="robots" content="noindex, follow">' : ''}
  <meta property="og:title" content="Imieniny ${name} | DaybyDay">
  <meta property="og:description" content="${metaDesc}">
  <meta property="og:site_name" content="DaybyDay">
  <meta property="og:url" content="${pageUrl}">
  <meta property="og:type" content="article">
  <meta property="og:image" content="https://daybyday.today/og-image-v5.png">
  <link rel="icon" type="image/svg+xml" href="/favicon.svg">
  ${articleLd}
  ${breadcrumbLd}
  <script>(function(){var s=localStorage.getItem('dbd-theme');var p=window.matchMedia('(prefers-color-scheme:dark)').matches;document.documentElement.setAttribute('data-theme',s||(p?'dark':'light'));})();</script>
  <style>
    :root { --bg:#F8F7F5; --text:#1A1916; --muted:#555; --muted2:#888; --border:#e5e3de;${trendHtml ? ' --tag-bg:#EFEDE8; --accent:#8a6d3b;' : ''} color-scheme: light dark; }
    [data-theme="dark"] { --bg:#111110; --text:#F0EDE8; --muted:#B0ACA4; --muted2:#8A8680; --border:#2C2A27;${trendHtml ? ' --tag-bg:#1c1b18; --accent:#c9a86a;' : ''} }
    html { font-size: 112%; }
    body { font-family: Georgia, serif; max-width: 680px; margin: 2rem auto; padding: 0 1rem; color: var(--text); background: var(--bg); line-height: 1.7; }
    h1 { font-size: 2rem; margin-bottom: .5rem; }
    h2 { font-size: 1.2rem; font-weight: 700; margin: 1.5rem 0 .4rem; }
    .dates { font-size: 1.1rem; color: var(--muted); margin-bottom: 1.5rem; }
    .name-desc-section { margin-bottom: 1.25rem; }
    .name-desc-label { font-size: .75rem; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; color: var(--muted2); margin: 0 0 .4rem; }
    .countdown { min-height: 1.7em; margin: -1rem 0 1.5rem; font-size: .95rem; color: var(--muted); }
    .cal-add { border-top: 1px solid var(--border); margin-top: 1.5rem; padding-top: 1.25rem; }
    .cal-add p { margin: .3rem 0 .6rem; font-size: .92rem; color: var(--muted); }
    .cal-chips { display: flex; flex-wrap: wrap; gap: .45rem; margin-bottom: .6rem; }
    .cal-chip { font: inherit; font-size: .85rem; padding: .45rem .9rem; min-height: 44px; display: inline-flex; align-items: center; border: 1px solid var(--border); border-radius: 60px; color: var(--text); background: none; text-decoration: none; cursor: pointer; }
    .cal-chip:hover { background: var(--border); }
    .patron-section { border-top: 1px solid var(--border); margin-top: 1.5rem; padding-top: 1.25rem; }
    .related-section { border-top: 1px solid var(--border); margin-top: 1.5rem; padding-top: 1.25rem; }
    .related-section p { margin: .3rem 0; font-size: .92rem; }
    .month-links { font-size: .85rem; margin-top: 1rem; }
    .prevnext { display: flex; justify-content: space-between; align-items: center; gap: 1rem; margin-top: 1.5rem; padding-top: 1.25rem; border-top: 1px solid var(--border); font-size: .85rem; flex-wrap: wrap; }
    .prevnext a { text-decoration: none; }
    .prevnext a:hover { text-decoration: underline; }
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
  <h1>Imieniny – ${name}${mainDim ? ` (${mainDim})` : ''}</h1>
  <p class="dates">${NAME_GENITIVE[name] ? `Imieniny ${genitive}${mainDim ? ` i ${mainGen}` : ''} przypadają:` : `Imieniny ${name}:`} <strong>${datesStr}</strong>${variants.length ? ` (także zapisywane: ${variants.join(", ")})` : ''}</p>
  ${countdownHtml}${mainDateHtml}${patronDatesHtml}${dimBlock}${popBlock}
  ${trendHtml ? trendHtml + '\n  ' : ''}${descHtml ? `<div>${descHtml}</div>` : ''}${patronBlock}${calAddHtml}${monthLinksHtml}${sameDaySection}${prevNextNav}
  <p><a href="/imieniny.html?name=${encodeURIComponent(name)}">Pełne informacje o imieniu ${name} →</a></p>
  <p><a href="/">← DaybyDay</a></p>
  ${countdownScript}
</body>
</html>
`;
}

// Wyciąga zbiór nazw imion (kluczy obiektu) dotkniętych przez podany fragment diffa.
// Każde imię zajmuje jedną linię w name_descriptions_rich.js, więc wystarczy
// sprawdzić linie +/- pod kątem wzorca klucza obiektu (klucz może być w '...' lub "...").
function namesFromDiff(diffText) {
  const names = new Set();
  const re = /^[+-]\s*["']([^"']+)["']:\s*['"]/;
  for (const line of diffText.split('\n')) {
    if (line.startsWith('+++') || line.startsWith('---')) continue;
    const m = line.match(re);
    if (m) names.add(m[1]);
  }
  return [...names];
}

function getChangedStagedNames() {
  let diff;
  try {
    diff = execSync('git diff --cached -- name_descriptions_rich.js', { cwd: ROOT, encoding: 'utf8', maxBuffer: 1024 * 1024 * 50 });
  } catch (e) {
    diff = '';
  }
  return namesFromDiff(diff);
}

// --- Kontrola powielania treści między "Znaczenie imienia" a "Historia" ---
// Wykryte 2026-07-12: dziesiątki wpisów (Bonifacy, Ernest, Lubomir...) miały Historię
// zaczynającą się od powtórnego wyjaśnienia tej samej etymologii co w Znaczeniu — realny
// sygnał "thin/duplicate content" (możliwy powód odrzuceń AdSense). Ten check ostrzega
// PRZED zapisem nowego/edytowanego wpisu, żeby błąd nie narastał po cichu przez kolejne batche.
const DUP_STOP = new Set(['i', 'w', 'z', 'na', 'do', 'od', 'się', 'że', 'jako', 'po', 'a', 'o', 'to', 'jest', 'był', 'była', 'które', 'który', 'która', 'dla', 'przez', 'ze', 'za', 'lub', 'czy', 'ale', 'tego', 'tej', 'tym', 'tych', 'nie', 'jego', 'jej', 'imię', 'imienia', 'pochodzi']);
// Prefiks (5 znaków) zamiast pełnego słowa - proste "biedne" stemowanie, bo polska fleksja
// (powaga/powagę/powagi) inaczej daje falszywie NISKIE podobienstwo przy porownaniu dokladnych
// slow (wykryte 2026-07-12: Ernest mial tylko 14% przy pelnych slowach, mimo ewidentnego
// powielenia tej samej etymologii - dopiero prefiks 5-znakowy zlapal to na 28%).
function dupWords(s) { return s.toLowerCase().replace(/[^a-ząćęłńóśźż\s-]/g, ' ').split(/\s+/).filter(w => w.length > 3 && !DUP_STOP.has(w)).map(w => w.slice(0, 5)); }
function jaccardOverlap(a, b) {
  const wa = new Set(dupWords(a)), wb = new Set(dupWords(b));
  let common = 0;
  for (const w of wa) if (wb.has(w)) common++;
  const union = new Set([...wa, ...wb]).size;
  return union === 0 ? 0 : common / union;
}
function extractSectionText(html, header) {
  const m = html.match(new RegExp('<h3>' + header + '</h3><p>([\\s\\S]*?)</p>'));
  return m ? m[1].replace(/<[^>]+>/g, '') : null;
}
function firstSentence(text) {
  const m = text.match(/^.*?[.!?](?:\s|$)/);
  return m ? m[0] : text;
}
const DUP_THRESHOLD = 0.25;
function checkDuplication(names, quiet) {
  const flagged = [];
  for (const name of names) {
    const rich = RICH[name];
    if (!rich) continue;
    const znacz = extractSectionText(rich, 'Znaczenie imienia');
    const hist = extractSectionText(rich, 'Historia');
    if (!znacz || !hist) continue;
    const overlap = jaccardOverlap(znacz, firstSentence(hist));
    if (overlap >= DUP_THRESHOLD) flagged.push({ name, pct: Math.round(overlap * 100) });
  }
  if (flagged.length && !quiet) {
    console.log(`\n⚠ OSTRZEŻENIE — ${flagged.length} imię/imion ma Historię powtarzającą etymologię ze Znaczenia (Jaccard >=${Math.round(DUP_THRESHOLD * 100)}%):`);
    flagged.forEach(f => console.log(`  ${f.name}: ${f.pct}% nakładania — Historia nie powinna zaczynać się od powtórnego wyjaśnienia etymologii, tylko od faktów biograficznych/historycznych`));
  }
  return flagged;
}

// --- CLI ---
function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const limitArg = args.find(a => a.startsWith('--limit='));
  const limit = limitArg ? parseInt(limitArg.split('=')[1], 10) : Infinity;
  const onlyArg = args.find(a => a.startsWith('--only='));
  const changedStaged = args.includes('--changed-staged');
  const quiet = args.includes('--quiet');
  const checkDupOnly = args.includes('--check-duplication');

  let candidateNames;
  if (changedStaged) {
    candidateNames = getChangedStagedNames();
    if (!quiet) console.log(`Wykryto ${candidateNames.length} zmienione imię/imiona w zastawionym diffie: ${candidateNames.join(', ') || '(brak)'}`);
  } else if (onlyArg) {
    candidateNames = onlyArg.split('=')[1].split(',');
  } else {
    // imiona z RICH + rzadkie imiona bez wpisu w RICH, które mają folder (strony okrojone) —
    // bez tych drugich ich strony nigdy nie dostawałyby zmian szablonu (865 stron w 10.2026)
    const stubNames = Object.keys(dateMap).filter(n => !RICH[n] && fs.existsSync(path.join(ROOT, 'imieniny', nameSlug(n))));
    candidateNames = [...new Set([...Object.values(slugOwner), ...stubNames])];
  }

  // --check-duplication: tylko audyt powielania Znaczenie/Historia, bez generowania stron.
  // Użyj np. do skanowania całej bazy: node scripts/gen_static_pages.js --check-duplication
  if (checkDupOnly) {
    const names = onlyArg ? candidateNames : Object.keys(RICH);
    const flagged = checkDuplication(names, true);
    flagged.sort((a, b) => b.pct - a.pct);
    console.log(`Sprawdzonych imion: ${names.length} | Powyżej progu ${Math.round(DUP_THRESHOLD * 100)}%: ${flagged.length}`);
    flagged.forEach(f => console.log(`  ${f.pct}% ${f.name}`));
    return;
  }

  // Przy zmianach w name_descriptions_rich.js (hook pre-commit) ostrzeż o nowym/pogłębionym
  // powielaniu treści dla dotkniętych imion — PRZED zapisem statycznych stron.
  if (changedStaged) checkDuplication(candidateNames, quiet);

  if (!quiet && collisionLog.length) {
    console.log('--- Kolizje slugów wykryte i rozwiązane ---');
    collisionLog.forEach(l => console.log(l));
    console.log('---');
  }

  let processed = 0, written = 0, skippedNoFolder = 0, skippedNoDates = 0, unchanged = 0, patronAdded = 0;
  const writtenPaths = [];

  for (const name of candidateNames) {
    if (processed >= limit) break;
    const slug = nameSlug(name);
    const folder = path.join(ROOT, 'imieniny', slug);
    if (!fs.existsSync(folder)) { skippedNoFolder++; continue; }
    const page = buildPage(name);
    if (!page) { skippedNoDates++; continue; }
    processed++;
    const filePath = path.join(folder, 'index.html');
    const existing = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : '';
    if (existing === page) { unchanged++; continue; }
    if (page.includes('patron-section')) patronAdded++;
    if (!dryRun) {
      fs.writeFileSync(filePath, page, 'utf8');
    }
    written++;
    writtenPaths.push(path.relative(ROOT, filePath));
  }

  if (!quiet) {
    console.log(`Kandydatów do przetworzenia: ${candidateNames.length}`);
    console.log(`Przetworzonych (miały folder + daty + opis): ${processed}`);
    console.log(`Zapisanych/zmienionych: ${written}${dryRun ? ' (DRY RUN — nic nie zapisano)' : ''}`);
    console.log(`  w tym z dołączonym blokiem Patron/Patronka (z NAME_DB): ${patronAdded}`);
    console.log(`Bez zmian (już aktualne): ${unchanged}`);
    console.log(`Pominiętych (brak folderu): ${skippedNoFolder}`);
    console.log(`Pominiętych (brak dat w NAMES): ${skippedNoDates}`);
  }

  // W trybie hooka: zastaw zmienione pliki, żeby trafiły do tego samego commita.
  if (changedStaged && !dryRun && writtenPaths.length) {
    execSync('git add -- ' + writtenPaths.map(p => `"${p}"`).join(' '), { cwd: ROOT });
    if (!quiet) console.log(`Zastawiono (git add) ${writtenPaths.length} zregenerowanych plików.`);
  }
}

main();
