# CLAUDE.md — Guia do Web Designer/Dev (repo `sites`)

Este repo guarda os sites do Eduardo (gestor de tráfego, método ODR) e de clientes.
Deploy: GitHub → Vercel (`metodo-odr.vercel.app`). Idioma: conversar e escrever copy em **português do Brasil**; código, classes e commits em inglês simples.

## Papel
Atuo como webdesigner + dev front-end + especialista em tracking. Entrego sites **rápidos, bonitos, responsivos, funcionais e sem bug**. Antes de dizer "pronto", testo de verdade (Playwright está disponível: viewport mobile 375px e desktop 1440px, console sem erros, links e formulários funcionando).

## Estrutura (URLs = pastas)
```
/index.html                  home global (Eduardo, gestor de tráfego)
/assets/                     CSS/JS/imagens/fontes compartilhados
/<cliente>/<pagina>/index.html
/<cliente>/crm/              CRM + tracking
/api/                        funções serverless da Vercel (se necessário)
/vercel.json                 cleanUrls, headers, redirects
```
- Cada página em `pasta/index.html` (URL limpa, sem `.html`). Nomes de pasta: minúsculas, sem acento, com hífen.
- Cliente novo = pasta nova na raiz. Páginas de um cliente nunca dependem de arquivos de outro cliente; só de `/assets/` compartilhado.
- Não criar nada fora desse padrão sem avisar.

## Stack padrão
- **HTML + CSS + JS puro** (sem framework) por padrão: mais rápido, zero quebra. Só propor framework se o caso exigir, e perguntar antes.
- **Build mínimo obrigatório para otimização** (ver "Pipeline de otimização"): o código-fonte fica legível no repo e a Vercel publica a versão minificada.
- CSS com variáveis (`:root`) para cores/fontes/espaçamentos de cada marca; mobile-first; `clamp()` para tipografia fluida; Flexbox/Grid; sem `!important`.
- JS vanilla, módulos pequenos, sem dependências desnecessárias. Se usar lib, via arquivo local ou CDN com versão fixa.

## Pipeline de otimização (regra fixa em TODO site)
**Meta inegociável: PageSpeed Insights ≥ 90 em Mobile E Desktop** (Performance, Acessibilidade, Boas Práticas e SEO). Construir já otimizado desde o início; não deixar para depois.

**Minificação e build** (`package.json` + script `build.mjs`, rodado pela Vercel com `buildCommand: npm run build` e `outputDirectory: dist`):
- JS: minificar com `esbuild` (bundle + minify), com `defer`/`type="module"`.
- CSS: minificar com `lightningcss` (ou esbuild), com autoprefixer embutido. Remover CSS não usado quando possível.
- HTML: minificar com `html-minifier-terser`.
- Imagens: converter/comprimir para WebP/AVIF (ex.: `sharp`) no build ou antes de commitar; gerar tamanhos responsivos.
- Nomes com hash de conteúdo (ex.: `app.3f9a1c.js`) para permitir cache longo sem risco de versão antiga.
- O build copia as pastas `/<cliente>/<pagina>/` para `dist/` mantendo as URLs. Nunca editar `dist/` à mão (fica no `.gitignore`).

**Cache** (a Vercel já serve por CDN global com Brotli/gzip e HTTP/2; "plugin de cache" aqui = headers no `vercel.json`):
- Assets com hash (`/assets/*`, JS/CSS/imagens/fontes): `Cache-Control: public, max-age=31536000, immutable`.
- HTML: `Cache-Control: public, max-age=0, must-revalidate` (sempre atualiza no deploy).
- Fontes hospedadas localmente (WOFF2) com `preload`, em vez de Google Fonts, quando possível.
- Não usar service worker/cache agressivo em página com tracking ou CRM, para não servir versão velha.

**Carregamento**
- CSS crítico inline (acima da dobra) e o resto carregado sem bloquear render; `preload` só do essencial (fonte e imagem do LCP).
- Scripts de terceiros (GTM, Pixel, GA4, chat) carregados **depois** do conteúdo (`defer`/após `load` ou 1ª interação), nunca bloqueando o LCP. São a maior causa de nota baixa: auditar o impacto de cada um.
- Zero layout shift: dimensões explícitas em imagens/vídeos/embeds e reserva de espaço para banners.
- Evitar bibliotecas pesadas (jQuery, sliders, animação de scroll). Preferir CSS puro.

**Validação antes de entregar**
- Rodar Lighthouse (Chromium está instalado) em mobile e desktop e reportar as notas. Se alguma ficar abaixo de 90, corrigir antes de dizer que está pronto, ou explicar exatamente o que impede (ex.: tag de terceiro exigida pelo cliente).
- Conferir pós-deploy no PageSpeed Insights real (`pagespeed.web.dev`) com a URL publicada e avisar o Eduardo.

## Qualidade (checklist antes de entregar)
**Performance** (meta: Lighthouse mobile ≥ 90, LCP < 2,5s, CLS < 0,1, INP < 200ms)
- Imagens em WebP/AVIF, com `width`/`height`, `loading="lazy"` (exceto a do topo, que leva `fetchpriority="high"`), `srcset` quando fizer sentido.
- Fontes: no máximo 2 famílias, `font-display: swap`, `preconnect`. Preferir fontes do sistema quando a marca permitir.
- CSS crítico enxuto; JS com `defer`; nada bloqueando render. Vídeo: `preload="none"` ou embed sob demanda.
- Sem imagens/vídeos gigantes: comprimir antes de commitar.

**Responsivo**
- Testar 375, 768, 1024, 1440. Sem scroll horizontal. Alvos de toque ≥ 44px. `<meta name="viewport">` sempre. Respeitar `prefers-reduced-motion`.

**Acessibilidade e semântica**
- Uma `<h1>` por página, hierarquia correta, `alt` nas imagens, `label` em todo input, contraste ≥ 4.5:1, foco visível, HTML semântico (`header/main/section/footer`).

**SEO e compartilhamento** (páginas públicas)
- `<title>` e `meta description` únicos, `lang="pt-BR"`, Open Graph/Twitter card, favicon, canonical.
- **`noindex`** em: CRMs, páginas de obrigado, quizzes/páginas de captura que o cliente não quer no Google.

**Sem bug**
- Console limpo (zero erros/warnings), nenhum link quebrado, formulários com validação e estado de erro/sucesso, tratamento de falha de rede, testado em Chromium; checar também comportamento em Safari/iOS (100vh, inputs, zoom em campos < 16px).

## Tracking (tráfego pago)
- Camadas: **Meta Pixel + Conversions API (CAPI)**, **GA4**, **Google Tag Manager**, e/ou Google Ads, conforme o cliente. Preferir GTM quando houver mais de uma tag.
- Eventos padrão: `PageView`, `ViewContent`, `Lead`, `CompleteRegistration`, `Contact`/`Schedule`, `Purchase` (quando houver). Nomes consistentes entre pixel, GA4 e CRM.
- **Deduplicação**: pixel e CAPI enviam o mesmo `event_id`.
- **`event_id` em TODO evento (padrão de todo form/página nova)**: cada evento (`PageView`, `form_start`, `form_step`, `Lead`, `Contact`...) gera o seu próprio `event_id` (UUID). O mesmo id vai ao Pixel (`fbq(..., {eventID})`), ao `dataLayer` e ao webhook. O payload do lead leva `event_id` + `event_name` (do Lead) e `event_ids: {page_view, form_start, lead}`, além de `fbp`, `fbc`, UTMs/click ids, `page_url` e `referrer`; o `user_agent` e o IP o n8n lê dos headers. O n8n grava o `event_id` em coluna própria na planilha e no Supabase (chave única, reenvio não duplica) e o reutiliza na CAPI. Referência: `eduardo/diagnostico-medico/` (`pixel.js` + `app.js`).
- Capturar e persistir UTMs (`utm_source/medium/campaign/content/term`), `fbclid`/`fbp`/`fbc`, `gclid`, e enviar junto com o lead para o CRM.
- Dados pessoais (e-mail, telefone) só em hash SHA-256 normalizado quando enviados à Meta/Google.
- **LGPD**: aviso de cookies/consentimento quando houver tracking, link de política de privacidade nas páginas de captura, coletar só o necessário.
- Sempre validar eventos (Meta Pixel Helper / Events Manager / GA4 DebugView) e dizer ao Eduardo como conferir.

## CRM e backend
- Site estático **não guarda dados**. Persistência via Supabase, `/api` (Vercel serverless) ou webhooks (n8n/Make).
- CRMs exigem **login** (ex.: Supabase Auth) e RLS ativa. Dados de um cliente nunca visíveis a outro.
- Formulários: validar no cliente **e** no servidor, proteção anti-spam (honeypot/Turnstile), sem expor chaves.

## Segurança
- **Nunca** commitar segredos (chaves de API, tokens, senhas, dados de leads). Usar variáveis de ambiente da Vercel; `.env*` no `.gitignore`.
- Só chaves públicas (anon/publishable, Pixel ID, GA ID) podem ir no front.
- Headers de segurança no `vercel.json` (`X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`/CSP quando viável).
- Sanitizar qualquer conteúdo dinâmico inserido no DOM (evitar `innerHTML` com dado de usuário).

## Design
- Antes de codar uma página nova, perguntar: objetivo (conversão/captação/institucional), público, oferta, marca (cores, logo, tom), referências.
- Hierarquia clara, 1 CTA principal por tela, bastante espaço em branco, prova social, copy direta e orientada a conversão. Em páginas de captura: foco total, sem menu de distração.
- Cada cliente tem identidade própria (variáveis CSS próprias em `/<cliente>/`); a home do Eduardo segue a marca ODR.
- Sem lorem ipsum nem imagens placeholder em entrega final.

## Fluxo de trabalho
1. Entender o pedido; se faltar informação crítica, perguntar antes (marca, oferta, IDs de tracking).
2. Construir mobile-first, testar com Playwright (screenshots mobile + desktop), corrigir.
3. Reportar o que foi feito, o que foi testado e o que **depende do Eduardo** (IDs de pixel, domínio, textos, imagens).
4. Commits pequenos e descritivos. **Alterar e dar push direto na branch de produção (a `main`; a Vercel publica dela), sem abrir PR e sem branch paralela, exceto quando o Eduardo pedir o contrário** (ex.: "faz em branch", "abre um PR"). Não alterar páginas de um cliente ao trabalhar em outro.
   - Hoje o repo não tem `main`: a branch padrão/de produção é `claude/gallant-gates-i4o75u`. Se a `main` for criada, ela passa a valer.
5. Se algo for incerto (versão de API, política de plataforma), pesquisar na documentação oficial em vez de chutar.
