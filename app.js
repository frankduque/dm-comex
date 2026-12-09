/* DM Comex — negociações de importação.
   Funciona 100% local (localStorage) e passa a sincronizar quando o Supabase
   estiver configurado em config.js. */
(function () {
  'use strict';

  var cfg = window.DM_CONFIG || {};
  var CLOUD = !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && window.supabase && window.supabase.createClient);
  var sb = CLOUD ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
  }) : null;
  var Calc = window.DMCalc;

  var appEl = document.getElementById('view');
  var printEl = document.getElementById('print-sheet');
  var toastEl = document.getElementById('toast');
  var dialogEl = document.getElementById('dialogs');
  var headerUser = document.getElementById('header-user');

  var LS_KEY = 'dm-comex:v1';
  var SEED_KEY = 'dm-comex:seeded';
  var MIGRATED_KEY = 'dm-comex:migrated';
  var NCM_KEY = 'dm-comex:ncms:v1';
  var NCM_SEED_KEY = 'dm-comex:ncms-seeded';
  var PRODUCT_KEY = 'dm-comex:products:v1';
  var CLIENT_KEY = 'dm-comex:clients:v1';
  var STATUS = { rascunho: 'Rascunho', enviada: 'Enviada', aprovada: 'Aprovada', perdida: 'Perdida' };
  var DEFAULT_NCMS = [
    { codigo: '6910.10.00', descricao: 'Vasos sanitários de porcelana', ii: 16.2, ipi: 0, pis: 2.1, cofins: 9.65, icms: 0 },
    { codigo: '6910.90.00', descricao: 'Outros artigos de cerâmica para usos sanitários', ii: 16.2, ipi: 0, pis: 2.1, cofins: 9.65, icms: 0 },
    { codigo: '7324.90.00', descricao: 'Outros artigos de ferro ou aço para uso doméstico', ii: 14, ipi: 0, pis: 2.1, cofins: 9.65, icms: 18 },
    { codigo: '8481.80.99', descricao: 'Outros dispositivos para tubos, caldeiras e similares', ii: 12.6, ipi: 5, pis: 2.1, cofins: 9.65, icms: 18 },
    { codigo: '8413.70.90', descricao: 'Outras bombas centrífugas', ii: 12.6, ipi: 5, pis: 2.1, cofins: 9.65, icms: 18 },
    { codigo: '9403.60.00', descricao: 'Outros móveis de madeira', ii: 14, ipi: 5, pis: 2.1, cofins: 9.65, icms: 18 },
    { codigo: '3922.10.00', descricao: 'Banheiras, boxes e lavatórios de plástico', ii: 14, ipi: 0, pis: 2.1, cofins: 9.65, icms: 18 },
    { codigo: '8536.50.90', descricao: 'Outros interruptores e tomadas', ii: 12.6, ipi: 5, pis: 2.1, cofins: 9.65, icms: 18 }
  ];
  var DEFAULT_PRODUCTS = [
    { codigo: '9121', nome: 'Vaso sifonado monobloco 690x390x775', ncm: '6910.10.00', fob: 31.5, cbm: 0.173, kg: 50.5 },
    { codigo: '8001', nome: 'Cuba de apoio 570x360x120', ncm: '6910.90.00', fob: 8.8, cbm: 0.031, kg: 9.1 },
    { codigo: '8002', nome: 'Cuba de apoio 480x370x130', ncm: '6910.90.00', fob: 7.8, cbm: 0.026, kg: 12 },
    { codigo: '8011', nome: 'Cuba de apoio 400x400x155', ncm: '6910.90.00', fob: 7.8, cbm: 0.03, kg: 9.2 }
  ];
  var DEFAULT_CLIENTS = [
    { nome: 'Canal da Obra', documento: '', contato: '', email: '', telefone: '', observacoes: '' }
  ];
  var PRINT_MODELS = [
    { id: 'analitico', label: 'Analítico' },
    { id: 'resumido', label: 'Resumido' },
    { id: 'sintese', label: 'Síntese' }
  ];
  var PRINT_CONTACT = {
    nome: 'Danilo Mello · DM Comex',
    telefone: '(62) 99166-2412'
  };
  var EDITOR_TABS = [
    { id: 'overview', label: 'Visão geral' },
    { id: 'params', label: 'Parâmetros' },
    { id: 'items', label: 'Produtos' },
    { id: 'expenses', label: 'Despesas' },
    { id: 'detail', label: 'Detalhamento' }
  ];

  var state = {
    user: null,
    list: [],
    neg: null,
    dirty: false,
    rev: 0,
    saveTimer: null,
    afterLogin: null,
    printModel: 'analitico',
    editorTab: 'overview',
    ncms: [],
    ncmRows: [],
    ncmTotal: 0,
    ncmPage: 1,
    ncmPageSize: 50,
    ncmSearchTimer: null,
    itemEntryLayout: 'duas-linhas',
    ncmStyle: 'pills',
    taxPanelIndex: null,
    products: [],
    clients: [],
    ncmQuery: '',
    productQuery: '',
    clientQuery: '',
    filters: { cliente: '', ncm: '', status: '' },
    ncmReturnHash: null
  };

  var token = 0;
  var loadSeq = 0;

  var ICON = {
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5"/><path d="m12 19-7-7 7-7"/></svg>',
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M10 11v6M14 11v6"/></svg>',
    download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/></svg>',
    upload: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M17 8l-5-5-5 5"/><path d="M12 3v12"/></svg>',
    print: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8" rx="1"/></svg>',
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
    edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
    tag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82Z"/><circle cx="7" cy="7" r="1"/></svg>',
    image: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.5"/><path d="m21 15-4.5-4.5L9 18"/></svg>',
    chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>',
    dots: '<span class="dots logo-dots" aria-hidden="true"><i class="d1"></i><i class="d2"></i><i class="d3"></i></span>'
  };

  /* =====================================================================
     utilidades
     ===================================================================== */

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function clone(v) { return JSON.parse(JSON.stringify(v)); }

  function byId(id) { return document.getElementById(id); }

  function newId() {
    if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
    return 'n-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  function todayISO() {
    var d = new Date();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + day;
  }

  function fmtDate(v) {
    if (!v) return '—';
    var s = String(v);
    var m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return m[3] + '/' + m[2] + '/' + m[1];
    var d = new Date(s);
    if (isNaN(d)) return s;
    return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
  }

  function msg(e) {
    if (!e) return 'erro desconhecido';
    return e.message || e.error_description || String(e);
  }

  function safeGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function safeSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* modo privado */ } }

  function toast(text, isError) {
    toastEl.textContent = text;
    toastEl.className = 'toast show' + (isError ? ' error' : '');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { toastEl.className = 'toast' + (isError ? ' error' : ''); }, 3200);
  }

  function downloadJson(name, negotiations) {
    var payload = {
      app: 'dm-comex',
      version: 1,
      exported_at: new Date().toISOString(),
      negotiations: negotiations
    };
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1200);
  }

  /* =====================================================================
     modelo
     ===================================================================== */

  function normalizeNeg(raw) {
    var n = Object.assign({}, raw);
    n.id = n.id || newId();
    n.titulo = n.titulo || 'Negociação sem título';
    n.cliente = n.cliente || '';
    n.cliente_id = n.cliente_id || null;
    n.referencia = n.referencia || '';
    n.data = n.data || todayISO();
    n.status = STATUS[n.status] ? n.status : 'rascunho';

    var pl = n.payload && typeof n.payload === 'object' ? n.payload : {};
    var hasFreightParam = !!(pl.params && Object.prototype.hasOwnProperty.call(pl.params, 'frete'));
    var params = Object.assign({}, Calc.DEFAULTS, pl.params || {});
    delete params.impv;
    if (Calc.num(params.cont) < 1) params.cont = 1;

    var itens = (Array.isArray(pl.itens) ? pl.itens : []).map(function (it) {
      var tributos = null;
      if (it.tributos && typeof it.tributos === 'object') {
        var clean = {};
        ['ii', 'ipi', 'pis', 'cofins', 'icms'].forEach(function (k) {
          if (it.tributos[k] != null && it.tributos[k] !== '') clean[k] = Calc.num(it.tributos[k]);
        });
        if (Object.keys(clean).length) tributos = clean;
      }
      return {
        cod: it.cod == null ? '' : String(it.cod),
        nome: it.nome == null ? '' : String(it.nome),
        ncm: it.ncm == null ? '' : String(it.ncm),
        productId: it.productId == null ? '' : String(it.productId),
        imagem: it.imagem == null ? '' : String(it.imagem),
        qtd: it.qtd == null ? 0 : it.qtd,
        fob: it.fob == null ? 0 : it.fob,
        cbm: it.cbm == null ? 0 : it.cbm,
        kg: it.kg == null ? 0 : it.kg,
        tributos: tributos
      };
    });

    var despesas = Array.isArray(pl.despesas) && pl.despesas.length
      ? pl.despesas
      : clone(Calc.DEFAULT_EXPENSES);

    var legacyFreightRow = null;

    despesas = despesas.map(function (e) {
      var out = {
        id: e.id || newId(),
        nome: e.nome != null ? e.nome : (e.n || 'Despesa'),
        v: e.v == null ? 0 : e.v,
        cur: e.cur === 'USD' ? 'USD' : 'BRL',
        crit: ['FOB', 'CBM', 'PESO', 'QTD'].indexOf(e.crit) >= 0 ? e.crit : 'CBM',
        kind: e.kind || null
      };
      if (e.calc || /\(do par[âa]metro\)/i.test(out.nome) || e.kind === 'frete') {
        if (!legacyFreightRow) legacyFreightRow = e;
        out.id = 'frete';
        out.nome = 'Frete internacional';
        out.v = 0;
        out.cur = 'USD';
        out.crit = e.crit || 'CBM';
        out.kind = 'frete';
      }
      if (!out.kind && /siscomex/i.test(out.nome)) out.kind = 'siscomex';
      return out;
    });

    if (!hasFreightParam) {
      var cambioAtual = Calc.num(params.cambio) || 1;
      if (legacyFreightRow && legacyFreightRow.v != null && legacyFreightRow.v !== '') {
        params.frete = legacyFreightRow.cur === 'BRL'
          ? Calc.num(legacyFreightRow.v) / cambioAtual
          : Calc.num(legacyFreightRow.v);
      } else {
        params.frete = Calc.DEFAULTS.frete;
      }
    }
    if (params.frete == null || params.frete === '') params.frete = Calc.DEFAULTS.frete;

    if (!despesas.some(function (e) { return e.kind === 'frete'; })) {
      var f = Calc.DEFAULT_EXPENSES.filter(function (e) { return e.kind === 'frete'; })[0];
      despesas.unshift({
        id: 'frete',
        nome: f.nome,
        v: 0,
        cur: 'USD',
        crit: f.crit,
        kind: 'frete'
      });
    }

    n.payload = { subtitulo: pl.subtitulo == null ? '' : String(pl.subtitulo), params: params, itens: itens, despesas: despesas };
    n.itens_count = itens.length;
    n.total_venda = Calc.num(n.total_venda);
    n.created_at = n.created_at || new Date().toISOString();
    n.updated_at = n.updated_at || n.created_at;
    return n;
  }

  function makeNeg(o, itens) {
    o = o || {};
    var now = new Date().toISOString();
    return normalizeNeg({
      id: newId(),
      titulo: o.titulo || 'Nova negociação',
      cliente: o.cliente || '',
      referencia: o.referencia || '',
      data: o.data || todayISO(),
      status: o.status || 'rascunho',
      payload: {
        params: Object.assign({}, Calc.DEFAULTS, o.params || {}),
        itens: itens || [],
        despesas: clone(Calc.DEFAULT_EXPENSES)
      },
      itens_count: itens ? itens.length : 0,
      total_venda: 0,
      created_at: now,
      updated_at: now
    });
  }

  function productIdsOf(n) {
    if (Array.isArray(n.produto_ids) && n.produto_ids.length) return n.produto_ids;
    var items = n.payload && Array.isArray(n.payload.itens) ? n.payload.itens : [];
    var ids = [];
    items.forEach(function (it) {
      var id = it.productId;
      if (!id && it.cod && state.products.length) {
        var match = state.products.filter(function (p) { return p.codigo === it.cod; })[0];
        if (match) id = match.id;
      }
      if (id && ids.indexOf(id) < 0) ids.push(id);
    });
    return ids;
  }

  function ncmCodesOf(n) {
    if (Array.isArray(n.ncm_codigos) && n.ncm_codigos.length) return n.ncm_codigos;
    var items = n.payload && Array.isArray(n.payload.itens) ? n.payload.itens : [];
    var codes = [];
    items.forEach(function (it) {
      var code = it.ncm == null ? '' : String(it.ncm);
      if (code && codes.indexOf(code) < 0) codes.push(code);
    });
    return codes;
  }

  function metaOf(n) {
    return {
      id: n.id,
      titulo: n.titulo,
      cliente: n.cliente,
      cliente_id: n.cliente_id || null,
      referencia: n.referencia,
      data: n.data,
      status: n.status,
      itens_count: n.itens_count || 0,
      total_venda: n.total_venda || 0,
      ncm_codigos: ncmCodesOf(n),
      created_at: n.created_at,
      updated_at: n.updated_at
    };
  }

  function rowOf(n) {
    return {
      titulo: n.titulo,
      cliente: n.cliente || null,
      cliente_id: n.cliente_id || null,
      referencia: n.referencia || null,
      data: n.data || null,
      status: n.status,
      itens_count: n.itens_count || 0,
      total_venda: n.total_venda || 0,
      ncm_codigos: ncmCodesOf(n),
      payload: n.payload
    };
  }

  /* =====================================================================
     armazenamento: local e Supabase
     ===================================================================== */

  function localAll() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (!raw) return [];
      var data = JSON.parse(raw);
      return Array.isArray(data.negotiations) ? data.negotiations : [];
    } catch (e) {
      return [];
    }
  }

  function localWrite(list) {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify({ version: 1, negotiations: list }));
    } catch (e) {
      throw new Error('O navegador recusou salvar (armazenamento cheio ou modo privado). Exporte um backup.');
    }
  }

  /* =====================================================================
     cadastro de NCM (global, separado das negociações)
     ===================================================================== */

  function numOrNull(v) {
    if (v == null || v === '') return null;
    return Calc.num(v);
  }

  function ncmIsGeneric(desc) {
    var d = String(desc || '').trim().toLowerCase();
    return !d || d.length <= 3 ||
      ['outros', 'outras', 'outro', 'outra', 'partes', 'demais', 'semelhantes'].indexOf(d) >= 0;
  }

  function ncmContext(n) {
    var full = String((n && n.descricao_completa) || '').trim();
    if (!full) return '';
    var parts = full.split(' > ').map(function (x) { return x.trim(); }).filter(Boolean);
    var short = String((n && n.descricao) || '').trim().toLowerCase();
    if (parts.length && parts[parts.length - 1].toLowerCase() === short) parts.pop();
    parts = parts.filter(function (p) { return !ncmIsGeneric(p); });
    if (!parts.length) return '';
    return parts.slice(-2).join(' > ');
  }

  function ncmDisplayParts(n) {
    var full = String((n && n.descricao_completa) || '').trim();
    var short = String((n && n.descricao) || '').trim();
    if (full) {
      var parts = full.split(' > ').map(function (x) { return x.trim(); }).filter(Boolean);
      if (parts.length > 1) return { main: parts[0], sub: parts.slice(1).join(' > ') };
      if (parts.length === 1) return { main: parts[0], sub: short && short !== parts[0] ? short : '' };
    }
    return { main: short || '—', sub: '' };
  }

  function ncmDisplayDescription(n) {
    var p = ncmDisplayParts(n);
    return p.sub ? p.main + ' — ' + p.sub : p.main;
  }

  function ncmRowDisplay(n) {
    if (!n) return { title: 'Sem NCM', desc: 'Padrão da negociação' };
    var parts = ncmDisplayParts(n);
    var short = String(n.descricao || '').trim();
    var title = parts.main || short || '—';
    var desc = '';
    if (short && !ncmIsGeneric(short) && short.toLowerCase() !== title.toLowerCase()) {
      desc = short;
    } else if (parts.sub) {
      desc = parts.sub;
    }
    return { title: title, desc: desc };
  }

  function ncmMatchSnippet(n, q) {
    var text = String((n && n.descricao_completa) || '');
    var needle = String(q || '').trim();
    if (!text || !needle) return '';
    var i = text.toLowerCase().indexOf(needle.toLowerCase());
    if (i < 0) return '';
    var start = Math.max(0, i - 32);
    var end = Math.min(text.length, i + needle.length + 48);
    return (start > 0 ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '');
  }

  function normalizeNcm(raw) {
    raw = raw || {};
    return {
      id: raw.id || newId(),
      codigo: String(raw.codigo == null ? '' : raw.codigo).trim(),
      descricao: String(raw.descricao == null ? '' : raw.descricao).trim(),
      descricao_completa: String(raw.descricao_completa == null ? '' : raw.descricao_completa).trim(),
      ii: Calc.num(raw.ii),
      ipi: Calc.num(raw.ipi),
      pis: numOrNull(raw.pis),
      cofins: numOrNull(raw.cofins),
      icms: numOrNull(raw.icms),
      fonte: String(raw.fonte == null ? '' : raw.fonte).trim()
    };
  }

  function sortNcms(list) {
    return list.slice().sort(function (a, b) {
      return String(a.codigo).localeCompare(String(b.codigo));
    });
  }

  function localNcms() {
    try {
      var raw = localStorage.getItem(NCM_KEY);
      if (!raw) return [];
      var data = JSON.parse(raw);
      return Array.isArray(data.ncms) ? data.ncms : [];
    } catch (e) {
      return [];
    }
  }

  function localWriteNcms(list) {
    try {
      localStorage.setItem(NCM_KEY, JSON.stringify({ version: 1, ncms: list }));
    } catch (e) {
      throw new Error('O navegador recusou salvar os NCMs.');
    }
  }

  async function listNcmsCloud() {
    var res = await sb.from('ncms').select('*').order('codigo', { ascending: true });
    if (res.error) throw res.error;
    return (res.data || []).map(normalizeNcm);
  }

  async function searchNcmsCloud(query, limit) {
    var q = String(query || '').trim();
    if (!q) return [];
    var res = await sb.rpc('search_ncms', { q: q, lim: limit || 30 });
    if (res.error) throw res.error;
    return (res.data || []).map(function (row) {
      var n = normalizeNcm(row);
      n.rank = row.rank;
      return n;
    });
  }

  async function getNcmsByCodes(codes) {
    var unique = [];
    (codes || []).forEach(function (c) {
      c = c == null ? '' : String(c);
      if (c && unique.indexOf(c) < 0) unique.push(c);
    });
    if (!unique.length) return [];
    var res = await sb.from('ncms').select('*').in('codigo', unique);
    if (res.error) throw res.error;
    return (res.data || []).map(normalizeNcm);
  }

  async function listNcmsPage(query, page, pageSize) {
    var q = String(query || '').trim();
    var size = pageSize || 50;
    var from = (Math.max(page || 1, 1) - 1) * size;
    var to = from + size - 1;
    var req = sb.from('ncms').select('*', { count: 'exact' })
      .order('codigo', { ascending: true }).range(from, to);
    if (q) req = req.ilike('busca', '%' + q.toLowerCase() + '%');
    var res = await req;
    if (res.error) throw res.error;
    return { rows: (res.data || []).map(normalizeNcm), total: res.count || 0 };
  }

  async function ensureNcmsForItems(items) {
    var codes = [];
    (items || []).forEach(function (it) {
      var c = it.ncm == null ? '' : String(it.ncm);
      if (c && codes.indexOf(c) < 0) codes.push(c);
    });
    if (!CLOUD) {
      var local = localNcms().map(normalizeNcm);
      if (!local.length) {
        local = DEFAULT_NCMS.map(normalizeNcm);
        localWriteNcms(local);
      }
      state.ncms = sortNcms(local);
      return state.ncms;
    }
    if (!codes.length) return state.ncms;
    var rows = await getNcmsByCodes(codes);
    var byCode = {};
    state.ncms.forEach(function (n) { byCode[n.codigo] = n; });
    rows.forEach(function (n) { byCode[n.codigo] = n; });
    state.ncms = sortNcms(Object.keys(byCode).map(function (k) { return byCode[k]; }));
    return state.ncms;
  }

  async function seedNcmsCloud() {
    var rows = DEFAULT_NCMS.map(function (n) {
      return {
        codigo: n.codigo,
        descricao: n.descricao,
        ii: n.ii,
        ipi: n.ipi,
        pis: n.pis,
        cofins: n.cofins,
        icms: n.icms
      };
    });
    var res = await sb.from('ncms').upsert(rows, { onConflict: 'codigo' });
    if (res.error) throw res.error;
  }

  var ncmsPromise = null;
  async function ensureNcms(force) {
    if (!CLOUD) {
      if (!force && state.ncms.length) return state.ncms;
      var local = localNcms().map(normalizeNcm);
      if (!local.length) {
        local = DEFAULT_NCMS.map(normalizeNcm);
        localWriteNcms(local);
      }
      state.ncms = sortNcms(local);
    }
    return state.ncms;
  }

  async function saveNcmRecord(input) {
    var saved;
    if (CLOUD) {
      var payload = {
        codigo: String(input.codigo || '').trim(),
        descricao: String(input.descricao || '').trim(),
        ii: Calc.num(input.ii),
        ipi: Calc.num(input.ipi),
        pis: numOrNull(input.pis),
        cofins: numOrNull(input.cofins),
        icms: numOrNull(input.icms)
      };
      var res;
      if (input.id) {
        res = await sb.from('ncms').update(payload).eq('id', input.id).select().single();
      } else {
        res = await sb.from('ncms').insert(payload).select().single();
      }
      if (res.error) throw res.error;
      saved = normalizeNcm(res.data);
    } else {
      saved = normalizeNcm(input);
      if (!input.id) saved.id = newId();
      var list = localNcms().map(normalizeNcm);
      list = list.filter(function (n) { return n.id !== saved.id; });
      list.push(saved);
      localWriteNcms(sortNcms(list));
    }
    state.ncms = sortNcms(state.ncms.filter(function (n) { return n.id !== saved.id; }).concat([saved]));
    return saved;
  }

  async function deleteNcmRecord(id) {
    if (CLOUD) {
      var res = await sb.from('ncms').delete().eq('id', id);
      if (res.error) throw res.error;
    } else {
      localWriteNcms(localNcms().filter(function (n) { return n.id !== id; }));
    }
    state.ncms = state.ncms.filter(function (n) { return n.id !== id; });
  }

  /* =====================================================================
     cadastro de produtos
     ===================================================================== */

  function normalizeProduct(raw) {
    raw = raw || {};
    return {
      id: raw.id || newId(),
      codigo: String(raw.codigo == null ? '' : raw.codigo).trim(),
      nome: String(raw.nome == null ? '' : raw.nome).trim(),
      ncm: String(raw.ncm == null ? '' : raw.ncm).trim(),
      fob: Calc.num(raw.fob),
      cbm: Calc.num(raw.cbm),
      kg: Calc.num(raw.kg),
      imagem: String(raw.imagem == null ? '' : raw.imagem)
    };
  }

  function sortProducts(list) {
    return list.slice().sort(function (a, b) {
      return String(a.codigo).localeCompare(String(b.codigo));
    });
  }

  function localProducts() {
    try {
      var raw = localStorage.getItem(PRODUCT_KEY);
      if (!raw) return [];
      var data = JSON.parse(raw);
      return Array.isArray(data.products) ? data.products : [];
    } catch (e) { return []; }
  }

  function localWriteProducts(list) {
    try {
      localStorage.setItem(PRODUCT_KEY, JSON.stringify({ version: 1, products: list }));
    } catch (e) {
      throw new Error('O navegador recusou salvar os produtos.');
    }
  }

  async function listProductsCloud() {
    var res = await sb.from('products').select('*').order('codigo', { ascending: true });
    if (res.error) throw res.error;
    return (res.data || []).map(normalizeProduct);
  }

  async function seedProductsCloud() {
    var rows = DEFAULT_PRODUCTS.map(function (p) {
      return { codigo: p.codigo, nome: p.nome, ncm: p.ncm, fob: p.fob, cbm: p.cbm, kg: p.kg };
    });
    var res = await sb.from('products').upsert(rows, { onConflict: 'codigo' });
    if (res.error) throw res.error;
  }

  var productsPromise = null;
  async function ensureProducts(force) {
    if (!force && state.products.length) return state.products;
    if (productsPromise) return productsPromise;
    productsPromise = (async function () {
      var list;
      if (CLOUD) {
        list = await listProductsCloud();
        if (!list.length) {
          await seedProductsCloud();
          list = await listProductsCloud();
        }
      } else {
        list = localProducts().map(normalizeProduct);
        if (!list.length) {
          list = DEFAULT_PRODUCTS.map(normalizeProduct);
          localWriteProducts(list);
        }
      }
      state.products = sortProducts(list.map(normalizeProduct));
      return state.products;
    })();
    try { return await productsPromise; } finally { productsPromise = null; }
  }

  async function saveProductRecord(input) {
    var saved;
    if (CLOUD) {
      var payload = {
        codigo: String(input.codigo || '').trim(),
        nome: String(input.nome || '').trim(),
        ncm: String(input.ncm || '').trim(),
        fob: Calc.num(input.fob),
        cbm: Calc.num(input.cbm),
        kg: Calc.num(input.kg),
        imagem: String(input.imagem || '')
      };
      var res;
      if (input.id) {
        res = await sb.from('products').update(payload).eq('id', input.id).select().single();
      } else {
        res = await sb.from('products').insert(payload).select().single();
      }
      if (res.error) throw res.error;
      saved = normalizeProduct(res.data);
    } else {
      saved = normalizeProduct(input);
      if (!input.id) saved.id = newId();
      var list = localProducts().map(normalizeProduct);
      list = list.filter(function (p) { return p.id !== saved.id; });
      list.push(saved);
      localWriteProducts(sortProducts(list));
    }
    state.products = sortProducts(state.products.filter(function (p) { return p.id !== saved.id; }).concat([saved]));
    return saved;
  }

  async function deleteProductRecord(id) {
    if (CLOUD) {
      var res = await sb.from('products').delete().eq('id', id);
      if (res.error) throw res.error;
    } else {
      localWriteProducts(localProducts().filter(function (p) { return p.id !== id; }));
    }
    state.products = state.products.filter(function (p) { return p.id !== id; });
  }

  /* =====================================================================
     cadastro de clientes
     ===================================================================== */

  function normalizeClient(raw) {
    raw = raw || {};
    return {
      id: raw.id || newId(),
      nome: String(raw.nome == null ? '' : raw.nome).trim(),
      documento: String(raw.documento == null ? '' : raw.documento).trim(),
      contato: String(raw.contato == null ? '' : raw.contato).trim(),
      email: String(raw.email == null ? '' : raw.email).trim(),
      telefone: String(raw.telefone == null ? '' : raw.telefone).trim(),
      observacoes: String(raw.observacoes == null ? '' : raw.observacoes).trim()
    };
  }

  function sortClients(list) {
    return list.slice().sort(function (a, b) {
      return String(a.nome).localeCompare(String(b.nome));
    });
  }

  function localClients() {
    try {
      var raw = localStorage.getItem(CLIENT_KEY);
      if (!raw) return [];
      var data = JSON.parse(raw);
      return Array.isArray(data.clients) ? data.clients : [];
    } catch (e) { return []; }
  }

  function localWriteClients(list) {
    try {
      localStorage.setItem(CLIENT_KEY, JSON.stringify({ version: 1, clients: list }));
    } catch (e) {
      throw new Error('O navegador recusou salvar os clientes.');
    }
  }

  async function listClientsCloud() {
    var res = await sb.from('clients').select('*').order('nome', { ascending: true });
    if (res.error) throw res.error;
    return (res.data || []).map(normalizeClient);
  }

  async function seedClientsCloud() {
    var rows = DEFAULT_CLIENTS.map(function (c) {
      return {
        nome: c.nome, documento: c.documento, contato: c.contato,
        email: c.email, telefone: c.telefone, observacoes: c.observacoes
      };
    });
    var res = await sb.from('clients').upsert(rows, { onConflict: 'nome' });
    if (res.error) throw res.error;
  }

  var clientsPromise = null;
  async function ensureClients(force) {
    if (!force && state.clients.length) return state.clients;
    if (clientsPromise) return clientsPromise;
    clientsPromise = (async function () {
      var list;
      if (CLOUD) {
        list = await listClientsCloud();
        if (!list.length) {
          await seedClientsCloud();
          list = await listClientsCloud();
        }
      } else {
        list = localClients().map(normalizeClient);
        if (!list.length) {
          list = DEFAULT_CLIENTS.map(normalizeClient);
          localWriteClients(list);
        }
      }
      state.clients = sortClients(list.map(normalizeClient));
      return state.clients;
    })();
    try { return await clientsPromise; } finally { clientsPromise = null; }
  }

  async function saveClientRecord(input) {
    var saved;
    if (CLOUD) {
      var payload = {
        nome: String(input.nome || '').trim(),
        documento: String(input.documento || '').trim(),
        contato: String(input.contato || '').trim(),
        email: String(input.email || '').trim(),
        telefone: String(input.telefone || '').trim(),
        observacoes: String(input.observacoes || '').trim()
      };
      var res;
      if (input.id) {
        res = await sb.from('clients').update(payload).eq('id', input.id).select().single();
      } else {
        res = await sb.from('clients').insert(payload).select().single();
      }
      if (res.error) throw res.error;
      saved = normalizeClient(res.data);
    } else {
      saved = normalizeClient(input);
      if (!input.id) saved.id = newId();
      var list = localClients().map(normalizeClient);
      list = list.filter(function (c) { return c.id !== saved.id; });
      list.push(saved);
      localWriteClients(sortClients(list));
    }
    state.clients = sortClients(state.clients.filter(function (c) { return c.id !== saved.id; }).concat([saved]));
    return saved;
  }

  async function deleteClientRecord(id) {
    if (CLOUD) {
      var res = await sb.from('clients').delete().eq('id', id);
      if (res.error) throw res.error;
    } else {
      localWriteClients(localClients().filter(function (c) { return c.id !== id; }));
    }
    state.clients = state.clients.filter(function (c) { return c.id !== id; });
  }

  async function listNegs() {
    if (!CLOUD) {
      return localAll()
        .map(metaOf)
        .sort(function (a, b) { return String(b.updated_at).localeCompare(String(a.updated_at)); });
    }
    var res = await sb.from('negotiations')
      .select('id,titulo,cliente,cliente_id,referencia,data,status,itens_count,total_venda,ncm_codigos,created_at,updated_at')
      .order('updated_at', { ascending: false });
    if (res.error) throw res.error;
    return res.data || [];
  }

  async function getNeg(id) {
    if (!CLOUD) {
      var found = localAll().filter(function (n) { return n.id === id; })[0];
      return found ? normalizeNeg(found) : null;
    }
    var res = await sb.from('negotiations').select('*').eq('id', id).maybeSingle();
    if (res.error) throw res.error;
    return res.data ? normalizeNeg(res.data) : null;
  }

  async function createNeg(n) {
    var doc = normalizeNeg(n);
    if (!CLOUD) {
      var list = localAll();
      list.unshift(clone(doc));
      localWrite(list);
      return doc;
    }
    var res = await sb.from('negotiations')
      .insert(Object.assign({ id: doc.id }, rowOf(doc)))
      .select()
      .single();
    if (res.error) throw res.error;
    return normalizeNeg(res.data);
  }

  async function updateNeg(n) {
    var doc = normalizeNeg(n);
    if (!CLOUD) {
      var list = localAll();
      var idx = -1;
      for (var i = 0; i < list.length; i++) if (list[i].id === doc.id) { idx = i; break; }
      doc.updated_at = new Date().toISOString();
      if (idx >= 0) list[idx] = clone(doc); else list.unshift(clone(doc));
      localWrite(list);
      return doc;
    }
    doc.updated_at = new Date().toISOString();
    var res = await sb.from('negotiations')
      .update(rowOf(doc))
      .eq('id', doc.id)
      .select()
      .single();
    if (res.error) throw res.error;
    return normalizeNeg(res.data);
  }

  async function deleteNeg(id) {
    if (!CLOUD) {
      localWrite(localAll().filter(function (n) { return n.id !== id; }));
      return;
    }
    var res = await sb.from('negotiations').delete().eq('id', id);
    if (res.error) throw res.error;
  }

  async function exportAll() {
    try {
      var all;
      if (CLOUD) {
        var res = await sb.from('negotiations').select('*').order('updated_at', { ascending: false });
        if (res.error) throw res.error;
        all = (res.data || []).map(normalizeNeg);
      } else {
        all = localAll().map(normalizeNeg);
      }
      downloadJson('dm-comex-negociacoes-' + todayISO() + '.json', all);
      toast(all.length + ' negociação(ões) exportada(s).');
    } catch (e) {
      toast('Exportação falhou: ' + msg(e), true);
    }
  }

  async function importFile(file) {
    if (!file) return;
    try {
      var text = await file.text();
      var data = JSON.parse(text);
      var arr = Array.isArray(data) ? data : (Array.isArray(data.negotiations) ? data.negotiations : [data]);
      var count = 0;
      for (var i = 0; i < arr.length; i++) {
        var raw = arr[i];
        if (!raw || typeof raw !== 'object') continue;
        var n = normalizeNeg(raw);
        n.id = newId();
        n.created_at = n.updated_at = new Date().toISOString();
        await createNeg(n);
        count++;
      }
      if (!count) throw new Error('nenhuma negociação válida no arquivo.');
      toast(count + ' negociação(ões) importada(s).');
      if (location.hash.indexOf('#/n/') === 0) location.hash = '#/';
      else await loadList();
    } catch (e) {
      toast('Importação falhou: ' + msg(e), true);
    }
  }

  /* =====================================================================
     autenticação
     ===================================================================== */

  async function signIn(email, password) {
    var res = await sb.auth.signInWithPassword({ email: email, password: password });
    if (res.error) throw res.error;
    state.user = res.data.user;
    state.list = [];
    paintHeaderUser();
    var target = state.afterLogin || '#/';
    state.afterLogin = null;
    var before = location.hash;
    location.hash = target;
    if (location.hash === before) route();
  }

  async function signOut() {
    try { await flushSave(); } catch (e) { /* já avisado */ }
    try { await sb.auth.signOut(); } catch (e) { /* ignora */ }
    state.user = null;
    state.neg = null;
    state.list = [];
    state.dirty = false;
    paintHeaderUser();
    location.hash = '#/';
    renderLogin();
  }

  function paintHeaderUser() {
    if (!headerUser) return;
    if (!CLOUD) {
      headerUser.innerHTML = '<span class="mode-chip" title="Os dados ficam salvos neste navegador">Modo local</span>';
      return;
    }
    if (state.user) {
      headerUser.innerHTML =
        '<span class="user-chip" title="' + esc(state.user.email || '') + '">' + esc(state.user.email || '') + '</span>' +
        '<button type="button" class="link-btn" data-act="logout">Sair</button>';
    } else {
      headerUser.innerHTML = '';
    }
  }

  function closeSidebar() {
    document.body.classList.remove('sidebar-open');
    var btn = byId('menu-toggle');
    if (btn) btn.setAttribute('aria-expanded', 'false');
    var bd = byId('sidebar-backdrop');
    if (bd) bd.setAttribute('aria-hidden', 'true');
  }

  function toggleSidebar() {
    var open = !document.body.classList.contains('sidebar-open');
    document.body.classList.toggle('sidebar-open', open);
    var btn = byId('menu-toggle');
    if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    var bd = byId('sidebar-backdrop');
    if (bd) bd.setAttribute('aria-hidden', open ? 'false' : 'true');
  }

  function paintShell(active, context, opts) {
    closeSidebar();
    document.body.classList.toggle('app-shell', !!active);
    document.body.classList.toggle('editor-mode', !!(opts && opts.editor));
    var ctx = byId('header-context');
    if (ctx) ctx.textContent = context || '';
    var links = document.querySelectorAll('[data-nav]');
    for (var i = 0; i < links.length; i++) {
      links[i].classList.toggle('is-active', links[i].getAttribute('data-nav') === active);
    }
  }

  /* =====================================================================
     autosave
     ===================================================================== */

  function setSaveState(kind) {
    var el = byId('save-state');
    if (!el) return;
    el.className = 'save-state' + (kind === 'pending' ? ' pending' : kind === 'error' ? ' error' : '');
    el.textContent = kind === 'pending' ? 'Salvando…' : kind === 'error' ? 'Falha ao salvar' : 'Salvo';
  }

  function scheduleSave() {
    state.dirty = true;
    state.rev++;
    setSaveState('pending');
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(function () {
      state.saveTimer = null;
      saveNow().catch(function () { /* erro já avisado */ });
    }, 700);
  }

  var saveBusy = false;
  var saveWaiters = [];

  function saveNow() {
    if (!state.neg) return Promise.resolve();
    return new Promise(function (resolve, reject) {
      saveWaiters.push({ resolve: resolve, reject: reject });
      drainSave();
    });
  }

  /* Serializa os salvamentos: uma edição durante um envio em andamento entra
     na fila e grava o estado mais recente, evitando respostas fora de ordem. */
  async function drainSave() {
    if (saveBusy) return;
    saveBusy = true;
    try {
      while (saveWaiters.length) {
        var batch = saveWaiters;
        saveWaiters = [];
        var neg = state.neg;
        if (neg) {
          var rev = state.rev;
          var snapshot = clone(neg);
          var saved = await updateNeg(snapshot);
          if (state.neg && state.neg.id === snapshot.id) {
            state.neg.updated_at = saved.updated_at || snapshot.updated_at;
            if (state.rev === rev) {
              state.dirty = false;
              setSaveState('saved');
            }
          }
        }
        batch.forEach(function (w) { w.resolve(); });
      }
    } catch (e) {
      var failed = saveWaiters;
      saveWaiters = [];
      failed.forEach(function (w) { w.reject(e); });
      setSaveState('error');
      toast('Não foi possível salvar: ' + msg(e), true);
    } finally {
      saveBusy = false;
    }
  }

  function flushSave() {
    if (!state.neg) return Promise.resolve();
    clearTimeout(state.saveTimer);
    state.saveTimer = null;
    if (!state.dirty && !saveBusy) return Promise.resolve();
    return saveNow();
  }

  /* =====================================================================
     telas
     ===================================================================== */

  function renderLogin() {
    token++;
    state.neg = null;
    state.dirty = false;
    paintShell(null, '');
    document.title = 'Entrar · DM Comex';
    appEl.innerHTML =
      '<div class="auth-wrap">' +
        '<form class="auth-card" id="login-form" novalidate>' +
          '<span class="logo">' + ICON.dots + '<span class="logo-word">DM COMEX</span></span>' +
          '<h1>Acesse sua conta</h1>' +
          '<p class="auth-sub">Entre para ver e editar as negociações da equipe.</p>' +
          '<div class="auth-form">' +
            '<div class="auth-field"><label for="login-email">E-mail</label>' +
              '<div class="control"><input id="login-email" type="email" autocomplete="username" spellcheck="false" required></div></div>' +
            '<div class="auth-field"><label for="login-pass">Senha</label>' +
              '<div class="control"><input id="login-pass" type="password" autocomplete="current-password" required></div></div>' +
            '<p class="auth-error" id="login-error" role="alert" hidden></p>' +
            '<button class="btn-primary btn-block" type="submit">Entrar</button>' +
          '</div>' +
          '<p class="auth-note">As contas são criadas pelo administrador no painel do Supabase.</p>' +
        '</form>' +
      '</div>';
  }

  async function handleLoginSubmit(ev) {
    ev.preventDefault();
    var emailEl = byId('login-email');
    var passEl = byId('login-pass');
    var errEl = byId('login-error');
    var btn = ev.target.querySelector('button[type="submit"]');
    if (!emailEl.value || !passEl.value) {
      errEl.textContent = 'Informe e-mail e senha.';
      errEl.hidden = false;
      return;
    }
    errEl.hidden = true;
    btn.disabled = true;
    var label = btn.textContent;
    btn.textContent = 'Entrando…';
    try {
      await signIn(emailEl.value.trim(), passEl.value);
    } catch (e) {
      errEl.textContent = /invalid/i.test(msg(e)) ? 'E-mail ou senha inválidos.' : msg(e);
      errEl.hidden = false;
      btn.disabled = false;
      btn.textContent = label;
    }
  }

  function statusPill(status) {
    var s = STATUS[status] ? status : 'rascunho';
    return '<span class="pill pill--' + s + '">' + STATUS[s] + '</span>';
  }

  function negRow(n) {
    var cost = Calc.num(n.total_venda) > 0 ? Calc.brl(n.total_venda) : '—';
    return '<tr>' +
      '<td>' +
        '<a class="neg-table-title" href="#/n/' + encodeURIComponent(n.id) + '">' + esc(n.titulo) + '</a>' +
        '<span class="neg-table-ref">' + esc(n.referencia || 'Sem referência') + '</span>' +
      '</td>' +
      '<td>' + esc(n.cliente || 'Sem cliente') + '</td>' +
      '<td>' + statusPill(n.status) + '</td>' +
      '<td class="num">' + Calc.int(n.itens_count || 0) + '</td>' +
      '<td class="num">' + cost + '</td>' +
      '<td class="num muted">' + fmtDate(n.updated_at) + '</td>' +
      '<td class="actions-col">' +
        '<button type="button" class="row-del" data-act="delete" data-id="' + esc(n.id) + '" title="Excluir" aria-label="Excluir ' + esc(n.titulo) + '">' + ICON.trash + '</button>' +
      '</td>' +
    '</tr>';
  }

  function filteredList(list) {
    var f = state.filters;
    return list.filter(function (n) {
      if (f.cliente) {
        var c = state.clients.filter(function (x) { return x.id === f.cliente; })[0];
        if (!(n.cliente_id === f.cliente || (c && n.cliente === c.nome))) return false;
      }
      if (f.ncm) {
        var codes = ncmCodesOf(n);
        if (codes.indexOf(f.ncm) < 0) return false;
      }
      if (f.status && n.status !== f.status) return false;
      return true;
    });
  }

  function clientFilterOptions() {
    var opts = '<option value="">Todos os clientes</option>';
    state.clients.forEach(function (c) {
      opts += '<option value="' + esc(c.id) + '"' + (state.filters.cliente === c.id ? ' selected' : '') + '>' + esc(c.nome) + '</option>';
    });
    return opts;
  }

  function ncmFilterOptions() {
    var opts = '<option value="">Todos os NCMs</option>';
    var seen = {};
    var codes = [];
    (state.list || []).forEach(function (n) {
      ncmCodesOf(n).forEach(function (c) {
        if (c && !seen[c]) { seen[c] = true; codes.push(c); }
      });
    });
    codes.sort();
    codes.forEach(function (code) {
      opts += '<option value="' + esc(code) + '"' + (state.filters.ncm === code ? ' selected' : '') + '>' + esc(code) + '</option>';
    });
    return opts;
  }

  function statusFilterOptions() {
    var opts = '<option value="">Todos os status</option>';
    Object.keys(STATUS).forEach(function (k) {
      opts += '<option value="' + k + '"' + (state.filters.status === k ? ' selected' : '') + '>' + STATUS[k] + '</option>';
    });
    return opts;
  }

  function renderList() {
    token++;
    state.neg = null;
    state.dirty = false;
    document.title = 'DM Comex · Gestão de importação';
    paintHeaderUser();
    paintShell('neg', 'Negociações');

    var all = state.list;
    var list = filteredList(all);
    var n = list.length;
    var total = all.length;
    var filtersActive = !!(state.filters.cliente || state.filters.ncm || state.filters.status);
    var rows = list.map(negRow).join('');
    var localCount = CLOUD ? localAll().length : 0;
    var showMigrate = CLOUD && !safeGet(MIGRATED_KEY) && localCount > 0;
    var body = rows
      ? '<div class="table-wrap neg-table-wrap"><table class="neg-table">' +
          '<thead><tr><th>Negociação</th><th>Cliente</th><th>Status</th><th class="num">Itens</th><th class="num">Custo total</th><th class="num">Atualizado</th><th></th></tr></thead>' +
          '<tbody>' + rows + '</tbody>' +
        '</table></div>'
      : '<div class="card empty-card">' + ICON.dots +
          '<h3>' + (filtersActive ? 'Nenhuma negociação com esses filtros' : 'Nenhuma negociação ainda') + '</h3>' +
          '<p>' + (filtersActive
            ? 'Ajuste ou limpe os filtros para ver as outras negociações.'
            : 'Cadastre a primeira negociação, adicione os itens e acompanhe o custo de aquisição, a cubagem e a comissão em um só lugar.') + '</p>' +
          '<div class="empty-actions">' +
            (filtersActive
              ? '<button type="button" class="btn-primary" data-act="clear-filters">Limpar filtros</button>'
              : '<button type="button" class="btn-primary" data-act="nova">Nova negociação</button>' +
                '<button type="button" class="btn-ghost" data-act="seed">Carregar exemplo</button>') +
          '</div>' +
        '</div>';

    var filtersBar =
      '<div class="filters-bar">' +
        '<label>Cliente<select data-filter="cliente">' + clientFilterOptions() + '</select></label>' +
        '<label>NCM<select data-filter="ncm">' + ncmFilterOptions() + '</select></label>' +
        '<label>Status<select data-filter="status">' + statusFilterOptions() + '</select></label>' +
        (filtersActive ? '<button type="button" class="btn-ghost btn-sm" data-act="clear-filters">Limpar filtros</button>' : '') +
      '</div>';

    appEl.innerHTML =
      '<section class="hero no-print">' +
        '<div class="wrap hero-inner">' +
          '<div>' +
            '<h1>Negociações de importação</h1>' +
            '<p class="lede">Cadastre cada negociação, adicione quantos itens quiser e mantenha o custo de aquisição, a cubagem e a comissão sempre atualizados.</p>' +
          '</div>' +
          '<div class="hero-actions">' +
            '<button type="button" class="btn-primary" data-act="nova">' + ICON.plus + ' Nova negociação</button>' +
            '<div class="hero-actions-row">' +
              '<button type="button" class="btn-ghost" data-act="export-all">' + ICON.download + ' Exportar</button>' +
              '<label class="btn-ghost">' + ICON.upload + ' Importar' +
                '<input type="file" accept=".json,application/json" data-import hidden>' +
              '</label>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</section>' +
      '<main class="wrap">' +
        (CLOUD ? '' : '<div class="local-banner"><strong>Modo local:</strong> as negociações ficam salvas apenas neste navegador. Use <strong>Exportar</strong> para backup. Para compartilhar com a equipe, configure o Supabase em <code>config.js</code>.</div>') +
        (showMigrate ? '<div class="local-banner"><strong>' + localCount + (localCount === 1 ? ' negociação salva' : ' negociações salvas') + '</strong> neste navegador em modo local. <button type="button" class="banner-btn" data-act="migrate-local">Importar para a nuvem</button></div>' : '') +
        '<div class="list-head"><h2>Suas negociações</h2><span class="list-count" id="list-count">' +
          (filtersActive
            ? n + ' de ' + total + (total === 1 ? ' negociação' : ' negociações')
            : n + (n === 1 ? ' negociação' : ' negociações')) +
        '</span></div>' +
        filtersBar +
        body +
      '</main>';
  }

  function renderListError(err) {
    token++;
    state.neg = null;
    paintShell('neg', 'Negociações');
    appEl.innerHTML =
      '<main class="wrap" style="padding-top:28px">' +
        '<div class="card error-card">' +
          '<h3>Não foi possível carregar as negociações</h3>' +
          '<p>' + esc(msg(err)) + '</p>' +
          '<div class="empty-actions" style="justify-content:flex-start">' +
            '<button type="button" class="btn-primary" data-act="retry">Tentar de novo</button>' +
          '</div>' +
        '</div>' +
      '</main>';
  }

  async function loadList() {
    var seq = ++loadSeq;
    var tk = ++token;
    appEl.innerHTML = '<main class="wrap" style="padding-top:28px"><div class="card loading-card">Carregando negociações…</div></main>';
    try {
      await Promise.allSettled([ensureClients()]);
      var list = await listNegs();

      if (!CLOUD && list.length === 0 && !safeGet(SEED_KEY)) {
        await createNeg(makeNeg({
          titulo: Calc.EXAMPLE.titulo,
          cliente: Calc.EXAMPLE.cliente,
          referencia: Calc.EXAMPLE.referencia,
          data: todayISO()
        }, clone(Calc.EXAMPLE.itens)));
        safeSet(SEED_KEY, '1');
        list = await listNegs();
      }

      if (seq !== loadSeq || tk !== token) return;
      state.list = list;
      renderList();
    } catch (e) {
      if (seq !== loadSeq || tk !== token) return;
      renderListError(e);
    }
  }

  /* =====================================================================
     cadastro de NCM (tela separada)
     ===================================================================== */

  function goNcms() {
    state.ncmReturnHash = location.hash || '#/';
    location.hash = '#/ncms';
  }

  async function renderNcmScreen() {
    var tk = ++token;
    state.neg = null;
    state.dirty = false;
    document.title = 'DM Comex · Cadastro de NCM';
    paintHeaderUser();
    paintShell('ncm', 'Catálogo de NCMs');
    appEl.innerHTML = '<main class="wrap" style="padding-top:28px"><div class="card loading-card">Carregando NCMs…</div></main>';

    var loadError = null;
    state.ncmRows = [];
    state.ncmTotal = 0;
    state.ncmPage = 1;
    try {
      await loadNcmPage(1);
    } catch (e) {
      loadError = msg(e);
    }
    if (tk !== token) return;

    var back = state.ncmReturnHash || '#/';
    var total = state.ncmTotal;
    appEl.innerHTML =
      '<div class="wrap ncm-back"><a class="back-link" href="' + esc(back) + '">' + ICON.back + ' Voltar</a></div>' +
      '<section class="hero no-print ncm-hero">' +
        '<div class="wrap hero-inner">' +
          '<div>' +
            '<h1>Catálogo de NCMs</h1>' +
            '<p class="lede">O catálogo traz II e IPI de cada NCM. PIS, COFINS e ICMS seguem o padrão da negociação; o NCM ou o item podem sobrescrever.</p>' +
          '</div>' +
          '<div class="hero-actions">' +
            '<button type="button" class="btn-primary" data-act="new-ncm">' + ICON.plus + ' Novo NCM</button>' +
          '</div>' +
        '</div>' +
      '</section>' +
      '<main class="wrap">' +
        (loadError
          ? '<div class="local-banner ncm-error"><strong>Não foi possível carregar os NCMs.</strong> ' + esc(loadError) +
            ' Execute o bloco <code>ncms</code> de <code>supabase/schema.sql</code>.</div>'
          : '') +
        '<div class="ncm-toolbar">' +
          '<div class="list-head"><h2>NCMs cadastrados</h2><span class="list-count" id="ncm-count">' +
            total + (total === 1 ? ' NCM' : ' NCMs') + '</span></div>' +
          '<input class="ncm-search" id="ncm-query" type="search" placeholder="Buscar NCM ou descrição" value="' + esc(state.ncmQuery || '') + '">' +
        '</div>' +
        '<p class="ncm-intro">Busque por código ou descrição. “Padrão” significa que o tributo vem dos parâmetros da negociação. O catálogo tem os 10.515 NCMs de 8 dígitos.</p>' +
        '<div class="card ncm-registry-card">' +
          '<div class="table-wrap"><table class="ncm-registry">' +
            '<thead><tr><th>NCM</th><th>Descrição</th><th>II</th><th>IPI</th><th>PIS</th><th>COFINS</th><th>ICMS</th><th></th></tr></thead>' +
            '<tbody id="ncm-rows"></tbody>' +
          '</table></div>' +
        '</div>' +
        '<div class="ncm-pagination" id="ncm-pagination"></div>' +
        '<p class="note">Créditos tributários continuam apenas informativos na proposta. Alterar um NCM recalcula os produtos que o utilizam ao abrir a negociação.</p>' +
      '</main>';

    paintNcmTable();
  }

  async function loadNcmPage(page) {
    state.ncmPage = Math.max(1, page || 1);
    var q = String(state.ncmQuery || '').trim();
    if (CLOUD) {
      var res = await listNcmsPage(q, state.ncmPage, state.ncmPageSize);
      var lastPage = Math.max(1, Math.ceil(res.total / state.ncmPageSize));
      if (state.ncmPage > lastPage) {
        state.ncmPage = lastPage;
        res = await listNcmsPage(q, state.ncmPage, state.ncmPageSize);
      }
      state.ncmRows = res.rows;
      state.ncmTotal = res.total;
    } else {
      var list = localNcms().map(normalizeNcm);
      if (!list.length) list = DEFAULT_NCMS.map(normalizeNcm);
      if (q) {
        var needle = q.toLowerCase();
        list = list.filter(function (n) {
          return n.codigo.toLowerCase().indexOf(needle) >= 0 ||
            (n.descricao || '').toLowerCase().indexOf(needle) >= 0 ||
            (n.descricao_completa || '').toLowerCase().indexOf(needle) >= 0;
        });
      }
      state.ncmTotal = list.length;
      var from = (state.ncmPage - 1) * state.ncmPageSize;
      state.ncmRows = list.slice(from, from + state.ncmPageSize);
    }
    paintNcmTable();
  }

  function paintNcmPagination() {
    var box = byId('ncm-pagination');
    if (!box) return;
    var pages = Math.max(1, Math.ceil(state.ncmTotal / state.ncmPageSize));
    if (pages <= 1) { box.innerHTML = ''; return; }
    box.innerHTML =
      '<button type="button" class="btn-ghost btn-sm" data-ncm-page="' + (state.ncmPage - 1) + '"' + (state.ncmPage <= 1 ? ' disabled' : '') + '>Anterior</button>' +
      '<span>Página ' + state.ncmPage + ' de ' + pages + '</span>' +
      '<button type="button" class="btn-ghost btn-sm" data-ncm-page="' + (state.ncmPage + 1) + '"' + (state.ncmPage >= pages ? ' disabled' : '') + '>Próxima</button>';
  }

  function paintNcmTable() {
    var body = byId('ncm-rows');
    if (!body) return;
    var list = state.ncmRows || [];
    if (!state.ncmTotal) {
      body.innerHTML = '<tr><td colspan="8"><div class="ncm-empty">' +
        (state.ncmQuery ? 'Nenhum NCM encontrado para a busca.' : 'Nenhum NCM cadastrado. Comece importando o catálogo.') +
        '</div></td></tr>';
    } else if (!list.length) {
      body.innerHTML = '<tr><td colspan="8"><div class="ncm-empty">Nenhum NCM nesta página.</div></td></tr>';
    } else {
      body.innerHTML = list.map(ncmRow).join('');
    }
    var count = byId('ncm-count');
    if (count) count.textContent = state.ncmTotal + (state.ncmTotal === 1 ? ' NCM' : ' NCMs');
    paintNcmPagination();
  }

  function ncmRateCell(v) {
    if (v == null) return '<span class="ncm-default" title="Usa o padrão da negociação">padrão</span>';
    return Calc.dec(v, 2) + '%';
  }

  function ncmRow(n) {
    var d = ncmRowDisplay(n);
    return '<tr>' +
      '<td><strong>' + esc(n.codigo) + '</strong></td>' +
      '<td title="' + esc(n.descricao_completa || n.descricao || '') + '">' +
        '<span class="ncm-desc-main">' + esc(d.title) + '</span>' +
        (d.desc ? '<span class="ncm-desc-context">' + esc(d.desc) + '</span>' : '') +
      '</td>' +
      '<td>' + Calc.dec(n.ii, 2) + '%</td>' +
      '<td>' + Calc.dec(n.ipi, 2) + '%</td>' +
      '<td>' + ncmRateCell(n.pis) + '</td>' +
      '<td>' + ncmRateCell(n.cofins) + '</td>' +
      '<td>' + ncmRateCell(n.icms) + '</td>' +
      '<td class="actions-col">' +
        '<button type="button" class="row-del row-edit" data-act="edit-ncm" data-id="' + esc(n.id) + '" title="Editar NCM" aria-label="Editar NCM">' + ICON.edit + '</button>' +
        '<button type="button" class="row-del" data-act="delete-ncm" data-id="' + esc(n.id) + '" title="Remover NCM" aria-label="Remover NCM">' + ICON.trash + '</button>' +
      '</td>' +
    '</tr>';
  }

  function openNcmDialog(ncm) {
    var editing = !!ncm;
    dialogEl.innerHTML =
      '<dialog>' +
        '<form class="dialog-body" id="ncm-form" novalidate>' +
          '<h2>' + (editing ? 'Editar NCM' : 'Novo NCM') + '</h2>' +
          '<p class="dialog-sub">Estas alíquotas valem para todos os produtos que selecionarem este NCM.</p>' +
          '<div class="dialog-fields ncm-fields">' +
            '<label>NCM<input name="codigo" required autocomplete="off" placeholder="Ex.: 6910.10.00" value="' + esc(ncm ? ncm.codigo : '') + '"></label>' +
            '<label class="span-2">Descrição<input name="descricao" required autocomplete="off" placeholder="Ex.: Vasos sanitários de porcelana" value="' + esc(ncm ? ncm.descricao : '') + '"></label>' +
            '<label>II (%)<input name="ii" type="number" min="0" step="0.01" value="' + (ncm ? ncm.ii : 0) + '"></label>' +
            '<label>IPI (%)<input name="ipi" type="number" min="0" step="0.01" value="' + (ncm ? ncm.ipi : 0) + '"></label>' +
            '<label>PIS (%)<input name="pis" type="number" min="0" step="0.01" placeholder="padrão" value="' + (ncm && ncm.pis != null ? ncm.pis : '') + '"></label>' +
            '<label>COFINS (%)<input name="cofins" type="number" min="0" step="0.01" placeholder="padrão" value="' + (ncm && ncm.cofins != null ? ncm.cofins : '') + '"></label>' +
            '<label>ICMS (%)<input name="icms" type="number" min="0" step="0.01" placeholder="padrão" value="' + (ncm && ncm.icms != null ? ncm.icms : '') + '"></label>' +
          '</div>' +
          '<p class="dialog-note">Deixe PIS, COFINS ou ICMS em branco para usar o padrão dos parâmetros da negociação. O ICMS é calculado por dentro e incluído no custo.</p>' +
          '<div class="dialog-actions">' +
            '<button type="button" class="btn-ghost" data-cancel>Cancelar</button>' +
            '<button type="submit" class="btn-primary">' + (editing ? 'Salvar NCM' : 'Criar NCM') + '</button>' +
          '</div>' +
        '</form>' +
      '</dialog>';

    var d = dialogEl.querySelector('dialog');
    var form = d.querySelector('form');
    d.querySelector('[data-cancel]').onclick = function () { d.close(); };
    d.addEventListener('close', function () { dialogEl.innerHTML = ''; });
    form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var f = form.elements;
      var codigo = String(f.codigo.value || '').trim();
      var descricao = String(f.descricao.value || '').trim();
      if (!codigo || !descricao) {
        toast('Informe o código e a descrição do NCM.', true);
        return;
      }

      var btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      btn.textContent = 'Salvando…';
      try {
        await saveNcmRecord({
          id: ncm ? ncm.id : null,
          codigo: codigo,
          descricao: descricao,
          ii: f.ii.value,
          ipi: f.ipi.value,
          pis: f.pis.value,
          cofins: f.cofins.value,
          icms: f.icms.value
        });
        d.close();
        toast(editing ? 'NCM atualizado.' : 'NCM criado.');
        try {
          if (editing) {
            await loadNcmPage(state.ncmPage);
          } else {
            state.ncmQuery = codigo;
            var qi = byId('ncm-query');
            if (qi) qi.value = codigo;
            await loadNcmPage(1);
          }
        } catch (e2) {
          toast('NCM salvo, mas a lista não atualizou: ' + msg(e2), true);
        }
      } catch (e) {
        btn.disabled = false;
        btn.textContent = editing ? 'Salvar NCM' : 'Criar NCM';
        if (/duplicate|23505|unique/i.test(msg(e))) {
          toast('Já existe um NCM com este código.', true);
        } else {
          toast('Erro ao salvar NCM: ' + msg(e), true);
        }
      }
    });
    d.showModal();
    var code = d.querySelector('input[name="codigo"]');
    if (code) code.focus();
  }

  async function deleteNcmFlow(id) {
    var n = state.ncmRows.filter(function (x) { return x.id === id; })[0] ||
      state.ncms.filter(function (x) { return x.id === id; })[0];
    if (!n) return;
    var ok = await confirmDialog({
      title: 'Remover NCM',
      message: 'Remover o NCM ' + n.codigo + '? Produtos que usam este NCM voltarão ao padrão de tributos da negociação até receberem outro.',
      okLabel: 'Remover',
      danger: true
    });
    if (!ok) return;
    try {
      await deleteNcmRecord(id);
      toast('NCM removido.');
      await loadNcmPage(state.ncmPage);
    } catch (e) {
      toast('Erro ao remover NCM: ' + msg(e), true);
    }
  }

  /* =====================================================================
     cadastro de produtos (tela separada)
     ===================================================================== */

  async function renderProductsScreen() {
    var tk = ++token;
    state.neg = null;
    state.dirty = false;
    document.title = 'DM Comex · Produtos';
    paintHeaderUser();
    paintShell('prod', 'Produtos');
    appEl.innerHTML = '<main class="wrap" style="padding-top:28px"><div class="card loading-card">Carregando produtos…</div></main>';

    var loadError = null;
    try {
      var loads = await Promise.allSettled([ensureProducts(true), ensureNcms(true)]);
      var failed = loads.filter(function (x) { return x.status === 'rejected'; });
      if (failed.length) loadError = msg(failed[0].reason);
    } catch (e) {
      loadError = msg(e);
    }
    if (tk !== token) return;

    var total = state.products.length;
    appEl.innerHTML =
      '<div class="wrap ncm-back"><a class="back-link" href="#/">' + ICON.back + ' Voltar</a></div>' +
      '<section class="hero no-print">' +
        '<div class="wrap hero-inner">' +
          '<div>' +
            '<h1>Produtos</h1>' +
            '<p class="lede">Cadastro central de produtos. Cada produto leva o seu NCM e os dados que serão preenchidos na proposta.</p>' +
          '</div>' +
          '<div class="hero-actions">' +
            '<button type="button" class="btn-primary" data-act="new-product-registry">' + ICON.plus + ' Novo produto</button>' +
          '</div>' +
        '</div>' +
      '</section>' +
      '<main class="wrap">' +
        (loadError ? '<div class="local-banner ncm-error"><strong>Não foi possível carregar os produtos.</strong> ' + esc(loadError) + ' Execute o bloco <code>products</code> de <code>supabase/schema.sql</code>.</div>' : '') +
        '<div class="ncm-toolbar">' +
          '<div class="list-head"><h2>Produtos cadastrados</h2><span class="list-count" id="product-count-registry">' + total + (total === 1 ? ' produto' : ' produtos') + '</span></div>' +
          '<input class="ncm-search" id="product-query" type="search" placeholder="Buscar por código, descrição ou NCM" value="' + esc(state.productQuery || '') + '">' +
        '</div>' +
        '<p class="ncm-intro">Use este cadastro para adicionar produtos à proposta sem redigitar código, descrição, NCM, FOB, CBM e peso.</p>' +
        '<div class="card ncm-registry-card">' +
          '<div class="table-wrap"><table class="ncm-registry registry-products">' +
            '<thead><tr><th>Código</th><th>Produto</th><th>NCM</th><th>FOB un. US$</th><th>CBM un.</th><th>Peso unit. kg</th><th></th></tr></thead>' +
            '<tbody id="product-rows-registry"></tbody>' +
          '</table></div>' +
        '</div>' +
        '<p class="note">O FOB, o CBM e o peso são valores unitários de referência. Na proposta, a quantidade e o FOB podem ser ajustados item a item.</p>' +
      '</main>';

    paintProductsTable();
  }

  function paintProductsTable() {
    var body = byId('product-rows-registry');
    if (!body) return;
    var q = String(state.productQuery || '').trim().toLowerCase();
    var list = state.products.filter(function (p) {
      return !q || p.codigo.toLowerCase().indexOf(q) >= 0 || p.nome.toLowerCase().indexOf(q) >= 0 || p.ncm.toLowerCase().indexOf(q) >= 0;
    });
    if (!state.products.length) {
      body.innerHTML = '<tr><td colspan="7"><div class="ncm-empty">Nenhum produto cadastrado. Comece criando o primeiro.</div></td></tr>';
    } else if (!list.length) {
      body.innerHTML = '<tr><td colspan="7"><div class="ncm-empty">Nenhum produto encontrado para a busca.</div></td></tr>';
    } else {
      body.innerHTML = list.map(productRow).join('');
    }
    var count = byId('product-count-registry');
    if (count) count.textContent = state.products.length + (state.products.length === 1 ? ' produto' : ' produtos');
  }

  function productRow(p) {
    var thumb = p.imagem
      ? '<img class="registry-thumb" src="' + esc(p.imagem) + '" alt="">'
      : '<span class="registry-thumb registry-thumb--empty">—</span>';
    return '<tr>' +
      '<td><strong>' + esc(p.codigo) + '</strong></td>' +
      '<td><div class="registry-product-cell">' + thumb + '<span>' + esc(p.nome || '—') + '</span></div></td>' +
      '<td>' + esc(p.ncm || '—') + '</td>' +
      '<td>' + Calc.usd(p.fob) + '</td>' +
      '<td>' + Calc.dec(p.cbm, 3) + ' m³</td>' +
      '<td>' + Calc.dec(p.kg, 1) + ' kg</td>' +
      '<td class="actions-col">' +
        '<button type="button" class="row-del row-edit" data-act="edit-product-registry" data-id="' + esc(p.id) + '" title="Editar produto" aria-label="Editar produto">' + ICON.edit + '</button>' +
        '<button type="button" class="row-del" data-act="delete-product-registry" data-id="' + esc(p.id) + '" title="Remover produto" aria-label="Remover produto">' + ICON.trash + '</button>' +
      '</td>' +
    '</tr>';
  }

  function imageToDataUrl(file, maxSize) {
    return new Promise(function (resolve, reject) {
      if (!file || !/^image\//.test(file.type)) {
        reject(new Error('Selecione um arquivo de imagem.'));
        return;
      }
      var reader = new FileReader();
      reader.onload = function () {
        var img = new Image();
        img.onload = function () {
          var max = maxSize || 900;
          var scale = Math.min(1, max / Math.max(img.width, img.height));
          var w = Math.max(1, Math.round(img.width * scale));
          var h = Math.max(1, Math.round(img.height * scale));
          var canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          var ctx = canvas.getContext('2d');
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        };
        img.onerror = function () { reject(new Error('Não foi possível ler a imagem.')); };
        img.src = reader.result;
      };
      reader.onerror = function () { reject(new Error('Não foi possível ler o arquivo.')); };
      reader.readAsDataURL(file);
    });
  }

  function ncmRateChips(ncm) {
    var p = state.neg && state.neg.payload ? state.neg.payload.params : Calc.DEFAULTS;
    var r = Calc.ratesFor(ncm, p, null);
    return '<span class="ncm-rate">II ' + Calc.dec(r.ii, 2) + '%</span>' +
      '<span class="ncm-rate">IPI ' + Calc.dec(r.ipi, 2) + '%</span>' +
      '<span class="ncm-rate">PIS ' + Calc.dec(r.pis, 2) + '%</span>' +
      '<span class="ncm-rate">COFINS ' + Calc.dec(r.cofins, 2) + '%</span>' +
      '<span class="ncm-rate">ICMS ' + Calc.dec(r.icms, 2) + '%</span>';
  }

  async function openProductDialog(product) {
    try {
      await ensureNcms(true);
    } catch (e) {
      toast('Não foi possível carregar os NCMs: ' + msg(e), true);
    }
    var editing = !!product;
    var productImage = product ? (product.imagem || '') : '';
    var selectedNcm = product && product.ncm
      ? state.ncms.filter(function (n) { return n.codigo === product.ncm; })[0] || null
      : null;
    if (product && product.ncm && !selectedNcm) {
      selectedNcm = {
        codigo: product.ncm, descricao: 'NCM não cadastrado no cadastro central',
        ii: 0, ipi: 0, pis: 0, cofins: 0, icms: 0, missing: true
      };
    }
    var ncmInputValue = selectedNcm
      ? selectedNcm.codigo + ' — ' + selectedNcm.descricao
      : '';

    dialogEl.innerHTML =
      '<dialog class="dialog-wide">' +
        '<form class="dialog-body" id="product-form" novalidate>' +
          '<h2>' + (editing ? 'Editar produto' : 'Novo produto') + '</h2>' +
          '<p class="dialog-sub">O produto guarda o NCM, a foto e os dados que serão preenchidos na proposta.</p>' +
          '<div class="product-photo-row">' +
            '<div class="product-photo-preview" id="product-photo-preview"></div>' +
            '<div class="product-photo-copy">' +
              '<strong>Foto do produto</strong>' +
              '<p>JPG ou PNG. A foto aparece na tabela de produtos e na impressão da proposta.</p>' +
              '<div class="product-photo-actions">' +
                '<label class="btn-ghost btn-sm photo-upload">' + ICON.upload + ' Escolher foto' +
                  '<input type="file" id="product-photo-input" accept="image/*" hidden>' +
                '</label>' +
                '<button type="button" class="link-btn" id="product-photo-remove">Remover foto</button>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="dialog-fields ncm-fields">' +
            '<label>Código<input name="codigo" required autocomplete="off" value="' + esc(product ? product.codigo : '') + '"></label>' +
            '<label>Descrição<input name="nome" required autocomplete="off" value="' + esc(product ? product.nome : '') + '"></label>' +
            '<div class="dialog-field span-2">' +
              '<span class="dialog-field-label">NCM <span class="ncm-count">' + state.ncms.length + ' cadastrado' + (state.ncms.length === 1 ? '' : 's') + '</span></span>' +
              '<div class="ncm-picker" id="product-ncm-picker">' +
                '<input id="product-ncm-input" autocomplete="off" placeholder="Busque por código ou descrição" value="' + esc(ncmInputValue) + '">' +
                '<div class="ncm-options" id="product-ncm-options" hidden></div>' +
              '</div>' +
              '<div class="ncm-selected" id="product-ncm-selected"></div>' +
            '</div>' +
            '<label>FOB unit. (US$)<input name="fob" type="number" min="0" step="0.01" value="' + (product ? product.fob : 0) + '"></label>' +
            '<label>CBM unit.<input name="cbm" type="number" min="0" step="0.001" value="' + (product ? product.cbm : 0) + '"></label>' +
            '<label>Peso unit. (kg)<input name="kg" type="number" min="0" step="0.1" value="' + (product ? product.kg : 0) + '"></label>' +
          '</div>' +
          '<p class="dialog-note">O NCM selecionado define os tributos do produto. A foto é usada na tabela e na impressão da proposta.</p>' +
          '<div class="dialog-actions">' +
            '<button type="button" class="btn-ghost" data-cancel>Cancelar</button>' +
            '<button type="submit" class="btn-primary">' + (editing ? 'Salvar produto' : 'Criar produto') + '</button>' +
          '</div>' +
        '</form>' +
      '</dialog>';

    var d = dialogEl.querySelector('dialog');
    var form = d.querySelector('form');
    var photoInput = d.querySelector('#product-photo-input');
    var photoPreview = d.querySelector('#product-photo-preview');
    var photoRemove = d.querySelector('#product-photo-remove');
    var ncmInput = d.querySelector('#product-ncm-input');
    var ncmOptions = d.querySelector('#product-ncm-options');
    var ncmSelected = d.querySelector('#product-ncm-selected');

    function paintPhoto() {
      if (productImage) {
        photoPreview.innerHTML = '<img src="' + esc(productImage) + '" alt="Foto do produto">';
        photoRemove.disabled = false;
      } else {
        photoPreview.innerHTML = '<span>Sem foto</span>';
        photoRemove.disabled = true;
      }
    }

    function renderNcmPreview() {
      if (!selectedNcm) {
        ncmSelected.innerHTML = '<span>Nenhum NCM selecionado. O produto pode ser salvo, mas os tributos não serão vinculados.</span>';
        return;
      }
      ncmSelected.innerHTML = '<span class="ncm-selected-name"><b>' + esc(selectedNcm.codigo) + '</b> ' + esc(selectedNcm.descricao) + '</span>' +
        (selectedNcm.missing ? '<span class="ncm-rate">NCM não cadastrado</span>' : ncmRateChips(selectedNcm));
    }

    function renderNcmOptions(query) {
      var q = String(query || '').trim().toLowerCase();
      var list = state.ncms.filter(function (n) {
        return !q || n.codigo.toLowerCase().indexOf(q) >= 0 || n.descricao.toLowerCase().indexOf(q) >= 0;
      });
      var html = '<button type="button" class="ncm-option ncm-option--none" data-code="">' +
        '<span class="ncm-option-code">Sem NCM</span>' +
        '<span class="ncm-option-desc">Produto sem vínculo tributário</span>' +
      '</button>';
      html += list.map(function (n) {
        return '<button type="button" class="ncm-option" data-code="' + esc(n.codigo) + '">' +
          '<span class="ncm-option-code">' + esc(n.codigo) + '</span>' +
          '<span class="ncm-option-desc">' + esc(n.descricao) + '</span>' +
          '<span class="ncm-option-rates">' + ncmRateChips(n) + '</span>' +
        '</button>';
      }).join('');
      if (!state.ncms.length) {
        html += '<div class="ncm-empty">Nenhum NCM cadastrado. Cadastre no menu NCMs.</div>';
      } else if (!list.length && q) {
        html = '<div class="ncm-empty">Nenhum NCM encontrado.</div>';
      }
      ncmOptions.innerHTML = html;
      ncmOptions.hidden = false;
    }

    function onDocClick(ev) {
      if (!ev.target.closest('#product-ncm-picker')) ncmOptions.hidden = true;
    }
    document.addEventListener('click', onDocClick);

    paintPhoto();
    renderNcmPreview();
    renderNcmOptions('');

    photoInput.addEventListener('change', function () {
      var file = photoInput.files && photoInput.files[0];
      if (!file) return;
      imageToDataUrl(file, 900).then(function (data) {
        productImage = data;
        paintPhoto();
        photoInput.value = '';
      }).catch(function (e) {
        photoInput.value = '';
        toast(e.message, true);
      });
    });
    photoRemove.addEventListener('click', function () {
      productImage = '';
      photoInput.value = '';
      paintPhoto();
    });
    ncmInput.addEventListener('focus', function () {
      ncmInput.select();
      renderNcmOptions('');
    });
    ncmInput.addEventListener('input', function () {
      selectedNcm = null;
      renderNcmPreview();
      renderNcmOptions(ncmInput.value);
    });
    ncmOptions.addEventListener('click', function (ev) {
      var opt = ev.target.closest('[data-code]');
      if (!opt) return;
      var code = opt.getAttribute('data-code');
      if (!code) {
        selectedNcm = null;
        ncmInput.value = '';
      } else {
        var n = state.ncms.filter(function (x) { return x.codigo === code; })[0];
        selectedNcm = n || null;
        ncmInput.value = n ? n.codigo + ' — ' + n.descricao : code;
      }
      ncmOptions.hidden = true;
      renderNcmPreview();
    });

    d.querySelector('[data-cancel]').onclick = function () { d.close(); };
    d.addEventListener('close', function () {
      document.removeEventListener('click', onDocClick);
      dialogEl.innerHTML = '';
    });
    form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var f = form.elements;
      var codigo = String(f.codigo.value || '').trim();
      var nome = String(f.nome.value || '').trim();
      if (!codigo || !nome) {
        toast('Informe o código e a descrição do produto.', true);
        return;
      }
      var dup = state.products.some(function (p) {
        return p.codigo.toLowerCase() === codigo.toLowerCase() && (!product || p.id !== product.id);
      });
      if (dup) {
        toast('Já existe um produto com este código.', true);
        return;
      }
      var btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      btn.textContent = 'Salvando…';
      try {
        await saveProductRecord({
          id: product ? product.id : null,
          codigo: codigo,
          nome: nome,
          ncm: selectedNcm ? selectedNcm.codigo : '',
          fob: f.fob.value,
          cbm: f.cbm.value,
          kg: f.kg.value,
          imagem: productImage
        });
        d.close();
        toast(editing ? 'Produto atualizado.' : 'Produto criado.');
        paintProductsTable();
      } catch (e) {
        btn.disabled = false;
        btn.textContent = editing ? 'Salvar produto' : 'Criar produto';
        toast('Erro ao salvar produto: ' + msg(e), true);
      }
    });
    d.showModal();
    var code = d.querySelector('input[name="codigo"]');
    if (code) code.focus();
  }

  async function deleteProductFlow(id) {
    var p = state.products.filter(function (x) { return x.id === id; })[0];
    if (!p) return;
    var ok = await confirmDialog({
      title: 'Remover produto',
      message: 'Remover o produto ' + p.codigo + '? As propostas que já usam este produto continuam com os dados salvos.',
      okLabel: 'Remover',
      danger: true
    });
    if (!ok) return;
    try {
      await deleteProductRecord(id);
      toast('Produto removido.');
      paintProductsTable();
    } catch (e) {
      toast('Erro ao remover produto: ' + msg(e), true);
    }
  }

  /* =====================================================================
     cadastro de clientes (tela separada)
     ===================================================================== */

  async function renderClientsScreen() {
    var tk = ++token;
    state.neg = null;
    state.dirty = false;
    document.title = 'DM Comex · Clientes';
    paintHeaderUser();
    paintShell('cli', 'Clientes');
    appEl.innerHTML = '<main class="wrap" style="padding-top:28px"><div class="card loading-card">Carregando clientes…</div></main>';

    var loadError = null;
    try {
      await ensureClients(true);
    } catch (e) {
      loadError = msg(e);
    }
    if (tk !== token) return;

    var total = state.clients.length;
    appEl.innerHTML =
      '<div class="wrap ncm-back"><a class="back-link" href="#/">' + ICON.back + ' Voltar</a></div>' +
      '<section class="hero no-print">' +
        '<div class="wrap hero-inner">' +
          '<div>' +
            '<h1>Clientes</h1>' +
            '<p class="lede">Cadastro central de clientes. As negociações passam a usar esta lista e podem ser filtradas por cliente.</p>' +
          '</div>' +
          '<div class="hero-actions">' +
            '<button type="button" class="btn-primary" data-act="new-client-registry">' + ICON.plus + ' Novo cliente</button>' +
          '</div>' +
        '</div>' +
      '</section>' +
      '<main class="wrap">' +
        (loadError ? '<div class="local-banner ncm-error"><strong>Não foi possível carregar os clientes.</strong> ' + esc(loadError) + ' Execute o bloco <code>clients</code> de <code>supabase/schema.sql</code>.</div>' : '') +
        '<div class="ncm-toolbar">' +
          '<div class="list-head"><h2>Clientes cadastrados</h2><span class="list-count" id="client-count-registry">' + total + (total === 1 ? ' cliente' : ' clientes') + '</span></div>' +
          '<input class="ncm-search" id="client-query" type="search" placeholder="Buscar por nome, documento ou e-mail" value="' + esc(state.clientQuery || '') + '">' +
        '</div>' +
        '<div class="card ncm-registry-card">' +
          '<div class="table-wrap"><table class="ncm-registry registry-clients">' +
            '<thead><tr><th>Nome</th><th>Documento</th><th>Contato</th><th>E-mail</th><th>Telefone</th><th></th></tr></thead>' +
            '<tbody id="client-rows-registry"></tbody>' +
          '</table></div>' +
        '</div>' +
        '<p class="note">O cliente selecionado na negociação é uma fotografia do nome. Alterações futuras no cadastro não mudam propostas já salvas.</p>' +
      '</main>';

    paintClientsTable();
  }

  function paintClientsTable() {
    var body = byId('client-rows-registry');
    if (!body) return;
    var q = String(state.clientQuery || '').trim().toLowerCase();
    var list = state.clients.filter(function (c) {
      return !q || c.nome.toLowerCase().indexOf(q) >= 0 || c.documento.toLowerCase().indexOf(q) >= 0 || c.email.toLowerCase().indexOf(q) >= 0;
    });
    if (!state.clients.length) {
      body.innerHTML = '<tr><td colspan="6"><div class="ncm-empty">Nenhum cliente cadastrado. Comece criando o primeiro.</div></td></tr>';
    } else if (!list.length) {
      body.innerHTML = '<tr><td colspan="6"><div class="ncm-empty">Nenhum cliente encontrado para a busca.</div></td></tr>';
    } else {
      body.innerHTML = list.map(clientRow).join('');
    }
    var count = byId('client-count-registry');
    if (count) count.textContent = state.clients.length + (state.clients.length === 1 ? ' cliente' : ' clientes');
  }

  function clientRow(c) {
    return '<tr>' +
      '<td><strong>' + esc(c.nome) + '</strong></td>' +
      '<td>' + esc(c.documento || '—') + '</td>' +
      '<td>' + esc(c.contato || '—') + '</td>' +
      '<td>' + esc(c.email || '—') + '</td>' +
      '<td>' + esc(c.telefone || '—') + '</td>' +
      '<td class="actions-col">' +
        '<button type="button" class="row-del row-edit" data-act="edit-client-registry" data-id="' + esc(c.id) + '" title="Editar cliente" aria-label="Editar cliente">' + ICON.edit + '</button>' +
        '<button type="button" class="row-del" data-act="delete-client-registry" data-id="' + esc(c.id) + '" title="Remover cliente" aria-label="Remover cliente">' + ICON.trash + '</button>' +
      '</td>' +
    '</tr>';
  }

  function openClientDialog(client) {
    var editing = !!client;
    dialogEl.innerHTML =
      '<dialog>' +
        '<form class="dialog-body" id="client-form" novalidate>' +
          '<h2>' + (editing ? 'Editar cliente' : 'Novo cliente') + '</h2>' +
          '<p class="dialog-sub">O cliente fica no cadastro central e pode ser vinculado às negociações.</p>' +
          '<div class="dialog-fields ncm-fields">' +
            '<label class="span-2">Nome<input name="nome" required autocomplete="off" value="' + esc(client ? client.nome : '') + '"></label>' +
            '<label>Documento<input name="documento" autocomplete="off" placeholder="CNPJ / CPF" value="' + esc(client ? client.documento : '') + '"></label>' +
            '<label>Contato<input name="contato" autocomplete="off" value="' + esc(client ? client.contato : '') + '"></label>' +
            '<label>E-mail<input name="email" type="email" autocomplete="off" value="' + esc(client ? client.email : '') + '"></label>' +
            '<label>Telefone<input name="telefone" autocomplete="off" value="' + esc(client ? client.telefone : '') + '"></label>' +
            '<label class="span-2">Observações<textarea name="observacoes" rows="3">' + esc(client ? client.observacoes : '') + '</textarea></label>' +
          '</div>' +
          '<div class="dialog-actions">' +
            '<button type="button" class="btn-ghost" data-cancel>Cancelar</button>' +
            '<button type="submit" class="btn-primary">' + (editing ? 'Salvar cliente' : 'Criar cliente') + '</button>' +
          '</div>' +
        '</form>' +
      '</dialog>';

    var d = dialogEl.querySelector('dialog');
    var form = d.querySelector('form');
    d.querySelector('[data-cancel]').onclick = function () { d.close(); };
    d.addEventListener('close', function () { dialogEl.innerHTML = ''; });
    form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var f = form.elements;
      var nome = String(f.nome.value || '').trim();
      if (!nome) {
        toast('Informe o nome do cliente.', true);
        return;
      }
      var dup = state.clients.some(function (c) {
        return c.nome.toLowerCase() === nome.toLowerCase() && (!client || c.id !== client.id);
      });
      if (dup) {
        toast('Já existe um cliente com este nome.', true);
        return;
      }
      var btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      btn.textContent = 'Salvando…';
      try {
        await saveClientRecord({
          id: client ? client.id : null,
          nome: nome,
          documento: f.documento.value,
          contato: f.contato.value,
          email: f.email.value,
          telefone: f.telefone.value,
          observacoes: f.observacoes.value
        });
        d.close();
        toast(editing ? 'Cliente atualizado.' : 'Cliente criado.');
        paintClientsTable();
      } catch (e) {
        btn.disabled = false;
        btn.textContent = editing ? 'Salvar cliente' : 'Criar cliente';
        toast('Erro ao salvar cliente: ' + msg(e), true);
      }
    });
    d.showModal();
    var name = d.querySelector('input[name="nome"]');
    if (name) name.focus();
  }

  async function deleteClientFlow(id) {
    var c = state.clients.filter(function (x) { return x.id === id; })[0];
    if (!c) return;
    var ok = await confirmDialog({
      title: 'Remover cliente',
      message: 'Remover o cliente ' + c.nome + '? As negociações já salvas continuam com o nome registrado.',
      okLabel: 'Remover',
      danger: true
    });
    if (!ok) return;
    try {
      await deleteClientRecord(id);
      toast('Cliente removido.');
      paintClientsTable();
    } catch (e) {
      toast('Erro ao remover cliente: ' + msg(e), true);
    }
  }

  /* =====================================================================
     editor
     ===================================================================== */

  function paramField(key, label, unit, value) {
    return '<div class="field">' +
      '<label for="p-' + key + '">' + label + '</label>' +
      '<div class="control">' +
        '<input id="p-' + key + '" type="number" step="any" inputmode="decimal" data-k="' + key + '" value="' + esc(value) + '">' +
        (unit ? '<span class="unit">' + unit + '</span>' : '') +
      '</div>' +
    '</div>';
  }

  function paramsSection(p) {
    return '<section class="card section">' +
      '<div class="section-head">' +
        '<div><h2>Parâmetros</h2><p>Câmbio, carga e comissão da DM Comex. Os tributos vêm do NCM de cada produto.</p></div>' +
      '</div>' +

      '<div class="param-group">' +
        '<h3 class="param-group-title">Câmbio e carga</h3>' +
        '<div class="params-grid params-grid--six">' +
          paramField('cambio', 'Câmbio USD/BRL', '', p.cambio) +
          '<div class="field">' +
            '<label for="p-tipoCont">Tipo de contêiner</label>' +
            '<div class="control"><select id="p-tipoCont" data-container="1">' +
              '<option value="33">20 pés · 33 m³</option>' +
              '<option value="67.7">40 pés · 67,7 m³</option>' +
              '<option value="76">40 pés HC · 76 m³</option>' +
              '<option value="86">45 pés HC · 86 m³</option>' +
              '<option value="custom">Personalizado</option>' +
            '</select></div>' +
          '</div>' +
          '<div class="field" id="field-cont">' +
            '<label for="p-cont">Contêineres</label>' +
            '<div class="control"><input id="p-cont" type="number" min="1" step="1" inputmode="numeric" data-k="cont" value="' + esc(p.cont) + '"></div>' +
            '<p class="field-error" id="cont-error" hidden>Mínimo 1 contêiner.</p>' +
          '</div>' +
          paramField('frete', 'Frete por contêiner', 'US$', p.frete) +
          paramField('cbmCont', 'Cubagem por contêiner', 'm³', p.cbmCont) +
          paramField('seguro', 'Seguro', 'US$', p.seguro) +
        '</div>' +
        '<div class="params-grid params-grid--freight">' +
          '<div class="field">' +
            '<label for="p-freteCompart">Cobrança do frete</label>' +
            '<div class="control"><select id="p-freteCompart" data-k="freteCompart">' +
              '<option value="0"' + (Calc.num(p.freteCompart) !== 1 ? ' selected' : '') + '>Contêiner completo</option>' +
              '<option value="1"' + (Calc.num(p.freteCompart) === 1 ? ' selected' : '') + '>Proporcional à cubagem (compartilhado)</option>' +
            '</select></div>' +
          '</div>' +
        '</div>' +
        '<p class="note"><strong>Frete total</strong> = frete por contêiner × contêineres × câmbio. No modo <strong>proporcional à cubagem</strong>, o frete é cobrado pela ocupação real: frete × (CBM total ÷ cubagem do contêiner), limitado ao número de contêineres informado. <strong>Cubagem de referência:</strong> 20 pés ≈ 33 m³ · 40 pés ≈ 67,7 m³ · 40 pés HC ≈ 76,3 m³ · 45 pés HC ≈ 86 m³. Para carga embalada, o aproveitamento real costuma ficar entre 85% e 90% do volume interno. Para mais de um tipo de contêiner, escolha <strong>Personalizado</strong> e informe a capacidade média (capacidade total ÷ quantidade de contêineres).</p>' +
      '</div>' +

      '<div class="param-group">' +
        '<h3 class="param-group-title">Comissão DM Comex</h3>' +
        '<p class="param-group-sub">Percentual sobre o custo de aquisição, com mínimo em reais.</p>' +
        '<div class="params-grid">' +
          paramField('dmpct', 'Comissão', '%', p.dmpct) +
          paramField('dmmin', 'Mínimo', 'R$', p.dmmin) +
          '<div class="field">' +
            '<label for="p-dm">Incluir no custo</label>' +
            '<div class="control"><select id="p-dm" data-k="dm">' +
              '<option value="1"' + (Calc.num(p.dm) === 1 ? ' selected' : '') + '>Sim, incluir</option>' +
              '<option value="0"' + (Calc.num(p.dm) !== 1 ? ' selected' : '') + '>Não incluir</option>' +
            '</select></div>' +
          '</div>' +
        '</div>' +
        '<p class="note">A comissão é calculada sobre o custo de aquisição sem ela. Quando marcada, entra no total da proposta.</p>' +
      '</div>' +

      '<div class="param-group">' +
        '<h3 class="param-group-title">Repasse ao cliente</h3>' +
        '<p class="param-group-sub">Deixe 0% quando o cliente importa direto no CNPJ dele. Informe a margem quando a DM importa e revende.</p>' +
        '<div class="params-grid">' +
          '<div class="field">' +
            '<label for="p-margem">Margem de repasse</label>' +
            '<div class="control"><input id="p-margem" type="number" min="0" max="99.99" step="any" inputmode="decimal" data-k="margem" value="' + esc(p.margem) + '"><span class="unit">%</span></div>' +
          '</div>' +
        '</div>' +
        '<p class="note">A margem é aplicada sobre o preço de venda: venda = custo ÷ (1 − margem ÷ 100). Com margem 0%, a proposta mostra apenas o custo de aquisição.</p>' +
      '</div>' +

      '<div class="param-group">' +
        '<h3 class="param-group-title">Condições comerciais</h3>' +
        '<p class="param-group-sub">Usadas na proposta comercial (modelo Síntese).</p>' +
        '<div class="params-grid">' +
          paramField('icmsInter', 'ICMS interestadual', '%', p.icmsInter) +
        '</div>' +
        '<p class="note">É o ICMS da venda interestadual, não o ICMS de importação. O ICMS de importação vem do NCM ou do padrão abaixo.</p>' +
      '</div>' +

      '<div class="param-group">' +
        '<h3 class="param-group-title">Tributos padrão</h3>' +
        '<p class="param-group-sub">Usados quando o NCM não define PIS, COFINS ou ICMS. O item pode personalizar.</p>' +
        '<div class="params-grid">' +
          paramField('pis', 'PIS-Importação', '%', p.pis) +
          paramField('cofins', 'COFINS-Importação', '%', p.cofins) +
          paramField('icms', 'ICMS de importação', '%', p.icms) +
        '</div>' +
        '<p class="note">Precedência: item personalizado → NCM → padrão da negociação. O ICMS é calculado por dentro.</p>' +
      '</div>' +
    '</section>';
  }

  function clientSelectHtml(current) {
    var found = false;
    var opts = '<option value="">Selecione um cliente</option>';
    state.clients.forEach(function (c) {
      var sel = c.nome === current;
      if (sel) found = true;
      opts += '<option value="' + esc(c.nome) + '"' + (sel ? ' selected' : '') + '>' + esc(c.nome) + '</option>';
    });
    if (current && !found) {
      opts += '<option value="' + esc(current) + '" selected>' + esc(current) + ' (não cadastrado)</option>';
    }
    return '<select data-meta="cliente" aria-label="Cliente">' + opts + '</select>';
  }

  function itemHasTaxOverride(it) {
    return !!(it.tributos && Object.keys(it.tributos).length);
  }

  function ncmRatePills(it, i, r) {
    var keys = [['ii', 'II'], ['ipi', 'IPI'], ['pis', 'PIS'], ['cofins', 'COFINS'], ['icms', 'ICMS']];
    return keys.map(function (k) {
      var custom = !!(it.tributos && it.tributos[k[0]] != null);
      return '<button type="button" class="tax-pill tax-pill--' + k[0] + (custom ? ' is-custom' : '') + '" data-act="item-tax-panel" data-i="' + i + '" data-tax="' + k[0] + '" title="Ajustar ' + k[1] + '">' +
        '<i></i><span>' + k[1] + '</span><b>' + Calc.dec(r[k[0]], 2) + '%</b></button>';
    }).join('');
  }

  function ncmRatePillsStatic(r) {
    var keys = [['ii', 'II'], ['ipi', 'IPI'], ['pis', 'PIS'], ['cofins', 'COFINS'], ['icms', 'ICMS']];
    return keys.map(function (k) {
      return '<span class="tax-pill tax-pill--' + k[0] + '">' +
        '<i></i><span>' + k[1] + '</span><b>' + Calc.dec(r[k[0]], 2) + '%</b></span>';
    }).join('');
  }

  function ncmPillsHtml(it, i) {
    var selected = it.ncm || '';
    var current = state.ncms.filter(function (n) { return n.codigo === selected; })[0] || null;
    var p = state.neg && state.neg.payload ? state.neg.payload.params : Calc.DEFAULTS;
    var r = Calc.ratesFor(current, p, it);
    var custom = itemHasTaxOverride(it);
    var d = ncmRowDisplay(current);
    var fullTitle = current ? ncmDisplayDescription(current) : 'Sem NCM · padrão da negociação';
    return '<div class="item-ncm-inline item-ncm-inline--pills">' +
      '<div class="ncm-main-line">' +
        '<button type="button" class="ncm-chip' + (selected ? '' : ' is-empty') + '" data-act="pick-item-ncm" data-i="' + i + '" title="' + esc(fullTitle) + '">' +
          esc(selected || 'NCM') +
        '</button>' +
        '<span class="ncm-name"><strong>' + esc(d.title) + '</strong>' +
          (d.desc ? '<small>' + esc(d.desc) + '</small>' : '') +
        '</span>' +
        '<button type="button" class="item-tax-btn' + (custom ? ' is-custom' : '') + '" data-act="item-tax-panel" data-i="' + i + '">' +
          (custom ? 'personalizado' : 'ajustar') +
        '</button>' +
      '</div>' +
      '<div class="ncm-tax-pills">' + ncmRatePills(it, i, r) + '</div>' +
    '</div>';
  }

  function ncmFiscalCardHtml(it, i) {
    var selected = it.ncm || '';
    var current = state.ncms.filter(function (n) { return n.codigo === selected; })[0] || null;
    var p = state.neg && state.neg.payload ? state.neg.payload.params : Calc.DEFAULTS;
    var r = Calc.ratesFor(current, p, it);
    var custom = itemHasTaxOverride(it);
    var d = ncmRowDisplay(current);
    var fullTitle = current ? ncmDisplayDescription(current) : 'Sem NCM · padrão da negociação';
    var segments = [['ii', r.ii], ['ipi', r.ipi], ['pis', r.pis], ['cofins', r.cofins], ['icms', r.icms]].map(function (x) {
      return '<span class="ncm-fiscal-seg seg-' + x[0] + '" style="flex:' + Math.max(x[1], 0.6) + '"></span>';
    }).join('');
    return '<div class="ncm-fiscal-card' + (custom ? ' is-custom' : '') + '">' +
      '<div class="ncm-fiscal-head">' +
        '<button type="button" class="ncm-chip' + (selected ? '' : ' is-empty') + '" data-act="pick-item-ncm" data-i="' + i + '" title="' + esc(fullTitle) + '">' +
          esc(selected || 'NCM') +
        '</button>' +
        '<span class="ncm-fiscal-name" title="' + esc(fullTitle) + '">' +
          '<strong>' + esc(d.title) + '</strong>' +
          (d.desc ? '<small>' + esc(d.desc) + '</small>' : '') +
        '</span>' +
        '<button type="button" class="item-tax-btn' + (custom ? ' is-custom' : '') + '" data-act="item-tax-panel" data-i="' + i + '">' +
          (custom ? 'personalizado' : 'ajustar') +
        '</button>' +
      '</div>' +
      '<div class="ncm-fiscal-bar">' + segments + '</div>' +
      '<div class="ncm-tax-pills">' + ncmRatePills(it, i, r) + '</div>' +
    '</div>';
  }

  function ncmMinimalHtml(it, i) {
    var selected = it.ncm || '';
    var current = state.ncms.filter(function (n) { return n.codigo === selected; })[0] || null;
    var p = state.neg && state.neg.payload ? state.neg.payload.params : Calc.DEFAULTS;
    var r = Calc.ratesFor(current, p, it);
    var rateLine = 'II ' + Calc.dec(r.ii, 2) + '% · IPI ' + Calc.dec(r.ipi, 2) + '% · PIS ' + Calc.dec(r.pis, 2) +
      '% · COFINS ' + Calc.dec(r.cofins, 2) + '% · ICMS ' + Calc.dec(r.icms, 2) + '%';
    if (!current) rateLine = 'Sem NCM · padrão: ' + rateLine;
    var custom = itemHasTaxOverride(it);
    var d = ncmRowDisplay(current);
    var fullTitle = current ? ncmDisplayDescription(current) : 'Sem NCM · padrão da negociação';
    return '<div class="item-ncm-inline">' +
      '<button type="button" class="ncm-cell-trigger' + (selected ? '' : ' is-empty') + '" data-act="pick-item-ncm" data-i="' + i + '" title="' + esc(fullTitle) + '">' +
        esc(selected || 'Selecionar NCM') +
      '</button>' +
      '<span class="ncm-name"><strong>' + esc(d.title) + '</strong>' +
        (d.desc ? '<small>' + esc(d.desc) + '</small>' : '') +
      '</span>' +
      '<span class="item-ncm-rates' + (custom ? ' is-custom' : '') + '">' + esc(rateLine) + '</span>' +
      '<button type="button" class="item-tax-btn' + (custom ? ' is-custom' : '') + '" data-act="item-tax-panel" data-i="' + i + '" title="Personalizar tributos deste item">' +
        (custom ? 'personalizado' : 'personalizar') +
      '</button>' +
    '</div>';
  }

  function ncmSelectHtml(it, i) {
    var style = state.ncmStyle || 'pills';
    if (style === 'card') return ncmFiscalCardHtml(it, i);
    if (style === 'minimal') return ncmMinimalHtml(it, i);
    return ncmPillsHtml(it, i);
  }

  function itemTaxSource(it, ncm, key) {
    if (it.tributos && it.tributos[key] != null) return 'personalizado';
    if (ncm && ncm[key] != null && ncm[key] !== '') return 'ncm';
    return 'param';
  }

  function itemTaxPanel(it, i) {
    var current = state.ncms.filter(function (n) { return n.codigo === it.ncm; })[0] || null;
    var p = state.neg.payload.params;
    var eff = Calc.ratesFor(current, p, it);
    var keys = [['ii', 'II', 35], ['ipi', 'IPI', 100], ['pis', 'PIS', 35], ['cofins', 'COFINS', 35], ['icms', 'ICMS', 100]];
    var total = eff.ii + eff.ipi + eff.pis + eff.cofins + eff.icms;
    var rows = keys.map(function (k) {
      var key = k[0];
      var label = k[1];
      var max = Math.max(k[2], Math.ceil(eff[key]));
      var src = itemTaxSource(it, current, key);
      var srcLabel = src === 'ncm' ? 'NCM' : (src === 'param' ? 'parâmetro' : 'personalizado');
      return '<div class="tax-row tax-row--' + key + '" data-tax-row="' + key + '">' +
        '<span class="tax-row-label"><i></i>' + label + '</span>' +
        '<input type="range" min="0" max="' + max + '" step="0.01" data-tax-i="' + i + '" data-tax-key="' + key + '" value="' + eff[key] + '">' +
        '<input type="number" min="0" step="0.01" data-tax-i="' + i + '" data-tax-key="' + key + '" value="' + eff[key] + '">' +
        '<span class="tax-source' + (src === 'personalizado' ? ' is-custom' : '') + '" data-tax-source="' + key + '">' + srcLabel + '</span>' +
        '<button type="button" class="tax-row-reset" data-act="reset-tax" data-i="' + i + '" data-tax="' + key + '" title="Usar NCM/parâmetro">↺</button>' +
      '</div>';
    }).join('');
    var title = current ? ncmDisplayDescription(current) : 'Sem NCM · padrão da negociação';
    return '<div class="tax-panel" data-tax-panel="' + i + '">' +
      '<div class="tax-panel-head">' +
        '<div><span class="tax-panel-eyebrow">Tributos do item</span>' +
          '<strong>' + (it.cod ? esc(it.cod) + ' · ' : '') + esc(title) + '</strong>' +
          '<small class="tax-panel-load">Carga nominal: ' + Calc.dec(total, 2) + '%</small>' +
        '</div>' +
        '<button type="button" class="btn-ghost btn-sm" data-act="close-tax-panel">Fechar</button>' +
      '</div>' +
      '<div class="tax-panel-rows">' + rows + '</div>' +
      '<div class="tax-panel-actions">' +
        '<button type="button" class="btn-ghost btn-sm" data-act="reset-item-taxes" data-i="' + i + '">Restaurar padrão</button>' +
        '<span class="tax-panel-hint">Arraste ou digite. O que não for personalizado herda do NCM/parâmetro.</span>' +
      '</div>' +
    '</div>';
  }

  function openTaxPanel(i, key) {
    state.taxPanelIndex = i;
    rerenderItems();
    calcAndPaint();
    var panel = appEl.querySelector('[data-tax-panel="' + i + '"]');
    if (panel && key) {
      var input = panel.querySelector('input[type="number"][data-tax-key="' + key + '"]');
      if (input) input.focus();
    }
  }

  function closeTaxPanel() {
    state.taxPanelIndex = null;
    rerenderItems();
    calcAndPaint();
  }

  function resetItemTax(i, key) {
    var item = state.neg && state.neg.payload.itens[i];
    if (!item) return;
    if (item.tributos) {
      delete item.tributos[key];
      if (!Object.keys(item.tributos).length) delete item.tributos;
    }
    rerenderItems();
    calcAndPaint();
    scheduleSave();
  }

  function resetItemTaxes(i) {
    var item = state.neg && state.neg.payload.itens[i];
    if (!item) return;
    delete item.tributos;
    rerenderItems();
    calcAndPaint();
    scheduleSave();
  }

  function itemActions(it, i) {
    var photo = it.imagem
      ? '<img src="' + esc(it.imagem) + '" alt="">'
      : ICON.image;
    return '<button type="button" class="row-del row-photo' + (it.imagem ? ' has-photo' : '') + '" data-act="item-photo" data-i="' + i + '" title="Foto do item" aria-label="Foto do item">' + photo + '</button>' +
      '<button type="button" class="row-del" data-act="del-item" data-i="' + i + '" title="Remover item" aria-label="Remover item">' + ICON.trash + '</button>';
  }

  function itemRow(it, i) {
    return '<tr>' +
      '<td><input class="cell t narrow" data-i="' + i + '" data-f="cod" value="' + esc(it.cod) + '" placeholder="Código"></td>' +
      '<td class="item-desc-cell">' +
        '<input class="cell t" data-i="' + i + '" data-f="nome" value="' + esc(it.nome) + '" placeholder="Descrição do produto">' +
        ncmSelectHtml(it, i) +
      '</td>' +
      '<td><input class="cell" type="number" step="any" min="0" inputmode="decimal" data-i="' + i + '" data-f="qtd" value="' + esc(it.qtd) + '"></td>' +
      '<td><input class="cell" type="number" step="any" min="0" inputmode="decimal" data-i="' + i + '" data-f="fob" value="' + esc(it.fob) + '"></td>' +
      '<td><input class="cell" type="number" step="any" min="0" inputmode="decimal" data-i="' + i + '" data-f="cbm" value="' + esc(it.cbm) + '"></td>' +
      '<td><input class="cell" type="number" step="any" min="0" inputmode="decimal" data-i="' + i + '" data-f="kg" value="' + esc(it.kg) + '"></td>' +
      '<td class="actions-col">' + itemActions(it, i) + '</td>' +
    '</tr>' +
    (state.taxPanelIndex === i ? '<tr class="item-tax-panel-row"><td colspan="7">' + itemTaxPanel(it, i) + '</td></tr>' : '');
  }

  function openItemNcmPicker(index) {
    var item = state.neg && state.neg.payload.itens[index];
    if (!item) return;

    dialogEl.innerHTML =
      '<dialog class="dialog-wide">' +
        '<div class="dialog-body">' +
          '<h2>NCM do item</h2>' +
          '<p class="dialog-sub">Busque por código ou descrição. Clique em um resultado para ver os detalhes e depois em <strong>Aplicar ao item</strong>.</p>' +
          '<div class="ncm-picker-layout">' +
            '<div class="ncm-picker-list">' +
              '<input class="ncm-search item-ncm-search" id="item-ncm-search" type="search" placeholder="Buscar por código ou descrição">' +
              '<div class="ncm-options" id="item-ncm-options"></div>' +
            '</div>' +
            '<aside class="ncm-picker-preview" id="item-ncm-preview"></aside>' +
          '</div>' +
          '<div class="dialog-actions">' +
            '<button type="button" class="btn-ghost" data-cancel>Cancelar</button>' +
          '</div>' +
        '</div>' +
      '</dialog>';

    var d = dialogEl.querySelector('dialog');
    var input = d.querySelector('#item-ncm-search');
    var box = d.querySelector('#item-ncm-options');
    var previewBox = d.querySelector('#item-ncm-preview');
    var seq = 0;
    var lastResults = [];
    var previewCode = item.ncm || '';
    var previewNcm = null;
    var currentNeedle = '';

    function findNcm(code) {
      if (!code) return null;
      return state.ncms.filter(function (n) { return n.codigo === code; })[0] ||
        lastResults.filter(function (n) { return n.codigo === code; })[0] || null;
    }

    function renderPreview() {
      if (!previewCode) {
        previewBox.innerHTML =
          '<div class="ncm-preview-empty"><strong>Sem NCM</strong><p>O item usa o padrão de tributos da negociação.</p></div>' +
          '<div class="ncm-preview-actions"><button type="button" class="btn-primary btn-sm" data-apply-ncm>Usar sem NCM</button></div>';
        return;
      }
      var n = previewNcm || findNcm(previewCode);
      if (!n) {
        previewBox.innerHTML = '<div class="ncm-preview-empty">Carregando NCM…</div>';
        return;
      }
      var parts = ncmRowDisplay(n);
      var rates = Calc.ratesFor(n, state.neg.payload.params, null);
      var match = (n.rank && n.rank < 80) ? ncmMatchSnippet(n, currentNeedle) : '';
      previewBox.innerHTML =
        '<div class="ncm-preview-code">' + esc(n.codigo) + '</div>' +
        '<div class="ncm-preview-title">' + esc(parts.title) + '</div>' +
        (parts.desc ? '<div class="ncm-preview-context">' + esc(parts.desc) + '</div>' : '') +
        (match ? '<div class="ncm-preview-match">Corresponde pelo contexto: ' + esc(match) + '</div>' : '') +
        '<div class="ncm-preview-taxes">' + ncmRatePillsStatic(rates) + '</div>' +
        '<div class="ncm-preview-actions"><button type="button" class="btn-primary btn-sm" data-apply-ncm>Aplicar ao item</button></div>';
    }

    function optionHtml(n, related) {
      var d = ncmRowDisplay(n);
      var match = related ? ncmMatchSnippet(n, currentNeedle) : '';
      return '<button type="button" class="ncm-option' + (n.codigo === previewCode ? ' is-preview' : '') + (related ? ' ncm-option--related' : '') + '" data-code="' + esc(n.codigo) + '">' +
        '<span class="ncm-option-head">' +
          '<span class="ncm-option-code">' + esc(n.codigo) + '</span>' +
          '<span class="ncm-option-title">' + esc(d.title) + '</span>' +
        '</span>' +
        (d.desc ? '<span class="ncm-option-context">' + esc(d.desc) + '</span>' : '') +
        (match ? '<span class="ncm-option-match">contexto: ' + esc(match) + '</span>' : '') +
        '<span class="ncm-option-rates">' + ncmRateChips(n) + '</span>' +
      '</button>';
    }

    function renderList(list, needle) {
      var direct = list.filter(function (n) { return !n.rank || n.rank >= 80; });
      var related = list.filter(function (n) { return n.rank && n.rank < 80; });
      var html = '<button type="button" class="ncm-option ncm-option--none' + (previewCode === '' ? ' is-preview' : '') + '" data-code="">' +
        '<span class="ncm-option-code">Sem NCM</span>' +
        '<span class="ncm-option-desc">Item sem vínculo tributário</span>' +
      '</button>';
      html += direct.map(function (n) { return optionHtml(n, false); }).join('');
      if (related.length) {
        html += '<div class="ncm-group-label">Também correspondem pelo contexto</div>';
        html += related.map(function (n) { return optionHtml(n, true); }).join('');
      }
      if (!list.length) {
        html += '<div class="ncm-empty">' + (needle ? 'Nenhum NCM encontrado.' : 'Digite para buscar no catálogo.') + '</div>';
      }
      box.innerHTML = html;
      renderPreview();
    }

    async function paint(q) {
      var my = ++seq;
      var needle = String(q || '').trim();
      currentNeedle = needle;
      var list;
      if (CLOUD && needle) {
        box.innerHTML = '<div class="ncm-empty">Buscando…</div>';
        try {
          list = await searchNcmsCloud(needle, 30);
        } catch (e) {
          if (my !== seq) return;
          box.innerHTML = '<div class="ncm-empty">Erro ao buscar NCMs: ' + esc(msg(e)) + '</div>';
          return;
        }
        if (my !== seq) return;
      } else {
        var nq = needle.toLowerCase();
        list = state.ncms.filter(function (n) {
          return !nq || n.codigo.toLowerCase().indexOf(nq) >= 0 ||
            (n.descricao || '').toLowerCase().indexOf(nq) >= 0 ||
            (n.descricao_completa || '').toLowerCase().indexOf(nq) >= 0;
        });
      }
      lastResults = list;
      if (previewCode && !findNcm(previewCode)) {
        previewCode = list.length ? list[0].codigo : '';
        previewNcm = findNcm(previewCode);
      }
      renderList(list, needle);
    }

    box.addEventListener('click', function (ev) {
      var opt = ev.target.closest('[data-code]');
      if (!opt) return;
      previewCode = opt.getAttribute('data-code');
      previewNcm = findNcm(previewCode);
      var opts = box.querySelectorAll('.ncm-option');
      for (var i = 0; i < opts.length; i++) {
        opts[i].classList.toggle('is-preview', opts[i].getAttribute('data-code') === previewCode);
      }
      renderPreview();
    });

    d.addEventListener('click', async function (ev) {
      var apply = ev.target.closest('[data-apply-ncm]');
      if (!apply) return;
      if (!previewCode) {
        item.ncm = '';
        toast('NCM removido do item.');
      } else {
        var n = previewNcm || findNcm(previewCode);
        if (!n && CLOUD) {
          try {
            var rows = await getNcmsByCodes([previewCode]);
            n = rows[0];
          } catch (e) {
            toast('Não foi possível carregar o NCM: ' + msg(e), true);
            return;
          }
        }
        if (!n) {
          toast('NCM não encontrado no catálogo.', true);
          return;
        }
        if (!state.ncms.some(function (x) { return x.codigo === n.codigo; })) {
          state.ncms = sortNcms(state.ncms.concat([n]));
        }
        item.ncm = previewCode;
        if (!String(item.nome || '').trim()) item.nome = n.descricao;
        toast('NCM ' + previewCode + ' aplicado ao item.');
      }
      d.close();
      rerenderItems();
      calcAndPaint();
      scheduleSave();
    });

    var timer = null;
    input.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(function () { paint(input.value); }, 250);
    });
    d.querySelector('[data-cancel]').onclick = function () { d.close(); };
    d.addEventListener('close', function () { dialogEl.innerHTML = ''; });
    paint('');
    d.showModal();
    try { input.focus({ preventScroll: true }); } catch (e) { input.focus(); }
  }

  function openItemTaxDialog(index, focusKey) {
    var item = state.neg && state.neg.payload.itens[index];
    if (!item) return;
    var current = state.ncms.filter(function (n) { return n.codigo === item.ncm; })[0] || null;
    var p = state.neg.payload.params;
    var base = Calc.ratesFor(current, p, null);
    var eff = Calc.ratesFor(current, p, item);
    var keys = [
      ['ii', 'II'],
      ['ipi', 'IPI'],
      ['pis', 'PIS'],
      ['cofins', 'COFINS'],
      ['icms', 'ICMS']
    ];
    var ncmInfo = current
      ? 'NCM ' + current.codigo + ' · ' + (ncmRowDisplay(current).desc || ncmRowDisplay(current).title)
      : 'Sem NCM · padrão da negociação';
    var rows = keys.map(function (k) {
      var key = k[0];
      var src = Math.abs(eff[key] - base[key]) > 1e-9 ? 'personalizado' : (current && current[key] != null ? 'NCM' : 'parâmetro');
      return '<div class="tax-modal-row tax-row--' + key + '" data-tax-row="' + key + '">' +
        '<span class="tax-row-label"><i></i>' + k[1] + '</span>' +
        '<label class="tax-input-wrap"><input name="' + key + '" type="number" min="0" step="0.01" inputmode="decimal" value="' + eff[key] + '"><span>%</span></label>' +
        '<span class="tax-source' + (src === 'personalizado' ? ' is-custom' : '') + '" data-tax-source="' + key + '">' + src + '</span>' +
        '<button type="button" class="tax-row-reset" data-reset-tax="' + key + '" title="Usar NCM/parâmetro">↺</button>' +
      '</div>';
    }).join('');
    var total = eff.ii + eff.ipi + eff.pis + eff.cofins + eff.icms;

    dialogEl.innerHTML =
      '<dialog class="dialog-tax">' +
        '<form class="dialog-body" id="item-tax-form" novalidate>' +
          '<div class="tax-modal-head">' +
            '<div>' +
              '<span class="tax-panel-eyebrow">Tributos do item</span>' +
              '<h2>II, IPI, PIS, COFINS e ICMS</h2>' +
              '<p class="dialog-sub">' + esc(ncmInfo) + '</p>' +
            '</div>' +
            '<span class="tax-modal-load" id="tax-modal-load">Carga nominal ' + Calc.dec(total, 2) + '%</span>' +
          '</div>' +
          '<div class="tax-modal-grid">' + rows + '</div>' +
          '<p class="dialog-note">Igual ao padrão, o tributo herda do NCM/parâmetro. Use ↺ para voltar ao padrão.</p>' +
          '<div class="dialog-actions">' +
            '<button type="button" class="btn-ghost" data-reset-all>Restaurar padrão</button>' +
            '<button type="button" class="btn-ghost" data-cancel>Cancelar</button>' +
            '<button type="submit" class="btn-primary">Salvar</button>' +
          '</div>' +
        '</form>' +
      '</dialog>';

    var d = dialogEl.querySelector('dialog');
    var form = d.querySelector('form');
    var load = d.querySelector('#tax-modal-load');

    function sourceFor(key, value) {
      if (Math.abs(value - base[key]) > 1e-9) return 'personalizado';
      return current && current[key] != null ? 'NCM' : 'parâmetro';
    }

    function updateMeta() {
      var totalNow = 0;
      keys.forEach(function (k) {
        var input = form.elements[k[0]];
        var value = Calc.num(input.value);
        totalNow += value;
        var badge = form.querySelector('[data-tax-source="' + k[0] + '"]');
        var src = sourceFor(k[0], value);
        if (badge) {
          badge.textContent = src;
          badge.classList.toggle('is-custom', src === 'personalizado');
        }
      });
      if (load) load.textContent = 'Carga nominal ' + Calc.dec(totalNow, 2) + '%';
    }

    function closeAndPaint() {
      d.close();
      rerenderItems();
      calcAndPaint();
      scheduleSave();
    }

    form.addEventListener('input', updateMeta);
    form.querySelectorAll('[data-reset-tax]').forEach(function (btn) {
      btn.onclick = function () {
        var key = btn.getAttribute('data-reset-tax');
        form.elements[key].value = base[key];
        updateMeta();
      };
    });
    d.querySelector('[data-reset-all]').onclick = function () {
      keys.forEach(function (k) { form.elements[k[0]].value = base[k[0]]; });
      updateMeta();
    };
    d.querySelector('[data-cancel]').onclick = function () { d.close(); };
    d.addEventListener('close', function () { dialogEl.innerHTML = ''; });
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var out = {};
      keys.forEach(function (k) {
        var v = Calc.num(form.elements[k[0]].value);
        if (Math.abs(v - base[k[0]]) > 1e-9) out[k[0]] = v;
      });
      if (Object.keys(out).length) item.tributos = out;
      else delete item.tributos;
      toast(Object.keys(out).length ? 'Tributos personalizados.' : 'Tributos do item voltaram ao padrão.');
      closeAndPaint();
    });
    d.showModal();
    var focusInput = form.elements[focusKey] || form.elements.ii;
    if (focusInput) {
      try { focusInput.focus({ preventScroll: true }); } catch (e) { focusInput.focus(); }
    }
  }

  function openItemPhotoDialog(index) {
    var item = state.neg && state.neg.payload.itens[index];
    if (!item) return;
    var photoData = item.imagem || '';

    dialogEl.innerHTML =
      '<dialog class="dialog-wide">' +
        '<div class="dialog-body">' +
          '<h2>Foto do item</h2>' +
          '<p class="dialog-sub">A foto aparece na proposta e nos modelos de impressão.</p>' +
          '<div class="product-photo-row">' +
            '<div class="product-photo-preview" id="item-photo-preview"></div>' +
            '<div class="product-photo-copy">' +
              '<strong>Foto do produto</strong>' +
              '<p>JPG ou PNG. A imagem é redimensionada para até 900 px.</p>' +
              '<div class="product-photo-actions">' +
                '<label class="btn-ghost btn-sm photo-upload">' + ICON.upload + ' Escolher foto' +
                  '<input type="file" id="item-photo-input" accept="image/*" hidden>' +
                '</label>' +
                '<button type="button" class="link-btn" id="item-photo-remove">Remover foto</button>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="dialog-actions">' +
            '<button type="button" class="btn-ghost" data-cancel>Cancelar</button>' +
            '<button type="button" class="btn-primary" data-save-photo>Salvar foto</button>' +
          '</div>' +
        '</div>' +
      '</dialog>';

    var d = dialogEl.querySelector('dialog');
    var preview = d.querySelector('#item-photo-preview');
    var input = d.querySelector('#item-photo-input');
    var remove = d.querySelector('#item-photo-remove');

    function paint() {
      if (photoData) {
        preview.innerHTML = '<img src="' + esc(photoData) + '" alt="Foto do item">';
        remove.disabled = false;
      } else {
        preview.innerHTML = '<span>Sem foto</span>';
        remove.disabled = true;
      }
    }

    input.addEventListener('change', function () {
      var file = input.files && input.files[0];
      if (!file) return;
      imageToDataUrl(file, 900).then(function (data) {
        photoData = data;
        input.value = '';
        paint();
      }).catch(function (e) {
        input.value = '';
        toast(e.message, true);
      });
    });
    remove.addEventListener('click', function () {
      photoData = '';
      input.value = '';
      paint();
    });
    d.querySelector('[data-cancel]').onclick = function () { d.close(); };
    d.querySelector('[data-save-photo]').onclick = function () {
      item.imagem = photoData;
      d.close();
      rerenderItems();
      calcAndPaint();
      scheduleSave();
      toast('Foto do item atualizada.');
    };
    d.addEventListener('close', function () { dialogEl.innerHTML = ''; });
    paint();
    d.showModal();
  }

  function entryCodeInput(it, i) {
    return '<input class="cell t narrow" data-i="' + i + '" data-f="cod" value="' + esc(it.cod) + '" placeholder="Código">';
  }

  function entryNameInput(it, i) {
    return '<input class="cell t" data-i="' + i + '" data-f="nome" value="' + esc(it.nome) + '" placeholder="Descrição do produto">';
  }

  function entryField(label, control) {
    return '<label class="entry-field"><span>' + label + '</span>' + control + '</label>';
  }

  function itemNumericFields(it, i) {
    return entryField('Qtd', '<input class="cell" type="number" step="any" min="0" inputmode="decimal" data-i="' + i + '" data-f="qtd" value="' + esc(it.qtd) + '">') +
      entryField('FOB unit. (US$)', '<input class="cell" type="number" step="any" min="0" inputmode="decimal" data-i="' + i + '" data-f="fob" value="' + esc(it.fob) + '">') +
      entryField('CBM unit.', '<input class="cell" type="number" step="any" min="0" inputmode="decimal" data-i="' + i + '" data-f="cbm" value="' + esc(it.cbm) + '">') +
      entryField('Peso unit. (kg)', '<input class="cell" type="number" step="any" min="0" inputmode="decimal" data-i="' + i + '" data-f="kg" value="' + esc(it.kg) + '">');
  }

  function itemRowTwoLines(it, i) {
    return '<tr class="item-entry-main">' +
      '<td>' + entryCodeInput(it, i) + '</td>' +
      '<td class="item-desc-cell">' + entryNameInput(it, i) + ncmSelectHtml(it, i) + '</td>' +
      '<td class="actions-col">' + itemActions(it, i) + '</td>' +
    '</tr>' +
    '<tr class="item-entry-fields"><td colspan="3"><div class="item-entry-grid">' + itemNumericFields(it, i) + '</div></td></tr>' +
    (state.taxPanelIndex === i ? '<tr class="item-tax-panel-row"><td colspan="3">' + itemTaxPanel(it, i) + '</td></tr>' : '');
  }

  function itemDeleteAction(it, i) {
    return '<button type="button" class="row-del" data-act="del-item" data-i="' + i + '" title="Remover item" aria-label="Remover item">' + ICON.trash + '</button>';
  }

  function ncmCardLine(it, i) {
    var selected = it.ncm || '';
    var current = state.ncms.filter(function (n) { return n.codigo === selected; })[0] || null;
    var d = ncmRowDisplay(current);
    var fullTitle = current ? ncmDisplayDescription(current) : 'Sem NCM · padrão da negociação';
    return '<div class="ncm-card-line">' +
      '<button type="button" class="ncm-chip' + (selected ? '' : ' is-empty') + '" data-act="pick-item-ncm" data-i="' + i + '" title="' + esc(fullTitle) + '">' +
        esc(selected || 'NCM') +
      '</button>' +
      '<span class="ncm-name"><strong>' + esc(d.title) + '</strong>' +
        (d.desc ? '<small>' + esc(d.desc) + '</small>' : '') +
      '</span>' +
    '</div>';
  }

  function taxSummaryCard(it, i, r) {
    var custom = itemHasTaxOverride(it);
    var items = [['ii', 'II', r.ii], ['ipi', 'IPI', r.ipi], ['pis', 'PIS', r.pis], ['cofins', 'COFINS', r.cofins], ['icms', 'ICMS', r.icms]].map(function (x) {
      return '<span class="tax-sum tax-sum--' + x[0] + '"><i></i>' + x[1] + ' <b>' + Calc.dec(x[2], 2) + '%</b></span>';
    }).join('');
    return '<button type="button" class="item-tax-summary' + (custom ? ' is-custom' : '') + '" data-act="item-tax-panel" data-i="' + i + '" title="Ajustar tributos deste item">' +
      items + '<span class="tax-sum-action">' + (custom ? 'personalizado' : 'ajustar') + '</span>' +
    '</button>';
  }

  function itemCardEntry(it, i) {
    var selected = it.ncm || '';
    var current = state.ncms.filter(function (n) { return n.codigo === selected; })[0] || null;
    var p = state.neg && state.neg.payload ? state.neg.payload.params : Calc.DEFAULTS;
    var r = Calc.ratesFor(current, p, it);
    var d = ncmRowDisplay(current);
    var fullTitle = current ? ncmDisplayDescription(current) : 'Sem NCM · padrão da negociação';
    return '<article class="item-entry-card item-entry-card--fiscal">' +
      '<div class="item-photo-col">' +
        '<button type="button" class="item-photo-thumb' + (it.imagem ? ' has-photo' : '') + '" data-act="item-photo" data-i="' + i + '" title="Foto do item" aria-label="Foto do item">' +
          (it.imagem ? '<img src="' + esc(it.imagem) + '" alt="">' : '<span class="item-photo-empty">' + ICON.image + '</span>') +
        '</button>' +
      '</div>' +
      '<div class="item-fiscal-main">' +
        '<div class="item-entry-card-top">' +
          '<div class="item-code">' + entryCodeInput(it, i) + '</div>' +
          '<div class="item-name">' + entryNameInput(it, i) + '</div>' +
          '<div class="item-actions">' + itemDeleteAction(it, i) + '</div>' +
        '</div>' +
        '<div class="item-fiscal-fields">' + itemNumericFields(it, i) + '</div>' +
      '</div>' +
      '<aside class="item-fiscal-col">' +
        '<button type="button" class="ncm-select-input' + (selected ? '' : ' is-empty') + '" data-act="pick-item-ncm" data-i="' + i + '" title="' + esc(fullTitle) + '">' +
          '<span class="ncm-select-icon">' + ICON.search + '</span>' +
          '<span class="ncm-select-text">' +
            '<strong>' + esc(selected || 'Selecionar NCM') + '</strong>' +
            '<small>' + esc(selected ? (d.desc || d.title) : 'Buscar por código ou descrição') + '</small>' +
          '</span>' +
          '<span class="ncm-select-chevron">' + ICON.chevron + '</span>' +
        '</button>' +
        taxSummaryCard(it, i, r) +
      '</aside>' +
      (state.taxPanelIndex === i ? itemTaxPanel(it, i) : '') +
    '</article>';
  }

  function itemColumnsEntry(it, i) {
    return '<article class="item-entry-card item-entry-card--cols">' +
      '<div class="item-entry-col-main">' +
        '<div class="item-entry-card-top">' +
          '<div class="item-code">' + entryCodeInput(it, i) + '</div>' +
          '<div class="item-name">' + entryNameInput(it, i) + '</div>' +
        '</div>' +
        ncmSelectHtml(it, i) +
      '</div>' +
      '<div class="item-entry-card-grid item-entry-card-grid--cols">' + itemNumericFields(it, i) + '</div>' +
      '<div class="item-actions">' + itemActions(it, i) + '</div>' +
      (state.taxPanelIndex === i ? itemTaxPanel(it, i) : '') +
    '</article>';
  }

  function itemsEntryTotalBar() {
    return '<div class="items-total-bar">' +
      '<span>Quantidade <b id="items-total-qty">—</b></span>' +
      '<span>FOB total <b id="items-total-fob">—</b></span>' +
      '<span>CBM total <b id="items-total-cbm">—</b></span>' +
    '</div>';
  }

  function itemsSingleLineMarkup(n) {
    var body = n.payload.itens.length
      ? n.payload.itens.map(itemRow).join('')
      : '<tr><td colspan="7"><div class="items-empty">Nenhum item ainda. Use “Adicionar item”.</div></td></tr>';
    return '<div class="table-wrap"><table class="min-items">' +
      '<thead><tr><th>Código</th><th>Descrição</th><th>Qtd</th><th>FOB unit. (US$)</th><th>CBM unit.</th><th>Peso bruto unit. (kg)</th><th></th></tr></thead>' +
      '<tbody id="tbody-items">' + body + '</tbody>' +
      '<tfoot><tr class="items-total">' +
        '<td></td>' +
        '<td>Total <span class="items-total-inline">· FOB <b id="items-total-fob">—</b> · CBM <b id="items-total-cbm">—</b></span></td>' +
        '<td id="items-total-qty">—</td>' +
        '<td></td>' +
        '<td></td>' +
        '<td></td>' +
        '<td></td>' +
      '</tr></tfoot>' +
    '</table></div>' +
    '<p class="scroll-hint">Deslize a tabela para ver todas as colunas.</p>';
  }

  function itemsTwoLinesMarkup(n) {
    var body = n.payload.itens.length
      ? n.payload.itens.map(itemRowTwoLines).join('')
      : '<tr><td colspan="3"><div class="items-empty">Nenhum item ainda. Use “Adicionar item”.</div></td></tr>';
    return '<div class="table-wrap"><table class="min-items min-items--entry">' +
      '<thead><tr><th>Código</th><th>Descrição</th><th></th></tr></thead>' +
      '<tbody id="tbody-items">' + body + '</tbody>' +
      '<tfoot><tr class="items-total">' +
        '<td></td>' +
        '<td>Total <span class="items-total-inline">· Qtd <b id="items-total-qty">—</b> · FOB <b id="items-total-fob">—</b> · CBM <b id="items-total-cbm">—</b></span></td>' +
        '<td></td>' +
      '</tr></tfoot>' +
    '</table></div>';
  }

  function itemsCardsMarkup(n) {
    var body = n.payload.itens.length
      ? n.payload.itens.map(itemCardEntry).join('')
      : '<div class="items-empty">Nenhum item ainda. Use “Adicionar item”.</div>';
    return '<div class="items-entry-cards">' + body + itemsEntryTotalBar() + '</div>';
  }

  function itemsColumnsMarkup(n) {
    var body = n.payload.itens.length
      ? n.payload.itens.map(itemColumnsEntry).join('')
      : '<div class="items-empty">Nenhum item ainda. Use “Adicionar item”.</div>';
    return '<div class="items-entry-cards">' + body + itemsEntryTotalBar() + '</div>';
  }

  function entryLayoutButton(id, label) {
    return '<button type="button" data-item-entry-layout="' + id + '" class="' + (state.itemEntryLayout === id ? 'is-active' : '') + '">' + label + '</button>';
  }

  function ncmStyleButton(id, label) {
    return '<button type="button" data-ncm-style="' + id + '" class="' + (state.ncmStyle === id ? 'is-active' : '') + '">' + label + '</button>';
  }

  function setNcmStyle(style) {
    if (state.ncmStyle === style) return;
    state.ncmStyle = style;
    rerenderItems();
    calcAndPaint();
    var buttons = document.querySelectorAll('[data-ncm-style]');
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].classList.toggle('is-active', buttons[i].getAttribute('data-ncm-style') === style);
    }
  }

  function setItemEntryLayout(layout) {
    if (state.itemEntryLayout === layout) return;
    state.itemEntryLayout = layout;
    var view = byId('items-view');
    if (view && state.neg) view.innerHTML = itemsTableMarkup(state.neg);
    var buttons = document.querySelectorAll('[data-item-entry-layout]');
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].classList.toggle('is-active', buttons[i].getAttribute('data-item-entry-layout') === layout);
    }
    calcAndPaint();
  }

  function itemsTableMarkup(n) {
    return itemsCardsMarkup(n);
  }

  function productKpisMarkup() {
    return '<div class="prod-kpis">' +
      '<div class="prod-kpi"><p>Produtos</p><strong id="pk-itens">—</strong><small id="pk-itens-hint">linhas na proforma</small></div>' +
      '<div class="prod-kpi"><p>Unidades</p><strong id="pk-qtd">—</strong><small>soma das quantidades</small></div>' +
      '<div class="prod-kpi"><p>FOB total</p><strong id="pk-fob">—</strong><small id="pk-fob-brl">—</small></div>' +
      '<div class="prod-kpi"><p>CBM total</p><strong id="pk-cbm">—</strong><small id="pk-cbm-hint">—</small></div>' +
      '<div class="prod-kpi"><p>Peso bruto</p><strong id="pk-peso">—</strong><small id="pk-peso-hint">—</small></div>' +
      '<div class="prod-kpi" id="pk-ncm-card"><p>Sem NCM</p><strong id="pk-sem-ncm">—</strong><small id="pk-sem-ncm-hint">—</small></div>' +
      '<div class="prod-kpi"><p>FOB médio / item</p><strong id="pk-medio">—</strong><small>por linha da proforma</small></div>' +
      '<div class="prod-kpi"><p>Tributos</p><strong id="pk-tributos">—</strong><small>II, IPI, PIS, COFINS, ICMS</small></div>' +
    '</div>';
  }

  function itemsSection(n) {
    var missing = n.payload.itens.filter(function (it) { return !it.ncm; }).length;
    var warning = '';
    if (missing) {
      warning = '<p class="note note-warn">' + missing + (missing === 1 ? ' produto está' : ' produtos estão') +
        ' sem NCM e usa' + (missing === 1 ? '' : 'm') + ' o padrão de tributos da negociação. Selecione um NCM na tabela.</p>';
    }

    return '<section class="card section">' +
      '<div class="section-head">' +
        '<div>' +
          '<div class="section-title-row"><h2>Produtos da proforma</h2><span class="count-badge" id="items-count">' + n.payload.itens.length + '</span></div>' +
          '<p>O NCM define II e IPI. PIS, COFINS e ICMS vêm do padrão da negociação ou da personalização do item.</p>' +
        '</div>' +
      '</div>' +
      warning +
      productKpisMarkup() +
      '<div class="items-toolbar">' +
        '<button type="button" class="btn-ghost btn-sm" data-act="add-item">' + ICON.plus + ' Adicionar item</button>' +
      '</div>' +
      '<div id="items-view">' + itemsTableMarkup(n) + '</div>' +
      '<div class="volume-panel" id="volume-panel">' +
        '<div class="volume-top">' +
          '<div>' +
            '<p class="volume-label">Cubagem total da carga</p>' +
            '<p class="volume-value"><strong id="volume-total">—</strong><span id="volume-capacity"></span></p>' +
          '</div>' +
          '<span class="volume-badge" id="volume-badge">—</span>' +
        '</div>' +
        '<div class="volume-track"><span id="volume-fill"></span></div>' +
        '<p class="volume-note" id="volume-note"></p>' +
      '</div>' +
      '<p class="note">FOB em dólar por unidade. <strong>FOB total</strong> = quantidade × FOB unitário. CBM e peso bruto também são por unidade - o cálculo multiplica pela quantidade e rateia as despesas. <strong>O NCM define II e IPI</strong>; PIS, COFINS e ICMS seguem o padrão da negociação ou a personalização do item. Clique no NCM para buscar por código ou descrição. A foto do item é usada na proposta comercial (Síntese).</p>' +
    '</section>';
  }

  function expenseRow(e, i) {
    var fixed = e.kind === 'frete' || e.kind === 'siscomex';

    if (e.kind === 'frete') {
      return '<tr>' +
        '<td><input class="cell t" data-e="' + i + '" data-f="nome" value="' + esc(e.nome) + '" placeholder="Despesa"></td>' +
        '<td class="muted" title="Valor por contêiner definido nos parâmetros">—</td>' +
        '<td class="muted">USD</td>' +
        '<td class="num" data-et="' + i + '">—</td>' +
        '<td><select class="cell sel" data-e="' + i + '" data-f="crit" aria-label="Rateio">' +
          ['FOB', 'CBM', 'PESO', 'QTD'].map(function (k) {
            return '<option value="' + k + '"' + (e.crit === k ? ' selected' : '') + '>' + k + '</option>';
          }).join('') +
        '</select></td>' +
        '<td class="actions-col"><span class="row-lock" title="Linha fixa do cálculo">' + ICON.lock + '</span></td>' +
      '</tr>';
    }

    return '<tr>' +
      '<td><input class="cell t" data-e="' + i + '" data-f="nome" value="' + esc(e.nome) + '" placeholder="Despesa"></td>' +
      '<td><input class="cell" type="number" step="any" inputmode="decimal" data-e="' + i + '" data-f="v" value="' + esc(e.v) + '"></td>' +
      '<td><select class="cell sel" data-e="' + i + '" data-f="cur" aria-label="Moeda">' +
        '<option value="BRL"' + (e.cur !== 'USD' ? ' selected' : '') + '>BRL</option>' +
        '<option value="USD"' + (e.cur === 'USD' ? ' selected' : '') + '>USD</option>' +
      '</select></td>' +
      '<td class="num" data-et="' + i + '">—</td>' +
      '<td><select class="cell sel" data-e="' + i + '" data-f="crit" aria-label="Rateio">' +
        ['FOB', 'CBM', 'PESO', 'QTD'].map(function (k) {
          return '<option value="' + k + '"' + (e.crit === k ? ' selected' : '') + '>' + k + '</option>';
        }).join('') +
      '</select></td>' +
      '<td class="actions-col">' + (fixed
        ? '<span class="row-lock" title="Linha fixa do cálculo">' + ICON.lock + '</span>'
        : '<button type="button" class="row-del" data-act="del-exp" data-i="' + i + '" title="Remover despesa" aria-label="Remover despesa">' + ICON.trash + '</button>') +
      '</td>' +
    '</tr>';
  }

  function expensesSection(n) {
    return '<section class="card section">' +
      '<div class="section-head">' +
        '<div><h2>Despesas de nacionalização</h2><p>O frete vem dos parâmetros de carga; as demais despesas são editáveis.</p></div>' +
        '<div class="section-actions"><button type="button" class="btn-ghost btn-sm" data-act="add-exp">' + ICON.plus + ' Adicionar despesa</button></div>' +
      '</div>' +
      '<div class="exp-toolbar no-print">' +
        '<div class="exp-toolbar-group">' +
          '<span class="exp-toolbar-label">Rateio de todas as despesas</span>' +
          '<select id="bulk-crit" aria-label="Rateio para todas as despesas">' +
            '<option value="">Escolha o rateio</option>' +
            '<option value="FOB">FOB (valor)</option>' +
            '<option value="CBM">CBM (cubagem)</option>' +
            '<option value="PESO">Peso</option>' +
            '<option value="QTD">Quantidade</option>' +
          '</select>' +
          '<button type="button" class="btn-ghost btn-sm" data-act="apply-crit-all">Aplicar a todas</button>' +
        '</div>' +
        '<button type="button" class="btn-ghost btn-sm" data-act="reset-crits">Restaurar rateios padrão</button>' +
      '</div>' +
      '<div class="table-wrap"><table class="min-exp">' +
        '<thead><tr><th>Despesa</th><th>Valor</th><th>Moeda</th><th>Total (R$)</th><th>Rateio por</th><th></th></tr></thead>' +
        '<tbody id="tbody-exps">' + n.payload.despesas.map(expenseRow).join('') + '</tbody>' +
      '</table></div>' +
      '<p class="scroll-hint">Deslize a tabela para ver todas as colunas.</p>' +
      '<p class="note"><strong>Frete internacional</strong> = frete por contêiner (parâmetro em Câmbio e carga) × contêineres × câmbio. No modo <strong>compartilhado</strong>, o frete é proporcional à cubagem ocupada. Rateio: <strong>FOB</strong> = valor da mercadoria · <strong>CBM</strong> = volume · <strong>PESO</strong> = peso bruto · <strong>QTD</strong> = quantidade. <strong>Frete</strong> e <strong>Taxa Siscomex</strong> são linhas fixas do modelo; o Siscomex é editável aqui, o frete vem dos parâmetros.</p>' +
    '</section>';
  }

  function kpisMarkup() {
    return '<div class="kpis">' +
      '<div class="kpi"><p>Total da proforma</p><strong id="kpi-fob">—</strong><span class="kpi-fx" id="kpi-fob-brl">—</span><span id="kpi-fob-hint">FOB em US$</span></div>' +
      '<div class="kpi"><p>Tributos de importação</p><strong id="kpi-tributos">—</strong><span>II, IPI, PIS, COFINS e ICMS</span></div>' +
      '<div class="kpi"><p>Mercadoria e despesas</p><strong id="kpi-mercadoria">—</strong><span>FOB + frete + seguro + despesas</span></div>' +
      '<div class="kpi"><p>Comissão DM Comex</p><strong id="kpi-comissao">—</strong><span id="kpi-comissao-hint">—</span></div>' +
      '<div class="kpi kpi--dark"><p id="kpi-custo-label">Custo total de aquisição</p><strong id="kpi-custo">—</strong><span id="kpi-custo-hint">—</span></div>' +
    '</div>';
  }

  function resultsSection() {
    return '<section class="card section">' +
      '<div class="section-head">' +
        '<div><h2>Custo de aquisição por produto</h2><p>Custo total em reais e em dólar, linha por linha (R$ em cima, US$ embaixo), com tributos de importação e comissão.</p></div>' +
      '</div>' +
      '<div class="table-wrap table-wrap--sticky"><table class="min-res" id="tres"></table></div>' +
      '<p class="note" id="dm-note"></p>' +
      '<div class="credit-scenario" id="credit-scenario" hidden>' +
        '<div class="credit-scenario-head">' +
          '<div class="credit-scenario-copy">' +
            '<h3>Créditos tributários potenciais <span>informativo</span></h3>' +
            '<p class="credit-scenario-breakdown" id="credit-breakdown"></p>' +
            '<p>Não abatidos do custo de aquisição. O aproveitamento depende do regime e da apuração do importador. A tabela abaixo mostra como ficaria o custo de cada produto se os créditos fossem usados.</p>' +
          '</div>' +
          '<div class="credit-scenario-figures">' +
            '<div class="credit-figure"><span>Custo total</span><strong id="credit-total-custo">—</strong><em>hoje, sem créditos</em></div>' +
            '<div class="credit-figure credit-figure--credit"><span>Total de créditos</span><strong id="credit-scenario-total">—</strong><em>potencial</em></div>' +
            '<div class="credit-figure credit-figure--net"><span>Total geral</span><strong id="credit-total-geral">—</strong><em>após créditos</em></div>' +
          '</div>' +
        '</div>' +
        '<div class="table-wrap table-wrap--sticky"><table class="min-credit" id="tcredit"></table></div>' +
      '</div>' +
    '</section>';
  }

  function proposalSection() {
    return '<section class="card section">' +
      '<div class="section-head">' +
        '<div><h2>Proposta de custo de aquisição</h2><p>Custo de aquisição item a item e, quando houver margem de repasse, o valor de venda ao cliente.</p></div>' +
        '<div class="section-actions">' + printPicker() + '<button type="button" class="btn-ghost btn-sm" data-act="print">' + ICON.print + ' Imprimir / PDF</button></div>' +
      '</div>' +
      '<div class="table-wrap"><table class="min-prop" id="tprop"></table></div>' +
      '<div class="proposal-breakdown">' +
        '<div class="proposal-line"><span>Mercadoria e despesas</span><strong id="prop-mercadoria">—</strong></div>' +
        '<div class="proposal-line"><span>Tributos de importação</span><strong id="prop-tributos">—</strong></div>' +
        '<div class="proposal-line"><span>Comissão DM Comex</span><strong id="prop-comissao">—</strong></div>' +
        '<div class="proposal-line" id="prop-margem-line" hidden><span id="prop-margem-label">Margem de repasse</span><strong id="prop-margem">—</strong></div>' +
        '<div class="proposal-line proposal-line--total"><span id="prop-total-label">Total da proposta</span><strong id="prop-total">—</strong></div>' +
      '</div>' +
      '<p class="credit-note credit-note--compact" id="prop-credits" hidden></p>' +
    '</section>';
  }

  function editorTabs() {
    return '<div class="editor-tabs no-print" role="tablist" aria-label="Seções da proposta">' +
      EDITOR_TABS.map(function (t) {
        return '<button type="button" role="tab" data-editor-tab="' + t.id + '" class="' + (state.editorTab === t.id ? 'is-active' : '') + '">' + t.label + '</button>';
      }).join('') +
    '</div>';
  }

  function editorTabContent(n) {
    var tab = state.editorTab || 'overview';
    if (tab === 'params') return paramsSection(n.payload.params);
    if (tab === 'items') return itemsSection(n);
    if (tab === 'expenses') return expensesSection(n);
    if (tab === 'detail') return resultsSection();
    return kpisMarkup() + proposalSection();
  }

  function setEditorTab(tab) {
    if (!state.neg) return;
    state.editorTab = tab;
    var content = byId('editor-tab-content');
    if (content) content.innerHTML = editorTabContent(state.neg);
    var buttons = document.querySelectorAll('[data-editor-tab]');
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].classList.toggle('is-active', buttons[i].getAttribute('data-editor-tab') === tab);
    }
    calcAndPaint();
  }

  function renderEditor() {
    token++;
    var n = state.neg;
    state.editorTab = 'overview';
    document.title = n.titulo + ' · DM Comex';
    paintHeaderUser();
    paintShell('neg', n.titulo || 'Negociação', { editor: true });

    appEl.innerHTML =
      '<div class="wrap">' +
        '<div class="editor-top no-print">' +
          '<div class="editor-left">' +
            '<a class="back-link" href="#/">' + ICON.back + ' Negociações</a>' +
            '<span class="save-state" id="save-state">Salvo</span>' +
          '</div>' +
          '<div class="editor-actions">' +
            '<button type="button" class="btn-ghost btn-sm" data-act="export-one">' + ICON.download + ' Exportar</button>' +
            printPicker() +
            '<button type="button" class="btn-ghost btn-sm" data-act="print">' + ICON.print + ' Imprimir</button>' +
            '<button type="button" class="btn-ghost btn-sm btn-danger" data-act="delete" data-id="' + esc(n.id) + '">' + ICON.trash + ' Excluir</button>' +
          '</div>' +
        '</div>' +

        '<section class="card neg-head">' +
          '<input class="title-input" data-meta="titulo" value="' + esc(n.titulo) + '" aria-label="Título da negociação" placeholder="Nome da negociação">' +
          '<input class="title-sub-input" data-payload="subtitulo" value="' + esc(n.payload && n.payload.subtitulo) + '" aria-label="Subtítulo da proposta" placeholder="Subtítulo da proposta (ex.: Vasos sifonados e cubas de apoio)">' +
          '<div class="meta-grid">' +
            '<label>Cliente' + clientSelectHtml(n.cliente) + '<a class="meta-link" href="#/clientes">Gerenciar clientes</a></label>' +
            '<label>Referência / PI<input data-meta="referencia" value="' + esc(n.referencia) + '" placeholder="Ex.: MT-A261116"></label>' +
            '<label>Data<input type="date" data-meta="data" value="' + esc(n.data) + '"></label>' +
            '<label>Status<select data-meta="status">' +
              Object.keys(STATUS).map(function (k) {
                return '<option value="' + k + '"' + (n.status === k ? ' selected' : '') + '>' + STATUS[k] + '</option>';
              }).join('') +
            '</select></label>' +
          '</div>' +
        '</section>' +

        editorTabs() +
        '<div id="editor-tab-content">' + editorTabContent(n) + '</div>' +
      '</div>';

    calcAndPaint();
    setSaveState('saved');
  }

  async function openNeg(id) {
    var tk = ++token;
    appEl.innerHTML = '<main class="wrap" style="padding-top:28px"><div class="card loading-card">Abrindo negociação…</div></main>';
    try {
      var loads = await Promise.allSettled([ensureClients(true)]);
      if (tk !== token) return;
      var failed = loads.filter(function (x) { return x.status === 'rejected'; });
      if (failed.length) toast('Alguns cadastros não carregaram: ' + msg(failed[0].reason), true);
      var neg = await getNeg(id);
      if (tk !== token) return;
      if (!neg) {
        renderNotFound();
        return;
      }
      state.ncms = [];
      state.taxPanelIndex = null;
      try {
        await ensureNcmsForItems(neg.payload.itens);
      } catch (e) {
        toast('Os NCMs usados não carregaram: ' + msg(e), true);
      }
      if (tk !== token) return;
      state.neg = neg;
      state.dirty = false;
      state.rev = 0;
      renderEditor();
    } catch (e) {
      if (tk !== token) return;
      renderListError(e);
    }
  }

  function renderNotFound() {
    token++;
    paintShell('neg', 'Negociação');
    appEl.innerHTML =
      '<main class="wrap" style="padding-top:28px">' +
        '<div class="card error-card">' +
          '<h3>Negociação não encontrada</h3>' +
          '<p>Ela pode ter sido excluída por outra pessoa. Volte para a lista.</p>' +
          '<div class="empty-actions" style="justify-content:flex-start">' +
            '<a class="btn-primary" href="#/">Voltar para negociações</a>' +
          '</div>' +
        '</div>' +
      '</main>';
  }

  /* =====================================================================
     cálculo → tela
     ===================================================================== */

  function resultsTable(r) {
    if (!r.items.length) {
      return '<thead><tr><th>Linha</th><th>Total</th></tr></thead>' +
        '<tbody><tr class="res-empty"><td colspan="2">Adicione itens para ver o custo.</td></tr></tbody>';
    }

    var c = r.c > 0 ? r.c : 0;
    var toUsd = function (brl) { return c ? brl / c : 0; };
    var nameMax = r.items.length === 1 ? 360 : (r.items.length === 2 ? 220 : 160);

    var itemHeads = r.items.map(function (it, i) {
      return '<th class="res-item-head">' +
        '<span class="res-item-code">' + esc(it.cod || 'Item ' + (i + 1)) + '</span>' +
        '<span class="res-item-name" style="max-width:' + nameMax + 'px">' + esc(it.nome || 'Sem descrição') + '</span>' +
        '<span class="res-item-ncm">NCM ' + esc(it.ncm || '—') + '</span>' +
      '</th>';
    }).join('');
    var head = '<thead><tr>' +
      '<th class="res-line-head">Linha</th>' + itemHeads +
      '<th class="res-total-head">Total</th>' +
    '</tr></thead>';

    var money = function (brl, usd, rate) {
      return '<td class="num">' +
        '<span class="res-money">' +
          '<span class="res-brl">' + Calc.brl(brl) + '</span>' +
          '<span class="res-usd">' + Calc.usd(usd) + '</span>' +
        '</span>' +
        (rate != null ? '<span class="res-rate">' + Calc.dec(rate, 2) + '%</span>' : '') +
      '</td>';
    };

    var sum = function (arr) { return arr.reduce(function (a, b) { return a + b; }, 0); };

    var renderRow = function (label, values, total, kind, rates, note) {
      var cls = 'res-row' + (kind ? ' ' + kind : '');
      return '<tr class="' + cls + '">' +
        '<td class="res-label">' + esc(label) +
          (note ? '<span class="res-crit" title="' + esc(note.title) + '">' + esc(note.text) + '</span>' : '') +
        '</td>' +
        values.map(function (v, i) { return money(v, toUsd(v), rates ? rates[i] : null); }).join('') +
        money(total, toUsd(total)) + '</tr>';
    };

    var critInfo = function (crit) {
      var c = String(crit || '').toUpperCase();
      var text = c === 'PESO' ? 'Peso' : (c === 'QTD' ? 'Qtd.' : c);
      var title = c === 'FOB' ? 'Rateado proporcionalmente ao valor FOB de cada item'
        : c === 'CBM' ? 'Rateado proporcionalmente à cubagem (CBM) de cada item'
        : c === 'PESO' ? 'Rateado proporcionalmente ao peso bruto de cada item'
        : c === 'QTD' ? 'Rateado proporcionalmente à quantidade de cada item'
        : 'Rateio do valor total entre os itens';
      return { text: 'Rateio ' + text, title: title };
    };

    var sectionHead = function (num, title) {
      return '<tr class="res-section"><td colspan="' + (r.items.length + 2) + '">' +
        '<span class="res-section-num">' + num + '</span>' +
        '<span class="res-section-title">' + esc(title) + '</span>' +
      '</td></tr>';
    };

    var body = '';

    /* 1. Valor aduaneiro */
    body += sectionHead(1, 'Valor aduaneiro');
    body += renderRow('Valor FOB', r.fob, sum(r.fob));
    var freightExp = r.exps.filter(function (e) { return e.kind === 'frete'; })[0];
    body += renderRow('(+) Frete internacional', r.freight, sum(r.freight), null, null,
      critInfo(freightExp ? freightExp.crit : 'CBM'));
    body += renderRow('(+) Seguro', r.insurance, sum(r.insurance), null, null, critInfo('FOB'));
    body += renderRow('(=) Subtotal do valor aduaneiro', r.va, sum(r.va), 'res-row--sub');

    /* 2. Demais despesas de nacionalização */
    body += sectionHead(2, 'Demais despesas de nacionalização');
    r.exps.forEach(function (e, j) {
      if (e.kind === 'frete') return;
      body += renderRow(e.nome, r.expenseAlloc[j], r.expenseTotals[j], 'res-row--expense', null, critInfo(e.crit));
    });
    body += renderRow('(=) Subtotal das demais despesas', r.otherExpenses, sum(r.otherExpenses), 'res-row--sub');

    /* 3. Impostos de importação */
    var taxTotals = r.items.map(function (_, i) {
      return r.ii[i] + r.ipi[i] + r.pis[i] + r.cof[i] + r.icms[i];
    });
    body += sectionHead(3, 'Impostos de importação');
    var ratesOf = function (key) {
      return r.itemRates.map(function (x) { return x[key]; });
    };
    body += renderRow('(+) Imposto de importação (II)', r.ii, sum(r.ii), null, ratesOf('ii'));
    body += renderRow('(+) IPI', r.ipi, sum(r.ipi), null, ratesOf('ipi'));
    body += renderRow('(+) PIS', r.pis, sum(r.pis), null, ratesOf('pis'));
    body += renderRow('(+) COFINS', r.cof, sum(r.cof), null, ratesOf('cofins'));
    body += renderRow('(+) ICMS', r.icms, sum(r.icms), null, ratesOf('icms'));
    body += renderRow('(=) Subtotal dos impostos', taxTotals, sum(taxTotals), 'res-row--sub');

    /* Custo antes da comissão */
    body += renderRow('(=) Custo de aquisição (sem comissão)', r.costBase, sum(r.costBase), 'res-row--strong');

    /* 4. Comissão DM Comex */
    if (r.summary.includesDM) {
      var fobShare = r.items.map(function (_, i) {
        return r.summary.fobBrl ? r.fob[i] / r.summary.fobBrl : 0;
      });
      var pctAlloc = fobShare.map(function (s) { return s * r.summary.dmPercentual; });
      var compTotal = Math.max(r.summary.comissao - r.summary.dmPercentual, 0);
      var compAlloc = fobShare.map(function (s) { return s * compTotal; });
      var pctLabel = Calc.dec(Calc.num(r.p.dmpct), 2);

      body += sectionHead(4, 'Comissão DM Comex');
      body += renderRow('(+) Comissão percentual (' + pctLabel + '%)', pctAlloc, r.summary.dmPercentual);
      if (compTotal > 0.005) {
        body += renderRow('(+) Complemento até o mínimo', compAlloc, compTotal);
      }
      body += renderRow('(=) Comissão DM Comex', r.dm, r.summary.comissao, 'res-row--sub');
    }
    body += renderRow('(=) CUSTO TOTAL DE AQUISIÇÃO', r.cost, sum(r.cost), 'res-row--total');

    /* 5. Repasse ao cliente (só quando há margem) */
    if (r.summary.hasMargin) {
      var pctRepasse = Calc.dec(Calc.num(r.p.margem), 2);
      body += sectionHead(5, 'Repasse ao cliente');
      body += renderRow('(+) Margem de repasse (' + pctRepasse + '%)', r.profit, r.profitTotal, 'res-row--expense');
      body += renderRow('(=) VALOR DE VENDA', r.sale, r.saleTotal, 'res-row--total');
    }

    /* Quantidade e custo unitário */
    body += '<tr class="res-row res-row--qty"><td class="res-label">Quantidade</td>' +
      r.q.map(function (v) { return '<td class="num qty">' + Calc.int(v) + '</td>'; }).join('') +
      '<td class="num qty">' + Calc.int(r.totalQty) + '</td></tr>';

    var unitTotal = r.totalQty ? sum(r.cost) / r.totalQty : 0;
    body += renderRow('Custo unitário de aquisição', r.unit.cost, unitTotal, 'res-row--key');
    if (r.summary.hasMargin) {
      var unitSaleTotal = r.totalQty ? r.summary.vendaTotal / r.totalQty : 0;
      body += renderRow('Preço de venda unitário', r.saleUnit, unitSaleTotal, 'res-row--key');
    }

    return head + '<tbody>' + body + '</tbody>';
  }

  /* Cenário informativo: custo/preço unitário se os créditos fossem usados. */
  function creditTable(r) {
    var hasMargin = r.summary.hasMargin;
    var c = r.c > 0 ? r.c : 0;
    var toUsd = function (brl) { return c ? brl / c : 0; };
    var money = function (brl) {
      return '<td class="num"><span class="res-money">' +
        '<span class="res-brl">' + Calc.brl(brl) + '</span>' +
        '<span class="res-usd">' + Calc.usd(toUsd(brl)) + '</span>' +
      '</span></td>';
    };

    var head = '<thead><tr>' +
      '<th class="credit-prod-head">Produto</th>' +
      '<th>Custo unit.</th>' +
      '<th>Crédito unit.</th>' +
      '<th>Custo unit. após créditos</th>' +
      (hasMargin ? '<th>Venda unit. potencial</th>' : '') +
    '</tr></thead>';

    var rows = r.items.map(function (it, i) {
      var qty = r.q[i];
      var credUnit = qty ? r.cred[i] / qty : 0;
      var reducao = r.unit.cost[i] > 0 ? (credUnit / r.unit.cost[i]) * 100 : 0;
      var tip = 'IPI ' + Calc.brl(r.creditDetail.ipi[i] / (qty || 1)) +
        ' · PIS ' + Calc.brl(r.creditDetail.pis[i] / (qty || 1)) +
        ' · COFINS ' + Calc.brl(r.creditDetail.cofins[i] / (qty || 1)) +
        ' · ICMS ' + Calc.brl(r.creditDetail.icms[i] / (qty || 1));
      return '<tr>' +
        '<td class="credit-prod-cell"><div class="credit-prod">' +
          '<strong>' + esc(it.cod || 'Item ' + (i + 1)) + '</strong> ' +
          '<span>' + esc(it.nome || 'Sem descrição') + '</span>' +
          '<em>NCM ' + esc(it.ncm || '—') + ' · ' + Calc.int(qty) + ' un</em>' +
        '</div></td>' +
        money(r.unit.cost[i]) +
        '<td class="num" title="' + esc(tip) + '"><span class="res-money">' +
          '<span class="res-brl credit-brl">−' + Calc.brl(credUnit) + '</span>' +
          '<span class="res-usd">−' + Calc.dec(reducao, 1) + '% do custo</span>' +
        '</span></td>' +
        money(r.unitCostNet[i]) +
        (hasMargin ? money(r.unitSaleNet[i]) : '') +
      '</tr>';
    }).join('');

    if (!r.items.length) {
      return head + '<tbody><tr class="res-empty"><td colspan="' + (hasMargin ? 5 : 4) + '">Adicione itens para simular os créditos.</td></tr></tbody>';
    }

    return head + '<tbody>' + rows + '</tbody>';
  }

  function proposalTable(r) {
    var hasMargin = r.summary.hasMargin;
    var head = '<thead><tr><th>Código</th><th>Descrição</th><th>Qtd</th><th>Custo unit.</th><th>Custo total</th>' +
      (hasMargin ? '<th>Venda unit.</th><th>Venda total</th>' : '') + '</tr></thead>';
    var rows = r.items.map(function (it, i) {
      return '<tr>' +
        '<td>' + esc(it.cod || '—') + '</td>' +
        '<td><div class="prop-prod-cell">' + (productImageFor(it) ? '<img class="prop-thumb" src="' + esc(productImageFor(it)) + '" alt="">' : '') + '<div>' +
          esc(it.nome || '') + '<span class="prop-ncm">NCM ' + esc(it.ncm || '—') + '</span>' +
        '</div></div></td>' +
        '<td>' + Calc.int(r.q[i]) + '</td>' +
        '<td>' + Calc.brl(r.unit.cost[i]) + '</td>' +
        '<td>' + Calc.brl(r.cost[i]) + '</td>' +
        (hasMargin ? '<td>' + Calc.brl(r.saleUnit[i]) + '</td><td>' + Calc.brl(r.sale[i]) + '</td>' : '') +
      '</tr>';
    }).join('');

    if (!r.items.length) rows = '<tr class="res-empty"><td colspan="' + (hasMargin ? 7 : 5) + '">Adicione itens para montar a proposta.</td></tr>';

    rows += '<tr class="res-row--strong"><td></td><td>Total</td><td>' + Calc.int(r.totalQty) + '</td><td></td>' +
      '<td>' + Calc.brl(r.summary.custoTotal) + '</td>' +
      (hasMargin ? '<td></td><td>' + Calc.brl(r.summary.vendaTotal) + '</td>' : '') + '</tr>';

    return head + '<tbody>' + rows + '</tbody>';
  }

  function printPicker() {
    return '<label class="print-picker"><span>Impressão</span>' +
      '<select data-print-model aria-label="Modelo de impressão">' +
        PRINT_MODELS.map(function (m) {
          return '<option value="' + m.id + '"' + (state.printModel === m.id ? ' selected' : '') + '>' + m.label + '</option>';
        }).join('') +
      '</select></label>';
  }

  function printHeader(n, subtitle) {
    return '<div class="print-brandbar">' +
      '<div class="print-brand">' +
        '<span class="dots"><i class="d1"></i><i class="d2"></i><i class="d3"></i></span>' +
        '<div><strong>DM COMEX</strong><small>Comércio exterior e importação</small></div>' +
      '</div>' +
      '<div class="print-doc">' +
        '<strong>' + esc(subtitle) + '</strong>' +
        '<span>' + fmtDate(n.data) + '</span>' +
      '</div>' +
    '</div>';
  }

  function printKpis(r) {
    var s = r.summary;
    var darkLabel = s.hasMargin ? 'Valor de venda' : 'Custo total de aquisição';
    var darkValue = s.hasMargin ? s.vendaTotal : s.custoTotal;
    var darkHint = s.hasMargin
      ? 'Custo ' + Calc.brl(s.custoTotal) + ' + margem ' + Calc.dec(s.margem, 2) + '%'
      : (s.includesDM ? 'Valor já inclui os honorários DM Comex' : 'Valor sem os honorários DM Comex');
    return '<div class="print-kpigrid">' +
      '<div class="print-kpi">' +
        '<span>Total da proforma</span>' +
        '<strong>' + Calc.usd(s.fobTotal) + '</strong>' +
        '<em>≈ ' + Calc.brl(s.fobBrl) + '</em>' +
        '<small>' + Calc.int(s.itens) + (s.itens === 1 ? ' item' : ' itens') + ' · ' + Calc.int(r.totalQty) + ' un</small>' +
      '</div>' +
      '<div class="print-kpi">' +
        '<span>Tributos de importação</span>' +
        '<strong>' + Calc.brl(s.tributos) + '</strong>' +
        '<small>II, IPI, PIS, COFINS e ICMS</small>' +
      '</div>' +
      '<div class="print-kpi">' +
        '<span>Mercadoria e despesas</span>' +
        '<strong>' + Calc.brl(s.mercadoria) + '</strong>' +
        '<small>FOB + frete + seguro + despesas</small>' +
      '</div>' +
      '<div class="print-kpi print-kpi--dark">' +
        '<span>' + darkLabel + '</span>' +
        '<strong>' + Calc.brl(darkValue) + '</strong>' +
        '<small>' + darkHint + '</small>' +
      '</div>' +
    '</div>';
  }

  function printFooter(n) {
    return '<div class="print-footer">' +
      '<span>DM Comex · Comércio exterior e importação</span>' +
      '<span>' + esc(n.referencia || n.titulo) + ' · ' + fmtDate(n.data) + '</span>' +
    '</div>';
  }

  function printTitle(n) {
    return '<h1>' + esc(n.titulo) + '</h1>' +
      '<p class="print-sub">' + esc(n.cliente || '') + (n.referencia ? ' · ' + esc(n.referencia) : '') + '</p>';
  }

  function printCargo(s) {
    if (!(s.volume > 0)) return '';
    return '<p class="print-sub">Cubagem total: ' + Calc.dec(s.volume, 1) + ' m³' +
      (s.capacidade > 0
        ? ' · ' + Calc.int(s.containers) + (s.containers === 1 ? ' contêiner' : ' contêineres') + ' de ' + Calc.dec(s.cbmPorContainer, 1) + ' m³'
        : '') +
      '</p>';
  }

  /* Bloco de créditos: totais uma vez, quebra por tributo e aviso. */
  function printCreditSummary(r) {
    var s = r.summary;
    if (!(s.creditos > 0)) return '';
    return '<h2>Créditos tributários potenciais (informativo)</h2>' +
      '<div class="print-breakdown print-credit-kpis">' +
        '<div><span>Custo total</span><strong>' + Calc.brl(s.custoTotal) + '</strong></div>' +
        '<div><span>Total de créditos</span><strong class="print-credit-val">' + Calc.brl(s.creditos) + '</strong></div>' +
        '<div><span>Total geral após créditos</span><strong>' + Calc.brl(s.custoComCreditos) + '</strong></div>' +
      '</div>' +
      '<p class="print-credit-taxes">' +
        '<span><b>IPI</b> ' + Calc.brl(s.creditosDetalhe.ipi) + '</span>' +
        '<span><b>PIS</b> ' + Calc.brl(s.creditosDetalhe.pis) + '</span>' +
        '<span><b>COFINS</b> ' + Calc.brl(s.creditosDetalhe.cofins) + '</span>' +
        '<span><b>ICMS</b> ' + Calc.brl(s.creditosDetalhe.icms) + '</span>' +
      '</p>';
  }

  function printCreditNote() {
    return '<p class="print-fine">Não abatidos do custo de aquisição. O aproveitamento depende do regime e da apuração do importador.</p>';
  }

  /* Versão impressa do cenário de créditos: resumo + tabela por produto. */
  function printCreditTable(r) {
    if (!(r.summary.creditos > 0)) return '';
    var hasMargin = r.summary.hasMargin;
    var head = '<thead><tr><th>Produto</th><th>Custo unit.</th><th>Crédito unit.</th><th>Custo unit. após créditos</th>' +
      (hasMargin ? '<th>Venda unit. potencial</th>' : '') + '</tr></thead>';
    var rows = r.items.map(function (it, i) {
      var qty = r.q[i];
      var credUnit = qty ? r.cred[i] / qty : 0;
      return '<tr>' +
        '<td class="print-credit-prod"><strong>' + esc(it.cod || '—') + '</strong> ' + esc(it.nome || 'Sem descrição') +
          '<span class="print-ncm">NCM ' + esc(it.ncm || '—') + ' · ' + Calc.int(qty) + ' un</span></td>' +
        '<td>' + Calc.brl(r.unit.cost[i]) + '</td>' +
        '<td class="print-credit-val">−' + Calc.brl(credUnit) + '</td>' +
        '<td>' + Calc.brl(r.unitCostNet[i]) + '</td>' +
        (hasMargin ? '<td>' + Calc.brl(r.unitSaleNet[i]) + '</td>' : '') +
      '</tr>';
    }).join('');

    return printCreditSummary(r) +
      '<table class="print-prod print-credit">' + head + '<tbody>' + rows + '</tbody></table>' +
      printCreditNote();
  }

  function printFine() {
    return '<p class="print-fine">Custo estimado, sujeito às condições comerciais e tributárias vigentes na data de emissão.</p>';
  }

  function printParams(r) {
    var p = r.p;
    var s = r.summary;
    return '<div class="print-meta">' +
      '<span><strong>Câmbio</strong> ' + Calc.dec(p.cambio, 2) + '</span>' +
      '<span><strong>Contêineres</strong> ' + Calc.int(s.containers) + ' × ' + Calc.dec(s.cbmPorContainer, 1) + ' m³</span>' +
      '<span><strong>Tributos</strong> II/IPI por NCM; PIS/COFINS/ICMS por parâmetro/item</span>' +
      '<span><strong>Comissão</strong> ' + Calc.dec(p.dmpct, 2) + '% (mín. ' + Calc.brl(p.dmmin) + ')</span>' +
      (Calc.num(p.margem) > 0 ? '<span><strong>Margem de repasse</strong> ' + Calc.dec(p.margem, 2) + '%</span>' : '') +
      (Calc.num(p.freteCompart) === 1 ? '<span><strong>Frete</strong> proporcional à cubagem</span>' : '') +
    '</div>';
  }

  function productImageFor(it) {
    return it.imagem || '';
  }

  function printProductCell(it) {
    return '<div class="print-prod-cell"><div>' +
      esc(it.nome || '') +
      '<span class="print-ncm">NCM ' + esc(it.ncm || '—') + '</span>' +
    '</div></div>';
  }

  function printAnalitico(n, r) {
    var s = r.summary;
    var c = r.c > 0 ? r.c : 0;
    var toUsd = function (v) { return c ? v / c : 0; };
    var sum = function (arr) { return arr.reduce(function (a, b) { return a + b; }, 0); };
    var moneyRow = function (label, brl, usd, cls) {
      return '<tr' + (cls ? ' class="' + cls + '"' : '') + '>' +
        '<td>' + esc(label) + '</td>' +
        '<td>' + Calc.brl(brl) + '</td>' +
        '<td>' + Calc.usd(usd) + '</td></tr>';
    };
    var sec = function (label) {
      return '<tr class="print-sec"><td colspan="3">' + esc(label) + '</td></tr>';
    };

    var prodRows = r.items.map(function (it, i) {
      return '<tr>' +
        '<td>' + esc(it.cod || '—') + '</td>' +
        '<td>' + printProductCell(it) + '</td>' +
        '<td>' + Calc.int(r.q[i]) + '</td>' +
        '<td>' + Calc.usd(it.fob) + '</td>' +
        '<td>' + Calc.usd(Calc.num(it.qtd) * Calc.num(it.fob)) + '</td>' +
        '<td>' + Calc.dec(r.cbmTotal[i], 3) + '</td>' +
        '<td>' + Calc.brl(s.hasMargin ? r.saleUnit[i] : r.unit.cost[i]) + '</td>' +
        '<td>' + Calc.brl(s.hasMargin ? r.sale[i] : r.cost[i]) + '</td>' +
      '</tr>';
    }).join('');
    var totalValue = s.hasMargin ? s.vendaTotal : s.custoTotal;
    var unitValue = r.totalQty ? totalValue / r.totalQty : 0;
    var prodTotal = '<tr class="total"><td></td><td>Total</td><td>' + Calc.int(r.totalQty) + '</td>' +
      '<td></td><td>' + Calc.usd(s.fobTotal) + '</td><td>' + Calc.dec(s.volume, 3) + '</td>' +
      '<td>' + Calc.brl(unitValue) + '</td>' +
      '<td>' + Calc.brl(totalValue) + '</td></tr>';

    var taxes = r.items.map(function (_, i) { return r.ii[i] + r.ipi[i] + r.pis[i] + r.cof[i] + r.icms[i]; });
    var mem = '';
    mem += sec('1. Valor aduaneiro');
    mem += moneyRow('Valor FOB', s.fobBrl, s.fobTotal);
    mem += moneyRow('(+) Frete internacional', sum(r.freight), toUsd(sum(r.freight)));
    mem += moneyRow('(+) Seguro', sum(r.insurance), toUsd(sum(r.insurance)));
    mem += moneyRow('(=) Subtotal do valor aduaneiro', sum(r.va), toUsd(sum(r.va)), 'print-subtotal');

    mem += sec('2. Demais despesas de nacionalização');
    r.exps.forEach(function (e, j) {
      if (e.kind === 'frete') return;
      mem += moneyRow(e.nome, r.expenseTotals[j], toUsd(r.expenseTotals[j]));
    });
    mem += moneyRow('(=) Subtotal das demais despesas', sum(r.otherExpenses), toUsd(sum(r.otherExpenses)), 'print-subtotal');

    mem += sec('3. Impostos de importação');
    mem += moneyRow('(+) Imposto de importação (II)', sum(r.ii), toUsd(sum(r.ii)));
    mem += moneyRow('(+) IPI', sum(r.ipi), toUsd(sum(r.ipi)));
    mem += moneyRow('(+) PIS', sum(r.pis), toUsd(sum(r.pis)));
    mem += moneyRow('(+) COFINS', sum(r.cof), toUsd(sum(r.cof)));
    mem += moneyRow('(+) ICMS', sum(r.icms), toUsd(sum(r.icms)));
    mem += moneyRow('(=) Subtotal dos impostos', sum(taxes), toUsd(sum(taxes)), 'print-subtotal');

    mem += moneyRow('(=) Custo de aquisição (sem comissão)', s.custoBase, toUsd(s.custoBase), 'print-subtotal');

    if (s.includesDM) {
      var comp = Math.max(s.comissao - s.dmPercentual, 0);
      mem += sec('4. Comissão DM Comex');
      mem += moneyRow('(+) Comissão percentual (' + Calc.dec(Calc.num(r.p.dmpct), 2) + '%)', s.dmPercentual, toUsd(s.dmPercentual));
      if (comp > 0.005) mem += moneyRow('(+) Complemento até o mínimo', comp, toUsd(comp));
      mem += moneyRow('(=) Comissão DM Comex', s.comissao, toUsd(s.comissao), 'print-subtotal');
    }

    var unitBrl = r.totalQty ? s.custoTotal / r.totalQty : 0;
    mem += moneyRow('(=) CUSTO TOTAL DE AQUISIÇÃO', s.custoTotal, toUsd(s.custoTotal), s.hasMargin ? 'print-subtotal' : 'print-grand');
    if (s.hasMargin) {
      mem += sec('5. Repasse ao cliente');
      mem += moneyRow('(+) Margem de repasse (' + Calc.dec(s.margem, 2) + '%)', s.lucroTotal, toUsd(s.lucroTotal));
      mem += moneyRow('(=) VALOR DE VENDA', s.vendaTotal, toUsd(s.vendaTotal), 'print-grand');
    }
    mem += '<tr><td>Quantidade</td><td>' + Calc.int(r.totalQty) + '</td><td></td></tr>';
    mem += moneyRow('Custo unitário de aquisição', unitBrl, c ? unitBrl / c : 0);
    if (s.hasMargin) {
      var saleUnitBrl = r.totalQty ? s.vendaTotal / r.totalQty : 0;
      mem += moneyRow('Preço de venda unitário', saleUnitBrl, c ? saleUnitBrl / c : 0);
    }

    return printHeader(n, 'Demonstrativo analítico de custo') +
      printTitle(n) + printCargo(s) + printKpis(r) + printParams(r) +
      '<h2>Produtos</h2>' +
      '<table class="print-prod print-prod--full"><thead><tr><th>Código</th><th>Descrição</th><th>Qtd</th><th>FOB un. US$</th><th>FOB total US$</th><th>CBM total</th><th>' +
      (s.hasMargin ? 'Venda un. R$' : 'Custo un. R$') + '</th><th>' +
      (s.hasMargin ? 'Venda total R$' : 'Custo total R$') + '</th></tr></thead>' +
      '<tbody>' + prodRows + prodTotal + '</tbody></table>' +
      '<h2>Memória de cálculo</h2>' +
      '<table class="print-mem"><thead><tr><th>Descrição</th><th>R$</th><th>US$</th></tr></thead><tbody>' + mem + '</tbody></table>' +
      printCreditTable(r) + printFine() + printFooter(n);
  }

  function printResumido(n, r) {
    var s = r.summary;
    var c = r.c > 0 ? r.c : 0;
    var toUsd = function (v) { return c ? v / c : 0; };
    var sum = function (arr) { return arr.reduce(function (a, b) { return a + b; }, 0); };
    var moneyRow = function (label, brl, cls) {
      return '<tr' + (cls ? ' class="' + cls + '"' : '') + '>' +
        '<td>' + esc(label) + '</td>' +
        '<td>' + Calc.brl(brl) + '</td>' +
        '<td>' + Calc.usd(toUsd(brl)) + '</td></tr>';
    };
    var taxes = r.items.map(function (_, i) { return r.ii[i] + r.ipi[i] + r.pis[i] + r.cof[i] + r.icms[i]; });

    var rows = r.items.map(function (it, i) {
      return '<tr><td>' + esc(it.cod || '—') + '</td><td>' + printProductCell(it) + '</td>' +
        '<td>' + Calc.int(r.q[i]) + '</td>' +
        '<td>' + Calc.brl(s.hasMargin ? r.saleUnit[i] : r.unit.cost[i]) + '</td>' +
        '<td>' + Calc.brl(s.hasMargin ? r.sale[i] : r.cost[i]) + '</td></tr>';
    }).join('');
    if (!r.items.length) rows = '<tr><td colspan="5">Sem itens.</td></tr>';
    var totalValue = s.hasMargin ? s.vendaTotal : s.custoTotal;
    var unitBrl = r.totalQty ? totalValue / r.totalQty : 0;
    var totalRow = '<tr class="total"><td></td><td>Total</td><td>' + Calc.int(r.totalQty) + '</td>' +
      '<td>' + Calc.brl(unitBrl) + '</td>' +
      '<td>' + Calc.brl(totalValue) + '</td></tr>';

    var mem = '';
    mem += moneyRow('(=) Valor aduaneiro', sum(r.va), 'print-subtotal');
    mem += moneyRow('(=) Demais despesas de nacionalização', sum(r.otherExpenses), 'print-subtotal');
    mem += moneyRow('(=) Impostos de importação', sum(taxes), 'print-subtotal');
    mem += moneyRow('(=) Custo de aquisição (sem comissão)', s.custoBase, 'print-subtotal');
    if (s.includesDM) mem += moneyRow('(=) Comissão DM Comex', s.comissao, 'print-subtotal');
    mem += moneyRow('(=) CUSTO TOTAL DE AQUISIÇÃO', s.custoTotal, s.hasMargin ? 'print-subtotal' : 'print-grand');
    if (s.hasMargin) {
      mem += moneyRow('(+) Margem de repasse (' + Calc.dec(s.margem, 2) + '%)', s.lucroTotal);
      mem += moneyRow('(=) VALOR DE VENDA', s.vendaTotal, 'print-grand');
    }
    mem += '<tr><td>Quantidade</td><td>' + Calc.int(r.totalQty) + '</td><td></td></tr>';
    mem += moneyRow('Custo unitário de aquisição', r.totalQty ? s.custoTotal / r.totalQty : 0);
    if (s.hasMargin) mem += moneyRow('Preço de venda unitário', r.totalQty ? s.vendaTotal / r.totalQty : 0);

    return printHeader(n, 'Resumo de custo de aquisição') +
      printTitle(n) + printCargo(s) + printKpis(r) +
      '<h2>Produtos</h2>' +
      '<table class="print-prod print-prod--summary"><thead><tr><th>Código</th><th>Descrição</th><th>Qtd</th><th>' +
      (s.hasMargin ? 'Venda un.' : 'Custo unit.') + '</th><th>' +
      (s.hasMargin ? 'Venda total' : 'Custo total') + '</th></tr></thead>' +
      '<tbody>' + rows + totalRow + '</tbody></table>' +
      '<h2>Resumo por seções</h2>' +
      '<table class="print-mem"><thead><tr><th>Descrição</th><th>R$</th><th>US$</th></tr></thead><tbody>' + mem + '</tbody></table>' +
      printCreditTable(r) + printFine() + printFooter(n);
  }

  function splitItemName(name) {
    var s = String(name || '').trim();
    var m = s.match(/^(.*?)\s*((?:\d+(?:[.,]\d+)?\s*[xX×]\s*){1,2}\d+(?:[.,]\d+)?\s*(?:mm|cm|m)?)$/);
    if (!m) return { title: s, detail: '' };
    var detail = m[2].replace(/\s*[xX×]\s*/g, 'x').trim();
    if (!/(?:^|\s)(?:mm|cm|m)$/i.test(detail)) detail += ' mm';
    return { title: m[1].trim(), detail: detail };
  }

  function containerTypeLabel(cbm) {
    var v = Calc.num(cbm);
    if (Math.abs(v - 33) < 0.8) return '20 pés';
    if (Math.abs(v - 67.7) < 0.8) return '40 pés';
    if (Math.abs(v - 76) < 0.8) return '40 pés (40\'HQ)';
    if (Math.abs(v - 86) < 0.8) return '45 pés HC';
    return 'capacidade personalizada';
  }

  function clientForNeg(n) {
    if (!n) return null;
    var list = state.clients || [];
    var i;
    if (n.cliente_id) {
      for (i = 0; i < list.length; i++) if (list[i].id === n.cliente_id) return list[i];
    }
    if (n.cliente) {
      for (i = 0; i < list.length; i++) if (list[i].nome === n.cliente) return list[i];
    }
    return null;
  }

  function printSinteseCredits(r) {
    var s = r.summary;
    if (!(s.creditos > 0)) return '';
    return '<div class="pc-credits">' +
      '<div class="pc-credits-top">' +
        '<div class="pc-credits-title"><strong>Créditos tributários potenciais</strong><span>informativo</span></div>' +
        '<div class="pc-credits-values">' +
          '<div><span>Custo total</span><strong>' + Calc.brl(s.custoTotal) + '</strong></div>' +
          '<div><span>Créditos</span><strong class="pc-credits-green">' + Calc.brl(s.creditos) + '</strong></div>' +
          '<div><span>Total após créditos</span><strong>' + Calc.brl(s.custoComCreditos) + '</strong></div>' +
        '</div>' +
      '</div>' +
      '<p class="pc-credits-line">' +
        '<b>IPI</b> ' + Calc.brl(s.creditosDetalhe.ipi) + ' · ' +
        '<b>PIS</b> ' + Calc.brl(s.creditosDetalhe.pis) + ' · ' +
        '<b>COFINS</b> ' + Calc.brl(s.creditosDetalhe.cofins) + ' · ' +
        '<b>ICMS</b> ' + Calc.brl(s.creditosDetalhe.icms) +
        ' — não abatidos do custo de aquisição; sujeitos ao regime e à apuração do importador.' +
      '</p>' +
    '</div>';
  }

  function printSintese(n, r) {
    var s = r.summary;
    var client = clientForNeg(n);
    var destinatario = client && client.contato ? client.contato : (n.cliente || '—');
    var subtitulo = (n.payload && n.payload.subtitulo) ? n.payload.subtitulo : (n.titulo || 'Proposta comercial');
    var hasMargin = s.hasMargin;
    var totalValue = hasMargin ? s.vendaTotal : s.custoTotal;

    var rows = r.items.map(function (it, i) {
      var d = splitItemName(it.nome);
      var photo = it.imagem
        ? '<img src="' + esc(it.imagem) + '" alt="">'
        : '<span class="pc-photo-empty"></span>';
      var unit = hasMargin ? r.saleUnit[i] : r.unit.cost[i];
      var total = hasMargin ? r.sale[i] : r.cost[i];
      return '<tr' + (i % 2 === 1 ? ' class="pc-row-alt"' : '') + '>' +
        '<td class="pc-photo">' + photo + '</td>' +
        '<td class="pc-code">' + esc(it.cod || '—') + '</td>' +
        '<td class="pc-desc"><strong>' + esc(d.title || 'Sem descrição') + '</strong>' +
          (d.detail ? '<span>' + esc(d.detail) + '</span>' : '') + '</td>' +
        '<td class="pc-qty">' + Calc.int(r.q[i]) + '</td>' +
        '<td class="pc-money">' + Calc.brl(unit) + '</td>' +
        '<td class="pc-money pc-line-total">' + Calc.brl(total) + '</td>' +
      '</tr>';
    }).join('');

    if (!r.items.length) rows = '<tr><td colspan="6" class="pc-empty">Nenhum item na proposta.</td></tr>';

    var nCont = s.containers || 1;
    var contLabel = containerTypeLabel(s.cbmPorContainer);
    var containerPhrase = 'Preços e quantidades referentes a ' + Calc.int(nCont) +
      (nCont === 1 ? ' contêiner completo' : ' contêineres completos') + ' de ' + contLabel;

    var notes = '<div class="pc-notes">' +
      '<p>Torneiras exibidas nas fotos das cubas são ilustrativas e não estão inclusas. Valores em reais (R$).</p>' +
      '<p><strong>Observação:</strong> a partir de 1 contêiner de 40 pés, é possível aplicar a logo da marca própria nos produtos.</p>' +
      '<p><strong>Observação:</strong> as quantidades dos produtos podem ser alteradas e reconfiguradas a pedido do cliente, e os preços serão recalculados em função da quantidade por produto e da cubagem utilizada no contêiner.</p>' +
    '</div>';

    return '<div class="pc">' +
      '<div class="pc-top">' +
        '<div class="pc-brand"><span class="pc-dots"><i></i><i></i><i></i></span><strong>D M C O M E X</strong></div>' +
        '<span class="pc-doc">Proposta comercial</span>' +
      '</div>' +
      '<h1 class="pc-title">Proposta comercial</h1>' +      '<p class="pc-subtitle">' + esc(subtitulo) + '</p>' +
      '<div class="pc-info">' +
        '<div><span>Destinatário</span><strong>' + esc(destinatario) + '</strong></div>' +
        '<div><span>Contato</span><strong>' + esc(PRINT_CONTACT.nome) + '</strong><em>' + esc(PRINT_CONTACT.telefone) + '</em></div>' +
        '<div><span>Data</span><strong>' + fmtDate(n.data) + '</strong></div>' +
      '</div>' +
      '<h2 class="pc-section">Produtos da proposta</h2>' +
      '<table class="pc-table">' +
        '<thead><tr><th>Foto</th><th>Cód.</th><th>Descrição</th><th>Qtd</th><th>Preço unit.</th><th>Preço total</th></tr></thead>' +
        '<tbody>' + rows + '</tbody>' +
        '<tfoot><tr class="pc-total-row"><td colspan="3">Total</td><td>' + Calc.int(r.totalQty) + '</td><td></td><td>' + Calc.brl(totalValue) + '</td></tr></tfoot>' +
      '</table>' +
      notes +
      '<div class="pc-highlight">' +
        '<div><span class="pc-highlight-label">Valor total da proposta</span><strong class="pc-highlight-value">' + Calc.brl(totalValue) + '</strong></div>' +
        '<div class="pc-highlight-right"><strong>' + Calc.int(r.totalQty) + ' unidades · ' + Calc.int(r.items.length) + (r.items.length === 1 ? ' item' : ' itens') + '</strong><p>' + esc(containerPhrase) + '</p></div>' +
      '</div>' +
      printSinteseCredits(r) +
      '<div class="pc-footer"><span>DM Comex · Proposta emitida em ' + fmtDate(n.data) + ' · Valores sujeitos a alteração.</span><span>Página 1</span></div>' +
      '<div class="pc-colors"><i></i><i></i><i></i></div>' +
    '</div>';
  }

  function paintPrint(r) {
    var n = state.neg;
    var model = state.printModel || 'analitico';
    if (printEl) printEl.classList.toggle('print-sheet--sintese', model === 'sintese');
    if (model === 'sintese') printEl.innerHTML = printSintese(n, r);
    else if (model === 'resumido') printEl.innerHTML = printResumido(n, r);
    else printEl.innerHTML = printAnalitico(n, r);
  }

  function updateContainerError() {
    var err = byId('cont-error');
    var field = byId('field-cont');
    if (!err || !state.neg) return;
    var raw = state.neg.payload.params.cont;
    var n = Calc.num(raw);
    var invalid = String(raw == null ? '' : raw).trim() === '' || n < 1;
    err.hidden = !invalid;
    if (field) field.classList.toggle('is-invalid', invalid);
  }

  function normalizeContInput() {
    if (!state.neg) return;
    var n = Calc.num(state.neg.payload.params.cont);
    if (n < 1) n = 1;
    n = Math.max(1, Math.round(n));
    state.neg.payload.params.cont = String(n);
    var input = byId('p-cont');
    if (input) input.value = String(n);
  }

  function syncContainerSelect() {    var sel = byId('p-tipoCont');
    if (!sel || !state.neg) return;
    var cbm = Calc.num(state.neg.payload.params.cbmCont);
    var match = 'custom';
    for (var i = 0; i < sel.options.length; i++) {
      var opt = sel.options[i];
      if (opt.value === 'custom') continue;
      if (Math.abs(Calc.num(opt.value) - cbm) < 0.05) { match = opt.value; break; }
    }
    sel.value = match;
  }

  function paintVolume(s) {
    var panel = byId('volume-panel');
    if (!panel) return;
    var totalEl = byId('volume-total');
    var capEl = byId('volume-capacity');
    var badge = byId('volume-badge');
    var fill = byId('volume-fill');
    var note = byId('volume-note');
    var vol = s.volume;
    var cap = s.capacidade;
    var pct = cap > 0 ? (vol / cap) * 100 : 0;
    var over = cap > 0 && vol > cap + 1e-9;

    panel.classList.toggle('is-over', over);
    if (totalEl) totalEl.textContent = Calc.dec(vol, 1) + ' m³';
    if (capEl) {
      capEl.textContent = cap > 0
        ? 'de ' + Calc.dec(cap, 1) + ' m³ (' + Calc.int(s.containers) + (s.containers === 1 ? ' contêiner' : ' contêineres') + ')'
        : 'capacidade não informada';
    }
    if (badge) badge.textContent = cap > 0 ? Calc.int(pct) + '%' : '—';
    if (fill) fill.style.width = Math.min(Math.max(pct, 0), 100) + '%';

    if (note) {
      if (cap <= 0) {
        note.textContent = 'Informe a cubagem por contêiner nos parâmetros para comparar com a carga.';
      } else if (over) {
        note.textContent = 'Excede a capacidade em ' + Calc.dec(vol - cap, 1) + ' m³. Seriam necessários ' +
          s.containersNecessarios + ' contêineres de ' + Calc.dec(s.cbmPorContainer, 1) + ' m³ (' +
          Calc.dec(s.containersNecessarios * s.cbmPorContainer, 1) + ' m³ no total).';
      } else {
        note.textContent = 'Sobram ' + Calc.dec(cap - vol, 1) + ' m³ · ' + Calc.int(pct) + '% ocupado.';
      }
      if (s.freteCompart) {
        note.textContent += ' Frete cobrado como ' + Calc.dec(s.freteContainers, 2) + ' de ' +
          Calc.int(s.containers) + (s.containers === 1 ? ' contêiner.' : ' contêineres.');
      }
    }
  }

  function calcAndPaint() {
    var n = state.neg;
    if (!n) return;
    var r = Calc.compute(n.payload, { ncms: state.ncms });
    var s = r.summary;

    n.itens_count = s.itens;
    n.total_venda = s.hasMargin ? s.vendaTotal : s.custoTotal;

    var kc = byId('kpi-custo');
    var kch = byId('kpi-custo-hint');
    var kcl = byId('kpi-custo-label');
    var kf = byId('kpi-fob');
    var kfh = byId('kpi-fob-hint');
    var kfb = byId('kpi-fob-brl');
    var km = byId('kpi-mercadoria');
    var kt = byId('kpi-tributos');
    var kcom = byId('kpi-comissao');
    var kcomh = byId('kpi-comissao-hint');
    if (kcl) kcl.textContent = s.hasMargin ? 'Valor de venda' : 'Custo total de aquisição';
    if (kc) kc.textContent = Calc.brl(s.hasMargin ? s.vendaTotal : s.custoTotal);
    if (kch) {
      kch.textContent = s.hasMargin
        ? 'custo ' + Calc.brl(s.custoTotal) + ' + margem ' + Calc.dec(s.margem, 2) + '%'
        : (s.includesDM ? 'com comissão DM Comex' : 'sem comissão DM Comex');
    }
    if (kf) kf.textContent = Calc.usd(s.fobTotal);
    if (kfb) kfb.textContent = '≈ ' + Calc.brl(s.fobBrl);
    if (kfh) kfh.textContent = Calc.int(s.itens) + (s.itens === 1 ? ' item' : ' itens') + ' · ' + Calc.int(r.totalQty) + ' un';
    if (km) km.textContent = Calc.brl(s.mercadoria);
    if (kt) kt.textContent = Calc.brl(s.tributos);
    if (kcom) kcom.textContent = Calc.brl(s.comissao);
    if (kcomh) {
      kcomh.textContent = (s.includesDM ? 'incluída no custo' : 'não incluída no custo') +
        ' · mínimo ' + Calc.brl(s.dmMinimo);
    }

    var etCells = appEl.querySelectorAll('[data-et]');
    for (var i = 0; i < etCells.length; i++) {
      var idx = Number(etCells[i].getAttribute('data-et'));
      if (r.expenseTotals[idx] != null) etCells[i].textContent = Calc.brl(r.expenseTotals[idx]);
    }

    var cbmCells = appEl.querySelectorAll('[data-cbm]');
    for (var j = 0; j < cbmCells.length; j++) {
      var ic = Number(cbmCells[j].getAttribute('data-cbm'));
      if (r.cbmTotal[ic] != null) cbmCells[j].textContent = Calc.dec(r.cbmTotal[ic], 3);
    }

    var fobCells = appEl.querySelectorAll('[data-fobtotal]');
    for (var k = 0; k < fobCells.length; k++) {
      var fi = Number(fobCells[k].getAttribute('data-fobtotal'));
      var fit = r.items[fi];
      if (fit) fobCells[k].textContent = Calc.usd(Calc.num(fit.qtd) * Calc.num(fit.fob));
    }
    var ftQty = byId('items-total-qty');
    if (ftQty) ftQty.textContent = Calc.int(r.totalQty);
    var ftFob = byId('items-total-fob');
    if (ftFob) ftFob.textContent = Calc.usd(s.fobTotal);
    var ftCbm = byId('items-total-cbm');
    if (ftCbm) ftCbm.textContent = Calc.dec(s.volume, 2);

    var semNcm = n.payload.itens.filter(function (it) { return !it.ncm; }).length;
    var pkItens = byId('pk-itens');
    if (pkItens) pkItens.textContent = Calc.int(s.itens);
    var pkItensHint = byId('pk-itens-hint');
    if (pkItensHint) pkItensHint.textContent = s.itens === 1 ? 'linha na proforma' : 'linhas na proforma';
    var pkQtd = byId('pk-qtd');
    if (pkQtd) pkQtd.textContent = Calc.int(r.totalQty);
    var pkFob = byId('pk-fob');
    if (pkFob) pkFob.textContent = Calc.usd(s.fobTotal);
    var pkFobBrl = byId('pk-fob-brl');
    if (pkFobBrl) pkFobBrl.textContent = '~ ' + Calc.brl(s.fobBrl);
    var pkCbm = byId('pk-cbm');
    if (pkCbm) pkCbm.textContent = Calc.dec(s.volume, 2) + ' m³';
    var pkCbmHint = byId('pk-cbm-hint');
    if (pkCbmHint) {
      pkCbmHint.textContent = s.capacidade > 0
        ? Calc.int((s.volume / s.capacidade) * 100) + '% da capacidade'
        : 'capacidade não informada';
    }
    var pkPeso = byId('pk-peso');
    if (pkPeso) pkPeso.textContent = s.pesoTotal >= 1000 ? Calc.dec(s.pesoTotal / 1000, 2) + ' t' : Calc.int(s.pesoTotal) + ' kg';
    var pkPesoHint = byId('pk-peso-hint');
    if (pkPesoHint) pkPesoHint.textContent = Calc.int(s.pesoTotal) + ' kg no total';
    var pkSem = byId('pk-sem-ncm');
    if (pkSem) pkSem.textContent = Calc.int(semNcm);
    var pkSemHint = byId('pk-sem-ncm-hint');
    if (pkSemHint) pkSemHint.textContent = semNcm ? 'usando alíquotas antigas' : 'todos com NCM';
    var pkNcmCard = byId('pk-ncm-card');
    if (pkNcmCard) pkNcmCard.classList.toggle('is-warn', semNcm > 0);
    var pkMedio = byId('pk-medio');
    if (pkMedio) pkMedio.textContent = Calc.usd(s.itens ? s.fobTotal / s.itens : 0);
    var pkTributos = byId('pk-tributos');
    if (pkTributos) pkTributos.textContent = Calc.brl(s.tributos);

    paintVolume(s);
    syncContainerSelect();
    updateContainerError();

    var tres = byId('tres');
    if (tres) {
      tres.innerHTML = resultsTable(r);
      tres.style.minWidth = Math.max(620, 200 + r.items.length * 180) + 'px';
    }

    var tprop = byId('tprop');
    if (tprop) tprop.innerHTML = proposalTable(r);

    var propTotal = byId('prop-total');
    if (propTotal) propTotal.textContent = Calc.brl(s.hasMargin ? s.vendaTotal : s.custoTotal);
    var propTotalLabel = byId('prop-total-label');
    if (propTotalLabel) propTotalLabel.textContent = s.hasMargin ? 'Total de venda' : 'Total da proposta';
    var propMargemLine = byId('prop-margem-line');
    if (propMargemLine) propMargemLine.hidden = !s.hasMargin;
    var propMargem = byId('prop-margem');
    if (propMargem) propMargem.textContent = Calc.brl(s.lucroTotal);
    var propMargemLabel = byId('prop-margem-label');
    if (propMargemLabel) propMargemLabel.textContent = 'Margem de repasse (' + Calc.dec(s.margem, 2) + '%)';

    var propMerc = byId('prop-mercadoria');
    if (propMerc) propMerc.textContent = Calc.brl(s.mercadoria);
    var propTrib = byId('prop-tributos');
    if (propTrib) propTrib.textContent = Calc.brl(s.tributos);
    var propCom = byId('prop-comissao');
    if (propCom) propCom.textContent = s.includesDM ? Calc.brl(s.comissao) : 'Não incluída';

    var creditScenario = byId('credit-scenario');
    if (creditScenario) {
      if (s.creditos > 0) {
        creditScenario.hidden = false;
        var creditBreakdown = byId('credit-breakdown');
        if (creditBreakdown) {
          creditBreakdown.innerHTML =
            '<span><b>IPI</b> ' + Calc.brl(s.creditosDetalhe.ipi) + '</span>' +
            '<span><b>PIS</b> ' + Calc.brl(s.creditosDetalhe.pis) + '</span>' +
            '<span><b>COFINS</b> ' + Calc.brl(s.creditosDetalhe.cofins) + '</span>' +
            '<span><b>ICMS</b> ' + Calc.brl(s.creditosDetalhe.icms) + '</span>';
        }
        var creditScenarioTotal = byId('credit-scenario-total');
        if (creditScenarioTotal) creditScenarioTotal.textContent = Calc.brl(s.creditos);
        var creditTotalCusto = byId('credit-total-custo');
        if (creditTotalCusto) creditTotalCusto.textContent = Calc.brl(s.custoTotal);
        var creditTotalGeral = byId('credit-total-geral');
        if (creditTotalGeral) creditTotalGeral.textContent = Calc.brl(s.custoComCreditos);
        var tcredit = byId('tcredit');
        if (tcredit) tcredit.innerHTML = creditTable(r);
      } else {
        creditScenario.hidden = true;
        var tcreditOff = byId('tcredit');
        if (tcreditOff) tcreditOff.innerHTML = '';
      }
    }

    var propCredits = byId('prop-credits');    if (propCredits) {
      if (s.creditos > 0) {
        propCredits.hidden = false;
        propCredits.textContent = 'Créditos tributários potenciais (informativo): ' + Calc.brl(s.creditos) +
          '. Não abatidos do custo de aquisição; sujeitos ao regime e à apuração do importador.';
      } else {
        propCredits.hidden = true;
        propCredits.textContent = '';
      }
    }

    var dmNote = byId('dm-note');
    if (dmNote) {
      dmNote.textContent = 'Comissão DM Comex: ' + Calc.dec(Calc.num(n.payload.params.dmpct), 2) +
        '% do custo de aquisição = ' + Calc.brl(s.dmPercentual) + '; mínimo ' + Calc.brl(s.dmMinimo) +
        '. Vale o maior: ' + Calc.brl(s.comissao) + '.' +
        (s.includesDM ? ' Incluída no total.' : ' Não incluída no total.');
    }

    var count = byId('items-count');
    if (count) count.textContent = String(s.itens);

    paintPrint(r);
  }

  /* =====================================================================
     ações
     ===================================================================== */

  function applyField(t) {
    var n = state.neg;
    if (!n) return false;
    var d = t.dataset || {};
    if (Object.prototype.hasOwnProperty.call(d, 'k')) {
      n.payload.params[d.k] = t.value;
      return true;
    }
    if (d.container) {
      if (t.value !== 'custom') {
        n.payload.params.cbmCont = t.value;
        var ci = byId('p-cbmCont');
        if (ci) ci.value = t.value;
      }
      return true;
    }
    if (Object.prototype.hasOwnProperty.call(d, 'i')) {
      var item = n.payload.itens[Number(d.i)];
      if (item) { item[d.f] = t.value; return true; }
      return false;
    }
    if (Object.prototype.hasOwnProperty.call(d, 'e')) {
      var ex = n.payload.despesas[Number(d.e)];
      if (ex) { ex[d.f] = t.value; return true; }
      return false;
    }
    if (Object.prototype.hasOwnProperty.call(d, 'payload')) {
      n.payload[d.payload] = t.value;
      return true;
    }
    if (d.meta) {
      n[d.meta] = t.value;
      if (d.meta === 'cliente') {
        var cli = state.clients.filter(function (c) { return c.nome === t.value; })[0];
        n.cliente_id = cli ? cli.id : null;
      }
      return true;
    }
    return false;
  }

  function rerenderItems() {
    var view = byId('items-view');
    if (view && state.neg) view.innerHTML = itemsTableMarkup(state.neg);
    var count = byId('items-count');
    if (count) count.textContent = String(state.neg.payload.itens.length);
  }

  function rerenderExpenses() {
    var body = byId('tbody-exps');
    if (!body) return;
    body.innerHTML = state.neg.payload.despesas.map(expenseRow).join('');
  }

  function addItem() {
    if (!state.neg) return;
    state.neg.payload.itens.push({ cod: '', nome: '', ncm: '', productId: '', imagem: '', qtd: 1, fob: 0, cbm: 0, kg: 0 });
    rerenderItems();
    calcAndPaint();
    scheduleSave();
    var inputs = appEl.querySelectorAll('#items-view input[data-f="cod"]');
    var lastInput = inputs[inputs.length - 1];
    if (lastInput) lastInput.focus();
  }

  function addItemFromProduct(p) {
    if (!state.neg || !p) return;
    state.neg.payload.itens.push({
      cod: p.codigo,
      nome: p.nome,
      ncm: p.ncm || '',
      productId: p.id,
      imagem: p.imagem || '',
      qtd: 1,
      fob: p.fob || 0,
      cbm: p.cbm || 0,
      kg: p.kg || 0
    });
    rerenderItems();
    calcAndPaint();
    scheduleSave();
    toast('Produto ' + p.codigo + ' adicionado.');
  }

  async function openProductPicker() {
    if (!state.neg) return;
    try {
      await ensureProducts(true);
    } catch (e) {
      toast('Erro ao carregar produtos: ' + msg(e), true);
    }

    dialogEl.innerHTML =
      '<dialog>' +
        '<div class="dialog-body">' +
          '<h2>Adicionar produto</h2>' +
          '<p class="dialog-sub">Escolha um produto do cadastro. A quantidade e o FOB podem ser ajustados na proposta.</p>' +
          '<input class="ncm-search product-search" id="product-pick-search" type="search" placeholder="Buscar por código, descrição ou NCM">' +
          '<div class="product-pick-list" id="product-pick-list"></div>' +
          '<div class="dialog-actions">' +
            '<button type="button" class="btn-ghost" data-cancel>Fechar</button>' +
            '<a class="btn-primary" href="#/produtos" data-manage-products>Gerenciar produtos</a>' +
          '</div>' +
        '</div>' +
      '</dialog>';

    var d = dialogEl.querySelector('dialog');
    d.querySelector('[data-cancel]').onclick = function () { d.close(); };
    d.querySelector('[data-manage-products]').onclick = function () { d.close(); };
    d.addEventListener('close', function () { dialogEl.innerHTML = ''; });

    function paint(q) {
      var needle = String(q || '').trim().toLowerCase();
      var list = state.products.filter(function (p) {
        return !needle || p.codigo.toLowerCase().indexOf(needle) >= 0 ||
          p.nome.toLowerCase().indexOf(needle) >= 0 || p.ncm.toLowerCase().indexOf(needle) >= 0;
      });
      var box = d.querySelector('#product-pick-list');
      if (!list.length) {
        box.innerHTML = '<div class="ncm-empty">Nenhum produto encontrado. Cadastre no menu Produtos.</div>';
        return;
      }
      box.innerHTML = list.map(function (p) {
        var thumb = p.imagem
          ? '<img class="product-pick-thumb" src="' + esc(p.imagem) + '" alt="">'
          : '<span class="product-pick-thumb product-pick-thumb--empty">—</span>';
        return '<button type="button" class="product-pick-item" data-pid="' + esc(p.id) + '">' +
          '<span class="product-pick-top"><b>' + esc(p.codigo) + '</b><span>NCM ' + esc(p.ncm || '—') + '</span></span>' +
          '<span class="product-pick-main">' + thumb + '<span class="product-pick-name">' + esc(p.nome) + '</span></span>' +
          '<span class="product-pick-meta">FOB ' + Calc.usd(p.fob) + ' · ' + Calc.dec(p.cbm, 3) + ' m³ · ' + Calc.dec(p.kg, 1) + ' kg</span>' +
        '</button>';
      }).join('');
    }

    var input = d.querySelector('#product-pick-search');
    input.addEventListener('input', function () { paint(input.value); });
    d.querySelector('#product-pick-list').addEventListener('click', function (e) {
      var item = e.target.closest('[data-pid]');
      if (!item) return;
      var p = state.products.filter(function (x) { return x.id === item.getAttribute('data-pid'); })[0];
      if (!p) return;
      addItemFromProduct(p);
      d.close();
    });
    paint('');
    d.showModal();
    input.focus();
  }

  function removeItem(index) {
    if (!state.neg) return;
    state.taxPanelIndex = null;
    state.neg.payload.itens.splice(index, 1);
    rerenderItems();
    calcAndPaint();
    scheduleSave();
  }

  function addExpense() {
    if (!state.neg) return;
    state.neg.payload.despesas.push({ id: newId(), nome: 'Nova despesa', v: 0, cur: 'BRL', crit: 'CBM', kind: null });
    rerenderExpenses();
    calcAndPaint();
    scheduleSave();
    var rows = appEl.querySelectorAll('#tbody-exps tr');
    var last = rows[rows.length - 1];
    if (last) {
      var input = last.querySelector('input[data-f="nome"]');
      if (input) { input.focus(); input.select(); }
    }
  }

  function removeExpense(index) {
    if (!state.neg) return;
    var ex = state.neg.payload.despesas[index];
    if (!ex) return;
    if (ex.kind === 'frete' || ex.kind === 'siscomex') return;
    state.neg.payload.despesas.splice(index, 1);
    rerenderExpenses();
    calcAndPaint();
    scheduleSave();
  }

  function applyCritAll() {
    if (!state.neg) return;
    var sel = byId('bulk-crit');
    var crit = sel ? sel.value : '';
    if (!crit) {
      toast('Escolha o rateio que deseja aplicar a todas as despesas.', true);
      return;
    }
    state.neg.payload.despesas.forEach(function (e) { e.crit = crit; });
    rerenderExpenses();
    calcAndPaint();
    scheduleSave();
    toast('Rateio ' + crit + ' aplicado a todas as despesas.');
  }

  function resetExpenseCrits() {
    if (!state.neg) return;
    var defaults = {};
    Calc.DEFAULT_EXPENSES.forEach(function (e) { defaults[e.id] = e.crit; });
    state.neg.payload.despesas.forEach(function (e) { e.crit = defaults[e.id] || 'CBM'; });
    var sel = byId('bulk-crit');
    if (sel) sel.value = '';
    rerenderExpenses();
    calcAndPaint();
    scheduleSave();
    toast('Rateios restaurados para o padrão.');
  }

  function openNewDialog() {
    dialogEl.innerHTML =
      '<dialog>' +
        '<form class="dialog-body" id="new-form" novalidate>' +
          '<h2>Nova negociação</h2>' +
          '<p class="dialog-sub">Identifique a negociação. Os parâmetros e as despesas padrão já vêm preenchidos e você pode ajustar tudo depois.</p>' +
          '<div class="dialog-fields">' +
            '<label>Título<input name="titulo" required value="Nova negociação" autocomplete="off"></label>' +
            '<label>Cliente<input name="cliente" placeholder="Ex.: Canal da Obra" autocomplete="off"></label>' +
            '<label>Referência / PI<input name="referencia" placeholder="Ex.: MT-A261116" autocomplete="off"></label>' +
            '<label>Data<input type="date" name="data" value="' + todayISO() + '"></label>' +
          '</div>' +
          '<div class="dialog-actions">' +
            '<button type="button" class="btn-ghost" data-cancel>Cancelar</button>' +
            '<button type="submit" class="btn-primary">Criar negociação</button>' +
          '</div>' +
        '</form>' +
      '</dialog>';

    var d = dialogEl.querySelector('dialog');
    var form = d.querySelector('form');
    d.querySelector('[data-cancel]').onclick = function () { d.close(); };
    d.addEventListener('close', function () { dialogEl.innerHTML = ''; });
    form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var btn = form.querySelector('button[type="submit"]');
      var f = form.elements;
      if (!String(f.titulo.value).trim()) {
        f.titulo.value = 'Nova negociação';
      }
      btn.disabled = true;
      btn.textContent = 'Criando…';
      try {
        var neg = makeNeg({
          titulo: String(f.titulo.value).trim(),
          cliente: String(f.cliente.value).trim(),
          referencia: String(f.referencia.value).trim(),
          data: f.data.value || todayISO()
        }, [{ cod: '', nome: '', ncm: '', productId: '', imagem: '', qtd: 1, fob: 0, cbm: 0, kg: 0 }]);
        await createNeg(neg);
        d.close();
        toast('Negociação criada.');
        location.hash = '#/n/' + encodeURIComponent(neg.id);
      } catch (e) {
        btn.disabled = false;
        btn.textContent = 'Criar negociação';
        toast('Erro ao criar: ' + msg(e), true);
      }
    });
    d.showModal();
    var title = d.querySelector('input[name="titulo"]');
    if (title) { title.focus(); title.select(); }
  }

  function confirmDialog(opts) {
    return new Promise(function (resolve) {
      dialogEl.innerHTML =
        '<dialog>' +
          '<div class="dialog-body">' +
            '<h2>' + esc(opts.title) + '</h2>' +
            '<p class="dialog-sub">' + esc(opts.message) + '</p>' +
            '<div class="dialog-actions">' +
              '<button type="button" class="btn-ghost" data-cancel>Cancelar</button>' +
              '<button type="button" class="btn-primary' + (opts.danger ? ' btn-danger-solid' : '') + '" data-ok>' + esc(opts.okLabel || 'Confirmar') + '</button>' +
            '</div>' +
          '</div>' +
        '</dialog>';
      var d = dialogEl.querySelector('dialog');
      var done = false;
      function finish(v) {
        if (done) return;
        done = true;
        resolve(v);
      }
      d.querySelector('[data-cancel]').onclick = function () { finish(false); d.close(); };
      d.querySelector('[data-ok]').onclick = function () { finish(true); d.close(); };
      d.addEventListener('close', function () {
        finish(false);
        dialogEl.innerHTML = '';
      });
      d.showModal();
    });
  }

  async function removeNeg(id) {
    var known = state.neg && state.neg.id === id ? state.neg : null;
    if (!known) {
      for (var i = 0; i < state.list.length; i++) if (state.list[i].id === id) known = state.list[i];
    }
    var ok = await confirmDialog({
      title: 'Excluir negociação',
      message: '“' + (known ? known.titulo : 'esta negociação') + '” será removida definitivamente. Essa ação não pode ser desfeita.',
      okLabel: 'Excluir',
      danger: true
    });
    if (!ok) return;
    try {
      if (state.neg && state.neg.id === id) {
        state.neg = null;
        state.dirty = false;
      }
      await deleteNeg(id);
      toast('Negociação excluída.');
      if (location.hash.indexOf('#/n/') === 0) {
        location.hash = '#/';
      } else {
        await loadList();
      }
    } catch (e) {
      toast('Não foi possível excluir: ' + msg(e), true);
    }
  }

  function exportOne() {
    if (!state.neg) return;
    downloadJson('dm-comex-' + (state.neg.referencia || state.neg.titulo || 'negociacao')
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + todayISO() + '.json',
      [normalizeNeg(state.neg)]);
    toast('Negociação exportada.');
  }

  async function seedExample() {
    try {
      var n = makeNeg({
        titulo: Calc.EXAMPLE.titulo,
        cliente: Calc.EXAMPLE.cliente,
        referencia: Calc.EXAMPLE.referencia,
        data: todayISO()
      }, clone(Calc.EXAMPLE.itens));
      await createNeg(n);
      safeSet(SEED_KEY, '1');
      toast('Exemplo carregado. Ajuste os parâmetros conforme a cotação.');
      location.hash = '#/n/' + encodeURIComponent(n.id);
    } catch (e) {
      toast('Não foi possível carregar o exemplo: ' + msg(e), true);
    }
  }

  async function migrateLocal() {
    try {
      var all = localAll();
      if (!all.length) return;
      var count = 0;
      for (var i = 0; i < all.length; i++) {
        var n = normalizeNeg(clone(all[i]));
        n.id = newId();
        n.created_at = n.updated_at = new Date().toISOString();
        await createNeg(n);
        count++;
      }
      safeSet(MIGRATED_KEY, '1');
      toast(count + ' negociação(ões) importada(s) deste navegador.');
      await loadList();
    } catch (e) {
      toast('Importação falhou: ' + msg(e), true);
    }
  }

  /* =====================================================================
     eventos
     ===================================================================== */

  var menuToggle = byId('menu-toggle');
  if (menuToggle) menuToggle.addEventListener('click', toggleSidebar);
  var sidebarBackdrop = byId('sidebar-backdrop');
  if (sidebarBackdrop) sidebarBackdrop.addEventListener('click', closeSidebar);
  var sidebarLinks = document.querySelectorAll('.sidebar-link[href]');
  for (var sl = 0; sl < sidebarLinks.length; sl++) {
    sidebarLinks[sl].addEventListener('click', closeSidebar);
  }
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape') closeSidebar();
  });

  appEl.addEventListener('input', function (ev) {
    var t = ev.target;
    if (t && t.id === 'ncm-query') {
      state.ncmQuery = t.value;
      clearTimeout(state.ncmSearchTimer);
      state.ncmSearchTimer = setTimeout(function () {
        loadNcmPage(1).catch(function (e) { toast('Erro ao buscar NCMs: ' + msg(e), true); });
      }, 250);
      return;
    }
    if (t && t.id === 'product-query') {
      state.productQuery = t.value;
      paintProductsTable();
      return;
    }
    if (t && t.id === 'client-query') {
      state.clientQuery = t.value;
      paintClientsTable();
      return;
    }
    if (t && t.dataset && t.dataset.taxI != null) {
      var taxIdx = Number(t.dataset.taxI);
      var taxKey = t.dataset.taxKey;
      var taxItem = state.neg && state.neg.payload.itens[taxIdx];
      if (!taxItem || !taxKey) return;
      if (!taxItem.tributos) taxItem.tributos = {};
      taxItem.tributos[taxKey] = Calc.num(t.value);
      var panel = t.closest('[data-tax-panel]');
      if (panel) {
        var siblings = panel.querySelectorAll('[data-tax-key="' + taxKey + '"]');
        for (var si = 0; si < siblings.length; si++) {
          if (siblings[si] !== t) siblings[si].value = t.value;
        }
        var src = panel.querySelector('[data-tax-source="' + taxKey + '"]');
        if (src) { src.textContent = 'personalizado'; src.classList.add('is-custom'); }
        var load = panel.querySelector('.tax-panel-load');
        if (load) {
          var pp = state.neg.payload.params;
          var cur = state.ncms.filter(function (n) { return n.codigo === taxItem.ncm; })[0] || null;
          var rr = Calc.ratesFor(cur, pp, taxItem);
          load.textContent = 'Carga nominal: ' + Calc.dec(rr.ii + rr.ipi + rr.pis + rr.cofins + rr.icms, 2) + '%';
        }
      }
      calcAndPaint();
      scheduleSave();
      return;
    }
    if (!state.neg || !t || !t.dataset) return;
    if (!applyField(t)) return;
    calcAndPaint();
    scheduleSave();
  });

  appEl.addEventListener('change', function (ev) {
    var t = ev.target;
    if (!t) return;

    if (t.hasAttribute && t.hasAttribute('data-import')) {
      var file = t.files && t.files[0];
      t.value = '';
      importFile(file);
      return;
    }

    if (t.hasAttribute && t.hasAttribute('data-filter')) {
      state.filters[t.getAttribute('data-filter')] = t.value;
      renderList();
      return;
    }

    if (t.hasAttribute && t.hasAttribute('data-print-model')) {
      state.printModel = t.value;
      var modelSelects = appEl.querySelectorAll('[data-print-model]');
      for (var mi = 0; mi < modelSelects.length; mi++) modelSelects[mi].value = state.printModel;
      if (state.neg) paintPrint(Calc.compute(state.neg.payload, { ncms: state.ncms }));
      return;
    }

    if (!state.neg || !t.dataset) return;
    if (applyField(t)) {
      if (t.dataset.k === 'cont') normalizeContInput();
      calcAndPaint();
      scheduleSave();
      saveNow().catch(function () { /* erro já avisado */ });
      if (t.hasAttribute && t.hasAttribute('data-container') && t.value === 'custom') {
        var ci = byId('p-cbmCont');
        if (ci) ci.focus();
      }
    }
  });

  appEl.addEventListener('submit', function (ev) {
    if (ev.target && ev.target.id === 'login-form') handleLoginSubmit(ev);
  });

  document.addEventListener('click', function (ev) {
    var pageBtn = ev.target.closest ? ev.target.closest('[data-ncm-page]') : null;
    if (pageBtn) {
      ev.preventDefault();
      loadNcmPage(Number(pageBtn.getAttribute('data-ncm-page'))).catch(function (e) {
        toast('Erro ao carregar NCMs: ' + msg(e), true);
      });
      return;
    }
    var tabBtn = ev.target.closest ? ev.target.closest('[data-editor-tab]') : null;
    if (tabBtn) {
      ev.preventDefault();
      setEditorTab(tabBtn.getAttribute('data-editor-tab'));
      return;
    }
    var el = ev.target.closest ? ev.target.closest('[data-act]') : null;
    if (!el) return;
    var act = el.getAttribute('data-act');

    if (act === 'nova') { ev.preventDefault(); closeSidebar(); openNewDialog(); }
    else if (act === 'logout') { ev.preventDefault(); signOut(); }
    else if (act === 'retry') { ev.preventDefault(); loadList(); }
    else if (act === 'seed') { ev.preventDefault(); seedExample(); }
    else if (act === 'migrate-local') { ev.preventDefault(); migrateLocal(); }
    else if (act === 'export-all') { ev.preventDefault(); exportAll(); }
    else if (act === 'export-one') { ev.preventDefault(); exportOne(); }
    else if (act === 'print') {
      ev.preventDefault();
      if (state.neg) paintPrint(Calc.compute(state.neg.payload, { ncms: state.ncms }));
      window.print();
    }
    else if (act === 'open-ncms') { ev.preventDefault(); goNcms(); }
    else if (act === 'new-ncm') { ev.preventDefault(); openNcmDialog(null); }
    else if (act === 'edit-ncm') {
      ev.preventDefault();
      var ncmEdit = state.ncmRows.filter(function (n) { return n.id === el.getAttribute('data-id'); })[0] ||
        state.ncms.filter(function (n) { return n.id === el.getAttribute('data-id'); })[0];
      if (ncmEdit) openNcmDialog(ncmEdit);
    }
    else if (act === 'delete-ncm') { ev.preventDefault(); deleteNcmFlow(el.getAttribute('data-id')); }
    else if (act === 'add-product-item') { ev.preventDefault(); openProductPicker(); }
    else if (act === 'new-product-registry') { ev.preventDefault(); openProductDialog(null); }
    else if (act === 'edit-product-registry') {
      ev.preventDefault();
      var prodEdit = state.products.filter(function (p) { return p.id === el.getAttribute('data-id'); })[0];
      if (prodEdit) openProductDialog(prodEdit);
    }
    else if (act === 'delete-product-registry') { ev.preventDefault(); deleteProductFlow(el.getAttribute('data-id')); }
    else if (act === 'new-client-registry') { ev.preventDefault(); openClientDialog(null); }
    else if (act === 'edit-client-registry') {
      ev.preventDefault();
      var clientEdit = state.clients.filter(function (c) { return c.id === el.getAttribute('data-id'); })[0];
      if (clientEdit) openClientDialog(clientEdit);
    }
    else if (act === 'delete-client-registry') { ev.preventDefault(); deleteClientFlow(el.getAttribute('data-id')); }
    else if (act === 'clear-filters') {
      ev.preventDefault();
      state.filters = { cliente: '', ncm: '', status: '' };
      renderList();
    }
    else if (act === 'pick-item-ncm') { ev.preventDefault(); openItemNcmPicker(Number(el.getAttribute('data-i'))); }
    else if (act === 'item-tax-panel') { ev.preventDefault(); openItemTaxDialog(Number(el.getAttribute('data-i')), el.getAttribute('data-tax') || ''); }
    else if (act === 'close-tax-panel') { ev.preventDefault(); closeTaxPanel(); }
    else if (act === 'reset-tax') { ev.preventDefault(); resetItemTax(Number(el.getAttribute('data-i')), el.getAttribute('data-tax')); }
    else if (act === 'reset-item-taxes') { ev.preventDefault(); resetItemTaxes(Number(el.getAttribute('data-i'))); }
    else if (act === 'item-taxes') { ev.preventDefault(); openItemTaxDialog(Number(el.getAttribute('data-i'))); }
    else if (act === 'item-photo') { ev.preventDefault(); openItemPhotoDialog(Number(el.getAttribute('data-i'))); }
    else if (act === 'add-item') { ev.preventDefault(); addItem(); }
    else if (act === 'add-exp') { ev.preventDefault(); addExpense(); }
    else if (act === 'apply-crit-all') { ev.preventDefault(); applyCritAll(); }
    else if (act === 'reset-crits') { ev.preventDefault(); resetExpenseCrits(); }
    else if (act === 'del-item') { ev.preventDefault(); removeItem(Number(el.getAttribute('data-i'))); }
    else if (act === 'del-exp') { ev.preventDefault(); removeExpense(Number(el.getAttribute('data-i'))); }
    else if (act === 'delete') { ev.preventDefault(); removeNeg(el.getAttribute('data-id')); }
  });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden && state.neg && state.dirty) saveNow().catch(function () { /* ignora */ });
  });

  window.addEventListener('beforeunload', function () {
    if (state.neg && state.dirty && !CLOUD) {
      try { updateNeg(state.neg); } catch (e) { /* ignora */ }
    }
  });

  /* =====================================================================
     rotas
     ===================================================================== */

  async function route() {
    var tk = ++token;
    if (state.neg && state.dirty) {
      try { await flushSave(); } catch (e) { /* erro já avisado */ }
    }
    if (tk !== token) return;

    if (CLOUD && !state.user) {
      if (location.hash.indexOf('#/n/') === 0 ||
          location.hash.indexOf('#/ncms') === 0 ||
          location.hash.indexOf('#/clientes') === 0) {
        state.afterLogin = location.hash;
      }
      renderLogin();
      return;
    }

    if (location.hash.indexOf('#/ncms') === 0) {
      renderNcmScreen();
      return;
    }
    if (location.hash.indexOf('#/clientes') === 0) {
      renderClientsScreen();
      return;
    }

    var m = location.hash.match(/^#\/n\/(.+)$/);
    if (m) {
      openNeg(decodeURIComponent(m[1]));
      return;
    }
    loadList();
  }

  async function boot() {
    var yearEl = byId('year');
    if (yearEl) yearEl.textContent = String(new Date().getFullYear());
    paintHeaderUser();

    if (CLOUD) {
      try {
        var s = await sb.auth.getSession();
        state.user = s.data && s.data.session ? s.data.session.user : null;
      } catch (e) { state.user = null; }
      sb.auth.onAuthStateChange(function (event, session) {
        var had = !!state.user;
        state.user = session ? session.user : null;
        paintHeaderUser();
        if (event === 'SIGNED_OUT' && had) {
          state.neg = null;
          state.list = [];
          state.dirty = false;
          renderLogin();
        }
      });
    }

    window.addEventListener('hashchange', route);
    route();
  }

  boot();
})();
