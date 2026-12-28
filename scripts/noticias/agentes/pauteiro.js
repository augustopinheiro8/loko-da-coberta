// Agente 1: das manchetes do GDELT às pautas do dia. 
const fs = require('fs'), path = require('path'), { ia, t, obj, lista } = require('./ia');
const { criarBusca } = require('../regras');
const FORA = /(^|\.)(deadline|variety|hollywoodreporter|tvline|indiewire|goldderby|rollingstone|billboard|vibe|sheknows|stylecaster|wwd|robbreport|artnews)\.com$/;
const NOTICIA = /season|temporada|trailer|teaser|renew|renova|cancel|cast\b|elenco|joins|to star|estrelar|protagoni|film(ing|ed)|production|grava(ç|c)|release|premiere|estre(ia|ou)|data|date|record|recorde|box office|bilhet|billion|million|milh|bilh|final|sequel|continua|spin-?off|prequel|reboot|remake|direct|diret|award|prêmi|chega|streaming|confirm|announce|anunci/i;
const LIXO = /\b(review|ranked|explained|recap|horoscope|quiz|crossword|obituar|teoria|crítica:|stocks?|nasdaq)\b/i;
const simples = s => s.split(/ [|–—-] /)[0].normalize('NFD').replace(/[^\p{L}\d]/gu, '').toLowerCase();

function candidatos(artigos, obras) {
  const buscar = criarBusca(obras), g = new Map();
  for (const a of artigos) {
    if (FORA.test(a.site) || LIXO.test(a.titulo) || !NOTICIA.test(a.titulo)) continue;
    const o = buscar(a.titulo); if (!o) continue;
    if (!g.has(o.chave)) g.set(o.chave, { o, m: new Map(), sites: new Set() });
    const x = g.get(o.chave), k = simples(a.titulo);
    x.sites.add(a.site);
    if (!x.m.has(k)) x.m.set(k, { ...a, vezes: 0 });
    x.m.get(k).vezes++;
  }
  return [...g.values()].sort((a, b) => b.sites.size - a.sites.size).slice(0, 220)
    .map(x => ({ chave: x.o.chave, nome: x.o.nomes[0], pt: x.o.nomes.at(-1), daBase: x.o.daBase, sites: x.sites.size, manchetes: [...x.m.values()].sort((a, b) => b.vezes - a.vezes).slice(0, 14) }));
}

async function pautas(artigos, obras, publicadas, recusadas = []) {
  const c = candidatos(artigos, obras), todas = [];
  const texto = c.map(x => `## ${x.chave} ${x.nome}${x.pt !== x.nome ? ` / ${x.pt}` : ''} (${x.sites} sites${x.daBase ? ', no catálogo' : ''})\n${x.manchetes.map(m => { todas.push({ ...m, chave: x.chave }); return `${todas.length}. [${m.site}] ${m.titulo.slice(0, 160)}`; }).join('\n')}`).join('\n\n');
  const r = await ia(fs.readFileSync(path.join(__dirname, 'pauteiro.md'), 'utf8'), `JÁ PUBLICADO OU RECUSADO\n${[...publicadas.slice(0, 60).map(n => `${n.dia} ${n.titulo}`), ...recusadas.map(n => `${n.dia} ${n.fato}`)].join('\n')}\n\nMANCHETES\n${texto}`,
    obj({ pautas: lista(obj({ chave: t, fato: t, assunto: t, peso: { type: 'integer' }, manchetes: lista({ type: 'integer' }) })) }), { modelo: 'sonnet' });
  // Manchete citada tem de ser da mesma obra
  const p = r.saida.pautas.map(x => ({ ...x, nome: c.find(o => o.chave === x.chave)?.pt, manchetes: x.manchetes.map(n => todas[n - 1]).filter(m => m?.chave === x.chave) })).filter(x => x.nome && x.manchetes.length);
  return { pautas: p.sort((a, b) => b.peso - a.peso), custo: r.custo, ms: r.ms, candidatos: c.length, manchetes: todas.length };
}
module.exports = { candidatos, pautas };
