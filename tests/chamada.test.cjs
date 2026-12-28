const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

const ch = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(require.resolve('../services/chamada.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports: ch });

test('a chamada conta 5, 4, 3, 2, 1, mostra a saída da moto e só então libera a corrida', () => {
  const inicio = 1_000_000;
  let c = ch.novaContagem(inicio);
  const vistos = [c.segundos];
  for (let ms = 0; ms <= 8000; ms += 100) {
    c = ch.andarContagem(c, inicio + ms);
    if (!c.ativa) { assert.ok(ms >= 5000 + ch.SAIDA_MS && ms <= 5100 + ch.SAIDA_MS, `terminou em ${ms} ms`); break; }
    if (vistos.at(-1) !== c.segundos) vistos.push(c.segundos);
  }
  assert.deepEqual(vistos, [5, 4, 3, 2, 1, 0]);
  assert.equal(c.ativa, false);
});

test('celular que pausou o app no meio da contagem não fica preso na chamada', () => {
  const c = ch.novaContagem(0);
  assert.equal(ch.andarContagem(c, 60_000).ativa, false);
});

test('sem mudança de segundo, a tela não redesenha', () => {
  const c = ch.novaContagem(0);
  assert.equal(ch.andarContagem(c, 100), c);
  assert.equal(ch.andarContagem(ch.SEM_CHAMADA, 100), ch.SEM_CHAMADA);
});
