// Agenda no Buffer os cards que gerar.js deixou em social/saida/<dia>/ e registra em data/posts.json.
// Uso: node scripts/social/publicar.js [--dia AAAA-MM-DD] [--so feed|story]   (--so: só a primeira peça, daqui a 2 minutos)
//      node scripts/social/publicar.js --conferir                             (o que já devia ter saído, saiu?)
//      node scripts/social/publicar.js --noticia                              (a peça de social/saida/noticias, daqui a 2 minutos, só com a matéria no ar)
//      ... --conferir --teste                                                 (logo após o --so: não espera e não cobra o dia inteiro)
const fs = require('fs');
const path = require('path');
const { criarBuffer } = require('./buffer');
const { conferir } = require('./conferir-buffer');
const { lerSeHouver, gravarPosts } = require('../dados');

// Hora de Brasília. Fonte: estudos de 2026 do Buffer e da Metricool (docs, plano da C3); rever com as métricas da conta
const FEED = ['20:00', '19:00', '19:00', '18:00', '18:00', '20:00', '20:00']; // domingo a sábado
const STORIES = ['11:00', '12:30', '14:00', '21:30', '17:00'];
const MINUTO = 6e4;
const DIA_MS = 864e5;
const SITE = 'https://www.lokodacoberta.com.br/noticias/';
const eNoticia = p => !!p.formato?.startsWith('noticia'); // é um post a mais: não ocupa o feed do dia
const FEITAS = ['agendada', 'publicada', 'erro']; // 'erro' pode ter saído: não tenta de novo

function horarios(pecas, dia) {
  const iso = hora => new Date(`${dia}T${hora}:00-03:00`).toISOString();
  const semana = new Date(`${dia}T12:00:00Z`).getUTCDay();
  let s = 0;
  return new Map(pecas.filter(p => p.ok).map(p => [p.id, iso(p.lugar === 'feed' ? FEED[semana] : STORIES[s++])]));
}

async function publicarDia({ relatorio, posts, buffer, canal, lerImagem, agora, gravar, so }) {
  const { dia } = relatorio;
  const falhas = [];
  posts.registro = posts.registro.filter(r => agora.getTime() - Date.parse(r.dia) <= 90 * DIA_MS);
  let pecas = relatorio.pecas.filter(p => p.ok);
  const quando = horarios(relatorio.pecas, dia);
  if (so) {
    pecas = pecas.filter(p => p.lugar === so).slice(0, 1);
    if (!pecas.length) throw new Error(`não há ${so} pronto para testar`);
    pecas.forEach(p => quando.set(p.id, new Date(agora.getTime() + 2 * MINUTO).toISOString()));
  }
  const feitas = () => posts.registro.filter(r => r.dia === dia && FEITAS.includes(r.estado));
  const ocupados = (await buffer.agendados({ organizacao: canal.organizacao, canal: canal.id, de: `${dia}T03:00:00.000Z`, ate: new Date(Date.parse(dia) + 27 * 36e5).toISOString() })).map(d => Date.parse(d));

  for (const p of pecas) {
    const hora = quando.get(p.id);
    if (feitas().some(r => r.id === p.id || r.quando === hora || (p.lugar === 'feed' && r.lugar === 'feed' && !eNoticia(p) && !eNoticia(r))) || (eNoticia(p) && posts.listas[p.combo])) {
      if (so) falhas.push(`${p.id}: já foi enviada`);
      continue;
    }
    const r = { dia, id: p.id, lugar: p.lugar, formato: p.formato, obras: p.obras, combo: p.combo, quando: hora };
    const contar = () => { p.obras.forEach(o => { posts.obras[o] = dia; }); if (p.combo) posts.listas[p.combo] = dia; };
    if (ocupados.some(o => Math.abs(o - Date.parse(hora)) < MINUTO)) {
      Object.assign(r, { estado: 'pulada', motivo: 'o Buffer já tem um post neste horário' });
      contar();
    } else if (!so && Date.parse(hora) - agora.getTime() < 5 * MINUTO) {
      Object.assign(r, { estado: 'atrasada', motivo: 'o horário já tinha passado' });
    } else {
      let criando = false;
      try {
        const imagens = [];
        for (const a of p.arquivos) imagens.push(await buffer.enviarImagem(canal.organizacao, a, lerImagem(a)));
        criando = true;
        r.buffer = await buffer.agendar({ canal: canal.id, lugar: p.lugar, legenda: p.legenda, imagens, quando: hora });
        r.estado = 'agendada';
        contar();
      } catch (e) {
        r.motivo = e.message;
        r.estado = criando && !e.recusado ? 'erro' : 'pulada';
        if (r.estado === 'erro') contar();
      }
    }
    if (r.motivo && !r.motivo.startsWith('o Buffer já tem')) falhas.push(`${p.id}: ${r.motivo}`);
    posts.registro = [...posts.registro.filter(x => x.id !== p.id), r];
    gravar(posts);
  }
  return { posts, falhas };
}

async function conferirEnvios({ posts, buffer, agora, gravar, tolerancia = 30 }) {
  const falhas = [];
  for (const r of posts.registro.filter(r => r.estado === 'agendada' && Date.parse(r.quando) <= agora.getTime())) {
    const s = await buffer.situacao(r.buffer);
    if (!s) Object.assign(r, { estado: 'pulada', motivo: 'apagado no Buffer' });
    else if (s.status === 'sent') Object.assign(r, { estado: 'publicada', link: s.link });
    else if (s.status === 'error') Object.assign(r, { estado: 'erro', motivo: s.erro || 'sem motivo' });
    else if (agora.getTime() - Date.parse(r.quando) > tolerancia * MINUTO) falhas.push(`${r.id}: ainda não saiu (${s.status})`);
    if (r.estado === 'erro') falhas.push(`${r.id}: ${r.motivo}`);
    gravar(posts);
  }
  return { posts, falhas };
}

// Sem nenhum registro do dia, a rodada da manhã não aconteceu. 6 h de folga: o GitHub pode atrasar a noite para depois da meia-noite
function faltouODia(registro, agora) {
  const dia = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date(agora.getTime() - 6 * 36e5));
  return registro.some(r => r.dia === dia && !eNoticia(r)) ? null : `nada foi agendado em ${dia.slice(8)}/${dia.slice(5, 7)}: a rodada da manhã não aconteceu`;
}

// `vence` vem da variável BUFFER_VENCE do GitHub; vazia = não avisa
function avisoDaChave(vence, hoje) {
  if (!vence) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(vence) || Number.isNaN(Date.parse(vence))) return 'BUFFER_VENCE precisa ser AAAA-MM-DD';
  const [, m, d] = vence.split('-');
  return Date.parse(vence) - Date.parse(hoje) <= 10 * DIA_MS ? `a chave do Buffer vence em ${d}/${m}: gere outra` : null;
}

async function materiaNoAr(slug, buscar = fetch, esperar = 10000) {
  for (let i = 0; i < 36; i++) {
    if ((await buscar(`${SITE}${slug}/`)).ok) return;
    await new Promise(ok => setTimeout(ok, esperar));
  }
  throw new Error(`a matéria não entrou no ar, o post não foi criado: ${slug}`);
}

async function main() {
  const opcao = nome => { const i = process.argv.indexOf(nome); return i > 0 ? process.argv[i + 1] : undefined; };
  const agora = new Date();
  const hoje = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(agora);
  const canal = await conferir(process.env.BUFFER_API_KEY);
  const comum = { posts: lerSeHouver('posts', { obras: {}, listas: {}, registro: [] }), buffer: criarBuffer(process.env.BUFFER_API_KEY), agora, gravar: gravarPosts };
  let r;
  if (process.argv.includes('--conferir')) {
    const teste = process.argv.includes('--teste');
    r = await conferirEnvios({ ...comum, tolerancia: teste ? 0 : 30 });
    if (!teste) r.falhas.push(...[faltouODia(r.posts.registro, agora), avisoDaChave(process.env.BUFFER_VENCE, hoje)].filter(Boolean));
  } else {
    const noticia = process.argv.includes('--noticia'), so = noticia ? 'feed' : opcao('--so');
    if (process.argv.includes('--so') && !['feed', 'story'].includes(so)) throw new Error('--so aceita feed ou story');
    const pasta = path.join(__dirname, '..', '..', 'social', 'saida', noticia ? 'noticias' : opcao('--dia') || hoje);
    const relatorio = JSON.parse(fs.readFileSync(path.join(pasta, 'relatorio.json'), 'utf8'));
    if (noticia) {
      const p = relatorio.pecas.find(x => x.ok);
      if (!p) throw new Error('nenhuma notícia pronta');
      await materiaNoAr(p.slug);
      comum.agora = new Date(); // a espera pode ter levado minutos
    }
    r = await publicarDia({ ...comum, relatorio, canal, so, lerImagem: a => fs.readFileSync(path.join(pasta, a)) });
  }
  for (const x of r.posts.registro.slice(-10)) console.log(`${x.estado} ${x.quando} ${x.id} ${x.link || x.motivo || ''}`);
  for (const f of r.falhas) console.error(`::error::${f}`);
  if (r.falhas.length) process.exitCode = 1;
}

if (require.main === module) {
  main().catch(e => { console.error(`::error::${e.message}`); process.exitCode = 1; });
}

module.exports = { horarios, publicarDia, conferirEnvios, avisoDaChave, faltouODia, materiaNoAr };
