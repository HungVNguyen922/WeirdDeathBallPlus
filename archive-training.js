// Moves old training output out of the project. Nothing is deleted.
//   node archive-training.js          shows what would move
//   node archive-training.js --move   moves it to ..\training-archive
const fs = require('fs'), path = require('path');
const from = path.join('js', 'training'), to = path.resolve('..', 'training-archive'), move = process.argv.includes('--move');
if (!fs.existsSync(path.join(from, 'environment.js'))) { console.log('Run this from the project root.'); process.exit(1); }
const OLD = [
  /^(behavior|checkpoints|evaluations)$/, /^gen109-frozen/, /^production-/, /^v18-smoke/,
  /^v2-behavior$/, /^v2-progress/, /\.bak$/i, /\.pre-v\d+(-\d+)?\./,
  /^(evolution-run\.txt|live-training\.json|latest-artifacts\.json|spectator-live\.json|verify-results\.json)$/,
  /^weakness-history/, /^V\d[^/]*\.md$/,
  /^(preflight|why-rejected|gene-check|speed-test|evolve|benchmark|evaluate-champion|policy-evaluate)\.js$/
];
const size = f => fs.statSync(f).isDirectory() ? fs.readdirSync(f).reduce((n, e) => n + size(path.join(f, e)), 0) : fs.statSync(f).size;
const picked = fs.readdirSync(from).filter(name => OLD.some(r => r.test(name)));
let total = 0;
for (const name of picked) {
  const source = path.join(from, name), target = path.join(to, name), bytes = size(source);
  total += bytes;
  console.log((move ? 'moving      ' : 'would move  ') + name);
  if (!move) continue;
  if (fs.existsSync(target)) { console.log('  already in the archive, left where it is'); continue; }
  fs.mkdirSync(to, { recursive: true });
  fs.renameSync(source, target);
}
console.log(`${picked.length} items, ${(total / 1e6).toFixed(0)} MB. Staying: ${fs.readdirSync(from).filter(n => !picked.includes(n)).join(', ')}`);
if (!move) console.log('Nothing has moved yet. Run again with --move.');
