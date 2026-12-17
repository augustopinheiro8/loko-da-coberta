// Inclui um título no catálogo, a pedido do formulário do n8n.
// Uso: PEDIDO='{"tipo":"movie","tmdb_id":841,"categoria":"ficção","sinopse":"..."}' node --env-file-if-exists=.env scripts/incluir.js [--simular]
const { tmdb, notasImdb } = require('./fontes');
const { ler, gravar, recalcular } = require('./dados');
const { oscars } = require('./oscars');
const { exibido, situacao, plataforma } = require('./regras');

const MIN_VOTOS = 100; // mesmo corte da rodada diária

// Altera `dados` no lugar. Qualquer dúvida vira erro e nada é gravado.
async function incluir(pedido, dados, fontes) {
  const { tipo, tmdb_id, categoria } = pedido;
  if (!['movie', 'tv'].includes(tipo)) throw new Error(`tipo inválido: ${tipo}`);
  if (!Number.isInteger(tmdb_id) || tmdb_id <= 0) throw new Error(`código do TMDB inválido: ${tmdb_id}`);

  const lista = tipo === 'tv' ? 'series' : 'filmes';
  const cat = dados.categorias[lista].find(c => c.key === categoria);
  if (!cat) throw new Error(`categoria desconhecida: ${categoria}`);
  const repetido = dados[lista].find(o => o.tmdb_id === tmdb_id);
  if (repetido) throw new Error(`${repetido.title} já está no site`);

  const i = await fontes.tmdb(`/${tipo}/${tmdb_id}`, { language: 'pt-BR', append_to_response: 'external_ids,watch/providers' });
  const ano = Number((i.release_date || i.first_air_date || '').slice(0, 4));
  let title = (i.title || i.name || '').trim();
  if (!title || !ano) throw new Error('o TMDB não informa título ou ano');
  // Sinopse em branco no formulário: vale a do TMDB.
  const sinopse = (String(pedido.sinopse ?? '').trim() || i.overview || '').replace(/\s+/g, ' ').trim();
  if (!sinopse || sinopse.includes('<')) throw new Error('sem sinopse em português no TMDB: escreva uma no formulário, sem o sinal "<"');
  const usado = t => dados[lista].some(o => o.title.toLowerCase() === t.toLowerCase());
  if (usado(title)) title += ` (${ano})`; // os favoritos usam o título como chave
  if (usado(title)) throw new Error(`já existe outro título chamado ${title}`);

  const imdb_id = i.external_ids.imdb_id || null;
  const n = imdb_id && (await fontes.notasImdb(new Set([imdb_id]))).get(imdb_id);
  const obra = {
    title, rating: n && n.votos >= MIN_VOTOS ? n.nota : null, cat: cat.key, catLabel: cat.label, accent: cat.accent,
    synopsis: sinopse, streaming: plataforma(null, i['watch/providers'].results.BR),
  };
  if (tipo === 'tv') {
    const visto = exibido(i);
    if (!visto) throw new Error(`${title} ainda não estreou, segundo o TMDB`);
    Object.assign(obra, visto, { tmdb_id, imdb_id, situacao: situacao(i) });
  } else {
    if (!i.runtime) throw new Error(`o TMDB ainda não informa a duração de ${title}`);
    const en = await fontes.tmdb(`/movie/${tmdb_id}`, { language: 'en-US' });
    const vitorias = await fontes.oscars({ imdb_id, titulos: [en.title, i.original_title], ano })
      .catch(e => { console.log(`AVISO Oscars não confirmados (${e.message})`); return null; });
    Object.assign(obra, { year: ano, duration: i.runtime, oscars: vitorias, tmdb_id, imdb_id });
  }
  dados[lista].push(obra);
  recalcular(dados.categorias, dados);
  return obra;
}

async function main() {
  const dados = { series: ler('series'), filmes: ler('filmes'), categorias: ler('categorias') };
  const obra = await incluir(JSON.parse(process.env.PEDIDO || '{}'), dados, { tmdb, notasImdb, oscars });
  const simular = process.argv.includes('--simular');
  console.log(simular ? 'SIMULAÇÃO, nada foi gravado:' : 'Incluído:', obra);
  if (!simular) gravar(dados);
}

if (require.main === module) {
  // ::error:: faz o motivo aparecer no resumo da execução no GitHub
  main().catch(e => { console.error(`::error::Título não incluído: ${e.message}`); process.exitCode = 1; });
}

module.exports = { incluir };
