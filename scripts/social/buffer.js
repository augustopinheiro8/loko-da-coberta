// Cliente da API do Buffer (GraphQL + upload). A chave nunca aparece nos erros.
function criarBuffer(chave, buscar = fetch) {
  const limpo = msg => String(msg).replaceAll(chave, '***');

  async function consultar(query, variables) {
    try {
      const r = await buscar('https://api.buffer.com', {
        method: 'POST', headers: { Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(20000),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.errors) throw Object.assign(new Error(j.errors?.[0]?.message || `HTTP ${r.status}`), { codigo: j.errors?.[0]?.extensions?.code });
      return j.data;
    } catch (e) {
      throw Object.assign(new Error(`Buffer: ${limpo(e.message)}`), { codigo: e.codigo });
    }
  }

  async function enviarImagem(organizacao, nome, bytes) {
    const b64 = s => Buffer.from(s).toString('base64');
    try {
      const r = await buscar('https://uploads.buffer.com/uploads', {
        method: 'POST', body: bytes, signal: AbortSignal.timeout(60000),
        headers: {
          Authorization: `Bearer ${chave}`, 'Tus-Resumable': '1.0.0', 'Content-Type': 'application/offset+octet-stream',
          'Upload-Length': String(bytes.length), 'Upload-Metadata': `filename ${b64(nome)},organizationId ${b64(organizacao)}`,
        },
      });
      const j = await r.json().catch(() => ({}));
      if (r.status !== 201 || j.status !== 'ready' || !j.id) throw new Error(`HTTP ${r.status} ${j.status || j.message || ''}`);
      return j.id;
    } catch (e) {
      throw new Error(`envio de ${nome}: ${limpo(e.message)}`);
    }
  }

  // Nunca repetir sozinho: sem resposta, o post pode ter sido criado. `recusado` = com certeza não foi.
  async function agendar({ canal, lugar, legenda, imagens, quando }) {
    const input = {
      channelId: canal, text: legenda, schedulingType: 'automatic', mode: 'customScheduled', dueAt: quando,
      assets: imagens.map(id => ({ image: { id } })),
      metadata: { instagram: { type: lugar === 'feed' ? 'post' : 'story', shouldShareToFeed: lugar === 'feed' } },
    };
    const { createPost } = await consultar('mutation ($input: CreatePostInput!) { createPost(input: $input) { ... on PostActionSuccess { post { id } } ... on MutationError { message } } }', { input });
    if (!createPost.post) throw Object.assign(new Error(`Buffer recusou: ${limpo(createPost.message)}`), { recusado: true });
    return createPost.post.id;
  }

  // Horários já ocupados no canal
  async function agendados({ organizacao, canal, de, ate }) {
    const { posts } = await consultar('query ($input: PostsInput!) { posts(first: 50, input: $input) { edges { node { dueAt } } } }',
      { input: { organizationId: organizacao, filter: { channelIds: [canal], dueAt: { start: de, end: ate }, status: ['scheduled', 'sending', 'sent'] } } });
    return posts.edges.map(e => e.node.dueAt);
  }

  // null = o post foi apagado no Buffer
  async function situacao(id) {
    try {
      const { post } = await consultar('query ($id: PostId!) { post(input: { id: $id }) { status externalLink error { message } } }', { id });
      return { status: post.status, link: post.externalLink, erro: post.error?.message };
    } catch (e) {
      if (e.codigo === 'NOT_FOUND') return null;
      throw e;
    }
  }

  return { consultar, enviarImagem, agendar, agendados, situacao };
}

module.exports = { criarBuffer };
