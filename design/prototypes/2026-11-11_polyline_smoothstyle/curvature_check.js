// Position error and curvature steps of each spline: docs/polyline.html section 8 (wave, 9 points) and
// docs/walkthrough.html section 9 (Lissajous, closed). A curvature step at a point is what the eye reads as a faint corner.
// Usage: node design/prototypes/2026-11-11_polyline_smoothstyle/curvature_check.js (about a minute)
const { segsCR, segsNatural, curvatureStats } = (() => {
  function handle(Pp, A, B, alpha, k3) {
    if (!Pp) return [0, 0];
    const pa = [A[0] - Pp[0], A[1] - Pp[1]], ab = [B[0] - A[0], B[1] - A[1]];
    const dPA = Math.hypot(...pa), dAB = Math.hypot(...ab);
    if (alpha === 0) return [(B[0] - Pp[0]) * k3 / 2, (B[1] - Pp[1]) * k3 / 2];
    if (dPA < 1e-6 || dAB < 1e-6) return [0, 0];
    const lPA = dPA ** alpha, lAB = dAB ** alpha, f = k3 / (lPA * (lPA + lAB));
    return [(lPA * lPA * ab[0] + lAB * lAB * pa[0]) * f, (lPA * lPA * ab[1] + lAB * lAB * pa[1]) * f];
  }
  function segsCR(P, closed, { alpha, ends, cap = Infinity }) {
    const n = P.length, out = [], k3 = 1 / 3, count = closed ? n : n - 1;
    const phantom = (e, d) => ends === 'free' ? null : ends === 'clamped' ? P[e]
      : [3 * P[e][0] - 3 * P[e + d][0] + P[e + 2 * d][0], 3 * P[e][1] - 3 * P[e + d][1] + P[e + 2 * d][1]];
    for (let i = 0; i < count; i++) {
      const A = P[i], B = P[(i + 1) % n];
      const Pp = closed ? P[(i - 1 + n) % n] : i > 0 ? P[i - 1] : phantom(0, 1);
      const Qq = closed ? P[(i + 2) % n] : i + 2 < n ? P[i + 2] : phantom(n - 1, -1);
      const h1 = handle(Pp, A, B, alpha, k3), h2 = handle(Qq, B, A, alpha, k3), dAB = Math.hypot(B[0] - A[0], B[1] - A[1]);
      for (const h of [h1, h2]) { const l = Math.hypot(...h), m = cap * dAB; if (l > m) { h[0] *= m / l; h[1] *= m / l; } }
      out.push([A, [A[0] + h1[0], A[1] + h1[1]], [B[0] + h2[0], B[1] + h2[1]], B]);
    }
    return out;
  }
  // C2 cubic spline at equal parameter steps: D[i-1] + 4 D[i] + D[i+1] = 3 (P[i+1] - P[i-1]); natural ends (open)
  // or periodic (closed). Solved by plain Gauss–Seidel iterations: fine for a measurement.
  function segsNatural(P, closed) {
    const n = P.length, D = P.map(() => [0, 0]);
    for (let it = 0; it < 400; it++) for (let i = 0; i < n; i++) for (let c = 0; c < 2; c++) {
      if (closed) { const a = (i - 1 + n) % n, b = (i + 1) % n; D[i][c] = (3 * (P[b][c] - P[a][c]) - D[a][c] - D[b][c]) / 4; }
      else if (i === 0) D[0][c] = (3 * (P[1][c] - P[0][c]) - D[1][c]) / 2;
      else if (i === n - 1) D[i][c] = (3 * (P[i][c] - P[i - 1][c]) - D[i - 1][c]) / 2;
      else D[i][c] = (3 * (P[i + 1][c] - P[i - 1][c]) - D[i - 1][c] - D[i + 1][c]) / 4;
    }
    const out = [], count = closed ? n : n - 1;
    for (let i = 0; i < count; i++) { const j = (i + 1) % n; out.push([P[i], [P[i][0] + D[i][0] / 3, P[i][1] + D[i][1] / 3], [P[j][0] - D[j][0] / 3, P[j][1] - D[j][1] / 3], P[j]]); }
    return out;
  }
  const d1 = (s, t) => { const u = 1 - t; return [0, 1].map((c) => 3 * u * u * (s[1][c] - s[0][c]) + 6 * u * t * (s[2][c] - s[1][c]) + 3 * t * t * (s[3][c] - s[2][c])); };
  const d2 = (s, t) => [0, 1].map((c) => 6 * (1 - t) * (s[2][c] - 2 * s[1][c] + s[0][c]) + 6 * t * (s[3][c] - 2 * s[2][c] + s[1][c]));
  const kappa = (s, t) => { const a = d1(s, t), b = d2(s, t); return (a[0] * b[1] - a[1] * b[0]) / Math.hypot(...a) ** 3; };
  // Largest curvature jump at a point, relative to the largest true curvature
  function curvatureStats(S, kMax, closed) {
    let jump = 0, mid = 0;
    const count = closed ? S.length : S.length - 1;
    for (let i = 0; i < count; i++) {
      const d = Math.abs(kappa(S[i], 1) - kappa(S[(i + 1) % S.length], 0));
      jump = Math.max(jump, d); if (closed || (i >= 1 && i + 1 < S.length - 2)) mid = Math.max(mid, d);
    }
    return [jump / kMax, mid / kMax];
  }
  return { segsCR, segsNatural, curvatureStats };
})();
const bez = (s, t) => { const u = 1 - t; return [0, 1].map((c) => u * u * u * s[0][c] + 3 * u * u * t * s[1][c] + 3 * u * t * t * s[2][c] + t * t * t * s[3][c]); };
function posError(S, truth) {
  const drawn = S.flatMap((s) => Array.from({ length: 41 }, (_, k) => bez(s, k / 40)));
  const near = (p, set) => { let m = Infinity; for (const q of set) { const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2; if (d < m) m = d; } return Math.sqrt(m); };
  let e = 0; for (const p of drawn) e = Math.max(e, near(p, truth)); for (const p of truth) e = Math.max(e, near(p, drawn)); return e;
}
const variants = {
  'uniform, clamped (before 2026-10-24)': (P, c) => segsCR(P, c, { alpha: 0, ends: 'clamped' }),
  'centripetal (since 2026-10-24)': (P, c) => segsCR(P, c, { alpha: 0.5, ends: 'free' }),
  'uniform, free ends': (P, c) => segsCR(P, c, { alpha: 0, ends: 'free' }),
  'uniform, handles <= 1/2 segment': (P, c) => segsCR(P, c, { alpha: 0, ends: 'free', cap: 0.5 }),
  'C2 spline (natural ends)': (P, c) => segsNatural(P, c)
};
function report(title, makeCase, phases) {
  console.log('\n' + title);
  const acc = {};
  for (const ph of phases) {
    const { P, truth, closed, kMax } = makeCase(ph);
    for (const [name, f] of Object.entries(variants)) {
      const S = f(P, closed), e = posError(S, truth), [j, m] = curvatureStats(S, kMax, closed);
      acc[name] = acc[name] || [0, 0, 0]; acc[name][0] = Math.max(acc[name][0], e); acc[name][1] = Math.max(acc[name][1], j); acc[name][2] = Math.max(acc[name][2], m);
    }
  }
  for (const [name, [e, j, m]] of Object.entries(acc)) console.log('  ' + name.padEnd(30), 'position error', e.toFixed(2).padStart(6), '   curvature jump', (100 * j).toFixed(0).padStart(4) + ' %', '   in the middle', (100 * m).toFixed(0).padStart(4) + ' %');
}
const wave = (ph) => ({
  closed: false, kMax: 60 * (0.8 / 50) ** 2,
  P: Array.from({ length: 9 }, (_, k) => [50 + 50 * k, Math.sin(ph + 0.8 * k) * 60]),
  truth: Array.from({ length: 801 }, (_, k) => { const x = 50 + 400 * k / 800; return [x, Math.sin(ph + 0.8 * (x - 50) / 50) * 60]; })
});
report('docs/polyline.html section 8 wave, 9 points (over 16 phases)', wave, Array.from({ length: 16 }, (_, i) => i / 16 * 2 * Math.PI));
const lissa = (n, fx, fy) => () => {
  const f = (s) => [Math.sin(fx * s * 2 * Math.PI) * 450, Math.cos(fy * s * 2 * Math.PI) * 250];
  const truth = Array.from({ length: 6000 }, (_, k) => f(k / 6000));
  // largest true curvature, numerically
  let kMax = 0; const h = 1e-4;
  for (let k = 0; k < 3000; k++) { const s = k / 3000, a = f(s - h), b = f(s), c = f(s + h);
    const dx = (c[0] - a[0]) / 2 / h, dy = (c[1] - a[1]) / 2 / h, ddx = (c[0] - 2 * b[0] + a[0]) / h / h, ddy = (c[1] - 2 * b[1] + a[1]) / h / h;
    kMax = Math.max(kMax, Math.abs(dx * ddy - dy * ddx) / Math.hypot(dx, dy) ** 3); }
  return { closed: true, kMax, P: Array.from({ length: n }, (_, k) => f(k / n)), truth };
};
report('walkthrough section 9, 2 : 3, 120 points', lissa(120, 2, 3), [0]);
report('walkthrough section 9, 2 : 3, 60 points (2026-11-11, one commit)', lissa(60, 2, 3), [0]);
const wave17 = (ph) => ({ ...wave(ph), P: Array.from({ length: 17 }, (_, k) => [50 + 25 * k, Math.sin(ph + 0.4 * k) * 60]) });
report('section 8 wave with 17 points, 25 apart', wave17, Array.from({ length: 16 }, (_, i) => i / 16 * 2 * Math.PI));

