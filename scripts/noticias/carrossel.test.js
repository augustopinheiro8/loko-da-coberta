const test = require('node:test');
const assert = require('node:assert');
const { diferentes, sinopse, famosos, miolo } = require('./carrossel');

const n = { chave: 'tv/1', nome: 'The Pitt', temp: 3, dia: '2026-12-23' };
const papel = x => ({ media_type: 'movie', order: 0, vote_count: 5000, poster_path: '/p.jpg', release_date: '2000-01-01', character: 'X', ...x });

test('a mesma arte com outro corte não entra duas vezes', () => {
  const desenho = f => Array.from({ length: 48 * 27 }, (_, i) => f(i % 48, i / 48 | 0));
  const a = desenho((x, y) => 60 + 50 * Math.sin(x / 5) * Math.cos(y / 4)), b = desenho((x, y) => (x * 37 + y * 91) % 100);
  const clara = a.map(v => v * 0.5 + 90), fotos = [{ h: [1, 0], g: a }, { h: [0.8, 0.2], g: b }, null, { h: [0, 1], g: clara }, { h: [0, 1], g: b }];
  assert.deepEqual(diferentes(['a', 'mesmas cores', 'quebrada', 'a clareada', 'b'], fotos), ['a', 'b']);
});

test('sinopse: a da temporada primeiro; sem ela, a da obra com episódios e data', () => {
  assert.deepEqual(sinopse(n, 'Série.', { overview: 'Nova.' }), { rotulo: 'Sinopse da 3ª temporada', texto: 'Nova.' });
  const t = { overview: '', air_date: '2027-01-07', episodes: [{}, { episode_type: 'finale' }] };
  assert.equal(sinopse(n, 'Série.', t).texto, 'Série. A 3ª temporada tem 2 episódios e estreia em 7 de janeiro de 2027.');
  assert.equal(sinopse(n, 'Série.', { ...t, episodes: [{}] }).texto, 'Série. A 3ª temporada estreia em 7 de janeiro de 2027.');
  assert.equal(sinopse(n, 'Série.', null).texto, 'Série.');
  assert.equal(sinopse(n, null, null), null);
});

test('famosos: só papel de destaque já lançado, sem repetir franquia nem personagem', () => {
  const lista = [
    papel({ id: 1, title: 'Ponta', order: 9, vote_count: 99999 }), papel({ id: 2, title: 'Futuro', release_date: '2027-05-01', vote_count: 90000 }),
    papel({ id: 3, title: 'Homem de Ferro', character: 'Tony Stark / Iron Man', vote_count: 9000 }), papel({ id: 4, title: 'Homem de Ferro 2', character: 'Tony', vote_count: 8000 }),
    papel({ id: 5, title: 'Outro', character: 'Tony Stark', vote_count: 7000 }), papel({ id: 6, title: 'Voz', character: 'Y (voice)', vote_count: 6500 }),
    papel({ id: 7, name: 'Plantão', media_type: 'tv', order: undefined, episode_count: 100, vote_count: 600, release_date: undefined, first_air_date: '1994-09-19', character: 'Carter' }),
    papel({ id: 8, title: 'Pouco visto', vote_count: 100, character: 'Z' }),
  ];
  assert.deepEqual(famosos(lista, n).map(x => x.titulo), ['Homem de Ferro', 'Plantão']);
});

test('miolo: temporada sem cadastro e animação não derrubam o carrossel', async () => {
  const tmdb = async c => { if (c.includes('/season/')) throw new Error('404'); return { cast: [{ id: 1, character: 'D (voice)', profile_path: '/a' }] }; };
  const s = await miolo(n, 'Série.', 'foto', tmdb);
  assert.deepEqual(s.map(x => x.args.rotulo || x.args.pedido), ['Sinopse', 'Matéria no link da bio']);
  assert.equal((await miolo(n, 'x'.repeat(381), 'foto', tmdb)).length, 1);
});
