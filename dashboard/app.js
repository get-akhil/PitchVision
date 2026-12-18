"use strict";
const $ = selector => document.querySelector(selector);
const canvas = $("canvas"), ctx = canvas.getContext("2d");
const grass = document.createElement("canvas");
const slider = $("input"), play = $("#play");
const colors = {home:"#47e3f5", away:"#ff8074"};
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
  const turf = g.createRadialGradient(0,0,5,0,0,Math.hypot(w,h)/scale/2);
  turf.addColorStop(0,"#20634e");
  turf.addColorStop(1,"#10382f");
  g.fillStyle = turf;
  g.fillRect(-w,-h,w*2,h*2);
  g.fillStyle = "#c4ffdf09";
  for(let i=0;i<16;i+=2) g.fillRect(-x+i*lengthM/16,-y,lengthM/16,widthM);
  g.strokeStyle = "#d7ffea99";
  g.lineWidth = Math.max(.15,1.2/scale);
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
  const r = Math.max(4,Math.min(10,scale*1.15));
  function dot(x,y,radius,color,estimated) {
    ctx.beginPath();
    ctx.arc(x,y,radius,0,Math.PI*2);
    ctx.fillStyle = estimated ? "#10292c" : color;
    ctx.strokeStyle = estimated ? color : "#081c25";
    ctx.lineWidth = 1.7;
    ctx.fill();
    ctx.stroke();
  }
  const counts={home:0,away:0}, labels=[];
  for(const p of a.players) {
    if(!valid(p)) continue;
    counts[p.team]++;
    const [x,y]=point(p,b?.tracks.get(p.id));
    dot(x,y,r,colors[p.team],p.observed===false);
    labels.push({x,y,id:p.id,color:colors[p.team]});
  }
  const ball = valid(a.ball) ? point(a.ball,b?.ball) : null;
  if(ball) dot(...ball,r*.65+1,"white",a.ball.observed===false);

  // Offset text only, preserving exact positions even for coincident tracks.
  ctx.font = "bold "+Math.max(11,r*1.55)+"px Segoe UI, sans-serif";
  ctx.textAlign="center";
  ctx.textBaseline="middle";
  ctx.lineWidth=3;
  ctx.lineJoin="round";
  ctx.strokeStyle="#102d29";
  const used=[];
  for(const p of labels) {
    const d=r+10;
    for(const [dx,dy] of [[0,-d],[0,d],[d,0],[-d,0],[0,-d-16],[0,d+16],[d,d],[-d,d],[d,-d],[-d,-d],[d+20,0],[-d-20,0]]) {
      const x=p.x+dx,y=p.y+dy;
      if(Math.abs(x)>w/2-8 || Math.abs(y)>h/2-7) continue;
      if(used.some(q=>Math.abs(x-q.x)<19 && Math.abs(y-q.y)<15) ||
         labels.some(q=>Math.abs(x-q.x)<r+7 && Math.abs(y-q.y)<r+6) ||
         (ball && Math.hypot(x-ball[0],y-ball[1])<14)) continue;
      used.push({x,y});
      ctx.fillStyle=p.color;
      ctx.strokeText(p.id,x,y);
      ctx.fillText(p.id,x,y);
      break;
    }
  }
  $("#hc").textContent=counts.home;
  $("#ac").textContent=counts.away;
  $("#frame").textContent=(lo+1).toLocaleString("en-US")+" / "+frames.length.toLocaleString("en-US");
  $("#ball").textContent=!ball ? "Missing" : a.ball.observed===false ? "Estimated" : "Observed";
  slider.value=time;
  slider.style.setProperty("--progress",100*time/duration+"%");
  $("output").textContent=clock(time)+"  /  "+clock(duration);
}

function setPlaying(on) {
  cancelAnimationFrame(request);
  playing=on;
  play.setAttribute("aria-label",on?"Pause":"Play");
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
  for(const frame of frames) {
    frame.t ??= frame.frame/meta.fps;
    frame.tracks=new Map(frame.players.map(p=>[p.id,p]));
  }
  duration=frames.at(-1).t+1/meta.fps;
  slider.max=duration;
  $("#source").textContent=meta.source;
  $("#home").textContent=$("#hn").textContent=meta.home.name;
  $("#away").textContent=$("#an").textContent=meta.away.name;
  $("#hp").textContent=(share.home*100).toFixed(1)+"%";
  $("#ap").textContent=(share.away*100).toFixed(1)+"%";
  $(".bar").style.setProperty("--share",share.home*100+"%");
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
