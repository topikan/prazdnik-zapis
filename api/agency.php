<?php
// Публичные настройки агентства и занятость на сезон: для страницы записи.
declare(strict_types=1);
require dirname(__DIR__) . '/lib/bootstrap.php';
require dirname(__DIR__) . '/lib/booking.php';
require dirname(__DIR__) . '/lib/billing.php';
require dirname(__DIR__) . '/lib/payments.php';
require dirname(__DIR__) . '/lib/notify.php';

ensure_billing_cols();
$a = agency_by_slug((string)($_GET['a'] ?? ''));
if (!$a) fail('Агентство не найдено', 404);
// Выключенную или закрытую за неоплату страницу само агентство (и владелец сервиса) видит в режиме просмотра
$viewer = (!$a['active'] || billing_closed($a)) ? session_peek() : [];
$preview = $viewer && ($viewer['role'] === 'super' || $viewer['agency'] === (int)$a['id']);
if (!$a['active'] && !$preview) fail('Агентство не найдено', 404);

// Демо один раз получает поводы «Новый год» и «День рождения» из шаблона; свои фото и тексты демо не трогаем
if ($a['slug'] === 'demo' && !setting_get('demo_occasions')) {
    $tpl = json_decode((string)file_get_contents(APP_ROOT . '/agencies/demo.json'), true) ?: [];
    $c = $a['cfg'];
    foreach (['characters', 'programs', 'addons'] as $k) {
        $have = array_column($c[$k] ?? [], 'id');
        foreach ($tpl[$k] ?? [] as $x) if (!in_array($x['id'], $have, true)) $c[$k][] = $x;
    }
    foreach ($tpl['prices'] ?? [] as $ci => $row) foreach ($row as $pi => $v) if (!isset($c['prices'][$ci][$pi])) $c['prices'][$ci][$pi] = $v;
    $c['occasions'] = $tpl['occasions'] ?? [];
    $c['season'] = $tpl['season'] ?? $c['season'];
    db()->prepare('UPDATE agencies SET config = ? WHERE id = ?')->execute([json_encode($c, JSON_UNESCAPED_UNICODE), (int)$a['id']]);
    $a['cfg'] = $c;
    setting_set('demo_occasions', ['at' => date('c')]);
}
// Демо, второй шаг: зимние фото первого экрана — только у Нового года, баннер — для любого праздника
if ($a['slug'] === 'demo' && !setting_get('demo_occasions2')) {
    $c = $a['cfg'];
    $c['design'] = (is_array($c['design'] ?? null) ? $c['design'] : []) + ['ownWinterOnly' => true];
    $c['design']['ownWinterOnly'] = true;
    if (mb_strpos((string)($c['banner']['title'] ?? ''), 'Новый год') !== false) $c['banner'] = ['title' => 'Подарите ребёнку настоящий праздник!', 'text' => 'Забронируйте праздник — мы приедем к вам домой.', 'button' => 'Забронировать праздник', 'link' => (string)($c['banner']['link'] ?? '')];
    db()->prepare('UPDATE agencies SET config = ? WHERE id = ?')->execute([json_encode($c, JSON_UNESCAPED_UNICODE), (int)$a['id']]);
    $a['cfg'] = $c;
    setting_set('demo_occasions2', ['at' => date('c')]);
}
// Демо, третий шаг: у Нового года и дня рождения свои баннеры
if ($a['slug'] === 'demo' && !setting_get('demo_occasions3')) {
    $c = $a['cfg'];
    foreach ($c['occasions'] ?? [] as $i => $oc) {
        if (($oc['id'] ?? '') === 'ny') $c['occasions'][$i] += ['bannerTitle' => 'Подарите детям настоящий Новый год!', 'bannerText' => 'Забронируйте визит Деда Мороза и создайте волшебство в каждом доме.'];
        if (($oc['id'] ?? '') === 'dr') $c['occasions'][$i] += ['bannerTitle' => 'Подарите ребёнку праздник, который он запомнит', 'bannerText' => 'Аниматоры приедут к вам домой с играми, квестом и шоу мыльных пузырей.'];
    }
    db()->prepare('UPDATE agencies SET config = ? WHERE id = ?')->execute([json_encode($c, JSON_UNESCAPED_UNICODE), (int)$a['id']]);
    $a['cfg'] = $c;
    setting_set('demo_occasions3', ['at' => date('c')]);
}
// Демо, четвёртый шаг: загруженные фото портфолио (Деды Морозы) — только в Новом году
if ($a['slug'] === 'demo' && !setting_get('demo_occasions4')) {
    $c = $a['cfg'];
    foreach ($c['portfolio']['items'] ?? [] as $i => $it) if (empty($it['occ'])) $c['portfolio']['items'][$i]['occ'] = ['ny'];
    db()->prepare('UPDATE agencies SET config = ? WHERE id = ?')->execute([json_encode($c, JSON_UNESCAPED_UNICODE), (int)$a['id']]);
    $a['cfg'] = $c;
    setting_set('demo_occasions4', ['at' => date('c')]);
}
if ($m = migrate_own_winter($a['cfg'], (int)$a['id'])) $a['cfg'] = $m;
// Демо, восьмой шаг: возраст ребёнка в дне рождения, ещё аниматор на каждые 10 детей, второй вопрос
if ($a['slug'] === 'demo' && !setting_get('demo_stage1b')) {
    $c = $a['cfg'];
    $c['askAge'] = true;
    $c['kids'] = array_merge(is_array($c['kids'] ?? null) ? $c['kids'] : [], ['mode' => 'staff', 'staffPer' => 10, 'staffPrice' => 2500, 'max' => 30]);
    $ids = array_column($c['questions'] ?? [], 'id');
    if (!in_array('qlikes', $ids, true)) $c['questions'][] = ['id' => 'qlikes', 'title' => 'Что любит именинник?', 'type' => 'many', 'options' => ['Супергерои', 'Принцессы', 'Пираты', 'Животные', 'Мультики'], 'required' => false];
    db()->prepare('UPDATE agencies SET config = ? WHERE id = ?')->execute([json_encode($c, JSON_UNESCAPED_UNICODE), (int)$a['id']]);
    $a['cfg'] = $c;
    setting_set('demo_stage1b', ['at' => date('c')]);
}
// Демо, девятый шаг: от количества детей — ещё аниматор на каждые 10, ведущий от 20, диджей от 25
if ($a['slug'] === 'demo' && setting_get('demo_stage1b') && !setting_get('demo_stage1c')) {
    $c = $a['cfg'];
    $k = is_array($c['kids'] ?? null) ? $c['kids'] : [];
    unset($k['staffPer'], $k['staffPrice']);
    $k['mode'] = 'none'; $k['max'] = 30;
    $k['rules'] = [['title' => 'Аниматор', 'from' => 11, 'per' => 10, 'qty' => 1, 'price' => 2500, 'team' => true], ['title' => 'Ведущий', 'from' => 20, 'per' => 0, 'qty' => 1, 'price' => 3000, 'team' => true], ['title' => 'Диджей', 'from' => 25, 'per' => 0, 'qty' => 1, 'price' => 4000, 'team' => false]];
    $c['kids'] = $k;
    db()->prepare('UPDATE agencies SET config = ? WHERE id = ?')->execute([json_encode($c, JSON_UNESCAPED_UNICODE), (int)$a['id']]);
    $a['cfg'] = $c;
    setting_set('demo_stage1c', ['at' => date('c')]);
}
// Демо, седьмой шаг: новые возможности формы — возраст у программ дня рождения, «помогите подобрать», вопрос и подпись у кнопки
if ($a['slug'] === 'demo' && !setting_get('demo_stage1')) {
    $c = $a['cfg'];
    foreach ($c['programs'] ?? [] as $i => $p) foreach (['bday' => [3, 10], 'quest' => [6, 0], 'show' => [2, 0]] as $pid => $ag) if (($p['id'] ?? '') === $pid) {
        if ($ag[0]) $c['programs'][$i]['ageFrom'] = $ag[0]; if ($ag[1]) $c['programs'][$i]['ageTo'] = $ag[1];
    }
    $c['pickHelp'] = ['on' => true, 'minutes' => 60];
    if (empty($c['questions'])) $c['questions'] = [['id' => 'qplace', 'title' => 'Где будет праздник?', 'type' => 'one', 'options' => ['Дома', 'В кафе', 'В детском саду'], 'required' => false]];
    if (empty($c['texts']['confirmNote'])) { if (!is_array($c['texts'] ?? null)) $c['texts'] = []; $c['texts']['confirmNote'] = 'Перезвоним в течение 15 минут, чтобы подтвердить время. Оплата после праздника.'; }
    db()->prepare('UPDATE agencies SET config = ? WHERE id = ?')->execute([json_encode($c, JSON_UNESCAPED_UNICODE), (int)$a['id']]);
    $a['cfg'] = $c;
    setting_set('demo_stage1', ['at' => date('c')]);
}
// Демо, шестой шаг: повторно — фото с Дедами Морозами только в Новом году (раньше отметка терялась при сохранении)
if ($a['slug'] === 'demo' && !setting_get('demo_occasions6')) {
    $c = $a['cfg'];
    foreach ($c['portfolio']['items'] ?? [] as $i => $it) if (empty($it['occ'])) $c['portfolio']['items'][$i]['occ'] = ['ny'];
    db()->prepare('UPDATE agencies SET config = ? WHERE id = ?')->execute([json_encode($c, JSON_UNESCAPED_UNICODE), (int)$a['id']]);
    $a['cfg'] = $c;
    setting_set('demo_occasions6', ['at' => date('c')]);
}
// Демо, пятый шаг: картинки дня рождения — фон, ведущий справа, мальчик и фон в баннере
if ($a['slug'] === 'demo' && !setting_get('demo_occasions5')) {
    $c = $a['cfg']; $aid = (int)$a['id'];
    foreach ($c['occasions'] ?? [] as $i => $oc) if (($oc['id'] ?? '') === 'dr') {
        foreach (['heroImage' => 'dr-hero', 'heroPerson' => 'dr-person', 'bannerImage' => 'dr-boy', 'bannerBg' => 'dr-banner-bg'] as $f => $file) {
            $dst = 'uploads/heroes/a' . $aid . '-' . bin2hex(random_bytes(4)) . '.webp';
            if (!is_dir(APP_ROOT . '/uploads/heroes')) @mkdir(APP_ROOT . '/uploads/heroes', 0755, true);
            if (@copy(APP_ROOT . '/assets/img/demo/' . $file . '.webp', APP_ROOT . '/' . $dst)) $c['occasions'][$i][$f] = $dst;
        }
    }
    db()->prepare('UPDATE agencies SET config = ? WHERE id = ?')->execute([json_encode($c, JSON_UNESCAPED_UNICODE), $aid]);
    $a['cfg'] = $c;
    setting_set('demo_occasions5', ['at' => date('c')]);
}
$cfg = $a['cfg'];
unset($cfg['telegram'], $cfg['notify'], $cfg['backup']); // служебное: почта и пароль копий посетителям не показываются
if (billing_closed($a) && !$preview) {
    // Запись закрыта: показываем только название, оформление и телефон, чтобы клиент мог позвонить
    $keep = array_intersect_key($cfg, array_flip(['name', 'city', 'phone', 'logo', 'heroImage', 'colors', 'legal']));
    json_out($keep + ['closed' => true, 'live' => true]);
}
$season = $cfg['season'] = season_window($cfg); // «круглый год» — окно от сегодняшнего дня
$cfg['live'] = true;
$cfg['kind'] = ($a['kind'] ?? 'agency') === 'solo' ? 'solo' : 'agency';
if ($preview) $cfg['preview'] = !$a['active'] ? 'off' : 'closed';
$cfg['occupancy'] = occupancy((int)$a['id'], $season['start'], $season['end'], $cfg);
$cfg['legal']['processor'] = $APP['processor'] ?? '';
// Предоплата: посетителю — только включена ли и как считается сумма; ключи магазина остаются на сервере
$p = $cfg['payment'] ?? [];
$online = prepay_online($a);
$cfg['payment'] = !empty($p['enabled']) && ($online || (($p['mode'] ?? 'link') === 'link' && !empty($p['link'])))
    ? ($online ? ['enabled' => true, 'mode' => 'yookassa', 'ykType' => $p['ykType'] ?? 'fixed', 'ykValue' => (int)($p['ykValue'] ?? 0)]
               : ['enabled' => true, 'mode' => 'link', 'link' => $p['link'], 'amount' => $p['amount'] ?? ''])
    : ['enabled' => false];
try { tg_poll_later(30); } catch (Throwable $e) {} // заодно ответить тем, кто написал боту
json_out($cfg);
