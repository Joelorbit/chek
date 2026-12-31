<?php
/**
 * Telebirr, M-Pesa and Bunna only answer computers in Ethiopia. From there this file asks them for Check, and hands their
 * page on as it is. Upload it to web hosting in Ethiopia that has https, with a key of your own in the next line.
 * A key is 32 letters or more: openssl rand -hex 32
 *
 * Whoever controls it can make a false receipt look real. So use only your own, and keep its key to yourself.
 */
const KEY = "";

const BANK = '~^https://(?:transactioninfo\.ethiotelecom\.et|m-pesabusiness\.safaricom\.et|online\.bunnabanksc\.com)/[\w./?=&%-]*$~D';
const BROWSER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36";

function no(int $status) {
    http_response_code($status);
    exit;
}

if (strlen(KEY) < 32 || !hash_equals(KEY, $_SERVER["HTTP_X_CHECK_KEY"] ?? "")) no(401);
$url = $_SERVER["HTTP_X_CHECK_ASK"] ?? "";
if (!preg_match(BANK, $url)) no(400);

function question(string $url) {
    $bank = curl_init($url);
    curl_setopt_array($bank, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 8,
        CURLOPT_USERAGENT => BROWSER,
        CURLOPT_HTTPHEADER => ["Accept: application/json, text/html, */*", "Referer: https://" . parse_url($url, PHP_URL_HOST) . "/"],
    ]);
    return $bank;
}

// Telebirr answers within a second or never. So a new try starts every 1.5 seconds, and the first answer counts.
$all = curl_multi_init();
$start = microtime(true);
for ($tries = [], $page = null; !$page && ($waited = microtime(true) - $start) < 20; usleep(20000)) {
    if (count($tries) < 9 && $waited >= 1.5 * count($tries)) curl_multi_add_handle($all, $tries[] = question($url));
    curl_multi_exec($all, $open);
    while ($one = curl_multi_info_read($all)) if ($one["result"] === CURLE_OK) $page = $one["handle"];
}
if (!$page) no(504);

header("x-check-status: " . curl_getinfo($page, CURLINFO_RESPONSE_CODE));
header("Content-Type: application/octet-stream");
header("Cache-Control: no-store");
echo curl_multi_getcontent($page);
