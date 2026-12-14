// 自由テンポのメトロノーム（v1.13・2026-12-14）
// ★BPM を手で決めて、紫で鳴らし始め、橙で止める。
// ★鳴らしたクリック1つずつの時刻を残す＝あとで gx と同じ時間軸に載せられる。
//
// 時刻の求め方：
//   AudioContext は「この先 t 秒にクリックを鳴らせ」と予約できる（setInterval より正確）。
//   予約した ctx 時刻を、スマホの時計（epoch ms）に直して残す。
//   getOutputTimestamp() があれば「いま耳に出ている ctx 時刻」と「その瞬間の performance 時刻」の組が取れる
//   → 出力の遅れ（スピーカー／イヤホンまで）も込みで換算できる（method='output_timestamp'）。
//   無ければ Date.now() と currentTime の差に outputLatency を足す（method='fallback'）。
//   ⚠ Bluetooth イヤホンは遅れが 100〜300 ms でばらつく。有線かスピーカーで使う。
(function (root) {
  function create(ctx, opts) {
    opts = opts || {};
    const LOOKAHEAD = opts.lookahead || 0.3;   // 何秒先まで予約しておくか
    const TICK_MS = opts.tickMs || 25;
    const now = opts.now || function () { return Date.now(); };
    const perf = opts.perf || (typeof performance !== 'undefined' ? performance : null);
    let timer = null, next = 0, period = 0, clicks = null, method = null, pending = [];

    function latencyS() {
      const l = (ctx.outputLatency !== undefined ? ctx.outputLatency : ctx.baseLatency);
      return (l === undefined || l === null) ? 0 : l;
    }
    function ctxToEpoch(tc) {
      if (ctx.getOutputTimestamp && perf && perf.timeOrigin) {
        const o = ctx.getOutputTimestamp();
        if (o && o.performanceTime && o.contextTime !== undefined) {
          method = 'output_timestamp';
          return perf.timeOrigin + o.performanceTime + (tc - o.contextTime) * 1000;
        }
      }
      method = 'fallback';
      return now() + (tc - ctx.currentTime + latencyS()) * 1000;
    }
    function click(t) {
      if (!ctx.createOscillator) return;
      const osc = ctx.createOscillator(), g = ctx.createGain();
      osc.type = 'square'; osc.frequency.value = 1500;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.8, t + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
      osc.connect(g).connect(ctx.destination);
      osc.start(t); osc.stop(t + 0.05);
      return osc;
    }
    function tick() {
      while (next < ctx.currentTime + LOOKAHEAD) {
        const osc = click(next);
        clicks.push(Math.round(ctxToEpoch(next) * 10) / 10);
        pending.push({ t: next, osc: osc });
        while (pending.length && pending[0].t < ctx.currentTime - 1) pending.shift();
        next += period;
      }
    }
    function start(bpm, leadS) {
      stop();
      period = 60 / bpm;
      next = ctx.currentTime + (leadS === undefined ? 0.2 : leadS);
      clicks = []; pending = [];
      tick();
      timer = setInterval(tick, TICK_MS);
      return clicks;                     // 鳴るたびに中身が増える（同じ配列）
    }
    function stop() {
      if (timer) { clearInterval(timer); timer = null; }
      // まだ鳴っていない予約は取り消し、記録からも外す（橙のあとに鳴ったことにしない）
      const tc = ctx.currentTime;
      for (let i = pending.length - 1; i >= 0; i--) {
        if (pending[i].t > tc) {
          try { if (pending[i].osc) pending[i].osc.stop(0); } catch (e) {}
          if (clicks && clicks.length) clicks.pop();
          pending.splice(i, 1);
        }
      }
      return clicks;
    }
    return {
      start: start, stop: stop,
      running: function () { return !!timer; },
      method: function () { return method; },
      latencyMs: function () { return Math.round(latencyS() * 1000); }
    };
  }
  const api = { create: create };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Metro = api;
})(this);
