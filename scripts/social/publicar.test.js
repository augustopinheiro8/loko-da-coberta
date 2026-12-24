// Testes da publicação, com Buffer de mentira. Uso: node --test scripts/social/
const test = require('node:test');
const assert = require('node:assert');
const { criarBuffer } = require('./buffer');
const { horarios, publicarDia, conferirEnvios, avisoDaChave, faltouODia, materiaNoAr, vaga, marcarTrailers } = require('./publicar');

const DIA = '2026-12-23'; // quarta
const CEDO = new Date('2026-12-23T09:10:00Z');
const canal = { id: 'c1', organizacao: 'o1' };
const peca = (id, lugar, obras, extra) => ({ id: `${DIA}-${id}`, lugar, formato: lugar === 'feed' ? 'lista' : 'dica', ok: true, arquivos: lugar === 'feed' ? ['a1.jpg', 'a2.jpg'] : [`${id}.jpg`], legenda: 'L', obras, ...extra });
const relatorio = () => ({ dia: DIA, pecas: [peca('feed-1', 'feed', ['movie/1', 'movie/2'], { combo: 'movie|guerra|Netflix' }), peca('story-2', 'story', ['movie/3']), peca('story-3', 'story', ['tv/4'])] });
const vazio = () => ({ obras: {}, listas: {}, registro: [] });

function falso(extra = {}) {
  const b = { envios: [], enviarImagem: async (org, nome) => 'img-' + nome, agendados: async () => [], agendar: async p => { b.envios.push(p); return 'post' + b.envios.length; }, ...extra };
  return b;
}
const rodar = (buffer, posts = vazio(), extra = {}) => publicarDia({ relatorio: relatorio(), posts, buffer, canal, lerImagem: () => Buffer.from('x'), agora: CEDO, gravar: () => {}, ...extra });

test('horários de Brasília: feed por dia da semana e stories na ordem da pauta', () => {
  const feed = dia => horarios([{ id: 'f', lugar: 'feed', ok: true }], dia).get('f');
  assert.strictEqual(feed('2026-12-21'), '2026-12-21T22:00:00.000Z'); // segunda 19h
  assert.strictEqual(feed('2026-12-23'), '2026-12-23T21:00:00.000Z'); // quarta 18h
  assert.strictEqual(feed('2026-12-25'), '2026-12-25T23:00:00.000Z'); // sexta 20h
  const stories = [1, 2, 3, 4, 5].map(i => ({ id: i, lugar: 'story', ok: i !== 2 }));
  assert.deepStrictEqual([...horarios(stories, DIA)], [[1, '2026-12-23T14:00:00.000Z'], [3, '2026-12-23T15:30:00.000Z'], [4, '2026-12-23T17:00:00.000Z'], [5, '2026-12-24T00:30:00.000Z']]);
});

test('agenda tudo, na ordem das imagens, e registra obras e lista', async () => {
  const b = falso();
  const { posts, falhas } = await rodar(b);
  assert.deepStrictEqual(falhas, []);
  assert.deepStrictEqual(b.envios[0], { canal: 'c1', lugar: 'feed', legenda: 'L', imagens: ['img-a1.jpg', 'img-a2.jpg'], quando: '2026-12-23T21:00:00.000Z' });
  assert.deepStrictEqual(posts.obras, { 'movie/1': DIA, 'movie/2': DIA, 'movie/3': DIA, 'tv/4': DIA });
  assert.deepStrictEqual(posts.listas, { 'movie|guerra|Netflix': DIA });
  assert.deepStrictEqual(posts.registro.map(r => [r.estado, r.buffer]), [['agendada', 'post1'], ['agendada', 'post2'], ['agendada', 'post3']]);
});

test('segunda rodada não duplica, nem com a reserva no lugar do feed', async () => {
  const { posts } = await rodar(falso());
  const b = falso();
  await rodar(b, posts);
  const outra = relatorio();
  outra.pecas[0].id = `${DIA}-feed-reserva`;
  await rodar(b, posts, { relatorio: outra });
  assert.strictEqual(b.envios.length, 0);
  assert.strictEqual(posts.registro.length, 3);
});

test('registro perdido: o horário já ocupado no Buffer evita a duplicata', async () => {
  const b = falso({ agendados: async () => ['2026-12-23T21:00:00Z', '2026-12-23T14:00:00Z', '2026-12-23T15:30:00Z'] });
  const { posts } = await rodar(b);
  assert.strictEqual(b.envios.length, 0);
  assert.deepStrictEqual(posts.registro.map(r => r.estado), ['pulada', 'pulada', 'pulada']);
  assert.strictEqual(posts.obras['movie/1'], DIA); // já saiu: conta como usada
});

test('trailer já registrado no mesmo horário não tira o story do dia', async () => {
  for (const dia of ['2026-12-22', DIA]) {
    const posts = vazio();
    posts.registro.push({ dia, id: 'trailer-tv-1', lugar: 'feed', formato: 'noticia-trailer', obras: ['tv/1'], quando: '2026-12-23T14:00:00.000Z', buffer: 'x', estado: 'agendada' });
    const b = falso({ agendados: async () => ['2026-12-23T14:00:00Z'] });
    await rodar(b, posts);
    assert.strictEqual(b.envios.filter(e => e.lugar === 'story' && e.quando === '2026-12-23T14:00:00.000Z').length, 1);
  }
});

test('horário que já passou: não sai e a obra continua livre', async () => {
  const { posts, falhas } = await rodar(falso(), vazio(), { agora: new Date('2026-12-23T15:27:00Z') });
  assert.deepStrictEqual(posts.registro.map(r => r.estado), ['agendada', 'atrasada', 'atrasada']);
  assert.ok(!posts.obras['movie/3']);
  assert.strictEqual(falhas.length, 2);
});

test('atrasada pode ser tentada de novo, sem registro repetido', async () => {
  const { posts } = await rodar(falso(), vazio(), { agora: new Date('2026-12-23T15:27:00Z') });
  const b = falso();
  await rodar(b, posts, { so: 'story', agora: new Date('2026-12-23T16:00:00Z') });
  assert.strictEqual(b.envios[0].quando, '2026-12-23T16:02:00.000Z');
  assert.strictEqual(posts.registro.filter(r => r.id === `${DIA}-story-2`).length, 1);
});

test('falha no meio: a anterior fica gravada, a seguinte é tentada, nada é repetido', async () => {
  let chamadas = 0;
  const gravados = [];
  const b = falso({ agendar: async () => { if (++chamadas === 2) throw Object.assign(new Error('recusado'), { recusado: true }); return 'p' + chamadas; } });
  const { posts, falhas } = await rodar(b, vazio(), { gravar: p => gravados.push(p.registro.length) });
  assert.strictEqual(chamadas, 3);
  assert.deepStrictEqual(gravados, [1, 2, 3]);
  assert.deepStrictEqual(posts.registro.map(r => r.estado), ['agendada', 'pulada', 'agendada']);
  assert.ok(!posts.obras['movie/3']);
  assert.strictEqual(falhas.length, 1);
});

test('sem resposta do Buffer: pode ter saído, então não tenta de novo', async () => {
  const { posts } = await rodar(falso({ agendar: async () => { throw new Error('tempo esgotado'); } }));
  assert.strictEqual(posts.registro[0].estado, 'erro');
  assert.strictEqual(posts.obras['movie/1'], DIA);
  const b = falso();
  await rodar(b, posts);
  assert.strictEqual(b.envios.length, 0);
});

test('imagem que não sobe: não cria o post', async () => {
  const b = falso({ enviarImagem: async () => { throw new Error('HTTP 403'); } });
  const { posts } = await rodar(b);
  assert.strictEqual(b.envios.length, 0);
  assert.strictEqual(posts.registro[0].estado, 'pulada');
});

test('registro guarda 90 dias', async () => {
  const posts = vazio();
  posts.registro.push({ dia: '2026-09-01', id: 'velho', estado: 'publicada' }, { dia: '2026-12-01', id: 'novo', estado: 'publicada' });
  assert.deepStrictEqual((await rodar(falso(), posts)).posts.registro.map(r => r.id).slice(0, 2), ['novo', `${DIA}-feed-1`]);
});

const enviado = (quando = '2026-12-23T21:00:00.000Z') => ({ ...vazio(), registro: [{ dia: DIA, id: 'x', lugar: 'feed', quando, buffer: 'p1', estado: 'agendada' }] });
const conferir = (situacao, agora = '2026-12-24T01:10:00Z', posts = enviado()) => conferirEnvios({ posts, buffer: { situacao: async () => situacao }, agora: new Date(agora), gravar: () => {} });
test('conferência da noite: publicado, erro, parado e apagado', async () => {
  let r = await conferir({ status: 'sent', link: 'https://instagram.com/p/1' });
  assert.deepStrictEqual([r.falhas.length, r.posts.registro[0].estado, r.posts.registro[0].link], [0, 'publicada', 'https://instagram.com/p/1']);
  r = await conferir({ status: 'error', erro: 'desconectado' });
  assert.deepStrictEqual([r.falhas.length, r.posts.registro[0].estado, r.posts.registro[0].motivo], [1, 'erro', 'desconectado']);
  r = await conferir({ status: 'scheduled' });
  assert.deepStrictEqual([r.falhas.length, r.posts.registro[0].estado], [1, 'agendada']);
  r = await conferir({ status: 'sending' }, '2026-12-23T21:05:00Z');
  assert.strictEqual(r.falhas.length, 0);
  r = await conferir(null);
  assert.deepStrictEqual([r.falhas.length, r.posts.registro[0].estado, r.posts.registro[0].motivo], [0, 'pulada', 'apagado no Buffer']);
});
test('conferência não olha o que ainda não chegou na hora', async () => {
  const r = await conferirEnvios({ posts: enviado(), buffer: { situacao: async () => assert.fail('não devia consultar') }, agora: CEDO, gravar: () => {} });
  assert.strictEqual(r.falhas.length, 0);
});

test('avisa 10 dias antes de a chave vencer', () => {
  assert.strictEqual(avisoDaChave('2027-01-03', DIA), null);
  assert.match(avisoDaChave('2027-01-02', DIA), /vence em 02\/01/);
  assert.strictEqual(avisoDaChave('', DIA), null);
  assert.match(avisoDaChave('02/01/2027', DIA), /AAAA-MM-DD/);
});

// Cliente do Buffer: o que sai pela rede
const rede = (respostas, pedidos = []) => async (url, o) => { pedidos.push({ url, ...o }); return respostas.shift(); };
const json = (corpo, status = 200) => ({ ok: status < 300, status, json: async () => corpo });
test('createPost: carrossel vai como post e story como story, sempre automático', async () => {
  const pedidos = [];
  const b = criarBuffer('segredo', rede([json({ data: { createPost: { post: { id: 'p1' } } } }), json({ data: { createPost: { post: { id: 'p2' } } } })], pedidos));
  assert.strictEqual(await b.agendar({ canal: 'c', lugar: 'feed', legenda: 'L', imagens: ['1', '2'], quando: 'Q' }), 'p1');
  await b.agendar({ canal: 'c', lugar: 'story', legenda: 'L', imagens: ['3'], quando: 'Q' });
  const [feed, story] = pedidos.map(p => JSON.parse(p.body).variables.input);
  assert.deepStrictEqual(feed, { channelId: 'c', text: 'L', schedulingType: 'automatic', mode: 'customScheduled', dueAt: 'Q', assets: [{ image: { id: '1' } }, { image: { id: '2' } }], metadata: { instagram: { type: 'post', shouldShareToFeed: true } } });
  assert.deepStrictEqual(story.metadata.instagram, { type: 'story', shouldShareToFeed: false });
});
test('recusa do Buffer vira erro marcado como recusado; queda de rede, não', async () => {
  const p = { canal: 'c', lugar: 'feed', legenda: '', imagens: [], quando: 'Q' };
  await assert.rejects(criarBuffer('s3', rede([json({ data: { createPost: { message: 'limite' } } })])).agendar(p), e => e.recusado && /limite/.test(e.message));
  await assert.rejects(criarBuffer('s3', async () => { throw new Error('caiu'); }).agendar(p), e => !e.recusado);
});
test('upload manda os bytes e só aceita imagem pronta', async () => {
  const pedidos = [];
  const b = criarBuffer('segredo', rede([json({ id: 'i1', status: 'ready' }, 201), json({ message: 'segredo sem permissão' }, 403), json({ id: 'i2', status: 'processing' }, 201)], pedidos));
  assert.strictEqual(await b.enviarImagem('o1', 'a.jpg', Buffer.from('abc')), 'i1');
  assert.strictEqual(pedidos[0].headers['Upload-Length'], '3');
  assert.strictEqual(pedidos[0].headers['Upload-Metadata'], `filename ${btoa('a.jpg')},organizationId ${btoa('o1')}`);
  await assert.rejects(b.enviarImagem('o1', 'a.jpg', Buffer.from('abc')), e => /403/.test(e.message) && !/segredo/.test(e.message));
  await assert.rejects(b.enviarImagem('o1', 'a.jpg', Buffer.from('abc')), /processing/);
});
test('situação de post apagado é null', async () => {
  assert.strictEqual(await criarBuffer('s3', rede([json({ errors: [{ message: 'x', extensions: { code: 'NOT_FOUND' } }] })])).situacao('p'), null);
});

test('repetir o teste no mesmo dia avisa em vez de terminar verde', async () => {
  const { posts } = await rodar(falso(), vazio(), { so: 'story' });
  const b = falso();
  const { falhas } = await rodar(b, posts, { so: 'story' });
  assert.strictEqual(b.envios.length, 0);
  assert.match(falhas[0], /já foi enviada/);
});
test('no teste, post ainda na fila conta como falha', async () => {
  const r = await conferirEnvios({ posts: enviado(), buffer: { situacao: async () => ({ status: 'sending' }) }, agora: new Date('2026-12-23T21:05:00Z'), gravar: () => {}, tolerancia: 0 });
  assert.strictEqual(r.falhas.length, 1);
});
test('a noite percebe que a rodada da manhã não aconteceu, mesmo conferindo após a meia-noite', () => {
  assert.match(faltouODia([], new Date('2026-12-24T01:10:00Z')), /23\/12/);
  assert.match(faltouODia([{ dia: '2026-12-22' }], new Date('2026-12-24T05:00:00Z')), /23\/12/);
  assert.strictEqual(faltouODia([{ dia: DIA }], new Date('2026-12-24T05:00:00Z')), null);
});

test('notícia é um post a mais: não ocupa o feed do dia e nunca sai duas vezes', async () => {
  const noticia = dia => ({ dia, pecas: [{ ...peca('x', 'feed', ['movie/70'], { combo: 'noticia|homenagem|clint' }), id: 'homenagem-clint', formato: 'noticia-homenagem' }] });
  const b = falso();
  const { posts } = await rodar(b, vazio(), { relatorio: noticia(DIA), so: 'feed' });
  assert.ok(faltouODia(posts.registro, new Date('2026-12-24T01:10:00Z')));
  await rodar(b, posts); // rotina da manhã: o feed do dia sai normalmente
  assert.deepStrictEqual(b.envios.map(e => e.lugar), ['feed', 'feed', 'story', 'story']);
  const { falhas } = await rodar(b, posts, { relatorio: noticia('2026-12-24'), so: 'feed', agora: new Date('2026-12-24T12:00:00Z') });
  assert.strictEqual(b.envios.length, 4);
  assert.strictEqual(falhas.length, 1);
});

test('sem a matéria no ar, não há post', async () => {
  await assert.rejects(materiaNoAr('x', async () => ({ ok: false }), 0), /não entrou no ar/);
  await materiaNoAr('x', async () => ({ ok: true }), 0);
});

test('trailer: das 9h às 22h, longe do feed do dia e no máximo 2 por dia', () => {
  const br = iso => new Date(Date.parse(iso) - 3 * 36e5).toISOString().slice(0, 16);
  const post = (quando, formato = 'noticia-trailer') => ({ lugar: 'feed', formato, estado: 'publicada', quando });
  assert.strictEqual(br(vaga([], new Date('2026-12-23T14:00:00Z'))), '2026-12-23T11:10');
  assert.strictEqual(br(vaga([], new Date('2026-12-23T05:00:00Z'))), '2026-12-23T09:00'); // 2h da manhã
  assert.strictEqual(br(vaga([], new Date('2026-12-24T01:30:00Z'))), '2026-12-24T09:00'); // 22h30
  assert.strictEqual(br(vaga([], new Date('2026-12-23T20:00:00Z'))), '2026-12-23T20:00'); // perto do feed das 18h
  assert.strictEqual(br(vaga([post('2026-12-23T14:00:00Z')], new Date('2026-12-23T14:30:00Z'))), '2026-12-23T13:00');
  assert.strictEqual(br(vaga([post('2026-12-23T03:11:00Z'), post('2026-12-23T12:00:00Z')], new Date('2026-12-23T15:00:00Z'))), '2026-12-24T09:00');
});

test('trailers: não repete, ignora outros formatos e deixa de fora o que passaria de 24 h', async () => {
  const t = (id, extra) => ({ ...peca(id, 'feed', ['tv/' + id], { combo: 'noticia|' + id }), id, formato: 'noticia-trailer', ...extra });
  const agora = new Date('2026-12-23T14:00:00Z');
  const pecas = [t('velho'), t('a'), t('b', { ok: false }), t('c', { formato: 'noticia-renovada' }), t('d'), t('e'), t('f'), t('g')];
  const posts = { ...vazio(), listas: { 'noticia|velho': '2026-12-20' } };
  const horas = marcarTrailers(pecas, posts, agora);
  assert.deepStrictEqual([...horas], [['a', '2026-12-23T14:10:00.000Z'], ['d', '2026-12-23T16:10:00.000Z'], ['e', '2026-12-24T12:00:00.000Z'], ['f', '2026-12-24T14:00:00.000Z']]);
  const b = falso();
  const r = await rodar(b, posts, { relatorio: { dia: DIA, pecas: pecas.filter(p => horas.has(p.id)) }, horas, agora });
  assert.deepStrictEqual([b.envios.map(e => e.quando), r.falhas], [[...horas.values()], []]);
  assert.strictEqual(marcarTrailers(pecas, r.posts, agora).size, 0);
});
