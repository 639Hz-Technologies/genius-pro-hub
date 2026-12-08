/* Genius Challenge scoreboard for Pro Hub (the Challenge tab).
 *
 * mountScoreboard(root, opts) renders into root and returns a cleanup function.
 *   opts.call(body)  -> Promise of the genius-challenge function's reply (throws {code})
 *   opts.userId      -> keys the unsaved-draft cache
 *   opts.invite      -> invite code from the course email link (new sign-ups need it)
 *   opts.day, opts.lang -> from the email link
 *   opts.onJoined()  -> called after a new sign-up joins (the page reloads into the full app)
 *
 * The same scoreboard as the autocaregenius.com version; numbers are saved server-side.
 */
export function mountScoreboard(root, opts) {
  opts = opts || {};
  root.classList.add('acg-gc'); // the styles in scoreboard.css are scoped to this class

  var TOTAL = 100;
  var REMIND_TIME = { en: '6 PM', es: '6 PM' };
  var GROUPS = [
    { id: 'outreach', items: [
      { k: 'doors_dealer', target: 'doors' },
      { k: 'doors_fleet', target: 'doors' },
      { k: 'doors_local', target: 'doors' },
      { k: 'calls', target: 'calls' },
      { k: 'messages', target: 'messages' },
      { k: 'followups', target: 'followups' }
    ]},
    { id: 'marketing', items: [
      { k: 'cards', target: 'cards' },
      { k: 'flyers', target: 'flyers' },
      { k: 'posts', target: 'posts' },
      { k: 'ad_spend', money: true },
      { k: 'ad_leads' }
    ]},
    { id: 'results', items: [
      { k: 'conversations', target: 'conversations' },
      { k: 'quotes' },
      { k: 'bookings' },
      { k: 'cars' },
      { k: 'revenue', money: true, target: 'revenue' },
      { k: 'reviews' },
      { k: 'referrals' },
      { k: 'rebooks' }
    ]}
  ];
  var TARGET_KEYS = ['doors', 'calls', 'messages', 'followups', 'cards', 'flyers', 'posts', 'conversations', 'revenue'];
  var HIT_KEYS = ['doors', 'calls', 'followups'];

  var W = {
    en: {
      brand: 'Auto Care Genius', title: 'The Genius Challenge', lang: 'Español',
      bizDefault: 'Your daily scoreboard. Do the work, count the work.',
      bizFor: 'Daily scoreboard for {BIZ}',
      day: 'Day {N} of 100', streak: '{N}-day streak', noStreak: 'Start your streak',
      tabToday: 'Today', tabProgress: 'Progress', tabTargets: 'Targets',
      dToday: 'Today', dYesterday: 'Yesterday', dLogged: '✓ Logged', dDue: 'Not logged',
      stDue: 'Day {N} isn\'t logged yet. Put in at least one number before {TIME} or we\'ll send you a reminder.',
      stDueY: 'Yesterday (Day {N}) never got logged. You can still add it today.',
      stDone: '✓ Day {N} is logged. You can update it until midnight.',
      stDoneY: '✓ Yesterday (Day {N}) is logged.',
      save: 'Save', saving: 'Saving…', saved: 'Saved. Stay genius.', unsaved: 'Not saved yet', savedAt: 'Saved {T}',
      needOne: 'Put in at least one number before you save.',
      saveErr: 'Couldn\'t save. Check your connection and try again.',
      outreach: 'Outreach', outreachHint: 'Knock, call, follow up. Every single day.',
      marketing: 'Marketing', marketingHint: 'Get your name in front of people.',
      results: 'Results', resultsHint: 'What the work turned into.',
      doors_dealer: ['Dealerships visited', 'Walked in, asked who handles recon'],
      doors_fleet: ['Fleets & commercial visited', 'Fleets, rentals, body shops, transport'],
      doors_local: ['Local businesses visited', 'Barbershops, offices, apartments, gyms'],
      calls: ['Calls made', 'Prospects, quotes, past customers'],
      messages: ['Texts, DMs & emails', 'Outreach messages sent'],
      followups: ['Follow-ups done', 'Open quotes and warm prospects'],
      cards: ['Business cards handed out', ''],
      flyers: ['Flyers out', 'Doors, windshields, counters'],
      posts: ['Social posts', 'Before/after, reels, stories'],
      ad_spend: ['Ad spend', 'Facebook, Instagram, Google'],
      ad_leads: ['Leads from ads', 'Calls, forms, DMs from ads'],
      conversations: ['Real conversations', 'With someone who can say yes'],
      quotes: ['Quotes given', ''],
      bookings: ['Jobs booked', ''],
      cars: ['Cars completed', ''],
      revenue: ['Revenue', 'Money from completed work'],
      reviews: ['Reviews asked for', ''],
      referrals: ['Referrals', 'New people they sent you'],
      rebooks: ['Rebooks', 'Next visit on the calendar'],
      doorsTotal: 'Doors (all types)', goal: 'goal {N}',
      pTotals: 'Challenge to date', pFunnel: 'Your funnel',
      pFunnelHint: 'Approaches = doors + calls + messages. Track your own numbers; there is no industry close rate.',
      approaches: 'Approaches', convRate: '{P}% became conversations', quoteRate: '{P}% got a quote', closeRate: '{P}% close rate',
      daysLogged: 'days logged', sDoors: 'doors knocked', sCalls: 'calls made', revenueTotal: 'revenue', avgTicket: 'avg ticket', perDay: 'per day logged',
      p100: 'Your 100 days', lMiss: 'Missed', lLog: 'Logged', lHit: 'Hit your outreach targets',
      pWeek: 'Last 7 days', wDay: 'Day', wDoors: 'Doors', wCalls: 'Calls', wConv: 'Conv.', wBook: 'Booked', wRev: 'Revenue',
      tTitle: 'Your daily targets',
      tHint: 'The numbers you commit to every day. A day counts as a hit when you reach your doors, calls and follow-ups targets.',
      tSave: 'Save targets', tReset: 'Use Genius defaults', tSaved: 'Targets saved',
      tNames: { doors: 'Doors (all types)', calls: 'Calls', messages: 'Texts, DMs & emails', followups: 'Follow-ups', cards: 'Business cards', flyers: 'Flyers', posts: 'Social posts', conversations: 'Real conversations', revenue: 'Revenue ($)' },
      sTitle: 'Your settings', sBiz: 'Business name', sBizPh: 'e.g. Genius Mobile Detailing',
      sRemind: 'Remind me at {TIME} when a day isn\'t logged (email, plus a text if you get Auto Care Genius texts).',
      sSave: 'Save settings', sSaved: 'Settings saved',
      privacy: 'Your numbers are saved to your Pro Hub account so your daily emails can show your progress. We never share them.',
      autoNote: 'Cars completed, revenue and jobs booked are filled in from your Pro Hub jobs, paid invoices and new appointments. Change them if they are off.',
      jInvite: 'The Genius Challenge is for detailers in the Auto Care Genius 100-day course. Open the "Log today\'s numbers" button in one of your course emails to join.',
      jCustomer: 'This is a customer account. The Genius Challenge is for detailers running their own business.',
      jConfirm: 'Confirm your email first (check your inbox for the Pro Hub email), then come back here.',
      noData: 'Log your first day on the Today tab.',
      jHint: '100 days of doing the work and counting it. It takes 30 seconds a day.',
      j1: 'Log your doors, calls, cards, flyers, ads and results every day.',
      j2: 'Watch your streak, your funnel and your real close rate grow.',
      j3: 'Miss a day and we\'ll remind you at {TIME} by email, and by text if you get Auto Care Genius texts.',
      jDay: 'Your emails are on Day {N}, so your scoreboard starts on Day {N} too.',
      jStart: 'Start the challenge', jStarting: 'Starting…',
      done: 'You finished the 100 days.', doneHint: 'Every number you logged is on the Progress tab. Now go knock on the next door.',
      loading: 'Loading your scoreboard…',
      errExpired: 'This page has been open a while. Refresh it to keep going.',
      errAuth: 'We couldn\'t confirm your account. Sign out and back in, then try again.',
      errNet: 'We couldn\'t reach your scoreboard. Check your connection and try again.',
      refresh: 'Refresh', retry: 'Try again'
    },
    es: {
      brand: 'Auto Care Genius', title: 'El Reto Genius', lang: 'English',
      bizDefault: 'Tu marcador diario. Haz el trabajo, cuenta el trabajo.',
      bizFor: 'Marcador diario de {BIZ}',
      day: 'Día {N} de 100', streak: 'Racha de {N} días', noStreak: 'Empieza tu racha',
      tabToday: 'Hoy', tabProgress: 'Progreso', tabTargets: 'Metas',
      dToday: 'Hoy', dYesterday: 'Ayer', dLogged: '✓ Anotado', dDue: 'Sin anotar',
      stDue: 'El Día {N} todavía no está anotado. Pon al menos un número antes de las {TIME} o te enviaremos un recordatorio.',
      stDueY: 'Ayer (Día {N}) no se anotó. Todavía puedes añadirlo hoy.',
      stDone: '✓ El Día {N} está anotado. Puedes cambiarlo hasta la medianoche.',
      stDoneY: '✓ Ayer (Día {N}) está anotado.',
      save: 'Guardar', saving: 'Guardando…', saved: 'Guardado. Stay genius.', unsaved: 'Sin guardar', savedAt: 'Guardado {T}',
      needOne: 'Pon al menos un número antes de guardar.',
      saveErr: 'No se pudo guardar. Revisa tu conexión e inténtalo otra vez.',
      outreach: 'Prospección', outreachHint: 'Toca puertas, llama, da seguimiento. Todos los días.',
      marketing: 'Mercadeo', marketingHint: 'Pon tu nombre frente a la gente.',
      results: 'Resultados', resultsHint: 'En qué se convirtió el trabajo.',
      doors_dealer: ['Dealers visitados', 'Entraste y preguntaste quién hace el recon'],
      doors_fleet: ['Flotas y comerciales visitados', 'Flotas, rent-a-car, hojalatería, transporte'],
      doors_local: ['Negocios locales visitados', 'Barberías, oficinas, apartamentos, gimnasios'],
      calls: ['Llamadas hechas', 'Prospectos, cotizaciones, clientes anteriores'],
      messages: ['Textos, DMs y emails', 'Mensajes de prospección enviados'],
      followups: ['Seguimientos hechos', 'Cotizaciones abiertas y prospectos tibios'],
      cards: ['Tarjetas de presentación entregadas', ''],
      flyers: ['Flyers repartidos', 'Puertas, parabrisas, mostradores'],
      posts: ['Publicaciones en redes', 'Antes/después, reels, stories'],
      ad_spend: ['Gasto en anuncios', 'Facebook, Instagram, Google'],
      ad_leads: ['Leads de anuncios', 'Llamadas, formularios, DMs de anuncios'],
      conversations: ['Conversaciones reales', 'Con alguien que puede decir que sí'],
      quotes: ['Cotizaciones dadas', ''],
      bookings: ['Trabajos agendados', ''],
      cars: ['Carros terminados', ''],
      revenue: ['Ventas', 'Dinero de trabajo terminado'],
      reviews: ['Reseñas pedidas', ''],
      referrals: ['Referidos', 'Gente nueva que te enviaron'],
      rebooks: ['Citas repetidas', 'Próxima visita en el calendario'],
      doorsTotal: 'Puertas (todas)', goal: 'meta {N}',
      pTotals: 'En lo que va del reto', pFunnel: 'Tu embudo',
      pFunnelHint: 'Acercamientos = puertas + llamadas + mensajes. Mide tus propios números; no existe una tasa de cierre de la industria.',
      approaches: 'Acercamientos', convRate: '{P}% llegaron a conversación', quoteRate: '{P}% recibieron cotización', closeRate: '{P}% de cierre',
      daysLogged: 'días anotados', sDoors: 'puertas tocadas', sCalls: 'llamadas', revenueTotal: 'en ventas', avgTicket: 'ticket promedio', perDay: 'por día anotado',
      p100: 'Tus 100 días', lMiss: 'Sin anotar', lLog: 'Anotado', lHit: 'Cumpliste tus metas de prospección',
      pWeek: 'Últimos 7 días', wDay: 'Día', wDoors: 'Puertas', wCalls: 'Llam.', wConv: 'Conv.', wBook: 'Agend.', wRev: 'Ventas',
      tTitle: 'Tus metas diarias',
      tHint: 'Los números a los que te comprometes cada día. Un día cuenta como cumplido cuando llegas a tus metas de puertas, llamadas y seguimientos.',
      tSave: 'Guardar metas', tReset: 'Usar metas Genius', tSaved: 'Metas guardadas',
      tNames: { doors: 'Puertas (todas)', calls: 'Llamadas', messages: 'Textos, DMs y emails', followups: 'Seguimientos', cards: 'Tarjetas', flyers: 'Flyers', posts: 'Publicaciones', conversations: 'Conversaciones reales', revenue: 'Ventas ($)' },
      sTitle: 'Tu configuración', sBiz: 'Nombre del negocio', sBizPh: 'ej. Genius Mobile Detailing',
      sRemind: 'Recuérdame a las {TIME} cuando un día no esté anotado (email, y un texto si recibes textos de Auto Care Genius).',
      sSave: 'Guardar configuración', sSaved: 'Configuración guardada',
      privacy: 'Tus números se guardan en tu cuenta de Pro Hub para que tus emails diarios muestren tu progreso. Nunca los compartimos.',
      autoNote: 'Carros terminados, ventas y trabajos agendados se llenan con tus trabajos, facturas pagadas y citas nuevas de Pro Hub. Cámbialos si no cuadran.',
      jInvite: 'El Reto Genius es para detalladores del curso de 100 días de Auto Care Genius. Abre el botón "Anotar mis números de hoy" en uno de tus emails del curso para unirte.',
      jCustomer: 'Esta es una cuenta de cliente. El Reto Genius es para detalladores con su propio negocio.',
      jConfirm: 'Primero confirma tu email (busca el email de Pro Hub en tu buzón) y luego regresa aquí.',
      noData: 'Anota tu primer día en la pestaña Hoy.',
      jHint: '100 días haciendo el trabajo y contándolo. Toma 30 segundos al día.',
      j1: 'Anota tus puertas, llamadas, tarjetas, flyers, anuncios y resultados todos los días.',
      j2: 'Mira crecer tu racha, tu embudo y tu tasa de cierre real.',
      j3: 'Si se te pasa un día, te lo recordamos a las {TIME} por email, y por texto si recibes textos de Auto Care Genius.',
      jDay: 'Tus emails van por el Día {N}, así que tu marcador empieza en el Día {N} también.',
      jStart: 'Empezar el reto', jStarting: 'Empezando…',
      done: 'Terminaste los 100 días.', doneHint: 'Cada número que anotaste está en la pestaña Progreso. Ahora ve y toca la próxima puerta.',
      loading: 'Cargando tu marcador…',
      errExpired: 'Esta página lleva rato abierta. Refréscala para seguir.',
      errAuth: 'No pudimos confirmar tu cuenta. Cierra sesión, vuelve a entrar e inténtalo otra vez.',
      errNet: 'No pudimos llegar a tu marcador. Revisa tu conexión e inténtalo otra vez.',
      refresh: 'Refrescar', retry: 'Intentar otra vez'
    }
  };

  // ---------------------------------------------------------------- setup
  var qs = new URLSearchParams(location.search);
  var DRAFT_KEY = 'acgGC.draft.' + (opts.userId || 'me');
  var INVITE = opts.invite || '';
  var LINK_DAY = parseInt(opts.day || qs.get('day'), 10);
  var LINK_LANG = opts.lang || qs.get('lang');
  var lang = LINK_LANG === 'es' || LINK_LANG === 'en' ? LINK_LANG : ((navigator.language || '').slice(0, 2) === 'es' ? 'es' : 'en');
  var tz = (function () { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { return ''; } })();
  var S = null;          // what the server sent back
  var drafts = readDrafts(); // unsaved numbers by date
  var sel = 'today';     // which day the Today tab is editing
  var tab = qs.get('tab') || 'today';
  var busy = false;

  function L() { return W[lang] || W.en; }
  function t(k, v) { var s = L()[k]; if (Array.isArray(s)) { s = s[0]; } return fmt(s, v); }
  function fmt(s, v) { return String(s == null ? '' : s).replace(/\{(\w+)\}/g, function (m, k) { return v && v[k] != null ? v[k] : m; }); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function addDays(iso, n) { var p = iso.split('-'); var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + n)); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
  function dayOf(iso) { return Math.round((Date.parse(iso + 'T00:00:00Z') - Date.parse(S.participant.start_date + 'T00:00:00Z')) / 864e5) + 1; }
  function money(n) { return '$' + Math.round(n).toLocaleString(lang === 'es' ? 'es-PR' : 'en-US'); }
  function num(n) { return Math.round(n).toLocaleString(lang === 'es' ? 'es-PR' : 'en-US'); }
  function pct(a, b) { return b ? Math.round(100 * a / b) : 0; }
  function doors(d) { return (d.doors_dealer || 0) + (d.doors_fleet || 0) + (d.doors_local || 0); }
  function val(d, k) { return k === 'doors' ? doors(d) : (d[k] || 0); }
  function some(d) { return !!d && Object.keys(d).some(function (k) { return d[k] > 0; }); }
  function targets() { return S.participant.targets; }
  function hit(d) { return some(d) && HIT_KEYS.every(function (k) { return !targets()[k] || val(d, k) >= targets()[k]; }); }
  function find(k) { for (var i = 0; i < GROUPS.length; i++) { for (var j = 0; j < GROUPS[i].items.length; j++) { if (GROUPS[i].items[j].k === k) { return GROUPS[i].items[j]; } } } return {}; }

  function readDrafts() { try { return JSON.parse(localStorage.getItem(DRAFT_KEY)) || {}; } catch (e) { return {}; } }
  function writeDrafts() { try { localStorage.setItem(DRAFT_KEY, JSON.stringify(drafts)); } catch (e) {} }

  // ---------------------------------------------------------------- API
  function call(action, extra) {
    return opts.call(Object.assign({ action: action, timezone: tz }, extra || {}));
  }
  function accept(state) {
    S = state;
    if (S.participant && S.participant.lang && !LINK_LANG) { lang = S.participant.lang; }
    // drop drafts the server already has, and anything older than yesterday
    Object.keys(drafts).forEach(function (d) { if (!S.today || d < addDays(S.today, -1)) { delete drafts[d]; } });
    writeDrafts();
  }

  // ---------------------------------------------------------------- screens
  function frame(headerExtra, body) {
    return '<div class="gc-top"><div class="gc-in">' +
      '<div class="gc-brandrow"><div><div class="gc-eyebrow">' + esc(t('brand')) + '</div><h1 class="gc-title">' + esc(t('title')) + '</h1></div>' +
      '<button class="gc-lang" type="button" data-act="lang">' + esc(t('lang')) + '</button></div>' +
      headerExtra + '</div></div>' + body + '<div class="gc-toast" role="status" aria-live="polite"></div>';
  }

  function renderLoading() {
    root.innerHTML = frame('<p class="gc-sub">' + esc(t('bizDefault')) + '</p>', '<div class="gc-center"><div class="gc-spin"></div>' + esc(t('loading')) + '</div>');
  }

  function renderError(code) {
    var msg = code === 'expired' ? t('errExpired') : code === 'auth' ? t('errAuth') : t('errNet');
    root.innerHTML = frame('<p class="gc-sub">' + esc(t('bizDefault')) + '</p>',
      '<div class="gc-wrap"><section class="gc-card"><p class="gc-hint" style="font-size:15px;color:#333">' + esc(msg) + '</p>' +
      '<div class="gc-actions"><button class="gc-btn" type="button" data-act="' + (code === 'expired' ? 'reload' : 'retry') + '">' +
      esc(code === 'expired' ? t('refresh') : t('retry')) + '</button></div></section></div>');
  }

  function renderJoin(blocked) {
    var startDay = LINK_DAY >= 1 && LINK_DAY <= TOTAL ? LINK_DAY : 1;
    var time = REMIND_TIME[lang];
    // who can't join yet, and why
    if (!blocked && S) {
      if (S.customerAccount) { blocked = 'jCustomer'; }
      else if (S.needsInvite && !INVITE) { blocked = 'jInvite'; }
      else if (S.needsInvite && S.confirmed === false) { blocked = 'jConfirm'; }
    }
    var pitch = '<ul class="gc-pitch"><li>' + esc(t('j1')) + '</li><li>' + esc(t('j2')) + '</li><li>' + esc(fmt(t('j3'), { TIME: time })) + '</li></ul>';
    if (blocked) {
      root.innerHTML = frame('<p class="gc-sub">' + esc(t('jHint')) + '</p>',
        '<div class="gc-wrap"><section class="gc-card">' + pitch +
        '<div class="gc-status">' + esc(t(blocked)) + '</div><p class="gc-note"></p></section></div>');
      return;
    }
    root.innerHTML = frame('<p class="gc-sub">' + esc(t('jHint')) + '</p>',
      '<div class="gc-wrap"><section class="gc-card">' + pitch +
      (startDay > 1 ? '<p class="gc-hint">' + esc(t('jDay', { N: startDay })) + '</p>' : '') +
      (S && S.needsInvite ? '<label class="gc-field"><span>' + esc(t('sBiz')) + '</span><input type="text" id="gc-biz" maxlength="80" autocomplete="organization" placeholder="' + esc(t('sBizPh')) + '"></label>' : '') +
      '<div class="gc-actions"><button class="gc-btn wide" type="button" data-act="join" data-day="' + startDay + '">' + esc(t('jStart')) + '</button></div>' +
      '<p class="gc-note">' + esc(t('privacy')) + '</p></section></div>');
  }

  function renderApp() {
    var p = S.participant, day = Math.min(TOTAL, S.day), st = S.stats;
    var head = '<p class="gc-sub">' + esc(p.business ? t('bizFor', { BIZ: p.business }) : t('bizDefault')) + '</p>' +
      '<div class="gc-daybar"><span class="gc-daynum">' + esc(t('day', { N: day })) + '</span><span class="gc-track"><i style="width:' + Math.max(2, day) + '%"></i></span>' +
      '<span class="gc-streak">' + (st.streak ? '🔥 ' + esc(t('streak', { N: st.streak })) : esc(t('noStreak'))) + '</span></div>' +
      '<nav class="gc-tabs" role="tablist">' +
      ['today', 'progress', 'targets'].map(function (x) {
        return '<button type="button" role="tab" data-tab="' + x + '" aria-selected="' + (tab === x) + '">' + esc(t('tab' + x.charAt(0).toUpperCase() + x.slice(1))) + '</button>';
      }).join('') + '</nav>';
    root.innerHTML = frame(head,
      '<div class="gc-wrap"><div data-pane="today"' + (tab === 'today' ? '' : ' hidden') + '></div><div data-pane="progress"' + (tab === 'progress' ? '' : ' hidden') + '></div><div data-pane="targets"' + (tab === 'targets' ? '' : ' hidden') + '></div></div>' +
      '<div class="gc-savebar"' + (tab === 'today' && S.day <= TOTAL ? '' : ' hidden') + '><div class="gc-in"><span class="gc-savemsg" id="gc-savemsg"></span><button class="gc-btn" type="button" data-act="save">' + esc(t('save')) + '</button></div></div>');
    if (tab === 'today') { renderToday(); }
    if (tab === 'progress') { renderProgress(); }
    if (tab === 'targets') { renderTargets(); }
    fitDock();
  }

  // ---------------------------------------------------------------- today
  function logFor(date) { for (var i = 0; i < S.logs.length; i++) { if (S.logs[i].log_date === date) { return S.logs[i]; } } return null; }
  function selDate() { return sel === 'yesterday' ? addDays(S.today, -1) : S.today; }
  function editing() {
    var d = selDate();
    if (!drafts[d]) {
      var l = logFor(d);
      drafts[d] = l ? Object.assign({}, l.numbers) : {};
      var a = !l && S.auto && S.auto[d];
      if (a) { ['cars', 'revenue', 'bookings'].forEach(function (k) { if (a[k] > 0) { drafts[d][k] = a[k]; } }); }
    }
    return drafts[d];
  }
  function isDirty() {
    var d = selDate(), l = logFor(d), cur = drafts[d] || {}, base = l ? l.numbers : {};
    var keys = Object.keys(cur).concat(Object.keys(base));
    return keys.some(function (k) { return (+cur[k] || 0) !== (+base[k] || 0); });
  }

  function renderToday() {
    var pane = root.querySelector('[data-pane=today]');
    if (S.day > TOTAL) {
      pane.innerHTML = '<section class="gc-card"><h2>' + esc(t('done')) + '</h2><p class="gc-hint">' + esc(t('doneHint')) + '</p></section>';
      return;
    }
    var yDay = S.day - 1, html = '';
    var tLog = logFor(S.today), yLog = yDay >= 1 ? logFor(addDays(S.today, -1)) : null;
    if (yDay >= 1) {
      html += '<div class="gc-days">' +
        dayBtn('today', t('dToday') + ' · ' + t('day', { N: S.day }).replace(/ (of|de) 100/, ''), tLog) +
        dayBtn('yesterday', t('dYesterday') + ' · ' + t('day', { N: yDay }).replace(/ (of|de) 100/, ''), yLog) + '</div>';
    } else { sel = 'today'; }
    var n = sel === 'today' ? S.day : yDay, logged = sel === 'today' ? tLog : yLog;
    var msg = logged ? (sel === 'today' ? t('stDone', { N: n }) : t('stDoneY', { N: n })) : (sel === 'today' ? t('stDue', { N: n, TIME: REMIND_TIME[lang] }) : t('stDueY', { N: n }));
    html += '<div class="gc-status' + (logged ? ' ok' : '') + '">' + esc(msg) + '</div>';
    var au = !logged && S.auto && S.auto[selDate()];
    if (au && (au.cars > 0 || au.revenue > 0 || au.bookings > 0)) { html += '<p class="gc-hint" style="margin:10px 2px 0">' + esc(t('autoNote')) + '</p>'; }

    var d = editing(), tg = targets();
    GROUPS.forEach(function (g) {
      html += '<section class="gc-card"><h2>' + esc(t(g.id)) + '</h2><p class="gc-hint">' + esc(t(g.id + 'Hint')) + '</p>';
      if (g.id === 'outreach') {
        html += '<div class="gc-row"><div class="gc-lbl"><b>' + esc(t('doorsTotal')) + ' · <span data-doors>' + doors(d) + '</span>' + (tg.doors ? ' / ' + tg.doors : '') + '</b>' +
          (tg.doors ? '<div class="gc-bar"><i data-doorsbar></i></div>' : '') + '</div></div>';
      }
      g.items.forEach(function (it) {
        var lab = L()[it.k], v = d[it.k] || 0;
        var goal = it.target && it.target !== 'doors' && tg[it.target] ? tg[it.target] : 0;
        var small = [lab[1], goal ? t('goal', { N: it.money ? money(goal) : goal }) : ''].filter(Boolean).join(' · ');
        html += '<div class="gc-row" data-k="' + it.k + '"><div class="gc-lbl"><b>' + esc(lab[0]) + '</b>' + (small ? '<small>' + esc(small) + '</small>' : '') +
          (goal ? '<div class="gc-bar"><i></i></div>' : '') + '</div>';
        html += it.money
          ? '<label class="gc-money"><input type="number" inputmode="decimal" min="0" step="1" placeholder="$0" value="' + (v || '') + '" aria-label="' + esc(lab[0]) + '"></label>'
          : '<div class="gc-step"><button type="button" class="minus" aria-label="−">−</button><input type="number" inputmode="numeric" min="0" value="' + v + '" aria-label="' + esc(lab[0]) + '"><button type="button" class="plus" aria-label="+">+</button></div>';
        html += '</div>';
      });
      html += '</section>';
    });
    html += '<p class="gc-note">' + esc(t('privacy')) + '</p>';
    pane.innerHTML = html;

    pane.querySelectorAll('.gc-row[data-k]').forEach(function (row) {
      var k = row.getAttribute('data-k'), input = row.querySelector('input'), isMoney = !!row.querySelector('.gc-money');
      function set(n, fromInput) {
        n = Math.max(0, Math.round((+n || 0) * 100) / 100);
        editing()[k] = n;
        if (!fromInput) { input.value = n || (isMoney ? '' : 0); }
        writeDrafts(); paintBars(); saveMsg();
      }
      var minus = row.querySelector('.minus'), plus = row.querySelector('.plus');
      if (minus) { minus.onclick = function () { set((+input.value || 0) - 1); }; }
      if (plus) { plus.onclick = function () { set((+input.value || 0) + 1); }; }
      input.addEventListener('input', function () { set(input.value, true); });
      input.addEventListener('focus', function () { if (input.value === '0') { input.select(); } });
    });
    paintBars(); saveMsg();
  }
  function dayBtn(which, label, log) {
    return '<button type="button" data-act="day" data-day="' + which + '" aria-pressed="' + (sel === which) + '"><b>' + esc(label) + '</b>' +
      '<small class="' + (log ? 'ok' : 'due') + '">' + esc(log ? t('dLogged') : t('dDue')) + '</small></button>';
  }
  function paintBars() {
    var d = editing(), tg = targets();
    root.querySelectorAll('[data-pane=today] .gc-row[data-k]').forEach(function (row) {
      var it = find(row.getAttribute('data-k')), bar = row.querySelector('.gc-bar i');
      if (!bar || !it.target || !tg[it.target]) { return; }
      var p = Math.min(100, 100 * val(d, it.target) / tg[it.target]);
      bar.style.width = p + '%'; bar.className = p >= 100 ? 'done' : '';
    });
    var sum = root.querySelector('[data-doors]'), db = root.querySelector('[data-doorsbar]');
    if (sum) { sum.textContent = doors(d); }
    if (db && tg.doors) { var p = Math.min(100, 100 * doors(d) / tg.doors); db.style.width = p + '%'; db.className = p >= 100 ? 'done' : ''; }
  }
  function saveMsg(text, isErr) {
    var el = document.getElementById('gc-savemsg');
    if (!el) { return; }
    if (text == null) {
      var l = logFor(selDate());
      text = isDirty() || !l ? t('unsaved') : t('savedAt', { T: clock(l.updated_at) });
    }
    el.textContent = text; el.className = 'gc-savemsg' + (isErr ? ' err' : '');
  }
  function clock(iso) {
    try { return new Date(iso).toLocaleTimeString(lang === 'es' ? 'es-PR' : 'en-US', { hour: 'numeric', minute: '2-digit' }); } catch (e) { return ''; }
  }

  // ---------------------------------------------------------------- progress
  function totals() {
    var T = { days: 0 };
    GROUPS.forEach(function (g) { g.items.forEach(function (it) { T[it.k] = 0; }); });
    S.logs.forEach(function (l) {
      if (!some(l.numbers)) { return; }
      T.days++;
      Object.keys(l.numbers).forEach(function (k) { if (k in T) { T[k] += +l.numbers[k] || 0; } });
    });
    T.doors = doors(T); T.approaches = T.doors + T.calls + T.messages;
    return T;
  }
  function stat(v, l) { return '<div class="gc-stat"><b>' + esc(v) + '</b><small>' + esc(l) + '</small></div>'; }
  function renderProgress() {
    var T = totals(), html = '';
    html += '<section class="gc-card"><h2>' + esc(t('pTotals')) + '</h2><div class="gc-stats">' +
      stat(num(T.days), t('daysLogged')) + stat(num(T.doors), t('sDoors')) + stat(num(T.calls), t('sCalls')) +
      stat(money(T.revenue), t('revenueTotal')) + stat(T.cars ? money(T.revenue / T.cars) : '–', t('avgTicket')) +
      stat(T.days ? money(T.revenue / T.days) : '–', t('perDay')) + '</div></section>';

    var steps = [[t('approaches'), T.approaches], [t('conversations'), T.conversations], [t('quotes'), T.quotes], [t('bookings'), T.bookings]];
    var max = Math.max(1, T.approaches, T.conversations);
    var rates = [t('convRate', { P: pct(T.conversations, T.approaches) }), t('quoteRate', { P: pct(T.quotes, T.conversations) }), t('closeRate', { P: pct(T.bookings, T.quotes) })];
    html += '<section class="gc-card"><h2>' + esc(t('pFunnel')) + '</h2><p class="gc-hint">' + esc(t('pFunnelHint')) + '</p><div class="gc-funnel">';
    steps.forEach(function (s, i) {
      html += '<div class="gc-f"><span>' + esc(s[0]) + '</span><div class="gc-fb"><i style="width:' + Math.max(s[1] ? 3 : 0, 100 * s[1] / max) + '%"></i><em>' + num(s[1]) + '</em></div></div>';
      if (i < rates.length) { html += '<div class="gc-rate">' + esc(rates[i]) + '</div>'; }
    });
    html += '</div></section>';

    html += '<section class="gc-card"><h2>' + esc(t('p100')) + '</h2><div class="gc-legend"><span class="l1">' + esc(t('lMiss')) + '</span><span class="l2">' + esc(t('lLog')) + '</span><span class="l3">' + esc(t('lHit')) + '</span></div><div class="gc-grid">';
    for (var n = 1; n <= TOTAL; n++) {
      var iso = addDays(S.participant.start_date, n - 1), l = logFor(iso), d = l ? l.numbers : null;
      var cls = hit(d) ? 'hit' : some(d) ? 'log' : n < S.day ? 'miss' : '';
      html += '<i class="' + cls + (n === S.day ? ' today' : '') + '" title="' + esc(t('day', { N: n })) + '"></i>';
    }
    html += '</div></section>';

    html += '<section class="gc-card"><h2>' + esc(t('pWeek')) + '</h2><table class="gc-week"><tr><th>' + esc(t('wDay')) + '</th><th>' + esc(t('wDoors')) + '</th><th>' + esc(t('wCalls')) + '</th><th>' + esc(t('wConv')) + '</th><th>' + esc(t('wBook')) + '</th><th>' + esc(t('wRev')) + '</th></tr>';
    for (var i = 0; i < 7; i++) {
      var di = addDays(S.today, -i), dn = dayOf(di), li = logFor(di), dd = li ? li.numbers : {};
      if (dn < 1) { break; }
      if (dn > TOTAL) { continue; }
      html += '<tr><td>' + dn + '</td><td>' + doors(dd) + '</td><td>' + (dd.calls || 0) + '</td><td>' + (dd.conversations || 0) + '</td><td>' + (dd.bookings || 0) + '</td><td>' + money(dd.revenue || 0) + '</td></tr>';
    }
    html += '</table>' + (T.days ? '' : '<p class="gc-note">' + esc(t('noData')) + '</p>') + '</section>';
    root.querySelector('[data-pane=progress]').innerHTML = html;
  }

  // ---------------------------------------------------------------- targets + settings
  function renderTargets() {
    var p = S.participant, tg = targets(), time = REMIND_TIME[lang];
    var html = '<section class="gc-card"><h2>' + esc(t('tTitle')) + '</h2><p class="gc-hint">' + esc(t('tHint')) + '</p>';
    TARGET_KEYS.forEach(function (k) {
      html += '<div class="gc-row"><div class="gc-lbl"><b>' + esc(L().tNames[k]) + '</b></div><label class="gc-money"><input type="number" inputmode="numeric" min="0" data-tk="' + k + '" value="' + (tg[k] || 0) + '" aria-label="' + esc(L().tNames[k]) + '"></label></div>';
    });
    html += '<div class="gc-actions" style="flex-direction:row;flex-wrap:wrap;padding-top:14px"><button class="gc-btn" type="button" data-act="targets">' + esc(t('tSave')) + '</button><button class="gc-btn ghost" type="button" data-act="defaults">' + esc(t('tReset')) + '</button></div></section>';
    html += '<section class="gc-card"><h2>' + esc(t('sTitle')) + '</h2>' +
      '<label class="gc-check"><input type="checkbox" id="gc-remind"' + (p.reminders ? ' checked' : '') + '><span>' + esc(fmt(t('sRemind'), { TIME: time })) + '</span></label>' +
      '<div class="gc-actions"><button class="gc-btn ghost" type="button" data-act="settings">' + esc(t('sSave')) + '</button></div></section>';
    root.querySelector('[data-pane=targets]').innerHTML = html;
  }

  // ---------------------------------------------------------------- actions
  function toast(msg) {
    var el = root.querySelector('.gc-toast'); if (!el) { return; }
    el.textContent = msg; el.classList.add('show');
    clearTimeout(toast.t); toast.t = setTimeout(function () { el.classList.remove('show'); }, 1800);
  }
  function fail(e) {
    var code = e && e.code;
    if (code === 'expired' || code === 'auth') { renderError(code); return true; }
    return false;
  }

  function onClick(ev) {
    var b = ev.target.closest('button'); if (!b || !root.contains(b)) { return; }
    var act = b.getAttribute('data-act'), tb = b.getAttribute('data-tab');
    if (tb) { tab = tb; renderApp(); if (root.getBoundingClientRect().top < 0) { root.scrollIntoView({ block: 'start' }); } return; }
    if (act === 'lang') {
      lang = lang === 'es' ? 'en' : 'es';
      if (S && S.joined) { call('settings', { lang: lang }).catch(function () {}); S.participant.lang = lang; renderApp(); }
      else if (S) { renderJoin(); } else { renderLoading(); }
      return;
    }
    if (act === 'reload') { location.reload(); return; }
    if (act === 'retry') { start(); return; }
    if (act === 'day') { sel = b.getAttribute('data-day'); renderToday(); root.querySelectorAll('[data-act=day]').forEach(function (x) { x.setAttribute('aria-pressed', x === b); }); return; }
    if (busy) { return; }

    if (act === 'join') {
      busy = true; b.disabled = true; b.textContent = t('jStarting');
      var bizEl = document.getElementById('gc-biz');
      var wasNew = !!(S && S.needsInvite);
      call('join', { lang: lang, business: bizEl ? bizEl.value : '', day: +b.getAttribute('data-day') || 1, invite: INVITE })
        .then(function (s) {
          if (wasNew && opts.onJoined) { opts.onJoined(); return; } // approved just now: reload into the full app
          accept(s); tab = 'today'; renderApp();
        })
        .catch(function (e) {
          var c = e && e.code;
          if (c === 'invite') { renderJoin('jInvite'); return; }
          if (c === 'unconfirmed') { renderJoin('jConfirm'); return; }
          if (c === 'customer_account') { renderJoin('jCustomer'); return; }
          if (!fail(e)) { b.disabled = false; b.textContent = t('jStart'); toast(t('errNet')); }
        })
        .then(function () { busy = false; });
      return;
    }
    if (act === 'save') {
      var nums = editing();
      if (!some(nums)) { saveMsg(t('needOne'), true); return; }
      busy = true; b.disabled = true; saveMsg(t('saving'));
      var date = selDate();
      call('save', { date: date, numbers: nums })
        .then(function (s) { delete drafts[date]; accept(s); renderApp(); toast(t('saved')); })
        .catch(function (e) {
          if (fail(e)) { return; }
          b.disabled = false;
          saveMsg(e && e.code === 'empty' ? t('needOne') : t('saveErr'), true);
        })
        .then(function () { busy = false; var sb = root.querySelector('[data-act=save]'); if (sb) { sb.disabled = false; } });
      return;
    }
    if (act === 'targets' || act === 'defaults') {
      var tg = {};
      if (act === 'defaults') { tg = Object.assign({}, S.defaults); }
      else { root.querySelectorAll('[data-tk]').forEach(function (i) { tg[i.getAttribute('data-tk')] = Math.max(0, +i.value || 0); }); }
      busy = true;
      call('targets', { targets: tg })
        .then(function (s) { accept(s); renderApp(); toast(t('tSaved')); })
        .catch(function (e) { if (!fail(e)) { toast(t('saveErr')); } })
        .then(function () { busy = false; });
      return;
    }
    if (act === 'settings') {
      busy = true;
      call('settings', { reminders: document.getElementById('gc-remind').checked })
        .then(function (s) { accept(s); renderApp(); toast(t('sSaved')); })
        .catch(function (e) { if (!fail(e)) { toast(t('saveErr')); } })
        .then(function () { busy = false; });
    }
  }

  function onBeforeUnload(e) {
    if (S && S.joined && tab === 'today' && isDirty()) { e.preventDefault(); e.returnValue = ''; }
  }

  // keep the save bar above the store's mobile dock
  function fitDock() {
    var dock = document.querySelector('[data-gc-dock]'), h = 0;
    if (dock && getComputedStyle(dock).display !== 'none' && getComputedStyle(dock).position === 'fixed') { h = dock.offsetHeight; }
    root.style.setProperty('--gc-dock', h + 'px');
  }

  function start() {
    renderLoading();
    call('load')
      .then(function (s) { accept(s); if (s.joined) { renderApp(); } else { renderJoin(); } })
      .catch(function (e) { renderError(e && e.code); });
  }
  root.addEventListener('click', onClick);
  window.addEventListener('beforeunload', onBeforeUnload);
  window.addEventListener('resize', fitDock);
  start();
  return function cleanup() {
    root.removeEventListener('click', onClick);
    window.removeEventListener('beforeunload', onBeforeUnload);
    window.removeEventListener('resize', fitDock);
    root.innerHTML = '';
    root.classList.remove('acg-gc');
  };
}
