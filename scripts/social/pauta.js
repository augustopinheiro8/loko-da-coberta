// Pauta do dia: escolhe as peças (1 feed + stories) só com dados da base.
const { createHash } = require('crypto');
const { SAIU } = require('../regras');
const { artigo } = require('./modelos');

const MINIMO_LISTA = 7.5;
const MINIMO_DICA = 8;
const MINIMO_COLECAO = 7;
const DIAS_SEM_REPETIR = 60;
const DIAS_SEM_REPETIR_CATEGORIA = 5;
const MAX_PECAS = 5; // por dia, contando o feed
const MAX_SINOPSE = 200; // cerca de 30 palavras por card (spec, seção 6)
const CREDITO = 'Fontes: TMDB, IMDb e JustWatch.';
const SITE = 'Mais dicas: lokodacoberta.com.br';

const DIA_MS = 864e5;
const diasEntre = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DIA_MS);
// 'ficção' (filmes) e 'ficcao' (séries) são a mesma categoria; o público também vê estas como um tema só
const TEMA = { policial: 'crimes', assassinos: 'crimes', mafia: 'crimes', mafia_gangsteres: 'crimes' };
const categoria = cat => { const c = cat.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); return TEMA[c] || c; };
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
  const linha = (c, i) => `${i + 1}. ${c.obra.title}`;
  const legenda = (titulo, cs) => [titulo, '', ...cs.map(linha), '', SITE, CREDITO].join('\n');
  const item = (c, numero) => ({ modelo: 'itemObra', args: { obra: c.obra, numero, imagem: cena(c.b), logo: logo(c.obra.streaming), tipo: c.tipo } });

  function lista() {
    const agrupar = plat => {
      const combos = new Map();
      for (const c of livres(MINIMO_LISTA)) {
        const k = `${c.tipo}|${c.obra.cat}|${plat(c)}`;
        if (!combos.has(k)) combos.set(k, []);
        combos.get(k).push(c);
      }
      return new Map([...combos].filter(([k, cs]) => cs.length >= 5 && !recente(historico.listas[k])));
    };
    // Acabaram as listas de um streaming só: vale a categoria em qualquer streaming
    let combos = agrupar(c => c.obra.streaming);
    if (!combos.size) combos = agrupar(() => 'todos');
    if (!combos.size) return null;
    const ok = [...combos.keys()].sort();
    // Gira primeiro a categoria e depois a combinação: dias seguidos nunca ficam na mesma categoria
    const catDe = k => categoria(k.split('|')[1]);
    const recentes = new Set(Object.entries(historico.listas).filter(([, dia]) => diasEntre(dia, hoje) < DIAS_SEM_REPETIR_CATEGORIA).map(([k]) => catDe(k)));
    const todasCats = [...new Set(ok.map(catDe))].sort();
    const novas = todasCats.filter(c => !recentes.has(c));
    const cats = novas.length ? novas : todasCats;
    const daCat = ok.filter(k => catDe(k) === cats[giro % cats.length]);
    const k = daCat[Math.floor(giro / cats.length) % daCat.length];
    const cs = combos.get(k).sort(porNota).slice(0, 5);
    const { tipo, obra } = cs[0];
    const plat = k.endsWith('|todos') ? null : obra.streaming;
    const titulo = `${obra.catLabel}: 5 ${tipo === 'tv' ? 'séries' : 'filmes'} nota 7,5+${plat ? ` ${artigo(plat)} ${plat}` : ''}`;
    usar(cs);
    return {
      formato: 'lista', combo: k, obras: cs.map(c => c.chave), legenda: legenda(titulo, cs),
      slides: [{ modelo: 'capaLista', args: { titulo, minimo: MINIMO_LISTA, plat, logo: plat && logo(plat), imagem: cena(cs[0].b), tipoLabel: 'Lista da semana' } },
        ...cs.map((c, i) => item(c, i + 1)), { modelo: 'fechamento', args: {} }],
    };
  }

  // Embate de personagens: só tema aprovado, uma vez, e só com todas as obras ainda na base e num streaming
  function personagens() {
    for (const t of dados.temas || []) {
      const combo = `tema|${t.id}`;
      if (!t.aprovado || historico.listas[combo]) continue;
      const cs = t.personagens.map(p => {
        const [tipo, id] = p.chave.split('/');
        const obra = dados[tipo === 'tv' ? 'series' : 'filmes'].find(o => String(o.tmdb_id) === id);
        return { ...p, obra };
      });
      if (cs.some(c => usadas.has(c.chave) || !c.obra?.streaming || c.obra.streaming === SAIU || typeof c.obra.rating !== 'number')) continue;
      usar(cs);
      return {
        formato: 'personagens', combo, obras: cs.map(c => c.chave),
        legenda: [t.pergunta, '', ...cs.map((c, i) => `${i + 1}. ${c.nome} (${c.obra.title})`), '', 'Comente o número de quem você escolheu.', '', SITE, CREDITO].join('\n'),
        slides: [{ modelo: 'capaPersonagens', args: { pergunta: t.pergunta, personagens: cs.map(c => ({ nome: c.nome, titulo: c.obra.title, foto: c.capa })) } },
          ...cs.map((c, i) => ({ modelo: 'itemPersonagem', args: { obra: c.obra, numero: i + 1, nome: c.nome, textos: c.textos.map((x, j) => [t.rotulos[j], x]), foto: c.foto, logo: logo(c.obra.streaming) } })),
          { modelo: 'fechoPersonagens', args: { final: t.final } }],
      };
    }
    return null;
  }

  // Coleção de um diretor, ator ou autor: as que nunca saíram primeiro, depois a mais antiga
  function colecao() {
    const vez = t => historico.listas[`colecao|${t.id}`] || '';
    for (const t of [...(dados.colecoes || [])].sort((x, y) => vez(x).localeCompare(vez(y)))) {
      if (recente(vez(t))) continue;
      const cs = livres(MINIMO_COLECAO).filter(c => t.obras.includes(c.chave)).sort(porNota).slice(0, 4);
      if (cs.length < 4) continue;
      usar(cs);
      return {
        formato: 'colecao', combo: `colecao|${t.id}`, obras: cs.map(c => c.chave),
        legenda: [t.titulo, '', ...cs.map(linha), '', 'Qual você assiste primeiro? Comente o número.', '', SITE, CREDITO].join('\n'),
        slides: [{ modelo: 'capaColecao', args: { titulo: t.titulo, pessoa: t.foto, imagens: cs.map(c => cena(c.b)) } },
          ...cs.map((c, i) => item(c, i + 1)), { modelo: 'fechoPersonagens', args: { final: 'Qual você assiste primeiro?', pedido: 'Comente o número' } }],
      };
    }
    return null;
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

  // Sem documentários: muitos são de crimes reais, e "qual você assiste primeiro?" não cabe.
  // Dia par: mesma categoria. Dia ímpar: duas obras de categorias diferentes. Filme e série podem se enfrentar.
  function embate() {
    const sorte = c => createHash('sha256').update(hoje + c.chave).digest('hex');
    const pool = livres(MINIMO_DICA).filter(c => c.obra.cat !== 'documentarios').map(c => ({ ...c, sorte: sorte(c) })).sort((x, y) => x.sorte.localeCompare(y.sorte));
    const mesma = giro % 2 === 0;
    for (const a of pool) {
      const b = pool.find(c => c !== a && c.obra.title !== a.obra.title && (categoria(c.obra.cat) === categoria(a.obra.cat)) === mesma);
      if (b) return [a, b];
    }
    return null;
  }

  const pecas = [];
  const story = (formato, slide, obras, titulo) => pecas.push({ formato, lugar: 'story', obras, slides: [slide], legenda: [titulo, SITE, CREDITO].join('\n') });

  // Trocas primeiro: são notícia do dia e não podem ser tomadas pelo feed
  const trocas = (dados.robo.trocas || []).filter(t => diasEntre(t.dia, hoje) <= 1 && !(historico.obras[t.chave] >= t.dia)) // já saiu desde a troca
    .map(t => ({ t, c: todas.find(c => c.chave === t.chave && c.obra.streaming === t.para) }))
    .filter(x => x.c && !usadas.has(x.c.chave)).slice(0, 2);
  usar(trocas.map(x => x.c));

  const feed = opcoes.feed === 'lista' ? lista() : (semana === 2 && personagens()) || (semana === 4 && feedEstreias()) || (semana === 5 && fimDeSemana()) || (semana === 6 && colecao()) || lista();
  if (feed) pecas.push({ ...feed, lugar: 'feed' });

  const temEstreias = semana === 4 && estreias.length > 0;
  const reservadas = trocas.length + (temEstreias ? 1 : 0); // notícia do dia tem prioridade sobre dica e embate
  const cabe = () => pecas.length + reservadas < MAX_PECAS;
  for (const tipo of ['movie', 'tv']) {
    if (!cabe()) break;
    const pool = livres(MINIMO_DICA).filter(c => c.tipo === tipo).sort((x, y) => x.chave.localeCompare(y.chave));
    if (!pool.length) continue;
    const c = pool[giro % pool.length];
    usar([c]);
    story('dica', { modelo: 'storyObra', args: { obra: c.obra, imagem: cena(c.b), logo: logo(c.obra.streaming), tipo, rotulo: 'Dica de hoje' } }, [c.chave], `Dica de hoje: ${c.obra.title}`);
  }
  const par = cabe() && embate();
  if (par) {
    usar(par);
    story('embate', { modelo: 'storyEmbate', args: { lados: par.map(c => ({ obra: c.obra, tipo: c.tipo, imagem: cena(c.b), logo: logo(c.obra.streaming) })) } },
      par.map(c => c.chave), `Embate: ${par[0].obra.title} x ${par[1].obra.title}`);
  }
  for (const { t, c } of trocas) {
    story('troca', { modelo: 'storyTroca', args: { obra: c.obra, de: t.de, para: t.para, logoPara: logo(t.para), imagem: cena(c.b) } }, [c.chave], `${c.obra.title} mudou de casa`);
  }
  if (temEstreias) {
    story('estreias', { modelo: 'storyEstreias', args: { itens: estreias.slice(0, 3), imagem: cena(estreias[0].b) } }, estreias.slice(0, 3).map(e => `${e.tipo}/${e.id}`), 'Estreias da semana');
  }
  return pecas.map((p, i) => ({ id: `${hoje}-${p.lugar}-${i + 1}`, ...p }));
}

module.exports = { pautaDoDia };
