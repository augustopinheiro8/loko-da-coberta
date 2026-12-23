// Robô de notícias: lê as manchetes, confirma no TMDB e desenha os cards em social/saida/noticias/. NÃO publica.
// Uso: node --env-file-if-exists=.env scripts/noticias/gerar.js [--horas 24] [--premio globo-2027] [--salvar]
// --salvar guarda as matérias em data/noticias.json, de onde saem as páginas do site.
const fs = require('fs');
const path = require('path');
const { artigos, indice } = require('./fontes');
const { criarBusca, agrupar } = require('./regras');
const { confirmar } = require('./confirmar');
const premios = require('./premios');
const { tmdb, emParalelo } = require('../fontes');
const { materia, juntarNoticias, slug, porExtenso } = require('./materia');
const { ler, lerSeHouver, gravarNoticias } = require('../dados');
const { SLIDES, pagina } = require('../social/modelos');
const { abrirChrome } = require('../social/render');
const { streamingConfirmado, outraCena } = require('../social/gerar');

const SITE = 'Mais dicas em lokodacoberta.com.br';
const hojeBR = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());

async function pecaNoticia(n, artigos, { base, logo }) {
  const imagem = await outraCena(n.chave, '');
  if (!imagem) return { ...n, motivo: 'sem foto oficial' };
  const m = await materia(n, artigos, { tmdb, base });
  if (m.motivo) return { ...n, motivo: m.motivo };
  const obra = base.find(b => b.chave === n.chave)?.obra;
  const plat = obra?.streaming && await streamingConfirmado(n.chave, obra.streaming) ? obra.streaming : null;
  return {
    id: n.id.replace(/\W+/g, '-'), formato: `noticia-${n.tipo}`, obras: [n.chave], combo: `noticia|${n.id}`, materia: m,
    legenda: [n.titulo, n.detalhe, '', 'O que você achou? Comente.', '', SITE, 'Fontes: TMDB e GDELT (gdeltproject.org).'].filter(x => x !== null).join('\n'),
    slides: [{ modelo: 'noticia', args: { titulo: n.titulo, detalhe: n.detalhe, rotulo: n.anime ? 'Notícia de anime' : 'Notícia', imagem, plat, logo: plat && logo(plat) } }],
  };
}

async function pecaIndicados(p, { base, midia, logo }, vetadas) {
  const cats = await premios.baixarCategorias(p.pagina);
  const paginas = [...new Set(cats.flatMap(c => c.indicados.map(i => i.pagina)))];
  const todos = premios.naBase(cats, await premios.imdbDasPaginas(paginas), base).filter(x => x.obra.streaming && x.obra.rating !== null && midia[x.chave]?.b && !vetadas.has(x.chave));
  const ok = [];
  for (const x of todos) if (ok.length < 8 && await streamingConfirmado(x.chave, x.obra.streaming)) ok.push(x);
  if (ok.length < 4) return { motivo: `${p.nome}: só ${ok.length} indicados com streaming confirmado` };
  const cena = b => `https://image.tmdb.org/t/p/w1280${b}`;
  const titulo = `${ok.length} indicados ${p.artigo} ${p.nome} para ver agora`;
  return {
    id: p.id, formato: 'premio-indicados', obras: ok.map(x => x.chave), combo: `premio|${p.id}|indicados`,
    materia: {
      slug: slug(titulo), dia: hojeBR(), grupo: 'premiacoes', tipo: 'indicados', titulo, detalhe: null, nome: p.nome, b: midia[ok[0].chave].b, p: null,
      texto: [`A cerimônia do ${p.nome} está marcada para ${porExtenso(p.cerimonia)}. Separamos indicados que já dá para ver no Brasil e que valem o seu tempo.`],
      lista: ok.map(x => [x.chave, x.indicacoes]), fontes: [['Wikipédia', `https://en.wikipedia.org/wiki/${encodeURIComponent(p.pagina.replaceAll(' ', '_'))}`]],
    },
    legenda: [titulo, '', ...ok.map((x, i) => `${i + 1}. ${x.obra.title}`), '', 'Pra quem vai a sua torcida? Comente.', '', SITE, 'Fontes: Wikipédia, TMDB, IMDb e JustWatch.'].join('\n'),
    slides: [{ modelo: 'capaLista', args: { titulo, minimo: null, plat: null, imagem: await outraCena(ok[0].chave, cena(midia[ok[0].chave].b)) || cena(midia[ok[0].chave].b), tipoLabel: 'Premiações' } },
      ...ok.map(x => ({ modelo: 'itemObra', args: { obra: x.obra, tipo: x.chave.split('/')[0], imagem: cena(midia[x.chave].b), logo: logo(x.obra.streaming), rotulo: `${x.indicacoes} ${x.indicacoes > 1 ? 'indicações' : 'indicação'}` } })),
      { modelo: 'fechoPersonagens', args: { final: 'Pra quem vai a sua torcida?', pedido: 'Comente aqui' } }],
  };
}

async function main() {
  const opcao = (nome, padrao) => { const i = process.argv.indexOf(nome); return i > 0 ? process.argv[i + 1] : padrao; };
  const titulos = require('../../social/titulos.json');
  const base = ['filmes', 'series'].flatMap(l => ler(l).map(o => {
    const chave = `${l === 'filmes' ? 'movie' : 'tv'}/${o.tmdb_id}`;
    return { chave, obra: { ...o, title: titulos[chave] || o.title } };
  }));
  const { logos } = ler('vitrine');
  const ctx = { base, midia: ler('midia'), logo: s => logos[s] ? `https://image.tmdb.org/t/p/w92${logos[s]}` : null };
  const pasta = path.join(__dirname, '..', '..', 'social', 'saida', 'noticias');
  fs.rmSync(pasta, { recursive: true, force: true });
  fs.mkdirSync(pasta, { recursive: true });

  const relatorio = { dia: hojeBR(), pecas: [], fora: [] };
  const premio = opcao('--premio');
  let pecas, refazer;
  if (premio) {
    const p = require('../../social/premiacoes.json').find(x => x.id === premio);
    if (!p) throw new Error(`premiação desconhecida: ${premio}`);
    const vetadas = new Set();
    pecas = [await pecaIndicados(p, ctx, vetadas)];
    // Obra que não cabe no slide dá lugar à próxima indicada
    refazer = async (peca, slide) => { vetadas.add(peca.obras[slide - 1]); return pecaIndicados(p, ctx, vetadas); };
  } else {
    const [lista, obras] = await Promise.all([artigos({ horas: Number(opcao('--horas', '24')) }), indice(base.map(b => b.chave))]);
    const fatos = agrupar(lista, criarBusca(obras));
    pecas = [];
    await emParalelo(fatos, 6, async f => {
      const n = await confirmar(f, { tmdb, hoje: relatorio.dia, nomeCerto: titulos });
      const sites = { fontes: f.fontes, manchetes: f.artigos.slice(0, 4).map(a => ({ titulo: a.titulo, url: a.url })) };
      if (n.motivo) relatorio.fora.push({ id: f.id, motivo: n.motivo, ...sites });
      else pecas.push({ ...await pecaNoticia(n, f.artigos, ctx), ...sites });
    });
    pecas.sort((a, b) => b.fontes - a.fontes);
    console.log(`${lista.length} manchetes, ${fatos.length} fatos, ${pecas.length} confirmados`);
  }

  const materias = [];
  const nav = await abrirChrome();
  try {
    for (let p of pecas) {
      const arquivos = [], problemas = p.motivo ? [p.motivo] : [];
      for (const [n, s] of (p.slides || []).entries()) {
        const r = await nav.capturar(pagina(SLIDES[s.modelo](s.args), 1080, 1350), { largura: 1080, altura: 1350 });
        if (!r.ok && refazer && n > 0 && n <= p.obras.length) {
          pecas.push(await refazer(p, n));
          arquivos.splice(0).forEach(a => fs.rmSync(path.join(pasta, a)));
          p = null;
          break;
        }
        if (!r.ok) { problemas.push(...r.problemas); break; }
        arquivos.push(`${p.id}-${n + 1}.jpg`);
        fs.writeFileSync(path.join(pasta, arquivos.at(-1)), r.jpeg);
      }
      if (!p) continue;
      const { slides, materia: m, ...resto } = p;
      if (m && !problemas.length) materias.push(m);
      relatorio.pecas.push({ ...resto, ok: !problemas.length, arquivos, problemas });
      console.log(`${problemas.length ? 'PULADA' : 'OK    '} ${p.fontes || ''} ${p.legenda?.split('\n')[0] || ''} ${problemas.join('; ')}`);
    }
  } finally { await nav.fechar(); }
  fs.writeFileSync(path.join(pasta, 'relatorio.json'), JSON.stringify(relatorio, null, 1) + '\n');
  if (process.argv.includes('--salvar')) gravarNoticias(juntarNoticias(lerSeHouver('noticias', []), materias.reverse()));
}

if (require.main === module) main().catch(e => { console.error(`::error::${e.message}`); process.exitCode = 1; });
