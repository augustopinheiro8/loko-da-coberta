// Teste do gerador do dia (pulado onde não há Chrome). Uso: node --test scripts/social/
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { gerarDia } = require('./gerar');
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
    const r = await gerarDia({ dados, dia: '2026-12-21', historico: { obras: {}, listas: {} }, nav, pasta });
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
