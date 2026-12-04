/* Meta Pixel: stub imediato (eventos entram na fila) e fbevents.js carregado só depois do load, sem bloquear o LCP. */
(function (w, d) {
  'use strict';
  var PIXEL_ID = '2180723985697542';
  if (w.fbq) return;
  var n = (w.fbq = function () {
    n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
  });
  if (!w._fbq) w._fbq = n;
  n.push = n;
  n.loaded = true;
  n.version = '2.0';
  n.queue = [];

  // Todo evento tem o seu event_id (dedup Pixel x CAPI). Exposto em window.ODR para o app.js e o payload do lead.
  var uuid = function () {
    return w.crypto && w.crypto.randomUUID ? w.crypto.randomUUID() : 'e' + Date.now() + Math.random().toString(16).slice(2);
  };
  var pageViewId = uuid();
  w.ODR = { uuid: uuid, pageViewId: pageViewId };

  w.fbq('init', PIXEL_ID);
  w.fbq('track', 'PageView', {}, { eventID: pageViewId });
  (w.dataLayer = w.dataLayer || []).push({ event: 'page_view', event_id: pageViewId });

  function load() {
    var s = d.createElement('script');
    s.async = true;
    s.src = 'https://connect.facebook.net/en_US/fbevents.js';
    d.head.appendChild(s);
  }
  function later() {
    if ('requestIdleCallback' in w) w.requestIdleCallback(load, { timeout: 2500 });
    else setTimeout(load, 1500);
  }
  if (d.readyState === 'complete') later();
  else w.addEventListener('load', later);
})(window, document);
