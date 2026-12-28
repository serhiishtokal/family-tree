const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const JSZip = require('./vendor/jszip.min.js');
const codec = require('./archive.js')(JSZip);
const build = require('./build.cjs');

async function test() {
  const html = fs.readFileSync(path.join(__dirname, '../FamilyTree.html'), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(html === build(), true, 'Rebuild FamilyTree.html before committing.');
  const slots = [...html.matchAll(/<script id="data" type="application\/octet-stream">([\s\S]*?)<\/script>/g)];
  assert.equal(slots.length, 1);
  assert.equal(slots[0][1].length, 0, 'The app must not contain a family archive.');
  assert(html.includes('accept=".familytree,.family.zip"'));
  for (const name of ['Example', 'Example.familytree', 'Example.FAMILYTREE', 'Example.family.zip', 'Example.zip']) {
    assert.equal(codec.archiveName(name), 'Example.familytree');
  }
  assert.equal(codec.archiveName('Árbol.2026.familytree'), 'Árbol.2026.familytree');
  assert(codec.archiveSuffix.test('Example.familytree'));
  assert(codec.archiveSuffix.test('Example.family.zip'));
  assert(!codec.archiveSuffix.test('Example.familytree.txt'));

  // Exercise the file format with temporary, synthetic records only.
  const ged = '\ufeff0 HEAD\r\n1 CHAR UTF-8\r\n0 @I1@ INDI\r\n0 TRLR';
  const tree = {key:'sample', name:'Example', home:'I1', ged, attachments:[]};
  const library = {active:tree.key, trees:[tree], pics:Object.create(null), binaries:Object.create(null)};
  const inside = await new JSZip().file('note.txt', 'Test').generateAsync({type:'uint8array'});
  for (const key of ['a','b']) tree.attachments.push({key,person:'I1',name:'Álbum.zip',bytes:inside});
  const archive = await codec.write(library);
  assert.deepEqual(await codec.read(archive), library);
  await assert.rejects(codec.read(inside), /\.familytree archive/);
  const broken = await JSZip.loadAsync(archive);
  broken.remove('trees/sample.ged');
  await assert.rejects(codec.read(await broken.generateAsync({type:'uint8array'})), /invalid archive entry/);
  console.log('Passed build, empty archive, naming, round-trip, attachment and invalid archive tests.');
}

test().catch(error => { console.error(error.message.slice(0,200)); process.exitCode = 1; });
