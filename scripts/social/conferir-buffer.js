// Confere se o Instagram está ligado ao Buffer. Só lê: não publica nada e nunca mostra a chave.
// Uso: BUFFER_API_KEY no ambiente (basta a permissão account:read); node scripts/social/conferir-buffer.js
const CONTA = 'lokodacoberta8';

async function conferir(chave, buscar = fetch) {
  if (!chave) throw new Error('falta BUFFER_API_KEY');
  const consultar = async (query, variables) => {
    try {
      const r = await buscar('https://api.buffer.com', {
        method: 'POST', headers: { Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(20000),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.errors) throw new Error(j.errors?.[0]?.message || `HTTP ${r.status}`);
      return j.data;
    } catch (e) {
      throw new Error(`Buffer: ${e.message.replaceAll(chave, '***')}`);
    }
  };
  const canais = [];
  for (const o of (await consultar('query { account { organizations { id } } }')).account.organizations) {
    canais.push(...(await consultar('query ($id: OrganizationId!) { channels(input: { organizationId: $id }) { name service type isDisconnected isLocked isQueuePaused } }', { id: o.id })).channels);
  }
  const canal = canais.find(c => c.service === 'instagram' && c.name.replace('@', '').toLowerCase() === CONTA);
  if (!canal) throw new Error(`@${CONTA} não está conectado ao Buffer (canais: ${canais.map(c => `${c.service} ${c.name}`).join(', ') || 'nenhum'})`);
  if (canal.type === 'profile') throw new Error('o Buffer vê a conta como pessoal, que só publica por lembrete');
  if (canal.isDisconnected) throw new Error('o Instagram desconectou do Buffer: é preciso reconectar');
  if (canal.isLocked) throw new Error('o canal está bloqueado no Buffer');
  if (canal.isQueuePaused) throw new Error('a fila do canal está pausada no Buffer');
  return canal;
}

if (require.main === module) {
  conferir(process.env.BUFFER_API_KEY)
    .then(c => console.log(`Ligado a @${c.name} pelo Buffer (conta ${c.type}).`))
    .catch(e => { console.error(`::error::${e.message}`); process.exitCode = 1; });
}

module.exports = { conferir };
