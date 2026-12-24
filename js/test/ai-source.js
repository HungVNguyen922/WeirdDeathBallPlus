// Lets tests that read ai.js see all of the split files as one.
const fs = require('fs'), path = require('path'), read = fs.readFileSync;
fs.readFileSync = function (file, ...rest) {
  const out = read.call(this, file, ...rest);
  if (typeof out !== 'string' || !/[\\/]game[\\/]ai\.js$/.test(String(file))) return out;
  return [out, ...["ai-aim.js","ai-team.js","ai-ball.js","ai-lookahead.js","ai-mobility.js","ai-movement.js","ai-drive.js"].map(f => read.call(this, path.join(path.dirname(String(file)), f), ...rest))].join('');
};
