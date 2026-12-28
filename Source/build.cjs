// Build the offline application with an empty archive slot.
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, file), 'utf8').replace(/\r\n/g, '\n');

function build() {
  const sources = ['data.js', 'archive.js', 'layout.js', 'app.js', 'forms.js', 'attachments.js', 'files.js'];
  const script = sources.map(read).join('\n');
  new Function(script);
  const library = '/*\n' + read('vendor/jszip.LICENSE.txt') + '\n' + read('vendor/pako.LICENSE.txt')
    + '\n*/\n' + read('vendor/jszip.min.js');
  if (/<\/script/i.test(library + script)) throw Error('Inline code contains a closing script tag.');
  return read('template.html')
    .replace('/*STYLE*/', () => read('style.css'))
    .replace('/*ZIP_LIBRARY*/', () => library)
    .replace('/*SCRIPT*/', () => script)
    .replace('PAYLOAD', '');
}

module.exports = build;
if (require.main === module) {
  const dest = path.resolve(__dirname, '../FamilyTree.html');
  if (fs.existsSync(dest) && !fs.readFileSync(dest, 'utf8').includes('<script id="data" type="application/octet-stream"></script>')) {
    throw Error('The output file may contain an archive. Move it to a safe location before rebuilding.');
  }
  fs.writeFileSync(dest, build(), 'utf8');
  console.log('Built FamilyTree.html');
}
