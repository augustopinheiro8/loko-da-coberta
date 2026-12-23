// Teste do gerador do dia (pulado onde não há Chrome). Uso: node --test scripts/social/
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { gerarDia, comBase, renderizarStory, variarCapa, pautaConferida, streamingConfirmado } = require('./gerar');
const { abrirChrome, chromeDisponivel } = require('./render');

// Cenas reais do TMDB (da base) e uma que não existe
const cenas = Object.values(require('../../data/midia.json')).filter(x => x.b).slice(0, 5).map(x => x.b);
const f = (i, b) => ({ title: `Filme ${i}`, rating: 8, cat: 'guerra', catLabel: 'Guerra', streaming: 'Prime Video', synopsis: 'Sinopse curta.', year: 2000, duration: 100, oscars: 0, tmdb_id: i });

test('peça com imagem quebrada é pulada e o relatório diz por quê', { skip: !chromeDisponivel() && 'sem Chrome' }, async () => {
  const filmes = [1, 2, 3, 4, 5, 6].map(i => f(i));
  const midia = Object.fromEntries(filmes.map((o, i) => [`movie/${o.tmdb_id}`, { b: i === 0 ? '/nao-existe-loko.jpg' : cenas[i - 1] }]));
  const dados = { filmes, series: [], midia, vitrine: { logos: {}, estreias: null }, robo: { trocas: [] } };
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'loko-saida-'));
  const nav = await abrirChrome();
  try {
    const r = await gerarDia({ dados, dia: '2026-12-21', historico: { obras: {}, listas: {} }, nav, pasta, buscarCena: async () => null, confirma: async () => true });
    const lista = r.pecas.find(p => p.lugar === 'feed');
    assert.strictEqual(lista.ok, false);
    assert.ok(lista.problemas.some(p => p.includes('nao-existe-loko')), lista.problemas.join('; '));
    assert.ok(!fs.readdirSync(pasta).some(a => a.startsWith(lista.id)));
    assert.strictEqual(r.feedFalhou, true); // a reserva também não fecha 5 obras
    assert.ok(fs.existsSync(path.join(pasta, 'relatorio.json')));
  } finally {
    await nav.fechar();
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});

const carrossel = { id: 'x', obras: ['movie/1', 'movie/2'], slides: [{ args: { imagem: 'a' } }, { args: { imagem: 'a' } }, { args: { imagem: 'b' } }] };
test('capa do carrossel troca a foto repetida; os itens não mudam', async () => {
  const p = await variarCapa(carrossel, async () => 'c');
  assert.deepStrictEqual(p.slides.map(s => s.args.imagem), ['c', 'a', 'b']);
});
test('primeira obra sem outra cena: a capa usa a segunda', async () => {
  const p = await variarCapa(carrossel, async (chave, atual) => chave === 'movie/2' && atual === 'b' ? 'd' : null);
  assert.strictEqual(p.slides[0].args.imagem, 'd');
});
test('sem outra cena, ou com o TMDB fora do ar, a peça sai como estava', async () => {
  assert.strictEqual(await variarCapa(carrossel, async () => null), carrossel);
  assert.strictEqual(await variarCapa(carrossel, async () => { throw new Error('HTTP 500'); }), carrossel);
});

const br = nome => async () => ({ results: { BR: { flatrate: [{ provider_name: nome, display_priority: 1 }] } } });
test('streaming só é confirmado quando o TMDB mostra a mesma plataforma no Brasil', async () => {
  assert.strictEqual(await streamingConfirmado('movie/1', 'Prime Video', br('Amazon Prime Video')), true);
  assert.strictEqual(await streamingConfirmado('movie/1', 'Prime Video', br('Netflix')), false);
  assert.strictEqual(await streamingConfirmado('movie/1', 'Prime Video', br('Serviço desconhecido')), false);
  assert.strictEqual(await streamingConfirmado('movie/1', 'Prime Video', async () => ({ results: {} })), false);
  assert.strictEqual(await streamingConfirmado('movie/1', 'Prime Video', async () => { throw new Error('HTTP 500'); }), false);
});

const base = n => {
  const filmes = Array.from({ length: n }, (_, i) => f(i + 1));
  return { filmes, series: [], midia: Object.fromEntries(filmes.map(o => [`movie/${o.tmdb_id}`, { b: '/x.jpg' }])), vitrine: { logos: {}, estreias: null }, robo: { trocas: [] } };
};
const vazio = { obras: {}, listas: {} };
test('obra sem confirmação sai da pauta e outra entra no lugar', async () => {
  const vetadas = new Set();
  const pauta = await pautaConferida(base(12), '2026-12-21', vazio, {}, async chave => chave !== 'movie/1', vetadas);
  assert.strictEqual(pauta.find(p => p.lugar === 'feed').obras.length, 5);
  assert.ok(!pauta.some(p => p.obras.includes('movie/1')));
  assert.deepStrictEqual([...vetadas], ['movie/1']);
});
test('TMDB fora do ar: ninguém é confirmado e o dia não sai', async () => {
  await assert.rejects(pautaConferida(base(100), '2026-12-21', vazio, {}, async () => false, new Set()), /conferir o streaming/);
});
test('estreias não estão na base e não passam por esta conferência', async () => {
  const e = id => ({ id, t: 'E' + id, b: '/e.jpg', sin: 'Sinopse.', data: '2026-12-24', onde: 'Netflix' });
  const d = { ...base(12), vitrine: { logos: {}, estreias: { de: '2026-12-21', ate: '2026-12-27', movie: [e(901), e(902), e(903)], tv: [] } } };
  const vistas = [];
  const pauta = await pautaConferida(d, '2026-12-24', vazio, {}, async c => { vistas.push(c); return true; }, new Set());
  assert.strictEqual(pauta[0].formato, 'estreias');
  assert.ok(vistas.length && !vistas.some(c => c.startsWith('movie/90')));
});

test('muitas obras sem confirmação, uma por volta, não derrubam o dia', async () => {
  let primeira = true, vetos = 0;
  const confirma = async () => {
    if (!primeira) return true;
    primeira = false;
    queueMicrotask(() => { primeira = true; }); // as chamadas de uma volta saem juntas
    return ++vetos > 12;
  };
  const pauta = await pautaConferida(base(100), '2026-12-21', vazio, {}, confirma, new Set());
  assert.ok(pauta.length && vetos > 12);
});

const story = { id: 's', lugar: 'story', obras: ['movie/1'], slides: [{ modelo: 'storyObra', args: { imagem: 'a', obra: f(1), tipo: 'movie', rotulo: 'r' } }] };
test('story ganha uma segunda cena embaixo; sem ela, fica como estava', async () => {
  assert.strictEqual((await comBase(story, null, async () => 'b')).slides[0].args.base, 'b');
  assert.strictEqual(await comBase(story, null, async () => null), story);
  assert.strictEqual(await comBase(story, null, async () => { throw new Error('HTTP 500'); }), story);
});
test('texto que não cabe: primeiro sai a sinopse, depois a cena de baixo', async () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'loko-story-'));
  const nav = { capturar: async html => html.includes('class="pe"') ? { ok: false, problemas: ['texto vazou'] } : { ok: true, jpeg: Buffer.from('x') } };
  try {
    const p = await comBase(story, null, async () => 'b'), vistos = [];
    const r = await renderizarStory(p, nav, pasta);
    assert.deepStrictEqual([r.ok, r.arquivos], [true, ['s-1.jpg']]);
    const longa = { capturar: async html => { vistos.push(html.includes('class="pe"')); return html.includes('class="sin"') ? { ok: false, problemas: ['texto vazou'] } : { ok: true, jpeg: Buffer.from('x') }; } };
    assert.ok((await renderizarStory(p, longa, pasta)).ok);
    assert.deepStrictEqual(vistos, [true, true]); // a cena ficou
  } finally { fs.rmSync(pasta, { recursive: true, force: true }); }
});
