// Run from repository root with @napi-rs/canvas 1.2.1 and ffmpeg on macOS.
// Use --proof for selected frames. No mailbox, browser profile or clipboard access.
const {createCanvas,loadImage,Path2D}=require('@napi-rs/canvas');
const fs=require('node:fs'),os=require('node:os'),{spawn}=require('node:child_process'),{once}=require('node:events');
const dir=fs.mkdtempSync(os.tmpdir()+'/notifier-');
const fps=48,duration=18,canvas=createCanvas(1920,1080),c=canvas.getContext('2d');
const ink='#122346',blue='#185ce4',slate='#536680',white='#ffffff',pale='#edf4ff';
let logo,t;
const clamp=x=>Math.min(1,Math.max(0,x));
function ease(a,d){let x=clamp((t-a)/d);return x*x*x*(10+x*(-15+6*x))}
function spring(a,d){let x=clamp((t-a)/d);return 1-(1-x)**3*Math.cos(5*x)}
function group(x,y,s,alpha,draw){
 if(alpha<=0||s<=0)return;
 c.save();c.translate(x,y);c.scale(s,s);c.globalAlpha*=clamp(alpha);draw();c.restore();
}
function box(x,y,w,h,r,color,stroke,line=1){
 c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=color;c.fill();
 if(stroke){c.strokeStyle=stroke;c.lineWidth=line;c.stroke()}
}
function circle(x,y,r,color){if(r<=0)return;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill()}
function text(str,x,y,size,color=ink,weight=500,align='center'){
 c.font=weight+' '+size+'px "Helvetica Neue", Arial';c.letterSpacing=-size*.032+'px';c.fillStyle=color;
 c.textAlign=align;c.textBaseline='middle';c.fillText(str,x,y)
}
function icon(x,y,w){c.drawImage(logo,x-w/2,y-w/2,w,w)}
function card(x,y,w,h,r){
 c.save();c.shadowColor='#16336130';c.shadowBlur=46;c.shadowOffsetY=21;
 box(x,y,w,h,r,white);c.restore();box(x,y,w,h,r,white,'#d8e3f4',1)
}
function ring(x,y,r,color,line=1){
 if(r<=0)return;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.strokeStyle=color;c.lineWidth=line;c.stroke()
}
function key(x,str,w,press){
 box(x-w/2,-33,w,76,15,'#bacbe5');
 box(x-w/2,-35+press*9,w,67,15,white,'#a8bddd',1.5);
 text(str,x,press*9,30,ink,700)
}
function tick(x,y,scale,prog,col){
 group(x,y,scale,1,()=>{
 c.beginPath();c.moveTo(-26,0);let a=clamp(prog*3),b=clamp((prog-.33)*1.5);
 c.lineTo(-26+17*a,17*a);if(b)c.lineTo(-9+b*37,17-b*37);
 c.strokeStyle=col;c.lineWidth=8;c.lineCap='round';c.lineJoin='round';c.stroke()
 })
}
function cursor(x,y,a){
 group(x,y,1,a,()=>{
 const path=new Path2D('M0 0L4 45L15 34L24 52L33 47L24 30L40 29Z');
 c.strokeStyle=white;c.lineJoin='round';c.lineWidth=6;c.stroke(path);c.fillStyle='#121c31';c.fill(path)
 })
}
function render(time){
 t=time;c.resetTransform();c.scale(1.5,1.5);c.fillStyle=pale;c.fillRect(0,0,1280,720);
 const wide=ease(1.68,.95),setting=ease(2,.8)-ease(5.48,.74),arrive=spring(6.02,1.1),away=ease(9.48,.58);
 const paste=ease(10.12,.3),ok=ease(11.65,.54),end=ease(13.05,.95);
 for(let j=0;j<5;j++)ring(640,360,182+126*j+t*6,'#d7e6fc',1.2);
 const cx=640-310*setting-252*(ease(5.48,.74)-ease(9.4,.9)),cy=403+25*setting+33*ease(9.42,.65);
 const z=1.75-.85*wide-.12*setting+.21*ease(9.45,.85);
 group(cx,cy,z,1,()=>{
 group(0,0,1,wide,()=>{
 card(-332,-217,664,421,28);
 box(-331,-216,662,67,[27,27,0,0],'#f7faff');
 ['#fe786f','#fac54a','#52c877'].forEach((v,i)=>circle(-298+i*21,-183,7,v));
 box(-214,-201,440,36,18,'#e5edfa');text('northwind.example',-3,-182,18,slate);
 icon(272,-183,32);if(arrive>0)circle(285,-194,6*arrive,'#eb4335');
 });
 group(0,0,1,1-ok,()=>{
 group(0,0,1,wide,()=>{
 text('Northwind',0,-101,23,blue,700);text('Enter your sign-in code',0,-58,32,ink,700);
 box(-222,101,444,63,30,paste?blue:'#e5ecf7');text('Verify',0,133,23,paste?white:slate,700)
 });
 for(let i=0;i<6;i++){
 let pop=spring(.04+i*.068,.65),digit=spring(10.12+i*.038,.46),x=(i-2.5)*76;
 group(x,20+60*(1-pop)-6*Math.sin(digit*Math.PI),.72+.28*pop,pop,()=>{
 let active=i===0&&!digit;
 box(-32,-42,64,84,13,white,active||digit?blue:'#b2c6e2',active?3:1.7);
 if(digit)group(0,0,digit,digit,()=>text('083416'[i],0,3,42,ink,700));
 else if(active)box(-1.5,-19,3,38,1.5,'rgba(24,92,228,'+(.55+.45*Math.cos(t*8))+')');
 else circle(0,0,4,'#cbdaef')
 })
 }
 });
 group(0,-18,spring(11.7,.72),ok,()=>{
 circle(0,0,61,'#dcf7e9');tick(0,0,1.18,ease(11.94,.38),'#0b8f59');text('Signed in',0,110,40,ink,700)
 })
 });
 group(640,231+30*(1-ease(0,.55)),1,1-wide,()=>text('Waiting for a code?',0,0,80,ink,700));
 group(640,93,1,wide-ease(5.38,.56),()=>text('Turn on Auto-copy.',0,0,65,ink,700));
 group(925,362+90*(1-setting),.92+.08*setting,setting,()=>{
 card(-308,-143,616,286,31);icon(-254,-94,46);text('Gmail Notifier',-217,-92,26,ink,700,'left');
 text('Settings  ›  Codes & privacy',-271,-33,23,slate,500,'left');
 box(-279,3,558,98,19,'#edf4ff');
 text('Auto-copy OTP to clipboard',-254,52,28,ink,600,'left');
 const on=ease(3.82,.27);
 box(167,29,87,46,23,on>.35?blue:'#8898b1');circle(190+41*on,52,18,white);
 const pulse=ease(3.82,.65);ring(235,52,60*pulse,'rgba(34,100,237,'+(1-pulse)+')',2);
 });
 const move=ease(2.95,.88);
 cursor(1240-102*move,620-201*move+Math.sin(Math.PI*move)*-36,ease(2.89,.28)-ease(4.46,.38));
 group(640,641,1,setting,()=>text('Off by default. Replaces what you last copied.',0,0,26,slate));
 group(640,91,1,ease(5.86,.65)-ease(9.34,.48),()=>text('Code received. Already copied.',0,0,59,ink,700));
 group(932+640*(1-arrive+away),391-12*ease(7,.8),1,1-away,()=>{
 card(-288,-120,576,240,32);icon(-241,-76,40);text('Gmail Notifier',-208,-75,22,slate,600,'left');text('now',231,-76,19,slate);
 circle(-228,2,34,'#dbe8ff');text('NO',-228,4,22,blue,700);
 text('Verification Code · Northwind',-176,-16,26,ink,700,'left');
 text('A verification code is available',-176,21,21,slate,500,'left');
 const hi=spring(6.82,.67);
 const ripple=ease(6.8,.95);
 ring(176,20,110*ripple,'rgba(7,161,116,'+(.55*(1-ripple))+')',3);
 group(174,20,1+.19*Math.sin(Math.PI*hi),1,()=>{
 box(-66,-19,134,40,20,'#d8f6e9');text('Copied',-11,1,21,'#107450',700);tick(41,2,.31,1,'#107450')
 });
 box(-251,69,503,1,0,'#dbe4f1');text('Copy Code',-133,94,20,blue,600);text('Open',123,94,20,blue,600)
 });
 group(640,618,1,ease(7,.45)-ease(9.35,.41),()=>text('Your code stays hidden in the alert.',0,0,29,slate));
 group(640,62,1,ease(9.44,.47)-ease(11.65,.42),()=>text('Just paste.',0,0,66,ink,700));
 group(640,205-60*ease(9.41,.56),.83,ease(9.4,.49)-ease(10.85,.36),()=>{
 let k=ease(10.02,.11)-ease(10.18,.19);key(-220,'Ctrl',103,k);key(-115,'V',78,k);text('or',-3,1,26,slate);key(130,'Command',181,k);key(276,'V',78,k)
 });
 let go=ease(10.56,.63);cursor(1102-416*go,661-76*go-49*Math.sin(Math.PI*go),ease(10.55,.19)-ease(11.48,.25));
 let click=ease(11.21,.42);ring(686,585,64*click,'rgba(163,210,255,'+(1-click)+')',4);
 group(640,95,1,ok,()=>text('Same tab. You’re in.',0,0,59,ink,700));
 circle(640,383,830*end,blue);circle(640,383,820*ease(13.24,1),white);
 const brand=spring(13.56,.94),lock=ease(14.13,.66);
 group(640-225*lock,348-118*lock,brand*(1-.52*lock),1,()=>icon(0,0,230));
 group(700,232,1,ease(14.62,.33),()=>text('Gmail Notifier',0,0,60,ink,700));
 group(640,378+40*(1-ease(14.72,.55)),1,ease(14.72,.55),()=>text('Your code, ready to paste.',0,0,77,blue,700));
 group(640,494,1,ease(15.1,.5),()=>text('Settings  ›  Codes & privacy  ›  Auto-copy OTP to clipboard',0,0,30,ink,500));
 group(640,636,1,ease(15.26,.48),()=>text('Optional in Chrome   ·   Replaces your previous clipboard contents',0,0,23,slate));
}
// Original non-musical switch, key, swipe and confirmation effects.
function foley(){
 const rate=48000,samples=new Float32Array(rate*duration);
 let seed=83;
 function sound(at,len,f,volume,air=false){
 let low=0;
 for(let i=0;i<rate*len;i++){
 const u=i/(rate*len);
 seed=seed*16807%2147483647;
 low+=((seed/1073741824-1)-low)*.22;
 const env=air?Math.sin(Math.PI*u)**2:Math.min(1,120*u)*Math.exp(-6*u);
 samples[Math.floor(at*rate)+i]+=volume*env*(air?low:Math.sin(2*Math.PI*f*(1-.23*u)*i/rate)+low*.4)
 }}
 for(let i=0;i<6;i++)sound(.16+i*.068,.1,370,.11);
 for(let a of [1.8,5.45,9.37,13.14])sound(a,.65,0,.16,true);
 for(let a of [3.82,10.08,10.21,11.22]){sound(a,.09,185,.32);sound(a+.025,.05,940,.15)}
 sound(6.24,.25,524,.18);sound(6.91,.19,880,.12);sound(11.95,.4,620,.18);sound(13.8,.32,130,.24);
 fs.writeFileSync(dir+'/effects.f32',Buffer.from(samples.buffer))
}
(async()=>{
 logo=await loadImage(Buffer.from(fs.readFileSync('icons/mail.svg','utf8').replace('<svg ','<svg width="500" height="500" ')));
 if(process.argv.includes('--proof')){
 const sheet=createCanvas(1440,810),ctx=sheet.getContext('2d');
 [1.2,3.9,5.95,6.4,7.9,9.98,10.81,12.64,16].forEach((v,i)=>{render(v);ctx.drawImage(canvas,i%3*480,Math.floor(i/3)*270,480,270)});
 fs.writeFileSync(dir+'/proof.png',sheet.toBuffer('image/png'));console.log(dir);return
 }
 foley();
 const ff=spawn('ffmpeg',['-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgba','-s','1920x1080','-r',String(fps),'-i','pipe:0','-f','f32le','-ar','48000','-ac','1','-i',dir+'/effects.f32','-c:v','libx264','-threads','4','-crf','16','-preset','veryfast','-pix_fmt','yuv420p','-c:a','aac','-b:a','128k','-movflags','+faststart',dir+'/ad.mp4'],{stdio:['pipe','ignore','inherit']});
 for(let i=0;i<fps*duration;i++){
 render(i/fps);
 if(!ff.stdin.write(canvas.data()))await once(ff.stdin,'drain');
 }
 ff.stdin.end();if((await once(ff,'close'))[0])throw Error('encode failed');
 fs.copyFileSync(dir+'/ad.mp4','store-assets/gmail-notifier-demo.mp4');
 fs.copyFileSync(dir+'/ad.mp4','docs/gmail-notifier-demo.mp4');
 require('node:child_process').execFileSync('ffmpeg',['-v','error','-ss','7.9','-i',dir+'/ad.mp4','-vf','scale=960:540','-frames:v','1','-y','docs/auto-copy.jpg']);
 console.log(dir);
})()
