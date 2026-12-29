// Matérias do dia: pauteiro, pesquisador, escritor e revisores. No máximo 2 por dia; o resto espera na fila.
// Uso: node --env-file-if-exists=.env scripts/noticias/agentes/diario.js [--salvar]
// Sem --salvar é teste: mostra o texto e não toca em data/. Estado em data/pautas.json.
const fs = require('fs'), path = require('path');
const { escolher } = require('./fila');
const DIAS_NOVA = 7, DIAS_RECUSA = 7, ROTEIROS = 20;
const MORTE = /\b(morre|morreu|morte d[aeo]|falece\w*|obituári\w*|dies|dead at)\b/i;
const site = u => new URL(u).hostname.replace(/^www\./, '');
const dias = (a, b) => (Date.parse(a) - Date.parse(b)) / 864e5;

// O que a IA não decide sozinha. Devolve o motivo da recusa, ou null
function recusa(r, hoje) {
  if (!r.confirmada) return `não confirmada: ${r.motivo}`;
  if (MORTE.test(`${r.fato} ${r.noticia}`)) return 'fala de morte: só gente publica';
  if (!/^\d{4}-\d\d-\d\d$/.test(r.quando || '') || !(dias(hoje, r.quando) >= -1 && dias(hoje, r.quando) <= DIAS_NOVA)) return `não é de agora (${r.quando || 'sem data'})`;
  if (new Set([...r.fontes, ...r.manchetes.map(m => m.url)].map(site)).size < 2) return 'só um site conta';
  return null;
}

// De dia sai uma e a outra vaga fica para a notícia quente da noite
const vagasAgora = (restam, hora) => hora < 17 ? Math.min(1, restam) : restam;

async function rodar({ hoje, hora, estado, noticias, pautar, pesquisar, escrever, ficha, log = console.log }) {
  const feitas = noticias.filter(n => n.tipo === 'materia' && n.dia === hoje).length;
  const { fila = [], recusadas = [], roteiros = [] } = estado;
  const saida = { novas: [], custo: 0, estado: { fila, recusadas: recusadas.filter(r => dias(hoje, r.dia) < DIAS_RECUSA), roteiros } };
  const total = vagasAgora(escolher([], [], hoje, feitas).vagas, hora);
  if (!total) { log('As matérias de hoje já saíram'); return saida; }
  const p = await pautar(saida.estado.recusadas); saida.custo += p.custo;
  let { ordem } = escolher(p.pautas, fila, hoje);
  log(`${p.pautas.length} pautas novas, ${fila.length} na fila`);
  // Uma tentativa a mais que as vagas: recusa não pode virar gasto sem fim
  for (let tentativas = total + 1; tentativas > 0 && saida.novas.length < total && ordem.length; tentativas--) {
    const pauta = ordem[0]; ordem = ordem.slice(1);
    const recusar = motivo => { log(`FORA   ${pauta.nome}: ${motivo}`); saida.estado.recusadas.push({ chave: pauta.chave, dia: hoje, fato: pauta.fato, motivo: motivo.slice(0, 200) }); };
    try {
      const f = await ficha(pauta); // sem foto oficial não há matéria: vê antes de gastar
      if (f.motivo) { recusar(f.motivo); continue; }
      const r = await pesquisar(pauta, hoje); saida.custo += r.custo;
      const nao = recusa(r, hoje);
      if (nao) { recusar(nao); continue; }
      const e = await escrever(r.titulo, r.texto, hoje); saida.custo += e.custo;
      if (!e.aprovada) { recusar(`a revisão barrou: ${e.voltas.at(-1).fatos.map(x => x.motivo).join(' | ')}`); continue; }
      saida.novas.push(f.pronta(e.m, r));
      saida.estado.roteiros = [{ dia: hoje, chave: pauta.chave, titulo: e.m.titulo, ...e.m.roteiro }, ...saida.estado.roteiros].slice(0, ROTEIROS);
      log(`OK     ${e.m.titulo} (${e.palavras} palavras, ${e.voltas.length} voltas, ${e.seg}s)`);
    } catch (e) {
      // Falha técnica (limite do plano, rede) não é recusa: a pauta volta para a fila e a rodada para
      log(`::warning::${pauta.nome}: ${e.message.replace(/\s+/g, ' ').slice(0, 300)}`);
      ordem.unshift(pauta); saida.falhou = true; break;
    }
  }
  saida.estado.fila = ordem.map(({ chave, nome, fato, assunto, peso, desde, manchetes }) => ({ chave, nome, fato, assunto, peso, desde, manchetes: manchetes.slice(0, 5) }));
  log(`${saida.novas.length} matérias, ${saida.estado.fila.length} na fila, equivalente a US$ ${saida.custo.toFixed(2)} do plano`);
  return saida;
}

async function main() {
  const { tmdb } = require('../../fontes'), { ler, lerSeHouver, gravarNoticias } = require('../../dados');
  const { artigos, indice } = require('../fontes'), { materia, juntarNoticias, slug } = require('../materia');
  const { pautas } = require('./pauteiro'), { pesquisar } = require('./pesquisador'), { escrever } = require('./escritor');
  const [hoje, h] = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).format(new Date()).split(' ');
  const base = ['filmes', 'series'].flatMap(l => ler(l).map(obra => ({ chave: `${l === 'filmes' ? 'movie' : 'tv'}/${obra.tmdb_id}`, obra })));
  const noticias = lerSeHouver('noticias', []), estado = lerSeHouver('pautas', {});
  const r = await rodar({
    hoje, hora: Number(h.slice(0, 2)), estado, noticias, pesquisar, escrever,
    pautar: async recusadas => { const [a, o] = await Promise.all([artigos({ horas: 24 }), indice(base.map(b => b.chave))]); return pautas(a, o, noticias, recusadas); },
    ficha: async p => {
      const m = await materia({ tipo: 'materia', chave: p.chave, nome: p.nome, titulo: p.nome, dia: hoje, detalhe: null }, p.manchetes, { tmdb, base });
      if (m.motivo) return m;
      return { pronta: (t, q) => {
        const fontes = [...new Map([...q.fontes, ...p.manchetes.map(x => x.url)].reverse().map(u => [site(u), u]))].reverse().slice(0, 4);
        return { ...m, slug: slug(t.titulo), titulo: t.titulo, linha: t.linha_fina, texto: t.paragrafos, nome: q.titulo, sin: null, fontes };
      } };
    },
  });
  if (r.falhou) process.exitCode = 1; // salva o que deu certo, mas o passo aparece com erro
  if (process.argv.includes('--salvar')) {
    if (r.novas.length) gravarNoticias(juntarNoticias(noticias, r.novas));
    fs.writeFileSync(path.join(__dirname, '../../../data/pautas.json'), JSON.stringify(r.estado, null, 1) + '\n');
  } else for (const n of r.novas) console.log(`\n## ${n.titulo}\n_${n.linha}_\n\n${n.texto.join('\n\n')}\n\nFontes: ${n.fontes.map(f => f[1]).join(' ')}`);
}

module.exports = { rodar, recusa, vagasAgora };
if (require.main === module) main().catch(e => { console.error(`::error::${e.message}`); process.exitCode = 1; });
