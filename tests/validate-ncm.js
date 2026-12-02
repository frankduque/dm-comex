/* Valida tributos por NCM e o fallback para itens sem NCM.
   Uso: node tests/validate-ncm.js */
'use strict';

var path = require('path');
require(path.join(__dirname, '..', 'js', 'calc.js'));
var Calc = globalThis.DMCalc;

var payload = {
  params: {
    cambio: 5, cont: 1, frete: 0, seguro: 0,
    ii: 16.2, ipi: 0, pis: 0, cofins: 0, icms: 0,
    dm: 0, dmpct: 5, dmmin: 0
  },
  itens: [
    { cod: 'A', nome: 'Produto A', ncm: 'NCM-A', qtd: 10, fob: 10, cbm: 0, kg: 0 },
    { cod: 'B', nome: 'Produto B', ncm: 'NCM-B', qtd: 10, fob: 10, cbm: 0, kg: 0 },
    { cod: 'C', nome: 'Sem NCM', ncm: '', qtd: 10, fob: 10, cbm: 0, kg: 0 }
  ],
  despesas: []
};

var ncms = [
  { codigo: 'NCM-A', descricao: 'A', ii: 10, ipi: 0, pis: 0, cofins: 0, icms: 0 },
  { codigo: 'NCM-B', descricao: 'B', ii: 20, ipi: 0, pis: 0, cofins: 0, icms: 0 }
];

var r = Calc.compute(payload, { ncms: ncms });
var sum = function (a) { return a.reduce(function (x, y) { return x + y; }, 0); };
var falhas = 0;

function ok(label, got, want) {
  var pass = Math.abs(got - want) <= 0.01;
  if (!pass) falhas++;
  console.log((pass ? 'OK  ' : 'FALHA ') + label.padEnd(42) + ' app=' + got.toFixed(2).padStart(10) + '  esperado=' + want.toFixed(2));
}

console.log('Tributos por NCM\n');
ok('II do item A (NCM 10%)', r.ii[0], 50);
ok('II do item B (NCM 20%)', r.ii[1], 100);
ok('II do item C (fallback 16,2%)', r.ii[2], 81);
ok('Total de tributos', r.summary.tributos, 231);
ok('Custo total', r.summary.custoTotal, 1731);
console.log('\nFontes das alíquotas: ' + r.itemRates.map(function (x) { return x.source; }).join(', '));
if (r.itemRates[0].source !== 'ncm' || r.itemRates[1].source !== 'ncm' || r.itemRates[2].source !== 'legacy') {
  falhas++;
  console.log('FALHA nas fontes das alíquotas');
}

process.exit(falhas ? 1 : 0);
