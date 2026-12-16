// Leitura e gravação de data/*.json, mantendo um objeto por linha (diff legível no git).
const fs = require('fs');
const path = require('path');

const arquivo = nome => path.join(__dirname, '..', 'data', `${nome}.json`);
const ler = nome => JSON.parse(fs.readFileSync(arquivo(nome), 'utf8'));
const lista = itens => `[\n${itens.map(i => JSON.stringify(i)).join(',\n')}\n]`;

function gravar({ series, filmes, categorias, robo }) {
  if (series) fs.writeFileSync(arquivo('series'), lista(series) + '\n');
  if (filmes) fs.writeFileSync(arquivo('filmes'), lista(filmes) + '\n');
  if (categorias) {
    fs.writeFileSync(arquivo('categorias'),
      `{\n"series": ${lista(categorias.series)},\n"filmes": ${lista(categorias.filmes)}\n}\n`);
  }
  if (robo) fs.writeFileSync(arquivo('robo'), JSON.stringify(robo, null, 1) + '\n');
}

function recalcular(categorias, dados) {
  for (const tipo of ['series', 'filmes']) {
    for (const c of categorias[tipo]) {
      const obras = dados[tipo].filter(o => o.cat === c.key);
      const notas = obras.map(o => o.rating).filter(n => n !== null);
      c.count = obras.length;
      c.avg = notas.length ? Number((notas.reduce((a, b) => a + b, 0) / notas.length).toFixed(2)) : null;
    }
  }
}

module.exports = { ler, gravar, recalcular };
