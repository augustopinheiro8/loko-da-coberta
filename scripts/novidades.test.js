const test = require('node:test');
const assert = require('node:assert/strict');
const { quinta, semana, sortear, ordenarTrailers, escolherTrailer, dicas, rodada } = require('./novidades');

const video = (key, iso, pais, name, extra = {}) => ({ key: key.padEnd(11, '0'), iso_639_1: iso, iso_3166_1: pais, name, site: 'YouTube', type: 'Trailer', official: true, ...extra });

test('a semana das dicas começa na quinta', () => {
  assert.equal(quinta('2026-12-17'), '2026-12-17'); // quinta
  assert.equal(quinta('2026-12-16'), '2026-12-10'); // quarta
  assert.equal(quinta('2026-12-20'), '2026-12-17'); // domingo
  assert.equal(quinta('2027-01-01'), '2026-12-31'); // sexta, virada do ano
});

test('a semana das estreias vai de segunda a domingo', () => {
  assert.deepEqual(semana('2026-12-17'), ['2026-12-14', '2026-12-20']);
  assert.deepEqual(semana('2026-12-14'), ['2026-12-14', '2026-12-20']);
  assert.deepEqual(semana('2026-12-20'), ['2026-12-14', '2026-12-20']);
});

test('sorteio só repete depois de passar por todos', () => {
  const ids = Array.from({ length: 10 }, (_, i) => i + 1);
  let usadas = []; const vistos = [];
  for (let s = 0; s < 2; s++) { const r = sortear(ids, usadas, 4); usadas = r.usadas; vistos.push(...r.escolhidas); }
  assert.equal(new Set(vistos).size, 8);
  const r = sortear(ids, usadas, 4); // só restam 2: entram os dois e começa outra volta
  assert.equal(new Set(r.escolhidas).size, 4);
  for (const i of ids.filter(i => !vistos.includes(i))) assert.ok(r.escolhidas.includes(i));
  assert.deepEqual(r.usadas, r.escolhidas);
  assert.equal(sortear([1, 2], [], 4).escolhidas.length, 2);
});

test('trailer: dublado, legendado, português, original', () => {
  const l = ordenarTrailers([
    video('orig', 'en', 'US', 'Official Trailer'), video('pt', 'pt', 'BR', 'Trailer Oficial'),
    video('leg', 'pt', 'BR', 'Trailer Legendado'), video('dub', 'pt', 'BR', 'Trailer Dublado'),
    video('clip', 'pt', 'BR', 'Cena dublada', { type: 'Clip' }), video('x"y', 'pt', 'BR', 'Trailer Dublado'),
  ]);
  assert.deepEqual(l.map(v => v.key.replace(/0+$/, '')), ['dub', 'leg', 'pt', 'orig']);
});

test('trailer fora do ar passa para o próximo; YouTube sem resposta mantém o anterior', async () => {
  const l = [video('dub', 'pt', 'BR', 'Dublado'), video('leg', 'pt', 'BR', 'Legendado')];
  assert.equal((await escolherTrailer(l, null, async k => !k.startsWith('dub'))).fala, 'leg');
  const cai = async () => { throw new Error('429'); };
  assert.deepEqual(await escolherTrailer(l, { yt: 'antigo', fala: 'leg' }, cai), { yt: 'antigo', fala: 'leg' });
  assert.deepEqual(await escolherTrailer(l, null, cai), {});
  assert.deepEqual(await escolherTrailer([], { yt: 'antigo', fala: 'leg' }, async () => true), {});
});

const obras = (n, de) => Array.from({ length: n }, (_, i) => ({ title: 't' + (de + i), tmdb_id: de + i, seasons: 1 }));
const base = { filmes: obras(12, 100), series: obras(12, 200) };
const fundo = Object.fromEntries([...base.filmes.map(o => ['movie/' + o.tmdb_id, { b: '/x.jpg' }]), ...base.series.map(o => ['tv/' + o.tmdb_id, { b: '/x.jpg' }])]);

test('dicas ficam a semana toda e trocam na quinta', () => {
  const a = dicas(base, fundo, undefined, '2026-12-17');
  const b = dicas(base, fundo, a, '2026-12-23');
  assert.deepEqual(b.movie, a.movie);
  const c = dicas(base, fundo, b, '2026-12-24');
  assert.equal(c.desde, '2026-12-24');
  assert.equal(c.movie.filter(i => a.movie.includes(i)).length, 0);
  assert.equal(c.tv.length, 4);
});

const titulo = id => ({ id, title: 't', poster_path: '/p.jpg', backdrop_path: '/b.jpg', release_date: '2020-01-01', videos: { results: [] } });

test('estreias fora do ar mantêm as anteriores', async () => {
  const fontes = { toca: async () => true, tmdb: async c => { if (/discover|watch/.test(c)) throw new Error('fora'); return titulo(1); } };
  const antes = { midia: {}, vitrine: { logos: { Netflix: '/n.png' }, estreias: { de: 'a', ate: 'b', movie: [], tv: [] } } };
  const r = await rodada(base, antes, fontes, '2026-12-17');
  assert.equal(r.vitrine.estreias.de, 'a');
  assert.equal(r.vitrine.logos.Netflix, '/n.png');
  assert.equal(Object.keys(r.midia).length, 24);
  assert.equal(r.avisos.length, 2);
});

test('fonte falhando em muitos títulos não grava nada', async () => {
  const fontes = { toca: async () => true, tmdb: async () => { throw new Error('fora'); } };
  await assert.rejects(rodada(base, { midia: {}, vitrine: {} }, fontes, '2026-12-17'), /falharam/);
});
