// Gera os cards do dia em social/saida/<dia>/ (JPEG + relatorio.json). Não publica nada.
// Uso: node --env-file-if-exists=.env scripts/social/gerar.js [--dia AAAA-MM-DD]
const fs = require('fs');
const path = require('path');
const { pautaDoDia } = require('./pauta');
const { SLIDES, pagina } = require('./modelos');
const { abrirChrome } = require('./render');
const { tmdb } = require('../fontes');
const { ler, lerSeHouver } = require('../dados');
const { plataforma } = require('../regras');
const { diferentes } = require('../noticias/carrossel');

const TAMANHO = { feed: [1080, 1350], story: [1080, 1920] };

// Outra cena da mesma obra, sem texto; null quando o TMDB só tem a que já usamos
async function outraCena(chave, atual) {
  const { backdrops } = await tmdb(`/${chave}/images`, { include_image_language: 'null' });
  const b = backdrops.find(x => !x.iso_639_1 && x.width >= 1280 && !atual.endsWith(x.file_path));
  return b ? `https://image.tmdb.org/t/p/w1280${b.file_path}` : null;
}

// Capa do carrossel não repete a foto de um item: usa outra cena da primeira obra que tiver.
// Sem nenhuma, a peça sai como está
async function variarCapa(peca, buscar) {
  const [capa, ...resto] = peca.slides;
  if (!resto.some(s => s.args.imagem && s.args.imagem === capa.args.imagem)) return peca;
  try {
    for (const [i, chave] of peca.obras.entries()) {
      const imagem = await buscar(chave, resto[i].args.imagem);
      if (imagem) return { ...peca, slides: [{ ...capa, args: { ...capa.args, imagem } }, ...resto] };
    }
    return peca;
  } catch (e) {
    console.warn(`AVISO: capa de ${peca.id} repete a foto do item 1 (${e.message})`);
    return peca;
  }
}

// Segunda cena da obra para a base do story, que não seja a mesma arte com outro corte
async function cenaDeBaixo(chave, atual, nav) {
  const { backdrops } = await tmdb(`/${chave}/images`, { include_image_language: 'null' });
  const outras = backdrops.filter(b => !b.iso_639_1 && b.width >= 1280 && !atual.endsWith(b.file_path)).slice(0, 7).map(b => `https://image.tmdb.org/t/p/w1280${b.file_path}`);
  const urls = [atual, ...outras];
  return diferentes(urls, await nav.cores(urls.map(u => u.replace('/w1280/', '/w300/')))).find(u => u !== atual) || null;
}

// Sem segunda cena, o story sai no formato antigo
async function comBase(peca, nav, buscar) {
  const [s] = peca.slides;
  if (!['storyObra', 'storyTroca'].includes(s.modelo)) return peca;
  try {
    const base = await buscar(peca.obras[0], s.args.imagem, nav);
    return base ? { ...peca, slides: [{ ...s, args: { ...s.args, base } }] } : peca;
  } catch (e) {
    console.warn(`AVISO: ${peca.id} sem a cena de baixo (${e.message})`);
    return peca;
  }
}

// Texto que não coube com a cena de baixo: tira a sinopse e, por último, volta ao formato antigo
async function renderizarStory(peca, nav, pasta) {
  const [s] = peca.slides;
  let r = await renderizar(peca, nav, pasta);
  for (const muda of s.args.base ? [{ semSinopse: true }, { base: null }] : []) {
    if (!r.ok) r = await renderizar({ ...peca, slides: [{ ...s, args: { ...s.args, ...muda } }] }, nav, pasta);
  }
  return r;
}

// Só vale "está no X" se o TMDB mostra o X hoje no Brasil. Sem registro, sem resposta ou serviço desconhecido: não.
// plataforma() devolve a atual quando não sabe; a segunda chamada, com um nome que não existe, separa "não sei" de "sim"
async function streamingConfirmado(chave, atual, consultar = tmdb) {
  try {
    const br = (await consultar(`/${chave}/watch/providers`)).results?.BR;
    return plataforma(atual, br) === atual && plataforma('?', br) !== '?';
  } catch (e) {
    console.warn(`AVISO: streaming de ${chave} não conferido (${e.message})`);
    return false;
  }
}

// Pauta só com streaming confirmado: tira as obras que falharam e monta de novo até fechar
async function pautaConferida(dados, dia, historico, opcoes, confirma, vetadas) {
  const conferidas = new Set();
  const livre = tipo => o => !vetadas.has(`${tipo}/${o.tmdb_id}`);
  const streaming = Object.fromEntries([...dados.filmes.map(o => ['movie', o]), ...dados.series.map(o => ['tv', o])]
    .map(([tipo, o]) => [`${tipo}/${o.tmdb_id}`, o.streaming]));
  for (let volta = 0; volta < 60; volta++) {
    const pauta = pautaDoDia({ ...dados, filmes: dados.filmes.filter(livre('movie')), series: dados.series.filter(livre('tv')) }, dia, historico, opcoes);
    // Estreias vêm da busca do dia e os mais vistos são da própria Netflix: não dependem da base
    const novas = [...new Set(pauta.filter(p => !['estreias', 'vistos'].includes(p.formato)).flatMap(p => p.obras))].filter(c => !conferidas.has(c));
    if (!novas.length) return pauta;
    await Promise.all(novas.map(async c => { conferidas.add(c); if (!await confirma(c, streaming[c])) vetadas.add(c); }));
    if (!volta && novas.length > 2 && novas.every(c => vetadas.has(c))) break; // nenhuma na primeira volta: é a fonte, não as obras
  }
  throw new Error('não deu para conferir o streaming das obras do dia (TMDB fora do ar?)');
}

async function renderizar(peca, nav, pasta) {
  const [largura, altura] = TAMANHO[peca.lugar];
  const arquivos = [], problemas = [];
  for (const [n, s] of peca.slides.entries()) {
    const r = await nav.capturar(pagina(SLIDES[s.modelo](s.args), largura, altura), { largura, altura });
    if (!r.ok) { problemas.push(...r.problemas.map(p => `slide ${n + 1}: ${p}`)); break; }
    const nome = `${peca.id}-${n + 1}.jpg`;
    fs.writeFileSync(path.join(pasta, nome), r.jpeg);
    arquivos.push(nome);
  }
  // Peça pela metade não sai
  if (problemas.length) arquivos.splice(0).forEach(a => fs.rmSync(path.join(pasta, a)));
  return { id: peca.id, formato: peca.formato, lugar: peca.lugar, ok: !problemas.length, arquivos, problemas, legenda: peca.legenda, obras: peca.obras, combo: peca.combo };
}

async function gerarDia({ dados, dia, historico, nav, pasta, buscarCena = outraCena, buscarBase = cenaDeBaixo, confirma = streamingConfirmado }) {
  const vetadas = new Set();
  const pauta = await pautaConferida(dados, dia, historico, {}, confirma, vetadas); // valida o dia antes de criar a pasta
  fs.mkdirSync(pasta, { recursive: true });
  const pecas = [];
  for (const p of pauta) pecas.push(p.lugar === 'story' ? await renderizarStory(await comBase(p, nav, buscarBase), nav, pasta) : await renderizar(await variarCapa(p, buscarCena), nav, pasta));

  // Cascata do spec: formato do dia -> Lista (sem as obras que falharam) -> nada
  let feedFalhou = false;
  const feed = pecas.find(p => p.lugar === 'feed');
  if (!feed || !feed.ok) {
    const fora = Object.fromEntries((feed?.obras || []).map(o => [o, dia]));
    const usadasHoje = Object.fromEntries(pecas.filter(p => p.lugar === 'story').flatMap(p => p.obras).map(o => [o, dia]));
    const reserva = (await pautaConferida(dados, dia, { ...historico, obras: { ...historico.obras, ...fora, ...usadasHoje } }, { feed: 'lista' }, confirma, vetadas))
      .find(p => p.lugar === 'feed');
    const r = reserva && await renderizar(await variarCapa({ ...reserva, id: `${dia}-feed-reserva` }, buscarCena), nav, pasta);
    if (r) pecas.push(r);
    feedFalhou = !r || !r.ok;
  }
  const relatorio = { dia, feedFalhou, vetadas: [...vetadas], pecas };
  fs.writeFileSync(path.join(pasta, 'relatorio.json'), JSON.stringify(relatorio, null, 1) + '\n');
  return relatorio;
}

async function main() {
  const i = process.argv.indexOf('--dia');
  const dia = i > 0 ? process.argv[i + 1] : new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  // Alguns títulos da base têm erro de digitação; trocar lá quebraria os favoritos do site, então o card corrige aqui
  const titulos = require('../../social/titulos.json');
  const certo = (tipo, lista) => lista.map(o => ({ ...o, title: titulos[`${tipo}/${o.tmdb_id}`] || o.title }));
  const dados = { filmes: certo('movie', ler('filmes')), series: certo('tv', ler('series')), midia: ler('midia'), vitrine: ler('vitrine'), robo: ler('robo'),
    temas: require('../../social/temas.json'), colecoes: require('../../social/colecoes.json'), gostou: require('../../social/gostou.json'), vistos: require('../../social/vistos.json') };
  // "Digital" = ontem o TMDB ainda não sabia o serviço; no dia do card já pode saber
  await Promise.all((dados.vitrine.estreias?.movie || []).filter(e => e.onde === 'Digital').map(async e => {
    try { e.onde = plataforma(null, (await tmdb(`/movie/${e.id}/watch/providers`)).results?.BR) || 'Digital'; } catch { /* fica Digital */ }
  }));
  const historico = lerSeHouver('posts', { obras: {}, listas: {} });
  const pasta = path.join(__dirname, '..', '..', 'social', 'saida', dia);
  const nav = await abrirChrome();
  try {
    const r = await gerarDia({ dados, dia, historico, nav, pasta });
    for (const p of r.pecas) console.log(`${p.ok ? 'OK    ' : 'PULADA'} ${p.lugar} ${p.formato} ${p.ok ? p.arquivos.length + ' slides' : p.problemas.join('; ')}`);
    if (r.vetadas.length) console.log(`Sem confirmação de streaming hoje: ${r.vetadas.join(', ')}`);
    if (r.feedFalhou) throw new Error('AVISO: o dia ficou sem post no feed (formato do dia e lista de reserva falharam)');
  } finally {
    await nav.fechar();
  }
}

if (require.main === module) {
  main().catch(e => { console.error(`::error::${e.message}`); process.exitCode = 1; });
}

module.exports = { gerarDia, comBase, renderizarStory, cenaDeBaixo, variarCapa, outraCena, pautaConferida, streamingConfirmado };
