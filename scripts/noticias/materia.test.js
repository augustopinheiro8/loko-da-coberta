const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { materia, juntarNoticias, slug } = require('./materia');
const { criarPaginas } = require('./paginas');

const filme = { backdrop_path: '/b.jpg', poster_path: '/p.jpg', overview: 'Sinopse.', original_language: 'en', genres: [], videos: { results: [] }, credits: { cast: [{ name: 'Ana' }, { name: 'Bia' }], crew: [{ job: 'Director', name: 'Caio' }] } };
const tmdb = async c => c.endsWith('/release_dates') ? { results: [{ iso_3166_1: 'BR', release_dates: [{ type: 3, release_date: '2027-04-29T00:00' }] }] } : filme;
const n = { tipo: 'trailer', chave: 'movie/1', nome: 'Zelda', titulo: 'Saiu o trailer de “Zelda”', detalhe: 'Nos cinemas em 29/04', dia: '2026-12-22', temp: null, video: { key: 'yW3DHx51x-o', type: 'Trailer', iso_639_1: 'en', name: 'Trailer', published_at: '2026-12-22T15:00:00Z' } };
const artigos = [{ url: 'https://www.ign.com/a' }, { url: 'https://www.ign.com/b' }, { url: 'https://omelete.com.br/c' }];

test('matéria de trailer: texto com data por extenso, vídeo e um link por site', async () => {
  const m = await materia(n, artigos, { tmdb, base: [], toca: async () => true });
  assert.deepEqual(m.texto, ['O trailer oficial de “Zelda” foi publicado em 22 de dezembro de 2026. O filme chega aos cinemas do Brasil em 29 de abril de 2027.', 'A direção é de Caio, com Ana e Bia no elenco.']);
  assert.equal(m.yt, 'yW3DHx51x-o');
  assert.deepEqual(m.fontes.map(f => f[0]), ['omelete.com.br', 'ign.com']);
});

test('trailer que não toca no site não vira matéria', async () => {
  assert.ok((await materia(n, artigos, { tmdb, base: [], toca: async () => false })).motivo);
});

test('notícia repetida não volta em 60 dias; depois ganha endereço novo', () => {
  const a = { slug: slug('Saiu o trailer de “É Tudo”'), titulo: 'x', dia: '2026-12-22' };
  assert.equal(a.slug, 'saiu-o-trailer-de-e-tudo');
  assert.equal(juntarNoticias([a], [{ ...a, dia: '2026-12-25' }]).length, 1);
  assert.deepEqual(juntarNoticias([a], [{ ...a, dia: '2027-06-01' }]).map(x => x.slug), [`${a.slug}-2027-06-01`, a.slug]);
});

test('páginas saem do index.html de verdade, com textos escapados', async () => {
  const molde = fs.readFileSync(path.join(__dirname, '..', '..', 'index.html'), 'utf8').replace(/\r\n/g, '\n');
  const m = await materia({ ...n, titulo: 'A <b> "B"' }, artigos, { tmdb, base: [], toca: async () => true });
  const p = criarPaginas({ molde, noticias: [m], obras: new Map(), atualizado: null });
  assert.deepEqual(Object.keys(p), ['index.html', 'a-b-b/index.html']);
  const h = p['a-b-b/index.html'];
  assert.ok(!h.includes('<b> "B"') && h.includes('A &lt;b&gt; &quot;B&quot;'));
  assert.ok(h.includes('content="https://image.tmdb.org/t/p/w1280/b.jpg"') && h.includes('href="/css/site.css"') && !h.includes('site.js'));
  assert.ok(criarPaginas({ molde, noticias: [], obras: new Map(), atualizado: null })['index.html'].includes('Ainda não há notícias'));
});

test('estreia escrita à mão: carrossel com o streaming informado e matéria com as mesmas fontes', () => {
  const { pecaEstreia } = require('./gerar');
  const h = require('../../social/homenagens.json').find(x => x.id === 'harry-potter-estreia');
  const p = pecaEstreia(h, s => `logo-${s}`);
  assert.equal(p.slides[0].args.logo, 'logo-HBO Max');
  assert.ok(p.slides.length <= 10 && p.legenda.includes('MATÉRIA NO LINK DA BIO'));
  const html = criarPaginas({ molde: fs.readFileSync(path.join(__dirname, '..', '..', 'index.html'), 'utf8').replace(/\r\n/g, '\n'), noticias: [p.materia], obras: new Map(), atualizado: '2026-12-25' })[`${p.materia.slug}/index.html`];
  assert.ok(html.includes(h.fontes[0][1]) && html.includes('Dados conferidos no TMDB') && !html.includes('gdeltproject'));
});
