/* DM Comex — motor de cálculo (sem DOM).
   Porte fiel do modelo "Custo e preço por produto" (PI MT-A261116). */
(function (global) {
  'use strict';

  var DEFAULTS = {
    cambio: 5.8,
    cont: 1,
    cbmCont: 76,
    seguro: 60,
    ii: 16.2,
    ipi: 0,
    pis: 2.1,
    cofins: 9.65,
    icms: 0,
    margem: 0,
    impv: 3.65,
    dm: 1,
    dmpct: 5,
    dmmin: 15000
  };

  /* Despesas padrão de nacionalização. kind = linha fixa usada pelo modelo:
     'frete' entra no valor aduaneiro; 'siscomex' entra na base do ICMS. */
  var DEFAULT_EXPENSES = [
    { id: 'siscomex', nome: 'Taxa Siscomex', v: 154.3, cur: 'BRL', crit: 'FOB', kind: 'siscomex' },
    { id: 'frete', nome: 'Frete internacional', v: 5500, cur: 'USD', crit: 'CBM', kind: 'frete' },
    { id: 'doc-bl', nome: 'Documentação BL fee', v: 580, cur: 'BRL', crit: 'CBM' },
    { id: 'sea-cont', nome: 'Sea cont protect essencial fee', v: 180, cur: 'BRL', crit: 'CBM' },
    { id: 'handling-agent', nome: 'Handling agent fee', v: 125, cur: 'USD', crit: 'CBM' },
    { id: 'isps', nome: 'Sea ISPS terminal', v: 80, cur: 'USD', crit: 'CBM' },
    { id: 'security-fcl', nome: 'Sea security FCL', v: 1300, cur: 'BRL', crit: 'CBM' },
    { id: 'terminal-service', nome: 'Terminal service handling', v: 1430, cur: 'BRL', crit: 'CBM' },
    { id: 'rodoviario', nome: 'Transporte rodoviário DTA SP-GO', v: 12500, cur: 'BRL', crit: 'CBM' },
    { id: 'armazenagem', nome: 'Armazenagem', v: 8500, cur: 'BRL', crit: 'CBM' },
    { id: 'origin-charges', nome: 'Sea origin charges fee', v: 1200, cur: 'USD', crit: 'CBM' },
    { id: 'pick-up', nome: 'Sea pick up FCL', v: 0, cur: 'BRL', crit: 'CBM' },
    { id: 'handling-service', nome: 'Handling service', v: 1430, cur: 'BRL', crit: 'CBM' },
    { id: 'sindical', nome: 'Recolhimento sindical', v: 290, cur: 'USD', crit: 'FOB' },
    { id: 'despachante', nome: 'Serviços profissionais despachante', v: 1800, cur: 'BRL', crit: 'FOB' }
  ];

  var EXAMPLE = {
    titulo: 'PI MT-A261116',
    cliente: 'Canal da Obra',
    referencia: 'MT-A261116',
    itens: [
      { cod: '9121', nome: 'Vaso sifonado monobloco 690x390x775', qtd: 346, fob: 31.5, cbm: 0.173, kg: 50.5 },
      { cod: '8001', nome: 'Cuba de apoio 570x360x120', qtd: 90, fob: 8.8, cbm: 0.031, kg: 9.1 },
      { cod: '8002', nome: 'Cuba de apoio 480x370x130', qtd: 90, fob: 7.8, cbm: 0.026, kg: 12 },
      { cod: '8011', nome: 'Cuba de apoio 400x400x155', qtd: 120, fob: 7.8, cbm: 0.03, kg: 9.2 }
    ]
  };

  var money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (v == null) return 0;
    var s = String(v).trim();
    if (!s) return 0;
    s = s.replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
    var n = parseFloat(s);
    return isFinite(n) ? n : 0;
  }

  function brl(v) { return money.format(num(v)); }
  function int(v) { return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(num(v)); }
  function dec(v, d) {
    return new Intl.NumberFormat('pt-BR', {
      minimumFractionDigits: d == null ? 0 : d,
      maximumFractionDigits: d == null ? 2 : d
    }).format(num(v));
  }

  function clone(v) { return JSON.parse(JSON.stringify(v)); }

  function compute(payload) {
    payload = payload || {};
    var p = Object.assign({}, DEFAULTS, payload.params || {});
    var items = Array.isArray(payload.itens) ? payload.itens : [];
    var exps = Array.isArray(payload.despesas) ? payload.despesas : [];

    var c = num(p.cambio);
    var cnt = items.length;
    var I = items.map(function (_, i) { return i; });
    var sum = function (a) { return a.reduce(function (x, y) { return x + y; }, 0); };
    var zeros = function () { return I.map(function () { return 0; }); };

    var q = items.map(function (it) { return num(it.qtd); });
    var totalQty = sum(q);

    var bases = {
      FOB: items.map(function (it) { return num(it.qtd) * num(it.fob); }),
      CBM: items.map(function (it) { return num(it.qtd) * num(it.cbm); }),
      PESO: items.map(function (it) { return num(it.qtd) * num(it.kg); }),
      QTD: q
    };

    function share(k) {
      var base = bases[k] || bases.FOB;
      var total = sum(base);
      return base.map(function (x) { return total ? x / total : 0; });
    }

    /* ---- câmbio e despesas ---- */
    var fob = bases.FOB.map(function (x) { return x * c; });

    var expenseTotals = exps.map(function (e) {
      return num(e.v) * (e.cur === 'USD' ? c : 1);
    });

    var alloc = exps.map(function (e, j) {
      var sh = share(e.crit);
      return I.map(function (i) { return sh[i] * expenseTotals[j]; });
    });

    var ex = I.map(function (i) {
      return sum(alloc.map(function (a) { return a[i]; }));
    });

    function kindAlloc(kind) {
      var out = zeros();
      exps.forEach(function (e, j) {
        if (e.kind === kind) {
          for (var i = 0; i < cnt; i++) out[i] += alloc[j][i];
        }
      });
      return out;
    }

    var freight = kindAlloc('frete');
    var siscomex = kindAlloc('siscomex');
    var fobShare = share('FOB');
    var insurance = fobShare.map(function (s) { return s * num(p.seguro) * c; });

    /* ---- tributos de importação ---- */
    var va = I.map(function (i) { return fob[i] + freight[i] + insurance[i]; });
    var ii = va.map(function (v) { return v * num(p.ii) / 100; });
    var ipi = I.map(function (i) { return (va[i] + ii[i]) * num(p.ipi) / 100; });
    var pis = va.map(function (v) { return v * num(p.pis) / 100; });
    var cof = va.map(function (v) { return v * num(p.cofins) / 100; });
    var icmsPct = num(p.icms);

    var icms = I.map(function (i) {
      var b = va[i] + ii[i] + ipi[i] + pis[i] + cof[i] + siscomex[i];
      return icmsPct < 100 ? b / (1 - icmsPct / 100) * icmsPct / 100 : 0;
    });

    var cred = I.map(function (i) { return ipi[i] + pis[i] + cof[i] + icms[i]; });
    var gross = I.map(function (i) { return fob[i] + ex[i] + insurance[i] + ii[i] + cred[i]; });

    /* ---- comissão DM Comex ---- */
    var grossTotal = sum(gross);
    var dmT = Math.max(grossTotal * num(p.dmpct) / 100, num(p.dmmin));
    var dm = fobShare.map(function (s) { return s * dmT; });

    var net0 = I.map(function (i) { return fob[i] + ex[i] + insurance[i] + ii[i]; });
    var net1 = I.map(function (i) { return net0[i] + dm[i]; });
    var gr0 = I.map(function (i) { return net0[i] + cred[i]; });
    var gr1 = I.map(function (i) { return net1[i] + cred[i]; });

    var includesDM = num(p.dm) === 1;
    var net = includesDM ? net1 : net0;
    var gr = includesDM ? gr1 : gr0;
    var bs = net;

    /* ---- custos unitários ---- */
    function perUnit(arr) {
      return I.map(function (i) { return q[i] ? arr[i] / q[i] : 0; });
    }
    var un0 = perUnit(net0);
    var un1 = perUnit(net1);
    var ug0 = perUnit(gr0);
    var ug1 = perUnit(gr1);
    var un = includesDM ? un1 : un0;
    var ug = includesDM ? ug1 : ug0;

    /* ---- preço e margem ---- */
    var margem = num(p.margem);
    var impv = num(p.impv);
    var hasMargin = margem > 0;
    var dv = 1 - (margem + impv) / 100;
    var priceFor = function (u) { return hasMargin && dv > 0 ? Math.round(u / dv * 100) / 100 : 0; };
    var pl = un.map(priceFor);
    var pb = ug.map(priceFor);
    var pr = pl;
    var tv = I.map(function (i) { return pr[i] * q[i]; });
    var lu = I.map(function (i) { return tv[i] * (1 - impv / 100) - bs[i]; });

    /* ---- linhas do resultado ---- */
    function row(label, values, opts) {
      opts = opts || {};
      return {
        label: label,
        values: values,
        strong: !!opts.strong,
        unit: !!opts.unit,
        hideNoMargin: !!opts.hideNoMargin,
        integer: !!opts.integer,
        total: 0
      };
    }

    var rows = [
      row('Valor FOB', fob),
      row('(+) Despesas de nacionalização', ex),
      row('(+) Seguro', insurance),
      row('(+) Imposto de importação (II)', ii),
      row('(+) Tributos recuperáveis na importação (PIS, COFINS, IPI, ICMS)', cred),
      row('(=) CUSTO BRUTO DE AQUISIÇÃO (linha 83 do modelo)', gr0, { strong: true }),
      row('(−) Abatimento dos créditos tributários', cred.map(function (v) { return -v; })),
      row('(=) CUSTO LÍQUIDO DE AQUISIÇÃO (linha 93 do modelo)', net0, { strong: true }),
      row('(+) Comissão DM Comex', dm),
      row('(=) Custo líquido + comissão DM Comex', net1, { strong: true }),
      row('Valor aduaneiro', va),
      row('Quantidade', q, { integer: true }),
      row('Custo BRUTO unitário (linha 83)', ug0, { unit: true }),
      row('Custo LÍQUIDO unitário (linha 93)', un0, { unit: true }),
      row('Custo líquido unitário + DM Comex', un1, { unit: true }),
      row('Preço de venda unitário', pr, { unit: true, hideNoMargin: true }),
      row('Total de venda', tv, { hideNoMargin: true }),
      row('Lucro bruto estimado', lu, { hideNoMargin: true })
    ];

    rows.forEach(function (r) {
      if (r.unit) {
        r.total = totalQty ? sum(r.values.map(function (v, i) { return v * q[i]; })) / totalQty : 0;
      } else {
        r.total = sum(r.values);
      }
    });

    var totalSale = sum(tv);
    var totalProfit = sum(lu);
    var volumeTotal = sum(bases.CBM);
    var cbmPorContainer = num(p.cbmCont);
    var containerCount = Math.max(num(p.cont), 1);
    var capacidade = cbmPorContainer * containerCount;

    return {
      p: p,
      items: items,
      exps: exps,
      q: q,
      totalQty: totalQty,
      c: c,
      bases: bases,
      cbmTotal: bases.CBM,
      fob: fob,
      expenseTotals: expenseTotals,
      expenses: ex,
      freight: freight,
      siscomex: siscomex,
      insurance: insurance,
      va: va,
      ii: ii,
      ipi: ipi,
      pis: pis,
      cof: cof,
      icms: icms,
      cred: cred,
      gross: gross,
      dmTotal: dmT,
      dm: dm,
      net: net,
      net0: net0,
      net1: net1,
      grossCost: gr,
      gross0: gr0,
      gross1: gr1,
      unit: {
        net0: un0,
        net1: un1,
        gross0: ug0,
        gross1: ug1,
        price: pl,
        marginPrice: pb
      },
      rows: rows,
      summary: {
        itens: cnt,
        volume: volumeTotal,
        cbmPorContainer: cbmPorContainer,
        containers: containerCount,
        capacidade: capacidade,
        ocupacao: capacidade > 0 ? volumeTotal / capacidade : 0,
        excedente: Math.max(volumeTotal - capacidade, 0),
        containersNecessarios: cbmPorContainer > 0 ? Math.ceil(volumeTotal / cbmPorContainer) : 0,
        custoTotal: sum(bs),
        vendaTotal: hasMargin ? totalSale : 0,
        lucroTotal: hasMargin ? totalProfit : 0,
        hasMargin: hasMargin,
        dmTotal: dmT,
        dmPercentual: grossTotal * num(p.dmpct) / 100,
        dmMinimo: num(p.dmmin),
        includesDM: includesDM
      }
    };
  }

  global.DMCalc = {
    DEFAULTS: DEFAULTS,
    DEFAULT_EXPENSES: DEFAULT_EXPENSES,
    EXAMPLE: EXAMPLE,
    compute: compute,
    num: num,
    brl: brl,
    int: int,
    dec: dec,
    clone: clone
  };
})(typeof window !== 'undefined' ? window : globalThis);
