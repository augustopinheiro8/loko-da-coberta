// Regras do robô de notícias: manchete -> assunto + obra -> acontecimento. Sem rede e sem IA.
// A manchete só serve para descobrir o fato; o texto do card é nosso (frases.js) e os dados vêm do TMDB.

// Editora que proíbe uso comercial nos termos (PMC, conferido em 22/12/2026): não conta como fonte
const FORA = new Set(['deadline.com', 'variety.com', 'hollywoodreporter.com', 'tvline.com', 'indiewire.com', 'goldderby.com', 'rollingstone.com', 'billboard.com', 'vibe.com', 'sheknows.com', 'stylecaster.com', 'wwd.com', 'robbreport.com', 'artnews.com']);

// Lista, teoria, opinião e boato não são acontecimento
const RUIDO = /\b(rumou?r(s|ed)?|reportedly|could|might|should|would|wants?|speculation|theory|theories|predictions?|explained|recap|review|ranked|best|worst|easter eggs?|breakdown|everything we|how to watch|where to watch|what to know|summary|reacts?|reaction|fans?|video ?game|dlc|rumor(es)?|teorias?|palpites?|crítica|critica|resenha|melhores|onde assistir|sinopse|pode(m|ria)?|quer|deve|easter|entenda|explicad[oa]|jogo)\b|\?/i;
const TEMP = /\bseason (\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)\b|\b(\d{1,2})[ªa°]? temporada|\b(second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth) season\b|\b(primeira|segunda|terceira|quarta|quinta|sexta|sétima|oitava|nona|décima) temporada/i;
const NUMEROS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const ORDINAIS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
const ORDINAIS_PT = ['primeira', 'segunda', 'terceira', 'quarta', 'quinta', 'sexta', 'sétima', 'oitava', 'nona', 'décima'];

// Do mais específico para o mais solto: a manchete fica no primeiro que servir
const ASSUNTOS = [
  ['cancelada', /^(?!.*\b(screenings?|shows?|tour|event|premiere|sess(ão|ões)|evento)\b).*(\bcancel(l?ed|s)\b|\bcancelad[ao]\b|\bcancela\b)/i],
  ['renovada', /\brenew(ed|s)\b|\brenovad[ao]\b|\brenova\b/i],
  ['bilheteria', /(?:US)?\$ ?[\d.,]+ ?(?:billion|bilh)/i],
  ['elenco', /\bjoins? (the )?(cast|['"‘“]|.*\bcast\b)|\bcast as\b|\bto star in\b|\bentra (n|para )o elenco|\bconfirmad[oa] no elenco/i],
  ['data', /\brelease date\b|\bpremiere date\b|\bganha data\b|\bdata de estreia\b/i],
  ['trailer', /(?<!tractor[- ])\b(trailer|teaser)\b(?!\s+(park|hire|crash|truck))/i],
];

const aspas = t => t.replace(/[‘’´`]/g, "'").replace(/[“”«»]/g, '"').replace(/\s+/g, ' ').trim();

function assunto(titulo) {
  if (RUIDO.test(titulo)) return null;
  return ASSUNTOS.find(([, r]) => r.test(titulo))?.[0] || null;
}

function temporada(titulo) {
  const m = TEMP.exec(titulo);
  if (!m) return null;
  const palavra = (m[1] || m[2] || m[3] || m[4]).toLowerCase();
  if (/^\d+$/.test(palavra)) return Number(palavra);
  return Math.max(...[NUMEROS, ORDINAIS, ORDINAIS_PT].map(l => l.indexOf(palavra))) + 1;
}

// Bilhões inteiros já passados: "1.02 billion" -> 1. Milhões não viram notícia
function bilhoes(titulo) {
  const m = /\$ ?(\d+(?:[.,]\d+)?) ?(?:billion|bilh)/i.exec(titulo);
  return m ? Math.floor(Number(m[1].replace(',', '.'))) : null;
}

const escapar = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// indice: [{ chave, nomes: [..] , ... }]. Nome de uma palavra ("Lost", "Origem") é ambíguo: só entre aspas,
// ou abrindo a manchete antes de "|", ":" ou "Season N". Nome seguido de ": Subtítulo" é outra obra ("O Exorcista: Mártires").
// Com duas obras na manchete, vale a que aparece primeiro: a outra costuma ser só comparação
function criarBusca(indice) {
  const itens = [];
  for (const o of indice) {
    for (const nome of new Set(o.nomes.filter(Boolean).map(aspas))) {
      if (nome.length < 3) continue;
      const n = escapar(nome), curto = !/\s/.test(nome.replace(/^(the|a|an|o|os|as) /i, ''));
      const solto = new RegExp(curto ? `^${n}(?= ?\\|| Season \\d)` : `(?<![\\p{L}\\d])${n}(?![\\p{L}\\d]|: \\p{Lu})`, 'u');
      const entre = new RegExp(`(?<![\\p{L}\\d])['"]${n}(?:[:,.]? ?(?:Season|Part|Temporada) [\\w]+)?[,.:]?['"]`, 'iu');
      itens.push({ o, nome, minusculo: nome.toLowerCase(), solto, entre });
    }
  }
  itens.sort((a, b) => b.nome.length - a.nome.length || b.o.pop - a.o.pop); // "Duna: Parte Três" antes de "Duna"
  return titulo => {
    const t = aspas(titulo), baixo = t.toLowerCase();
    const filme = /\b(movie|film|filme)\b/i.test(t);
    let melhor = null;
    for (const i of itens) {
      if (!baixo.includes(i.minusculo) || (filme && i.o.chave.startsWith('tv/'))) continue;
      const m = i.entre.exec(t) || i.solto.exec(t);
      if (m && (!melhor || m.index < melhor.pos)) melhor = { pos: m.index, o: i.o };
    }
    return melhor?.o || null;
  };
}

const maisComum = valores => {
  const c = new Map();
  for (const v of valores) if (v !== null) c.set(v, (c.get(v) || 0) + 1);
  return [...c].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
};
const simples = t => aspas(t).split(/ [|–—-] /)[0].normalize('NFD').replace(/[^\p{L}\d]/gu, '').toLowerCase();

// Junta as manchetes do mesmo fato. `fontes` = sites com texto próprio: a mesma matéria repetida em 20 rádios vale 1
function agrupar(artigos, buscar) {
  const grupos = new Map();
  for (const a of artigos) {
    if (FORA.has(a.site)) continue;
    const tipo = assunto(a.titulo);
    const obra = tipo && buscar(a.titulo);
    if (!obra) continue;
    const id = `${tipo}|${obra.chave}`;
    if (!grupos.has(id)) grupos.set(id, { id, tipo, obra, artigos: [] });
    grupos.get(id).artigos.push(a);
  }
  return [...grupos.values()].map(g => {
    const vistos = new Set(), sites = new Set();
    for (const a of g.artigos) {
      const s = simples(a.titulo);
      if (!vistos.has(s) && !sites.has(a.site)) sites.add(a.site);
      vistos.add(s);
    }
    return { ...g, fontes: sites.size, temporada: maisComum(g.artigos.map(a => temporada(a.titulo))), bilhoes: maisComum(g.artigos.map(a => bilhoes(a.titulo))) };
  }).sort((a, b) => b.fontes - a.fontes);
}

module.exports = { assunto, temporada, bilhoes, criarBusca, agrupar };
