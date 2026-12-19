(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root);
  else root.SVGPipeline = factory(root);
}(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';

  function getMath() {
    if (root && root.VAEMath) return root.VAEMath;
    if (typeof window !== 'undefined' && window.VAEMath) return window.VAEMath;
    if (typeof require === 'function') return require('./vae-math.js');
    throw new Error('SVGPipeline requires window.VAEMath.');
  }

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function fmt(n, d) { var v = Math.abs(n) < 1e-9 ? 0 : n; return (v < 0 ? '-' : '') + Math.abs(v).toFixed(d == null ? 2 : d); }
  function fmtS(n, d) { var v = Math.abs(n) < 1e-9 ? 0 : n; return (v < 0 ? '-' : '+') + Math.abs(v).toFixed(d == null ? 2 : d); }
  function colVar(s) { return 'var(' + s.colorVar + ', ' + s.fallbackColor + ')'; }

  function el(tag, attrs, text) {
    var n = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (!Object.prototype.hasOwnProperty.call(attrs, k) || attrs[k] == null) continue;
      if (k === 'className') n.className = attrs[k];
      else n.setAttribute(k, String(attrs[k]));
    }
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function svgEl(tag, attrs, text) {
    var n = document.createElementNS(NS, tag);
    if (attrs) for (var k in attrs) {
      if (Object.prototype.hasOwnProperty.call(attrs, k) && attrs[k] != null) n.setAttribute(k, String(attrs[k]));
    }
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function cubicPt(p, t) {
    var u = 1 - t, tt = t * t, uu = u * u, uuu = uu * u, ttt = tt * t;
    return [uuu * p[0][0] + 3 * uu * t * p[1][0] + 3 * u * tt * p[2][0] + ttt * p[3][0],
            uuu * p[0][1] + 3 * uu * t * p[1][1] + 3 * u * tt * p[2][1] + ttt * p[3][1]];
  }

  function addMarkers(svg, pairs) {
    var defs = svgEl('defs');
    pairs.forEach(function (pair) {
      var m = svgEl('marker', { id: pair[0], viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto-start-reverse' });
      m.appendChild(svgEl('path', { d: 'M 1 1 L 9 5 L 1 9 z', fill: pair[1] }));
      defs.appendChild(m);
    });
    svg.appendChild(defs);
  }

  function addEdge(parent, list, p0, p1, p2, p3, color, markerId, dashed, meta) {
    var d = 'M ' + p0[0] + ' ' + p0[1] + ' C ' + p1[0] + ' ' + p1[1] + ', ' + p2[0] + ' ' + p2[1] + ', ' + p3[0] + ' ' + p3[1];
    var attrs = { d: d, fill: 'none', stroke: color, 'stroke-width': 1.9, 'stroke-opacity': 0.8, 'marker-end': 'url(#' + markerId + ')' };
    if (dashed) attrs['stroke-dasharray'] = '5 4';
    parent.appendChild(svgEl('path', attrs));
    list.push({ pts: [p0, p1, p2, p3], color: color, meta: meta });
  }

  function renderShapeInto(svgBox, decoded, color, isGrid) {
    while (svgBox.firstChild) svgBox.removeChild(svgBox.firstChild);
    if (isGrid && decoded.grid8x8) {
      for (var r = 0; r < 8; r++) for (var c = 0; c < 8; c++) {
        var v = clamp(decoded.grid8x8[r * 8 + c] || 0, 0, 1);
        svgBox.appendChild(svgEl('rect', { x: 6 + c * 11, y: 6 + r * 11, width: 9.8, height: 9.8, rx: 1.5, fill: color, 'fill-opacity': (0.07 + v * 0.9).toFixed(2) }));
      }
      return;
    }
    svgBox.appendChild(svgEl('path', { d: decoded.svgPath, fill: color, 'fill-opacity': 0.24, stroke: color, 'stroke-width': 3, 'stroke-linejoin': 'round' }));
    if (decoded.innerPath) svgBox.appendChild(svgEl('path', { d: decoded.innerPath, fill: 'none', stroke: color, 'stroke-width': 1.8, 'stroke-opacity': 0.75 }));
  }

  var SUB_STYLE = 'font-size:0.75rem;line-height:0;vertical-align:-0.2em;';
  var SUP_STYLE = 'font-size:0.75rem;line-height:0;vertical-align:0.35em;';

  function appendRich(parent, parts) {
    if (typeof parts === 'string') { parent.appendChild(document.createTextNode(parts)); return parent; }
    parts.forEach(function (part) {
      if (typeof part === 'string') parent.appendChild(document.createTextNode(part));
      else if (part && part.sub) parent.appendChild(el('sub', { style: SUB_STYLE }, part.sub));
      else if (part && part.sup) parent.appendChild(el('sup', { style: SUP_STYLE }, part.sup));
    });
    return parent;
  }

  function appendSvgRich(textEl, parts) {
    if (typeof parts === 'string') { textEl.textContent = parts; return textEl; }
    parts.forEach(function (part) {
      if (typeof part === 'string') textEl.appendChild(document.createTextNode(part));
      else if (part && part.sub) {
        textEl.appendChild(svgEl('tspan', { dy: 2.5 }, part.sub));
        textEl.appendChild(svgEl('tspan', { dy: -2.5 }, '\u200B'));
      }
    });
    return textEl;
  }

  function segStyle(active, accent) {
    var bg = accent || 'var(--primary, #2563eb)';
    return active
      ? 'background:' + bg + ';color:var(--primary-foreground, #ffffff);border-color:' + bg + ';font-size:12px;'
      : 'background:var(--card, #ffffff);color:var(--foreground, #1c1917);border-color:var(--border, #d6d3d1);font-size:12px;';
  }

  function shapeBtnStyle(active, accent) {
    return active
      ? 'background:var(--secondary, #f4f2ec);background:color-mix(in srgb, ' + accent + ' 15%, var(--card, #ffffff));color:var(--foreground, #1c1917);border-color:' + accent + ';box-shadow:inset 0 0 0 1px ' + accent + ';font-size:12px;font-weight:600;'
      : 'background:var(--card, #ffffff);color:var(--foreground, #1c1917);border-color:var(--border, #d6d3d1);font-size:12px;';
  }

  function makeSegPair(idA, labelA, idB, labelB, ariaLabel) {
    var wrap = el('div', {
      className: 'inline-flex flex-wrap rounded-lg border p-0.5 gap-0.5',
      style: 'background:var(--secondary, #f4f2ec);border-color:var(--border, #d6d3d1);',
      role: 'group', 'aria-label': ariaLabel
    });
    var a = el('button', { id: idA, type: 'button', className: 'px-2.5 py-1 rounded-md border font-medium cursor-pointer' }, labelA);
    var b = el('button', { id: idB, type: 'button', className: 'px-2.5 py-1 rounded-md border font-medium cursor-pointer' }, labelB);
    wrap.appendChild(a); wrap.appendChild(b);
    return { wrap: wrap, a: a, b: b };
  }

  function drawSvgCard(parent, x, y, w, h, title, line1, line2, stroke, sw, dashed, valCol) {
    var rect = svgEl('rect', { x: x, y: y, width: w, height: h, rx: 10, fill: 'var(--card, #ffffff)', stroke: stroke, 'stroke-width': sw || 1.6 });
    if (dashed) rect.setAttribute('stroke-dasharray', '6 4');
    parent.appendChild(rect);
    var cx = x + w / 2;
    var tEl = svgEl('text', { x: cx, y: y + 23, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 700, fill: 'var(--foreground, #1c1917)' });
    parent.appendChild(appendSvgRich(tEl, title));
    if (line1) {
      var l1 = svgEl('text', { x: cx, y: y + (line2 ? 46 : 44), 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 600, style: 'font-variant-numeric:tabular-nums;', fill: valCol || stroke });
      parent.appendChild(appendSvgRich(l1, line1));
    }
    if (line2) {
      var l2 = svgEl('text', { x: cx, y: y + 69, 'text-anchor': 'middle', 'font-size': 12, style: 'font-variant-numeric:tabular-nums;', fill: 'var(--muted-foreground, #57534e)' });
      parent.appendChild(appendSvgRich(l2, line2));
    }
  }

  function drawMiniBellCurve(parent, M, cx, baseY, w, h, sigmaAvg, color) {
    var x0 = cx - w / 2, x1 = cx + w / 2, spread = clamp(sigmaAvg / 0.42, 0.58, 1.7), pts = [];
    var peakRef = M.gaussianPdf1D(0, 0, 1.0);
    for (var i = 0; i <= 36; i++) {
      var u = -2.6 + (i / 36) * 5.2;
      var px = x0 + (i / 36) * w;
      var py = baseY - Math.min(1.06, M.gaussianPdf1D(u, 0, spread) / peakRef) * h;
      pts.push(px.toFixed(1) + ' ' + py.toFixed(1));
    }
    var ld = 'M ' + pts.join(' L ');
    var peakY = baseY - Math.min(1.06, M.gaussianPdf1D(0, 0, spread) / peakRef) * h;
    var sigPx = Math.min(w * 0.44, (spread / 2.6) * (w / 2));
    parent.appendChild(svgEl('path', { d: ld + ' L ' + x1 + ' ' + baseY + ' L ' + x0 + ' ' + baseY + ' Z', fill: color, 'fill-opacity': 0.16 }));
    parent.appendChild(svgEl('path', { d: ld, fill: 'none', stroke: color, 'stroke-width': 1.7 }));
    parent.appendChild(svgEl('line', { x1: x0, y1: baseY, x2: x1, y2: baseY, stroke: 'var(--border, #d6d3d1)', 'stroke-width': 1.2 }));
    parent.appendChild(svgEl('line', { x1: (cx - sigPx).toFixed(1), y1: baseY, x2: (cx + sigPx).toFixed(1), y2: baseY, stroke: 'var(--accent, #0891b2)', 'stroke-width': 2.2 }));
    parent.appendChild(svgEl('line', { x1: cx, y1: peakY.toFixed(1), x2: cx, y2: baseY, stroke: color, 'stroke-width': 1.2, 'stroke-dasharray': '2 2', 'stroke-opacity': 0.75 }));
    parent.appendChild(svgEl('circle', { cx: cx, cy: baseY, r: 2.6, fill: color }));
  }

  function drawMiniPointCue(parent, cx, baseY, w, h, color) {
    var x0 = cx - w / 2, x1 = cx + w / 2;
    parent.appendChild(svgEl('line', { x1: x0, y1: baseY, x2: x1, y2: baseY, stroke: 'var(--border, #d6d3d1)', 'stroke-width': 1.4 }));
    parent.appendChild(svgEl('line', { x1: x0, y1: baseY - 3, x2: x0, y2: baseY + 3, stroke: 'var(--muted-foreground, #78716c)', 'stroke-width': 1.2 }));
    parent.appendChild(svgEl('line', { x1: x1, y1: baseY - 3, x2: x1, y2: baseY + 3, stroke: 'var(--muted-foreground, #78716c)', 'stroke-width': 1.2 }));
    parent.appendChild(svgEl('line', { x1: cx, y1: baseY - h, x2: cx, y2: baseY, stroke: color, 'stroke-width': 1.8, 'stroke-dasharray': '2 2', 'stroke-opacity': 0.8 }));
    parent.appendChild(svgEl('circle', { cx: cx, cy: baseY, r: 4.8, fill: color, stroke: 'var(--card, #ffffff)', 'stroke-width': 1.6 }));
  }

  function runPulseAnim(st, getLayer, edges, dur, stepFn) {
    if (st.animRaf && typeof cancelAnimationFrame === 'function') { cancelAnimationFrame(st.animRaf); st.animRaf = null; }
    if (typeof requestAnimationFrame !== 'function') return;
    var t0 = performance.now();
    function frame(now) {
      var p = (now - t0) / dur, layer = getLayer();
      if (!layer || !layer.parentNode) { st.animRaf = null; return; }
      while (layer.firstChild) layer.removeChild(layer.firstChild);
      if (p >= 1) { st.animRaf = null; return; }
      edges.forEach(function (edge) { stepFn(layer, edge, p); });
      st.animRaf = requestAnimationFrame(frame);
    }
    st.animRaf = requestAnimationFrame(frame);
  }

  // =========================================================================
  // 1. mountArchitectureDiagram(containerEl, callbacks)
  // =========================================================================
  function mountArchitectureDiagram(containerEl, callbacks) {
    if (!containerEl) return { setShape: function () {}, setMode: function () {}, resample: function () {}, reset: function () {}, destroy: function () {} };
    var M = getMath(), cb = callbacks || {};
    var st = { shapeId: M.SHAPES[0].id, mode: 'vae', outputView: 'vector', stage: 'bottleneck', eps: [0.42, -0.35], animRaf: null };
    var STAGES = {
      input: { name: ['1. Input Shape x'], math: ['x ∈ ℝ⁶⁴ (contour / 8×8 grid)'], vae: 'Feeds the selected canonical shape into the neural encoder.', ae: 'Feeds the target shape directly into the deterministic encoder.' },
      encoder: { name: ['2. Encoder q', { sub: 'φ' }, '(z | x)'], math: ['h = σ(W₁x + b₁) → (μ, log σ²)'], vae: 'Maps x through 6 hidden activations into Gaussian mean μ and log-variance log σ².', ae: 'Compresses x deterministically through 6 hidden activations into a single point z.' },
      bottleneck: { name: ['3. Latent Bottleneck'], math: ['μ = (μ₁, μ₂),  σ = exp(½ log σ²)'], vae: 'Defines a continuous Gaussian cloud N(μ, diag(σ²)) so nearby shape codes overlap.', ae: 'Stores an isolated point code z = aePos with zero variance and no KL regularization.' },
      sampling: { name: ['4. Reparameterized Sampling'], math: ['z = μ + σ ⊙ ε,   ε ~ N(0, I)'], vae: 'Injects external standard normal noise ε to sample z = μ + σ ⊙ ε while staying differentiable.', ae: 'Bypassed in Plain AE: deterministic z feeds the decoder directly with no ε noise.' },
      decoder: { name: ['5. Decoder p', { sub: 'θ' }, '(x | z)'], math: ['x̂ = p', { sub: 'θ' }, '(x | z)'], vae: 'Reconstructs x̂ from any latent sample z across the smooth overlapping manifold.', ae: 'Memorizes narrow point-to-shape mappings; codes in gaps between clusters break down.' },
      output: { name: ['6. Reconstruction x̂'], math: ['x̂ ~ p', { sub: 'θ' }, '(x | μ + σ ⊙ ε)'], vae: 'Outputs the live decoded shape (vector or 8×8 pixel grid); fresh ε yields valid variations.', ae: 'Produces crisp copies near trained points, or fragmented dead-zone artifacts elsewhere.' },
      loss: { name: ['7. ELBO Training Objective'], math: ['L = Recon(x, x̂) + D', { sub: 'KL' }, '(q', { sub: 'φ' }, '(z|x) ‖ N(0, I))'], vae: 'Balances reconstruction fidelity against KL regularization pulling posteriors toward N(0, I).', ae: 'Minimizes reconstruction error only; without KL penalty, latent clusters drift apart.' }
    };

    containerEl.innerHTML = '';
    var wrap = el('div', { className: 'space-y-3', style: 'color:var(--foreground, #1c1917);' });
    var ctrlRow = el('div', { className: 'flex flex-wrap items-center justify-between gap-2' });
    var shapeGroup = el('div', { className: 'flex flex-wrap items-center gap-1.5', role: 'group', 'aria-label': 'Input shape selector' });
    var shapeBtns = {};
    M.SHAPES.forEach(function (s) {
      var b = el('button', { id: 'arch-shape-' + s.id, type: 'button', className: 'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border font-medium cursor-pointer' });
      var mini = svgEl('svg', { viewBox: '0 0 100 100', width: 18, height: 18, 'aria-hidden': 'true' });
      renderShapeInto(mini, M.decodeLatent(s.mu[0], s.mu[1], { mode: 'vae', beta: 1.0 }), colVar(s), false);
      b.appendChild(mini); b.appendChild(el('span', { style: 'font-size:12px;' }, s.name));
      b.addEventListener('click', function () { st.shapeId = s.id; if (cb.onShapeChange) cb.onShapeChange(s.id); render(); pulse(); });
      shapeBtns[s.id] = b; shapeGroup.appendChild(b);
    });

    var rightCtrl = el('div', { className: 'flex flex-wrap items-center gap-2' });
    var modeSeg = makeSegPair('arch-mode-vae', 'VAE (Probabilistic)', 'arch-mode-ae', 'Plain AE (Deterministic)', 'Architecture mode');
    var btnResample = el('button', { id: 'arch-resample-btn', type: 'button', className: 'px-3 py-1.5 rounded-lg border font-medium cursor-pointer', style: segStyle(false) }, 'Sample Again (New ε)');
    var btnOutToggle = el('button', { id: 'arch-output-toggle', type: 'button', className: 'px-3 py-1.5 rounded-lg border font-medium cursor-pointer', style: segStyle(false) }, 'Output: Vector');
    rightCtrl.appendChild(modeSeg.wrap); rightCtrl.appendChild(btnResample); rightCtrl.appendChild(btnOutToggle);
    ctrlRow.appendChild(shapeGroup); ctrlRow.appendChild(rightCtrl);
    wrap.appendChild(ctrlRow);

    var svgBox = el('div', { className: 'rounded-xl border svg-scroll-frame', style: 'background:var(--content, #faf9f5);border-color:var(--card-border, #e5e2da);' });
    var svg = svgEl('svg', { id: 'arch-svg', viewBox: '0 0 920 340', width: '100%', style: 'display:block;height:auto;', role: 'img', 'aria-label': 'VAE Encoder Bottleneck Decoder Pipeline' });
    addMarkers(svg, [['arch-arr', 'var(--muted-foreground, #78716c)'], ['arch-arr-acc', 'var(--accent, #0891b2)']]);
    svgBox.appendChild(svg);
    wrap.appendChild(svgBox);

    var inspector = el('div', { id: 'arch-stage-inspector', className: 'rounded-xl border p-3.5 grid grid-cols-1 md:grid-cols-12 gap-3 items-start', style: 'background:var(--card, #ffffff);border-color:var(--card-border, #e5e2da);font-size:13px;' });
    wrap.appendChild(inspector);
    containerEl.appendChild(wrap);

    var pulseLayer = null, edges = [];

    function stageGroup(id, key, label) {
      var g = svgEl('g', { id: id, 'data-stage': key, tabindex: 0, role: 'button', 'aria-label': label, style: 'cursor:pointer;' });
      g.addEventListener('click', function () { st.stage = key; render(); });
      g.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); st.stage = key; render(); } });
      return g;
    }

    function render() {
      var focusedId = (typeof document !== 'undefined' && document.activeElement && document.activeElement.id && document.activeElement.id.indexOf('arch-stage-') === 0) ? document.activeElement.id : null;
      var enc = M.encodeShape(st.shapeId, { mode: st.mode, beta: 1.0 }), s = enc.shape, sCol = colVar(s), isVae = st.mode === 'vae';
      var z = isVae ? M.sampleLatent(enc.mu, enc.sigma, st.eps).z : [enc.mu[0], enc.mu[1]];
      var inDec = M.decodeLatent(s.mu[0], s.mu[1], { mode: 'vae', beta: 1.0 });
      var outDec = M.decodeLatent(z[0], z[1], { mode: st.mode, beta: 1.0 });
      var outShape = M.SHAPES.filter(function (x) { return x.id === outDec.nearestId; })[0] || s;
      var klVal = isVae ? M.kl2D(enc.mu, enc.sigma) : 0, isGrid = st.outputView === 'grid';

      M.SHAPES.forEach(function (x) {
        var active = x.id === st.shapeId;
        shapeBtns[x.id].setAttribute('aria-pressed', String(active));
        shapeBtns[x.id].setAttribute('style', shapeBtnStyle(active, colVar(x)));
      });
      modeSeg.a.setAttribute('aria-pressed', String(isVae)); modeSeg.a.setAttribute('style', segStyle(isVae));
      modeSeg.b.setAttribute('aria-pressed', String(!isVae)); modeSeg.b.setAttribute('style', segStyle(!isVae));

      btnResample.disabled = !isVae;
      btnResample.setAttribute('aria-disabled', String(!isVae));
      if (isVae) {
        btnResample.textContent = 'Sample Again (New ε)';
        btnResample.className = 'px-3 py-1.5 rounded-lg border font-medium cursor-pointer';
        btnResample.setAttribute('style', segStyle(false));
      } else {
        btnResample.textContent = 'Sample Disabled (Plain AE)';
        btnResample.className = 'px-3 py-1.5 rounded-lg border font-medium';
        btnResample.setAttribute('style', 'background:var(--secondary, #f4f2ec);color:var(--muted-foreground, #57534e);border-color:var(--border, #d6d3d1);font-size:12px;opacity:0.55;cursor:not-allowed;');
      }

      btnOutToggle.textContent = isGrid ? 'Output: 8×8 Grid' : 'Output: Vector';
      btnOutToggle.setAttribute('aria-pressed', String(isGrid));

      var defs = svg.querySelector('defs');
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      if (defs) svg.appendChild(defs);
      var edgeG = svgEl('g', { id: 'arch-edges' }); svg.appendChild(edgeG); edges = [];
      var stCol = function (k) { return st.stage === k ? 'var(--primary, #2563eb)' : 'var(--border, #d6d3d1)'; };
      var stW = function (k) { return st.stage === k ? 2.4 : 1.4; };

      addEdge(edgeG, edges, [130, 150], [142, 150], [150, 150], [162, 150], sCol, 'arch-arr', false, 0);
      if (isVae) {
        addEdge(edgeG, edges, [300, 125], [320, 125], [322, 95], [342, 95], 'var(--muted-foreground, #78716c)', 'arch-arr', false, 1);
        addEdge(edgeG, edges, [300, 175], [320, 175], [322, 197], [342, 197], 'var(--muted-foreground, #78716c)', 'arch-arr', false, 1);
        addEdge(edgeG, edges, [504, 95], [516, 95], [518, 134], [530, 134], 'var(--muted-foreground, #78716c)', 'arch-arr', false, 2);
        addEdge(edgeG, edges, [504, 197], [516, 197], [518, 166], [530, 166], 'var(--muted-foreground, #78716c)', 'arch-arr', false, 2);
        addEdge(edgeG, edges, [582, 70], [582, 86], [582, 92], [582, 108], 'var(--accent, #0891b2)', 'arch-arr-acc', true, 2);
        addEdge(edgeG, edges, [634, 150], [642, 150], [646, 150], [654, 150], 'var(--primary, #2563eb)', 'arch-arr', false, 3);
      } else {
        addEdge(edgeG, edges, [300, 150], [320, 150], [322, 150], [342, 150], 'var(--muted-foreground, #78716c)', 'arch-arr', false, 1);
        addEdge(edgeG, edges, [504, 150], [516, 150], [522, 150], [534, 150], 'var(--muted-foreground, #78716c)', 'arch-arr', false, 2);
        addEdge(edgeG, edges, [630, 150], [640, 150], [646, 150], [654, 150], 'var(--primary, #2563eb)', 'arch-arr', false, 3);
      }
      addEdge(edgeG, edges, [778, 150], [786, 150], [790, 150], [798, 150], colVar(outShape), 'arch-arr', false, 4);

      function drawShapeCard(id, key, label, x, w, title, sub, dec, col, err) {
        var g = stageGroup(id, key, label), cx = x + w / 2;
        g.appendChild(svgEl('rect', { x: x, y: 72, width: w, height: 156, rx: 10, fill: 'var(--card, #ffffff)', stroke: err ? 'var(--error, #dc2626)' : stCol(key), 'stroke-width': stW(key) }));
        g.appendChild(svgEl('text', { x: cx, y: 94, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 700, fill: 'var(--foreground, #1c1917)' }, title));
        var box = svgEl('svg', { x: x + (w - 80) / 2, y: 106, width: 80, height: 80, viewBox: '0 0 100 100' });
        renderShapeInto(box, dec, col, isGrid); g.appendChild(box);
        g.appendChild(svgEl('text', { x: cx, y: 212, 'text-anchor': 'middle', 'font-size': 12, style: 'font-variant-numeric:tabular-nums;', fill: err ? 'var(--error, #dc2626)' : 'var(--muted-foreground, #57534e)' }, sub));
        svg.appendChild(g);
      }
      drawShapeCard('arch-stage-input', 'input', 'Inspect Input stage', 22, 108, 'Input x', s.name, inDec, sCol, false);

      function drawNet(id, key, label, x, w, titleParts, sub, acts, flip) {
        var g = stageGroup(id, key, label), c1 = x + w * 0.30, c2 = x + w * 0.70, ys = [122, 160, 198];
        g.appendChild(svgEl('rect', { x: x, y: 52, width: w, height: 190, rx: 10, fill: 'var(--card, #ffffff)', stroke: stCol(key), 'stroke-width': stW(key) }));
        var tEl = svgEl('text', { x: x + w / 2, y: 74, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 700, fill: 'var(--foreground, #1c1917)' });
        g.appendChild(appendSvgRich(tEl, titleParts));
        g.appendChild(svgEl('text', { x: x + w / 2, y: 94, 'text-anchor': 'middle', 'font-size': 12, fill: 'var(--muted-foreground, #57534e)' }, sub));
        for (var i = 0; i < 3; i++) for (var j = 0; j < 3; j++) g.appendChild(svgEl('line', { x1: c1, y1: ys[i], x2: c2, y2: ys[j], stroke: 'var(--border, #d6d3d1)', 'stroke-width': 1.2, 'stroke-opacity': 0.8 }));
        for (var k = 0; k < 6; k++) {
          var a = clamp(acts[flip ? 5 - k : k] || 0.5, 0.1, 1);
          g.appendChild(svgEl('circle', { cx: k < 3 ? c1 : c2, cy: ys[k % 3], r: 11, fill: sCol, 'fill-opacity': (0.18 + a * 0.74).toFixed(2), stroke: sCol, 'stroke-width': 1.5 }));
        }
        g.appendChild(svgEl('text', { x: x + w / 2, y: 229, 'text-anchor': 'middle', 'font-size': 12, fill: 'var(--muted-foreground, #57534e)' }, '6 neural nodes'));
        svg.appendChild(g);
      }
      drawNet('arch-stage-encoder', 'encoder', 'Inspect Encoder stage', 162, 138, ['Encoder q', { sub: 'φ' }, '(z|x)'], 'Feature layers', enc.hiddenActivations, false);

      var gBot = stageGroup('arch-stage-bottleneck', 'bottleneck', 'Inspect Bottleneck stage');
      if (st.stage === 'bottleneck') gBot.appendChild(svgEl('rect', { x: 337, y: 42, width: 172, height: 204, rx: 12, fill: 'none', stroke: 'var(--primary, #2563eb)', 'stroke-width': 2, 'stroke-dasharray': '5 3' }));
      if (isVae) {
        gBot.appendChild(svgEl('rect', { x: 342, y: 48, width: 162, height: 94, rx: 10, fill: 'var(--card, #ffffff)', stroke: stCol('bottleneck'), 'stroke-width': 1.5 }));
        gBot.appendChild(svgEl('text', { x: 423, y: 69, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 700, fill: 'var(--foreground, #1c1917)' }, 'Mean μ = (μ₁, μ₂)'));
        gBot.appendChild(svgEl('text', { x: 423, y: 89, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 600, style: 'font-variant-numeric:tabular-nums;', fill: 'var(--primary, #2563eb)' }, '(' + fmt(enc.mu[0]) + ', ' + fmt(enc.mu[1]) + ')'));
        drawMiniBellCurve(gBot, M, 423, 131, 108, 26, (enc.sigma[0] + enc.sigma[1]) / 2, 'var(--primary, #2563eb)');
        drawSvgCard(gBot, 342, 154, 162, 86, 'Scale σ & log σ²', 'σ=(' + fmt(enc.sigma[0]) + ', ' + fmt(enc.sigma[1]) + ')', 'logσ²=(' + fmt(enc.logVar[0]) + ', ' + fmt(enc.logVar[1]) + ')', stCol('bottleneck'), 1.5, false, 'var(--accent, #0891b2)');
      } else {
        drawSvgCard(gBot, 342, 90, 162, 120, 'Deterministic z', '(' + fmt(enc.mu[0]) + ', ' + fmt(enc.mu[1]) + ')', 'No σ · No ε noise', stCol('bottleneck'), 1.5, false, 'var(--primary, #2563eb)');
        drawMiniPointCue(gBot, 423, 192, 108, 19, 'var(--primary, #2563eb)');
      }
      svg.appendChild(gBot);

      var gSamp = stageGroup('arch-stage-sampling', 'sampling', 'Inspect Sampling stage');
      if (isVae) {
        drawSvgCard(gSamp, 524, 12, 116, 58, 'ε ~ N(0, I)', '(' + fmt(st.eps[0]) + ', ' + fmt(st.eps[1]) + ')', null, 'var(--accent, #0891b2)', 1.5, true, 'var(--foreground, #1c1917)');
        drawSvgCard(gSamp, 530, 108, 104, 84, 'Sample z', 'μ + σ ⊙ ε', '(' + fmt(z[0]) + ', ' + fmt(z[1]) + ')', stCol('sampling'), stW('sampling'), false, 'var(--primary, #2563eb)');
      } else {
        drawSvgCard(gSamp, 534, 118, 96, 64, 'Direct z', 'No ε noise', null, stCol('sampling'), stW('sampling'), true, 'var(--muted-foreground, #57534e)');
      }
      svg.appendChild(gSamp);

      drawNet('arch-stage-decoder', 'decoder', 'Inspect Decoder stage', 654, 124, ['Decoder p', { sub: 'θ' }, '(x|z)'], 'Generative map', enc.hiddenActivations, true);
      drawShapeCard('arch-stage-output', 'output', 'Inspect Output stage', 798, 108, 'Output x̂', outDec.isHole ? 'AE Hole!' : 'Qual ' + Math.round(outDec.qualityScore * 100) + '%', outDec, colVar(outShape), outDec.isHole);

      var gLoss = stageGroup('arch-stage-loss', 'loss', 'Inspect ELBO Loss stage');
      gLoss.appendChild(svgEl('path', { d: 'M 76 228 C 76 300, 210 300, 306 300', fill: 'none', stroke: 'var(--warning, #d97706)', 'stroke-width': 1.8, 'stroke-dasharray': '5 4' }));
      gLoss.appendChild(svgEl('path', { d: 'M 614 300 C 710 300, 852 300, 852 228', fill: 'none', stroke: 'var(--warning, #d97706)', 'stroke-width': 1.8, 'stroke-dasharray': '5 4' }));
      if (isVae) gLoss.appendChild(svgEl('line', { x1: 423, y1: 240, x2: 423, y2: 274, stroke: 'var(--accent, #0891b2)', 'stroke-width': 1.8, 'stroke-dasharray': '4 3' }));
      gLoss.appendChild(svgEl('rect', { x: 306, y: 274, width: 308, height: 52, rx: 10, fill: 'var(--card, #ffffff)', stroke: st.stage === 'loss' ? 'var(--primary, #2563eb)' : 'var(--warning, #d97706)', 'stroke-width': st.stage === 'loss' ? 2.4 : 1.5 }));
      gLoss.appendChild(svgEl('text', { x: 460, y: 295, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, fill: 'var(--foreground, #1c1917)' }, isVae ? 'ELBO: Reconstruction + KL Penalty' : 'Plain AE: Reconstruction Loss Only'));
      var lossLine2 = svgEl('text', { x: 460, y: 314, 'text-anchor': 'middle', 'font-size': 12, style: 'font-variant-numeric:tabular-nums;', fill: 'var(--muted-foreground, #57534e)' });
      appendSvgRich(lossLine2, isVae
        ? ['D', { sub: 'KL' }, ' = ' + fmt(klVal) + ' nats  ·  Nearest: ' + outShape.name]
        : ['No KL penalty  ·  Nearest: ' + outShape.name]);
      gLoss.appendChild(lossLine2);
      svg.appendChild(gLoss);

      pulseLayer = svgEl('g', { id: 'arch-pulse-layer', 'pointer-events': 'none' });
      svg.appendChild(pulseLayer);

      var info = STAGES[st.stage] || STAGES.bottleneck;
      while (inspector.firstChild) inspector.removeChild(inspector.firstChild);
      var left = el('div', { className: 'md:col-span-6 space-y-1.5' });
      var hdr = el('div', { className: 'flex flex-wrap items-center gap-2' });
      var nameEl = el('span', { className: 'font-semibold', style: 'font-size:14px;' });
      hdr.appendChild(appendRich(nameEl, info.name));
      var mathEl = el('code', { className: 'px-2 py-0.5 rounded border', style: 'background:var(--secondary, #f4f2ec);border-color:var(--border, #d6d3d1);font-size:12px;' });
      hdr.appendChild(appendRich(mathEl, info.math));
      left.appendChild(hdr);
      left.appendChild(el('p', { style: 'color:var(--muted-foreground, #57534e);font-size:13px;' }, isVae ? info.vae : info.ae));
      left.appendChild(el('p', { style: 'color:var(--muted-foreground, #57534e);font-size:12px;' }, 'Click any stage in the diagram above to inspect its role and live values.'));

      var right = el('div', { className: 'md:col-span-6 grid grid-cols-2 sm:grid-cols-3 gap-1.5' });
      [
        [['μ'], '(' + fmt(enc.mu[0]) + ', ' + fmt(enc.mu[1]) + ')'],
        [['σ'], isVae ? '(' + fmt(enc.sigma[0]) + ', ' + fmt(enc.sigma[1]) + ')' : '0.00 (Fixed)'],
        [['ε'], isVae ? '(' + fmt(st.eps[0]) + ', ' + fmt(st.eps[1]) + ')' : 'None'],
        [['Sample z'], '(' + fmt(z[0]) + ', ' + fmt(z[1]) + ')'],
        [['D', { sub: 'KL' }], isVae ? fmt(klVal, 3) + ' nats' : '0.000 (Off)'],
        [['Decoded'], outShape.name + ' (' + Math.round(outDec.qualityScore * 100) + '%)']
      ].forEach(function (pair) {
        var chip = el('div', { className: 'rounded-lg border px-2.5 py-1.5', style: 'background:var(--content, #faf9f5);border-color:var(--border, #d6d3d1);' });
        var lbl = el('div', { style: 'color:var(--muted-foreground, #57534e);font-size:12px;' });
        chip.appendChild(appendRich(lbl, pair[0]));
        chip.appendChild(el('div', { className: 'font-semibold tabular-nums', style: 'font-variant-numeric:tabular-nums;font-size:12px;' }, pair[1]));
        right.appendChild(chip);
      });
      inspector.appendChild(left); inspector.appendChild(right);
      if (focusedId) { var fEl = svg.querySelector('#' + focusedId); if (fEl && typeof fEl.focus === 'function') fEl.focus(); }
    }

    function pulse() {
      runPulseAnim(st, function () { return pulseLayer; }, edges, 900, function (layer, edge, p) {
        var t = p * 1.45 - edge.meta * 0.14;
        if (t >= 0 && t <= 1) { var pt = cubicPt(edge.pts, t); layer.appendChild(svgEl('circle', { cx: pt[0].toFixed(1), cy: pt[1].toFixed(1), r: 4.3, fill: edge.color, stroke: 'var(--card, #ffffff)', 'stroke-width': 1.2 })); }
      });
    }

    function stopAnim() {
      if (st.animRaf && typeof cancelAnimationFrame === 'function') { cancelAnimationFrame(st.animRaf); st.animRaf = null; }
    }

    modeSeg.a.addEventListener('click', function () { st.mode = 'vae'; if (cb.onModeChange) cb.onModeChange('vae'); render(); pulse(); });
    modeSeg.b.addEventListener('click', function () { st.mode = 'ae'; if (cb.onModeChange) cb.onModeChange('ae'); render(); pulse(); });
    btnResample.addEventListener('click', function () {
      if (st.mode !== 'vae') return;
      st.eps = [M.sampleNormal(), M.sampleNormal()]; render(); pulse();
    });
    btnOutToggle.addEventListener('click', function () { st.outputView = st.outputView === 'vector' ? 'grid' : 'vector'; render(); });
    render();

    return {
      setShape: function (id) { if (M.SHAPES.some(function (s) { return s.id === id; })) { st.shapeId = id; render(); pulse(); } },
      setMode: function (mode) { if (mode === 'vae' || mode === 'ae') { st.mode = mode; render(); pulse(); } },
      resample: function () { if (st.mode !== 'vae') return; st.eps = [M.sampleNormal(), M.sampleNormal()]; render(); pulse(); },
      reset: function () {
        stopAnim();
        st.shapeId = M.SHAPES[0].id;
        st.mode = 'vae';
        st.outputView = 'vector';
        st.stage = 'bottleneck';
        st.eps = [0.42, -0.35];
        render();
      },
      destroy: function () { stopAnim(); containerEl.innerHTML = ''; }
    };
  }

  // =========================================================================
  // 2. mountReparamDiagram(containerEl)
  // =========================================================================
  function mountReparamDiagram(containerEl) {
    if (!containerEl) return { setParams: function () {}, triggerForward: function () {}, triggerBackward: function () {}, reset: function () {}, destroy: function () {} };
    var M = getMath();
    var st = { mode: 'naive', mu: 0.50, sigma: 0.80, eps: 0.60, lastPass: 'backward', animRaf: null };

    containerEl.innerHTML = '';
    var wrap = el('div', { className: 'space-y-3', style: 'color:var(--foreground, #1c1917);' });
    var topBar = el('div', { className: 'flex flex-wrap items-center justify-between gap-2' });
    var modeSeg = makeSegPair('reparam-mode-naive', 'Naive Stochastic Node', 'reparam-mode-trick', 'Reparameterization Trick', 'Sampling formulation');
    var actWrap = el('div', { className: 'flex flex-wrap items-center gap-2' });
    var btnFwd = el('button', { id: 'reparam-forward-btn', type: 'button', className: 'px-3 py-1.5 rounded-lg border font-medium cursor-pointer', style: segStyle(false) }, 'Run Forward Pass');
    var btnBwd = el('button', { id: 'reparam-backward-btn', type: 'button', className: 'px-3 py-1.5 rounded-lg border font-medium cursor-pointer', style: segStyle(true) }, 'Run Backprop (Gradients)');
    var btnEps = el('button', { id: 'reparam-resample-btn', type: 'button', className: 'px-3 py-1.5 rounded-lg border font-medium cursor-pointer', style: segStyle(false) }, 'Resample ε');
    actWrap.appendChild(btnFwd); actWrap.appendChild(btnBwd); actWrap.appendChild(btnEps);
    topBar.appendChild(modeSeg.wrap); topBar.appendChild(actWrap);
    wrap.appendChild(topBar);

    var sliderRow = el('div', { className: 'grid grid-cols-1 sm:grid-cols-3 gap-2.5' });
    function mkSlider(id, label, min, max, step, val) {
      var box = el('label', { className: 'flex flex-col gap-1 rounded-lg border px-3 py-2', style: 'background:var(--card, #ffffff);border-color:var(--border, #d6d3d1);' });
      var hdr = el('div', { className: 'flex items-center justify-between' });
      hdr.appendChild(el('span', { className: 'font-medium', style: 'font-size:12px;' }, label));
      var valEl = el('span', { id: id + '-val', className: 'font-semibold tabular-nums', style: 'font-variant-numeric:tabular-nums;font-size:12px;color:var(--primary, #2563eb);' }, fmt(val));
      hdr.appendChild(valEl);
      var inp = el('input', { id: id, type: 'range', min: min, max: max, step: step, value: val, className: 'w-full cursor-pointer', style: 'accent-color:var(--primary, #2563eb);' });
      box.appendChild(hdr); box.appendChild(inp); sliderRow.appendChild(box);
      return { inp: inp, valEl: valEl };
    }
    var sMu = mkSlider('reparam-mu-slider', 'Mean μ', -2.0, 2.0, 0.05, st.mu);
    var sSig = mkSlider('reparam-sigma-slider', 'Std Dev σ', 0.2, 2.0, 0.05, st.sigma);
    var sEps = mkSlider('reparam-eps-slider', 'Noise ε ~ N(0, 1)', -2.5, 2.5, 0.05, st.eps);
    wrap.appendChild(sliderRow);

    var graphBox = el('div', { className: 'rounded-xl border svg-scroll-frame', style: 'background:var(--content, #faf9f5);border-color:var(--card-border, #e5e2da);' });
    var graphSvg = svgEl('svg', { id: 'reparam-graph-svg', viewBox: '0 0 920 310', width: '100%', style: 'display:block;height:auto;', role: 'img', 'aria-label': 'Computational Graph for Reparameterization Trick' });
    addMarkers(graphSvg, [['rep-fwd', 'var(--primary, #2563eb)'], ['rep-acc', 'var(--accent, #0891b2)'], ['rep-ok', 'var(--success, #059669)'], ['rep-err', 'var(--error, #dc2626)']]);
    graphBox.appendChild(graphSvg);
    wrap.appendChild(graphBox);

    var bottomGrid = el('div', { className: 'grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch' });
    var distBox = el('div', { className: 'lg:col-span-7 rounded-xl border overflow-hidden flex items-center', style: 'background:var(--card, #ffffff);border-color:var(--card-border, #e5e2da);' });
    var distSvg = svgEl('svg', { id: 'reparam-dist-svg', viewBox: '0 0 540 165', width: '100%', style: 'display:block;height:auto;', role: 'img', 'aria-label': '1D Standard Normal and Shifted Gaussian Plot' });
    distBox.appendChild(distSvg);

    var chipsWrap = el('div', { className: 'lg:col-span-5 rounded-xl border p-3 grid grid-cols-2 gap-2 content-center', style: 'background:var(--card, #ffffff);border-color:var(--card-border, #e5e2da);' });
    function mkChip(id, labelParts) {
      var box = el('div', { className: 'rounded-lg border px-2.5 py-1.5', style: 'background:var(--content, #faf9f5);border-color:var(--border, #d6d3d1);' });
      var lbl = el('div', { style: 'color:var(--muted-foreground, #57534e);font-size:12px;' });
      box.appendChild(appendRich(lbl, labelParts));
      var v = el('div', { id: id, className: 'font-semibold tabular-nums', style: 'font-variant-numeric:tabular-nums;font-size:13px;' }, '—');
      box.appendChild(v); chipsWrap.appendChild(box);
      return v;
    }
    var chipZ = mkChip('reparam-val-z', ['Sampled z = μ + σ·ε']);
    var chipDlDz = mkChip('reparam-val-dldz', ['∂L', { sub: 'recon' }, ' / ∂z']);
    var chipDzMu = mkChip('reparam-val-dzdmu', ['∂z / ∂μ']);
    var chipDzSig = mkChip('reparam-val-dzdsigma', ['∂z / ∂σ']);
    var chipDlMu = mkChip('reparam-val-dldmu', ['∂L / ∂μ']);
    var chipDlSig = mkChip('reparam-val-dldsigma', ['∂L / ∂σ']);
    bottomGrid.appendChild(distBox); bottomGrid.appendChild(chipsWrap);
    wrap.appendChild(bottomGrid);

    var chainCard = el('div', { id: 'reparam-chain-rule', className: 'rounded-xl border p-3 space-y-1.5', style: 'background:var(--card, #ffffff);border-color:var(--card-border, #e5e2da);font-size:13px;line-height:1.5;' });
    wrap.appendChild(chainCard);
    containerEl.appendChild(wrap);

    var pulseLayer = null, graphEdges = [];

    function renderChainCard(isTrick, g) {
      while (chainCard.firstChild) chainCard.removeChild(chainCard.firstChild);
      var hdr = el('div', { className: 'flex flex-wrap items-center justify-between gap-2' });
      hdr.appendChild(el('span', { className: 'font-semibold', style: 'font-size:13px;color:var(--foreground, #1c1917);' }, 'Live Chain Rule Breakdown'));
      var note = el('span', { style: 'font-size:12px;color:var(--muted-foreground, #57534e);' });
      appendRich(note, ['Suppose reconstructing target x prefers z* = ' + fmt(g.targetZ) + ', giving ∂L', { sub: 'recon' }, '/∂z = z − z*.']);
      hdr.appendChild(note);
      chainCard.appendChild(hdr);

      var box = el('div', { className: 'rounded-lg border px-3 py-2 space-y-1', style: 'background:var(--content, #faf9f5);border-color:var(--border, #d6d3d1);font-variant-numeric:tabular-nums;font-size:13px;' });
      function addRow(paramSym, klSub, factorStr, klVal, totalVal) {
        var row = el('div', { className: 'flex flex-wrap items-center gap-1.5' });
        var lhs = el('span', { style: 'color:var(--foreground, #1c1917);' });
        appendRich(lhs, ['∂L/∂' + paramSym + ' = (∂L', { sub: 'recon' }, '/∂z · ∂z/∂' + paramSym + ') + ∂D', { sub: klSub }, '/∂' + paramSym]);
        row.appendChild(lhs);
        row.appendChild(el('span', { style: 'color:var(--muted-foreground, #57534e);' }, ' → '));
        if (isTrick) {
          var signKl = klVal < 0 ? ' − ' + fmt(Math.abs(klVal), 3) : ' + ' + fmt(klVal, 3);
          row.appendChild(el('span', { style: 'color:var(--muted-foreground, #57534e);' }, '(' + fmtS(g.dRecon_dz, 3) + ' · ' + factorStr + ')' + signKl + ' = '));
          row.appendChild(el('span', { className: 'font-semibold tabular-nums', style: 'color:var(--success, #059669);font-variant-numeric:tabular-nums;' }, fmtS(totalVal, 3)));
        } else {
          row.appendChild(el('span', { className: 'font-semibold', style: 'color:var(--error, #dc2626);' }, 'Blocked at stochastic sampling node (∂z/∂' + paramSym + ' undefined)'));
        }
        box.appendChild(row);
      }
      addRow('μ', 'KL', '1.00', g.dKL_dmu, g.dTotal_dmu);
      addRow('σ', 'KL', fmt(st.eps), g.dKL_dsigma, g.dTotal_dsigma);
      chainCard.appendChild(box);
    }

    function render() {
      var isTrick = st.mode === 'trick', isFwd = st.lastPass === 'forward', g = M.reparamGradients(st.mu, st.sigma, st.eps);
      sMu.inp.value = st.mu; sSig.inp.value = st.sigma; sEps.inp.value = st.eps;
      sMu.valEl.textContent = fmt(st.mu); sSig.valEl.textContent = fmt(st.sigma); sEps.valEl.textContent = fmt(st.eps);
      modeSeg.a.setAttribute('aria-pressed', String(!isTrick)); modeSeg.a.setAttribute('style', segStyle(!isTrick));
      modeSeg.b.setAttribute('aria-pressed', String(isTrick)); modeSeg.b.setAttribute('style', segStyle(isTrick));
      btnFwd.setAttribute('aria-pressed', String(isFwd)); btnFwd.setAttribute('style', segStyle(isFwd));
      btnBwd.setAttribute('aria-pressed', String(!isFwd)); btnBwd.setAttribute('style', segStyle(!isFwd));

      var gradCol = isTrick ? 'var(--success, #059669)' : 'var(--error, #dc2626)';
      chipZ.textContent = fmt(g.z, 3);
      chipDlDz.textContent = fmtS(g.dRecon_dz, 3); chipDlDz.style.color = 'var(--primary, #2563eb)';
      chipDzMu.textContent = isTrick ? '1.000' : 'Blocked'; chipDzMu.style.color = gradCol;
      chipDzSig.textContent = isTrick ? fmt(g.dz_dsigma, 3) : 'Blocked'; chipDzSig.style.color = gradCol;
      chipDlMu.textContent = isTrick ? fmtS(g.dTotal_dmu, 3) : 'Blocked'; chipDlMu.style.color = gradCol;
      chipDlSig.textContent = isTrick ? fmtS(g.dTotal_dsigma, 3) : 'Blocked'; chipDlSig.style.color = gradCol;
      renderChainCard(isTrick, g);

      var defs = graphSvg.querySelector('defs');
      while (graphSvg.firstChild) graphSvg.removeChild(graphSvg.firstChild);
      if (defs) graphSvg.appendChild(defs);
      graphEdges = [];

      addEdge(graphSvg, graphEdges, [166, 89], [206, 89], [212, 136], [248, 136], 'var(--primary, #2563eb)', 'rep-fwd', false, 'left');
      addEdge(graphSvg, graphEdges, [166, 207], [206, 207], [212, 174], [248, 174], 'var(--primary, #2563eb)', 'rep-fwd', false, 'left');
      if (isTrick) addEdge(graphSvg, graphEdges, [340, 70], [340, 86], [340, 92], [340, 108], 'var(--accent, #0891b2)', 'rep-acc', true, 'eps');
      addEdge(graphSvg, graphEdges, [432, 154], [468, 154], [472, 154], [506, 154], 'var(--primary, #2563eb)', 'rep-fwd', false, 'right-1');
      addEdge(graphSvg, graphEdges, [658, 154], [692, 154], [698, 154], [732, 154], 'var(--primary, #2563eb)', 'rep-fwd', false, 'right-2');
      addEdge(graphSvg, graphEdges, [732, 184], [696, 184], [692, 184], [658, 184], gradCol, isTrick ? 'rep-ok' : 'rep-err', true, 'bwd-1');
      addEdge(graphSvg, graphEdges, [506, 184], [470, 184], [468, 184], [432, 184], gradCol, isTrick ? 'rep-ok' : 'rep-err', true, 'bwd-2');
      if (isTrick) {
        addEdge(graphSvg, graphEdges, [248, 146], [212, 146], [206, 104], [166, 104], gradCol, 'rep-ok', true, 'bwd-3');
        addEdge(graphSvg, graphEdges, [248, 184], [212, 184], [206, 222], [166, 222], gradCol, 'rep-ok', true, 'bwd-3');
      }

      drawSvgCard(graphSvg, 30, 50, 136, 78, 'Mean μ', 'μ = ' + fmt(st.mu), isTrick ? '∇μ = ' + fmtS(g.dTotal_dmu) : '∇μ = Blocked', isTrick ? 'var(--primary, #2563eb)' : 'var(--border, #d6d3d1)', 1.7, false, isTrick ? 'var(--primary, #2563eb)' : 'var(--error, #dc2626)');
      drawSvgCard(graphSvg, 30, 168, 136, 78, 'Scale σ', 'σ = ' + fmt(st.sigma), isTrick ? '∇σ = ' + fmtS(g.dTotal_dsigma) : '∇σ = Blocked', isTrick ? 'var(--primary, #2563eb)' : 'var(--border, #d6d3d1)', 1.7, false, isTrick ? 'var(--primary, #2563eb)' : 'var(--error, #dc2626)');
      if (isTrick) {
        drawSvgCard(graphSvg, 236, 10, 208, 60, 'External ε ~ N(0, 1)', 'ε = ' + fmt(st.eps) + ' (constant wrt φ)', null, 'var(--accent, #0891b2)', 1.6, true, 'var(--accent, #0891b2)');
        drawSvgCard(graphSvg, 248, 108, 184, 92, 'Deterministic Op', 'z = μ + σ · ε = ' + fmt(g.z), '∂z/∂μ = 1,  ∂z/∂σ = ' + fmt(st.eps), 'var(--success, #059669)', 1.9, false, 'var(--success, #059669)');
      } else {
        drawSvgCard(graphSvg, 248, 108, 184, 92, 'Stochastic Node', 'z ~ N(μ, σ²) = ' + fmt(g.z), 'Randomness inside graph', 'var(--error, #dc2626)', 1.9, true, 'var(--error, #dc2626)');
        graphSvg.appendChild(svgEl('line', { x1: 214, y1: 68, x2: 214, y2: 234, stroke: 'var(--error, #dc2626)', 'stroke-width': 3, 'stroke-dasharray': '5 4' }));
        graphSvg.appendChild(svgEl('text', { x: 214, y: 58, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, fill: 'var(--error, #dc2626)' }, 'BLOCKED'));
        graphSvg.appendChild(svgEl('circle', { cx: 214, cy: 154, r: 14, fill: 'var(--card, #ffffff)', stroke: 'var(--error, #dc2626)', 'stroke-width': 2.5 }));
        graphSvg.appendChild(svgEl('text', { x: 214, y: 159, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 700, fill: 'var(--error, #dc2626)' }, '✕'));
      }
      drawSvgCard(graphSvg, 506, 108, 152, 92, ['Decoder p', { sub: 'θ' }, '(x|z)'], 'x̂ = Dec(z)', ['∂L', { sub: 'recon' }, '/∂z = ' + fmtS(g.dRecon_dz)], 'var(--primary, #2563eb)', 1.7, false, 'var(--primary, #2563eb)');
      drawSvgCard(graphSvg, 732, 108, 158, 92, 'Loss L (ELBO)', ['Recon + D', { sub: 'KL' }], 'target z* = ' + fmt(g.targetZ), 'var(--warning, #d97706)', 1.7, false, 'var(--warning, #d97706)');

      graphSvg.appendChild(svgEl('rect', { x: 30, y: 258, width: 500, height: 38, rx: 8, fill: gradCol, 'fill-opacity': 0.1, stroke: gradCol, 'stroke-width': 1.4 }));
      graphSvg.appendChild(svgEl('text', { x: 280, y: 282, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, style: 'font-variant-numeric:tabular-nums;', fill: gradCol },
        isTrick ? ('Gradients flow cleanly:  ∂L/∂μ = ' + fmtS(g.dTotal_dmu, 3) + '  ·  ∂L/∂σ = ' + fmtS(g.dTotal_dsigma, 3)) : 'No ∂z/∂μ or ∂z/∂σ — Randomness inside graph'));
      graphSvg.appendChild(svgEl('rect', { x: 554, y: 258, width: 336, height: 38, rx: 8, fill: 'var(--card, #ffffff)', stroke: 'var(--border, #d6d3d1)', 'stroke-width': 1.2 }));
      graphSvg.appendChild(svgEl('text', { x: 638, y: 282, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 600, fill: 'var(--primary, #2563eb)' }, '→ Forward Pass'));
      graphSvg.appendChild(svgEl('line', { x1: 722, y1: 268, x2: 722, y2: 286, stroke: 'var(--border, #d6d3d1)', 'stroke-width': 1 }));
      graphSvg.appendChild(svgEl('text', { x: 806, y: 282, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 600, fill: gradCol }, isTrick ? '← Backprop (Flowing)' : '← Backprop (Blocked)'));

      pulseLayer = svgEl('g', { id: 'reparam-pulse-layer', 'pointer-events': 'none' });
      graphSvg.appendChild(pulseLayer);

      while (distSvg.firstChild) distSvg.removeChild(distSvg.firstChild);
      var xMin = -4, xMax = 4, pxL = 32, pxR = 516, baseY = 136, topY = 48;
      var yMax = Math.max(0.5, M.gaussianPdf1D(st.mu, st.mu, st.sigma) * 1.12);
      var toX = function (v) { return pxL + ((v - xMin) / (xMax - xMin)) * (pxR - pxL); };
      var toY = function (p) { return baseY - (p / yMax) * (baseY - topY); };

      distSvg.appendChild(svgEl('line', { x1: pxL, y1: baseY, x2: pxR, y2: baseY, stroke: 'var(--border, #d6d3d1)', 'stroke-width': 1.5 }));
      [-3, -2, -1, 0, 1, 2, 3].forEach(function (tk) {
        var tx = toX(tk);
        distSvg.appendChild(svgEl('line', { x1: tx, y1: baseY, x2: tx, y2: baseY + 4, stroke: 'var(--muted-foreground, #78716c)', 'stroke-width': 1.2 }));
        distSvg.appendChild(svgEl('text', { x: tx, y: baseY + 18, 'text-anchor': 'middle', 'font-size': 12, fill: 'var(--muted-foreground, #57534e)', style: 'font-variant-numeric:tabular-nums;' }, String(tk)));
      });

      function plotCurve(m, s, color, dashed, fillOp) {
        var pts = [];
        for (var i = 0; i <= 80; i++) { var xv = xMin + (i / 80) * (xMax - xMin); pts.push(toX(xv).toFixed(1) + ' ' + toY(M.gaussianPdf1D(xv, m, s)).toFixed(1)); }
        var ld = 'M ' + pts.join(' L ');
        distSvg.appendChild(svgEl('path', { d: ld + ' L ' + pxR + ' ' + baseY + ' L ' + pxL + ' ' + baseY + ' Z', fill: color, 'fill-opacity': fillOp }));
        var line = svgEl('path', { d: ld, fill: 'none', stroke: color, 'stroke-width': dashed ? 2 : 2.4 });
        if (dashed) line.setAttribute('stroke-dasharray', '5 3');
        distSvg.appendChild(line);
      }
      plotCurve(0, 1, 'var(--accent, #0891b2)', true, 0.08);
      plotCurve(st.mu, st.sigma, 'var(--primary, #2563eb)', false, 0.16);

      var xEps = toX(clamp(st.eps, -3.9, 3.9)), yEps = toY(M.gaussianPdf1D(st.eps, 0, 1));
      var xMu = toX(clamp(st.mu, -3.9, 3.9)), xZ = toX(clamp(g.z, -3.9, 3.9)), yZ = toY(M.gaussianPdf1D(g.z, st.mu, st.sigma));
      distSvg.appendChild(svgEl('line', { x1: xEps, y1: baseY, x2: xEps, y2: yEps, stroke: 'var(--accent, #0891b2)', 'stroke-width': 1.8, 'stroke-dasharray': '3 3' }));
      distSvg.appendChild(svgEl('circle', { cx: xEps, cy: yEps, r: 4.5, fill: 'var(--accent, #0891b2)', stroke: 'var(--card, #ffffff)', 'stroke-width': 1.2 }));
      distSvg.appendChild(svgEl('line', { x1: xMu, y1: baseY, x2: xMu, y2: topY + 4, stroke: 'var(--muted-foreground, #78716c)', 'stroke-width': 1.4, 'stroke-dasharray': '2 3' }));
      distSvg.appendChild(svgEl('line', { x1: xZ, y1: baseY, x2: xZ, y2: yZ, stroke: 'var(--primary, #2563eb)', 'stroke-width': 2.2 }));
      distSvg.appendChild(svgEl('circle', { cx: xZ, cy: yZ, r: 5, fill: 'var(--primary, #2563eb)', stroke: 'var(--card, #ffffff)', 'stroke-width': 1.4 }));
      distSvg.appendChild(svgEl('text', { x: 34, y: 16, 'font-size': 12, 'font-weight': 600, fill: 'var(--accent, #0891b2)', style: 'font-variant-numeric:tabular-nums;' }, '--- N(0,1): ε=' + fmt(st.eps)));
      distSvg.appendChild(svgEl('text', { x: 514, y: 16, 'text-anchor': 'end', 'font-size': 12, 'font-weight': 600, fill: 'var(--primary, #2563eb)', style: 'font-variant-numeric:tabular-nums;' }, '— N(μ,σ²): μ=' + fmt(st.mu) + ', z=' + fmt(g.z)));

      var zLabel = g.z > 3.9 ? 'z▸' : g.z < -3.9 ? '◂z' : 'z';
      var labels = [
        { x: xEps, lx: xEps, t: 'ε', c: 'var(--accent, #0891b2)' },
        { x: xMu, lx: xMu, t: 'μ', c: 'var(--muted-foreground, #57534e)' },
        { x: xZ, lx: xZ, t: zLabel, c: 'var(--primary, #2563eb)' }
      ].sort(function (a, b) { return a.x - b.x; });
      var minGap = 28, loX = pxL + 12, hiX = pxR - 12;
      for (var pass = 0; pass < 8; pass++) {
        for (var li = 1; li < labels.length; li++) {
          var gap = labels[li].lx - labels[li - 1].lx;
          if (gap < minGap) {
            var push = (minGap - gap) / 2;
            labels[li - 1].lx -= push; labels[li].lx += push;
          }
        }
        if (labels[0].lx < loX) labels[0].lx = loX;
        if (labels[labels.length - 1].lx > hiX) labels[labels.length - 1].lx = hiX;
      }
      for (var fi = 1; fi < labels.length; fi++) {
        if (labels[fi].lx - labels[fi - 1].lx < minGap) labels[fi].lx = labels[fi - 1].lx + minGap;
      }
      if (labels[labels.length - 1].lx > hiX) {
        labels[labels.length - 1].lx = hiX;
        for (var ri = labels.length - 2; ri >= 0; ri--) {
          if (labels[ri + 1].lx - labels[ri].lx < minGap) labels[ri].lx = labels[ri + 1].lx - minGap;
        }
      }
      labels.forEach(function (mk) {
        distSvg.appendChild(svgEl('line', { x1: mk.lx.toFixed(1), y1: 39, x2: mk.x.toFixed(1), y2: topY - 1, stroke: mk.c, 'stroke-width': 1.2, 'stroke-opacity': 0.65 }));
        distSvg.appendChild(svgEl('text', { x: mk.lx.toFixed(1), y: 36, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, fill: mk.c }, mk.t));
      });
    }

    function stopAnim() {
      if (st.animRaf && typeof cancelAnimationFrame === 'function') { cancelAnimationFrame(st.animRaf); st.animRaf = null; }
    }

    function animatePass(dir) {
      st.lastPass = dir;
      var isTrick = st.mode === 'trick';
      runPulseAnim(st, function () { return pulseLayer; }, graphEdges, 920, function (layer, edge, p) {
        if (dir === 'forward') {
          var ft = -1;
          if (edge.meta === 'left' || edge.meta === 'eps') ft = p * 2.1;
          else if (edge.meta === 'right-1') ft = (p - 0.34) * 2.2;
          else if (edge.meta === 'right-2') ft = (p - 0.58) * 2.4;
          if (ft >= 0 && ft <= 1) { var pt = cubicPt(edge.pts, ft); layer.appendChild(svgEl('circle', { cx: pt[0].toFixed(1), cy: pt[1].toFixed(1), r: 4.5, fill: edge.color, stroke: 'var(--card, #ffffff)', 'stroke-width': 1.2 })); }
        } else if (dir === 'backward') {
          var bt = -1;
          if (edge.meta === 'bwd-1') bt = p * 2.1;
          else if (edge.meta === 'bwd-2') bt = (p - 0.34) * 2.1;
          else if (isTrick && edge.meta === 'bwd-3') bt = (p - 0.62) * 2.6;
          if (!isTrick && edge.meta === 'bwd-2' && bt > 0.94) bt = 0.94;
          if (bt >= 0 && bt <= 1) { var bp = cubicPt(edge.pts, bt); layer.appendChild(svgEl('circle', { cx: bp[0].toFixed(1), cy: bp[1].toFixed(1), r: 4.8, fill: isTrick ? 'var(--success, #059669)' : 'var(--error, #dc2626)', stroke: 'var(--card, #ffffff)', 'stroke-width': 1.2 })); }
        }
      });
    }

    modeSeg.a.addEventListener('click', function () { st.mode = 'naive'; st.lastPass = 'backward'; render(); animatePass('backward'); });
    modeSeg.b.addEventListener('click', function () { st.mode = 'trick'; st.lastPass = 'backward'; render(); animatePass('backward'); });
    btnFwd.addEventListener('click', function () { st.lastPass = 'forward'; render(); animatePass('forward'); });
    btnBwd.addEventListener('click', function () { st.lastPass = 'backward'; render(); animatePass('backward'); });
    btnEps.addEventListener('click', function () { st.eps = clamp(Math.round(M.sampleNormal() * 20) / 20, -2.5, 2.5); render(); animatePass(st.lastPass); });
    sMu.inp.addEventListener('input', function () { st.mu = parseFloat(sMu.inp.value); render(); });
    sSig.inp.addEventListener('input', function () { st.sigma = parseFloat(sSig.inp.value); render(); });
    sEps.inp.addEventListener('input', function () { st.eps = parseFloat(sEps.inp.value); render(); });
    render();

    return {
      setParams: function (p) {
        if (!p) return;
        if (typeof p.mu === 'number' && !isNaN(p.mu)) st.mu = clamp(p.mu, -2.0, 2.0);
        if (typeof p.sigma === 'number' && !isNaN(p.sigma)) st.sigma = clamp(p.sigma, 0.2, 2.0);
        if (typeof p.eps === 'number' && !isNaN(p.eps)) st.eps = clamp(p.eps, -2.5, 2.5);
        render();
      },
      triggerForward: function () { st.lastPass = 'forward'; render(); animatePass('forward'); },
      triggerBackward: function () { st.lastPass = 'backward'; render(); animatePass('backward'); },
      reset: function () {
        stopAnim();
        st.mode = 'naive';
        st.mu = 0.50;
        st.sigma = 0.80;
        st.eps = 0.60;
        st.lastPass = 'backward';
        render();
      },
      destroy: function () { stopAnim(); containerEl.innerHTML = ''; }
    };
  }

  return { mountArchitectureDiagram: mountArchitectureDiagram, mountReparamDiagram: mountReparamDiagram };
}));
