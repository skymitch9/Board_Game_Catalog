/**
 * An error nobody caught: the visitor gets a sentence and a reference, and the
 * raw message stays in the log. Until 2026-12-29 the body carried
 * `detail: err.message`, which can hold SQL or an upstream reply.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import app from '../index.js';

const SECRET = 'D1_ERROR: no such column: secret_col in SELECT secret_col FROM users';

test('⚠️ an unhandled error answers in words with a reference, never the raw message', async (t) => {
  const logged: unknown[][] = [];
  t.mock.method(console, 'error', (...args: unknown[]) => void logged.push(args));
  const waits: Promise<unknown>[] = [];
  const ctx = {
    waitUntil: (p: Promise<unknown>) => void waits.push(p),
    passThroughOnException() {},
    props: {},
  } as unknown as ExecutionContext;
  const env = new Proxy({ ENVIRONMENT: 'development' } as Record<string, unknown>, {
    get(target, key) {
      if (key === 'DB') throw new Error(SECRET);
      return target[key as string];
    },
  });

  const res = await app.fetch(new Request('https://worker.test/api/health'), env as never, ctx);
  await Promise.allSettled(waits);

  assert.equal(res.status, 500);
  const text = await res.text();
  assert.doesNotMatch(text, /D1_ERROR|SELECT|secret_col/);
  const body = JSON.parse(text) as { error: string; detail: string; ref: string };
  assert.equal(body.error, 'internal');
  assert.ok(body.detail.includes(body.ref));

  const line = logged.find((args) => args[0] === 'unhandled');
  assert.ok(line, 'the real error is logged');
  assert.equal(line[1], body.ref, 'and the log line carries the same reference');
  assert.equal((line[2] as Error).message, SECRET);
});
