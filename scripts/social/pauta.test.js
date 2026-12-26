// Testes da pauta diária dos cards. Uso: node --test scripts/social/
const test = require('node:test');
const assert = require('node:assert');
const { pautaDoDia } = require('./pauta');
const { SAIU } = require('../regras');

// 2026-12-21 = segunda, 24 = quinta, 25 = sexta
const SEG = '2026-12-21', QUI = '2026-12-24', SEX = '2026-12-25';
let n = 0;
const f = extra => ({ title: `F${++n}`, rating: 8, cat: 'guerra', catLabel: 'Guerra', streaming: 'Prime Video', synopsis: 's', year: 2000, duration: 100, oscars: 0, tmdb_id: n, ...extra });
const s = extra => ({ title: `S${++n}`, rating: 8.5, cat: 'crimes', catLabel: 'Crimes', streaming: 'Netflix', synopsis: 's', seasons: 2, episodes: 10, tmdb_id: n, ...extra });
function base({ filmes, series, estreias = null, trocas = [], semCena = [] } = {}) {
  filmes ??= Array.from({ length: 6 }, () => f());
  series ??= Array.from({ length: 6 }, () => s());
  const midia = {};
  for (const o of filmes) if (!semCena.includes(o.title)) midia['movie/' + o.tmdb_id] = { b: `/b${o.tmdb_id}.jpg` };
  for (const o of series) if (!semCena.includes(o.title)) midia['tv/' + o.tmdb_id] = { b: `/b${o.tmdb_id}.jpg` };
  return { filmes, series, midia, vitrine: { logos: { 'Prime Video': '/p.png' }, estreias }, robo: { trocas } };
}
const vazio = { obras: {}, listas: {} };
const feed = p => p.find(x => x.lugar === 'feed');
const obrasDe = p => p.flatMap(x => x.obras);
const estreia = (i, extra) => ({ id: 900 + i, t: `E${i}`, b: `/e${i}.jpg`, sin: 's', data: '2026-12-23', onde: 'Cinema', dur: 100, ...extra });

test('quinta com estreias gera feed de estreias e story de estreias', () => {
  const p = pautaDoDia(base({ estreias: { de: '2026-12-21', ate: '2026-12-27', movie: [estreia(1), estreia(2)], tv: [estreia(3)] } }), QUI, vazio);
  assert.strictEqual(feed(p).formato, 'estreias');
  assert.ok(p.some(x => x.lugar === 'story' && x.formato === 'estreias'));
});
test('quinta sem estreias gera lista, sem erro', () => {
  const p = pautaDoDia(base(), QUI, vazio);
  assert.strictEqual(feed(p).formato, 'lista');
  assert.ok(!p.some(x => x.formato === 'estreias'));
});
test('sexta gera fim de semana com 4 obras', () => {
  const p = pautaDoDia(base(), SEX, vazio);
  assert.strictEqual(feed(p).formato, 'fimdesemana');
  assert.strictEqual(feed(p).obras.length, 4);
});
test('segunda gera lista com capa, 5 itens e fechamento', () => {
  const d = base({ series: [] });
  const p = pautaDoDia(d, SEG, vazio);
  const l = feed(p);
  assert.strictEqual(l.formato, 'lista');
  assert.strictEqual(l.slides.length, 7);
  assert.strictEqual(l.slides[0].args.titulo, 'Guerra: 5 filmes nota 7,5+ no Prime Video');
  assert.deepStrictEqual(l.slides.map(x => x.modelo), ['capaLista', 'itemObra', 'itemObra', 'itemObra', 'itemObra', 'itemObra', 'fechamento']);
  assert.ok(l.legenda.includes('Fontes: TMDB, IMDb e JustWatch.'));
  // Ano e nota de cada obra já estão no card
  assert.ok(l.legenda.includes('\n1. ') && !/\(\d{4}\)|, IMDb \d/.test(l.legenda));
});
test('obra sem cena nunca entra', () => {
  const filmes = Array.from({ length: 6 }, () => f());
  const p = pautaDoDia(base({ filmes, semCena: [filmes[0].title] }), SEG, vazio);
  assert.ok(!obrasDe(p).includes('movie/' + filmes[0].tmdb_id));
});
test('nota vazia, streaming vazio e fora do catálogo nunca entram', () => {
  const ruins = [f({ rating: null }), f({ streaming: null }), f({ streaming: SAIU }), f({ rating: 7.4 })];
  const p = pautaDoDia(base({ filmes: [...Array.from({ length: 5 }, () => f()), ...ruins] }), SEG, vazio);
  for (const r of ruins) assert.ok(!obrasDe(p).includes('movie/' + r.tmdb_id));
});
test('obra no feed há 29 dias fica de fora; há 30 dias volta', () => {
  const filmes = Array.from({ length: 6 }, () => f());
  const x = 'movie/' + filmes[0].tmdb_id;
  const p30 = pautaDoDia(base({ filmes, series: [] }), SEG, { obras: { [x]: '2026-11-22' }, listas: {} });
  assert.ok(!obrasDe(p30).includes(x));
  const p61 = pautaDoDia(base({ filmes, series: [] }), SEG, { obras: { [x]: '2026-11-21' }, listas: {} });
  assert.ok(feed(p61).obras.includes(x));
});
test('nenhuma obra aparece em duas peças do mesmo dia', () => {
  for (const dia of [SEG, QUI, SEX]) {
    const o = obrasDe(pautaDoDia(base(), dia, vazio));
    assert.strictEqual(new Set(o).size, o.length, dia);
  }
});
test('troca de ontem gera story; troca de 5 dias atrás não', () => {
  const filmes = Array.from({ length: 8 }, () => f());
  const t = (o, dia) => ({ chave: 'movie/' + o.tmdb_id, title: o.title, de: 'Netflix', para: 'Prime Video', dia });
  const p = pautaDoDia(base({ filmes, trocas: [t(filmes[6], '2026-12-20'), t(filmes[7], '2026-12-16')] }), SEG, vazio);
  const trocas = p.filter(x => x.formato === 'troca');
  assert.deepStrictEqual(trocas.map(x => x.obras[0]), ['movie/' + filmes[6].tmdb_id]);
});
test('dias diferentes escolhem listas diferentes quando há mais de um combo', () => {
  const filmes = [...Array.from({ length: 5 }, () => f()), ...Array.from({ length: 5 }, () => f({ cat: 'drama', catLabel: 'Drama' }))];
  const titulos = new Set(['2026-12-21', '2026-12-22'].map(d => feed(pautaDoDia(base({ filmes, series: [] }), d, vazio)).slides[0].args.titulo));
  assert.strictEqual(titulos.size, 2);
});
test('lista usada nos últimos 30 dias não se repete', () => {
  const filmes = [...Array.from({ length: 5 }, () => f()), ...Array.from({ length: 5 }, () => f({ cat: 'drama', catLabel: 'Drama' }))];
  const p = pautaDoDia(base({ filmes, series: [] }), SEG, { obras: {}, listas: { 'movie|guerra|Prime Video': '2026-12-01' } });
  assert.ok(feed(p).slides[0].args.titulo.startsWith('Drama'));
});
test('stories do dia: dica de filme e de série', () => {
  const p = pautaDoDia(base({ filmes: Array.from({ length: 12 }, () => f()) }), SEG, vazio);
  assert.deepStrictEqual(p.filter(x => x.formato === 'dica').map(x => x.slides[0].args.tipo), ['movie', 'tv']);
});
test('reserva: com feed forçado em lista, sexta também gera lista', () => {
  const p = pautaDoDia(base(), SEX, vazio, { feed: 'lista' });
  assert.strictEqual(feed(p).formato, 'lista');
});
test('sinopse longa demais para o card (mais de 200 caracteres) não entra', () => {
  const longa = f({ synopsis: 'x'.repeat(201) });
  const p = pautaDoDia(base({ filmes: [...Array.from({ length: 5 }, () => f()), longa] }), SEG, vazio);
  assert.ok(!obrasDe(p).includes('movie/' + longa.tmdb_id));
});
test('estreia com sinopse longa demais fica fora do carrossel', () => {
  const p = pautaDoDia(base({ estreias: { de: '2026-12-21', ate: '2026-12-27', movie: [estreia(1), estreia(2), estreia(4, { sin: 'x'.repeat(201) })], tv: [estreia(3)] } }), QUI, vazio);
  assert.ok(!feed(p).obras.includes('movie/904'));
});
test('todas as estreias entram: 8 com slide e o resto no último slide e na legenda', () => {
  const movie = Array.from({ length: 8 }, (_, i) => estreia(i + 1)), tv = Array.from({ length: 8 }, (_, i) => estreia(i + 11, { onde: 'Netflix' }));
  const p = feed(pautaDoDia(base({ estreias: { de: '2026-12-21', ate: '2026-12-27', movie, tv } }), QUI, vazio));
  assert.strictEqual(p.slides.length, 10); // limite do Instagram pelo Buffer
  assert.strictEqual(p.obras.length, 8);
  assert.strictEqual(p.slides.at(-1).modelo, 'restoEstreias');
  assert.strictEqual(p.slides.at(-1).args.itens.length, 8);
  for (const e of [...movie, ...tv]) assert.ok(p.legenda.includes(`. ${e.t}, `), e.t);
});
test('sinopse comprida de estreia fica só com as primeiras frases inteiras', () => {
  const sin = 'O Dr. Silva some. ' + 'x'.repeat(100) + '. Y' + 'y'.repeat(120) + '.';
  const p = feed(pautaDoDia(base({ estreias: { de: '2026-12-21', ate: '2026-12-27', movie: [estreia(1, { sin }), estreia(2), estreia(3)], tv: [] } }), QUI, vazio));
  assert.strictEqual(p.slides[1].args.e.sin, 'O Dr. Silva some. ' + 'x'.repeat(100) + '.');
});
test('estreias de outra semana (dado velho) não saem: quinta cai para lista', () => {
  const p = pautaDoDia(base({ estreias: { de: '2026-12-14', ate: '2026-12-20', movie: [estreia(1), estreia(2)], tv: [estreia(3)] } }), QUI, vazio);
  assert.strictEqual(feed(p).formato, 'lista');
  assert.ok(!p.some(x => x.formato === 'estreias'));
});
test('crédito da legenda diz de onde vem cada coisa', () => {
  assert.ok(feed(pautaDoDia(base(), SEG, vazio)).legenda.includes('Fontes: TMDB, IMDb e JustWatch.'));
});
test('dia inválido é recusado', () => {
  assert.throws(() => pautaDoDia(base(), '../x', vazio), /dia inválido/);
});
test('dias seguidos nunca repetem a categoria da lista, mesmo com vários streamings', () => {
  const series = ['crimes', 'drama', 'ficção'].flatMap(cat => ['Netflix', 'HBO Max', 'Prime Video'].flatMap(streaming => Array.from({ length: 5 }, () => s({ cat, catLabel: cat, streaming }))));
  const d = base({ filmes: [], series });
  const cats = Array.from({ length: 14 }, (_, i) => feed(pautaDoDia(d, `2026-12-${10 + i}`, vazio, { feed: 'lista' })).combo.split('|')[1]);
  cats.slice(1).forEach((c, i) => assert.notStrictEqual(c, cats[i]));
});
test('categoria postada há menos de 5 dias espera, mesmo em outro streaming e em filmes', () => {
  const filmes = [...Array.from({ length: 5 }, () => f({ cat: 'ficção' })), ...Array.from({ length: 5 }, () => f())];
  for (const dia of ['2026-12-21', '2026-12-22']) {
    const p = pautaDoDia(base({ filmes, series: [] }), dia, { obras: {}, listas: { 'tv|ficcao|Netflix': '2026-12-19' } });
    assert.ok(feed(p).combo.startsWith('movie|guerra'));
  }
});
test('embate: um dia da mesma categoria, no outro de categorias diferentes', () => {
  const d = base({ filmes: [...Array.from({ length: 12 }, () => f()), ...Array.from({ length: 12 }, () => f({ cat: 'drama', catLabel: 'Drama' }))] });
  const iguais = ['2026-12-21', '2026-12-22'].map(dia => {
    const [a, b] = pautaDoDia(d, dia, vazio).find(x => x.formato === 'embate').slides[0].args.lados;
    return a.obra.cat === b.obra.cat;
  });
  assert.deepStrictEqual(iguais.sort(), [false, true]);
});
test('embate só cruza filme com filme e série com série', () => {
  const cats = [{ cat: 'guerra', catLabel: 'Guerra' }, { cat: 'drama', catLabel: 'Drama' }];
  const d = base({ filmes: Array.from({ length: 16 }, (_, i) => f(cats[i % 2])), series: Array.from({ length: 16 }, (_, i) => s(cats[i % 2])) });
  for (let i = 0; i < 28; i++) {
    const dia = new Date(Date.parse('2026-12-21') + i * 864e5).toISOString().slice(0, 10);
    const [a, b] = pautaDoDia(d, dia, vazio).find(x => x.formato === 'embate').slides[0].args.lados;
    assert.strictEqual(a.tipo, b.tipo, dia);
  }
});
test('documentário não entra em embate', () => {
  const d = base({ filmes: [f(), ...Array.from({ length: 12 }, () => f({ cat: 'documentarios', catLabel: 'Documentários' }))], series: [] });
  for (const dia of ['2026-12-21', '2026-12-22']) assert.ok(!pautaDoDia(d, dia, vazio).some(x => x.formato === 'embate'));
});
test('o dia tem no máximo 5 peças, e troca e estreia têm prioridade', () => {
  const filmes = Array.from({ length: 20 }, () => f());
  const trocas = filmes.slice(0, 2).map(o => ({ chave: 'movie/' + o.tmdb_id, title: o.title, de: 'Netflix', para: 'Prime Video', dia: QUI }));
  const p = pautaDoDia(base({ filmes, trocas, estreias: { de: '2026-12-21', ate: '2026-12-27', movie: [estreia(1), estreia(2)], tv: [estreia(3)] } }), QUI, vazio);
  assert.strictEqual(p.length, 5);
  assert.strictEqual(p.filter(x => x.formato === 'troca').length, 2);
  assert.ok(p.some(x => x.lugar === 'story' && x.formato === 'estreias'));
});
const SAB = '2026-12-26';
test('sábado sai coleção: 4 obras da pessoa, a que nunca saiu primeiro; sem 4 livres, sai lista', () => {
  const filmes = Array.from({ length: 10 }, (_, i) => f({ rating: 7 + i / 10 }));
  const obras = filmes.map(o => 'movie/' + o.tmdb_id);
  const d = { ...base({ filmes }), colecoes: [{ id: 'a', titulo: 'A', foto: 'x', obras }, { id: 'b', titulo: 'B', foto: 'x', obras }] };
  const sai = (dados, listas = {}, h = {}) => feed(pautaDoDia(dados, SAB, { obras: h, listas }));
  assert.strictEqual(sai(d).combo, 'colecao|a');
  assert.deepStrictEqual(sai(d).obras, obras.slice(-8).reverse()); // até 8, da maior nota para a menor
  assert.ok(sai(d).legenda.startsWith('8 A\n') && sai(d).slides.length === 10);
  assert.strictEqual(sai(d, {}, { [obras[9]]: '2026-12-20' }).obras[0], obras[9]); // já saiu em outro formato: entra mesmo assim
  assert.strictEqual(sai(d, { 'colecao|a': '2026-01-03' }).combo, 'colecao|b');
  assert.strictEqual(sai({ ...d, colecoes: [{ id: 'a', titulo: 'A', foto: 'x', obras: obras.slice(0, 3) }] }).formato, 'lista');
  assert.notStrictEqual(feed(pautaDoDia(d, SEG, vazio)).formato, 'colecao');
});
test('sequência não sai: de cada franquia fica o primeiro filme', () => {
  const filmes = Array.from({ length: 6 }, (_, i) => f({ year: 2000 + i, rating: 8 + i / 10 }));
  const d = { ...base({ filmes }), colecoes: [{ id: 'a', titulo: 'A', foto: 'x', obras: filmes.map(o => 'movie/' + o.tmdb_id) }] };
  for (const o of filmes.slice(0, 2)) d.midia['movie/' + o.tmdb_id].col = 77;
  const saiu = obrasDe(pautaDoDia(d, SAB, vazio));
  assert.ok(saiu.includes('movie/' + filmes[0].tmdb_id) && !saiu.includes('movie/' + filmes[1].tmdb_id));
});
test('quarta sai "Gostou de X?" na ordem escolhida; com menos de 5 parecidas, sai lista', () => {
  const series = Array.from({ length: 8 }, () => s());
  const [ref, ...obras] = series.map(o => 'tv/' + o.tmdb_id);
  const sai = o => feed(pautaDoDia({ ...base({ series }), gostou: [{ ref, titulo: 'séries boas', obras: o }] }, '2026-12-23', vazio));
  assert.deepStrictEqual([sai(obras).combo, sai(obras).obras], ['gostou|' + ref, obras]);
  assert.ok(sai(obras).legenda.startsWith(`Gostou de “${series[0].title}”? 7 séries boas`));
  assert.strictEqual(sai(obras.slice(0, 4)).formato, 'lista');
});
test('domingo saem os mais vistos, uma vez cada e só dentro da validade', () => {
  const item = i => ({ chave: 'movie/' + (800 + i), t: 'V' + i, ano: 2020, temp: null, v: 1e8, b: '/v.jpg', sin: 's' });
  const d = ate => ({ ...base(), vistos: [{ id: 'x', titulo: 'T', ate, itens: [1, 2, 3].map(item) }] });
  const DOM = '2026-12-27';
  assert.strictEqual(feed(pautaDoDia(d('2026-12-27'), DOM, vazio)).combo, 'vistos|x');
  assert.strictEqual(feed(pautaDoDia(d('2026-12-26'), DOM, vazio)).formato, 'lista');
  assert.strictEqual(feed(pautaDoDia(d('2027-12-27'), DOM, { obras: {}, listas: { 'vistos|x': '2026-12-20' } })).formato, 'lista');
});
test('gostou.json, vistos.json e titulos.json batem com a base e cabem no carrossel', () => {
  const { ler } = require('../dados');
  const existe = new Set([...ler('series').map(o => 'tv/' + o.tmdb_id), ...ler('filmes').map(o => 'movie/' + o.tmdb_id)]);
  for (const t of require('../../social/gostou.json')) {
    assert.ok([t.ref, ...t.obras].every(k => existe.has(k)), t.ref);
    assert.ok(t.obras.length >= 5 && t.obras.length <= 8 && !t.obras.includes(t.ref) && new Set(t.obras).size === t.obras.length, t.ref);
  }
  for (const l of require('../../social/vistos.json')) {
    assert.strictEqual(l.itens.length, 8);
    l.itens.forEach((x, i) => assert.ok(x.b && x.t && x.sin.length <= 200 && (!i || x.v <= l.itens[i - 1].v), x.t));
  }
  assert.ok(Object.keys(require('../../social/titulos.json')).every(k => existe.has(k)));
});
test('colecoes.json: ids únicos, foto do TMDB e pelo menos 4 obras que existem na base', () => {
  const { ler } = require('../dados');
  const existe = new Set([...ler('series').map(o => 'tv/' + o.tmdb_id), ...ler('filmes').map(o => 'movie/' + o.tmdb_id)]);
  const cs = require('../../social/colecoes.json');
  assert.strictEqual(new Set(cs.map(c => c.id)).size, cs.length);
  for (const c of cs) assert.ok(c.obras.length >= 4 && c.obras.every(o => existe.has(o)) && /^https:\/\/image\.tmdb\.org\/t\/p\/h632\/.+/.test(c.foto), c.id);
});

const TER = '2026-12-22';
function comTema(extra = {}, obra = {}) {
  const series = [s(obra), s(), s(), s()];
  const foto = { src: 'x', pos: '50% 50%', zoom: 1 };
  const personagens = series.map((o, i) => ({ chave: 'tv/' + o.tmdb_id, nome: 'P' + i, textos: ['a', 'b', 'c'], capa: foto, foto }));
  return { ...base({ series }), temas: [{ id: 'x', aprovado: true, pergunta: 'Quem?', final: 'E aí?', rotulos: ['Q', 'C', 'S'], personagens, ...extra }] };
}
test('terça sai o embate de personagens aprovado', () => {
  const p = feed(pautaDoDia(comTema(), TER, vazio));
  assert.strictEqual(p.formato, 'personagens');
  assert.strictEqual(p.combo, 'tema|x');
  assert.deepStrictEqual(p.slides.map(x => x.modelo), ['capaPersonagens', ...Array(4).fill('itemPersonagem'), 'fechoPersonagens']);
  assert.ok(p.legenda.startsWith('Quem?\n\n1. P0 (S'));
});
test('tema não aprovado, já usado, sem streaming ou fora da terça não sai', () => {
  const formato = (d, dia = TER, h = vazio) => feed(pautaDoDia(d, dia, h))?.formato;
  assert.strictEqual(formato(comTema({ aprovado: false })), 'lista');
  assert.strictEqual(formato(comTema(), TER, { obras: {}, listas: { 'tema|x': '2026-01-06' } }), 'lista');
  for (const streaming of [null, SAIU]) assert.strictEqual(formato(comTema({}, { streaming })), 'lista');
  assert.strictEqual(formato(comTema(), SEG), 'lista');
});
test('temas.json: todo personagem tem obra na base, um texto por rótulo e foto do TMDB', () => {
  const { ler } = require('../dados');
  const base = { tv: ler('series'), movie: ler('filmes') };
  for (const t of require('../../social/temas.json')) {
    assert.strictEqual(t.personagens.length, 6, t.id); // a capa é uma grade de 3 x 2
    for (const p of t.personagens) {
      const [tipo, id] = p.chave.split('/');
      assert.ok(base[tipo].some(o => String(o.tmdb_id) === id), p.nome);
      assert.strictEqual(p.textos.length, t.rotulos.length, p.nome);
      for (const f of [p.capa, p.foto]) assert.ok(f.src.startsWith('https://image.tmdb.org/t/p/') && f.pos && f.zoom >= 1, p.nome);
    }
  }
});
test('sem 5 obras num streaming só, a lista sai pela categoria, sem citar streaming na capa', () => {
  const filmes = ['Netflix', 'HBO Max', 'Prime Video', 'Disney+', 'Globoplay'].map(streaming => f({ streaming }));
  const capa = feed(pautaDoDia(base({ filmes, series: [] }), SEG, vazio)).slides[0].args;
  assert.strictEqual(capa.titulo, 'Guerra: 5 filmes nota 7,5+');
  assert.strictEqual(capa.plat, null);
});
test('policial, crimes e máfia contam como o mesmo tema', () => {
  const series = [...Array.from({ length: 5 }, () => s({ cat: 'policial' })), ...Array.from({ length: 5 }, () => s({ cat: 'drama' }))];
  for (const dia of ['2026-12-21', '2026-12-22']) {
    const p = pautaDoDia(base({ filmes: [], series }), dia, { obras: {}, listas: { 'tv|crimes|HBO Max': '2026-12-19' } });
    assert.ok(feed(p).combo.startsWith('tv|drama'));
  }
});

test('troca que já saiu ontem não se repete; obra que saiu antes da troca ainda é notícia', () => {
  const filmes = Array.from({ length: 8 }, () => f());
  const t = o => ({ chave: 'movie/' + o.tmdb_id, title: o.title, de: 'Netflix', para: 'Prime Video', dia: '2026-12-20' });
  const p = pautaDoDia(base({ filmes, trocas: [t(filmes[6]), t(filmes[7])] }), SEG, { obras: { ['movie/' + filmes[6].tmdb_id]: '2026-12-20', ['movie/' + filmes[7].tmdb_id]: '2026-12-10' }, listas: {} });
  assert.deepStrictEqual(p.filter(x => x.formato === 'troca').map(x => x.obras[0]), ['movie/' + filmes[7].tmdb_id]);
});
