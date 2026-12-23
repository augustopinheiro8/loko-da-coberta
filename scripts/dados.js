// Leitura e gravação de data/*.json, mantendo um objeto por linha (diff legível no git).
const fs = require('fs');
const path = require('path');

const arquivo = nome => path.join(__dirname, '..', 'data', `${nome}.json`);
const ler = nome => JSON.parse(fs.readFileSync(arquivo(nome), 'utf8'));
// Arquivo que ainda não existe na primeira rodada; arquivo quebrado continua sendo erro.
const lerSeHouver = (nome, padrao) => fs.existsSync(arquivo(nome)) ? ler(nome) : padrao;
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

const gravarMidia = m => fs.writeFileSync(arquivo('midia'), `{\n${Object.entries(m).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n}\n`);
const gravarVitrine = v => fs.writeFileSync(arquivo('vitrine'), JSON.stringify(v, null, 1) + '\n');
const gravarPosts = p => fs.writeFileSync(arquivo('posts'), `{\n"obras": ${JSON.stringify(p.obras)},\n"listas": ${JSON.stringify(p.listas)},\n"registro": ${lista(p.registro)}\n}\n`);
const gravarNoticias = n => fs.writeFileSync(arquivo('noticias'), lista(n) + '\n');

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

module.exports = { ler, lerSeHouver, gravar, gravarMidia, gravarVitrine, gravarPosts, gravarNoticias, recalcular };
