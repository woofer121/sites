// Plan vectoriel léger du séjour, utilisable même si les tuiles en ligne n'arrivent pas.
// Voies nommées © contributeurs OpenStreetMap (ODbL). Berges et espaces verts schématiques.
window.drawCityMap = function (map) {
  const canvas = document.createElement('canvas');
  canvas.className = 'city-plan';
  canvas.setAttribute('aria-hidden', 'true');
  map.getContainer().prepend(canvas);
  const ctx = canvas.getContext('2d');
  const credit = '<a href="./carte-credits.html">Plan © OpenStreetMap</a>';
  const Z = 17;
  const project = (lat, lng) => map.project([lat,lng], Z);
  function shape(list) {
    return list.map(([x,y]) => project(50 + y/10000, 14 + x/10000));
  }
  const river = shape([
    [4200,510],[4164,600],[4125,672],[4115,715],[4096,759],[4079,802],[4085,850],
    [4093,875],[4104,890],[4134,912],[4162,929],[4205,936],[4274,945],[4340,962],
    [4420,997],[4480,1040],[4490,1095],[4450,1120],[4330,1121],[4250,1110],[4170,1106],
    [4090,1128],[4010,1180],[3970,1240],[4000,1242],[4040,1185],[4110,1139],[4170,1122],
    [4250,1126],[4330,1137],[4460,1138],[4515,1105],[4512,1038],[4450,989],[4360,953],
    [4280,931],[4200,922],[4174,917],[4152,906],[4137,894],[4130,880],[4134,856],
    [4138,837],[4128,806],[4143,772],[4152,729],[4166,691],[4195,610],[4220,520]
  ]);
  const parks = [
    [[3760,824],[3877,870],[4025,861],[4034,822],[4011,801],[3945,786],[3890,792]],
    [[4108,931],[4190,949],[4319,968],[4304,991],[4239,978],[4095,951]],
    [[4370,769],[4452,795],[4448,805],[4388,803],[4342,779]],
    [[3931,911],[4003,933],[4065,922],[4062,913],[3993,915]],
    [[4150,897],[4166,892],[4173,896],[4161,903]],
    [[4078,851],[4091,844],[4082,831],[4068,829]],
    [[4119,827],[4114,816],[4113,805],[4119,802],[4126,815]],
    [[4107,810],[4101,826],[4100,838],[4094,831],[4096,817]]
  ].map(shape);
  const districts = [
    ['Staré Město',50.0856,14.4196],['Malá Strana',50.0864,14.4033],
    ['Josefov',50.0902,14.4200],['Hradčany',50.0902,14.3945],
    ['Petřín',50.0832,14.3977],['Nové Město',50.0771,14.4220],
    ['Kampa',50.0847,14.4087],['Letná',50.0958,14.4214],['Smíchov',50.0722,14.4037],
    ['Vinohrady',50.0759,14.4421],['Aéroport de Prague',50.1067,14.2658],
    ['Vltava',50.0873,14.4114],['Vltava',50.0937,14.4288]
  ].map(([label,lat,lng]) => [label,project(lat,lng)]);
  const bridges = [
    [[4071,872],[4095,868],[4136,862]], [[4095,891],[4156,885]],
    [[4159,941],[4173,921]], [[4092,814],[4135,822]], [[4055,786],[4137,791]]
  ].map(shape);
  let roads = [], queued = false, disposed = false;
  map.once('unload', () => { disposed = true; canvas.remove(); });
  function setRoads(rows) {
    roads = rows.map(([name, ...coords]) => {
      const points = [];
      let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity, length = 0;
      for (let i=0; i < coords.length; i+=2) {
        const p = project(coords[i]/1e5,coords[i+1]/1e5);
        if (points.length) length += p.distanceTo(points[points.length-1]);
        left = Math.min(left,p.x); right = Math.max(right,p.x);
        top = Math.min(top,p.y); bottom = Math.max(bottom,p.y);
        points.push(p);
      }
      const main = /most\b|nábřeží|náměstí|třída|Kaprova|Pařížská|Národní|Štěpánská|Nerudova|Újezd|Vodičkova|Karmelitská|Celetná|Na Příkopě/i.test(name);
      return {name,points,left,right,top,bottom,main,length};
    }).sort((a,b) => b.main-a.main || b.length-a.length);
    requestDraw();
  }
  function paint() {
    queued = false;
    if (disposed) return;
    const size = map.getSize(), w = size.x, h = size.y, z = map.getZoom();
    if (!w || !h || !Number.isFinite(z)) return;
    const density = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== w*density || canvas.height !== h*density) {
      canvas.width = w*density; canvas.height = h*density;
      canvas.style.width = w+'px'; canvas.style.height = h+'px';
    }
    const scale = 2 ** (z-Z);
    const center = map.project(map.getCenter(), Z);
    const x = p => (p.x-center.x)*scale+w/2;
    const y = p => (p.y-center.y)*scale+h/2;
    ctx.setTransform(density,0,0,density,0,0);
    ctx.fillStyle = '#ede9df'; ctx.fillRect(0,0,w,h);
    ctx.lineJoin = ctx.lineCap = 'round';
    function trace(points) {
      ctx.moveTo(x(points[0]),y(points[0]));
      for (let i=1;i<points.length;i++) ctx.lineTo(x(points[i]), y(points[i]));
    }
    function fill(points, color) {
      ctx.beginPath(); trace(points); ctx.closePath(); ctx.fillStyle=color; ctx.fill();
    }
    fill(river,'#a4d5e0');
    for (const p of parks) fill(p,'#c7ddbd');
    const onScreen = roads.filter(r => x({x:r.left}) < w+20 && x({x:r.right}) > -20 &&
      y({y:r.top}) < h+20 && y({y:r.bottom}) > -20 && (r.main || z>=13));
    const thick = Math.max(1.35,Math.min(16, 5*scale ** .58));
    for (const main of [false,true]) {
      ctx.beginPath();
      for (const r of onScreen) if (r.main===main) trace(r.points);
      if (main && !roads.length) for (const b of bridges) trace(b);
      ctx.strokeStyle = main?'#d8c99e':'#d7d2c8';
      ctx.lineWidth = thick*(main?1.7:1) + (z>=15?1.8:0.35);
      ctx.stroke();
      ctx.strokeStyle = main?'#fff5ce':'#fffefa';
      ctx.lineWidth = thick*(main?1.7:1);
      ctx.stroke();
    }
    const labels = [], shown = new Set();
    function label(name, cx, cy, angle, district) {
      if (shown.has(name) || cx < 5 || cy < 10 || cx > w-5 || cy > h-12) return;
      ctx.font = district?'bold 13px system-ui':'600 11px system-ui';
      const width = ctx.measureText(name).width+8;
      const dx = Math.abs(Math.cos(angle))*width/2+6, dy = Math.abs(Math.sin(angle))*width/2+9;
      if (cx<dx-3 || cx>w-dx+3 || cy<dy || cy>h-dy) return;
      if (labels.some(s => Math.abs(s.cx-cx)<dx+s.dx && Math.abs(s.cy-cy)<dy+s.dy)) return;
      labels.push({cx,cy,dx,dy}); shown.add(name);
      ctx.save(); ctx.translate(cx,cy); ctx.rotate(angle);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = name==='Vltava'?'#32718b':district?'#456658':'#56554e';
      ctx.strokeStyle = '#fffdf5'; ctx.lineWidth=3.5;
      ctx.strokeText(name,0,0); ctx.fillText(name,0,0); ctx.restore();
    }
    if (z <= 15 || !roads.length) {
      for (const [name,p] of districts) label(name,x(p),y(p),0,true);
    }
    if (z >= 14) for (const r of onScreen) {
      if (shown.has(r.name) || (z<15 && !r.main) || r.length*scale < 25) continue;
      let best = 0, pos;
      for (let i=1; i<r.points.length; i++) {
        const a = r.points[i-1], b = r.points[i];
        const ax=x(a), ay=y(a), bx=x(b), by=y(b);
        const vx=bx-ax, vy=by-ay, len=Math.hypot(vx,vy);
        if (len <= best || Math.max(ax,bx)<0 || Math.min(ax,bx)>w || Math.max(ay,by)<0 || Math.min(ay,by)>h) continue;
        const t = Math.max(.05,Math.min(.95,((w/2-ax)*vx+(h/2-ay)*vy)/(len*len)));
        const px=ax+vx*t, py=ay+vy*t;
        if (px<12 || py<12 || px>w-12 || py>h-12) continue;
        best=len; pos=[px,py,Math.atan2(vy,vx)];
      }
      if (!pos) continue;
      if (pos[2]>Math.PI/2) pos[2]-=Math.PI;
      if (pos[2]<-Math.PI/2) pos[2]+=Math.PI;
      label(r.name,...pos,false);
    }
  }
  function requestDraw() {
    if (!queued) { queued = true; requestAnimationFrame(paint); }
  }
  map.on('move zoom resize load', requestDraw);
  map.whenReady(requestDraw);
  map.attributionControl.addAttribution(credit);
  return {setRoads};
};
