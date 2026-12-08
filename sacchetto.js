'use strict';
// Sacchetto — prototipo. Regole verificate dai banchi in Documenti\app\sacchetto-test.
// v2: monete, globi, sigilli, mosse speciali, mercato. v7: amuleti, boss, Rinnova.

const VER = ((document.currentScript && document.currentScript.src || '').match(/\?v=\d+/) || [''])[0];
const VERSIONE = (VER.match(/\d+/) || ['dev'])[0];

// ---------------------------------------------------------------- taratura
const CONFIG = {
  piani: 30,
  mosse: 50,
  vitaPietra: 8,
  pietraPremio: { punti: 8, monete: 1, energia: 10 },   // la prima pietra sbloccata nel piano; la n-esima vale n volte tanto
  animazione: 110,
  sogliaSwipe: 24,
  sacchettoIniziale: ['8', '4', '4', '4', '4', '2', '2', '2', '2', '2', '2', '2', '2', '2', '2'],
  // punti in 50 mosse: +15 a piano, e dopo ogni boss un salto di 40 in piu'
  quota: i => 420 + 15 * i + 40 * Math.floor(i / 3),
  energiaMax: 100,
  oroPerFusione: 1,      // monete per ogni tessera d'oro che si fonde
  bluPerFusione: 6,      // energia per ogni tessera blu che si fonde
  raccolte: {
    max: 2,              // monete + globi sulla plancia nello stesso momento
    vita: 3,             // mosse prima che spariscano
    moneta: { prob: 0.14, valori: [1, 1, 1, 2, 2, 3] },
    globo: { prob: 0.12, valori: [10, 10, 15, 20] },
  },
  rinnovo: { base: 2, passo: 1 },   // costo del Rinnova: cresce a ogni uso, torna alla base a ogni mercato
  maxAmuleti: 3,
  boss: i => i % 3 === 2,          // piani 3, 6, 9... 30
};
const FORMA = ['####', '####', '####', '####'];
const CHIAVE_SALVATAGGIO = 'sacchetto-partita-v4'; /*[riga]*/
//[metti] const CHIAVE_SALVATAGGIO = 'sacchetto-partita-v4-clear';

const PP = CONFIG.pietraPremio;
const TESTO_PIETRA = `Blocca la sua casella per ${CONFIG.vitaPietra} mosse, poi diventa un 8 e ti dà ${PP.punti} punti, ${PP.monete} moneta e ${PP.energia} di energia. Il premio cresce a ogni pietra sbloccata nello stesso piano: la seconda dà il doppio, la terza il triplo.`;
const EFFETTO_SIGILLO = {
  r: 'Le sue fusioni valgono il doppio dei punti.',
  o: 'Ogni sua fusione ti dà 1 moneta.',
  b: 'Ogni sua fusione ti dà 6 di energia.',
};
const NOME_SIGILLO = { r: 'col sigillo rosso', o: "col sigillo d'oro", b: 'col sigillo blu' };
const RIMESCOLO = ' Il sigillo si perde al rimescolo e torna al piano dopo.';

// Carte gratis del bivio: ognuna aggiunge una tessera al sacchetto. Chiave 'add:' + codice.
const POOL_CARTE = [['2', 1], ['4', 4], ['8', 1.5], ['j', 1], ['p', 1.2], ['sig', 1.5]];   // [cosa, peso]
const BASI_SIGILLATE = ['2', '2', '4', '4', '8'];
// Basi numeriche, dal basso: un carattere ciascuna (16 = x, 32 = y, 64 = z, 128 = w).
const SCALA = ['2', '4', '8', 'x', 'y', 'z', 'w'];
const VALORE = { '2': 2, '4': 4, '8': 8, x: 16, y: 32, z: 64, w: 128 };
const alza = (b, n) => SCALA.includes(b) ? SCALA[Math.min(SCALA.length - 1, SCALA.indexOf(b) + n)] : b;
// Di quanti livelli salgono le tessere gratis: tanti quanti i valori bassi spariti dal sacchetto.
function salto(comp) {
  const livelli = comp.map(c => SCALA.indexOf(c[0])).filter(l => l >= 0);
  return livelli.length ? Math.min(...livelli) : 0;
}
function descrivi(codice) {
  const b = codice[0], sig = codice[1];
  if (sig) return { nome: `Tessera ${VALORE[b] || b} ${NOME_SIGILLO[sig]}`, testo: EFFETTO_SIGILLO[sig] + RIMESCOLO };
  if (b === 'j') return { nome: 'Jolly 8|16', testo: 'Si fonde con un 8 o con un 16. Esce una volta per piano.' };
  if (b === 'p') return { nome: 'Pietra', testo: TESTO_PIETRA };
  return { nome: `Tessera ${VALORE[b]}`, testo: `Aggiunge un ${VALORE[b]} al sacchetto.` };
}
function nomeBreve(codice) {
  if (codice[1]) return 'Sigillo ' + SIGILLI[codice[1]].replace('oro', "d'oro");
  return { j: 'Jolly', p: 'Pietra' }[codice[0]] || `Tessera ${VALORE[codice[0]]}`;
}
function carta(k) {
  const codice = k.slice(4);
  return Object.assign({ codice }, descrivi(codice));
}

// Mosse speciali: costo in energia, prezzo in monete, bersagli da toccare
const SPECIALI = {
  respiro: { nome: 'Respiro', testo: 'La prossima mossa non fa nascere tessere.', costo: 20, prezzo: 4, bersagli: 0 },
  calamita: { nome: 'Calamita', testo: 'Raccoglie tutte le monete e i globi sulla plancia.', costo: 25, prezzo: 4, bersagli: 0 },
  martello: { nome: 'Martello', testo: 'Elimina una tessera a scelta, pietre comprese.', costo: 35, prezzo: 6, bersagli: 1 },
  scambio: { nome: 'Scambio', testo: 'Scambia di posto due tessere.', costo: 40, prezzo: 6, bersagli: 2 },
  indietro: { nome: 'Indietro', testo: "Annulla l'ultima mossa.", costo: 50, prezzo: 8, bersagli: 0 },
  potenzia: { nome: 'Potenzia', testo: 'Raddoppia una tessera fino a 32.', costo: 80, prezzo: 11, bersagli: 1 },
};

// Merci del mercato che cambiano il sacchetto
const MERCI = {
  sigOro: { nome: "Sigillo d'oro", testo: 'Su una tessera che hai, scelta fra tre. ' + EFFETTO_SIGILLO.o + RIMESCOLO, sigillo: 'o', prezzo: 10 },
  sigBlu: { nome: 'Sigillo blu', testo: 'Su una tessera che hai, scelta fra tre. ' + EFFETTO_SIGILLO.b + RIMESCOLO, sigillo: 'b', prezzo: 10 },
  sigRosso: { nome: 'Sigillo rosso', testo: 'Su una tessera che hai, scelta fra tre. ' + EFFETTO_SIGILLO.r + RIMESCOLO, sigillo: 'r', prezzo: 14 },
  togli: { nome: 'Togli', testo: 'Toglie dal sacchetto una tessera a scelta.', togli: true, prezzo: 4 },
};
// Amuleti: abilita' passive, al massimo tre (si comprano al mercato)
const AMULETI = {
  ingordo: { nome: 'Ingordo', testo: 'Ogni fusione vale 1 punto in più.', prezzo: 6 },
  catena: { nome: 'Catena', testo: 'Una mossa con più fusioni dà 5 punti per ogni fusione oltre la prima.', prezzo: 7 },
  angolo: { nome: 'Angolo', testo: 'Le fusioni che finiscono in un angolo valgono il doppio dei punti.', prezzo: 8 },
  scorta: { nome: 'Scorta', testo: '5 mosse in più a ogni piano.', prezzo: 8 },
  salvadanaio: { nome: 'Salvadanaio', testo: 'A fine piano 1 moneta ogni 5 che hai, fino a 4.', prezzo: 6 },
  fortuna: { nome: 'Fortuna', testo: 'Monete e globi compaiono più spesso.', prezzo: 5 },
  pazienza: { nome: 'Pazienza', testo: 'Monete e globi restano 2 mosse in più.', prezzo: 5 },
  scalpellino: { nome: 'Scalpellino', testo: 'Le pietre si sbloccano in 5 mosse invece di 8.', prezzo: 5 },
  risparmio: { nome: 'Risparmio', testo: 'Le mosse speciali costano un quarto di energia in meno.', prezzo: 6 },
  sconto: { nome: 'Sconto', testo: 'Al mercato tutto costa 1 moneta in meno, anche il Rinnova.', prezzo: 6 },
  dinamo: { nome: 'Dinamo', testo: 'Ogni fusione ti dà 1 di energia.', prezzo: 6 },
};

// Boss: un piano su tre ha una regola in piu'
const BOSS = {
  ingombro: { nome: 'Ingombro', testo: 'Una tessera bianca si muove con le altre, non si fonde e non si può distruggere.' },
  fulmine: { nome: 'Fulmine', testo: 'Una casella si accende: alla mossa dopo, la tessera che ci si trova viene distrutta.' },
  carestia: { nome: 'Carestia', testo: 'Sulla plancia non compaiono monete né globi.' },
  labirinto: { nome: 'Labirinto', testo: 'Due caselle al centro sono muri.' },
  gelo: { nome: 'Gelo', testo: 'Ogni 5 mosse una tessera gela per 3 mosse: non si muove e non si fonde.' },
  silenzio: { nome: 'Silenzio', testo: 'Le mosse speciali non funzionano.' },
  valanga: { nome: 'Valanga', testo: 'A ogni mossa nascono due tessere.' },
  specchio: { nome: 'Specchio', testo: 'Destra e sinistra sono invertite.' },
  nebbia: { nome: 'Nebbia', testo: 'Non vedi quali tessere restano nel sacchetto.' },
  ruggine: { nome: 'Ruggine', testo: 'Ogni 10 mosse la tessera più alta si dimezza.', ogni: 10 },
  gabbia: { nome: 'Gabbia', testo: 'Due angoli opposti sono muri.' },
  vortice: { nome: 'Vortice', testo: 'Ogni 10 mosse la plancia ruota di un quarto di giro.', ogni: 10 },
  pedaggio: { nome: 'Pedaggio', testo: 'Ogni mossa senza fusioni costa 1 moneta.' },
};
BOSS.gelo.ogni = 5;

// Icone: tratti su una griglia 24x24, colore dal contenitore.
const ICONE = {
  // mosse speciali
  respiro: '<path d="M3 8h10a3 3 0 1 0-3-3M3 12h14a3 3 0 1 1-3 3M3 16h6"/>',
  calamita: '<path d="M5 4v8a7 7 0 0 0 14 0V4h-5v8a2 2 0 0 1-4 0V4z"/><path d="M5 8h5M14 8h5"/>',
  martello: '<path d="M13 3l8 8-3 3-8-8z"/><path d="M12 10l-8 8 2 2 8-8"/>',
  scambio: '<path d="M7 3L3 7l4 4M3 7h14M17 13l4 4-4 4M21 17H7"/>',
  indietro: '<path d="M9 4L4 9l5 5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  potenzia: '<path d="M6 12l6-6 6 6M6 19l6-6 6 6"/>',
  // amuleti
  ingordo: '<path d="M12 5v14M5 12h14"/>',
  catena: '<path d="M10 14a4 4 0 0 1 0-5.7l2.8-2.8a4 4 0 0 1 5.7 5.7l-1.4 1.4"/><path d="M14 10a4 4 0 0 1 0 5.7l-2.8 2.8a4 4 0 0 1-5.7-5.7l1.4-1.4"/>',
  angolo: '<path d="M4 13V4h9"/><rect x="7" y="7" width="4" height="4" rx="1"/>',
  scorta: '<path d="M7 3h10v3l-5 6 5 6v3H7v-3l5-6-5-6z"/>',
  salvadanaio: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v5c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 11v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/>',
  fortuna: '<circle cx="9" cy="9" r="3.2"/><circle cx="15" cy="9" r="3.2"/><circle cx="9" cy="15" r="3.2"/><circle cx="15" cy="15" r="3.2"/><path d="M16 16l5 5"/>',
  pazienza: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  scalpellino: '<path d="M4 10c4-5 12-5 16 0"/><path d="M12 7v14"/>',
  risparmio: '<path d="M12 3L5 13h5l-1 8 7-10h-5z"/><path d="M17 4h4"/>',
  sconto: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8" r="1.5"/>',
  dinamo: '<circle cx="12" cy="12" r="9"/><path d="M13 6l-5 7h4l-1 5 5-7h-4z"/>',
  // boss
  ingombro: '<rect x="5" y="5" width="14" height="14" rx="3"/>',
  fulmine: '<path d="M13 2L5 14h6l-1 8 8-12h-6z"/>',
  carestia: '<circle cx="12" cy="12" r="8"/><path d="M6 18L18 6"/>',
  labirinto: '<path d="M4 4h16v16H4zM4 10h8v6M16 4v8"/>',
  gelo: '<path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9"/>',
  silenzio: '<path d="M13 3L6 13h5l-1 8 7-10h-5z"/><path d="M3 3l18 18"/>',
  valanga: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/><path d="M16.5 4v6M7.5 14v6"/>',
  specchio: '<path d="M12 3v18M8 8l-4 4 4 4M16 8l4 4-4 4"/>',
  nebbia: '<path d="M3 8c3-2 6 2 9 0s6-2 9 0M3 13c3-2 6 2 9 0s6-2 9 0M3 18c3-2 6 2 9 0s6-2 9 0"/>',
  ruggine: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M4 20L20 4"/>',
  gabbia: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h6V3M21 15h-6v6"/>',
  vortice: '<path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 3v5h-5"/>',
  pedaggio: '<circle cx="12" cy="12" r="8"/><path d="M8 12h8"/>',
};
function glifo(k, tipo) {
  return `<span class="glifo ${tipo}" aria-hidden="true"><svg viewBox="0 0 24 24">${ICONE[k] || ''}</svg></span>`;
}
/*[via]*/
// Il tempo: secondi che si accumulano per tutta la partita (clessidre, sigillo rosa).
EFFETTO_SIGILLO.k = 'Ogni sua fusione ti dà tanti secondi quanti i raddoppi della tessera che ottieni (un 32 vale 5).';
NOME_SIGILLO.k = 'col sigillo rosa';
MERCI.sigRosa = { nome: 'Sigillo rosa', testo: 'Su una tessera che hai, scelta fra tre. ' + EFFETTO_SIGILLO.k + RIMESCOLO, sigillo: 'k', prezzo: 8 };
Object.assign(AMULETI, {
  meridiana: { nome: 'Meridiana', testo: 'A fine piano 1 secondo ogni 5 mosse che non hai usato.', prezzo: 6, tempo: true },
  sabbia: { nome: 'Sabbia', testo: 'Le clessidre compaiono più spesso e valgono 1 secondo in più.', prezzo: 6, tempo: true },
  rintocco: { nome: 'Rintocco', testo: 'Ogni boss superato ti dà 10 secondi.', prezzo: 5, tempo: true },
  eco: { nome: 'Eco', testo: 'Le fusioni col sigillo rosa danno il doppio dei secondi.', prezzo: 7, tempo: true },
});
Object.assign(SPECIALI, {
  fermo: { nome: 'Fermo', testo: 'Per 3 mosse monete, globi e clessidre non scadono.', costo: 30, prezzo: 5, bersagli: 0, tempo: true,
    usa: P => { P.fermo = 3; } },
  rovescia: { nome: 'Rovescia', testo: 'Ti dà 1 punto per ogni secondo accumulato.', costo: 40, prezzo: 8, bersagli: 0, tempo: true,
    usa: P => { P.punti += S.tempo || 0; } },
  richiamo: { nome: 'Richiamo', testo: 'Fa comparire una clessidra da 5 secondi su una casella libera.', costo: 25, prezzo: 5, bersagli: 0, tempo: true,
    usa: P => {
      const libere = caselleLibere();
      if (libere.length) P.raccolte.push({ id: S.prossimoId++, tipo: 'tempo', i: aCaso(libere), valore: 5, vita: vitaRaccolte() });
    } },
});
Object.assign(BOSS, {
  ladro: { nome: 'Ladro', testo: 'Ogni 10 mosse ti ruba 3 secondi.', ogni: 10, tempo: true },
  stasi: { nome: 'Stasi', testo: 'Niente clessidre, e il sigillo rosa non dà secondi.', tempo: true },
  lancetta: { nome: 'Lancetta', testo: 'Ogni 4 secondi senza muovere perdi una mossa.', tempo: true },
});
const CLESSIDRA = '<path d="M7 3h10M7 21h10M8 3c0 5 8 6 8 9s-8 4-8 9M16 3c0 5-8 6-8 9s8 4 8 9"/>';
Object.assign(ICONE, {
  meridiana: '<path d="M4 18h16"/><path d="M12 18L7 6"/><path d="M12 18l6-9"/>',
  sabbia: CLESSIDRA,
  rintocco: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>',
  eco: '<path d="M8 8a6 6 0 0 0 0 8M5 5a10 10 0 0 0 0 14M16 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14"/>',
  fermo: '<path d="M9 5v14M15 5v14"/>',
  rovescia: CLESSIDRA + '<path d="M3 9l2-3 2 3M21 15l-2 3-2-3"/>',
  richiamo: CLESSIDRA + '<path d="M3 12h2M19 12h2"/>',
  ladro: CLESSIDRA + '<path d="M4 4l16 16"/>',
  stasi: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',
  lancetta: '<circle cx="12" cy="12" r="9"/><path d="M12 12l5-5M12 12V6"/>',
});
/*[fine]*/
// Le mosse prima del prossimo colpo di un boss a scadenza (Gelo, Ruggine, Vortice), o null.
function contoBoss(P) {
  const b = P && P.boss && BOSS[P.boss];
  if (!b || !b.ogni) return null;
  return b.ogni - (P.mosse % b.ogni);
}

// Un codice di tessera del sacchetto: base (2, 4, 8, j = jolly, p = pietra) + al massimo un sigillo.
const BASI = [...SCALA, 'j', 'p'];
const SIGILLI = { r: 'rosso', o: 'oro', b: 'blu' };
/*[via]*/
SIGILLI.k = 'rosa';
/*[fine]*/
const ORDINE_CODICI = BASI.flatMap(b => ['', ...Object.keys(SIGILLI)].map(s => b + s));

// ---------------------------------------------------------------- plancia
const H = FORMA.length, W = FORMA[0].length, N = W * H;
const ATTIVE = [];
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) ATTIVE.push(FORMA[y][x] === '#');
const LINEE = { L: [], R: [], U: [], D: [] };
for (let y = 0; y < H; y++) {
  const r = []; for (let x = 0; x < W; x++) r.push(y * W + x);
  LINEE.L.push(r); LINEE.R.push(r.slice().reverse());
}
for (let x = 0; x < W; x++) {
  const c = []; for (let y = 0; y < H; y++) c.push(y * W + x);
  LINEE.U.push(c); LINEE.D.push(c.slice().reverse());
}

const ANGOLI = [0, W - 1, N - W, N - 1];

// I muri del boss Labirinto spengono delle caselle.
function impostaMuri(muri) {
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    ATTIVE[i] = FORMA[y][x] === '#' && !(muri || []).includes(i);
  }
}

let S = null;          // stato della partita (si salva tutto)

const ha = k => !!(S && S.amuleti && S.amuleti.includes(k));
function costoSpeciale(k) { const c = SPECIALI[k].costo; return ha('risparmio') ? Math.round(c * 0.75) : c; }
function scontato(p) { return ha('sconto') ? Math.max(1, p - 1) : p; }
const prezzoDi = o => scontato(o.prezzo);
const vitaPietra = () => (ha('scalpellino') ? 5 : CONFIG.vitaPietra);
const limiteDi = () => CONFIG.mosse + (ha('scorta') ? 5 : 0);

function mescola(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const aCaso = a => a[Math.floor(Math.random() * a.length)];
function aCasoPesato(pool) {
  let r = Math.random() * pool.reduce((t, e) => t + e[1], 0);
  for (const [cosa, peso] of pool) { r -= peso; if (r < 0) return cosa; }
  return pool[pool.length - 1][0];
}

function unisci(a, b) {             // unione dei sigilli, in ordine fisso
  const s = (a || '') + (b || '');
  return Object.keys(SIGILLI).filter(c => s.includes(c)).join('');
}

function nuovaTessera(codice) {
  const id = S.prossimoId++, base = codice[0], s = codice.slice(1);
  if (base === 'p') return { id, k: 'p', t: vitaPietra(), s };
  if (base === 'j') return { id, k: 'j', s };
  return { id, k: 'n', v: VALORE[base], s };
}

// Risultato di una fusione: valore, punti, sigilli che restano, monete ed energia guadagnate.
function fondi(a, b) {
  let num = null, altro = null;
  if (a.k === 'n' && b.k === 'n' && a.v === b.v) { num = a; altro = b; }
  else if (a.k === 'j' && b.k === 'n' && (b.v === 8 || b.v === 16)) { num = b; altro = a; }
  else if (b.k === 'j' && a.k === 'n' && (a.v === 8 || a.v === 16)) { num = a; altro = b; }
  else return null;
  const v = num.v * 2;
  const s = unisci(num.s, altro.s);
  const quante = c => ((num.s || '').includes(c) ? 1 : 0) + ((altro.s || '').includes(c) ? 1 : 0);
  return {
    v, s,
    punti: s.includes('r') ? v * 2 : v,
    monete: quante('o') * CONFIG.oroPerFusione,
    energia: quante('b') * CONFIG.bluPerFusione,
  };
}

// Sposta le tessere senza toccare lo stato. Le pietre e i buchi spezzano le righe.
function muovi(celle, dir) {
  const nuove = celle.slice();
  let punti = 0, monete = 0, energia = 0;
  const spostamenti = [], fusioni = [], dett = [];
  for (const linea of LINEE[dir]) {
    let seg = [];
    const chiudi = () => {
      if (seg.length > 1) {
        const tess = seg.map(i => celle[i]).filter(Boolean);
        const fuori = new Array(seg.length).fill(null);
        let pos = 0, j = 0;
        while (j < tess.length) {
          const a = tess[j], b = tess[j + 1];
          const f = b ? fondi(a, b) : null;
          const dest = seg[pos];
          if (f) {
            const nt = { id: S.prossimoId++, k: 'n', v: f.v, s: f.s };
            fuori[pos] = nt;
            punti += f.punti; monete += f.monete; energia += f.energia;
            spostamenti.push({ id: a.id, a: dest }, { id: b.id, a: dest });
            fusioni.push(nt.id);
            dett.push({ pos: dest, punti: f.punti });
            j += 2;
          } else {
            fuori[pos] = a;
            spostamenti.push({ id: a.id, a: dest });
            j += 1;
          }
          pos++;
        }
        seg.forEach((i, q) => { nuove[i] = fuori[q]; });
      }
      seg = [];
    };
    for (const i of linea) {
      if (!ATTIVE[i] || (celle[i] && (celle[i].k === 'p' || celle[i].g > 0))) chiudi();
      else seg.push(i);
    }
    chiudi();
  }
  let cambiato = false;
  for (let i = 0; i < N; i++) if (nuove[i] !== celle[i]) { cambiato = true; break; }
  return { celle: nuove, punti, monete, energia, spostamenti, fusioni, dett, cambiato };
}

function puoMuovere(celle) {
  const id = S.prossimoId;
  const ok = ['L', 'R', 'U', 'D'].some(d => muovi(celle, d).cambiato);
  S.prossimoId = id;
  return ok;
}

// ---------------------------------------------------------------- sacchetto
function pesca() {
  const P = S.piano;
  if (!P.ciclo.length) P.ciclo = mescola(P.compPiano.slice());
  const c = P.ciclo.pop();
  const k = P.compPiano.indexOf(c);
  if (c[0] === 'j') {                    // il jolly esce una volta per piano
    if (k >= 0) P.compPiano.splice(k, 1);
  } else if (c.length > 1 && k >= 0) {   // al rimescolo torna senza sigillo (fino al piano dopo)
    P.compPiano[k] = c[0];
  }
  return c;
}

function caselleLibere() {
  const P = S.piano;
  const prese = new Set(P.raccolte.map(o => o.i));
  const v = [];
  const accesa = P.fulmine ? P.fulmine.i : null;
  for (let i = 0; i < N; i++) if (ATTIVE[i] && !P.celle[i] && !prese.has(i) && i !== accesa) v.push(i);
  return v;
}

// Le due tessere di partenza: almeno una non e' una pietra, se il sacchetto ne ha.
function nasciIniziali() {
  const P = S.piano;
  if (!P.ciclo.length) P.ciclo = mescola(P.compPiano.slice());
  const n = P.ciclo.length - 1;                       // si pesca dalla coda
  if (n >= 1 && P.ciclo[n][0] === 'p' && P.ciclo[n - 1][0] === 'p') {
    const k = P.ciclo.findIndex(c => c[0] !== 'p');
    if (k >= 0) [P.ciclo[k], P.ciclo[n]] = [P.ciclo[n], P.ciclo[k]];
  }
  nasci(); nasci();
}

function nasci() {
  const libere = caselleLibere();
  if (!libere.length) return null;
  const t = nuovaTessera(pesca());
  S.piano.celle[aCaso(libere)] = t;
  return t.id;
}

// Le pietre invecchiano; quella che si sblocca diventa un 8 (col suo sigillo) e paga il premio.
function invecchiaPietre(fusi) {
  const P = S.piano, premio = { punti: 0, monete: 0, energia: 0, dove: [] };
  for (let i = 0; i < N; i++) {
    const t = P.celle[i];
    if (t && t.k === 'p') {
      t.t -= 1;
      if (t.t <= 0) {
        const otto = { id: S.prossimoId++, k: 'n', v: 8, s: t.s || '' };
        P.celle[i] = otto;
        fusi.add(otto.id);
        const n = P.pietre = (P.pietre || 0) + 1;      // il premio cresce dentro il piano
        premio.punti += PP.punti * n; premio.monete += PP.monete * n; premio.energia += PP.energia * n;
        premio.dove.push({ i, n });
      }
    }
  }
  P.punti += premio.punti;
  S.monete += premio.monete;
  S.energia = Math.min(CONFIG.energiaMax, S.energia + premio.energia);
  return premio;
}

// Il Vortice: ogni casella (x, y) va in (W-1-y, x). Ruotano anche monete e globi.
function ruotaPlancia() {
  const P = S.piano, gira = i => (i % W) * W + (W - 1 - Math.floor(i / W));
  const celle = new Array(N).fill(null);
  P.celle.forEach((t, i) => { if (t) celle[gira(i)] = t; });
  P.celle = celle;
  for (const o of P.raccolte) o.i = gira(o.i);
}

// ---------------------------------------------------------------- monete e globi
function incassa(o) {
  if (o.tipo === 'tempo') return aggiungiTempo(o.valore); /*[riga]*/
  if (o.tipo === 'moneta') S.monete += o.valore;
  else S.energia = Math.min(CONFIG.energiaMax, S.energia + o.valore);
}

// Dopo la mossa: si prende cio' su cui una tessera e' finita, poi il resto invecchia.
function aggiornaRaccolte() {
  const P = S.piano, prese = [], scadute = [];
  P.raccolte = P.raccolte.filter(o => {
    if (P.celle[o.i]) { incassa(o); prese.push(o); return false; }
    if (P.fermo > 0) return true; /*[riga]*/
    o.vita -= 1;
    if (o.vita <= 0) { scadute.push(o); return false; }
    return true;
  });
  return { prese, scadute };
}

function vitaRaccolte() { return CONFIG.raccolte.vita + (ha('pazienza') ? 2 : 0); }

function forseCompare() {
  const P = S.piano, R = CONFIG.raccolte;
  if (P.boss === 'carestia') return;
  forseClessidra(P); /*[riga]*/
  const molt = ha('fortuna') ? 1.5 : 1, vita = vitaRaccolte();
  for (const tipo of ['moneta', 'globo']) {
    if (P.raccolte.length >= R.max) return;
    if (Math.random() >= R[tipo].prob * molt) continue;
    const libere = caselleLibere();
    if (!libere.length) return;
    P.raccolte.push({ id: S.prossimoId++, tipo, i: aCaso(libere), valore: aCaso(R[tipo].valori), vita });
  }
}

function conta(arr) {
  const m = new Map();
  for (const c of arr) m.set(c, (m.get(c) || 0) + 1);
  return m;
}

// Mette il sigillo sulla tessera indicata (un codice del sacchetto); un sigillo nuovo sostituisce il vecchio.
function sigilla(comp, codice, sig) {
  let k = comp.indexOf(codice);
  if (k < 0) k = comp.findIndex(c => c[0] === codice[0] && c !== c[0] + sig);   // e' cambiata nel frattempo
  if (k < 0) return false;
  comp[k] = codice[0] + sig;
  return true;
}

// Tre tessere a caso del sacchetto fra cui scegliere dove va il sigillo (non quelle che lo hanno gia').
function opzioniSigillo(comp, sig) {
  const ok = comp.filter(c => c !== c[0] + sig);
  return mescola(ok.slice()).slice(0, 3);
}

// Le opzioni salvate valgono finche' le tessere ci sono ancora tutte.
function opzioniValide(comp, opz) {
  if (!opz || !opz.length) return false;
  const m = conta(comp);
  for (const c of opz) { if (!m.get(c)) return false; m.set(c, m.get(c) - 1); }
  return true;
}

function applicaCarta(comp, sc) {
  const c = comp.slice();
  if (sc.carta) c.push(carta(sc.carta).codice);
  return c;
}

// ---------------------------------------------------------------- partita
function nuovaPartita() {
  S = {
    fase: 'bivio',
    indice: 0,
    comp: CONFIG.sacchettoIniziale.slice(),
    prossimoId: 1,
    monete: 0,
    energia: 0,
    speciali: [],
    amuleti: [],
    bossUsati: [],
    tempo: 0, uovo: uovoCaricato, /*[riga]*/
    rinnovo: CONFIG.rinnovo.base,
    offerta: null,
    mercato: [],
    scelta: { carta: null },
    tappa: 'piano',            // bivio: 'premio' (tessera gratis), 'mercato', 'piano'
    piano: null,
    esito: null,
  };
  S.offerta = generaOfferta(0);
  S.mercato = generaMercato(0);
  salva();
  mostra('bivio');
}

function generaOfferta(i) {
  const piano = { quota: CONFIG.quota(i), boss: null };
  if (CONFIG.boss(i)) {
    // tutti i boss prima di rivederne uno
    const tutti = Object.keys(BOSS).filter(b => !BOSS[b].tempo || S.uovo); /*[riga]*/
    //[metti] const tutti = Object.keys(BOSS);
    let liberi = tutti.filter(b => !S.bossUsati.includes(b));
    if (!liberi.length) { S.bossUsati = []; liberi = tutti; }
    piano.boss = aCaso(liberi);
    S.bossUsati.push(piano.boss);
  }
  // se nel sacchetto i valori piu' bassi sono finiti, le tessere gratis salgono di altrettanti livelli
  const carte = new Set(), su = i > 0 ? salto(S.comp) : 0;
  if (i > 0) {
    while (carte.size < 3) {
      const cosa = aCasoPesato(POOL_CARTE);
      const sigilli = S.uovo ? ['r', 'o', 'b', 'k'] : ['r', 'o', 'b']; /*[riga]*/
      //[metti] const sigilli = ['r', 'o', 'b'];
      carte.add('add:' + (cosa === 'sig' ? alza(aCaso(BASI_SIGILLATE), su) + aCaso(sigilli) : alza(cosa, su)));
    }
  }
  return { piano, carte: [...carte], salto: su };
}

// Mercato: una mossa speciale, due amuleti, un sigillo, il Togli.
function generaMercato(i) {
  if (i === 0) return [];
  const offerta = (tipo, chiave, prezzo) => ({ tipo, chiave, prezzo, comprato: false });
  const spec = mescola(Object.keys(SPECIALI).filter(k => !S.speciali.includes(k) && (!SPECIALI[k].tempo || S.uovo))).slice(0, 1) /*[riga]*/
  //[metti] const spec = mescola(Object.keys(SPECIALI).filter(k => !S.speciali.includes(k))).slice(0, 1)
    .map(k => offerta('speciale', k, SPECIALI[k].prezzo));
  const amu = mescola(Object.keys(AMULETI).filter(k => !S.amuleti.includes(k) && (!AMULETI[k].tempo || S.uovo))).slice(0, 2) /*[riga]*/
  //[metti] const amu = mescola(Object.keys(AMULETI).filter(k => !S.amuleti.includes(k))).slice(0, 2)
    .map(k => offerta('amuleto', k, AMULETI[k].prezzo));
  const sig = aCaso(S.uovo ? ['sigOro', 'sigBlu', 'sigRosso', 'sigRosa'] : ['sigOro', 'sigBlu', 'sigRosso']); /*[riga]*/
  //[metti] const sig = aCaso(['sigOro', 'sigBlu', 'sigRosso']);
  return [...spec, ...amu, offerta('merce', sig, MERCI[sig].prezzo), offerta('merce', 'togli', MERCI.togli.prezzo)];
}

function rinnova() {
  const costo = scontato(S.rinnovo);
  if (S.monete < costo) { scuoti($('b-rinnova')); return; }
  S.monete -= costo;
  S.rinnovo += CONFIG.rinnovo.passo;
  const togli = S.mercato.find(o => o.chiave === 'togli');
  S.mercato = generaMercato(S.indice).filter(o => o.chiave !== 'togli').concat(togli ? [togli] : []);
  salva();
  disegnaBivio();
}

function perche_non(o) {          // motivo per cui un'offerta non si puo' comprare, o null
  if (o.comprato) return 'Comprato';
  if (S.monete < prezzoDi(o)) return null;   // si vede dal prezzo in grigio
  if (o.tipo === 'speciale' && S.speciali.length >= 3) return 'Hai già 3 mosse speciali';
  if (o.tipo === 'amuleto' && S.amuleti.length >= CONFIG.maxAmuleti) return `Hai già ${CONFIG.maxAmuleti} amuleti`;
  if (o.tipo === 'merce' && MERCI[o.chiave].sigillo && !opzioniSigillo(S.comp, MERCI[o.chiave].sigillo).length) return 'Nessuna tessera da sigillare';
  if (o.tipo === 'merce' && MERCI[o.chiave].togli && S.comp.length <= 5) return 'Il sacchetto ha già solo 5 tessere';
  return null;
}

// Compra l'offerta k. Per sigillo e Togli serve la tessera scelta (indice fra le opzioni).
function compra(k, scelta) {
  const o = S.mercato[k];
  if (!o) return;
  const prezzo = prezzoDi(o);
  if (o.comprato || S.monete < prezzo || perche_non(o)) return;
  if (o.tipo === 'speciale') S.speciali.push(o.chiave);
  else if (o.tipo === 'amuleto') S.amuleti.push(o.chiave);
  else {
    const m = MERCI[o.chiave];
    if (m.sigillo) { if (!sigilla(S.comp, o.opzioni[scelta], m.sigillo)) return; }
    else if (m.togli) {
      const idx = S.comp.indexOf(o.opzioni[scelta]);
      if (idx < 0) return;
      S.comp.splice(idx, 1);
    }
  }
  S.monete -= prezzo;
  o.comprato = true;
  salva();
  disegnaBivio();
}

function entraNelPiano() {
  const p = S.offerta.piano;
  const muri = p.boss === 'labirinto' ? mescola([5, 6, 9, 10]).slice(0, 2)
    : p.boss === 'gabbia' ? aCaso([[0, N - 1], [W - 1, N - W]]) : [];
  impostaMuri(muri);
  S.piano = {
    quota: p.quota, limite: limiteDi(),
    boss: p.boss, muri,
    fulmine: p.boss === 'fulmine' ? { i: null, riposo: 1 } : null,
    mosse: 0, punti: 0,
    celle: new Array(N).fill(null),
    raccolte: [],
    compPiano: S.comp.slice(),
    ciclo: [],
    senzaPescata: false,
    precedente: null,
  };
  S.scelta = { carta: null };
  if (p.boss === 'ingombro') {
    S.piano.celle[aCaso(caselleLibere())] = { id: S.prossimoId++, k: 'b', s: '' };
  }
  nasciIniziali();
  S.fase = 'gioco';
  S.esito = null;
  salva();
  mostra('gioco');
}

function controllaFine() {
  const P = S.piano;
  if (S.fase !== 'gioco') return;
  if (P.punti >= P.quota) return chiudiPiano(true);
  if (P.mosse >= P.limite) return chiudiPiano(false, 'mosse');
  if (!puoMuovere(P.celle)) return chiudiPiano(false, 'bloccata');   // sempre, anche con mosse speciali pronte
}

function chiudiPiano(vinto, causa) {
  const P = S.piano;
  const n = S.indice + 1;
  let titolo, testo;
  mira = null;
  if (vinto) {
    testo = `${P.punti} punti in ${P.mosse} mosse, ne servivano ${P.quota}.`;
    if (ha('salvadanaio')) {
      const interesse = Math.min(4, Math.floor(S.monete / 5));
      if (interesse) { S.monete += interesse; testo += ` Salvadanaio: ${interesse} monete.`; }
    }
    testo += tempoFinePiano(P); /*[riga]*/
    if (n >= CONFIG.piani) {
      titolo = 'Partita vinta';
      S.esito = { titolo, testo: `${CONFIG.piani} piani superati. ` + testo, bottone: 'Nuova partita', azione: 'nuova' };
    } else {
      titolo = P.boss ? 'Boss superato' : 'Piano superato';
      S.esito = { titolo, testo, bottone: 'Scegli la tessera gratis', azione: 'bivio' };
    }
  } else {
    titolo = 'Game Over';
    const pre = causa === 'bloccata' ? 'Nessuna mossa possibile. ' : '';
    testo = `${pre}Piano ${n}: ${P.punti} punti su ${P.quota}.`;
    S.esito = { titolo, testo, bottone: 'Nuova partita', azione: 'nuova' };
  }
  S.fase = 'esito';
  salva();
  mostraEsito();
}

function dopoEsito() {
  const az = S.esito && S.esito.azione;
  if (az === 'bivio') {
    S.indice += 1;
    S.offerta = generaOfferta(S.indice);
    S.mercato = generaMercato(S.indice);
    S.rinnovo = CONFIG.rinnovo.base;
    S.tappa = S.offerta.carte.length ? 'premio' : 'piano';
    S.fase = 'bivio';
    S.esito = null;
    S.piano = null;
    salva();
    mostra('bivio');
  } else {
    pulisciPlancia();
    nuovaPartita();
  }
}

// ---------------------------------------------------------------- mosse speciali
let mira = null;       // { chiave, scelti: [] } mentre si toccano i bersagli

function premiSlot(k) {
  completaAnimazione();
  if (!S || S.fase !== 'gioco') return;
  const chiave = S.speciali[k];
  if (!chiave) return;
  const sp = SPECIALI[chiave];
  if (mira && mira.chiave === chiave) { mira = null; aggiornaHud(); return; }   // annulla
  if (S.piano.boss === 'silenzio' || S.energia < costoSpeciale(chiave)) { scuoti($('slot-' + k)); return; }
  if (chiave === 'indietro' && !S.piano.precedente) { scuoti($('slot-' + k)); return; }
  if (sp.bersagli === 0) { usaSpeciale(chiave, []); return; }
  mira = { chiave, scelti: [] };
  aggiornaHud();
}

function toccaCasella(i) {
  if (!mira) return;
  const P = S.piano, t = P.celle[i];
  const ok = t && (mira.chiave !== 'potenzia' || (t.k === 'n' && t.v <= 32))
    && !(mira.chiave === 'martello' && t.k === 'b') && !mira.scelti.includes(i);
  if (!ok) { trema(); return; }
  mira.scelti.push(i);
  if (mira.scelti.length >= SPECIALI[mira.chiave].bersagli) usaSpeciale(mira.chiave, mira.scelti);
  else aggiornaHud();
}

function usaSpeciale(chiave, bersagli) {
  const P = S.piano;
  const fusi = new Set(), anim = { fusi, nati: new Set() };
  let prese = [];
  if (chiave === 'respiro') P.senzaPescata = true;
  else if (chiave === 'calamita') {
    prese = P.raccolte.slice();
    prese.forEach(incassa);
    P.raccolte = [];
  } else if (chiave === 'martello') P.celle[bersagli[0]] = null;
  else if (chiave === 'scambio') {
    const [a, b] = bersagli;
    [P.celle[a], P.celle[b]] = [P.celle[b], P.celle[a]];
  } else if (chiave === 'potenzia') {
    const t = P.celle[bersagli[0]];
    const nt = { id: S.prossimoId++, k: 'n', v: t.v * 2, s: t.s };
    P.celle[bersagli[0]] = nt;
    fusi.add(nt.id);
  } else if (SPECIALI[chiave].usa) { SPECIALI[chiave].usa(P); /*[riga]*/
  } else if (chiave === 'indietro') {
    const prima = JSON.parse(P.precedente);
    const energiaOra = S.energia;
    S.piano = prima.piano;
    S.monete = prima.monete;
    S.energia = Math.min(energiaOra, prima.energia);
  }
  S.energia = Math.max(0, S.energia - costoSpeciale(chiave));
  if (chiave === 'indietro') S.piano.precedente = null;
  mira = null;
  salva();
  sincronizza(anim);
  sincronizzaRaccolte(prese, []);
  aggiornaHud();
  scaricaTempo(); /*[riga]*/
  controllaFine();
}

// ---------------------------------------------------------------- salvataggio
function salva() {
  try { localStorage.setItem(CHIAVE_SALVATAGGIO, JSON.stringify(S)); } catch (e) { /* spazio pieno: si gioca senza */ }
}
function carica() {
  try {
    const s = JSON.parse(localStorage.getItem(CHIAVE_SALVATAGGIO) || 'null');
    if (s && s.fase && !(s.fase === 'esito' && s.esito && s.esito.azione === 'nuova')) {
      if (!s.tappa) s.tappa = s.offerta && s.offerta.carte.length ? 'premio' : 'piano';
      return s;
    }
  } catch (e) { /* salvataggio illeggibile */ }
  return null;
}

// ---------------------------------------------------------------- disegno
const $ = id => document.getElementById(id);
const EL = new Map();          // id tessera -> elemento
const EO = new Map();          // id moneta/globo -> elemento
let attesa = null, inAttesa = null;
let lato = 70, spazio = 8;
const CASELLE = [];

function mostra(quale) {
  temaSegreto(); /*[riga]*/
  for (const id of ['titolo', 'bivio', 'gioco']) $(id).hidden = id !== quale;
  if (quale === 'bivio') disegnaBivio();
  if (quale === 'gioco') {
    $('esito').hidden = true;
    impostaMuri(S.piano.muri);
    preparaPlancia();
    sincronizza();
    sincronizzaRaccolte([], []);
    aggiornaHud();
    setTimeout(controllaFine, 500);     // un piano che parte bloccato finisce subito
  }
}

function pulisciPlancia() {
  EL.forEach(el => el.remove()); EL.clear();
  EO.forEach(el => el.remove()); EO.clear();
}

function htmlSigilli(s) {
  if (!s) return '';
  return '<span class="sigilli">' + s.split('').map(c => `<i class="sigillo ${SIGILLI[c]}"></i>`).join('') + '</span>';
}

function aspetto(codice) {
  const sig = codice.slice(1);
  if (codice[0] === 'p') return { cls: 'pietra', txt: '', sig };
  if (codice[0] === 'j') return { cls: 'jolly', txt: '8|16', sig };
  const v = VALORE[codice[0]] || 2;
  return { cls: 'v' + v + (v >= 100 ? ' c3' : ''), txt: String(v), sig };
}
function nomeCodice(codice) {
  const base = { j: 'il jolly', p: 'una pietra' }[codice[0]] || `un ${VALORE[codice[0]]}`;
  const sig = { r: ' col sigillo rosso', o: " col sigillo d'oro", b: ' col sigillo blu' }[codice[1]] || '';
  return base + sig;
}
function iconaSigillo(sig) {
  return `<span class="mini icona icona-sigillo"><i class="sigillo ${SIGILLI[sig]}"></i></span>`;
}
function mini(codice, extra) {
  const a = aspetto(codice);
  return `<span class="mini ${a.cls}${extra || ''}">${a.txt}${htmlSigilli(a.sig)}</span>`;
}

function gettoni(contenitore, compTotale, restanti) {
  const tot = conta(compTotale), rest = restanti ? conta(restanti) : null;
  const codici = ORDINE_CODICI.filter(c => tot.has(c) || (rest && rest.has(c)));
  contenitore.innerHTML = codici.map(c => {
    const n = rest ? (rest.get(c) || 0) : tot.get(c);
    return `<span class="gettone${n === 0 ? ' esaurito' : ''}">${mini(c)}×${n}</span>`;
  }).join('');
}

// Il bivio fra due piani: tre tappe, ognuna con un compito e un pulsante principale.
const TAPPE = {
  premio: { titolo: 'Tessera gratis' },
  mercato: { titolo: 'Mercato' },
  piano: { titolo: 'Prossimo piano' },
};

function vaiAllaTappa(t) {
  S.tappa = t;
  salva();
  disegnaBivio();
  $('bivio-corpo').scrollTop = 0;
}

function prendiPremio(salta) {
  if (!salta && S.scelta.carta) S.comp = applicaCarta(S.comp, S.scelta);
  S.scelta.carta = null;
  S.offerta.carte = [];          // la tessera gratis si sceglie una volta sola
  vaiAllaTappa(S.mercato.length ? 'mercato' : 'piano');
}

function disegnaBivio() {
  const i = S.indice, t = S.tappa;
  $('tappa-sopra').textContent = `Piano ${i + 1} di ${CONFIG.piani}`;
  $('tappa-titolo').textContent = TAPPE[t].titolo;
  for (const k of Object.keys(TAPPE)) $('tappa-' + k).hidden = k !== t;
  $('bivio-risorse').hidden = t !== 'mercato';
  $('bivio-risorse').innerHTML = `<span class="ris-moneta">${S.monete}</span>`;
  const b1 = $('b-avanti'), b2 = $('b-secondario');
  b1.disabled = false;
  if (t === 'premio') disegnaPremio(b1, b2);
  else if (t === 'mercato') disegnaMercato(b1, b2);
  else disegnaPiano(b1, b2);
}

function disegnaPremio(b1, b2) {
  const sc = S.scelta;
  $('scelta-carte').innerHTML = S.offerta.carte.map(k => {
    const c = carta(k);
    return `<button class="premio${sc.carta === k ? ' scelto' : ''}" data-carta="${k}">
      ${mini(c.codice, ' grande')}<b>${nomeBreve(c.codice)}</b></button>`;
  }).join('');
  const su = S.offerta.salto || 0, avviso = $('premio-salto');
  avviso.hidden = !su;
  if (su) {
    const finiti = SCALA.slice(0, su).map(b => VALORE[b]).join(' né ');
    const quanti = ['', 'un livello', 'due livelli', 'tre livelli', 'quattro livelli', 'cinque livelli', 'sei livelli'][su];
    avviso.innerHTML = `<span class="salto-freccia" aria-hidden="true"></span>Nel sacchetto non hai più ${finiti}: le tessere gratis salgono di ${quanti}.`;
  }
  const det = $('premio-dettaglio');
  if (sc.carta) {
    const c = carta(sc.carta);
    det.innerHTML = `<b>${c.nome}</b><span>${c.testo}</span>`;
  } else det.innerHTML = '<span>Tocca una tessera per leggerne l\'effetto.</span>';
  gettoni($('premio-sacchetto'), applicaCarta(S.comp, sc));
  b2.hidden = false; b2.textContent = 'Salta';
  b1.disabled = !sc.carta;
  b1.textContent = sc.carta ? 'Aggiungi la tessera' : 'Scegli una tessera';
}

function rigaMerce(o, k) {
  let d, icona, sotto;
  let extra = '';
  if (o.tipo === 'speciale') {
    d = SPECIALI[o.chiave];
    icona = glifo(o.chiave, 'speciale');
    sotto = d.testo;
    extra = `<span class="costo-energia">${costoSpeciale(o.chiave)}</span>`;
  } else if (o.tipo === 'amuleto') {
    d = AMULETI[o.chiave]; icona = glifo(o.chiave, 'amuleto'); sotto = d.testo;
  } else {
    d = MERCI[o.chiave];
    icona = d.sigillo ? iconaSigillo(d.sigillo) : '<span class="mini icona nessuna">−</span>';
    sotto = d.testo;
  }
  const motivo = perche_non(o);
  const povero = !o.comprato && S.monete < prezzoDi(o);
  const prezzo = o.comprato ? '<span class="prezzo fatto">Comprato</span>'
    : `<span class="prezzo${povero ? ' povero' : ''}">${prezzoDi(o)}</span>`;
  const pieno = motivo && !o.comprato;
  const avviso = !pieno ? '' : o.tipo === 'merce' ? motivo : `${motivo}: scartane uno in fondo`;
  return `<button class="merce${o.comprato ? ' comprata' : ''}${pieno ? ' piena' : ''}${povero ? ' povera' : ''} ${o.tipo}" data-merce="${k}" ${motivo || povero ? 'aria-disabled="true"' : ''}>
    ${icona}<span class="merce-testo"><b>${d.nome}${extra}</b><span>${sotto}</span>${avviso ? `<em>${avviso}</em>` : ''}</span>${prezzo}</button>`;
}

function disegnaMercato(b1, b2) {
  const righe = tipo => S.mercato.map((o, k) => [o, k]).filter(([o]) =>
    tipo === 'merce' ? o.tipo === 'merce' : o.tipo === tipo).map(([o, k]) => rigaMerce(o, k)).join('');
  for (const [id, tipo] of [['m-speciali', 'speciale'], ['m-amuleti', 'amuleto'], ['m-sacchetto', 'merce']]) {
    const html = righe(tipo);
    $(id).innerHTML = html;
    $(id).hidden = !html;
    $('h-' + id).hidden = !html;
  }
  const costoR = scontato(S.rinnovo);
  $('b-rinnova').innerHTML = `<span>Rinnova le offerte<small>Il prezzo sale a ogni rinnovo</small></span>
    <span class="prezzo${S.monete < costoR ? ' povero' : ''}">${costoR}</span>`;

  // cosa hai: si scarta qui per liberare un posto
  const sp = S.speciali.map((k, j) => `<div class="mia">${glifo(k, 'speciale')}<span><b>${SPECIALI[k].nome}<span class="costo-energia">${costoSpeciale(k)}</span></b><small>${SPECIALI[k].testo}</small></span>
      <button class="scarta" data-scarta="${j}" aria-label="Scarta ${SPECIALI[k].nome}">Scarta</button></div>`);
  const am = S.amuleti.map((k, j) => `<div class="mia">${glifo(k, 'amuleto')}<span><b>${AMULETI[k].nome}</b><small>${AMULETI[k].testo}</small></span>
      <button class="scarta" data-scarta-amuleto="${j}" aria-label="Scarta ${AMULETI[k].nome}">Scarta</button></div>`);
  $('h-possedute').hidden = !(sp.length + am.length);
  $('h-possedute').textContent = `Cosa hai: mosse ${S.speciali.length} di 3, amuleti ${S.amuleti.length} di ${CONFIG.maxAmuleti}`;
  $('possedute').innerHTML = sp.concat(am).join('');
  b2.hidden = true;
  b1.textContent = `Vai al piano ${S.indice + 1}`;
}

function disegnaPiano(b1, b2) {
  const off = S.offerta, bs = off.piano.boss;
  $('obiettivo').innerHTML = `<span class="ob-etichetta">Obiettivo</span><b>${off.piano.quota}</b><span>punti in ${limiteDi()} mosse</span>`;
  const bsEl = $('boss-scheda');
  bsEl.hidden = !bs;
  if (bs) bsEl.innerHTML = `${glifo(bs, 'boss grande')}<span class="boss-testo"><span class="ob-etichetta">Boss</span><b>${BOSS[bs].nome}</b><span>${BOSS[bs].testo}</span></span>`;
  gettoni($('bivio-sacchetto'), S.comp);
  const dot = S.speciali.map(k => `<span class="pillola speciale">${glifo(k, 'speciale')}${SPECIALI[k].nome} <small>${costoSpeciale(k)}</small></span>`)
    .concat(S.amuleti.map(k => `<span class="pillola">${glifo(k, 'amuleto')}${AMULETI[k].nome}</span>`));
  $('h-dotazione').hidden = !dot.length;
  $('dotazione').innerHTML = dot.join('');
  b2.hidden = !S.mercato.length;
  b2.textContent = 'Mercato';
  b1.textContent = `Entra nel piano ${S.indice + 1}`;
}

// Finestra del mercato: si sceglie la tessera del sacchetto (tre per il sigillo, tutte per il Togli).
let sigillando = null;
function apriSigillatura(k) {
  const o = S.mercato[k], m = MERCI[o.chiave];
  if (m.togli) o.opzioni = ORDINE_CODICI.filter(c => S.comp.includes(c));
  else if (!opzioniValide(S.comp, o.opzioni)) o.opzioni = opzioniSigillo(S.comp, m.sigillo);
  salva();
  sigillando = k;
  $('sig-titolo').textContent = m.nome;
  $('sig-testo').textContent = m.togli ? 'Scegli la tessera da togliere dal sacchetto.'
    : 'Scegli la tessera del sacchetto che riceve il sigillo.';
  const verbo = m.togli ? 'Togli' : 'Sigilla';
  $('sig-opzioni').innerHTML = o.opzioni.map((c, j) =>
    `<button class="opz-togli" data-opz="${j}" aria-label="${verbo} ${nomeCodice(c)}">${mini(c)}</button>`).join('');
  $('sigillatura').hidden = false;
}
function chiudiSigillatura() { sigillando = null; $('sigillatura').hidden = true; }

function misuraZoom() {
  const s = document.createElement('span');
  s.style.cssText = 'position:absolute;visibility:hidden;font-size:100px;line-height:1;';
  s.textContent = 'M';
  document.body.appendChild(s);
  const z = s.getBoundingClientRect().height / 100;
  s.remove();
  document.documentElement.style.setProperty('--zoom', z > 0.5 ? z.toFixed(3) : '1');
}

function preparaPlancia() {
  const area = $('plancia-area').getBoundingClientRect();
  spazio = Math.max(6, Math.round(Math.min(area.width, area.height) * 0.022));
  lato = Math.floor(Math.min((area.width - spazio * (W + 1)) / W, (area.height - spazio * (H + 1)) / H, 120));
  const root = document.documentElement.style;
  root.setProperty('--c', lato + 'px');
  root.setProperty('--g', spazio + 'px');
  const pl = $('plancia');
  pl.style.width = (W * lato + (W + 1) * spazio) + 'px';
  pl.style.height = (H * lato + (H + 1) * spazio) + 'px';
  pl.style.padding = '0';
  pl.querySelectorAll('.casella').forEach(e => e.remove());
  for (let i = 0; i < N; i++) {
    const c = document.createElement('div');
    c.className = 'casella' + (ATTIVE[i] ? '' : ' muro');
    c.style.transform = trasla(i);
    CASELLE[i] = c;
    pl.prepend(c);
  }
  for (const el of [...EL.values(), ...EO.values()]) {
    el.style.transition = 'none';
    el.style.transform = trasla(+el.dataset.pos);
    void el.offsetWidth;
    el.style.transition = '';
  }
}

function trasla(i) {
  const x = i % W, y = Math.floor(i / W);
  return `translate(${spazio + x * (lato + spazio)}px, ${spazio + y * (lato + spazio)}px)`;
}

function contenuto(el, t) {
  let cls = 'tessera', txt;
  if (t.k === 'p') { cls += ' pietra'; txt = String(t.t); }
  else if (t.k === 'j') { cls += ' jolly'; txt = '8|16'; }
  else if (t.k === 'b') { cls += ' bianca'; txt = ''; }
  else { cls += t.v >= 256 ? ' vgrande' : ' v' + t.v; txt = String(t.v); }
  if (t.g > 0) cls += ' gelata';
  if (mira && mira.scelti.includes(+el.dataset.pos)) cls += ' mirata';
  const len = txt.length;
  const numCls = 'num' + (t.k === 'n' && len === 3 ? ' c3' : t.k === 'n' && len >= 4 ? ' c4' : '');
  const s = t.s || '';
  const firma = cls + '|' + txt + '|' + s;
  if (el.dataset.firma !== firma) {
    const anim = ['fusa', 'nasce'].filter(c => el.classList.contains(c));
    el.className = cls + (anim.length ? ' ' + anim.join(' ') : '');
    el.innerHTML = `<span class="${numCls}">${txt}</span>${htmlSigilli(s)}`;
    el.dataset.firma = firma;
  }
}

function sincronizza(anim) {
  const P = S.piano;
  const pl = $('plancia');
  const vivi = new Set();
  for (let i = 0; i < N; i++) {
    const t = P.celle[i];
    if (!t) continue;
    vivi.add(t.id);
    let el = EL.get(t.id);
    if (!el) {
      el = document.createElement('div');
      el.style.transform = trasla(i);
      EL.set(t.id, el);
      el.dataset.pos = i;
      contenuto(el, t);
      pl.appendChild(el);
    } else {
      el.dataset.pos = i;
      contenuto(el, t);
      el.style.transform = trasla(i);
    }
    if (anim && (anim.fusi.has(t.id) || anim.nati.has(t.id))) {
      el.classList.add(anim.fusi.has(t.id) ? 'fusa' : 'nasce');
    }
  }
  for (const [id, el] of EL) if (!vivi.has(id)) { el.remove(); EL.delete(id); }
}

function sincronizzaRaccolte(prese, scadute) {
  const P = S.piano, pl = $('plancia');
  const vive = new Set(P.raccolte.map(o => o.id));
  for (const o of P.raccolte) {
    let el = EO.get(o.id);
    if (!el) {
      el = document.createElement('div');
      el.className = 'raccolta ' + o.tipo + ' compare';
      el.addEventListener('animationend', () => el.classList.remove('compare'), { once: true });
      el.dataset.pos = o.i;
      el.style.transform = trasla(o.i);
      EO.set(o.id, el);
      const prima = pl.querySelector('.tessera');
      pl.insertBefore(el, prima);
    }
    if (+el.dataset.pos !== o.i) { el.dataset.pos = o.i; el.style.transform = trasla(o.i); }
    const vmax = CONFIG.raccolte.vita + (ha('pazienza') ? 2 : 0);
    el.classList.toggle('ultima', o.vita === 1);
    if (!el.firstChild) el.innerHTML = `<span class="anello"></span><span class="disco"><b>${o.valore}</b></span>`;
    el.firstChild.style.cssText = `--f:${Math.min(1, o.vita / vmax)};--n:${vmax}`;
  }
  const uscite = new Map([...prese.map(o => [o.id, 'presa']), ...scadute.map(o => [o.id, 'svanisce'])]);
  for (const [id, el] of EO) {
    if (vive.has(id)) continue;
    EO.delete(id);
    const cls = uscite.get(id);
    if (cls && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.classList.add(cls);
      setTimeout(() => el.remove(), 260);
    } else el.remove();
  }
  if (prese.length) {
    if (prese.some(o => o.tipo === 'moneta')) lampo($('ris-monete'));
    if (prese.some(o => o.tipo === 'globo')) lampo($('ris-energia'));
  }
}

// Un numero che sale dalla casella e svanisce (premio della pietra).
function fluttua(i, testo) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const el = document.createElement('div');
  el.className = 'fluttua';
  el.textContent = testo;
  el.style.transform = trasla(i);
  $('plancia').appendChild(el);
  setTimeout(() => el.remove(), 900);
}
function perdita(el) {
  el.classList.remove('perdita'); void el.offsetWidth; el.classList.add('perdita');
}
function lampo(el) {
  el.classList.remove('lampo'); void el.offsetWidth; el.classList.add('lampo');
}

function aggiornaHud() {
  const P = S.piano;
  $('hud-piano').textContent = `${S.indice + 1}/${CONFIG.piani}`;
  const testo = `Obiettivo ${P.punti} / ${P.quota}`;
  const frazione = P.punti / P.quota, oltre = false;
  $('hud-ob-testo').textContent = testo;
  const barra = $('hud-barra');
  barra.style.width = Math.min(100, frazione * 100) + '%';
  barra.classList.toggle('oltre', oltre);
  const rest = P.limite - P.mosse;
  $('hud-mosse').textContent = rest;
  $('hud-mosse').parentElement.classList.toggle('poche', rest <= 5);

  // risorse
  $('monete-num').textContent = S.monete;
  $('energia-num').textContent = S.energia;
  $('energia-pieno').style.width = (S.energia / CONFIG.energiaMax * 100) + '%';
  $('ris-tempo').hidden = !S.uovo; $('tempo-num').textContent = S.tempo || 0; /*[riga]*/
  // tacche sulla barra: dove si accendono le mosse possedute
  $('tacche').innerHTML = S.speciali.map(k =>
    `<i style="left:${costoSpeciale(k) / CONFIG.energiaMax * 100}%"></i>`).join('');

  // boss, amuleti, casella accesa
  const hb = $('hud-boss');
  hb.hidden = !P.boss;
  if (P.boss) {
    const c = contoBoss(P);
    hb.innerHTML = `${glifo(P.boss, 'boss')}<span><b>${BOSS[P.boss].nome}</b> ${BOSS[P.boss].testo}</span>`
      + (c ? `<span class="conto${c === 1 ? ' ora' : ''}">${c}</span>` : '');
  }
  $('amuleti').hidden = !S.amuleti.length;
  $('amuleti').innerHTML = S.amuleti.map(k => `<button class="pillola" data-amuleto="${k}">${glifo(k, 'amuleto')}${AMULETI[k].nome}</button>`).join('');
  CASELLE.forEach((c, i) => c.classList.toggle('accesa', !!(P.fulmine && P.fulmine.i === i)));

  // slot delle mosse speciali: la fila compare dalla prima mossa comprata
  $('speciali').hidden = !S.speciali.length;
  let html = '';
  for (let k = 0; k < 3; k++) {
    const chiave = S.speciali[k];
    if (!chiave) { html += `<div class="slot vuoto" id="slot-${k}" aria-label="Posto libero"></div>`; continue; }
    const d = SPECIALI[chiave], costo = costoSpeciale(chiave);
    const spenta = P.boss === 'silenzio';
    const pronta = !spenta && S.energia >= costo && (chiave !== 'indietro' || P.precedente);
    const attiva = mira && mira.chiave === chiave;
    html += `<button class="slot${pronta ? ' pronta' : ''}${attiva ? ' attiva' : ''}${spenta ? ' spenta' : ''}" id="slot-${k}" data-slot="${k}">
      ${glifo(chiave, 'speciale')}<span class="slot-testo"><b>${d.nome}</b><small>${costo}</small></span></button>`;
  }
  $('speciali').innerHTML = html;

  // riga d'avviso: mira, oppure il sacchetto
  if (mira) {
    const d = SPECIALI[mira.chiave];
    const quante = d.bersagli - mira.scelti.length;
    $('sacchetto-etichetta').textContent = mira.chiave === 'scambio'
      ? (quante === 2 ? 'Tocca la prima tessera da scambiare' : 'Tocca la seconda tessera')
      : mira.chiave === 'potenzia' ? 'Tocca una tessera da raddoppiare (fino a 32)'
        : 'Tocca la tessera da eliminare';
    $('sacchetto-etichetta').classList.add('mira');
  } else {
    $('sacchetto-etichetta').classList.remove('mira');
    $('sacchetto-etichetta').textContent = P.boss === 'nebbia'
      ? 'Nebbia: il sacchetto non si vede'
      : P.senzaPescata ? 'Respiro: la prossima mossa non pesca'
      : P.ciclo.length ? `Nel sacchetto, ${P.ciclo.length} prima del rimescolo`
        : 'Alla prossima mossa il sacchetto si rimescola';
  }
  const ciclo = P.ciclo.length ? P.ciclo : P.compPiano;
  $('gioco-sacchetto').classList.toggle('nebbia', P.boss === 'nebbia');
  if (P.boss === 'nebbia') $('gioco-sacchetto').innerHTML = '<span class="nebbia-velo"></span>';
  else gettoni($('gioco-sacchetto'), P.compPiano.concat(P.ciclo), ciclo);
  for (const [, el] of EL) el.classList.toggle('mirata', !!(mira && mira.scelti.includes(+el.dataset.pos)));
}

function mostraEsito() {
  const e = S.esito;
  $('esito-titolo').textContent = e.titolo;
  $('esito-testo').textContent = e.testo;
  $('esito-bottone').textContent = e.bottone;
  $('esito').hidden = false;
}

function trema() { scuoti($('plancia')); }
function scuoti(el) {
  if (!el) return;
  el.classList.remove('trema');
  void el.offsetWidth;
  el.classList.add('trema');
}

// ---------------------------------------------------------------- mosse
function completaAnimazione() {
  if (attesa) {
    clearTimeout(attesa);
    attesa = null;
    const f = inAttesa; inAttesa = null;
    f();
  }
}

function eseguiMossa(dir) {
  completaAnimazione();
  if (!S || S.fase !== 'gioco' || mira) return;
  if (tempoInScena()) return; /*[riga]*/
  const P = S.piano;
  if (P.boss === 'specchio') dir = { L: 'R', R: 'L' }[dir] || dir;
  const r = muovi(P.celle, dir);
  if (!r.cambiato) { trema(); return; }
  const prima = JSON.stringify({ piano: Object.assign({}, P, { precedente: null }), monete: S.monete, energia: S.energia });
  for (const s of r.spostamenti) {
    const el = EL.get(s.id);
    if (el) { el.style.transform = trasla(s.a); el.dataset.pos = s.a; }
  }
  P.celle = r.celle;
  P.mosse += 1;
  // amuleti che lavorano sulle fusioni
  const nf = r.dett.length;
  let bonus = 0, energiaExtra = 0;
  if (ha('ingordo')) bonus += nf;
  if (ha('catena') && nf > 1) bonus += 5 * (nf - 1);
  if (ha('angolo')) bonus += r.dett.filter(d => ANGOLI.includes(d.pos)).reduce((t, d) => t + d.punti, 0);
  if (ha('dinamo')) energiaExtra += nf;
  P.punti += r.punti + bonus;
  S.monete += r.monete;
  S.energia = Math.min(CONFIG.energiaMax, S.energia + r.energia + energiaExtra);
  // boss Gelo: il ghiaccio si scioglie, ogni 5 mosse gela una tessera
  if (P.boss === 'gelo') {
    for (const t of P.celle) if (t && t.g > 0) t.g -= 1;
    if (P.mosse % 5 === 0) {
      const libere = P.celle.filter(t => t && t.k === 'n' && !(t.g > 0));
      if (libere.length) aCaso(libere).g = 3;
    }
  }
  // boss Ruggine: ogni 10 mosse la tessera piu' alta si dimezza
  const arrugginite = [];
  if (P.boss === 'ruggine' && P.mosse % BOSS.ruggine.ogni === 0) {
    const numeri = P.celle.filter(t => t && t.k === 'n' && t.v > 2);
    const max = Math.max(0, ...numeri.map(t => t.v));
    const t = numeri.length ? aCaso(numeri.filter(t => t.v === max)) : null;
    if (t) { t.v /= 2; arrugginite.push(t.id); }
  }
  // boss Pedaggio: una mossa senza fusioni costa una moneta
  if (P.boss === 'pedaggio' && nf === 0 && S.monete > 0) { S.monete -= 1; perdita($('ris-monete')); }
  // boss Fulmine: la casella accesa distrugge la tessera che ci si trova dopo la mossa
  let accendi = false;
  if (P.fulmine) {
    const f = P.fulmine;
    if (f.i !== null) {
      const t = P.celle[f.i];
      if (t && t.k !== 'b') P.celle[f.i] = null;
      f.i = null; f.riposo = 1;
    } else if (f.riposo > 0) f.riposo -= 1;
    else accendi = true;
  }
  const { prese, scadute } = aggiornaRaccolte();
  const fusi = new Set(r.fusioni);
  const premio = invecchiaPietre(fusi);
  for (const id of arrugginite) fusi.add(id);
  tempoNellaMossa(P, r); /*[riga]*/
  // boss Vortice: ogni 10 mosse la plancia ruota in senso orario
  const ruotata = P.boss === 'vortice' && P.mosse % BOSS.vortice.ogni === 0;
  if (ruotata) ruotaPlancia();
  const nati = new Set();
  if (P.senzaPescata) P.senzaPescata = false;
  else for (let q = 0; q < (P.boss === 'valanga' ? 2 : 1); q++) { const id = nasci(); if (id) nati.add(id); }
  if (accendi) P.fulmine.i = aCaso(ATTIVE.map((a, i) => (a ? i : -1)).filter(i => i >= 0));
  forseCompare();
  P.precedente = prima;
  salva();
  if (r.monete || premio.monete) lampo($('ris-monete'));
  if (r.energia || premio.energia) lampo($('ris-energia'));
  inAttesa = () => {
    // col Vortice le tessere saltano al posto nuovo e poi e' la plancia a girare (da -90 gradi a 0)
    const pl = $('plancia');
    if (ruotata) pl.classList.add('istante');
    sincronizza({ fusi, nati });
    sincronizzaRaccolte(prese, scadute);
    for (const d of premio.dove) fluttua(d.i, `+${PP.punti * d.n}`);
    scaricaTempo(); /*[riga]*/
    if (ruotata) {
      void pl.offsetWidth;
      pl.classList.remove('istante', 'gira');
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) { void pl.offsetWidth; pl.classList.add('gira'); }
    }
    aggiornaHud();
    controllaFine();
  };
  attesa = setTimeout(completaAnimazione, CONFIG.animazione);
}

// ---------------------------------------------------------------- input
function avvia() {
  $('versione').textContent = 'v' + VERSIONE;
  misuraZoom();
  const salvato = carica();
  if (salvato) { $('b-continua').hidden = false; $('b-nuova').classList.add('secondario'); }

  $('b-nuova').addEventListener('click', () => { pulisciPlancia(); nuovaPartita(); });
  $('b-continua').addEventListener('click', () => {
    S = salvato;
    if (S.fase === 'gioco') mostra('gioco');
    else if (S.fase === 'esito') { mostra('gioco'); mostraEsito(); }
    else mostra('bivio');
  });

  $('scelta-carte').addEventListener('click', e => {
    const b = e.target.closest('[data-carta]'); if (!b) return;
    S.scelta.carta = b.dataset.carta;
    salva(); disegnaBivio();
  });
  $('b-avanti').addEventListener('click', () => {
    if (S.tappa === 'premio') prendiPremio(false);
    else if (S.tappa === 'mercato') vaiAllaTappa('piano');
    else entraNelPiano();
  });
  $('b-secondario').addEventListener('click', () => {
    if (S.tappa === 'premio') prendiPremio(true);
    else if (S.tappa === 'piano') vaiAllaTappa('mercato');
  });
  $('b-rinnova').addEventListener('click', rinnova);
  $('amuleti').addEventListener('click', e => {
    const b = e.target.closest('[data-amuleto]'); if (!b) return;
    const d = AMULETI[b.dataset.amuleto], et = $('sacchetto-etichetta');
    et.textContent = `${d.nome}: ${d.testo}`;
    clearTimeout(et._t); et._t = setTimeout(() => S.fase === 'gioco' && aggiornaHud(), 3000);
  });
  $('possedute').addEventListener('click', e => {
    const a = e.target.closest('[data-scarta-amuleto]'), sp = e.target.closest('[data-scarta]');
    if (a) S.amuleti.splice(+a.dataset.scartaAmuleto, 1);
    else if (sp) S.speciali.splice(+sp.dataset.scarta, 1);
    else return;
    salva(); disegnaBivio();
  });
  $('tappa-mercato').addEventListener('click', e => {
    const b = e.target.closest('[data-merce]'); if (!b) return;
    const o = S.mercato[+b.dataset.merce];
    if (o.comprato || S.monete < prezzoDi(o) || perche_non(o)) { scuoti(b); return; }
    const m = o.tipo === 'merce' && MERCI[o.chiave];
    if (m) apriSigillatura(+b.dataset.merce);
    else compra(+b.dataset.merce);
  });
  $('sig-opzioni').addEventListener('click', e => {
    const b = e.target.closest('[data-opz]'); if (!b) return;
    const k = sigillando; chiudiSigillatura();
    compra(k, +b.dataset.opz);
  });
  $('sig-annulla').addEventListener('click', chiudiSigillatura);
  $('esito-bottone').addEventListener('click', () => { completaAnimazione(); dopoEsito(); });
  $('speciali').addEventListener('click', e => {
    const b = e.target.closest('[data-slot]'); if (!b) return;
    premiSlot(+b.dataset.slot);
  });

  const area = $('plancia-area');
  let inizio = null;
  area.addEventListener('pointerdown', e => { inizio = { x: e.clientX, y: e.clientY }; });
  area.addEventListener('pointerup', e => {
    if (!inizio) return;
    const dx = e.clientX - inizio.x, dy = e.clientY - inizio.y;
    inizio = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < CONFIG.sogliaSwipe) {
      if (!mira) return;
      const r = $('plancia').getBoundingClientRect();
      const x = Math.floor((e.clientX - r.left - spazio / 2) / (lato + spazio));
      const y = Math.floor((e.clientY - r.top - spazio / 2) / (lato + spazio));
      if (x >= 0 && x < W && y >= 0 && y < H) toccaCasella(y * W + x);
      return;
    }
    eseguiMossa(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'R' : 'L') : (dy > 0 ? 'D' : 'U'));
  });
  area.addEventListener('pointercancel', () => { inizio = null; });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && mira) { mira = null; aggiornaHud(); return; }
    const d = { ArrowLeft: 'L', ArrowRight: 'R', ArrowUp: 'U', ArrowDown: 'D', a: 'L', d: 'R', w: 'U', s: 'D' }[e.key];
    if (d) { e.preventDefault(); eseguiMossa(d); }
  });
  window.addEventListener('resize', () => { if (S && !$('gioco').hidden) preparaPlancia(); });
  document.addEventListener('animationend', e => {
    if (e.target.classList) e.target.classList.remove('trema', 'fusa', 'nasce', 'compare', 'lampo');
  });
}

/*[via]*/
// ---------------------------------------------------------------- il tempo e le gif
// Tre tocchi sul titolo aprono il selettore: uno zip di gif (o gif sciolte) si carica in
// sottofondo. Da li' la partita ha il tempo: clessidre rosa sulla plancia (1-5 secondi),
// il sigillo rosa, amuleti, mosse e boss del tempo. Ogni volta che il tempo cresce parte una
// gif mai vista, per tanti secondi quanti ne hai accumulati in tutta la partita.
let uovoCaricato = false;
let mazzo = [], nonViste = [], caricando = false, gettoneCarico = 0;
let tempoNuovo = 0, gifTimer = null;
const IMMAGINE_RE = /\.(gif|webp|png|jpe?g|avif)$/i;
const TIPI = { gif: 'image/gif', webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', avif: 'image/avif' };
// rarità proporzionale al valore: la clessidra da v secondi pesa 1/v
// (su 100 clessidre: 44 da 1, 22 da 2, 15 da 3, 11 da 4, 9 da 5)
const RACCOLTA_T = { prob: 0.06, valori: [1, 2, 3, 4, 5] };
function valoreClessidra() {
  const tot = RACCOLTA_T.valori.reduce((t, v) => t + 1 / v, 0);
  let r = Math.random() * tot;
  for (const v of RACCOLTA_T.valori) { r -= 1 / v; if (r < 0) return v; }
  return RACCOLTA_T.valori[0];
}

const attesaMs = ms => new Promise(r => setTimeout(r, ms));
function avvisa(msg) {
  const el = $('t-avviso');
  el.textContent = msg; el.hidden = false;
  clearTimeout(el._t); el._t = setTimeout(() => { el.hidden = true; }, 2400);
}
function barra(fatti, tot) {
  const b = $('t-barra');
  b.hidden = !tot;
  if (tot) $('t-barra-pieno').style.width = Math.round(fatti / tot * 100) + '%';
}

let tocchi = 0, toccoTimer = null;
document.querySelector('#titolo h1').addEventListener('click', () => {
  tocchi++;
  clearTimeout(toccoTimer);
  toccoTimer = setTimeout(() => { tocchi = 0; }, 520);
  if (tocchi >= 3) { tocchi = 0; $('t-file').click(); }
});
$('t-file').addEventListener('change', e => {
  const files = Array.from(e.target.files || []);   // prima di svuotare: la FileList e' viva
  e.target.value = '';
  carica_gif(files);
});

async function carica_gif(files) {
  if (!files.length) return;
  const zips = files.filter(f => /\.zip$/i.test(f.name));
  const sciolte = files.filter(f => IMMAGINE_RE.test(f.name));
  const gettone = ++gettoneCarico;
  for (const it of mazzo) URL.revokeObjectURL(it);
  mazzo = []; nonViste = [];
  caricando = true;
  uovoCaricato = true;
  if (S) { S.uovo = true; salva(); if (S.fase === 'gioco') aggiornaHud(); }
  temaSegreto();
  const coda = sciolte.map(f => ({ nome: f.name, blob: f }));
  for (const z of zips) {
    try {
      const zip = await new JSZip().loadAsync(z);
      if (gettone !== gettoneCarico) return;
      Object.values(zip.files).filter(f => !f.dir && IMMAGINE_RE.test(f.name))
        .forEach(f => coda.push({ nome: f.name, voce: f }));
    } catch (err) { avvisa('Archivio illeggibile'); }
  }
  if (!coda.length) { caricando = false; barra(0, 0); avvisa('Nessuna immagine nell\'archivio'); return; }
  avvisa(coda.length === 1 ? "Un'immagine: si carica mentre giochi" : `${coda.length} immagini: si caricano mentre giochi`);
  for (let i = 0; i < coda.length; i++) {
    if (gettone !== gettoneCarico) return;
    let blob = coda[i].blob;
    if (!blob) {
      blob = await coda[i].voce.async('blob');
      if (gettone !== gettoneCarico) return;
      const est = coda[i].nome.split('.').pop().toLowerCase();
      blob = new Blob([blob], { type: TIPI[est] || 'image/gif' });
    }
    mazzo.push(URL.createObjectURL(blob));
    nonViste.push(mazzo.length - 1);
    barra(i + 1, coda.length);
    if (i % 4 === 3) await attesaMs(0);
  }
  caricando = false;
  barra(0, 0);
}

// ---- tinte viola e rosa finche' il segreto e' acceso
function temaSegreto() {
  const acceso = uovoCaricato || !!(S && S.uovo);
  document.body.classList.toggle('uovo', acceso);
  document.querySelector('meta[name="theme-color"]').content = acceso ? '#1A1222' : '#15171B';
}

// ---- contatore
function aggiungiTempo(n) {
  if (!n) return;
  S.tempo = (S.tempo || 0) + n;
  tempoNuovo += n;
}
function tempoInScena() { return !$('t-schermo').hidden; }
function tempoNellaMossa(P, r) {
  if (!S.uovo) return;
  // sigillo rosa: per ogni fusione che lo porta, i raddoppi della tessera ottenuta
  if (P.boss !== 'stasi') {
    for (const d of r.dett) {
      const t = P.celle[d.pos];
      if (t && t.k === 'n' && (t.s || '').includes('k')) aggiungiTempo(Math.log2(t.v) * (ha('eco') ? 2 : 1));
    }
  }
  if (P.boss === 'ladro' && P.mosse % BOSS.ladro.ogni === 0 && S.tempo > 0) {
    S.tempo = Math.max(0, S.tempo - 3);
    perdita($('ris-tempo'));
  }
  if (P.fermo > 0) P.fermo -= 1;
}
function tempoFinePiano(P) {
  if (!S.uovo) return '';
  let extra = 0, testo = '';
  if (ha('meridiana')) { const m = Math.floor((P.limite - P.mosse) / 5); extra += m; if (m) testo += ` Meridiana: ${m} secondi.`; }
  if (ha('rintocco') && P.boss) { extra += 10; testo += ' Rintocco: 10 secondi.'; }
  aggiungiTempo(extra);
  if (extra) setTimeout(scaricaTempo, 700);
  return testo;
}
function forseClessidra(P) {
  if (!S.uovo || P.boss === 'stasi') return;
  const R = CONFIG.raccolte;
  if (P.raccolte.length >= R.max + 1 || P.raccolte.some(o => o.tipo === 'tempo')) return;
  if (Math.random() >= RACCOLTA_T.prob * (ha('sabbia') ? 1.6 : 1)) return;
  const libere = caselleLibere();
  if (!libere.length) return;
  const valore = valoreClessidra() + (ha('sabbia') ? 1 : 0);
  P.raccolte.push({ id: S.prossimoId++, tipo: 'tempo', i: aCaso(libere), valore, vita: vitaRaccolte() });
}

// ---- la gif: una mai vista, per tutti i secondi accumulati
function scaricaTempo() {
  if (!tempoNuovo) return;
  tempoNuovo = 0;
  salva();
  if (S.fase === 'gioco') aggiornaHud();
  lampo($('ris-tempo'));
  if (!mazzo.length) return;
  if (!nonViste.length) nonViste = mazzo.map((_, i) => i);
  const idx = nonViste.splice(Math.floor(Math.random() * nonViste.length), 1)[0];
  $('t-img').src = mazzo[idx];
  $('t-schermo').hidden = false;
  clearTimeout(gifTimer);
  gifTimer = setTimeout(() => {
    $('t-schermo').hidden = true; $('t-img').src = '';
    lancettaDa = Date.now();
  }, Math.max(1, S.tempo) * 1000);
}

// ---- boss Lancetta: il tempo vero scorre anche se non muovi
let lancettaDa = Date.now(), mosseViste = -1;
setInterval(() => {
  if (!S || S.fase !== 'gioco' || !S.piano || S.piano.boss !== 'lancetta') return;
  const P = S.piano, ora = Date.now();
  if (P.mosse !== mosseViste || tempoInScena() || document.hidden || mira) { mosseViste = P.mosse; lancettaDa = ora; }
  const resto = Math.max(0, 4 - Math.floor((ora - lancettaDa) / 1000));
  const hb = $('hud-boss');
  let c = hb.querySelector('.conto');
  if (!c) { c = document.createElement('span'); c.className = 'conto'; hb.appendChild(c); }
  c.textContent = resto;
  c.classList.toggle('ora', resto <= 1);
  if (ora - lancettaDa >= 4000) {
    P.mosse += 1; mosseViste = P.mosse; lancettaDa = ora;
    perdita($('hud-mosse'));
    salva(); aggiornaHud(); controllaFine();
  }
}, 250);
/*[fine]*/
avvia();
