// One command: pilot build, everything inlined into one html file. No second copy of dist
// to drift, and the walk runs against exactly the bytes that get pushed.
import { readFileSync, writeFileSync, copyFileSync, rmSync } from 'node:fs';
process.env.VITE_SECURE_PILOT = 'true';
process.env.VITE_PILOT_EMULATOR = 'false';
const OUT = '/downloads/index-feedback.html';
copyFileSync('index.source.html', 'index.html');
rmSync('dist', { recursive: true, force: true });
const { build } = await import('vite');
await build({
  base: '/',
  build: {
    assetsInlineLimit: 100000000,
    cssCodeSplit: false,
    rollupOptions: { output: { inlineDynamicImports: true, entryFileNames: 'app.js', assetFileNames: 'app.[ext]' } },
  },
});
let html = readFileSync('dist/index.html', 'utf8');
html = html.replace(/<link[^>]*rel="stylesheet"[^>]*>/g, (m) => {
  const href = (m.match(/href="([^"]+)"/) || [])[1];
  if (!href || href.startsWith('data:')) return m;
  return `<style>${readFileSync('dist/' + href.replace(/^\//, ''), 'utf8')}</style>`;
});
html = html.replace(/<script([^>]*)src="([^"]+)"([^>]*)><\/script>/g, (m, a, src, b) => {
  if (src.startsWith('data:')) return m;
  const code = readFileSync('dist/' + src.replace(/^\//, ''), 'utf8');
  return `<script${a}${b}>${code}</script>`;
});

// Icons are copied out of the bundle by the build, so they are turned into data URIs here:
// the whole point of this build is one file that works on its own.
html = html.replace(/<link([^>]*rel="(?:icon|apple-touch-icon)"[^>]*)href="([^"]+)"([^>]*)>/g, (m, before, href, after) => {
  const rel = href.replace(/^\//, "");
  try {
    const bytes = readFileSync("dist/" + rel);
    const type = rel.endsWith(".png") ? "image/png" : "image/x-icon";
    return `<link${before}href="data:${type};base64,${bytes.toString("base64")}"${after}>`;
  } catch {
    return m;
  }
});
writeFileSync(OUT, html);
const left = [...html.matchAll(/(?:src|href)="([^"]*\.(?:js|css|woff2?|ttf|png|svg))"/g)].map((m) => m[1]);
console.log('single file bytes:', readFileSync(OUT).length, '| leftover refs:', left.length, left.slice(0, 4));
