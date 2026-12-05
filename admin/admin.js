(function () {
  "use strict";
  // Если сайт открыли по http, переходим на https (хостинг за прокси не всегда делает это сам)
  if (location.protocol === "http:" && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) { location.replace("https://" + location.host + location.pathname + location.search + location.hash); return; }
  var $ = function (id) { return document.getElementById(id); };
  var me = null, cfg = null, slug = "", tab = "orders";
  var MONTHS = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
  var DAYS = ["воскресенье", "понедельник", "вторник", "среда", "четверг", "пятница", "суббота"];
  function plural(n, one, few, many) { var m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many; }
  var STATUS = { "new": "Новая", confirmed: "Подтверждена", done: "Выполнена", cancelled: "Отменена" };
  var ADDON_ICONS = [["sack", "Мешок с подарком"], ["camera", "Фотоаппарат"], ["letter", "Письмо"], ["bubbles", "Пузыри"], ["candy", "Конфета"], ["cake", "Торт"], ["balloon", "Шарик"], ["music", "Музыка"], ["snowflake", "Снежинка"], ["car", "Машина"], ["star", "Звезда"], ["video", "Видео"], ["gift", "Подарок"]];

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function rub(n) { return Math.round(n).toLocaleString("ru-RU") + " ₽"; }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function iso(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function human(s) { var p = s.split("-"); return +p[2] + " " + MONTHS[+p[1] - 1]; }
  function uid(prefix) { return prefix + Math.random().toString(36).slice(2, 8); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function fmtPhone(p) { var d = String(p).replace(/\D/g, ""); return d.length === 11 ? "+7 (" + d.slice(1, 4) + ") " + d.slice(4, 7) + "-" + d.slice(7, 9) + "-" + d.slice(9) : p; }

  function flash(msg, bad) {
    var f = $("flash"); f.textContent = msg; f.className = "flash" + (bad ? " bad" : ""); f.hidden = false;
    void f.offsetWidth; f.classList.add("pulse");   // повторное сообщение тоже заметно: плашка вздрагивает при каждом ответе сервера
    clearTimeout(flash.t); flash.t = setTimeout(function () { f.hidden = true; }, bad ? 6000 : 4000);
  }

  function api(action, data) {
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = ctl && setTimeout(function () { ctl.abort(); }, 25000);
    return fetch("../api/admin.php?action=" + action, {
      method: "POST", credentials: "same-origin", signal: ctl ? ctl.signal : undefined,
      headers: { "Content-Type": "application/json", "X-CSRF": me ? me.csrf : "" },
      body: JSON.stringify(data || {})
    }).catch(function (e) {
      throw new Error(e && e.name === "AbortError" ? "Сервер долго не отвечает. Проверьте интернет и попробуйте ещё раз." : "Нет связи с сервером. Проверьте интернет.");
    }).then(function (r) {
      if (timer) clearTimeout(timer);
      return r.json().catch(function () { return { error: "Сервер ответил с ошибкой (код " + r.status + ")" }; }).then(function (j) {
        if (r.status === 401 && action !== "login") { showLogin(); throw new Error(j.error); }
        if (!r.ok) { var er = new Error(j.error || "Ошибка"); er.data = j; throw er; }
        return j;
      });
    });
  }

  /* ---------- вход ---------- */
  // прелоадер кабинета: только если сервер отвечает дольше полсекунды
  var slowTimer = setTimeout(function () { document.body.classList.add("is-slow"); }, 500);
  function loaded() { clearTimeout(slowTimer); document.body.classList.remove("is-slow"); }
  function showLogin() { loaded(); $("app").hidden = true; $("login").hidden = false; }
  $("loginForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var f = e.target;
    api("login", { login: f.login.value, password: f.password.value }).then(function (m) { f.password.value = ""; $("loginErr").hidden = true; start(m); })
      .catch(function (err) { $("loginErr").textContent = err.message; $("loginErr").hidden = false; });
  });
  $("logout").addEventListener("click", function () { api("logout").finally(function () { me = null; showLogin(); }); });

  function start(m) {
    loaded();
    me = m; billLoaded = Date.now();
    $("login").hidden = true; $("app").hidden = false;
    document.querySelectorAll(".super-only").forEach(function (x) { x.hidden = me.role !== "super"; });
    $("backToOwner").hidden = !(me.role === "super" && me.agency);
    if (!me.agency) { setTab(me.role === "super" ? "agencies" : "orders"); renderHeader(); return; }
    api("config_get").then(function (r) { cfg = r.config; slug = r.slug; renderHeader(); setTab(tab === "agencies" && me.role !== "super" ? "orders" : tab); subReturn(); });
  }
  // логотип и название — на главную кабинета: «Заявки» у агентства, «Агентства» у владельца
  function goHome() { if (me) setTab(me.agency ? "orders" : "agencies"); window.scrollTo({ top: 0, behavior: "smooth" }); }
  $("sideHome").addEventListener("click", goHome);
  $("sideHome").addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); goHome(); } });
  // владелец вошёл в агентство — кнопка возвращает в общий кабинет
  $("backToOwner").addEventListener("click", function () {
    if (Object.keys(dirty).some(function (k) { return dirty[k]; }) && !confirm("Есть несохранённые изменения. Выйти из агентства без сохранения?")) return;
    Object.keys(dirty).forEach(function (k) { markDirty(k, false); });
    api("agency_close").then(function (m) { cfg = null; slug = ""; tab = "agencies"; start(m); }).catch(function (err) { flash(err.message, true); });
  });
  function ruDate(v) { return /^\d{4}-\d{2}-\d{2}$/.test(v || "") ? v.slice(8, 10) + "." + v.slice(5, 7) + "." + v.slice(0, 4) : ""; }
  function days(n) { return n + " " + plural(n, "день", "дня", "дней"); }
  // Плашка об оплате и проверке страницы: видна агентству над вкладками
  function rubs(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ") + " ₽"; }
  function leftText(sec) { var h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60); return (h ? h + " ч " : "") + m + " мин"; }
  var billLoaded = Date.now();
  function renderBill() {
    var bar = $("billBar"), a = me.agency;
    if (!a || !a.billing || a.billing.status === "demo") { bar.hidden = true; return; }
    var b = a.billing, pr = a.price || {}, cls = "bill", html = "", season = ruDate(b.seasonEnd);
    var left = Math.max(0, (pr.earlyLeft || 0) - Math.floor((Date.now() - billLoaded) / 1000));
    var early = pr.early && left > 0, amount = pr.season ? (early ? pr.priceEarly : pr.priceFull) : (pr.priceMonth || pr.amount);
    // онлайн-оплата, если владелец подключил ЮKassa; иначе — написать владельцу
    var pay = a.payOnline ? ' <button class="btn small" type="button" id="subPay">Оплатить ' + rubs(amount) + "</button>"
      : ' <a class="btn small" href="' + esc(me.contact) + '" target="_blank" rel="noopener noreferrer">Написать об оплате</a>';
    var offer = early ? " <b>Оплатите новогодний сезон сейчас за " + rubs(pr.priceEarly) + "</b> — цена действует ещё " + leftText(left) + ", потом " + rubs(pr.priceFull) + "."
      : pr.season ? " Новогодний сезон, доступ по " + ruDate(pr.until || b.seasonEnd) + " — " + rubs(amount) + "." : " Месяц доступа, по " + ruDate(pr.until) + " — " + rubs(amount) + ".";
    if (!a.active) { cls += " info"; html = "<span><b>Страница на проверке.</b> Скоро откроем её для клиентов. Пока настройте цены и оформление — по ссылке «Страница записи» видно, как она выглядит." + (early ? offer : "") + "</span>" + (early ? pay : ""); }
    else if (b.status === "free") { cls += early ? " warn" : b.daysLeft <= 3 ? " warn" : " info"; html = "<span><b>Бесплатно ещё " + days(b.daysLeft) + "</b>, по " + ruDate(b.lastDay) + " включительно." + offer + "</span>" + pay; }
    else if (b.status === "paid") { if (b.daysLeft > 3) { bar.hidden = true; return; } cls += " warn"; html = "<span><b>Оплачено по " + ruDate(b.paidUntil) + "</b>, осталось " + days(b.daysLeft) + ".</span>" + pay; }
    else if (b.status === "grace") { cls += " bad"; html = "<span><b>Срок доступа закончился.</b> Страница записи закроется " + ruDate(b.closesOn) + " (через " + days(b.daysLeft) + ")." + offer + "</span>" + pay; }
    else if (b.status === "closed") { cls += " bad"; html = "<span><b>Страница записи закрыта.</b> Клиенты видят только ваш телефон. Заявки и настройки сохранены, после оплаты всё сразу включится." + offer + "</span>" + pay; }
    bar.className = cls; bar.innerHTML = html; bar.hidden = !html;
  }
  setInterval(function () { if (me && me.agency && me.agency.price && me.agency.price.early) renderBill(); }, 30000);
  document.addEventListener("click", function (e) {
    if (!e.target.closest || !e.target.closest("#subPay")) return;
    var btn = e.target.closest("#subPay"); btn.disabled = true;
    api("sub_start").then(function (r) { if (/^https:\/\//.test(r.url || "")) location.href = r.url; else btn.disabled = false; })
      .catch(function (err) { btn.disabled = false; flash(err.message, true); });
  });
  // вернулись из ЮKassa: сервер сам проверяет платёж
  function subReturn() {
    if (!/[?&]paid=1/.test(location.search) || !me.agency) return;
    history.replaceState(null, "", location.pathname);
    var n = 0;
    (function ask() {
      api("sub_check").then(function (r) {
        if (r.status === "succeeded") { me.agency.billing = r.billing; renderBill(); flash("Оплата получена. Доступ открыт до " + ruDate(r.billing.paidUntil) + ". Спасибо!"); return; }
        if (r.status === "pending" && ++n < 6) { flash("Проверяем оплату…"); setTimeout(ask, 3000); return; }
        flash(r.status === "canceled" ? "Оплата не прошла или была отменена" : "Оплата пока не подтвердилась. Если деньги списались, доступ откроется в течение нескольких минут.", true);
      }).catch(function (err) { flash(err.message, true); });
    })();
  }
  function renderHeader() {
    renderBill();
    $("agencyTitle").textContent = me.agency ? me.agency.name : "Аниматорская Система";
    $("agencySub").textContent = me.agency ? (isSolo() ? "Частный аниматор" : "Праздничное агентство") + (cfg && cfg.city ? " · " + cfg.city : "") : "Владелец сервиса";
    $("agencyLogo").src = me.agency && cfg && /^uploads\/logos\//.test(cfg.logo || "") ? "../" + cfg.logo : "../assets/img/logo-white.svg";
    $("supportLink").href = me.contact || "https://t.me/rodionfrontend"; $("supportLink").title = "Написать в техподдержку в Telegram";
    var pl = $("publicLink");
    if (me.agency) { pl.href = "../" + me.agency.slug; pl.hidden = false; } else pl.hidden = true;
    document.querySelectorAll("#tabs button").forEach(function (b) { if (b.dataset.tab !== "agencies" && b.dataset.tab !== "site") b.disabled = !me.agency; });
  }

  /* ---------- вкладки ---------- */
  $("tabs").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b || b.disabled || b.dataset.tab === tab) return;
    if (dirty[tab] && !confirm("На этой вкладке есть несохранённые изменения. Уйти без сохранения?")) return;
    if (dirty[tab]) markDirty(tab, false);
    setTab(b.dataset.tab);
  });
  var PAGES = {
    orders: ["Заявки", "Заявки с сайта и внесённые вручную: телефоны, адреса, статусы, суммы."],
    schedule: ["Расписание", "Часы работы, число выездов, загрузка по часам и заказы по телефону."],
    prices: ["Цены и услуги", "Кто приедет, какие программы и сколько это стоит."],
    content: ["Оформление", "Как выглядит ваша страница записи: картинки, цвета, портфолио, тексты и баннер."],
    notify: ["Уведомления", "Куда приходят новые заявки и ночные копии всех заявок."],
    settings: ["Настройки", "Название, сезон, реквизиты, предоплата и пароль."],
    agencies: ["Агентства", "Подключённые агентства, оплата и настройки сервиса."],
    site: ["Главная страница", "Тексты сайта для агентств. После сохранения сразу появляются на сайте."]
  };
  function setTab(t) {
    tab = t;
    $("pageTitle").textContent = PAGES[t][0]; $("pageSub").textContent = PAGES[t][1];
    document.querySelectorAll("#tabs button").forEach(function (b) { b.setAttribute("aria-current", b.dataset.tab === t ? "true" : "false"); });
    document.querySelectorAll(".tab").forEach(function (s) { s.hidden = s.id !== "tab-" + t; });
    if (t === "orders") loadOrders();
    if (t === "schedule") { renderHours(); loadSchedule(); }
    if (t === "prices") renderPrices();
    if (t === "settings" || t === "content" || t === "notify") renderSettings();
    if (t === "agencies") { loadAgencies(); loadOwner(); }
    if (t === "site") loadSite();
  }

  /* ---------- заявки ---------- */
  function defaultDates() {
    if (!$("ordFrom").value) setDate($("ordFrom"), iso(new Date()));
    if (!$("ordTo").value && cfg) setDate($("ordTo"), cfg.season.end);
  }
  ["ordReload"].forEach(function (id) { $(id).addEventListener("click", loadOrders); });
  $("ordExport").addEventListener("click", function () {
    api("orders_export").then(function (r) {
      var url = URL.createObjectURL(new Blob([r.csv], { type: "text/csv;charset=utf-8" })), a = document.createElement("a");
      a.href = url; a.download = r.filename; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
      flash("Таблица скачана: все заявки за сезон, открывается в Excel");
    }).catch(function (e) { flash(e.message, true); });
  });
  ["ordFrom", "ordTo", "ordStatus"].forEach(function (id) { $(id).addEventListener("change", loadOrders); });

  function years(a) { var n = parseInt(a, 10); return String(+a) === String(a).trim() && n > 0 && n < 19 ? n + " " + plural(n, "год", "года", "лет") : a; }
  function statusSelect(o) {
    return '<select class="st-select st-' + esc(o.status) + '" data-order="' + o.id + '" aria-label="Статус заявки № ' + o.id + '">' +
      Object.keys(STATUS).map(function (k) { return '<option value="' + k + '"' + (k === o.status ? " selected" : "") + ">" + STATUS[k] + "</option>"; }).join("") + "</select>";
  }
  function loadOrders() {
    defaultDates();
    api("orders", { from: $("ordFrom").value, to: $("ordTo").value }).then(function (r) {
      var st = $("ordStatus").value;
      var list = r.orders.filter(function (o) { return !st || o.status === st; });
      renderFunnel(r.orders, st);
      $("ordCount").textContent = list.length ? list.length + " " + plural(list.length, "заявка", "заявки", "заявок") : "";
      if (!list.length) { $("orders").innerHTML = '<div class="card empty"><b>Заявок нет</b><p class="muted">За выбранные даты' + (st ? " с таким статусом" : "") + " заявок не было. Измените период или статус.</p></div>"; return; }
      if (ordView === "table") {
        // после смены статуса таблица перерисовывается — оставляем её прокрутку на месте
        var ow = $("orders").querySelector(".ord-table-wrap"), sl = ow ? ow.scrollLeft : 0, stp = ow ? ow.scrollTop : 0;
        $("orders").innerHTML = ordersTable(list);
        var nw = $("orders").querySelector(".ord-table-wrap"); if (nw) { nw.scrollLeft = sl; nw.scrollTop = stp; }
        return;
      }
      $("orders").innerHTML = list.map(function (o) {
        var d = o.data || {}, ch = find(cfg.characters, d.character), pr = find(cfg.programs, d.program), ow = ordWhat(d);
        var kids = (d.children || []).map(function (c) { return esc(c.name) + (c.age ? ", " + esc(years(c.age)) : ""); }).join("; ");
        var addons = (d.addons || []).map(function (id) { var a = find(cfg.addons, id); return a ? esc(a.title) : ""; }).filter(Boolean).join(", ");
        var extra = (d.age != null ? "<dt>Возраст</dt><dd>" + esc(years(d.age)) + "</dd>" : "") + (addons ? "<dt>Допы</dt><dd>" + addons + "</dd>" : "") + (kids ? "<dt>Дети</dt><dd>" + kids + "</dd>" : "") +
          (d.answers || []).map(function (qa) { return "<dt>" + esc(qa.q) + "</dt><dd>" + esc(qa.a) + "</dd>"; }).join("") + (d.comment ? "<dt>Пожелания</dt><dd>" + esc(d.comment) + "</dd>" : "");
        return '<article class="card order' + (o.status === "cancelled" ? " is-cancelled" : "") + '">' +
          '<div class="o-when"><b>' + human(o.visit_date) + "</b><span>" + esc(o.visit_time) + "</span><small>" + DAYS[new Date(o.visit_date + "T12:00").getDay()] + " · № " + o.id + "</small></div>" +
          '<div class="o-what">' + (d.occasion && find(cfg.occasions, d.occasion) ? '<span class="o-occ">' + esc(find(cfg.occasions, d.occasion).title) + "</span>" : "") + "<b>" + esc(ow[0]) + "</b><p>" + esc(ow[1]) + "</p>" + (extra ? "<dl>" + extra + "</dl>" : "") + "</div>" +
          '<div class="o-who"><b>' + esc(o.name) + "</b>" + (o.phone ? '<a href="tel:+' + esc(String(o.phone).replace(/\D/g, "")) + '">' + esc(fmtPhone(o.phone)) + "</a>" : "") + "<p>" + esc(o.address) + "</p>" +
          '<span class="src src-' + esc(o.source || "site") + '">' + esc(SOURCE[o.source] || SOURCE.site) + "</span></div>" +
          '<div class="o-side"><div class="sum">' + (d.pick ? "Цена не названа" : rub(o.total)) + '</div><label class="st-label">Статус заявки' + statusSelect(o) + "</label>" +
          (+o.prepaid > 0 ? '<span class="o-online">Оплачено онлайн: ' + rubs(+o.prepaid) + "</span>" : "") +
          '<label class="o-paid"><input type="checkbox" data-paid="' + o.id + '"' + (+o.paid ? " checked" : "") + "> Предоплата получена</label>" +
          '<button type="button" class="o-del" data-del-order="' + o.id + '">Удалить</button></div></article>';
      }).join("");
    }).catch(function (e) { flash(e.message, true); });
  }
  // Вид списка: карточки или таблица. Выбор запоминается в этом браузере
  var ordView = "cards";
  try { if (localStorage.getItem("ordView") === "table") ordView = "table"; } catch (e) {}
  function syncViewSw() { document.querySelectorAll(".view-sw [data-view]").forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.view === ordView ? "true" : "false"); }); }
  syncViewSw();
  document.querySelector(".view-sw").addEventListener("click", function (e) {
    var b = e.target.closest("[data-view]"); if (!b || b.dataset.view === ordView) return;
    ordView = b.dataset.view; try { localStorage.setItem("ordView", ordView); } catch (err) {}
    syncViewSw(); loadOrders();
  });
  // Что заказали: [заголовок, подпись]. Подбор — без персонажа и программы; счётчик — словом агентства
  function ordWhat(d) {
    var ch = find(cfg.characters, d.character), pr = find(cfg.programs, d.program), L = String((cfg.kids || {}).label || "").trim();
    var cnt = L ? L.charAt(0).toUpperCase() + L.slice(1) + ": " + d.kids : d.kids + " " + plural(+d.kids || 0, "ребёнок", "ребёнка", "детей");
    if (d.extras && d.extras.length) cnt += ", ещё " + d.extras.map(function (e) { return String(e.t).toLowerCase() + (e.n > 1 ? " × " + e.n : ""); }).join(", ");
    else if (+d.teams > 1) cnt += ", " + d.teams + " " + plural(+d.teams, "выезд", "выезда", "выездов");
    if (d.pick) return ["Подбор программы", "Клиент просит помочь выбрать · " + cnt];
    return [ch ? ch.title : d.character, (pr ? pr.title + ", " + pr.minutes + " мин" : d.program) + " · " + cnt];
  }
  function ordersTable(list) {
    var rows = list.map(function (o) {
      var d = o.data || {}, ch = find(cfg.characters, d.character), pr = find(cfg.programs, d.program), oc = d.occasion && find(cfg.occasions, d.occasion), ow = ordWhat(d);
      var addons = (d.addons || []).map(function (id) { var a = find(cfg.addons, id); return a ? a.title : ""; }).filter(Boolean).join(", ");
      var kids = (d.children || []).map(function (c) { return c.name + (c.age ? ", " + years(c.age) : ""); }).join("; ");
      var more = [d.age != null && "Возраст: " + years(d.age), addons && "Допы: " + addons, kids && "Дети: " + kids].concat((d.answers || []).map(function (qa) { return qa.q + ": " + qa.a; })).concat([d.comment && "Пожелания: " + d.comment]).filter(Boolean).join(" · ");
      return '<tr' + (o.status === "cancelled" ? ' class="is-cancelled"' : "") + ">" +
        '<td class="t-when"><b>' + human(o.visit_date) + "</b> " + esc(o.visit_time) + "<small>" + DAYS[new Date(o.visit_date + "T12:00").getDay()] + "</small><small>№ " + o.id + "</small></td>" +
        '<td class="t-what">' + (oc ? '<span class="o-occ">' + esc(oc.title) + "</span>" : "") + "<b>" + esc(ow[0]) + "</b><small>" + esc(ow[1]) + "</small></td>" +
        '<td class="t-who"><b>' + esc(o.name) + "</b>" + (o.phone ? '<a href="tel:+' + esc(String(o.phone).replace(/\D/g, "")) + '">' + esc(fmtPhone(o.phone)) + "</a>" : "") + "<small>" + esc(SOURCE[o.source] || SOURCE.site) + "</small></td>" +
        '<td class="t-sum">' + (d.pick ? "по запросу" : rub(o.total)) + (+o.prepaid > 0 ? '<small class="t-online">онлайн ' + rubs(+o.prepaid) + "</small>" : "") + "</td>" +
        '<td class="t-st">' + statusSelect(o) + "</td>" +
        '<td class="t-paid"><input type="checkbox" data-paid="' + o.id + '"' + (+o.paid ? " checked" : "") + ' aria-label="Предоплата по заявке № ' + o.id + ' получена"></td>' +
        '<td class="t-addr">' + esc(o.address) + "</td>" +
        '<td class="t-more">' + (more ? esc(more) : '<span class="muted-dash">—</span>') + "</td>" +
        '<td class="t-del"><button type="button" class="o-del" data-del-order="' + o.id + '" aria-label="Удалить заявку № ' + o.id + '" title="Удалить">✕</button></td></tr>';
    }).join("");
    return '<div class="card ord-table-wrap"><table class="ord-table"><thead><tr><th>Когда</th><th>Что заказали</th><th>Клиент</th><th class="t-sum">Сумма</th><th>Статус</th><th title="Предоплата получена">Предоплата</th><th>Адрес</th><th>Допы, дети, пожелания</th><th></th></tr></thead><tbody>' + rows + "</tbody></table></div>";
  }
  var SOURCE = { site: "С сайта", phone: "Телефон", messenger: "Мессенджер", repeat: "Постоянный клиент", other: "Другое" };
  // Воронка: сколько заявок и на какую сумму в каждом статусе за выбранные даты; нажатие — показать только их
  function renderFunnel(all, st) {
    var keys = ["new", "confirmed", "done", "cancelled"], names = { "new": "Новые", confirmed: "Подтверждены", done: "Выполнены", cancelled: "Отменены" };
    var by = {}; keys.forEach(function (k) { by[k] = { n: 0, sum: 0 }; });
    all.forEach(function (o) { if (by[o.status]) { by[o.status].n++; by[o.status].sum += +o.total; } });
    var work = by["new"].sum + by.confirmed.sum + by.done.sum;
    var src = {}; all.forEach(function (o) { if (o.status !== "cancelled") { var k = o.source || "site"; src[k] = (src[k] || 0) + 1; } });
    $("ordFunnel").innerHTML = keys.map(function (k) {
      return '<button type="button" class="fn fn-' + k + (st === k ? " is-on" : "") + '" data-fn="' + k + '"><span>' + names[k] + "</span><b>" + rub(by[k].sum) + "</b><small>" + by[k].n + " " + plural(by[k].n, "заявка", "заявки", "заявок") + "</small></button>";
    }).join("") + '<div class="fn fn-total"><span>Всего без отменённых</span><b>' + rub(work) + "</b><small>" +
      (Object.keys(src).map(function (k) { return esc(SOURCE[k] || k) + ": " + src[k]; }).join(" · ") || "заявок нет") + "</small></div>";
  }
  $("ordFunnel").addEventListener("click", function (e) {
    var b = e.target.closest("[data-fn]"); if (!b) return;
    $("ordStatus").value = $("ordStatus").value === b.dataset.fn ? "" : b.dataset.fn; loadOrders();
  });
  // справочники в выпадающих списках формы ручной заявки и заказа по телефону
  function fillRefs() {
    var on = function (x) { return !x.off; };
    document.querySelectorAll(".js-chars").forEach(function (sel) { var v = sel.value; sel.innerHTML = cfg.characters.filter(on).map(function (c) { return '<option value="' + esc(c.id) + '">' + esc(c.title) + "</option>"; }).join(""); if (v) sel.value = v; });
    document.querySelectorAll(".js-progs").forEach(function (sel) { var v = sel.value; sel.innerHTML = cfg.programs.filter(on).map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(p.title) + ", " + esc(p.minutes) + " мин</option>"; }).join(""); if (v) sel.value = v; });
  }
  // ручная заявка: если на это время всё занято, сервер спросит, записать ли сверх
  function addOrder(data, done) {
    return api("order_add", data).then(done).catch(function (err) {
      if (err.data && err.data.busy && confirm(err.message)) { data.force = true; return api("order_add", data).then(done).catch(function (e2) { flash(e2.message, true); }); }
      flash(err.message, true);
    });
  }
  $("ordAddBtn").addEventListener("click", function () {
    var f = $("addOrder"); f.hidden = !f.hidden; if (f.hidden) return;
    fillRefs(); if (!f.date.value) setDate(f.date, $("ordFrom").value || iso(new Date())); if (!f.time.value) f.time.value = "12:00";
    f.scrollIntoView({ behavior: "smooth", block: "start" }); setTimeout(function () { f.time.focus({ preventScroll: true }); }, 300);
  });
  $("addOrderCancel").addEventListener("click", function () { $("addOrder").hidden = true; });
  $("addOrder").addEventListener("submit", function (e) {
    e.preventDefault(); var f = e.target, d = {};
    ["date", "time", "character", "program", "name", "phone", "address", "kids", "source", "status", "total", "comment"].forEach(function (k) { d[k] = f[k].value.trim(); });
    addOrder(d, function (r) {
      flash("Заявка № " + r.id + " добавлена на " + human(d.date) + ", " + d.time + " — " + rub(r.total));
      ["time", "name", "phone", "address", "total", "comment"].forEach(function (k) { f[k].value = ""; }); f.kids.value = 1; f.hidden = true; loadOrders();
    });
  });
  $("orders").addEventListener("change", function (e) {
    var pid = e.target.dataset.paid;
    if (pid) { api("order_paid", { id: +pid, paid: e.target.checked }).then(function () { flash("Заявка № " + pid + ": " + (e.target.checked ? "предоплата отмечена" : "отметка о предоплате снята")); }).catch(function (err) { e.target.checked = !e.target.checked; flash(err.message, true); }); return; }
    var id = e.target.dataset.order; if (!id) return;
    e.target.className = "st-select st-" + e.target.value;
    api("order_status", { id: +id, status: e.target.value }).then(function () { flash("Статус заявки № " + id + ": " + STATUS[e.target.value].toLowerCase()); loadOrders(); }).catch(function (err) { flash(err.message, true); });
  });
  $("orders").addEventListener("click", function (e) {
    var id = e.target.dataset.delOrder; if (!id) return;
    if (!confirm("Удалить заявку № " + id + " навсегда? Данные клиента тоже удалятся, восстановить их будет нельзя.\n\nЕсли заказ просто не состоялся, лучше поставьте статус «Отменена».")) return;
    api("order_delete", { id: +id }).then(function () { flash("Заявка № " + id + " удалена"); loadOrders(); }).catch(function (err) { flash(err.message, true); });
  });
  function find(list, id) { return (list || []).filter(function (x) { return x.id === id; })[0]; }

  /* ---------- расписание ---------- */
  function trips(n) { return n + " " + plural(n, "выезд", "выезда", "выездов"); }
  var schSlots = [];
  function shiftDay(n) { var d = new Date($("schDate").value + "T12:00"); d.setDate(d.getDate() + n); setDate($("schDate"), iso(d)); loadSchedule(); }
  $("schPrev").addEventListener("click", function () { shiftDay(-1); });
  $("schNext").addEventListener("click", function () { shiftDay(1); });
  $("schDate").addEventListener("change", loadSchedule);
  var HOURS_FIELDS = [["hours.from", "Первый визит в", "time"], ["hours.to", "Последний визит в", "time"], ["hours.lastDay.date", "Особый день, например 31 декабря", "date"], ["hours.lastDay.to", "Особый день: последний визит в", "time"],
    ["pairs", "Сколько выездов одновременно", "number"], ["travelMinutes", "Дорога между визитами, мин", "number"], ["leadHours", "Заказ минимум за, часов", "number"]];
  function isSolo() { return !!(me && me.agency && me.agency.kind === "solo"); }
  // частный аниматор работает один: поля «сколько выездов одновременно» у него нет
  function renderHours() { $("hoursForm").innerHTML = HOURS_FIELDS.filter(function (f) { return !(isSolo() && f[0] === "pairs"); }).map(fieldHtml).join(""); }
  $("saveHours").addEventListener("click", function () {
    var c = clone(cfg);
    document.querySelectorAll("#hoursForm [data-path]").forEach(function (i) { setPath(c, i.dataset.path, i.type === "number" ? (i.value === "" ? 0 : +i.value) : i.value.trim()); });
    if (c.hours && c.hours.lastDay && !c.hours.lastDay.date) delete c.hours.lastDay;
    api("config_save", { config: c }).then(function (r) { cfg = r.config || c; flash("Часы работы сохранены. Они уже на странице записи."); renderHours(); loadSchedule(); })
      .catch(function (e) { flash(e.message, true); });
  });
  function loadSchedule() {
    if (!$("schDate").value) { var t = new Date(); t.setDate(t.getDate() + 1); setDate($("schDate"), iso(t)); }
    var day = $("schDate").value;
    $("schDayName").textContent = human(day) + ", " + DAYS[new Date(day + "T12:00").getDay()];
    api("schedule", { date: day }).then(function (r) {
      schSlots = r.slots;
      renderCap(r.capDay || []);
      $("schSlots").innerHTML = r.slots.length ? r.slots.map(function (s, i) {
        var free = Math.max(0, s.total - s.busy), pct = Math.min(100, Math.round(s.busy / s.total * 100));
        return '<div class="slot-row"><b>' + s.time + '</b><div class="meter"><i class="' + (pct >= 100 ? "full" : pct >= 50 ? "mid" : "") + '" data-w="' + pct + '"></i></div>' +
          "<span>" + (free ? "свободно " + free + " из " + s.total : "занято") + "</span>" +
          (free ? '<button class="btn ghost small" type="button" data-close="' + i + '">Закрыть</button>' : "<span></span>") + "</div>";
      }).join("") : '<p class="muted">В этот день записи нет: он вне сезона.</p>';
      // ширину задаём из скрипта: атрибут style запрещён политикой безопасности
      document.querySelectorAll("#schSlots .meter i").forEach(function (i) { i.style.width = i.dataset.w + "%"; });
      $("closeDay").hidden = !r.slots.some(function (s) { return s.busy < s.total; });
      var keep = $("blockTime").value;   // выбранное время не сбрасываем после «Записать»
      $("blockTime").innerHTML = r.slots.map(function (s) { return "<option" + (s.busy >= s.total ? " disabled" : "") + ">" + s.time + "</option>"; }).join("");
      if (keep && r.slots.some(function (s) { return s.time === keep && s.busy < s.total; })) $("blockTime").value = keep;
      fillRefs();
      // часы одного заказа по телефону показываем одной строкой: «12:00–14:00»
      var groups = [], byGrp = {};
      r.blocks.forEach(function (b) {
        var key = b.grp ? "g" + b.grp : "i" + b.id;
        if (!byGrp[key]) { byGrp[key] = { id: b.id, from: b.visit_time, to: b.visit_time, teams: +b.teams, note: b.note }; groups.push(byGrp[key]); }
        else byGrp[key].to = b.visit_time;
      });
      $("schBlocks").innerHTML = groups.length ? groups.map(function (g) {
        var what = g.teams >= (+cfg.pairs || 1) ? "закрыто полностью" : "занят" + (g.teams > 1 ? "о " : " ") + trips(g.teams);
        var end = (parseInt(g.to, 10) + 1) % 24;
        var when = g.from === g.to ? g.from : g.from + "–" + pad(end) + ":00";
        return '<div class="list-row"><span><b>' + esc(when) + "</b> · " + what + (g.note ? " · " + esc(g.note) : "") + '</span><button class="btn ghost small" data-block="' + g.id + '">Вернуть</button></div>';
      }).join("") : '<p class="muted">Ничего не закрыто</p>';
      $("schOrders").innerHTML = r.orders.length ? r.orders.map(function (o) {
        return '<div class="list-row"><span><b>' + esc(o.visit_time) + "</b> " + esc(o.name) + (o.address ? " · " + esc(o.address) : "") + ' <span class="src src-' + esc(o.source || "site") + '">' + esc(SOURCE[o.source] || SOURCE.site) + '</span></span><span class="st st-' + esc(o.status) + '">' + STATUS[o.status] + "</span></div>";
      }).join("") : '<p class="muted">Заявок на этот день нет</p>';
    }).catch(function (e) { flash(e.message, true); });
  }
  function closeSlots(list) {
    var day = $("schDate").value;
    return list.reduce(function (p, s) {
      return p.then(function () { return api("block_add", { date: day, time: s.time, teams: s.total - s.busy, note: "" }); });
    }, Promise.resolve());
  }
  $("schSlots").addEventListener("click", function (e) {
    var i = e.target.dataset.close; if (i == null) return;
    var s = schSlots[+i];
    closeSlots([s]).then(function () { flash(s.time + " закрыто"); loadSchedule(); }).catch(function (err) { flash(err.message, true); });
  });
  $("closeDay").addEventListener("click", function () {
    var open = schSlots.filter(function (s) { return s.busy < s.total; });
    if (!open.length || !confirm("Закрыть весь день " + human($("schDate").value) + "? На сайте на этот день больше не запишутся. Заявки, которые уже есть, останутся.")) return;
    closeSlots(open).then(function () { flash("День закрыт"); loadSchedule(); }).catch(function (err) { flash(err.message, true); loadSchedule(); });
  });
  $("blockForm").addEventListener("submit", function (e) {
    e.preventDefault(); var f = e.target;
    var d = { date: $("schDate").value, time: f.time.value, character: f.character.value, program: f.program.value, name: f.name.value.trim(), phone: f.phone.value.trim(), address: f.address.value.trim(), source: "phone", status: "confirmed" };
    addOrder(d, function (r) { f.name.value = ""; f.phone.value = ""; f.address.value = ""; flash("Заказ № " + r.id + " записан на " + d.time + " — " + rub(r.total) + ". Он есть во вкладке «Заявки»"); loadSchedule(); });
  });
  // число выездов на выбранный день: на весь день и с определённого времени
  var capRules = [];
  function renderCap(rules) {
    var solo = isSolo(); $("capDay").hidden = solo;
    capRules = rules.length ? rules.map(function (r) { return { from: r.from, pairs: +r.pairs }; }) : [{ from: cfg.hours.from, pairs: +cfg.pairs }];
    if (capRules[0].from > cfg.hours.from) capRules.unshift({ from: cfg.hours.from, pairs: +cfg.pairs });
    $("schPairs").textContent = rules.length ? "Для этого дня своё число" : "Как обычно: " + trips(+cfg.pairs);
    drawCap();
  }
  function drawCap() {
    $("capRules").innerHTML = capRules.map(function (r, i) {
      return '<div class="cap-row">' + (i === 0 ? "<span>С начала дня</span>" : '<label>С <input type="time" step="1800" data-cap-from="' + i + '" value="' + esc(r.from) + '"></label>') +
        '<label><input type="number" min="0" max="50" data-cap-n="' + i + '" value="' + r.pairs + '"> ' + plural(r.pairs, "выезд", "выезда", "выездов") + "</label>" +
        (i ? '<button type="button" class="btn ghost small" data-cap-del="' + i + '" aria-label="Убрать">×</button>' : "<span></span>") + "</div>";
    }).join("");
  }
  $("capRules").addEventListener("input", function (e) {
    var i = e.target.dataset.capN != null ? +e.target.dataset.capN : e.target.dataset.capFrom != null ? +e.target.dataset.capFrom : -1; if (i < 0) return;
    if (e.target.dataset.capN != null) capRules[i].pairs = Math.max(0, Math.min(50, +e.target.value || 0)); else capRules[i].from = e.target.value;
  });
  $("capRules").addEventListener("click", function (e) { var i = e.target.dataset.capDel; if (i == null) return; capRules.splice(+i, 1); drawCap(); });
  $("capAdd").addEventListener("click", function () { capRules.push({ from: "17:00", pairs: capRules[capRules.length - 1].pairs }); drawCap(); });
  $("capSave").addEventListener("click", function () {
    var rules = capRules.filter(function (r) { return r.from; }).map(function (r, i) { return { from: i === 0 ? "00:00" : r.from, pairs: r.pairs }; });
    api("cap_day_save", { date: $("schDate").value, rules: rules }).then(function (r) { cfg = r.config; flash("Число выездов на " + human($("schDate").value) + " сохранено. Оно уже на странице записи."); loadSchedule(); }).catch(function (err) { flash(err.message, true); });
  });
  $("schBlocks").addEventListener("click", function (e) {
    var id = e.target.dataset.block; if (!id) return;
    api("block_remove", { id: +id }).then(function () { flash("Время снова открыто"); loadSchedule(); }).catch(function (err) { flash(err.message, true); });
  });

  /* ---------- редактор списков: карточки с текстом, поля — по кнопке «Изменить» ---------- */
  // fields: [{k, label, type: text|number|date|time|select|percent|mult|photo, options, num, long}]
  function fieldText(f, v) {
    if (v == null || v === "") return "";
    if (f.type === "select") { var o = (f.options || []).filter(function (x) { return x[0] === v; })[0]; return o ? o[1] : v; }
    if (f.type === "percent") return Math.round(v * 100) + "%";
    if (f.type === "mult") return "×" + String(v).replace(".", ",");
    if (f.type === "date") return isoToRu(v);
    if (f.type === "number") return /₽/.test(f.label) ? rub(+v) : f.k === "minutes" ? v + " мин" : String(v);
    if (f.type === "checks") { if (!v.length) return f.none || "не выбраны"; if (f.allText && v.length === f.options().length) return f.allText; var names = (f.options() || []).filter(function (o) { return v.indexOf(o[0]) > -1; }).map(function (o) { return o[1] || "без названия"; }); return names.length > 2 ? names.slice(0, 2).join(", ") + " и ещё " + (names.length - 2) : names.join(", "); }
    if (f.type === "check") return v ? (f.on || "да") : "";
    return String(v);
  }
  function isTextField(f) { return !f.type || f.type === "text"; }
  // opts: {icon, add: «Добавить персонажа», grid: карточки в ряд, toggle: статус «Активен / Скрыт», thumb: "photo" | "icon"}
  var ICON_THUMB = { gift: "p-gift", tree: "p-tree", ball: "p-ball", cake: "p-cake", balloon: "p-balloon", star: "p-star", music: "p-music" };
  function rowsEditor(title, hint, rows, fields, newRow, max, opts) {
    opts = opts || {};
    var box = document.createElement("div"); box.className = "card ed" + (opts.grid ? " ed-grid" : "");
    var data = clone(rows || []), open = {}, menu = -1, dragFrom = -1;
    function input(f, r, i) {
      var v = r[f.k];
      if (f.type === "photo") return imgBox(f.kind || "char", r.id, r[f.k]);
      if (f.type === "checks") {
        var opts = f.options();
        return '<span class="re-checks">' + (opts.length ? opts.map(function (o) { return '<label class="row"><input type="checkbox" data-i="' + i + '" data-k="' + f.k + '" value="' + esc(o[0]) + '"' + ((v || []).indexOf(o[0]) > -1 ? " checked" : "") + "> " + esc(o[1] || "Без названия") + "</label>"; }).join("") : '<i class="muted">Сначала добавьте ниже</i>') + "</span>";
      }
      if (f.type === "check") return '<input type="checkbox" data-i="' + i + '" data-k="' + f.k + '"' + (v ? " checked" : "") + ">";
      if (f.type === "select") return "<select data-i=\"" + i + "\" data-k=\"" + f.k + "\">" + f.options.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === (v == null ? "" : String(v)) ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join("") + "</select>";
      if (f.long) return '<textarea class="auto" rows="2" data-i="' + i + '" data-k="' + f.k + '"' + (f.ph ? ' placeholder="' + esc(f.ph) + '"' : "") + ">" + esc(v == null ? "" : v) + "</textarea>";
      if (f.type === "percent") v = v == null ? "" : Math.round(v * 100);
      var type = f.type === "percent" || f.type === "number" || f.type === "mult" ? "number" : f.type === "md" ? "text" : (f.type || "text");
      var step = f.type === "mult" ? ' step="0.05" min="0.1"' : f.type === "percent" ? ' step="1" min="0" max="100"' : f.type === "number" ? ' step="1" min="0"' : "";
      return '<input type="' + type + '"' + step + ' data-i="' + i + '" data-k="' + f.k + '" value="' + esc(v == null ? "" : v) + '"' + (f.ph ? ' placeholder="' + esc(f.ph) + '"' : "") + ">";
    }
    function shown(f) { return !f.hidden || !f.hidden(); }
    function form(r, i) {
      return '<div class="re-form">' + fields.filter(shown).map(function (f) {
        if (f.type === "photo") return '<div class="re-photo' + (f.half ? " half" : "") + '"><span class="re-label">' + esc(f.label) + "</span>" + input(f, r, i) + "</div>";
        if (f.type === "checks") return '<div class="wide re-checkbox"><span class="re-label">' + esc(f.label) + "</span>" + input(f, r, i) + "</div>";
        if (f.type === "check") return '<label class="row wide">' + input(f, r, i) + " " + esc(f.label) + "</label>";
        return '<label class="' + (f.long || (isTextField(f) && fields.filter(isTextField).length === 1) ? "wide" : "") + '">' + esc(f.label) + input(f, r, i) + "</label>";
      }).join("") + "</div>";
    }
    function thumb(r) {
      if (opts.thumb === "photo") return '<span class="re-thumb">' + (/^uploads\//.test(r.photo || "") ? '<img src="../' + esc(r.photo) + '" alt="">' : "<i>нет фото</i>") + "</span>";
      if (opts.thumb === "icon" && r.icon === "own" && /^uploads\//.test(r.img || "")) return '<span class="re-thumb"><img src="../' + esc(r.img) + '" alt=""></span>';
      if (opts.thumb === "icon" && r.icon === "none") return '<span class="re-thumb re-ico"><i>—</i></span>';
      if (opts.thumb === "icon") return '<span class="re-thumb re-ico"><svg aria-hidden="true"><use href="#' + (ICON_THUMB[r.icon] || "p-tree") + '"/></svg></span>';
      return "";
    }
    function summary(r) {
      var texts = fields.filter(function (f) { return isTextField(f) && !f.noSub; }), first = texts[0];
      var head = first ? r[first.k] : "";
      var sub = texts.slice(1).map(function (f) { return r[f.k]; }).filter(Boolean).join(" · ");
      var range = fields.some(function (f) { return f.k === "from"; }) && fields.some(function (f) { return f.k === "to"; });
      var chips = fields.filter(function (f) { return shown(f) && !isTextField(f) && f.type !== "photo" && !f.noChip && !(range && f.k === "to"); }).map(function (f) {
        if (range && f.k === "from" && f.type === "md") return '<span class="re-chip">Даты: <b>' + (r.from && r.to ? esc(r.from) + " — " + esc(r.to) + ", каждый год" : "круглый год") + "</b></span>";
        if (range && f.k === "from") return '<span class="re-chip">Даты: <b>' + esc(isoToRu(r.from)) + (r.to && r.to !== r.from ? " — " + esc(isoToRu(r.to)) : "") + "</b></span>";
        var t = fieldText(f, r[f.k]); return t ? '<span class="re-chip">' + esc(f.short || f.label) + ": <b>" + esc(t) + "</b></span>" : "";
      }).join("");
      if (opts.extraChips) chips += opts.extraChips(r);
      var status = opts.toggle ? '<span class="re-status' + (r.off ? " is-off" : "") + '">' + (r.off ? "Скрыт" : "Активен") + "</span>" : "";
      return thumb(r) + '<div class="re-text"><b class="' + (head ? "" : "re-empty") + '">' + esc(head || "Без названия") + "</b>" + (sub ? '<span class="re-sub">' + esc(sub) + "</span>" : "") + ((chips || status) ? '<span class="re-chips">' + chips + status + "</span>" : "") + "</div>";
    }
    function menuHtml(i) {
      var r = data[i];
      return '<div class="re-menu" role="menu">' +
        (opts.toggle ? '<button type="button" data-off="' + i + '">' + (r.off ? "Показать на странице" : "Скрыть со страницы") + "</button>" : "") +
        (i > 0 ? '<button type="button" data-move="' + i + '" data-dir="-1">Выше</button>' : "") +
        (i < data.length - 1 ? '<button type="button" data-move="' + i + '" data-dir="1">Ниже</button>' : "") +
        '<button type="button" class="danger" data-del="' + i + '">Удалить</button></div>';
    }
    function draw() {
      var addBtn = opts.add || "Добавить";
      var head = '<div class="ed-head">' + (opts.icon ? '<span class="ed-ico"><svg aria-hidden="true"><use href="#' + opts.icon + '"/></svg></span>' : "") +
        '<div class="ed-title"><h2>' + esc(title) + "</h2>" + (hint ? '<p class="muted">' + esc(hint) + "</p>" : "") + "</div>" +
        (max === 0 || (max && data.length >= max) ? "" : '<button type="button" class="btn ghost small add"><svg aria-hidden="true"><use href="#i-plus"/></svg>' + esc(addBtn) + "</button>") + "</div>";
      if (max === 0) { box.innerHTML = head + data.map(function (r, i) { return form(r, i); }).join(""); autosize(box); return; }
      var vis = opts.visible || function () { return true; }, nVis = data.filter(function (r) { return vis(r); }).length;
      box.innerHTML = head + '<div class="re-list">' + data.map(function (r, i) {
        if (!vis(r) && !open[i]) return "";
        if (open[i]) return '<div class="re-item is-open">' + form(r, i) + '<div class="re-acts"><button type="button" class="btn small" data-done="' + i + '">Готово</button><button type="button" class="btn danger small" data-del="' + i + '">Удалить</button></div></div>';
        return '<div class="re-item' + (r.off ? " is-off" : "") + '" draggable="true" data-row="' + i + '">' + (data.length > 1 ? '<span class="re-drag" title="Перетащите, чтобы поменять порядок"><svg aria-hidden="true"><use href="#i-grip"/></svg></span>' : "") + summary(r) +
          '<div class="re-acts"><button type="button" class="btn ghost small" data-edit="' + i + '">Изменить</button><span class="re-more"><button type="button" class="re-dots" data-menu="' + i + '" aria-label="Ещё действия" aria-expanded="' + (menu === i) + '">⋯</button>' + (menu === i ? menuHtml(i) : "") + "</span></div></div>";
      }).join("") + "</div>" + (nVis ? "" : '<p class="ed-empty">' + (data.length ? "В этом поводе пока ничего нет" : "Пока ничего нет") + "</p>") +
        (max && data.length >= max ? "" : '<button type="button" class="btn ghost small add add-bottom"><svg aria-hidden="true"><use href="#i-plus"/></svg>' + esc(addBtn) + "</button>");
      autosize(box);
    }
    function changed() { box.dispatchEvent(new CustomEvent("changed")); }
    function moveRow(from, to) {
      if (to < 0 || to >= data.length || from === to) return;
      var r = data.splice(from, 1)[0]; data.splice(to, 0, r); open = {}; menu = -1; draw(); changed();
    }
    function onField(e) {
      var i = e.target.dataset.i, k = e.target.dataset.k; if (i == null) return;
      var f = fields.filter(function (x) { return x.k === k; })[0], v = e.target.value;
      if (f.type === "number" || f.type === "mult") v = v === "" ? 0 : +v;
      if (f.type === "percent") v = v === "" ? 0 : +v / 100;
      if (f.type === "checks") v = [].map.call(box.querySelectorAll('input[data-i="' + i + '"][data-k="' + k + '"]:checked'), function (x) { return x.value; });
      if (f.type === "check") v = e.target.checked;
      data[i][k] = v;
      changed();
    }
    box.addEventListener("input", onField);
    box.addEventListener("change", function (e) { if (e.target.type === "checkbox") onField(e); });
    box.addEventListener("click", function (e) {
      var t = e.target.closest ? e.target.closest("button") : null; if (!t || !box.contains(t)) return;
      if (t.dataset.menu != null) { menu = menu === +t.dataset.menu ? -1 : +t.dataset.menu; draw(); return; }
      if (t.dataset.edit != null) { open[+t.dataset.edit] = true; menu = -1; draw(); var x = box.querySelector(".re-item.is-open input:not([type=file]), .re-item.is-open textarea"); if (x) x.focus(); }
      if (t.dataset.done != null) { delete open[+t.dataset.done]; draw(); }
      if (t.dataset.off != null) { var r0 = data[+t.dataset.off]; if (r0.off) delete r0.off; else r0.off = true; menu = -1; draw(); changed(); }
      if (t.dataset.move != null) moveRow(+t.dataset.move, +t.dataset.move + +t.dataset.dir);
      if (t.dataset.del != null) {
        var n = +t.dataset.del, r = data[n], name = (r && (r.title || r.label || r.q || r.text)) || "";
        if (!confirm("Удалить" + (name ? " «" + name + "»" : " эту строку") + "? Удаление сохранится после кнопки «Сохранить».")) return;
        data.splice(n, 1); var o2 = {}; Object.keys(open).forEach(function (k) { k = +k; if (k < n) o2[k] = true; if (k > n) o2[k - 1] = true; }); open = o2; menu = -1;
        draw(); changed();
      }
      if (t.classList.contains("add")) { data.push(newRow()); open[data.length - 1] = true; menu = -1; draw(); changed(); var y = box.querySelector(".re-item.is-open input:not([type=file]), .re-item.is-open textarea"); if (y) y.focus(); }
    });
    // перетаскивание строк мышью; на телефоне — «⋯» → «Выше / Ниже»
    box.addEventListener("dragstart", function (e) { var it = e.target.closest && e.target.closest(".re-item[data-row]"); if (!it) return; dragFrom = +it.dataset.row; it.classList.add("is-drag"); e.dataTransfer.effectAllowed = "move"; try { e.dataTransfer.setData("text/plain", String(dragFrom)); } catch (x) {} });
    box.addEventListener("dragover", function (e) { if (dragFrom < 0) return; var it = e.target.closest && e.target.closest(".re-item[data-row]"); if (!it) return; e.preventDefault(); box.querySelectorAll(".is-over").forEach(function (x) { x.classList.remove("is-over"); }); it.classList.add("is-over"); });
    box.addEventListener("drop", function (e) { if (dragFrom < 0) return; var it = e.target.closest && e.target.closest(".re-item[data-row]"); e.preventDefault(); var to = it ? +it.dataset.row : dragFrom; var from = dragFrom; dragFrom = -1; moveRow(from, to); });
    box.addEventListener("dragend", function () { dragFrom = -1; box.querySelectorAll(".is-drag, .is-over").forEach(function (x) { x.classList.remove("is-drag", "is-over"); }); });
    document.addEventListener("click", function (e) { if (menu > -1 && e.target.isConnected && !box.contains(e.target)) { menu = -1; draw(); } });
    box.addEventListener("keydown", function (e) { if (e.key === "Escape" && menu > -1) { menu = -1; draw(); } });
    box.addEventListener("photo", function (e) {
      var k = e.detail.k || "photo";
      data.forEach(function (r) {
        if (r.id !== e.detail.id) return;
        if (e.detail.path) r[k] = e.detail.path; else delete r[k];
        if (k === "img") r.icon = e.detail.path ? "own" : (r.icon === "own" ? "gift" : r.icon);   // загрузили свою — сразу показываем её
      });
      draw(); changed();
    });
    draw();
    box.get = function () { return data; };
    box.redraw = draw;
    return box;
  }
  // Поля для длинного текста растут по содержимому, без полос прокрутки
  function autosize(root) { (root || document).querySelectorAll("textarea.auto, #siteForm textarea, #settingsForm textarea, #contentForm textarea").forEach(grow); }
  function grow(t) { t.style.height = "auto"; t.style.height = (t.scrollHeight + 2) + "px"; }
  document.addEventListener("input", function (e) { if (e.target.tagName === "TEXTAREA" && !e.target.closest(".cred")) grow(e.target); });
  // select меняет значение через событие change: синхронизируем отдельно
  document.addEventListener("change", function (e) {
    var t = e.target; if (t.tagName !== "SELECT" || t.dataset.i == null) return;
    t.dispatchEvent(new Event("input", { bubbles: true }));
  });

  /* ---------- цены и услуги ---------- */
  var ed = {};
  function renderPrices() {
    var root = $("pricesForm"); root.innerHTML = "";
    // Поводы хранят списки персонажей, программ и допов; в кабинете наоборот — у каждого персонажа отмечено, в каких поводах он есть
    var occ0 = clone(cfg.occasions || []), filterOcc = "";
    function withOcc(list, key) {
      return clone(list || []).map(function (x) {
        x._occ = occ0.filter(function (o) { if (key === "addons") return !o.noAddons && (!(o.addons || []).length || o.addons.indexOf(x.id) > -1); return (o[key] || []).indexOf(x.id) > -1; }).map(function (o) { return o.id; });
        return x;
      });
    }
    var occOpts = function () { return ed.occasions.get().map(function (o) { return [o.id, o.title || "Без названия"]; }); };
    var hasOcc = function () { return ed.occasions.get().length > 0; };
    var occField = function (what) { return { k: "_occ", label: "В каких поводах " + what, short: "Поводы", type: "checks", none: "ни в одном — клиент не увидит", allText: "во всех", options: occOpts, hidden: function () { return !hasOcc(); } }; };
    var inFilter = function (r) { return !filterOcc || (r._occ || []).indexOf(filterOcc) > -1; };
    var newOcc = function () { return filterOcc ? [filterOcc] : ed.occasions.get().length === 1 ? [ed.occasions.get()[0].id] : []; };
    var THEME_OPTS = [["classic", "Классическое — без привязки к празднику"], ["winter", "Новый год — снег, зимний фон, Дед Мороз"], ["birthday", "День рождения — конфетти, девочка с подарками"], ["graduation", "Выпускной — звёзды и золото"], ["spring", "Весна, 8 Марта — лепестки"], ["halloween", "Хэллоуин — осенние листья"]];
    ed.occasions = rowsEditor("Поводы", "Например, «Новый год» и «День рождения». Клиент сначала выбирает повод и видит только его персонажей, программы и допы — их поводы отмечаются ниже, у каждого персонажа и программы. Даты показа — каждый год, например 01.12 — 15.01; пусто — круглый год.", (cfg.occasions || []).map(function (o) { o = clone(o); if (!o.theme) o.theme = o.winter ? "winter" : "birthday"; return o; }),
      [{ k: "title", label: "Название", ph: "Например, «День рождения»" }, { k: "from", label: "Показывать с (ДД.ММ)", type: "md", ph: "01.12", short: "С" }, { k: "to", label: "по (ДД.ММ)", type: "md", ph: "15.01", short: "По" },
       { k: "theme", label: "Оформление первого экрана", short: "Оформление", type: "select", options: THEME_OPTS },
       { k: "heroImage", label: "Свой фон первого экрана", type: "photo", kind: "ohero", half: 1 }, { k: "heroPerson", label: "Свой персонаж справа", type: "photo", kind: "operson", half: 1 },
       { k: "bannerImage", label: "Своя картинка в баннере", type: "photo", kind: "obimg", half: 1 }, { k: "bannerBg", label: "Свой фон баннера", type: "photo", kind: "obbg", half: 1 },
       { k: "personOff", label: "Без персонажа справа на первом экране", short: "Персонаж", on: "скрыт", type: "check" },
       { k: "fxOff", label: "Без анимации на первом экране (снег, конфетти, звёзды, лепестки)", short: "Анимация", on: "выключена", type: "check" },
       { k: "bannerTitle", label: "Свой баннер внизу страницы: заголовок (пусто — общий баннер)", ph: "Например, «Подарите ребёнку настоящий праздник!»", noSub: 1, long: 1 },
       { k: "bannerText", label: "Текст баннера этого повода", noSub: 1, long: 1 }],
      function () { return { id: uid("o"), title: "", from: "", to: "", theme: "classic" }; }, 12,
      { icon: "e-star", add: "Добавить повод", toggle: 1, extraChips: function (o) {
        var n = function (e) { return e ? e.get().filter(function (x) { return (x._occ || []).indexOf(o.id) > -1; }).length : 0; };
        return '<span class="re-chip">Персонажей: <b>' + n(ed.characters) + '</b></span><span class="re-chip">Программ: <b>' + n(ed.programs) + "</b></span>";
      } });
    ed.characters = rowsEditor("Кто приедет", "Составы, которые выбирает клиент. Фото лучше квадратное, персонажи крупно. «Бейдж» — плашка на карточке, например «Чаще всего выбирают».", withOcc(cfg.characters, "chars"),
      [{ k: "photo", label: "Фото", type: "photo" }, { k: "title", label: "Название" }, { k: "note", label: "Подпись" }, { k: "icon", label: "Если нет фото", type: "select", noChip: 1, options: [["santa", "Иконка: Дед Мороз"], ["duo", "Иконка: Дед Мороз и Снегурочка"], ["trio", "Иконка: трио со Снеговиком"], ["party", "Иконка: аниматор в колпаке"], ["hero", "Иконка: супергерой"], ["pair", "Иконка: два аниматора"], ["logo", "Без иконки — ваш логотип"]] },
       { k: "pos", label: "Какую часть фото показывать", type: "select", noChip: 1, options: [["0", "Верх (лицо сверху)"], ["25", "Выше середины"], ["", "Середину"], ["75", "Ниже середины"], ["100", "Низ"]] }, { k: "badge", label: "Бейдж" }, occField("он приезжает")],
      function () { return { id: uid("c"), title: "", note: "", icon: "santa", badge: "", _occ: newOcc() }; }, null, { icon: "e-star", add: "Добавить персонажа", toggle: 1, thumb: "photo", visible: inFilter });
    ed.programs = rowsEditor("Программы", "Длительность в минутах влияет на то, сколько часов займёт визит вместе с дорогой.", withOcc(cfg.programs, "progs"),
      [{ k: "title", label: "Название" }, { k: "note", label: "Что входит" }, { k: "minutes", label: "Длительность, минут", short: "Длительность", type: "number", num: 1 }, { k: "icon", label: "Картинка", type: "select", noChip: 1, options: [["gift", "Подарок"], ["tree", "Ёлка"], ["ball", "Диско-шар"], ["cake", "Торт"], ["balloon", "Шарик"], ["star", "Звезда"], ["music", "Музыка"], ["own", "Своя картинка (загрузите ниже)"], ["none", "Без картинки"]] }, { k: "ageFrom", label: "Возраст детей: от, лет (0 — без ограничений)", short: "Возраст от", type: "number", num: 1 }, { k: "ageTo", label: "до, лет (0 — без ограничений)", short: "до", type: "number", num: 1 },
       { k: "img", label: "Своя картинка", type: "photo", kind: "prog" }, occField("её показывать")],
      function () { return { id: uid("p"), title: "", minutes: 30, note: "", icon: "tree", _occ: newOcc() }; }, null, { icon: "e-prog", add: "Добавить программу", toggle: 1, thumb: "icon", grid: 1, visible: inFilter });
    var occLinks = document.createElement("p"); occLinks.className = "muted occ-links";
    function drawOccLinks() {
      var l = ed.occasions.get().filter(function (o) { return !o.off && o.title; });
      var base = location.origin + "/" + (me.agency && me.agency.slug || "");
      occLinks.innerHTML = l.length > 1 ? "Ссылки сразу на повод, например для рекламы: " + l.map(function (o) { return "<b>" + esc(o.title) + "</b> — " + esc(base + "?o=" + o.id); }).join("; ") + ". Основная ссылка открывает первый повод со свободными днями." : "";
    }
    ed.occasions.appendChild(occLinks); drawOccLinks();
    // переключатель: показать персонажей, программы, допы и цены одного повода
    var bar = document.createElement("div"); bar.className = "occ-filter";
    function drawBar() {
      var l = ed.occasions.get();
      if (filterOcc && !l.some(function (o) { return o.id === filterOcc; })) filterOcc = "";
      bar.hidden = l.length < 1;
      bar.innerHTML = '<span>Показать:</span>' + [["", "Все"]].concat(l.map(function (o) { return [o.id, o.title || "Без названия"]; })).map(function (o) { return '<button type="button" class="occ-f' + (filterOcc === o[0] ? " is-on" : "") + '" data-f="' + esc(o[0]) + '">' + esc(o[1]) + "</button>"; }).join("");
    }
    bar.addEventListener("click", function (e) {
      var b = e.target.closest("[data-f]"); if (!b) return;
      filterOcc = b.dataset.f; drawBar(); [ed.characters, ed.programs, ed.addons].forEach(function (x) { x.redraw(); }); drawMatrix();
    });
    function occChanged() { drawOccLinks(); drawBar(); [ed.characters, ed.programs, ed.addons].forEach(function (x) { if (x) x.redraw(); }); drawMatrix(); }
    ed.occasions.addEventListener("changed", occChanged);
    [ed.characters, ed.programs].forEach(function (x) { x.addEventListener("changed", function () { ed.occasions.redraw(); ed.occasions.appendChild(occLinks); }); });
    var matrix = document.createElement("div"); matrix.className = "card ed matrix";
    // с поводами цена нужна только на сочетания, которые клиент может выбрать
    function needed(cid, pid) {
      var oc = ed.occasions.get().filter(function (o) { return !o.off; });
      if (!oc.length) return true;
      var c = find(ed.characters.get(), cid), p = find(ed.programs.get(), pid);
      return oc.some(function (o) { return c && p && (c._occ || []).indexOf(o.id) > -1 && (p._occ || []).indexOf(o.id) > -1; });
    }
    var prices = clone(cfg.prices || {});
    function drawMatrix() {
      var chs = ed.characters.get().filter(inFilter), prs = ed.programs.get().filter(inFilter);
      matrix.innerHTML = '<div class="ed-head"><span class="ed-ico"><svg aria-hidden="true"><use href="#e-tag"/></svg></span><div class="ed-title"><h2>Базовые цены</h2><p class="muted">Цена в обычный день, без наценок. Наценки по датам и спросу добавятся сверху.' + (ed.occasions.get().some(function (o) { return !o.off; }) ? " Серые клетки — сочетания, которых нет ни в одном поводе: цену там можно не указывать." : "") + '</p></div><a class="btn ghost small" href="#ed-rules"><svg aria-hidden="true"><use href="#e-up"/></svg>Наценки</a></div>' +
        '<div class="mx">' + chs.map(function (c) {
          var ph = /^uploads\//.test(c.photo || "") ? '<img src="../' + esc(c.photo) + '" alt="">' : '<svg aria-hidden="true"><use href="#e-kids"/></svg>';
          return '<div class="mx-line' + (c.off ? " is-off" : "") + '"><div class="mx-who"><span class="mx-ava">' + ph + "</span><b>" + esc(c.title || "Состав") + "</b></div><div class=\"mx-cells\">" + prs.map(function (p) {
            var v = (prices[c.id] || {})[p.id], need = needed(c.id, p.id);
            return '<label class="mx-cell' + (need ? "" : " mx-na") + '"><span>' + esc(p.title || "Программа") + '</span><span class="mx-in"><input type="number" inputmode="numeric" min="0" step="100" data-c="' + esc(c.id) + '" data-p="' + esc(p.id) + '"' + (need ? "" : ' placeholder="не нужно"') + ' value="' + esc(v == null ? "" : v) + '"><i>₽</i></span></label>';
          }).join("") + "</div></div>";
        }).join("") + "</div>";
    }
    matrix.addEventListener("input", function (e) {
      var c = e.target.dataset.c, p = e.target.dataset.p; if (!c) return;
      prices[c] = prices[c] || {}; prices[c][p] = e.target.value === "" ? null : +e.target.value;
    });
    ed.characters.addEventListener("changed", drawMatrix); ed.programs.addEventListener("changed", drawMatrix);
    drawMatrix();
    ed.matrix = { get: function () { var out = {}; ed.characters.get().forEach(function (c) { out[c.id] = {}; ed.programs.get().forEach(function (p) { var v = (prices[c.id] || {})[p.id]; if (v != null) out[c.id][p.id] = v; }); }); return out; } };

    ed.kids = null;
    var kidsMode = function () { var r = ed.kids ? ed.kids.get()[0] : cfg.kids; return (r && r.mode) || "extra"; };
    // старый режим «ещё аниматор на каждые N» — теперь одно из правил ниже
    var kids0 = Object.assign({ mode: "extra", label: "" }, cfg.kids), rules0 = (cfg.kids.rules || []).slice();
    if (kids0.mode === "staff") { if (!rules0.length) rules0 = [{ title: "Аниматор", from: (+kids0.staffPer || 10) + 1, per: +kids0.staffPer || 10, qty: 1, price: +kids0.staffPrice || 0, team: true }]; kids0.mode = "none"; }
    delete kids0.rules; delete kids0.staffPer; delete kids0.staffPrice;
    ed.kids = rowsEditor("Дети", "Доплата за количество детей. Подпись счётчика можно поменять, например на «гостей» или «квартир».", [kids0],
      [{ k: "label", label: "Подпись счётчика: «Количество …»", ph: "детей" },
       { k: "mode", label: "Как количество влияет на заказ", type: "select", options: [["none", "Без доплаты"], ["extra", "Доплата сверх нормы"], ["unit", "Доплата и время сверх нормы"]] },
       { k: "included", label: "Входит в цену", type: "number", num: 1, hidden: function () { return kidsMode() === "none"; } }, { k: "max", label: "Максимум на заказ", type: "number", num: 1 },
       { k: "extraPrice", label: "Доплата за каждого сверх нормы, ₽", type: "number", num: 1, hidden: function () { return kidsMode() !== "extra" && kidsMode() !== "unit"; } },
       { k: "extraMinutes", label: "Минут за каждого сверх нормы", type: "number", num: 1, hidden: function () { return kidsMode() !== "unit"; } },
       ],
      function () { return { included: 5, max: 15, extraPrice: 300, mode: "extra" }; }, 0, { icon: "e-kids" });
    // поля зависят от режима: перерисовываем только при смене режима, иначе ввод в поле сбивался бы
    var lastMode = kidsMode();
    ed.kids.addEventListener("changed", function () { var m = kidsMode(); if (m === lastMode) return; lastMode = m; var r = ed.kids.get()[0]; ed.kids.redraw(); });
    // Что добавляется от количества детей: ещё аниматор, ведущий, диджей — сколько угодно правил
    ed.kidsRules = rowsEditor("Что добавляется от количества детей", "Например: от 11 детей ещё аниматор и ещё по одному на каждые 10; от 20 ведущий; от 25 диджей. Цена прибавится к заказу сама.", rules0,
      [{ k: "title", label: "Кто или что добавляется", ph: "Аниматор, ведущий, диджей…" },
       { k: "from", label: "С какого количества детей", short: "От", type: "number", num: 1 },
       { k: "per", label: "И ещё одно на каждые … детей (0 — только один раз)", short: "Каждые", type: "number", num: 1 },
       { k: "qty", label: "Сколько добавлять за раз", short: "По", type: "number", num: 1 },
       { k: "price", label: "Цена за каждого, ₽", short: "Цена", type: "number", num: 1 },
       { k: "team", label: "Отдельный выезд в расписании (аниматор, ведущий). Для диджея при той же бригаде не отмечайте", short: "Выезд", on: "да", type: "check" }],
      function () { return { title: "", from: 11, per: 10, qty: 1, price: 0, team: true }; }, 10, { icon: "e-kids", add: "Добавить правило" });
    // Форма заказа: возраст ребёнка, «помогите подобрать», свои вопросы
    ed.form = rowsEditor("Форма заказа", "Что ещё спросить у клиента. Всё выключено по умолчанию.", [{ askAge: !!cfg.askAge, pickOn: !!(cfg.pickHelp || {}).on, pickMinutes: (cfg.pickHelp || {}).minutes || 60 }],
      [{ k: "askAge", label: "Спрашивать возраст ребёнка в начале и показывать только подходящие программы. Спрашивается в поводах, где у программ задан возраст", type: "check" },
       { k: "pickOn", label: "Кнопка «Не знаю, помогите подобрать»: заявка без персонажа и программы, цену назовёте сами", type: "check" },
       { k: "pickMinutes", label: "Сколько минут занимает такая заявка в расписании", type: "number", num: 1 }],
      function () { return {}; }, 0, { icon: "e-prog" });
    ed.questions = rowsEditor("Свои вопросы клиенту", "Появятся на последнем шаге. Ответы придут в заявке, в Telegram и в выгрузке. Варианты ответа — каждый с новой строки.", (cfg.questions || []).map(function (q) { q = clone(q); q.options = (q.options || []).join("\n"); return q; }),
      [{ k: "title", label: "Вопрос", ph: "Например, «Где будет праздник?»" },
       { k: "type", label: "Как отвечать", type: "select", options: [["one", "Один вариант из списка"], ["many", "Несколько вариантов из списка"], ["text", "Своим текстом"]] },
       { k: "options", label: "Варианты ответа, каждый с новой строки", long: 1, noSub: 1, ph: "Дома\nВ кафе\nНа улице" },
       { k: "required", label: "Обязательный вопрос", short: "Обязательный", on: "да", type: "check" }],
      function () { return { id: uid("q"), title: "", type: "one", options: "", required: false }; }, 10, { icon: "e-star", add: "Добавить вопрос" });
    ed.dateRules = rowsEditor("Наценки по датам", "Коэффициент: 1 — обычная цена, 1,5 — на 50% дороже. Подпись видит клиент.", cfg.dateRules,
      [{ k: "label", label: "Подпись для клиента", ph: "Например, «Предновогодние дни»" }, { k: "from", label: "С", type: "date" }, { k: "to", label: "По", type: "date" }, { k: "mult", label: "Коэффициент", type: "mult", num: 1 }],
      function () { return { from: cfg.season.start, to: cfg.season.start, mult: 1, label: "" }; }, null, { icon: "e-up", add: "Добавить наценку" });
    ed.dateRules.id = "ed-rules";
    ed.timeRules = rowsEditor("Наценки по времени", "Например, вечер 31 декабря после 19:00.", cfg.timeRules,
      [{ k: "label", label: "Подпись для клиента", ph: "Например, «Вечер 31 декабря»" }, { k: "date", label: "Дата", type: "date" }, { k: "after", label: "Начиная с", type: "time" }, { k: "mult", label: "Коэффициент", type: "mult", num: 1 }],
      function () { return { date: cfg.season.end, after: "19:00", mult: 2, label: "" }; }, null, { icon: "e-prog", add: "Добавить наценку" });
    ed.demand = rowsEditor("Наценка за спрос", "Когда свободных выездов на это время остаётся мало, цена растёт. Удалите строки, если наценка не нужна.", cfg.demandPricing,
      [{ k: "label", label: "Подпись для клиента" }, { k: "freeShareAtMost", label: "Когда свободно не больше, %", short: "Свободно не больше", type: "percent", num: 1 }, { k: "plus", label: "Наценка, %", short: "Наценка", type: "percent", num: 1 }],
      function () { return { freeShareAtMost: 0.5, plus: 0.1, label: "Это время популярно" }; }, null, { icon: "e-up" });
    ed.promo = rowsEditor("Скидка за раннее бронирование", "Действует для заказов, оформленных до указанной даты. Если скидка не нужна, удалите строку.", cfg.promo ? [cfg.promo] : [],
      [{ k: "text", label: "Текст для клиента", ph: "Например, «Скидка за раннюю бронь»" }, { k: "percent", label: "Скидка, %", short: "Скидка, %", type: "number", num: 1 }, { k: "until", label: "Для заказов до", type: "date" }],
      function () { return { percent: 10, until: cfg.season.start, text: "" }; }, 1, { icon: "e-tag", add: "Добавить скидку" });
    ed.addons = rowsEditor("Дополнительные услуги", "Все картинки в одном стиле, выберите подходящую.", withOcc(cfg.addons, "addons"),
      [{ k: "title", label: "Название" }, { k: "note", label: "Подпись" }, { k: "price", label: "Цена, ₽", short: "Цена", type: "number", num: 1 }, { k: "icon", label: "Картинка", type: "select", noChip: 1, options: ADDON_ICONS }, occField("её предлагать")],
      function () { return { id: uid("a"), title: "", note: "", price: 1000, icon: "star", _occ: newOcc() }; }, null, { icon: "e-gift", add: "Добавить услугу", toggle: 1, visible: inFilter });
    ed.zones = rowsEditor("Куда ехать", "Первая строка выбрана по умолчанию.", cfg.zones,
      [{ k: "title", label: "Название" }, { k: "price", label: "Доплата, ₽", short: "Доплата", type: "number", num: 1 }], function () { return { id: uid("z"), title: "", price: 0 }; }, null, { icon: "e-car", add: "Добавить район" });

    drawBar(); ed.occasions.redraw(); ed.occasions.appendChild(occLinks);
    [ed.occasions, bar, ed.characters, ed.programs, matrix, ed.kids, ed.kidsRules, ed.form, ed.questions, ed.dateRules, ed.timeRules, ed.demand, ed.promo, ed.addons, ed.zones].forEach(function (x) { root.appendChild(x); });
  }
  $("savePrices").addEventListener("click", function () {
    var c = clone(cfg);
    var strip = function (l) { return l.map(function (x) { x = clone(x); delete x._occ; return x; }); };
    var inO = function (l, id) { return l.filter(function (x) { return (x._occ || []).indexOf(id) > -1; }).map(function (x) { return x.id; }); };
    var chs = ed.characters.get(), prs = ed.programs.get(), ads = ed.addons.get();
    c.occasions = ed.occasions.get().map(function (o) {
      o = clone(o); delete o.winter; delete o.noAddons;
      o.chars = inO(chs, o.id); o.progs = inO(prs, o.id); o.addons = inO(ads, o.id);
      if (!o.addons.length && ads.length) o.noAddons = true;   // у повода нет допов вообще
      return o;
    });
    c.characters = strip(chs); c.programs = strip(prs); c.prices = ed.matrix.get();
    c.kids = Object.assign({}, ed.kids.get()[0] || c.kids, { rules: ed.kidsRules.get() }); delete c.kids.staffPer; delete c.kids.staffPrice;
    var fm = ed.form.get()[0] || {}; c.askAge = !!fm.askAge; c.pickHelp = { on: !!fm.pickOn, minutes: +fm.pickMinutes || 60 };
    c.questions = ed.questions.get().map(function (q) { q = clone(q); q.options = String(q.options || "").split("\n").map(function (x) { return x.trim(); }).filter(Boolean); return q; });
    c.dateRules = ed.dateRules.get(); c.timeRules = ed.timeRules.get();
    c.demandPricing = ed.demand.get(); c.addons = strip(ads); c.zones = ed.zones.get();
    var p = ed.promo.get()[0]; if (p && p.percent) c.promo = p; else delete c.promo;
    save(c);
  });
  function save(c) {
    api("config_save", { config: c }).then(function (r) { cfg = r.config || c; flash("Сохранено. Изменения уже на странице записи."); if (me.agency) { me.agency.name = c.name; renderHeader(); } })
      .catch(function (e) { flash(e.message, true); showBadField(e.message); });
  }
  // по тексту ошибки находим поле, прокручиваем к нему и подсвечиваем
  var BAD_FIELDS = [[/название агентства/i, "name"], [/Почта для обращений/i, "legal.email"], [/политик/i, "legal.policyUrl"], [/Цвет/i, "colors.accent"],
    [/сезон/i, "season.start"], [/часы работы|Первый визит/i, "hours.from"], [/Почта для уведомлений/i, "notify.email"], [/ссылк\S* на оплату|Ссылка на оплату/i, "payment.link"],
    [/предоплат\S* в процентах|сумму предоплаты/i, "payment.ykValue"], [/баннера/i, "banner.link"], [/логотипа/i, "logoLink"], [/Пароль для архива/i, "backup.password"]];
  function showBadField(msg) {
    var tabEl = document.querySelector(".tab:not([hidden])"); if (!tabEl) return;
    var el = null;
    BAD_FIELDS.some(function (m) { if (m[0].test(msg)) { el = tabEl.querySelector('[data-path="' + m[1] + '"]'); return !!el; } });
    // поле с ошибкой на соседней вкладке (Оформление / Уведомления / Настройки): показываем, где оно
    if (!el) BAD_FIELDS.some(function (m) {
      if (!m[0].test(msg)) return false;
      var other = document.querySelector('#contentForm [data-path="' + m[1] + '"], #notifyForm [data-path="' + m[1] + '"], #settingsForm [data-path="' + m[1] + '"]');
      if (!other) return false;
      var sec = other.closest(".tab"); if (!sec || sec === tabEl) return false;
      var t = sec.id.slice(4), name = PAGES[t] ? PAGES[t][0] : t;
      flash(msg + " — это поле во вкладке «" + name + "»", true);
      document.querySelectorAll(".tab").forEach(function (x) { x.hidden = x !== sec; }); tab = t;
      $("pageTitle").textContent = PAGES[t][0]; $("pageSub").textContent = PAGES[t][1];
      document.querySelectorAll("#tabs button").forEach(function (b) { b.setAttribute("aria-current", b.dataset.tab === t ? "true" : "false"); });
      el = other; tabEl = sec; return true;
    });
    if (!el && /Нет цены/.test(msg)) el = [].filter.call(tabEl.querySelectorAll(".matrix input"), function (i) { return i.value.trim() === ""; })[0];
    if (!el) el = [].filter.call(tabEl.querySelectorAll("input[required], input:invalid"), function (i) { return !i.validity.valid || i.value.trim() === ""; })[0];
    if (!el) return;
    var item = el.closest(".re-item"); if (item && !item.classList.contains("is-open")) { var b = item.querySelector("[data-edit]"); if (b) b.click(); }
    var det = el.closest("details"); if (det) det.open = true;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.add("field-bad"); setTimeout(function () { el.focus({ preventScroll: true }); }, 350);
    el.addEventListener("input", function off() { el.classList.remove("field-bad"); el.removeEventListener("input", off); });
  }

  /* ---------- настройки ---------- */
  var SETTINGS = [
    ["Основное", [["name", "Название агентства"], ["city", "Город"], ["phone", "Телефон на странице"]]],
    ["Когда принимаете заказы", [["season.ahead", "Запись открыта", "ahead"], ["season.start", "Сезон с", "date"], ["season.end", "Сезон по", "date"], ["timezone", "Часовой пояс", "tz"]]],
    ["Реквизиты для согласия и политики", [["legal.operator", "Оператор (ИП или ООО, ФИО)"], ["legal.inn", "ИНН"], ["legal.ogrn", "ОГРН / ОГРНИП"], ["legal.address", "Адрес"], ["legal.email", "Почта для обращений"], ["legal.keepMonths", "Хранить данные после визита, мес.", "number"], ["legal.updated", "Дата редакции политики"], ["legal.policyUrl", "Своя политика: ссылка (если есть)"]]]
  ];
  // оформление: цвета и баннер внизу страницы
  var CONTENT_GROUPS = [
    ["Цвета", [["colors.accent", "Основной цвет: кнопки и выбор", "color"], ["colors.gold", "Акцентный цвет: цветная строка заголовка и плашки", "color"]]],
    ["Баннер внизу страницы записи", [["banner.title", "Заголовок (пусто — баннера не будет)"], ["banner.button", "Текст кнопки"], ["banner.text", "Текст", "area"], ["banner.link", "Куда ведёт кнопка: https://… или tel:+7…; пусто — к началу записи"]]]
  ];
  var BANNER_DEFAULT = { title: "Подарите ребёнку настоящий праздник!", text: "Забронируйте праздник — мы приедем к вам домой.", button: "Забронировать праздник", link: "" };
  function getPath(o, p) { return p.split(".").reduce(function (a, k) { return a == null ? undefined : a[k]; }, o); }
  // пустой объект с сервера может прийти как [] — в массив поля по имени не записать (они пропадут при отправке)
  function setPath(o, p, v) { var ks = p.split("."), last = ks.pop(); ks.forEach(function (k) { if (o[k] == null || typeof o[k] !== "object" || (Array.isArray(o[k]) && !o[k].length)) o[k] = {}; o = o[k]; }); o[last] = v; }
  function fieldHtml(f) {
        var v = getPath(cfg, f[0]); if (f[0] === "travelMinutes" && v == null) v = 30; if (f[0] === "leadHours" && v == null) v = 3;
        if (f[2] === "color" && (!v || v.toUpperCase() === "#163A2F" || v.toUpperCase() === "#C9A24A")) v = f[0] === "colors.gold" ? "#D9B26A" : "#B3203A";
        if (/^banner\./.test(f[0]) && v == null) v = BANNER_DEFAULT[f[0].slice(7)];
        if (f[2] === "check") return '<label class="row wide"><input type="checkbox" data-path="' + f[0] + '"' + (v ? " checked" : "") + "> " + esc(f[1]) + "</label>";
        if (f[2] === "wide") return '<label class="wide">' + esc(f[1]) + '<input data-path="' + f[0] + '" type="text" value="' + esc(v == null ? "" : v) + '"></label>';
        if (f[2] === "area") return '<label class="wide">' + esc(f[1]) + '<textarea data-path="' + f[0] + '" rows="2">' + esc(v || "") + "</textarea></label>";
        if (f[2] === "ahead") return '<label class="wide">' + esc(f[1]) + '<select data-path="' + f[0] + '" data-num="1" id="aheadSel">' + [[0, "Только в даты сезона ниже"], [90, "Круглый год: на 3 месяца вперёд"], [180, "Круглый год: на полгода вперёд"], [365, "Круглый год: на год вперёд"]].map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === (+v || 0) ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select></label>";
        if (f[2] === "tz") return "<label>" + esc(f[1]) + '<select data-path="' + f[0] + '">' + TIMEZONES.map(function (z) { return '<option value="' + z[0] + '"' + (z[0] === (v || "Europe/Moscow") ? " selected" : "") + ">" + z[1] + "</option>"; }).join("") + "</select></label>";
        if (/^ph:/.test(f[2] || "")) return "<label>" + esc(f[1]) + '<input data-path="' + f[0] + '" type="text" placeholder="' + esc(f[2].slice(3)) + '" value="' + esc(v == null ? "" : v) + '"></label>';
        return "<label>" + esc(f[1]) + '<input data-path="' + f[0] + '" type="' + (f[2] || "text") + '" value="' + esc(v == null ? "" : v) + '"></label>';
  }
  // Тексты страницы записи — в том порядке, в каком их видит клиент: первый экран, затем шаги 1–4
  var TEXT_GROUPS = [
    ["Первый экран", "Большой заголовок на фоне и подпись под ним", [["heroTitle", "Заголовок, белая строка", "Дед Мороз (зимой) или «Праздник»"], ["heroAccent", "Заголовок, цветная строка", "к вам домой"], ["heroLead", "Подпись под заголовком", "Выберите, кто приедет, программу и время. Цена посчитается сразу, без звонков."]]],
    ["Шаг 1. Кто и программа", "Выбор повода (если их несколько), персонажа, потом программы", [["occTitle", "Заголовок над поводами", "Какой праздник?"], ["whoTitle", "Заголовок над персонажами", "Кто приедет?"], ["whoSub", "Подпись", "Выберите, кто поздравит вашего ребёнка"], ["progTitle", "Заголовок над программами", "Программа"], ["progSub", "Подпись", "Выберите программу праздника"]]],
    ["Шаг 2. Дата и время", "Календарь и кнопки времени", [["dateTitle", "Заголовок", "Дата и время"], ["dateSub", "Подпись", "Цвет дня показывает, сколько времени уже разобрано"]]],
    ["Шаг 3. Дополнительно", "Допуслуги и район выезда", [["extraTitle", "Заголовок над допуслугами", "Дополнительно"], ["extraSub", "Подпись", "Сделайте праздник ещё ярче. Можно ничего не выбирать"], ["zoneTitle", "Заголовок над районами", "Куда ехать"]]],
    ["Шаг 4. Контакты", "Форма с именем, телефоном и адресом", [["contTitle", "Заголовок", "Контакты"], ["contSub", "Подпись", "Агентство перезвонит, чтобы подтвердить визит"], ["confirmNote", "Подпись у кнопки «Заказать» и в окне после заявки", "Например: «Предоплата 30%, остальное аниматору на месте»"]]]
  ];
  function textsCard() {
    var T = cfg.texts && !Array.isArray(cfg.texts) ? cfg.texts : {};
    return '<div class="card texts-card"><h2>Тексты страницы записи</h2><p class="muted">Идут сверху вниз, как на странице. Пустое поле — стандартный текст, он виден серым.</p>' +
      TEXT_GROUPS.map(function (g) {
        return '<div class="tx-group"><div class="tx-head"><b>' + esc(g[0]) + "</b><span>" + esc(g[1]) + '</span></div><div class="tx-fields">' +
          g[2].map(function (f) {
            var ph = f[0] === "contSub" && isSolo() ? "Я перезвоню, чтобы подтвердить визит" : f[2];
            return "<label>" + esc(f[1]) + '<input data-path="texts.' + f[0] + '" type="text" maxlength="' + (f[0] === "heroLead" ? 200 : f[0] === "confirmNote" ? 160 : /Sub/.test(f[0]) ? 120 : 60) + '" placeholder="' + esc(ph) + '" value="' + esc(T[f[0]] || "") + '"></label>';
          }).join("") + "</div></div>";
      }).join("") + "</div>";
  }
  function renderSettings() {
    var root = $("settingsForm"), D = cfg.design || {};
    var group = function (g) { return '<div class="card"><h2>' + esc(g[0]) + '</h2><div class="fields">' + g[1].map(adapt).map(fieldHtml).join("") + "</div></div>"; };
    var multi = (cfg.occasions || []).length > 0;
    var logoCard = '<div class="card"><h2>' + (multi ? "Логотип и общие картинки" : "Логотип и картинки") + "</h2>" + (multi ? '<p class="muted">Общие картинки — для поводов, у которых нет своих. Свои фон, персонажа и картинку баннера для каждого повода можно загрузить в «Цены и услуги» → «Поводы» → «Изменить». Если нет ни своих, ни общих, у повода стандартные картинки его оформления.</p>' : "") + '<div class="design-grid">' +
      '<div><h3>Логотип</h3><p class="muted">Рядом с названием на странице записи и в кабинете. PNG, JPG или WebP. Фото покажется круглой аватаркой, знак на прозрачном фоне — как есть.</p>' + imgBox("logo", "", cfg.logo) +
        '<label class="logo-link-f">Ссылка с логотипа, например ваш сайт или соцсеть<input data-path="logoLink" type="text" placeholder="https://" value="' + esc(cfg.logoLink || "") + '"></label></div>' +
      '<div><h3>Фон первого экрана</h3><p class="muted">Своя фотография вместо стандартного фона. Лучше горизонтальная, от 1600 px в ширину.</p>' + imgBox("hero", "", cfg.heroImage) + "</div>" +
      '<div><h3>Персонаж на первом экране</h3><p class="muted">Картинка справа от заголовка. Лучше PNG без фона, вертикальная.</p>' + imgBox("person", "", cfg.heroPerson) +
      '<label class="row"><input type="checkbox" data-path="design.personOff"' + (D.personOff ? " checked" : "") + "> Не показывать персонажа</label></div>" +
      '<div><h3>Картинка в баннере</h3><p class="muted">Справа в баннере внизу страницы. Лучше PNG без фона.</p>' + imgBox("bimg", "", cfg.bannerImage) +
      '<label class="row"><input type="checkbox" data-path="design.bannerImgOff"' + (D.bannerImgOff ? " checked" : "") + "> Не показывать картинку в баннере</label></div>" +
      '<div><h3>Фон баннера</h3><p class="muted">Фотография под текстом баннера внизу страницы. Лучше горизонтальная, от 1600 px в ширину.</p>' + imgBox("bbg", "", cfg.bannerBg) + "</div>" +
      "</div>" +
      (multi ? '<p class="muted">Анимацию (снег, конфетти, звёзды, лепестки) включают и выключают у каждого повода: «Цены и услуги» → «Поводы» → «Изменить».</p>' : '<div class="fields"><label class="row wide"><input type="checkbox" id="snowOn"' + ((D.snow || "on") !== "off" ? " checked" : "") + '> Анимация на первом экране: снег. Если снять галочку, первый экран будет без анимации' + "</label></div>") + "<p class=\"muted\">Картинки сохраняются сразу, галочки и поля — кнопкой «Сохранить оформление» внизу.</p></div>";
    var pfCard = '<div class="card" id="pfCard"><h2>Портфолио</h2><p class="muted">Фото и видео ваших праздников внизу страницы записи, листаются слайдером. До 20 фото и 5 видео. Видео — файлом MP4 до 50 МБ или ссылкой на ролик VK Видео и Rutube. Если указать категории (например «На дому», «Утренники»), клиент сможет переключать их кнопками. Если поводов несколько, отметьте у фото, в каких его показывать: например, Деды Морозы — только в Новом году.</p>' +
      '<div class="fields"><label class="row wide"><input type="checkbox" data-path="portfolio.enabled"' + (getPath(cfg, "portfolio.enabled") ? " checked" : "") + "> Показывать портфолио на странице записи</label>" +
      '<label class="wide">Заголовок блока<input data-path="portfolio.title" maxlength="80" placeholder="Наши праздники" value="' + esc(getPath(cfg, "portfolio.title") || "") + '"></label></div>' +
      '<div class="no-dirty"><div class="acts pf-acts"><label class="btn ghost small file-btn">Добавить фото<input type="file" id="pfPhotos" accept="image/png,image/jpeg,image/webp" multiple hidden></label>' +
      '<label class="btn ghost small file-btn">Загрузить видео<input type="file" id="pfVideo" accept="video/mp4,video/webm" hidden></label></div>' +
      '<div class="inline pf-url"><input id="pfUrl" placeholder="Ссылка на ролик VK Видео или Rutube" maxlength="2000"><button class="btn ghost small" id="pfAddUrl" type="button">Добавить ролик</button></div>' +
      '<p class="pf-progress" id="pfProgress" hidden></p><div class="pf-list" id="pfList"></div></div></div>';
    var bkCard = '<div class="card"><h2>Копия заявок каждую ночь</h2><p class="muted">Таблица всех заявок в архиве с паролем. Без пароля архив не откроет никто, даже если файл попадёт к чужим. Telegram — в чаты из уведомлений выше, почта — на адреса для уведомлений. Скачать таблицу можно в любой момент кнопкой «Скачать в Excel» во вкладке «Заявки».</p>' +
      '<div class="fields"><label class="row"><input type="checkbox" data-path="backup.tg"' + (getPath(cfg, "backup.tg") ? " checked" : "") + "> Присылать в Telegram</label>" +
      '<label class="row"><input type="checkbox" data-path="backup.email"' + (getPath(cfg, "backup.email") ? " checked" : "") + "> Присылать на почту</label>" +
      '<label>Пароль от архива, от 6 символов. Запишите его<input data-path="backup.password" type="text" autocomplete="off" spellcheck="false" maxlength="100" value="' + esc(getPath(cfg, "backup.password") || "") + '"></label></div>' +
      '<p class="muted" id="bkInfo"></p><div class="acts no-dirty"><button class="btn ghost small" id="bkTest" type="button">Отправить копию сейчас</button></div></div>';
    var P = cfg.payment || {}, mode = P.mode === "yookassa" ? "yookassa" : "link";
    var payCard = '<div class="card" id="payCard"><h2>Предоплата после заявки</h2>' +
      '<p class="muted">После заявки клиент увидит кнопку «Внести предоплату». Деньги идут сразу вам — сервис их не касается.</p>' +
      '<div class="fields"><label class="row wide"><input type="checkbox" data-path="payment.enabled"' + (P.enabled ? " checked" : "") + "> Показывать кнопку «Внести предоплату»</label>" +
      '<label class="wide">Как принимать<select data-path="payment.mode" id="payMode"><option value="yookassa"' + (mode === "yookassa" ? " selected" : "") + '>Онлайн через вашу ЮKassa — оплата отмечается в заявке сама</option><option value="link"' + (mode === "link" ? " selected" : "") + ">Своя ссылка на оплату (банк, СБП) — оплату отмечаете вручную</option></select></label></div>" +
      '<div id="payYk"' + (mode === "yookassa" ? "" : " hidden") + '><div class="fields">' +
      '<label>Сколько брать<select data-path="payment.ykType"><option value="fixed"' + (P.ykType !== "percent" ? " selected" : "") + '>Фиксированная сумма, ₽</option><option value="percent"' + (P.ykType === "percent" ? " selected" : "") + ">Процент от суммы заказа</option></select></label>" +
      '<label>Сумма или процент<input type="number" min="1" max="500000" data-path="payment.ykValue" value="' + esc(P.ykValue || "") + '"></label></div>' +
      '<div class="yk-box no-dirty"><h3>Ваш магазин ЮKassa</h3><p class="muted" id="ykStatus">Проверяю…</p>' +
      '<div class="fields"><label>Номер магазина (shopId)<input id="ykShop" inputmode="numeric" autocomplete="off" maxlength="12"></label>' +
      '<label>Секретный ключ<input id="ykSecret" type="password" autocomplete="new-password" spellcheck="false" maxlength="130"></label>' +
      '<label class="row wide"><input type="checkbox" id="ykReceipt"> Передавать данные для чека (если в ЮKassa подключена онлайн-касса)</label></div>' +
      '<div class="acts"><button class="btn small" type="button" id="ykSave">Проверить и подключить</button><button class="btn ghost small" type="button" id="ykOff" hidden>Отключить</button></div>' +
      '<details class="cron"><summary>Где взять ключи и что указать в ЮKassa</summary><ol>' +
      '<li>В личном кабинете ЮKassa откройте «Интеграция» → «Ключи API». Номер магазина (shopId) и секретный ключ скопируйте сюда.</li>' +
      '<li>Там же, в «HTTP-уведомлениях», вставьте адрес <input id="ykHook" readonly class="inline-copy"> и отметьте событие payment.succeeded.</li>' +
      '<li>Сохраните. Ключ хранится у нас зашифрованным и больше нигде не показывается.</li></ol></details></div></div>' +
      '<div id="payLink"' + (mode === "link" ? "" : " hidden") + '><div class="fields"><label>Сколько внести, например «1 000 ₽» или «30%»<input data-path="payment.amount" value="' + esc(P.amount || "") + '"></label>' +
      '<label class="wide">Ссылка на оплату из вашего банка или СБП (https://…)<input data-path="payment.link" type="text" value="' + esc(P.link || "") + '"></label></div></div></div>';
    // у частного аниматора — свои подписи: имя вместо названия агентства, тексты от первого лица
    var SOLO = { name: "Ваше имя на странице записи", "texts.contSub": "ph:Я перезвоню, чтобы подтвердить визит" };
    var adapt = function (f) { if (!isSolo() || !SOLO[f[0]]) return f; var g = f.slice(); if (/^ph:/.test(SOLO[f[0]])) g[2] = SOLO[f[0]]; else g[1] = SOLO[f[0]]; return g; };
    // «Оформление»: картинки, цвета, портфолио, тексты, баннер
    $("contentForm").innerHTML = logoCard + CONTENT_GROUPS.map(group).join("") + pfCard + textsCard();
    // «Уведомления»: Telegram, почта, ночные копии
    $("notifyForm").innerHTML =
      '<div class="card"><h2>Уведомления о новых заявках</h2>' +
      '<p class="muted">В уведомлении будут дата, время, программа и сумма. Имя, телефон и адрес клиента видны только в кабинете, во вкладке «Заявки».</p>' +
      '<div class="notify-row"><b>Telegram</b><span id="tgStatus">Проверяю…</span></div><div class="notify-acts" id="tgActs"></div>' +
      '<div class="fields"><label>Почта, можно несколько через запятую<input data-path="notify.email" type="text" placeholder="zayavki@agency.ru" value="' + esc(getPath(cfg, "notify.email") || "") + '"></label></div>' +
      '<p class="muted">Новую почту сначала сохраните кнопкой «Сохранить уведомления» внизу, потом проверьте.</p>' +
      '<button class="btn ghost small" id="notifyTest" type="button">Отправить проверочное уведомление</button></div>' + bkCard;
    // «Настройки»: всё остальное
    root.innerHTML = SETTINGS.map(group).join("") + payCard +
      (me.role === "super" ? '<div class="card"><h2>Только для владельца сервиса</h2><label class="row"><span><input type="checkbox" id="demoFlag"' + (cfg.demo ? " checked" : "") + "> Демо-режим (заявки не принимаются)</span></label></div>" : "");
    // «круглый год»: даты сезона не нужны — прячем их
    var syncAhead = function () { var on = +($("aheadSel") || {}).value > 0; ["season.start", "season.end"].forEach(function (pth) { var i = root.querySelector('[data-path="' + pth + '"]'); if (i && i.closest("label")) i.closest("label").hidden = on; }); };
    if ($("aheadSel")) { $("aheadSel").addEventListener("change", syncAhead); syncAhead(); }
    loadNotify();
    loadYk();
    renderPfList();
    autosize(root); autosize($("contentForm"));
    api("backup_info").then(function (r) {
      var el = $("bkInfo"); if (!el) return;
      el.textContent = !r.zip ? "Сервер пока не умеет делать архивы с паролем, поэтому копии не отправляются. Напишите владельцу сервиса." : "Сейчас подключено: Telegram-чатов — " + r.tgChats + ", адресов почты — " + r.emails + ".";
    }).catch(function () {});
  }
  /* ---------- портфолио ---------- */
  function renderPfList() {
    var box = $("pfList"); if (!box) return;
    var items = (cfg.portfolio && cfg.portfolio.items) || [];
    box.innerHTML = items.length ? items.map(function (it, i) {
      var vid = it.t !== "photo", tag = it.t === "video" ? "Видео" : /rutube/.test(it.src) ? "Rutube" : "VK Видео";
      var prev = it.t === "photo" ? '<img src="../' + esc(it.src) + '" alt="">'
        : it.poster ? '<img src="../' + esc(it.poster) + '" alt=""><span class="pf-tag">' + tag + " · обложка</span>"
        : it.t === "video" ? '<video src="../' + esc(it.src) + '#t=0.5" preload="metadata" muted></video><span class="pf-tag">Видео</span>' : '<span class="pf-tag">' + tag + "</span>";
      // у видео: своя обложка и надписи на ней
      var cover = !vid ? '<div class="pf-cover-ed"><input class="pf-cat" maxlength="60" placeholder="Подпись на слайде" data-pfv="title" data-src="' + esc(it.src) + '" value="' + esc(it.title || "") + '"></div>' : '<div class="pf-cover-ed">' +
        '<input class="pf-cat" maxlength="60" placeholder="Надпись на обложке" data-pfv="title" data-src="' + esc(it.src) + '" value="' + esc(it.title || "") + '">' +
        '<input class="pf-cat" maxlength="100" placeholder="Подпись под ней" data-pfv="sub" data-src="' + esc(it.src) + '" value="' + esc(it.sub || "") + '">' +
        '<div class="pf-cover-btns"><label class="pf-cover-up">' + (it.poster ? "Заменить" : "Своя обложка") + '<input type="file" accept="image/png,image/jpeg,image/webp" hidden data-pfposter="' + esc(it.src) + '"></label>' +
        (it.poster ? '<button type="button" class="pf-cover-del" data-pfposterdel="' + esc(it.src) + '">Убрать</button>' : "") + "</div></div>";
      return '<div class="pf-cell"><div class="pf-prev">' + prev + '</div>' + cover +
        '<input class="pf-cat" list="pfCats" maxlength="30" placeholder="Категория" data-pfcat="' + esc(it.src) + '" value="' + esc(it.cat || "") + '" aria-label="Категория">' + pfOccHtml(it) +
        '<div class="pf-btns">' +
        '<button type="button" data-pfmove="-1" data-src="' + esc(it.src) + '" aria-label="Левее"' + (i ? "" : " disabled") + ">←</button>" +
        '<button type="button" data-pfmove="1" data-src="' + esc(it.src) + '" aria-label="Правее"' + (i < items.length - 1 ? "" : " disabled") + ">→</button>" +
        '<button type="button" class="pf-del" data-pfdel="' + esc(it.src) + '" aria-label="Удалить">×</button></div></div>';
    }).join("") + '<datalist id="pfCats">' + uniq(items.map(function (x) { return x.cat || ""; }).filter(Boolean)).map(function (c) { return '<option value="' + esc(c) + '">'; }).join("") + "</datalist>"
      : '<p class="muted">Пока пусто. Добавьте фото с праздников или видео.</p>';
  }
  // в каких поводах показывать фото: галочки; ничего не отмечено — во всех
  function pfOccHtml(it) {
    var occ = (cfg.occasions || []).filter(function (o) { return !o.off; });
    if (occ.length < 2) return "";
    var on = it.occ || [];
    return '<div class="pf-occ"><span>Показывать в:</span>' + occ.map(function (o) { return '<label><input type="checkbox" data-pfocc="' + esc(it.src) + '" value="' + esc(o.id) + '"' + (on.indexOf(o.id) > -1 ? " checked" : "") + "> " + esc(o.title) + "</label>"; }).join("") +
      '<small>' + (on.length ? "" : "сейчас — во всех поводах") + "</small></div>";
  }
  document.addEventListener("change", function (e) {
    var src = e.target.dataset && e.target.dataset.pfocc; if (!src) return;
    var occ = [].filter.call(document.querySelectorAll("input[data-pfocc]"), function (i) { return i.dataset.pfocc === src && i.checked; }).map(function (i) { return i.value; });
    api("portfolio_occ", { src: src, occ: occ }).then(function (r) { pfSet(r); flash(occ.length ? "Сохранено: показывается только в отмеченных поводах" : "Сохранено: показывается во всех поводах"); }).catch(function (err) { flash(err.message, true); });
  }, true);
  function uniq(a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }); }
  // обложка видео и надписи на ней
  document.addEventListener("change", function (e) {
    var d = e.target.dataset || {};
    if (d.pfv) {
      var body = { src: d.src }; body[d.pfv] = e.target.value;
      api("portfolio_video", body).then(function (r) { cfg.portfolio = r.portfolio; flash("Надпись сохранена"); }).catch(function (err) { flash(err.message, true); });
    }
    if (d.pfposter && e.target.files[0]) {
      shrinkImage(e.target.files[0], 1600).then(function (data) { return api("image_upload", { kind: "poster", src: d.pfposter, data: data }); })
        .then(function (r) { pfSet(r); flash("Обложка загружена"); }).catch(function (err) { flash(err.message, true); });
    }
  }, true);
  document.addEventListener("click", function (e) {
    var src = e.target.dataset && e.target.dataset.pfposterdel; if (!src) return;
    api("portfolio_video", { src: src, removePoster: true }).then(function (r) { pfSet(r); flash("Обложка убрана"); }).catch(function (err) { flash(err.message, true); });
  });
  // категория сохраняется сразу, как только убрали курсор из поля
  document.addEventListener("change", function (e) {
    var src = e.target.dataset && e.target.dataset.pfcat; if (!src) return;
    api("portfolio_cat", { src: src, cat: e.target.value }).then(function (r) { cfg.portfolio = r.portfolio; flash("Категория сохранена"); }).catch(function (err) { flash(err.message, true); });
  }, true);
  function pfSet(r) { cfg.portfolio = r.portfolio; renderPfList(); }
  function pfProgress(t) { var p = $("pfProgress"); if (!p) return; p.textContent = t || ""; p.hidden = !t; }
  function uploadVideo(file) {
    return new Promise(function (ok, bad) {
      var fd = new FormData(); fd.append("file", file);
      var x = new XMLHttpRequest();
      x.open("POST", "../api/admin.php?action=video_upload");
      x.setRequestHeader("X-CSRF", me.csrf);
      x.upload.onprogress = function (e) { if (e.lengthComputable) pfProgress("Загружаю видео: " + Math.round(e.loaded / e.total * 100) + "%"); };
      x.onload = function () { var j = {}; try { j = JSON.parse(x.responseText); } catch (e) { j = { error: x.status === 413 ? "Файл больше, чем разрешает хостинг" : "Сервер ответил с ошибкой (код " + x.status + ")" }; } if (x.status >= 200 && x.status < 300) ok(j); else bad(new Error(j.error || "Ошибка")); };
      x.onerror = function () { bad(new Error("Нет связи с сервером. Проверьте интернет.")); };
      x.send(fd);
    });
  }
  document.addEventListener("change", function (e) {
    if (e.target.id === "pfPhotos" && e.target.files.length) {
      var files = Array.prototype.slice.call(e.target.files), done = 0;
      e.target.value = "";
      files.reduce(function (p, f) {
        return p.then(function () { pfProgress("Загружаю фото " + (done + 1) + " из " + files.length + "…"); return shrinkImage(f, 1920); })
          .then(function (data) { return api("image_upload", { kind: "port", data: data }); })
          .then(function (r) { done++; pfSet(r); });
      }, Promise.resolve()).then(function () { pfProgress(""); flash("Фото добавлены, они уже на странице записи" + (cfg.portfolio.enabled ? "" : ". Включите «Показывать портфолио» и сохраните настройки")); })
        .catch(function (err) { pfProgress(""); flash(err.message, true); });
    }
    if (e.target.id === "pfVideo" && e.target.files[0]) {
      var f = e.target.files[0]; e.target.value = "";
      if (f.size > 50 * 1024 * 1024) { flash("Видео больше 50 МБ. Сократите ролик или вставьте ссылку на VK Видео или Rutube.", true); return; }
      uploadVideo(f).then(function (r) { pfProgress(""); pfSet(r); flash("Видео загружено"); }).catch(function (err) { pfProgress(""); flash(err.message, true); });
    }
  });
  document.addEventListener("click", function (e) {
    var t = e.target;
    if (t.id === "pfAddUrl") {
      var u = $("pfUrl").value.trim(); if (!u) { flash("Вставьте ссылку на ролик", true); return; }
      api("portfolio_embed", { url: u }).then(function (r) { $("pfUrl").value = ""; pfSet(r); flash("Ролик добавлен"); }).catch(function (err) { flash(err.message, true); });
    }
    if (t.dataset && t.dataset.pfdel) { if (!confirm("Убрать из портфолио?")) return; api("portfolio_remove", { src: t.dataset.pfdel }).then(pfSet).catch(function (err) { flash(err.message, true); }); }
    if (t.dataset && t.dataset.pfmove) api("portfolio_move", { src: t.dataset.src, dir: +t.dataset.pfmove }).then(pfSet).catch(function (err) { flash(err.message, true); });
    if (t.id === "bkTest") {
      t.disabled = true;
      api("backup_test").then(function (r) { var p = []; if (r.tg) p.push("Telegram: " + r.tg); if (r.email) p.push("почта: " + r.email); flash(p.length ? "Копия отправлена (" + p.join(", ") + ")" : "Не удалось отправить: проверьте, что Telegram или почта подключены в уведомлениях", !p.length); })
        .catch(function (err) { flash(err.message, true); }).finally(function () { t.disabled = false; });
    }
  });
  var TIMEZONES = [["Europe/Kaliningrad", "Калининград (МСК−1)"], ["Europe/Moscow", "Москва (МСК)"], ["Europe/Samara", "Самара (МСК+1)"], ["Asia/Yekaterinburg", "Екатеринбург (МСК+2)"], ["Asia/Omsk", "Омск (МСК+3)"], ["Asia/Krasnoyarsk", "Красноярск, Новосибирск (МСК+4)"], ["Asia/Irkutsk", "Иркутск (МСК+5)"], ["Asia/Yakutsk", "Якутск (МСК+6)"], ["Asia/Vladivostok", "Владивосток (МСК+7)"], ["Asia/Magadan", "Магадан (МСК+8)"], ["Asia/Kamchatka", "Камчатка (МСК+9)"]];

  /* ---------- картинки: логотип, фон, фото составов ---------- */
  var IMG = {
    logo: { max: 400, empty: "Нет логотипа", def: "" },
    hero: { max: 1920, empty: "Стандартный фон", def: "../assets/img/winter-m.webp" },
    person: { max: 900, empty: "Стандартный персонаж", def: "../assets/img/santa.webp" },
    ohero: { max: 1920, empty: "Общий или стандартный фон", def: "" },
    operson: { max: 900, empty: "Общий или стандартный", def: "" },
    obimg: { max: 1100, empty: "Общая или стандартная", def: "" },
    bimg: { max: 1100, empty: "Стандартная картинка", def: "../assets/img/girl.webp" },
    bbg: { max: 2000, empty: "Стандартный фон", def: "../assets/img/winter-m.webp" },
    obbg: { max: 2000, empty: "Общий или стандартный фон", def: "" },
    char: { max: 640, empty: "Иконка", def: "" },
    prog: { max: 400, empty: "Своя картинка", def: "" }
  };
  function imgBox(kind, charId, path) {
    var k = IMG[kind], has = /^uploads\//.test(path || "");
    var prev = has ? '<img src="../' + esc(path) + '" alt="">' : (k.def ? '<img src="' + k.def + '" alt=""><span class="img-tag">' + k.empty + "</span>" : "<span>" + k.empty + "</span>");
    return '<div class="img-box img-' + kind + '" data-kind="' + kind + '" data-char="' + esc(charId) + '"><div class="img-prev">' + prev + "</div>" +
      '<div class="acts"><label class="btn ghost small file-btn">' + (has ? "Заменить" : "Загрузить") + '<input type="file" class="img-file" accept="image/png,image/jpeg,image/webp" hidden></label>' +
      (has ? '<button class="btn danger small img-remove" type="button">' + (IMG[kind].def ? "Вернуть стандартную" : "Убрать") + "</button>" : "") + "</div></div>";
  }
  // Уменьшаем картинку в браузере: файл лёгкий, страница записи грузится быстро
  function shrinkImage(file, max) {
    return new Promise(function (ok, bad) {
      if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return bad(new Error("Нужна картинка PNG, JPG или WebP"));
      if (file.size > 25e6) return bad(new Error("Файл слишком большой"));
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement("canvas");
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        // подбираем качество, чтобы файл точно прошёл (сервер принимает до 1,5 МБ)
        var fmt = c.toDataURL("image/webp", 0.88).indexOf("data:image/webp") === 0 ? "image/webp" : "image/jpeg", data = "";
        [0.88, 0.8, 0.7, 0.6, 0.5].some(function (q) { data = c.toDataURL(fmt, q); return data.length < 1900000; });
        ok(data);
      };
      img.onerror = function () { URL.revokeObjectURL(url); bad(new Error("Не получилось открыть картинку")); };
      img.src = url;
    });
  }
  function imgDone(box, path) {
    var kind = box.dataset.kind, ch = box.dataset.char;
    if (kind === "logo") { if (path) cfg.logo = path; else delete cfg.logo; }
    if (kind === "hero") { if (path) cfg.heroImage = path; else delete cfg.heroImage; }
    if (kind === "person") { if (path) cfg.heroPerson = path; else delete cfg.heroPerson; }
    if (kind === "bimg") { if (path) cfg.bannerImage = path; else delete cfg.bannerImage; }
    if (kind === "bbg") { if (path) cfg.bannerBg = path; else delete cfg.bannerBg; }
    var OCCK = { ohero: "heroImage", operson: "heroPerson", obimg: "bannerImage", obbg: "bannerBg" };
    if (OCCK[kind]) {   // картинка повода: показываем в его форме, в настройках она уже сохранена
      (cfg.occasions || []).forEach(function (o) { if (o.id === ch) { if (path) o[OCCK[kind]] = path; else delete o[OCCK[kind]]; } });
      var ed0 = box.closest(".ed"); if (ed0) ed0.dispatchEvent(new CustomEvent("photo", { detail: { id: ch, path: path, k: OCCK[kind] } }));
      return;
    }
    if (kind === "char" || kind === "prog") {
      var list = kind === "char" ? cfg.characters : cfg.programs, key = kind === "char" ? "photo" : "img";
      (list || []).forEach(function (c) { if (c.id === ch) { if (path) c[key] = path; else delete c[key]; } });
      var ed = box.closest(".ed"); if (ed) ed.dispatchEvent(new CustomEvent("photo", { detail: { id: ch, path: path, k: key } }));
      return;
    }
    box.outerHTML = imgBox(kind, ch, path);
  }
  document.addEventListener("change", function (e) {
    if (!e.target.classList || !e.target.classList.contains("img-file") || !e.target.files[0]) return;
    var box = e.target.closest(".img-box"), kind = box.dataset.kind;
    shrinkImage(e.target.files[0], IMG[kind].max).then(function (data) { return api("image_upload", { kind: kind, char: box.dataset.char, data: data }); })
      .then(function (r) { imgDone(box, r.path); flash(kind === "char" || kind === "prog" ? "Картинка загружена. Нажмите «Сохранить изменения», чтобы она появилась на странице" : "Картинка загружена, она уже на странице записи"); })
      .catch(function (err) { flash(err.message, true); });
  }, true);
  document.addEventListener("click", function (e) {
    if (!e.target.classList || !e.target.classList.contains("img-remove")) return;
    var box = e.target.closest(".img-box"), kind = box.dataset.kind;
    if (!confirm(/^o/.test(kind) ? "Убрать картинку повода? Будет общая или стандартная." : IMG[kind].def ? "Вернуть стандартную картинку?" : "Убрать картинку? Вместо неё будет иконка.")) return;
    api("image_remove", { kind: kind, char: box.dataset.char }).then(function () { imgDone(box, ""); flash("Готово"); }).catch(function (err) { flash(err.message, true); });
  });

  /* ---------- уведомления ---------- */
  function loadNotify() {
    api("notify_get").then(function (r) {
      var st = $("tgStatus"), acts = $("tgActs"); if (!st) return;
      if (!r.tgReady) { st.textContent = "пока недоступно"; acts.innerHTML = ""; return; }
      st.textContent = r.tgChats ? "подключено, чатов: " + r.tgChats : "не подключено";
      acts.innerHTML = '<button class="btn small" type="button" id="tgConnect">' + (r.tgChats ? "Подключить ещё один чат" : "Подключить Telegram") + "</button>" +
        (r.tgChats ? '<button class="btn danger small" type="button" id="tgOff">Отключить</button>' : "");
    }).catch(function (e) { flash(e.message, true); });
  }
  var CFG_FORMS = ["settingsForm", "contentForm", "notifyForm"];
  function onCfgForms(ev, fn) { CFG_FORMS.forEach(function (id) { $(id).addEventListener(ev, fn); }); }
  onCfgForms("click", function (e) {
    var id = e.target.id;
    if (id === "tgConnect") {
      e.target.disabled = true;
      api("tg_link").then(function (r) {
        $("tgActs").innerHTML = '<a class="btn small" target="_blank" rel="noopener noreferrer" href="' + esc(r.url) + '">Открыть Telegram</a>' +
          '<button class="btn ghost small" type="button" id="tgCheck">Я нажал «Старт»</button>' +
          '<p class="muted">В Telegram нажмите «Старт» в боте. Ссылка работает один час. Каждый сотрудник может подключить свой Telegram.</p>';
      }).catch(function (err) { e.target.disabled = false; flash(err.message, true); });
    }
    if (id === "tgCheck") loadNotify();
    if (id === "tgOff" && confirm("Отключить уведомления в Telegram для всех подключённых чатов?")) api("tg_off").then(function () { flash("Telegram отключён"); loadNotify(); }).catch(function (err) { flash(err.message, true); });
    if (id === "notifyTest") api("notify_test").then(function (r) {
      var parts = [];
      if (r.tg) parts.push("Telegram: " + r.tg);
      if (r.email) parts.push("почта: " + r.email);
      flash(parts.length ? "Проверочное уведомление отправлено (" + parts.join(", ") + ")" : "Некуда отправить: подключите Telegram или сохраните почту", !parts.length);
    }).catch(function (err) { flash(err.message, true); });
  });
  function ykShow(r) {
    if (!$("ykStatus")) return;
    $("ykStatus").innerHTML = r.connected ? "<b>Подключено:</b> магазин " + esc(r.shop) + ", ключ …" + esc(r.tail) + (r.test ? " (тестовый — деньги не настоящие)" : "") : "Не подключено. Пока ключей нет, кнопка онлайн-оплаты клиентам не показывается.";
    $("ykShop").value = r.shop || ""; $("ykSecret").value = ""; $("ykSecret").placeholder = r.connected ? "Оставьте пустым, чтобы не менять" : "live_…";
    $("ykReceipt").checked = !!r.receipt; $("ykOff").hidden = !r.connected; $("ykHook").value = r.webhook || "";
    $("ykSave").textContent = r.connected ? "Сохранить изменения" : "Проверить и подключить";
  }
  function loadYk() { if ($("ykStatus")) api("pay_settings_get").then(ykShow).catch(function () { $("ykStatus").textContent = "Не удалось загрузить"; }); }
  onCfgForms("change", function (e) {
    if (e.target.id === "payMode") { $("payYk").hidden = e.target.value !== "yookassa"; $("payLink").hidden = e.target.value === "yookassa"; }
  });
  onCfgForms("click", function (e) {
    if (e.target.id === "ykSave") {
      e.target.disabled = true;
      api("pay_settings_save", { shop: $("ykShop").value, secret: $("ykSecret").value, receipt: $("ykReceipt").checked })
        .then(function (r) { ykShow(r); flash("ЮKassa подключена. Не забудьте включить кнопку предоплаты и сохранить настройки."); })
        .catch(function (err) { flash(err.message, true); }).finally(function () { e.target.disabled = false; });
    }
    if (e.target.id === "ykOff" && confirm("Отключить онлайн-оплату? Ключи будут удалены, кнопка онлайн-оплаты пропадёт со страницы записи.")) {
      api("pay_settings_off").then(function () { loadYk(); flash("Онлайн-оплата отключена"); }).catch(function (err) { flash(err.message, true); });
    }
    if (e.target.id === "ykHook") { e.target.select(); }
  });
  // одна функция сохранения для «Оформления», «Уведомлений» и «Настроек»: собирает поля со всех трёх вкладок
  function saveCfgForms() {
    var c = clone(cfg);
    document.querySelectorAll("#settingsForm [data-path], #contentForm [data-path], #notifyForm [data-path]").forEach(function (i) {
      var v = i.type === "checkbox" ? i.checked : i.type === "number" ? (i.value === "" ? 0 : +i.value) : i.value.trim();
      if (i.dataset.path === "colors.accent" && v.toUpperCase() === "#B3203A") v = "";   // цвета по умолчанию не сохраняем
      if (i.dataset.path === "colors.gold" && v.toUpperCase() === "#D9B26A") v = "";
      setPath(c, i.dataset.path, v);
    });
    if (c.hours && c.hours.lastDay && !c.hours.lastDay.date) delete c.hours.lastDay;
    if ($("demoFlag")) c.demo = $("demoFlag").checked;
    if ($("snowOn")) { c.design = c.design && !Array.isArray(c.design) ? c.design : {}; c.design.snow = $("snowOn").checked ? "on" : "off"; }
    save(c);
  }
  ["saveSettings", "saveContent", "saveNotify"].forEach(function (id) {
    $(id).addEventListener("click", function () {
      saveCfgForms();
      // сохраняются все три вкладки сразу, поэтому и отметку «есть несохранённые» снимаем со всех
      setTimeout(function () { if (!document.querySelector("#flash.bad:not([hidden])")) ["settings", "content", "notify"].forEach(function (t) { markDirty(t, false); }); }, 900);
    });
  });
  var pwTries = 0;
  $("pwForm").addEventListener("submit", function (e) {
    e.preventDefault(); var f = e.target;
    var btn = f.querySelector("button"), note = $("pwNote"); btn.disabled = true; note.textContent = "Проверяю…"; note.className = "pw-note";
    api("password", { old: f.old.value, "new": f["new"].value }).then(function () { f.reset(); pwTries = 0; note.textContent = "Пароль изменён. На других устройствах нужно войти заново."; note.className = "pw-note ok"; flash("Пароль изменён"); })
      .catch(function (err) { pwTries++; note.textContent = err.message + " (попытка " + pwTries + ")"; note.className = "pw-note bad"; flash(err.message, true); })
      .then(function () { btn.disabled = false; });
  });

  /* ---------- главная (владелец) ---------- */
  var siteEd = {}, siteData = null;
  var SITE_FIELDS = [
    ["Первый экран", [["heroBadge", "Плашка над заголовком"], ["heroTitle", "Заголовок, белая часть"], ["heroAccent", "Заголовок, золотая строка"], ["regButton", "Кнопка регистрации"], ["demoButton", "Кнопка демо"], ["ctaNote", "Строка под кнопками"]]],
    ["Сколько стоит", [["priceTitle", "Заголовок"], ["priceFreeTitle", "Бесплатно: когда"], ["priceFreeText", "Бесплатно: текст", "area"], ["pricePaidText", "Платно: текст", "area"], ["buyButton", "Кнопка тарифа «Агентство»"], ["priceNote", "Строка под карточками", "area"]]],
    ["Заголовки блоков", [["stepsTitle", "Заголовок шагов"], ["faqTitle", "Заголовок вопросов"]]],
    ["Баннер внизу", [["finalTitle", "Заголовок"], ["finalText", "Текст", "area"], ["finalContactButton", "Кнопка Telegram"]]],
    ["Ссылки и подвал", [["telegram", "Telegram (https://t.me/...)"], ["demoSlug", "Адрес демо-агентства"], ["footer", "Строка слева в подвале"], ["footerTagline", "Строка справа в подвале"]]]
  ];
  function loadSite() {
    $("siteForm").innerHTML = '<div class="card empty"><p class="muted">Загружаю тексты главной…</p></div>';
    api("site_get").then(function (r) {
      if (r.landing) return r.landing;
      return null;
    }).then(function (saved) {
      return fetch("../assets/landing.json", { cache: "no-store" }).then(function (x) { return x.json(); }).then(function (def) {
        // тексты, сохранённые до нового дизайна, дополняем новыми полями по умолчанию
        if (!saved) return def;
        if (saved.heroBadge == null) saved = { telegram: saved.telegram, demoSlug: saved.demoSlug, items: saved.items, steps: saved.steps, faq: saved.faq };
        // сохранённые до бесплатного периода: первый экран, шаги и вопросы берём новые (как на самой главной)
        if ((+saved.v || 0) < 2) ["heroBadge", "heroTitle", "heroAccent", "heroLead", "regButton", "ctaNote", "demoButton", "contactButton", "strip", "itemsLead", "items", "steps", "faq", "finalText"].forEach(function (k) { delete saved[k]; });
        if ((+saved.v || 0) < 3) { delete saved.strip; delete saved.heroLead; }
        if ((+saved.v || 0) < 4) ["heroBadge", "heroTitle", "heroAccent", "heroLead", "ctaNote", "points", "pricePaidTitle", "pricePaidSum", "pricePaidText", "buyButton", "priceNote", "seatsLeft", "seatsTotal", "faq", "finalText"].forEach(function (k) { delete saved[k]; });
        if ((+saved.v || 0) < 5) ["heroBadge", "points", "pricePaidText", "faq", "finalText", "steps"].forEach(function (k) { delete saved[k]; });
        if ((+saved.v || 0) < 6) ["priceFreeText", "pricePaidText", "buyButton"].forEach(function (k) { delete saved[k]; });
        if ((+saved.v || 0) < 7) ["heroTitle", "heroAccent", "points", "ctaNote", "priceFreeTitle", "priceFreeText", "pricePaidTitle", "pricePaidText", "faq", "finalTitle", "finalText"].forEach(function (k) { delete saved[k]; });
        Object.keys(def).forEach(function (k) { if (saved[k] == null || (Array.isArray(saved[k]) && !saved[k].length)) saved[k] = def[k]; });
        return saved;
      });
    }).then(function (d) {
      siteData = d;
      var root = $("siteForm");
      // Каждая группа свёрнута и показывает, что сейчас на сайте; поля — по нажатию
      root.innerHTML = '<div class="card site-hint"><p><b>Даты и цены подставляются сами.</b> Пишите в текстах метки — на главной там будут значения из «Агентства» → «Настройки сервиса». Поменяете там — поменяется во всех текстах.</p><p class="muted"><code>[бесплатно до]</code> первый платный день сезона · <code>[конец сезона]</code> · <code>[бесплатно по]</code> до какого дня бесплатно тому, кто регистрируется сегодня · <code>[дней бесплатно]</code> · <code>[цена месяц]</code> · <code>[цена месяц частник]</code> · <code>[цена сезон]</code> · <code>[цена сезон частник]</code> · <code>[цена сезон скидка]</code> · <code>[цена сезон скидка частник]</code></p></div>' + SITE_FIELDS.map(function (g) {
        var prev = g[1].map(function (f) { return d[f[0]]; }).filter(Boolean).slice(0, 2).join(" · ");
        return '<details class="card fold"><summary><span class="fold-t">' + esc(g[0]) + '</span><span class="fold-p">' + esc(prev) + '</span><span class="fold-btn">Изменить</span></summary><div class="fields">' + g[1].map(function (f) {
          var v = esc(d[f[0]] || "");
          return '<label class="' + (f[2] === "area" ? "wide" : "") + '">' + esc(f[1]) + (f[2] === "area" ? '<textarea data-site="' + f[0] + '" rows="2">' + v + "</textarea>" : '<input data-site="' + f[0] + '" value="' + v + '">') + "</label>";
        }).join("") + "</div></details>";
      }).join("");
      root.querySelectorAll("details.fold").forEach(function (dt) { dt.addEventListener("toggle", function () { if (dt.open) autosize(dt); dt.querySelector(".fold-btn").textContent = dt.open ? "Свернуть" : "Изменить"; }); });
      siteEd.points = rowsEditor("Пункты с галочками на первом экране", "До пяти коротких пунктов.", d.points, [{ k: "title", label: "Текст" }], function () { return { title: "" }; }, 5);
      siteEd.steps = rowsEditor("Шаги «Как подключиться»", "", d.steps, [{ k: "title", label: "Шаг" }, { k: "text", label: "Пояснение", long: 1 }], function () { return { title: "", text: "" }; });
      siteEd.faq = rowsEditor("Частые вопросы", "Здесь же цена подключения.", d.faq, [{ k: "q", label: "Вопрос" }, { k: "a", label: "Ответ", long: 1 }], function () { return { q: "", a: "" }; });
      [siteEd.points, siteEd.steps, siteEd.faq].forEach(function (x) { root.appendChild(x); });
    }).catch(function (e) {
      $("siteForm").innerHTML = '<div class="card empty"><b>Не удалось загрузить тексты</b><p class="muted">' + esc(e.message) + '</p><button class="btn ghost small" type="button" id="siteRetry">Попробовать ещё раз</button></div>';
      $("siteRetry").addEventListener("click", loadSite);
    });
  }
  $("saveSite").addEventListener("click", function () {
    var d = clone(siteData || {});
    document.querySelectorAll("#siteForm [data-site]").forEach(function (i) { d[i.dataset.site] = i.value.trim(); });
    d.points = siteEd.points.get(); d.steps = siteEd.steps.get(); d.faq = siteEd.faq.get(); d.v = 7;
    api("site_save", { landing: d }).then(function () { siteData = d; flash("Главная сохранена"); }).catch(function (e) { flash(e.message, true); });
  });

  /* ---------- настройки сервиса (владелец) ---------- */
  var ownerData = null;
  function loadOwner() {
    api("owner_get").then(function (o) {
      ownerData = o;
      $("ownerBox").innerHTML = '<div class="card owner"><h2>Настройки сервиса</h2><div class="owner-grid">' +
        '<div><h3>Ваш Telegram</h3><p class="muted">Новые регистрации, загрузки фото и видео, ссылки в баннерах агентств и ночная копия всех заявок.</p><p id="ownTgStatus"></p><div class="acts" id="ownTgActs"></div></div>' +
        '<div><h3>Регистрация агентств</h3><label class="row"><input type="checkbox" id="ownRegOpen"' + (o.reg.open !== false ? " checked" : "") + "> Регистрация на сайте открыта</label>" +
        '<label class="row"><input type="checkbox" id="ownRegManual"' + (o.reg.manual ? " checked" : "") + "> Новые страницы включаю вручную</label>" +
        '<p class="muted">Если включить вторую галочку, страница нового агентства не видна клиентам, пока вы не нажмёте «Включить».</p></div>' +
        '<div><h3>Оплата</h3><p class="muted">Новогодний сезон — с первого платного дня по конец сезона, он стоит дороже. В остальное время агентства платят помесячно.</p><label>Первый платный день сезона<input type="date" id="ownFree" value="' + esc(o.billing.freeEnd) + '"></label><label>Конец сезона<input type="date" id="ownSeason" value="' + esc(o.billing.seasonEnd) + '"></label>' +
        '<label>Цена в первые часы после регистрации, ₽<input type="number" id="ownPriceEarly" min="100" value="' + esc(o.billing.priceEarly) + '"></label>' +
        '<label>Сколько часов действует эта цена<input type="number" id="ownEarlyHours" min="1" max="720" value="' + esc(o.billing.earlyHours) + '"></label>' +
        '<label>Обычная цена сезона, ₽<input type="number" id="ownPriceFull" min="100" value="' + esc(o.billing.priceFull) + '"></label>' +
        '<label>Частник: цена в первые часы, ₽<input type="number" id="ownSoloEarly" min="100" value="' + esc(o.billing.soloEarly) + '"></label>' +
        '<label>Частник: обычная цена, ₽<input type="number" id="ownSoloFull" min="100" value="' + esc(o.billing.soloFull) + '"></label>' +
        '<label>Месяц вне сезона: агентство, ₽<input type="number" id="ownPriceMonth" min="100" value="' + esc(o.billing.priceMonth) + '"></label>' +
        '<label>Месяц вне сезона: частник, ₽<input type="number" id="ownSoloMonth" min="100" value="' + esc(o.billing.soloMonth) + '"></label>' +
        '<label>Бесплатных дней после регистрации<input type="number" id="ownTrialDays" min="1" max="60" value="' + esc(o.billing.trialDays) + '"></label>' +
        '<p class="muted">После окончания срока 3 дня отсрочки, потом страница записи закрывается. Онлайн-оплата: ' + (o.payOnline ? "подключена" : "не подключена — впишите yk_shop_id и yk_secret в config.local.php") + '.</p></div>' +
        '<div><h3>Копия всех заявок</h3><label class="row"><input type="checkbox" id="ownBkTg"' + (o.backup.tg ? " checked" : "") + "> В мой Telegram</label>" +
        '<label class="row"><input type="checkbox" id="ownBkMail"' + (o.backup.email ? " checked" : "") + '> На мою почту</label>' +
        '<label>Пароль от архива<input id="ownBkPass" autocomplete="off" spellcheck="false" value="' + esc(o.backup.password || "") + '"></label>' +
        '<label>Моя почта<input id="ownEmail" type="email" value="' + esc(o.email || "") + '"></label>' + (o.zip ? "" : '<p class="muted bad-text">Сервер не умеет делать архивы с паролем: копии не отправляются.</p>') + "</div>" +
        '</div><div class="acts"><button class="btn" id="ownSave" type="button">Сохранить настройки сервиса</button><button class="btn ghost small" id="ownBkTest" type="button">Отправить копию сейчас</button></div>' +
        '<div class="mail-box"><h3>Письма с сайта</h3><p class="muted">Коды регистрации, восстановление пароля и уведомления. Отправляются ' + (o.mailMethod === "smtp" ? "через почтовый ящик <b>" + esc(o.mailFrom) + "</b>." : "функцией хостинга — Gmail часто их не принимает. Лучше подключить почтовый ящик на домене (SMTP).") + '</p>' +
        '<div class="inline"><input id="mailTo" type="email" placeholder="Куда отправить проверку" value="' + esc(o.email || "") + '"><button class="btn ghost small" id="mailTest" type="button">Проверить почту</button></div><p class="muted" id="mailRes"></p></div>' +
        '<details class="cron"><summary>Ночная отправка копий: настроить один раз на хостинге</summary>' +
        '<ol><li>Панель reg.ru → ваш сайт → «Планировщик заданий» (cron) → «Создать задание».</li><li>Время: каждый день в 03:00.</li><li>Команда (скопируйте целиком):</li></ol>' +
        '<div class="inline"><input id="cronCmd" readonly value="' + esc('wget -q -O /dev/null "' + o.cronUrl + '"') + '"><button class="btn ghost small" id="cronCopy" type="button">Скопировать</button></div>' +
        '<p class="muted">Последний запуск: ' + esc(o.cronLast || "ещё не было") + ". Загрузка файлов на хостинге: до " + esc(o.uploadMax) + " (нужно 60M для видео до 50 МБ).</p></details></div>";
      renderOwnTg(o.tgChats);
    }).catch(function (e) { $("ownerBox").innerHTML = '<div class="card empty"><b>Не удалось загрузить настройки сервиса</b><p class="muted">' + esc(e.message) + "</p></div>"; });
  }
  function renderOwnTg(n) {
    if (!$("ownTgStatus")) return;
    if (!ownerData.tgReady) { $("ownTgStatus").textContent = "Telegram не настроен в config.local.php"; $("ownTgActs").innerHTML = ""; return; }
    $("ownTgStatus").textContent = n ? "Подключено, чатов: " + n : "Не подключено";
    $("ownTgActs").innerHTML = '<button class="btn small" type="button" id="ownTgLink">' + (n ? "Подключить ещё чат" : "Подключить Telegram") + "</button>" + (n ? '<button class="btn danger small" type="button" id="ownTgOff">Отключить</button>' : "");
  }
  $("ownerBox").addEventListener("click", function (e) {
    var id = e.target.id;
    if (id === "ownTgLink") api("tg_link_owner").then(function (r) {
      $("ownTgActs").innerHTML = '<a class="btn small" target="_blank" rel="noopener noreferrer" href="' + esc(r.url) + '">Открыть Telegram</a><button class="btn ghost small" type="button" id="ownTgCheck">Я нажал «Старт»</button>';
    }).catch(function (err) { flash(err.message, true); });
    if (id === "ownTgCheck") api("owner_poll").then(function (r) { renderOwnTg(r.tgChats); flash(r.tgChats ? "Telegram подключён" : "Пока не вижу подключения. Нажмите «Старт» в боте и проверьте ещё раз", !r.tgChats); }).catch(function (err) { flash(err.message, true); });
    if (id === "ownTgOff" && confirm("Отключить уведомления владельца в Telegram?")) api("owner_tg_off").then(function () { renderOwnTg(0); }).catch(function (err) { flash(err.message, true); });
    if (id === "cronCopy") { var c = $("cronCmd"); c.select(); try { navigator.clipboard.writeText(c.value); } catch (x) { document.execCommand("copy"); } e.target.textContent = "Скопировано"; }
    if (id === "ownSave") api("owner_save", {
      email: $("ownEmail").value.trim(), reg: { open: $("ownRegOpen").checked, manual: $("ownRegManual").checked },
      backup: { tg: $("ownBkTg").checked, email: $("ownBkMail").checked, password: $("ownBkPass").value },
      billing: { freeEnd: $("ownFree").value, seasonEnd: $("ownSeason").value, priceEarly: +$("ownPriceEarly").value, priceFull: +$("ownPriceFull").value, earlyHours: +$("ownEarlyHours").value, soloEarly: +$("ownSoloEarly").value, soloFull: +$("ownSoloFull").value, priceMonth: +$("ownPriceMonth").value, soloMonth: +$("ownSoloMonth").value, trialDays: +$("ownTrialDays").value }
    }).then(function () { flash("Настройки сервиса сохранены"); loadAgencies(); }).catch(function (err) { flash(err.message, true); });
    if (id === "mailTest") {
      e.target.disabled = true; $("mailRes").textContent = "Отправляю…";
      api("mail_test", { to: $("mailTo").value.trim() }).then(function (r) {
        $("mailRes").innerHTML = r.ok ? "<b>Письмо отправлено</b> с адреса " + esc(r.from) + ". Проверьте «Входящие» и «Спам». Не пришло за 5 минут — значит, почтовый сервер получателя его отклонил." : '<b class="bad-text">Не отправлено:</b> ' + esc(r.error);
      }).catch(function (err) { $("mailRes").textContent = err.message; }).finally(function () { e.target.disabled = false; });
    }
    if (id === "ownBkTest") api("owner_backup_test").then(function (r) { flash(r.empty ? "Заявок пока нет — отправил сообщение об этом, архив появится с первыми заявками" : "Копия отправлена (Telegram: " + r.tg + ", почта: " + r.email + ")", !(r.tg || r.email)); }).catch(function (err) { flash(err.message, true); });
  });

  /* ---------- агентства (владелец) ---------- */
  var BILL_LABEL = { free: ["st-new", "бесплатно по "], paid: ["st-confirmed", "оплачено по "], grace: ["st-warn", "не оплачено, закроется "], closed: ["st-cancelled", "закрыто за неоплату"] };
  function billBadge(b) {
    var l = BILL_LABEL[b && b.status]; if (!l) return "";
    var d = b.status === "free" ? ruDate(b.lastDay) : b.status === "paid" ? ruDate(b.paidUntil) : b.status === "grace" ? ruDate(b.closesOn) : "";
    return ' <span class="st ' + l[0] + '">' + l[1] + d + "</span>";
  }
  function loadAgencies() {
    api("agencies").then(function (r) {
      $("agencies").innerHTML = r.agencies.map(function (a) {
        return '<div class="card agency-row"><div><b>' + esc(a.name) + "</b>" + (a.kind === "solo" ? ' <span class="st st-confirmed">частник</span>' : "") + (a.demo ? ' <span class="st st-new">демо</span>' : billBadge(a.billing)) + (a.active ? "" : ' <span class="st st-cancelled">выключено</span>') + (a.demo || a.legal ? "" : ' <span class="st st-warn" title="Без них согласие и политика на странице записи неполные">нет реквизитов</span>') +
          '<br><small class="muted">/' + esc(a.slug) + (a.city ? " · " + esc(a.city) : "") + " · вход: " + esc(a.login || "не создан") + (a.phone ? " · " + esc(a.phone) : "") + "</small></div>" +
          "<div class=\"ag-count\"><b>" + a.orders + "</b> " + plural(a.orders, "заявка", "заявки", "заявок") + "</div>" +
          '<div class="acts"><button class="btn small" data-open="' + a.id + '">Открыть</button>' +
          '<button class="btn ghost small" data-user="' + a.id + '" data-login="' + esc(a.login || a.slug) + '" data-slug="' + esc(a.slug) + '">Вход для агентства</button>' +
          (a.demo ? "" : '<button class="btn ghost small" data-paid="' + a.id + '" data-until="' + esc((a.billing && a.billing.paidUntil) || "") + '" data-season="' + esc((a.billing && a.billing.seasonEnd) || "") + '" data-next="' + esc((a.next && a.next.until) || "") + '" data-next-text="' + esc(a.next ? (a.next.season ? "новогодний сезон" : "месяц") + " по " + isoToRu(a.next.until) + " — " + rubs(a.next.amount) : "") + '">Оплата</button>') +
          (a.demo ? "" : '<button class="btn ghost small" data-kind="' + a.id + '" data-to="' + (a.kind === "solo" ? "agency" : "solo") + '">' + (a.kind === "solo" ? "Сделать агентством" : "Сделать частником") + "</button>") +
          '<button class="btn ' + (a.active ? "danger" : "ghost") + ' small" data-toggle="' + a.id + '" data-active="' + (a.active ? 0 : 1) + '">' + (a.active ? "Выключить" : "Включить") + "</button>" +
          (a.slug === "demo" ? "" : '<button class="btn danger small" data-del="' + a.id + '" data-slug="' + esc(a.slug) + '">Удалить</button>') + "</div></div>";
      }).join("") || '<div class="card empty">Агентств пока нет</div>';
    }).catch(function (e) { flash(e.message, true); });
  }
  /* ---------- несохранённые изменения ---------- */
  var dirty = {};
  function markDirty(t, on) {
    dirty[t] = on;
    var bar = document.querySelector("#tab-" + t + " .save-bar");
    if (bar) bar.classList.toggle("is-dirty", on);
  }
  ["prices", "settings", "content", "notify", "site"].forEach(function (t) {
    var sec = $("tab-" + t);
    ["input", "change", "changed"].forEach(function (ev) {
      sec.addEventListener(ev, function (e) {
        if (e.target.closest && e.target.closest(".save-bar, #pwForm, #tgActs, .no-dirty")) return;
        if (e.target.id === "notifyTest" || e.target.classList.contains("img-file") || e.target.classList.contains("img-remove")) return;
        markDirty(t, true);
      }, true);
    });
    sec.querySelector(".save-bar .btn").addEventListener("click", function () { setTimeout(function () { if (!document.querySelector("#flash.bad:not([hidden])")) markDirty(t, false); }, 900); });
  });
  window.addEventListener("beforeunload", function (e) { if (Object.keys(dirty).some(function (k) { return dirty[k]; })) { e.preventDefault(); e.returnValue = ""; } });

  /* ---------- даты и время: всегда ДД.ММ.ГГГГ и 24 часа, независимо от языка браузера ---------- */
  var MONTHS_NOM = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
  function isoToRu(v) { return /^\d{4}-\d{2}-\d{2}$/.test(v || "") ? v.slice(8, 10) + "." + v.slice(5, 7) + "." + v.slice(0, 4) : ""; }
  function ruToIso(v) {
    var m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(v); if (!m) return null;
    var d = new Date(+m[3], +m[2] - 1, +m[1]);
    return d.getMonth() === +m[2] - 1 && d.getDate() === +m[1] ? m[3] + "-" + m[2] + "-" + m[1] : null;
  }
  function setDate(inp, v) { inp.value = v || ""; if (inp._txt) inp._txt.value = isoToRu(v); }
  function commitDate(txt, v) {
    var h = txt._iso; if (h.value === v) return;
    h.value = v;
    h.dispatchEvent(new Event("input", { bubbles: true }));
    h.dispatchEvent(new Event("change", { bubbles: true }));
  }
  function upgradeDate(inp) {
    var txt = document.createElement("input");
    txt.type = "text"; txt.className = "dt-text"; txt.inputMode = "numeric"; txt.placeholder = "ДД.ММ.ГГГГ"; txt.maxLength = 10; txt.autocomplete = "off";
    inp.type = "hidden";
    inp.parentNode.insertBefore(txt, inp);
    inp._txt = txt; txt._iso = inp; txt.value = isoToRu(inp.value);
  }
  function upgradeTime(inp) {
    var sel = document.createElement("select"), v = inp.value, times = [];
    for (var h = 0; h < 24; h++) for (var m = 0; m < 60; m += 30) times.push(pad(h) + ":" + pad(m));
    if (v && times.indexOf(v) < 0) { times.push(v); times.sort(); }
    Array.prototype.forEach.call(inp.attributes, function (a) { if (["type", "value", "step"].indexOf(a.name) < 0) sel.setAttribute(a.name, a.value); });
    sel.innerHTML = (v ? "" : '<option value="">—</option>') + times.map(function (t) { return "<option" + (t === v ? " selected" : "") + ">" + t + "</option>"; }).join("");
    inp.parentNode.replaceChild(sel, inp);
  }
  function upgradeAll() {
    document.querySelectorAll('input[type="date"]').forEach(upgradeDate);
    document.querySelectorAll('input[type="time"]').forEach(upgradeTime);
  }
  upgradeAll();
  new MutationObserver(upgradeAll).observe(document.body, { childList: true, subtree: true });

  var pop = document.createElement("div"), popOwner = null, popMonth = null;
  pop.className = "dt-pop"; pop.hidden = true; document.body.appendChild(pop);
  function drawPop() {
    var y = popMonth.getFullYear(), mo = popMonth.getMonth(), sel = popOwner._iso.value, today = iso(new Date());
    var first = (new Date(y, mo, 1).getDay() + 6) % 7, days = new Date(y, mo + 1, 0).getDate(), html = "";
    for (var i = 0; i < first; i++) html += "<span></span>";
    for (var d = 1; d <= days; d++) {
      var v = y + "-" + pad(mo + 1) + "-" + pad(d);
      html += '<button type="button" data-d="' + v + '" class="' + (v === sel ? "on " : "") + (v === today ? "today" : "") + '">' + d + "</button>";
    }
    pop.innerHTML = '<div class="dt-head"><button type="button" data-m="-1" aria-label="Предыдущий месяц">‹</button><b>' + MONTHS_NOM[mo] + " " + y +
      '</b><button type="button" data-m="1" aria-label="Следующий месяц">›</button></div><div class="dt-grid"><i>Пн</i><i>Вт</i><i>Ср</i><i>Чт</i><i>Пт</i><i>Сб</i><i>Вс</i>' + html + "</div>";
  }
  function openPop(t) {
    popOwner = t;
    var v = t._iso.value || iso(new Date());
    popMonth = new Date(+v.slice(0, 4), +v.slice(5, 7) - 1, 1);
    drawPop(); pop.hidden = false;
    var r = t.getBoundingClientRect();
    pop.style.left = Math.max(8, Math.min(r.left, window.innerWidth - 272)) + window.scrollX + "px";
    pop.style.top = r.bottom + window.scrollY + 4 + "px";
  }
  function closePop() { pop.hidden = true; popOwner = null; }
  pop.addEventListener("mousedown", function (e) { e.preventDefault(); }); // фокус остаётся в поле
  pop.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b || !popOwner) return;
    if (b.dataset.m) { popMonth.setMonth(popMonth.getMonth() + +b.dataset.m); drawPop(); return; }
    var t = popOwner; t.value = isoToRu(b.dataset.d); t.classList.remove("bad"); commitDate(t, b.dataset.d); closePop();
  });
  document.addEventListener("focusin", function (e) { if (e.target.classList && e.target.classList.contains("dt-text")) openPop(e.target); });
  document.addEventListener("focusout", function (e) {
    var t = e.target; if (!t.classList || !t.classList.contains("dt-text")) return;
    if (popOwner === t) closePop();
    if (!t.value) commitDate(t, ""); // очистить поле можно, дата сбрасывается при выходе из него
    t.value = isoToRu(t._iso.value); t.classList.remove("bad");
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && popOwner) closePop(); });
  document.addEventListener("input", function (e) {
    var t = e.target; if (!t.classList || !t.classList.contains("dt-text")) return;
    var d = t.value.replace(/\D/g, "").slice(0, 8), out = d.slice(0, 2);
    if (d.length > 2) out += "." + d.slice(2, 4);
    if (d.length > 4) out += "." + d.slice(4);
    t.value = out;
    var v = ruToIso(out);
    t.classList.toggle("bad", out.length === 10 && !v);
    if (v) { commitDate(t, v); if (popOwner === t) { popMonth = new Date(+v.slice(0, 4), +v.slice(5, 7) - 1, 1); drawPop(); } }
  });

  /* ---------- окно с данными для входа ---------- */
  function genPass() {
    var abc = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789", a = new Uint32Array(12), out = "";
    crypto.getRandomValues(a);
    for (var i = 0; i < a.length; i++) out += abc[a[i] % abc.length];
    return out;
  }
  function showCreds(login, pass, slug) {
    var base = location.origin;
    $("credText").value =
      "Ваша страница онлайн-записи: " + base + "/" + slug + "\n" +
      "Личный кабинет: " + base + "/admin/\n" +
      "Логин: " + login + "\n" +
      "Пароль: " + pass + "\n\n" +
      "После первого входа смените пароль во вкладке «Настройки».";
    $("credCopy").textContent = "Скопировать";
    $("credDlg").showModal();
  }
  $("credCopy").addEventListener("click", function () {
    var ta = $("credText"), btn = this;
    function done() { btn.textContent = "Скопировано"; }
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(ta.value).then(done, fallback);
    else fallback();
    function fallback() { ta.select(); try { document.execCommand("copy"); done(); } catch (e) { btn.textContent = "Выделите текст и нажмите Ctrl+C"; } }
  });
  $("credClose").addEventListener("click", function () { $("credDlg").close(); });

  $("agencies").addEventListener("click", function (e) {
    var t = e.target;
    if (t.dataset.paid) {
      var cur = t.dataset.next || t.dataset.until || t.dataset.season;
      var v = prompt("Оплачено по какую дату включительно? ДД.ММ.ГГГГ\n\n" + (t.dataset.nextText ? "Следующая оплата: " + t.dataset.nextText + ". Дата уже подставлена.\n" : "") + "Чтобы снять отметку об оплате, сотрите дату. Без оплаты навсегда: 31.12.2099", isoToRu(cur));
      if (v === null) return;
      v = v.trim();
      var until = v === "" ? "" : ruToIso(v);
      if (until === null) { flash("Дата в формате ДД.ММ.ГГГГ, например " + isoToRu(t.dataset.season), true); return; }
      api("agency_paid", { id: +t.dataset.paid, until: until }).then(function () { flash(until ? "Оплата отмечена по " + v : "Отметка об оплате снята"); loadAgencies(); }).catch(function (err) { flash(err.message, true); });
      return;
    }
    if (t.dataset.kind && confirm(t.dataset.to === "solo" ? "Сделать частным аниматором? Будет один выезд одновременно и цена для частников." : "Сделать агентством? Выездов можно будет ставить сколько угодно, цена — как для агентств.")) {
      api("agency_kind", { id: +t.dataset.kind, kind: t.dataset.to }).then(function () { flash("Готово"); loadAgencies(); }).catch(function (err) { flash(err.message, true); });
    }
    if (t.dataset.open) api("agency_open", { id: +t.dataset.open }).then(function (m) { start(m); tab = "orders"; }).catch(function (err) { flash(err.message, true); });
    if (t.dataset.toggle) api("agency_toggle", { id: +t.dataset.toggle, active: t.dataset.active === "1" }).then(loadAgencies);
    if (t.dataset.del) {
      var typed = prompt("Удалить агентство навсегда вместе со всеми заявками и входом?\n\nЭто нельзя отменить. Для подтверждения введите адрес агентства: " + t.dataset.slug);
      if (typed === null) return;
      if (typed.trim() !== t.dataset.slug) { flash("Адрес введён неверно, агентство не удалено", true); return; }
      api("agency_delete", { id: +t.dataset.del, confirm: typed.trim() }).then(function (m) { tab = "agencies"; start(m); flash("Агентство удалено"); }).catch(function (err) { flash(err.message, true); });
      return;
    }
    if (t.dataset.user) {
      var login = prompt("Логин для агентства", t.dataset.login); if (!login) return;
      var pass = genPass(), slug = t.dataset.slug;
      api("agency_user", { id: +t.dataset.user, login: login, password: pass }).then(function () {
        showCreds(login, pass, slug);
        loadAgencies();
      }).catch(function (err) { flash(err.message, true); });
    }
  });
  $("newAgency").addEventListener("submit", function (e) {
    e.preventDefault(); var f = e.target;
    api("agency_create", { name: f.name.value, city: f.city.value, slug: f.slug.value }).then(function () { f.reset(); flash("Агентство создано"); loadAgencies(); }).catch(function (err) { flash(err.message, true); });
  });

  /* ---------- запуск ---------- */
  fetch("../api/admin.php?action=me", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: "{}" })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (m) { if (m && m.csrf) start(m); else showLogin(); })
    .catch(showLogin);
})();
