// Generuje sitemap-imieniny.xml skanujac rzeczywiste foldery imieniny/<slug>/index.html
// na dysku - to jest jedyne wiarygodne zrodlo prawdy o tym, ktore strony faktycznie
// istnieja i sa publikowane (nie wszystkie maja wpis w NAME_DESCRIPTIONS_RICH - reszta
// korzysta z prostszego zrodla opisow, ale strona i tak istnieje i powinna byc w sitemapie).
//
// Powod: sitemap-imieniny.xml nie mial ZADNEGO skryptu generujacego (w przeciwienstwie
// do sitemap-swieto.xml/sitemap-kartka.xml) - byl to plik zbudowany raz recznie/ad-hoc
// 30 lipca (2423 wpisy), wiec kazde nowe imie dodane pozniej cicho wypadalo z sitemapy
// bez zadnego mechanizmu synchronizacji. Znaleziono tak 17 brakujacych stron z pelna
// trescia (adriana, alfons, anatola, brunon, egidiusz, jowita, kasper, konstantyn,
// korneliusz, ludmila, maksymiliana, mechtylda, miriam, paraskewa, roland, symeon,
// teodozjusz) - realnych folderow jest 2440.
//
// Uzycie: node scripts/gen_sitemap_imieniny.js [--dry-run]

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const IMIENINY_DIR = path.join(ROOT, 'imieniny');
const DRY = process.argv.includes('--dry-run');

const slugs = fs.readdirSync(IMIENINY_DIR, { withFileTypes: true })
  .filter(d => d.isDirectory() && d.name !== 'miesiac')
  .map(d => d.name)
  .filter(slug => fs.existsSync(path.join(IMIENINY_DIR, slug, 'index.html')))
  .sort();

// Strony-huby /imieniny/miesiac/<slug>/ (12 miesiecy) - osobny podkatalog, dodawany osobno
const MIESIAC_DIR = path.join(IMIENINY_DIR, 'miesiac');
const miesiacSlugs = fs.existsSync(MIESIAC_DIR)
  ? fs.readdirSync(MIESIAC_DIR, { withFileTypes: true })
      .filter(d => d.isDirectory())
      .map(d => d.name)
      .filter(slug => fs.existsSync(path.join(MIESIAC_DIR, slug, 'index.html')))
      .sort()
  : [];

// strony z noindex nie naleza do sitemapy (zostaja w IMIENINY_SLUGS, bo linki do nich dzialaja)
const NOINDEX = new Set(require('./imiona_noindex.json').slugs);
const urls = [
  ...slugs.filter(s => !NOINDEX.has(s)).map(s => `  <url><loc>https://daybyday.today/imieniny/${s}/</loc><changefreq>yearly</changefreq><priority>0.6</priority></url>`),
  ...miesiacSlugs.map(s => `  <url><loc>https://daybyday.today/imieniny/miesiac/${s}/</loc><changefreq>yearly</changefreq><priority>0.6</priority></url>`),
].join('\n');
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;

const filePath = path.join(ROOT, 'sitemap-imieniny.xml');
const existing = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : '';
// <lastmod> dopisuje scripts/page_lastmod.js (data ostatniej zmiany TREŚCI strony, nie ostatniego commita)
let changed = existing.replace(/<lastmod>[^<]*<\/lastmod>/g, '') !== sitemap;
if (!DRY) {
  fs.writeFileSync(filePath, sitemap, 'utf8');
  require('./page_lastmod').applyToSitemapSafe(ROOT, 'sitemap-imieniny.xml');
  changed = fs.readFileSync(filePath, 'utf8') !== existing;
}

// imieniny_slugs.js (IMIENINY_SLUGS) - lista stron do bezpiecznego linkowania bezposredniego
// (index.html, imieniny.html, ranking-imion.html itd. linkuja do /imieniny/<slug>/ tylko gdy slug
// jest na liscie, w przeciwnym razie do imieniny.html?name=). Plik byl prowadzony recznie i
// rozjechal sie z folderami (31 istniejacych stron nie bylo na liscie, 7.10.2026) - teraz
// jest generowany z tego samego skanu folderow co sitemap.
const SLUGS_PATH = path.join(ROOT, 'imieniny_slugs.js');
const slugsExisting = fs.existsSync(SLUGS_PATH) ? fs.readFileSync(SLUGS_PATH, 'utf8') : '';
const slugsEol = slugsExisting.includes('\r\n') ? '\r\n' : '\n';
const firstLine = slugsExisting.split(/\r?\n/)[0] || '';
const slugsHeader = firstLine.startsWith('//')
  ? firstLine
  : '// Lista slugow, dla ktorych istnieje wygenerowana strona /imieniny/<slug>/ - uzywane do bezpiecznego linkowania bezposredniego (fallback na imieniny.html?name= gdy brak).';
const slugsContent = slugsHeader + slugsEol + 'const IMIENINY_SLUGS=new Set(' + JSON.stringify(slugs) + ');' + slugsEol;
const slugsChanged = slugsExisting !== slugsContent;
if (!DRY && slugsChanged) fs.writeFileSync(SLUGS_PATH, slugsContent, 'utf8');
console.log(`Folderow ze stronami (imieniny/<slug>/index.html): ${slugs.length}`);
console.log(`Stron-hubow miesiecznych (imieniny/miesiac/<slug>/index.html): ${miesiacSlugs.length}`);
console.log(slugsChanged ? `imieniny_slugs.js ${DRY ? '(dry-run, nie zapisano)' : 'zaktualizowany'} (${slugs.length} slugow)` : 'imieniny_slugs.js bez zmian');
console.log(changed ? `sitemap-imieniny.xml ${DRY ? '(dry-run, nie zapisano)' : 'zaktualizowany'}` : 'sitemap-imieniny.xml bez zmian');
