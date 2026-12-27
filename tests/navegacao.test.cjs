const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

const nav = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(require.resolve('../services/navegacao.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports: nav, encodeURIComponent });

test('com a localização do passageiro, o Waze e o Maps vão até o ponto exato', () => {
  const ponto = { latitude: -22.97123, longitude: -49.86789 };
  assert.equal(nav.linkNavegacao('waze', 'Rua A - Centro (localização enviada)', ponto), 'https://waze.com/ul?ll=-22.97123,-49.86789&navigate=yes');
  assert.equal(nav.linkNavegacao('maps', 'Rua A - Centro (localização enviada)', ponto), 'https://www.google.com/maps/dir/?api=1&destination=-22.97123,-49.86789');
});

test('endereço escrito continua sendo buscado pelo texto, como antes', () => {
  assert.equal(nav.linkNavegacao('waze', 'Rua Paraná, 420', null), `https://waze.com/ul?q=${encodeURIComponent('Rua Paraná, 420')}&navigate=yes`);
  assert.equal(nav.linkNavegacao('maps', 'Rua Paraná, 420'), `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent('Rua Paraná, 420')}`);
});

test('observações entre parênteses não entram na busca do mapa', () => {
  for (const [texto, busca] of [
    ['Rua Paraná, 420 - Centro (perto da padaria)', 'Rua Paraná, 420 - Centro'],
    ['Senac (Rua Duque de Caxias, 679 - Centro)', 'Senac, Rua Duque de Caxias, 679 - Centro'],
    ['Senac (Rua Duque de Caxias, 679 - Centro) (portão dos fundos)', 'Senac, Rua Duque de Caxias, 679 - Centro'],
    ['Rua A - Centro (localização enviada)', 'Rua A - Centro'],
    ['Praça da Matriz', 'Praça da Matriz'],
  ]) assert.equal(nav.enderecoParaBusca(texto), busca);
});
