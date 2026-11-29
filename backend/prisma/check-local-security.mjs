// Read-only smoke test: does not create accounts, attempts or question records.
import 'dotenv/config';
import assert from 'node:assert/strict';
import http from 'node:http';
import { localPort } from '../src/security/security-core.mjs';

const port = localPort();
function request(path, method = 'GET', body) {
  return new Promise((resolve, reject) => {
    const headers = body === undefined ? {} : {
      'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body),
    };
    const req = http.request({ hostname: '127.0.0.1', port, path, method, headers }, res => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { text += chunk; });
      res.on('end', () => {
        try { resolve({ status: res.statusCode, headers: res.headers, body: JSON.parse(text) }); }
        catch { reject(new Error(`Expected JSON from ${path}; status ${res.statusCode}`)); }
      });
    });
    req.setTimeout(5000, () => req.destroy(new Error('Request timed out')));
    req.on('error', reject);
    req.end(body);
  });
}

const health = await request('/api/v1/health');
assert.equal(health.status, 200);
assert.equal(health.headers['x-content-type-options'], 'nosniff');
assert.equal(health.headers['cache-control'], 'no-store');
assert.match(health.headers['x-request-id'], /^[0-9a-f-]{36}$/i);
assert.equal(health.headers['x-powered-by'], undefined);
console.log('PASS health and security headers');

const denied = await request('/api/v1/me');
assert.equal(denied.status, 401);
assert.equal(denied.body.code, 'UNAUTHENTICATED');
assert.equal(typeof denied.body.message, 'string');
assert.notEqual(denied.headers['x-request-id'], health.headers['x-request-id']);
console.log('PASS authentication error shape and unique request ID');

const missing = await request('/api/v1/nonexistent-security-check');
assert.equal(missing.status, 404);
assert.equal(missing.body.code, 'NOT_FOUND');
console.log('PASS missing endpoint error');

// Unknown routes avoid consuming auth rate budget or invoking any controller.
const malformed = await request('/api/v1/nonexistent-security-check', 'POST', '{bad json');
assert.equal(malformed.status, 400);
assert.equal(malformed.body.code, 'VALIDATION_ERROR');
const large = await request('/api/v1/nonexistent-security-check', 'POST', JSON.stringify({ data: 'x'.repeat(70_000) }));
assert.equal(large.status, 413);
assert.equal(large.body.code, 'PAYLOAD_TOO_LARGE');
console.log('PASS malformed and oversized JSON rejection');
console.log('PASS local security HTTP smoke test');
