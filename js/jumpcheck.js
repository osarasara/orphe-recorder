/* 両足ジャンプで、左右の時刻が合っているかを見る（v1.18・2026-12-24）
   Sara 12-24「両足ジャンプして加速度があっているかを見るくらいならできそう」「アプリの方で変えられることはないの？」
   なぜ：12-23 に、左足だけ 77〜150 ms ずれた試技が4本あった。両足で同時に着地すれば、衝撃は左右の靴に同じ瞬間に入る。
   解析と同じ合わせ方（t0：時計が安定なら start_beep_epoch_ms − clock_offset_after_rec_ms、そうでなければデータの先頭）で
   左右の時刻を並べ、衝撃の立ち上がりの差（左 − 右）を出す。＋＝左が遅い。
   見るのは「ビープから WIN 秒」と「最後の WIN 秒」だけ（歩き・ジョグの衝撃を拾わないため）。
   線（Claude が決めた。Sara 未確認）：30 ms 以内＝合っている／60 ms まで＝注意／それより上＝ずれている。
     衝撃＝4 g 以上かつその範囲の最大の半分以上。山が 10 g 未満は歩きかもしれないので判定に入れない。
     衝撃の前後 80 ms に 30 ms 以上の穴があれば不確か。
   Mac の tools/jump_check.py（卒プロ）と同じ決め方。 */
(function (root) {
  const TH_G = 4, PAIR_MS = 250, CLUSTER_MS = 150, NEAR_MS = 80, HOLE_MS = 30, SMALL_G = 10;
  function parse(lines, t0) {                       // CSV の行 → [ビープからの ms, |a| g]
    const out = [];
    for (const line of lines) {
      const c = line.split(',');
      const t = +c[0], x = +c[1], y = +c[2], z = +c[3];
      if (isFinite(t) && isFinite(x)) out.push([t - t0, 16 * Math.sqrt(x * x + y * y + z * z)]);
    }
    out.sort((a, b) => a[0] - b[0]);
    return out;
  }
  function impacts(rows, lo, hi) {
    const x = rows.filter(r => r[0] >= lo && r[0] <= hi);
    if (!x.length) return [];
    let mx = 0; for (const r of x) if (r[1] > mx) mx = r[1];
    const th = Math.max(TH_G, 0.5 * mx), groups = []; let cur = [];
    for (const r of x) {
      if (r[1] >= th) {
        if (cur.length && r[0] - cur[cur.length - 1][0] > CLUSTER_MS) { groups.push(cur); cur = []; }
        cur.push(r);
      }
    }
    if (cur.length) groups.push(cur);
    return groups.map(function (c) {
      let pk = c[0]; for (const r of c) if (r[1] > pk[1]) pk = r;
      const seg = rows.filter(r => r[0] >= c[0][0] - NEAR_MS - 40 && r[0] <= pk[0] + NEAR_MS + 40).map(r => r[0]);
      let hole = 0; for (let i = 1; i < seg.length; i++) hole = Math.max(hole, seg[i] - seg[i - 1]);
      return { on: c[0][0], pk: pk[0], g: pk[1], hole: hole };
    });
  }
  /* feet = { L: { lines, t0 }, R: { lines, t0 } }、endMs＝収録の長さ、firstMarkMs／lastMarkMs＝最初の紫・最後の橙（無ければ null） */
  function check(feet, endMs, firstMarkMs, lastMarkMs, winS) {
    const WIN = (winS || 15) * 1000;
    if (!feet.L || !feet.R || !feet.L.lines.length || !feet.R.lines.length) return { verdict: 'none', worst: null, text: 'ジャンプ: 片足のデータが無いので見られない', pairs: [] };
    const L = parse(feet.L.lines, feet.L.t0), R = parse(feet.R.lines, feet.R.t0);
    const wins = [['はじめ', 0, Math.min(WIN, firstMarkMs == null ? WIN : firstMarkMs - 200)],
                  ['おわり', Math.max(endMs - WIN, WIN, lastMarkMs == null ? 0 : lastMarkMs + 200), endMs + 2000]];
    const pairs = []; let worst = null; const lines = [];
    for (const w of wins) {
      const a = impacts(L, w[1], w[2]), b = impacts(R, w[1], w[2]); let ps = [];
      for (const l of a) {
        let best = null; for (const r of b) if (best === null || Math.abs(r.pk - l.pk) < Math.abs(best.pk - l.pk)) best = r;
        if (best && Math.abs(best.pk - l.pk) <= PAIR_MS) ps.push([l, best]);
      }
      ps.sort((p, q) => Math.min(q[0].g, q[1].g) - Math.min(p[0].g, p[1].g)); ps = ps.slice(0, 3); ps.sort((p, q) => p[1].pk - q[1].pk);
      if (!ps.length) { lines.push('  ' + w[0] + ': 両足の衝撃なし'); continue; }
      for (const p of ps) {
        const l = p[0], r = p[1], d = Math.round(l.on - r.on), small = Math.min(l.g, r.g) < SMALL_G, hole = Math.max(l.hole, r.hole) >= HOLE_MS;
        const mark = small ? '小さい(歩き?)' : hole ? '不確か(穴)' : Math.abs(d) <= 30 ? 'OK' : Math.abs(d) <= 60 ? '△注意' : '⚠ずれ';
        lines.push('  ' + w[0] + ' ' + (r.pk / 1000).toFixed(1) + 's: 左−右 ' + (d >= 0 ? '+' : '') + d + 'ms  ' + l.g.toFixed(0) + 'g/' + r.g.toFixed(0) + 'g  ' + mark);
        pairs.push({ where: w[0], t_s: r.pk / 1000, left_minus_right_ms: d, left_g: +l.g.toFixed(1), right_g: +r.g.toFixed(1), hole_ms: Math.max(l.hole, r.hole), used: !small && !hole });
        if (!small && !hole && (worst === null || Math.abs(d) > Math.abs(worst))) worst = d;
      }
    }
    const verdict = worst === null ? 'none' : Math.abs(worst) <= 30 ? 'ok' : Math.abs(worst) <= 60 ? 'warn' : 'bad';
    const head = worst === null ? 'ジャンプ: 判定できない（両足ジャンプが見つからない）'
      : 'ジャンプ: ' + (verdict === 'ok' ? '左右の時刻 OK' : verdict === 'warn' ? '△左右の時刻 注意' : '⚠左右の時刻がずれている') + '（最大 ' + (worst >= 0 ? '+' : '') + worst + 'ms・＋＝左が遅い）';
    return { verdict: verdict, worst: worst, text: head + '\n' + lines.join('\n'), pairs: pairs };
  }
  const api = { check: check };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.JumpCheck = api;
})(typeof window !== 'undefined' ? window : this);
