// Kontrola: każde „główne zdrobnienie” z scripts/name_main_diminutive.js (trafia do tytułu, h1 i opisu meta strony
// /imieniny/<slug>/) musi występować w sekcji „Zdrobnienia” opisu imienia w name_descriptions_rich.js — inaczej strona
// głosi w nagłówku zdrobnienie, którego sama nie potwierdza (24.12.2026: 29 niezgodności po ścisłym przeglądzie imion).
// Użycie: node scripts/check_main_diminutive.js   (kod wyjścia 1 przy niezgodności)
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const MAIN_DIM = require('./name_main_diminutive.js');
const lines = fs.readFileSync(path.join(ROOT, 'name_descriptions_rich.js'), 'utf8').split(/\r?\n/);

function lastEntry(name) {
  const re = new RegExp('^ *[\'"]' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[\'"]: ');
  let found = '';
  for (const l of lines) if (re.test(l)) found = l; // przy zduplikowanych kluczach obowiązuje ostatni wpis
  return found;
}

let bad = 0;
for (const [name, dim] of Object.entries(MAIN_DIM)) {
  const l = lastEntry(name);
  if (!l) { console.log('BRAK WPISU W OPISACH: ' + name + ' -> ' + dim); bad++; continue; }
  const m = l.match(/<h3>Zdrobnienia<\/h3><p>([^<]*)<\/p>/);
  const forms = m ? m[1].split(',').map(x => x.trim()).filter(Boolean) : [];
  if (!forms.includes(dim)) {
    console.log('NIEZGODNE: ' + name + ' -> ' + dim + ' | sekcja Zdrobnienia: ' + (m ? m[1].slice(0, 80) : 'brak sekcji'));
    bad++;
  }
}
console.log('Sprawdzonych głównych zdrobnień: ' + Object.keys(MAIN_DIM).length + ' | niezgodnych: ' + bad);
process.exit(bad ? 1 : 0);
