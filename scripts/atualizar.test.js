// Testes da rodada diária com fontes simuladas. Uso: node --test scripts/
const test = require('node:test');
const assert = require('node:assert');
const { rodada } = require('./atualizar');
const { tmdb } = require('./fontes');
const { SAIU } = require('./regras');

const HOJE = '2026-12-16';
const netflix = { flatrate: [{ provider_name: 'Netflix', display_priority: 1 }] };
const soAluguel = { rent: [{ provider_name: 'Amazon Video', display_priority: 1 }] };
const filme = (n, extra) => ({ title: `F${n}`, rating: 7, cat: 'x', streaming: 'Netflix', tmdb_id: n, imdb_id: `tt${n}`, ...extra });
const serie = extra => ({ title: 'S1', rating: 8, cat: 'y', streaming: 'Netflix', seasons: 1, episodes: 8, tmdb_id: 1, imdb_id: 'tt900', ...extra });
const tv = extra => ({
  status: 'Ended', seasons: [{ season_number: 1, episode_count: 8 }, { season_number: 2, episode_count: 8 }],
  last_episode_to_air: { season_number: 2, episode_number: 8 }, next_episode_to_air: null, ...extra,
});
const base = (filmes, series = [serie()]) => ({
  filmes, series, robo: { atualizado_em: null, pendentes: {} },
  categorias: { series: [{ key: 'y', count: 0, avg: 0 }], filmes: [{ key: 'x', count: 0, avg: 0 }] },
});
const vinte = () => Array.from({ length: 20 }, (_, i) => filme(i + 1));
// ofertas: { 'movie/3': oferta BR ou Error }
const fontes = (ofertas = {}, extra = {}) => ({
  tmdb: async caminho => {
    const chave = caminho.slice(1);
    const br = chave in ofertas ? ofertas[chave] : netflix;
    if (br instanceof Error) throw br;
    return { ...tv(extra.tv), 'watch/providers': { results: br ? { BR: br } : {} } };
  },
  notasImdb: extra.notasImdb || (async () => new Map()),
});

test('atualiza série: temporadas, episódios, situação e categorias', async () => {
  const d = base(vinte());
  const r = await rodada(d, fontes(), HOJE);
  assert.strictEqual(r.abortou, null);
  assert.deepStrictEqual([d.series[0].seasons, d.series[0].episodes, d.series[0].situacao], [2, 16, 'Finalizada']);
  assert.deepStrictEqual([d.categorias.filmes[0].count, d.categorias.filmes[0].avg], [20, 7]);
  assert.strictEqual(d.robo.atualizado_em, HOJE);
});
test('não reduz temporadas nem episódios: só relata', async () => {
  const d = base(vinte(), [serie({ seasons: 4, episodes: 50 })]);
  const r = await rodada(d, fontes(), HOJE);
  assert.deepStrictEqual([d.series[0].seasons, d.series[0].episodes], [4, 50]);
  assert.match(r.avisos.join('\n'), /S1.*TMDB indica menos/);
});
test('"saiu do catálogo" só após duas rodadas em dias diferentes', async () => {
  const d = base(vinte());
  const f = fontes({ 'movie/3': soAluguel });
  await rodada(d, f, HOJE);
  assert.strictEqual(d.filmes[2].streaming, 'Netflix');
  await rodada(d, f, '2026-12-17');
  assert.strictEqual(d.filmes[2].streaming, SAIU);
});
test('oscilação de um dia não conta como primeira confirmação', async () => {
  const d = base(vinte());
  await rodada(d, fontes({ 'movie/3': soAluguel }), HOJE);
  await rodada(d, fontes(), '2026-12-17');
  await rodada(d, fontes({ 'movie/3': soAluguel }), '2026-12-18');
  assert.strictEqual(d.filmes[2].streaming, 'Netflix');
});
test('plataforma null é preenchida na hora', async () => {
  const d = base([filme(1, { streaming: null }), ...vinte().slice(1)]);
  await rodada(d, fontes(), HOJE);
  assert.strictEqual(d.filmes[0].streaming, 'Netflix');
});
test('título que falha fica intacto; sem tmdb_id é ignorado', async () => {
  const d = base([...vinte(), filme(99, { tmdb_id: null, streaming: 'History' })]);
  const r = await rodada(d, fontes({ 'movie/3': new Error('HTTP 500') }), HOJE);
  assert.strictEqual(r.abortou, null);
  assert.deepStrictEqual(d.filmes[2], filme(3));
  assert.strictEqual(d.filmes[20].streaming, 'History');
});
test('aborta sem alterar nada se a fonte falhar em massa', async () => {
  const d = base(vinte());
  const antes = structuredClone(d);
  const ruins = Object.fromEntries([1, 2, 3, 4].map(n => [`movie/${n}`, new Error('HTTP 500')]));
  const r = await rodada(d, fontes(ruins), HOJE);
  assert.match(r.abortou, /falharam/);
  assert.deepStrictEqual(d, antes);
});
test('aborta se muitos perderiam a plataforma; aceita com liberação explícita', async () => {
  const d = base(vinte());
  const antes = structuredClone(d);
  const vazios = fontes(Object.fromEntries([1, 2, 3, 4].map(n => [`movie/${n}`, soAluguel])));
  assert.match((await rodada(d, vazios, HOJE)).abortou, /perderiam/);
  assert.deepStrictEqual(d, antes);
  assert.strictEqual((await rodada(d, vazios, HOJE, { aceitarPerdas: true })).abortou, null);
});
test('perdas aceitas não abortam a rodada do dia seguinte', async () => {
  const d = base(vinte());
  const vazios = fontes(Object.fromEntries([1, 2, 3, 4].map(n => [`movie/${n}`, soAluguel])));
  await rodada(d, vazios, HOJE, { aceitarPerdas: true });
  assert.strictEqual((await rodada(d, vazios, '2026-12-17')).abortou, null);
  assert.strictEqual(d.filmes[0].streaming, SAIU);
});
test('aborta se a fonte vier sem dados do Brasil em massa', async () => {
  const d = base(vinte());
  const antes = structuredClone(d);
  const semBR = fontes(Object.fromEntries([1, 2, 3, 4, 5].map(n => [`movie/${n}`, null])));
  assert.match((await rodada(d, semBR, HOJE)).abortou, /sem registro no Brasil/);
  assert.deepStrictEqual(d, antes);
});
test('temporadas e episódios sobem de forma independente', async () => {
  const d = base(vinte(), [serie({ seasons: 4, episodes: 10 })]);
  await rodada(d, fontes(), HOJE);
  assert.deepStrictEqual([d.series[0].seasons, d.series[0].episodes], [4, 16]);
});
test('nota do IMDb: exige 100 votos; arquivo fora do ar não impede o resto', async () => {
  const d = base(vinte());
  const notas = new Map([['tt1', { nota: 9.1, votos: 5000 }], ['tt2', { nota: 2, votos: 99 }]]);
  await rodada(d, fontes({}, { notasImdb: async () => notas }), HOJE);
  assert.deepStrictEqual([d.filmes[0].rating, d.filmes[1].rating], [9.1, 7]);
  const r = await rodada(d, fontes({}, { notasImdb: async () => { throw new Error('fora do ar'); } }), '2026-12-17');
  assert.strictEqual(r.abortou, null);
  assert.match(r.avisos.join('\n'), /IMDb/);
  assert.strictEqual(d.filmes[0].rating, 9.1);
});

test('tmdb: repete após 429 e desiste na hora em 404', async t => {
  process.env.TMDB_TOKEN = 'teste';
  const respostas = [new Response('', { status: 429, headers: { 'retry-after': '0.01' } }), Response.json({ id: 1 })];
  const falso = t.mock.method(globalThis, 'fetch', async () => respostas.shift());
  assert.deepStrictEqual(await tmdb('/movie/1'), { id: 1 });
  assert.strictEqual(falso.mock.callCount(), 2);
  respostas.push(new Response('', { status: 404 }));
  await assert.rejects(tmdb('/movie/1'), /HTTP 404/);
  assert.strictEqual(falso.mock.callCount(), 3);
});

const prime = { flatrate: [{ provider_name: 'Amazon Prime Video', display_priority: 1 }] };
test('troca confirmada entre plataformas vai para robo.trocas', async () => {
  const d = base(vinte());
  d.robo.pendentes['movie/3'] = { valor: 'Prime Video', desde: '2026-12-14' };
  await rodada(d, fontes({ 'movie/3': prime }), HOJE);
  assert.deepStrictEqual(d.robo.trocas, [{ chave: 'movie/3', title: 'F3', de: 'Netflix', para: 'Prime Video', dia: HOJE }]);
});
test('saída do catálogo e plataforma nova a partir de null não entram em trocas', async () => {
  const d = base([...vinte(), filme(21, { streaming: null })]);
  d.robo.pendentes['movie/3'] = { valor: SAIU, desde: '2026-12-14' };
  await rodada(d, fontes({ 'movie/3': soAluguel }), HOJE);
  assert.strictEqual(d.filmes[2].streaming, SAIU);
  assert.strictEqual(d.filmes[20].streaming, 'Netflix');
  assert.deepStrictEqual(d.robo.trocas, []);
});
test('trocas com mais de 14 dias são descartadas', async () => {
  const d = base(vinte());
  d.robo.trocas = [{ chave: 'movie/9', title: 'F9', de: 'Netflix', para: 'Disney+', dia: '2026-12-01' },
    { chave: 'movie/8', title: 'F8', de: 'Netflix', para: 'Disney+', dia: '2026-12-02' }];
  await rodada(d, fontes(), HOJE);
  assert.deepStrictEqual(d.robo.trocas.map(t => t.chave), ['movie/8']);
});
