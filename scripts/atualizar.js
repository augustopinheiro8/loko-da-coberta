// Rodada diária. Uso: node --env-file-if-exists=.env scripts/atualizar.js [--simular] [--aceitar-perdas]
const { tmdb, notasImdb, emParalelo } = require('./fontes');
const { completar, baixarLista, naWikidata } = require('./oscars');
const { ler, gravar, recalcular } = require('./dados');
const { SAIU, PLATAFORMAS, EXTRAS, exibido, situacao, plataforma, confirmar } = require('./regras');

const LIMITE = 0.10; // acima disso o problema provavelmente é da fonte, não dos títulos
const LIMITE_SEM_BR = 0.20; // normal: cerca de 5%
const MIN_VOTOS = 100;

// Altera `dados` no lugar, exceto quando aborta (aí nada muda).
async function rodada(dados, fontes, hoje, { aceitarPerdas = false } = {}) {
  const mudancas = [];
  const avisos = [];
  const alvos = [
    ...dados.series.map(obra => ({ obra, tipo: 'tv' })),
    ...dados.filmes.map(obra => ({ obra, tipo: 'movie' })),
  ].filter(a => a.obra.tmdb_id);
  if (!alvos.length) return { abortou: 'nenhum título tem tmdb_id', mudancas, avisos };

  let falhas = 0;
  await emParalelo(alvos, 10, async a => {
    try {
      a.info = await fontes.tmdb(`/${a.tipo}/${a.obra.tmdb_id}`, { append_to_response: 'watch/providers' });
      if (!a.info['watch/providers'] || !a.info['watch/providers'].results) throw new Error('resposta sem provedores');
      a.br = a.info['watch/providers'].results.BR;
      a.streaming = plataforma(a.obra.streaming, a.br);
    } catch (e) {
      a.info = null;
      falhas++;
      avisos.push(`${a.obra.title}: não atualizado (${e.message})`);
    }
  });
  const lidos = alvos.filter(a => a.info);
  if (falhas > alvos.length * LIMITE) {
    return { abortou: `${falhas} de ${alvos.length} consultas falharam`, mudancas, avisos };
  }
  const semBR = lidos.filter(a => !a.br).length;
  if (semBR > lidos.length * LIMITE_SEM_BR) {
    return { abortou: `${semBR} de ${lidos.length} títulos vieram sem registro no Brasil`, mudancas, avisos };
  }
  const comPlataforma = lidos.filter(a => a.obra.streaming && a.obra.streaming !== SAIU);
  const perdas = comPlataforma.filter(a => a.streaming === SAIU
    && dados.robo.pendentes[`${a.tipo}/${a.obra.tmdb_id}`]?.valor !== SAIU); // pendente já passou por esta trava
  if (!aceitarPerdas && perdas.length > comPlataforma.length * LIMITE) {
    avisos.push(...perdas.map(a => `${a.obra.title}: perderia ${a.obra.streaming}`));
    return { abortou: `${perdas.length} de ${comPlataforma.length} títulos perderiam a plataforma`, mudancas, avisos };
  }

  let notas = new Map();
  try {
    notas = await fontes.notasImdb(new Set(alvos.map(a => a.obra.imdb_id).filter(Boolean)));
  } catch (e) {
    avisos.push(`Notas do IMDb não atualizadas (${e.message})`);
  }

  const mudar = (obra, campo, valor) => {
    if (obra[campo] === valor) return;
    mudancas.push(`${obra.title}: ${campo} ${obra[campo] ?? '(vazio)'} → ${valor ?? '(vazio)'}`);
    obra[campo] = valor;
  };
  const { pendentes } = dados.robo;
  const trocas = (dados.robo.trocas ??= []);
  const real = v => v != null && v !== SAIU;

  for (const { obra, tipo, info, br, streaming } of lidos) {
    const chave = `${tipo}/${obra.tmdb_id}`;
    if (streaming === obra.streaming) delete pendentes[chave];
    else if (obra.streaming === null || confirmar(pendentes, chave, streaming, hoje)) {
      if (real(obra.streaming) && real(streaming)) trocas.push({ chave, title: obra.title, de: obra.streaming, para: streaming, dia: hoje });
      mudar(obra, 'streaming', streaming);
    }

    const ofertas = ['flatrate', 'free', 'ads'].flatMap(t => (br && br[t]) || []).map(o => o.provider_name);
    if (!br && obra.streaming) avisos.push(`${obra.title}: sem registro no Brasil, mantido ${obra.streaming}`);
    if (ofertas.length && !ofertas.some(n => Object.hasOwn(PLATAFORMAS, n) || Object.hasOwn(EXTRAS, n))) {
      avisos.push(`${obra.title}: só em provedores fora do mapa (${[...new Set(ofertas)].join(', ')})`);
    }

    if (tipo === 'tv') {
      mudar(obra, 'situacao', situacao(info));
      const visto = exibido(info);
      if (visto && (visto.seasons < obra.seasons || visto.episodes < obra.episodes)) {
        avisos.push(`${obra.title}: TMDB indica menos (${visto.seasons} temp./${visto.episodes} ep.) que o site (${obra.seasons}/${obra.episodes})`);
      }
      if (visto) {
        mudar(obra, 'seasons', Math.max(visto.seasons, obra.seasons));
        mudar(obra, 'episodes', Math.max(visto.episodes, obra.episodes));
      }
    }
  }
  // As notas não dependem do TMDB, mas quem falhou lá fica intacto por inteiro.
  for (const { obra } of lidos) {
    const n = notas.get(obra.imdb_id);
    if (n && n.votos >= MIN_VOTOS) mudar(obra, 'rating', n.nota);
  }

  // "Mudou de casa" nos stories usa só as trocas recentes
  const limite = new Date(Date.parse(hoje) - 14 * 864e5).toISOString().slice(0, 10);
  dados.robo.trocas = trocas.filter(t => t.dia >= limite);
  recalcular(dados.categorias, dados);
  dados.robo.atualizado_em = hoje;
  return { abortou: null, mudancas, avisos };
}

async function main() {
  const simular = process.argv.includes('--simular');
  const dados = { series: ler('series'), filmes: ler('filmes'), categorias: ler('categorias'), robo: ler('robo') };
  const hoje = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const r = await rodada(dados, { tmdb, notasImdb }, hoje, { aceitarPerdas: process.argv.includes('--aceitar-perdas') });
  if (!r.abortou) {
    const faltavam = dados.filmes.filter(f => f.oscars === null);
    r.avisos.push(...await completar(dados.filmes, { tmdb, baixarLista, naWikidata }));
    r.mudancas.push(...faltavam.filter(f => f.oscars !== null).map(f => `${f.title}: oscars (vazio) → ${f.oscars}`));
  }
  console.log(`Rodada de ${hoje}${simular ? ' (simulação)' : ''}`);
  console.log(`\nMudanças: ${r.mudancas.length}`);
  r.mudancas.forEach(m => console.log(' ', m));
  const pend = Object.entries(dados.robo.pendentes);
  console.log(`\nAguardando segunda confirmação: ${pend.length}`);
  pend.forEach(([k, p]) => console.log(`  ${k}: ${p.valor} (desde ${p.desde})`));
  console.log(`\nAvisos: ${r.avisos.length}`);
  r.avisos.forEach(a => console.log(' ', a));
  if (r.abortou) throw new Error(`ABORTADO, nada foi gravado: ${r.abortou}`);
  if (!simular) gravar(dados);
}

if (require.main === module) {
  main().catch(e => { console.error(`\n${e.message}`); process.exitCode = 1; });
}

module.exports = { rodada };
