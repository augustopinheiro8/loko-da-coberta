// Escolhe as notícias do dia: as mais quentes primeiro; o resto espera a vez e vence em 3 dias
const POR_DIA = 2, VALE_DIAS = 3;
const idade = (p, hoje) => (Date.parse(hoje) - Date.parse(p.desde)) / 864e5;
const sites = p => new Set(p.manchetes.map(m => m.site)).size;
// feitas = quantas já saíram hoje. Devolve a ordem de tentativa e quantas vagas restam
function escolher(novas, fila, hoje, feitas = 0) {
  const g = new Map();
  for (const p of [...fila, ...novas.map(n => ({ ...n, desde: hoje }))]) {
    if (p.peso < 2 || idade(p, hoje) >= VALE_DIAS) continue;
    const a = g.get(p.chave); // uma por obra: fica a pauta mais nova, com a data da primeira vez
    g.set(p.chave, a ? { ...p, peso: Math.max(a.peso, p.peso), desde: a.desde } : p);
  }
  return { vagas: Math.max(0, POR_DIA - feitas), ordem: [...g.values()].sort((a, b) => b.peso - a.peso || a.desde.localeCompare(b.desde) || sites(b) - sites(a)) };
}
module.exports = { escolher, POR_DIA };
