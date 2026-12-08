import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatChunkCaption,
  getRetryDelayMs,
  parseTelegramJsonResponse,
  resolveTelegramApiBase,
  sanitizeContentDispositionFilename,
  validateBotToken,
  validateChannelId,
} from './telegramUtils.ts';

test('resolveTelegramApiBase blocks SSRF private/loopback custom URLs while allowing HTTPS', () => {
  const defaultRes = resolveTelegramApiBase('', '');
  assert.equal(defaultRes.ok, true);
  if (defaultRes.ok) assert.equal(defaultRes.baseUrl, 'https://api.telegram.org');

  const loopback = resolveTelegramApiBase('http://127.0.0.1:8081');
  assert.equal(loopback.ok, false);

  const metadata = resolveTelegramApiBase('https://169.254.169.254/latest');
  assert.equal(metadata.ok, false);

  const privateLan = resolveTelegramApiBase('https://192.168.1.50:8081');
  assert.equal(privateLan.ok, false);

  const validCustom = resolveTelegramApiBase('https://botapi.socializor.example/');
  assert.equal(validCustom.ok, true);
  if (validCustom.ok) assert.equal(validCustom.baseUrl, 'https://botapi.socializor.example');
});

test('validateBotToken and validateChannelId enforce strict Telegram formats', () => {
  assert.equal(validateBotToken('123456789:ABCdefGHIjklMNOpqrSTUvwxYZ_1234'), true);
  assert.equal(validateBotToken('invalid-token/../../etc'), false);
  assert.equal(validateChannelId('-1001234567890'), true);
  assert.equal(validateChannelId('@my_storage_channel'), true);
  assert.equal(validateChannelId('bad channel'), false);
});

test('sanitizeContentDispositionFilename and formatChunkCaption sanitize headers and captions', () => {
  assert.equal(sanitizeContentDispositionFilename('report"\r\n.pdf'), 'report___.pdf');
  const caption = formatChunkCaption({
    fileId: 'fil_123',
    partIndex: 1,
    totalParts: 5,
    fileName: 'video.mkv',
  });
  assert.equal(caption, '[Socializor] fil_123 | part 2/5 | video.mkv');
});

test('getRetryDelayMs respects Telegram 429 retry_after', () => {
  assert.equal(getRetryDelayMs(429, 4, 0), 4400);
  assert.equal(getRetryDelayMs(429, 100, 0), 30000);
  assert.equal(getRetryDelayMs(400, undefined, 0), null);
});

test('parseTelegramJsonResponse surfaces clear error instead of SyntaxError on plain-text errors', async () => {
  const res = new Response('The page cannot be found', { status: 404 });
  await assert.rejects(
    () => parseTelegramJsonResponse(res, 'getMe'),
    /Telegram API \(getMe\) returned a non-JSON response \(HTTP 404\): "The page cannot be found"/
  );
});
