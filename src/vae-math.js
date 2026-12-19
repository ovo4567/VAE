(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.VAEMath = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var SHAPES = [
    { id: 'circle', name: 'Circle', colorVar: '--chart-1', fallbackColor: '#2563eb', mu: [-1.35, 1.05], sigma: [0.42, 0.38], aePos: [-2.4, 2.1] },
    { id: 'star', name: 'Star', colorVar: '--chart-2', fallbackColor: '#d97706', mu: [1.35, 1.10], sigma: [0.40, 0.44], aePos: [2.5, 2.2] },
    { id: 'diamond', name: 'Diamond', colorVar: '--chart-3', fallbackColor: '#059669', mu: [1.30, -1.15], sigma: [0.38, 0.42], aePos: [2.4, -2.3] },
    { id: 'trefoil', name: 'Trefoil', colorVar: '--chart-4', fallbackColor: '#dc2626', mu: [-1.30, -1.15], sigma: [0.44, 0.36], aePos: [-2.3, -2.2] },
    { id: 'squircle', name: 'Squircle', colorVar: '--chart-5', fallbackColor: '#0891b2', mu: [0.0, 0.0], sigma: [0.46, 0.46], aePos: [0.1, -0.1] }
  ];

  var NUM_ANGLES = 72;
  var TWO_PI = 2 * Math.PI;
  var INV_TWO_PI = 1 / TWO_PI;
  var INV_SQRT_TWO_PI = 1 / Math.sqrt(TWO_PI);
  var MAX_ABS = 1e6;

  var INIT_CLUSTERS = [
    { mu: [-0.35, -0.55], sigma: [0.85, 0.35] },
    { mu: [0.65, -0.25], sigma: [0.30, 0.90] },
    { mu: [-0.80, 0.70], sigma: [0.75, 0.65] },
    { mu: [0.55, 0.85], sigma: [0.40, 0.80] },
    { mu: [0.85, -0.75], sigma: [0.95, 0.45] }
  ];

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function num(v, fallback) { return typeof v === 'number' && isFinite(v) ? v : fallback; }

  function shapeRadius(id, theta) {
    var a = theta + Math.PI * 0.5;
    if (id === 'circle') return 28.0;
    if (id === 'star') {
      var sector = TWO_PI / 5, half = sector * 0.5;
      var phi = Math.abs((((a + half) % sector) + sector) % sector - half);
      return (42.5 * 15.5 * Math.sin(half)) / (15.5 * Math.sin(half - phi) + 42.5 * Math.sin(phi));
    }
    if (id === 'diamond') return 41.5 / (Math.abs(Math.cos(theta)) + Math.abs(Math.sin(theta)));
    if (id === 'trefoil') {
      var u = Math.cos(3 * a);
      return 24.0 + 12.0 * u + 1.5 * (2 * u * u - 1);
    }
    var c = Math.pow(Math.abs(Math.cos(theta)), 8.0);
    var s = Math.pow(Math.abs(Math.sin(theta)), 8.0);
    return 35.5 / Math.pow(c + s, 1 / 8.0);
  }

  var SHAPE_RADII = {};
  var AVG_RADIUS = new Array(NUM_ANGLES);
  (function precomputeProfiles() {
    for (var i = 0; i < SHAPES.length; i++) SHAPE_RADII[SHAPES[i].id] = new Array(NUM_ANGLES);
    for (var k = 0; k < NUM_ANGLES; k++) {
      var theta = -Math.PI * 0.5 + (k / NUM_ANGLES) * TWO_PI, sum = 0;
      for (var j = 0; j < SHAPES.length; j++) {
        var r = shapeRadius(SHAPES[j].id, theta);
        SHAPE_RADII[SHAPES[j].id][k] = r;
        sum += r;
      }
      AVG_RADIUS[k] = sum / SHAPES.length;
    }
  })();

  function buildPathFromRadii(radii, scale) {
    var parts = new Array(NUM_ANGLES + 1);
    for (var k = 0; k < NUM_ANGLES; k++) {
      var theta = -Math.PI * 0.5 + (k / NUM_ANGLES) * TWO_PI;
      var r = radii[k] * scale;
      parts[k] = (k === 0 ? 'M' : 'L') + (50 + r * Math.cos(theta)).toFixed(1) + ' ' + (50 + r * Math.sin(theta)).toFixed(1);
    }
    parts[NUM_ANGLES] = 'Z';
    return parts.join(' ');
  }

  function sampleRadiusAtAngle(radii, theta) {
    var norm = (((theta + Math.PI * 0.5) % TWO_PI) + TWO_PI) % TWO_PI;
    var f = (norm / TWO_PI) * NUM_ANGLES;
    var i0 = Math.floor(f) % NUM_ANGLES;
    var frac = f - Math.floor(f);
    return radii[i0] * (1 - frac) + radii[(i0 + 1) % NUM_ANGLES] * frac;
  }

  function decodeLatent(z1, z2, opts) {
    var o = opts || {};
    var mode = o.mode === 'ae' ? 'ae' : 'vae';
    var beta = clamp(num(o.beta, 1.0), 0, 5);
    var x = clamp(num(z1, 0), -MAX_ABS, MAX_ABS), y = clamp(num(z2, 0), -MAX_ABS, MAX_ABS);

    var d2 = new Array(SHAPES.length), minDist = Infinity, minD2 = Infinity, nearestId = SHAPES[0].id;
    var i, k;
    for (i = 0; i < SHAPES.length; i++) {
      var anchor = mode === 'ae' ? SHAPES[i].aePos : SHAPES[i].mu;
      var dx = x - anchor[0], dy = y - anchor[1];
      var distSq = dx * dx + dy * dy, dist = Math.sqrt(distSq);
      d2[i] = distSq;
      if (dist < minDist) { minDist = dist; minD2 = distSq; nearestId = SHAPES[i].id; }
    }

    var temp = mode === 'ae' ? 0.60 : 0.78;
    var rawW = new Array(SHAPES.length), sumW = 0, weights = {};
    for (i = 0; i < SHAPES.length; i++) {
      rawW[i] = Math.exp(-(d2[i] - minD2) / temp);
      sumW += rawW[i];
    }
    for (i = 0; i < SHAPES.length; i++) {
      rawW[i] = rawW[i] / sumW;
      weights[SHAPES[i].id] = rawW[i];
    }

    var isHole = mode === 'ae' && minDist > 0.75;
    var collapseMix = beta > 3 ? clamp((beta - 3) / 1.2, 0, 0.92) : 0;
    var holeSeverity = isHole ? clamp((minDist - 0.75) / 0.9, 0.25, 1.0) : 0;

    var radii = new Array(NUM_ANGLES);
    for (k = 0; k < NUM_ANGLES; k++) {
      var rBlend = 0;
      for (i = 0; i < SHAPES.length; i++) rBlend += rawW[i] * SHAPE_RADII[SHAPES[i].id][k];
      var rVal = rBlend * (1 - collapseMix) + (AVG_RADIUS[k] * 0.65 + 27.5 * 0.35) * collapseMix;
      if (holeSeverity > 0) {
        var theta = -Math.PI * 0.5 + (k / NUM_ANGLES) * TWO_PI;
        var jitter = 9.5 * Math.sin(7 * theta + x * 5.3) + 6.5 * Math.cos(13 * theta - y * 4.7) + 4.5 * Math.sin(19 * theta + (x + y) * 3.1);
        rVal = clamp(rVal + holeSeverity * jitter, 5.5, 45.5);
      }
      radii[k] = rVal;
    }

    var svgPath = buildPathFromRadii(radii, 1.0);
    var innerPath = (collapseMix > 0.65 || holeSeverity > 0.5) ? '' : buildPathFromRadii(radii, 0.46);

    var grid8x8 = new Array(64);
    for (var row = 0; row < 8; row++) {
      var py = (row + 0.5) * 12.5 - 50;
      for (var col = 0; col < 8; col++) {
        var px = (col + 0.5) * 12.5 - 50;
        var pixDist = Math.hypot(px, py);
        var rBound = sampleRadiusAtAngle(radii, Math.atan2(py, px));
        var intensity = clamp(0.5 + (rBound - pixDist) / 5.5, 0, 1);
        if (collapseMix > 0) {
          intensity = intensity * (1 - collapseMix) + (0.70 * Math.exp(-(pixDist * pixDist) / 968)) * collapseMix;
        }
        if (holeSeverity > 0) {
          var hash = 0.5 + 0.5 * Math.sin(row * 12.9898 + col * 78.233 + x * 19.1 + y * 31.7);
          var speckle = hash > 0.55 ? (hash - 0.55) * 1.9 : hash * 0.25;
          intensity = clamp(intensity * (1 - 0.75 * holeSeverity) + speckle * holeSeverity, 0, 1);
        }
        grid8x8[row * 8 + col] = Number(intensity.toFixed(4));
      }
    }

    var r2 = x * x + y * y;
    var priorDensity = INV_TWO_PI * Math.exp(-0.5 * r2);
    var qualityScore = mode === 'ae'
      ? (isHole ? 0.24 * Math.exp(-(minDist - 0.75) * 1.8) : 0.95 * Math.exp(-minD2 / 0.85))
      : Math.max(Math.exp(-minD2 / 2.4) * 0.96, 0.72 * Math.exp(-r2 / 7.5) + 0.28 * Math.exp(-minD2 / 2.4)) * (1 - 0.45 * collapseMix);

    return {
      svgPath: svgPath,
      innerPath: innerPath,
      grid8x8: grid8x8,
      weights: weights,
      nearestId: nearestId,
      priorDensity: priorDensity,
      qualityScore: clamp(qualityScore, 0, 1),
      isHole: isHole
    };
  }

  function encodeShape(shapeId, opts) {
    var o = opts || {};
    var mode = o.mode === 'ae' ? 'ae' : 'vae';
    var beta = clamp(num(o.beta, 1.0), 0, 5);
    var idx = 0;
    for (var i = 0; i < SHAPES.length; i++) {
      if (SHAPES[i].id === shapeId) { idx = i; break; }
    }
    var shape = SHAPES[idx], mu, sigma;
    if (mode === 'ae') {
      mu = [shape.aePos[0], shape.aePos[1]];
      sigma = [0.04, 0.04];
    } else if (beta <= 1.0) {
      var muScale = 1.25 - 0.25 * beta;
      mu = [shape.mu[0] * muScale, shape.mu[1] * muScale];
      sigma = [0.08 + (shape.sigma[0] - 0.08) * beta, 0.08 + (shape.sigma[1] - 0.08) * beta];
    } else {
      var decay = 1 / (1 + Math.pow((beta - 1) / 1.15, 3.0));
      mu = [shape.mu[0] * decay, shape.mu[1] * decay];
      sigma = [1 - decay * (1 - shape.sigma[0]), 1 - decay * (1 - shape.sigma[1])];
    }

    var hiddenActivations = new Array(6);
    var modeShift = mode === 'ae' ? 0.85 : 0.0;
    for (var h = 0; h < 6; h++) {
      var act = 0.52 + 0.34 * Math.sin((idx + 1) * 1.47 + h * 1.93 + modeShift) + 0.10 * Math.cos((h + 1) * (mu[0] - mu[1]));
      hiddenActivations[h] = Number(clamp(act, 0.08, 0.96).toFixed(3));
    }
    return {
      shape: shape,
      mu: mu,
      sigma: sigma,
      logVar: [Math.log(sigma[0] * sigma[0]), Math.log(sigma[1] * sigma[1])],
      hiddenActivations: hiddenActivations
    };
  }

  function sampleNormal() {
    var u1 = Math.random();
    while (u1 <= 1e-12) u1 = Math.random();
    return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(TWO_PI * Math.random());
  }

  function sampleLatent(mu, sigma, epsOverride) {
    var m0 = Array.isArray(mu) ? clamp(num(mu[0], 0), -MAX_ABS, MAX_ABS) : clamp(num(mu, 0), -MAX_ABS, MAX_ABS);
    var m1 = Array.isArray(mu) ? clamp(num(mu[1], 0), -MAX_ABS, MAX_ABS) : 0;
    var s0 = Array.isArray(sigma) ? clamp(num(sigma[0], 1), 0, MAX_ABS) : clamp(num(sigma, 1), 0, MAX_ABS);
    var s1 = Array.isArray(sigma) ? clamp(num(sigma[1], 1), 0, MAX_ABS) : 0;
    var hasOverride = Array.isArray(epsOverride) && epsOverride.length >= 2 && typeof epsOverride[0] === 'number' && isFinite(epsOverride[0]) && typeof epsOverride[1] === 'number' && isFinite(epsOverride[1]);
    var e1 = hasOverride ? clamp(epsOverride[0], -MAX_ABS, MAX_ABS) : sampleNormal();
    var e2 = hasOverride ? clamp(epsOverride[1], -MAX_ABS, MAX_ABS) : sampleNormal();
    return { z: [m0 + s0 * e1, m1 + s1 * e2], eps: [e1, e2] };
  }

  function kl1D(mu, sigma) {
    var s = clamp(num(sigma, 1), 1e-4, MAX_ABS), m = clamp(num(mu, 0), -MAX_ABS, MAX_ABS), s2 = s * s;
    return Math.max(0, 0.5 * (m * m + s2 - Math.log(s2) - 1));
  }

  function kl2D(mu, sigma) {
    var m0 = Array.isArray(mu) ? mu[0] : 0, m1 = Array.isArray(mu) ? mu[1] : 0;
    var s0 = Array.isArray(sigma) ? sigma[0] : sigma, s1 = Array.isArray(sigma) ? sigma[1] : sigma;
    return kl1D(m0, s0) + kl1D(m1, s1);
  }

  function gaussianPdf1D(x, mu, sigma) {
    var s = clamp(num(sigma, 1), 1e-4, MAX_ABS), z = (clamp(num(x, 0), -MAX_ABS, MAX_ABS) - clamp(num(mu, 0), -MAX_ABS, MAX_ABS)) / s;
    return Math.exp(-0.5 * z * z) * INV_SQRT_TWO_PI / s;
  }

  function reparamGradients(mu, sigma, eps, targetZ) {
    var m = clamp(num(mu, 0), -MAX_ABS, MAX_ABS), s = clamp(num(sigma, 1), 1e-4, MAX_ABS);
    var e = clamp(num(eps, 0), -MAX_ABS, MAX_ABS), tgt = clamp(num(targetZ, 0.6), -MAX_ABS, MAX_ABS);
    var z = m + s * e, dRecon_dz = z - tgt, dKL_dmu = m, dKL_dsigma = s - 1 / s;
    return {
      z: z,
      targetZ: tgt,
      dz_dmu: 1,
      dz_dsigma: e,
      dRecon_dz: dRecon_dz,
      dKL_dmu: dKL_dmu,
      dKL_dsigma: dKL_dsigma,
      dTotal_dmu: dRecon_dz + dKL_dmu,
      dTotal_dsigma: dRecon_dz * e + dKL_dsigma
    };
  }

  function computeElboMetrics(mu, sigma, beta) {
    var b = clamp(num(beta, 1.0), 0, 5);
    var is2D = Array.isArray(mu);
    var s0 = Array.isArray(sigma) ? clamp(num(sigma[0], 1), 1e-4, MAX_ABS) : clamp(num(sigma, 1), 1e-4, MAX_ABS);
    var s1 = Array.isArray(sigma) ? clamp(num(sigma[1], 1), 1e-4, MAX_ABS) : s0;
    var klLoss = is2D ? kl2D(mu, [s0, s1]) : kl1D(mu, s0);
    var sAvg = is2D ? 0.5 * (s0 + s1) : s0;
    var m0 = is2D ? clamp(num(mu[0], 0), -MAX_ABS, MAX_ABS) : clamp(num(mu, 0), -MAX_ABS, MAX_ABS);
    var m1 = is2D ? clamp(num(mu[1], 0), -MAX_ABS, MAX_ABS) : 0;
    var muMag2 = is2D ? 0.5 * (m0 * m0 + m1 * m1) : m0 * m0;
    var collapsePenalty = b > 2.4 ? 0.55 * (1 - Math.exp(-(b - 2.4) * 0.9)) : 0;
    var reconLoss = 0.08 + 0.72 * sAvg * sAvg + 0.48 * Math.exp(-muMag2 / 0.55) + collapsePenalty;
    var weightedKl = b * klLoss;

    var regime, regimeLabel, regimeHint;
    if (b < 0.35 || sAvg < 0.2) {
      regime = 'memorizing';
      regimeLabel = 'Memorizing (AE-like)';
      regimeHint = 'Weak KL penalty lets variances shrink and clusters isolate — crisp reconstructions, but dead-zone holes appear between codes.';
    } else if (b >= 2.6 || (klLoss < 0.06 && sAvg > 0.82)) {
      regime = 'collapsing';
      regimeLabel = 'Posterior Collapse';
      regimeHint = 'KL dominates: q(z|x) collapses onto N(0, I), erasing input identity and blurring reconstructions.';
    } else {
      regime = 'balanced';
      regimeLabel = 'Balanced VAE';
      regimeHint = 'Reconstruction accuracy and prior regularization stay in equilibrium — smooth, continuous latent space.';
    }
    return {
      reconLoss: reconLoss,
      klLoss: klLoss,
      weightedKl: weightedKl,
      totalLoss: reconLoss + weightedKl,
      regime: regime,
      regimeLabel: regimeLabel,
      regimeHint: regimeHint
    };
  }

  function interpolateLatent(zA, zB, steps, mode, beta) {
    var n = clamp(Math.floor(num(steps, 7)), 2, 1000);
    var m = mode === 'ae' ? 'ae' : 'vae';
    var b = clamp(num(beta, 1.0), 0, 5);
    var a0 = Array.isArray(zA) ? clamp(num(zA[0], 0), -MAX_ABS, MAX_ABS) : 0;
    var a1 = Array.isArray(zA) ? clamp(num(zA[1], 0), -MAX_ABS, MAX_ABS) : 0;
    var b0 = Array.isArray(zB) ? clamp(num(zB[0], 0), -MAX_ABS, MAX_ABS) : 0;
    var b1 = Array.isArray(zB) ? clamp(num(zB[1], 0), -MAX_ABS, MAX_ABS) : 0;
    var out = new Array(n);
    for (var i = 0; i < n; i++) {
      var t = i / (n - 1);
      var z1 = a0 + (b0 - a0) * t, z2 = a1 + (b1 - a1) * t;
      out[i] = { t: t, z: [z1, z2], decoded: decodeLatent(z1, z2, { mode: m, beta: b }) };
    }
    return out;
  }

  function evalTrainingStep(ep, beta) {
    var prog = (1 - Math.exp(-ep / 26)) / (1 - Math.exp(-100 / 26));
    var clusters = new Array(SHAPES.length), reconSum = 0, klSum = 0;
    for (var i = 0; i < SHAPES.length; i++) {
      var s = SHAPES[i], init = INIT_CLUSTERS[i], tgtMu, tgtSig;
      if (beta <= 1.0) {
        var spread = 1.75 - 0.75 * beta;
        var drift = i === 4 ? [0.45 * (1 - beta), -0.35 * (1 - beta)] : [0, 0];
        tgtMu = [s.mu[0] * spread + drift[0], s.mu[1] * spread + drift[1]];
        tgtSig = [0.06 + (s.sigma[0] - 0.06) * beta, 0.06 + (s.sigma[1] - 0.06) * beta];
      } else {
        var decay = 1 / (1 + Math.pow((beta - 1) / 1.05, 3.0));
        tgtMu = [s.mu[0] * decay, s.mu[1] * decay];
        tgtSig = [1 - decay * (1 - s.sigma[0]), 1 - decay * (1 - s.sigma[1])];
      }
      var wobble = Math.sin(ep * 0.14 + i * 1.3) * (1 - prog) * 0.12;
      var mu = [init.mu[0] + (tgtMu[0] - init.mu[0]) * prog + wobble, init.mu[1] + (tgtMu[1] - init.mu[1]) * prog - wobble * 0.8];
      var sigma = [init.sigma[0] + (tgtSig[0] - init.sigma[0]) * prog, init.sigma[1] + (tgtSig[1] - init.sigma[1]) * prog];
      var sAvg = 0.5 * (sigma[0] + sigma[1]), muNorm2 = 0.5 * (mu[0] * mu[0] + mu[1] * mu[1]), kl = kl2D(mu, sigma);
      clusters[i] = {
        id: s.id,
        name: s.name,
        colorVar: s.colorVar,
        fallbackColor: s.fallbackColor,
        mu: mu,
        sigma: sigma,
        reconForce: clamp(0.22 + 0.65 * sAvg + 0.45 * Math.exp(-muNorm2 / 0.6), 0, 2.5),
        klForce: beta * clamp(0.45 * muNorm2 + Math.abs(sAvg - 1), 0, 3.0)
      };
      reconSum += computeElboMetrics(mu, sigma, beta).reconLoss + 2.0 * Math.exp(-ep / 18);
      klSum += kl;
    }
    var reconLoss = reconSum / SHAPES.length, klLoss = klSum / SHAPES.length;
    return { epoch: ep, clusters: clusters, reconLoss: reconLoss, klLoss: klLoss, totalLoss: reconLoss + beta * klLoss };
  }

  function simulateTrainingEpoch(epoch, beta) {
    var ep = clamp(Math.round(num(epoch, 0)), 0, 100);
    var b = clamp(num(beta, 1.0), 0, 5);
    var history = [];
    for (var e = 0; e <= ep; e += 2) {
      var st = evalTrainingStep(e, b);
      history.push({ epoch: e, recon: st.reconLoss, kl: st.klLoss, total: st.totalLoss });
    }
    var cur = evalTrainingStep(ep, b);
    if (ep % 2 !== 0) history.push({ epoch: ep, recon: cur.reconLoss, kl: cur.klLoss, total: cur.totalLoss });
    return { epoch: ep, clusters: cur.clusters, reconLoss: cur.reconLoss, klLoss: cur.klLoss, totalLoss: cur.totalLoss, history: history };
  }

  return {
    SHAPES: SHAPES,
    decodeLatent: decodeLatent,
    encodeShape: encodeShape,
    sampleNormal: sampleNormal,
    sampleLatent: sampleLatent,
    kl1D: kl1D,
    kl2D: kl2D,
    gaussianPdf1D: gaussianPdf1D,
    reparamGradients: reparamGradients,
    computeElboMetrics: computeElboMetrics,
    interpolateLatent: interpolateLatent,
    simulateTrainingEpoch: simulateTrainingEpoch
  };
});
