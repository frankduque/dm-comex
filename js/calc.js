/* DM Comex — motor de cálculo (sem DOM).
   Modelo de custo de aquisição: tributos entram no custo; créditos são
   apenas informativos e não são abatidos. */
(function (global) {
  'use strict';

  var DEFAULTS = {
    cambio: 5.8,
    cont: 1,
    frete: 5500,
    cbmCont: 76,
    freteCompart: 0,
    seguro: 60,
    ii: 16.2,
    ipi: 0,
    pis: 2.1,
    cofins: 9.65,
    icms: 0,
    margem: 0,
    icmsInter: 4,
    dm: 1,
    dmpct: 5,
    dmmin: 15000
  };

  /* Despesas padrão de nacionalização. kind = linha fixa usada pelo modelo:
     'frete' entra no valor aduaneiro; 'siscomex' entra na base do ICMS. */
  var DEFAULT_EXPENSES = [
    { id: 'siscomex', nome: 'Taxa Siscomex', v: 154.3, cur: 'BRL', crit: 'FOB', kind: 'siscomex' },
    { id: 'frete', nome: 'Frete internacional', v: 0, cur: 'USD', crit: 'CBM', kind: 'frete' },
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
      { cod: '9121', nome: 'Vaso sifonado monobloco 690x390x775', ncm: '6910.10.00', qtd: 346, fob: 31.5, cbm: 0.173, kg: 50.5 },
      { cod: '8001', nome: 'Cuba de apoio 570x360x120', ncm: '6910.90.00', qtd: 90, fob: 8.8, cbm: 0.031, kg: 9.1 },
      { cod: '8002', nome: 'Cuba de apoio 480x370x130', ncm: '6910.90.00', qtd: 90, fob: 7.8, cbm: 0.026, kg: 12 },
      { cod: '8011', nome: 'Cuba de apoio 400x400x155', ncm: '6910.90.00', qtd: 120, fob: 7.8, cbm: 0.03, kg: 9.2 }
    ]
  };

  var money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  var usdMoney = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'USD' });

  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (v == null) return 0;
    var s = String(v).trim();
    if (!s) return 0;
    s = s.replace(/\s/g, '').replace(/[^\d.,-]/g, '');
    var lastComma = s.lastIndexOf(',');
    var lastDot = s.lastIndexOf('.');
    if (lastComma >= 0 && lastDot >= 0) {
      if (lastComma > lastDot) {
        /* 1.234,56 -> 1234.56 */
        s = s.replace(/\./g, '').replace(',', '.');
      } else {
        /* 1,234.56 -> 1234.56 */
        s = s.replace(/,/g, '');
      }
    } else if (lastComma >= 0) {
      /* 1234,56 -> 1234.56 */
      s = s.replace(',', '.');
    } else if (lastDot >= 0 && s.split('.').length > 2) {
      /* 1.234.567 -> 1234567 (vários pontos = separador de milhar) */
      s = s.replace(/\./g, '');
    }
    /* Um único ponto é tratado como decimal: 0.173 -> 0.173 */
    var n = parseFloat(s);
    return isFinite(n) ? n : 0;
  }

  function brl(v) { return money.format(num(v)); }
  function usd(v) { return usdMoney.format(num(v)); }
  function int(v) { return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(num(v)); }
  function dec(v, d) {
    return new Intl.NumberFormat('pt-BR', {
      minimumFractionDigits: d == null ? 0 : d,
      maximumFractionDigits: d == null ? 2 : d
    }).format(num(v));
  }

  function pickRate(override, ncmValue, paramValue) {
    if (override != null && override !== '') return num(override);
    if (ncmValue != null && ncmValue !== '') return num(ncmValue);
    return num(paramValue);
  }

  function ratesFor(ncm, params, item) {
    var ov = item && item.tributos && typeof item.tributos === 'object' ? item.tributos : {};
    var n = ncm || {};
    var p = params || {};
    var hasOverride = Object.keys(ov).length > 0;
    return {
      ii: pickRate(ov.ii, n.ii, p.ii),
      ipi: pickRate(ov.ipi, n.ipi, p.ipi),
      pis: pickRate(ov.pis, n.pis, p.pis),
      cofins: pickRate(ov.cofins, n.cofins, p.cofins),
      /* ICMS: o padrão da negociação manda; o NCM só é usado se o padrão
         estiver em branco. A personalização do item continua valendo. */
      icms: pickRate(ov.icms, p.icms, n.icms),
      source: hasOverride ? 'item' : (ncm ? 'ncm' : 'legacy')
    };
  }

  function clone(v) { return JSON.parse(JSON.stringify(v)); }

  function compute(payload, options) {
    payload = payload || {};
    options = options || {};
    var p = Object.assign({}, DEFAULTS, payload.params || {});
    var items = Array.isArray(payload.itens) ? payload.itens : [];
    var exps = Array.isArray(payload.despesas) ? payload.despesas : [];

    var ncmMap = {};
    (options.ncms || []).forEach(function (n) {
      if (n && n.codigo) ncmMap[String(n.codigo)] = n;
    });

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

    /* Alíquotas por item: NCM cadastrado ou, na falta dele, os parâmetros
       antigos da negociação (compatibilidade com propostas já salvas). */
    var itemRates = items.map(function (it) {
      var n = it.ncm ? ncmMap[String(it.ncm)] : null;
      return ratesFor(n, p, it);
    });

    function share(k) {
      var base = bases[k] || bases.FOB;
      var total = sum(base);
      return base.map(function (x) { return total ? x / total : 0; });
    }

    /* ---- câmbio e despesas ---- */
    var fob = bases.FOB.map(function (x) { return x * c; });
    var containerCount = Math.max(num(p.cont), 1);

    /* Frete: contêiner completo ou proporcional à cubagem ocupada.
       No modo compartilhado, paga-se frete × (CBM total ÷ cubagem do contêiner),
       limitado ao número de contêineres informado. */
    var freightContainers = containerCount;
    if (num(p.freteCompart) === 1) {
      var capFrete = num(p.cbmCont);
      var volumeFrete = sum(bases.CBM);
      freightContainers = capFrete > 0 ? Math.min(volumeFrete / capFrete, containerCount) : containerCount;
    }

    var expenseTotals = exps.map(function (e) {
      if (e.kind === 'frete') return num(p.frete) * freightContainers * c;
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
    var otherExpenses = I.map(function (i) { return ex[i] - freight[i]; });
    var fobShare = share('FOB');
    var insurance = fobShare.map(function (s) { return s * num(p.seguro) * c; });

    /* ---- tributos de importação ---- */
    var va = I.map(function (i) { return fob[i] + freight[i] + insurance[i]; });
    var ii = va.map(function (v, i) { return v * itemRates[i].ii / 100; });
    var ipi = I.map(function (i) { return (va[i] + ii[i]) * itemRates[i].ipi / 100; });
    var pis = va.map(function (v, i) { return v * itemRates[i].pis / 100; });
    var cof = va.map(function (v, i) { return v * itemRates[i].cofins / 100; });

    var icms = I.map(function (i) {
      var pct = itemRates[i].icms;
      var b = va[i] + ii[i] + ipi[i] + pis[i] + cof[i] + siscomex[i];
      return pct < 100 ? b / (1 - pct / 100) * pct / 100 : 0;
    });

    /* Créditos são apenas informativos: não reduzem o custo de aquisição. */
    var cred = I.map(function (i) { return ipi[i] + pis[i] + cof[i] + icms[i]; });

    /* ---- custo de aquisição ---- */
    var costBase = I.map(function (i) {
      return fob[i] + ex[i] + insurance[i] + ii[i] + ipi[i] + pis[i] + cof[i] + icms[i];
    });

    var commissionBase = sum(costBase);
    var dmT = cnt ? Math.max(commissionBase * num(p.dmpct) / 100, num(p.dmmin)) : 0;
    var dm = fobShare.map(function (s) { return s * dmT; });
    var includesDM = num(p.dm) === 1;
    var cost = I.map(function (i) { return costBase[i] + (includesDM ? dm[i] : 0); });

    function perUnit(arr) {
      return I.map(function (i) { return q[i] ? arr[i] / q[i] : 0; });
    }
    var unitCost = perUnit(cost);

    /* ---- margem de repasse (revenda) ----
       0% = importação direta no CNPJ do cliente (só custo de aquisição).
       Acima de 0% = DM importa e revende; a margem é aplicada sobre o preço
       de venda, então venda = custo / (1 - margem/100). */
    var margem = num(p.margem);
    var hasMargin = margem > 0 && margem < 100 && cnt > 0;
    var marginDivisor = hasMargin ? 1 - margem / 100 : 1;
    var saleUnit = unitCost.map(function (u) { return hasMargin ? u / marginDivisor : u; });
    var sale = I.map(function (i) { return hasMargin ? cost[i] / marginDivisor : cost[i]; });
    var profit = I.map(function (i) { return hasMargin ? sale[i] - cost[i] : 0; });
    var saleTotal = sum(sale);
    var profitTotal = sum(profit);

    /* ---- cenário potencial com créditos ----
       Só informativo: mostra o custo e o preço se o importador aproveitar
       os créditos de IPI, PIS, COFINS e ICMS. Não altera o custo oficial. */
    var creditDetail = { ipi: ipi, pis: pis, cofins: cof, icms: icms };
    var costNet = I.map(function (i) { return Math.max(cost[i] - cred[i], 0); });
    var unitCostNet = perUnit(costNet);
    var saleNet = I.map(function (i) { return hasMargin ? costNet[i] / marginDivisor : costNet[i]; });
    var unitSaleNet = perUnit(saleNet);

    /* ---- linhas do resultado ---- */
    function row(label, values, opts) {
      opts = opts || {};
      return {
        id: opts.id || null,
        label: label,
        values: values,
        strong: !!opts.strong,
        subtotal: !!opts.subtotal,
        unit: !!opts.unit,
        integer: !!opts.integer,
        total: 0
      };
    }

    var rows = [
      row('Valor FOB', fob),
      row('(+) Frete internacional', freight),
      row('(+) Seguro', insurance),
      row('(=) Valor aduaneiro', va, { subtotal: true }),
      row('(+) Demais despesas de nacionalização', otherExpenses),
      row('(+) Imposto de importação (II)', ii),
      row('(+) IPI', ipi),
      row('(+) PIS', pis),
      row('(+) COFINS', cof),
      row('(+) ICMS', icms),
      row('(=) Custo de aquisição (sem comissão)', costBase, { strong: true }),
      row('(+) Comissão DM Comex', dm, { id: 'dm' }),
      row('(=) CUSTO TOTAL DE AQUISIÇÃO', cost, { strong: true }),
      row('Quantidade', q, { integer: true }),
      row('Custo unitário de aquisição', unitCost, { unit: true })
    ];

    rows.forEach(function (r) {
      if (r.unit) {
        r.total = totalQty ? sum(r.values.map(function (v, i) { return v * q[i]; })) / totalQty : 0;
      } else {
        r.total = sum(r.values);
      }
    });

    var volumeTotal = sum(bases.CBM);
    var cbmPorContainer = num(p.cbmCont);
    var capacidade = cbmPorContainer * containerCount;

    return {
      p: p,
      items: items,
      itemRates: itemRates,
      exps: exps,
      q: q,
      totalQty: totalQty,
      c: c,
      bases: bases,
      cbmTotal: bases.CBM,
      fob: fob,
      expenseTotals: expenseTotals,
      expenseAlloc: alloc,
      expenses: ex,
      freight: freight,
      otherExpenses: otherExpenses,
      siscomex: siscomex,
      insurance: insurance,
      va: va,
      ii: ii,
      ipi: ipi,
      pis: pis,
      cof: cof,
      icms: icms,
      cred: cred,
      creditDetail: creditDetail,
      costNet: costNet,
      unitCostNet: unitCostNet,
      saleNet: saleNet,
      unitSaleNet: unitSaleNet,
      costBase: costBase,
      cost: cost,
      dmTotal: dmT,
      dm: dm,
      unit: { cost: unitCost },
      saleUnit: saleUnit,
      sale: sale,
      saleTotal: saleTotal,
      profit: profit,
      profitTotal: profitTotal,
      hasMargin: hasMargin,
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
        freteCompart: num(p.freteCompart) === 1,
        freteContainers: freightContainers,
        mercadoria: sum(fob) + sum(ex) + sum(insurance),
        tributos: sum(ii) + sum(ipi) + sum(pis) + sum(cof) + sum(icms),
        fobTotal: sum(bases.FOB),
        fobBrl: sum(fob),
        pesoTotal: sum(bases.PESO),
        custoBase: sum(costBase),
        comissao: dmT,
        custoTotal: sum(cost),
        margem: margem,
        hasMargin: hasMargin,
        vendaTotal: saleTotal,
        lucroTotal: profitTotal,
        includesDM: includesDM,
        dmPercentual: commissionBase * num(p.dmpct) / 100,
        dmMinimo: num(p.dmmin),
        creditos: sum(cred),
        creditosDetalhe: {
          ipi: sum(ipi),
          pis: sum(pis),
          cofins: sum(cof),
          icms: sum(icms)
        },
        custoComCreditos: sum(costNet),
        vendaComCreditos: sum(saleNet)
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
    usd: usd,
    int: int,
    dec: dec,
    ratesFor: ratesFor,
    clone: clone
  };
})(typeof window !== 'undefined' ? window : globalThis);
