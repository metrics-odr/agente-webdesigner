(() => {
  'use strict';

  /* ================= CONFIG ================= */
  // Webhook do n8n que grava as respostas na planilha (aba Leads Diagnóstico Médico) e no Supabase.
  // Se ficar vazio, nada é enviado: o formulário só mostra a tela final e loga no console.
  const ENDPOINT = 'https://n8n.srv2164786.hstgr.cloud/webhook/eduardoesm-diagnostico-medico-formulario-sheets-supabase-leads-9c4e1a7b3d20';
  // Função própria na Vercel que repassa ao Luma (a URL com o token fica no servidor, nunca aqui).
  const LUMA_ENDPOINT = '/api/luma-lead';
  const WA_URL =
    'https://wa.me/5581997492719?text=Oi%2C%20Eduardo.%20Acabei%20de%20preencher%20o%20formul%C3%A1rio%20do%20Diagn%C3%B3stico%20de%20Tr%C3%A1fego%20Gratuito.';
  const NONE = 'Ninguém, ainda não invisto';
  const LETTERS = 'ABCDEFGHIJ';
  const FORM_ID = 'diagnostico-medico';

  /* ================= PERGUNTAS ================= */
  const digits = (v) => v.replace(/\D/g, '');
  const igUser = (v) =>
    v.trim().replace(/^(?:https?:\/\/)?(?:www\.)?instagram\.com\//i, '').replace(/^@/, '').split(/[/?#\s]/)[0];
  const phoneDigits = (v) => {
    let d = digits(v);
    if (d.length > 11 && d.startsWith('55')) d = d.slice(2);
    return d;
  };
  const maskPhone = (v) => {
    const d = phoneDigits(v).slice(0, 11);
    if (d.length > 6) {
      const cut = d.length > 10 ? 7 : 6;
      return `(${d.slice(0, 2)}) ${d.slice(2, cut)}-${d.slice(cut)}`;
    }
    if (d.length > 2) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
    return d ? `(${d}` : '';
  };
  const firstName = (full) => {
    const t = (full || '').trim().split(/\s+/);
    if (t.length > 1 && /^(dr|dra|doutor|doutora)\.?$/i.test(t[0])) return `${t[0]} ${t[1]}`;
    return t[0] || '';
  };

  const STEPS = [
    {
      id: 'nome', kind: 'text', q: () => 'Primeiro, como posso te chamar?',
      ph: 'Seu nome', type: 'text', ac: 'name',
      validate: (v) => v.length >= 2 || 'Escreva o seu nome.',
    },
    {
      id: 'email', kind: 'text', q: (a) => `Prazer, ${firstName(a.nome)}. Qual o seu melhor e-mail?`,
      help: 'É para onde envio a confirmação do diagnóstico.',
      ph: 'nome@email.com', type: 'email', mode: 'email', ac: 'email',
      validate: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) || 'Confira o e-mail. Exemplo: nome@email.com',
      norm: (v) => v.toLowerCase(),
    },
    {
      id: 'whatsapp', kind: 'text', q: () => 'E o seu WhatsApp?',
      help: 'Com DDD. Só uso para combinar o horário do diagnóstico.',
      ph: '(00) 00000-0000', type: 'tel', mode: 'tel', ac: 'tel-national', mask: maskPhone,
      validate: (v) =>
        /^[1-9][1-9](9\d{8}|[2-5]\d{7})$/.test(phoneDigits(v)) || 'Informe o WhatsApp com DDD. Exemplo: (81) 99999-9999',
      norm: (v) => '+55' + phoneDigits(v),
    },
    {
      id: 'especialidade', kind: 'choice', q: () => 'Qual a sua especialidade?',
      options: ['Cirurgia plástica', 'Dermatologia', 'Ginecologia', 'Ortopedia', 'Oftalmologia', 'Outra'],
      other: 'Outra',
    },
    {
      id: 'instagram', kind: 'text', q: () => 'Qual o Instagram do seu consultório ou clínica?',
      help: 'Vou dar uma olhada antes de conversarmos. Se for só o seu perfil, tudo bem.',
      ph: '@seuperfil', type: 'text', mode: 'text', ac: 'off',
      validate: (v) => /^[A-Za-z0-9._]{1,30}$/.test(igUser(v)) || 'Escreva o @ do perfil. Exemplo: @seuperfil',
      norm: (v) => '@' + igUser(v),
    },
    {
      id: 'trafego', kind: 'choice', q: () => 'Hoje, quem cuida dos seus anúncios?',
      options: ['Eu mesmo(a)', 'Uma agência', 'Um freelancer', NONE],
    },
    {
      id: 'investimento', kind: 'choice', q: () => 'Quanto você investe por mês em anúncios?',
      help: 'Só mídia, sem contar o que paga à agência.',
      options: [
        'Até R$ 3 mil', 'De R$ 3 mil a R$ 5 mil', 'De R$ 5 mil a R$ 10 mil',
        'De R$ 10 mil a R$ 15 mil', 'De R$ 15 mil a R$ 20 mil', 'Mais de R$ 20 mil',
      ],
      skip: (r) => r.trafego && r.trafego.sel[0] === NONE,
    },
    {
      id: 'acompanhamento', kind: 'choice', q: () => 'Como você sabe quantos pacientes vieram dos anúncios?',
      options: [
        'Não sei dizer', 'Minha secretária anota e me diz',
        'Controlo numa planilha manualmente', 'O relatório de tráfego mostra exatamente o valor correto',
      ],
    },
    {
      id: 'incomodos', kind: 'multi', max: 2, q: () => 'O que mais te incomoda hoje?',
      help: 'Escolha até 2.',
      options: [
        'Não sei se o anúncio dá retorno', 'Chega muita mensagem e poucos agendam',
        'Paciente agenda e não comparece', 'O relatório da agência não explica nada',
        'Não sei quanto custa cada paciente', 'Outro',
      ],
      other: 'Outro',
    },
    {
      id: 'mensagem', kind: 'long', optional: true,
      q: () => 'Quer me contar mais alguma coisa antes da nossa conversa?',
      ph: 'Escreva aqui, se quiser',
    },
  ];

  /* ================= ESTADO ================= */
  const raw = {}; // id -> string (texto) | {sel:[], other:''} (escolha)
  let pos = -1;   // -1 = boas-vindas | 0..n-1 = perguntas | n = final
  let sending = false;
  let active = null; // {hotkey(i), enter()} da pergunta atual
  const startedAt = Date.now();

  const $ = (s) => document.querySelector(s);
  const welcome = $('#welcome');
  const stage = $('#stage');
  const bar = $('#bar');
  const backBtn = $('#back');

  const visible = () => STEPS.filter((s) => !(s.skip && s.skip(raw)));

  /* ================= HELPERS ================= */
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

  const uuid = () =>
    (window.ODR && window.ODR.uuid ? window.ODR.uuid() : 'e' + Date.now() + Math.random().toString(16).slice(2));
  // Eventos do Meta que correspondem a eventos do site; o mesmo event_id vai ao Pixel, ao dataLayer e ao webhook.
  const META_EVENT = { generate_lead: 'Lead', click_whatsapp: 'Contact' };
  const EVENT_IDS = { page_view: window.ODR && window.ODR.pageViewId, form_start: null, lead: null, whatsapp_click: null };
  // Todo evento ganha o seu próprio event_id (ou usa o informado, ex.: o do lead, que é reutilizado nos reenvios).
  function track(event, data) {
    const eventId = (data && data.event_id) || uuid();
    (window.dataLayer = window.dataLayer || []).push(Object.assign({ event }, data, { event_id: eventId }));
    if (META_EVENT[event] && typeof window.fbq === 'function') window.fbq('track', META_EVENT[event], {}, { eventID: eventId });
    return eventId;
  }
  // Um id por preenchimento: reenvios (timeout, clique repetido) levam o mesmo event_id e o banco não duplica o lead.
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
      if (btn) btn.scrollIntoView({ block: 'end', behavior: kb && !lastKb ? 'auto' : 'smooth' });
    }
    lastKb = kb;
  }
  if (vv) { vv.addEventListener('resize', onViewport); vv.addEventListener('scroll', onViewport); }

  /* ================= NAVEGAÇÃO ================= */
  function go(i, reverse) {
    const list = visible();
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

    if (i >= list.length) return renderFinal();

    backBtn.hidden = false;
    setProgress(i / list.length);
    const s = list[i];
    const n = i + 1;
    const el =
      s.kind === 'text' || s.kind === 'long' ? renderText(s, n) : renderChoice(s, n, s.kind === 'multi');
    el.classList.add('step');
    if (reverse) el.classList.add('rev');
    stage.append(el);
    const f = el.querySelector('input.field, textarea.field, .opt');
    if (f) f.focus({ preventScroll: true });
  }

  function advance(ui) {
    const list = visible();
    track('form_step', { form_id: FORM_ID, step_id: list[pos].id, step_number: pos + 1 });
    if (pos >= list.length - 1) finish(ui);
    else go(pos + 1);
  }

  function qHead(s, n, tag) {
    return h(tag, { class: 'q' },
      h('span', { class: 'n', 'aria-hidden': 'true', text: `${n} →` }),
      s.q(raw),
      s.optional ? h('span', { class: 'opt-tag', text: 'Opcional' }) : null);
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

  /* ---------- texto / campo livre ---------- */
  function renderText(s, n) {
    const isLast = pos === visible().length - 1;
    const long = s.kind === 'long';
    const id = 'f-' + s.id;
    const input = long
      ? h('textarea', { id, class: 'field', placeholder: s.ph, rows: '4', maxlength: '1500', autocomplete: 'off' })
      : h('input', {
          id, class: 'field', type: s.type, name: s.id, placeholder: s.ph,
          inputmode: s.mode, autocomplete: s.ac, maxlength: '120',
          autocapitalize: s.id === 'nome' ? 'words' : 'off', autocorrect: 'off', spellcheck: 'false',
        });
    input.value = raw[s.id] || '';
    const err = h('p', { class: 'err', id: 'e-' + s.id, role: 'alert' });
    input.setAttribute('aria-describedby', 'e-' + s.id + (s.help ? ' h-' + s.id : ''));

    const label = isLast ? 'Enviar' : 'OK';
    const btn = h('button', { type: 'submit', class: 'btn', 'data-label': label }, label, isLast ? ARROW() : CHECK());
    const ui = makeUI(btn, err);

    const form = h('form', { class: 'sf', novalidate: true },
      h('label', { for: id, class: 'q' },
        h('span', { class: 'n', 'aria-hidden': 'true', text: `${n} →` }),
        s.q(raw),
        s.optional ? h('span', { class: 'opt-tag', text: 'Opcional' }) : null),
      s.help ? h('p', { class: 'help', id: 'h-' + s.id, text: s.help }) : null,
      input, err,
      h('div', { class: 'actions' }, btn));

    if (s.mask) input.addEventListener('input', () => { input.value = s.mask(input.value); });
    input.addEventListener('input', () => ui.error('', input));
    if (long) {
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); form.requestSubmit(); }
      });
    }

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (sending) return;
      const v = input.value.trim();
      if (!s.optional || v) {
        const res = s.validate ? s.validate(v) : v.length > 0 || 'Preencha este campo.';
        if (res !== true) { ui.error(res, input); input.focus(); return; }
      }
      raw[s.id] = v;
      advance(ui);
    });
    return form;
  }

  /* ---------- escolha única / múltipla ---------- */
  function renderChoice(s, n, multi) {
    const cur = raw[s.id] || { sel: [], other: '' };
    raw[s.id] = cur;
    const isLast = pos === visible().length - 1;
    const err = h('p', { class: 'err', role: 'alert' });
    const label = isLast ? 'Enviar' : 'OK';
    const ok = h('button', { type: 'submit', class: 'btn', 'data-label': label }, label, isLast ? ARROW() : CHECK());
    const ui = makeUI(ok, err);
    const otherInput = h('input', {
      class: 'field', type: 'text', maxlength: '80', placeholder: 'Escreva aqui',
      autocomplete: 'off', 'aria-label': `${s.other || ''}: escreva a sua resposta`,
    });
    otherInput.value = cur.other || '';
    const otherWrap = h('div', { class: 'other' }, otherInput);
    let timer;

    const btns = s.options.map((opt, i) => {
      const b = h('button', { type: 'button', class: 'opt', 'aria-pressed': 'false' },
        h('span', { class: 'k', 'aria-hidden': 'true', text: LETTERS[i] }),
        h('span', { text: opt }));
      b.addEventListener('click', () => {
        if (sending) return;
        clearTimeout(timer);
        ui.error('');
        const on = cur.sel.includes(opt);
        if (multi) {
          if (on) cur.sel = cur.sel.filter((x) => x !== opt);
          else if (cur.sel.length < s.max) cur.sel.push(opt);
        } else {
          cur.sel = [opt];
        }
        refresh();
        if (opt === s.other && cur.sel.includes(opt)) otherInput.focus();
        else if (!multi) timer = setTimeout(commit, 220);
      });
      return [b, opt];
    });

    function refresh() {
      for (const [b, opt] of btns) {
        const on = cur.sel.includes(opt);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.classList.toggle('on', on);
        if (multi) b.disabled = !on && cur.sel.length >= s.max;
      }
      const otherOn = !!s.other && cur.sel.includes(s.other);
      otherWrap.hidden = !otherOn;
      ok.hidden = !(multi || otherOn);
    }

    function commit() {
      if (sending) return;
      if (!cur.sel.length) { ui.error(multi ? 'Escolha pelo menos uma opção.' : 'Escolha uma opção.'); return; }
      if (s.other && cur.sel.includes(s.other)) {
        cur.other = otherInput.value.trim();
        if (!cur.other) { ui.error('Escreva a sua resposta.'); otherInput.focus(); return; }
      } else {
        cur.other = '';
      }
      advance(ui);
    }

    const form = h('form', { class: 'sf', novalidate: true },
      h('fieldset', null,
        h('legend', { class: 'q' },
          h('span', { class: 'n', 'aria-hidden': 'true', text: `${n} →` }), s.q(raw)),
        s.help ? h('p', { class: 'help', text: s.help }) : null,
        h('div', { class: 'opts' }, btns.map(([b]) => b), s.other ? otherWrap : null)),
      err,
      h('div', { class: 'actions' }, ok));
    form.addEventListener('submit', (e) => { e.preventDefault(); commit(); });
    otherInput.addEventListener('input', () => ui.error(''));
    refresh();

    active = {
      hotkey(i) { if (btns[i] && !btns[i][0].disabled) btns[i][0].click(); },
      enter() { if (cur.sel.length) commit(); },
    };
    return form;
  }

  /* ================= ENVIO ================= */
  function valueOf(s) {
    const r = raw[s.id];
    if (s.kind === 'choice' || s.kind === 'multi') {
      const fmt = (x) => (x === s.other ? `${x}: ${r.other}` : x);
      return s.kind === 'multi' ? r.sel.map(fmt) : fmt(r.sel[0]);
    }
    const v = (r || '').trim();
    if (!v) return null;
    return s.norm ? s.norm(v) : v;
  }

  function utms() {
    // Captura TODO parâmetro utm_* (inclusive utm_id e os não padrão) + ids de clique.
    const clickIds = ['fbclid', 'gclid', 'ttclid'];
    let saved = {};
    try { saved = JSON.parse(sessionStorage.getItem('odr_utm') || '{}'); } catch (e) { /* ignora */ }
    const q = new URLSearchParams(location.search);
    for (const [k, v] of q) {
      if (v && (/^utm_[a-z0-9_]+$/i.test(k) || clickIds.includes(k))) saved[k.toLowerCase()] = v.slice(0, 300);
    }
    try { sessionStorage.setItem('odr_utm', JSON.stringify(saved)); } catch (e) { /* ignora */ }
    return saved;
  }
  const cookie = (n) => (document.cookie.match(new RegExp('(?:^|; )' + n + '=([^;]*)')) || [])[1] || null;

  function buildPayload(eventId) {
    const list = new Set(visible());
    const answers = {};
    for (const s of STEPS) answers[s.id] = list.has(s) ? valueOf(s) : null;
    const u = utms();
    let fbc = cookie('_fbc');
    if (!fbc && u.fbclid) fbc = `fb.1.${Date.now()}.${u.fbclid}`;
    return {
      form: FORM_ID, event_id: eventId, event_name: 'Lead',
      event_time: Math.floor(Date.now() / 1000), event_source_url: location.href.split('#')[0],
      user_agent: navigator.userAgent,
      event_ids: { page_view: EVENT_IDS.page_view || null, form_start: EVENT_IDS.form_start || null, lead: eventId },
      submitted_at: new Date().toISOString(),
      elapsed_ms: Date.now() - startedAt,
      answers, utm: u, fbp: cookie('_fbp'), fbc,
      page_url: location.href.split('#')[0], referrer: document.referrer || null,
    };
  }

  async function send(payload) {
    if (!ENDPOINT) {
      console.warn('[diagnostico-medico] ENDPOINT vazio: respostas NÃO foram enviadas.', payload);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 12000);
    try {
      // O n8n responde ao preflight de CORS e só aceita a origem deste site.
      const r = await fetch(ENDPOINT, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload), signal: ctrl.signal, keepalive: true,
      });
      if (!r.ok) throw new Error('HTTP ' + r.status);
    } finally {
      clearTimeout(t);
    }
  }

  // Luma recebe primeiro, 1 vez por preenchimento (reenvio ao n8n não duplica no Luma). Falha no Luma não trava o lead.
  let lumaSent = false;
  async function sendLuma(payload) {
    if (lumaSent) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 9000);
    try {
      const r = await fetch(LUMA_ENDPOINT, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload), signal: ctrl.signal, keepalive: true,
      });
      lumaSent = r.ok;
    } catch (e) { /* o n8n segue como registro principal */ } finally {
      clearTimeout(t);
    }
  }

  async function finish(ui) {
    if (sending) return;
    sending = true;
    ui.busy(true);
    const eventId = SESSION_EVENT_ID;
    try {
      const payload = buildPayload(eventId);
      const luma = sendLuma(payload); // sai primeiro, em paralelo, sem atrasar o n8n
      await send(payload);
      await luma;
    } catch (e) {
      sending = false;
      ui.busy(false);
      ui.error('Não consegui enviar agora. Confira a conexão e tente de novo.');
      return;
    }
    sending = false;
    track('generate_lead', { form_id: FORM_ID, event_id: eventId });
    go(visible().length);
  }

  /* ================= TELA FINAL ================= */
  function renderFinal() {
    backBtn.hidden = true;
    setProgress(1);
    const link = h('a', { class: 'btn', href: WA_URL, target: '_blank', rel: 'noopener noreferrer' },
      'Chamar o Eduardo no WhatsApp', ARROW());
    link.addEventListener('click', () => { EVENT_IDS.whatsapp_click = track('click_whatsapp', { form_id: FORM_ID }); });
    const title = h('h2', { class: 'q', tabindex: '-1', text: `Recebido, ${firstName(raw.nome)}.` });
    stage.append(h('section', { class: 'step' },
      title,
      h('p', { class: 'lead', style: 'margin-top:1rem' },
        'Vou olhar as suas respostas e o seu Instagram antes da nossa conversa. Em até 24 horas eu te chamo no WhatsApp para combinar o seu Diagnóstico de Tráfego Gratuito. Se preferir adiantar, é só me chamar agora.'),
      link));
    title.focus({ preventScroll: true });
  }

  /* ================= EVENTOS GLOBAIS ================= */
  function start() {
    EVENT_IDS.form_start = track('form_start', { form_id: FORM_ID });
    go(0);
  }
  $('#start').addEventListener('click', start);
  backBtn.addEventListener('click', () => { if (!sending && pos >= 0) go(pos - 1, true); });

  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    const typing = t && t.matches && t.matches('input, textarea');
    if (pos === -1) {
      if (e.key === 'Enter' && t === document.body) { e.preventDefault(); start(); }
      return;
    }
    if (!active || typing) return;
    if (/^[a-z]$/i.test(e.key)) {
      e.preventDefault(); // evita a letra ser digitada no campo "Outra" que recebe foco
      active.hotkey(e.key.toUpperCase().charCodeAt(0) - 65);
    } else if (e.key === 'Enter' && t === document.body) active.enter();
  });

  backBtn.hidden = true;
})();
