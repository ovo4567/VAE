(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root);
  else root.SVGLatentElbo = factory(root);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var uidSeq = 0;

  function getMath() {
    var m = root.VAEMath || (typeof window !== 'undefined' && window.VAEMath);
    if (!m && typeof require === 'function') { try { m = require('./vae-math.js'); } catch (_) {} }
    return m;
  }

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function fmt(v, d) { return Number(v).toFixed(d === undefined ? 2 : d); }
  function col(v, fb) { return 'var(' + v + ', ' + fb + ')'; }

  function mkEl(tag, attrs, kids) {
    var n = document.createElement(tag);
    if (attrs) {
      for (var k in attrs) {
        if (!Object.prototype.hasOwnProperty.call(attrs, k) || attrs[k] == null) continue;
        if (k === 'text') n.textContent = attrs[k];
        else if (k === 'className') n.className = attrs[k];
        else n.setAttribute(k, String(attrs[k]));
      }
    }
    if (kids) kids.forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }

  function mkSvg(tag, attrs, text) {
    var n = document.createElementNS(NS, tag);
    if (attrs) {
      for (var k in attrs) {
        if (Object.prototype.hasOwnProperty.call(attrs, k) && attrs[k] != null) n.setAttribute(k, String(attrs[k]));
      }
    }
    if (text != null) n.textContent = String(text);
    return n;
  }

  function mkSub(txt) {
    return mkEl('sub', { style: 'font-size:12px;line-height:0;vertical-align:-0.2em;font-style:normal;', text: txt });
  }

  function mkSup(txt) {
    return mkEl('sup', { style: 'font-size:12px;line-height:0;vertical-align:0.35em;font-style:normal;', text: txt });
  }

  function svgHalo(bgVar, bgFallback) {
    return 'paint-order:stroke;stroke:var(' + (bgVar || '--card') + ', ' + (bgFallback || '#ffffff') + ');stroke-width:3px;stroke-linejoin:round;';
  }

  function clientToSvg(svg, clientX, clientY) {
    var pt = svg.createSVGPoint();
    pt.x = clientX; pt.y = clientY;
    var ctm = svg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    var p = pt.matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  }

  function btnStyle(active, tone) {
    var bg = tone === 'error' ? 'var(--error, #dc2626)' : 'var(--primary, #2563eb)';
    return active
      ? 'background:' + bg + ';color:var(--primary-foreground, #ffffff);border:1px solid ' + bg + ';font-size:13px;min-height:34px;cursor:pointer;'
      : 'background:var(--content, #f5f3ee);color:var(--foreground, #1c1917);border:1px solid var(--border, #d6d1c4);font-size:13px;min-height:34px;cursor:pointer;';
  }

  function mkBtn(id, text, style) {
    return mkEl('button', { id: id, type: 'button', className: 'px-3 py-1.5 rounded-md font-medium transition-colors', style: style || btnStyle(false), text: text });
  }

  function mkSlider(id, label, min, max, step, val) {
    var input = mkEl('input', { id: id, type: 'range', min: min, max: max, step: step, value: String(val), className: 'w-full', style: 'accent-color:var(--primary, #2563eb);' });
    var out = mkEl('span', { style: 'font-variant-numeric:tabular-nums;font-size:13px;font-weight:600;', text: fmt(val, 2) });
    var wrap = mkEl('label', { className: 'block space-y-1', style: 'font-size:13px;' }, [
      mkEl('div', { className: 'flex justify-between' }, [mkEl('span', { text: label }), out]),
      input
    ]);
    return { wrap: wrap, input: input, out: out };
  }

  function buildGrid8x8(id) {
    var svg = mkSvg('svg', { id: id || null, viewBox: '0 0 80 80', width: '100%', class: 'block rounded' });
    svg.setAttribute('style', 'background:var(--content, #f5f3ee);border:1px solid var(--card-border, #e5e1d8);');
    var rects = [];
    for (var r = 0; r < 8; r++) {
      for (var c = 0; c < 8; c++) {
        var rc = mkSvg('rect', { x: c * 10 + 1, y: r * 10 + 1, width: 8, height: 8, rx: 1.5, fill: 'var(--primary, #2563eb)', 'fill-opacity': '0.08', stroke: 'var(--border, #d6d1c4)', 'stroke-width': '0.4' });
        svg.appendChild(rc);
        rects.push(rc);
      }
    }
    return { svg: svg, rects: rects };
  }

  function paintGrid8x8(rects, grid, color) {
    for (var i = 0; i < 64; i++) {
      var val = clamp(grid && grid[i] !== undefined ? grid[i] : 0, 0, 1);
      rects[i].setAttribute('fill', color);
      rects[i].setAttribute('fill-opacity', fmt(0.06 + 0.94 * val, 3));
    }
  }

  function drawShape(svg, dec, color) {
    svg.innerHTML = '';
    if (!dec) return;
    svg.appendChild(mkSvg('path', { d: dec.svgPath || '', fill: color, 'fill-opacity': dec.isHole ? '0.14' : '0.24', stroke: color, 'stroke-width': '2.4', 'stroke-linejoin': 'round' }));
    if (dec.innerPath) svg.appendChild(mkSvg('path', { d: dec.innerPath, fill: 'none', stroke: color, 'stroke-width': '1.4', 'stroke-opacity': '0.75' }));
  }

  function shapeColor(math, id, isHole) {
    if (isHole) return 'var(--error, #dc2626)';
    for (var i = 0; i < math.SHAPES.length; i++) if (math.SHAPES[i].id === id) return col(math.SHAPES[i].colorVar, math.SHAPES[i].fallbackColor);
    return 'var(--primary, #2563eb)';
  }

  function addArrowMarker(defs, id, color) {
    var m = mkSvg('marker', { id: id, viewBox: '0 0 10 10', refX: '8', refY: '5', markerWidth: '6', markerHeight: '6', orient: 'auto-start-reverse' });
    m.appendChild(mkSvg('path', { d: 'M 1 1 L 9 5 L 1 9 z', fill: color }));
    defs.appendChild(m);
  }

  /* ============================================================================
   * 1. Latent Space Explorer & Interpolation Studio
   * ========================================================================== */
  function mountLatentExplorer(containerEl, callbacks) {
    if (!containerEl) return null;
    var math = getMath(), cbs = callbacks || {}, uid = ++uidSeq;
    var st = { mode: 'vae', z1: 0.0, z2: 0.85, beta: 1.0, showGrid: true, startId: 'circle', endId: 'star', t: 0.5, animId: null, dragging: false, downClient: null, downShape: null };
    var RANGE = 3.2, PAD = 30, PLOT = 400, CENTER = 230, SCALE = PLOT / (2 * RANGE);
    function zx(v) { return CENTER + v * SCALE; }
    function zy(v) { return CENTER - v * SCALE; }
    function svgToZ(px, py) { return [clamp((px - CENTER) / SCALE, -3.05, 3.05), clamp((CENTER - py) / SCALE, -3.05, 3.05)]; }

    containerEl.innerHTML = '';
    var rootWrap = mkEl('div', { className: 'space-y-4', style: 'color:var(--foreground, #1c1917);font-size:14px;' });

    var btnVae = mkBtn('latent-mode-vae', 'VAE (Continuous)'), btnAe = mkBtn('latent-mode-ae', 'Plain AE (Holes)');
    var segWrap = mkEl('div', { className: 'inline-flex rounded-lg p-1 gap-1', style: 'background:var(--content, #f3f1ec);border:1px solid var(--border, #d6d1c4);' }, [btnVae, btnAe]);
    var btnSample = mkBtn('latent-sample-prior-btn', 'Sample Prior z ~ N(0, I)');
    var btnGrid = mkBtn('latent-grid-toggle', 'Show Manifold Grid');
    rootWrap.appendChild(mkEl('div', { className: 'flex flex-wrap items-center justify-between gap-2' }, [segWrap, mkEl('div', { className: 'flex flex-wrap gap-2' }, [btnSample, btnGrid])]));

    var planeSvg = mkSvg('svg', { id: 'latent-plane-svg', viewBox: '0 0 460 460', width: '100%', class: 'block rounded-lg', style: 'touch-action:none;user-select:none;background:var(--content, #f8f7f3);border:1px solid var(--card-border, #e5e1d8);' });
    var hatchId = 'latent-hole-hatch-' + uid, maskId = 'latent-hole-mask-' + uid;
    var defs = mkSvg('defs');
    var pat = mkSvg('pattern', { id: hatchId, width: '10', height: '10', patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' });
    pat.appendChild(mkSvg('line', { x1: 0, y1: 0, x2: 0, y2: 10, stroke: 'var(--error, #dc2626)', 'stroke-width': '2', 'stroke-opacity': '0.22' }));
    defs.appendChild(pat);
    var mask = mkSvg('mask', { id: maskId, maskUnits: 'userSpaceOnUse', x: PAD, y: PAD, width: PLOT, height: PLOT });
    mask.appendChild(mkSvg('rect', { x: PAD, y: PAD, width: PLOT, height: PLOT, fill: '#ffffff' }));
    math.SHAPES.forEach(function (s) { mask.appendChild(mkSvg('circle', { cx: zx(s.aePos[0]), cy: zy(s.aePos[1]), r: fmt(0.75 * SCALE, 2), fill: '#000000' })); });
    defs.appendChild(mask);
    planeSvg.appendChild(defs);

    var layerGrid = mkSvg('g'), layerAxes = mkSvg('g'), layerClusters = mkSvg('g'), layerInterp = mkSvg('g');
    var cursorHandle = mkSvg('g', { id: 'latent-cursor-handle', style: 'cursor:grab;' });
    planeSvg.appendChild(layerGrid); planeSvg.appendChild(layerAxes); planeSvg.appendChild(layerClusters); planeSvg.appendChild(layerInterp); planeSvg.appendChild(cursorHandle);

    layerAxes.appendChild(mkSvg('rect', { x: PAD, y: PAD, width: PLOT, height: PLOT, fill: 'none', stroke: 'var(--border, #d6d1c4)' }));
    layerAxes.appendChild(mkSvg('line', { x1: PAD, y1: CENTER, x2: PAD + PLOT, y2: CENTER, stroke: 'var(--border, #d6d1c4)' }));
    layerAxes.appendChild(mkSvg('line', { x1: CENTER, y1: PAD, x2: CENTER, y2: PAD + PLOT, stroke: 'var(--border, #d6d1c4)' }));
    [-3, -2, -1, 1, 2, 3].forEach(function (t) {
      var tx = zx(t), ty = zy(t);
      layerAxes.appendChild(mkSvg('line', { x1: tx, y1: CENTER - 4, x2: tx, y2: CENTER + 4, stroke: 'var(--muted-foreground, #57534e)' }));
      layerAxes.appendChild(mkSvg('text', { x: tx, y: PAD + PLOT + 18, 'text-anchor': 'middle', fill: 'var(--muted-foreground, #57534e)', 'font-size': '12' }, t));
      layerAxes.appendChild(mkSvg('line', { x1: CENTER - 4, y1: ty, x2: CENTER + 4, y2: ty, stroke: 'var(--muted-foreground, #57534e)' }));
      layerAxes.appendChild(mkSvg('text', { x: PAD - 8, y: ty + 4, 'text-anchor': 'end', fill: 'var(--muted-foreground, #57534e)', 'font-size': '12' }, t));
    });
    layerAxes.appendChild(mkSvg('text', { x: PAD + PLOT - 2, y: CENTER - 8, 'text-anchor': 'end', fill: 'var(--foreground, #1c1917)', 'font-size': '12', 'font-weight': '600', style: svgHalo('--content', '#f8f7f3') }, 'z₁'));
    layerAxes.appendChild(mkSvg('text', { x: CENTER + 8, y: PAD + 16, 'text-anchor': 'start', fill: 'var(--foreground, #1c1917)', 'font-size': '12', 'font-weight': '600', style: svgHalo('--content', '#f8f7f3') }, 'z₂'));
    [1, 2, 3].forEach(function (s) {
      var r = s * SCALE;
      layerAxes.appendChild(mkSvg('circle', { cx: CENTER, cy: CENTER, r: fmt(r, 2), fill: 'none', stroke: 'var(--muted-foreground, #57534e)', 'stroke-opacity': '0.45', 'stroke-dasharray': '4 4' }));
      layerAxes.appendChild(mkSvg('text', { x: fmt(CENTER - r + 4, 1), y: fmt(CENTER - 6, 1), 'text-anchor': 'start', fill: 'var(--muted-foreground, #57534e)', 'font-size': '12', style: svgHalo('--content', '#f8f7f3') }, s + 'σ'));
    });

    cursorHandle.appendChild(mkSvg('circle', { r: '20', fill: 'transparent' }));
    cursorHandle.appendChild(mkSvg('circle', { r: '10', fill: 'var(--card, #ffffff)', 'fill-opacity': '0.88', stroke: 'var(--foreground, #1c1917)', 'stroke-width': '2.2' }));
    var cursorDot = mkSvg('circle', { r: '4', fill: 'var(--primary, #2563eb)' });
    var cursorTag = mkSvg('text', { x: '13', y: '-11', fill: 'var(--foreground, #1c1917)', 'font-size': '12', 'font-weight': '600', style: 'font-variant-numeric:tabular-nums;' + svgHalo('--card', '#ffffff') }, 'z');
    cursorHandle.appendChild(cursorDot); cursorHandle.appendChild(cursorTag);

    var decodedSvg = mkSvg('svg', { id: 'latent-decoded-svg', viewBox: '0 0 100 100', width: '100%', class: 'block rounded', style: 'background:var(--card, #ffffff);border:1px solid var(--card-border, #e5e1d8);' });
    var gridObj = buildGrid8x8('latent-decoded-grid');
    var holeBadge = mkEl('div', { id: 'latent-hole-badge', className: 'rounded-md px-3 py-2 font-medium hidden', style: 'font-size:12px;background:color-mix(in srgb, var(--error, #dc2626) 12%, var(--card, #ffffff));color:var(--error, #dc2626);border:1px solid var(--error, #dc2626);', text: 'Unmapped AE Dead Zone — decoder has never seen codes here!' });
    var coordsReadout = mkEl('div', { id: 'latent-coords-readout', style: 'font-variant-numeric:tabular-nums;font-size:13px;' });
    var priorReadout = mkEl('div', { id: 'latent-prior-readout', style: 'font-variant-numeric:tabular-nums;font-size:13px;' });
    var qualityReadout = mkEl('div', { id: 'latent-quality-readout', style: 'font-variant-numeric:tabular-nums;font-size:13px;' });

    var weightsHeading = mkEl('div', { id: 'latent-weights-heading', className: 'font-semibold', style: 'font-size:12px;color:var(--muted-foreground, #57534e);', text: 'Decoder Shape Weights' });
    var weightBars = {}, weightsWrap = mkEl('div', { className: 'space-y-1.5 pt-2', style: 'border-top:1px solid var(--border, #d6d1c4);' }, [weightsHeading]);
    math.SHAPES.forEach(function (s) {
      var fill = mkEl('div', { className: 'h-2 rounded-full transition-all', style: 'width:0%;background:' + col(s.colorVar, s.fallbackColor) + ';' });
      var pct = mkEl('span', { className: 'w-10 text-right', style: 'font-variant-numeric:tabular-nums;font-size:12px;color:var(--muted-foreground, #57534e);', text: '0%' });
      weightsWrap.appendChild(mkEl('div', { className: 'flex items-center gap-2', style: 'font-size:12px;' }, [
        mkEl('span', { className: 'w-16 shrink-0 font-medium', text: s.name }),
        mkEl('div', { className: 'flex-1 h-2 rounded-full overflow-hidden', style: 'background:var(--card, #ffffff);border:1px solid var(--card-border, #e5e1d8);' }, [fill]),
        pct
      ]));
      weightBars[s.id] = { fill: fill, pct: pct };
    });

    var rightPanel = mkEl('div', { className: 'md:col-span-5 rounded-lg p-3.5 space-y-3', style: 'background:var(--content, #f6f4ef);border:1px solid var(--card-border, #e5e1d8);' }, [
      mkEl('div', { className: 'flex items-center justify-between', style: 'font-size:13px;' }, [
        mkEl('span', { className: 'font-semibold' }, [
          document.createTextNode('Live Decoder Output '),
          mkEl('span', { className: 'font-serif italic', text: 'p' }),
          mkSub('θ'),
          document.createTextNode('(x|z)')
        ]),
        mkEl('span', { style: 'font-size:12px;color:var(--muted-foreground, #57534e);', text: 'Vector + 8×8' })
      ]),
      mkEl('div', { className: 'grid grid-cols-2 gap-3' }, [
        mkEl('div', { className: 'space-y-1' }, [decodedSvg, mkEl('div', { className: 'text-center', style: 'font-size:12px;color:var(--muted-foreground, #57534e);', text: 'Decoded Shape' })]),
        mkEl('div', { className: 'space-y-1' }, [gridObj.svg, mkEl('div', { className: 'text-center', style: 'font-size:12px;color:var(--muted-foreground, #57534e);', text: '8×8 Pixel Grid' })])
      ]),
      holeBadge,
      mkEl('div', { className: 'grid grid-cols-1 gap-1 rounded-md p-2.5', style: 'background:var(--card, #ffffff);border:1px solid var(--card-border, #e5e1d8);' }, [coordsReadout, priorReadout, qualityReadout]),
      weightsWrap
    ]);

    rootWrap.appendChild(mkEl('div', { className: 'grid grid-cols-1 md:grid-cols-12 gap-4 items-start' }, [
      mkEl('div', { className: 'md:col-span-7 space-y-1.5' }, [planeSvg, mkEl('div', { style: 'font-size:12px;color:var(--muted-foreground, #57534e);', text: 'Click any cluster or drag anywhere on the latent plane to probe z = (z₁, z₂).' })]),
      rightPanel
    ]));

    var selStart = mkEl('select', { id: 'interp-start', className: 'rounded-md px-2.5 py-1.5', style: 'background:var(--card, #ffffff);color:var(--foreground, #1c1917);border:1px solid var(--border, #d6d1c4);font-size:13px;' });
    var selEnd = mkEl('select', { id: 'interp-end', className: 'rounded-md px-2.5 py-1.5', style: 'background:var(--card, #ffffff);color:var(--foreground, #1c1917);border:1px solid var(--border, #d6d1c4);font-size:13px;' });
    math.SHAPES.forEach(function (s) { selStart.appendChild(mkEl('option', { value: s.id, text: s.name })); selEnd.appendChild(mkEl('option', { value: s.id, text: s.name })); });
    selStart.value = st.startId; selEnd.value = st.endId;
    var interpSlider = mkEl('input', { id: 'interp-slider', type: 'range', min: '0', max: '1', step: '0.01', value: String(st.t), className: 'w-28 sm:w-40', style: 'accent-color:var(--primary, #2563eb);' });
    var interpTLabel = mkEl('span', { style: 'font-variant-numeric:tabular-nums;font-size:13px;min-width:60px;', text: 't = 0.50' });
    var btnAnimate = mkBtn('interp-animate-btn', 'Animate Morph');
    var interpNote = mkEl('div', { className: 'flex flex-wrap items-center gap-1.5', style: 'font-size:12px;color:var(--muted-foreground, #57534e);' }, [
      mkEl('span', { style: 'display:inline-block;width:10px;height:10px;border-radius:9999px;background:var(--accent, #0891b2);border:1.5px solid var(--card, #ffffff);box-shadow:0 0 0 1px var(--border, #d6d1c4);flex-shrink:0;' }),
      document.createTextNode('Cyan dot marks position t along A → B; click any filmstrip frame to jump.')
    ]);
    var filmstrip = mkEl('div', { id: 'interp-filmstrip', className: 'grid grid-cols-4 sm:grid-cols-7 gap-2' });

    rootWrap.appendChild(mkEl('div', { className: 'rounded-lg p-3.5 space-y-3', style: 'background:var(--content, #f6f4ef);border:1px solid var(--card-border, #e5e1d8);' }, [
      mkEl('div', { className: 'flex flex-wrap items-center justify-between gap-2' }, [
        mkEl('div', { className: 'flex flex-wrap items-center gap-2' }, [mkEl('span', { className: 'font-semibold', style: 'font-size:13px;', text: 'Latent Interpolation:' }), selStart, mkEl('span', { style: 'font-size:14px;color:var(--muted-foreground, #57534e);', text: '→' }), selEnd]),
        mkEl('div', { className: 'flex flex-wrap items-center gap-2' }, [interpSlider, interpTLabel, btnAnimate])
      ]),
      interpNote,
      filmstrip
    ]));
    containerEl.appendChild(rootWrap);

    function shapeById(id) { for (var i = 0; i < math.SHAPES.length; i++) if (math.SHAPES[i].id === id) return math.SHAPES[i]; return math.SHAPES[0]; }
    function getEndpoints() {
      var a = shapeById(st.startId), b = shapeById(st.endId);
      if (st.mode === 'ae') return [a.aePos, b.aePos];
      if (Math.abs(st.beta - 1.0) < 0.01) return [a.mu, b.mu];
      return [math.encodeShape(a.id, { mode: 'vae', beta: st.beta }).mu, math.encodeShape(b.id, { mode: 'vae', beta: st.beta }).mu];
    }

    function renderGridLayer() {
      layerGrid.innerHTML = '';
      layerGrid.setAttribute('visibility', st.showGrid ? 'visible' : 'hidden');
      if (!st.showGrid) return;
      [-2.2, -1.1, 0, 1.1, 2.2].forEach(function (gy) {
        [-2.2, -1.1, 0, 1.1, 2.2].forEach(function (gx) {
          var dec = math.decodeLatent(gx, gy, { mode: st.mode, beta: st.beta });
          var clr = shapeColor(math, dec.nearestId, dec.isHole);
          var g = mkSvg('g', { transform: 'translate(' + fmt(zx(gx), 1) + ',' + fmt(zy(gy), 1) + ') scale(0.42) translate(-50,-50)', opacity: dec.isHole ? '0.55' : '0.42' });
          g.appendChild(mkSvg('path', { d: dec.svgPath || '', fill: clr, 'fill-opacity': '0.28', stroke: clr, 'stroke-width': '2.4' }));
          layerGrid.appendChild(g);
        });
      });
    }

    function getShapeAnchor(s) {
      if (st.mode === 'ae') return s.aePos;
      return Math.abs(st.beta - 1.0) < 0.01 ? s.mu : math.encodeShape(s.id, { mode: 'vae', beta: st.beta }).mu;
    }

    function renderClustersLayer() {
      layerClusters.innerHTML = '';
      if (st.mode === 'ae') {
        layerClusters.appendChild(mkSvg('rect', { x: PAD, y: PAD, width: PLOT, height: PLOT, fill: 'url(#' + hatchId + ')', mask: 'url(#' + maskId + ')' }));
        math.SHAPES.forEach(function (s) {
          var ap = s.aePos, cx = zx(ap[0]), cy = zy(ap[1]), clr = col(s.colorVar, s.fallbackColor);
          var g = mkSvg('g', { 'data-shape': s.id, style: 'cursor:pointer;' });
          g.appendChild(mkSvg('title', null, 'Click to jump to ' + s.name + ' (' + fmt(ap[0], 2) + ', ' + fmt(ap[1], 2) + ')'));
          g.appendChild(mkSvg('circle', { cx: fmt(cx, 1), cy: fmt(cy, 1), r: fmt(0.75 * SCALE, 1), fill: clr, 'fill-opacity': '0.07', stroke: 'var(--error, #dc2626)', 'stroke-opacity': '0.35', 'stroke-dasharray': '3 3' }));
          g.appendChild(mkSvg('circle', { cx: fmt(cx, 1), cy: fmt(cy, 1), r: '5.5', fill: clr, stroke: 'var(--card, #ffffff)', 'stroke-width': '1.5' }));
          g.appendChild(mkSvg('text', { x: fmt(cx, 1), y: fmt(cy - 10, 1), 'text-anchor': 'middle', fill: clr, 'font-size': '12', 'font-weight': '600', style: svgHalo('--content', '#f8f7f3') }, s.name));
          layerClusters.appendChild(g);
        });
        [1.55, -1.55].forEach(function (zPos) {
          var py = zy(zPos), g = mkSvg('g', { style: 'pointer-events:none;' });
          g.appendChild(mkSvg('rect', { x: CENTER - 98, y: fmt(py - 11, 1), width: 196, height: 22, rx: 4, fill: 'var(--card, #ffffff)', 'fill-opacity': '0.94', stroke: 'var(--error, #dc2626)' }));
          g.appendChild(mkSvg('text', { x: CENTER, y: fmt(py + 4, 1), 'text-anchor': 'middle', fill: 'var(--error, #dc2626)', 'font-size': '12', 'font-weight': '600' }, 'Dead Zone / Unmapped Hole'));
          layerClusters.appendChild(g);
        });
      } else {
        var collapseLabelOffsets = { circle: [-54, -76], star: [54, -76], diamond: [54, 88], trefoil: [-54, 88], squircle: [0, -96] };
        math.SHAPES.forEach(function (s) {
          var enc = Math.abs(st.beta - 1.0) < 0.01 ? { mu: s.mu, sigma: s.sigma } : math.encodeShape(s.id, { mode: 'vae', beta: st.beta });
          var cx = zx(enc.mu[0]), cy = zy(enc.mu[1]), clr = col(s.colorVar, s.fallbackColor);
          var g = mkSvg('g', { 'data-shape': s.id, style: 'cursor:pointer;' });
          g.appendChild(mkSvg('title', null, 'Click to jump to ' + s.name + ' (' + fmt(enc.mu[0], 2) + ', ' + fmt(enc.mu[1], 2) + ')'));
          g.appendChild(mkSvg('ellipse', { cx: fmt(cx, 1), cy: fmt(cy, 1), rx: fmt(2 * enc.sigma[0] * SCALE, 1), ry: fmt(2 * enc.sigma[1] * SCALE, 1), fill: clr, 'fill-opacity': '0.16', stroke: clr, 'stroke-opacity': '0.35' }));
          g.appendChild(mkSvg('ellipse', { cx: fmt(cx, 1), cy: fmt(cy, 1), rx: fmt(enc.sigma[0] * SCALE, 1), ry: fmt(enc.sigma[1] * SCALE, 1), fill: 'none', stroke: clr, 'stroke-opacity': '0.8', 'stroke-width': '1.6' }));
          g.appendChild(mkSvg('circle', { cx: fmt(cx, 1), cy: fmt(cy, 1), r: '4', fill: clr, stroke: 'var(--card, #ffffff)', 'stroke-width': '1.2' }));
          var off = st.beta >= 3.2 && collapseLabelOffsets[s.id];
          var lx = off ? CENTER + off[0] : cx;
          var ly = off ? CENTER + off[1] : cy - enc.sigma[1] * SCALE - 5;
          g.appendChild(mkSvg('text', { x: fmt(lx, 1), y: fmt(ly, 1), 'text-anchor': 'middle', fill: clr, 'font-size': '12', 'font-weight': '600', style: svgHalo('--content', '#f8f7f3') }, s.name));
          layerClusters.appendChild(g);
        });
      }
    }

    function drawEndpointBadge(x, y, label, dxOff, dyOff) {
      var g = mkSvg('g', { style: 'pointer-events:none;' });
      if (Math.hypot(dxOff, dyOff) > 10) {
        g.appendChild(mkSvg('line', { x1: fmt(x, 1), y1: fmt(y, 1), x2: fmt(x + dxOff, 1), y2: fmt(y + dyOff, 1), stroke: 'var(--foreground, #1c1917)', 'stroke-width': '1.2', 'stroke-opacity': '0.55' }));
      }
      g.appendChild(mkSvg('circle', { cx: fmt(x, 1), cy: fmt(y, 1), r: '4.5', fill: 'var(--card, #ffffff)', stroke: 'var(--foreground, #1c1917)', 'stroke-width': '1.8' }));
      var bx = clamp(x + dxOff, PAD + 16, PAD + PLOT - 16);
      var by = clamp(y + dyOff, PAD + 12, PAD + PLOT - 12);
      if (label.length > 1) {
        g.appendChild(mkSvg('rect', { x: fmt(bx - 16, 1), y: fmt(by - 9, 1), width: '32', height: '18', rx: '9', fill: 'var(--card, #ffffff)', stroke: 'var(--foreground, #1c1917)', 'stroke-width': '1.6' }));
      } else {
        g.appendChild(mkSvg('circle', { cx: fmt(bx, 1), cy: fmt(by, 1), r: '9.5', fill: 'var(--card, #ffffff)', stroke: 'var(--foreground, #1c1917)', 'stroke-width': '1.6' }));
      }
      g.appendChild(mkSvg('text', { x: fmt(bx, 1), y: fmt(by + 4, 1), 'text-anchor': 'middle', fill: 'var(--foreground, #1c1917)', 'font-size': '12', 'font-weight': '700' }, label));
      layerInterp.appendChild(g);
    }

    function renderInterp() {
      var pts = getEndpoints(), zA = pts[0], zB = pts[1];
      var xA = zx(zA[0]), yA = zy(zA[1]), xB = zx(zB[0]), yB = zy(zB[1]);
      var distPx = Math.hypot(xB - xA, yB - yA);
      layerInterp.innerHTML = '';
      layerInterp.appendChild(mkSvg('line', { x1: fmt(xA, 1), y1: fmt(yA, 1), x2: fmt(xB, 1), y2: fmt(yB, 1), stroke: 'var(--foreground, #1c1917)', 'stroke-width': '1.8', 'stroke-dasharray': '5 4', 'stroke-opacity': '0.65' }));
      if (st.startId === st.endId || distPx < 4) {
        drawEndpointBadge(xA, yA, 'A=B', 0, 18);
      } else if (distPx < 30) {
        drawEndpointBadge(xA, yA, 'A', -15, 18);
        drawEndpointBadge(xB, yB, 'B', 15, 18);
      } else {
        drawEndpointBadge(xA, yA, 'A', 0, 18);
        drawEndpointBadge(xB, yB, 'B', 0, 18);
      }
      layerInterp.appendChild(mkSvg('circle', { cx: fmt(zx(zA[0] + (zB[0] - zA[0]) * st.t), 1), cy: fmt(zy(zA[1] + (zB[1] - zA[1]) * st.t), 1), r: '5.5', fill: 'var(--accent, #0891b2)', stroke: 'var(--card, #ffffff)', 'stroke-width': '1.6' }));
      var frames = math.interpolateLatent(zA, zB, 7, st.mode, st.beta), activeIdx = Math.round(st.t * (frames.length - 1));
      filmstrip.innerHTML = '';
      frames.forEach(function (f, idx) {
        var fClr = shapeColor(math, f.decoded.nearestId, f.decoded.isHole);
        var miniSvg = mkSvg('svg', { viewBox: '0 0 100 100', width: '100%', class: 'block h-14' });
        drawShape(miniSvg, f.decoded, fClr);
        var card = mkEl('button', { type: 'button', 'aria-pressed': String(idx === activeIdx), className: 'rounded-md p-1.5 text-center transition-colors', style: 'cursor:pointer;background:var(--card, #ffffff);border:' + (idx === activeIdx ? '2px solid var(--primary, #2563eb)' : '1px solid var(--card-border, #e5e1d8)') + ';' }, [
          miniSvg,
          mkEl('div', { style: 'font-size:12px;font-variant-numeric:tabular-nums;color:' + (f.decoded.isHole ? 'var(--error, #dc2626)' : 'var(--muted-foreground, #57534e)') + ';', text: fmt(f.t, 2) })
        ]);
        card.addEventListener('click', function () {
          stopAnim();
          st.t = f.t;
          interpSlider.value = fmt(st.t, 2);
          renderInterp();
          setZ(f.z[0], f.z[1], true);
        });
        filmstrip.appendChild(card);
      });
      interpTLabel.textContent = 't = ' + fmt(st.t, 2);
    }

    function renderReadouts() {
      var dec = math.decodeLatent(st.z1, st.z2, { mode: st.mode, beta: st.beta });
      var clr = shapeColor(math, dec.nearestId, dec.isHole);
      var nearName = shapeById(dec.nearestId).name;
      cursorHandle.setAttribute('transform', 'translate(' + fmt(zx(st.z1), 1) + ',' + fmt(zy(st.z2), 1) + ')');
      cursorDot.setAttribute('fill', clr);
      var flipBelow = st.z2 > 2.4 || (st.mode === 'ae' && st.z1 > -1.85 && st.z1 < 1.85 && ((st.z2 >= 0.78 && st.z2 <= 1.60) || (st.z2 >= -2.0 && st.z2 <= -1.52)));
      cursorTag.setAttribute('x', st.z1 > 2.0 ? '-13' : '13');
      cursorTag.setAttribute('y', flipBelow ? '20' : '-11');
      cursorTag.setAttribute('text-anchor', st.z1 > 2.0 ? 'end' : 'start');
      cursorTag.textContent = '(' + fmt(st.z1, 1) + ', ' + fmt(st.z2, 1) + ')';
      drawShape(decodedSvg, dec, clr);
      paintGrid8x8(gridObj.rects, dec.grid8x8, clr);
      holeBadge.hidden = !dec.isHole;
      holeBadge.classList.toggle('hidden', !dec.isHole);
      coordsReadout.textContent = 'z = (' + fmt(st.z1, 2) + ', ' + fmt(st.z2, 2) + ')  |  β = ' + fmt(st.beta, 2);
      priorReadout.textContent = 'Prior density p(z) = ' + fmt(dec.priorDensity, 4);
      qualityReadout.textContent = 'Decode quality: ' + Math.round(dec.qualityScore * 100) + '% (' + (dec.isHole ? 'Dead Zone' : nearName) + ')';
      weightsHeading.textContent = dec.isHole ? 'Nearest Anchor Weights (Unreliable in Dead Zone)' : 'Decoder Shape Weights';
      weightsHeading.style.color = dec.isHole ? 'var(--error, #dc2626)' : 'var(--muted-foreground, #57534e)';
      math.SHAPES.forEach(function (s) {
        var w = dec.weights && dec.weights[s.id] !== undefined ? dec.weights[s.id] : 0;
        weightBars[s.id].fill.style.width = Math.round(w * 100) + '%';
        weightBars[s.id].fill.style.opacity = dec.isHole ? '0.55' : '1';
        weightBars[s.id].pct.textContent = Math.round(w * 100) + '%';
      });
    }

    function renderControls() {
      btnVae.setAttribute('style', btnStyle(st.mode === 'vae'));
      btnAe.setAttribute('style', btnStyle(st.mode === 'ae', 'error'));
      btnGrid.setAttribute('style', btnStyle(st.showGrid));
      btnGrid.setAttribute('aria-pressed', String(st.showGrid));
    }

    function renderAll() { renderControls(); renderGridLayer(); renderClustersLayer(); renderInterp(); renderReadouts(); }
    function stopAnim() {
      if (st.animId !== null) { cancelAnimationFrame(st.animId); st.animId = null; btnAnimate.textContent = 'Animate Morph'; btnAnimate.setAttribute('style', btnStyle(false)); }
    }
    function setZ(z1, z2, emit) {
      st.z1 = clamp(Number(z1) || 0, -3.05, 3.05); st.z2 = clamp(Number(z2) || 0, -3.05, 3.05);
      renderReadouts();
      if (emit && typeof cbs.onZChange === 'function') cbs.onZChange(st.z1, st.z2);
    }
    function setMode(mode, emit) {
      var next = mode === 'ae' ? 'ae' : 'vae';
      if (next === st.mode) return;
      st.mode = next; renderAll();
      if (emit && typeof cbs.onModeChange === 'function') cbs.onModeChange(st.mode);
    }
    function setBeta(beta) { st.beta = clamp(Number(beta), 0, 5); renderGridLayer(); renderClustersLayer(); renderInterp(); renderReadouts(); }
    function samplePrior() { stopAnim(); setZ(clamp(math.sampleNormal(), -3.05, 3.05), clamp(math.sampleNormal(), -3.05, 3.05), true); }
    function reset() {
      stopAnim();
      st.mode = 'vae';
      st.z1 = 0.0;
      st.z2 = 0.85;
      st.beta = 1.0;
      st.showGrid = true;
      st.startId = 'circle';
      st.endId = 'star';
      st.t = 0.5;
      selStart.value = st.startId;
      selEnd.value = st.endId;
      interpSlider.value = fmt(st.t, 2);
      renderAll();
    }

    btnVae.addEventListener('click', function () { setMode('vae', true); });
    btnAe.addEventListener('click', function () { setMode('ae', true); });
    btnSample.addEventListener('click', samplePrior);
    btnGrid.addEventListener('click', function () { st.showGrid = !st.showGrid; renderControls(); renderGridLayer(); });
    selStart.addEventListener('change', function () { st.startId = selStart.value; renderInterp(); });
    selEnd.addEventListener('change', function () { st.endId = selEnd.value; renderInterp(); });
    interpSlider.addEventListener('input', function () {
      stopAnim(); st.t = clamp(parseFloat(interpSlider.value), 0, 1);
      var pts = getEndpoints(); renderInterp();
      setZ(pts[0][0] + (pts[1][0] - pts[0][0]) * st.t, pts[0][1] + (pts[1][1] - pts[0][1]) * st.t, true);
    });
    btnAnimate.addEventListener('click', function () {
      if (st.animId !== null) { stopAnim(); return; }
      btnAnimate.textContent = 'Pause Morph'; btnAnimate.setAttribute('style', btnStyle(true));
      var lastTs = null, dir = st.t >= 0.99 ? -1 : 1;
      function tick(ts) {
        if (lastTs !== null) {
          st.t += dir * Math.min(0.05, (ts - lastTs) / 1000) * 0.45;
          if (st.t >= 1) { st.t = 1; dir = -1; } else if (st.t <= 0) { st.t = 0; dir = 1; }
          interpSlider.value = fmt(st.t, 2);
          var pts = getEndpoints(); renderInterp();
          setZ(pts[0][0] + (pts[1][0] - pts[0][0]) * st.t, pts[0][1] + (pts[1][1] - pts[0][1]) * st.t, false);
        }
        lastTs = ts; st.animId = requestAnimationFrame(tick);
      }
      st.animId = requestAnimationFrame(tick);
    });

    function findTargetShape(ev, svgPt) {
      var node = ev.target;
      while (node && node !== planeSvg) {
        var id = node.getAttribute && node.getAttribute('data-shape');
        if (id) return id;
        node = node.parentNode;
      }
      var bestId = null, bestD = 14;
      for (var i = 0; i < math.SHAPES.length; i++) {
        var s = math.SHAPES[i], anc = getShapeAnchor(s);
        var d = Math.hypot(svgPt.x - zx(anc[0]), svgPt.y - zy(anc[1]));
        if (d < bestD) { bestD = d; bestId = s.id; }
      }
      return bestId;
    }

    planeSvg.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      stopAnim(); st.dragging = true; cursorHandle.style.cursor = 'grabbing';
      try { planeSvg.setPointerCapture(e.pointerId); } catch (_) {}
      var p = clientToSvg(planeSvg, e.clientX, e.clientY), z = svgToZ(p.x, p.y);
      st.downClient = [e.clientX, e.clientY];
      st.downShape = findTargetShape(e, p);
      setZ(z[0], z[1], true);
    });
    planeSvg.addEventListener('pointermove', function (e) {
      if (!st.dragging) return;
      var p = clientToSvg(planeSvg, e.clientX, e.clientY), z = svgToZ(p.x, p.y);
      setZ(z[0], z[1], true);
    });
    function endPlaneDrag(e) {
      if (st.dragging && st.downShape && st.downClient && e && e.type === 'pointerup') {
        if (Math.hypot(e.clientX - st.downClient[0], e.clientY - st.downClient[1]) < 4) {
          var anc = getShapeAnchor(shapeById(st.downShape));
          setZ(anc[0], anc[1], true);
        }
      }
      st.dragging = false; st.downClient = null; st.downShape = null; cursorHandle.style.cursor = 'grab';
    }
    planeSvg.addEventListener('pointerup', endPlaneDrag);
    planeSvg.addEventListener('pointercancel', endPlaneDrag);

    renderAll();
    return { setMode: function (m) { setMode(m, false); }, setZ: function (z1, z2) { setZ(z1, z2, false); }, setBeta: setBeta, samplePrior: samplePrior, reset: reset, destroy: function () { stopAnim(); containerEl.innerHTML = ''; } };
  }

  /* ============================================================================
   * 2. ELBO Tug-of-War, Beta-VAE & Mini-Training Dynamics Lab
   * ========================================================================== */
  function mountElboLab(containerEl, callbacks) {
    if (!containerEl) return null;
    var math = getMath(), cbs = callbacks || {}, uid = ++uidSeq;
    var st = { beta: 1.0, mu: 1.1, sigma: 0.45, shapeId: 'star', epoch: 30, playing: false, timerId: null, activeTerm: null, hoverTerm: null, dragTarget: null };

    function shapeById(id) { for (var i = 0; i < math.SHAPES.length; i++) if (math.SHAPES[i].id === id) return math.SHAPES[i]; return math.SHAPES[1] || math.SHAPES[0]; }

    containerEl.innerHTML = '';
    var rootWrap = mkEl('div', { className: 'space-y-5', style: 'color:var(--foreground, #1c1917);font-size:14px;' });

    var termRecon = mkEl('button', { id: 'elbo-term-recon', type: 'button', className: 'px-2.5 py-1 rounded-md font-semibold transition-colors', style: 'cursor:pointer;font-size:14px;border:1px solid var(--primary, #2563eb);background:color-mix(in srgb, var(--primary, #2563eb) 10%, var(--card, #ffffff));color:var(--primary, #2563eb);', text: 'Reconstruction Error' });
    var termKl = mkEl('button', { id: 'elbo-term-kl', type: 'button', className: 'px-2.5 py-1 rounded-md font-semibold transition-colors', style: 'cursor:pointer;font-size:14px;border:1px solid var(--warning, #d97706);background:color-mix(in srgb, var(--warning, #d97706) 10%, var(--card, #ffffff));color:var(--warning, #d97706);' }, [
      document.createTextNode('β · D'),
      mkSub('KL'),
      document.createTextNode('(q'),
      mkSub('φ'),
      document.createTextNode('(z|x) ∥ p(z))')
    ]);
    rootWrap.appendChild(mkEl('div', { className: 'rounded-lg px-4 py-3 flex flex-wrap items-center justify-center gap-2', style: 'background:var(--content, #f5f3ee);border:1px solid var(--card-border, #e5e1d8);font-size:15px;' }, [
      mkEl('span', { className: 'font-serif italic font-semibold' }, [document.createTextNode('ℒ'), mkSub('ELBO'), document.createTextNode(' =')]),
      termRecon,
      mkEl('span', { className: 'font-semibold', text: '+' }),
      termKl,
      mkEl('span', { className: 'w-full text-center', style: 'font-size:12px;color:var(--muted-foreground, #57534e);', text: 'Hover or click either term to highlight its contribution below.' })
    ]));

    // Part A
    var btnPresetAe = mkBtn('preset-beta-ae', 'β = 0 (Pure AE)'), btnPresetVae = mkBtn('preset-beta-vae', 'β = 1 (Balanced VAE)'), btnPresetCol = mkBtn('preset-beta-collapse', 'β = 4 (Posterior Collapse)');
    var sBeta = mkSlider('elbo-beta-slider', 'KL Weight β', 0, 5, 0.05, st.beta);
    var sMu = mkSlider('elbo-mu-slider', 'Posterior Mean μ', -2.2, 2.2, 0.05, st.mu);
    var sSig = mkSlider('elbo-sigma-slider', 'Posterior Std σ', 0.2, 1.8, 0.05, st.sigma);

    var gaussSvg = mkSvg('svg', { id: 'elbo-gaussian-svg', viewBox: '0 0 540 240', width: '100%', className: 'block rounded-lg', style: 'touch-action:none;user-select:none;background:var(--content, #f8f7f3);border:1px solid var(--card-border, #e5e1d8);' });
    var klFormulaBar = mkEl('div', {
      id: 'elbo-kl-formula',
      className: 'rounded-md px-3 py-2',
      style: 'font-size:12px;line-height:1.5;font-variant-numeric:tabular-nums;background:var(--card, #ffffff);border:1px solid var(--card-border, #e5e1d8);color:var(--foreground, #1c1917);overflow-x:auto;'
    });
    var klPanelWrap = mkEl('div', { className: 'lg:col-span-7 space-y-1.5 rounded-lg p-1.5 transition-all' }, [
      gaussSvg,
      klFormulaBar,
      mkEl('div', { style: 'font-size:12px;color:var(--muted-foreground, #57534e);' }, [
        document.createTextNode('Drag the μ peak or σ shoulder handles directly to reshape q'),
        mkSub('φ'),
        document.createTextNode('(z|x).')
      ])
    ]);

    var lossBarSvg = mkSvg('svg', { id: 'elbo-loss-bar-svg', viewBox: '0 0 320 110', width: '100%', className: 'block rounded-md', style: 'background:var(--content, #f8f7f3);border:1px solid var(--card-border, #e5e1d8);' });
    var regimeBadge = mkEl('div', { id: 'elbo-regime-badge', className: 'rounded-md px-3 py-2 space-y-0.5', style: 'font-size:13px;' });
    var inputShapeSvg = mkSvg('svg', { viewBox: '0 0 100 100', width: '100%', class: 'block rounded', style: 'background:var(--card, #ffffff);border:1px solid var(--card-border, #e5e1d8);' });
    var reconShapeSvg = mkSvg('svg', { viewBox: '0 0 100 100', width: '100%', class: 'block rounded', style: 'background:var(--card, #ffffff);border:1px solid var(--card-border, #e5e1d8);' });
    var inputGrid = buildGrid8x8(), reconGrid = buildGrid8x8();

    var shapeSelect = mkEl('select', {
      id: 'elbo-shape-select',
      'aria-label': 'Select input shape for reconstruction comparison',
      className: 'rounded px-2 py-0.5',
      style: 'background:var(--card, #ffffff);color:var(--foreground, #1c1917);border:1px solid var(--border, #d6d1c4);font-size:12px;cursor:pointer;'
    });
    math.SHAPES.forEach(function (s) { shapeSelect.appendChild(mkEl('option', { value: s.id, text: s.name })); });
    shapeSelect.value = st.shapeId;
    var inputLabel = mkEl('div', { className: 'text-center font-medium', style: 'font-size:12px;', text: 'Input x (Star)' });

    var reconPanelWrap = mkEl('div', { className: 'rounded-md p-2.5 space-y-2 transition-all', style: 'background:var(--content, #f6f4ef);border:1px solid var(--card-border, #e5e1d8);' }, [
      mkEl('div', { className: 'flex flex-wrap items-center justify-between gap-2', style: 'font-size:12px;' }, [
        mkEl('div', { className: 'flex flex-wrap items-center gap-1.5' }, [
          mkEl('span', { className: 'font-semibold', text: 'Input x vs Reconstructed x̂' }),
          shapeSelect
        ]),
        mkEl('span', { style: 'color:var(--muted-foreground, #57534e);', text: 'Reacts to β & σ' })
      ]),
      mkEl('div', { className: 'grid grid-cols-2 gap-3' }, [
        mkEl('div', { className: 'space-y-1' }, [inputLabel, mkEl('div', { className: 'grid grid-cols-2 gap-1.5' }, [inputShapeSvg, inputGrid.svg])]),
        mkEl('div', { className: 'space-y-1' }, [mkEl('div', { className: 'text-center font-medium', style: 'font-size:12px;', text: 'Reconstructed x̂' }), mkEl('div', { className: 'grid grid-cols-2 gap-1.5' }, [reconShapeSvg, reconGrid.svg])])
      ])
    ]);

    rootWrap.appendChild(mkEl('div', { className: 'space-y-4 pt-1' }, [
      mkEl('div', { className: 'flex flex-wrap items-center justify-between gap-2' }, [
        mkEl('div', { className: 'font-semibold', style: 'font-size:15px;', text: 'Part A — 1D Gaussian KL & Reconstruction Trade-Off' }),
        mkEl('div', { className: 'flex flex-wrap gap-2' }, [btnPresetAe, btnPresetVae, btnPresetCol])
      ]),
      mkEl('div', { className: 'grid grid-cols-1 sm:grid-cols-3 gap-3' }, [sBeta.wrap, sMu.wrap, sSig.wrap]),
      mkEl('div', { className: 'grid grid-cols-1 lg:grid-cols-12 gap-4 items-start' }, [klPanelWrap, mkEl('div', { className: 'lg:col-span-5 space-y-3' }, [lossBarSvg, regimeBadge, reconPanelWrap])])
    ]));

    // Part B
    var btnPlay = mkBtn('train-play-btn', 'Play'), btnStep = mkBtn('train-step-btn', 'Step +5'), btnReset = mkBtn('train-reset-btn', 'Reset');
    var epochSlider = mkEl('input', { id: 'train-epoch-slider', type: 'range', min: '0', max: '100', step: '1', value: String(st.epoch), className: 'w-28 sm:w-40', style: 'accent-color:var(--primary, #2563eb);' });
    var epochReadout = mkEl('span', { id: 'train-epoch-readout', style: 'font-variant-numeric:tabular-nums;font-size:13px;font-weight:600;' });
    var trainLatentSvg = mkSvg('svg', { id: 'train-latent-svg', viewBox: '0 0 320 320', width: '100%', class: 'block rounded-lg', style: 'background:var(--content, #f8f7f3);border:1px solid var(--card-border, #e5e1d8);' });
    var trainLossSvg = mkSvg('svg', { id: 'train-loss-svg', viewBox: '0 0 380 240', width: '100%', class: 'block rounded-lg', style: 'background:var(--content, #f8f7f3);border:1px solid var(--card-border, #e5e1d8);' });
    var trainShapeLegend = mkEl('div', { id: 'train-shape-legend', className: 'flex flex-wrap items-center gap-2 pt-1', style: 'font-size:12px;color:var(--muted-foreground, #57534e);' });
    math.SHAPES.forEach(function (s) {
      trainShapeLegend.appendChild(mkEl('span', { className: 'inline-flex items-center gap-1' }, [
        mkEl('span', { style: 'display:inline-block;width:9px;height:9px;border-radius:9999px;background:' + col(s.colorVar, s.fallbackColor) + ';flex-shrink:0;' }),
        document.createTextNode(s.name)
      ]));
    });

    rootWrap.appendChild(mkEl('div', { className: 'pt-4 space-y-3', style: 'border-top:1px solid var(--border, #d6d1c4);' }, [
      mkEl('div', { className: 'flex flex-wrap items-center justify-between gap-2' }, [
        mkEl('div', { className: 'font-semibold', style: 'font-size:15px;', text: 'Part B — Training Dynamics Simulator (Epochs 0 → 100)' }),
        mkEl('div', { className: 'flex flex-wrap items-center gap-2' }, [btnPlay, btnStep, btnReset, epochSlider, epochReadout])
      ]),
      mkEl('div', { className: 'grid grid-cols-1 md:grid-cols-12 gap-4 items-center' }, [
        mkEl('div', { className: 'md:col-span-5 space-y-1' }, [trainLatentSvg, trainShapeLegend, mkEl('div', { style: 'font-size:12px;color:var(--muted-foreground, #57534e);', text: 'Cluster equilibria + KL pull (amber) vs Recon push (blue).' })]),
        mkEl('div', { className: 'md:col-span-7 space-y-1' }, [trainLossSvg, mkEl('div', { style: 'font-size:12px;color:var(--muted-foreground, #57534e);', text: 'Loss trajectories synced to current β.' })])
      ])
    ]));
    containerEl.appendChild(rootWrap);

    var GX0 = 44, GX1 = 516, GY_BASE = 204, GY_TOP = 44, G_ZMIN = -3.4, G_ZMAX = 3.4;
    function gx(z) { return GX0 + ((z - G_ZMIN) / (G_ZMAX - G_ZMIN)) * (GX1 - GX0); }
    function gSvgToZ(x) { return G_ZMIN + ((x - GX0) / (GX1 - GX0)) * (G_ZMAX - G_ZMIN); }
    var gaussDyn = mkSvg('g'), muHandle = mkSvg('g', { id: 'elbo-mu-handle', style: 'cursor:ew-resize;' }), sigmaHandle = mkSvg('g', { id: 'elbo-sigma-handle', style: 'cursor:ew-resize;' });
    gaussSvg.appendChild(gaussDyn); gaussSvg.appendChild(muHandle); gaussSvg.appendChild(sigmaHandle);

    function renderGaussian() {
      var peakQ = math.gaussianPdf1D(st.mu, st.mu, st.sigma), yMax = Math.max(0.85, Math.min(2.15, peakQ * 1.15));
      function gy(d) { return GY_BASE - (d / yMax) * (GY_BASE - GY_TOP); }
      gaussDyn.innerHTML = '';
      gaussDyn.appendChild(mkSvg('line', { x1: GX0, y1: GY_BASE, x2: GX1, y2: GY_BASE, stroke: 'var(--border, #d6d1c4)', 'stroke-width': '1.2' }));
      [0.5, 1.0, 1.5].forEach(function (yv) {
        if (yv > yMax * 0.96) return;
        var y = gy(yv);
        gaussDyn.appendChild(mkSvg('line', { x1: GX0, y1: fmt(y, 1), x2: GX1, y2: fmt(y, 1), stroke: 'var(--border, #d6d1c4)', 'stroke-opacity': '0.35', 'stroke-dasharray': '3 3' }));
        gaussDyn.appendChild(mkSvg('text', { x: GX0 - 6, y: fmt(y + 4, 1), 'text-anchor': 'end', fill: 'var(--muted-foreground, #57534e)', 'font-size': '12' }, fmt(yv, 1)));
      });
      [-3, -2, -1, 0, 1, 2, 3].forEach(function (t) {
        var x = gx(t);
        gaussDyn.appendChild(mkSvg('line', { x1: fmt(x, 1), y1: GY_TOP, x2: fmt(x, 1), y2: GY_BASE, stroke: 'var(--border, #d6d1c4)', 'stroke-opacity': t === 0 ? '0.7' : '0.35', 'stroke-dasharray': t === 0 ? 'none' : '3 3' }));
        gaussDyn.appendChild(mkSvg('text', { x: fmt(x, 1), y: GY_BASE + 18, 'text-anchor': 'middle', fill: 'var(--muted-foreground, #57534e)', 'font-size': '12' }, t));
      });
      var N = 96, ptsP = [], ptsQ = [];
      for (var i = 0; i <= N; i++) {
        var z = G_ZMIN + (i / N) * (G_ZMAX - G_ZMIN), px = fmt(gx(z), 1);
        ptsP.push([px, fmt(gy(math.gaussianPdf1D(z, 0, 1)), 1)]);
        ptsQ.push([px, fmt(gy(math.gaussianPdf1D(z, st.mu, st.sigma)), 1)]);
      }
      var dMismatch = 'M ' + ptsQ.map(function (p) { return p[0] + ' ' + p[1]; }).join(' L ') + ' L ' + ptsP.slice().reverse().map(function (p) { return p[0] + ' ' + p[1]; }).join(' L ') + ' Z';
      gaussDyn.appendChild(mkSvg('path', { d: dMismatch, fill: 'var(--warning, #d97706)', 'fill-opacity': '0.22', 'fill-rule': 'evenodd' }));
      gaussDyn.appendChild(mkSvg('path', { d: 'M ' + ptsP.map(function (p) { return p[0] + ' ' + p[1]; }).join(' L '), fill: 'none', stroke: 'var(--muted-foreground, #57534e)', 'stroke-width': '2', 'stroke-dasharray': '5 4' }));
      gaussDyn.appendChild(mkSvg('path', { d: 'M ' + ptsQ.map(function (p) { return p[0] + ' ' + p[1]; }).join(' L '), fill: 'none', stroke: 'var(--primary, #2563eb)', 'stroke-width': '2.6' }));
      gaussDyn.appendChild(mkSvg('text', { x: GX0 + 6, y: 18, fill: 'var(--muted-foreground, #57534e)', 'font-size': '12' }, '-- p(z) = N(0,1)'));
      var qLegend = mkSvg('text', { x: GX0 + 148, y: 18, fill: 'var(--primary, #2563eb)', 'font-size': '12', 'font-weight': '600' }, '— q');
      qLegend.appendChild(mkSvg('tspan', { dy: '3', 'font-size': '12' }, 'φ'));
      qLegend.appendChild(mkSvg('tspan', { dy: '-3', 'font-size': '12' }, '(z|x) = N(μ, σ²)'));
      gaussDyn.appendChild(qLegend);
      gaussDyn.appendChild(mkSvg('text', { x: GX1 - 4, y: 18, 'text-anchor': 'end', fill: 'var(--warning, #d97706)', 'font-size': '12', 'font-weight': '600' }, 'KL mismatch'));

      var mx = gx(st.mu), my = gy(peakQ), sx = gx(clamp(st.mu + st.sigma, G_ZMIN + 0.1, G_ZMAX - 0.1)), sy = gy(math.gaussianPdf1D(st.mu + st.sigma, st.mu, st.sigma));
      gaussDyn.appendChild(mkSvg('line', { x1: fmt(mx, 1), y1: fmt(my, 1), x2: fmt(mx, 1), y2: GY_BASE, stroke: 'var(--primary, #2563eb)', 'stroke-dasharray': '3 3', 'stroke-opacity': '0.55' }));
      gaussDyn.appendChild(mkSvg('line', { x1: fmt(mx, 1), y1: fmt(sy, 1), x2: fmt(sx, 1), y2: fmt(sy, 1), stroke: 'var(--accent, #0891b2)', 'stroke-width': '1.6', 'stroke-dasharray': '3 2' }));

      muHandle.innerHTML = ''; muHandle.setAttribute('transform', 'translate(' + fmt(mx, 1) + ',' + fmt(my, 1) + ')');
      muHandle.appendChild(mkSvg('circle', { r: '20', fill: 'transparent' }));
      muHandle.appendChild(mkSvg('circle', { r: '6.5', fill: 'var(--primary, #2563eb)', stroke: 'var(--card, #ffffff)', 'stroke-width': '2' }));
      muHandle.appendChild(mkSvg('text', { x: '0', y: '-11', 'text-anchor': 'middle', fill: 'var(--primary, #2563eb)', 'font-size': '12', 'font-weight': '700', style: svgHalo('--content', '#f8f7f3') }, 'μ'));

      var sigFlip = st.mu + st.sigma > 2.6;
      sigmaHandle.innerHTML = ''; sigmaHandle.setAttribute('transform', 'translate(' + fmt(sx, 1) + ',' + fmt(sy, 1) + ')');
      sigmaHandle.appendChild(mkSvg('circle', { r: '20', fill: 'transparent' }));
      sigmaHandle.appendChild(mkSvg('rect', { x: '-5.5', y: '-5.5', width: '11', height: '11', rx: '2', fill: 'var(--accent, #0891b2)', stroke: 'var(--card, #ffffff)', 'stroke-width': '2' }));
      sigmaHandle.appendChild(mkSvg('text', { x: sigFlip ? '-11' : '11', y: '4', 'text-anchor': sigFlip ? 'end' : 'start', fill: 'var(--accent, #0891b2)', 'font-size': '12', 'font-weight': '700', style: svgHalo('--content', '#f8f7f3') }, 'μ+σ'));

      var mu2 = st.mu * st.mu, sig2 = st.sigma * st.sigma;
      var lnSig2 = Math.log(sig2);
      if (Math.abs(lnSig2) < 0.0005) lnSig2 = 0;
      var kl1 = math.kl1D(st.mu, st.sigma);
      if (Math.abs(kl1) < 0.0005) kl1 = 0;
      var isZeroKl = kl1 < 0.005;
      var cStr = lnSig2 < 0 ? '(' + fmt(lnSig2, 3) + ')' : fmt(lnSig2, 3);
      klFormulaBar.innerHTML = '';
      klFormulaBar.style.borderColor = isZeroKl ? 'var(--success, #059669)' : 'var(--card-border, #e5e1d8)';
      klFormulaBar.appendChild(mkEl('span', { className: 'font-semibold' }, [document.createTextNode('D'), mkSub('KL')]));
      klFormulaBar.appendChild(document.createTextNode(' = ½(μ'));
      klFormulaBar.appendChild(mkSup('2'));
      klFormulaBar.appendChild(document.createTextNode(' + σ'));
      klFormulaBar.appendChild(mkSup('2'));
      klFormulaBar.appendChild(document.createTextNode(' − ln(σ'));
      klFormulaBar.appendChild(mkSup('2'));
      klFormulaBar.appendChild(document.createTextNode(') − 1) = ½(' + fmt(mu2, 3) + ' + ' + fmt(sig2, 3) + ' − ' + cStr + ' − 1) = '));
      klFormulaBar.appendChild(mkEl('span', {
        style: 'font-weight:700;color:' + (isZeroKl ? 'var(--success, #059669)' : 'var(--warning, #d97706)') + ';',
        text: fmt(kl1, 3) + ' nats' + (isZeroKl ? ' (exact match)' : '')
      }));
    }

    function renderLossAndRecon() {
      var m = math.computeElboMetrics(st.mu, st.sigma, st.beta), hl = st.hoverTerm || st.activeTerm, maxLoss = Math.max(3.2, m.totalLoss * 1.15), BX = 76, BW = 178;
      lossBarSvg.innerHTML = '';
      [
        { label: 'Total', y: 20, val: m.totalLoss, stacked: true },
        { label: 'Recon', y: 50, val: m.reconLoss, color: 'var(--primary, #2563eb)', dim: hl === 'kl' },
        { label: 'β·KL', y: 80, val: m.weightedKl, color: 'var(--warning, #d97706)', dim: hl === 'recon' }
      ].forEach(function (r) {
        lossBarSvg.appendChild(mkSvg('text', { x: 10, y: r.y + 13, fill: 'var(--foreground, #1c1917)', 'font-size': '12', 'font-weight': '600' }, r.label));
        lossBarSvg.appendChild(mkSvg('rect', { x: BX, y: r.y, width: BW, height: 16, rx: 4, fill: 'var(--card, #ffffff)', stroke: 'var(--border, #d6d1c4)', 'stroke-width': '0.8' }));
        if (r.stacked) {
          var w1 = clamp((m.reconLoss / maxLoss) * BW, 0, BW), w2 = clamp((m.weightedKl / maxLoss) * BW, 0, BW - w1);
          lossBarSvg.appendChild(mkSvg('rect', { x: BX, y: r.y, width: fmt(w1, 1), height: 16, rx: 3, fill: 'var(--primary, #2563eb)', 'fill-opacity': hl === 'kl' ? '0.28' : '0.9' }));
          lossBarSvg.appendChild(mkSvg('rect', { x: fmt(BX + w1, 1), y: r.y, width: fmt(w2, 1), height: 16, rx: 3, fill: 'var(--warning, #d97706)', 'fill-opacity': hl === 'recon' ? '0.28' : '0.9' }));
        } else {
          lossBarSvg.appendChild(mkSvg('rect', { x: BX, y: r.y, width: fmt(clamp((r.val / maxLoss) * BW, 0, BW), 1), height: 16, rx: 3, fill: r.color, 'fill-opacity': r.dim ? '0.28' : '0.92' }));
        }
        lossBarSvg.appendChild(mkSvg('text', { x: 310, y: r.y + 13, 'text-anchor': 'end', fill: 'var(--foreground, #1c1917)', 'font-size': '12', style: 'font-variant-numeric:tabular-nums;' }, fmt(r.val, 2)));
      });

      var tone = m.regime === 'collapsing' ? 'var(--error, #dc2626)' : (m.regime === 'memorizing' ? 'var(--warning, #d97706)' : 'var(--success, #059669)');
      regimeBadge.setAttribute('style', 'font-size:13px;border:1px solid ' + tone + ';background:color-mix(in srgb, ' + tone + ' 10%, var(--card, #ffffff));');
      regimeBadge.innerHTML = '';
      regimeBadge.appendChild(mkEl('div', { className: 'font-semibold', style: 'color:' + tone + ';', text: m.regimeLabel || m.regime }));
      regimeBadge.appendChild(mkEl('div', { style: 'font-size:12px;color:var(--muted-foreground, #57534e);', text: m.regimeHint || '' }));

      var shp = shapeById(st.shapeId), shpClr = col(shp.colorVar, shp.fallbackColor);
      var origDec = math.decodeLatent(shp.mu[0], shp.mu[1], { mode: 'vae', beta: 1.0 });
      var enc = math.encodeShape(st.shapeId, { mode: 'vae', beta: st.beta });
      var effBeta = Math.max(st.beta, st.beta < 3.0 && st.sigma > 1.05 ? Math.min(4.2, 3.0 + (st.sigma - 1.05) * 1.4) : st.beta);
      var reconDec = math.decodeLatent(enc.mu[0], enc.mu[1], { mode: 'vae', beta: effBeta });
      inputLabel.textContent = 'Input x (' + shp.name + ')';
      drawShape(inputShapeSvg, origDec, shpClr); paintGrid8x8(inputGrid.rects, origDec.grid8x8, shpClr);
      drawShape(reconShapeSvg, reconDec, shpClr); paintGrid8x8(reconGrid.rects, reconDec.grid8x8, shpClr);

      klPanelWrap.style.outline = hl === 'kl' ? '2px solid var(--warning, #d97706)' : 'none';
      klPanelWrap.style.outlineOffset = '2px';
      reconPanelWrap.style.outline = hl === 'recon' ? '2px solid var(--primary, #2563eb)' : 'none';
      reconPanelWrap.style.outlineOffset = '2px';
    }

    function renderTraining() {
      var sim = math.simulateTrainingEpoch(st.epoch, st.beta);
      epochSlider.value = String(st.epoch);
      epochReadout.textContent = 'Epoch ' + st.epoch + ' / 100';

      trainLatentSvg.innerHTML = '';
      var tDefs = mkSvg('defs'), klMark = 'arr-kl-' + uid, rcMark = 'arr-rc-' + uid;
      addArrowMarker(tDefs, klMark, 'var(--warning, #d97706)');
      addArrowMarker(tDefs, rcMark, 'var(--primary, #2563eb)');
      trainLatentSvg.appendChild(tDefs);

      var TP = 24, TW = 272, TC = 160, TS = TW / 5.6;
      function tx(v) { return TC + v * TS; }
      function ty(v) { return TC - v * TS; }
      trainLatentSvg.appendChild(mkSvg('line', { x1: TP, y1: TC, x2: TP + TW, y2: TC, stroke: 'var(--border, #d6d1c4)' }));
      trainLatentSvg.appendChild(mkSvg('line', { x1: TC, y1: TP, x2: TC, y2: TP + TW, stroke: 'var(--border, #d6d1c4)' }));
      [1, 2].forEach(function (s) {
        var r = s * TS;
        trainLatentSvg.appendChild(mkSvg('circle', { cx: TC, cy: TC, r: fmt(r, 1), fill: 'none', stroke: 'var(--muted-foreground, #57534e)', 'stroke-opacity': '0.45', 'stroke-dasharray': '4 4' }));
        trainLatentSvg.appendChild(mkSvg('text', { x: fmt(TC - r + 4, 1), y: fmt(TC - 5, 1), 'text-anchor': 'start', fill: 'var(--muted-foreground, #57534e)', 'font-size': '12', style: svgHalo('--content', '#f8f7f3') }, s + 'σ'));
      });

      sim.clusters.forEach(function (c, idx) {
        var cx = tx(c.mu[0]), cy = ty(c.mu[1]), clr = col(c.colorVar, c.fallbackColor);
        trainLatentSvg.appendChild(mkSvg('ellipse', { cx: fmt(cx, 1), cy: fmt(cy, 1), rx: fmt(clamp(c.sigma[0] * TS * 1.5, 4, 110), 1), ry: fmt(clamp(c.sigma[1] * TS * 1.5, 4, 110), 1), fill: clr, 'fill-opacity': '0.2', stroke: clr, 'stroke-width': '1.6' }));
        var len = Math.hypot(c.mu[0], c.mu[1]), canon = math.SHAPES[idx].mu, cLen = Math.hypot(canon[0], canon[1]);
        var klMag = Array.isArray(c.klForce) ? Math.hypot(c.klForce[0], c.klForce[1]) : (typeof c.klForce === 'number' ? c.klForce : 0);
        if (len > 0.05 && klMag > 0.02) {
          var klL = clamp(klMag * 18, 8, 34);
          trainLatentSvg.appendChild(mkSvg('line', { x1: fmt(cx, 1), y1: fmt(cy, 1), x2: fmt(cx - (c.mu[0] / len) * klL, 1), y2: fmt(cy + (c.mu[1] / len) * klL, 1), stroke: 'var(--warning, #d97706)', 'stroke-width': '1.8', 'marker-end': 'url(#' + klMark + ')' }));
        }
        var rcMag = Array.isArray(c.reconForce) ? Math.hypot(c.reconForce[0], c.reconForce[1]) : (typeof c.reconForce === 'number' ? c.reconForce : 0);
        var rcDir = len > 0.12 ? [c.mu[0] / len, c.mu[1] / len] : (cLen > 0.1 ? [canon[0] / cLen, canon[1] / cLen] : [0, 0]);
        if ((rcDir[0] || rcDir[1]) && rcMag > 0.02) {
          var rcL = clamp(rcMag * 18, 8, 34);
          trainLatentSvg.appendChild(mkSvg('line', { x1: fmt(cx, 1), y1: fmt(cy, 1), x2: fmt(cx + rcDir[0] * rcL, 1), y2: fmt(cy - rcDir[1] * rcL, 1), stroke: 'var(--primary, #2563eb)', 'stroke-width': '1.8', 'marker-end': 'url(#' + rcMark + ')' }));
        }
        trainLatentSvg.appendChild(mkSvg('circle', { cx: fmt(cx, 1), cy: fmt(cy, 1), r: '3.5', fill: clr }));
      });
      trainLatentSvg.appendChild(mkSvg('text', { x: 14, y: 18, fill: 'var(--warning, #d97706)', 'font-size': '12', 'font-weight': '600' }, 'KL pull → 0'));
      trainLatentSvg.appendChild(mkSvg('text', { x: 306, y: 18, 'text-anchor': 'end', fill: 'var(--primary, #2563eb)', 'font-size': '12', 'font-weight': '600' }, 'Recon push'));

      trainLossSvg.innerHTML = '';
      var LX0 = 42, LX1 = 360, LY_TOP = 32, LY_BASE = 198;
      var hist = sim.history && sim.history.length ? sim.history : [{ epoch: st.epoch, recon: sim.reconLoss, kl: sim.klLoss, total: sim.totalLoss }];
      var simEnd = math.simulateTrainingEpoch(100, st.beta), maxL = 2.5;
      (simEnd.history || hist).concat(hist).forEach(function (h) { maxL = Math.max(maxL, (h.total || 0) * 1.12, (h.recon || 0) * 1.12, (h.kl || 0) * 1.12); });
      function lx(ep) { return LX0 + (ep / 100) * (LX1 - LX0); }
      function ly(val) { return LY_BASE - clamp(val / maxL, 0, 1) * (LY_BASE - LY_TOP); }

      [0, 0.5, 1].forEach(function (f) {
        var y = LY_BASE - f * (LY_BASE - LY_TOP);
        trainLossSvg.appendChild(mkSvg('line', { x1: LX0, y1: fmt(y, 1), x2: LX1, y2: fmt(y, 1), stroke: 'var(--border, #d6d1c4)', 'stroke-dasharray': f === 0 ? 'none' : '3 3' }));
        trainLossSvg.appendChild(mkSvg('text', { x: LX0 - 6, y: fmt(y + 4, 1), 'text-anchor': 'end', fill: 'var(--muted-foreground, #57534e)', 'font-size': '12' }, fmt(f * maxL, 1)));
      });
      [0, 25, 50, 75, 100].forEach(function (ep) { trainLossSvg.appendChild(mkSvg('text', { x: fmt(lx(ep), 1), y: LY_BASE + 16, 'text-anchor': 'middle', fill: 'var(--muted-foreground, #57534e)', 'font-size': '12' }, ep)); });
      trainLossSvg.appendChild(mkSvg('text', { x: fmt((LX0 + LX1) / 2, 1), y: 232, 'text-anchor': 'middle', fill: 'var(--muted-foreground, #57534e)', 'font-size': '12' }, 'Epoch'));
      [
        { key: 'total', label: 'Total', color: 'var(--foreground, #1c1917)', x: LX0, anchor: 'start' },
        { key: 'recon', label: 'Recon', color: 'var(--primary, #2563eb)', x: (LX0 + LX1) / 2, anchor: 'middle' },
        { key: 'kl', label: 'KL', color: 'var(--warning, #d97706)', x: LX1, anchor: 'end' }
      ].forEach(function (s) {
        if (hist.length > 1) trainLossSvg.appendChild(mkSvg('polyline', { points: hist.map(function (h) { return fmt(lx(h.epoch), 1) + ',' + fmt(ly(h[s.key]), 1); }).join(' '), fill: 'none', stroke: s.color, 'stroke-width': '2.2', 'stroke-linejoin': 'round' }));
        var last = hist[hist.length - 1];
        trainLossSvg.appendChild(mkSvg('circle', { cx: fmt(lx(last.epoch), 1), cy: fmt(ly(last[s.key]), 1), r: '4', fill: s.color }));
        trainLossSvg.appendChild(mkSvg('text', { x: fmt(s.x, 1), y: 18, 'text-anchor': s.anchor, fill: s.color, 'font-size': '12', 'font-weight': '600', style: 'font-variant-numeric:tabular-nums;' }, s.label + ': ' + fmt(last[s.key], 2)));
      });
      trainLossSvg.appendChild(mkSvg('line', { x1: fmt(lx(st.epoch), 1), y1: LY_TOP, x2: fmt(lx(st.epoch), 1), y2: LY_BASE, stroke: 'var(--accent, #0891b2)', 'stroke-dasharray': '3 3', 'stroke-width': '1.4' }));
    }

    function renderAll() {
      sBeta.input.value = fmt(st.beta, 2); sMu.input.value = fmt(st.mu, 2); sSig.input.value = fmt(st.sigma, 2);
      sBeta.out.textContent = fmt(st.beta, 2); sMu.out.textContent = fmt(st.mu, 2); sSig.out.textContent = fmt(st.sigma, 2);
      btnPresetAe.setAttribute('style', btnStyle(Math.abs(st.beta) < 0.05));
      btnPresetVae.setAttribute('style', btnStyle(Math.abs(st.beta - 1) < 0.05));
      btnPresetCol.setAttribute('style', btnStyle(Math.abs(st.beta - 4) < 0.05, 'error'));
      btnPlay.setAttribute('style', btnStyle(st.playing)); btnPlay.textContent = st.playing ? 'Pause' : 'Play';
      renderGaussian(); renderLossAndRecon(); renderTraining();
    }

    function setBeta(beta, emit) { st.beta = clamp(Number(beta), 0, 5); renderAll(); if (emit && typeof cbs.onBetaChange === 'function') cbs.onBetaChange(st.beta); }
    function setPreset(name, emit) {
      if (name === 'ae') { st.beta = 0.0; st.mu = 1.6; st.sigma = 0.25; }
      else if (name === 'collapse') { st.beta = 4.0; st.mu = 0.05; st.sigma = 0.96; }
      else { st.beta = 1.0; st.mu = 1.1; st.sigma = 0.45; }
      renderAll(); if (emit && typeof cbs.onBetaChange === 'function') cbs.onBetaChange(st.beta);
    }
    function highlightTerm(term) { st.activeTerm = (term === 'recon' || term === 'kl') ? term : null; renderLossAndRecon(); }
    function stopPlay() {
      if (st.timerId !== null) { clearInterval(st.timerId); st.timerId = null; }
      st.playing = false; btnPlay.setAttribute('style', btnStyle(false)); btnPlay.textContent = 'Play';
    }
    function reset() {
      stopPlay();
      st.beta = 1.0;
      st.mu = 1.1;
      st.sigma = 0.45;
      st.shapeId = 'star';
      st.epoch = 30;
      st.activeTerm = null;
      st.hoverTerm = null;
      shapeSelect.value = st.shapeId;
      renderAll();
    }

    btnPresetAe.addEventListener('click', function () { setPreset('ae', true); });
    btnPresetVae.addEventListener('click', function () { setPreset('vae', true); });
    btnPresetCol.addEventListener('click', function () { setPreset('collapse', true); });
    sBeta.input.addEventListener('input', function () { setBeta(parseFloat(sBeta.input.value), true); });
    sMu.input.addEventListener('input', function () { st.mu = clamp(parseFloat(sMu.input.value), -2.2, 2.2); renderAll(); });
    sSig.input.addEventListener('input', function () { st.sigma = clamp(parseFloat(sSig.input.value), 0.2, 1.8); renderAll(); });
    shapeSelect.addEventListener('change', function () { st.shapeId = shapeSelect.value; renderLossAndRecon(); });
    termRecon.addEventListener('click', function () { highlightTerm(st.activeTerm === 'recon' ? null : 'recon'); });
    termKl.addEventListener('click', function () { highlightTerm(st.activeTerm === 'kl' ? null : 'kl'); });
    termRecon.addEventListener('mouseenter', function () { st.hoverTerm = 'recon'; renderLossAndRecon(); });
    termRecon.addEventListener('mouseleave', function () { st.hoverTerm = null; renderLossAndRecon(); });
    termKl.addEventListener('mouseenter', function () { st.hoverTerm = 'kl'; renderLossAndRecon(); });
    termKl.addEventListener('mouseleave', function () { st.hoverTerm = null; renderLossAndRecon(); });

    gaussSvg.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      var p = clientToSvg(gaussSvg, e.clientX, e.clientY);
      st.dragTarget = sigmaHandle.contains(e.target) ? 'sigma' : (muHandle.contains(e.target) ? 'mu' : (Math.abs(p.x - gx(st.mu + st.sigma)) < Math.abs(p.x - gx(st.mu)) ? 'sigma' : 'mu'));
      try { gaussSvg.setPointerCapture(e.pointerId); } catch (_) {}
      var zVal = gSvgToZ(p.x);
      if (st.dragTarget === 'sigma') st.sigma = clamp(zVal - st.mu, 0.2, 1.8); else st.mu = clamp(zVal, -2.2, 2.2);
      renderAll();
    });
    gaussSvg.addEventListener('pointermove', function (e) {
      if (!st.dragTarget) return;
      var zVal = gSvgToZ(clientToSvg(gaussSvg, e.clientX, e.clientY).x);
      if (st.dragTarget === 'sigma') st.sigma = clamp(zVal - st.mu, 0.2, 1.8); else st.mu = clamp(zVal, -2.2, 2.2);
      renderAll();
    });
    function endGaussDrag() { st.dragTarget = null; }
    gaussSvg.addEventListener('pointerup', endGaussDrag);
    gaussSvg.addEventListener('pointercancel', endGaussDrag);

    btnPlay.addEventListener('click', function () {
      if (st.playing) { stopPlay(); return; }
      if (st.epoch >= 100) st.epoch = 0;
      st.playing = true; renderAll();
      st.timerId = setInterval(function () { st.epoch = Math.min(100, st.epoch + 2); renderTraining(); if (st.epoch >= 100) stopPlay(); }, 90);
    });
    btnStep.addEventListener('click', function () { stopPlay(); st.epoch = Math.min(100, st.epoch + 5); renderTraining(); });
    btnReset.addEventListener('click', function () { stopPlay(); st.epoch = 0; renderTraining(); });
    epochSlider.addEventListener('input', function () { stopPlay(); st.epoch = clamp(parseInt(epochSlider.value, 10) || 0, 0, 100); renderTraining(); });

    renderAll();
    return { setBeta: function (b) { setBeta(b, false); }, setPreset: function (name) { setPreset(name, false); }, highlightTerm: highlightTerm, reset: reset, destroy: function () { stopPlay(); containerEl.innerHTML = ''; } };
  }

  return { mountLatentExplorer: mountLatentExplorer, mountElboLab: mountElboLab };
});
