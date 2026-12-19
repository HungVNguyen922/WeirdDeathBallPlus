// Spectator mode runs inside the real game page: same physics, canvas, assets, effects and renderer.
// It deliberately uses the production AI on both sides as a live background match while the
// headless evolutionary workers continue independently.
(()=>{if(!new URLSearchParams(location.search).has('spectator'))return;
 const style=document.createElement('style');style.textContent='body{overflow:hidden}#spectator-bar{position:fixed;z-index:9999;left:12px;top:12px;padding:9px 13px;border:1px solid #40536b;border-radius:9px;background:#101923eF;color:#eaf2fb;font:13px system-ui;display:flex;gap:14px;align-items:center}#spectator-bar button{padding:5px 10px}#menubtn{display:none!important}';document.head.appendChild(style);
 const bar=document.createElement('div');bar.id='spectator-bar';bar.innerHTML='<strong>AI Spectator</strong><span>Production AI · 1v1</span><button id="spectator-pause">Pause</button><button id="spectator-reset">Restart</button>';document.body.appendChild(bar);
 const setup=()=>{try{setTeamSize(1);setTwoSpecials(true);setPickMode(false);setAILevel(10);setContinuousMode(true);players[0].special='warp';players[0].special2='dash';players[1].special='portal';players[1].special2='bat';ai[0].on=true;ai[1].on=true;ai.forEach((a,i)=>aiReset(i));players.forEach(p=>p.keys=noKeys());pause=0;over=false;msg='';}catch(e){console.error('Spectator setup failed',e);}};
 setup();document.getElementById('spectator-pause').onclick=()=>{pause= pause>0?0:1e9;document.getElementById('spectator-pause').textContent=pause>0?'Resume':'Pause';};document.getElementById('spectator-reset').onclick=()=>{setup();newRound();};
})();
