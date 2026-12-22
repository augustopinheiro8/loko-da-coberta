// Testes da conferência do Buffer, sem rede. Uso: node --test scripts/social/
const test = require('node:test');
const assert = require('node:assert');
const { conferir } = require('./conferir-buffer');

const canal = { name: 'lokodacoberta8', service: 'instagram', type: 'business', isDisconnected: false, isLocked: false, isQueuePaused: false };
const buffer = canais => async (url, o) => {
  const { query } = JSON.parse(o.body);
  assert.ok(!/mutation/.test(query)); // só leitura
  return { ok: true, status: 200, json: async () => ({ data: query.includes('organizations') ? { account: { organizations: [{ id: '1' }] } } : { channels: canais } }) };
};

test('acha o canal do Instagram', async () => {
  assert.deepStrictEqual(await conferir('segredo', buffer([{ ...canal, service: 'threads' }, canal])), { ...canal, organizacao: '1' });
});
test('recusa outra conta, conta pessoal, desconectada, bloqueada ou com fila pausada', async () => {
  for (const [extra, erro] of [[{ name: 'outra' }, /não está conectado/], [{ type: 'profile' }, /pessoal/], [{ isDisconnected: true }, /desconectou/], [{ isLocked: true }, /bloqueado/], [{ isQueuePaused: true }, /pausada/]]) {
    await assert.rejects(conferir('segredo', buffer([{ ...canal, ...extra }])), erro);
  }
});
test('erro nunca mostra a chave', async () => {
  await assert.rejects(conferir('segredo', async () => ({ ok: false, status: 401, json: async () => ({ errors: [{ message: 'chave segredo inválida' }] }) })),
    e => e.message.includes('inválida') && !e.message.includes('segredo'));
});
test('sem chave, diz o que falta', async () => {
  await assert.rejects(conferir(''), /falta BUFFER_API_KEY/);
});
