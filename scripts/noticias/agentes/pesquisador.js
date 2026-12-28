// Agente 2: confirma a pauta e junta os fatos, cada um com a página em que foi lido
const fs = require('fs'), path = require('path'), { ia, t, obj, lista } = require('./ia');
const { fatos } = require('./fatos');
const FORA = /(^|\.)(deadline|variety|hollywoodreporter|tvline|indiewire|goldderby|rollingstone|billboard|vibe)\.com$/;
const limpo = u => u.replace(/^https?:\/\/(www\.)?/, '').replace(/[?#].*$/, '').replace(/\/$/, '').toLowerCase();
const site = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
async function pesquisar(p, hoje) {
  const base = await fatos(p.chave), t0 = Date.now();
  const r = await ia(fs.readFileSync(path.join(__dirname, 'pesquisador.md'), 'utf8'),
    `Hoje é ${hoje}.\n\nPAUTA\n${p.nome}: ${p.fato}\n${(p.manchetes || []).slice(0, 5).map(m => `- ${m.titulo} ${m.url}`).join('\n')}\n\nJÁ TEMOS\n${base.texto.slice(0, 9000)}`,
    obj({ confirmada: { type: 'boolean' }, motivo: t, noticia: t, quando: t, fontes_noticia: lista(t), fatos: lista(obj({ fato: t, url: t })) }), { modelo: 'sonnet', ferramentas: 'WebSearch,WebFetch' });
  const vistos = new Set([...r.vistos].map(limpo)), vale = u => vistos.has(limpo(u)) && !FORA.test(site(u)), s = r.saida;
  const soltos = s.fatos.filter(f => !vale(f.url)), bons = s.fatos.filter(f => vale(f.url)), fontes = [...new Set(s.fontes_noticia.filter(vale))];
  const n = base.texto.split('\n[F').length;
  return { ...p, titulo: base.titulo, confirmada: s.confirmada && fontes.length > 0, motivo: s.motivo, noticia: s.noticia, quando: s.quando, fontes, soltos, custo: r.custo, seg: Math.round((Date.now() - t0) / 1000),
    texto: `[NOTÍCIA${s.quando ? `, ${s.quando}` : ''}] ${s.noticia}\n${base.texto}\n${bons.map((f, i) => `[F${n + i + 1}] ${f.fato} (${site(f.url)})`).join('\n')}`, bons };
}
module.exports = { pesquisar };
