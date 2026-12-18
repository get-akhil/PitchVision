"use strict";

const athletes = new Map();
let selected = null, targets = [];
const speedText = value => value == null ? "—" : value.toFixed(2)+" m/s";

function prepareAnalysis(meta) {
  const subject = $("#subject");
  for(const team of ["home","away"]) subject.add(new Option(meta[team].name+" team",team));
  frames.forEach((frame,i)=>{
    const prev=frames[i-1];
    for(const p of frame.players) {
      if(!athletes.has(p.id)) {
        const name=meta[p.team].name;
        const option=new Option(name+" · #"+p.id,"player-"+p.id);
        subject.add(option);
        athletes.set(p.id,{id:p.id,team:p.team,name,speeds:[],distance:0,seconds:0,max:0});
      }
      // Same eligibility and 12 m/s limit as pitch_replay.stats.track_kinematics.
      const q=prev?.tracks.get(p.id);
      if(!observed(q) || !observed(p) || q.team!==p.team) continue;
      const dt=frame.t-prev.t;
      if(dt<=0 || dt>samplePeriod*1.5 || frame.frame-prev.frame>1) continue;
      const distance=Math.hypot(p.x-q.x,p.y-q.y), speed=distance/dt;
      if(speed>12) continue;
      const player=athletes.get(p.id);
      player.speeds[i]=speed;
      player.distance+=distance;
      player.seconds+=dt;
      player.max=Math.max(player.max,speed);
    }
  });
  $("#heatPeriod").textContent="Entire "+Number(duration.toFixed(2))+"-second clip";
  $("#endTime").textContent=clock(duration);
  $("#midTime").textContent=clock(duration/2);
  subject.onchange=render;
  $("#exit").onclick=()=>focusPlayer(null);
  document.addEventListener("keydown",event=>{
    if(event.key==="Escape" && selected) focusPlayer(null);
  });
  function hit(event) {
    const box=canvas.getBoundingClientRect();
    const x=event.clientX-box.left-w/2, y=event.clientY-box.top-h/2;
    let nearest=null, limit=0;
    for(const p of targets) {
      const d=Math.hypot(x-p.x,y-p.y);
      if(d<=p.radius+4 && (!nearest || d<limit)) {
        nearest=p;
        limit=d;
      }
    }
    return nearest ? athletes.get(nearest.id) : null;
  }
  canvas.onclick=event=>focusPlayer(hit(event));
  canvas.onpointermove=event=>{
    const player=hit(event);
    canvas.style.cursor=player?"pointer":"";
    canvas.title=player ? player.name+" #"+player.id+" · Click to focus" : selected ? "Click empty space to exit focus" : "";
  };
}

function focusPlayer(player) {
  selected=player;
  $("#match").hidden=!!player;
  $("#player").hidden=!player;
  if(player) {
    const {team,name,id,speeds,distance,seconds,max}=player;
    $("#identity").className=team;
    $("#identity").textContent="Player #"+id;
    $("#team").textContent=name;
    $("#maximum").textContent=speedText(seconds ? max : null);
    $("#average").textContent=speedText(seconds ? distance/seconds : null);
    $("#distance").textContent=seconds ? distance.toFixed(1)+" m" : "—";
    const ceiling=Math.max(1,Math.ceil(max));
    $("#ceiling").textContent=seconds ? ceiling : "—";
    $("#chart").style.color=colors[team];
    let path="";
    speeds.forEach((speed,i)=>{
      path+=(speeds[i-1]==null?"M":"L")+(300*frames[i].t/duration).toFixed(2)+" "+(100-100*speed/ceiling).toFixed(2);
    });
    $("#curve").setAttribute("d",path);
  }
  transitionLayers();
}

function drawRing(x,y,r) {
  ctx.save();
  ctx.globalAlpha=alpha.focus;
  ctx.strokeStyle="#fff";
  ctx.lineWidth=2.5;
  ctx.beginPath();
  ctx.arc(x,y,r+5,0,2*Math.PI);
  ctx.stroke();
  ctx.restore();
}

// Rasterise observations at half-metre resolution, then smooth with a
// separable Gaussian (sigma 2 m). Only rebuild when the subject changes.
let heatLayer, heatSubject;
function drawHeat() {
  const subject=$("#subject").value;
  if(heatSubject!==subject) {
    heatLayer=buildHeat(subject);
    heatSubject=subject;
  }
  const width=lengthM*scale,height=widthM*scale;
  ctx.drawImage(heatLayer,-width/2,-height/2,width,height);
}

function buildHeat(subject) {
  const layer=document.createElement("canvas");
  const nx=layer.width=Math.round(lengthM*2), ny=layer.height=Math.round(widthM*2);
  const density=new Float32Array(nx*ny), temp=new Float32Array(nx*ny);
  for(const frame of frames) {
    for(const p of frame.players) {
      if(!observed(p) || (subject!==p.team && subject!=="player-"+p.id)) continue;
      if(Math.abs(p.x)>lengthM/2 || Math.abs(p.y)>widthM/2) continue;
      const x=Math.min(nx-1,Math.floor((p.x/lengthM+.5)*nx));
      const y=Math.min(ny-1,Math.floor((p.y/widthM+.5)*ny));
      density[y*nx+x]++;
    }
  }
  const kernel=Array.from({length:25},(_,i)=>Math.exp(-((i-12)**2)/32));
  let peak=0;
  for(let pass=0;pass<2;pass++) {
    const src=pass?temp:density, dst=pass?density:temp;
    const stride=pass?nx:1, size=pass?ny:nx;
    for(let i=0;i<src.length;i++) {
      const pos=pass?Math.floor(i/nx):i%nx;
      let sum=0;
      for(let k=Math.max(-12,-pos);k<=Math.min(12,size-1-pos);k++) {
        sum+=src[i+k*stride]*kernel[k+12];
      }
      dst[i]=sum;
      if(pass) peak=Math.max(peak,sum);
    }
  }
  const g=layer.getContext("2d"), pixels=g.createImageData(nx,ny);
  const stops=[[52,124,255],[32,223,145],[255,220,52],[255,65,56]];
  for(let i=0;i<density.length;i++) {
    if(!density[i]) continue;
    const value=Math.min(1,Math.sqrt(density[i]/peak));
    const j=Math.min(2,Math.floor(value*3)), f=value*3-j;
    for(let c=0;c<3;c++) pixels.data[i*4+c]=stops[j][c]*(1-f)+stops[j+1][c]*f;
    pixels.data[i*4+3]=205*Math.min(1,value*3);
  }
  g.putImageData(pixels,0,0);
  return layer;
}
