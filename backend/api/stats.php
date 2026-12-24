<?php
// Public platform figures as XML (read by the About page).
require_once '../includes/cors.php';
applyCorsHeaders(['GET', 'OPTIONS']);
require_once '../config/database.php';

header('Content-Type: application/xml; charset=utf-8');
$db = (new Database())->getConnection();
$rows = $db->query("SELECT sport_type, COUNT(*) AS total FROM fields WHERE is_available = 1 GROUP BY sport_type")
    ->fetchAll(PDO::FETCH_KEY_PAIR);

$xml = new XMLWriter();
$xml->openMemory();
$xml->startDocument('1.0', 'UTF-8');
$xml->startElement('stats');
foreach (['football', 'padel'] as $sport) {
    $xml->startElement('sport');
    $xml->writeAttribute('name', $sport);
    $xml->writeElement('fields', (string) ($rows[$sport] ?? 0));
    $xml->endElement();
}
$xml->endElement();
echo $xml->outputMemory();
