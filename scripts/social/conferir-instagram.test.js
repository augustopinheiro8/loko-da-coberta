// Testes da conferência do Instagram, sem rede. Uso: node --test scripts/social/
const test = require('node:test');
const assert = require('node:assert');
const { conferir } = require('./conferir-instagram');

const resposta = (corpo, ok = true) => ({ ok, status: ok ? 200 : 400, json: async () => corpo });

test('lê a conta e o limite, com ou sem a lista "data"', async () => {
  const conta = { user_id: '17', username: 'loko', account_type: 'Business' };
  for (const me of [conta, { data: [conta] }]) {
    const urls = [];
    const r = await conferir('segredo', async (u, o) => {
      urls.push(u);
      assert.ok(!o.method); // só leitura
      return resposta(u.includes('/me?') ? me : { data: [{ quota_usage: 2, config: { quota_total: 50 } }] });
    });
    assert.deepStrictEqual(r, { usuario: 'loko', tipo: 'Business', usados: 2, total: 50 });
    assert.ok(urls[1].includes('/17/content_publishing_limit?'));
  }
});
test('erro nunca mostra o token', async () => {
  await assert.rejects(conferir('segredo', async () => resposta({ error: { message: 'token segredo inválido' } }, false)),
    e => e.message.includes('inválido') && !e.message.includes('segredo'));
  await assert.rejects(conferir('segredo', async u => { throw new Error('falha em ' + u); }), e => !e.message.includes('segredo'));
});
test('sem token, diz o que falta', async () => {
  await assert.rejects(conferir(''), /falta IG_TOKEN/);
});
