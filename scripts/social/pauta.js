// Pauta do dia: escolhe as peças (1 feed + stories) só com dados da base.
const { createHash } = require('crypto');
const { SAIU } = require('../regras');
const { artigo } = require('./modelos');

const MINIMO_LISTA = 7.5;
const MINIMO_DICA = 8;
const MAX_ITENS = 8; // com capa e fechamento dá 10, o limite do carrossel
const DIAS_SEM_REPETIR = 30; // obras e listas; com 60, a base acaba em 5 semanas
const DIAS_SEM_REPETIR_TEMA = 60; // coleções, parecidas e mais vistos
const DIAS_SEM_REPETIR_CATEGORIA = 5;
const MAX_PECAS = 5; // por dia, contando o feed
const ESTREIAS_COM_SLIDE = 8; // o Instagram aceita 10 imagens: capa, 8 estreias e o último slide
const MAX_SINOPSE = 200; // cerca de 30 palavras por card (spec, seção 6)
// Só as primeiras frases inteiras que cabem; null se nem a primeira cabe
const resumir = sin => {
  let r = '';
  for (const f of (sin || '').split(/(?<!\b(?:Srs?|Sras?|Drs?|Dras?|Jr|St|\p{Lu})\.)(?<=[.!?…]["”]?) +(?=["“]?\p{Lu})/u)) {
    if ((r + ' ' + f).trim().length > MAX_SINOPSE) break;
    r = (r + ' ' + f).trim();
  }
  return r || null;
};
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
  const recente = (data, dias = DIAS_SEM_REPETIR) => data && diasEntre(data, hoje) < dias;

  const todas = [
    ...dados.filmes.map(obra => ({ obra, tipo: 'movie' })),
    ...dados.series.map(obra => ({ obra, tipo: 'tv' })),
  ].map(c => ({ ...c, chave: `${c.tipo}/${c.obra.tmdb_id}`, b: dados.midia[`${c.tipo}/${c.obra.tmdb_id}`]?.b }))
    .filter(c => c.b && c.obra.synopsis && c.obra.synopsis.length <= MAX_SINOPSE && c.obra.streaming && c.obra.streaming !== SAIU && typeof c.obra.rating === 'number');
  // Sequência não sai em card: de cada franquia fica só o primeiro filme que temos na base
  const franquias = new Map(), sequencias = new Set();
  for (const o of [...dados.filmes].sort((x, y) => x.year - y.year || x.tmdb_id - y.tmdb_id)) {
    const chave = `movie/${o.tmdb_id}`, col = dados.midia[chave]?.col;
    if (!col) continue;
    if (franquias.has(col)) sequencias.add(chave); else franquias.set(col, chave);
  }
  const livres = minimo => todas.filter(c => c.obra.rating >= minimo && !sequencias.has(c.chave) && !usadas.has(c.chave) && !recente(historico.obras[c.chave]));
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

  // Temas prontos: os que nunca saíram primeiro, depois o mais antigo
  const daVez = (temas, combo) => {
    const vez = t => historico.listas[combo(t)] || '';
    return [...(temas || [])].sort((x, y) => vez(x).localeCompare(vez(y))).filter(t => !recente(vez(t), DIAS_SEM_REPETIR_TEMA));
  };
  // Aqui vale tudo o que temos do tema, mesmo que a obra já tenha saído em outro formato
  const doTema = chaves => chaves.map(k => todas.find(c => c.chave === k)).filter(c => c && !usadas.has(c.chave) && !sequencias.has(c.chave));

  // "Gostou de X?": parecidas escolhidas a dedo em social/gostou.json, na ordem de lá
  function gostou() {
    const combo = t => `gostou|${t.ref}`;
    for (const t of daVez(dados.gostou, combo)) {
      const [tipo, id] = t.ref.split('/');
      const ref = dados[tipo === 'tv' ? 'series' : 'filmes'].find(o => String(o.tmdb_id) === id);
      const b = dados.midia[t.ref]?.b;
      const cs = doTema(t.obras).slice(0, MAX_ITENS);
      if (!ref || !b || cs.length < 5) continue;
      usar(cs);
      const titulo = `Gostou de “${ref.title}”? ${cs.length} ${t.titulo}`;
      return {
        formato: 'gostou', combo: combo(t), obras: cs.map(c => c.chave),
        legenda: [titulo, '', ...cs.map(linha), '', 'Qual entra na sua lista? Comente o número.', '', SITE, CREDITO].join('\n'),
        slides: [{ modelo: 'capaLista', args: { titulo, minimo: null, plat: null, logo: null, imagem: cena(b), tipoLabel: tipo === 'tv' ? 'Séries parecidas' : 'Filmes parecidos' } },
          ...cs.map((c, i) => item(c, i + 1)), { modelo: 'fechoPersonagens', args: { final: 'Qual entra na sua lista?', pedido: 'Comente o número' } }],
      };
    }
    return null;
  }

  // Mais vistos: números do arquivo oficial da Netflix, conferidos em social/vistos.json; velho demais não sai
  function vistos() {
    const combo = t => `vistos|${t.id}`;
    const t = daVez(dados.vistos, combo).find(x => hoje <= x.ate);
    if (!t) return null;
    t.itens.forEach(x => usadas.add(x.chave));
    return {
      formato: 'vistos', combo: combo(t), obras: t.itens.map(x => x.chave),
      legenda: [t.titulo, '', ...t.itens.map((x, i) => `${i + 1}. ${x.t}`), '', 'Quantos você já viu? Comente.', '', SITE, 'Fontes: Netflix (visualizações nos primeiros 91 dias) e TMDB.'].join('\n'),
      slides: [{ modelo: 'capaLista', args: { titulo: t.titulo, minimo: null, plat: 'Netflix', logo: logo('Netflix'), imagem: cena(t.itens[0].b), tipoLabel: 'Mais vistos' } },
        ...t.itens.map((x, i) => ({ modelo: 'itemVisto', args: { x, numero: i + 1, imagem: cena(x.b) } })),
        { modelo: 'fechoPersonagens', args: { final: 'Quantos você já viu?', pedido: 'Comente aqui' } }],
    };
  }

  // Coleção de um diretor, ator ou autor, com todas as obras que temos
  function colecao() {
    for (const t of daVez(dados.colecoes, x => `colecao|${x.id}`)) {
      const cs = doTema(t.obras).sort(porNota).slice(0, MAX_ITENS);
      if (cs.length < 4) continue;
      usar(cs);
      const titulo = `${cs.length} ${t.titulo}`;
      return {
        formato: 'colecao', combo: `colecao|${t.id}`, obras: cs.map(c => c.chave),
        legenda: [titulo, '', ...cs.map(linha), '', 'Qual você assiste primeiro? Comente o número.', '', SITE, CREDITO].join('\n'),
        slides: [{ modelo: 'capaColecao', args: { titulo, pessoa: t.foto, imagens: cs.slice(0, 4).map(c => cena(c.b)) } },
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
  const porData = (x, y) => x.data.localeCompare(y.data);
  // Cada lista já vem da mais popular para a menos: o lugar nela decide quem ganha slide próprio
  const todasEstreias = est ? ['movie', 'tv'].flatMap(tipo => (est[tipo] || []).map((e, i) => ({ ...e, sin: resumir(e.sin), tipo, i }))).sort((x, y) => x.i - y.i) : [];
  const estreias = todasEstreias.filter(e => e.b && e.sin).slice(0, ESTREIAS_COM_SLIDE).sort(porData);
  const outrasEstreias = todasEstreias.filter(e => !estreias.includes(e)).sort(porData);

  function feedEstreias() {
    if (estreias.length < 3) return null;
    const es = estreias;
    const titulo = `Estreias da semana`;
    return {
      formato: 'estreias', obras: es.map(e => `${e.tipo}/${e.id}`),
      legenda: [titulo, '', ...[...es, ...outrasEstreias].map((e, i) => `${i + 1}. ${e.t}, ${e.data.slice(8, 10)}/${e.data.slice(5, 7)}, ${e.onde}`), '', SITE, CREDITO].join('\n'),
      slides: [{ modelo: 'capaEstreias', args: { de: est.de, ate: est.ate, imagem: cena(es[0].b) } },
        ...es.map(e => ({ modelo: 'itemEstreia', args: { e, imagem: cena(e.b) } })), outrasEstreias.length ? { modelo: 'restoEstreias', args: { itens: outrasEstreias } } : { modelo: 'fechamento', args: {} }],
    };
  }

  // Sem documentários: muitos são de crimes reais, e "qual você assiste primeiro?" não cabe.
  // Dia par: mesma categoria. Dia ímpar: duas obras de categorias diferentes. Sempre filme com filme ou série com série.
  function embate() {
    const sorte = c => createHash('sha256').update(hoje + c.chave).digest('hex');
    const pool = livres(MINIMO_DICA).filter(c => c.obra.cat !== 'documentarios').map(c => ({ ...c, sorte: sorte(c) })).sort((x, y) => x.sorte.localeCompare(y.sorte));
    const mesma = giro % 2 === 0;
    for (const a of pool) {
      const b = pool.find(c => c !== a && c.tipo === a.tipo && c.obra.title !== a.obra.title && (categoria(c.obra.cat) === categoria(a.obra.cat)) === mesma);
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

  const feed = opcoes.feed === 'lista' ? lista() : (semana === 0 && vistos()) || (semana === 2 && personagens()) || (semana === 3 && gostou()) || (semana === 4 && feedEstreias()) || (semana === 5 && fimDeSemana()) || (semana === 6 && colecao()) || lista();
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
    story('estreias', { modelo: 'storyEstreias', args: { itens: estreias.slice(0, 3), imagem: cena(estreias[0].b), base: estreias[1]?.b ? cena(estreias[1].b) : null } }, estreias.slice(0, 3).map(e => `${e.tipo}/${e.id}`), 'Estreias da semana');
  }
  return pecas.map((p, i) => ({ id: `${hoje}-${p.lugar}-${i + 1}`, ...p }));
}

module.exports = { pautaDoDia };
