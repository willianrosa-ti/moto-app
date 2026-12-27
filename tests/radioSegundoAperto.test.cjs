// Apertar o botão do rádio de novo logo depois de soltar: o som do botão toca sempre e o novo pedido da vez
// nunca atropela a devolução da fala anterior.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const carregar = arquivo => import('data:text/javascript;base64,' + fs.readFileSync(arquivo).toString('base64'));
const modulo = carregar('services/radio/RadioClient.js');
const a = { chave: 'Motorista:1', nome: 'Eu' }, b = { chave: 'Motorista:2', nome: 'Colega' };
const espera = ms => new Promise(resolve => setTimeout(resolve, ms));
const ate = ms => new Date(Date.now() + ms).toISOString();
const chamada = (patch = {}) => ({ id: '1', origem: a, destino: b, origemAparelho: 'a', destinoAparelho: 'b', status: 'Ativa', servidor: true,
  falante: null, falaAte: null, expiraEm: ate(60000), versao: 1, ...patch });

// Servidor de mentira com a mesma regra do de verdade: pedir a vez com alguém falando (inclusive eu mesmo, antes de
// a devolução chegar) é recusado. atraso: quanto cada resposta demora (a rede do celular).
function servidor({ atrasoSoltar = 0 } = {}) {
  const s = { falante: null, versao: 1, pedidos: [], soltar: null };
  s.invoke = async (metodo, id, acao) => {
    s.pedidos.push(acao);
    if (acao === 'PedirFala') {
      if (s.falante) throw new Error('HubException: Aguarde a outra pessoa terminar de falar.');
      s.falante = a.chave;
      return chamada({ falante: a.chave, falaAte: ate(30000), versao: ++s.versao });
    }
    if (acao === 'LiberarFala') {
      if (s.falante === a.chave) s.falante = null;
      const resposta = chamada({ versao: ++s.versao });
      if (atrasoSoltar) await espera(atrasoSoltar);
      return resposta;
    }
    return chamada({ versao: ++s.versao });
  };
  return s;
}
async function cliente(s, { atrasoMicrofone = 0 } = {}) {
  const { RadioClient } = await modulo;
  const bipes = [], modos = [];
  const hub = { connectionId: 'a', on() {}, onreconnecting() {}, onreconnected() {}, onclose() {}, invoke: (...args) => s.invoke(...args),
    send: async () => {}, start: async () => {}, stop: async () => {} };
  const media = { abrir: async () => {}, tocar() {}, fimFala() {}, clear() {},
    microfone: async modo => { if (modo === 'parado' && atrasoMicrofone) await espera(atrasoMicrofone); modos.push(modo); return null; } };
  const client = new RadioClient({ hub, media, update() {}, config: async () => ({ eu: a }), bipe: tipo => { bipes.push(tipo); } });
  client.state.eu = a; client.state.conectado = true; client.state.chamada = chamada();
  return { client, bipes, modos };
}

test('rádio: apertar de novo antes de o servidor confirmar a devolução toca o som e fala normalmente', async () => {
  const s = servidor({ atrasoSoltar: 60 });
  const f = await cliente(s);
  await f.client.press(); await espera(5);
  assert.deepEqual(f.bipes, ['falar']); assert.equal(f.modos.at(-1), 'enviando');
  const soltar = f.client.release(); await espera(10);
  // Segundo aperto com a devolução ainda a caminho.
  const apertar = f.client.press(); await espera(5);
  assert.deepEqual(f.bipes, ['falar', 'falar'], 'o som do botão toca no segundo aperto');
  assert.equal(f.client.state.apertado, true);
  // O microfone já guarda a voz, mas nada é enviado com a vez antiga.
  assert.equal(f.modos.at(-1), 'pronto');
  await soltar; await apertar; await espera(10);
  assert.deepEqual(s.pedidos, ['PedirFala', 'LiberarFala', 'PedirFala']);
  assert.equal(f.client.state.erro, ''); assert.equal(f.client.state.chamada.falante, a.chave); assert.equal(f.modos.at(-1), 'enviando');
  await f.client.release();
  assert.equal(f.client.state.chamada.falante, null); assert.equal(f.modos.at(-1), 'parado');
  await f.client.dispose();
});

test('rádio: apertar de novo com o microfone ainda fechando não leva recusa do servidor', async () => {
  const s = servidor();
  const f = await cliente(s, { atrasoMicrofone: 60 });
  await f.client.press(); await espera(5);
  const soltar = f.client.release(); await espera(10);
  // A devolução ainda nem saiu (o microfone está fechando): o novo pedido tem de esperar por ela.
  assert.deepEqual(s.pedidos, ['PedirFala']);
  const apertar = f.client.press(); await espera(5);
  assert.deepEqual(f.bipes, ['falar', 'falar']);
  await soltar; await apertar; await espera(10);
  assert.deepEqual(s.pedidos, ['PedirFala', 'LiberarFala', 'PedirFala']);
  assert.equal(f.client.state.erro, ''); assert.equal(f.client.state.chamada.falante, a.chave); assert.equal(f.modos.at(-1), 'enviando');
  await f.client.dispose();
});

test('rádio: apertar e soltar de novo antes de a devolução terminar não pede a vez nem deixa o microfone aberto', async () => {
  const s = servidor({ atrasoSoltar: 60 });
  const f = await cliente(s);
  await f.client.press(); await espera(5);
  const soltar1 = f.client.release(); await espera(10);
  const apertar = f.client.press(); await espera(5);
  const soltar2 = f.client.release();
  await Promise.all([soltar1, apertar, soltar2]); await espera(10);
  assert.equal(s.pedidos.filter(p => p === 'PedirFala').length, 1);
  assert.equal(s.falante, null); assert.equal(f.client.state.apertado, false); assert.equal(f.modos.at(-1), 'parado');
  assert.equal(f.client.state.erro, '');
  await f.client.dispose();
});

test('rádio: três falas seguidas, cada aperto com o seu som', async () => {
  const s = servidor({ atrasoSoltar: 30 });
  const f = await cliente(s, { atrasoMicrofone: 20 });
  for (let i = 0; i < 3; i++) {
    const apertar = f.client.press(); await espera(5);
    assert.equal(f.bipes.length, i + 1);
    await apertar; await espera(5);
    assert.equal(f.client.state.chamada.falante, a.chave, `fala ${i + 1}`);
    f.client.release(); await espera(5);
  }
  await espera(120);
  assert.equal(f.client.state.erro, ''); assert.equal(s.falante, null);
  await f.client.dispose();
});

test('rádio: toques rápidos no botão (soltar antes de o servidor responder) tocam o som em todos e não deixam a vez presa', async () => {
  // Rede lenta nos dois sentidos: cada resposta leva 40 ms e os toques vêm a cada 25 ms.
  const s = servidor({ atrasoSoltar: 40 });
  const pedir = s.invoke;
  s.invoke = async (metodo, id, acao) => { const r = await pedir(metodo, id, acao); if (acao === 'PedirFala') await espera(40); return r; };
  const f = await cliente(s, { atrasoMicrofone: 10 });
  for (let i = 0; i < 4; i++) {
    f.client.press(); await espera(15);
    assert.equal(f.bipes.length, i + 1, `toque ${i + 1}`);
    f.client.release(); await espera(10);
  }
  await espera(600);
  assert.equal(f.client.state.erro, ''); assert.equal(s.falante, null); assert.equal(f.client.state.chamada.falante, null);
  assert.equal(f.client.state.apertado, false); assert.equal(f.modos.at(-1), 'parado');
  // Depois da sequência, uma fala normal continua funcionando.
  await f.client.press(); await espera(5);
  assert.equal(f.bipes.length, 5); assert.equal(f.client.state.chamada.falante, a.chave); assert.equal(f.modos.at(-1), 'enviando');
  await f.client.dispose();
});

test('rádio: com o outro falando, o botão continua sem som e com o aviso', async () => {
  const s = servidor(); s.falante = b.chave;
  const f = await cliente(s);
  f.client.state.chamada = chamada({ falante: b.chave, falaAte: ate(20000) });
  await f.client.press();
  assert.deepEqual(f.bipes, []); assert.equal(f.client.state.erro, 'Aguarde a outra pessoa terminar de falar.');
  await f.client.dispose();
});

