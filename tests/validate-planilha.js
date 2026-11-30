/* Valida o motor de cálculo contra o caso da planilha 301126 (1 produto).
   Uso: node tests/validate-planilha.js */
'use strict';

var path = require('path');
var fs = require('fs');

require(path.join(__dirname, '..', 'js', 'calc.js'));
var Calc = globalThis.DMCalc;

var caso = JSON.parse(fs.readFileSync(path.join(__dirname, 'planilha-301126.case.json'), 'utf8'));
var r = Calc.compute(caso.payload);
var s = r.summary;
var sum = function (arr) { return arr.reduce(function (a, b) { return a + b; }, 0); };

var checks = [
  ['FOB em BRL', s.fobBrl, caso.esperado.fobBrl],
  ['Frete internacional', sum(r.freight), caso.esperado.freteBrl],
  ['Seguro internacional', sum(r.insurance), caso.esperado.seguroBrl],
  ['Valor aduaneiro', sum(r.va), caso.esperado.valorAduaneiro],
  ['II', sum(r.ii), caso.esperado.ii],
  ['PIS', sum(r.pis), caso.esperado.pis],
  ['COFINS', sum(r.cof), caso.esperado.cofins],
  ['ICMS', sum(r.icms), caso.esperado.icms],
  ['Despesas (com frete, sem comissão)', sum(r.expenses), caso.esperado.despesas],
  ['Custo bruto (com créditos)', s.custoBase, caso.esperado.custoBruto],
  ['Créditos PIS+COFINS', s.creditos, caso.esperado.creditos],
  ['Custo líquido (bruto - créditos)', s.custoBase - s.creditos, caso.esperado.custoLiquido],
  ['Comissão 5% (sem mínimo)', s.dmPercentual, caso.esperado.comissao5pct]
];

var fmt = function (v) { return Calc.dec(v, 2).padStart(14); };
var falhas = 0;

console.log('\nCaso: ' + caso.descricao + '\n');
console.log('LINHA'.padEnd(44) + 'APP'.padStart(14) + 'PLANILHA'.padStart(14) + '  STATUS');
console.log('-'.repeat(90));
checks.forEach(function (c) {
  var ok = Math.abs(c[1] - c[2]) <= 0.01;
  if (!ok) falhas++;
  console.log(c[0].padEnd(44) + fmt(c[1]) + fmt(c[2]) + '  ' + (ok ? 'OK' : 'DIVERGE'));
});
console.log('-'.repeat(90));

var un = function (v) { return (v / r.totalQty).toFixed(2); };
console.log('\nCusto unitário (392 un):');
console.log('  líquido (planilha E93)          ' + un(caso.esperado.custoLiquido));
console.log('  bruto (planilha E83)            ' + un(caso.esperado.custoBruto));
console.log('  bruto + comissão 5%             ' + un(caso.esperado.custoBruto + caso.esperado.comissao5pct));
console.log('  bruto + comissão mínima 15k     ' + un(caso.esperado.custoBruto + 15000) + '  <- app hoje');
console.log('  líquido + comissão 5%           ' + un(caso.esperado.custoLiquido + caso.esperado.comissao5pct));

console.log('\nPontos de decisão (não são erro aritmético):');
console.log('  Comissão app:        ' + Calc.brl(s.comissao) + ' (mínimo ' + Calc.brl(s.dmMinimo) + ')');
console.log('  Comissão planilha:   ' + Calc.brl(caso.esperado.comissao5pct) + ' (só 5%, ignora o mínimo do rótulo)');
console.log('  Custo app:           ' + Calc.brl(s.custoTotal) + ' (bruto + comissão)');
console.log('  Custo líquido:       ' + Calc.brl(caso.esperado.custoLiquido) + ' (planilha não inclui comissão)');

process.exit(falhas ? 1 : 0);
