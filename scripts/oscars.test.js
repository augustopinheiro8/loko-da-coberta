const test = require('node:test');
const assert = require('node:assert/strict');
const { lerLista, contar, completar } = require('./oscars');

const linha = (artigo, titulo, ano, premios) => `<tr><td><i><a href="/wiki/x" title="${artigo}">${titulo}</a></i></td><td><a href="/wiki/y" title="${ano} in film">${ano}</a></td><td>${premios}</td><td>9</td></tr>`;
const enche = Array.from({ length: 1300 }, (_, i) => linha('F' + i, 'F' + i, 1950, 1)).join('');
const lista = lerLista('<table>' + linha('Oppenheimer (film)', 'Oppenheimer', 2023, 7) + linha('Dune (2021 film)', 'Dune', 2021, 6) + linha('My Left Foot', 'My Left Foot', 1989, 2) + linha('Who Framed Roger Rabbit', 'Who Framed Roger Rabbit', 1988, '3 (1)') + enche + '</table>');
const filme = (t, ano) => ({ titulos: [t], ano });

test('conta pelo artigo ou pelo título com o ano', () => {
  assert.equal(contar(lista, filme('Oppenheimer', 2023), undefined), 7);
  assert.equal(contar(lista, filme('My Left Foot: The Story', 1989), { artigo: 'My Left Foot', premios: 2 }), 2);
  assert.equal(contar(lista, filme('Who Framed Roger Rabbit', 1988), undefined), 3); // honorário não conta
});
test('mesmo nome em outro ano não herda o prêmio', () => {
  assert.equal(contar(lista, filme('Dune', 1984), { artigo: 'Dune (1984 film)', premios: 0 }), 0);
});
test('na dúvida fica sem confirmar, nunca zero', () => {
  assert.equal(contar(lista, filme('Outro', 2000), undefined), null);
  assert.equal(contar(lista, filme('Outro', 2000), { artigo: 'Outro', premios: 1 }), null);
  assert.equal(contar(lista, filme('Novo', 2023), { artigo: 'Novo', premios: 0 }), null); // cerimônia do ano mais recente
});
test('lista incompleta é erro', () => assert.throws(() => lerLista('<table></table>'), /incompleta/));

const fontes = extra => ({ tmdb: async () => ({ title: 'Oppenheimer', original_title: 'Oppenheimer' }), baixarLista: async () => lista, naWikidata: async () => new Map(), ...extra });
const vazio = () => [{ title: 'O', tmdb_id: 1, imdb_id: 'tt1', year: 2023, oscars: null }, { title: 'Fixo', tmdb_id: 2, year: 2023, oscars: 0 }];
test('completa só os vazios, mesmo sem a Wikidata', async () => {
  const f = vazio(), avisos = await completar(f, fontes({ naWikidata: async () => { throw new Error('429'); } }));
  assert.deepEqual([f[0].oscars, f[1].oscars, avisos.length], [7, 0, 1]);
});
test('sem a lista, continua vazio e avisa', async () => {
  const f = vazio(), avisos = await completar(f, fontes({ baixarLista: async () => { throw new Error('429'); } }));
  assert.deepEqual([f[0].oscars, avisos.length], [null, 1]);
});
