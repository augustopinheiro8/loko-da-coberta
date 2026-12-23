// Indicados e vencedores: tabela da Wikipédia em inglês, ligada à base pelo imdb_id da Wikidata.
const { pegar } = require('../oscars');
const api = (host, p) => `https://${host}/w/api.php?${new URLSearchParams({ format: 'json', formatversion: '2', ...p })}`;

// [{ categoria, indicados: [{ pagina, venceu }] }]. Obra = link em itálico; vencedor = linha de primeiro nível em negrito
function lerCategorias(wikitexto) {
  const limpo = wikitexto.replace(/<ref[^>]*\/>|<ref[\s\S]*?<\/ref>/g, '').replace(/\{\{efn[\s\S]*?\}\}/g, '');
  return limpo.split(/\{\{Award category\|/i).slice(1).map(bloco => {
    const cabeca = /^[^|]*\|\s*(?:\[\[(?:[^\]|]*\|)?([^\]]+)\]\]|([^}]+))/.exec(bloco);
    const indicados = [];
    for (const linha of bloco.split(/\n\|[-}]|\n\| |\n==/)[0].split('\n').filter(l => l.startsWith('*'))) {
      const obra = /(?<!')(?:''|''''')\[\[([^\]|]+)/.exec(linha);
      if (obra) indicados.push({ pagina: obra[1].trim(), venceu: /^\* ?'''/.test(linha) });
    }
    return { categoria: (cabeca?.[1] || cabeca?.[2] || '').trim(), indicados };
  }).filter(c => c.categoria && c.indicados.length);
}

// Map página da Wikipédia -> imdb_id. Quem não tiver fica de fora
async function imdbDasPaginas(paginas) {
  const ids = new Map(), itens = new Map();
  for (let i = 0; i < paginas.length; i += 50) {
    const q = (await pegar(api('en.wikipedia.org', { action: 'query', prop: 'pageprops', ppprop: 'wikibase_item', redirects: '1', titles: paginas.slice(i, i + 50).join('|') }))).query;
    const destino = new Map([...(q.normalized || []), ...(q.redirects || [])].map(r => [r.from, r.to]));
    const wd = new Map(q.pages.filter(p => p.pageprops).map(p => [p.title, p.pageprops.wikibase_item]));
    for (const p of paginas.slice(i, i + 50)) {
      let t = p;
      for (let n = 0; n < 3 && destino.has(t); n++) t = destino.get(t);
      if (wd.has(t)) itens.set(p, wd.get(t));
    }
  }
  const qs = [...new Set(itens.values())], imdb = new Map();
  for (let i = 0; i < qs.length; i += 50) {
    const { entities } = await pegar(api('www.wikidata.org', { action: 'wbgetentities', props: 'claims', ids: qs.slice(i, i + 50).join('|') }));
    for (const [q, e] of Object.entries(entities)) imdb.set(q, e.claims?.P345?.[0]?.mainsnak?.datavalue?.value);
  }
  for (const [p, q] of itens) if (imdb.get(q)) ids.set(p, imdb.get(q));
  return ids;
}

const baixarCategorias = async pagina => {
  const j = await pegar(api('en.wikipedia.org', { action: 'parse', prop: 'wikitext', redirects: '1', page: pagina }));
  if (!j.parse) throw new Error(`Wikipédia: ${j.error?.info || 'sem a página'} (${pagina})`);
  return lerCategorias(j.parse.wikitext);
};

// Obras da base indicadas, da mais para a menos indicada
function naBase(categorias, imdb, base) {
  const porImdb = new Map(base.filter(b => b.obra.imdb_id).map(b => [b.obra.imdb_id, b]));
  const conta = new Map();
  for (const c of categorias) {
    for (const i of c.indicados) {
      const b = porImdb.get(imdb.get(i.pagina));
      if (!b) continue;
      const x = conta.get(b.chave) || { ...b, indicacoes: 0, vitorias: 0 };
      x.indicacoes++;
      if (i.venceu) x.vitorias++;
      conta.set(b.chave, x);
    }
  }
  return [...conta.values()].sort((a, b) => b.indicacoes - a.indicacoes || (b.obra.rating || 0) - (a.obra.rating || 0));
}

module.exports = { lerCategorias, imdbDasPaginas, baixarCategorias, naBase };
