// Naprawia kartka-z-kalendarza.html (podmienia sparse mini-bazy na prawdziwe dane)
// i generuje statyczne strony kartka/<mm>-<dd>/index.html (366 dni) dla SEO.
//
// Zrodla danych:
//  - imieniny.html -> NAMES (imieniny per dzien)
//  - index.html    -> HOLIDAYS (nietypowe swieta) + PROVERBS_DAILY/PROVERBS_MONTH_POOL/PROVERBS_ARR (przyslowia)
//  - swieta_data.js -> SWIETA_DATA (powazne swieta ze slugami)
//  - swieto_slugs.js -> ktore slugi maja gotowa strone /swieto/<slug>/
//
// Uzycie: node scripts/gen_kartka.js [--dry-run]

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const DRY = process.argv.includes('--dry-run');

function readFile(f) { return fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/^﻿/, ''); }

// --- 1. NAMES z imieniny.html ---
const imieninyRaw = readFile('imieniny.html');
const namesMatch = imieninyRaw.match(/const NAMES=\r?\n(\[[\s\S]*?\r?\n\]);/);
if (!namesMatch) throw new Error('Nie znaleziono NAMES w imieniny.html');
const NAMES = eval(namesMatch[1]);
const nameMap = {}; // "m-d" -> [imiona]
for (const [m, d, names] of NAMES) {
  nameMap[`${m}-${d}`] = names;
}

// --- 2. HOLIDAYS (nietypowe) + PROVERBS_* z index.html ---
// HOLIDAYS mieszka w home_holidays.js (wydzielone z index.html 15.10.2026) - skladamy zrodlo, zeby extractConst/regexy dzialaly jak dotad
// POPULAR (imiona główne) mieszka w home_main.js (główny skrypt strony głównej wydzielony z index.html 15.10.2026)
const indexRaw = readFile('index.html') + '\n' + readFile('home_holidays.js') + '\n' + readFile('home_main.js');

// --- 2a. Imiona "główne" dnia — ta sama reguła co nagłówek na index.html:
// POPULAR ∩ tradycyjne kalendarze (imieniny_tradycyjne.js); gdy brak — 3 najpopularniejsze tradycyjne
const POPULAR = new Set(eval(indexRaw.match(/const POPULAR=new Set\((\[[^\]]*\])\)/)[1]));
// Popularność imion (liczba nosicieli, PESEL) — do kolejności „reszty” imion w widgecie (najpopularniejsze pierwsze)
const POP = (() => { const c = {}; try { vm.runInNewContext(readFile('name_popularity.js').replace(/const /g, 'var '), c); } catch (e) { return {}; } return c.NAME_POPULARITY || {}; })();
const tradCtx = {};
vm.runInNewContext(readFile('imieniny_tradycyjne.js').replace('const IMIENINY_TRAD', 'var IMIENINY_TRAD'), tradCtx);
const IMIENINY_TRAD = tradCtx.IMIENINY_TRAD;
function splitNames(key, names) {
  const trad = IMIENINY_TRAD[key];
  let main = names.filter(n => POPULAR.has(n) && (!trad || trad.includes(n)));
  if (!main.length && trad) { const top = trad.slice(0, 3); main = names.filter(n => top.includes(n)); }
  if (!main.length) main = names.slice(0, 3);
  return { main, rest: names.filter(n => !main.includes(n)) };
}
function extractConst(src, name) {
  const re = new RegExp(`const\\s+${name}\\s*=`);
  const m = src.match(re);
  if (!m) throw new Error(`Nie znaleziono ${name} w index.html`);
  const eq = m.index + m[0].length;
  // znajdz koniec instrukcji: srednik na poziomie zerowym nawiasow
  let depth = 0, i = eq;
  for (; i < src.length; i++) {
    const c = src[i];
    if (c === '[' || c === '{' || c === '(') depth++;
    if (c === ']' || c === '}' || c === ')') depth--;
    if (c === ';' && depth === 0) break;
  }
  return src.slice(eq, i);
}
const HOLIDAYS = eval(extractConst(indexRaw, 'HOLIDAYS'));
const holidayMap = {}; // "m-d" -> [{name,tag}]
for (const [d, m, name, , tag] of HOLIDAYS) {
  (holidayMap[`${m}-${d}`] = holidayMap[`${m}-${d}`] || []).push({ name, tag });
}

// PROVERBS_DAILY w index.html to IIFE odwolujaca sie do globalnego PROVERBS, ktory od kampanii
// weryfikacji przyslow (sierpien 2026) zyje w osobnym pliku przyslowia_data.js, laczonym przez
// <script src>. Node nie laduje tego automatycznie - trzeba oba zrodla zewaluowac w jednym
// wspolnym zasiegu (eval() per-wywolanie ma wlasny zasieg blokowy dla const/let).
const przyslowiaDataRaw = readFile('przyslowia_data.js'); // definiuje: const PROVERBS = {...}
// Od wydzielenia home_main.js (15.10.2026) PROVERBS_DAILY nie jest już stałą `const` w HTML, tylko budowane w buildProverbIndex()
// z PROVERBS — składamy je tu tą samą regułą (dzień-miesiąc -> lista przysłów).
const PROVERBS_DAILY = eval('(function(){' + przyslowiaDataRaw + '\nconst daily = {}; for (const m in PROVERBS) { PROVERBS[m].forEach(day => { daily[`${day.d}-${m}`] = day.p; }); } return daily;})()');
// Odtworz PROVERBS_MONTH_POOL dokladnie jak w index.html
function getSeason(m) {
  if (m === 12 || m <= 2) return 'zima';
  if (m <= 5) return 'wiosna';
  if (m <= 8) return 'lato';
  return 'jesien';
}
const SEASON_MONTHS = { zima: [12, 1, 2], wiosna: [3, 4, 5], lato: [6, 7, 8], jesien: [9, 10, 11] };
const PROVERBS_MONTH_POOL = (function () {
  const pool = {};
  Object.entries(PROVERBS_DAILY).forEach(([key, arr]) => {
    const mo = parseInt(key.split('-')[1]);
    if (!pool[mo]) pool[mo] = [];
    arr.forEach(p => { if (!pool[mo].includes(p)) pool[mo].push(p); });
  });
  const extra = {
    1: ['Jedna jaskółka wiosny nie czyni.', 'Pasuje jak kwiatek do kożucha.'],
    2: ['Jedna jaskółka wiosny nie czyni.', 'Pasuje jak kwiatek do kożucha.'],
    3: ['Jedna jaskółka wiosny nie czyni.', 'Konia kują, żaba nogę podstawia.', 'Czyj nasiew, tego plon.'],
    4: ['Kwiecień plecień — bo przeplata trochę zimy, trochę lata.', 'Czyj nasiew, tego plon.', 'Kto sieje wiatr, ten zbiera burze.'],
    5: ['Czyj nasiew, tego plon.', 'Kto sieje jarke tatarke i proso, to chodzi boso.', 'Siejesz wiatr – zbierasz burze.'],
    6: ['Czyja kosa pierwsza, tego miedza szersza.', 'Na Alberta sianokosów pełna sterta.', 'Kto sieje wiatr, ten zbiera burze.'],
    7: ['Czyja kosa pierwsza, tego miedza szersza.', 'Na Alberta sianokosów pełna sterta.'],
    8: ['I kwaśne jabłko robak toczy.', 'Jakie jabłko, taka skórka, jaka matka, taka córka.', 'Czyja kosa pierwsza, tego miedza szersza.'],
    9: ['I kwaśne jabłko robak toczy.', 'Jakie jabłko, taka skórka, jaka matka, taka córka.', 'Czyj nasiew, tego plon.'],
    10: ['I kwaśne jabłko robak toczy.', 'Pasuje jak kwiatek do kożucha.'],
    11: ['Pasuje jak kwiatek do kożucha.', 'Jedna jaskółka wiosny nie czyni.'],
    12: ['Pasuje jak kwiatek do kożucha.', 'Jedna jaskółka wiosny nie czyni.'],
  };
  Object.entries(extra).forEach(([mo, arr]) => {
    arr.forEach(p => { if (!pool[mo].includes(p)) pool[mo].push(p); });
  });
  return pool;
})();
// PROVERBS_ARR (plaska lista - ostateczny fallback w proverbsFor()) juz nie istnieje w
// index.html po tej samej restrukturyzacji - PROVERBS_DAILY ma teraz wpis dla praktycznie
// kazdego dnia (365/366), wiec ta galaz jest w praktyce nieosiagalna, ale zostawiamy bezpieczny
// odpowiednik (wszystkie przyslowia miesieczne spłaszczone) zamiast twardego bledu.
const PROVERBS_ARR = Object.values(PROVERBS_MONTH_POOL).flat();

// --- 3. SWIETA_DATA (powazne swieta ze slugami) + HOLIDAYS_DB ze swieto.html (pelna baza, w tym partie tematyczne) ---
const swietaDataRaw = readFile('swieta_data.js');
// SWIETA_DATA = SWIETA_DATA_STATIC.concat(computeMovableSwieta(...)) - zalezy od dwoch innych
// identyfikatorow zdefiniowanych wyzej w tym samym pliku, wiec (inaczej niz reszta extractConst()
// w tym generatorze) trzeba uruchomic caly plik w jednym kontekscie, nie tylko wyciac linie
// "const SWIETA_DATA = ...", inaczej eval() rzuca "SWIETA_DATA_STATIC is not defined". Ten sam
// wzorzec vm.runInContext co przy astroFuncsCode nizej.
const swietaDataSandbox = {};
vm.createContext(swietaDataSandbox);
vm.runInContext(swietaDataRaw + '\nthis.__swieta__ = SWIETA_DATA; this.__movable__ = SWIETA_DATA_MOVABLE;', swietaDataSandbox);
const SWIETA_DATA = swietaDataSandbox.__swieta__;
// Swieta RUCHOME (Wielkanoc +/- N dni) nie moga trafic do statycznych stron dnia MM-DD ani do
// HOLIDAYS_DB: ich data zmienia sie co roku, a SWIETA_DATA jest liczone dla roku, w ktorym
// uruchomiono generator - od 2027 strony pokazywalyby je w zlym dniu (znalezione 19.09.2026).
// kartka-z-kalendarza.html dolicza je w przegladarce dla wybranego roku (computeMovableSwieta).
const MOVABLE_SLUGS = new Set(swietaDataSandbox.__movable__.map(x => x[2]));
const MOVABLE_NAMES = new Set(swietaDataSandbox.__movable__.map(x => x[1]));
const majorByName = {}; // nazwa -> slug
for (const [d, m, name, slug] of SWIETA_DATA) { majorByName[name] = slug; }
const swietoHtmlRaw = readFile('swieto.html');
const hdbStart = swietoHtmlRaw.indexOf('const HOLIDAYS_DB = {');
const hdbBraceStart = swietoHtmlRaw.indexOf('{', hdbStart);
let hdbDepth = 0, hdbI = hdbBraceStart;
for (; hdbI < swietoHtmlRaw.length; hdbI++) {
  if (swietoHtmlRaw[hdbI] === '{') hdbDepth++;
  if (swietoHtmlRaw[hdbI] === '}') { hdbDepth--; if (hdbDepth === 0) { hdbI++; break; } }
}
const HOLIDAYS_DB = eval('(' + swietoHtmlRaw.slice(hdbBraceStart, hdbI) + ')');
for (const [slug, entry] of Object.entries(HOLIDAYS_DB)) { majorByName[entry.name] = slug; }

// SWIETA_DATA ("powazne swieta ze slugami" - panstwowe/koscielne/historyczne/miedzynarodowe/
// nieoficjalne/branzowe, 170 wpisow) nigdy nie bylo laczone do holidayMap ponizej - holidayMap
// budowal sie WYLACZNIE z lekkiej listy HOLIDAYS (nieoficjalne dni z index.html). Skutek: strona
// kartka-z-kalendarza.html i wszystkie 366 stron statycznych /kartka/<mm>-<dd>/ nigdy nie
// pokazywaly zadnego powazniejszego swieta (np. Boze Narodzenie, Nowy Rok, Swieto Niepodleglosci,
// Wniebowziecie NMP byly calkowicie nieobecne) - znalezione i naprawione 12.09.2026. Dopisujemy
// wpisy z SWIETA_DATA na poczatek listy danego dnia (bardziej "powazne" niz lekkie), z dedupem
// po nazwie na wypadek, gdyby to samo swieto figurowalo w obu zrodlach.
//
// NAME_ALIASES (z swieto_registry.js) - ta sama, juz istniejaca, recznie zweryfikowana lista
// ktorej gen_static_nietypowe_pages.js uzywa do pomijania duplikatow przy generowaniu stron
// /swieto/<slug>/ - bez niej "awansowane" swieto (pelna nazwa z SWIETA_DATA) zostawalo na
// liscie dnia OBOK swojego starszego aliasu z lekkiej listy HOLIDAYS (krotsza/uproszczona
// nazwa), oba linkujace do tej samej strony /swieto/<slug>/ (np. 16 wrzesnia: "Dzien
// Maszynisty" i "Europejski Dzien Maszynisty Kolejowego" obok siebie). Znalezione 16.09.2026,
// potwierdzone na 6 datach w roku (skan calego SWIETA_DATA vs HOLIDAYS/swieta-nietypowe.html).
const { NAME_ALIASES } = require('./swieto_registry');
for (const [d, m, name, slug, type] of SWIETA_DATA) {
  if (MOVABLE_SLUGS.has(slug)) continue;
  const key = `${m}-${d}`;
  let list = holidayMap[key] = holidayMap[key] || [];
  list = holidayMap[key] = list.filter(h => NAME_ALIASES[h.name] !== slug);
  if (!list.some(h => h.name === name)) list.unshift({ name, tag: type });
}

// Usun ruchome swieta rowniez z lekkiej listy HOLIDAYS (index.html) - po nazwie i przez aliasy.
for (const k of Object.keys(holidayMap)) {
  holidayMap[k] = holidayMap[k].filter(h => !MOVABLE_NAMES.has(h.name) && !MOVABLE_SLUGS.has(NAME_ALIASES[h.name]));
  if (!holidayMap[k].length) delete holidayMap[k];
}

// Swieta o ruchomej dacie liczonej regula "n-ty dzien tygodnia miesiaca" (swieta_floating.js)
// tez nie moga trafic na statyczne strony MM-DD ani do HOLIDAYS_DB: lekka lista HOLIDAYS ma dla
// nich date z jednego roku (2026), wiec strona /kartka/MM-DD/ pokazywalaby je w zlym dniu w kazdym
// innym roku (znalezione 27.09.2026). kartka-z-kalendarza.html dolicza je w przegladarce dla
// wybranego roku (floatingNamesOn).
const floatingSandbox = {};
vm.createContext(floatingSandbox);
vm.runInContext(readFile('swieta_floating.js') + '\nthis.__floating__ = SWIETA_FLOATING_BY_NAME;', floatingSandbox);
const FLOATING_NAMES = new Set(Object.keys(floatingSandbox.__floating__));
for (const k of Object.keys(holidayMap)) {
  holidayMap[k] = holidayMap[k].filter(h => !FLOATING_NAMES.has(h.name));
  if (!holidayMap[k].length) delete holidayMap[k];
}

// --- 4. swieto_slugs.js: ktore slugi maja gotowa strone ---
const swietoSlugsRaw = readFile('swieto_slugs.js');
const SWIETO_SLUGS = new Set(eval(swietoSlugsRaw.match(/new Set\((\[[\s\S]*?\])\)/)[1]));

// --- 4b. swieto_names.js: pelna mapa nazwa->slug (obejmuje tez ~1000 lekkich stron + aliasy) ---
const swietoNamesRaw = readFile('swieto_names.js');
const SWIETO_NAME_TO_SLUG = eval('(' + swietoNamesRaw.match(/const SWIETO_NAME_TO_SLUG=(\{[\s\S]*?\});/)[1] + ')');
Object.assign(majorByName, SWIETO_NAME_TO_SLUG);

// Dwa aliasy tego samego swieta z lekkiej listy (np. 14 III "Sprzeciwu Wobec Tam" i "Dzialan na rzecz
// Rzek", 20 IX "Dzien Parowki" i "Dzien Parowkozercy") linkowaly do tej samej strony dwa razy -
// zostaje pierwszy wpis na slug (2.11.2026, ten sam poprawek co w home_main.js)
for (const k of Object.keys(holidayMap)) {
  const seen = new Set();
  holidayMap[k] = holidayMap[k].filter(h => {
    const s = majorByName[h.name];
    if (!s) return true;
    if (seen.has(s)) return false;
    seen.add(s); return true;
  });
}

// --- 4c. Funkcje astro (sun/moon/zodiac) wyciagniete z kalendarz.html — ten sam wzorzec
// co scripts/gen_kalendarz_miesiace.js (jedno zrodlo prawdy, brak duplikacji algorytmu). ---
const kalendarzRaw = readFile('kalendarz.html');
const astroFuncsStart = kalendarzRaw.indexOf('function pad(n)');
const astroFuncsEnd = kalendarzRaw.indexOf('function goToDay');
if (astroFuncsStart === -1 || astroFuncsEnd === -1) throw new Error('Nie znaleziono bloku funkcji sun/moon w kalendarz.html');
const astroFuncsCode = kalendarzRaw.slice(astroFuncsStart, astroFuncsEnd);
const astroSandbox = {};
vm.createContext(astroSandbox);
vm.runInContext(astroFuncsCode + '\nthis.__calc__ = { sunTimesFor, getMoonPhaseCompact, getSunZodiac };', astroSandbox);
const { sunTimesFor, getMoonPhaseCompact, getSunZodiac } = astroSandbox.__calc__;
const ASTRO_YEAR = 2026; // rok referencyjny do liczenia wschod/zachod/faza ksiezyca (te same daty co reszta strony)
// 29 lutego nie istnieje w 2026 (nie przestepny) - kalendarz.html liczy dzien roku jako
// mo[month-1]+day bez sprawdzania czy data istnieje w danym roku, wiec dla (2026,2,29) wyszlyby
// po cichu wartosci matematycznie tozsame z 1 marca. Uzywamy najblizszego roku przestepnego
// TYLKO dla tego jednego dnia, zeby liczba dni w roku (366) byla spojna z algorytmem.
function astroYearFor(m, d) { return (m === 2 && d === 29) ? 2028 : ASTRO_YEAR; }

// --- 5. Dla kazdego dnia roku (365 + 29 lutego) policz ostateczna liste przyslow (fallback jak w index.html) ---
const MONTH_DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]; // luty z 29 (rok przestepny) dla kompletnosci
function proverbsFor(m, d, dayOfYearApprox) {
  const key = `${d}-${m}`;
  if (PROVERBS_DAILY[key]) return PROVERBS_DAILY[key];
  const monthPool = PROVERBS_MONTH_POOL[m] || [];
  const season = getSeason(m);
  const seasonPool = SEASON_MONTHS[season].filter(sm => sm !== m).flatMap(sm => PROVERBS_MONTH_POOL[sm] || []);
  // jak w index.html: preferuj pule wlasnego miesiaca (29 lutego nie moze dostac przyslowia o grudniu)
  const combined = monthPool.length ? monthPool : [...monthPool, ...seasonPool];
  if (combined.length > 0) return [combined[(dayOfYearApprox - 1) % combined.length]];
  return [PROVERBS_ARR[(dayOfYearApprox - 1) % PROVERBS_ARR.length]];
}

function nameSlug(n) { return n.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l').replace(/[^a-z0-9-]/g, ''); }

// Niektore imiona z kalendarza NAMES nie maja wlasnej strony /imieniny/<slug>/ (folder w ogole
// nie istnieje - inny, gorszy przypadek niz "folder bez tresci"). Linkowanie do nich dawalo
// realne 404 na 76 imionach / 157 linkach (znalezione skanem 28.08.2026) - sprawdzamy istnienie
// folderu przed wygenerowaniem linku, tak jak juz robi to gen_static_swieto_pages.js dla `related`.
const nameHasPageCache = new Map();
function nameHasPage(n) {
  if (!nameHasPageCache.has(n)) {
    nameHasPageCache.set(n, fs.existsSync(path.join(ROOT, 'imieniny', nameSlug(n))));
  }
  return nameHasPageCache.get(n);
}

const MONTH_GEN = ['', 'stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];
const pad2 = n => String(n).padStart(2, '0');

// --- Zbuduj kompletne dane dla wszystkich 366 dni ---
const days = [];
let doy = 0;
for (let m = 1; m <= 12; m++) {
  for (let d = 1; d <= MONTH_DAYS[m - 1]; d++) {
    doy++;
    const key = `${m}-${d}`;
    days.push({
      m, d, key, doy,
      names: nameMap[key] || [],
      holidays: holidayMap[key] || [],
      proverbs: proverbsFor(m, d, doy),
    });
  }
}

console.log(`Zbudowano dane dla ${days.length} dni.`);
console.log(`Dni z imionami: ${days.filter(x => x.names.length).length}/${days.length}`);
console.log(`Dni ze swietami: ${days.filter(x => x.holidays.length).length}/${days.length}`);
console.log(`Dni z przyslowiem: ${days.filter(x => x.proverbs.length).length}/${days.length} (powinno byc 366/366 dzieki fallbackowi)`);

// ============================================================
// CZESC A: Podmien sparse bazy w kartka-z-kalendarza.html na prawdziwe
// ============================================================
function buildRealDbLiterals() {
  const namesObj = {};
  const holidaysObj = {};
  const proverbsObj = {};
  for (const day of days) {
    if (day.names.length) { const s = splitNames(day.key, day.names); namesObj[day.key] = s.main.concat(s.rest); } // główne imiona dnia na początku
    if (day.holidays.length) holidaysObj[day.key] = day.holidays.map(h => h.name);
    proverbsObj[day.key] = day.proverbs; // zawsze niepuste dzieki fallbackowi
  }
  return {
    namesLit: JSON.stringify(namesObj),
    holidaysLit: JSON.stringify(holidaysObj),
    proverbsLit: JSON.stringify(proverbsObj),
  };
}

function patchKartkaHtml() {
  let html = readFile('kartka-z-kalendarza.html');
  const { namesLit, holidaysLit, proverbsLit } = buildRealDbLiterals();

  const namesBlockRe = /(?:\/\/[^\r\n]*\r?\n)?const NAMES_DB = \{[\s\S]*?\};/;
  const proverbsBlockRe = /(?:\/\/[^\r\n]*\r?\n)?const PROVERBS_DB = \{[\s\S]*?\};/;
  const holidaysBlockRe = /(?:\/\/[^\r\n]*\r?\n)?const HOLIDAYS_DB = \{[\s\S]*?\};/;

  if (!namesBlockRe.test(html)) throw new Error('Nie znaleziono bloku NAMES_DB do podmiany');
  if (!proverbsBlockRe.test(html)) throw new Error('Nie znaleziono bloku PROVERBS_DB do podmiany');
  if (!holidaysBlockRe.test(html)) throw new Error('Nie znaleziono bloku HOLIDAYS_DB do podmiany');

  html = html.replace(namesBlockRe, `// Imieniny — pełna baza (zsynchronizowana z imieniny.html)\nconst NAMES_DB = ${namesLit};`);
  html = html.replace(proverbsBlockRe, `// Przysłowia — z fallbackiem dzień→miesiąc→pora roku (zsynchronizowane z index.html), każdy dzień ma wpis\nconst PROVERBS_DB = ${proverbsLit};`);
  html = html.replace(holidaysBlockRe, `// Święta — pełna baza nietypowych świąt (zsynchronizowana z index.html)\nconst HOLIDAYS_DB = ${holidaysLit};`);

  // renderDay() bierze provs[0]/[1] — z fallbackiem provs[1] czesto nie istnieje, to juz obsluzone w HTML.
  if (!DRY) fs.writeFileSync(path.join(ROOT, 'kartka-z-kalendarza.html'), html, 'utf8');
  console.log(`kartka-z-kalendarza.html ${DRY ? '(dry-run, nie zapisano)' : 'zaktualizowany'} — NAMES_DB/HOLIDAYS_DB/PROVERBS_DB podmienione na pelne dane.`);
}

// ============================================================
// CZESC B: Generuj statyczne strony kartka/<mm>-<dd>/index.html
// ============================================================
function esc(s) { return String(s).replace(/"/g, '&quot;'); }

// Serializuje obiekt do <script type="application/ld+json">, escapujac "<" jako \u003c
// zeby tresc nigdy nie mogla przedwczesnie zamknac tagu <script> (ten sam wzorzec co w
// gen_static_swieto_pages.js/gen_kalendarz_miesiace.js).
function jsonLdScript(obj) {
  return `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;
}

// Przycina opis do ~155 znakow (limit snippetu Google/Bing) na granicy slowa, z wielokropkiem.
function truncateDesc(str, maxLen = 155) {
  if (str.length <= maxLen) return str;
  const cut = str.slice(0, maxLen);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trim() + '…';
}

function buildStaticPage(day) {
  const { m, d } = day;
  const slug = `${pad2(m)}-${pad2(d)}`;
  const dateLabel = `${d} ${MONTH_GEN[m]}`;

  const nameLink = n => nameHasPage(n) ? `<a href="/imieniny/${nameSlug(n)}/">${n}</a>` : n;
  const { main: mainNames, rest: restNames } = splitNames(day.key, day.names);
  const namesHtml = day.names.length
    ? `<strong>${mainNames.map(nameLink).join(', ')}</strong>` + (restNames.length ? ` — a także: ${restNames.map(nameLink).join(', ')}` : '')
    : 'brak danych o imieninach dla tego dnia';

  const holidaysHtml = day.holidays.length
    ? `<ul>${day.holidays.map(h => {
        const slugMajor = majorByName[h.name];
        const href = slugMajor && SWIETO_SLUGS.has(slugMajor) ? `/swieto/${slugMajor}/` : `/swieta-nietypowe.html?q=${encodeURIComponent(h.name)}`;
        return `<li><a href="${href}">${esc(h.name)}</a></li>`;
      }).join('')}</ul>`
    : '<p>Brak odnotowanych świąt tego dnia w bazie.</p>';

  const proverbHtml = day.proverbs.map(p => `<p>${esc(p)}</p>`).join('');

  const astroYear = astroYearFor(m, d);
  const sun = sunTimesFor(astroYear, m, d);
  // Faza Ksiezyca i znak Ksiezyca celowo NIE sa na statycznej stronie: liczone dla ASTRO_YEAR (2026)
  // dawalyby zla faze w kazdym innym roku (Ksiezyc przesuwa sie o ~11 dni rocznie wzgledem daty).
  // Poprzednia wersja dodatkowo podpisywala znak zodiaku Ksiezyca jako "Faza ksiezyca" (bez nazwy
  // fazy) - znalezione 27.09.2026. Faza na wybrany dzien i rok: kartka-z-kalendarza.html.
  const zodiac = getSunZodiac(m, d);
  const astroHtml = `<p>Wschód słońca: <strong>${esc(sun.rise)}</strong> · Zachód: <strong>${esc(sun.set)}</strong> · Długość dnia: ${esc(sun.len)}</p><p>Słońce w znaku: ${esc(zodiac)}</p>`;

  const metaDescParts = [];
  if (day.names.length) metaDescParts.push(`Imieniny: ${mainNames.slice(0, 3).join(', ')}`);
  if (day.holidays.length) metaDescParts.push(`Święta i dni tematyczne: ${day.holidays.length}`);
  metaDescParts.push(`Wschód słońca o ${sun.rise}`);
  const metaDesc = truncateDesc(`${dateLabel}. ${metaDescParts.join('. ')}. Sprawdź, co przypada na ten dzień.`);

  const prevIdx = (day.doy - 2 + 366) % 366;
  const nextIdx = day.doy % 366;
  const prevSlugRef = days[prevIdx] ? `${pad2(days[prevIdx].m)}-${pad2(days[prevIdx].d)}` : null;
  const nextSlugRef = days[nextIdx] ? `${pad2(days[nextIdx].m)}-${pad2(days[nextIdx].d)}` : null;

  const pageUrl = `https://daybyday.today/kartka/${slug}/`;
  const breadcrumbItems = [
    { name: 'DaybyDay', url: 'https://daybyday.today/' },
    { name: 'Kartka z kalendarza', url: 'https://daybyday.today/kartka-z-kalendarza.html' },
    { name: dateLabel, url: pageUrl },
  ];
  const breadcrumbHtml = `<nav class="breadcrumb" aria-label="breadcrumb">${breadcrumbItems.map((it, i) => i === breadcrumbItems.length - 1 ? `<span>${esc(it.name)}</span>` : `<a href="${it.url}">${esc(it.name)}</a>`).join(' › ')}</nav>`;
  const articleLd = jsonLdScript({
    '@context': 'https://schema.org', '@type': 'Article',
    headline: `${dateLabel} — kartka z kalendarza`, description: metaDesc, url: pageUrl,
    inLanguage: 'pl', isPartOf: { '@type': 'WebSite', name: 'DaybyDay', url: 'https://daybyday.today/' },
  });
  const breadcrumbLd = jsonLdScript({
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: breadcrumbItems.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, item: it.url })),
  });

  return `<!DOCTYPE html>
<html lang="pl">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <!-- Statystyki dopiero po zgodzie -->
  <script src="/consent.js"></script>
  <title>${dateLabel} — kartka z kalendarza | DaybyDay</title>
  <meta name="description" content="${esc(metaDesc)}">
  <link rel="canonical" href="${pageUrl}">
  <meta property="og:title" content="${dateLabel} — kartka z kalendarza | DaybyDay">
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
    :root { --bg:#F8F7F5; --text:#1A1916; --muted2:#888; --border:#e5e3de; color-scheme: light dark; }
    [data-theme="dark"] { --bg:#111110; --text:#F0EDE8; --muted2:#8A8680; --border:#2C2A27; }
    html { font-size: 112%; }
    body { font-family: Georgia, serif; max-width: 680px; margin: 2rem auto; padding: 0 1rem; color: var(--text); background: var(--bg); line-height: 1.7; }
    h1 { font-size: 2rem; margin-bottom: .25rem; }
    .breadcrumb { font-size: .8rem; color: var(--muted2); margin-bottom: 1rem; }
    .breadcrumb a { color: var(--muted2); }
    .breadcrumb a:hover { color: var(--text); }
    .section-label { font-size: .75rem; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; color: var(--muted2); margin: 1.5rem 0 .5rem; }
    ul { padding-left: 1.2rem; }
    a { color: var(--text); }
    .daynav { display: flex; justify-content: space-between; margin-top: 2rem; font-size: .9rem; }
    #themeToggle { position: fixed; top: .75rem; right: .75rem; background: none; border: 1px solid var(--border); border-radius: 8px; width: 32px; height: 32px; cursor: pointer; font-size: 14px; color: var(--muted2); font-family: inherit; line-height: 1; display: flex; align-items: center; justify-content: center; }
    #themeToggle:hover { background: var(--border); }
    #themeToggle::before { content: ''; width: 17px; height: 17px; background: currentColor; -webkit-mask: url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z'/></svg>") center/contain no-repeat; mask: url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z'/></svg>") center/contain no-repeat; }
    [data-theme="dark"] #themeToggle::before { -webkit-mask-image: url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><circle cx='12' cy='12' r='4'/><path d='M12 2v2'/><path d='M12 20v2'/><path d='m4.93 4.93 1.41 1.41'/><path d='m17.66 17.66 1.41 1.41'/><path d='M2 12h2'/><path d='M20 12h2'/><path d='m6.34 17.66-1.41 1.41'/><path d='m19.07 4.93-1.41 1.41'/></svg>"); mask-image: url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><circle cx='12' cy='12' r='4'/><path d='M12 2v2'/><path d='M12 20v2'/><path d='m4.93 4.93 1.41 1.41'/><path d='m17.66 17.66 1.41 1.41'/><path d='M2 12h2'/><path d='M20 12h2'/><path d='m6.34 17.66-1.41 1.41'/><path d='m19.07 4.93-1.41 1.41'/></svg>"); }
  </style>
</head>
<body>
  <button id="themeToggle" onclick="var d=document.documentElement,t=d.getAttribute('data-theme')==='dark'?'light':'dark';d.setAttribute('data-theme',t);localStorage.setItem('dbd-theme',t);" aria-label="Przełącz tryb ciemny/jasny" title="Tryb ciemny/jasny"></button>
  ${breadcrumbHtml}
  <h1>${dateLabel}</h1>
  <div class="section-label">Imieniny</div>
  <p>${namesHtml}</p>
  <div class="section-label">Święta i wydarzenia</div>
  ${holidaysHtml}
  <div class="section-label">Wschód i zachód słońca</div>
  ${astroHtml}
  <div class="section-label">Przysłowie na ten dzień</div>
  ${proverbHtml}
  <div class="daynav">
    ${prevSlugRef ? `<a href="/kartka/${prevSlugRef}/">← poprzedni dzień</a>` : '<span></span>'}
    ${nextSlugRef ? `<a href="/kartka/${nextSlugRef}/">następny dzień →</a>` : '<span></span>'}
  </div>
  <p><a href="/kartka-z-kalendarza.html?date=${ASTRO_YEAR}-${pad2(m)}-${pad2(d)}">Zobacz jako interaktywną kartę →</a></p>
  <p><a href="/">← DaybyDay</a></p>
</body>
</html>
`;
}

// Kompaktowa, osadzalna wersja karty dnia (do <iframe> na obcych stronach) — cel: backlink z
// serwisów, ktore wstawia widget u siebie (ten sam wzorzec co "Kartka z kalendarza na dzis" u
// kalendarzswiat.pl, potwierdzony jako duze zrodlo ich backlinkow przez Bing Webmaster Tools).
function buildWidgetPage(day) {
  const { m, d } = day;
  const slug = `${pad2(m)}-${pad2(d)}`;
  const dateLabel = `${d} ${MONTH_GEN[m]}`;

  const namesHtml = day.names.length
    ? (s => s.main.concat(s.rest.slice().sort((x, y) => (POP[y] || 0) - (POP[x] || 0))))(splitNames(day.key, day.names)).slice(0, 6).map(n => nameHasPage(n) ? `<a href="https://daybyday.today/imieniny/${nameSlug(n)}/" target="_top">${esc(n)}</a>` : esc(n)).join(', ')
    : '—';

  let holidayHtml = '';
  if (day.holidays.length) {
    const h = day.holidays[0];
    const slugMajor = majorByName[h.name];
    const href = slugMajor && SWIETO_SLUGS.has(slugMajor)
      ? `https://daybyday.today/swieto/${slugMajor}/`
      : `https://daybyday.today/swieta-nietypowe.html?q=${encodeURIComponent(h.name)}`;
    holidayHtml = `<div class="label">Dziś obchodzimy</div><div><a href="${href}" target="_top">${esc(h.name)}</a></div>`;
  }

  return `<!DOCTYPE html>
<html lang="pl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${dateLabel} — DaybyDay</title>
<meta name="robots" content="noindex, nofollow">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { background: transparent; }
  body { font-family: Georgia, serif; color: #1A1916; padding: 8px; font-size: 14px; line-height: 1.5; }
  .card { border: 1px solid #E8E5E0; border-radius: 12px; padding: 12px 14px; background: #FFFFFF; display: flex; flex-direction: column; max-height: calc(100vh - 16px); }
  .content { min-height: 0; overflow: auto; }
  .date, .brand { flex: none; }
  .date { font-size: 1.35rem; font-weight: 600; margin-bottom: .4rem; }
  .label { font-size: .66rem; font-weight: 700; letter-spacing: .07em; text-transform: uppercase; color: #6B6762; margin: .65rem 0 .2rem; }
  a { color: #1A1916; }
  .brand { display: block; margin-top: .75rem; padding-top: .6rem; border-top: 1px solid #E8E5E0; font-size: .7rem; color: #6B6762; text-decoration: none; font-family: Georgia, serif; }
  .brand b { color: #1A1916; }
</style>
</head>
<body>
  <div class="card">
    <div class="date">${dateLabel}</div>
    <div class="content">
    <div class="label">Imieniny</div>
    <div>${namesHtml}</div>
    ${holidayHtml}
    </div>
    <a class="brand" href="https://daybyday.today/kartka/${slug}/" target="_top">Kartka z kalendarza — <b>DaybyDay.today</b></a>
  </div>
</body>
</html>
`;
}

function genStaticPages() {
  let written = 0;
  let widgetsWritten = 0;
  for (const day of days) {
    const slug = `${pad2(day.m)}-${pad2(day.d)}`;
    const folder = path.join(ROOT, 'kartka', slug);
    if (!DRY && !fs.existsSync(folder)) fs.mkdirSync(folder, { recursive: true });
    const filePath = path.join(folder, 'index.html');
    const page = buildStaticPage(day);
    const existing = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : '';
    if (existing !== page) {
      if (!DRY) fs.writeFileSync(filePath, page, 'utf8');
      written++;
    }

    const widgetFolder = path.join(folder, 'widget');
    if (!DRY && !fs.existsSync(widgetFolder)) fs.mkdirSync(widgetFolder, { recursive: true });
    const widgetPath = path.join(widgetFolder, 'index.html');
    const widgetPage = buildWidgetPage(day);
    const widgetExisting = fs.existsSync(widgetPath) ? fs.readFileSync(widgetPath, 'utf8') : '';
    if (widgetExisting !== widgetPage) {
      if (!DRY) fs.writeFileSync(widgetPath, widgetPage, 'utf8');
      widgetsWritten++;
    }
  }
  console.log(`Statyczne strony /kartka/*/: ${written} zapisanych/zmienionych z ${days.length} (${DRY ? 'DRY RUN' : 'zapisano'}).`);
  console.log(`Widgety /kartka/*/widget/: ${widgetsWritten} zapisanych/zmienionych z ${days.length} (${DRY ? 'DRY RUN' : 'zapisano'}). Nie w sitemap (noindex, przeznaczone do osadzania).`);

  // kartka_slugs.js
  const allSlugs = days.map(d => `${pad2(d.m)}-${pad2(d.d)}`).sort();
  const slugsContent = `// Lista slugow /kartka/<mm-dd>/ (366 dni) — wszystkie zawsze istnieja.\nconst KARTKA_SLUGS=new Set(${JSON.stringify(allSlugs)});\n`;
  if (!DRY) fs.writeFileSync(path.join(ROOT, 'kartka_slugs.js'), slugsContent, 'utf8');
  console.log(`kartka_slugs.js ${DRY ? '(dry-run, nie zapisano)' : 'zapisany'}.`);

  // sitemap-kartka.xml
  const urls = days.map(d => `  <url><loc>https://daybyday.today/kartka/${pad2(d.m)}-${pad2(d.d)}/</loc><changefreq>yearly</changefreq><priority>0.5</priority></url>`).join('\n');
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
  if (!DRY) {
    fs.writeFileSync(path.join(ROOT, 'sitemap-kartka.xml'), sitemap, 'utf8');
    // <lastmod> = data ostatniej zmiany TREŚCI strony (nie ostatniego commita) - patrz scripts/page_lastmod.js
    require('./page_lastmod').applyToSitemapSafe(ROOT, 'sitemap-kartka.xml');
  }
  console.log(`sitemap-kartka.xml ${DRY ? '(dry-run, nie zapisano)' : 'zapisany'} (366 URLi).`);
}

// ============================================================
main();
function main() {
  patchKartkaHtml();
  genStaticPages();
}
