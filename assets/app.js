(function () {
  "use strict";
  // Если сайт открыли по http, переходим на https (хостинг за прокси не всегда делает это сам)
  if (location.protocol === "http:" && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) { location.replace("https://" + location.host + location.pathname + location.search + location.hash); return; }

  var $ = function (id) { return document.getElementById(id); };

  // Кнопка «Отключить анимацию»: выбор запоминается в этом браузере
  (function () {
    var KEY = "bp-no-anim", btn = document.getElementById("animToggle"), off = false;
    try { off = localStorage.getItem(KEY) === "1"; } catch (e) {}
    // агентство может решить само: снег всегда (кнопку убираем) или без снега
    // Снег включает или выключает агентство галочкой в кабинете; кнопки для клиента больше нет
    if (btn) btn.hidden = true;
    off = false;
    window.bpSnowMode = function (mode) {
      off = mode === "off";
      document.documentElement.classList.toggle("no-snow", off);
      apply(); if (btn) btn.hidden = true;
    };
    function apply() {
      document.documentElement.classList.toggle("no-anim", off);
      if (!btn) return;
      btn.setAttribute("aria-pressed", off ? "true" : "false");
      var t = off ? "Включить анимацию" : "Отключить анимацию";
      btn.querySelector("span").textContent = t; btn.title = t + " снега"; btn.setAttribute("aria-label", t);
    }
    apply();
    if (btn) btn.addEventListener("click", function () { off = !off; try { localStorage.setItem(KEY, off ? "1" : "0"); } catch (e) {} apply(); });
  })();
  var MONTHS = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
  var MONTHS_GEN = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
  var DOW_FULL = ["воскресенье", "понедельник", "вторник", "среда", "четверг", "пятница", "суббота"];
  var WHO_ART = { santa: ["i-santa"], duo: ["i-santa", "i-maiden"], trio: ["i-santa", "i-maiden", "i-snowman"], party: ["i-party"], hero: ["i-hero"], pair: ["i-party", "i-hero"] };
  var PROG_ICON = { gift: "i-giftbig", tree: "i-tree", ball: "i-ball", cake: "i-add-cake", balloon: "i-add-balloon", star: "i-add-star", music: "i-add-music" };
  // Библиотека иконок для доп. услуг: все в одном линейном стиле
  var ADDON_ICONS = ["sack", "camera", "letter", "bubbles", "candy", "cake", "balloon", "music", "snowflake", "car", "star", "video", "gift"];

  var cfg = null;
  var slug = "demo";
  var q = new URLSearchParams(location.search).get("a");
  var state = { step: 1, occasion: null, character: null, program: null, kids: 1, date: null, time: null, addons: {}, zone: null, month: 0, children: [{ name: "", age: "" }], age: "", pick: false, answers: {} };
  var PHOTO_RE = /^uploads\/chars\/[a-z0-9-]+\.(webp|png|jpe?g)$/;
  var months = [];

  /* ---------- утилиты ---------- */
  function rub(n) { return Math.round(n).toLocaleString("ru-RU") + " ₽"; }
  function round100(n) { return Math.round(n / 100) * 100; }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function iso(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function parse(s) { var p = s.split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function minutes(t) { var p = t.split(":"); return +p[0] * 60 + +p[1]; }
  function hhmm(m) { return pad(Math.floor(m / 60) % 24) + ":" + pad(m % 60); }
  function human(s) { var d = parse(s); return d.getDate() + " " + MONTHS_GEN[d.getMonth()] + ", " + DOW_FULL[d.getDay()]; }
  function short(s) { var d = parse(s); return d.getDate() + " " + MONTHS_GEN[d.getMonth()]; }
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function icon(id) { return '<svg viewBox="0 0 64 64" aria-hidden="true"><use href="#' + id + '"/></svg>'; }
  function find(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
  /* ---------- поводы: у каждого свои персонажи, программы и дни ---------- */
  function occList() { return (cfg && cfg.occasions) || []; }
  function curOcc() { return find(occList(), state.occasion); }
  function mdNum(md) { var m = /^(\d{2})\.(\d{2})$/.exec(md || ""); return m ? +m[2] * 100 + +m[1] : 0; }
  function occHasDate(oc, date) {
    if (!oc) return true;
    var f = mdNum(oc.from), t = mdNum(oc.to); if (!f || !t) return true;
    var x = +date.slice(5, 7) * 100 + +date.slice(8, 10);
    return f <= t ? x >= f && x <= t : x >= f || x <= t;
  }
  function addonsNow() { var oc = curOcc(); if (oc && oc.noAddons) return []; return cfg.addons.filter(function (a) { return !oc || !oc.addons || !oc.addons.length || oc.addons.indexOf(a.id) > -1; }); }
  function hasPrice(c, p) { return !!(cfg.prices[c] && cfg.prices[c][p] != null); }
  // персонажи и программы, которые можно выбрать сейчас
  function chars() { var oc = curOcc(); return cfg.characters.filter(function (c) { return !oc || oc.chars.indexOf(c.id) > -1; }); }
  // возраст ребёнка и ограничения программы: «от 6 лет», «3–7 лет», «до 7 лет»
  function ageText(p) {
    var f = +p.ageFrom || 0, t = +p.ageTo || 0;
    if (f && t) return f === t ? f + " " + plural(f, "год", "года", "лет") : f + "–" + t + " " + plural(t, "год", "года", "лет");
    if (f) return "от " + f + " " + plural(f, "года", "лет", "лет");
    if (t) return "до " + t + " " + plural(t, "года", "лет", "лет");
    return "";
  }
  function ageOk(p) { if (state.age === "" || !p) return true; var a = +state.age; return !((+p.ageFrom && a < +p.ageFrom) || (+p.ageTo && a > +p.ageTo)); }
  // Возраст спрашиваем, только если в этом поводе у программ задан возраст
  function askAgeNow() { return !!cfg.askAge && progsAll().some(function (p) { return +p.ageFrom || +p.ageTo; }); }
  function progsAll() { var oc = curOcc(); return cfg.programs.filter(function (p) { return !oc || oc.progs.indexOf(p.id) > -1; }); }
  function pickOn() { return !!(cfg.pickHelp && cfg.pickHelp.on); }
  // Доплата за детей: none | extra | unit (старый staff — правило, см. kidsRules)
  function kidsMode() { var m = cfg.kids.mode; return ["none", "extra", "unit"].indexOf(m) > -1 ? m : m === "staff" ? "none" : "extra"; }
  // Что добавляется от количества детей: [{title, from, per, qty, price, team}]
  function kidsRules() {
    var k = cfg.kids;
    if (k.mode === "staff" && !(k.rules && k.rules.length)) { var per = Math.max(1, +k.staffPer || 10); return [{ title: "Аниматор", from: per + 1, per: per, qty: 1, price: +k.staffPrice || 0, team: true }]; }
    return k.rules || [];
  }
  function ruleCount(r, n) { var from = Math.max(1, +r.from || 1); if (n < from) return 0; return ((+r.per > 0 ? 1 + Math.floor((n - from) / r.per) : 1)) * Math.max(1, +r.qty || 1); }
  function kidsExtras() { return state.pick ? [] : kidsRules().map(function (r) { return { t: r.title, n: ruleCount(r, state.kids), price: +r.price || 0, team: !!r.team }; }).filter(function (e) { return e.n; }); }
  function kidsOver() { return Math.max(0, state.kids - (+cfg.kids.included || 0)); }
  function staffExtra() { return kidsExtras().reduce(function (a, e) { return a + (e.team ? e.n : 0); }, 0); }
  function teamsNeeded() { return state.pick ? 1 : 1 + staffExtra(); }
  function kidsLabel() { var l = String(cfg.kids.label || "").trim(); return l ? l.charAt(0).toUpperCase() + l.slice(1) : ""; }
  function kidsCount(n) { var L = kidsLabel(); return L ? L + ": " + n : n + " " + plural(n, "ребёнок", "ребёнка", "детей"); }
  function money(pr) { return !pr ? "—" : pr.pick ? "уточним" : rub(pr.total); }
  function progsFor(cid) { var oc = curOcc(); return cfg.programs.filter(function (p) { return (!oc || oc.progs.indexOf(p.id) > -1) && hasPrice(cid, p.id); }); }
  // есть ли у повода хоть один день, на который ещё можно записаться
  function occOpen(oc) {
    var d = parse(cfg.season.start), end = parse(cfg.season.end), t = today();
    if (d < t) d = t;
    for (; d <= end; d.setDate(d.getDate() + 1)) if (occHasDate(oc, iso(d))) return true;
    return false;
  }
  function plural(n, a, b, c) { var n10 = n % 10, n100 = n % 100; if (n10 === 1 && n100 !== 11) return a; if (n10 >= 2 && n10 <= 4 && (n100 < 10 || n100 >= 20)) return b; return c; }
  function hash(str) { var h = 2166136261; for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return (h >>> 0) / 4294967295; }
  // «Сейчас» по часовому поясу агентства, а не по часам телефона клиента
  function agencyNow() {
    var d = new Date(), tz = cfg && cfg.timezone || "Europe/Moscow";
    try {
      var p = {}; new Intl.DateTimeFormat("en-GB", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
        .formatToParts(d).forEach(function (x) { p[x.type] = x.value; });
      return { date: p.year + "-" + p.month + "-" + p.day, min: (+p.hour % 24) * 60 + +p.minute };
    } catch (e) { return { date: iso(d), min: d.getHours() * 60 + d.getMinutes() }; }
  }
  function today() { return parse(agencyNow().date); }

  /* ---------- цены ---------- */
  function dateRule(date) {
    for (var i = 0; i < cfg.dateRules.length; i++) { var r = cfg.dateRules[i]; if (date >= r.from && date <= r.to) return r; }
    return { mult: 1, label: "" };
  }
  function multFor(date, time) {
    var r = dateRule(date), m = r.mult, label = r.label;
    if (time) (cfg.timeRules || []).forEach(function (t) {
      if (t.date === date && minutes(time) >= minutes(t.after) && t.mult > m) { m = t.mult; label = t.label; }
    });
    return { mult: m, label: label };
  }
  function promoActive() { return cfg.promo && cfg.promo.percent && iso(today()) <= cfg.promo.until; }

  // Наценка за спрос: чем меньше свободных составов (пар, трио) на это время, тем дороже
  // сколько выездов работает в этот день и час: обычное число или исключение на день (как cap_at на сервере)
  function capAt(date, time) {
    var n = +cfg.pairs || 1, m = minutes(time);
    ((cfg.capDays || {})[date] || []).forEach(function (r) { if (minutes(r.from) <= m) n = +r.pairs; });
    return n;
  }
  function surgeFor(free, cap) {
    var share = free / Math.max(1, cap || cfg.pairs), best = { plus: 0, label: "" };
    (cfg.demandPricing || []).forEach(function (r) { if (share <= r.freeShareAtMost && r.plus > best.plus) best = r; });
    return best;
  }
  function slotOf(date, time) { var l = slotsFor(date); for (var i = 0; i < l.length; i++) if (l[i].time === time) return l[i]; return null; }
  // Загрузка дня: доля занятых составов по всем часам
  function dayLoad(date) {
    var l = slotsFor(date), busy = 0;
    var total = 0;
    l.forEach(function (s) { busy += s.cap - s.free; total += s.cap; });
    return total ? busy / total : 1;
  }
  function loadLevel(load) { return load < 0.4 ? 1 : load < 0.7 ? 2 : 3; }

  function calc(date, time) {
    if (state.pick) return { total: 0, lines: [["Подбор программы: стоимость уточнит " + (solo() ? "исполнитель" : "менеджер"), 0]], mult: 1, label: "", surge: { plus: 0, label: "" }, pick: true };
    var base = cfg.prices[state.character] && cfg.prices[state.character][state.program];
    if (base == null) return null;
    var m = date ? multFor(date, time) : { mult: 1, label: "" };
    var prog = find(cfg.programs, state.program);
    var lines = [];
    var program = round100(base * m.mult);
    lines.push([find(cfg.characters, state.character).title + ", " + prog.minutes + " мин" + (m.mult !== 1 ? " (" + m.label.toLowerCase() + ")" : ""), program]);
    var surge = { plus: 0, label: "" };
    if (date && time) { var sl = slotOf(date, time); if (sl) surge = surgeFor(sl.free, sl.cap); }
    else if (date) { // без выбранного времени показываем цену самого дешёвого свободного часа
      var min = null; slotsFor(date).forEach(function (sl) { if (sl.free > 0) { var g = surgeFor(sl.free, sl.cap); if (!min || g.plus < min.plus) min = g; } });
      if (min) surge = min;
    }
    if (surge.plus) lines.push(["Наценка за спрос +" + Math.round(surge.plus * 100) + "%", round100(program * surge.plus)]);
    var mode = kidsMode(), extra = kidsOver();
    if ((mode === "extra" || mode === "unit") && extra && +cfg.kids.extraPrice > 0)
      lines.push([(kidsLabel() ? kidsLabel() + " сверх " + cfg.kids.included + ": " + extra : "Ещё " + extra + " " + plural(extra, "ребёнок", "ребёнка", "детей") + " сверх " + cfg.kids.included) + (mode === "unit" && +cfg.kids.extraMinutes ? ", +" + extra * cfg.kids.extraMinutes + " мин" : ""), extra * cfg.kids.extraPrice]);
    kidsExtras().forEach(function (e) { lines.push(["Ещё: " + e.t.toLowerCase() + (e.n > 1 ? " × " + e.n : "") + " (" + kidsCount(state.kids) + ")", e.n * e.price]); });
    if (promoActive()) lines.push(["Скидка за раннее бронирование −" + cfg.promo.percent + "%", -round100(program * cfg.promo.percent / 100)]);
    addonsNow().forEach(function (a) { if (state.addons[a.id]) lines.push([a.title, a.price]); });
    var z = find(cfg.zones, state.zone);
    if (z && z.price) lines.push(["Выезд: " + z.title.toLowerCase(), z.price]);
    return { total: lines.reduce(function (s, l) { return s + l[1]; }, 0), lines: lines, mult: m.mult, label: m.label, surge: surge };
  }

  /* ---------- слоты (в демо занятость условная) ---------- */
  function freeAt(date, time) {
    var cap = capAt(date, time);
    if (cfg.occupancy) return Math.max(0, cap - ((cfg.occupancy[date] || {})[time] || 0));
    var m = multFor(date, time).mult, p = Math.min(0.92, 0.1 + 0.32 * (m - 1)), free = 0; // демо: условная занятость
    for (var k = 0; k < cap; k++) if (hash(slug + date + time + k) > p) free++;
    return free;
  }
  function span() {
    var prog = find(cfg.programs, state.program);
    var mins = state.pick ? (+(cfg.pickHelp || {}).minutes || 60) : (prog ? prog.minutes : 30);
    if (!state.pick && kidsMode() === "unit") mins += kidsOver() * (+cfg.kids.extraMinutes || 0);
    return Math.max(1, Math.ceil((mins + (cfg.travelMinutes == null ? 30 : +cfg.travelMinutes)) / 60));
  }
  function slotsFor(date) {
    var from = minutes(cfg.hours.from), to = minutes(cfg.hours.to);
    if (cfg.hours.lastDay && cfg.hours.lastDay.date === date) to = minutes(cfg.hours.lastDay.to);
    var list = [], sp = span(), need = teamsNeeded();
    // сегодня показываем только часы, до которых осталось не меньше leadHours
    var lead = cfg.leadHours == null ? 3 : +cfg.leadHours, now = agencyNow(), earliest = -1;
    if (date < now.date) return [];
    // минуты от начала этого дня, раньше которых записаться уже нельзя (работает и для запаса больше суток)
    earliest = now.min + lead * 60 - Math.round((parse(date) - parse(now.date)) / 864e5) * 1440;
    for (var t = from; t <= to; t += 60) {
      if (t < earliest) continue;
      var free = freeAt(date, hhmm(t));
      if (free < need) free = 0;   // на много детей нужно несколько аниматоров сразу
      // визит вместе с дорогой может занять несколько часов: все они должны быть свободны
      for (var i = 1; i < sp && free > 0; i++) if (t + i * 60 <= to && freeAt(date, hhmm(t + i * 60)) < need) free = 0;
      list.push({ time: hhmm(t), end: hhmm(t + 60), free: free, cap: capAt(date, hhmm(t)) });
    }
    return list;
  }
  function dayFree(date) { return slotsFor(date).some(function (s) { return s.free > 0; }); }

  // Логотип смотрится аккуратно, что бы ни загрузили: фото — круглой аватаркой без белой рамки,
  // прозрачный тёмный знак — на светлой подложке (иначе пропадёт на тёмном фоне), светлый или непрозрачный — как есть
  function fitLogo(img) {
    var w = img.naturalWidth, h = img.naturalHeight; if (!w || !h) return;
    var kind = "plain";
    try {
      var c = document.createElement("canvas"), n = 32; c.width = n; c.height = n;
      var x = c.getContext("2d"); x.drawImage(img, 0, 0, n, n);
      var d = x.getImageData(0, 0, n, n).data, clear = 0, lumSum = 0, solid = 0;
      for (var i = 0; i < d.length; i += 4) { if (d[i + 3] < 200) clear++; else { solid++; lumSum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; } }
      var transparent = clear > n * n * 0.08, lum = solid ? lumSum / solid / 255 : 1;
      if (!transparent) kind = w / h > 0.75 && w / h < 1.34 ? "avatar" : "tile";
      else kind = lum < 0.45 ? "plate" : "plain";
    } catch (e) { kind = "plate"; }
    img.classList.add("logo-" + kind);
  }

  /* ---------- отрисовка ---------- */
  function renderStatic() {
    document.title = cfg.name + " — онлайн-запись";
    document.querySelectorAll(".js-name").forEach(function (n) { n.textContent = cfg.name; });
    document.querySelectorAll(".logo-name").forEach(function (n) { n.classList.toggle("is-long", (cfg.name || "").length > 28); n.title = cfg.name; });
    if (cfg.phone) document.querySelectorAll(".js-phone").forEach(function (a) { a.querySelector("span").textContent = cfg.phone; a.href = "tel:" + cfg.phone.replace(/[^\d+]/g, ""); a.hidden = false; });
    // свой логотип агентства вместо снежинки
    if (/^uploads\/logos\/[a-z0-9-]+\.(webp|png|jpe?g)$/.test(cfg.logo || "")) document.querySelectorAll(".logo-mark").forEach(function (svg) {
      var img = document.createElement("img"); img.className = "logo-img"; img.alt = ""; img.onload = function () { fitLogo(img); }; img.src = cfg.logo; svg.replaceWith(img);
    });
    // логотип — ссылка на сайт или соцсеть агентства, если оно её указало
    if (/^https:\/\/[^\s<>"]+$/.test(cfg.logoLink || "")) document.querySelectorAll(".logo").forEach(function (l) {
      var a = document.createElement("a"); a.className = l.className + " logo-link"; a.href = cfg.logoLink; a.target = "_blank"; a.rel = "noopener noreferrer";
      while (l.firstChild) a.appendChild(l.firstChild); l.replaceWith(a);
    });
    // своя картинка первого экрана; наш Дед Мороз тогда не нужен
    var IMG_RE = /^uploads\/heroes\/[a-z0-9-]+\.(webp|png|jpe?g)$/, dz = cfg.design || {};
    // фон и персонаж первого экрана ставит applyTheme: они зависят от повода
    if (dz.personOff) $("heroSanta").hidden = true;
    // картинка в баннере
    var bimg = document.querySelector(".banner-img");
    if (bimg && dz.bannerImgOff) bimg.hidden = true;   // сама картинка баннера ставится в applyTheme: у повода может быть своя
    $("demoNote").hidden = !cfg.demo;
    var qs = "?a=" + encodeURIComponent(slug);
    var policy = cfg.legal && /^https:\/\//.test(cfg.legal.policyUrl || "") ? cfg.legal.policyUrl : "privacy" + qs;
    $("consentLink").href = "consent" + qs; $("privacyLink").href = policy;
    document.querySelectorAll(".js-consent").forEach(function (a) { a.href = "consent" + qs; });
    document.querySelectorAll(".js-privacy").forEach(function (a) { a.href = policy; });
    // заголовки и подписи, которые агентство поменяло в кабинете
    var T = cfg.texts || {};
    Object.keys(TEXT_IDS).forEach(function (k) { if (T[k] && $(TEXT_IDS[k])) $(TEXT_IDS[k]).textContent = T[k]; });
    $("tHeroLead").classList.toggle("is-long", $("tHeroLead").textContent.length > 140);
    // подпись у кнопки «Заказать» и в окне после заявки
    $("confirmNote").textContent = $("sumNote").textContent = T.confirmNote || ""; $("confirmNote").hidden = !T.confirmNote;
    renderQuestions();
    applyTheme();
    renderPortfolio();
    renderGuide();
  }
  // Оформление под повод: зимнее (снег, зимний фон, Дед Мороз) или праздничное на весь год.
  // Свои картинки агентства не трогаем; стандартные тексты меняются, только если агентство не задало свои.
  // оформление повода: зимнее, день рождения, выпускной, весна, хэллоуин или классическое без привязки
  var THEMES = ["classic", "winter", "birthday", "graduation", "spring", "halloween"];
  function themeNow() {
    var l = occList(); if (!l.length) return "winter";
    var oc = curOcc(); if (!oc) return "classic";
    return THEMES.indexOf(oc.theme) > -1 ? oc.theme : oc.winter ? "winter" : "birthday";
  }
  function isWinter() { return themeNow() === "winter"; }
  function applyTheme() {
    var w = isWinter(), dz = cfg.design || {}, T = cfg.texts || {}, hero = $("hero"), person = $("heroSanta");
    var IMG_RE = /^uploads\/heroes\/[a-z0-9-]+\.(webp|png|jpe?g)$/;
    // картинки: свои у повода → общие из «Оформления» → стандартные по оформлению повода
    var oc = curOcc() || {}, pick = function (k) { return IMG_RE.test(oc[k] || "") ? oc[k] : IMG_RE.test(cfg[k] || "") ? cfg[k] : ""; };
    var bgImg = pick("heroImage"), personImg = pick("heroPerson"), bannerImg = pick("bannerImage");
    hero.classList.toggle("custom", !!bgImg); hero.style.backgroundImage = bgImg ? "url(" + bgImg + ")" : "";
    var ownPerson = !!personImg;
    person.classList.toggle("own", ownPerson);
    person.hidden = !!(dz.personOff || oc.personOff);
    var bimg = document.querySelector(".banner-img");
    if (bimg && !dz.bannerImgOff) bimg.src = bannerImg || "assets/img/girl.webp";
    // фон баннера: свой → общий → по оформлению повода (как у первого экрана)
    var ban = $("banner"), banBg = pick("bannerBg");
    ban.classList.toggle("custom", !!banBg); ban.style.backgroundImage = banBg ? "url(" + banBg + ")" : "";
    var th = themeNow();
    THEMES.forEach(function (t) { hero.classList.toggle("theme-" + t, t === th); $("banner").classList.toggle("theme-" + t, t === th && !!occList().length); });
    // анимация первого экрана (снег, конфетти, звёзды…): у поводов — своя галочка, без поводов — общая настройка
    if (window.bpSnowMode) window.bpSnowMode(occList().length ? (oc.fxOff ? "off" : "on") : dz.snow);
    if (ownPerson) { person.src = personImg; person.classList.remove("girl"); }
    else if (th === "winter" || th === "birthday") { person.src = th === "winter" ? "assets/img/santa.webp" : "assets/img/girl.webp"; person.classList.toggle("girl", th === "birthday"); }
    // у остальных оформлений своего персонажа нет: справа пусто, пока агентство не загрузит своё фото
    person.classList.toggle("is-none", !ownPerson && th !== "winter" && th !== "birthday");
    if (!T.heroTitle) $("tHeroTitle").textContent = w ? "Дед Мороз" : "Праздник";
    $("childHint").textContent = w ? "Дед Мороз обратится к детям по именам" : "Аниматор обратится к детям по именам";
    var hl = ($("tHeroTitle").textContent + $("tHeroAccent").textContent).length;
    hero.querySelector("h1").classList.toggle("is-long", hl > 32 && hl <= 60);
    hero.querySelector("h1").classList.toggle("is-xlong", hl > 60);
    renderBanner(w);
  }
  // Баннер внизу: текст, кнопку и ссылку агентство задаёт в кабинете; без заголовка баннера нет
  function renderBanner(w) {
    // в демо баннер ведёт на главную сервиса; у агентств — их текст и ссылка (или баннера нет)
    // у повода может быть свой баннер: его заголовок и текст, кнопка и ссылка — общие
    var oc = curOcc();
    var b = oc && oc.bannerTitle ? { title: oc.bannerTitle, text: oc.bannerText || "", button: (cfg.banner || {}).button, link: (cfg.banner || {}).link } : cfg.banner || (cfg.demo ? { title: "Посмотрите наше портфолио в Instagram", text: "Реальные праздники, наши Деды Морозы в деле и отзывы родителей.", button: "Смотреть в Instagram", link: "none" } : {});
    var title = b.title == null ? (w === false ? "Подарите ребёнку настоящий праздник!" : "Подарите детям настоящий Новый год!") : b.title;
    $("banner").hidden = !title;
    if (!title) return;
    $("bannerTitle").textContent = title;
    $("bannerText").textContent = b.text == null ? (w === false ? "Забронируйте аниматора — праздник приедет к вам домой." : "Забронируйте визит Деда Мороза и создайте волшебство в каждом доме.") : b.text;
    $("bannerBtnText").textContent = b.button || "Забронировать праздник";
    var link = b.link || "";
    var btn = $("bannerBtn");
    if (link === "none") { btn.href = "#"; btn.dataset.top = ""; btn.dataset.none = "1"; btn.removeAttribute("target"); }  // в демо — кнопка-пример без ссылки
    else if (link === "home") { btn.href = location.hostname.endsWith("github.io") ? "index.html" : "./"; btn.dataset.top = ""; btn.removeAttribute("target"); }
    else if (/^(https:\/\/|tel:)/.test(link)) { btn.href = link; btn.target = /^https/.test(link) ? "_blank" : ""; btn.rel = "noopener noreferrer"; btn.dataset.top = ""; }
    else { btn.href = "#hero"; btn.dataset.top = "1"; btn.removeAttribute("target"); }
  }
  var TEXT_IDS = { occTitle: "tOccTitle", heroTitle: "tHeroTitle", heroAccent: "tHeroAccent", heroLead: "tHeroLead", whoTitle: "tWhoTitle", whoSub: "tWhoSub", progTitle: "tProgTitle", progSub: "tProgSub",
    dateTitle: "tDateTitle", dateSub: "tDateSub", extraTitle: "tExtraTitle", extraSub: "tExtraSub", zoneTitle: "tZoneTitle", contTitle: "tContTitle", contSub: "tContSub" };
  /* ---------- портфолио: фото и видео агентства, просмотр на весь экран ---------- */
  var PF_PHOTO = /^uploads\/portfolio\/[a-z0-9-]+\.(webp|png|jpe?g)$/, PF_VIDEO = /^uploads\/videos\/[a-z0-9-]+\.(mp4|webm)$/;
  var PF_EMBED = /^https:\/\/(rutube\.ru\/play\/embed\/[a-f0-9]{32}(\?p=[A-Za-z0-9_-]{1,64})?|vk\.com\/video_ext\.php\?oid=-?\d{1,20}&id=\d{1,20}(&hash=[a-f0-9]{1,40})?)$/;
  var pfItems = [], lbIndex = 0;
  function renderPortfolio() {
    var pf = cfg.portfolio || {};
    var all = (pf.items || []).filter(function (it) {
      return (it.t === "photo" && PF_PHOTO.test(it.src)) || (it.t === "video" && PF_VIDEO.test(it.src)) || (it.t === "embed" && PF_EMBED.test(it.src));
    });
    // в демо показываем примерные фото (с Дедами Морозами — только в Новом году), чтобы было видно, как выглядит блок
    if (cfg.demo && !all.length) all = ["santa", "duo", "trio"].map(function (k) { return { t: "photo", src: "assets/img/demo/" + k + ".webp", occ: ["ny"] }; });
    // фото и видео повода: у кого отмечены поводы — только в них; поводы, которых уже нет, не считаются
    var oc = curOcc(), ids = occList().map(function (o) { return o.id; });
    pfItems = all.filter(function (it) {
      var occ = (it.occ || []).filter(function (id) { return ids.indexOf(id) > -1; });
      return !oc || !occ.length || occ.indexOf(oc.id) > -1;
    });
    var on = pfItems.length && (cfg.demo || pf.enabled);
    $("portfolio").hidden = !on;
    if (!on) return;
    $("pfTitle").textContent = pf.title || "Наши праздники";
    // категории: кнопки над слайдером, если у фото и видео указано хотя бы две разных
    var cats = [];
    pfItems.forEach(function (it) { if (it.cat && cats.indexOf(it.cat) < 0) cats.push(it.cat); });
    $("pfCats").hidden = cats.length < 2;
    $("pfCats").innerHTML = cats.length < 2 ? "" : ['<button type="button" class="pf-cat is-on" role="tab" aria-selected="true" data-cat="">Все</button>'].concat(cats.map(function (c) { return '<button type="button" class="pf-cat" role="tab" aria-selected="false" data-cat="' + esc(c) + '">' + esc(c) + "</button>"; })).join("");
    drawPf("");
  }
  // карусель: по одному большому слайду, точки сверху, стрелки по бокам, подпись внизу, категории под ней
  var pfList = [], pfPos = 0;
  function drawPf(cat) {
    pfList = pfItems.map(function (it, i) { return [it, i]; }).filter(function (x) { return !cat || x[0].cat === cat; });
    pfPos = 0;
    $("pfGrid").innerHTML = pfList.map(function (x) {
      var it = x[0], i = x[1], cap = it.title ? '<span class="pf-cap"><b>' + esc(it.title) + "</b>" + (it.sub ? "<small>" + esc(it.sub) + "</small>" : "") + "</span>" : "";
      var poster = it.t !== "photo" && PF_PHOTO.test(it.poster || "");
      if (it.t === "embed" && !poster) return '<div class="pf-cell"><div class="pf-slide pf-embed"><iframe src="' + esc(it.src) + '" loading="lazy" allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowfullscreen title="Видео"></iframe></div></div>';
      var media = it.t === "photo" ? '<img src="' + esc(it.src) + '" alt="" loading="lazy">'
        : poster ? '<img src="' + esc(it.poster) + '" alt="" loading="lazy">'
        : '<video src="' + esc(it.src) + '#t=0.5" preload="metadata" muted playsinline></video>';
      var play = it.t !== "photo" ? '<span class="pf-play"><svg aria-hidden="true"><use href="#i-play"/></svg></span>' : "";
      return '<div class="pf-cell"><button type="button" class="pf-slide' + (it.t !== "photo" ? " is-video" : "") + (cap ? " has-cap" : "") + '" data-pf="' + i + '" aria-label="' + (it.t === "photo" ? "Открыть фото" : "Смотреть видео") + (it.title ? ": " + esc(it.title) : "") + '">' + media + play + cap + "</button></div>";
    }).join("");
    pfGo(0, true);
  }
  // сколько слайдов видно сразу: 3 на компьютере, 2 на планшете, 1 на телефоне
  function pfPerView() { return innerWidth >= 1000 ? 3 : innerWidth >= 640 ? 2 : 1; }
  var pfPv = pfPerView();
  function pfGo(k, redraw) {
    var n = pfList.length, pv = pfPerView(); if (!n) return;
    var steps = Math.max(1, n - pv + 1);            // столько положений у ленты
    if (redraw || pv !== pfPv || $("pfDots").children.length !== (steps > 1 ? steps : 0)) {
      pfPv = pv;
      $("pfDots").innerHTML = steps > 1 ? Array(steps + 1).join("<i></i>") : "";
    }
    $("pfCar").style.setProperty("--pv", pv);
    $("pfCar").classList.toggle("pf-few", n < pv);
    var before = pfPos;
    pfPos = ((k % steps) + steps) % steps;
    // ролики VK и Rutube, ушедшие за край, останавливаем: перезагружаем плеер
    if (before !== pfPos) [].forEach.call($("pfGrid").children, function (c, i) { var f = c.querySelector("iframe"); if (f && (i < pfPos || i >= pfPos + pv) && i >= before && i < before + pv) f.src = f.src; });
    $("pfGrid").style.transform = n < pv ? "none" : "translateX(" + (-pfPos * 100 / pv) + "%)";
    [].forEach.call($("pfDots").children, function (d, i) { d.className = i === pfPos ? "on" : ""; });
    $("pfPrev").hidden = $("pfNext").hidden = steps < 2;
  }
  window.addEventListener("resize", function () { clearTimeout(pfGo.t); pfGo.t = setTimeout(function () { if (pfList.length) pfGo(pfPos); }, 120); });
  $("pfPrev").addEventListener("click", function () { pfGo(pfPos - 1); });
  $("pfNext").addEventListener("click", function () { pfGo(pfPos + 1); });
  // свайп пальцем на телефоне
  (function () {
    var x0 = null, y0 = 0, vp = $("pfGrid");
    vp.addEventListener("touchstart", function (e) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    vp.addEventListener("touchend", function (e) {
      if (x0 === null) return;
      var dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) { pfGo(pfPos + (dx < 0 ? 1 : -1)); e.preventDefault(); }
    });
  })();
  $("pfCats").addEventListener("click", function (e) {
    var b = e.target.closest(".pf-cat"); if (!b) return;
    [].forEach.call(this.children, function (x) { x.classList.toggle("is-on", x === b); x.setAttribute("aria-selected", x === b ? "true" : "false"); });
    drawPf(b.dataset.cat);
  });
  function lbShow(i) {
    lbIndex = (i + pfItems.length) % pfItems.length;
    var it = pfItems[lbIndex], st = $("lbStage");
    st.innerHTML = "";
    var el;
    if (it.t === "photo") { el = document.createElement("img"); el.src = it.src; el.alt = ""; }
    else if (it.t === "video") { el = document.createElement("video"); el.src = it.src; el.controls = true; el.autoplay = true; el.playsInline = true; }
    else { el = document.createElement("iframe"); el.src = it.src; el.allow = "autoplay; fullscreen; encrypted-media; picture-in-picture"; el.setAttribute("allowfullscreen", ""); el.title = "Видео"; }
    st.appendChild(el);
    $("lbCount").textContent = pfItems.length > 1 ? (lbIndex + 1) + " из " + pfItems.length : "";
    $("lbPrev").hidden = $("lbNext").hidden = pfItems.length < 2;
  }
  function lbOpen(i) { lbShow(i); $("lb").hidden = false; document.body.classList.add("lb-open"); $("lbClose").focus(); }
  function lbClose() { $("lb").hidden = true; $("lbStage").innerHTML = ""; document.body.classList.remove("lb-open"); var b = document.querySelector('[data-pf="' + lbIndex + '"]'); if (b) b.focus(); }
  document.addEventListener("click", function (e) {
    var b = e.target.closest ? e.target.closest("[data-pf]") : null;
    if (b) { lbOpen(+b.dataset.pf); return; }
    if (e.target.id === "lbClose" || e.target.id === "lb") lbClose();
    if (e.target.id === "lbPrev") lbShow(lbIndex - 1);
    if (e.target.id === "lbNext") lbShow(lbIndex + 1);
  });
  document.addEventListener("keydown", function (e) {
    if ($("lb").hidden) return;
    if (e.key === "Escape") lbClose();
    if (e.key === "ArrowLeft") lbShow(lbIndex - 1);
    if (e.key === "ArrowRight") lbShow(lbIndex + 1);
  });
  (function () { // листание пальцем
    var x0 = null;
    $("lb").addEventListener("touchstart", function (e) { x0 = e.touches[0].clientX; }, { passive: true });
    $("lb").addEventListener("touchend", function (e) { if (x0 == null) return; var dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 50 && pfItems.length > 1) lbShow(lbIndex + (dx < 0 ? 1 : -1)); });
  })();

  /* ---------- пояснения в демо: что агентство может настроить ---------- */
  // [что пояснить, текст, где: "before" — над элементом, "below" — плашкой под ним (для шапки)]
  var NOTES = [
    [".topline .logo", "Ваш логотип и название агентства", "below"],
    [".topline .phone-pill", "Ваш телефон: клиент позвонит в одно нажатие", "below-right"],
    ["#hero h1", "Фон, персонажа справа, заголовок и подпись меняете в кабинете — можно поставить свои фото"],
    ["#ageBlock", "Возраст ребёнка: введите, например, 4, и программы не по возрасту станут недоступны. Спрашивается только там, где у программ задан возраст", "inside"],
    ["#characters", "Составы добавляете, удаляете и настраиваете сами: фото, название, подпись и плашку «Чаще всего выбирают». Последняя карточка — для тех, кто не знает, что выбрать: заявка на подбор, цену назовёте сами"],
    ["#programs", "Свои программы: что входит и сколько длится. Цену задаёте для каждой программы и состава, а по длительности сайт сам считает, на сколько часов занят выезд с дорогой. Можно указать возраст: «от 6 лет»"],
    [".kids", "От количества детей можно добавлять что угодно. Здесь: от 11 ещё аниматор и по одному на каждые 10, от 20 ведущий, от 25 диджей. Поставьте 25 и посмотрите итог. Часы, где не хватает свободных выездов, закроются сами"],
    ["#step-2 .cal", "Цвет дня — загрузка: клиент сразу видит, где ещё много свободного времени", "inside"],
    ["#step-2 .times", "Часы работы и сколько выездов одновременно задаёте вы. Занятое время скрывается само — по заявкам с сайта и заказам по телефону", "inside"],
    ["#step-2 .price-card", "Наценки на праздничные даты, вечерние часы и популярное время настраиваете сами"],
    ["#addons", "Дополнительные услуги с вашими ценами: добавляете, убираете и меняете сами"],
    ["#zones", "Районы выезда и доплату за дорогу настраиваете сами"],
    ["#step-4 .contact-grid", "Заявка сразу придёт вам в Telegram и на почту. Удобно: не нужно переписываться, все контакты клиента уже в панели"],
    ["#questions", "Свои вопросы клиенту: с вариантами ответа или текстом. Ответы придут в заявке и в Telegram"],
    ["#confirmNote", "Своя подпись у кнопки «Заказать»: про предоплату, звонок или что угодно"],
    ["#step-4 .consent-box", "Согласие и политика обработки данных с вашими реквизитами — готовы автоматически"],
    ["#summary h2", "Итог считается сам по вашему прайсу, со всеми наценками и скидками — клиент видит цену до звонка"],
    ["#portfolio .pf-title", "Ваше портфолио: фото и видео с праздников. Заголовок меняете, блок можно выключить"],
    ["#banner .banner-text h2", "Рекламный баннер: свой заголовок, текст, кнопка, ссылка и картинка. Можно выключить"]
  ];
  // все заголовки шагов тоже настраиваются: одна пометка над формой
  var NOTE_TITLES = "Все заголовки и подписи на странице можно поменять в кабинете";
  function renderGuide() {
    var bar = $("guideBar"), tog = $("notesToggle");
    if (cfg.preview) { // агентство смотрит свою выключенную или закрытую страницу
      bar.hidden = false; bar.classList.add("is-preview"); document.body.classList.add("has-guide");
      $("guideText").textContent = cfg.preview === "off" ? "Предпросмотр: страница выключена и не видна клиентам" : "Предпросмотр: запись закрыта до оплаты, клиенты видят только ваш телефон";
      $("guideSub").textContent = "Эту плашку видите только вы";
      return;
    }
    if (!cfg.demo) return;
    bar.hidden = false; tog.hidden = false; document.body.classList.add("has-guide");
    $("guideHome").hidden = false;
    if (location.hostname.endsWith("github.io")) $("guideHome").href = "index.html";
    NOTES.forEach(function (n) {
      var t = document.querySelector(n[0]); if (!t || (t.hidden && n[2] && n[2] !== "inside")) return;   // внутри скрытого блока подсказка появится вместе с ним
      var tip = document.createElement("p"); tip.textContent = n[1];
      if (n[2] === "inside") { tip.className = "note-tip"; t.insertBefore(tip, t.firstChild); }
      else if (n[2]) { tip.className = "note-tip note-abs" + (n[2] === "below-right" ? " note-right" : ""); t.classList.add("has-note"); t.appendChild(tip); }
      else { tip.className = "note-tip"; t.parentNode.insertBefore(tip, t); }
    });
    var nav = $("stepsNav"); if (nav) { var tt = document.createElement("p"); tt.className = "note-tip note-wide"; tt.textContent = NOTE_TITLES; nav.parentNode.insertBefore(tt, nav.nextSibling); }
    var KEY = "bp-no-notes", off = false;
    try { off = localStorage.getItem(KEY) === "1"; } catch (e) {}
    function apply() {
      document.documentElement.classList.toggle("no-notes", off);
      tog.setAttribute("aria-pressed", off ? "true" : "false");
      tog.textContent = off ? "Показать пояснения" : "Отключить пояснения";
    }
    apply();
    tog.addEventListener("click", function () { off = !off; try { localStorage.setItem(KEY, off ? "1" : "0"); } catch (e) {} apply(); });
  }

  // Демо: примерная загрузка, чтобы календарь выглядел как в разгар сезона — есть занятые дни и дни с высокой загрузкой
  function demoOccupancy(c) {
    var occ = {}, d = new Date(c.season.start + "T12:00"), end = new Date(c.season.end + "T12:00"), pairs = +c.pairs || 1;
    var FULL = [20, 30], HIGH = [13, 19, 21, 24, 25, 27, 28, 29, 31], MID = [5, 6, 12, 14, 26, 2];
    function hash(str) { var h = 7; for (var i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) % 1000; return h; }
    for (; d <= end; d.setDate(d.getDate() + 1)) {
      var key = d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2), day = d.getDate(), dec = d.getMonth() === 11;
      var share = !dec ? (day <= 3 ? 0.7 : 0.15) : FULL.indexOf(day) > -1 ? 1 : HIGH.indexOf(day) > -1 ? 0.8 : MID.indexOf(day) > -1 ? 0.5 : 0.12;
      if (!share) continue;
      var from = minutesOf(c.hours.from), to = minutesOf(c.hours.lastDay && c.hours.lastDay.date === key ? c.hours.lastDay.to : c.hours.to);
      occ[key] = {};
      for (var t = from; t <= to; t += 60) {
        var hh = ("0" + Math.floor(t / 60)).slice(-2) + ":" + ("0" + t % 60).slice(-2);
        if (share >= 1 || hash(key + hh) / 1000 < share) occ[key][hh] = pairs;
      }
    }
    return occ;
  }
  function minutesOf(t) { var p = String(t).split(":"); return +p[0] * 60 + +p[1]; }

  // Запись закрыта до оплаты: только название, оформление и телефон
  function initClosed(data) {
    cfg = data;
    document.title = cfg.name || "Онлайн-запись";
    document.querySelectorAll(".js-name").forEach(function (n) { n.textContent = cfg.name || ""; });
    if (cfg.phone) document.querySelectorAll(".js-phone").forEach(function (a) { a.querySelector("span").textContent = cfg.phone; a.href = "tel:" + cfg.phone.replace(/[^\d+]/g, ""); a.hidden = false; });
    if (/^uploads\/logos\/[a-z0-9-]+\.(webp|png|jpe?g)$/.test(cfg.logo || "")) document.querySelectorAll(".logo-mark").forEach(function (svg) { var img = document.createElement("img"); img.className = "logo-img"; img.src = cfg.logo; img.alt = ""; svg.replaceWith(img); });
    if (/^uploads\/heroes\/[a-z0-9-]+\.(webp|png|jpe?g)$/.test(cfg.heroImage || "")) { var hero = $("hero"); hero.classList.add("custom"); hero.style.backgroundImage = "url(" + cfg.heroImage + ")"; }
    var qs = "?a=" + encodeURIComponent(slug);
    document.querySelectorAll(".js-consent").forEach(function (a) { a.href = "consent" + qs; });
    document.querySelectorAll(".js-privacy").forEach(function (a) { a.href = "privacy" + qs; });
    $("app").hidden = true; $("closed").hidden = false;
    document.querySelector("#hero .lead").textContent = "Онлайн-запись временно недоступна. Позвоните нам, чтобы заказать праздник.";
  }

  // В демо вместо иконок — примерные фото; у агентств без своих фото остаются иконки
  var DEMO_PHOTOS = { santa: "assets/img/demo/santa.webp", duo: "assets/img/demo/duo.webp", trio: "assets/img/demo/trio.webp" };
  function photoOf(c) { return PHOTO_RE.test(c.photo || "") ? c.photo : (cfg.demo && DEMO_PHOTOS[c.icon]) || ""; }
  function whoArt(c) {
    var ph = photoOf(c), badge = c.badge ? '<span class="badge">' + esc(c.badge) + "</span>" : "";
    if (ph) return '<span class="who-art photo"><img class="pos-' + (c.pos == null ? 50 : +c.pos) + '" src="' + esc(ph) + '" alt="" loading="lazy">' + badge + "</span>";
    // «без иконки»: логотип агентства (или наш), пока нет фото
    if (c.icon === "logo") return '<span class="who-art logo-art"><img src="' + esc(logoSrc()) + '" alt="" loading="lazy">' + badge + "</span>";
    return '<span class="who-art">' + (WHO_ART[c.icon] || WHO_ART.santa).map(icon).join("") + badge + "</span>";
  }
  function logoSrc() { return /^uploads\/logos\/[a-z0-9-]+\.(webp|png|jpe?g)$/.test(cfg.logo || "") ? cfg.logo : "assets/img/favicon.svg"; }
  function progHead(p) {
    if (p.icon === "none") return "";
    if (p.icon === "own" && /^uploads\/chars\/[a-z0-9-]+\.(webp|png|jpe?g)$/.test(p.img || "")) return '<span class="prog-head"><img class="prog-img" src="' + esc(p.img) + '" alt="" loading="lazy"></span>';
    return '<span class="prog-head"><svg class="prog-icon" viewBox="0 0 48 48" aria-hidden="true"><use href="#' + (PROG_ICON[p.icon] || "i-giftbig") + '"/></svg></span>';
  }
  var CHECK = '<span class="check" aria-hidden="true"><svg><use href="#i-check"/></svg></span>';

  function renderCharacters() {
    var pick = pickOn() ? '<label class="card pick-card"><input type="radio" name="character" value="__pick"' + (state.pick ? " checked" : "") + ">" +
      '<span class="card-body">' + CHECK + '<span class="who-art pick-art"><span class="pick-q" aria-hidden="true">?</span></span>' +
      '<span class="card-text"><span class="card-title">Не знаю, помогите подобрать</span><span class="card-note">' + (solo() ? "Расскажите о празднике, я предложу программу и назову цену" : "Расскажите о празднике, мы предложим программу и назовём цену") + '</span><span class="card-price">Цена после подбора</span></span></span></label>' : "";
    $("characters").innerHTML = chars().map(function (c) {
      var min = null; progsFor(c.id).forEach(function (p) { var v = cfg.prices[c.id][p.id]; if (min == null || v < min) min = v; });
      return '<label class="card"><input type="radio" name="character" value="' + esc(c.id) + '"' + (state.character === c.id && !state.pick ? " checked" : "") + ">" +
        '<span class="card-body">' + CHECK + whoArt(c) +
        '<span class="card-text"><span class="card-title">' + esc(c.title) + '</span><span class="card-note">' + esc(c.note) + '</span>' + (min == null ? "" : '<span class="card-price">от ' + rub(min) + "</span>") + "</span></span></label>";
    }).join("") + pick;
  }
  function renderPrograms() {
    $("ageBlock").hidden = !askAgeNow();
    $("programs").innerHTML = progsFor(state.character).map(function (p) {
      var ok = ageOk(p), at = ageText(p);
      return '<label class="card' + (ok ? "" : " is-age-off") + '"><input type="radio" name="program" value="' + esc(p.id) + '"' + (state.program === p.id ? " checked" : "") + (ok ? "" : " disabled") + ">" +
        '<span class="card-body">' + CHECK + progHead(p) +
        '<span class="card-text">' + (at ? '<span class="prog-age">' + esc(at) + (ok ? "" : ", не подходит") + "</span>" : "") + '<span class="card-title">' + esc(p.title) + '</span><span class="card-note">' + esc(p.note) + "</span>" +
        '<span class="prog-min"><svg aria-hidden="true"><use href="#i-clock"/></svg>' + esc(p.minutes) + ' мин</span><span class="card-price">' + rub(cfg.prices[state.character][p.id]) + "</span></span></span></label>";
    }).join("");
  }
  function renderOccasions() {
    var list = occList().filter(occOpen), box = $("occasions");
    $("occBlock").hidden = list.length < 2;
    box.innerHTML = list.map(function (oc) {
      return '<label class="chip occ-chip"><input type="radio" name="occasion" value="' + esc(oc.id) + '"' + (state.occasion === oc.id ? " checked" : "") + "><span>" + esc(oc.title) + "</span></label>";
    }).join("");
  }
  // выбрать повод: персонаж, программа и дата подстраиваются, если в новом поводе их нет
  function setOccasion(id) {
    state.occasion = id;
    var cl = chars();
    if (!find(cl, state.character)) state.character = ((cl.filter(function (c) { return c.badge; })[0]) || cl[0] || {}).id || null;
    fixProgram();
    if (state.date && !occHasDate(curOcc(), state.date)) { state.date = null; state.time = null; }
    // календарь — на первый месяц, где у повода есть свободные дни
    if (!state.date) {
      var t = iso(today()), best = -1;
      months.forEach(function (m, i) {
        if (best > -1) return;
        for (var d = new Date(m); d.getMonth() === m.getMonth(); d.setDate(d.getDate() + 1)) { var k = iso(d); if (k >= t && k >= cfg.season.start && k <= cfg.season.end && occHasDate(curOcc(), k)) { best = i; return; } }
      });
      if (best > -1 && !monthHasDay(state.month)) state.month = best;
    }
  }
  function monthHasDay(i) {
    var m = months[i], t = iso(today()); if (!m) return false;
    for (var d = new Date(m); d.getMonth() === m.getMonth(); d.setDate(d.getDate() + 1)) { var k = iso(d); if (k >= t && k >= cfg.season.start && k <= cfg.season.end && occHasDate(curOcc(), k)) return true; }
    return false;
  }
  function fixProgram() {
    var pl = progsFor(state.character), ok = pl.filter(ageOk);
    if (!find(ok, state.program)) state.program = (ok.length === pl.length ? (ok[1] || ok[0]) : ok[0] || {}).id || null;
  }
  function renderKids() {
    $("kidsValue").textContent = state.kids;
    var last = state.children[state.children.length - 1];
    var lastFilled = last && (last.name.trim() || String(last.age).trim());
    // Нельзя сделать детей меньше, чем вписано имён: сначала убрать ребёнка крестиком
    $("kidsMinus").disabled = state.kids <= 1 || (state.kids <= state.children.length && lastFilled);
    $("kidsPlus").disabled = state.kids >= cfg.kids.max;
    var L = kidsLabel(), k = cfg.kids, mode = kidsMode(), inc = +k.included || 0, note;
    $("kidsLabel").textContent = "Количество " + (L ? L.toLowerCase() : "детей");
    var per = L ? " за каждого" : " за ребёнка", upTo = L ? "До " + inc + " — в цене" : "До " + inc + " " + plural(inc, "ребёнка", "детей", "детей") + " — в цене";
    if (state.pick) note = "До " + k.max + " на один праздник. Программу подберём под это количество.";
    else if (mode === "unit" && inc < k.max && (+k.extraPrice || +k.extraMinutes)) note = upTo + ", дальше" + (+k.extraPrice ? " +" + rub(k.extraPrice) : "") + (+k.extraMinutes ? " +" + k.extraMinutes + " мин" : "") + per + ".";
    else if (mode !== "none" && +k.extraPrice > 0 && inc < k.max) note = upTo + ", дальше +" + rub(k.extraPrice) + per + ".";
    else note = kidsRules().length ? "До " + k.max + " на один праздник." : (L ? "На цену не влияет" : "Количество детей на цену не влияет") + ", до " + k.max + " на один праздник.";
    // правила: «От 11 детей: ещё аниматор, и ещё по одному на каждые 10, +2 500 ₽ за каждого.»
    if (!state.pick) kidsRules().forEach(function (r) {
      if (+r.from > k.max) return;
      var q = Math.max(1, +r.qty || 1), each = +r.per > 0 || q > 1;
      note += " От " + r.from + (L ? "" : " " + plural(+r.from, "ребёнка", "детей", "детей")) + ": ещё " + String(r.title).toLowerCase() + (q > 1 ? " × " + q : "") +
        (+r.per > 0 ? ", и ещё " + (q > 1 ? "по " + q : "по одному") + " на каждые " + r.per : "") + (+r.price ? ", +" + rub(r.price) + (each ? " за каждого" : "") : "") + ".";
    });
    $("kidsNote").textContent = note;
  }

  function buildMonths() {
    var s = parse(cfg.season.start), e = parse(cfg.season.end);
    var cur = new Date(s.getFullYear(), s.getMonth(), 1);
    while (cur <= e) { months.push(new Date(cur)); cur = new Date(cur.getFullYear(), cur.getMonth() + 1, 1); }
  }
  function renderCalendar() {
    var m = months[state.month];
    $("calTitle").textContent = MONTHS[m.getMonth()] + " " + m.getFullYear();
    $("calPrev").disabled = state.month === 0;
    $("calNext").disabled = state.month === months.length - 1;
    var start = parse(cfg.season.start), end = parse(cfg.season.end), first = today();
    var box = $("days"); box.innerHTML = "";
    var lead = (m.getDay() + 6) % 7;
    for (var i = 0; i < lead; i++) box.appendChild(el("span", "day empty"));
    var freeN = 0, fullN = 0;
    var last = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
    for (var d = 1; d <= last; d++) {
      var date = new Date(m.getFullYear(), m.getMonth(), d), key = iso(date);
      var b = el("button", "day", String(d)); b.type = "button"; b.dataset.date = key;
      if (date < start || date > end || date < first || !occHasDate(curOcc(), key)) { b.disabled = true; }
      else if (!dayFree(key)) { b.disabled = true; b.classList.add("full"); b.setAttribute("aria-label", human(key) + ", всё занято"); fullN++; }
      else {
        freeN++;
        var lv = loadLevel(dayLoad(key));
        b.classList.add("d" + lv);
        b.setAttribute("aria-label", human(key) + ", " + ["", "много свободного времени", "половина времени занята", "почти всё время занято"][lv]);
        b.setAttribute("aria-pressed", state.date === key ? "true" : "false");
      }
      box.appendChild(b);
    }
    renderCalNote();
    // много детей — нужно несколько выездов сразу; если в месяце таких часов нет, объясняем, почему всё серое
    var need = teamsNeeded();
    if (need > 1 && !freeN && fullN && $("calNote")) {
      $("calNote").textContent = "На " + kidsCount(state.kids) + " нужно " + need + " " + plural(need, "выезд", "выезда", "выездов") + " одновременно, а в этом месяце столько свободных нет. Уменьшите количество или посмотрите другой месяц.";
      $("calNote").hidden = false;
    }
  }
  // Месяц пустой из-за дат повода (например, Новый год в феврале): объясняем и предлагаем другие поводы на эти даты
  var MONTHS_PREP = ["январе", "феврале", "марте", "апреле", "мае", "июне", "июле", "августе", "сентябре", "октябре", "ноябре", "декабре"];
  function mdHuman(md) { var p = md.split("."); return +p[0] + " " + MONTHS_GEN[+p[1] - 1]; }
  function renderCalNote() {
    var note = $("calNote"), oc = curOcc(), m = months[state.month];
    if (!note || !oc || !oc.from || !oc.to || monthHasDay(state.month)) { if (note) note.hidden = true; return; }
    var save = state.occasion, others = occList().filter(function (o) { if (o.id === save) return false; state.occasion = o.id; var ok = monthHasDay(state.month); state.occasion = save; return ok; });
    note.innerHTML = "<b>«" + esc(oc.title) + "»</b> — с " + esc(mdHuman(oc.from)) + " по " + esc(mdHuman(oc.to)) + ". " +
      (others.length ? "В " + MONTHS_PREP[m.getMonth()] + " можно заказать: " + others.map(function (o) { return '<button type="button" class="link-btn" data-occ="' + esc(o.id) + '">' + esc(o.title) + "</button>"; }).join(", ") + "." : "В " + MONTHS_PREP[m.getMonth()] + " этот праздник не заказать.");
    note.hidden = false;
  }

  function renderTimes() {
    var grid = $("times"); grid.innerHTML = "";
    if (!state.date) {
      // пока день не выбран — серые заготовки часов работы, чтобы было видно, что здесь появится
      $("timesTitle").textContent = "Выберите день в календаре — здесь появится свободное время"; $("leftNote").hidden = true;
      grid.classList.add("is-ghost");
      for (var t = minutes(cfg.hours.from); t <= minutes(cfg.hours.to); t += 60) {
        var g = el("span", "slot ghost"); g.setAttribute("aria-hidden", "true");
        g.innerHTML = "<span><b>" + hhmm(t) + '<i class="t-end"> – ' + hhmm(t + 60) + "</i></b><em>&nbsp;</em></span>"; grid.appendChild(g);
      }
      return;
    }
    grid.classList.remove("is-ghost");
    $("timesTitle").textContent = "Доступное время на " + short(state.date);
    var slots = slotsFor(state.date);
    var freeCount = slots.filter(function (s) { return s.free > 0; }).length;
    $("leftNote").hidden = freeCount > 3;
    $("leftNote").textContent = "На эту дату осталось " + freeCount + " " + plural(freeCount, "свободное окно", "свободных окна", "свободных окон");
    // много детей — нужно несколько выездов сразу; если таких часов нет, объясняем почему всё серое
    var need = teamsNeeded();
    if (!freeCount && need > 1) $("leftNote").textContent = "На " + kidsCount(state.kids) + " нужно " + need + " " + plural(need, "выезд", "выезда", "выездов") + " одновременно, а на эту дату столько свободных нет. Выберите другой день или уменьшите количество.";
    var base = null;
    slots.forEach(function (s) { if (s.free > 0) { var p = calc(state.date, s.time); if (!base || p.total < base.total) base = p; } });
    slots.forEach(function (s) {
      var dis = s.free === 0;
      if (dis && state.time === s.time) state.time = null;
      var pr = calc(state.date, s.time);
      var diff = pr && base && pr.total !== base.total;
      var lab = el("label", "slot");
      lab.innerHTML = '<input type="radio" name="time" value="' + s.time + '"' + (dis ? " disabled" : "") + (state.time === s.time ? " checked" : "") + ">" +
        "<span><b>" + s.time + '<i class="t-end"> – ' + s.end + "</i></b>" + (dis ? "<em>занято</em>" : pr && pr.pick ? "<em>свободно</em>" : pr ? '<em class="' + (diff ? "up" : "") + '">' + rub(pr.total) + "</em>" : "") + "</span>";
      grid.appendChild(lab);
    });
  }

  function renderPriceCard() {
    var pr = calc(state.date, state.time);
    $("pcSurge").hidden = true;
    if (!state.date) {
      $("pcLabel").textContent = "Стоимость";
      $("pcPrice").textContent = pr && pr.pick ? "Уточним после подбора" : pr ? "от " + rub(pr.total) : "—";
      $("pcDemand").textContent = "Зависит от даты и от того, насколько разобрано время";
      return;
    }
    $("pcLabel").textContent = "Стоимость " + short(state.date) + (state.time ? ", " + state.time : "");
    $("pcPrice").textContent = pr && pr.pick ? "Уточним после подбора" : pr ? (state.time ? "" : "от ") + rub(pr.total) : "—";
    var lv = loadLevel(dayLoad(state.date));
    $("pcDemand").textContent = "Загрузка дня: " + ["", "низкая", "средняя", "высокая"][lv] + (pr && pr.label ? ". " + pr.label : "");
    if (state.time && pr && pr.surge.plus) { $("pcSurge").textContent = pr.surge.label + ": +" + Math.round(pr.surge.plus * 100) + "%"; $("pcSurge").hidden = false; }
  }

  function renderAddons() {
    var none = !addonsNow().length || state.pick; ["tExtraTitle", "tExtraSub", "addons"].forEach(function (id) { $(id).hidden = none; }); // у повода нет допов — блока нет
    $("addons").innerHTML = addonsNow().map(function (a) {
      return '<label class="tile"><input type="checkbox" name="addon" value="' + esc(a.id) + '"' + (state.addons[a.id] ? " checked" : "") + ">" +
        '<span class="tile-body">' + CHECK + '<svg class="t-ico" viewBox="0 0 48 48" aria-hidden="true"><use href="#i-add-' + (ADDON_ICONS.indexOf(a.icon) > -1 ? a.icon : "star") + '"/></svg><span class="tile-title">' + esc(a.title) + '</span><span class="tile-note">' + esc(a.note) + '</span><span class="tile-price">+' + rub(a.price) + "</span></span></label>";
    }).join("");
    $("zones").innerHTML = cfg.zones.map(function (z) {
      return '<label class="chip"><input type="radio" name="zone" value="' + esc(z.id) + '"' + (state.zone === z.id ? " checked" : "") + "><span>" + esc(z.title) + (z.price ? " +" + rub(z.price) : "") + "</span></label>";
    }).join("");
  }

  // Свои вопросы агентства в форме заказа
  function renderQuestions() {
    var qs = cfg.questions || [], box = $("questions");
    box.hidden = !qs.length;
    box.innerHTML = qs.map(function (q) {
      var opt = q.required ? "" : ' <span class="optional">необязательно</span>', a = state.answers[q.id];
      if (q.type === "text") return '<label class="q-item field" data-q="' + esc(q.id) + '"><span class="q-title">' + esc(q.title) + opt + '</span><textarea rows="2" maxlength="300" data-q="' + esc(q.id) + '">' + esc(a || "") + "</textarea></label>";
      return '<fieldset class="q-item" data-q="' + esc(q.id) + '"><legend class="q-title">' + esc(q.title) + opt + '</legend><div class="chips">' + (q.options || []).map(function (o) {
        var on = q.type === "many" ? (a || []).indexOf(o) > -1 : a === o;
        return '<label class="chip"><input type="' + (q.type === "many" ? "checkbox" : "radio") + '" name="q_' + esc(q.id) + '" data-q="' + esc(q.id) + '" value="' + esc(o) + '"' + (on ? " checked" : "") + "><span>" + esc(o) + "</span></label>";
      }).join("") + "</div></fieldset>";
    }).join("");
  }
  function renderChildren() {
    var box = $("children"); box.innerHTML = "";
    state.children.forEach(function (c, i) {
      var row = el("div", "child");
      row.innerHTML = '<input data-i="' + i + '" data-k="name" maxlength="40" placeholder="Имя ребёнка" aria-label="Имя ребёнка ' + (i + 1) + '" value="' + esc(c.name) + '">' +
        '<input data-i="' + i + '" data-k="age" inputmode="numeric" maxlength="2" placeholder="Возраст" aria-label="Возраст ребёнка ' + (i + 1) + '" value="' + esc(c.age) + '">' +
        (state.children.length > 1 ? '<button type="button" data-remove="' + i + '" aria-label="Убрать ребёнка ' + (i + 1) + '">×</button>' : "<span></span>");
      box.appendChild(row);
    });
    $("addChild").hidden = state.children.length >= cfg.kids.max;
  }

  function line(l) { return '<div class="row"><span>' + esc(l[0]) + "</span><span>" + (l[1] < 0 ? "−" + rub(-l[1]) : rub(l[1])) + "</span></div>"; }
  function renderBar() {
    var pr = calc(state.date, state.time);
    var label = state.pick ? "Стоимость" : state.date && state.time ? "Итого" : "Итого от";
    $("barLabel").textContent = label; $("sumLabel").textContent = label;
    $("barTotal").textContent = money(pr); $("sumTotal").textContent = money(pr);
    var lines = pr && !pr.pick ? pr.lines.map(line).join("") : "";
    $("breakdown").innerHTML = lines; $("sumLines").innerHTML = lines;
    var c = find(cfg.characters, state.character) || {}, p = find(cfg.programs, state.program) || {}, z = find(cfg.zones, state.zone) || {};
    if (state.pick) $("sumWho").innerHTML = '<span class="sum-ava">' + icon("i-giftbig") + "</span><span><b>Подбор программы</b><small>Поможем выбрать, кто приедет</small></span>";
    else $("sumWho").innerHTML = '<span class="sum-ava">' + (photoOf(c) ? '<img class="pos-' + (c.pos == null ? 50 : +c.pos) + '" src="' + esc(photoOf(c)) + '" alt="">' : c.icon === "logo" ? '<img class="sum-logo" src="' + esc(logoSrc()) + '" alt="">' : icon((WHO_ART[c.icon] || WHO_ART.santa)[0])) + "</span>" +
      "<span><b>" + esc(c.title) + "</b><small>" + esc(p.title) + (p.minutes ? ", " + esc(p.minutes) + " мин" : "") + "</small></span>";
    var when = state.date ? short(state.date) + (state.time ? ", " + state.time : ", время не выбрано") : "Дата не выбрана";
    $("sumFacts").innerHTML = '<li class="' + (state.date && state.time ? "" : "muted") + '"><svg aria-hidden="true"><use href="#i-cal"/></svg>' + esc(when) + "</li>" +
      ((state.seen || 1) >= 3 ? '<li><svg aria-hidden="true"><use href="#i-pin"/></svg>' + esc(z.title || "") + "</li>" : "") +
      (state.age !== "" ? '<li><svg aria-hidden="true"><use href="#i-kids"/></svg>Возраст: ' + esc(state.age) + "</li>" : "") +
      '<li><svg aria-hidden="true"><use href="#i-kids"/></svg>' + esc(kidsCount(state.kids)) + (kidsExtras().length ? ", ещё " + kidsExtras().map(function (e) { return e.t.toLowerCase() + (e.n > 1 ? " × " + e.n : ""); }).join(", ") : "") + "</li>";
    renderPriceCard();
  }

  /* ---------- шаги ---------- */
  var STEPS = 4;
  // Можно ли уйти с шага n дальше; если нет — что сказать и куда показать
  function stepError(n) {
    if (n === 1 && askAgeNow() && state.age === "") return { msg: "Укажите, сколько лет ребёнку.", el: $("ageInput") };
    if (n === 1 && !state.pick && state.character && !state.program && progsFor(state.character).length) {
      var yrs = state.age + " " + plural(+state.age, "года", "лет", "лет"), any = chars().some(function (c) { return progsFor(c.id).some(ageOk); });
      return { msg: any ? "Для " + yrs + " у этого состава нет подходящей программы. Выберите другой состав" + (pickOn() ? " или «Не знаю, помогите подобрать»." : ".")
        : "Для " + yrs + " подходящих программ нет. " + (pickOn() ? "Выберите «Не знаю, помогите подобрать», и мы предложим вариант." : "Позвоните нам, подберём вариант."), el: $("characters") };
    }
    if (n === 1 && !state.pick && (!state.character || !state.program)) return { msg: "Выберите, кто приедет, и программу.", el: $("characters") };
    if (n === 2 && !state.date) return { msg: "Выберите дату в календаре.", el: $("days") };
    if (n === 2 && !state.time) return { msg: "Выберите время.", el: $("times") };
    return null;
  }
  function showError(err) {
    var box = $("formError");
    if (!err) { box.hidden = true; return; }
    box.textContent = err.msg; box.hidden = false;
    if (err.el) { err.el.scrollIntoView({ behavior: "smooth", block: "center" }); if (err.el.tagName === "INPUT") err.el.focus({ preventScroll: true }); }
  }
  function goStep(n, push) {
    n = Math.max(1, Math.min(STEPS, n));
    state.step = n;
    state.seen = Math.max(state.seen || 1, n);
    renderBar();
    for (var i = 1; i <= STEPS; i++) $("step-" + i).hidden = i !== n;
    document.querySelectorAll("#stepsNav li").forEach(function (li, i) {
      li.classList.toggle("is-current", i + 1 === n); li.classList.toggle("is-done", i + 1 < n);
      var b = li.querySelector("button"); b.disabled = i + 1 > n && !canReach(i + 1);
      if (i + 1 === n) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
    });
    var last = n === STEPS, txt = last ? "Заказать" : "Далее";
    ["nextBtn", "sumBtn"].forEach(function (id) { $(id).firstChild.nodeValue = txt; });
    $("backBtn").hidden = n === 1;
    $("sumNote").hidden = !(last && $("sumNote").textContent);
    showError(null);
    if (push) history.pushState({ step: n }, "");
    var top = $("order").getBoundingClientRect().top + window.scrollY - 16;
    if (window.scrollY > top || push) window.scrollTo({ top: top, behavior: "smooth" });
    var h = $("step-" + n).querySelector(".step-title"); if (h && push) h.focus({ preventScroll: true });
  }
  function canReach(n) { for (var i = 1; i < n; i++) if (stepError(i)) return false; return true; }
  function next() {
    if (state.step < STEPS) {
      var err = stepError(state.step);
      if (err) { showError(err); return; }
      goStep(state.step + 1, true);
    } else submit();
  }
  function back() {
    if (state.step <= 1) return;
    if (history.state && history.state.step === state.step) history.back(); else goStep(state.step - 1, false);
  }

  /* ---------- события ---------- */
  function bind() {
    var form = $("order");
    form.addEventListener("change", function (e) {
      var t = e.target;
      if (t.name === "occasion") { setOccasion(t.value); applyTheme(); renderPortfolio(); renderAddons(); renderCharacters(); renderPrograms(); renderCalendar(); renderTimes(); renderBar(); }
      else if (t.name === "character" && t.value === "__pick") { setPick(true); }
      else if (t.name === "character") { var was = state.pick; state.character = t.value; state.pick = false; fixProgram(); if (was) setPick(false); else { renderPrograms(); renderCalendar(); renderTimes(); renderBar(); } }
      else if (t.name === "program") { state.program = t.value; renderCalendar(); renderTimes(); renderBar(); }
      else if (t.name === "time") { state.time = t.value; showError(null); renderBar(); }
      else if (t.name === "addon") { state.addons[t.value] = t.checked; renderBar(); }
      else if (t.name === "zone") { state.zone = t.value; renderBar(); }
    });
    $("days").addEventListener("click", function (e) {
      var b = e.target.closest(".day");
      if (!b || b.disabled) return;
      state.date = b.dataset.date; state.time = null; showError(null);
      document.querySelectorAll(".day[aria-pressed]").forEach(function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
      renderTimes(); renderBar();
    });
    $("calNote").addEventListener("click", function (e) {
      var b = e.target.closest("[data-occ]"); if (!b) return;
      var keep = state.month; setOccasion(b.dataset.occ); state.month = keep;
      var r = document.querySelector('#occasions input[value="' + b.dataset.occ + '"]'); if (r) r.checked = true;
      applyTheme(); renderPortfolio(); renderAddons(); renderCharacters(); renderPrograms(); renderCalendar(); renderTimes(); renderBar();
    });
    $("calPrev").addEventListener("click", function () { if (state.month > 0) { state.month--; renderCalendar(); } });
    $("calNext").addEventListener("click", function () { if (state.month < months.length - 1) { state.month++; renderCalendar(); } });
    $("ageInput").addEventListener("input", function () {
      var v = this.value.replace(/\D/g, "").slice(0, 2); if (v !== "" && +v > 18) v = "18"; this.value = v;
      state.age = v; this.setAttribute("aria-invalid", "false"); showError(null);
      fixProgram(); renderPrograms(); renderCalendar(); renderTimes(); renderBar();
    });
    $("questions").addEventListener("input", function (e) {
      var id = e.target.dataset.q; if (!id) return;
      var q = find(cfg.questions || [], id); if (!q) return;
      if (q.type === "many") state.answers[id] = [].map.call($("questions").querySelectorAll('input[data-q="' + id + '"]:checked'), function (x) { return x.value; });
      else state.answers[id] = e.target.value;
      var box = e.target.closest(".q-item"); if (box) box.setAttribute("aria-invalid", "false");
    });
    $("questions").addEventListener("change", function (e) { e.target.dispatchEvent(new Event("input", { bubbles: true })); });
    $("kidsMinus").addEventListener("click", function () {
      if (state.kids <= 1) return;
      state.kids--;
      if (state.children.length > state.kids) { state.children.pop(); renderChildren(); }
      renderKids(); kidsChanged();
    });
    $("kidsPlus").addEventListener("click", function () { if (state.kids < cfg.kids.max) { state.kids++; renderKids(); kidsChanged(); } });
    // в режимах «минуты за каждого» и «доп. аниматор» от числа детей зависит, какие дни и часы свободны
    function kidsChanged() { if (kidsMode() === "unit" || kidsRules().some(function (r) { return r.team; })) renderCalendar(); renderTimes(); renderBar(); }
    ["nextBtn", "sumBtn"].forEach(function (id) { $(id).addEventListener("click", next); });
    $("backBtn").addEventListener("click", back);
    $("stepsNav").addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b || b.disabled) return;
      var n = +b.dataset.go; if (n === state.step) return;
      if (n > state.step) { var err = null; for (var i = state.step; i < n && !err; i++) err = stepError(i); if (err) { showError(err); return; } }
      goStep(n, true);
    });
    // кнопка браузера «Назад» возвращает на предыдущий шаг
    window.addEventListener("popstate", function (e) { goStep(e.state && e.state.step ? e.state.step : 1, false); });
    $("bannerBtn").addEventListener("click", function (e) {
      if (this.dataset.none) { e.preventDefault(); return; }
      if (!this.dataset.top) return;
      e.preventDefault(); goStep(1, state.step !== 1);
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
    $("barSum").addEventListener("click", function () {
      var bd = $("breakdown"); if (!bd.innerHTML) return;
      var open = bd.hidden; bd.hidden = !open; this.setAttribute("aria-expanded", String(open));
    });

    $("children").addEventListener("input", function (e) { var i = e.target.dataset.i; if (i != null) { if (e.target.dataset.k === "age") e.target.value = e.target.value.replace(/\D/g, ""); state.children[i][e.target.dataset.k] = e.target.value; renderKids(); } });
    $("children").addEventListener("click", function (e) {
      var r = e.target.dataset.remove; if (r == null) return;
      state.children.splice(+r, 1); renderChildren(); renderKids();
    });
    $("addChild").addEventListener("click", function () {
      state.children.push({ name: "", age: "" }); renderChildren();
      var inputs = $("children").querySelectorAll('input[data-k="name"]'); inputs[inputs.length - 1].focus();
      if (state.children.length > state.kids) { state.kids = Math.min(cfg.kids.max, state.children.length); renderKids(); renderTimes(); renderBar(); }
    });

    var phone = form.elements.phone;
    phone.addEventListener("input", function () {
      var d = phone.value.replace(/\D/g, "");
      if (d[0] === "8") d = "7" + d.slice(1);
      if (d && d[0] !== "7") d = "7" + d;
      d = d.slice(0, 11);
      var r = "+7";
      if (d.length > 1) r += " (" + d.slice(1, 4);
      if (d.length >= 4) r += ") " + d.slice(4, 7);
      if (d.length >= 7) r += "-" + d.slice(7, 9);
      if (d.length >= 9) r += "-" + d.slice(9, 11);
      phone.value = d.length ? r : "";
    });

    form.addEventListener("submit", function (e) { e.preventDefault(); next(); });
    function closeDone() { $("done").hidden = true; goStep(1, false); history.replaceState({ step: 1 }, ""); window.scrollTo({ top: 0, behavior: "smooth" }); }
    $("doneClose").addEventListener("click", closeDone);
    $("done").addEventListener("click", function (e) { if (e.target === this) closeDone(); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !$("done").hidden) closeDone(); });
  }

  // «Не знаю, помогите подобрать»: последняя карточка в «Кто приедет?»; программы прячутся, цену назовёт агентство
  function setPick(on) {
    state.pick = on; showError(null);
    $("step-1").classList.toggle("picking", on);
    renderPrograms(); renderKids(); renderAddons(); renderCalendar(); renderTimes(); renderBar();
  }
  function submit() {
    var err = validate();
    if (err) { if (err.step && err.step !== state.step) goStep(err.step, true); showError(err); return; }
    showError(null);
    if (!cfg.live || cfg.demo) { showDone(); return; }
    sendOrder();
  }
  function setBusy(on) {
    ["nextBtn", "sumBtn"].forEach(function (id) { $(id).disabled = on; $(id).firstChild.nodeValue = on ? "Отправляем…" : (state.step === STEPS ? "Заказать" : "Далее"); });
  }
  function sendOrder() {
    var f = $("order");
    setBusy(true);
    var payload = {
      agency: slug, occasion: state.occasion || "", character: state.character, program: state.program, date: state.date, time: state.time,
      kids: state.kids, addons: addonsNow().map(function (a) { return a.id; }).filter(function (k) { return state.addons[k]; }), zone: state.zone,
      name: f.elements.name.value, phone: f.elements.phone.value, address: f.elements.address.value, comment: f.elements.comment.value,
      children: state.children, consent: f.elements.consent.checked, trap: f.elements.bp_trap.value,
      pick: state.pick, age: state.age === "" || !askAgeNow() ? null : +state.age, answers: state.answers,
      expectedTotal: (calc(state.date, state.time) || {}).total // сервер сверит: если цена успела измениться, спросим ещё раз
    };
    fetch("api/order.php", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
      .then(function (r) { return r.json().then(function (j) { return { status: r.status, j: j }; }); })
      .then(function (res) {
        if (res.status === 200 && res.j.ok) {
          showDone(res.j);
          // время уже занято этой заявкой: сбрасываем выбор, чтобы повторное «Заказать» не отправило дубль
          state.time = null; reloadOccupancy();
          return;
        }
        $("formError").textContent = res.j.error || "Не удалось отправить заявку. Попробуйте ещё раз или позвоните нам.";
        $("formError").hidden = false;
        if (res.status === 409 && res.j.priceChanged) { reloadOccupancy(); $("formError").scrollIntoView({ behavior: "smooth", block: "center" }); }
        else if (res.status === 409) { state.time = null; reloadOccupancy(); goStep(2, true); $("formError").textContent = res.j.error; $("formError").hidden = false; }
      })
      .catch(function () { $("formError").textContent = "Нет связи с сервером. Проверьте интернет и попробуйте ещё раз."; $("formError").hidden = false; })
      .finally(function () { setBusy(false); });
  }
  // Свежие занятость и цены агентства (могли измениться, пока страница была открыта)
  function reloadOccupancy() {
    fetch("api/agency.php?a=" + encodeURIComponent(slug), { cache: "no-store" }).then(function (r) { return r.json(); })
      .then(function (d) {
        if (!d.occupancy || !d.characters) return;
        cfg = prepare(d);
        if (!find(occList(), state.occasion)) state.occasion = occList().length ? occList()[0].id : null;
        setOccasion(state.occasion);
        if (!find(cfg.zones, state.zone)) state.zone = cfg.zones[0].id;
        Object.keys(state.addons).forEach(function (k) { if (!find(cfg.addons, k)) delete state.addons[k]; });
        if (state.kids > cfg.kids.max) state.kids = cfg.kids.max;
        if (state.time && !(slotOf(state.date, state.time) || {}).free) state.time = null;
        renderOccasions(); renderCharacters(); renderPrograms(); renderKids(); renderCalendar(); renderTimes(); renderAddons(); renderBar();
      }).catch(function () {});
  }

  function validate() {
    var f = $("order");
    if (!state.date) return { msg: "Выберите дату в календаре.", el: $("days"), step: 2 };
    if (!state.time) return { msg: "Выберите время.", el: $("times"), step: 2 };
    var req = [["name", "Укажите имя."], ["phone", "Укажите телефон."], ["address", "Укажите адрес."]];
    for (var i = 0; i < req.length; i++) {
      var input = f.elements[req[i][0]];
      var bad = !input.value.trim() || (req[i][0] === "phone" && input.value.replace(/\D/g, "").length < 11);
      input.setAttribute("aria-invalid", bad ? "true" : "false");
      if (bad) return { msg: req[i][0] === "phone" && input.value ? "Проверьте номер телефона." : req[i][1], el: input, step: 4 };
    }
    var qs = cfg.questions || [];
    for (var q = 0; q < qs.length; q++) {
      var a = state.answers[qs[q].id], empty = qs[q].type === "many" ? !(a && a.length) : !String(a || "").trim();
      var box = document.querySelector('.q-item[data-q="' + qs[q].id + '"]');
      if (box) box.setAttribute("aria-invalid", qs[q].required && empty ? "true" : "false");
      if (qs[q].required && empty) return { msg: "Ответьте на вопрос «" + qs[q].title + "».", el: box, step: 4 };
    }
    if (!f.elements.consent.checked) return { msg: "Отметьте согласие на обработку персональных данных.", el: f.elements.consent, step: 4 };
    return null;
  }

  function showDone(server) {
    var pr = calc(state.date, state.time), f = $("order");
    if (server && server.lines) pr = { lines: server.lines, total: server.total };
    $("doneText").textContent = cfg.demo
      ? "Это демо-версия, поэтому заявка никуда не ушла. В рабочей версии она сразу придёт агентству, и с вами свяжутся для подтверждения."
      : "Заявка № " + (server ? server.id : "") + (solo() ? " принята. Я перезвоню по номеру " : " у агентства. Мы перезвоним по номеру ") + f.elements.phone.value + ", чтобы подтвердить визит.";
    var kids = state.children.filter(function (c) { return c.name.trim(); }).map(function (c) { return c.name.trim() + (c.age ? ", " + c.age : ""); }).join("; ");
    var rows = [["Когда", human(state.date) + ", " + state.time]];
    if (curOcc() && occList().length > 1) rows.unshift(["Повод", curOcc().title]);
    if (state.age !== "") rows.push(["Возраст", String(state.age)]);
    if (kids) rows.push(["Дети", kids]);
    (cfg.questions || []).forEach(function (q) { var a = state.answers[q.id]; a = q.type === "many" ? (a || []).join(", ") : String(a || "").trim(); if (a) rows.push([q.title, a]); });
    if (state.pick) rows = rows.concat([["Подбор программы", "поможем выбрать"], ["Стоимость", "назовём после подбора"]]);
    else rows = rows.concat(pr.lines).concat([["Итого", pr.total]]);
    var cn = (cfg.texts || {}).confirmNote || ""; $("doneNote").textContent = cn; $("doneNote").hidden = !cn;
    $("doneSum").hidden = false;
    $("doneSum").innerHTML = rows.map(function (r) { return '<div class="row"><span>' + esc(r[0]) + "</span><span>" + (typeof r[1] === "number" ? (r[1] < 0 ? "−" + rub(-r[1]) : rub(r[1])) : esc(r[1])) + "</span></div>"; }).join("");
    // кнопка предоплаты — только если агентство включило её в настройках
    var pay = cfg.payment || {};
    var online = !cfg.demo && pay.enabled && pay.mode === "yookassa" && server && server.payToken && server.prepay > 0;
    var payOn = online || (!cfg.demo && !state.pick && pay.enabled && pay.mode !== "yookassa" && /^https:\/\//.test(pay.link || ""));
    $("donePay").hidden = !payOn;
    if (online) {
      payToken = server.payToken;
      $("payBtn").removeAttribute("target"); $("payBtn").href = "#";
      $("payBtn").firstChild.nodeValue = "Внести предоплату " + rub(server.prepay);
      $("payNote").textContent = "Картой или по СБП. Деньги поступают сразу " + (solo() ? "исполнителю" : "агентству") + ", заявка отметится как оплаченная.";
    } else if (payOn) {
      payToken = "";
      $("payBtn").setAttribute("target", "_blank"); $("payBtn").href = pay.link;
      $("payNote").textContent = (pay.amount ? "Предоплата: " + pay.amount + ". " : "") + "Оплата идёт напрямую " + (solo() ? "исполнителю" : "агентству") + ". Укажите в комментарии к платежу номер заявки № " + (server ? server.id : "") + ".";
    }
    $("doneClose").textContent = payOn ? "Закрыть" : "Хорошо";
    $("done").hidden = false; (payOn ? $("payBtn") : $("doneClose")).focus();
  }

  function solo() { return !!(cfg && cfg.kind === "solo"); }
  /* ---------- онлайн-предоплата ---------- */
  var payToken = "";
  $("payBtn").addEventListener("click", function (e) {
    if (!payToken) return;          // обычная ссылка агентства открывается сама
    e.preventDefault();
    var b = $("payBtn"); if (b.getAttribute("aria-busy") === "true") return;
    b.setAttribute("aria-busy", "true");
    fetch("api/pay.php?action=start", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: payToken }) })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (d.url && /^https:\/\//.test(d.url)) { location.href = d.url; return; }
        b.removeAttribute("aria-busy");
        $("payNote").textContent = d.paid ? "Предоплата уже получена, спасибо!" : (d.error || "Не удалось перейти к оплате. Попробуйте ещё раз.");
      })
      .catch(function () { b.removeAttribute("aria-busy"); $("payNote").textContent = "Нет связи с сервером. Попробуйте ещё раз."; });
  });
  // Клиент вернулся со страницы оплаты: спрашиваем сервер, прошла ли оплата (сервер сам сверяется с ЮKassa)
  function payReturn(tok) {
    history.replaceState(null, "", location.pathname);
    var tries = 0;
    function ask() {
      fetch("api/pay.php?action=check", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: tok }) })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          if (d.error) { showPayResult(false, d.error); return; }
          if (d.paid) { showPayResult(true, "Предоплата " + rub(d.prepaid) + " по заявке № " + d.order + " получена. " + (solo() ? "Исполнитель" : "Агентство") + " уже видит оплату и свяжется с вами."); return; }
          if (d.status === "pending" && ++tries < 6) { showPayResult(null, "Проверяем оплату…"); setTimeout(ask, 3000); return; }
          payToken = tok;
          showPayResult(false, d.status === "canceled" ? "Оплата не прошла или была отменена. Можно попробовать ещё раз." : "Оплата пока не подтвердилась. Если деньги списались, агентство увидит платёж в течение нескольких минут.");
        })
        .catch(function () { showPayResult(false, "Нет связи с сервером. Обновите страницу через минуту."); });
    }
    ask();
  }
  function showPayResult(ok, text) {
    $("doneTitle").textContent = ok ? "Оплата получена" : ok === null ? "Проверяем оплату" : "Оплата не подтверждена";
    $("doneText").textContent = text;
    $("doneSum").innerHTML = ""; $("doneSum").hidden = true;
    $("donePay").hidden = !(ok === false && payToken);
    if (!$("donePay").hidden) { $("payBtn").removeAttribute("target"); $("payBtn").href = "#"; $("payBtn").firstChild.nodeValue = "Оплатить ещё раз"; $("payNote").textContent = ""; }
    $("doneClose").textContent = "Хорошо";
    $("done").hidden = false;
  }

  /* ---------- запуск ---------- */
  // скрытые агентством составы, программы, допы и поводы на странице не показываем;
  // в поводах оставляем только тех, кто показан и у кого есть цена
  function prepare(d) {
    ["characters", "programs", "addons", "occasions"].forEach(function (k) { if (d[k]) d[k] = d[k].filter(function (x) { return !x.off; }); });
    d.prices = d.prices || {};
    var ci = d.characters.map(function (c) { return c.id; }), pi = d.programs.map(function (p) { return p.id; });
    d.occasions = (d.occasions || []).map(function (oc) {
      oc.chars = (oc.chars || []).filter(function (id) { return ci.indexOf(id) > -1; });
      oc.progs = (oc.progs || []).filter(function (id) { return pi.indexOf(id) > -1; });
      return oc;
    }).filter(function (oc) { return oc.chars.length && oc.progs.length; });
    return d;
  }
  function init(data) {
    if (data && data.closed) { initClosed(data); return; }
    cfg = prepare(data);
    if (cfg.demo) cfg.occupancy = demoOccupancy(cfg);
    // Метрика — только в демо: на страницах агентств данные их клиентов
    if (cfg.demo && slug === "demo") { var ms = document.createElement("script"); ms.src = "assets/metrika.js"; ms.defer = true; document.head.appendChild(ms); }
    state.zone = cfg.zones[0].id;
    // цвета агентства: кнопки и выбор — «основной», подсветка заголовка — «акцентный» (старый зелёный по умолчанию не применяем)
    var hex = /^#[0-9a-f]{6}$/i, col = cfg.colors || {}, root = document.documentElement.style;
    if (hex.test(col.accent || "") && col.accent.toUpperCase() !== "#163A2F") {
      root.setProperty("--accent", col.accent);
      var n = parseInt(col.accent.slice(1), 16), r = n >> 16, g = n >> 8 & 255, bl = n & 255;
      root.setProperty("--accent-soft", "rgba(" + r + "," + g + "," + bl + ",.12)");
      // светлый цвет (белый, жёлтый): текст на кнопках делаем тёмным, а рамки и значки на светлом фоне — темнее, чтобы не сливались
      var lum = (0.2126 * r + 0.7152 * g + 0.0722 * bl) / 255;
      if (lum > 0.62) {
        root.setProperty("--on-accent", "#14213D");
        var k = lum > 0.85 ? 0.55 : 0.7;
        root.setProperty("--accent-strong", "rgb(" + Math.round(r * k) + "," + Math.round(g * k) + "," + Math.round(bl * k) + ")");
        if (lum > 0.85) root.setProperty("--accent-strong", "#14213D");
        root.setProperty("--accent-soft", "rgba(20,33,61,.12)");
      }
    }
    if (hex.test(col.gold || "") && col.gold.toUpperCase() !== "#C9A24A") {
      root.setProperty("--gold", col.gold);
      // текст на плашках — тёмный или белый, смотря что читается; на тёмном первом экране слишком тёмный цвет осветляем
      var gn = parseInt(col.gold.slice(1), 16), gr = gn >> 16, gg = gn >> 8 & 255, gb = gn & 255, gl = (0.2126 * gr + 0.7152 * gg + 0.0722 * gb) / 255;
      root.setProperty("--on-gold", gl > 0.55 ? "#2B2210" : "#FFFFFF");
      if (gl < 0.35) { var mix = function (c) { return Math.round(c + (255 - c) * 0.72); }; root.setProperty("--gold-hero", "rgb(" + mix(gr) + "," + mix(gg) + "," + mix(gb) + ")"); }
    }
    buildMonths();
    var t = today();
    months.forEach(function (m, i) { if (m.getFullYear() === t.getFullYear() && m.getMonth() === t.getMonth()) state.month = i; });
    // повод: из ссылки (?o=…), иначе первый, у которого есть свободные дни
    var open = occList().filter(occOpen), want = new URLSearchParams(location.search).get("o");
    state.occasion = (find(open, want) || open[0] || occList()[0] || {}).id || null;
    setOccasion(state.occasion);
    renderStatic(); renderOccasions(); renderCharacters(); renderPrograms(); renderKids(); renderCalendar(); renderTimes(); renderAddons(); renderChildren(); renderBar(); renderPriceCard();
    bind();
    history.replaceState({ step: 1 }, "");
    goStep(1, false);
  }

  var pathSlug = location.pathname.split("/").filter(Boolean).pop() || "";
  if (q) slug = q.toLowerCase().replace(/[^a-z0-9-]/g, "") || "demo";
  else if (/^[a-z0-9-]{2,40}$/.test(pathSlug) && pathSlug !== "prazdnik-zapis") slug = pathSlug;
  function getJson(url) { return fetch(url, { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
  // Прелоадер — только если загрузка затянулась: при быстром ответе его не видно, страница просто проявляется
  var slowTimer = setTimeout(function () { document.body.classList.add("is-slow"); }, 500);
  function loaded() { clearTimeout(slowTimer); document.body.classList.remove("is-loading", "is-slow"); }
  getJson("api/agency.php?a=" + encodeURIComponent(slug))
    .catch(function () { return getJson("agencies/" + slug + ".json"); })
    .then(function (d) { init(d); loaded(); var m = location.search.match(/[?&]pay=([a-f0-9]{48})(?:&|$)/); if (m && !d.closed) payReturn(m[1]); })
    .catch(function () {
      loaded();
      ["app", "banner", "foot", "hero"].forEach(function (id) { $(id).hidden = true; });
      $("fail").hidden = false;
    });
})();
