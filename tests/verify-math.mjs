import assert from 'node:assert/strict';
import VAEMath from '../src/vae-math.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
}

function mean(arr) {
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

function variance(arr) {
  const m = mean(arr);
  return arr.reduce((a, b) => a + (b - m) * (b - m), 0) / arr.length;
}

function allFinite(val, path = 'root') {
  if (typeof val === 'number') {
    assert.ok(Number.isFinite(val), `Non-finite number at ${path}: ${val}`);
    return;
  }
  if (typeof val === 'string') {
    assert.ok(!/NaN|Infinity/.test(val), `Invalid numeric token in string at ${path}: ${val}`);
    return;
  }
  if (Array.isArray(val)) {
    for (let i = 0; i < val.length; i++) allFinite(val[i], `${path}[${i}]`);
    return;
  }
  if (val && typeof val === 'object') {
    for (const [k, v] of Object.entries(val)) allFinite(v, `${path}.${k}`);
  }
}

function pairMetrics(a, b) {
  let l1 = 0, l2 = 0, linf = 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i] - b[i]);
    l1 += d;
    l2 += d * d;
    if (d > linf) linf = d;
  }
  return { l1, l2: Math.sqrt(l2), linf };
}

function svgBBox(path) {
  const nums = path.match(/-?\d+(?:\.\d+)?/g);
  assert.ok(nums && nums.length >= 6 && nums.length % 2 === 0, 'Expected valid SVG path coordinate pairs');
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < nums.length; i += 2) {
    const x = Number(nums[i]);
    const y = Number(nums[i + 1]);
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return { minX, maxX, minY, maxY };
}

// 1. Exports & contract
test('All 12 exports exist with expected signatures', () => {
  const expected = [
    'SHAPES',
    'decodeLatent',
    'encodeShape',
    'sampleNormal',
    'sampleLatent',
    'kl1D',
    'kl2D',
    'gaussianPdf1D',
    'reparamGradients',
    'computeElboMetrics',
    'interpolateLatent',
    'simulateTrainingEpoch'
  ];
  assert.deepEqual(Object.keys(VAEMath).sort(), expected.slice().sort());
  assert.equal(VAEMath.SHAPES.length, 5);
  assert.deepEqual(VAEMath.SHAPES.map(s => s.id), ['circle', 'star', 'diamond', 'trefoil', 'squircle']);
  for (const fnName of expected.slice(1)) {
    assert.equal(typeof VAEMath[fnName], 'function', `${fnName} must be a function`);
  }
  assert.equal(VAEMath.interpolateLatent.length, 5, 'interpolateLatent must accept 5 params including beta');
});

// 2. Analytical KL divergence
test('kl1D and kl2D exact values, non-negativity, and monotonicity', () => {
  assert.ok(Math.abs(VAEMath.kl1D(0, 1)) < 1e-12);
  assert.equal(VAEMath.kl2D([0, 0], [1, 1]), 0);

  for (const m of [-4, -1.5, -0.2, 0, 0.2, 1.5, 4]) {
    for (const s of [0.0001, 0.2, 0.5, 0.999999, 1, 1.000001, 1.5, 2, 5]) {
      const val = VAEMath.kl1D(m, s);
      const exact = 0.5 * (m * m + s * s - Math.log(s * s) - 1);
      assert.ok(val >= 0, `kl1D(${m}, ${s}) must be >= 0, got ${val}`);
      assert.ok(Math.abs(val - Math.max(0, exact)) < 1e-12);
    }
  }

  assert.ok(Math.abs(VAEMath.kl2D([1.2, -0.8], [0.4, 1.5]) - (VAEMath.kl1D(1.2, 0.4) + VAEMath.kl1D(-0.8, 1.5))) < 1e-12);

  // Symmetry in mu and monotonicity in |mu|
  for (const m of [0.2, 0.8, 2.0]) {
    assert.ok(Math.abs(VAEMath.kl1D(m, 0.7) - VAEMath.kl1D(-m, 0.7)) < 1e-12);
  }
  for (let m = 0; m < 3; m += 0.5) {
    assert.ok(VAEMath.kl1D(m + 0.5, 0.8) > VAEMath.kl1D(m, 0.8));
  }

  // Monotonicity away from sigma = 1
  for (let s = 0.2; s < 0.99; s += 0.1) {
    assert.ok(VAEMath.kl1D(0, s + 0.1 > 1 ? 1 : s + 0.1) < VAEMath.kl1D(0, s));
  }
  for (let s = 1.0; s < 2.0; s += 0.1) {
    assert.ok(VAEMath.kl1D(0, s + 0.1) > VAEMath.kl1D(0, s));
  }
});

// 3. Reparameterization gradients (exact + finite difference)
test('reparamGradients matches exact analytical and numerical derivatives', () => {
  const cases = [
    [0.5, 0.8, 0.6, 0.6],
    [-1.2, 0.35, -0.9, 0.4],
    [1.8, 1.9, 2.1, -0.5],
    [0.0, 1.0, 0.0, 0.6]
  ];
  const h = 1e-6;
  const totalFn = (m, s, e, tgt) => {
    const z = m + s * e;
    return 0.5 * (z - tgt) * (z - tgt) + VAEMath.kl1D(m, s);
  };

  for (const [mu, sigma, eps, targetZ] of cases) {
    const g = VAEMath.reparamGradients(mu, sigma, eps, targetZ);
    const z = mu + sigma * eps;
    assert.equal(g.z, z);
    assert.equal(g.targetZ, targetZ);
    assert.equal(g.dz_dmu, 1);
    assert.equal(g.dz_dsigma, eps);
    assert.equal(g.dRecon_dz, z - targetZ);
    assert.equal(g.dKL_dmu, mu);
    assert.equal(g.dKL_dsigma, sigma - 1 / sigma);
    assert.ok(Math.abs(g.dTotal_dmu - (g.dRecon_dz * 1 + g.dKL_dmu)) < 1e-12);
    assert.ok(Math.abs(g.dTotal_dsigma - (g.dRecon_dz * eps + g.dKL_dsigma)) < 1e-12);

    const numDmu = (totalFn(mu + h, sigma, eps, targetZ) - totalFn(mu - h, sigma, eps, targetZ)) / (2 * h);
    const numDsig = (totalFn(mu, sigma + h, eps, targetZ) - totalFn(mu, sigma - h, eps, targetZ)) / (2 * h);
    assert.ok(Math.abs(g.dTotal_dmu - numDmu) < 1e-7);
    assert.ok(Math.abs(g.dTotal_dsigma - numDsig) < 1e-7);
  }
});

// 4. Gaussian PDF 1D
test('gaussianPdf1D peak, symmetry, and normalization', () => {
  for (const [mu, sigma] of [[0, 1], [-1.2, 0.2], [0.7, 0.5], [2.0, 2.0]]) {
    const peak = VAEMath.gaussianPdf1D(mu, mu, sigma);
    assert.ok(Math.abs(peak - 1 / (Math.sqrt(2 * Math.PI) * sigma)) < 1e-12);
    assert.ok(peak > VAEMath.gaussianPdf1D(mu + 0.1 * sigma, mu, sigma));
    assert.ok(Math.abs(VAEMath.gaussianPdf1D(mu - 0.8 * sigma, mu, sigma) - VAEMath.gaussianPdf1D(mu + 0.8 * sigma, mu, sigma)) < 1e-12);

    // Midpoint rule integral over [mu - 6s, mu + 6s]
    const n = 2000;
    const lo = mu - 6 * sigma;
    const hi = mu + 6 * sigma;
    const dx = (hi - lo) / n;
    let area = 0;
    for (let i = 0; i < n; i++) area += VAEMath.gaussianPdf1D(lo + (i + 0.5) * dx, mu, sigma) * dx;
    assert.ok(Math.abs(area - 1) < 1e-4, `Integral for (${mu}, ${sigma}) = ${area}`);
  }
});

// 5. Sampling helpers
test('sampleNormal and sampleLatent produce valid finite samples', () => {
  const det = VAEMath.sampleLatent([-1.0, 0.5], [0.4, 0.2], [1.5, -2.0]);
  assert.deepEqual(det.eps, [1.5, -2.0]);
  assert.ok(Math.abs(det.z[0] - (-1.0 + 0.4 * 1.5)) < 1e-12);
  assert.ok(Math.abs(det.z[1] - (0.5 + 0.2 * -2.0)) < 1e-12);

  // Invalid epsOverride values fall back cleanly to random finite normal samples
  const fallback = VAEMath.sampleLatent([0, 0], [1, 1], [null, NaN]);
  assert.equal(typeof fallback.eps[0], 'number');
  assert.equal(typeof fallback.eps[1], 'number');
  allFinite(fallback);

  const zeroSig = VAEMath.sampleLatent([1.2, -0.7], [0, -0.5], [3.0, -3.0]);
  assert.deepEqual(zeroSig.z, [1.2, -0.7]);

  const samples = Array.from({ length: 4000 }, () => VAEMath.sampleNormal());
  allFinite(samples);
  const m = mean(samples);
  const sd = Math.sqrt(variance(samples));
  assert.ok(Math.abs(m) < 0.15, `sampleNormal mean too far from 0: ${m}`);
  assert.ok(sd > 0.85 && sd < 1.15, `sampleNormal std too far from 1: ${sd}`);
});

// 6. decodeLatent: contract, AE holes, beta > 3 collapse, smooth morphing
test('decodeLatent handles AE holes, collapse blurring, and exact prior density', () => {
  // AE hole check
  const hole = VAEMath.decodeLatent(0, 0.85, { mode: 'ae', beta: 1.0 });
  assert.equal(hole.isHole, true);
  assert.ok(hole.qualityScore < 0.25, `Expected low hole qualityScore, got ${hole.qualityScore}`);
  assert.equal(hole.grid8x8.length, 64);
  assert.ok(hole.grid8x8.every(v => v >= 0 && v <= 1 && Number.isFinite(v)));
  allFinite(hole);

  const deepHole = VAEMath.decodeLatent(0.0, 2.5, { mode: 'ae', beta: 1.0 });
  assert.equal(deepHole.isHole, true);
  assert.equal(deepHole.innerPath, '');
  assert.ok(deepHole.qualityScore < hole.qualityScore);

  const starAe = VAEMath.SHAPES[1].aePos;
  const onAnchor = VAEMath.decodeLatent(starAe[0], starAe[1], { mode: 'ae', beta: 1.0 });
  assert.equal(onAnchor.isHole, false);
  assert.equal(onAnchor.nearestId, 'star');
  assert.ok(onAnchor.qualityScore >= 0.94);

  // Prior density exactness & weight normalization
  for (const [z1, z2] of [[0, 0], [1.3, -0.7], [-2.1, 1.8]]) {
    const d = VAEMath.decodeLatent(z1, z2, { mode: 'vae', beta: 1.0 });
    const expectedPrior = (1 / (2 * Math.PI)) * Math.exp(-(z1 * z1 + z2 * z2) / 2);
    assert.ok(Math.abs(d.priorDensity - expectedPrior) < 1e-12);
    const wSum = Object.values(d.weights).reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(wSum - 1) < 1e-12);
    assert.equal(d.isHole, false);
  }

  // Posterior collapse blurring at beta > 3
  const collapsedGrids = [];
  for (const sh of VAEMath.SHAPES) {
    const d1 = VAEMath.decodeLatent(sh.mu[0], sh.mu[1], { mode: 'vae', beta: 1.0 });
    const d4 = VAEMath.decodeLatent(sh.mu[0], sh.mu[1], { mode: 'vae', beta: 4.0 });
    const d5 = VAEMath.decodeLatent(sh.mu[0], sh.mu[1], { mode: 'vae', beta: 5.0 });
    assert.ok(variance(d4.grid8x8) < variance(d1.grid8x8) * 0.55, `${sh.id} beta=4 should blur sharply`);
    assert.ok(variance(d5.grid8x8) <= variance(d4.grid8x8) + 1e-6);
    assert.ok(d1.innerPath.length > 0);
    assert.equal(d4.innerPath, '');
    assert.ok(d4.qualityScore < d1.qualityScore);
    collapsedGrids.push(d4.grid8x8);
  }
  // Collapsed shapes converge toward the same average blob
  for (let i = 0; i < collapsedGrids.length; i++) {
    for (let j = i + 1; j < collapsedGrids.length; j++) {
      const m = pairMetrics(collapsedGrids[i], collapsedGrids[j]);
      assert.ok(m.l2 < 0.25, `Expected collapsed shapes to converge, got L2=${m.l2}`);
    }
  }

  // Morphing continuity check between circle and star
  const frames = VAEMath.interpolateLatent(VAEMath.SHAPES[0].mu, VAEMath.SHAPES[1].mu, 11, 'vae', 1.0);
  for (let i = 0; i < frames.length - 1; i++) {
    const step = pairMetrics(frames[i].decoded.grid8x8, frames[i + 1].decoded.grid8x8);
    assert.ok(step.l2 < 1.2, `Morph discontinuity between frame ${i} and ${i + 1}: L2=${step.l2}`);
  }
});

// 7. encodeShape
test('encodeShape handles AE mode and VAE beta=0,1,4 progression', () => {
  const seenVae = new Set();
  const seenAe = new Set();
  for (const sh of VAEMath.SHAPES) {
    const ae0 = VAEMath.encodeShape(sh.id, { mode: 'ae', beta: 0 });
    const ae4 = VAEMath.encodeShape(sh.id, { mode: 'ae', beta: 4 });
    assert.deepEqual(ae0.mu, sh.aePos);
    assert.deepEqual(ae4.mu, sh.aePos);
    assert.deepEqual(ae0.sigma, [0.04, 0.04]);
    assert.ok(Math.abs(ae0.logVar[0] - Math.log(0.04 * 0.04)) < 1e-12);
    assert.equal(ae0.hiddenActivations.length, 6);
    assert.ok(ae0.hiddenActivations.every(a => a >= 0 && a <= 1));
    seenAe.add(ae0.hiddenActivations.join(','));

    const b0 = VAEMath.encodeShape(sh.id, { mode: 'vae', beta: 0 });
    const b1 = VAEMath.encodeShape(sh.id, { mode: 'vae', beta: 1 });
    const b4 = VAEMath.encodeShape(sh.id, { mode: 'vae', beta: 4 });
    assert.deepEqual(b1.mu, sh.mu);
    assert.deepEqual(b1.sigma, sh.sigma);
    assert.deepEqual(b0.sigma, [0.08, 0.08]);
    assert.ok(Math.abs(b0.logVar[0] - Math.log(0.08 * 0.08)) < 1e-12);
    seenVae.add(b1.hiddenActivations.join(','));

    const mag0 = Math.hypot(b0.mu[0], b0.mu[1]);
    const mag1 = Math.hypot(b1.mu[0], b1.mu[1]);
    const mag4 = Math.hypot(b4.mu[0], b4.mu[1]);
    if (mag1 > 0) {
      assert.ok(mag0 > mag1);
      assert.ok(mag4 < mag1 * 0.15, `${sh.id} beta=4 should collapse mu toward 0`);
    }
    assert.ok(Math.abs(b4.sigma[0] - 1) < Math.abs(b1.sigma[0] - 1));
    assert.ok(Math.abs(b4.sigma[1] - 1) < Math.abs(b1.sigma[1] - 1));
    assert.ok(b4.sigma[0] > 0.9 && b4.sigma[1] > 0.9);
  }
  assert.equal(seenVae.size, 5);
  assert.equal(seenAe.size, 5);

  // Continuity across beta = 1
  const left = VAEMath.encodeShape('star', { mode: 'vae', beta: 1 - 1e-6 });
  const right = VAEMath.encodeShape('star', { mode: 'vae', beta: 1 + 1e-6 });
  assert.ok(Math.abs(left.mu[0] - right.mu[0]) < 1e-4);
  assert.ok(Math.abs(left.sigma[0] - right.sigma[0]) < 1e-4);
});

// 8. interpolateLatent with beta parameter
test('interpolateLatent passes beta through to decodeLatent', () => {
  const zA = VAEMath.SHAPES[0].mu;
  const zB = VAEMath.SHAPES[1].mu;
  const def = VAEMath.interpolateLatent(zA, zB, 7, 'vae');
  const b1 = VAEMath.interpolateLatent(zA, zB, 7, 'vae', 1.0);
  const b4 = VAEMath.interpolateLatent(zA, zB, 7, 'vae', 4.0);

  assert.equal(def.length, 7);
  assert.equal(b1.length, 7);
  assert.equal(b4.length, 7);
  assert.equal(b4[0].t, 0);
  assert.equal(b4[6].t, 1);
  assert.deepEqual(b4[0].z, zA);
  assert.deepEqual(b4[6].z, zB);

  // Default beta equals explicit beta = 1.0
  assert.deepEqual(def[3].decoded.grid8x8, b1[3].decoded.grid8x8);

  // beta = 4.0 collapses every frame vs beta = 1.0
  for (let i = 0; i < 7; i++) {
    const direct = VAEMath.decodeLatent(b4[i].z[0], b4[i].z[1], { mode: 'vae', beta: 4.0 });
    assert.deepEqual(b4[i].decoded.grid8x8, direct.grid8x8);
    assert.equal(b4[i].decoded.innerPath, '');
    assert.ok(variance(b4[i].decoded.grid8x8) < variance(b1[i].decoded.grid8x8) * 0.6);
    const diff = pairMetrics(b1[i].decoded.grid8x8, b4[i].decoded.grid8x8);
    assert.ok(diff.l2 > 1.0, `Frame ${i} beta=4 should differ strongly from beta=1 (L2=${diff.l2})`);
  }

  // AE interpolation surfaces holes between separated anchors
  const aeFrames = VAEMath.interpolateLatent(VAEMath.SHAPES[0].aePos, VAEMath.SHAPES[1].aePos, 7, 'ae', 1.0);
  assert.equal(aeFrames[3].decoded.isHole, true);
});

// 9. computeElboMetrics regimes for 1D and 2D
test('computeElboMetrics covers memorizing, balanced, collapsing in 1D and 2D', () => {
  // 1D
  const m1 = VAEMath.computeElboMetrics(1.4, 0.12, 0.2);
  const b1 = VAEMath.computeElboMetrics(1.1, 0.45, 1.0);
  const c1a = VAEMath.computeElboMetrics(0.1, 0.95, 4.0);
  const c1b = VAEMath.computeElboMetrics(0.05, 0.98, 1.0);
  assert.equal(m1.regime, 'memorizing');
  assert.equal(b1.regime, 'balanced');
  assert.equal(c1a.regime, 'collapsing');
  assert.equal(c1b.regime, 'collapsing');
  assert.ok(Math.abs(b1.weightedKl - 1.0 * b1.klLoss) < 1e-12);
  assert.ok(Math.abs(b1.totalLoss - (b1.reconLoss + b1.weightedKl)) < 1e-12);
  assert.ok(Math.abs(c1a.weightedKl - 4.0 * c1a.klLoss) < 1e-12);
  assert.ok(VAEMath.computeElboMetrics(0.5, 1.2, 1.0).reconLoss > VAEMath.computeElboMetrics(0.5, 0.4, 1.0).reconLoss);

  // 2D
  const m2 = VAEMath.computeElboMetrics([1.4, -1.2], [0.15, 0.15], 1.0);
  const b2 = VAEMath.computeElboMetrics([1.2, -1.0], [0.42, 0.44], 1.0);
  const c2a = VAEMath.computeElboMetrics([0.1, -0.1], [0.95, 0.96], 3.5);
  const c2b = VAEMath.computeElboMetrics([0.05, -0.05], [0.98, 0.97], 1.0);
  assert.equal(m2.regime, 'memorizing');
  assert.equal(b2.regime, 'balanced');
  assert.equal(c2a.regime, 'collapsing');
  assert.equal(c2b.regime, 'collapsing');
  assert.ok(Math.abs(b2.klLoss - VAEMath.kl2D([1.2, -1.0], [0.42, 0.44])) < 1e-12);
  assert.ok(Math.abs(b2.totalLoss - (b2.reconLoss + b2.weightedKl)) < 1e-12);

  // Mixed array/scalar safety
  const mixed = VAEMath.computeElboMetrics([1.0, 1.0], 0.5, 1.0);
  assert.ok(Math.abs(mixed.klLoss - VAEMath.kl2D([1.0, 1.0], [0.5, 0.5])) < 1e-12);
  allFinite(mixed);
});

// 10. simulateTrainingEpoch
test('simulateTrainingEpoch progression across epochs [0,30,100] and beta [0,1,4]', () => {
  const avgMuMag = clusters => mean(clusters.map(c => Math.hypot(c.mu[0], c.mu[1])));
  const avgSig = clusters => mean(clusters.map(c => 0.5 * (c.sigma[0] + c.sigma[1])));

  for (const beta of [0, 1, 4]) {
    for (const epoch of [0, 30, 100]) {
      const res = VAEMath.simulateTrainingEpoch(epoch, beta);
      allFinite(res);
      assert.equal(res.epoch, epoch);
      assert.equal(res.clusters.length, 5);
      assert.deepEqual(res.clusters.map(c => c.id), VAEMath.SHAPES.map(s => s.id));
      assert.equal(res.history[0].epoch, 0);
      assert.equal(res.history[res.history.length - 1].epoch, epoch);
      for (let i = 1; i < res.history.length; i++) {
        assert.ok(res.history[i].epoch > res.history[i - 1].epoch);
      }
      const last = res.history[res.history.length - 1];
      assert.ok(Math.abs(last.recon - res.reconLoss) < 1e-12);
      assert.ok(Math.abs(last.kl - res.klLoss) < 1e-12);
      assert.ok(Math.abs(last.total - res.totalLoss) < 1e-12);
    }
  }

  // Odd epoch appended & clamping
  const odd = VAEMath.simulateTrainingEpoch(15, 1.0);
  assert.equal(odd.epoch, 15);
  assert.equal(odd.history[odd.history.length - 1].epoch, 15);
  assert.equal(VAEMath.simulateTrainingEpoch(-10, -2).epoch, 0);
  assert.equal(VAEMath.simulateTrainingEpoch(250, 9).epoch, 100);

  // Regime dynamics at epoch 100
  const b0e100 = VAEMath.simulateTrainingEpoch(100, 0);
  const b1e100 = VAEMath.simulateTrainingEpoch(100, 1);
  const b4e100 = VAEMath.simulateTrainingEpoch(100, 4);

  // beta = 0: outward drift, tiny sigmas, low recon, high unpenalized KL
  assert.ok(avgMuMag(b0e100.clusters) > avgMuMag(b1e100.clusters) * 1.5);
  assert.ok(avgSig(b0e100.clusters) < 0.1);
  assert.ok(b0e100.reconLoss < b1e100.reconLoss);
  assert.ok(b0e100.klLoss > b1e100.klLoss * 2);

  // beta = 1: converges closely to canonical SHAPES mu & sigma
  for (let i = 0; i < 5; i++) {
    const sh = VAEMath.SHAPES[i];
    const cl = b1e100.clusters[i];
    assert.ok(Math.hypot(cl.mu[0] - sh.mu[0], cl.mu[1] - sh.mu[1]) < 0.05);
    assert.ok(Math.abs(cl.sigma[0] - sh.sigma[0]) < 0.05);
    assert.ok(Math.abs(cl.sigma[1] - sh.sigma[1]) < 0.05);
  }

  // beta = 4: posterior collapse toward [0,0] and [1,1]
  assert.ok(avgMuMag(b4e100.clusters) < 0.1);
  assert.ok(avgSig(b4e100.clusters) > 0.95);
  assert.ok(b4e100.klLoss < 0.02);
  assert.ok(b4e100.reconLoss > b1e100.reconLoss * 3);
});

// 11. Pairwise distinguishability & non-clipping of all 5 canonical shapes
test('All 5 canonical shapes are distinct in grid8x8 and unclipped in SVG', () => {
  const decoded = VAEMath.SHAPES.map(sh => {
    const d = VAEMath.decodeLatent(sh.mu[0], sh.mu[1], { mode: 'vae', beta: 1.0 });
    const bb = svgBBox(d.svgPath);
    assert.ok(bb.minX >= 5 && bb.maxX <= 95 && bb.minY >= 5 && bb.maxY <= 95,
      `${sh.id} bbox clipped: ${JSON.stringify(bb)}`);
    assert.equal(d.nearestId, sh.id);
    assert.ok(d.weights[sh.id] > 0.9, `${sh.id} dominant weight too low: ${d.weights[sh.id]}`);
    return { id: sh.id, grid: d.grid8x8, bb };
  });

  let minL1 = Infinity, minL2 = Infinity, minLinf = Infinity, minPair = '';
  for (let i = 0; i < decoded.length; i++) {
    for (let j = i + 1; j < decoded.length; j++) {
      const m = pairMetrics(decoded[i].grid, decoded[j].grid);
      if (m.l2 < minL2) {
        minL2 = m.l2;
        minL1 = m.l1;
        minLinf = m.linf;
        minPair = `${decoded[i].id}-${decoded[j].id}`;
      }
      assert.ok(m.l1 >= 4.0, `${decoded[i].id} vs ${decoded[j].id} L1 too low: ${m.l1}`);
      assert.ok(m.l2 >= 1.5, `${decoded[i].id} vs ${decoded[j].id} L2 too low: ${m.l2}`);
      assert.ok(m.linf >= 0.7, `${decoded[i].id} vs ${decoded[j].id} Linf too low: ${m.linf}`);
    }
  }
  console.log(`Canonical 8x8 min separation (${minPair}): L1=${minL1.toFixed(3)}, L2=${minL2.toFixed(3)}, Linf=${minLinf.toFixed(3)}`);
});

// 12. Extreme & malformed input safety
test('Extreme and malformed inputs never throw or emit NaN/Infinity', () => {
  const badScalars = [NaN, Infinity, -Infinity, null, undefined, 0, -1, 1e200, -1e200, 'abc'];
  for (const v of badScalars) {
    allFinite(VAEMath.kl1D(v, v), `kl1D(${v})`);
    assert.ok(VAEMath.kl1D(v, v) >= 0);
    allFinite(VAEMath.gaussianPdf1D(v, v, v), `gaussianPdf1D(${v})`);
    allFinite(VAEMath.reparamGradients(v, v, v, v), `reparamGradients(${v})`);
    allFinite(VAEMath.computeElboMetrics(v, v, v), `computeElboMetrics(${v})`);
    allFinite(VAEMath.decodeLatent(v, v, { mode: 'vae', beta: v }), `decodeLatent(vae,${v})`);
    allFinite(VAEMath.decodeLatent(v, v, { mode: 'ae', beta: v }), `decodeLatent(ae,${v})`);
    allFinite(VAEMath.encodeShape(v, { mode: 'vae', beta: v }), `encodeShape(${v})`);
    allFinite(VAEMath.simulateTrainingEpoch(v, v), `simulateTrainingEpoch(${v})`);
  }

  const badPairs = [null, undefined, [], [NaN, Infinity], [1e200, -1e200], ['x', 'y']];
  for (const p of badPairs) {
    allFinite(VAEMath.kl2D(p, p), 'kl2D(bad)');
    allFinite(VAEMath.sampleLatent(p, p, p), 'sampleLatent(bad)');
    allFinite(VAEMath.computeElboMetrics(p, p, NaN), 'computeElboMetrics(bad2D)');
    allFinite(VAEMath.interpolateLatent(p, p, NaN, 'vae', NaN), 'interpolateLatent(bad)');
  }
});

console.log(`PASS: ${passed} math audit test groups passed.`);
