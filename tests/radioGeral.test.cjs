// Rádio para todos (MIL-LIN): a agência segura o botão e fala; os motoristas online escutam. Só a agência fala.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const carregar = arquivo => import('data:text/javascript;base64,' + fs.readFileSync(arquivo).toString('base64'));
const modulo = carregar('services/radio/RadioClient.js');
const agencia = { perfil: 'Agencia', id: 1, agenciaId: 1, chave: 'Agencia:1', nome: 'Central' };
const motorista = { perfil: 'Motorista', id: 2, agenciaId: 1, chave: 'Motorista:2', nome: 'Piloto' };
const espera = ms => new Promise(resolve => setTimeout(resolve, ms));
const ate = ms => new Date(Date.now() + ms).toISOString();
function midia(extra = {}) {
  const m = { modos: [], tocados: [], fins: 0, aberturas: [], limpezas: 0, ultimo: null, aoPedaco: null,
    abrir: async opcoes => { m.aberturas.push(opcoes || null); },
    microfone: async (modo, fn) => { m.modos.push(modo); m.aoPedaco = fn; if (modo !== 'enviando' && m.ultimo) { const u = m.ultimo; m.ultimo = null; return u; } return null; },
    tocar: p => { m.tocados.push(p); }, fimFala: () => { m.fins++; }, clear: () => { m.limpezas++; }, ...extra };
  return m;
}
async function cliente(eu, { invoke = async () => {}, bipe, media = midia() } = {}) {
  const { RadioClient } = await modulo;
  const eventos = {}, log = [], envios = [], estados = [], ref = { invoke };
  const hub = { connectionId: 'a', on: (n, fn) => { eventos[n] = fn; }, onreconnecting(fn) { eventos.reconnecting = fn; }, onreconnected() {}, onclose() {},
    invoke: (...args) => { log.push(args[0]); return ref.invoke(...args); },
    send: async (...args) => { envios.push(args); }, start: async () => {}, stop: async () => {} };
  const client = new RadioClient({ hub, media, update: s => estados.push(s), config: async () => ({ eu }), bipe });
  client.state.eu = eu; client.state.conectado = true; client.geralFimMs = 20;
  return { client, media, eventos, log, envios, estados, set invoke(fn) { ref.invoke = fn; } };
}
const fala = (n, ouvintes = 8) => ({ grupoId: -1, falante: agencia, falaAte: ate(30000), fala: n, ouvintes });

test('agência: segurar pede a vez, guarda a voz e transmite; soltar manda o último pedaço e devolve a vez', async () => {
  const bipes = [];
  const f = await cliente(agencia, { bipe: t => bipes.push(t), invoke: async (metodo, ids) => { if (metodo === 'GeralFalar') { await espera(15); assert.deepEqual(ids, [5, 7]); return fala(3, 2); } } });
  const apertando = f.client.pressGeral([5, 7]);
  // Antes da resposta do servidor: bipe, botão marcado e microfone guardando a voz, sem enviar nada.
  await espera(5);
  assert.deepEqual(bipes, ['falar']); assert.equal(f.client.state.geral.apertado, true); assert.equal(f.client.state.geral.falando, false);
  assert.deepEqual(f.media.modos, ['pronto']); assert.equal(f.envios.length, 0);
  await apertando;
  assert.deepEqual(f.media.modos, ['pronto', 'enviando']);
  assert.deepEqual([f.client.state.geral.falando, f.client.state.geral.ouvintes], [true, 2]);
  // Os pedaços saem com o número da fala dado pelo servidor.
  f.media.aoPedaco({ fala: 1, codec: 'opus', dados: 'AAAA' }); f.media.aoPedaco({ fala: 1, codec: 'opus', dados: 'BBBB' });
  assert.deepEqual(f.envios.map(e => [e[0], e[1], e[3], e[4]]), [['GeralVoz', 3, 'opus', 'AAAA'], ['GeralVoz', 3, 'opus', 'BBBB']]);
  assert.equal(f.envios[1][2], f.envios[0][2] + 1);
  f.media.ultimo = { fala: 1, codec: 'opus', dados: 'FIM=' };
  await f.client.releaseGeral();
  assert.deepEqual(f.media.modos, ['pronto', 'enviando', 'parado']);
  assert.equal(f.envios.at(-1)[4], 'FIM='); assert.deepEqual(f.log, ['GeralFalar', 'GeralLiberar']);
  assert.deepEqual([f.client.state.geral.apertado, f.client.state.geral.falando, f.client.state.geral.ouvintes], [false, false, 2]);
  // Depois de soltar, nada mais sai.
  f.media.aoPedaco({ fala: 1, codec: 'opus', dados: 'XXXX' }); assert.equal(f.envios.at(-1)[4], 'FIM=');
  // Sair do rádio para todos devolve o microfone.
  assert.deepEqual(f.media.aberturas, [null]);
  await f.client.fecharGeral();
  assert.equal(f.client.state.geral, null); assert.equal(f.media.limpezas, 1);
  await f.client.dispose();
});

test('agência: soltar antes da resposta não transmite nada', async () => {
  const f = await cliente(agencia, { invoke: async metodo => { if (metodo === 'GeralFalar') { await espera(20); return fala(1); } } });
  const apertando = f.client.pressGeral(null);
  await espera(5); await f.client.releaseGeral(); await apertando;
  f.media.aoPedaco?.({ fala: 1, codec: 'opus', dados: 'AAAA' });
  assert.equal(f.envios.length, 0); assert.ok(!f.media.modos.includes('enviando'));
  assert.deepEqual(f.log, ['GeralFalar', 'GeralLiberar']); assert.equal(f.client.state.geral.falando, false);
  await f.client.dispose();
});

test('agência: recusa do servidor solta o botão e mostra o motivo; com o rádio individual aberto, nem pede', async () => {
  const f = await cliente(agencia, { invoke: async metodo => { if (metodo === 'GeralFalar') throw new Error('HubException: Nenhum motorista online para ouvir.'); } });
  await f.client.pressGeral(null);
  assert.equal(f.client.state.erro, 'Nenhum motorista online para ouvir.'); assert.equal(f.client.state.geral.apertado, false);
  assert.equal(f.media.modos.at(-1), 'parado'); assert.equal(f.envios.length, 0);
  f.client.state.chamada = { id: '1', status: 'Ativa' };
  await f.client.pressGeral(null);
  assert.deepEqual(f.log, ['GeralFalar']);
  f.client.state.chamada = null;
  await f.client.dispose();
});

test('agência: sem microfone, devolve a vez e avisa', async () => {
  const media = midia({ microfone: async modo => { media.modos.push(modo); if (modo === 'enviando') throw new Error('Permita o microfone para falar no rádio.'); return null; } });
  const f = await cliente(agencia, { media, invoke: async metodo => metodo === 'GeralFalar' ? fala(1) : undefined });
  await f.client.pressGeral(null); await espera(5);
  assert.equal(f.client.state.erro, 'Permita o microfone para falar no rádio.'); assert.equal(f.client.state.geral.falando, false);
  assert.ok(f.log.includes('GeralLiberar'));
  await f.client.dispose();
});

test('motorista (navegador): aviso na tela, bipe a cada fala e a voz toca sem abrir o microfone', async () => {
  const bipes = [];
  const f = await cliente(motorista, { bipe: t => bipes.push(t) });
  f.eventos.GrupoRadio(fala(4));
  assert.deepEqual([f.client.state.ouvindoGeral.nome, f.client.state.ouvindoGeral.fala], ['Central', 4]); assert.deepEqual(bipes, ['ouvir']);
  f.eventos.GrupoVoz({ grupoId: -1, fala: 4, seq: 0, codec: 'opus', dados: 'AAAA' }); f.eventos.GrupoVoz({ grupoId: -1, fala: 4, seq: 1, codec: 'opus', dados: 'BBBB' });
  await espera(5);
  assert.deepEqual(f.media.aberturas, [{ soOuvir: true }]); assert.deepEqual(f.media.modos, []);
  assert.deepEqual(f.media.tocados.map(p => [p.fala, p.dados]), [[1000004, 'AAAA'], [1000004, 'BBBB']]);
  // O mesmo aviso repetido não toca o bipe de novo; a fala seguinte, sim.
  f.eventos.GrupoRadio(fala(4)); assert.deepEqual(bipes, ['ouvir']);
  // Fim da fala: o tocador fecha a fala, o aviso sai logo depois e o áudio é devolvido.
  f.eventos.GrupoRadio({ grupoId: -1, falante: null, falaAte: null, fala: 4 });
  assert.equal(f.media.fins, 1); assert.ok(f.client.state.ouvindoGeral);
  await espera(40);
  assert.equal(f.client.state.ouvindoGeral, null); assert.equal(f.media.limpezas, 1);
  f.eventos.GrupoRadio(fala(5)); assert.deepEqual(bipes, ['ouvir', 'ouvir']);
  // O motorista não fala por aqui.
  assert.equal(f.envios.length, 0); assert.deepEqual(f.log, []);
  await f.client.dispose();
});

test('motorista (Android): o rádio nativo toca; a tela só mostra o aviso', async () => {
  const f = await cliente(motorista, { media: midia({ nativo: true }) });
  f.eventos.GrupoRadio(fala(1)); f.eventos.GrupoVoz({ grupoId: -1, fala: 1, seq: 0, codec: 'opus', dados: 'AAAA' });
  await espera(5);
  assert.ok(f.client.state.ouvindoGeral); assert.deepEqual(f.media.tocados, []); assert.deepEqual(f.media.aberturas, []);
  f.eventos.GrupoRadio({ grupoId: -1, falante: null, falaAte: null, fala: 1 }); await espera(40);
  assert.equal(f.client.state.ouvindoGeral, null); assert.equal(f.media.limpezas, 0);
  await f.client.dispose();
});

test('motorista: rádio individual aberto tem a preferência, e grupo de outro id é ignorado', async () => {
  const f = await cliente(motorista);
  f.eventos.GrupoRadio({ ...fala(1), grupoId: 12 }); f.eventos.GrupoVoz({ grupoId: 12, fala: 1, seq: 0, codec: 'opus', dados: 'AAAA' });
  assert.equal(f.client.state.ouvindoGeral, null); assert.deepEqual(f.media.tocados, []);
  f.client.state.chamada = { id: '1', status: 'Ativa' };
  f.eventos.GrupoVoz({ grupoId: -1, fala: 2, seq: 0, codec: 'opus', dados: 'AAAA' });
  assert.deepEqual(f.media.tocados, []);
  f.client.state.chamada = null;
  await f.client.dispose();
});

test('agência não trata o aviso de fala como ouvinte', async () => {
  const f = await cliente(agencia);
  f.eventos.GrupoRadio(fala(1)); f.eventos.GrupoVoz({ grupoId: -1, fala: 1, seq: 0, codec: 'opus', dados: 'AAAA' });
  assert.equal(f.client.state.ouvindoGeral, null); assert.deepEqual(f.media.tocados, []);
  await f.client.dispose();
});
