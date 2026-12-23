// node tools/test_jumpcheck.js ── 両足ジャンプの点検。作ったデータ（着地 2 回・左だけ遅らせる）で確かめる
const J = require('../js/jumpcheck.js');
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
function make(shift, opts) {                       // 200 Hz・40 秒。3 s と 5 s と 36 s に着地（18 g）、10〜30 s は走り（片足ずつ 20 g）
  opts = opts || {}; const lines = [];
  for (let t = 0; t < 40000; t += 5) {
    if (opts.hole && t > 3010 && t < 3070) continue;
    let g = 1;
    for (const j of [3000, 5000, 36000]) if (t >= j && t < j + 30) g = (opts.jumpG || 18) * (1 - (t - j) / 60);
    if (t > 10000 && t < 30000 && ((t + (opts.right ? 260 : 0)) % 520) < 25) g = 20;
    lines.push((1000000 + t + shift) + ',' + (g / 16) + ',0,0,0,0,0,0,0,0,0');
  }
  return lines;
}
const run = (shift, o) => J.check({ L: { lines: make(shift, o), t0: 1000000 }, R: { lines: make(0, { right: true }), t0: 1000000 } }, 40000, 9000, 31000);
let r = run(0); ok(r.verdict === 'ok' && r.worst === 0, '同時 → OK（' + r.worst + '）'); console.log(r.text);
r = run(90); ok(r.verdict === 'bad' && r.worst === 90, '左 +90 ms → ずれ（' + r.worst + '）'); console.log(r.text);
r = run(-45); ok(r.verdict === 'warn' && r.worst === -45, '左 −45 ms → 注意（' + r.worst + '）');
ok(r.pairs.length === 3 && r.pairs.every(p => p.t_s < 9 || p.t_s > 31), '走りの区間（紫〜橙）の衝撃は拾わない');
r = run(0, { jumpG: 6 }); ok(r.verdict === 'none', '小さい衝撃だけ → 判定しない');
r = run(90, { hole: true }); ok(r.pairs[0].used === false && r.worst === 90, '穴のある着地は判定に入れず、残りで判定（' + r.worst + '）');
r = J.check({ L: { lines: [], t0: 0 }, R: { lines: make(0), t0: 1000000 } }, 40000, null, null); ok(r.verdict === 'none', '片足が無い → 判定しない');
process.exit(fail ? 1 : 0);
