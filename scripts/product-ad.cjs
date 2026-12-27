// Run from repository root with @napi-rs/canvas 1.2.1 and ffmpeg on macOS.
// Use --proof for selected frames. No mailbox, browser profile or clipboard access.
const {createCanvas,loadImage,Path2D}=require('@napi-rs/canvas');
const fs=require('node:fs'),os=require('node:os'),{spawn}=require('node:child_process'),{once}=require('node:events');
const dir=fs.mkdtempSync(os.tmpdir()+'/notifier-');
// Timings and storyboard are documented in ../store-assets/ad-script.md.
const fps=48,duration=54,canvas=createCanvas(1920,1080),c=canvas.getContext('2d');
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
// Real extension formatting and image generation, with fictional mail and simulated delivery.
const samples = [
 ['otp','Northwind','Your sign-in code','Your OTP is 083416.'],
 ['calendar','Studio North','Invitation: Design review','Tomorrow at 10 AM'],
 ['travel','Atlas Air','Your flight is confirmed','Your trip to Lisbon'],
 ['delivery','Parcel Post','Your package is out for delivery','Expected by 5 PM'],
 ['otp','Northwind','Your sign-in code','Your OTP is 083416.','copied'],
 ['default','Maya Chen','Friday design review','Can we move the review to tomorrow?','private'],
 ['default','Maya Chen','Friday design review','Can we move the review to tomorrow?']
];
const banners={};
async function loadBadges(){
 const {createSmartBadgeUrl,createSenderAvatarUrl}=await import('../lib/avatar.js');
 const {buildEmailNotificationOptions}=await import('../lib/notification.js');
 globalThis.Path2D=Path2D;
 globalThis.OffscreenCanvas=class {
  constructor(w,h){this.canvas=createCanvas(w,h)}
  getContext(){return this.canvas.getContext('2d')}
  async convertToBlob(){return new Blob([this.canvas.toBuffer('image/png')])}
 };
 // The Chrome app icon is part of the simulated macOS notification, not the extension.
 require('node:child_process').execFileSync('sips',['-s','format','png','-Z','192',
  '/Applications/Google Chrome.app/Contents/Resources/app.icns','--out',dir+'/chrome.png']);
 shots.chrome=await loadImage(dir+'/chrome.png');
 for(const [kind,authorName,title,summary,scene=kind] of samples){
  const opts=buildEmailNotificationOptions({authorName,title,summary},'',false,{
   copiedOk:scene==='copied',senderOnlyBanner:scene==='private',showOtpInBanner:true,apiConnected:kind==='default'
  });
  if(opts.kind!==kind)throw Error('Unexpected classification for '+title);
  const url=['otp','default'].includes(kind)
   ? await createSenderAvatarUrl(authorName,authorName.split(' ')[0].toLowerCase()+'@example.invalid')
   : await createSmartBadgeUrl(kind);
  if(!url)throw Error('Missing artwork for '+kind);
  banners[scene]={...opts,art:await loadImage(url)};
 }
}
async function loadDockIcons(){
 const resources='/Contents/Resources/';
 const paths={
   gmail:os.homedir()+'/Applications/Chrome Apps.localized/Gmail.app'+resources+'app.icns',
   finder:'/System/Library/CoreServices/Finder.app'+resources+'Finder.icns',
   notes:'/System/Applications/Notes.app'+resources+'AppIcon.icns',
   messages:'/System/Applications/Messages.app'+resources+'AppIcon.icns'
 };
 for(const [name,path] of Object.entries(paths)){
   const out=dir+'/'+name+'.png';
   require('node:child_process').execFileSync('sips',['-s','format','png','-Z','256',path,'--out',out]);
   shots[name]=await loadImage(out);
 }
}
function dock(unread,pulse=0){
 const glass=c.createLinearGradient(0,-84,0,84);
 glass.addColorStop(0,'#ffffffcc');glass.addColorStop(1,'#ced9edbf');
 c.save();c.shadowColor='#25376432';c.shadowBlur=30;c.shadowOffsetY=12;
 box(-395,-83,790,166,44,glass,'#ffffffee',2);c.restore();
 for(const [i,name] of ['finder','chrome','gmail','messages','notes'].entries()){
   const x=(i-2)*152,s=name==='gmail'?148:142;
   c.drawImage(shots[name],x-s/2,-8-s/2,s,s);
   if(i<3)circle(x,66,4.2,'#34363c');
 }
 group(53,-58,1+.12*pulse,1,()=>{
   circle(0,0,26,'#ff383c');
   text(String(unread),0,0,32,white,600);
 });
}
function storeShots(){
 canvas.width=1280;canvas.height=800;
 function base(dark,heading,lines){
   c.resetTransform();c.fillStyle=dark?'#172336':'#eff4fb';c.fillRect(0,0,1280,800);
   const fg=dark?white:'#17263d';
   icon(105,147,60);text('Heads Up for Gmail',151,147,28,fg,700,'left');
   heading.forEach((v,i)=>text(v,76,253+i*72,67,fg,700,'left'));
   lines.forEach((v,i)=>text(v,78,420+i*37,27,dark?'#c6d4eb':'#435470',500,'left'));
 }
 function write(name){
   // Chrome Web Store accepts RGB screenshots without an alpha channel.
   require('node:child_process').execFileSync('ffmpeg',['-v','error','-y','-i','pipe:0','-pix_fmt','rgb24','-frames:v','1','store-assets/'+name+'.png'],{input:canvas.toBuffer('image/png')});
 }
 base(true,['Auto-copy on.','Just paste.'],['Turn on Auto-copy for sign-in codes.','When you see Copied ✓, paste the','code where you requested it.']);
 text('Off by default. Replaces your clipboard.',78,620,22,'#bdcfe6',500,'left');
 group(917,234,.98,1,()=>banner('copied'));
 card(638,344,558,268,28);
 text('Enter your sign-in code',917,403,31,ink,700);
 for(const [i,digit] of [...'083416'].entries()){
   const x=917+(i-2.5)*78;box(x-33,453,66,88,14,pale,'#c8dafc',2);
   text(digit,x,497,43,blue,600);
 }
 text('Simulated alert and sign-in page',917,668,20,'#c6d4eb');
 write('02-codes');
 base(false,['Two inboxes.','One toolbar.'],['See all 7 unread messages in Chrome.','The Gmail app badge shows 5 for','the open inbox, alex@example.com.']);
 group(335,616,.66,1,()=>dock(5));
 text('Illustrated Dock · Requires an open, installed Gmail app',77,723,19,slate,500,'left');
 popup('multi',950,400,482,1);
 write('03-accounts');
 base(false,['New mail.','Your rules.'],['Choose which messages interrupt you.','Get alerts for codes only, hide details','or snooze notifications.']);
 group(348,606,.93,1,()=>banner('delivery'));
 text('Simulated alert · Appearance varies by device',78,720,19,slate,500,'left');
 popup('controls',950,400,450,1);
 write('05-alerts');
}

function banner(kind,showOptions=false){
 const item=banners[kind];
 c.save();
 c.shadowColor='#00142a38';c.shadowBlur=27;c.shadowOffsetY=9;
 box(-289,-74,578,148,32,'#f7f9fff5');
 c.restore();
 box(-289,-74,578,148,32,'#ffffff36','#ffffff',1.3);
 c.drawImage(shots.chrome,-277,-42,84,84);
 text('Heads Up for Gmail',-181,-35,22,ink,700,'left');
 text(item.title,-181,-1,23,ink,700,'left');
 // Only the first preview line fits this compact banner.
 text(item.message.split('\n')[0],-181,33,21,'#273446',500,'left');
 if(!showOptions)c.drawImage(item.art,205,-30,60,60);
 else {
  box(161,10,111,42,21,'#e0e6f0');
  text('Options',216,32,20,ink,600);
 }
}
function opening(){
 const exit=ease(13.42,.58),app=ease(10.38,.55),expand=ease(6.4,.83);
 group(640,360,1+exit*.08,1-exit,()=>{
  c.translate(-640,-360);
  group(92,85,1,1,()=>{icon(0,0,50);text('Heads Up for Gmail',38,1,28,ink,700,'left')});
  const show=ease(0,.56)-ease(3.05,.41);
  group(72,247+30*(1-show),1,show,()=>{
   text('New mail.',0,0,73,ink,700,'left');
   text('Same tab.',0,82,73,blue,700,'left');
   text('Get Gmail alerts while you work.',0,158,29,slate,500,'left');
  });
  group(640,668,1,1-expand,()=>text('Simulated alerts  ·  Appearance varies by device',0,0,20,slate));
  const quick=ease(3.29,.43)-ease(6.61,.46);
  group(72,224+24*(1-quick),1,quick,()=>{
   text('Faster alerts',0,0,68,ink,700,'left');text('with Instant Push.',0,80,64,blue,700,'left');
   text('Get updates with Gmail tabs closed.',0,158,28,ink,500,'left');
   text('Optional · Requires relay setup',0,201,26,slate,500,'left');
  });
  const times=[.18,1.63,3.16,4.66];
  times.forEach((time,i)=>{
   const enter=spring(time,.92);
   const stack=times.slice(i+1).reduce((sum,a)=>sum+ease(a,.48),0);
   const leave=ease(6.31+.09*i,.55);
   group(937+(1-enter)*670+leave*640,191+stack*163,.99-stack*.03,enter*(1-leave)*(1-ease(times[i+3]??99,.35)),()=>{
    banner(i===0?'copied':samples[i][0]);
   });
  });
  const arrival=spring(.64,.6),count=ease(7.97,.42);
  group(332+308*expand,551-195*expand,1+.58*expand,ease(.13,.55)*(1-app),()=>{
   card(-259,-52,518,104,23);
   box(-233,-31,283,62,31,'#eaf0fa');
   text('studio.example',-198,1,21,slate,500,'left');
   icon(112,0,60);
   const dot=arrival*(1-count);
   circle(132,-20,14*dot,white);circle(132,-20,10*dot,'#ea4335');
   group(133,18,spring(8.06,.55),count,()=>{
    box(-19,-17,38,34,8,'#d93025',white,3);text('4',0,1,25,white,700)
   });
   for(const j of [-1,0,1])circle(218,j*12,3.5,slate);
   box(173,-25,2,50,1,'#dbe4f1')
  });
  group(640,175,1,expand,()=>text('Unread at a glance.',0,0,64,ink,700));
  group(640,527,1,expand*(1-app),()=>{
    text('Red Dot',-160,0,32,count>.5?slate:blue,700);
    text('or',-44,0,26,slate);text('Unread Count',114,0,32,count>.5?blue:slate,700);
    box(-220+237*count,29,120+76*count,4,2,blue);
    text('Settings  ›  Appearance  ›  Toolbar indicator',0,94,25,slate)
  });
  const hover=ease(8.22,.65);
  cursor(1090-254*hover,454-124*hover,ease(8.22,.25)-ease(10.1,.28));
  group(931,266-10*ease(8.85,.25),1,ease(8.85,.25)-ease(10.1,.28),()=>{
    box(-187,-49,374,98,14,ink);
    text('Heads Up for Gmail — 4 unread',0,-24,21,white,700);
    text('alex@example.com: 3',0,4,18,white);
    text('work@example.com: 1',0,28,18,white)
  });
  group(640,353+35*(1-app),1,app,()=>{
    const switchAccount=ease(11.88,.38);
    dock(switchAccount<.5?3:1,Math.sin(switchAccount*Math.PI));
    text(switchAccount<.5?'alex@example.com':'work@example.com',0,140,32,blue,600);
    text('The Gmail app badge follows your active inbox.',0,204,32,ink,600);
    text('Illustration · Keep the installed app open on supported desktops.',0,262,22,slate);
  });
 });
}
function render(time){
 t=time;c.resetTransform();c.scale(1.5,1.5);c.fillStyle=pale;c.fillRect(0,0,1280,720);
 const wash=c.createLinearGradient(0,0,1280,720);
 wash.addColorStop(0,'#f4f8ff');wash.addColorStop(.56,'#eaf3ff');wash.addColorStop(1,'#e9e5ff');
 c.fillStyle=wash;c.fillRect(0,0,1280,720);
 if(time<14){opening();return}
 t=time-14;
 const wide=ease(1.68,.95),setting=ease(2,.8)-ease(5.48,.74),arrive=spring(6.02,1.1),away=ease(9.48,.58);
 const paste=ease(10.12,.3),ok=ease(11.65,.54);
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
 card(-308,-143,616,286,31);icon(-254,-94,46);text('Heads Up for Gmail',-217,-92,26,ink,700,'left');
 text('Settings  ›  Codes & privacy',-271,-33,23,slate,500,'left');
 box(-279,3,558,98,19,'#edf4ff');
 text('Auto-copy OTP to clipboard',-254,52,28,ink,600,'left');
 const on=ease(3.82,.27);
 box(167,29,87,46,23,on>.35?blue:'#8898b1');circle(190+41*on,52,18,white);
 const pulse=ease(3.82,.65);ring(235,52,60*pulse,'rgba(34,100,237,'+(1-pulse)+')',2);
 });
 group(640,93,1,1-ease(1.45,.53),()=>{icon(-145,0,43);text('Heads Up for Gmail',29,0,29,ink,700)});
 const move=ease(2.95,.88);
 cursor(1240-102*move,620-201*move+Math.sin(Math.PI*move)*-36,ease(2.89,.28)-ease(4.46,.38));
 group(640,641,1,setting,()=>text('Off by default. Replaces what you last copied.',0,0,26,slate));
 group(640,91,1,ease(5.86,.65)-ease(9.34,.48),()=>text('Code received. Already copied.',0,0,59,ink,700));
 group(932+640*(1-arrive+away),391-12*ease(7,.8),1,1-away,()=>{
 banner('copied');
 });
 group(640,618,1,ease(7,.45)-ease(9.35,.41),()=>text('Prefer to type it? Read the digits in the alert.',0,0,29,slate));
 group(640,62,1,ease(9.44,.47)-ease(11.65,.42),()=>text('Just paste.',0,0,66,ink,700));
 group(640,205-60*ease(9.41,.56),.83,ease(9.4,.49)-ease(10.85,.36),()=>{
 let k=ease(10.02,.11)-ease(10.18,.19);key(-220,'Ctrl',103,k);key(-115,'V',78,k);text('or',-3,1,26,slate);key(130,'Command',181,k);key(276,'V',78,k)
 });
 let go=ease(10.56,.63);cursor(1102-416*go,661-76*go-49*Math.sin(Math.PI*go),ease(10.55,.19)-ease(11.48,.25));
 let click=ease(11.21,.42);ring(686,585,64*click,'rgba(163,210,255,'+(1-click)+')',4);
 group(640,95,1,ok,()=>text('Same tab. You’re in.',0,0,59,ink,700));
 tour();
}
const shots={};
function popup(name,x,y,width,alpha,paint){
 const img=shots[name],h=280*img.height/img.width;
 group(x,y,width/280,alpha,()=>{
  c.translate(-140,-h/2);
  card(0,0,280,h,13);box(0,0,280,h,13,white);c.clip();
  c.drawImage(img,0,0,280,h);
  if(paint)paint();
 });
}
function caption(a,b,first,second,detail,reverse=false){
 const p=ease(a,.55),q=ease(b-.45,.45);
 group(reverse?710:84,273+40*(1-p)-24*q,1,p-q,()=>{
  text(first,0,0,64,ink,700,'left');text(second,0,74,64,blue,700,'left');
  detail.forEach((line,i)=>text(line,0,161+i*37,27,slate,500,'left'));
 });
}
function focusBox(x,y,w,h,start,stop){
 const a=ease(start,.33)-ease(stop-.33,.33);
 group(x+w/2,y+h/2,1+.12*(1-a),a,()=>box(-w/2,-h/2,w,h,10,'#155bea08',blue,1.6))
}
function tour(){
 const start=ease(12.95,.75),flip=ease(19.82,.86),finish=ease(35,.82);
 circle(640,383,815*start,blue);circle(640,383,815*ease(13.09,.83),'#f5f9ff');
 if(t<13.32)return;
 group(91,94,1,ease(13.6,.56)-flip,()=>{
   icon(17,0,45);text('Heads Up for Gmail',53,2,25,ink,700,'left')
 });
 const intro=spring(13.44,1.09),filter=ease(17.18,.57),preview=ease(22.56,.72);
 const x=938+620*(1-intro)-586*flip;
 caption(13.58,17.33,'Two inboxes.','One envelope.',['Switch accounts, group replies','or filter by Important.']);
 popup('multi',x,365,414,intro-filter,()=>{
   focusBox(47,77,226,21,14.26,16.53);
   focusBox(58,45,70,27,16.59,17.3);
 });
 const move=ease(15.74,1.38);
 cursor(1140-270*move,335-190*move-58*Math.sin(move*Math.PI),ease(15.65,.26)-ease(17.24,.36));
 caption(17.33,20.19,'Missed a code?','Find it here.',['Click the digits or use your','copy shortcut. Watch the timer.']);
 popup('codes',x,365,470,filter-flip,()=>{
   focusBox(44,106,76,29,17.93,19.7);
   const press=ease(19.14,.18);
   group(82,120,1,press,()=>{box(-36,-11,72,22,11,'#e6f4ea');text('Copied ✓',0,1,10,'#146c43',700)})
 });
 let copyMove=ease(18.22,.91);
 cursor(1100-252*copyMove,490-117*copyMove,ease(18.15,.26)-ease(19.28,.39));
 caption(20.31,23.15,'Read a preview.','Keep your tab.',['Connect Gmail to read and','manage mail from the popup.'],true);
 popup('actions',x,365,434,flip-preview,()=>{
   focusBox(44,205,212,41,20.84,22.61)
 });
 const slide=spring(22.67,.92),archive=ease(25.1,.54);
 caption(23,25.83,'Done with it?','Archive it.',['Mark as read or archive from an alert.','Available actions vary by device.'],true);
 const menu=ease(24.02,.18),hover=ease(23.4,.55);
 group(351-730*(1-slide+archive),316,1.04,slide-archive,()=>{
   banner('default',hover>.55);
   group(134,139,1,menu,()=>{
    card(-131,-56,262,112,18);
    box(-124,1,248,47,11,t>24.67?blue:white);
    text(banners.default.buttons[0].title,-105,-25,22,ink,500,'left');
    text(banners.default.buttons[1].title,-105,25,22,t>24.67?white:ink,500,'left');
   });
 });
 const choose=ease(24.2,.61);
 cursor(664-90*hover-113*choose,504-153*hover+132*choose,ease(23.3,.32)-ease(25.01,.37));
 const arrive=spring(25.54,1.04),zoom=ease(26.55,.72),on=ease(27.46,.23);
 caption(25.76,29.4,'Less noise.','Just codes.',['Mute a sender, snooze alerts','or hear only about codes.'],true);
 group(350,360,1,arrive-ease(28.9,.5),()=>{
  box(-302,-327,604,654,30,'#f5f9ff');c.clip();
  popup('controls',-650*(1-arrive),0,432+166*zoom,1,()=>{
    focusBox(12,224,257,30,26.42,29.5);
    if(on){
      box(237,232,26,14,7,blue);circle(244+11*on,239,5,white);
      box(175,171,65,16,5,'#f1f4f9');text('Custom',177,179,9,ink,500,'left')
    }
  })
 });
 let press=ease(26.88,.61);cursor(385+201*press,551-124*press,ease(26.8,.3)-ease(27.83,.5));
 const privacy=ease(29.12,.55)-ease(31.94,.46);
 caption(29.12,32.4,'Sharing','your screen?',['Use Sender only to hide','subjects and codes in alerts.']);
 group(937+520*(1-privacy),359,1,privacy,()=>banner('private'));
 const trust=ease(32.13,.51)-ease(34.86,.48);
 group(640,350+25*(1-trust),1,trust,()=>{
   text('Open source.',0,-82,76,blue,700);
   text('Email classification runs on your device.',0,10,39,ink,600);
   text('Read the code on GitHub  ·  MIT license',0,93,28,slate,500);
 });
 circle(640,360,796*finish,blue);circle(640,360,797*ease(35.18,.94),white);
 const brand=spring(35.46,.92),lock=ease(36.03,.64);
 group(640-316*lock,348-121*lock,brand*(1-.52*lock),1,()=>icon(0,0,230));
 group(700,230,1,ease(36.48,.36),()=>text('Heads Up for Gmail',0,0,60,ink,700));
 group(640,368+35*(1-ease(36.64,.53)),1,ease(36.64,.53),()=>text('Your inbox, without switching tabs.',0,0,62,blue,700));
 group(640,485,1,ease(36.94,.5),()=>text('Pin the blue envelope in Chrome.',0,0,34,ink,500));
 group(640,633,1,ease(37.13,.44),()=>text('Auto-copy and Gmail Actions are optional. Alert timing and controls vary.',0,0,22,slate));
}
// Original non-musical switch, key, swipe and confirmation effects.
function foley(){
 const rate=48000,samples=new Float32Array(rate*duration);
 let seed=83;
 function sound(at,len,f,volume,air=false){
 at+=14;
 let low=0;
 for(let i=0;i<rate*len;i++){
 const u=i/(rate*len);
 seed=seed*16807%2147483647;
 low+=((seed/1073741824-1)-low)*.22;
 const env=air?Math.sin(Math.PI*u)**2:Math.min(1,120*u)*Math.exp(-6*u);
 samples[Math.floor(at*rate)+i]+=volume*env*(air?low:Math.sin(2*Math.PI*f*(1-.23*u)*i/rate)+low*.4)
 }}
 for(const a of [.44,1.89,3.42,4.92])sound(a-14,.23,524,.145);
 sound(-7.6,.65,0,.16,true);sound(-5.9,.1,210,.31);sound(-3.62,.45,0,.13,true);sound(-.6,.59,0,.16,true);
 for(let i=0;i<6;i++)sound(.16+i*.068,.1,370,.11);
 for(let a of [1.8,5.45,9.37,13.14,17.14,19.92,22.59,25.11,29.1,32.13,35.1])sound(a,.65,0,.16,true);
 for(let a of [3.82,10.08,10.21,11.22,17.17,19.14,24.91,27.49]){sound(a,.09,185,.32);sound(a+.025,.05,940,.15)}
 sound(6.24,.25,524,.18);sound(6.91,.19,880,.12);sound(11.95,.4,620,.18);sound(13.8,.32,130,.24);sound(22.89,.25,524,.16);sound(35.75,.34,170,.23);
 fs.writeFileSync(dir+'/effects.f32',Buffer.from(samples.buffer))
}
(async()=>{
 await loadBadges();
 await loadDockIcons();
 for(const key of ['multi','codes','actions','controls'])shots[key]=await loadImage('scripts/ad/'+key+'.png');
 logo=await loadImage(Buffer.from(fs.readFileSync('icons/mail.svg','utf8').replace('<svg ','<svg width="500" height="500" ')));
 if(process.argv.includes('--store')){storeShots();return}
 if(process.argv.includes('--proof')){
 const sheet=createCanvas(1440,1620),ctx=sheet.getContext('2d');
 [1,3,5.8,7.68,9.65,12.9,15,18.5,22.3,24.4,29.9,32.1,35.6,38.8,42.2,44.9,47.6,53].forEach((v,i)=>{render(v);ctx.drawImage(canvas,i%3*480,Math.floor(i/3)*270,480,270)});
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
 require('node:child_process').execFileSync('ffmpeg',['-v','error','-ss','2.85','-i',dir+'/ad.mp4','-vf','scale=960:540','-frames:v','1','-y','docs/auto-copy.jpg']);
 console.log(dir);
})()
