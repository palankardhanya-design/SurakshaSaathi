import { defineConfig } from 'vite';
import { copyFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  plugins: [{
    name: 'copy-classic-app-scripts',
    writeBundle(outputOptions) {
      const outputDir = resolve(projectRoot, outputOptions.dir || 'dist');
      const scriptsOutputDir = resolve(outputDir, 'scripts');
      mkdirSync(scriptsOutputDir, { recursive: true });

      for (const script of ['app.js', 'audio.js', 'quiz.js', 'scenarios.js']) {
        copyFileSync(
          resolve(projectRoot, 'scripts', script),
          resolve(scriptsOutputDir, script)
        );
      }
      copyFileSync(resolve(projectRoot, 'sw.js'), resolve(outputDir, 'sw.js'));
    }
  }],
  resolve: {
    conditions: ['onnxruntime-web-use-extern-wasm']
  },
  server: {
    port: 5173,
    open: true, // Automatically opens browser on npm run dev / npm start
    host: true
  },
  publicDir: 'public',
  build: {
    outDir: 'dist'
  }
});
