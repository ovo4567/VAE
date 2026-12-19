(function () {
  'use strict';

  var QUIZ_QUESTIONS = [
    {
      prompt: 'Why does sampling randomly from a plain Autoencoder\u2019s latent space often produce broken shapes?',
      options: [
        'Its encoder maps inputs to sparse, isolated points with unregularized dead-zone gaps between them.',
        'Its decoder injects stochastic noise during inference that scrambles shape geometry.',
        'A plain Autoencoder always collapses every training example onto the origin (0, 0).',
        'It clamps latent variance to \u03c3 = 1 across every dimension regardless of input.'
      ],
      correctIndex: 0,
      explanation: 'Without a KL regularization penalty, a plain autoencoder packs known shapes into narrow isolated clusters. The decoder never sees codes from the wide empty gaps in between, so random samples in those dead zones produce fragmented artifacts.'
    },
    {
      prompt: 'How does the reparameterization trick z = \u03bc + \u03c3 \u2299 \u03b5 enable backpropagation?',
      options: [
        'It removes the decoder nonlinearity so gradients never vanish across layers.',
        'It moves randomness into an external parameter-free noise input \u03b5 ~ N(0, I), keeping \u2202z/\u2202\u03bc = 1 and \u2202z/\u2202\u03c3 = \u03b5 differentiable.',
        'It sets \u03c3 = 0 during training so the bottleneck becomes strictly deterministic.',
        'It cancels the KL divergence term so only reconstruction loss requires gradients.'
      ],
      correctIndex: 1,
      explanation: 'Sampling z directly inside the graph blocks \u2202z/\u2202\u03bc and \u2202z/\u2202\u03c3. Factoring out parameter-free noise \u03b5 ~ N(0, I) turns z = \u03bc + \u03c3 \u2299 \u03b5 into elementary differentiable arithmetic so gradients flow back to both \u03bc and \u03c3.'
    },
    {
      prompt: 'What happens if you increase \u03b2 too high (e.g., \u03b2 = 4) in a \u03b2-VAE?',
      options: [
        'Latent clusters drift further apart and posterior variances shrink toward zero.',
        'Reconstruction fidelity becomes razor sharp because the KL penalty rewards memorization.',
        'Posterior collapse occurs: q_\u03c6(z|x) collapses toward N(0, I), ignoring x and blurring reconstructions into an average shape.',
        'The reparameterization noise \u03b5 stops reaching the decoder altogether.'
      ],
      correctIndex: 2,
      explanation: 'When \u03b2 is too large, minimizing the KL penalty outweighs accurate reconstruction. The encoder pushes \u03bc \u2192 0 and \u03c3 \u2192 1 for all inputs (posterior collapse), discarding input identity and leaving the decoder to output a blurry average.'
    },
    {
      prompt: 'When does D_KL(N(\u03bc, \u03c3\u00b2) \u2225 N(0, 1)) equal 0?',
      options: [
        'Whenever \u03bc = 0, regardless of the value of \u03c3.',
        'Only when \u03bc = 0 and \u03c3 = 1, matching the standard normal prior identically.',
        'Whenever \u03c3 approaches 0 and the posterior forms a sharp spike.',
        'Whenever \u03b2 = 0 in the ELBO objective.'
      ],
      correctIndex: 1,
      explanation: 'Analytically, D_KL = \u00bd(\u03bc\u00b2 + \u03c3\u00b2 \u2212 log(\u03c3\u00b2) \u2212 1). Because \u03bc\u00b2 \u2265 0 and \u03c3\u00b2 \u2212 log(\u03c3\u00b2) \u2212 1 \u2265 0 with equality strictly at \u03c3 = 1, KL vanishes if and only if \u03bc = 0 and \u03c3 = 1.'
    }
  ];

  function createEl(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  var MATH_SUB_RE = /(q_\u03c6|p_\u03b8|D_KL|\u2207_\u03bc|\u2207_\u03c3)/g;

  function appendFormattedMathText(parent, text) {
    if (!text) return parent;
    var lastIndex = 0;
    MATH_SUB_RE.lastIndex = 0;
    var match;
    while ((match = MATH_SUB_RE.exec(text)) !== null) {
      if (match.index > lastIndex) {
        parent.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
      }
      var parts = match[0].split('_');
      parent.appendChild(document.createTextNode(parts[0]));
      var sub = document.createElement('sub');
      sub.textContent = parts[1];
      parent.appendChild(sub);
      lastIndex = match.index + match[0].length;
    }
    if (lastIndex < text.length) {
      parent.appendChild(document.createTextNode(text.slice(lastIndex)));
    }
    return parent;
  }

  function safeMount(fn, id, arg) {
    var el = document.getElementById(id);
    if (!el) return null;
    if (typeof fn !== 'function') {
      el.textContent = '';
      el.appendChild(createEl('div', 'stage-fallback', 'Interactive module unavailable.'));
      return null;
    }
    try {
      return arg !== undefined ? fn(el, arg) : fn(el);
    } catch (_) {
      el.textContent = '';
      el.appendChild(createEl('div', 'stage-fallback', 'Could not initialize interactive diagram.'));
      return null;
    }
  }

  function mountQuiz(containerEl) {
    if (!containerEl) return null;
    var answered = new Array(QUIZ_QUESTIONS.length).fill(null);
    var letters = ['A', 'B', 'C', 'D'];
    var questionDom = [];

    containerEl.textContent = '';
    var header = createEl('div', 'quiz-header');
    var scoreEl = createEl('div', 'quiz-score-pill');
    scoreEl.id = 'quiz-score';
    scoreEl.setAttribute('aria-live', 'polite');

    var resetBtn = createEl('button', 'quiz-reset-btn', 'Reset Quiz');
    resetBtn.type = 'button';
    resetBtn.id = 'quiz-reset-btn';
    header.appendChild(scoreEl);
    header.appendChild(resetBtn);
    containerEl.appendChild(header);

    var listEl = createEl('div', 'quiz-list');

    function updateScore() {
      var correct = 0;
      var total = 0;
      for (var i = 0; i < answered.length; i++) {
        if (answered[i] !== null) {
          total++;
          if (answered[i] === QUIZ_QUESTIONS[i].correctIndex) correct++;
        }
      }
      scoreEl.textContent = 'Score: ' + correct + ' / ' + QUIZ_QUESTIONS.length + ' \u00b7 ' + total + ' / ' + QUIZ_QUESTIONS.length + ' answered';
    }

    function renderQuestion(qIdx) {
      var q = QUIZ_QUESTIONS[qIdx];
      var chosen = answered[qIdx];
      var entry = questionDom[qIdx];
      var locked = chosen !== null;

      entry.buttons.forEach(function (btn, o) {
        btn.classList.remove('is-correct', 'is-incorrect', 'is-dimmed');
        btn.setAttribute('data-locked', locked ? 'true' : 'false');
        btn.setAttribute('aria-pressed', chosen === o ? 'true' : 'false');
        if (locked) {
          if (o === q.correctIndex) btn.classList.add('is-correct');
          else if (o === chosen) btn.classList.add('is-incorrect');
          else btn.classList.add('is-dimmed');
        }
      });

      entry.feedback.hidden = !locked;
      entry.feedback.textContent = '';
      if (!locked) {
        entry.feedback.className = 'quiz-feedback';
      } else {
        var right = chosen === q.correctIndex;
        entry.feedback.className = 'quiz-feedback ' + (right ? 'is-correct' : 'is-incorrect');
        entry.feedback.appendChild(createEl('span', 'quiz-feedback-label', right ? 'Correct.' : 'Not quite.'));
        appendFormattedMathText(entry.feedback, ' ' + q.explanation);
      }
    }

    QUIZ_QUESTIONS.forEach(function (q, qIdx) {
      var fieldset = createEl('fieldset', 'quiz-question');
      var legend = createEl('legend', 'quiz-q-title');
      legend.appendChild(createEl('span', 'quiz-q-num', 'Q' + (qIdx + 1)));
      appendFormattedMathText(legend, q.prompt);
      fieldset.appendChild(legend);

      var optsWrap = createEl('div', 'quiz-options');
      var buttons = q.options.map(function (optText, optIdx) {
        var btn = createEl('button', 'quiz-option');
        btn.type = 'button';
        btn.id = 'quiz-q' + qIdx + '-opt' + optIdx;
        btn.setAttribute('data-locked', 'false');
        btn.setAttribute('aria-pressed', 'false');
        btn.appendChild(createEl('span', 'quiz-option-key', letters[optIdx]));
        var optSpan = createEl('span', '');
        appendFormattedMathText(optSpan, optText);
        btn.appendChild(optSpan);
        btn.addEventListener('click', function () {
          if (answered[qIdx] !== null) return;
          answered[qIdx] = optIdx;
          renderQuestion(qIdx);
          updateScore();
        });
        optsWrap.appendChild(btn);
        return btn;
      });

      var feedbackEl = createEl('div', 'quiz-feedback');
      feedbackEl.id = 'quiz-q' + qIdx + '-feedback';
      feedbackEl.setAttribute('aria-live', 'polite');
      feedbackEl.hidden = true;
      fieldset.appendChild(optsWrap);
      fieldset.appendChild(feedbackEl);
      listEl.appendChild(fieldset);
      questionDom.push({ buttons: buttons, feedback: feedbackEl });
    });

    containerEl.appendChild(listEl);
    function resetQuiz() {
      for (var i = 0; i < answered.length; i++) { answered[i] = null; renderQuestion(i); }
      updateScore();
    }
    resetBtn.addEventListener('click', resetQuiz);
    updateScore();
    return { reset: resetQuiz };
  }

  function initNavigation() {
    var navStrip = document.querySelector('.nav-strip');
    var navLinks = Array.prototype.slice.call(document.querySelectorAll('.nav-link[data-nav-target]'));
    var progressFill = document.getElementById('reading-progress');
    var sections = navLinks.map(function (l) { return document.getElementById(l.getAttribute('data-nav-target')); }).filter(Boolean);

    function setActiveNav(targetId) {
      navLinks.forEach(function (link) {
        var active = link.getAttribute('data-nav-target') === targetId;
        link.classList.toggle('is-active', active);
        if (active) {
          link.setAttribute('aria-current', 'location');
          if (navStrip && navStrip.scrollWidth > navStrip.clientWidth) {
            navStrip.scrollLeft = Math.max(0, link.offsetLeft - (navStrip.clientWidth - link.offsetWidth) / 2);
          }
        } else {
          link.removeAttribute('aria-current');
        }
      });
    }

    navLinks.forEach(function (link) {
      link.addEventListener('click', function (e) {
        var targetId = link.getAttribute('data-nav-target');
        var section = document.getElementById(targetId);
        if (!section) return;
        e.preventDefault();
        setActiveNav(targetId);
        section.scrollIntoView({ behavior: 'smooth', block: 'start' });
        if (window.history && typeof window.history.replaceState === 'function') {
          window.history.replaceState(null, '', '#' + targetId);
        }
      });
    });

    if ('IntersectionObserver' in window && sections.length) {
      var ratios = Object.create(null);
      var observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) { ratios[entry.target.id] = entry.isIntersecting ? entry.intersectionRatio : 0; });
        var bestId = null;
        var bestScore = 0;
        sections.forEach(function (sec) {
          if ((ratios[sec.id] || 0) > bestScore) { bestScore = ratios[sec.id]; bestId = sec.id; }
        });
        if (bestId) setActiveNav(bestId);
      }, { rootMargin: '-18% 0px -55% 0px', threshold: [0, 0.15, 0.4, 0.7] });
      sections.forEach(function (sec) { observer.observe(sec); });
    }

    function updateProgress() {
      var doc = document.documentElement;
      var maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight);
      if (progressFill) progressFill.style.width = Math.min(100, Math.max(0, (window.scrollY / maxScroll) * 100)).toFixed(1) + '%';
      if (sections.length && window.scrollY + window.innerHeight >= doc.scrollHeight - 24) {
        setActiveNav(sections[sections.length - 1].id);
      }
    }
    window.addEventListener('scroll', updateProgress, { passive: true });
    updateProgress();
  }

  function boot() {
    var pipeline = window.SVGPipeline || {};
    var latentElbo = window.SVGLatentElbo || {};
    var syncing = false;
    function runSynced(fn) {
      if (syncing) return;
      syncing = true;
      try { fn(); } finally { syncing = false; }
    }

    var archCtrl = null;
    var latentCtrl = null;
    var reparamCtrl = null;
    var elboCtrl = null;

    archCtrl = safeMount(pipeline.mountArchitectureDiagram, 'mount-architecture', {
      onShapeChange: function () {},
      onModeChange: function (mode) {
        runSynced(function () { if (latentCtrl && typeof latentCtrl.setMode === 'function') latentCtrl.setMode(mode); });
      }
    });
    latentCtrl = safeMount(latentElbo.mountLatentExplorer, 'mount-latent', {
      onModeChange: function (mode) {
        runSynced(function () { if (archCtrl && typeof archCtrl.setMode === 'function') archCtrl.setMode(mode); });
      },
      onZChange: function () {}
    });
    reparamCtrl = safeMount(pipeline.mountReparamDiagram, 'mount-reparam');
    elboCtrl = safeMount(latentElbo.mountElboLab, 'mount-elbo', {
      onBetaChange: function (beta) {
        runSynced(function () { if (latentCtrl && typeof latentCtrl.setBeta === 'function') latentCtrl.setBeta(beta); });
      }
    });

    var quizCtrl = mountQuiz(document.getElementById('mount-quiz'));
    initNavigation();

    var navResetBtn = document.getElementById('nav-reset-btn');
    if (navResetBtn) {
      navResetBtn.addEventListener('click', function () {
        runSynced(function () {
          if (archCtrl) {
            if (typeof archCtrl.reset === 'function') archCtrl.reset();
            else {
              if (archCtrl.setMode) archCtrl.setMode('vae');
              if (archCtrl.setShape) archCtrl.setShape('circle');
            }
          }
          if (latentCtrl) {
            if (typeof latentCtrl.reset === 'function') latentCtrl.reset();
            else {
              if (latentCtrl.setMode) latentCtrl.setMode('vae');
              if (latentCtrl.setBeta) latentCtrl.setBeta(1.0);
              if (latentCtrl.setZ) latentCtrl.setZ(0.0, 0.85);
            }
          }
          if (reparamCtrl) {
            if (typeof reparamCtrl.reset === 'function') reparamCtrl.reset();
            else if (reparamCtrl.setParams) reparamCtrl.setParams({ mu: 0.50, sigma: 0.80, eps: 0.60 });
          }
          if (elboCtrl) {
            if (typeof elboCtrl.reset === 'function') elboCtrl.reset();
            else if (elboCtrl.setPreset) elboCtrl.setPreset('vae');
          }
          if (quizCtrl && typeof quizCtrl.reset === 'function') quizCtrl.reset();
        });
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
