const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function carregar(arquivo, modulos = {}) {
  const exports = {};
  const codigo = ts.transpileModule(fs.readFileSync(require.resolve(arquivo), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  vm.runInNewContext(codigo, { exports, require: nome => modulos[nome], Date, Number, Math, String });
  return exports;
}

function celular() {
  const guardado = new Map();
  return { guardado, modulo: { getItem: async k => guardado.get(k) ?? null, setItem: async (k, v) => { guardado.set(k, v); }, removeItem: async k => { guardado.delete(k); } } };
}

test('meta diária: aceita o valor do jeito que o motorista digita', () => {
  const { lerMeta } = carregar('../services/metaDiaria.ts', { '@react-native-async-storage/async-storage': celular().modulo });
  assert.equal(lerMeta('150'), 150);
  assert.equal(lerMeta('150,50'), 150.5);
  assert.equal(lerMeta('R$ 1.200,00'), 1200);
  assert.equal(lerMeta('1.200'), 1200);
  assert.equal(lerMeta('150.5'), 150.5);
  for (const invalido of ['', '0', 'abc', '12,5,3', '-', '1000000']) assert.equal(lerMeta(invalido), null, invalido);
});

test('meta diária: mostra quanto falta e, depois de batida, quanto passou', () => {
  const { resumoMeta } = carregar('../services/metaDiaria.ts', { '@react-native-async-storage/async-storage': celular().modulo });
  const falta = resumoMeta(150, 96);
  assert.equal(falta.falta, 54); assert.equal(falta.passou, 0); assert.equal(falta.batida, false); assert.equal(Math.round(falta.fracao * 100), 64);
  const batida = resumoMeta(150, 162.5);
  assert.equal(batida.falta, 0); assert.equal(batida.passou, 12.5); assert.equal(batida.batida, true); assert.equal(batida.fracao, 1);
  const exata = resumoMeta(150, 150);
  assert.equal(exata.falta, 0); assert.equal(exata.batida, true);
  const semCorrida = resumoMeta(150, 0);
  assert.equal(semCorrida.falta, 150); assert.equal(semCorrida.fracao, 0);
  // Centavos não viram dízima.
  assert.equal(resumoMeta(100, 33.33).falta, 66.67);
});

test('financeiro: o valor de cada horário sai com R$ na frente', () => {
  const { reaisCurto } = carregar('../services/metaDiaria.ts', { '@react-native-async-storage/async-storage': celular().modulo });
  assert.equal(reaisCurto(96), 'R$ 96');
  assert.equal(reaisCurto(8.4), 'R$ 8');
  assert.equal(reaisCurto(1250), 'R$ 1.250');
  assert.equal(reaisCurto(0), 'R$ 0');
});

test('meta diária: fica guardada no celular, separada por conta, e pode ser removida', async () => {
  const { guardado, modulo } = celular();
  const meta = carregar('../services/metaDiaria.ts', { '@react-native-async-storage/async-storage': modulo });
  guardado.set('idMotorista', '7');
  assert.equal(await meta.buscarMeta(), null);
  await meta.guardarMeta(180);
  assert.equal(await meta.buscarMeta(), 180);
  // Outra conta no mesmo celular não vê a meta da primeira.
  guardado.set('idMotorista', '9');
  assert.equal(await meta.buscarMeta(), null);
  guardado.set('idMotorista', '7');
  await meta.guardarMeta(null);
  assert.equal(await meta.buscarMeta(), null);
});

test('notificações: aviso e resposta do suporte somem depois de 24 horas', () => {
  const avisos = carregar('../services/avisos.ts', { './motoristaApi': {} });
  const agora = Date.parse('2026-12-29T18:00:00Z');
  assert.equal(avisos.avisoValido({ criadoEm: '2026-12-28T18:00:01Z' }, agora), true);
  assert.equal(avisos.avisoValido({ criadoEm: '2026-12-28T18:00:00Z' }, agora), false);
  const local = d => new Date(agora - d).toISOString().slice(0, 19); // sem fuso, como o suporte envia
  const deslocamento = new Date(agora).getTimezoneOffset() * 60000;
  const semFuso = atras => local(atras + deslocamento);
  assert.equal(avisos.respostaValida({ dataResposta: semFuso(23 * 3600000) }, agora), true);
  assert.equal(avisos.respostaValida({ dataResposta: semFuso(25 * 3600000) }, agora), false);
  // Sem data de resposta, vale a data do chamado; sem data nenhuma, não some.
  assert.equal(avisos.respostaValida({ dataEnvio: semFuso(25 * 3600000) }, agora), false);
  assert.equal(avisos.respostaValida({}, agora), true);
});
