const test = require('node:test');
const assert = require('node:assert/strict');
const { incluir } = require('./incluir');

const cat = (key, label) => ({ key, label, accent: '#fff', count: 1, avg: 8 });
const dados = () => ({
  filmes: [{ title: 'Duna', rating: 8, cat: 'ficção', tmdb_id: 1 }], series: [{ title: 'S', rating: 8, cat: 'comedia', tmdb_id: 9 }],
  categorias: { filmes: [cat('ficção', 'Ficção')], series: [cat('comedia', 'Comédia')] },
});
const filme = extra => ({ title: 'Duna', release_date: '1984-12-14', runtime: 137, external_ids: { imdb_id: 'tt0087182' }, 'watch/providers': { results: { BR: { flatrate: [{ provider_name: 'Netflix', display_priority: 1 }] } } }, ...extra });
const serie = extra => ({ name: 'Nova', first_air_date: '2025-01-01', status: 'Ended', seasons: [{ season_number: 1, episode_count: 8 }], last_episode_to_air: { season_number: 1, episode_number: 8 }, next_episode_to_air: null, external_ids: {}, 'watch/providers': { results: {} }, ...extra });
const fontes = (info, votos = 5000) => ({ tmdb: async () => info, notasImdb: async ids => new Map([...ids].map(i => [i, { nota: 6.3, votos }])), baixarLista: async () => [{ artigo: 'dune1984film', titulo: 'duna', ano: 1984, premios: 2 }, { artigo: 'x', titulo: 'x', ano: 2025, premios: 1 }], naWikidata: async () => new Map() });
const pedido = extra => ({ tipo: 'movie', tmdb_id: 841, categoria: 'ficção', sinopse: ' Um  duque\nassume Arrakis. ', ...extra });

test('inclui filme com nota do IMDb, streaming e médias refeitas', async () => {
  const d = dados(), o = await incluir(pedido(), d, fontes(filme()));
  assert.deepEqual(o, { title: 'Duna (1984)', rating: 6.3, cat: 'ficção', catLabel: 'Ficção', accent: '#fff', synopsis: 'Um duque assume Arrakis.', streaming: 'Netflix', year: 1984, duration: 137, oscars: 2, tmdb_id: 841, imdb_id: 'tt0087182' });
  assert.deepEqual([d.filmes.length, d.categorias.filmes[0].count, d.categorias.filmes[0].avg], [2, 2, 7.15]);
});
test('inclui série, sem nota e sem streaming quando a fonte não sabe', async () => {
  const o = await incluir(pedido({ tipo: 'tv', categoria: 'comedia' }), dados(), fontes(serie()));
  assert.deepEqual([o.rating, o.streaming, o.seasons, o.episodes, o.situacao, o.imdb_id, 'oscars' in o], [null, null, 1, 8, 'Finalizada', null, false]);
});
test('sinopse em branco usa a do TMDB', async () => {
  assert.equal((await incluir(pedido({ sinopse: '' }), dados(), fontes(filme({ overview: 'Do TMDB.' })))).synopsis, 'Do TMDB.');
});
test('sem resposta sobre Oscars, o filme entra como não confirmado', async () => {
  const f = fontes(filme()); f.baixarLista = async () => { throw new Error('fora'); };
  assert.equal((await incluir(pedido(), dados(), f)).oscars, null);
});
test('poucos votos no IMDb não viram nota', async () => {
  assert.equal((await incluir(pedido(), dados(), fontes(filme(), 12))).rating, null);
});
for (const [nome, p, info, erro] of [
  ['repetido', { tmdb_id: 1 }, filme(), /já está no site/], ['categoria de outro tipo', { categoria: 'comedia' }, filme(), /categoria/],
  ['sem sinopse em lugar nenhum', { sinopse: ' ' }, filme(), /sinopse/], ['HTML na sinopse', { sinopse: '<b>x' }, filme(), /sinopse/],
  ['código em texto', { tmdb_id: '../1' }, filme(), /TMDB/], ['tipo estranho', { tipo: 'x' }, filme(), /tipo/],
  ['filme sem duração', {}, filme({ runtime: 0 }), /duração/], ['série que não estreou', { tipo: 'tv', categoria: 'comedia' }, serie({ last_episode_to_air: null }), /não estreou/],
]) test(`recusa ${nome} sem mexer no catálogo`, async () => {
  const d = dados();
  await assert.rejects(incluir(pedido(p), d, fontes(info)), erro);
  assert.deepEqual(d, dados());
});
test('fonte fora do ar não inclui', async () => {
  const d = dados(), f = fontes(filme()); f.notasImdb = async () => { throw new Error('fora'); };
  await assert.rejects(incluir(pedido(), d, f), /fora/);
  assert.deepEqual(d, dados());
});
