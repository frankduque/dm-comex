/* DM Comex — negociações de importação.
   Funciona 100% local (localStorage) e passa a sincronizar quando o Supabase
   estiver configurado em config.js. */
(function () {
  'use strict';

  var cfg = window.DM_CONFIG || {};
  var LOCAL_PREVIEW = /(?:[?&])local=1(?:&|$)/.test(window.location.search);
  var CLOUD = !LOCAL_PREVIEW && !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && window.supabase && window.supabase.createClient);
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
  var STATUS = { rascunho: 'Rascunho', enviada: 'Enviada', aprovada: 'Aprovada', perdida: 'Perdida' };
  var PRINT_MODELS = [
    { id: 'analitico', label: 'Analítico' },
    { id: 'resumido', label: 'Resumido' },
    { id: 'sintese', label: 'Síntese' }
  ];

  var state = {
    user: null,
    list: [],
    neg: null,
    dirty: false,
    rev: 0,
    saveTimer: null,
    afterLogin: null,
    printModel: 'analitico'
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
    n.referencia = n.referencia || '';
    n.data = n.data || todayISO();
    n.status = STATUS[n.status] ? n.status : 'rascunho';

    var pl = n.payload && typeof n.payload === 'object' ? n.payload : {};
    var hasFreightParam = !!(pl.params && Object.prototype.hasOwnProperty.call(pl.params, 'frete'));
    var params = Object.assign({}, Calc.DEFAULTS, pl.params || {});
    delete params.margem;
    delete params.impv;
    if (Calc.num(params.cont) < 1) params.cont = 1;

    var itens = (Array.isArray(pl.itens) ? pl.itens : []).map(function (it) {
      return {
        cod: it.cod == null ? '' : String(it.cod),
        nome: it.nome == null ? '' : String(it.nome),
        qtd: it.qtd == null ? 0 : it.qtd,
        fob: it.fob == null ? 0 : it.fob,
        cbm: it.cbm == null ? 0 : it.cbm,
        kg: it.kg == null ? 0 : it.kg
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

    n.payload = { params: params, itens: itens, despesas: despesas };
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

  function metaOf(n) {
    return {
      id: n.id,
      titulo: n.titulo,
      cliente: n.cliente,
      referencia: n.referencia,
      data: n.data,
      status: n.status,
      itens_count: n.itens_count || 0,
      total_venda: n.total_venda || 0,
      created_at: n.created_at,
      updated_at: n.updated_at
    };
  }

  function rowOf(n) {
    return {
      titulo: n.titulo,
      cliente: n.cliente || null,
      referencia: n.referencia || null,
      data: n.data || null,
      status: n.status,
      itens_count: n.itens_count || 0,
      total_venda: n.total_venda || 0,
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

  async function listNegs() {
    if (!CLOUD) {
      return localAll()
        .map(metaOf)
        .sort(function (a, b) { return String(b.updated_at).localeCompare(String(a.updated_at)); });
    }
    var res = await sb.from('negotiations')
      .select('id,titulo,cliente,referencia,data,status,itens_count,total_venda,created_at,updated_at')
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

  function negCard(n) {
    var cost = Calc.num(n.total_venda) > 0 ? Calc.brl(n.total_venda) : '—';
    return '<article class="neg-card">' +
      '<a class="neg-card-hit" href="#/n/' + encodeURIComponent(n.id) + '" aria-label="Abrir ' + esc(n.titulo) + '"></a>' +
      '<div class="neg-card-top">' + statusPill(n.status) + '<span class="neg-date">' + fmtDate(n.updated_at) + '</span></div>' +
      '<div>' +
        '<h3>' + esc(n.titulo) + '</h3>' +
        '<p class="neg-client">' + esc(n.cliente || 'Sem cliente') + '</p>' +
      '</div>' +
      '<dl class="neg-figures">' +
        '<div><dt>Itens</dt><dd>' + Calc.int(n.itens_count || 0) + '</dd></div>' +
        '<div><dt>Custo total</dt><dd>' + cost + '</dd></div>' +
      '</dl>' +
      '<div class="neg-card-foot">' +
        '<span class="neg-ref">' + esc(n.referencia || 'Sem referência') + '</span>' +
        '<div class="icon-actions">' +
          '<button type="button" class="icon-btn" data-act="duplicate" data-id="' + esc(n.id) + '" title="Duplicar" aria-label="Duplicar ' + esc(n.titulo) + '">' + ICON.copy + '</button>' +
          '<button type="button" class="icon-btn danger" data-act="delete" data-id="' + esc(n.id) + '" title="Excluir" aria-label="Excluir ' + esc(n.titulo) + '">' + ICON.trash + '</button>' +
        '</div>' +
      '</div>' +
    '</article>';
  }

  function renderList() {
    token++;
    state.neg = null;
    state.dirty = false;
    document.title = 'DM Comex · Gestão de importação';
    paintHeaderUser();

    var n = state.list.length;
    var cards = state.list.map(negCard).join('');
    var localCount = CLOUD ? localAll().length : 0;
    var showMigrate = CLOUD && !safeGet(MIGRATED_KEY) && localCount > 0;
    var body = cards
      ? '<div class="neg-grid">' + cards + '</div>'
      : '<div class="card empty-card">' + ICON.dots +
          '<h3>Nenhuma negociação ainda</h3>' +
          '<p>Cadastre a primeira negociação, adicione os itens e acompanhe o custo de aquisição, a cubagem e a comissão em um só lugar.</p>' +
          '<div class="empty-actions">' +
            '<button type="button" class="btn-primary" data-act="nova">Nova negociação</button>' +
            '<button type="button" class="btn-ghost" data-act="seed">Carregar exemplo</button>' +
          '</div>' +
        '</div>';

    appEl.innerHTML =
      '<section class="hero no-print">' +
        '<div class="wrap hero-inner">' +
          '<div>' +
            '<p class="eyebrow"><span class="eyebrow-rule" aria-hidden="true"></span>DM Comex · Importação</p>' +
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
        '<div class="list-head"><h2>Suas negociações</h2><span class="list-count" id="list-count">' + n + (n === 1 ? ' negociação' : ' negociações') + '</span></div>' +
        body +
      '</main>';
  }

  function renderListError(err) {
    token++;
    state.neg = null;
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
        '<div><h2>Parâmetros</h2><p>Câmbio, carga, tributos de importação e comissão da DM Comex.</p></div>' +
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
        '<p class="note"><strong>Frete total</strong> = frete por contêiner × contêineres × câmbio. <strong>Cubagem de referência:</strong> 20 pés ≈ 33 m³ · 40 pés ≈ 67,7 m³ · 40 pés HC ≈ 76,3 m³ · 45 pés HC ≈ 86 m³. Para carga embalada, o aproveitamento real costuma ficar entre 85% e 90% do volume interno. Para mais de um tipo de contêiner, escolha <strong>Personalizado</strong> e informe a capacidade média (capacidade total ÷ quantidade de contêineres).</p>' +
      '</div>' +

      '<div class="param-group">' +
        '<h3 class="param-group-title">Tributos de importação</h3>' +
        '<p class="param-group-sub">Alíquotas aplicadas sobre o valor aduaneiro. Entram no custo de aquisição.</p>' +
        '<div class="params-grid">' +
          paramField('ii', 'II', '%', p.ii) +
          paramField('ipi', 'IPI', '%', p.ipi) +
          paramField('pis', 'PIS', '%', p.pis) +
          paramField('cofins', 'COFINS', '%', p.cofins) +
          paramField('icms', 'ICMS', '%', p.icms) +
        '</div>' +
        '<p class="note">O ICMS é calculado por dentro e incluído no custo. Os créditos tributários aparecem apenas como informação na proposta — não são abatidos do custo de aquisição.</p>' +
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
    '</section>';
  }

  function itemRow(it, i) {
    return '<tr>' +
      '<td><input class="cell t narrow" data-i="' + i + '" data-f="cod" value="' + esc(it.cod) + '" placeholder="Código"></td>' +
      '<td><input class="cell t" data-i="' + i + '" data-f="nome" value="' + esc(it.nome) + '" placeholder="Descrição do produto"></td>' +
      '<td><input class="cell" type="number" step="any" min="0" inputmode="decimal" data-i="' + i + '" data-f="qtd" value="' + esc(it.qtd) + '"></td>' +
      '<td><input class="cell" type="number" step="any" min="0" inputmode="decimal" data-i="' + i + '" data-f="fob" value="' + esc(it.fob) + '"></td>' +
      '<td class="num" data-fobtotal="' + i + '">—</td>' +
      '<td><input class="cell" type="number" step="any" min="0" inputmode="decimal" data-i="' + i + '" data-f="cbm" value="' + esc(it.cbm) + '"></td>' +
      '<td><input class="cell" type="number" step="any" min="0" inputmode="decimal" data-i="' + i + '" data-f="kg" value="' + esc(it.kg) + '"></td>' +
      '<td class="num" data-cbm="' + i + '">—</td>' +
      '<td class="actions-col"><button type="button" class="row-del" data-act="del-item" data-i="' + i + '" title="Remover item" aria-label="Remover item">' + ICON.trash + '</button></td>' +
    '</tr>';
  }

  function itemsSection(n) {
    return '<section class="card section">' +
      '<div class="section-head">' +
        '<div class="section-title-row"><h2>Produtos da proforma</h2><span class="count-badge" id="items-count">' + n.payload.itens.length + '</span></div>' +
        '<div class="section-actions"><button type="button" class="btn-ghost btn-sm" data-act="add-item">' + ICON.plus + ' Adicionar item</button></div>' +
      '</div>' +
      '<div class="table-wrap"><table class="min-items">' +
        '<thead><tr><th>Código</th><th>Descrição</th><th>Qtd</th><th>FOB unit. (US$)</th><th>FOB total (US$)</th><th>CBM unit.</th><th>Peso bruto unit. (kg)</th><th>CBM total</th><th></th></tr></thead>' +
        '<tbody id="tbody-items">' + n.payload.itens.map(itemRow).join('') + '</tbody>' +
        '<tfoot><tr class="items-total">' +
          '<td></td><td>Total</td>' +
          '<td id="items-total-qty">—</td>' +
          '<td></td>' +
          '<td id="items-total-fob">—</td>' +
          '<td></td><td></td>' +
          '<td id="items-total-cbm">—</td>' +
          '<td></td>' +
        '</tr></tfoot>' +
      '</table></div>' +
      '<p class="scroll-hint">Deslize a tabela para ver todas as colunas.</p>' +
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
      '<p class="note">FOB em dólar por unidade. <strong>FOB total</strong> = quantidade × FOB unitário, e os totais gerais aparecem no rodapé da tabela. CBM e peso bruto também são por unidade — o cálculo multiplica pela quantidade e rateia as despesas.</p>' +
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
      '<div class="table-wrap"><table class="min-exp">' +
        '<thead><tr><th>Despesa</th><th>Valor</th><th>Moeda</th><th>Total (R$)</th><th>Rateio por</th><th></th></tr></thead>' +
        '<tbody id="tbody-exps">' + n.payload.despesas.map(expenseRow).join('') + '</tbody>' +
      '</table></div>' +
      '<p class="scroll-hint">Deslize a tabela para ver todas as colunas.</p>' +
      '<p class="note"><strong>Frete internacional</strong> = frete por contêiner (parâmetro em Câmbio e carga) × contêineres × câmbio. Rateio: <strong>FOB</strong> = valor da mercadoria · <strong>CBM</strong> = volume · <strong>PESO</strong> = peso bruto · <strong>QTD</strong> = quantidade. <strong>Frete</strong> e <strong>Taxa Siscomex</strong> são linhas fixas do modelo; o Siscomex é editável aqui, o frete vem dos parâmetros.</p>' +
    '</section>';
  }

  function renderEditor() {
    token++;
    var n = state.neg;
    document.title = n.titulo + ' · DM Comex';
    paintHeaderUser();

    appEl.innerHTML =
      '<div class="wrap">' +
        '<div class="editor-top no-print">' +
          '<div class="editor-left">' +
            '<a class="back-link" href="#/">' + ICON.back + ' Negociações</a>' +
            '<span class="save-state" id="save-state">Salvo</span>' +
          '</div>' +
          '<div class="editor-actions">' +
            '<button type="button" class="btn-ghost btn-sm" data-act="export-one">' + ICON.download + ' Exportar</button>' +
            '<button type="button" class="btn-ghost btn-sm" data-act="duplicate" data-id="' + esc(n.id) + '">' + ICON.copy + ' Duplicar</button>' +
            printPicker() +
            '<button type="button" class="btn-ghost btn-sm" data-act="print">' + ICON.print + ' Imprimir</button>' +
            '<button type="button" class="btn-ghost btn-sm btn-danger" data-act="delete" data-id="' + esc(n.id) + '">' + ICON.trash + ' Excluir</button>' +
          '</div>' +
        '</div>' +

        '<section class="card neg-head">' +
          '<p class="eyebrow">Negociação</p>' +
          '<input class="title-input" data-meta="titulo" value="' + esc(n.titulo) + '" aria-label="Título da negociação" placeholder="Nome da negociação">' +
          '<div class="meta-grid">' +
            '<label>Cliente<input data-meta="cliente" value="' + esc(n.cliente) + '" placeholder="Cliente"></label>' +
            '<label>Referência / PI<input data-meta="referencia" value="' + esc(n.referencia) + '" placeholder="Ex.: MT-A261116"></label>' +
            '<label>Data<input type="date" data-meta="data" value="' + esc(n.data) + '"></label>' +
            '<label>Status<select data-meta="status">' +
              Object.keys(STATUS).map(function (k) {
                return '<option value="' + k + '"' + (n.status === k ? ' selected' : '') + '>' + STATUS[k] + '</option>';
              }).join('') +
            '</select></label>' +
          '</div>' +
        '</section>' +

        '<div class="kpis">' +
          '<div class="kpi"><p>Total da proforma</p><strong id="kpi-fob">—</strong><span class="kpi-fx" id="kpi-fob-brl">—</span><span id="kpi-fob-hint">FOB em US$</span></div>' +
          '<div class="kpi"><p>Tributos de importação</p><strong id="kpi-tributos">—</strong><span>II, IPI, PIS, COFINS e ICMS</span></div>' +
          '<div class="kpi"><p>Mercadoria e despesas</p><strong id="kpi-mercadoria">—</strong><span>FOB + frete + seguro + despesas</span></div>' +
          '<div class="kpi"><p>Comissão DM Comex</p><strong id="kpi-comissao">—</strong><span id="kpi-comissao-hint">—</span></div>' +
          '<div class="kpi kpi--dark"><p>Custo total de aquisição</p><strong id="kpi-custo">—</strong><span id="kpi-custo-hint">—</span></div>' +
        '</div>' +

        paramsSection(n.payload.params) +
        itemsSection(n) +
        expensesSection(n) +

        '<section class="card section">' +
          '<div class="section-head">' +
            '<div><h2>Custo de aquisição por produto</h2><p>Custo total em reais e em dólar, linha por linha (R$ em cima, US$ embaixo), com tributos de importação e comissão.</p></div>' +
          '</div>' +
          '<div class="table-wrap"><table class="min-res" id="tres"></table></div>' +
          '<p class="note" id="dm-note"></p>' +
          '<div class="credit-note" id="credits-note" hidden></div>' +
        '</section>' +

        '<section class="card section">' +
          '<div class="section-head">' +
            '<div><h2>Proposta de custo de aquisição</h2><p>Custo total que o cliente vai desembolsar, item a item.</p></div>' +
            '<div class="section-actions">' + printPicker() + '<button type="button" class="btn-ghost btn-sm" data-act="print">' + ICON.print + ' Imprimir / PDF</button></div>' +
          '</div>' +
          '<div class="table-wrap"><table class="min-prop" id="tprop"></table></div>' +
          '<div class="proposal-breakdown">' +
            '<div class="proposal-line"><span>Mercadoria e despesas</span><strong id="prop-mercadoria">—</strong></div>' +
            '<div class="proposal-line"><span>Tributos de importação</span><strong id="prop-tributos">—</strong></div>' +
            '<div class="proposal-line"><span>Comissão DM Comex</span><strong id="prop-comissao">—</strong></div>' +
            '<div class="proposal-line proposal-line--total"><span>Total da proposta</span><strong id="prop-total">—</strong></div>' +
          '</div>' +
          '<p class="credit-note credit-note--compact" id="prop-credits" hidden></p>' +
        '</section>' +
      '</div>';

    calcAndPaint();
    setSaveState('saved');
  }

  async function openNeg(id) {
    var tk = ++token;
    appEl.innerHTML = '<main class="wrap" style="padding-top:28px"><div class="card loading-card">Abrindo negociação…</div></main>';
    try {
      var neg = await getNeg(id);
      if (tk !== token) return;
      if (!neg) {
        renderNotFound();
        return;
      }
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
      '</th>';
    }).join('');
    var head = '<thead><tr>' +
      '<th class="res-line-head">Linha</th>' + itemHeads +
      '<th class="res-total-head">Total</th>' +
    '</tr></thead>';

    var money = function (brl, usd) {
      return '<td class="num">' +
        '<span class="res-money">' +
          '<span class="res-brl">' + Calc.brl(brl) + '</span>' +
          '<span class="res-usd">' + Calc.usd(usd) + '</span>' +
        '</span>' +
      '</td>';
    };

    var sum = function (arr) { return arr.reduce(function (a, b) { return a + b; }, 0); };

    var renderRow = function (label, values, total, kind) {
      var cls = 'res-row' + (kind ? ' ' + kind : '');
      return '<tr class="' + cls + '">' +
        '<td class="res-label">' + esc(label) + '</td>' +
        values.map(function (v) { return money(v, toUsd(v)); }).join('') +
        money(total, toUsd(total)) + '</tr>';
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
    body += renderRow('(+) Frete internacional', r.freight, sum(r.freight));
    body += renderRow('(+) Seguro', r.insurance, sum(r.insurance));
    body += renderRow('(=) Subtotal do valor aduaneiro', r.va, sum(r.va), 'res-row--sub');

    /* 2. Demais despesas de nacionalização */
    body += sectionHead(2, 'Demais despesas de nacionalização');
    r.exps.forEach(function (e, j) {
      if (e.kind === 'frete') return;
      body += renderRow(e.nome, r.expenseAlloc[j], r.expenseTotals[j], 'res-row--expense');
    });
    body += renderRow('(=) Subtotal das demais despesas', r.otherExpenses, sum(r.otherExpenses), 'res-row--sub');

    /* 3. Impostos de importação */
    var taxTotals = r.items.map(function (_, i) {
      return r.ii[i] + r.ipi[i] + r.pis[i] + r.cof[i] + r.icms[i];
    });
    body += sectionHead(3, 'Impostos de importação');
    body += renderRow('(+) Imposto de importação (II)', r.ii, sum(r.ii));
    body += renderRow('(+) IPI', r.ipi, sum(r.ipi));
    body += renderRow('(+) PIS', r.pis, sum(r.pis));
    body += renderRow('(+) COFINS', r.cof, sum(r.cof));
    body += renderRow('(+) ICMS', r.icms, sum(r.icms));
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

    /* Quantidade e custo unitário */
    body += '<tr class="res-row res-row--qty"><td class="res-label">Quantidade</td>' +
      r.q.map(function (v) { return '<td class="num qty">' + Calc.int(v) + '</td>'; }).join('') +
      '<td class="num qty">' + Calc.int(r.totalQty) + '</td></tr>';

    var unitTotal = r.totalQty ? sum(r.cost) / r.totalQty : 0;
    body += renderRow('Custo unitário de aquisição', r.unit.cost, unitTotal, 'res-row--key');

    return head + '<tbody>' + body + '</tbody>';
  }

  function proposalTable(r) {
    var head = '<thead><tr><th>Código</th><th>Descrição</th><th>Qtd</th><th>Custo unit.</th><th>Custo total</th></tr></thead>';
    var rows = r.items.map(function (it, i) {
      return '<tr>' +
        '<td>' + esc(it.cod || '—') + '</td>' +
        '<td>' + esc(it.nome || '') + '</td>' +
        '<td>' + Calc.int(r.q[i]) + '</td>' +
        '<td>' + Calc.brl(r.unit.cost[i]) + '</td>' +
        '<td>' + Calc.brl(r.cost[i]) + '</td>' +
      '</tr>';
    }).join('');

    if (!r.items.length) rows = '<tr class="res-empty"><td colspan="5">Adicione itens para montar a proposta.</td></tr>';

    rows += '<tr class="res-row--strong"><td></td><td>Total</td><td>' + Calc.int(r.totalQty) + '</td><td></td>' +
      '<td>' + Calc.brl(r.summary.custoTotal) + '</td></tr>';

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
    var comissao = s.includesDM ? Calc.brl(s.comissao) : 'Não incluída';
    var hint = s.includesDM ? 'incluída no custo' : 'não incluída no custo';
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
      '<div class="print-kpi">' +
        '<span>Comissão DM Comex</span>' +
        '<strong>' + comissao + '</strong>' +
        '<small>' + hint + ' · mínimo ' + Calc.brl(s.dmMinimo) + '</small>' +
      '</div>' +
      '<div class="print-kpi print-kpi--dark">' +
        '<span>Custo total de aquisição</span>' +
        '<strong>' + Calc.brl(s.custoTotal) + '</strong>' +
        '<small>' + (s.includesDM ? 'com comissão DM Comex' : 'sem comissão DM Comex') + '</small>' +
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

  function printCredits(s) {
    if (!(s.creditos > 0)) return '';
    return '<p class="print-fine"><strong>Créditos tributários potenciais (informativo):</strong> ' + Calc.brl(s.creditos) +
      ' (IPI ' + Calc.brl(s.creditosDetalhe.ipi) + ' · PIS ' + Calc.brl(s.creditosDetalhe.pis) +
      ' · COFINS ' + Calc.brl(s.creditosDetalhe.cofins) + ' · ICMS ' + Calc.brl(s.creditosDetalhe.icms) + '). ' +
      'Não abatidos do custo de aquisição; o aproveitamento depende do regime e da apuração do importador.</p>';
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
      '<span><strong>II</strong> ' + Calc.dec(p.ii, 2) + '%</span>' +
      '<span><strong>IPI</strong> ' + Calc.dec(p.ipi, 2) + '%</span>' +
      '<span><strong>PIS</strong> ' + Calc.dec(p.pis, 2) + '%</span>' +
      '<span><strong>COFINS</strong> ' + Calc.dec(p.cofins, 2) + '%</span>' +
      '<span><strong>ICMS</strong> ' + Calc.dec(p.icms, 2) + '%</span>' +
      '<span><strong>Comissão</strong> ' + Calc.dec(p.dmpct, 2) + '% (mín. ' + Calc.brl(p.dmmin) + ')</span>' +
    '</div>';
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
        '<td>' + esc(it.nome || '') + '</td>' +
        '<td>' + Calc.int(r.q[i]) + '</td>' +
        '<td>' + Calc.usd(it.fob) + '</td>' +
        '<td>' + Calc.usd(Calc.num(it.qtd) * Calc.num(it.fob)) + '</td>' +
        '<td>' + Calc.dec(r.cbmTotal[i], 3) + '</td>' +
        '<td>' + Calc.brl(r.unit.cost[i]) + '</td>' +
        '<td>' + Calc.brl(r.cost[i]) + '</td>' +
      '</tr>';
    }).join('');
    var prodTotal = '<tr class="total"><td></td><td>Total</td><td>' + Calc.int(r.totalQty) + '</td>' +
      '<td></td><td>' + Calc.usd(s.fobTotal) + '</td><td>' + Calc.dec(s.volume, 3) + '</td>' +
      '<td>' + Calc.brl(r.totalQty ? s.custoTotal / r.totalQty : 0) + '</td>' +
      '<td>' + Calc.brl(s.custoTotal) + '</td></tr>';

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
    mem += moneyRow('(=) CUSTO TOTAL DE AQUISIÇÃO', s.custoTotal, toUsd(s.custoTotal), 'print-grand');
    mem += '<tr><td>Quantidade</td><td>' + Calc.int(r.totalQty) + '</td><td></td></tr>';
    mem += moneyRow('Custo unitário de aquisição', unitBrl, c ? unitBrl / c : 0);

    return printHeader(n, 'Demonstrativo analítico de custo') +
      printTitle(n) + printCargo(s) + printKpis(r) + printParams(r) +
      '<h2>Produtos</h2>' +
      '<table class="print-prod print-prod--full"><thead><tr><th>Código</th><th>Descrição</th><th>Qtd</th><th>FOB un. US$</th><th>FOB total US$</th><th>CBM total</th><th>Custo un. R$</th><th>Custo total R$</th></tr></thead>' +
      '<tbody>' + prodRows + prodTotal + '</tbody></table>' +
      '<h2>Memória de cálculo</h2>' +
      '<table class="print-mem"><thead><tr><th>Descrição</th><th>R$</th><th>US$</th></tr></thead><tbody>' + mem + '</tbody></table>' +
      printCredits(s) + printFine() + printFooter(n);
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
      return '<tr><td>' + esc(it.cod || '—') + '</td><td>' + esc(it.nome || '') + '</td>' +
        '<td>' + Calc.int(r.q[i]) + '</td>' +
        '<td>' + Calc.brl(r.unit.cost[i]) + '</td>' +
        '<td>' + Calc.brl(r.cost[i]) + '</td></tr>';
    }).join('');
    if (!r.items.length) rows = '<tr><td colspan="5">Sem itens.</td></tr>';
    var unitBrl = r.totalQty ? s.custoTotal / r.totalQty : 0;
    var totalRow = '<tr class="total"><td></td><td>Total</td><td>' + Calc.int(r.totalQty) + '</td>' +
      '<td>' + Calc.brl(unitBrl) + '</td>' +
      '<td>' + Calc.brl(s.custoTotal) + '</td></tr>';

    var mem = '';
    mem += moneyRow('(=) Valor aduaneiro', sum(r.va), 'print-subtotal');
    mem += moneyRow('(=) Demais despesas de nacionalização', sum(r.otherExpenses), 'print-subtotal');
    mem += moneyRow('(=) Impostos de importação', sum(taxes), 'print-subtotal');
    mem += moneyRow('(=) Custo de aquisição (sem comissão)', s.custoBase, 'print-subtotal');
    if (s.includesDM) mem += moneyRow('(=) Comissão DM Comex', s.comissao, 'print-subtotal');
    mem += moneyRow('(=) CUSTO TOTAL DE AQUISIÇÃO', s.custoTotal, 'print-grand');
    mem += '<tr><td>Quantidade</td><td>' + Calc.int(r.totalQty) + '</td><td></td></tr>';
    mem += moneyRow('Custo unitário de aquisição', unitBrl);

    return printHeader(n, 'Resumo de custo de aquisição') +
      printTitle(n) + printCargo(s) + printKpis(r) +
      '<h2>Produtos</h2>' +
      '<table class="print-prod print-prod--summary"><thead><tr><th>Código</th><th>Descrição</th><th>Qtd</th><th>Custo unit.</th><th>Custo total</th></tr></thead>' +
      '<tbody>' + rows + totalRow + '</tbody></table>' +
      '<h2>Resumo por seções</h2>' +
      '<table class="print-mem"><thead><tr><th>Descrição</th><th>R$</th><th>US$</th></tr></thead><tbody>' + mem + '</tbody></table>' +
      printCredits(s) + printFine() + printFooter(n);
  }

  function printSintese(n, r) {
    var s = r.summary;
    var unitBrl = r.totalQty ? s.custoTotal / r.totalQty : 0;
    var rows = r.items.map(function (it, i) {
      return '<tr><td>' + esc(it.cod || '—') + '</td><td>' + esc(it.nome || '') + '</td>' +
        '<td>' + Calc.int(r.q[i]) + '</td>' +
        '<td>' + Calc.brl(r.unit.cost[i]) + '</td>' +
        '<td>' + Calc.brl(r.cost[i]) + '</td></tr>';
    }).join('');
    if (!r.items.length) rows = '<tr><td colspan="5">Sem itens.</td></tr>';
    var totalRow = '<tr class="total"><td></td><td>Total</td><td>' + Calc.int(r.totalQty) + '</td>' +
      '<td>' + Calc.brl(unitBrl) + '</td>' +
      '<td>' + Calc.brl(s.custoTotal) + '</td></tr>';

    return printHeader(n, 'Síntese do custo de aquisição') +
      printTitle(n) + printCargo(s) + printKpis(r) +
      '<h2>Produtos</h2>' +
      '<table class="print-prod print-prod--summary"><thead><tr><th>Código</th><th>Descrição</th><th>Qtd</th><th>Custo unit.</th><th>Custo total</th></tr></thead>' +
      '<tbody>' + rows + totalRow + '</tbody></table>' +
      '<p class="print-fine">Inclui mercadoria, frete, seguro, despesas de nacionalização, tributos e comissão.</p>' +
      printFooter(n);
  }

  function paintPrint(r) {
    var n = state.neg;
    var model = state.printModel || 'analitico';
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
    }
  }

  function calcAndPaint() {
    var n = state.neg;
    if (!n) return;
    var r = Calc.compute(n.payload);
    var s = r.summary;

    n.itens_count = s.itens;
    n.total_venda = s.custoTotal;

    var kc = byId('kpi-custo');
    var kch = byId('kpi-custo-hint');
    var kf = byId('kpi-fob');
    var kfh = byId('kpi-fob-hint');
    var kfb = byId('kpi-fob-brl');
    var km = byId('kpi-mercadoria');
    var kt = byId('kpi-tributos');
    var kcom = byId('kpi-comissao');
    var kcomh = byId('kpi-comissao-hint');
    if (kc) kc.textContent = Calc.brl(s.custoTotal);
    if (kch) kch.textContent = s.includesDM ? 'com comissão DM Comex' : 'sem comissão DM Comex';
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
    if (propTotal) propTotal.textContent = Calc.brl(s.custoTotal);

    var propMerc = byId('prop-mercadoria');
    if (propMerc) propMerc.textContent = Calc.brl(s.mercadoria);
    var propTrib = byId('prop-tributos');
    if (propTrib) propTrib.textContent = Calc.brl(s.tributos);
    var propCom = byId('prop-comissao');
    if (propCom) propCom.textContent = s.includesDM ? Calc.brl(s.comissao) : 'Não incluída';

    var creditsNote = byId('credits-note');
    if (creditsNote) {
      if (s.creditos > 0) {
        creditsNote.hidden = false;
        creditsNote.innerHTML =
          '<div class="credit-note-head"><strong>Créditos tributários potenciais (informativo)</strong>' +
          '<span>' + Calc.brl(s.creditos) + '</span></div>' +
          '<p>IPI ' + Calc.brl(s.creditosDetalhe.ipi) + ' · PIS ' + Calc.brl(s.creditosDetalhe.pis) +
          ' · COFINS ' + Calc.brl(s.creditosDetalhe.cofins) + ' · ICMS ' + Calc.brl(s.creditosDetalhe.icms) + '</p>' +
          '<p>Não abatidos do custo de aquisição. O aproveitamento depende do regime e da apuração do importador.</p>';
      } else {
        creditsNote.hidden = true;
        creditsNote.innerHTML = '';
      }
    }

    var propCredits = byId('prop-credits');
    if (propCredits) {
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
    if (d.meta) {
      n[d.meta] = t.value;
      return true;
    }
    return false;
  }

  function rerenderItems() {
    var body = byId('tbody-items');
    if (!body) return;
    body.innerHTML = state.neg.payload.itens.map(itemRow).join('');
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
    state.neg.payload.itens.push({ cod: '', nome: '', qtd: 1, fob: 0, cbm: 0, kg: 0 });
    rerenderItems();
    calcAndPaint();
    scheduleSave();
    var rows = appEl.querySelectorAll('#tbody-items tr');
    var last = rows[rows.length - 1];
    if (last) {
      var input = last.querySelector('input[data-f="cod"]');
      if (input) input.focus();
    }
  }

  function removeItem(index) {
    if (!state.neg) return;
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
        }, [{ cod: '', nome: '', qtd: 1, fob: 0, cbm: 0, kg: 0 }]);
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

  async function duplicateNeg(id) {
    try {
      if (state.neg && state.neg.id === id) await flushSave();
      var src = await getNeg(id);
      if (!src) throw new Error('negociação não encontrada.');
      var copy = normalizeNeg(clone(src));
      copy.id = newId();
      copy.titulo = src.titulo + ' (cópia)';
      copy.created_at = copy.updated_at = new Date().toISOString();
      await createNeg(copy);
      toast('Negociação duplicada.');
      if (location.hash.indexOf('#/n/') === 0) {
        location.hash = '#/n/' + encodeURIComponent(copy.id);
        if (state.neg && state.neg.id === copy.id) openNeg(copy.id);
      } else {
        await loadList();
      }
    } catch (e) {
      toast('Não foi possível duplicar: ' + msg(e), true);
    }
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

  appEl.addEventListener('input', function (ev) {
    var t = ev.target;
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

    if (t.hasAttribute && t.hasAttribute('data-print-model')) {
      state.printModel = t.value;
      var modelSelects = appEl.querySelectorAll('[data-print-model]');
      for (var mi = 0; mi < modelSelects.length; mi++) modelSelects[mi].value = state.printModel;
      if (state.neg) paintPrint(Calc.compute(state.neg.payload));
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
    var el = ev.target.closest ? ev.target.closest('[data-act]') : null;
    if (!el) return;
    var act = el.getAttribute('data-act');

    if (act === 'nova') { ev.preventDefault(); openNewDialog(); }
    else if (act === 'logout') { ev.preventDefault(); signOut(); }
    else if (act === 'retry') { ev.preventDefault(); loadList(); }
    else if (act === 'seed') { ev.preventDefault(); seedExample(); }
    else if (act === 'migrate-local') { ev.preventDefault(); migrateLocal(); }
    else if (act === 'export-all') { ev.preventDefault(); exportAll(); }
    else if (act === 'export-one') { ev.preventDefault(); exportOne(); }
    else if (act === 'print') {
      ev.preventDefault();
      if (state.neg) paintPrint(Calc.compute(state.neg.payload));
      window.print();
    }
    else if (act === 'add-item') { ev.preventDefault(); addItem(); }
    else if (act === 'add-exp') { ev.preventDefault(); addExpense(); }
    else if (act === 'del-item') { ev.preventDefault(); removeItem(Number(el.getAttribute('data-i'))); }
    else if (act === 'del-exp') { ev.preventDefault(); removeExpense(Number(el.getAttribute('data-i'))); }
    else if (act === 'duplicate') { ev.preventDefault(); duplicateNeg(el.getAttribute('data-id')); }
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
      if (location.hash.indexOf('#/n/') === 0) state.afterLogin = location.hash;
      renderLogin();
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
