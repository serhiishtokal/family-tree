import { build, transform } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (file) => readFileSync(resolve(root, file), 'utf8').replace(/\r\n/g, '\n');
const slot = '<script id="data" type="application/octet-stream"></script>';
async function bundle(entry, development = false) {
  const output = await build({
    absWorkingDir: root,
    entryPoints: [entry],
    bundle: true,
    format: 'iife',
    target: 'es2022',
    define: {
      'process.env.NODE_ENV': JSON.stringify(development ? 'development' : 'production'),
      __APP_VERSION__: JSON.stringify(JSON.parse(read('package.json')).version),
    },
    write: false,
    minify: true,
    legalComments: 'inline',
    charset: 'utf8',
    alias: { jszip: 'jszip/dist/jszip.min.js' },
  });
  const script = output.outputFiles[0].text;
  if (/<\/script/i.test(script)) throw Error('Unsafe inline script terminator');
  return script;
}
export async function compile(development = false) {
  const [app, worker, css] = await Promise.all([
    bundle('src/main.ts', development),
    bundle('src/formats/worker.ts'),
    transform(
      read('src/app/styles.css') + '\n' + read('src/app/themes.css') + '\n' + read('src/app/workspace.css'),
      { loader: 'css', minify: true, target: 'es2022' },
    ),
  ]);
  const notices = ['jszip', 'pako', 'KinMap']
    .map((n) => read('licenses/' + n + '.LICENSE.txt'))
    .concat('react-router\n' + read('node_modules/react-router/LICENSE.md'))
    .concat(
      [
        'react',
        'react-dom',
        'scheduler',
        'cookie',
        'set-cookie-parser',
        'i18next',
        'react-i18next',
        'lucide-react',
        'fflate',
        'html-parse-stringify',
        'use-sync-external-store',
        '@babel/runtime',
      ].map((n) => n + '\n' + read('node_modules/' + n + '/LICENSE')),
    )
    .join('\n');
  const html = read('src/index.html')
    .replace('/*STYLE*/', () => css.code)
    .replace('/*ARCHIVE_WORKER*/', () => '/*\n' + notices + '\n*/\n' + worker)
    .replace('/*SCRIPT*/', () => app);
  // React development diagnostics contain example link markup inside JS strings.
  const markup = html.replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/gi, '$1</script>');
  if (html.split(slot).length !== 2 || /<script[^>]+\bsrc\s*=|<link\b[^>]*href\s*=/i.test(markup))
    throw Error('Expected one empty, self-contained application');
  return html;
}
export async function publish() {
  const html = await compile();
  const outputs = ['dist/FamilyTree.html', 'FamilyTree.html'];
  for (const name of outputs) {
    if (existsSync(resolve(root, name)) && !read(name).includes(slot))
      throw Error('Move the existing ' + name + ' to safety. It may contain family data.');
  }
  mkdirSync(resolve(root, 'dist'), { recursive: true });
  for (const name of outputs) writeFileSync(resolve(root, name), html);
  console.log(
    'Built dist/FamilyTree.html and its repository download (' + Buffer.byteLength(html) + ' bytes)',
  );
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await publish();
