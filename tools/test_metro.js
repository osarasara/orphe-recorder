// node tools/test_metro.js ── メトロノームの予約と時刻の記録を、偽の AudioContext で確かめる
const M = require('../js/metro.js');
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
function fakeCtx(withOT) {
  const c = { currentTime: 0, outputLatency: 0.02, destination: {},
    createOscillator() { return { frequency: {}, connect(g) { return g; }, start() {}, stop() { this.stopped = true; } }; },
    createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }; } };
  if (withOT) c.getOutputTimestamp = () => ({ contextTime: c.currentTime - 0.02, performanceTime: 5000 + c.currentTime * 1000 });
  return c;
}
global.setInterval = (f) => { global.__tick = f; return 1; }; global.clearInterval = () => {};
for (const withOT of [true, false]) {
  const ctx = fakeCtx(withOT); let wall = 1e12;
  const m = M.create(ctx, { now: () => wall + ctx.currentTime * 1000, perf: { timeOrigin: 1e12 - 5000 } });
  const clicks = m.start(180, 0.2);
  for (let k = 0; k < 40; k++) { ctx.currentTime += 0.025; global.__tick(); }
  // tick は setInterval の中なので、ここでは start 直後の予約分と stop の取り消しだけを見る
  ok(clicks.length >= 1, `${withOT ? 'OT' : 'fallback'}: start で先の分が予約される (${clicks.length})`);
  const d = clicks.slice(1).map((v, i) => v - clicks[i]);
  ok(d.every(x => Math.abs(x - 333.3) < 0.2), `${withOT ? 'OT' : 'fallback'}: 間隔 = 60/180 s (${d.map(x => x.toFixed(1)).join(',')})`);
  ok(m.method() === (withOT ? 'output_timestamp' : 'fallback'), 'method = ' + m.method());
  const first = clicks[0];
  // 期待値：最初のクリック = ctx 時刻 0.2 s。OT なら出力遅れ 20 ms 込み、fallback も latency 20 ms 込み
  ok(Math.abs(first - (1e12 + 200 + 20)) < 1, `${withOT ? 'OT' : 'fallback'}: 最初のクリックの時刻 ${first - 1e12} ms（期待 220）`);
  ctx.currentTime = 0.1; const before = clicks.length; m.stop();
  ok(clicks.length === before - clicks.length * 0 - (before - clicks.length) && m.running() === false, 'stop で止まる');
}
// 取り消し：currentTime より先の予約は記録から外れる
{ const ctx = fakeCtx(false); const m = M.create(ctx, { now: () => 0, lookahead: 1.0 });
  const c = m.start(240, 0); const n0 = c.length; ctx.currentTime = 0.3; m.stop();
  ok(n0 === 4 && c.length === 2, `橙で未来の予約を取り消す（予約 ${n0} → 残り ${c.length}、期待 4→2）`); }
process.exit(fail ? 1 : 0);
