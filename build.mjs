// Kule derlemesi: JS + CSS paketleme, statik dosyaları dist/ içine kopyalama.
// Kullanım: node build.mjs  (veya: npm run build)
import { build } from 'esbuild';
import { cp, mkdir, rm, copyFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(root, 'dist');
const dev = process.argv.includes('--dev');

async function main() {
  const t0 = Date.now();
  await rm(dist, { recursive: true, force: true });
  await mkdir(dist, { recursive: true });

  // Statik varlıklar: index.html, favicon, MediaPipe wasm + model.
  await copyFile(path.join(root, 'index.html'), path.join(dist, 'index.html'));
  await cp(path.join(root, 'public'), dist, { recursive: true });

  // Uygulama JS'i (three, cannon-es, MediaPipe tek pakette).
  await build({
    entryPoints: [path.join(root, 'src/main.js')],
    outfile: path.join(dist, 'app.js'),
    bundle: true,
    format: 'esm',
    target: ['chrome110', 'edge110'],
    minify: !dev,
    legalComments: 'none',
    sourcemap: dev ? 'inline' : false,
    logLevel: 'warning',
  });

  // Stiller + fontlar (woff2 dosyaları assets/ altına çıkar).
  await build({
    entryPoints: [path.join(root, 'src/styles.css')],
    outfile: path.join(dist, 'app.css'),
    bundle: true,
    minify: !dev,
    loader: { '.woff2': 'file', '.woff': 'file', '.ttf': 'file', '.svg': 'file', '.png': 'file' },
    assetNames: 'assets/[name]-[hash]',
    logLevel: 'warning',
  });

  console.log(`Kule derlendi (${dev ? 'geliştirme' : 'sıkıştırılmış'}) → dist/  [${Date.now() - t0} ms]`);
}

main().catch((err) => {
  console.error('Derleme başarısız:', err);
  process.exit(1);
});
