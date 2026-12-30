// Wspólna baza danych świąt i dni obchodzonych — jedno źródło prawdy
// używane przez swieta.html (pełna lista z filtrami) i index.html (widżet "Najbliższe ważne daty").
// Format: [dzień, miesiąc, nazwa, slug, typ(y) rozdzielone spacją]
//
// Święta ruchome (liczone względem Wielkanocy) NIE są tu wpisane na sztywno - patrz
// SWIETA_DATA_MOVABLE_OFFSETS i computeMovableSwieta() niżej. Wczesniej byly zakodowane
// na sztywno dla 2026 r., z reczna łatka na 2027 w swieta.html (MOVABLE_2027) - index.html
// w ogole nie mial tej łatki, wiec od 1 stycznia 2027 pokazywalby cicho bledne daty
// (ten sam wzorzec bledu co przy fazach ksiezyca/wschodach slonca, patrz CLAUDE.md).
// Naprawione 4.09.2026: te same przesuniecia co w kalendarz-liturgiczny.html (algorytm
// Meeusa/Jonesa/Butchera), zweryfikowane obliczeniowo zgodnie z poprzednimi sztywnymi
// wartosciami dla 2026 i 2027 (13/13 dopasowan).
const SWIETA_DATA_STATIC=[
  [1,1,'Nowy Rok','nowy-rok','panstwowe koscielne'],
  [6,1,'Trzech Króli (Objawienie Pańskie)','trzech-kroli','koscielne'],
  [21,1,'Dzień Babci','dzien-babci','nieoficjalne'],
  [22,1,'Dzień Dziadka','dzien-dziadka','nieoficjalne'],
  [27,1,'Międzynarodowy Dzień Pamięci o Ofiarach Holokaustu','dzien-pamieci-holokaustu','miedzynarodowe'],
  [28,1,'Europejski Dzień Ochrony Danych Osobowych','dzien-ochrony-danych','miedzynarodowe'],
  [26,1,'Światowy Dzień Celnictwa','dzien-celnika','branzowe'],
  [2,2,'Dzień Handlowca','dzien-handlowca','branzowe'],
  [2,2,'Matki Bożej Gromnicznej (Dzień Świeczki)','gromniczna','koscielne'],
  [8,2,'Dzień Tradycji Służby Więziennej','dzien-sluzby-wieziennej','branzowe'],
  [21,2,'Międzynarodowy Dzień Przewodnika Turystycznego','dzien-przewodnika-turystycznego','branzowe'],
  [21,2,'Międzynarodowy Dzień Języka Ojczystego','dzien-jezyka-ojczystego','miedzynarodowe'],
  [22,2,'Dzień Ofiar Przestępstw','dzien-ofiar-przestepstw','branzowe'],
  [23,2,'Międzynarodowy Dzień Walki z Depresją','dzien-walki-z-depresja','miedzynarodowe'],
  [17,2,'Dzień Służby Cywilnej','dzien-sluzby-cywilnej','branzowe'],
  [14,2,'Walentynki — Dzień Zakochanych','walentynki','nieoficjalne'],
  [14,2,'Narodowy Dzień Pamięci Żołnierzy Armii Krajowej','dzien-pamieci-zolnierzy-armii-krajowej','panstwowe'],
  [19,2,'Dzień Nauki Polskiej','dzien-nauki-polskiej','panstwowe'],
  [1,3,'Narodowy Dzień Pamięci „Żołnierzy Wyklętych”','dzien-pamieci-zolnierzy-wykletych','panstwowe'],
  [3,3,'Międzynarodowy Dzień Pisarzy i Pisarek','dzien-pisarzy','branzowe'],
  [5,3,'Międzynarodowy Dzień Świadomości Rozbrojenia i Nierozprzestrzeniania Broni','miedzynarodowy-dzien-swiadomosci-rozbrojenia','miedzynarodowe'],
  [8,3,'Międzynarodowy Dzień Kobiet','dzien-kobiet','miedzynarodowe nieoficjalne'],
  [10,3,'Dzień Mężczyzn','dzien-mezczyzn','nieoficjalne'],
  [11,3,'Dzień Sołtysa','dzien-soltysa','branzowe'],
  [15,3,'Światowy Dzień Praw Konsumenta','dzien-praw-konsumenta','miedzynarodowe'],
  [19,3,'Św. Józefa, patrona rzemieślników','dzien-przedsiebiorcy','branzowe'],
  [21,3,'Dzień Wagarowicza / Pierwszy Dzień Wiosny','dzien-wiosny','nieoficjalne'],
  [21,3,'Topienie Marzanny','topienie-marzanny','nieoficjalne'],
  [21,3,'Międzynarodowy Dzień Lasów','dzien-lasow','miedzynarodowe'],
  [22,3,'Światowy Dzień Wody','dzien-wody','miedzynarodowe'],
  [23,3,'Światowy Dzień Meteorologii','dzien-meteorologii','branzowe'],
  [24,3,'Narodowy Dzień Pamięci Polaków ratujących Żydów pod okupacją niemiecką','dzien-pamieci-polakow-ratujacych-zydow','panstwowe'],
  [27,3,'Międzynarodowy Dzień Teatru','dzien-teatru','branzowe'],
  [29,3,'Dzień Metalowca','dzien-metalowca','branzowe'],
  [1,4,'Prima Aprilis','prima-aprilis','nieoficjalne'],
  [5,4,'Międzynarodowy Dzień Sumienia','miedzynarodowy-dzien-sumienia','miedzynarodowe'],
  [7,4,'Światowy Dzień Zdrowia','dzien-zdrowia','miedzynarodowe'],
  [12,4,'Dzień Kosmonautyki','dzien-kosmonautyki','branzowe'],
  [12,4,'Dzień Inwalidy Wojennego','dzien-inwalidy-wojennego','panstwowe'],
  [13,4,'Dzień Pamięci Ofiar Zbrodni Katyńskiej','dzien-pamieci-ofiar-zbrodni-katynskiej','panstwowe'],
  [14,4,'Święto Chrztu Polski','swieto-chrztu-polski','panstwowe'],
  [16,4,'Dzień Sapera (Święto Wojsk Inżynieryjnych)','dzien-sapera','branzowe'],
  [22,4,'Dzień Ziemi','dzien-ziemi','miedzynarodowe'],
  [23,4,'Światowy Dzień Książki i Praw Autorskich','dzien-ksiazki','miedzynarodowe'],
  [25,4,'Międzynarodowy Dzień Sekretarki i Asystentki','dzien-sekretarki','branzowe'],
  [26,4,'Dzień Drogowca i Transportowca','dzien-drogowca','branzowe'],
  [27,4,'Światowy Dzień Grafika','dzien-grafika','branzowe'],
  [28,4,'Światowy Dzień Bezpieczeństwa i Ochrony Zdrowia w Pracy','dzien-bhp','branzowe'],
  [1,5,'Święto Pracy','swieto-pracy','panstwowe miedzynarodowe'],
  [2,5,'Dzień Flagi Rzeczypospolitej Polskiej','dzien-flagi','panstwowe'],
  [2,5,'Dzień Polonii i Polaków za Granicą','dzien-polonii','panstwowe'],
  [3,5,'Święto Konstytucji 3 Maja','konstytucja-3-maja','panstwowe'],
  [4,5,'Dzień Strażaka','dzien-strazaka','branzowe'],
  [4,5,'Dzień Hutnika','dzien-hutnika','branzowe'],
  [8,5,'Narodowy Dzień Zwycięstwa','dzien-zwyciestwa','panstwowe'],
  [8,5,'Dzień Bibliotekarza i Bibliotek','dzien-bibliotekarza','branzowe'],
  [8,5,'Krajowy Dzień Położnej','dzien-poloznej','branzowe'],
  [9,5,'Dzień Europy','dzien-europy','miedzynarodowe'],
  [11,5,'Dzień Doradcy Podatkowego','dzien-doradcy-podatkowego','branzowe'],
  [12,5,'Międzynarodowy Dzień Pielęgniarki i Położnej','dzien-pielegniarki','branzowe'],
  [15,5,'Międzynarodowy Dzień Rodzin','dzien-rodzin','miedzynarodowe'],
  [16,5,'Święto Straży Granicznej','swieto-strazy-granicznej','branzowe'],
  [18,5,'Krajowy Dzień Fryzjera i Kosmetyczki','dzien-fryzjera','branzowe'],
  [18,5,'Międzynarodowy Dzień Muzeów','dzien-muzeow','branzowe'],
  [23,5,'Dzień Spedytora','dzien-spedytora','branzowe'],
  [24,5,'Święto Wojsk Specjalnych','dzien-wojsk-specjalnych','branzowe'],
  [25,5,'Dzień Piwowara','dzien-piwowara','branzowe'],
  [26,5,'Dzień Matki','dzien-matki','nieoficjalne'],
  [27,5,'Dzień Samorządu Terytorialnego','dzien-samorzadu-terytorialnego','panstwowe'],
  [27,5,'Ogólnopolski Dzień Diagnosty Laboratoryjnego','dzien-diagnosty-laboratoryjnego','branzowe'],
  [29,5,'Dzień Weterana Działań poza Granicami Państwa','dzien-weterana','panstwowe'],
  [1,6,'Dzień Dziecka','dzien-dziecka','nieoficjalne'],
  [4,6,'Dzień Wolności i Praw Obywatelskich','dzien-wolnosci-i-praw-obywatelskich','panstwowe'],
  [4,6,'Dzień Drukarza','dzien-drukarza','branzowe'],
  [8,6,'Światowy Dzień Oceanów','dzien-oceanow','miedzynarodowe'],
  [9,6,'Dzień Księgowego','dzien-ksiegowego','branzowe'],
  [9,6,'Międzynarodowy Dzień Archiwów','dzien-archiwow','branzowe'],
  [13,6,'Święto Żandarmerii Wojskowej','swieto-zandarmerii','branzowe'],
  [14,6,'Światowy Dzień Krwiodawcy','dzien-krwiodawcy','miedzynarodowe'],
  [14,6,'Narodowy Dzień Pamięci Ofiar Niemieckich Nazistowskich Obozów Koncentracyjnych i Obozów Zagłady','dzien-pamieci-ofiar-obozow-koncentracyjnych','panstwowe'],
  [20,6,'Narodowy Dzień Powstań Śląskich','dzien-powstan-slaskich','panstwowe'],
  [28,6,'Narodowy Dzień Pamięci Poznańskiego Czerwca 1956','narodowy-dzien-pamieci-poznanskiego-czerwca-1956','panstwowe'],
  [21,6,'Międzynarodowy Dzień Jogi','dzien-jogi','miedzynarodowe'],
  [23,6,'Dzień Ojca','dzien-ojca','nieoficjalne'],
  [27,6,'Światowy Dzień Rybołówstwa','dzien-rybolowstwa','branzowe'],
  [29,6,'Dzień Ratownika WOPR','dzien-ratownika-wopr','branzowe'],
  [29,6,'Dzień Rybaka','dzien-rybaka','branzowe'],
  [29,6,'Dzień Morza','dzien-morza','nieoficjalne'],
  [1,7,'Dzień Sejmu Polskiego','dzien-sejmu-polskiego','panstwowe'],
  [6,7,'Dzień Radcy Prawnego','dzien-radcy-prawnego','branzowe'],
  [11,7,'Narodowy Dzień Pamięci o Polakach – Ofiarach Ludobójstwa dokonanego przez OUN i UPA','dzien-pamieci-ofiar-ludobojstwa-wolyn','panstwowe'],
  [12,7,'Dzień Walki i Męczeństwa Wsi Polskiej','dzien-walki-i-meczenstwa-wsi-polskiej','panstwowe'],
  [24,7,'Święto Policji','swieto-policji','branzowe'],
  [1,8,'Narodowy Dzień Pamięci Powstania Warszawskiego','rocznica-powstania-warszawskiego','panstwowe'],
  [7,8,'Dzień Instruktora Nauki Jazdy','dzien-instruktora-nauki-jazdy','branzowe'],
  [10,8,'Dzień Przewodników i Ratowników Górskich','dzien-ratownika-gorskiego','branzowe'],
  [14,8,'Dzień Energetyka','dzien-energetyka','branzowe'],
  [15,8,'Wniebowzięcie NMP','wniebowziecie-nmp','koscielne'],
  [15,8,'Święto Wojska Polskiego','swieto-wojska-polskiego','panstwowe'],
  [19,8,'Światowy Dzień Pomocy Humanitarnej','dzien-pomocy-humanitarnej','miedzynarodowe'],
  [23,8,'Europejski Dzień Pamięci Ofiar Nazizmu i Stalinizmu','europejski-dzien-pamieci-ofiar-nazizmu-i-stalinizmu','miedzynarodowe'],
  [28,8,'Święto Lotnictwa Polskiego','swieto-lotnictwa-polskiego','branzowe'],
  [29,8,'Dzień Strażnika Gminnego i Miejskiego','dzien-straznika-miejskiego','branzowe'],
  [31,8,'Dzień Solidarności i Wolności','dzien-solidarnosci','panstwowe'],
  [31,8,'Święto Kawalerii Polskiej','swieto-kawalerii-polskiej','branzowe'],
  [1,9,'Rocznica wybuchu II wojny światowej (1939)','rocznica-1-wrzesnia','historyczne'],
  [1,9,'Dzień Weterana Walk o Niepodległość Rzeczypospolitej Polskiej','dzien-weterana-walk-o-niepodleglosc-rzeczypospolitej-polskiej','panstwowe'],
  [1,9,'Światowy Dzień Modlitwy o Ochronę Stworzenia','dzien-modlitwy-o-ochrone-stworzenia','koscielne'],
  [10,9,'Narodowy Dzień Polskich Dzieci Wojny','dzien-polskich-dzieci-wojny','panstwowe'],
  [11,9,'Rocznica zamachów z 11 września 2001 roku','rocznica-11-wrzesnia','historyczne'],
  [12,9,'Rocznica bitwy pod Wiedniem (1683)','rocznica-bitwy-pod-wiedniem','historyczne'],
  [16,9,'Europejski Dzień Maszynisty Kolejowego','dzien-maszynisty','branzowe'],
  [17,9,'Rocznica agresji ZSRR na Polskę (17 września 1939)','dzien-historii','historyczne'],
  [20,9,'Ogólnopolski Dzień Przedszkolaka','dzien-przedszkolaka','nieoficjalne'],
  [21,9,'Międzynarodowy Dzień Pokoju','dzien-pokoju','miedzynarodowe'],
  [21,9,'Dzień Krajowej Administracji Skarbowej','dzien-kas','branzowe'],
  [25,9,'Dzień Budowlanych','dzien-budowlanych','branzowe'],
  [25,9,'Światowy Dzień Farmaceuty i Ogólnopolski Dzień Aptekarza','dzien-farmaceuty','branzowe'],
  [26,9,'Międzynarodowy Dzień Całkowitej Eliminacji Broni Jądrowej','dzien-eliminacji-broni-jadrowej','miedzynarodowe'],
  [27,9,'Dzień Polskiego Państwa Podziemnego','dzien-polskiego-panstwa-podziemnego','panstwowe'],
  [30,9,'Dzień Chłopaka','dzien-chlopaka','nieoficjalne'],
  [30,9,'Międzynarodowy Dzień Tłumacza','dzien-tlumacza','branzowe'],
  [30,9,'Dzień Archiwisty','dzien-archiwisty','branzowe'],
  [1,10,'Światowy Dzień Muzyki','dzien-muzyki','miedzynarodowe'],
  [2,10,'Dzień Pamięci o Cywilnej Ludności Powstańczej Warszawy','dzien-pamieci-o-cywilnej-ludnosci-powstanczej-warszawy','panstwowe'],
  [2,10,'Narodowy Dzień Pamięci Ofiar Niemieckiej Zbrodni Pomorskiej 1939 roku','dzien-pamieci-ofiar-zbrodni-pomorskiej','panstwowe'],
  [4,10,'Światowy Dzień Zwierząt','dzien-zwierzat','miedzynarodowe'],
  [11,10,'Międzynarodowy Dzień Dziewcząt','dzien-dziewczat','miedzynarodowe'],
  [13,10,'Dzień Ratownictwa Medycznego','dzien-ratownika','branzowe'],
  [14,10,'Dzień Edukacji Narodowej (Dzień Nauczyciela)','dzien-nauczyciela','branzowe'],
  [18,10,'Dzień Łącznościowca','dzien-lacznosciowca','branzowe'],
  [19,10,'Narodowy Dzień Pamięci Duchownych Niezłomnych','dzien-pamieci-duchownych-niezlomnych','panstwowe'],
  [20,10,'Międzynarodowy Dzień Szefa Kuchni','dzien-szefa-kuchni','branzowe'],
  [22,10,'Dzień Praw Rodziny','dzien-praw-rodziny','panstwowe'],
  [25,10,'Europejski Dzień Prawnika','europejski-dzien-prawnika','branzowe'],
  [25,10,'Dzień Szewca','dzien-szewca','branzowe'],
  [31,10,'Halloween','halloween','nieoficjalne'],
  [1,11,'Wszystkich Świętych','wszystkich-swietych','koscielne'],
  [2,11,'Dzień Zaduszny (Wspomnienie Wszystkich Wiernych Zmarłych)','dzien-zaduszny','koscielne'],
  [11,11,'Święto Niepodległości','swieto-niepodleglosci','panstwowe'],
  [16,11,'Międzynarodowy Dzień Tolerancji','dzien-tolerancji','miedzynarodowe'],
  [16,11,'Dzień Służby Zagranicznej','dzien-sluzby-zagranicznej','branzowe'],
  [20,11,'Powszechny Dzień Dziecka','powszechny-dzien-dziecka','miedzynarodowe'],
  [21,11,'Dzień Pracownika Socjalnego','dzien-pracownika-socjalnego','branzowe'],
  [25,11,'Międzynarodowy Dzień Eliminacji Przemocy wobec Kobiet','dzien-eliminacji-przemocy','miedzynarodowe'],
  [25,11,'Dzień Kolejarza','dzien-kolejarza','branzowe'],
  [27,11,'Międzynarodowy Dzień Likwidacji Małżeństw Dzieci, Wczesnych i Przymusowych','miedzynarodowy-dzien-likwidacji-malzenstw-dzieci','miedzynarodowe'],
  [29,11,'Dzień Podchorążego','dzien-podchorazego','branzowe'],
  [29,11,'Andrzejki','andrzejki','nieoficjalne'],
  [4,12,'Barbórka (Dzień Górnika)','barbarka','branzowe'],
  [1,12,'Światowy Dzień AIDS','dzien-aids','miedzynarodowe'],
  [3,12,'Międzynarodowy Dzień Osób z Niepełnosprawnościami','dzien-osob-niepelnosprawnych','miedzynarodowe'],
  [5,12,'Międzynarodowy Dzień Wolontariusza','dzien-wolontariusza','miedzynarodowe'],
  [6,12,'Mikołajki (Dzień Świętego Mikołaja)','mikolajki','nieoficjalne'],
  [10,12,'Międzynarodowy Dzień Praw Człowieka','dzien-praw-czlowieka','miedzynarodowe'],
  [24,12,'Wigilia Bożego Narodzenia','wigilia','koscielne'],
  [25,12,'Boże Narodzenie (pierwszy dzień)','boze-narodzenie','koscielne'],
  [26,12,'Boże Narodzenie (drugi dzień)','boze-narodzenie-2','koscielne'],
  [27,12,'Narodowy Dzień Zwycięskiego Powstania Wielkopolskiego','dzien-zwycieskiego-powstania-wielkopolskiego','panstwowe'],
  [31,12,'Sylwester','sylwester','nieoficjalne']
];

// Algorytm Meeusa/Jonesa/Butchera (kalendarz gregoriański) — data Wielkanocy.
// Ten sam wzór co w kalendarz-liturgiczny.html - kopiowany tu celowo (a nie importowany),
// bo ten plik jest ladowany samodzielnie przez index.html i swieta.html, bez wspolnego
// modulu JS na tej stronie.
function swietaDataEasterSunday(year){
  const a=year%19, b=Math.floor(year/100), c=year%100;
  const d=Math.floor(b/4), e=b%4, f=Math.floor((b+8)/25), g=Math.floor((b-f+1)/3);
  const h=(19*a+b-d-g+15)%30;
  const i=Math.floor(c/4), k=c%4;
  const l=(32+2*e+2*i-h-k)%7;
  const m=Math.floor((a+11*h+22*l)/451);
  const month=Math.floor((h+l-7*m+114)/31);
  const day=((h+l-7*m+114)%31)+1;
  return new Date(year, month-1, day);
}
function swietaDataAddDays(d,n){ const r=new Date(d); r.setDate(r.getDate()+n); return r; }

// Przesunięcia względem Wielkanocy (dzień 0). Zweryfikowane 4.09.2026 obliczeniowo
// przeciwko poprzednim sztywnym wartościom dla 2026 i 2027 (13/13 dopasowań) - patrz
// runda 16/17 audytu w pamięci projektu. Trójcy Przenajświętszej (+56) była pominięta
// nawet w poprzedniej ręcznej łatce na 2027 rok - dodana tu poprawnie.
const SWIETA_DATA_MOVABLE=[
  [-52,'Tłusty Czwartek','tlusty-czwartek','nieoficjalne'],
  [-47,'Ostatki (Śledzik)','ostatki','nieoficjalne'],
  [-46,'Środa Popielcowa (Popielec)','popielec','koscielne'],
  [-7,'Niedziela Palmowa','niedziela-palmowa','koscielne'],
  [-3,'Wielki Czwartek','wielki-czwartek','koscielne'],
  [-2,'Wielki Piątek','wielki-piatek','koscielne'],
  [-1,'Wielka Sobota','wielka-sobota','koscielne'],
  [0,'Wielka Niedziela — Wielkanoc','wielkanoc','koscielne'],
  [1,'Poniedziałek Wielkanocny (Śmigus-Dyngus)','poniedzialek-wielkanocny','koscielne'],
  [7,'Niedziela Miłosierdzia Bożego','milosierdzie-boze','koscielne'],
  [42,'Wniebowstąpienie Pańskie','wniebowstapienie','koscielne'],
  [49,'Zesłanie Ducha Świętego (Zielone Świątki)','zielone-swiatki','koscielne'],
  [56,'Uroczystość Trójcy Przenajświętszej','trojca-swiety','koscielne'],
  [60,'Boże Ciało (Uroczystość Najświętszego Ciała i Krwi Chrystusa)','boze-cialo','koscielne'],
  // Ruchome wg reguły "n-ty dzień tygodnia miesiąca" (offset null, 5. element = reguła: m, wd 0=niedziela..6=sobota,
  // n 1-4 albo -1 = ostatni; albo doy = n-ty dzień roku). Wcześniej stałe daty z 2026 w SWIETA_DATA_STATIC (27.09.2026: audyt świąt ruchomych).
  [null,'Światowy Dzień Lekarzy Weterynarii','dzien-weterynarii','branzowe',{m:4,wd:6,n:-1}],
  [null,'Światowy Dzień Architektury','dzien-architekta','branzowe',{m:10,wd:1,n:1}],
  [null,'Dzień Chemika','dzien-chemika','branzowe',{m:6,wd:0,n:1}],
  [null,'Dzień Programisty','dzien-programisty','branzowe',{doy:256}],
];

function computeMovableSwieta(year){
  const easter = swietaDataEasterSunday(year);
  return SWIETA_DATA_MOVABLE.map(([offset,name,slug,type,rule])=>{
    if (rule && rule.doy) {
      const d = new Date(year, 0, rule.doy);
      return [d.getDate(), d.getMonth()+1, name, slug, type];
    }
    if (rule) {
      const first = new Date(year, rule.m-1, 1), last = new Date(year, rule.m, 0);
      const day = rule.n > 0 ? 1+(rule.wd-first.getDay()+7)%7+(rule.n-1)*7 : last.getDate()-(last.getDay()-rule.wd+7)%7;
      return [day, rule.m, name, slug, type];
    }
    const d = swietaDataAddDays(easter, offset);
    return [d.getDate(), d.getMonth()+1, name, slug, type];
  });
}

// SWIETA_DATA gotowe do użycia = stałe daty + ruchome policzone dla bieżącego roku
// kalendarzowego (wszystkie ruchome święta mieszczą się między lutym a czerwcem, więc
// zwykły rok kalendarzowy wystarcza — bez potrzeby logiki "roku liturgicznego" jak
// w kalendarz-liturgiczny.html).
const SWIETA_DATA = SWIETA_DATA_STATIC.concat(computeMovableSwieta(new Date().getFullYear()));
