// Testes do render pelo Chrome (pulados onde não há Chrome). Uso: node --test scripts/social/
const test = require('node:test');
const assert = require('node:assert');
const { abrirChrome, chromeDisponivel } = require('./render');
const m = require('./modelos');

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const obra = extra => ({ title: 'Platoon', rating: 8.1, year: 1986, duration: 120, oscars: 4, streaming: 'Prime Video', synopsis: 'Um jovem soldado chega ao Vietnã.', ...extra });
const slide = (extra, imagem = PIXEL) => m.pagina(m.itemObra({ obra: obra(extra), numero: 1, imagem, logo: null, tipo: 'movie' }), 1080, 1350);
// Largura e altura no cabeçalho SOF do JPEG
function tamanho(jpg) {
  for (let i = 2; i < jpg.length;) {
    const marca = jpg[i + 1], len = jpg.readUInt16BE(i + 2);
    if (marca >= 0xc0 && marca <= 0xc2) return [jpg.readUInt16BE(i + 7), jpg.readUInt16BE(i + 5)];
    i += 2 + len;
  }
}

test('render pelo Chrome', { skip: !chromeDisponivel() && 'sem Chrome' }, async t => {
  const nav = await abrirChrome();
  try {
    await t.test('slide normal gera JPEG 1080x1350', async () => {
      const r = await nav.capturar(slide(), { largura: 1080, altura: 1350 });
      assert.deepStrictEqual(r.problemas ?? [], []);
      assert.deepStrictEqual(tamanho(r.jpeg), [1080, 1350]);
    });
    await t.test('título gigante é barrado como texto vazado', async () => {
      const r = await nav.capturar(slide({ title: 'palavra '.repeat(40) }), { largura: 1080, altura: 1350 });
      assert.strictEqual(r.ok, false);
      assert.ok(r.problemas.some(p => p.startsWith('texto vazou')), r.problemas.join('; '));
    });
    await t.test('imagem que não existe é barrada', async () => {
      const r = await nav.capturar(slide({}, 'https://image.tmdb.org/t/p/w1280/nao-existe-loko.jpg'), { largura: 1080, altura: 1350 });
      assert.strictEqual(r.ok, false);
      assert.ok(r.problemas.some(p => p.startsWith('imagem não carregou')), r.problemas.join('; '));
    });
  } finally {
    await nav.fechar();
  }
});

test('Chrome que cai no meio não trava: capturar falha e fechar termina', { skip: !chromeDisponivel() && 'sem Chrome', timeout: 20000 }, async () => {
  const nav = await abrirChrome();
  process.kill(nav.pid);
  await assert.rejects(nav.capturar(slide(), { largura: 1080, altura: 1350 }));
  await nav.fechar();
});
