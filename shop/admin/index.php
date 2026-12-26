<?php
// 管理画面: 注文一覧、発送済みへの変更、売上レポート (共有ボリューム) のダウンロード。

declare(strict_types=1);

function env(string $name, ?string $default = null): string
{
    $value = getenv($name);
    if ($value !== false && $value !== '') {
        return $value;
    }
    if ($default !== null) {
        return $default;
    }
    error_log("環境変数 $name がありません");
    http_response_code(500);
    exit('設定が足りません');
}

function h(string $value): string
{
    return htmlspecialchars($value, ENT_QUOTES, 'UTF-8');
}

function database(): PDO
{
    $url = parse_url(env('DATABASE_URL'));
    $dsn = sprintf(
        'pgsql:host=%s;port=%d;dbname=%s',
        $url['host'],
        $url['port'] ?? 5432,
        ltrim($url['path'], '/')
    );
    return new PDO($dsn, rawurldecode($url['user'] ?? ''), rawurldecode($url['pass'] ?? ''), [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    ]);
}

// 公開 URL は誰でも開けるので、Basic 認証をかける
$password = env('ADMIN_PASSWORD');
if (($_SERVER['PHP_AUTH_USER'] ?? '') !== 'admin'
    || !hash_equals($password, $_SERVER['PHP_AUTH_PW'] ?? '')) {
    header('WWW-Authenticate: Basic realm="admin"');
    http_response_code(401);
    exit('認証が必要です');
}

$reportDir = env('REPORT_DIR', '/data/reports');
$csrfToken = hash_hmac('sha256', 'ship', $password);

if (isset($_GET['report'])) {
    // ファイル名の形を限定して、他のファイルを読ませない
    $name = (string) $_GET['report'];
    if (!preg_match('/\Asales-\d{4}-\d{2}-\d{2}\.csv\z/', $name) || !is_file("$reportDir/$name")) {
        http_response_code(404);
        exit('見つかりません');
    }
    header('Content-Type: text/csv; charset=utf-8');
    header("Content-Disposition: attachment; filename=\"$name\"");
    readfile("$reportDir/$name");
    exit;
}

$db = database();

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    if (!hash_equals($csrfToken, (string) ($_POST['token'] ?? ''))) {
        http_response_code(403);
        exit('不正なリクエストです');
    }
    $statement = $db->prepare("UPDATE orders SET status = 'shipped' WHERE id = ? AND status = 'confirmed'");
    $statement->execute([(int) ($_POST['order_id'] ?? 0)]);
    header('Location: /admin', true, 303);
    exit;
}

$orders = $db->query(
    "SELECT id, email, total, status,
            to_char(created_at AT TIME ZONE 'Asia/Tokyo', 'MM/DD HH24:MI') AS ordered_at
     FROM orders ORDER BY id DESC LIMIT 50"
)->fetchAll(PDO::FETCH_ASSOC);

$reports = array_reverse(array_map('basename', glob("$reportDir/sales-*.csv") ?: []));
?>
<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<title>管理画面</title>
<style>
  body { font-family: system-ui, sans-serif; margin: 2rem; }
  table { border-collapse: collapse; }
  td, th { border: 1px solid #ccc; padding: .25rem .75rem; }
</style>
</head>
<body>
<h1>注文</h1>
<table>
  <tr><th>番号</th><th>日時</th><th>メール</th><th>合計</th><th>状態</th><th></th></tr>
  <?php foreach ($orders as $order): ?>
  <tr>
    <td><?= h((string) $order['id']) ?></td>
    <td><?= h($order['ordered_at']) ?></td>
    <td><?= h($order['email']) ?></td>
    <td><?= h((string) $order['total']) ?>円</td>
    <td><?= h($order['status']) ?></td>
    <td>
      <?php if ($order['status'] === 'confirmed'): ?>
      <form method="post" action="/admin">
        <input type="hidden" name="token" value="<?= h($csrfToken) ?>">
        <input type="hidden" name="order_id" value="<?= h((string) $order['id']) ?>">
        <button>発送済みにする</button>
      </form>
      <?php endif ?>
    </td>
  </tr>
  <?php endforeach ?>
</table>
<h2>売上レポート</h2>
<ul>
  <?php foreach ($reports as $report): ?>
  <li><a href="/admin?report=<?= h($report) ?>"><?= h($report) ?></a></li>
  <?php endforeach ?>
</ul>
</body>
</html>
