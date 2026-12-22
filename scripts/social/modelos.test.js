// Testes dos modelos dos cards. Uso: node --test scripts/social/
const test = require('node:test');
const assert = require('node:assert');
const m = require('./modelos');

const obra = extra => ({ title: 'Platoon', rating: 8.1, year: 1986, duration: 120, oscars: 0, streaming: 'Prime Video', synopsis: 'Um soldado no Vietnã.', ...extra });
const texto = h => h.replace(/<[^>]+>/g, '');
const item = extra => m.itemObra({ obra: obra(extra), numero: 1, imagem: 'https://x/b.jpg', logo: 'https://x/l.png', tipo: 'movie' });

test('nota no formato brasileiro', () => {
  assert.deepStrictEqual([m.nota(8.4), m.nota(7.5), m.nota(9)], ['8,4', '7,5', '9,0']);
});
test('texto do Oscar só com vitória', () => {
  assert.deepStrictEqual([m.oscarTexto(null), m.oscarTexto(0), m.oscarTexto(1), m.oscarTexto(3)],
    ['', '', 'Vencedor de 1 Oscar', 'Vencedor de 3 Oscars']);
});
test('selo de Oscar aparece só quando ganhou', () => {
  assert.ok(!item({ oscars: 0 }).includes('class="oscar"'));
  assert.ok(!item({ oscars: null }).includes('class="oscar"'));
  assert.ok(texto(item({ oscars: 4 })).includes('Vencedor de 4 Oscars'));
});
test('capa de lista tem nota mínima e nunca Oscar', () => {
  const c = m.capaLista({ titulo: 'Guerra: 5 filmes', minimo: 7.5, plat: 'Prime Video', logo: 'https://x/l.png', imagem: 'https://x/b.jpg', tipoLabel: 'Lista da semana' });
  assert.ok(c.includes('7,5+'));
  assert.ok(!/oscar/i.test(c));
});
test('nenhum slide traz data de conferência', () => {
  const todos = [item(), m.storyObra({ obra: obra(), imagem: 'i', logo: null, tipo: 'movie', rotulo: 'Dica de hoje' }), m.fechamento()];
  assert.ok(todos.every(s => !/conferido/i.test(s)));
});
test('streaming sem logo mostra só o nome', () => {
  const s = m.itemObra({ obra: obra({ streaming: 'Universal+' }), numero: 1, imagem: 'https://x/b.jpg', logo: null, tipo: 'movie' });
  assert.ok(s.includes('Universal+'));
  assert.strictEqual((s.match(/<img/g) || []).length, 1); // só a foto
});
test('texto da base sai escapado', () => {
  assert.ok(item({ title: '<b>X</b>' }).includes('&lt;b>X&lt;/b>'));
});
test('story de troca diz de onde saiu e para onde foi', () => {
  const s = m.storyTroca({ obra: obra(), de: 'Netflix', para: 'Prime Video', logoPara: null, imagem: 'i' });
  assert.ok(s.includes('Saiu da Netflix. Agora está no Prime Video.'));
});
test('série mostra temporadas no lugar de ano e duração', () => {
  const s = m.itemObra({ obra: obra({ seasons: 3, year: undefined }), numero: null, imagem: 'i', logo: null, tipo: 'tv' });
  assert.ok(s.includes('3 temporadas'));
});
test('pagina monta documento do tamanho do slide', () => {
  const p = m.pagina('<section></section>', 1080, 1920);
  assert.ok(p.startsWith('<!DOCTYPE html>'));
  assert.ok(p.includes('width:1080px') && p.includes('height:1920px'));
  assert.ok(p.includes('Besley'));
});
test('nenhum card leva o @: o Instagram já mostra o perfil', () => {
  const o = { title: 'A', rating: 8, year: 2000, duration: 100, oscars: 0, streaming: 'Netflix', synopsis: 's' };
  const l = { obra: o, tipo: 'movie', imagem: 'i', logo: null };
  for (const h of [m.storyObra({ ...l, rotulo: 'r' }), m.storyEmbate({ lados: [l, l] }), m.storyTroca({ obra: o, de: 'Netflix', para: 'HBO Max', imagem: 'i' }), m.storyEstreias({ itens: [], imagem: 'i' }), m.itemObra({ ...l, numero: 1 }), m.capaLista({ titulo: 't', minimo: 7.5, plat: 'Netflix', logo: null, imagem: 'i', tipoLabel: 'x' }), m.itemEstreia({ e: { t: 't', onde: 'Netflix', data: '2026-12-23', sin: 's' }, imagem: 'i' }), m.fechamento()]) assert.ok(!h.includes('@lokodacoberta8'));
});
