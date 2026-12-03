(() => {
  'use strict';

  const SB_URL = 'https://cbriazmvijhbvuxvbhrq.supabase.co';
  const SB_KEY = 'sb_publishable_yZjW--TXw9AHWc_JABJZQw_jqg6xWpN'; // chave pública; o acesso real é controlado por login + RLS
  const FORM = 'diagnostico-medico';
  const SESSION_KEY = 'odr_painel_auth';

  // ord = posição da pergunta no formulário (0 = tela de boas-vindas, 999 = lead enviado)
  const STEPS = [
    [0, 'Boas-vindas'], [1, 'Nome'], [2, 'E-mail'], [3, 'WhatsApp'], [4, 'Especialidade'],
    [5, 'Instagram'], [6, 'Quem cuida do tráfego'], [7, 'Investimento mensal'],
    [8, 'Como acompanha resultado'], [9, 'O que mais incomoda'], [10, 'Mensagem final'],
  ];

  const $ = (s) => document.querySelector(s);
  const el = (tag, props, ...kids) => {
    const n = document.createElement(tag);
    for (const k in props || {}) {
      if (props[k] == null || props[k] === false) continue;
      if (k === 'class') n.className = props[k];
      else if (k === 'text') n.textContent = props[k];
      else n.setAttribute(k, props[k]);
    }
    for (const c of kids.flat()) if (c != null) n.append(c);
    return n;
  };
  const pct = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0);
  const fmtPct = (v) => String(v).replace('.', ',') + '%';

  /* ---------- auth ---------- */
  let auth = null;
  try { auth = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null'); } catch (e) { auth = null; }
  const saveAuth = (a) => {
    auth = a;
    try { a ? sessionStorage.setItem(SESSION_KEY, JSON.stringify(a)) : sessionStorage.removeItem(SESSION_KEY); } catch (e) { /* ignora */ }
  };

  async function tokenCall(grant, body) {
    const r = await fetch(`${SB_URL}/auth/v1/token?grant_type=${grant}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SB_KEY }, body: JSON.stringify(body),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.access_token) throw new Error(j.error_description || j.msg || 'Falha no login');
    saveAuth({ access: j.access_token, refresh: j.refresh_token });
  }

  async function api(path, opts = {}, retry = true) {
    const r = await fetch(SB_URL + path, {
      method: opts.method || 'GET',
      headers: Object.assign({ apikey: SB_KEY, Authorization: 'Bearer ' + (auth ? auth.access : SB_KEY), 'Content-Type': 'application/json' }, opts.headers),
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    if (r.status === 401 && retry && auth && auth.refresh) {
      try { await tokenCall('refresh_token', { refresh_token: auth.refresh }); return api(path, opts, false); }
      catch (e) { logout(); throw new Error('Sessão expirada. Entre de novo.'); }
    }
    if (!r.ok) throw new Error('Erro ' + r.status + ' ao ler os dados.');
    return r.json();
  }

  function logout() {
    saveAuth(null);
    $('#app').hidden = true;
    $('#login').hidden = false;
    $('#pw').value = '';
  }

  /* ---------- dados ---------- */
  let lastLeads = [];

  function range() {
    const days = Number($('#period').value);
    const from = days === 0 ? new Date('2000-01-01') : new Date(Date.now() - days * 864e5);
    if (days === 1) { from.setTime(Date.now()); from.setHours(0, 0, 0, 0); }
    return { from: from.toISOString(), to: new Date(Date.now() + 864e5).toISOString() };
  }

  async function load() {
    $('#appErr').textContent = '';
    $('#updated').textContent = 'Carregando…';
    const { from, to } = range();
    try {
      const funis = await api(`/rest/v1/funis?slug=eq.${FORM}&select=id`);
      if (!funis.length) throw new Error('Funil não encontrado ou sem permissão de leitura.');
      const funilId = funis[0].id;
      const q = [
        'select=id,criado_em,qualidade,motivo_qualidade,utm_source,utm_medium,utm_campaign,utm_content,nome_informado,email_informado,telefone_informado,' +
          'contatos(nome,email,telefone,instagram),respostas(valor,perguntas(chave))',
        `funil_id=eq.${funilId}`, `criado_em=gte.${from}`, 'order=criado_em.desc', 'limit=1000',
      ];
      if (!$('#showTests').checked) q.push('qualidade=neq.teste');
      const [funnel, leads] = await Promise.all([
        api('/rest/v1/rpc/form_funnel', { method: 'POST', body: { p_form: FORM, p_from: from, p_to: to } }),
        api('/rest/v1/leads?' + q.join('&')),
      ]);
      lastLeads = leads;
      renderKpis(funnel, leads);
      renderFunnel(funnel);
      renderLeads(leads);
      $('#updated').textContent = 'Atualizado às ' + new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    } catch (e) {
      $('#appErr').textContent = e.message;
      $('#updated').textContent = '';
    }
  }

  /* ---------- render ---------- */
  function reachedMap(funnel) {
    const ended = new Map(funnel.map((f) => [f.ord, Number(f.sessions)]));
    const reached = (ord) => { let t = 0; for (const [o, n] of ended) if (o >= ord) t += n; return t; };
    return { ended, reached };
  }

  function renderKpis(funnel, leads) {
    const { reached } = reachedMap(funnel);
    const visitors = reached(0);
    const started = reached(1);
    const n = leads.length;
    const items = [
      [visitors || '–', 'Visitantes'],
      [started || '–', 'Começaram a responder'],
      [n, 'Leads'],
      [visitors ? fmtPct(pct(n, visitors)) : '–', 'Conversão (leads ÷ visitantes)'],
      [started ? fmtPct(pct(n, started)) : '–', 'Conclusão (leads ÷ quem começou)'],
    ];
    $('#kpis').replaceChildren(...items.map(([v, l]) => el('div', { class: 'kpi' }, el('b', { text: String(v) }), el('span', { text: l }))));
  }

  function renderFunnel(funnel) {
    const { ended, reached } = reachedMap(funnel);
    const top = reached(0);
    const box = $('#funnel');
    if (!top) {
      box.replaceChildren(el('p', { class: 'muted', text: 'Ainda não há visitas registradas neste período. Os dados aparecem assim que o formulário novo for publicado.' }));
      $('#leakSummary').textContent = '';
      return;
    }
    let leak = null;
    for (const [ord] of STEPS) {
      if (ord === 0) continue; // quem nem começou é medido à parte
      const n = ended.get(ord) || 0;
      if (!leak || n > leak.n) leak = { ord, n };
    }
    const rows = STEPS.map(([ord, name]) => {
      const r = reached(ord);
      const stop = ended.get(ord) || 0;
      const isLeak = leak && leak.n > 0 && leak.ord === ord;
      return el('div', { class: 'step' + (isLeak ? ' leak' : '') },
        el('span', { class: 'name', text: (ord === 0 ? '' : ord + '. ') + name }),
        el('div', { class: 'track', role: 'img', 'aria-label': `${r} pessoas chegaram` },
          el('div', { class: 'fill', style: `width:${pct(r, top)}%` })),
        el('span', { class: 'num' }, el('b', { text: String(r) }), ` chegaram · ${stop} pararam (${fmtPct(pct(stop, r))})`));
    });
    const done = reached(999);
    rows.push(el('div', { class: 'step' },
      el('span', { class: 'name', text: 'Enviou o formulário' }),
      el('div', { class: 'track', role: 'img', 'aria-label': `${done} pessoas enviaram` },
        el('div', { class: 'fill', style: `width:${pct(done, top)}%` })),
      el('span', { class: 'num' }, el('b', { text: String(done) }), ` (${fmtPct(pct(done, top))})`)));
    box.replaceChildren(...rows);

    const name = STEPS.find((s) => s[0] === leak.ord)[1];
    const noStart = ended.get(0) || 0;
    const first = leak.n > 0
      ? `Maior fuga: na pergunta “${name}”, ${leak.n} pessoas pararam (${fmtPct(pct(leak.n, top))} dos visitantes).`
      : 'Ninguém abandonou durante as perguntas neste período.';
    $('#leakSummary').textContent = `${first} Além disso, ${noStart} pessoas abriram a página e não começaram (${fmtPct(pct(noStart, top))}).`;
  }

  const answers = (l) => {
    const o = {};
    for (const r of l.respostas || []) {
      const k = r.perguntas && r.perguntas.chave;
      if (k) o[k] = o[k] ? o[k] + '; ' + r.valor : r.valor;
    }
    return o;
  };
  const lead = (l) => {
    const c = l.contatos || {};
    return {
      nome: c.nome || l.nome_informado || '',
      email: c.email || l.email_informado || '',
      tel: c.telefone || l.telefone_informado || '',
    };
  };
  const origem = (l) => [l.utm_source, l.utm_campaign].filter(Boolean).join(' / ') || 'Direto / sem UTM';
  const dt = (iso) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

  function renderLeads(leads) {
    $('#leadCount').textContent = `(${leads.length}${leads.length === 1000 ? '+' : ''})`;
    $('#empty').hidden = leads.length > 0;
    const body = $('#leads tbody');
    body.replaceChildren(...leads.map((l) => {
      const p = lead(l), a = answers(l);
      const digits = p.tel.replace(/\D/g, '');
      const tel = digits ? el('a', { href: 'https://wa.me/' + digits, target: '_blank', rel: 'noopener noreferrer', text: p.tel }) : '';
      const q = el('span', { class: 'tag ' + l.qualidade, text: l.qualidade, title: l.motivo_qualidade || '' });
      return el('tr', null,
        el('td', { text: dt(l.criado_em) }), el('td', { text: p.nome }), el('td', null, tel), el('td', { text: p.email }),
        el('td', { text: a.especialidade || '' }), el('td', { text: a.investimento || '' }),
        el('td', { text: origem(l) }), el('td', null, q));
    }));
  }

  function csv() {
    const esc = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const head = ['data', 'nome', 'whatsapp', 'email', 'instagram', 'especialidade', 'trafego', 'investimento', 'acompanhamento', 'incomodos', 'mensagem',
      'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'qualidade'];
    const rows = lastLeads.map((l) => {
      const p = lead(l), a = answers(l), c = l.contatos || {};
      return [l.criado_em, p.nome, p.tel, p.email, c.instagram, a.especialidade, a.trafego, a.investimento, a.acompanhamento, a.incomodos, a.mensagem,
        l.utm_source, l.utm_medium, l.utm_campaign, l.utm_content, l.qualidade];
    });
    // prefixa fórmulas para a planilha não executar texto vindo de visitantes
    const safe = (v) => (typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? "'" + v : v);
    const text = [head, ...rows].map((r) => r.map((v) => esc(safe(v))).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' }));
    const a = el('a', { href: url, download: `leads-diagnostico-${new Date().toISOString().slice(0, 10)}.csv` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* ---------- eventos ---------- */
  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button');
    const err = $('#loginErr');
    err.textContent = '';
    const email = $('#em').value.trim(), password = $('#pw').value;
    if (!email || !password) { err.textContent = 'Preencha e-mail e senha.'; return; }
    btn.disabled = true;
    try {
      await tokenCall('password', { email, password });
      show();
    } catch (x) {
      err.textContent = 'E-mail ou senha incorretos.';
    } finally { btn.disabled = false; }
  });
  $('#logout').addEventListener('click', logout);
  $('#refresh').addEventListener('click', load);
  $('#period').addEventListener('change', load);
  $('#showTests').addEventListener('change', load);
  $('#csv').addEventListener('click', csv);

  function show() {
    $('#login').hidden = true;
    $('#app').hidden = false;
    load();
  }
  if (auth) show(); else $('#login').hidden = false;
})();
