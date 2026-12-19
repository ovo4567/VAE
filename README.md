# Variational Autoencoders — An Interactive Visual Guide

An interactive, editorial scientific visual essay (inspired by Distill.pub and Bartosz Ciechanowski) exploring how **Variational Autoencoders (VAEs)** learn smooth, continuous, differentiable latent spaces using a deterministic 2D geometric shape laboratory.

Built with **pure SVG**, **vanilla JavaScript**, and semantic light/dark CSS custom properties—no runtime frameworks, charting libraries, or math CDNs required.

## Interactive Chapters

1. **Architecture Pipeline** — Compare a probabilistic VAE encoder (`q_φ(z|x)` outputting `μ` and `log σ²`) against a deterministic Plain Autoencoder. Switch between 5 canonical shapes (`Circle`, `Star`, `Diamond`, `Trefoil`, `Squircle`), toggle vector vs. `8×8` pixel-grid outputs, resample noise `ε ~ N(0, I)`, and click any node to inspect live values and mathematical formulas.
2. **2D Latent Manifold & Interpolation Studio** — Drag across the 2D latent plane `(z₁, z₂)` to decode shapes in real time, compare continuous VAE coverage against unmapped Plain AE dead zones ("holes"), sample from the standard normal prior `N(0, I)`, and scrub or animate a 7-step linear interpolation between any two shapes.
3. **The Reparameterization Trick** — Toggle between a naive stochastic node (where backprop hits a blocked barrier) and the reparameterized formulation `z = μ + σ ⊙ ε`. Trigger forward and backward passes, adjust `μ`, `σ`, and `ε`, inspect the synchronized 1D Gaussians `N(0, 1)` and `N(μ, σ²)`, and follow the live chain-rule gradient breakdown.
4. **ELBO, β-VAE & Training Simulator** — Drag `μ` and `σ` handles directly on the 1D Gaussian curve to watch the closed-form KL divergence update live (`D_KL = 0` strictly at `μ = 0, σ = 1`). Explore `β = 0` (memorization), `β = 1` (balanced VAE), and `β = 4` (posterior collapse) presets, pick any input shape to inspect reconstruction degradation, and play the 100-epoch training dynamics simulator.
5. **Check Your Intuition & Symbol Cheat Sheet** — Four conceptual check questions with instant explanations plus a collapsible **Symbol & Notation Cheat Sheet** in the header defining `x`, `x̂`, `z`, `q_φ(z|x)`, `p_θ(x|z)`, `p(z) = N(0, I)`, `μ, σ, log σ²`, `ε`, `⊙`, `D_KL(q ∥ p)`, and `β`.

## Project Layout

```text
vae-explorer/
├── build.mjs                  # Single-file bundler (inlines src/ CSS & JS into index.html)
├── index.html                 # Standalone built output ready to open in any browser
├── README.md
├── .gitignore
├── src/
│   ├── template.html          # Editorial prose, chapter scaffolding, Symbol Cheat Sheet
│   ├── styles.css             # Semantic light/dark theme rules & self-contained utilities
│   ├── vae-math.js            # Deterministic VAE math, KL, gradients & shape decoder
│   ├── svg-pipeline.js        # Chapter 1 (architecture) & Chapter 3 (reparameterization)
│   ├── svg-latent-elbo.js     # Chapter 2 (2D manifold) & Chapter 4 (ELBO / training lab)
│   └── shell.js               # Navigation, scroll spy, quiz, cross-chapter sync & reset
└── tests/
    └── verify-math.mjs        # Node built-in assert test suite for vae-math.js
```

## Opening, Rebuilding & Testing

- **Open locally:** Open `index.html` directly in any modern browser (no server required), or serve the directory with any static HTTP server.
- **Rebuild the standalone bundle:**
  ```bash
  node build.mjs
  ```
  `build.mjs` inlines `src/styles.css` and the four scripts under `src/` into `index.html` and verifies each inlined script parses cleanly with `node:vm`.
- **Run unit tests:**
  ```bash
  node tests/verify-math.mjs
  ```
  Verifies exact analytical KL divergence, pathwise reparameterization derivatives, `β`-VAE collapse and AE dead-zone behavior, `encodeShape` / `decodeLatent` invariants, `interpolateLatent` `β` propagation, training-epoch progression, and pairwise distinguishability of the five `8×8` shape grids.

## Dependencies & Theming

- **Zero external runtime dependencies:** All diagrams, math, pixel grids, animations, and controls run purely in vanilla JS and inline SVG.
- **Light & dark mode ready:** Styles reference host semantic CSS custom properties (`--background`, `--content`, `--card`, `--border`, `--foreground`, `--muted-foreground`, `--primary`, `--accent`, `--success`, `--warning`, `--error`, `--chart-1`..`--chart-6`) with warm-paper light fallbacks—no `:root` color overrides and no vendor-prefixed theme tokens.
- **Offline layout resilience:** `src/template.html` includes the host Tailwind utility script (`https://www.gstatic.com/antigravity/web/dev/tailwindcss.min.js`) as its only external script, while `src/styles.css` bundles self-contained fallback layout utilities so grids and spacing stay intact even offline.
