// Manchetes reais de 21 e 22/12/2026
const test = require('node:test');
const assert = require('node:assert');
const { assunto, temporada, bilhoes, criarBusca, agrupar } = require('./regras');
const { confirmar } = require('./confirmar');
const { lerCategorias, naBase } = require('./premios');

const obra = (chave, nomes, extra) => ({ chave, nomes, pop: 100, daBase: false, ...extra });
const buscar = criarBusca([
  obra('movie/1', ['The Legend of Zelda', 'A Lenda de Zelda']), obra('tv/2', ['The Pitt'], { daBase: true }),
  obra('movie/3', ['Dune']), obra('movie/4', ['Dune: Part Three', 'Duna: Parte Três']), obra('tv/5', ['Lost']),
  obra('movie/6', ['Avengers: Doomsday']), obra('movie/7', ['Spider-Man: Brand New Day']), obra('tv/8', ['One Piece']),
  obra('movie/9', ['The Exorcist', 'O Exorcista']), obra('tv/10', ['The Rookie']),
]);
const chave = t => buscar(t)?.chave;

test('assunto: reconhece o fato e descarta ruído', () => {
  assert.strictEqual(assunto("'The Pitt' season 3 trailer: Noah Wyle's Dr. Robby returns"), 'trailer');
  assert.strictEqual(assunto('Netflix renova ‘RAULS’ para 2ª temporada após Top 1 global'), 'renovada');
  assert.strictEqual(assunto('Avengers: Doomsday Hits $1 Billion, Trails Endgame'), 'bilheteria');
  assert.strictEqual(assunto("Peter Gallagher joins ‘The Gilded Age’ Season 5 in major cast addition"), 'elenco');
  for (const t of ['Tractor-Trailer Crash Injures Driver, Closes Lane In Glover', 'China cancels ‘Dune: Part Three’ screenings after comments by costume designer',
    'Shetland season 12 release date speculation: When could it return?', 'Kill Bill Summary, Trailer, Cast, Where to Watch and More']) assert.strictEqual(assunto(t), null, t);
});

test('temporada e bilhões saem da manchete', () => {
  assert.strictEqual(temporada("'The Pitt' season 3 trailer"), 3);
  assert.strictEqual(temporada('renovada para a 2ª temporada'), 2);
  assert.strictEqual(temporada('Terceira temporada ganha data'), 3);
  assert.strictEqual(temporada('Detective Hole for season two'), 2);
  assert.strictEqual(temporada('ganha trailer'), null);
  assert.strictEqual(bilhoes('Surpasses $1.02 Billion at the Global Box Office'), 1);
  assert.strictEqual(bilhoes('bate US$ 1 bilhão'), 1);
  assert.strictEqual(bilhoes('Record-Breaking $365 Million Debut'), null);
});

test('obra: nome mais longo, primeira citada e sem confundir homônimos', () => {
  assert.strictEqual(chave('Live-action de ‘A Lenda de Zelda’ ganha trailer'), 'movie/1');
  assert.strictEqual(chave('First ‘Dune: Part Three’ trailer'), 'movie/4');
  assert.strictEqual(chave('‘Avengers: Doomsday’ Ties ‘Spider-Man: Brand New Day’ as 2nd-Fastest Film to Hit $1 Billion'), 'movie/6');
  assert.strictEqual(chave("One Piece's Next Movie Gets An Official Japanese Release Date"), undefined); // é o filme, não a série
  assert.strictEqual(chave('The Exorcist: Martyrs - Trailer Oficial #2'), undefined); // outro filme
  assert.strictEqual(chave('Lost dog found after trailer crash'), undefined);
  assert.strictEqual(chave("'Lost' gets new trailer"), 'tv/5');
});

test('agrupar: matéria repetida vale uma fonte e editora vetada não conta', () => {
  const a = (titulo, site) => ({ titulo, site, url: site, data: '' });
  const [g] = agrupar([
    a("'The Pitt' season 3 trailer | 101 FM", 'a.com'), a("'The Pitt' season 3 trailer | 102 FM", 'b.com'),
    a("Noah Wyle returns in 'The Pitt' season 3 trailer", 'c.com'), a("'The Pitt' trailer is here", 'variety.com'),
  ], buscar);
  assert.strictEqual(g.fontes, 2);
  assert.strictEqual(g.temporada, 3);
  assert.strictEqual(g.artigos.length, 3);
});

const falso = respostas => async caminho => {
  if (!(caminho in respostas)) throw new Error(`pedido inesperado: ${caminho}`);
  return respostas[caminho];
};
const PITT = { name: 'The Pitt', status: 'Returning Series', genres: [], last_episode_to_air: { season_number: 2 }, next_episode_to_air: { season_number: 3, episode_number: 1, air_date: '2027-01-07' }, networks: [{ name: 'HBO Max' }] };
const fato = (tipo, extra) => ({ id: `${tipo}|x`, tipo, fontes: 5, temporada: 3, bilhoes: null, artigos: [], obra: obra('tv/2', [], { daBase: true }), ...extra });
const hoje = '2026-12-22';

test('trailer só com vídeo oficial recente no TMDB', async () => {
  const video = published_at => falso({ '/tv/2': PITT, '/tv/2/season/3/videos': { results: [{ official: true, type: 'Trailer', site: 'YouTube', key: 'uGHNo4WRhe8', name: 'Trailer', iso_639_1: 'en', published_at }] } });
  const n = await confirmar(fato('trailer'), { tmdb: video('2026-12-21T15:00:00Z'), hoje });
  assert.strictEqual(n.titulo, 'Saiu o trailer da 3ª temporada de “The Pitt”');
  assert.strictEqual(n.detalhe, 'Estreia em 07/01');
  assert.ok((await confirmar(fato('trailer'), { tmdb: video('2026-11-01T15:00:00Z'), hoje })).motivo);
  assert.ok((await confirmar(fato('trailer', { temporada: 2 }), { tmdb: video('2026-12-21T15:00:00Z'), hoje })).motivo); // já lançada
  // Temporada que o TMDB ainda não cadastrou dá 404: cai só essa notícia. Outro erro continua parando a rodada
  const erro = codigo => async c => { if (c.endsWith('/videos')) throw new Error(`TMDB ${c}: HTTP ${codigo}`); return PITT; };
  assert.ok((await confirmar(fato('trailer'), { tmdb: erro(404), hoje })).motivo);
  await assert.rejects(confirmar(fato('trailer'), { tmdb: erro(500), hoje }));
});

test('sem fontes, sem confirmação ou temporada errada: não vira card', async () => {
  const tmdb = falso({ '/tv/2': PITT });
  assert.ok((await confirmar(fato('trailer', { fontes: 1 }), { tmdb, hoje })).motivo);
  assert.ok((await confirmar(fato('trailer', { fontes: 2, obra: obra('tv/2', []) }), { tmdb, hoje })).motivo);
  assert.ok((await confirmar(fato('cancelada'), { tmdb, hoje })).motivo);
  assert.ok((await confirmar(fato('renovada', { temporada: 5 }), { tmdb, hoje })).motivo);
  assert.strictEqual((await confirmar(fato('renovada'), { tmdb, hoje })).detalhe, 'Renovada: HBO Max');
  assert.strictEqual((await confirmar(fato('cancelada'), { tmdb: falso({ '/tv/2': { ...PITT, status: 'Canceled' } }), hoje })).detalhe, 'Fim depois de 2 temporadas');
});

test('elenco: a pessoa precisa existir no TMDB', async () => {
  const f = fato('elenco', { artigos: [{ titulo: 'Stanley Tucci Joins ‘The Pitt’ Season 3' }] });
  const com = results => falso({ '/tv/2': PITT, '/search/person': { results } });
  assert.strictEqual((await confirmar(f, { tmdb: com([{ name: 'Stanley Tucci' }]), hoje })).titulo, 'Stanley Tucci entra no elenco de “The Pitt”');
  assert.ok((await confirmar(f, { tmdb: com([{ name: 'Outra Pessoa' }]), hoje })).motivo);
});

test('bilheteria: a marca só vale se o TMDB já mostra o valor', async () => {
  const com = revenue => confirmar(fato('bilheteria', { bilhoes: 2, obra: obra('movie/6', []) }), { hoje, tmdb: falso({ '/movie/6': { title: 'Vingadores', release_date: '2026-12-16', genres: [], revenue } }) });
  assert.ok((await com(1171440792)).motivo); // "Need To Make $2.5 Billion Just To Break Even" virou "passa de US$ 2 bilhões" em 24/12/2026
  assert.ok((await com(0)).motivo);
  assert.strictEqual((await com(2000000001)).titulo, '“Vingadores” passa de US$ 2 bilhões');
});

test('premiação: lê indicados, vencedores e cruza com a base', () => {
  const w = `===Film===
| valign="top" | {{Award category|#F9EFAA|[[Golden Globe Award for Best Motion Picture – Drama|Best Motion Picture – Drama]]}}
* '''''[[Hamnet (film)|Hamnet]]'''''
** ''[[Frankenstein (2025 film)|Frankenstein]]''{{efn|''[[Outro]]''}}
| valign="top" | {{Award category|#F9EFAA|[[X|Best Director]]}}
* '''[[Paul Thomas Anderson]] – ''[[One Battle After Another]]'' ‡'''
** [[Chloé Zhao]] – ''[[Hamnet (film)|Hamnet]]''<ref>''[[Nada]]''</ref>
|}
''[[Fora da tabela]]''`;
  const c = lerCategorias(w);
  assert.deepStrictEqual(c.map(x => x.categoria), ['Best Motion Picture – Drama', 'Best Director']);
  assert.deepStrictEqual(c[1].indicados, [{ pagina: 'One Battle After Another', venceu: true }, { pagina: 'Hamnet (film)', venceu: false }]);
  const [h] = naBase(c, new Map([['Hamnet (film)', 'tt1']]), [{ chave: 'movie/1', obra: { imdb_id: 'tt1', rating: 8 } }]);
  assert.strictEqual(h.indicacoes, 2);
  assert.strictEqual(h.vitorias, 1);
});
