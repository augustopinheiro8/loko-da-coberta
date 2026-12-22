// Pauta do dia: escolhe as peças (1 feed + stories) só com dados da base.
const { SAIU } = require('../regras');
const { artigo, nota } = require('./modelos');

const MINIMO_LISTA = 7.5;
const MINIMO_DICA = 8;
const DIAS_SEM_REPETIR = 60;
const MAX_SINOPSE = 200; // cerca de 30 palavras por card (spec, seção 6)
const CREDITO = 'Imagens: TMDB. Notas: IMDb. Onde assistir: JustWatch.';
const SITE = 'Mais dicas: lokodacoberta.com.br';

const DIA_MS = 864e5;
const diasEntre = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DIA_MS);
const cena = b => `https://image.tmdb.org/t/p/w1280${b}`;

// opcoes.feed = 'lista' força a reserva da cascata (quando o formato do dia falhou no render)
function pautaDoDia(dados, hoje, historico = { obras: {}, listas: {} }, opcoes = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(hoje) || Number.isNaN(Date.parse(hoje))) throw new Error('dia inválido: ' + hoje);
  const semana = new Date(hoje + 'T12:00:00Z').getUTCDay(); // 0 = domingo
  const giro = diasEntre('2026-01-01', hoje); // muda a escolha a cada dia sem precisar de registro
  const usadas = new Set();
  const logo = plat => dados.vitrine.logos?.[plat] ? `https://image.tmdb.org/t/p/w92${dados.vitrine.logos[plat]}` : null;
  const recente = data => data && diasEntre(data, hoje) < DIAS_SEM_REPETIR;

  const todas = [
    ...dados.filmes.map(obra => ({ obra, tipo: 'movie' })),
    ...dados.series.map(obra => ({ obra, tipo: 'tv' })),
  ].map(c => ({ ...c, chave: `${c.tipo}/${c.obra.tmdb_id}`, b: dados.midia[`${c.tipo}/${c.obra.tmdb_id}`]?.b }))
    .filter(c => c.b && c.obra.synopsis && c.obra.synopsis.length <= MAX_SINOPSE && c.obra.streaming && c.obra.streaming !== SAIU && typeof c.obra.rating === 'number');
  const livres = minimo => todas.filter(c => c.obra.rating >= minimo && !usadas.has(c.chave) && !recente(historico.obras[c.chave]));
  const porNota = (x, y) => y.obra.rating - x.obra.rating || x.obra.tmdb_id - y.obra.tmdb_id;
  const usar = cs => cs.forEach(c => usadas.add(c.chave));
  const linha = (c, i) => `${i + 1}. ${c.obra.title}${c.obra.year ? ` (${c.obra.year})` : ''}, IMDb ${nota(c.obra.rating)}`;
  const legenda = (titulo, cs) => [titulo, '', ...cs.map(linha), '', SITE, CREDITO].join('\n');
  const item = (c, numero) => ({ modelo: 'itemObra', args: { obra: c.obra, numero, imagem: cena(c.b), logo: logo(c.obra.streaming), tipo: c.tipo } });

  function lista() {
    const combos = new Map();
    for (const c of livres(MINIMO_LISTA)) {
      const k = `${c.tipo}|${c.obra.cat}|${c.obra.streaming}`;
      if (!combos.has(k)) combos.set(k, []);
      combos.get(k).push(c);
    }
    const ok = [...combos.keys()].filter(k => combos.get(k).length >= 5 && !recente(historico.listas[k])).sort();
    if (!ok.length) return null;
    const k = ok[giro % ok.length];
    const cs = combos.get(k).sort(porNota).slice(0, 5);
    const { tipo, obra } = cs[0];
    const titulo = `${obra.catLabel}: 5 ${tipo === 'tv' ? 'séries' : 'filmes'} nota 7,5+ ${artigo(obra.streaming)} ${obra.streaming}`;
    usar(cs);
    return {
      formato: 'lista', combo: k, obras: cs.map(c => c.chave), legenda: legenda(titulo, cs),
      slides: [{ modelo: 'capaLista', args: { titulo, minimo: MINIMO_LISTA, plat: obra.streaming, logo: logo(obra.streaming), imagem: cena(cs[0].b), tipoLabel: 'Lista da semana' } },
        ...cs.map((c, i) => item(c, i + 1)), { modelo: 'fechamento', args: {} }],
    };
  }

  function fimDeSemana() {
    const pool = livres(MINIMO_DICA).sort((x, y) => x.chave.localeCompare(y.chave));
    if (pool.length < 4) return null;
    const roda = [...pool.slice(giro % pool.length), ...pool.slice(0, giro % pool.length)];
    const cs = [];
    for (const c of roda) if (cs.length < 4 && !cs.some(x => x.obra.streaming === c.obra.streaming)) cs.push(c);
    for (const c of roda) if (cs.length < 4 && !cs.includes(c)) cs.push(c); // poucas plataformas: completa
    const titulo = '4 dicas pro fim de semana';
    usar(cs);
    return {
      formato: 'fimdesemana', obras: cs.map(c => c.chave), legenda: legenda(titulo, cs),
      slides: [{ modelo: 'capaLista', args: { titulo, minimo: null, plat: null, logo: null, imagem: cena(cs[0].b), tipoLabel: 'Pro fim de semana' } },
        ...cs.map((c, i) => item(c, i + 1)), { modelo: 'fechamento', args: {} }],
    };
  }

  // Estreias de outra semana (busca do dia falhou e ficou a antiga) não saem: fail closed
  const est = dados.vitrine.estreias && hoje >= dados.vitrine.estreias.de && hoje <= dados.vitrine.estreias.ate ? dados.vitrine.estreias : null;
  const estreias = est ? [...(est.movie || []).map(e => ({ ...e, tipo: 'movie' })), ...(est.tv || []).map(e => ({ ...e, tipo: 'tv' }))]
    .filter(e => e.b && e.sin && e.sin.length <= MAX_SINOPSE).sort((x, y) => x.data.localeCompare(y.data)) : [];

  function feedEstreias() {
    if (estreias.length < 3) return null;
    const es = estreias.slice(0, 5);
    const titulo = `Estreias da semana`;
    return {
      formato: 'estreias', obras: es.map(e => `${e.tipo}/${e.id}`),
      legenda: [titulo, '', ...es.map((e, i) => `${i + 1}. ${e.t}, ${e.data.slice(8, 10)}/${e.data.slice(5, 7)}, ${e.onde}`), '', SITE, CREDITO].join('\n'),
      slides: [{ modelo: 'capaEstreias', args: { de: est.de, ate: est.ate, imagem: cena(es[0].b) } },
        ...es.map(e => ({ modelo: 'itemEstreia', args: { e, imagem: cena(e.b) } })), { modelo: 'fechamento', args: {} }],
    };
  }

  const pecas = [];
  const story = (formato, slide, obras, titulo) => pecas.push({ formato, lugar: 'story', obras, slides: [slide], legenda: [titulo, SITE, CREDITO].join('\n') });

  // Trocas primeiro: são notícia do dia e não podem ser tomadas pelo feed
  const trocas = (dados.robo.trocas || []).filter(t => diasEntre(t.dia, hoje) <= 1)
    .map(t => ({ t, c: todas.find(c => c.chave === t.chave && c.obra.streaming === t.para) }))
    .filter(x => x.c && !usadas.has(x.c.chave)).slice(0, 2);
  usar(trocas.map(x => x.c));

  const feed = opcoes.feed === 'lista' ? lista() : (semana === 4 && feedEstreias()) || (semana === 5 && fimDeSemana()) || lista();
  if (feed) pecas.push({ ...feed, lugar: 'feed' });

  for (const tipo of ['movie', 'tv']) {
    const pool = livres(MINIMO_DICA).filter(c => c.tipo === tipo).sort((x, y) => x.chave.localeCompare(y.chave));
    if (!pool.length) continue;
    const c = pool[giro % pool.length];
    usar([c]);
    story('dica', { modelo: 'storyObra', args: { obra: c.obra, imagem: cena(c.b), logo: logo(c.obra.streaming), tipo, rotulo: 'Dica de hoje' } }, [c.chave], `Dica de hoje: ${c.obra.title}`);
  }
  for (const { t, c } of trocas) {
    story('troca', { modelo: 'storyTroca', args: { obra: c.obra, de: t.de, para: t.para, logoPara: logo(t.para), imagem: cena(c.b) } }, [c.chave], `${c.obra.title} mudou de casa`);
  }
  if (semana === 4 && estreias.length) {
    story('estreias', { modelo: 'storyEstreias', args: { itens: estreias.slice(0, 3), imagem: cena(estreias[0].b) } }, estreias.slice(0, 3).map(e => `${e.tipo}/${e.id}`), 'Estreias da semana');
  }
  return pecas.map((p, i) => ({ id: `${hoje}-${p.lugar}-${i + 1}`, ...p }));
}

module.exports = { pautaDoDia };
