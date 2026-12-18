"use strict";
const $ = selector => document.querySelector(selector);
const canvas = $("canvas"), ctx = canvas.getContext("2d");
const grass = document.createElement("canvas");
const slider = $("input"), play = $("#play");
const theme = getComputedStyle(document.documentElement);
const colors = {home:theme.getPropertyValue("--home").trim(), away:theme.getPropertyValue("--away").trim()};
let frames, lengthM, widthM, scale, w, h, duration;
let time = 0, speed = 1, playing = false, last, request;

function resize() {
  const ratio = window.devicePixelRatio || 1;
  w = canvas.clientWidth;
  h = canvas.clientHeight;
  if (!w || !h) return;
  canvas.width = grass.width = Math.round(w * ratio);
  canvas.height = grass.height = Math.round(h * ratio);
  scale = Math.min(w / (lengthM + 12), h / (widthM + 9));
  const g = grass.getContext("2d");
  g.scale(ratio, ratio);
  g.translate(w/2,h/2);
  g.scale(scale,scale);
  const x = lengthM/2, y = widthM/2;
  g.fillStyle = theme.getPropertyValue("--pitch").trim();
  g.fillRect(-w,-h,w*2,h*2);
  g.fillStyle = "#ffffff09";
  for(let i=0;i<16;i+=2) g.fillRect(-x+i*lengthM/16,-y,lengthM/16,widthM);
  g.strokeStyle = "#ffffffa6";
  g.lineWidth = Math.max(.12,1.1/scale);
  g.strokeRect(-x,-y,lengthM,widthM);
  g.beginPath();
  g.moveTo(0,-y);
  g.lineTo(0,y);
  g.stroke();
  function arc(a,b,r,start=0,end=Math.PI*2) {
    g.beginPath();
    g.arc(a,b,r,start,end);
    g.stroke();
  }
  arc(0,0,9.15);
  arc(0,0,.2);
  for(const side of [-1,1]) {
    g.save();
    g.scale(side,1);
    g.strokeRect(-x,-20.16,16.5,40.32);
    g.strokeRect(-x,-9.16,5.5,18.32);
    g.strokeRect(-x-2,-3.66,2,7.32);
    arc(-x+11,0,.18);
    const angle = Math.acos(5.5/9.15);
    arc(-x+11,0,9.15,-angle,angle);
    arc(-x,-y,1,0,Math.PI/2);
    arc(-x,y,1,-Math.PI/2,0);
    g.restore();
  }
  ctx.setTransform(ratio,0,0,ratio,w*ratio/2,h*ratio/2);
  render();
}

const valid = p => Number.isFinite(p?.x) && Number.isFinite(p?.y);
const clock = t => new Date(Math.floor(t*1000)).toISOString().slice(14,19);

const overlays = {trails:false, control:false, heat:false, labels:true};
// Animate layer opacity independently of the replay clock, including while paused.
const alpha = {trails:0, control:0, heat:0, labels:1, focus:0};
let fadeRequest;
function transitionLayers() {
  cancelAnimationFrame(fadeRequest);
  const start=performance.now(), from={...alpha};
  const target={...overlays,focus:!!selected};
  const reduce=matchMedia("(prefers-reduced-motion: reduce)").matches;
  function step(now) {
    const t=reduce ? 1 : Math.min(1,Math.max(0,(now-start)/160));
    for(const key of Object.keys(alpha)) {
      alpha[key]=Number(target[key])+(from[key]-target[key])*(1-t)**3;
    }
    if(scale && !playing) render();
    if(t<1) fadeRequest=requestAnimationFrame(step);
  }
  step(start);
}
for(const key of Object.keys(overlays)) {
  const button = $("#"+key);
  button.onclick = () => {
    overlays[key] = !overlays[key];
    button.setAttribute("aria-pressed", overlays[key]);
    $("#space").hidden = !overlays.control;
    if(key==="heat" && overlays.heat && selected) $("#subject").value="player-"+selected.id;
    $("#heatOptions").hidden = !overlays.heat;
    transitionLayers();
  };
}

let samplePeriod;
const observed = p => valid(p) && p.observed !== false;
function drawTrails(index,focus=false) {
  ctx.save();
  ctx.scale(scale,scale);
  ctx.lineWidth = Math.max(2/scale,.34)*(focus?1.6:1);
  ctx.lineCap = "round";
  const seconds=focus?5:3, start=time-seconds;
  const opacity=focus ? alpha.focus : .75*alpha.trails*(1-.75*alpha.focus);
  const teams=focus ? [selected.team] : ["home","away"];
  for(let i=index;i>0 && frames[i].t>start;i--) {
    const a=frames[i-1], b=frames[i], dt=b.t-a.t;
    if(dt<=0 || dt>1.5*samplePeriod) continue;
    const cut = Math.max(0,(start-a.t)/dt);
    ctx.globalAlpha = opacity*(b.t-start)/seconds;
    for(const team of teams) {
      ctx.beginPath();
      for(const p of focus?[b.tracks.get(selected.id)]:b.players) {
        if(!p || p.team!==team || (!focus && selected?.id===p.id)) continue;
        if(athletes.get(p.id).speeds[i]==null) continue;
        const q=a.tracks.get(p.id);
        if(!observed(q) || q.team!==team) continue;
        ctx.moveTo(q.x+cut*(p.x-q.x),q.y+cut*(p.y-q.y));
        ctx.lineTo(p.x,p.y);
      }
      ctx.strokeStyle=colors[team];
      ctx.stroke();
    }
  }
  ctx.restore();
}

// Match pitch_replay.stats._control: metre-sized cells, neutral ties.
const grid=document.createElement("canvas"), paint=grid.getContext("2d");
let cachedFrame, available;
// Draw both shares separately so unassigned space stays neutral.
function comparisonBar(selector,home,away) {
  const bar=$(selector);
  bar.style.setProperty("--left",home*100+"%");
  bar.style.setProperty("--right",away*100+"%");
}

function updateControl(frame) {
  const players=frame.players.filter(observed);
  const homeCount=players.filter(p=>p.team==="home").length;
  if(homeCount<3 || players.length-homeCount<3) {
    $("#hs").textContent=$("#as").textContent="—";
    comparisonBar("#controlBar",0,0);
    return false;
  }
  const nx=grid.width, ny=grid.height;
  let home=0, away=0;
  paint.clearRect(0,0,nx,ny);
  for(let j=0;j<ny;j++) {
    const y=((j+.5)/ny-.5)*widthM;
    let run=0, owner=null;
    // Paint contiguous runs instead of issuing a draw call for every cell.
    for(let i=0;i<=nx;i++) {
      let closest=Infinity, team=null;
      if(i<nx) {
        const x=((i+.5)/nx-.5)*lengthM;
        for(const p of players) {
          const dx=x-p.x, dy=y-p.y, d=dx*dx+dy*dy;
          if(d<closest) { closest=d; team=p.team; }
          else if(d===closest && team!==p.team) team=null;
        }
      }
      if(team===owner) continue;
      if(owner) {
        paint.fillStyle=colors[owner];
        paint.fillRect(run,j,i-run,1);
        if(owner==="home") home+=i-run;
        else away+=i-run;
      }
      run=i;
      owner=team;
    }
  }
  const percent=n=>(100*n/(nx*ny)).toFixed(1)+"%";
  $("#hs").textContent=percent(home);
  $("#as").textContent=percent(away);
  comparisonBar("#controlBar",home/(nx*ny),away/(nx*ny));
  return true;
}

function render() {
  // Locate the last sample at or before the playhead, including after seeks.
  let lo=0, hi=frames.length;
  while(hi-lo>1) {
    const mid = (lo+hi)>>1;
    if(frames[mid].t <= time) lo=mid;
    else hi=mid;
  }
  const a=frames[lo], b=frames[hi];
  const fraction = b ? (time-a.t)/(b.t-a.t) : 0;
  function point(p,q) {
    const f = valid(q) ? fraction : 0;
    return [(p.x + (f ? (q.x-p.x)*f : 0))*scale,
            (p.y + (f ? (q.y-p.y)*f : 0))*scale];
  }
  ctx.drawImage(grass,-w/2,-h/2,w,h);
  if(alpha.control) {
    if(cachedFrame!==a) {
      available=updateControl(a);
      cachedFrame=a;
    }
    if(available) {
      const width=lengthM*scale, height=widthM*scale;
      ctx.globalAlpha=.34*alpha.control;
      ctx.drawImage(grid,-width/2,-height/2,width,height);
      ctx.globalAlpha=1;
    }
  }
  if(alpha.heat) {
    ctx.globalAlpha=alpha.heat;
    drawHeat();
    ctx.globalAlpha=1;
  }
  if(alpha.trails) drawTrails(lo);
  if(selected) {
    drawTrails(lo,true);
    $("#current").textContent=speedText(selected.speeds[lo]);
    $("#marker").setAttribute("transform","translate("+300*time/duration+" 0)");
  }
  const r = Math.max(4,Math.min(10,scale*1.15));
  function dot(x,y,radius,color,estimated) {
    ctx.beginPath();
    ctx.arc(x,y,radius,0,Math.PI*2);
    ctx.fillStyle = estimated ? "#1B1E21" : color;
    ctx.strokeStyle = estimated ? color : "#101214bf";
    ctx.lineWidth = 1.7;
    ctx.fill();
    ctx.stroke();
  }
  const counts={home:0,away:0}, labels=[];
  targets=[];
  for(const p of a.players) {
    if(!valid(p)) continue;
    counts[p.team]++;
    const [x,y]=point(p,b?.tracks.get(p.id));
    targets.push({x,y,id:p.id,radius:r});
    const focused=selected?.id===p.id;
    if(focused) drawRing(x,y,r);
    ctx.globalAlpha=focused ? 1 : 1-.75*alpha.focus;
    dot(x,y,r,colors[p.team],p.observed===false);
    if(alpha.labels) labels.push({x,y,id:p.id});
  }
  ctx.globalAlpha=1;
  const ball = valid(a.ball) ? point(a.ball,b?.ball) : null;
  if(ball) dot(...ball,r*.65+1,"white",a.ball.observed===false);

  // Offset text only, preserving exact positions even for coincident tracks.
  ctx.font = "600 "+Math.max(11,r*1.5)+"px "+theme.fontFamily;
  ctx.textAlign="center";
  ctx.textBaseline="middle";
  ctx.lineWidth=3;
  ctx.lineJoin="round";
  ctx.strokeStyle="#101214bb";
  ctx.fillStyle="#F1F3F5";
  const used=[];
  for(const p of labels) {
    ctx.globalAlpha=alpha.labels*(selected?.id===p.id ? 1 : 1-.75*alpha.focus);
    const d=r+10;
    for(const [dx,dy] of [[0,-d],[0,d],[d,0],[-d,0],[0,-d-16],[0,d+16],[d,d],[-d,d],[d,-d],[-d,-d],[d+20,0],[-d-20,0]]) {
      const x=p.x+dx,y=p.y+dy;
      if(Math.abs(x)>w/2-8 || Math.abs(y)>h/2-7) continue;
      if(used.some(q=>Math.abs(x-q.x)<19 && Math.abs(y-q.y)<15) ||
         labels.some(q=>Math.abs(x-q.x)<r+7 && Math.abs(y-q.y)<r+6) ||
         (ball && Math.hypot(x-ball[0],y-ball[1])<14)) continue;
      used.push({x,y});
      ctx.strokeText(p.id,x,y);
      ctx.fillText(p.id,x,y);
      break;
    }
  }
  ctx.globalAlpha=1;
  $("#hc").textContent=counts.home;
  $("#ac").textContent=counts.away;
  const total=counts.home+counts.away || 1;
  comparisonBar("#playersBar",counts.home/total,counts.away/total);
  $("#frame").textContent=(lo+1).toLocaleString("en-US")+" / "+frames.length.toLocaleString("en-US");
  $("#ball").textContent=!ball ? "Missing" : a.ball.observed===false ? "Estimated" : "Observed";
  slider.value=time;
  slider.style.setProperty("--progress",100*time/duration+"%");
  $("output").textContent=clock(time)+"  /  "+clock(duration);
}

function setPlaying(on) {
  cancelAnimationFrame(request);
  playing=on;
  play.title=on?"Pause":"Play";
  play.setAttribute("aria-label",play.title);
  $("#play path").setAttribute("d",on?"M5 4h5v16H5zM14 4h5v16h-5z":"M6 3L21 12 6 21Z");
  if(on) {
    if(time>=duration) time=0;
    last=performance.now();
    request=requestAnimationFrame(tick);
  }
}
function tick(now) {
  time=Math.min(duration,time+Math.max(0,now-last)*speed/1000);
  last=now;
  render();
  if(time>=duration) setPlaying(false);
  else request=requestAnimationFrame(tick);
}
play.onclick=()=>setPlaying(!playing);
$("#restart").onclick=()=>{
  time=0;
  last=performance.now();
  render();
};
slider.oninput=()=>{
  time=slider.valueAsNumber;
  last=performance.now();
  render();
};
for(const button of document.querySelectorAll(".speed button")) {
  button.onclick=()=>{
    $(".speed [aria-pressed=true]").setAttribute("aria-pressed","false");
    button.setAttribute("aria-pressed","true");
    speed=parseFloat(button.textContent);
  };
}

async function load() {
  const response=await fetch("data/match_data.json");
  if(!response.ok) throw Error(response.statusText);
  const data=await response.json();
  const {meta, possession_share:share}=data;
  frames=data.frames;
  lengthM=meta.pitch_length;
  widthM=meta.pitch_width;
  samplePeriod=1/meta.fps;
  grid.width=Math.round(lengthM);
  grid.height=Math.round(widthM);
  for(const frame of frames) {
    frame.t ??= frame.frame/meta.fps;
    frame.tracks=new Map(frame.players.map(p=>[p.id,p]));
  }
  duration=frames.at(-1).t+1/meta.fps;
  prepareAnalysis(meta);
  slider.max=duration;
  if(!/metrica/i.test(meta.source)) $("#credit").textContent=meta.source;
  $("#credit").title=meta.source;
  $("#home").textContent=$("#hn").textContent=meta.home.name;
  $("#away").textContent=$("#an").textContent=meta.away.name;
  $("#hp").textContent=(share.home*100).toFixed(1)+"%";
  $("#ap").textContent=(share.away*100).toFixed(1)+"%";
  comparisonBar("#possessionBar",share.home,share.away);
  $("#fps").textContent=meta.fps+" fps";
  $("#size").textContent=lengthM+" × "+widthM+" m";
  $("#direction").textContent=meta.home_attacks==="right"?"Right →":"← Left";
  resize();
  new ResizeObserver(resize).observe(canvas);
  $("p").hidden=true;
  $("fieldset").disabled=false;
}
load().catch(error=>{
  console.error(error);
  $("p").textContent="Unable to load tracking data. Serve the dashboard over HTTP and check data/match_data.json.";
});
