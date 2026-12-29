const test = require('node:test'), assert = require('node:assert'), { escolher } = require('./fila');
const p = (chave, peso, n = 1, desde) => ({ chave, peso, desde, manchetes: Array.from({ length: n }, (_, i) => ({ site: 's' + i })) });
const ids = r => r.ordem.map(x => x.chave).join();
test('mais quente primeiro, e peso 1 não entra', () => assert.strictEqual(ids(escolher([p('a', 2, 9), p('b', 3), p('c', 1, 50), p('d', 3, 5)], [], '2026-12-28')), 'd,b,a'));
test('no empate, quem esperou passa na frente', () => assert.strictEqual(ids(escolher([p('a', 2, 9)], [p('b', 2, 1, '2026-12-27')], '2026-12-28')), 'b,a'));
test('assunto quente de hoje fura a fila', () => assert.strictEqual(ids(escolher([p('a', 3)], [p('b', 2, 9, '2026-12-27')], '2026-12-28')), 'a,b'));
test('vence em 3 dias', () => assert.strictEqual(ids(escolher([], [p('b', 3, 1, '2026-12-25'), p('c', 3, 1, '2026-12-26')], '2026-12-28')), 'c'));
test('obra repetida conta uma vez', () => assert.strictEqual(ids(escolher([p('a', 2, 3)], [p('a', 3, 1, '2026-12-27')], '2026-12-28')), 'a'));
test('desconta as que já saíram hoje', () => { assert.strictEqual(escolher([], [], '2026-12-28', 1).vagas, 1); assert.strictEqual(escolher([], [], '2026-12-28', 5).vagas, 0); });

const { rodar, recusa } = require('./diario');
const HOJE = '2026-12-28', boa = { confirmada: true, fato: 'x', noticia: 'x', quando: HOJE, fontes: ['https://a.com/1'], manchetes: [{ url: 'https://b.com/1' }] };
test('recusa: sem confirmação, velha, ano errado, sem data, um site só, morte', () => {
  assert.strictEqual(recusa(boa, HOJE), null);
  for (const [troca, motivo] of [[{ confirmada: false, motivo: 'm' }, /confirmada/], [{ quando: '2026-10-16' }, /agora/], [{ quando: '2025-12-28' }, /agora/], [{ quando: '' }, /agora/], [{ quando: '2027-01-15' }, /agora/],
    [{ manchetes: [{ url: 'https://www.a.com/2' }] }, /um site/], [{ noticia: 'Morreu o ator' }, /morte/]]) assert.match(recusa({ ...boa, ...troca }, HOJE), motivo);
  assert.strictEqual(recusa({ ...boa, noticia: '“Relíquias da Morte” volta aos cinemas' }, HOJE), null);
});
const cena = (extra = {}) => {
  const chamadas = { pautar: 0, pesquisar: [], escrever: 0 };
  return { chamadas, hoje: HOJE, hora: 20, estado: {}, noticias: [], log() {},
    pautar: async () => { chamadas.pautar++; return { custo: 0.1, pautas: 'abcde'.split('').map((c, i) => ({ ...p(c, 3, 9 - i), nome: c, fato: c })) }; },
    ficha: async () => ({ pronta: m => ({ titulo: m.titulo, tipo: 'materia', dia: HOJE }) }),
    pesquisar: async x => { chamadas.pesquisar.push(x.chave); return { ...boa, titulo: x.nome, texto: '', custo: 0.1 }; },
    escrever: async n => { chamadas.escrever++; return { aprovada: true, custo: 0.5, voltas: [], m: { titulo: n, roteiro: { gancho: n } } }; }, ...extra };
};
test('duas à noite, o resto fica na fila', async () => {
  const c = cena(), r = await rodar(c);
  assert.deepStrictEqual(r.novas.map(n => n.titulo), ['a', 'b']);
  assert.strictEqual(r.estado.fila.map(x => x.chave).join(), 'c,d,e'); assert.strictEqual(r.estado.fila[0].desde, HOJE); assert.strictEqual(r.estado.roteiros.length, 2);
});
test('uma de dia, e com as duas do dia feitas não gasta nada', async () => {
  assert.strictEqual((await rodar(cena({ hora: 14 }))).novas.length, 1);
  const c = cena({ noticias: [1, 2].map(() => ({ tipo: 'materia', dia: HOJE })) });
  assert.strictEqual((await rodar(c)).custo, 0); assert.strictEqual(c.chamadas.pautar, 0);
});
test('recusas não passam de uma tentativa extra e ficam anotadas', async () => {
  const c = cena({ escrever: async () => ({ aprovada: false, custo: 0.5, voltas: [{ fatos: [{ motivo: 'inventou' }] }] }) }), r = await rodar(c);
  assert.strictEqual(c.chamadas.pesquisar.join(), 'a,b,c'); assert.strictEqual(r.novas.length, 0); assert.strictEqual(r.estado.recusadas.length, 3); assert.match(r.estado.recusadas[0].motivo, /inventou/);
});
test('falha técnica para a rodada e devolve a pauta para a fila', async () => {
  const c = cena({ pesquisar: async () => { throw new Error('limite do plano'); } }), r = await rodar(c);
  assert.ok(r.falhou); assert.strictEqual(r.estado.fila[0].chave, 'a'); assert.strictEqual(r.estado.fila.length, 5); assert.strictEqual(r.estado.recusadas.length, 0);
});

test('já viu: o catálogo até 2025 e o que ele confirmou de 2026', () => {
  const { vistas } = require('./escritor'), c = [['Duna', 1, 2021], ['A Bola Preta', 2, 2026], ['Homem-Aranha: Um Novo Dia', 969681, 2026], ['Succession', 76331, 2018], ['Sem Ano', 3]].map(([title, tmdb_id, ano]) => ({ title, tmdb_id, ano, chave: 'x/' + tmdb_id }));
  const midia = Object.fromEntries(c.map(o => [o.chave, { ano: o.ano }]));
  assert.deepStrictEqual(vistas('“Duna”, A Bola Preta, Homem-Aranha: Um Novo Dia, Succession e Sem Ano', c, midia), ['Duna', 'Homem-Aranha: Um Novo Dia']);
  assert.deepStrictEqual(vistas('Dunas de areia', c, midia), []);
  assert.deepStrictEqual(vistas('[F1] Título: X', [{ title: 'F1', tmdb_id: 9, chave: 'y' }], { y: { ano: 2025 } }), []);
});
