(() => {
  'use strict';
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const W = 960, H = 640, GRAVITY = 0.34, PLAYER_R = 14;
  const $ = id => document.getElementById(id);
  const themes = [
    {id:'mint',name:'GLACIER MINT',desc:'Cool head. Clean landings.',color:'#8af4d0',cost:0,trail:'#78f6d4'},
    {id:'sunset',name:'AFTERGLOW',desc:'Leave a little fire behind.',color:'#ff987f',cost:20,trail:'#ff987f'},
    {id:'violet',name:'NIGHT ORCHID',desc:'A little mystery up there.',color:'#bd9cff',cost:35,trail:'#c49eff'},
    {id:'solar',name:'SOLAR FLARE',desc:'Bright enough to be seen.',color:'#ffd568',cost:55,trail:'#ffe17c'},
    {id:'ice',name:'POLAR STAR',desc:'The cold never bothered you.',color:'#9bc6ff',cost:80,trail:'#9bc6ff'}
  ];
  const safeRead = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
  let wallet = Number(safeRead('updraft-coins', 0)) || 0;
  let best = Number(safeRead('updraft-best', 0)) || 0;
  let owned = safeRead('updraft-owned', ['mint']); if (!Array.isArray(owned)) owned = ['mint'];
  let activeSkin = safeRead('updraft-skin', 'mint');
  if (!themes.some(t => t.id === activeSkin) || !owned.includes(activeSkin)) activeSkin = 'mint';
  let skin = themes.find(t => t.id === activeSkin);
  let player = null, platforms = [], coins = [], hazards = [], particles = [], cameraY = 0, maxAltitude = 0, runCoins = 0, state = 'intro', dragging = false, pointer = null;
  let lastTime = 0, elapsed = 0, toastTimer = 0;
  const rnd = (a,b) => a + Math.random() * (b-a);
  const clamp = (n,a,b) => Math.max(a,Math.min(b,n));
  const persist = () => { localStorage.setItem('updraft-coins', JSON.stringify(wallet)); localStorage.setItem('updraft-best', JSON.stringify(best)); localStorage.setItem('updraft-owned', JSON.stringify(owned)); localStorage.setItem('updraft-skin', JSON.stringify(activeSkin)); };
  function resize() {
    const rect = canvas.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(rect.width * dpr); canvas.height = Math.round(rect.height * dpr);
  }
  window.addEventListener('resize', resize); resize();
  function setupRun() {
    player = {x:480,y:-24,vx:0,vy:0,r:PLAYER_R,onGround:true,platform:0,trail:[]};
    platforms = [{x:480,y:0,w:172,id:0}]; coins=[]; hazards=[]; particles=[]; cameraY=-24;
    maxAltitude=0;runCoins=0;elapsed=0;state='ready';
    for(let i=1;i<=9;i++) makePlatform(i);
    updateUI();
    $('overlay').classList.add('hidden');
    $('drag-hint').classList.add('show');
    showToast('AIM YOUR FIRST JUMP');
  }
  function makePlatform(i) {
    const prev=platforms[platforms.length-1];
    const difficulty=Math.min(i,30);
    const gap=rnd(112,149)+Math.min(difficulty*1.0,38);
    const direction=(Math.random()<.5?-1:1);
    let x=prev.x+direction*rnd(100,245);
    if(x<105)x=prev.x+rnd(125,245); if(x>855)x=prev.x-rnd(125,245);
    x=clamp(x,85,875);
    const p={x,y:prev.y-gap,w:rnd(105,142)-Math.min(difficulty*.45,17),id:i}; platforms.push(p);
    // A token sits on a tempting but reachable line between each pair of landings.
    const cy=prev.y-gap*rnd(.42,.67);
    coins.push({x:clamp((prev.x+x)/2+rnd(-52,52),45,915),y:cy,r:9,got:false,phase:rnd(0,6.28)});
    const chance=Math.min(.2+Math.max(0,i-2)*.035,.84);
    if(i>2&&Math.random()<chance){
      hazards.push({x:clamp((prev.x+x)/2+rnd(-45,45),85,875),y:prev.y-gap*rnd(.45,.7),r:rnd(13,18),baseX:0,phase:rnd(0,6.28),speed:rnd(1.0,1.8)+difficulty*.035,amp:rnd(38,80),type:Math.random()<.5?'orb':'saw'});
      const h=hazards[hazards.length-1];h.baseX=h.x;
    }
  }
  function startRun() { setupRun(); }
  function updateUI() {
    $('best').innerHTML=`${Math.floor(best)} <i>m</i>`;$('side-best').textContent=Math.floor(best);$('overlay-best').textContent=`${Math.floor(best)} m`;
    $('wallet').textContent=wallet;$('run-coins').textContent=runCoins;$('altitude').innerHTML=`${Math.floor(maxAltitude)} <i>m</i>`;
    $('level-tag').innerHTML=`<span class="pulse"></span> SKYWAY <b>${String(1+Math.floor(maxAltitude/500)).padStart(2,'0')}</b>`;
    const progress=best===0?0:clamp(maxAltitude/best*100,3,100);$('record-fill').style.width=`${progress}%`;
    $('record-note').textContent=maxAltitude>best?'NEW PERSONAL BEST — KEEP GOING':best===0?'A new record is waiting.':`${Math.max(0,Math.floor(best-maxAltitude))} m to your best`;
    $('shop-wallet').textContent=wallet;
  }
  function showToast(text){const el=$('toast');el.textContent=text;el.classList.add('show');toastTimer=1.5;}
  function endRun(reason) {
    if(state==='over'||state==='intro')return;
    state='over';dragging=false;$('drag-hint').classList.remove('show');
    const title=reason==='hazard'?'WIND KNOCKED YOU OUT.':'THAT’S A WRAP.';
    $('overlay-title').innerHTML=title.replace(' ','<br><em>')+'</em>';
    $('overlay-copy').innerHTML=`You climbed <b style="color:#d9ff79">${Math.floor(maxAltitude)} m</b> and found <b style="color:#d9ff79">${runCoins} ✦</b>.<br>${best>0?`Your best is ${Math.floor(best)} m. Ready to go again?`:'Every great climb starts somewhere.'}`;
    $('play-button').innerHTML='CLIMB AGAIN <span>↗</span>';$('overlay').classList.remove('hidden');
    updateUI();
  }
  function toWorld(e) {const r=canvas.getBoundingClientRect();return{x:(e.clientX-r.left)/r.width*W,y:(e.clientY-r.top)/r.height*H};}
  function screenY(y){return y-cameraY+H*.61;}
  canvas.addEventListener('pointerdown',e=>{
    if(state!=='ready'||!player.onGround)return;
    const p=toWorld(e), sy=screenY(player.y);if(Math.hypot(p.x-player.x,p.y-sy)>75)return;
    e.preventDefault();dragging=true;pointer=p;canvas.setPointerCapture(e.pointerId);$('drag-hint').classList.remove('show');
  });
  canvas.addEventListener('pointermove',e=>{if(dragging)pointer=toWorld(e)});
  function releaseAim(){
    if(!dragging)return;dragging=false;
    const dx=player.x-pointer.x, dy=screenY(player.y)-pointer.y;
    const dist=Math.hypot(dx,dy);
    if(dist<12){$('drag-hint').classList.add('show');return;}
    const power=Math.min(dist,132);const scale=power/dist;
    player.vx=clamp(dx*scale*.092,-11,11);player.vy=clamp(dy*scale*.108,-15.5,-5.5);
    if(player.vy>=-5.6)player.vy=-5.6;
    player.onGround=false;state='flight';
  }
  canvas.addEventListener('pointerup',releaseAim);canvas.addEventListener('pointercancel',releaseAim);
  $('play-button').addEventListener('click',startRun);
  function renderAim(){
    if(!dragging||!pointer)return;
    const py=screenY(player.y),dx=player.x-pointer.x,dy=py-pointer.y,dist=Math.hypot(dx,dy),pow=Math.min(dist,132);
    const angle=Math.atan2(dy,dx),len=clamp(pow*1.3,24,155);
    ctx.save();ctx.globalAlpha=.7;ctx.setLineDash([5,7]);ctx.strokeStyle=skin.color;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(player.x,py);ctx.lineTo(player.x+Math.cos(angle)*len,py+Math.sin(angle)*len);ctx.stroke();ctx.setLineDash([]);
    ctx.fillStyle=skin.color;ctx.beginPath();ctx.arc(pointer.x,pointer.y,5+Math.sin(elapsed*8)*1.3,0,Math.PI*2);ctx.fill();
    // trajectory preview, dashed dots rise in the actual launch direction
    const vx=clamp(dx*(pow/dist||0)*.092,-11,11),vy=clamp(dy*(pow/dist||0)*.108,-15.5,-5.5);
    for(let i=1;i<=6;i++){const t=i*7;const x=player.x+vx*t,y=py+vy*t+.5*GRAVITY*t*t;ctx.globalAlpha=.48-i*.055;ctx.beginPath();ctx.arc(x,y,2.5-i*.17,0,Math.PI*2);ctx.fill();}
    ctx.restore();
  }
  function update(dt){
    elapsed+=dt;if(toastTimer>0){toastTimer-=dt;if(toastTimer<=0)$('toast').classList.remove('show');}
    const frames=Math.min(dt*60,2.4);
    if(state==='flight'){
      player.vy+=GRAVITY*frames;player.x+=player.vx*frames;player.y+=player.vy*frames;
      player.vx*=Math.pow(.997,frames);player.trail.push({x:player.x,y:player.y,a:1});if(player.trail.length>12)player.trail.shift();
      if(player.x<-PLAYER_R||player.x>W+PLAYER_R){endRun('fall');}
      const height=Math.max(0,-player.y);if(height>maxAltitude){maxAltitude=height;if(height>best){best=Math.floor(height);localStorage.setItem('updraft-best',JSON.stringify(best));}updateUI();}
      // Land only while descending and crossing the top surface of a platform.
      if(player.vy>0){for(const p of platforms){const crossed=player.y+player.r>=p.y&&player.y+player.r-player.vy*frames<=p.y;
        if(crossed&&player.x+player.r>p.x-p.w/2&&player.x-player.r<p.x+p.w/2){player.y=p.y-player.r;player.vy=0;player.vx=0;player.onGround=true;player.platform=p.id;state='ready';showToast('NICE LANDING  ·  AIM AGAIN');break;}
      }}
      for(const c of coins){if(!c.got&&Math.hypot(player.x-c.x,player.y-c.y)<PLAYER_R+c.r+3){c.got=true;wallet++;runCoins++;persist();updateUI();showToast('+1 SKY TOKEN');burst(c.x,screenY(c.y),c.r,skin.color);}}
      if(hazards.some(h=>Math.hypot(player.x-(h.baseX+Math.sin(elapsed*h.speed+h.phase)*h.amp),player.y-h.y)<PLAYER_R+h.r-2))endRun('hazard');
      if(screenY(player.y)>H+65)endRun('fall');
    }
    // Keep generating platforms ahead of the climbing camera.
    if(platforms&&platforms.length&&platforms[platforms.length-1].y>cameraY-H*2){for(let i=0;i<5;i++)makePlatform(platforms.length);}
    if(player&&player.y<cameraY+12)cameraY+=(player.y-cameraY-12)*Math.min(1,.14*frames);
    else if(player&&state==='ready'&&player.y>cameraY+100)cameraY+=(player.y-100-cameraY)*Math.min(1,.08*frames);
    for(const p of particles){p.x+=p.vx*frames;p.y+=p.vy*frames;p.vy+=.08*frames;p.life-=dt;}
    particles=particles.filter(p=>p.life>0);
    if(state==='ready'&&player.onGround&&!dragging&&elapsed<5&&player.platform===0)$('drag-hint').classList.add('show');
    if(state==='flight')$('drag-hint').classList.remove('show');
  }
  function burst(x,y,n,color){for(let i=0;i<14;i++){const a=rnd(0,Math.PI*2),s=rnd(1,4);particles.push({x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s,life:rnd(.35,.75),color});}}
  function background(){
    const g=ctx.createLinearGradient(0,0,0,H);g.addColorStop(0,'#111a37');g.addColorStop(.55,'#202849');g.addColorStop(1,'#384269');ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
    // distant aurora ribbons
    ctx.save();ctx.globalAlpha=.11;for(let j=0;j<3;j++){ctx.beginPath();ctx.moveTo(0,110+j*70);for(let x=0;x<=W;x+=40)ctx.lineTo(x,95+j*70+Math.sin(x*.008+elapsed*.16+j)*25);ctx.lineTo(W,220+j*50);ctx.lineTo(0,220+j*50);ctx.closePath();ctx.fillStyle=j===1?'#77e9d2':'#929aff';ctx.fill();}ctx.restore();
    for(let i=0;i<75;i++){const x=(i*173.7+31)%W;const y=((i*97.3+Math.sin(elapsed*.2+i)*8+cameraY*.14)%H+H)%H;const alpha=.2+((i*13)%7)/10;ctx.globalAlpha=alpha;ctx.fillStyle='#dce9ff';ctx.fillRect(x,y,((i%4)===0?2:1),((i%4)===0?2:1));}ctx.globalAlpha=1;
    // drifting cloud bands provide depth without cluttering the play line
    for(let i=0;i<5;i++){const x=(i*250+Math.sin(elapsed*.12+i*2)*35+W)%W;const y=((i*156+cameraY*.28)%H+H)%H;ctx.globalAlpha=.055;ctx.fillStyle='#d6e4ff';ctx.beginPath();ctx.ellipse(x,y,90,18,0,0,Math.PI*2);ctx.fill();}ctx.globalAlpha=1;
    // faint altitude grid
    ctx.save();ctx.globalAlpha=.045;ctx.strokeStyle='#c7d5ff';ctx.lineWidth=1;for(let y=90;y<H;y+=100){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke();}ctx.restore();
  }
  function drawPlatform(p){const sy=screenY(p.y);if(sy<-40||sy>H+40)return;const x=p.x-p.w/2;
    ctx.fillStyle='#10172e';roundRect(x,sy,p.w,14,6);ctx.fill();ctx.fillStyle='#435479';roundRect(x,sy-3,p.w,10,5);ctx.fill();
    const grad=ctx.createLinearGradient(x,sy-3,x+p.w,sy);grad.addColorStop(0,'#83ecd1');grad.addColorStop(.55,'#d9ff79');grad.addColorStop(1,'#8ce8cd');ctx.fillStyle=grad;roundRect(x+1,sy-4,p.w-2,5,3);ctx.fill();
    ctx.globalAlpha=.24;ctx.fillStyle='#d9ff79';ctx.fillRect(x+8,sy+11,p.w-16,1);ctx.globalAlpha=1;
    for(let i=0;i<3;i++){ctx.globalAlpha=.12;ctx.fillStyle='#9db1e5';ctx.fillRect(x+13+i*25,sy+17,10,2);}ctx.globalAlpha=1;
  }
  function roundRect(x,y,w,h,r){ctx.beginPath();ctx.roundRect(x,y,w,h,r);}
  function drawCoin(c){if(c.got)return;const sy=screenY(c.y);if(sy<-35||sy>H+35)return;const pulse=1+Math.sin(elapsed*4+c.phase)*.09;
    ctx.save();ctx.translate(c.x,sy);ctx.scale(pulse,1);ctx.shadowColor='#e4ff73';ctx.shadowBlur=17;ctx.strokeStyle='#e6ff84';ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,0,c.r,0,Math.PI*2);ctx.stroke();ctx.shadowBlur=0;ctx.fillStyle='#d9ff79';ctx.font='bold 11px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('✦',0,1);ctx.restore();
  }
  function drawHazard(h){const sy=screenY(h.y);if(sy<-40||sy>H+40)return;const x=h.baseX+Math.sin(elapsed*h.speed+h.phase)*h.amp;ctx.save();ctx.translate(x,sy);ctx.shadowColor='#ff7f91';ctx.shadowBlur=17;
    if(h.type==='saw'){ctx.rotate(elapsed*1.4);ctx.fillStyle='#ff8f9c';ctx.beginPath();for(let i=0;i<24;i++){const a=i*Math.PI/12,r=i%2===0?h.r:h.r*.72;ctx.lineTo(Math.cos(a)*r,Math.sin(a)*r);}ctx.closePath();ctx.fill();ctx.fillStyle='#202743';ctx.beginPath();ctx.arc(0,0,h.r*.35,0,Math.PI*2);ctx.fill();}
    else{ctx.fillStyle='#ff8494';ctx.beginPath();ctx.arc(0,0,h.r,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;ctx.strokeStyle='#ffd4dc';ctx.lineWidth=2;ctx.beginPath();ctx.arc(-h.r*.23,-h.r*.25,h.r*.24,0,Math.PI*2);ctx.stroke();ctx.fillStyle='#30304c';ctx.beginPath();ctx.arc(4,2,2,0,Math.PI*2);ctx.fill();}ctx.restore();
  }
  function drawPlayer(){if(!player)return;for(const t of player.trail){const sy=screenY(t.y);ctx.globalAlpha=.14;ctx.fillStyle=skin.trail;ctx.beginPath();ctx.arc(t.x,sy,PLAYER_R*.65,0,Math.PI*2);ctx.fill();}ctx.globalAlpha=1;
    const sy=screenY(player.y);ctx.save();ctx.translate(player.x,sy);ctx.shadowColor=skin.color;ctx.shadowBlur=player.onGround?12:21;ctx.fillStyle=skin.color;ctx.beginPath();ctx.arc(0,0,PLAYER_R,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;
    // helmet shine and tiny face visor
    ctx.fillStyle='#15203a';ctx.beginPath();ctx.ellipse(2,-1,8,6,-.24,0,Math.PI*2);ctx.fill();ctx.fillStyle='#ecfff7';ctx.globalAlpha=.8;ctx.beginPath();ctx.ellipse(1,-3,4,2,-.24,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;
    ctx.strokeStyle='#f1fff3';ctx.globalAlpha=.75;ctx.lineWidth=1.4;ctx.beginPath();ctx.arc(-3,-6,3,3.5,5.2);ctx.stroke();ctx.restore();
  }
  function draw(){const dpr=Math.min(devicePixelRatio||1,2);ctx.setTransform(canvas.width/W,0,0,canvas.height/H,0,0);background();
    if(platforms){for(const p of platforms)drawPlatform(p);for(const c of coins)drawCoin(c);for(const h of hazards)drawHazard(h);for(const p of particles){ctx.globalAlpha=Math.max(0,p.life);ctx.fillStyle=p.color;ctx.beginPath();ctx.arc(p.x,p.y,3,0,Math.PI*2);ctx.fill();}ctx.globalAlpha=1;drawPlayer();renderAim();}
  }
  function frame(now){const dt=Math.min((now-lastTime)/1000||0,0.04);lastTime=now;update(dt);draw();requestAnimationFrame(frame);}requestAnimationFrame(frame);
  // Shop: cosmetic unlocks and equipped looks persist across browser sessions.
  function renderShop(){
    $('shop-wallet').textContent=wallet;
    $('shop-items').innerHTML=themes.map(t=>{const isOwned=owned.includes(t.id),selected=activeSkin===t.id;const action=selected?'EQUIPPED':isOwned?'EQUIP':`✦ ${t.cost}`;return `<article class="shop-item"><span class="swatch" style="background:${t.color}"></span><div class="item-info"><b>${t.name}</b><small>${t.desc}</small></div><button class="item-action ${selected?'selected':''} ${!isOwned?'locked':''}" data-skin="${t.id}">${action}</button></article>`;}).join('');
    $('shop-items').querySelectorAll('button').forEach(btn=>btn.addEventListener('click',()=>{const t=themes.find(x=>x.id===btn.dataset.skin);if(owned.includes(t.id)){activeSkin=t.id;skin=t;persist();renderShop();return;}if(wallet>=t.cost){wallet-=t.cost;owned.push(t.id);activeSkin=t.id;skin=t;persist();updateUI();renderShop();showToast(`${t.name} UNLOCKED`);}else{showToast(`NEED ${t.cost-wallet} MORE TOKENS`);}}));
  }
  function openShop(){renderShop();$('shop-modal').classList.add('open');$('shop-modal').setAttribute('aria-hidden','false');}
  function closeShop(){$('shop-modal').classList.remove('open');$('shop-modal').setAttribute('aria-hidden','true');}
  $('shop-open').addEventListener('click',openShop);$('shop-open-side').addEventListener('click',openShop);$('shop-close').addEventListener('click',closeShop);
  $('shop-modal').addEventListener('pointerdown',e=>{if(e.target===$('shop-modal'))closeShop();});window.addEventListener('keydown',e=>{if(e.key==='Escape')closeShop();});
  updateUI();
})();
