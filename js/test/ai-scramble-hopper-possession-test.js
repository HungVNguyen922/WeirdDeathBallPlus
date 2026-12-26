require('./ai-source.js');
// Regression checks for post-invade ball races and possession-preserving shots.
// Run: node js/test/ai-scramble-hopper-possession-test.js
const fs = require('fs');
const path = require('path');
const ai = fs.readFileSync(path.join(__dirname, '../game/ai.js'), 'utf8');
const mobility = fs.readFileSync(path.join(__dirname, '../game/ai-specials-mobility.js'), 'utf8');
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };


function extractFunction(source, name) {
    const start = source.indexOf(`function ${name}(`);
    if (start < 0) throw new Error(`Missing ${name}`);
    const open = source.indexOf('{', start);
    let depth = 0;
    for (let i = open; i < source.length; i++) {
        if (source[i] === '{') depth++;
        else if (source[i] === '}' && --depth === 0) return source.slice(start, i + 1);
    }
    throw new Error(`Unclosed ${name}`);
}

const raceFn = new Function('me', 'players', 'ball', `return (${extractFunction(ai, 'aiLooseBallRace')})(me);`);
const me = { x: 420, y: 400, team: 0 };
const foe = { x: 560, y: 400, team: 1, alive: true, onBall: false };
let racePlayers = [me, foe];
let raceBall = { x: 900, y: 400 };
check(raceFn.call(null, me, racePlayers, raceBall), 'Loose ball beyond both players is recognized as a live scramble');
check(!raceFn.call(null, me, racePlayers, { x: 480, y: 400 }), 'Ball between the players does not trigger the beyond-both scramble rule');
foe.onBall = true; foe.tball = raceBall;
check(!raceFn.call(null, me, racePlayers, raceBall), 'An opponent already holding the ball does not trigger loose-ball race mode');
foe.onBall = false;

check(ai.includes('function aiLooseBallRace(me)') &&
      ai.includes('raceBall = aiLooseBallRace(me)') &&
      ai.includes('A.E = A.X = A.V = A.R = A.M = null;') &&
      ai.includes('!raceBall && AI_AWAY && away'),
      'A loose ball beyond both players cancels an invade and takes priority over combat');

check(ai.includes('if (recoverableSet) v += 24;') &&
      ai.includes('v -= 145;') && ai.includes('v -= 175;') &&
      ai.includes('(ball.r + 54 - minBallY) * 1.25'),
      'Weak, high cross-net tosses are penalized while recoverable sets retain a small bonus');

if (fails) process.exit(1);
console.log('\nAll scramble / Hopper / possession checks passed.');
