import assert from 'node:assert/strict';
import test from 'node:test';
import {
  originsFromLsAddress,
  selectInjectedTargets,
} from '../sidecars/widget/main.mjs';

const PAGE = {
  id: 'main',
  type: 'page',
  title: 'Session - Antigravity',
  url: 'http://127.0.0.1:2571/c/abcdef12-3456-7890-abcd-ef1234567890',
  webSocketDebuggerUrl: 'ws://127.0.0.1:2561/devtools/page/main',
};

test('launch LS address produces loopback origin allowlist', () => {
  const origins = originsFromLsAddress('localhost:2571');
  assert.deepEqual(new Set(origins), new Set([
    'http://127.0.0.1:2571',
    'http://localhost:2571',
    'http://[::1]:2571',
  ]));
  assert.deepEqual(originsFromLsAddress('http://127.0.0.1:2571'), origins);
  assert.deepEqual(originsFromLsAddress('example.com:2571'), []);
  assert.deepEqual(originsFromLsAddress(''), []);
});

test('target selector is a loopback origin allowlist, not a title/pathname heuristic', () => {
  const allowed = originsFromLsAddress('localhost:2571');
  assert.equal(selectInjectedTargets([PAGE], allowed).length, 1);
  assert.equal(
    selectInjectedTargets([{ ...PAGE, url: PAGE.url.replace('127.0.0.1', 'localhost') }], allowed).length,
    1
  );
  assert.equal(
    selectInjectedTargets([{ ...PAGE, id: 'other-port', url: 'http://127.0.0.1:3000/c/abcdef12-3456' }], allowed).length,
    0,
    'another localhost preview port must not receive state'
  );
  assert.equal(
    selectInjectedTargets([{ ...PAGE, id: 'remote', url: 'https://evil.example/c/abcdef12-3456' }], allowed).length,
    0
  );
  assert.equal(
    selectInjectedTargets([{ ...PAGE, id: 'data', url: 'data:text/html,hello', title: 'Antigravity' }], allowed).length,
    0
  );
  assert.equal(
    selectInjectedTargets([{ ...PAGE, id: 'iframe', type: 'iframe' }], allowed).length,
    0
  );
  assert.equal(
    selectInjectedTargets([{ ...PAGE, id: 'doc', title: 'Docs', url: 'http://127.0.0.1:2571/docs' }], allowed).length,
    0,
    'same origin but not an Antigravity app route must not be injected'
  );
  assert.equal(selectInjectedTargets([PAGE], []).length, 0, 'empty allowlist fails closed');
});
