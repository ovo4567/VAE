import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const rootDir = '/home/antigravity/vae-explorer';
const templatePath = path.join(rootDir, 'src', 'template.html');
const outPath = path.join(rootDir, 'index.html');

let html = fs.readFileSync(templatePath, 'utf8');

// Inline CSS <link rel="stylesheet" href="./src/styles.css" data-inline>
html = html.replace(
  /<link\s+rel=["']stylesheet["']\s+href=["']([^"']+)["']\s+data-inline\s*\/?>/gi,
  (_, relHref) => {
    const cssPath = path.resolve(rootDir, relHref);
    const css = fs.readFileSync(cssPath, 'utf8');
    return `<style>\n${css}\n  </style>`;
  }
);

// Inline JS <script src="./src/..." data-inline></script>
const inlineScripts = [];
html = html.replace(
  /<script\s+src=["']([^"']+)["']\s+data-inline\s*><\/script>/gi,
  (_, relSrc) => {
    const jsPath = path.resolve(rootDir, relSrc);
    const js = fs.readFileSync(jsPath, 'utf8');
    // Escape closing script tags defensively if any literal string contains </script
    const safeJs = js.replace(/<\/script/gi, '<\\/script');
    inlineScripts.push({ file: relSrc, code: safeJs });
    return `<script>\n${safeJs}\n  </script>`;
  }
);

// Verify all inlined script blocks parse cleanly via vm.Script
for (const entry of inlineScripts) {
  new vm.Script(entry.code, { filename: entry.file });
}

fs.writeFileSync(outPath, html, 'utf8');
const stats = fs.statSync(outPath);
console.log(`Bundled ${outPath}: ${stats.size} bytes (${inlineScripts.length} scripts inlined)`);
