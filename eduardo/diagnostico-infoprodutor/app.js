(() => {
  'use strict';

  /* ================= CONFIG ================= */
  // Webhook (n8n/Make) que recebe as respostas. Se ficar vazio, nada é enviado:
  // o formulário só segue para a tela final e loga o payload no console.
  const ENDPOINT = '';
  const CALENDLY = 'https://calendly.com/eduardomezzavilla/diagnostico';
  const LETTERS = 'ABCDEFGHIJ';
  const FORM_ID = 'diagnostico-infoprodutor';

  /* ================= HELPERS DE DADOS ================= */
  const digits = (v) => v.replace(/\D/g, '');
  const firstName = (full) => (full || '').trim().split(/\s+/)[0] || '';

  const COUNTRIES = [
    ['55', '🇧🇷 +55'], ['351', '🇵🇹 +351'], ['1', '🇺🇸 +1'], ['54', '🇦🇷 +54'],
    ['595', '🇵🇾 +595'], ['598', '🇺🇾 +598'], ['56', '🇨🇱 +56'], ['57', '🇨🇴 +57'],
    ['52', '🇲🇽 +52'], ['34', '🇪🇸 +34'], ['44', '🇬🇧 +44'],
  ];
  const brDigits = (v) => {
    let d = digits(v);
    if (d.length > 11 && d.startsWith('55')) d = d.slice(2);
    return d;
  };
  const maskBR = (v) => {
    const d = brDigits(v).slice(0, 11);
    if (d.length > 6) {
      const cut = d.length > 10 ? 7 : 6;
      return `(${d.slice(0, 2)}) ${d.slice(2, cut)}-${d.slice(cut)}`;
    }
    if (d.length > 2) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
    return d ? `(${d}` : '';
  };

  /* ================= PERGUNTAS ================= */
  const STEPS = [
    {
      id: 'nome', kind: 'text', q: () => 'Para começar, qual seu nome?',
      ph: 'Seu nome', type: 'text', ac: 'name',
      validate: (v) => v.length >= 2 || 'Escreva o seu nome.',
    },
    {
      id: 'whatsapp', kind: 'tel', q: (a) => `${firstName(a.nome)}, qual seu melhor WhatsApp?`,
      help: 'Usamos só para falar sobre o seu diagnóstico.',
      ph: '(00) 00000-0000',
    },
    {
      id: 'email', kind: 'text', q: () => 'E seu melhor e-mail?',
      ph: 'nome@email.com', type: 'email', mode: 'email', ac: 'email',
      validate: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) || 'Confira o e-mail. Exemplo: nome@email.com',
      norm: (v) => v.toLowerCase(),
    },
    {
      id: 'transicao', kind: 'statement',
      q: (a) => `Obrigado, ${firstName(a.nome)}!`,
      help: 'Agora preciso entender como você vende.',
      btn: 'Continuar',
    },
    {
      id: 'funil', kind: 'choice', q: () => 'Qual funil representa melhor a sua venda principal?',
      options: ['Lançamento', 'High Ticket', 'Tráfego Direto ou VSL', 'Low Ticket', 'Estou estruturando meu funil'],
    },
    {
      id: 'ticket', kind: 'choice', q: () => 'Qual o ticket do seu produto principal?',
      options: ['Até R$ 200', 'Entre R$ 200 e R$ 1.000', 'Entre R$ 1.000 e R$ 5.000', 'Acima de R$ 5.000'],
    },
    {
      id: 'comercial', kind: 'choice', q: () => 'Você possui time ou alguém responsável pelo comercial?',
      options: ['Sim', 'Não'],
    },
    {
      id: 'trafego', kind: 'choice', q: () => 'Quem cuida do seu tráfego pago hoje?',
      options: ['Eu mesmo', 'Gestor ou agência', 'Time interno'],
    },
    {
      id: 'resultados', kind: 'choice', q: () => 'Onde você olha os resultados das campanhas para otimizá-las?',
      options: [
        'Apenas pelo Gerenciador de Anúncios',
        'Na plataforma de vendas, cruzando na mão',
        'Em planilhas e controles manuais',
        'Com Dashboards de BI e rastreamento integrados',
      ],
    },
    {
      id: 'investimento', kind: 'choice', q: () => 'Quanto você investe em Tráfego Pago por mês?',
      options: [
        'Menos de R$ 10 mil', 'Entre R$ 10 mil e R$ 15 mil', 'Entre R$ 15 mil e R$ 20 mil',
        'Entre R$ 20 mil e R$ 30 mil', 'Entre R$ 30 mil e R$ 40 mil', 'Entre R$ 40 mil e R$ 50 mil',
        'Entre R$ 50 mil e R$ 100 mil', 'Mais de R$ 100 mil',
      ],
    },
  ];
  const LAST = STEPS.length - 1;

  /* ================= ESTADO ================= */
  const raw = {};   // id -> string | {sel:[]}
  let cc = '55';    // DDI escolhido
  let pos = -1;     // -1 = boas-vindas | 0..n-1 = passos | n = final
  let sending = false;
  let active = null;
  const startedAt = Date.now();

  const $ = (s) => document.querySelector(s);
  const welcome = $('#welcome');
  const stage = $('#stage');
  const bar = $('#bar');
  const backBtn = $('#back');

  /* ================= HELPERS DE DOM ================= */
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const k in props || {}) {
      const v = props[k];
      if (v === false || v == null) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) el.append(c);
    return el;
  }
  const svg = (inner) => {
    const t = document.createElement('template');
    t.innerHTML =
      `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
    return t.content.firstChild;
  };
  const CHECK = () => svg('<path d="M5 12l5 5L20 7"/>');
  const ARROW = () => svg('<path d="M5 12h14M13 6l6 6-6 6"/>');

  function track(event, data) {
    (window.dataLayer = window.dataLayer || []).push(Object.assign({ event }, data));
  }
  const uuid = () =>
    (crypto.randomUUID ? crypto.randomUUID() : 'e' + Date.now() + Math.random().toString(16).slice(2));
  // Um id por preenchimento: reenvios levam o mesmo event_id (deduplicação pixel/CAPI/banco).
  const SESSION_EVENT_ID = uuid();

  function setProgress(frac) {
    bar.style.transform = `scaleX(${Math.max(0, Math.min(1, frac))})`;
  }

  /* ================= TECLADO VIRTUAL ================= */
  const vv = window.visualViewport;
  const root = document.documentElement;
  let lastKb = false;
  function onViewport() {
    if (!vv) return;
    const kb = window.innerHeight - vv.height > 120;
    root.style.setProperty('--app-h', vv.height + 'px');
    root.classList.toggle('kb', kb);
    if (kb) {
      const target = document.activeElement && document.activeElement.closest('form, .sf, .step');
      const btn = (target || document).querySelector('.actions .btn, button[type="submit"]');
      if (btn) btn.scrollIntoView({ block: 'end', behavior: !lastKb ? 'auto' : 'smooth' });
    }
    lastKb = kb;
  }
  if (vv) { vv.addEventListener('resize', onViewport); vv.addEventListener('scroll', onViewport); }

  /* ================= UTMs (campos ocultos) ================= */
  function utms() {
    // Captura TODO utm_* da URL (persistido na sessão, caso o lead navegue) + ids de clique.
    const clickIds = ['fbclid', 'gclid', 'ttclid'];
    let saved = {};
    try { saved = JSON.parse(sessionStorage.getItem('odr_utm') || '{}'); } catch (e) { /* ignora */ }
    for (const [k, v] of new URLSearchParams(location.search)) {
      if (v && (/^utm_[a-z0-9_]+$/i.test(k) || clickIds.includes(k))) saved[k.toLowerCase()] = v.slice(0, 300);
    }
    try { sessionStorage.setItem('odr_utm', JSON.stringify(saved)); } catch (e) { /* ignora */ }
    return saved;
  }
  utms(); // guarda já na entrada da página
  const cookie = (n) => (document.cookie.match(new RegExp('(?:^|; )' + n + '=([^;]*)')) || [])[1] || null;

  /* ================= NAVEGAÇÃO ================= */
  function go(i, reverse) {
    pos = i;
    stage.replaceChildren();
    active = null;

    if (i < 0) {
      welcome.hidden = false;
      backBtn.hidden = true;
      setProgress(0);
      return;
    }
    welcome.hidden = true;
    if (i >= STEPS.length) return renderFinal();

    backBtn.hidden = false;
    setProgress(i / STEPS.length);
    const s = STEPS[i];
    // Numeração só conta perguntas (a tela de transição não entra).
    const n = STEPS.slice(0, i + 1).filter((x) => x.kind !== 'statement').length;
    const el =
      s.kind === 'statement' ? renderStatement(s)
      : s.kind === 'choice' ? renderChoice(s, n)
      : renderText(s, n);
    el.classList.add('step');
    if (reverse) el.classList.add('rev');
    stage.append(el);
    const f = el.querySelector('input.field, .opt, .btn');
    if (f) f.focus({ preventScroll: true });
  }

  function advance(ui) {
    track('form_step', { form_id: FORM_ID, step_id: STEPS[pos].id, step_number: pos + 1 });
    if (pos >= LAST) finish(ui);
    else go(pos + 1);
  }

  function makeUI(btn, err) {
    return {
      busy(on) {
        btn.disabled = on;
        btn.firstChild.textContent = on ? 'Enviando…' : btn.dataset.label;
      },
      error(msg, input) {
        err.textContent = msg || '';
        if (input) {
          if (msg) input.setAttribute('aria-invalid', 'true');
          else input.removeAttribute('aria-invalid');
        }
      },
    };
  }

  const qNum = (n) => h('span', { class: 'n', 'aria-hidden': 'true', text: `${n} →` });

  /* ---------- tela de transição (sem resposta) ---------- */
  function renderStatement(s) {
    const btn = h('button', { type: 'button', class: 'btn' }, s.btn, ARROW());
    btn.addEventListener('click', () => advance());
    active = { hotkey() {}, enter() { advance(); } };
    return h('section', null,
      h('h2', { class: 'q', text: s.q(raw) }),
      h('p', { class: 'lead', style: 'margin:1rem 0 0', text: s.help }),
      h('div', { class: 'actions' }, btn));
  }

  /* ---------- texto / telefone ---------- */
  function renderText(s, n) {
    const isTel = s.kind === 'tel';
    const id = 'f-' + s.id;
    const input = h('input', {
      id, class: 'field', name: s.id, placeholder: s.ph, maxlength: '120',
      type: isTel ? 'tel' : s.type,
      inputmode: isTel ? 'tel' : s.mode,
      autocomplete: isTel ? 'tel-national' : s.ac,
      autocapitalize: s.id === 'nome' ? 'words' : 'off', autocorrect: 'off', spellcheck: 'false',
    });
    input.value = raw[s.id] || '';
    const err = h('p', { class: 'err', id: 'e-' + s.id, role: 'alert' });
    input.setAttribute('aria-describedby', 'e-' + s.id + (s.help ? ' h-' + s.id : ''));

    const isLast = pos === LAST;
    const label = isLast ? 'Enviar' : 'OK';
    const btn = h('button', { type: 'submit', class: 'btn', 'data-label': label }, label, isLast ? ARROW() : CHECK());
    const ui = makeUI(btn, err);

    let field = input;
    let select = null;
    if (isTel) {
      select = h('select', { class: 'cc', 'aria-label': 'País do telefone', autocomplete: 'off' },
        COUNTRIES.map(([code, text]) => h('option', { value: code, text, selected: code === cc })));
      select.value = cc;
      const applyMask = () => {
        input.value = cc === '55' ? maskBR(input.value) : digits(input.value).slice(0, 15);
        input.placeholder = cc === '55' ? s.ph : 'Número com DDD/código de área';
      };
      select.addEventListener('change', () => { cc = select.value; applyMask(); ui.error('', input); input.focus(); });
      input.addEventListener('input', applyMask);
      applyMask();
      field = h('div', { class: 'tel' }, select, input);
    }

    const form = h('form', { class: 'sf', novalidate: true },
      h('label', { for: id, class: 'q' }, qNum(n), s.q(raw)),
      s.help ? h('p', { class: 'help', id: 'h-' + s.id, text: s.help }) : null,
      field, err,
      h('div', { class: 'actions' }, btn));

    input.addEventListener('input', () => ui.error('', input));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (sending) return;
      const v = input.value.trim();
      let res;
      if (isTel) {
        const d = cc === '55' ? brDigits(v) : digits(v);
        res = cc === '55'
          ? (/^[1-9][1-9](9\d{8}|[2-5]\d{7})$/.test(d) || 'Informe o WhatsApp com DDD. Exemplo: (81) 99999-9999')
          : (d.length >= 6 && d.length <= 14) || 'Confira o número informado.';
      } else {
        res = s.validate(v);
      }
      if (res !== true) { ui.error(res, input); input.focus(); return; }
      raw[s.id] = v;
      advance(ui);
    });
    return form;
  }

  /* ---------- escolha única ---------- */
  function renderChoice(s, n) {
    const cur = raw[s.id] || { sel: [] };
    raw[s.id] = cur;
    const isLast = pos === LAST;
    const err = h('p', { class: 'err', role: 'alert' });
    const label = isLast ? 'Enviar' : 'OK';
    const ok = h('button', { type: 'submit', class: 'btn', 'data-label': label }, label, isLast ? ARROW() : CHECK());
    const ui = makeUI(ok, err);
    let timer;

    const btns = s.options.map((opt, i) => {
      const b = h('button', { type: 'button', class: 'opt', 'aria-pressed': 'false' },
        h('span', { class: 'k', 'aria-hidden': 'true', text: LETTERS[i] }),
        h('span', { text: opt }));
      b.addEventListener('click', () => {
        if (sending) return;
        clearTimeout(timer);
        ui.error('');
        cur.sel = [opt];
        refresh();
        // Última pergunta: o lead confirma no botão (evita envio acidental).
        if (!isLast) timer = setTimeout(commit, 220);
      });
      return [b, opt];
    });

    function refresh() {
      for (const [b, opt] of btns) {
        const on = cur.sel.includes(opt);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.classList.toggle('on', on);
      }
      ok.hidden = !isLast;
    }

    function commit() {
      if (sending) return;
      if (!cur.sel.length) { ui.error('Escolha uma opção.'); return; }
      advance(ui);
    }

    const form = h('form', { class: 'sf', novalidate: true },
      h('fieldset', null,
        h('legend', { class: 'q' }, qNum(n), s.q(raw)),
        h('div', { class: 'opts' }, btns.map(([b]) => b))),
      err,
      h('div', { class: 'actions' }, ok));
    form.addEventListener('submit', (e) => { e.preventDefault(); commit(); });
    refresh();

    active = {
      hotkey(i) { if (btns[i]) btns[i][0].click(); },
      enter() { if (cur.sel.length) commit(); },
    };
    return form;
  }

  /* ================= ENVIO ================= */
  const answer = (id) => {
    const r = raw[id];
    if (r && r.sel) return r.sel[0] || '';
    return (r || '').trim();
  };
  const phoneE164 = () => '+' + cc + (cc === '55' ? brDigits(raw.whatsapp) : digits(raw.whatsapp));

  function buildPayload(eventId) {
    const answers = {
      nome: answer('nome'), whatsapp: phoneE164(), email: answer('email').toLowerCase(),
      funil: answer('funil'), ticket: answer('ticket'), comercial: answer('comercial'),
      trafego: answer('trafego'), resultados: answer('resultados'), investimento: answer('investimento'),
    };
    const u = utms();
    let fbc = cookie('_fbc');
    if (!fbc && u.fbclid) fbc = `fb.1.${Date.now()}.${u.fbclid}`;
    return {
      form: FORM_ID, event_id: eventId, submitted_at: new Date().toISOString(),
      elapsed_ms: Date.now() - startedAt,
      answers, utm: u, fbp: cookie('_fbp'), fbc,
      page_url: location.href.split('#')[0], referrer: document.referrer || null,
    };
  }

  async function send(payload) {
    if (!ENDPOINT) {
      console.warn('[diagnostico-infoprodutor] ENDPOINT vazio: respostas NÃO foram enviadas.', payload);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 12000);
    try {
      const r = await fetch(ENDPOINT, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload), signal: ctrl.signal, keepalive: true,
      });
      if (!r.ok) throw new Error('HTTP ' + r.status);
    } finally {
      clearTimeout(t);
    }
  }

  async function finish(ui) {
    if (sending) return;
    sending = true;
    ui.busy(true);
    try {
      await send(buildPayload(SESSION_EVENT_ID));
    } catch (e) {
      sending = false;
      ui.busy(false);
      ui.error('Não consegui enviar agora. Confira a conexão e tente de novo.');
      return;
    }
    sending = false;
    track('generate_lead', { form_id: FORM_ID, event_id: SESSION_EVENT_ID });
    if (typeof window.fbq === 'function') window.fbq('track', 'Lead', {}, { eventID: SESSION_EVENT_ID });
    go(STEPS.length);
  }

  /* ================= TELA FINAL ================= */
  function calendlyUrl() {
    // encodeURIComponent: "+" do telefone vira %2B e espaços viram %20 (nunca "+" ou espaço solto).
    const p = {
      name: answer('nome'), email: answer('email').toLowerCase(), t2: phoneE164(),
      a1: answer('funil'), a2: answer('ticket'), a3: answer('comercial'),
      a4: answer('trafego'), a5: answer('resultados'), a6: answer('investimento'),
    };
    const u = utms();
    for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term']) {
      if (u[k]) p[k] = u[k];
    }
    return CALENDLY + '?' + Object.keys(p)
      .map((k) => `${k}=${encodeURIComponent(p[k])}`).join('&');
  }

  function renderFinal() {
    backBtn.hidden = true;
    setProgress(1);
    const link = h('a', { class: 'btn', href: calendlyUrl(), target: '_blank', rel: 'noopener noreferrer' },
      'Escolher Dia e Hora', ARROW());
    link.addEventListener('click', () => track('click_calendly', { form_id: FORM_ID }));
    const title = h('h2', {
      class: 'q', tabindex: '-1',
      text: `${firstName(raw.nome)}, analisando suas respostas, o Diagnóstico de Tráfego Gratuito é o próximo passo certo para o seu funil.`,
    });
    stage.append(h('section', { class: 'step' },
      title,
      h('p', { class: 'lead', style: 'margin-top:1rem' }, 'Escolha um horário disponível para a nossa conversa.'),
      h('p', { class: 'lead', style: 'margin-top:-1rem' },
        'Como as vagas são limitadas, reserve um horário apenas se realmente puder comparecer.'),
      link));
    title.focus({ preventScroll: true });
  }

  /* ================= EVENTOS GLOBAIS ================= */
  function start() {
    track('form_start', { form_id: FORM_ID });
    go(0);
  }
  $('#start').addEventListener('click', start);
  backBtn.addEventListener('click', () => { if (!sending && pos >= 0) go(pos - 1, true); });

  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    const typing = t && t.matches && t.matches('input, textarea, select');
    if (pos === -1) {
      if (e.key === 'Enter' && t === document.body) { e.preventDefault(); start(); }
      return;
    }
    if (!active || typing) return;
    if (/^[a-z]$/i.test(e.key)) {
      e.preventDefault();
      active.hotkey(e.key.toUpperCase().charCodeAt(0) - 65);
    } else if (e.key === 'Enter' && t === document.body) active.enter();
  });

  backBtn.hidden = true;
})();
