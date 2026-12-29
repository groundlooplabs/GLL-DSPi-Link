/*
 * The console page for one DSPi: playback, presets, EQ and crossovers, routing,
 * levels, effects and settings, on a phone or a wide screen. It draws from
 * `dev.state` and changes it through `dev`, either a LiveDevice (live.js) or
 * the SimDevice below, which the demo uses.
 *
 * Sections: 1 facts, 2 state, 3 simulated device, 4 filter maths, then
 * mountConsole() with 5 plumbing, 6 form pieces, 7 pages, 8 curves,
 * 9 actions and 10 events.
 */

import {UNITS,actsFor,irName} from "./controls.js";
import {ICON,cabinets,filterIcon,sourceIcon,speakerIcon} from "./icons.js";

/* ---------- 1. Board facts. This is DSPi_MainBoard_ESP32. ---------- */
const BOARD={name:'RP2354B main board',slots:[36,37,38,39],
  free:[5,6,9,10,16,17,18,19,20,21,22,23,26,27,30],adc:[44,45,46,47],
  wired:{3:'DAC mute',4:'S/PDIF input',12:'control link',13:'control link',32:'I2S input',34:'I2S clock',35:'I2S clock',36:'DAC',37:'DAC',38:'DAC',39:'DAC'}};
/* A demo board's inputs: DSPi source number, name, and 1 for one that is switched off. A real one lists its own. */
const INPUTS=[[0,'USB'],[1,'S/PDIF'],[2,'I2S',1]];
/* Inputs that can be switched off: their pins are free for something else until then. */
const SWITCHED=[1,2];
const TYPES={pk:'Peak',ls:'Low shelf',hs:'High shelf',lp:'Low-pass',hp:'High-pass',no:'Notch',ls1:'Low shelf, gentle',hs1:'High shelf, gentle',lp1:'Low-pass, gentle',hp1:'High-pass, gentle',ap:'All-pass',ap1:'All-pass, gentle',lt:'Linkwitz transform'};
const GAINED=/^(pk|[lh]s1?)$/,HASQ=/^(pk|ls|hs|lp|hp|no|ap|lt)$/;
const FAM={off:'Off',lr:'Linkwitz-Riley',bw:'Butterworth',be:'Bessel'};
const ORD={lr:[2,4,6,8],bw:[1,2,3,4,5,6,7,8],be:[2,4,6,8]};
const BANDS=10,MAXC=16,MAXM=8,MAXS=8,FS=48000;

/* ---------- 1b. Effects. Ranges and defaults are those of DSPi 1.1.7-beta4 (pages DYN and FX).
   A parameter is [key, label, 'n', min, max, step, unit, default] or [key, label, 's', options, default]
   or [key, label, 'b', default]. An optional last function says when to show it. ---------- */
const TUBES=[["12AX7",10,3,40,15],["5751",8,3,35,12],["12AT7",5,2,55,10],["12AY7",7,4,25,15],["12AU7",5,5,20,8],["6SN7",7,6,15,10],["6SL7",10,3,30,15],["6DJ8",3,2,60,5],["EF86",2,0,75,12],["6SJ7",3,1,65,15],["EL84",0,0,50,25],["EL34",0,0,60,30],["6L6",0,0,55,18],["6V6",0,0,35,30],["KT88",0,0,45,10],["300B",12,6,10,12]];
const FX={
 tone:{n:'Tone',d:'Overall balance of the sound',m:'o',on:true,p:[['bass','Bass','n',-12,12,.5,'dB',0],['treble','Treble','n',-12,12,.5,'dB',0],['tilt','Tilt','n',-12,12,.5,'dB',0]]},
 loud:{n:'Loudness',d:'Fuller sound at low volume',m:'o',p:[['amt','Amount','n',0,200,1,'%',100],['ref','Reference level','n',40,100,1,'dB',87],['treb','Lift treble too','b',true]]},
 lev:{n:'Volume leveller',d:'Evens out quiet and loud',p:[['amt','Amount','n',0,100,1,'%',50],['speed','Speed','s',['Slow','Medium','Fast'],0],['max','Most it can add','n',0,35,.5,'dB',15],['gate','Ignore below','n',-96,0,1,'dB',-96],['look','Look ahead','b',true]]},
 sub:{n:'Subharmonic synth',d:'Adds notes an octave lower',m:'o',w:'Start low. This can push woofers and subwoofers very hard.',p:[['low','24 to 36 Hz','n',-30,12,.5,'dB',0],['high','36 to 56 Hz','n',-30,12,.5,'dB',0],['top','56 to 80 Hz','n',-30,12,.5,'dB',-30],['boost','Bass boost at 70 Hz','n',0,6,.5,'dB',0],['sel','React to','s',['Everything','Drums and hits','Held notes'],0],['depth','How selective','n',0,100,1,'%',100,f=>f.sel>0],['hold','Hold','n',50,400,5,'ms',150,f=>f.sel>0],['ceil','Ceiling','n',-40,0,1,'dB',0],['link','Same in left and right','b',true]]},
 psy:{n:'Psychoacoustic bass',d:'Bass illusion for small speakers',m:'o',p:[['cut','Cutoff','n',30,300,1,'Hz',80],['harm','Harmonics','n',-24,12,.5,'dB',0],['drive','Drive','n',0,18,.5,'dB',6],['char','Even to odd','n',0,100,1,'%',50],['orig','Original bass','n',-60,0,1,'dB',0]]},
 tube:{n:'Tube preamp',d:'Valve-style distortion',m:'o',p:[['type','Tube','s',['Custom',...TUBES.map(t=>t[0])],1],['drive','Drive','n',-30,24,.5,'dB',-12],['mix','Mix','n',0,100,1,'%',100],['trim','Output trim','n',-12,12,.5,'dB',0],['bias','Bias','n',-100,100,1,'%',10],['asym','Asymmetry','n',-12,12,.5,'dB',3],['hard','Hardness','n',0,100,1,'%',40],['sag','Supply sag','n',0,100,1,'%',15],['rect','Rectifier','s',["Solid state", "GZ34", "5U4", "5Y3"],1],['xf','Output transformer','b',true],['damp','Damping','n',1,20,.5,'',2,f=>f.xf],['res','Transformer resonance','n',30,150,1,'Hz',95,f=>f.xf]]},
 cross:{n:'Crossfeed',d:'Headphones only',m:'p',p:[['pre','Voicing','s',['Default','Chu Moy','Meier','Custom'],0],['f','Cutoff','n',500,2000,10,'Hz',700,f=>f.pre==3],['feed','Feed','n',0,15,.5,'dB',4.5,f=>f.pre==3],['itd','Delay between ears','b',true]]},
 spat:{n:'Stereo width',d:'Wider or narrower image',m:'p',p:[['mode','Mode','s',['Width','Crosstalk cancelling'],0],['w','Width','n',0,200,1,'%',125,f=>f.mode==0],['bw','Bass width','n',0,200,1,'%',150,f=>f.mode==0],['shelf','Bass below','n',100,1500,10,'Hz',700,f=>f.mode==0],['span','Speaker angle','n',5,30,1,'°',10,f=>f.mode==1],['att','Cancelling loss','n',2.5,20,.5,'dB',3,f=>f.mode==1],['mid','Centre amount','n',0,100,1,'%',100,f=>f.mode==1],['trim','Trim','n',-12,0,.5,'dB',0]]},
 up:{n:'Upmixer',d:'Centre and surround from stereo',p:[['str','Strength','n',0,100,1,'%',100],['cm','Centre','s',['Passive','Adaptive','Off'],1],['cw','Centre width','n',0,100,1,'%',25,f=>f.cm!=2],['pres','Voice presence','n',-12,12,.5,'dB',0,f=>f.cm!=2],['sm','Surround','s',['Off','Passive','Adaptive'],2],['sd','Surround delay','n',0,20,.5,'ms',12,f=>f.sm>0],['rc','Centre plays on','o',0],['rl','Left surround plays on','o',0],['rr','Right surround plays on','o',0]]}
};
const fx0=()=>Object.fromEntries(Object.entries(FX).map(([k,e])=>[k,Object.assign({on:!!e.on},e.m?{m:e.m==='p'?[true,false,false,false]:Array(8).fill(true)}:{},Object.fromEntries(e.p.map(p=>[p[0],p[2]==='n'?p[7]:p[2]==='b'?p[3]:p[2]==='o'?p[3]:p[4]])))]));

/* ---------- 1c. Control surfaces. Numbers are DSPi's own noun and action numbers. ---------- */
const PARTS={enc:['Rotary encoder',2],btn:['Button',1],sw:['Switch',1],pot:['Potentiometer',1],led:['LED',1],pwm:['Dimmable LED',1],ir:['Infrared receiver',1],disp:['I2C display',2],aux:['On/off output',1],dim:['Dimmable output',1]};
const A={ADJ:0,STEP:1,INC:2,DEC:3,TOG:4,SET:5,FOL:6,TRIG:7,EQ:8,MOM:9,ABOVE:10,LEVEL:11};
const EVT=['Press','Long press','Double press'];
const MODELS=['','LCD 16×2','LCD 20×4','OLED 16×2 text','OLED 20×2 text','OLED 20×4 text','SSD1306 128×64','SSD1306 128×32','SH1106 128×64'];
/* DSPi's settings that a control can use: [number, name, group, kind, options]. kind: c continuous, b on/off,
   e list, t action. a, b, u: range and unit. l: the choices. p: the page's path to it, or k and lim: the path
   within a channel or its limiter. o: it needs channels, 1 outputs, 2 inputs, 3 both. x: it needs a switched
   output, 1 any or 2 a dimmable one. r: read-only. d: only a real device has it. On a real device the kinds,
   ranges and actions come from the device itself (LiveDevice.catalog). */
const RATES=['44.1 kHz','48 kHz','96 kHz'],DB=(a,b,p)=>({a,b,u:'dB',p}),PC=p=>({a:0,b:100,u:'%',p});
const N0=[[0,'Volume','Listening','c',DB(-60,0,'vol')],[2,'Mute','Listening','b',{p:'mute'}],[7,'Input','Listening','e',{l:INPUTS.map(i=>i[1])}],[1,'Volume limit','Listening','c',DB(-60,0,'ceil')],[9,'EQ bypass','Listening','b',{}],[10,'LG Sound Sync','Listening','b',{d:1}],
 [6,'Preset','Presets','e',{l:Array.from({length:10},(_,i)=>'Slot '+(i+1))}],[109,'Previous preset','Presets','t',{}],[79,'Save preset','Presets','t',{}],[48,'Undo unsaved changes','Presets','t',{}],
 [17,'Output gain','Channels','c',{a:-24,b:12,u:'dB',o:1,k:'gain'}],[18,'Output mute','Channels','b',{o:1,k:'mute'}],[19,'Output on','Channels','b',{o:1,k:'on'}],[47,'Output delay','Channels','c',{a:0,b:42,u:'ms',o:1,k:'delay'}],[16,'Input gain','Channels','c',{a:-24,b:12,u:'dB',o:2,k:'gain'}],
 [74,'Limiter','Channels','b',{o:1,lim:'on'}],[75,'Limiter threshold','Channels','c',{a:-30,b:0,u:'dB',o:1,lim:'thr'}],[76,'Limiter release','Channels','c',{a:10,b:1000,u:'ms',o:1,lim:'rel'}],
 [111,'Tone','Tone and loudness','b',{p:'s.fx.tone.on'}],[112,'Bass','Tone and loudness','c',DB(-12,12,'s.fx.tone.bass')],[113,'Treble','Tone and loudness','c',DB(-12,12,'s.fx.tone.treble')],[114,'Tilt','Tone and loudness','c',DB(-12,12,'s.fx.tone.tilt')],[115,'Tone style','Tone and loudness','e',{d:1,l:['Standard','Quad 33','Quad 34']}],
 [3,'Loudness','Tone and loudness','b',{p:'s.fx.loud.on'}],[50,'Loudness amount','Tone and loudness','c',PC('s.fx.loud.amt')],[49,'Loudness reference level','Tone and loudness','c',DB(40,100,'s.fx.loud.ref')],
 [5,'Volume leveller','Tone and loudness','b',{p:'s.fx.lev.on'}],[13,'Leveller amount','Tone and loudness','c',PC('s.fx.lev.amt')],[14,'Leveller speed','Tone and loudness','e',{p:'s.fx.lev.speed',l:['Slow','Medium','Fast']}],
 [57,'Subharmonic synth','Bass effects','b',{p:'s.fx.sub.on'}],[60,'Subharmonic bass boost','Bass effects','c',DB(0,6,'s.fx.sub.boost')],[58,'Subharmonics, 24 to 36 Hz','Bass effects','c',DB(-30,12,'s.fx.sub.low')],[59,'Subharmonics, 36 to 56 Hz','Bass effects','c',DB(-30,12,'s.fx.sub.high')],[61,'Subharmonics, 56 to 80 Hz','Bass effects','c',DB(-30,12,'s.fx.sub.top')],[67,'Hear subharmonics only','Bass effects','b',{d:1}],
 [41,'Psychoacoustic bass','Bass effects','b',{p:'s.fx.psy.on'}],[43,'Bass harmonics','Bass effects','c',DB(-24,12,'s.fx.psy.harm')],[42,'Bass cutoff','Bass effects','c',{a:30,b:300,u:'Hz',p:'s.fx.psy.cut'}],[46,'Original bass','Bass effects','c',DB(-60,0,'s.fx.psy.orig')],
 [70,'Tube preamp','Other effects','b',{p:'s.fx.tube.on'}],[72,'Tube type','Other effects','e',{p:'s.fx.tube.type',l:['Custom',...TUBES.map(t=>t[0])]}],[71,'Tube drive','Other effects','c',DB(-30,24,'s.fx.tube.drive')],[73,'Tube mix','Other effects','c',PC('s.fx.tube.mix')],
 [4,'Crossfeed','Other effects','b',{p:'s.fx.cross.on'}],[11,'Crossfeed voicing','Other effects','e',{p:'s.fx.cross.pre',l:['Default','Chu Moy','Meier','Custom']}],
 [35,'Upmixer','Other effects','b',{p:'s.fx.up.on'}],[38,'Upmixer strength','Other effects','c',PC('s.fx.up.str')],[39,'Upmixer centre width','Other effects','c',PC('s.fx.up.cw')],[40,'Upmixer voice presence','Other effects','c',DB(-12,12,'s.fx.up.pres')],
 [52,'Macro','Macros, outputs and display','e',{}],[68,'On/off output','Macros, outputs and display','b',{x:1}],[69,'Output brightness','Macros, outputs and display','c',{a:0,b:100,u:'%',x:2}],[110,'Automations','Macros, outputs and display','b',{d:1}],
 [56,'Value on the display','Macros, outputs and display','e',{d:1,l:[]}],[54,'Display page','Macros, outputs and display','e',{d:1,l:Array.from({length:16},(_,i)=>'Page '+(i+1))}],[55,'Editing on the display','Macros, outputs and display','b',{d:1}],
 [25,'Test signal','Status and tests','b',{d:1}],[26,'DAC mute test','Status and tests','t',{d:1}],[8,'Clipping','Status and tests','b',{r:1}],[27,'Clipping of a channel','Status and tests','b',{r:1,d:1,o:3}],[28,'Level of a channel','Status and tests','c',{a:-60,b:0,u:'dB',r:1,d:1,o:3}],[51,'Input level','Status and tests','c',{a:-60,b:0,u:'dB',r:1}],[78,'Limiting','Status and tests','c',{a:0,b:30,u:'dB',r:1,d:1,o:1}],
 [29,'S/PDIF locked','Status and tests','b',{r:1}],[31,'USB playing','Status and tests','b',{r:1}],[30,'Sample rate','Status and tests','e',{r:1,d:1,l:RATES}],[53,'Processor load','Status and tests','c',{a:0,b:100,u:'%',r:1}]];
/** The settings to ask a device about. */
export const CATALOG=N0.map(n=>n[0]);
const NB0=new Map(N0.map(n=>[n[0],n]));
const BOX=t=>/^(ir|disp|aux|dim)$/.test(t);
/* What a part may do with a setting, as DSPi allows it. 'step' is a macro step. */
function acts0(t,n){const [,,,k,o]=NB0.get(n),w=!o.r;if(o.d)return [];
  if(t==='pot')return k==='c'&&w?[A.ADJ]:[];
  if(t==='enc')return w&&(k==='c'||(k==='e'&&n!==52))?[A.STEP]:[];
  if(t==='sw')return k==='b'&&w?[A.FOL]:[];
  if(t==='led'||t==='pwm')return k==='t'?[]:k==='c'?(t==='pwm'?[A.LEVEL,A.ABOVE]:[A.ABOVE]):[A.EQ];
  if(!w||(t==='step'&&n===52))return [];
  if(k==='t')return [A.TRIG];if(n===52)return [A.SET];if(k==='b')return t==='step'?[A.SET,A.TOG]:[A.TOG,A.SET,A.MOM];
  return k==='c'?[A.INC,A.DEC,A.SET]:[A.INC,A.DEC,A.SET];}
const VERB=(a,k)=>({[A.ADJ]:'Follow the knob',[A.STEP]:k==='e'?'Step through':'Turn up and down',[A.INC]:k==='e'?'Next':'Up',[A.DEC]:k==='e'?'Previous':'Down',[A.TOG]:'Switch on or off',[A.SET]:'Set to',[A.FOL]:'Follow the switch',[A.TRIG]:'Do it',[A.EQ]:'Light when',[A.MOM]:'On while held',[A.ABOVE]:'Light above',[A.LEVEL]:'Brightness follows'}[a]);
/** A new control, macro step or remote button. tg: a mask of channels, or the slot of a switched output. */
export const rec0=(t,o)=>Object.assign({t,pins:[],n:t==='pot'||t==='enc'?0:2,a:acts0(BOX(t)?'btn':t,t==='pot'||t==='enc'?0:2)[0],ev:0,val:1,step:1,lo:-60,hi:0,tg:0,inv:false,rev:false,acc:t==='enc',name:'',model:6,on:false,lev:50,wait:0,wrap:true,rep:false,boot:0,blev:50,max:100},o);

/* ---------- 2. State ---------- */
const clone=x=>JSON.parse(JSON.stringify(x));
const X=(fam='off',ord=4,f=1000,high=false)=>({fam,ord,high,f,on:true});
/* Four crossover filters from a high-pass and a low-pass. */
const xoSet=(hp=X(),lp=X())=>[hp,lp].filter(x=>x.fam!=='off').map(x=>({...x,high:x===hp})).concat([X(),X(),X(),X()]).slice(0,4);
/* An output's mix of the two inputs: one side, or both when `mono`. */
const mixTo=(side,mono)=>[0,1].map(i=>({on:!!mono||i===side,inv:false,g:mono?-6:0}));
const ch=(name,side,on=true,mono)=>({name,on,mute:false,gain:0,delay:0,bands:[],mix:mixTo(side,mono),xo:xoSet()});
const band=(t,f,g,q,i=0)=>({t,f,g,q,on:true,i,qp:.707});
function sound0(){
  const c=['USB 1','USB 2'].map(n=>({...ch(n,0),mix:[],xo:[]}));
  ['Woofer','Tweeter','Sub',''].forEach(r=>[0,1].forEach(s=>c.push(ch(r?`${r} ${'LR'[s]}`:`Output ${c.length-1}`,s,!!r,r==='Sub'))));
  const put=(i,o)=>Object.assign(c[i],clone(o));
  [0,1].forEach(i=>put(i,{gain:-4,bands:[band('hp',18,0,.707,0),band('ls',105,3.5,.707,1),band('pk',62,-4,4,2),band('pk',250,-2.5,1.2,3),band('pk',3200,2,1,4),band('hs1',10000,2.5,.707,5)]}));
  [2,3].forEach(i=>put(i,{xo:xoSet(X('lr',4,80),X('lr',4,2200)),bands:[band('pk',140,-2,1.4,0),band('pk',650,1.5,1.2,1)]}));
  [4,5].forEach(i=>put(i,{xo:xoSet(X('lr',4,2200)),gain:-3.5,delay:.12}));
  [6,7].forEach(i=>put(i,{xo:xoSet(X(),X('lr',4,80)),gain:2}));
  return {eq:true,link:[true,true,true,true,true],keep:[0,0,0,0,0],c,fx:fx0()};
}
function state0(){
  const a=sound0(),flat=sound0();flat.c[0].bands=[];flat.c[1].bands=[];flat.c[0].gain=flat.c[1].gain=0;
  const p=Array(10).fill(null);p[0]={name:'Living room',s:clone(a)};p[1]={name:'No room EQ',s:flat};
  return {v:5,name:'Living room DSP',vol:-24,mute:false,ceil:0,source:0,sources:INPUTS.map(i=>[...i]),preset:0,s:a,presets:p,
    lim:Array.from({length:8},()=>({on:false,thr:-1,rel:100})),
    cs:[rec0('enc',{pins:[20,21]}),rec0('btn',{pins:[18]}),rec0('btn',{pins:[18],ev:1,n:52,a:A.SET,val:0}),rec0('led',{pins:[19]})].map((c,slot)=>({slot,...c})),
    macros:[{name:'Night mode',steps:[rec0('step',{n:3,a:A.SET,val:1}),rec0('step',{n:5,a:A.SET,val:1}),rec0('step',{n:0,a:A.SET,val:-38,wait:200})]},...Array.from({length:7},()=>({name:'',steps:[]}))],
    ir:[],pages:[0,7,6].map(n=>({n})),disp:{mode:1,home:0,dwell:5,bright:80}};
}

/* Settings saved by the version before: a high-pass and a low-pass per output, one source, limiters and effects per pair. */
function migrate(o){
  if(o?.v===3){
    for(const s of [o.s,...o.presets.filter(Boolean).map(p=>p.s)]){
      s.c=s.c.map(({role,src,inv,hp,lp,...c},i)=>i<2?{...c,mix:[],xo:[]}:{...c,xo:xoSet({...hp,high:true,on:true},{...lp,high:false,on:true}),mix:[0,1].map(n=>({on:src==='M'||src==='LR'[n],inv:!!inv,g:src==='M'?-6:0}))});
      for(const k in FX)if(FX[k].m==='o')s.fx[k].m=s.fx[k].m.flatMap(v=>[v,v]);
    }
    o={...o,v:4,lim:o.lim.flatMap(l=>[{...l},{...l}])};
  }
  if(o?.v!==4)return o;
  // Controls got slots of their own, and name outputs one by one instead of in pairs.
  const up=c=>rec0(c.t,{...c,tg:NB0.get(c.n)?.[4].o?3<<2*c.tg:c.tg});
  return {...o,v:5,cs:o.cs.map((c,slot)=>({...up(c),slot})),ir:o.ir.map((c,slot)=>({...up(c),slot})),macros:o.macros.map(m=>({...m,steps:m.steps.map(up)})),pages:o.pages.map(n=>({n})),disp:state0().disp};
}

/* ---------- 3. Device layer. The page only talks to this object.
   SimDevice keeps everything in the browser. LiveDevice (live.js) has the same methods and a real
   DSPi behind them. ---------- */
export class SimDevice{
  live=false;load=[38,21];wiring={pins:{1:4,2:32},rate:48000};
  constructor(saved){this.state=saved||state0();this.info={link:'Simulated',audio:'Simulated',serial:'None'};}
  set(path,val){const k=path.split('.');let o=this.state;while(k.length>1)o=o[k.shift()];o[k[0]]=val;}
  replace(s){this.state=s;}
  mark(){return JSON.stringify(this.state);}
  unchanged(m){return m===this.mark();}
  restore(before){this.state=JSON.parse(before);}
  get dirty(){const p=this.state.presets[this.state.preset];return !p||JSON.stringify(p.s)!==JSON.stringify(this.state.s);}
  async presetSave(i,name){const s=this.state;s.presets[i]={name:name||s.presets[i]?.name||'Preset '+(i+1),s:clone(s.s)};s.preset=i;}
  async presetLoad(i){const s=this.state;s.s=clone(s.presets[i].s);s.preset=i;}
  async presetName(i,name){this.state.presets[i].name=name;}
  async sourceOn(n,on){this.state.sources=this.state.sources.map(([k,t,off])=>k===n?(on?[k,t]:[k,t,1]):off?[k,t,1]:[k,t]);}
  async i2sRate(hz){this.wiring.rate=hz;}
  /* Controls. Slots stay put, so what points at an output keeps pointing at it. */
  async loadControls(){}
  async pinsFor(slot,kinds){const cs=this.state.cs.filter(c=>c.slot!==slot),used=new Set(cs.flatMap(c=>c.pins)),btn=new Set(cs.filter(c=>c.t==='btn').flatMap(c=>c.pins)),left=l=>l.filter(p=>!used.has(p));
    return Object.fromEntries(kinds.map(k=>{const free=left(k==='pot'?BOARD.adc:BOARD.free);return [k,{free,clock:free,shared:[...btn]}];}));}
  async saveControl(c){const s=this.state;s.cs=[...s.cs.filter(x=>x.slot!==c.slot),c].sort((a,b)=>a.slot-b.slot);}
  async removeControls(slots,remotes,macros){const s=this.state;s.ir=s.ir.filter(c=>!remotes.includes(c.slot));for(const [i,m] of macros)s.macros[i]=m;s.cs=s.cs.filter(c=>!slots.includes(c.slot));}
  async saveMacro(i,m){this.state.macros[i]=m;}
  async saveRemote(c){const s=this.state;s.ir=[...s.ir.filter(x=>x.slot!==c.slot),c].sort((a,b)=>a.slot-b.slot);}
  async removeRemote(i){await this.removeControls([],[i],[]);}
  async saveDisplay(pages,disp){Object.assign(this.state,{pages,disp});}
  async setAux(c,on){c.on=on;}
  async setAuxLevel(c,v){c.lev=v;}
  async learn(stop){await new Promise(r=>setTimeout(r,1500));return stop.aborted?null:{proto:1,code:1+Math.floor(Math.random()*65535)};}
  dispose(){clearInterval(this.tt);}
  /* The analyzer and the test signals, made up. */
  taken=false;test={on:false};centres=Array.from({length:37},(_,i)=>10**(1+i/10));an=null;
  async analyze(ch){this.an=ch;}
  spectrum(t){const i=this.an;if(i==null)return null;const S=this.state,c=S.s.c[i],T=this.test,mine=i>1&&T.on&&(T.type==='check'?T.ch===i:T.outs.includes(i)),lv=i>1?S.vol+c.gain:0,w=k=>1.8*Math.sin(t*(1.1+k%5*.37)+k*2.1)+1.2*Math.sin(t*3.7+k*k);
    const db=this.centres.map((f,k)=>{if((i>1&&(S.mute||c.mute||!c.on))||f>22000)return -121;
      const own=shape(c,f,S.s.eq);if(mine){const near=q=>-60*Math.abs(Math.log2(f/q));return lv+own+T.level+(T.type==='pink'?-26+w(k)*.35:Math.max(-90,near(T.freq||900)));}
      const src=-24-(f>200?5*Math.log2(f/200):f<45?9*Math.log2(45/f):0)+w(k);if(i<2)return src+c.gain+own;
      let e=0;c.mix.forEach((m,n)=>{if(m.on)e+=10**((m.g+S.s.c[n].gain+shape(S.s.c[n],f,S.s.eq))/10);});return e?src+lv+own+10*Math.log10(e):-121;});
    return {db,peak:db.map(v=>v+4)};}
  async testStart(o){clearInterval(this.tt);const T=this.test={...o,on:true,ch:-1,freq:o.type==='tone'?o.freq:0},t0=Date.now(),end=()=>{clearInterval(this.tt);this.test={on:false};this.onTest?.();};
    if(o.type==='check')T.ch=o.outs[0];
    this.tt=setInterval(()=>{const s=(Date.now()-t0)/1000;if(o.type==='sweep'){T.freq=20*1000**(s/10);if(s>10)end();}else if(o.type==='check'){const n=Math.floor(s/1.6);if(n>=o.outs.length*3)end();else T.ch=o.outs[n%o.outs.length];}else if(s>300)end();},100);}
  async testStop(){clearInterval(this.tt);this.test={on:false};}
  /* Level in dBFS per channel for a pink-noise-like programme. */
  levels(t){
    const S=this.state,n=S.source===2?-15:-12,w=n+3*Math.sin(t*1.9)+2.5*Math.sin(t*5.3+1)+(Math.random()-.5)*3;
    const pre=S.s.c.slice(0,2);
    return S.s.c.map((c,i)=>{
      if(i<2)return w+(i?-.6:0);
      if(!c.on||c.mute||S.mute)return -90;
      const T=this.test;if(T.on&&(T.type==='check'?T.ch===i:T.outs.includes(i)))return T.level-6+S.vol+c.gain+(Math.random()-.5)*2;
      let e=0;for(const f of PINK)for(const [n,m] of c.mix.entries())if(m.on)e+=10**((m.g+c.gain+shape(c,f,S.s.eq)+pre[n].gain+shape(pre[n],f,S.s.eq))/10);
      return w+S.vol+10*Math.log10(e/PINK.length+1e-9)+(i%2?-.6:0);
    });
  }
}

/* ---------- 4. Filter maths (magnitude in dB) ---------- */
function biquad(b,f){
  if(b.t==='ap'||b.t==='ap1')return 0;
  if(/1$/.test(b.t)){const x=Math.tan(Math.PI*Math.min(f,FS*.499)/FS)/Math.tan(Math.PI*Math.min(b.f,FS*.49)/FS),h=10**(b.g/40),d=x*x;
    return 10*Math.log10(Math.max(1e-12,b.t==='lp1'?1/(1+d):b.t==='hp1'?d/(1+d):b.t==='ls1'?(d+h*h)/(d+1/(h*h)):(d*h*h+1)/(d/(h*h)+1)));}
  if(b.t==='lt'){const m=(f0,q)=>(f0*f0-f*f)**2+(f*f0/q)**2;return 10*Math.log10(m(b.f,b.q)/m(b.g||b.f,b.qp));}
  const A=10**(b.g/40),w=2*Math.PI*Math.min(b.f,FS*.49)/FS,cs=Math.cos(w),al=Math.sin(w)/(2*b.q),r=2*Math.sqrt(A)*al;let k;
  if(b.t==='pk')k=[1+al*A,-2*cs,1-al*A,1+al/A,-2*cs,1-al/A];
  else if(b.t==='ls')k=[A*(A+1-(A-1)*cs+r),2*A*(A-1-(A+1)*cs),A*(A+1-(A-1)*cs-r),A+1+(A-1)*cs+r,-2*(A-1+(A+1)*cs),A+1+(A-1)*cs-r];
  else if(b.t==='hs')k=[A*(A+1+(A-1)*cs+r),-2*A*(A-1+(A+1)*cs),A*(A+1+(A-1)*cs-r),A+1-(A-1)*cs+r,2*(A-1-(A+1)*cs),A+1-(A-1)*cs-r];
  else if(b.t==='lp')k=[(1-cs)/2,1-cs,(1-cs)/2,1+al,-2*cs,1-al];
  else if(b.t==='hp')k=[(1+cs)/2,-(1+cs),(1+cs)/2,1+al,-2*cs,1-al];
  else k=[1,-2*cs,1,1+al,-2*cs,1-al];
  const p=2*Math.PI*f/FS,m=(a,b,c)=>(a+b*Math.cos(p)+c*Math.cos(2*p))**2+(b*Math.sin(p)+c*Math.sin(2*p))**2;
  return 10*Math.log10(Math.max(1e-12,m(k[0],k[1],k[2])/m(k[3],k[4],k[5])));
}
const fact=n=>n<2?1:n*fact(n-1),BSC={2:1.3617,4:2.1139,6:2.7034,8:3.1796};
function xo(x,f,high){
  if(x.fam==='off')return 0;
  const r=high?x.f/f:f/x.f,n=x.ord;
  if(x.fam==='bw')return -10*Math.log10(1+r**(2*n));
  if(x.fam==='lr')return -20*Math.log10(1+r**n);
  let re=0,im=0;const s=r*BSC[n];
  for(let k=0;k<=n;k++){const a=fact(2*n-k)/(2**(n-k)*fact(k)*fact(n-k))*s**k;if(k%4===0)re+=a;else if(k%4===1)im+=a;else if(k%4===2)re-=a;else im-=a;}
  return -10*Math.log10((re*re+im*im)/(fact(2*n)/(2**n*fact(n)))**2);
}
const eqdb=(c,f)=>c.bands.reduce((s,b)=>s+(b.on?biquad(b,f):0),0);
/* A channel's curve without its gain, as the graph shows it. */
const shape=(c,f,eq)=>(eq?eqdb(c,f):0)+c.xo.reduce((s,x)=>s+(x.on?xo(x,f,x.high):0),0);
const PINK=Array.from({length:24},(_,i)=>25*2**(i*.4)),GRID=Array.from({length:260},(_,i)=>20*1000**(i/259));

/* ---------- 5. App plumbing ---------- */
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
/* A backup must have the shape this page draws, so compare it with the defaults. */
export function check(o){
  const same=(a,b)=>{if(b===null)return;if(Array.isArray(b)){if(!Array.isArray(a)||(b.length&&typeof b[0]!=='object'&&a.length!==b.length&&typeof b[0]==='boolean'))throw 0;}else if(typeof a!==typeof b||a===null)throw 0;else if(typeof b==='object')for(const k in b)same(a[k],b[k]);else if(typeof b==='number'&&!isFinite(a))throw 0;};
  const d=state0(),snd=s=>{same(s,d.s);if(s.c.length!==10||s.link.length!==5||s.keep.length!==5)throw 0;s.c.forEach((c,i)=>{same(c,d.s.c[2]);if(c.bands.length>BANDS||new Set(c.bands.map(b=>b.i)).size<c.bands.length||c.mix.length!==(i<2?0:2)||c.xo.length!==(i<2?0:4))throw 0;
    c.bands.forEach(b=>{same(b,band('pk',1,1,1));if(!(b.i>=0&&b.i<BANDS)||!TYPES[b.t]||!(b.f>0)||!(b.q>0))throw 0;});c.mix.forEach(m=>same(m,mixTo(0)[0]));c.xo.forEach(x=>{same(x,X());if(!FAM[x.fam]||(x.fam!=='off'&&!ORD[x.fam].includes(x.ord))||!(x.f>0))throw 0;});});};
  same(o,d);if(o.v!==5||!(o.source>=0)||!o.sources.every(x=>Number.isInteger(x[0])&&typeof x[1]==='string')||o.presets.length!==10||!(o.preset in o.presets))throw 0;
  snd(o.s);o.presets.forEach(p=>{if(p){if(typeof p.name!=='string')throw 0;snd(p.s);}});
  const rc=c=>{same(c,rec0('btn'));const n=NB0.get(c.n);if(!n||n[4].d||c.ev>2||c.tg<0||c.tg>65535||c.model<1||c.model>8)throw 0;if(!BOX(c.t)&&(!acts0(c.t,c.n).includes(c.a)||(n[4].o&&!c.tg)))throw 0;};
  if(o.lim.length!==8||o.macros.length!==MAXM||o.cs.length>MAXC)throw 0;
  if(new Set(o.cs.map(c=>c.slot)).size<o.cs.length)throw 0;
  o.cs.forEach(c=>{rc(c);if(!(c.slot>=0&&c.slot<MAXC)||!PARTS[c.t]||c.pins.length!==PARTS[c.t][1]||!c.pins.every(Number.isInteger))throw 0;});
  o.ir.forEach(rc);o.macros.forEach(m=>{if(typeof m.name!=='string'||m.steps.length>MAXS)throw 0;m.steps.forEach(rc);});if(!o.pages.every(p=>NB0.has(p.n)))throw 0;return o;
}
export {migrate,state0};

/* The pages by group: key, title, short name for the phone's bar. */
const NAV=[['Listen',[['play','Playback'],['presets','Presets']]],['Tune',[['eq','EQ and crossovers','EQ'],['routing','Routing'],['levels','Levels'],['fx','Effects'],['test','Test signals','Test']]],['Device',[['outputs','Inputs and outputs','In and out'],['controls','Controls'],['system','System']]]];
const BAR=['play','eq','levels','fx'];

/**
 * Opens the console.
 *
 * @param parent Where to put it.
 * @param dev The device to show.
 * @param opts `onSave(state)` after each change, `links` [[text, action]] for the system page, `view` to reopen where it was.
 */
export function mountConsole(parent,dev,opts={}){
const host=document.createElement('div');host.id='console';
host.innerHTML='<nav id="nav" aria-label="Pages"></nav><header id="top"></header><main id="main"></main><div id="bar"></div><dialog id="dlg"></dialog><div id="toast" role="status"></div>';
parent.append(host);const end=new AbortController();
const $=i=>document.getElementById(i),qa=s=>host.querySelectorAll(s);
/* pg: the page. cur: the channel being tuned. sel: its chosen filter, 'b3' for EQ slot 3 or 'x1' for crossover slot 1.
   cmp: channels drawn beside it. fx: the open effect. rt: the output whose mix is open on the routing page. rta: whether the EQ graph shows the analyzer.
   tst: the test signal to play, which is never a setting of the device. */
const tst={type:'pink',outs:[],level:-20,freq:1000,many:false};let retest=false;
try{rta=localStorage.getItem('dspi-analyzer')!=='0';}catch{/* Storage can be off. */}
let pg='play',cur=0,sel='',cmp=[],fx='',rt=-1,rta=true,more=false,undo=[],pend=null,held=false,clip=null;
const S=()=>dev.state,C=i=>S().s.c[i];
/* The settings a control can use here, and what it can do with them: the page's own list, or once it has been read the device's. */
let N=N0.filter(n=>!n[4].d),NB=NB0;
function catalog(){
  if(!dev.catalog)return;
  N=N0.flatMap(([i,name,g,k,o])=>{const d=dev.catalog.get(i);return d&&d.acts&&d.kind===k?[[i,name,g,k,k==='c'?{...o,a:d.lo,b:d.hi,u:UNITS[d.unit],log:[2,3,6].includes(d.unit)}:o]]:[];});
  NB=new Map(N.map(n=>[n[0],n]));
}
const acts=(t,n)=>dev.catalog?actsFor(dev.caps,dev.catalog.get(n),t,n):acts0(t,n);
const store=()=>opts.onSave?.(S());
const dirty=()=>dev.dirty;
/* One undo step per gesture: begin() before the first change, commit() at the end. */
const begin=()=>{pend??=dev.mark();};
const commit=()=>{if(pend&&!dev.unchanged(pend)){undo.push([pend,dev.mark()]);if(undo.length>50)undo.shift();}pend=null;store();if(retest){retest=false;runTest();}if(held){held=false;setTimeout(draw);}else heads();};
const act=(fn,msg)=>{begin();fn();commit();draw();if(msg)toast(msg);};
/* For what the device does by itself: preset slots and names. These have no undo here. */
const job=async(p,msg)=>{try{await p;store();draw();toast(msg);}catch(e){draw();toast(e.message);}};
let tt;const toast=m=>{$('toast').textContent=m;clearTimeout(tt);tt=setTimeout(()=>$('toast').textContent='',3500);};
const get=p=>p.startsWith('tst.')?tst[p.slice(4)]:p.startsWith('link.')?S().s.link[p.slice(5)]:p.split('.').reduce((o,k)=>o[k],S());
/* A change to the controls. On the simulated board it can be undone like any other. */
const change=async(fn,msg)=>{begin();if(dev.live)toast('Saving\u2026');try{await fn();commit();catalog();draw();toast(msg??'');}catch(e){pend=null;draw();toast(e.message);}};
/* Reads a real device's controls when their page opens. */
let reading=null,readErr='';
const refresh=()=>dev.loadControls().then(()=>{readErr='';catalog();},e=>{readErr=e.message;}).finally(()=>{if(pg==='controls'&&!$('dlg').open&&!typing())draw();});
/* What stays with each channel of a linked pair. */
const OWN=/^(name|on|mix)(\.|$)/;
function put(path,v){
  if(path.startsWith('tst.')){tst[path.slice(4)]=v;retest=dev.test.on;return;}
  const old=/\.(gain|delay)$/.test(path)?get(path):0;dev.set(path,v);
  if(path==='s.fx.tube.type'&&v>0){const t=TUBES[v-1];['bias','asym','hard','sag'].forEach((k,i)=>dev.set('s.fx.tube.'+k,t[i+1]));}
  if(/^s\.fx\.tube\.(bias|asym|hard|sag)$/.test(path))dev.set('s.fx.tube.type',0);
  const l=path.match(/^lim\.(\d)\.(.+)$/);if(l&&S().s.link[(l[1]>>1)+1])dev.set(`lim.${l[1]^1}.${l[2]}`,v);
  const m=path.match(/^s\.c\.(\d+)\.(.+)$/);if(!m||!S().s.link[m[1]>>1]||OWN.test(m[2]))return;
  // A link may keep a difference in gain or delay between the two; then they move together.
  const mate=m[1]^1,diff=S().s.keep[m[1]>>1]&(m[2]==='gain'?1:m[2]==='delay'?2:0);
  dev.set(`s.c.${mate}.${m[2]}`,diff?+(C(mate)[m[2]]+v-old).toFixed(2):clone(v));
}
function setLink(p,on){dev.set('s.link.'+p,on);dev.set('s.keep.'+p,0);
  if(on){const {name,on:o,mix,...r}=clone(C(2*p));dev.set('s.c.'+(2*p+1),{...clone(C(2*p+1)),...r});}}
const minus=t=>String(t).replace('-','\u2212'),sg=v=>(v>0?'+':'')+minus(+(+v).toFixed(2));
const hz=f=>f<1000?`${+f.toFixed(1)} Hz`:`${+(f/1000).toFixed(2)} kHz`;
const paired=i=>S().s.link[i>>1]&&/ [LR]$/.test(C(i).name);
const title=i=>paired(i)?C(i).name.slice(0,-2)+' L+R':C(i).name;
const color=i=>`var(--c${i})`;
const where=i=>i<2?`Input ${i+1}`:`Output ${i-1}`;
/* The channels to list: all inputs, outputs that are on, and one of a linked pair when `one`. */
const chans=one=>[0,1,2,3,4,5,6,7,8,9].filter(i=>(i<2||C(i).on)&&!(one&&i&1&&S().s.link[i>>1]&&!S().s.keep[i>>1]&&(i<2||C(i-1).on)));

/* ---------- 6. Form pieces. data-p is the setting's path. ---------- */
const at=e=>{const a=+e.dataset.a,b=+e.dataset.b,v=get(e.dataset.p);return e.dataset.log?1000*Math.log(Math.max(a,v)/a)/Math.log(b/a):v;};
const btn=(d,i,t,x='')=>`<button data-do="${d}" data-i="${i}" ${x}>${t}</button>`;
const box=(l,p,a,b,u='',st=.5)=>`<span class="nb"><input type="number" aria-label="${l}" data-p="${p}" min="${a}" max="${b}" step="${st}" ${a>=0?'inputmode="decimal"':''}>${u?`<small>${u}</small>`:''}</span>`;
const rng=(l,p,a,b,st,log)=>`<input type="range" aria-label="${l}, slider" data-p="${p}" data-a="${a}" data-b="${b}" ${log?'data-log="1" min="0" max="1000" step="1"':`min="${a}" max="${b}" step="${st}"`}>`;
const fld=(l,p,a,b,u,st,log)=>`<div class="fld"><label>${l}</label>${box(l,p,a,b,u,st)}${rng(l,p,a,b,st,log)}</div>`;
const pick=(l,p,o,cast='',x='')=>`<label class="fld"><span>${l}</span><select ${p?`data-p="${p}" data-c="${cast}"`:''} ${x}>${o.map(([k,t,on])=>`<option value="${k}"${(p?String(get(p))===String(k):on)?' selected':''}>${esc(t)}</option>`).join('')}</select></label>`;
/* A button with an icon. Its text gives way on a phone when `slim`. */
const ib=(d,i,ic,t,x='',slim)=>btn(d,i,ICON[ic]+(slim?`<span class="tx">${t}</span>`:t),x+(slim?` aria-label="${t}" title="${t}"`:''));
const tile=(i,on=true)=>`<span class="tile${on?'':' out'}">${i<2?sourceIcon(S().source):speakerIcon(C(i).name)}</span>`;
const seg=(l,p,o)=>`<div class="seg" role="group" aria-label="${l}">${o.map(([v,t])=>btn('put',`${p}:${v}`,esc(t),`aria-pressed="${get(p)===v}"`)).join('')}</div>`;
const sw=(l,p,x)=>`<label class="sw">${x===''?'':`<span>${x??l}</span>`}<input type="checkbox" role="switch" aria-label="${l}" data-p="${p}" ${get(p)?'checked':''}></label>`;
const meter=i=>`<i class="mt" style="--c:${color(i)}"><i data-m="${i}"></i><u></u></i>`;
/* Text that follows a setting while it is dragged. */
const FM={hz,db:v=>sg(v)+' dB',q:v=>'Q '+ +v.toFixed(2)};
const say=(p,f)=>`<span data-t="${p}" data-f="${f}">${FM[f](get(p))}</span>`;

/* ---------- 7. Pages ---------- */
const TITLE=k=>NAV.flatMap(g=>g[1]).find(p=>p[0]===k)[1];
const SHORT=k=>NAV.flatMap(g=>g[1]).find(p=>p[0]===k)[2];
const presetName=()=>{const p=S().presets[S().preset];return p?p.name:`Slot ${S().preset+1}`;};
const muteBtn=(p,on)=>btn('tog',p,(on?ICON.off:ICON.on)+`<span class="tx">${on?'Muted':'Mute'}</span>`,`class="mute" aria-label="Mute" aria-pressed="${on}"`);
function heads(){
  const off=pg==='play';
  $('top').innerHTML=`<h1>${SHORT(pg)?`<span class="sh">${SHORT(pg)}</span>`:''}<span>${TITLE(pg)}</span></h1>${off?'':`<div class="quick"><span>${ICON.presets}${esc(presetName())}${dirty()?' <em>changed</em>':''}</span>${rng('Volume','vol',-60,0,.5)}${box('Volume','vol',-60,0,'dB',.5)}${muteBtn('mute',S().mute)}</div>${btn('go','play',(S().mute?ICON.off:ICON.on)+(S().mute?'Muted':say('vol','db')),'class="now" aria-label="Volume, opens Playback"')}`}${dev.test.on?btn('teststop','',ICON.stop+'<span class="tx">Stop test</span>','class="stopt" aria-label="Stop the test signal"'):''}<span class="conn" title="${dev.live?(dev.gone?'Not connected':'Connected'):'Simulated'}"><i class="${dev.gone?'':'ok'}"></i>${dev.live?(dev.gone?'Not connected':'Connected'):'Simulated'}</span>${ib('undo','','undo','Undo',undo.length?'':'disabled',1)}`;
  qa('#top input').forEach(fillin);
}
/* Routing: what an output plays, as one choice. The two inputs are the left and right side of the source. */
const SIDE=['Left','Right'],plays=i=>{const [a,b]=C(i).mix;return a.on?b.on?'both':'0':b.on?'1':'none';};
const mixText=i=>{const m=C(i).mix,both=m[0].on&&m[1].on;return m.map((x,n)=>!x.on||(x.g===(both?-6:0)&&!x.inv)?'':[both?SIDE[n]:'',x.g===(both?-6:0)?'':sg(x.g)+' dB',x.inv?'polarity flipped':''].filter(Boolean).join(' ')).filter(Boolean).join(', ');};
function route(i){const c=C(i),on=plays(i),open=rt===i&&on!=='none',note=mixText(i);
  return `<li style="--c:${color(i)}"><div class="row"><span data-w="${i}" class="plug">${tile(i,on!=='none')}</span><div class="ttl"><b>${esc(c.name)}</b>${note?`<small>${note}</small>`:''}</div>${on==='none'?'':btn('fine',i,ICON.tone,`class="fine" aria-expanded="${open}" aria-label="Level and polarity of ${esc(c.name)}" title="Level and polarity"`)}</div><div class="seg" role="group" aria-label="${esc(c.name)} plays">${[['0','Left'],['1','Right'],['both','Both'],['none','None']].map(([k,t])=>btn('route',i+':'+k,t,`aria-pressed="${on===k}"`)).join('')}</div>${open?`<div class="mixes">${c.mix.map((m,n)=>{const p=`s.c.${i}.mix.${n}`;return m.on?`<div style="--c:var(--s${n})">${fld(`${SIDE[n]} level`,p+'.g',-60,12,'dB',.5)}${sw(`Flip the polarity of ${SIDE[n].toLowerCase()} in ${esc(c.name)}`,p+'.inv','Flip polarity')}</div>`:'';}).join('')}</div>`:''}</li>`;}
/* The cables, drawn from where the two ends stand on the screen. Dashed: polarity flipped. */
function wires(){const v=$('wires');if(!v)return;const o=v.getBoundingClientRect(),at=w=>{const r=v.parentNode.querySelector(`[data-w="${w}"]`)?.getBoundingClientRect();return r&&[r.left-o.left,r.right-o.left,r.top+r.height/2-o.top];};let h='';
  chans().filter(i=>i>1).forEach(i=>C(i).mix.forEach((m,n)=>{const a=at(n),b=at(i);if(!m.on||!a||!b)return;const y=b[2]+(C(i).mix[1-n].on?n*10-5:0),d=(b[0]-a[1])*.5;h+=`<path d="M${a[1]} ${a[2]}C${a[1]+d} ${a[2]} ${b[0]-d} ${y} ${b[0]} ${y}" class="${m.inv?'inv':''}" style="stroke:var(--s${n})"/><circle cx="${b[0]}" cy="${y}" r="3.5" style="fill:var(--s${n})"/>`;}));v.innerHTML=h;}
/* Test signals: name, icon, what it is for. They come from DSPi itself, after the routing. */
const TESTS={pink:['Pink noise','pink','For EQ and levels'],sweep:['Sweep','sweep','20 Hz to 20 kHz in 10 s'],tone:['Tone','sine','One frequency'],check:['Beep the number','check','To check the wiring']};
const hears=i=>dev.test.on&&dev.test.type==='pink'&&!!dev.test.outs?.includes(i);
const fixOuts=()=>{const l=chans().filter(i=>i>1);tst.outs=tst.outs.filter(i=>l.includes(i));if(!tst.outs.length&&l.length)tst.outs=[l[0]];if(!tst.many)tst.outs=tst.outs.slice(0,1);};
function testText(){const T=dev.test;if(!T.on)return 'Stops by itself after 5 minutes at most.';const o=(T.type==='check'?[T.ch]:T.outs??[]).filter(i=>i>1).map(i=>C(i).name).join(', ');
  return `${TESTS[T.type]?.[0]??'A test signal from another app'}${o?' on '+o:''}${T.type==='sweep'&&T.freq?`, ${hz(T.freq>=1000?+(T.freq/1000).toFixed(1)*1000:Math.round(T.freq))}`:''}`;}
/* A tweeter with no high-pass gets the lows of a noise or sweep too, so that is asked first, once. */
const allowed=new Set();
function runTest(){fixOuts();const outs=tst.type==='check'?chans().filter(i=>i>1):tst.outs;if(!outs.length)return toast('Turn on an output first');
  const bare=tst.type==='check'||(tst.type==='tone'&&tst.freq>=2000)?[]:outs.filter(i=>/tweet/i.test(C(i).name)&&!allowed.has(i)&&!C(i).xo.some(x=>x.on&&x.high&&x.fam!=='off'));
  const go=()=>dev.testStart({type:tst.type,outs,level:tst.level,freq:tst.freq}).then(draw,e=>{toast(e.message);draw();});
  if(!bare.length)return go();
  if(dev.test.on)dev.testStop().then(draw,()=>{});
  ask(`<h2>Play on ${esc(C(bare[0]).name)}?</h2><p>It has no high-pass filter, so the bass in this signal can destroy a tweeter. Add a high-pass on the EQ page first, unless you know the speaker can take it.</p>`,'Play anyway',()=>{bare.forEach(i=>allowed.add(i));go();});}
const fxIcon=k=>ICON[{sub:'subh',up:'up5'}[k]??k];
/* The volume dial. Turning moves the volume from where it is, so a touch alone never makes it jump. The range
   input beside it is the same setting for keyboards and screen readers. The inner arc is the loudest output. */
const ANG=v=>135+270*(Math.max(-60,Math.min(0,v))+60)/60,PT=(v,r)=>{const a=ANG(v)*Math.PI/180;return `${(150+r*Math.cos(a)).toFixed(1)} ${(150+r*Math.sin(a)).toFixed(1)}`;};
const arc=(a,b,r)=>`M${PT(a,r)}A${r} ${r} 0 ${ANG(b)-ANG(a)>180?1:0} 1 ${PT(b,r)}`;
function dial(){
  let t='';for(let d=-60;d<=0;d+=2)t+=`<path d="M${PT(d,d%10?137:133)}L${PT(d,143)}"/>`;
  return `<svg id="dial" viewBox="-6 -6 312 292" aria-hidden="true"><g class="ticks">${t}</g>${[-60,-50,-40,-30,-20,-10,0].map(d=>{const [x,y]=PT(d,120).split(' ');return `<text x="${x}" y="${+y+4.5}">${minus(d)}</text>`;}).join('')}<path class="trk" d="${arc(-60,0,97)}"/><path class="val" id="dv"/><path class="lvl" id="dl" d="${arc(-60,0,81)}"/><circle id="dk" r="7"/>${S().ceil<0?`<path class="lim" d="M${PT(S().ceil,86)}L${PT(S().ceil,108)}"/>`:''}<path class="hit" d="${arc(-60,0,104)}"/></svg>`;
}
function turn(){if(!$('dv'))return;const v=Math.max(-60,S().vol),[x,y]=PT(v,97).split(' ');$('dv').setAttribute('d',v>-60?arc(-60,v,97):'');$('dk').setAttribute('cx',x);$('dk').setAttribute('cy',y);$('dial').classList.toggle('mut',S().mute);}
const PG={
play:()=>{const s=S(),f=s.s.fx,rows=[];
  chans().forEach(i=>{const l=rows.at(-1),t=C(i).name;if(l?.length===1&&l[0]===i-1&&/ L$/.test(C(l[0]).name)&&t===C(l[0]).name.replace(/L$/,'R'))l.push(i);else rows.push([i]);});
  return `<section class="vol"><div class="dial">${rng('Volume','vol',-60,0,.5)}${dial()}<div class="big">${box('Volume','vol',-60,0,'dB',.5)}</div>${ib('step','-1','less','Quieter','class="rnd"',1)}${muteBtn('mute',s.mute)}${ib('step','1','add','Louder','class="rnd"',1)}</div>${s.ceil<0?`<p class="dim">Limited to ${minus(s.ceil)} dB on the System page.</p>`:''}</section>
<section class="srcs"><h2>Source</h2><div class="tiles">${s.sources.map(([n,t,off])=>btn(off?'srcon':'put',off?n:`source:${n}`,`${sourceIcon(n)}<span>${esc(t)}</span><small>${off?'Turn on':n===s.source?'Playing':'Ready'}</small>`,`class="pt${off?' out':''}" aria-pressed="${n===s.source}"`)).join('')}</div></section>
<section class="pres"><div class="row"><h2>Preset</h2>${dirty()?'<span class="dim">Changes not saved</span>':''}${ib('save','','save','Save',`class="${dirty()?'go ':''}sp" ${dirty()?'':'disabled'}`)}</div><div class="picks">${s.presets.map((p,i)=>p||i===s.preset?btn('load',i,`<b class="num">${i+1}</b>${esc(p?p.name:'Not saved')}`,`aria-pressed="${i===s.preset}"`):'').join('')}</div></section>
<section class="signal"><h2>Signal</h2><div class="sig">${rows.map(l=>`<div style="--c:${color(l[0])}">${tile(l[0])}<span>${esc(l[1]?C(l[0]).name.slice(0,-2):C(l[0]).name)}</span><span class="bars">${l.map(meter).join('')}</span><b data-d="${l}" class="num"></b></div>`).join('')}<p class="num" aria-hidden="true">${[-60,-40,-20,0].map(d=>`<i>${minus(d)}</i>`).join('')}</p></div></section>
<section class="effs"><h2>Effects</h2><div class="tiles">${Object.entries(FX).map(([k,e])=>btn('tog',`s.fx.${k}.on`,`${fxIcon(k)}<span>${e.n}</span>`,`class="pt" aria-pressed="${f[k].on}"`)).join('')}</div></section>`;},
presets:()=>`<section class="wide"><p class="dim">A preset holds EQ, crossovers, routing, levels and effects.</p><ul class="list slots">${S().presets.map((p,i)=>`<li class="${i===S().preset?'now ':''}${p?'':'free'}"><b class="num">${i+1}</b><div>${esc(p?p.name:'Empty')}${i===S().preset?`<small>In use${dirty()?', changed':''}</small>`:''}</div><span class="row">${p?ib('load',i,i===S().preset?'reset':'run',i===S().preset?'Reload':'Load','',1)+ib('ren',i,'edit','Rename','',1):''}${ib('saveto',i,'save',p?'Save over':'Save here','',1)}</span></li>`).join('')}</ul></section>`,
eq:()=>{const c=C(cur),b=C(cur).bands,out=cur>1,x=c.xo.map((x,n)=>[x,n]).filter(([x])=>x.fam!=='off'),p=`s.c.${cur}`;
  const row=(id,ico,tag,name,rest,on)=>`<button data-do="pick" data-i="${id}" aria-pressed="${sel===id}" class="${on?'':'off'}"><b>${ico}${tag}</b><span>${name}${on?'':' <em>bypassed</em>'}</span>${rest}</button>`;
  const item=i=>`<div class="chan" style="--c:${color(i)}">${btn('ch',i,`${tile(i)}<span>${esc(C(i).name)}</span>${meter(i)}`,`aria-pressed="${i===cur}"`)}${i===cur?'':btn('cmp',i,ICON[cmp.includes(i)?'less':'add'],`aria-pressed="${cmp.includes(i)}" aria-label="Compare with ${esc(C(i).name)}" title="Compare"`)}</div>`,l=chans();
  return `<section class="chs" data-sc="chs"><h3>Inputs</h3>${l.filter(i=>i<2).map(item).join('')}<h3>Outputs</h3>${l.filter(i=>i>1).map(item).join('')||`<p class="dim">No output is on. ${btn('go','outputs','Outputs')}</p>`}</section>
<section class="gr" style="--c:${color(cur)}"><div class="row">${tile(cur)}<div class="ttl"><h2>${esc(title(cur))}</h2><p id="read" class="dim num"></p></div><span class="row sp">${ib('copy',cur,'copy','Copy','',1)}${ib('paste',cur,'paste','Paste',clip?'':'disabled',1)}${ib('flat','','del','Clear',b.length||x.length?'':'disabled',1)}</span></div><div class="scr"><canvas id="scope" aria-hidden="true"></canvas><svg id="plot" class="plot" role="img" aria-label="Filter response"></svg></div><p id="rmsg" class="dim" role="status"></p><div class="row foot">${sw(`Link ${cur&1?C(cur-1).name:C(cur).name} and its partner`,`link.${cur>>1}`,`Link with ${esc(C(cur^1).name)}`)}${sw('EQ on every channel','s.eq','EQ on')}<label class="sw"><span>Analyzer</span><input type="checkbox" role="switch" aria-label="Analyzer" data-rta ${rta?'checked':''}></label>${out?btn('noise',cur,(hears(cur)?ICON.stop:ICON.pink)+(hears(cur)?'Stop noise':'Play noise'),`class="sp" title="Pink noise through ${esc(c.name)}"`):''}</div></section>
${out&&/tweet/i.test(c.name)&&!x.some(([x])=>x.on&&x.high)?`<p class="warn">${ICON.warn}<span><b>This tweeter has no high-pass filter.</b> Bass can destroy it. Add one before you raise the volume.</span></p>`:''}
<section class="ed" style="--c:${color(cur)}">${editor()}</section>
<section class="fl" style="--c:${color(cur)}"><h2>Filters</h2><div class="rows">${b.map((b,j)=>row('b'+b.i,filterIcon(b.t),'EQ '+(b.i+1),TYPES[b.t],say(`${p}.bands.${j}.f`,'hz')+(GAINED.test(b.t)?say(`${p}.bands.${j}.g`,'db'):'<span></span>')+(HASQ.test(b.t)?say(`${p}.bands.${j}.q`,'q'):'<span></span>'),b.on)).join('')}${x.map(([x,n])=>row('x'+n,filterIcon(x.high?'hp':'lp'),'XO '+(n+1),`${x.high?'High-pass':'Low-pass'}, ${FAM[x.fam]}`,say(`${p}.xo.${n}.f`,'hz')+`<span>${x.ord*6} dB/oct</span><span></span>`,x.on)).join('')||(b.length?'':'<p class="dim">Flat. Add a filter, or double-tap the graph.</p>')}</div><div class="row foot">${ib('addb','','add','EQ band',b.length>=BANDS?'disabled':'')}${out?ib('addx','','add','Crossover',x.length>3?'disabled':''):''}</div></section>
${cmp.length?`<div class="cmps">${cmp.map(i=>{const d=C(i);return `<section style="--c:${color(i)}"><div class="row">${tile(i)}<h2>${esc(d.name)}</h2></div><ul class="list num">${d.bands.map(b=>`<li class="${b.on?'':'off'}"><b>EQ ${b.i+1}</b><div>${TYPES[b.t]}</div><span>${hz(b.f)}${GAINED.test(b.t)?`, ${sg(b.g)} dB`:''}</span></li>`).join('')}${d.xo.filter(x=>x.fam!=='off').map(x=>`<li class="${x.on?'':'off'}"><b>XO</b><div>${x.high?'High-pass':'Low-pass'}, ${x.ord*6} dB/oct</div><span>${hz(x.f)}</span></li>`).join('')||(d.bands.length?'':'<li class="dim">Flat</li>')}</ul></section>`;}).join('')}</div>`:''}`;},
routing:()=>{const l=chans(),off=[2,3,4,5,6,7,8,9].filter(i=>!C(i).on);return `<section class="wide"><div class="row"><p class="dim">Choose what each output plays.</p><span class="row sp">${ib('direct','','routing','Set all to stereo')}</span></div>
${l.length>2?`<div class="patch"><svg id="wires" aria-hidden="true"></svg><div class="ends">${[0,1].map(n=>`<div class="end" data-w="${n}" style="--c:var(--s${n})">${sourceIcon(S().source)}<b>${SIDE[n]}</b><small>${esc(C(n).name)}</small></div>`).join('')}</div><ul>${l.filter(i=>i>1).map(route).join('')}</ul></div>`:''}
${off.length?`<div class="row foot"><p class="dim">${off.map(i=>esc(C(i).name)).join(', ')} ${off.length>1?'are':'is'} off.</p>${btn('go','outputs','Turn on outputs')}</div>`:''}</section>`;},
levels:()=>chans(true).map(i=>{const c=C(i),p=`s.c.${i}`,k=i-2,l=S().lim[k];return `<section class="lv" style="--c:${color(i)}"><div class="row">${tile(i)}<h2>${esc(title(i))}</h2>${i>1?`<span class="sp">${muteBtn(p+'.mute',c.mute)}</span>`:''}</div>${meter(i)}${fld(i<2?'Input gain':'Gain',p+'.gain',-60,10,'dB',.5)}${i<2?'':`${fld('Delay',p+'.delay',0,85,'ms',.01)}${sw(`Limiter on ${esc(title(i))}`,`lim.${k}.on`,'Limiter')}${l.on?fld('Threshold',`lim.${k}.thr`,-30,0,'dB',.5)+fld('Release',`lim.${k}.rel`,10,1000,'ms',1,1):''}`}</section>`;}).join(''),
fx:()=>`<section class="fxs${fx?' has':''}"><ul class="list">${Object.entries(FX).map(([k,e])=>`<li class="${fx===k?'now':''}">${btn('fx',k,`<span class="tile${S().s.fx[k].on?' lit':' out'}">${fxIcon(k)}</span><span><b>${e.n}</b><small>${e.d}</small></span>`,`aria-pressed="${fx===k}"`)}${sw(e.n,`s.fx.${k}.on`,'')}</li>`).join('')}</ul></section>${fx?effect(fx):`<section class="fxd none">${ICON.fx}<p class="dim">Choose an effect to adjust it.</p></section>`}`,
test:()=>{const l=chans().filter(i=>i>1),T=dev.test,all=tst.type==='check';fixOuts();
  return `<section><h2>Signal</h2><div class="tiles sigs">${Object.entries(TESTS).map(([k,t])=>btn('ttype',k,`${ICON[t[1]]}<span>${t[0]}</span><small>${t[2]}</small>`,`class="pt" aria-pressed="${tst.type===k}"`)).join('')}</div>${tst.type==='tone'?fld('Frequency','tst.freq',20,20000,'Hz',1,1):''}</section>
<section><div class="row"><h2>Play on</h2>${all||l.length<2?'':`<label class="sw sp"><span>Several at once</span><input type="checkbox" role="switch" aria-label="Several outputs at once" data-many ${tst.many?'checked':''}></label>`}</div>${l.length?`<div class="tiles touts">${l.map(i=>`<button data-do="tout" data-i="${i}" class="pt" style="--c:${color(i)}" aria-pressed="${all||tst.outs.includes(i)}" ${all?'disabled':''}>${speakerIcon(C(i).name)}<span>${esc(C(i).name)}</span><small>${where(i)}</small></button>`).join('')}</div>${all?'<p class="dim foot">Each output in turn beeps its own number: output 1 once, output 2 twice. If a beep comes from the wrong speaker, the wiring is crossed.</p>':''}`:`<p class="dim foot">No output is on.</p>${btn('go','outputs','Turn on outputs')}`}</section>
<section class="wide tgo"><div>${fld('Signal level','tst.level',-60,0,'dBFS',1)}<p class="dim">The volume, crossovers, EQ and limiters still apply${S().mute?', and the sound is muted now':''}.</p></div><div class="tplay">${T.on?ib('teststop','','stop','Stop','class="go stopb"'):ib('teststart','','run','Play','class="go"'+(l.length?'':' disabled'))}<p id="tnow" class="num" role="status">${esc(testText())}</p>${all||!l.length?'':ib('tsee',tst.outs[0],'eq','See it in the EQ graph')}</div></section>`;},
outputs:()=>{const src=S().source,w=dev.wiring;return `<section class="wide"><h2>Outputs</h2><ul class="list outs">${[2,3,4,5,6,7,8,9].map(i=>`<li style="--c:${color(i)}">${tile(i,C(i).on)}<small>${where(i)}</small><input type="text" maxlength="24" aria-label="Name of output ${i-1}" value="${esc(C(i).name)}" data-p="s.c.${i}.name">${sw(`${where(i)} on`,`s.c.${i}.on`,'')}</li>`).join('')}</ul></section>
<section><h2>Sources</h2><ul class="list ins">${S().sources.map(([n,t,off])=>`<li><span class="tile${off?' out':' lit'}">${sourceIcon(n)}</span><div>${esc(t)}<small>${n===src?'Playing now':off?'Off':'Ready'}${w.pins[n]==null?'':`, GPIO ${w.pins[n]}`}</small></div>${SWITCHED.includes(n)?`<label class="sw"><input type="checkbox" role="switch" aria-label="${esc(t)} input" data-src="${n}" ${off?'':'checked'} ${n===src?'disabled title="Choose another source first"':''}></label>`:''}</li>`).join('')}</ul>${w.rate&&S().sources.some(x=>x[0]===2&&!x[2])?`<div class="fld"><span>I2S sample rate</span><div class="seg" role="group" aria-label="I2S sample rate">${[44100,48000,96000].map(r=>btn('i2sr',r,`${r/1000} kHz`,`aria-pressed="${w.rate===r}"`)).join('')}</div></div><p class="dim">DSPi makes the I2S clocks, so whatever feeds this input has to follow them.</p>`:''}</section>
<section><h2>Input names</h2><ul class="list outs">${[0,1].map(i=>`<li style="--c:${color(i)}">${tile(i)}<small>${where(i)}</small><input type="text" maxlength="24" aria-label="Name of input ${i+1}" value="${esc(C(i).name)}" data-p="s.c.${i}.name"></li>`).join('')}</ul></section>
<section class="wide"><h2>Start from a speaker layout</h2><p class="dim">Replaces the crossovers, levels, routing and EQ of all outputs. Effects stay. Undo brings them back.</p><div class="tiles lays">${Object.entries(LAY).map(([k,l])=>btn('lay',k,`${cabinets(...l[2])}<span>${l[0]}</span>`,'class="pt"')).join('')}</div></section>`;},
controls:()=>{const s=S();
if(dev.live&&!dev.catalog){reading??=refresh();return `<section><p class="dim" role="status">${readErr?esc(readErr):'Reading the controls\u2026'}</p>${readErr?`<div class="row foot">${btn('reread','','Try again')}</div>`:''}</section>`;}
const ir=s.cs.some(c=>c.t==='ir'),dp=s.cs.some(c=>c.t==='disp'),used=s.macros.map((m,i)=>[m,i]).filter(([m])=>m.name),d=s.disp;
return `<section><div class="row"><div><h2>Controls</h2><p class="dim">${s.cs.length} of ${MAXC} used</p></div><button class="go sp" data-do="addc" ${s.cs.length>=MAXC?'disabled':''}>${ICON.add}Add control</button></div>
<ul class="list">${s.cs.map(c=>`<li class="wrap"><span class="tile lit">${ICON[c.t]??ICON.controls}</span><div><h3>${!dev.live&&/^(led|pwm)$/.test(c.t)||/^(aux|dim)$/.test(c.t)?`<i class="on-dot" id="l${c.slot}"></i>`:''}${esc(partName(c))}</h3><p class="dim">${esc(says(c))}<br>GPIO ${c.pins.join(' and ')}</p>${c.fault?`<p class="bad">Not working: ${esc(c.fault)}</p>`:''}</div><span class="row">${c.t==='dim'?`<input type="range" class="lev" aria-label="Brightness of ${esc(partName(c))}" data-lev="${c.slot}" min="0" max="100" value="${c.lev}" style="--f:${c.lev}%">`:''}${tryit(c)}${ib(c.odd?'delc':'editc',c.slot,c.odd?'del':'edit',c.odd?'Remove':'Edit')}</span></li>`).join('')||'<li><p class="dim">Nothing wired yet. Add a button, knob, light or display that you have connected to a free pin.</p></li>'}</ul></section>
<section><div class="row"><div><h2>Macros</h2><p class="dim">One button, up to ${MAXS} steps</p></div><button class="sp" data-do="addm" ${used.length>=MAXM?'disabled':''}>${ICON.add}Add macro</button></div><ul class="list">${used.map(([m,i])=>`<li class="wrap"><span class="tile lit">${ICON.macro}</span><div><h3>${esc(m.name)}</h3><p class="dim">${m.steps.map(t=>esc(says(t))).join(', then ')||'No steps yet'}${m.auto?'<br>Also starts by itself, as set up in another app.':''}</p></div><span class="row">${ib('runm',i,'run','Run')}${ib('editm',i,'edit','Edit')}</span></li>`).join('')}</ul></section>
${ir?`<section><div class="row"><div><h2>Remote buttons</h2><p class="dim">${s.ir.length} of 16 learned</p></div><button class="sp" data-do="addir" ${s.ir.length>15?'disabled':''}>${ICON.add}Learn a button</button></div><ul class="list">${s.ir.map(c=>`<li><span class="tile lit">${ICON.ir}</span><div><h3>${esc(says(c))}</h3><p class="dim">${esc(c.name)}</p></div>${ib(c.odd?'delir':'editir',c.slot,c.odd?'del':'edit',c.odd?'Remove':'Edit')}</li>`).join('')}</ul></section>`:''}
${dp&&d?`<section><h2>Display</h2><div class="duo">${pick('Shows','',[[0,'One page'],[1,'These pages in turn'],[2,'Every setting in turn']].map(([v,t])=>[v,t,d.mode===v]),'','data-disp="mode"')}${d.mode?`<label class="fld"><span>Seconds each</span><input type="number" inputmode="decimal" min="1" max="600" value="${d.dwell}" data-disp="dwell"></label>`:pick('Page','',s.pages.map((g,i)=>[i,pageName(g),d.home===i]),'','data-disp="home"')}</div><label class="fld"><span>Brightness, %</span><input type="number" inputmode="decimal" min="0" max="100" value="${d.bright}" data-disp="bright"></label><h3>Pages</h3><ul class="list">${s.pages.map((g,i)=>`<li><div>${esc(pageName(g))}</div>${btn('pgup',i,ICON.up,`${i?'':'disabled'} aria-label="Move ${esc(pageName(g))} up"`)}${btn('pgdel',i,'Remove')}</li>`).join('')}</ul>${s.pages.length<16?`<select id="pgadd" aria-label="Add a display page"><option value="">Add a page\u2026</option>${N.filter(n=>!s.pages.some(g=>g.n===n[0])&&n[3]!=='t'&&!n[4].o&&!n[4].x&&![54,55,56].includes(n[0])).map(n=>`<option value="${n[0]}">${n[1]}</option>`).join('')}</select>`:''}</section>`:''}
<section><details><summary>Pins</summary><dl class="num">${pinmap().map(([p,u])=>`<dt>GPIO ${p}</dt><dd class="${u==='Free'?'dim':''}">${esc(u)}</dd>`).join('')}</dl></details></section>`;},
system:()=>`<section><h2>Device</h2><label class="fld"><span>Name</span><input type="text" maxlength="31" value="${esc(S().name)}" data-p="name"></label>${fld('Loudest volume allowed','ceil',-60,0,'dB',1)}${opts.links?.length?`<div class="row foot">${opts.links.map(([t],i)=>btn('ext',i,esc(t))).join('')}</div>`:''}</section>
<section><h2>Status</h2><dl class="num"><dt>Firmware</dt><dd>${esc(dev.info.audio)}</dd><dt>Connection</dt><dd>${esc(dev.info.link)}</dd><dt>Serial number</dt><dd>${esc(dev.info.serial)}</dd></dl>${[0,1].map(i=>`<div class="cpu num"><span>Processor core ${i+1}</span><b data-l="${i}"></b><i class="mt"><i></i></i></div>`).join('')}</section>
<section class="wide"><h2>Backup</h2><p class="dim">One file with everything: all presets, the controls and the device settings.${dev.live?' DSPi can only hand over a preset by loading it, so the sound is muted for a few seconds meanwhile.':''}</p><div class="row foot">${ib('bkup','','save','Save a backup','class="go"')}${ib('bkopen','','load','Restore from a file')}${dev.live?'':btn('reset','','Reset demo','class="sp"')}</div><input type="file" id="bkfile" accept=".json,application/json,text/plain" hidden><details class="foot"><summary>As text</summary><textarea id="bak" aria-label="Backup as text" placeholder="Paste a backup here to restore it. After you save one, its text is here too." spellcheck="false">${esc(bktext)}</textarea><div class="row foot">${ib('cpy','','copy','Copy')}${ib('rest','','load','Restore')}</div></details></section>`
};
/* The chosen filter's settings. */
function editor(){
  const c=C(cur),n=+sel.slice(1),p=`s.c.${cur}`;
  if(sel[0]==='x'){const x=c.xo[n],q=`${p}.xo.${n}`;
    return `<div class="row">${filterIcon(x.high?'hp':'lp')}<h2>Crossover ${n+1}</h2><span class="sp">${sw('Crossover on',q+'.on','On')}</span></div>${seg('Kind',q+'.high',[[true,'High-pass'],[false,'Low-pass']])}<div class="duo">${pick('Shape','',Object.entries(FAM).slice(1).map(([k,t])=>[k,t,x.fam===k]),'','id="fam"')}${pick('Slope',q+'.ord',ORD[x.fam].map(o=>[o,o*6+' dB per octave']),'n')}</div>${fld('Frequency',q+'.f',20,20000,'Hz',1,1)}<div class="row foot">${ib('del','','del','Remove')}</div>`;}
  const j=c.bands.findIndex(b=>b.i===n),b=c.bands[j],q=`${p}.bands.${j}`;
  if(sel===''||!b)return '<h2>No filter chosen</h2><p class="dim">Choose one in the list or on the graph.</p>';
  return `<div class="row">${filterIcon(b.t)}<h2>EQ band ${n+1}</h2><span class="sp">${sw('Band on',q+'.on','On')}</span></div>${pick('Type','',Object.entries(TYPES).map(([k,t])=>[k,t,b.t===k]),'','id="type"')}${fld(b.t==='lt'?'Speaker resonance':'Frequency',q+'.f',10,20000,'Hz',1,1)}${GAINED.test(b.t)?fld('Gain',q+'.g',-24,24,'dB',.5):''}${HASQ.test(b.t)?fld(b.t==='lt'?'Speaker Q':'Q',q+'.q',.1,20,'',.05,1):''}${b.t==='lt'?fld('New resonance',q+'.g',10,500,'Hz',1,1)+fld('New Q',q+'.qp',.3,2,'',.05):''}<div class="row foot">${ib('del','','del','Remove')}</div>`;
}
const HINT={'loud.ref':'The level your music was mixed at. At this level nothing is added.','lev.gate':'Leaves near-silence alone, so noise is not lifted.','psy.cut':'Set this to the lowest note your speakers still play well.','psy.orig':'Lower this to protect a small speaker from deep bass.','cross.feed':'Higher keeps the two sides further apart.','tube.drive':'Higher means more distortion.','sub.ceil':'The added bass never gets louder than this.'};
function effect(k){const e=FX[k],f=S().s.fx[k],p='s.fx.'+k+'.';
  const one=q=>{const id=k+'.'+q[0],l=q[1],o=q[2]==='s'?q[3].map((t,i)=>[i,t]):[[0,'Nothing'],...S().s.c.slice(2).map((c,i)=>[i+1,c.name])];
    return `<div>${q[2]==='n'?fld(l,p+q[0],q[3],q[4],q[6],q[5],q[6]==='Hz'):q[2]==='b'?sw(l,p+q[0]):q[2]==='s'&&o.length<5?`<div class="fld"><span>${l}</span>${seg(l,p+q[0],o)}</div>`:pick(l,p+q[0],o,'n')}${HINT[id]?`<p class="dim">${HINT[id]}</p>`:''}</div>`;};
  return `<section class="fxd ${f.on?'':'idle'}">${ib('fx','','back','All effects','class="back"')}<div class="row"><span class="tile${f.on?' lit':' out'}">${fxIcon(k)}</span><div class="ttl"><h2>${e.n}</h2><p class="dim">${e.d}</p></div><span class="sp">${sw(e.n+' on',p+'on','On')}</span></div>${e.w?`<p class="warn">${ICON.warn}<span>${e.w}</span></p>`:''}${k==='loud'||k==='cross'?`<svg class="plot fxg" data-g="${k}" role="img" aria-label="${e.n} curve"></svg>`:''}<div class="ps">${e.p.filter(q=>typeof q.at(-1)!=='function'||q.at(-1)(f)).map(one).join('')}</div>${e.m?`<h3>Applies to</h3><div class="picks">${f.m.map((v,i)=>btn('tog',`${p}m.${i}`,e.m==='p'?`Outputs ${2*i+1} and ${2*i+2}`:esc(C(2+i).name),`aria-pressed="${v}"`)).join('')}</div>`:''}<div class="row foot">${ib('fxdef',k,'reset','Back to defaults')}</div></section>`;}
const LAY={two:['2-way',c=>{set2(c,1,'Woofer',X(),X('lr',4,2200));set2(c,2,'Tweeter',X('lr',4,2200),X());off2(c,3);off2(c,4);},[[3.5,8]]],
 twosub:['2-way + sub',c=>{set2(c,1,'Woofer',X('lr',4,80),X('lr',4,2200));set2(c,2,'Tweeter',X('lr',4,2200),X());set2(c,3,'Sub',X(),X('lr',4,80),1);off2(c,4);},[[3.5,8],true]],
 three:['3-way',c=>{set2(c,1,'Woofer',X(),X('lr',4,350));set2(c,2,'Midrange',X('lr',4,350),X('lr',4,3000));set2(c,3,'Tweeter',X('lr',4,3000),X());off2(c,4);},[[3.5,5.5,8]]],
 four:['3-way + sub',c=>{set2(c,1,'Woofer',X('lr',4,80),X('lr',4,350));set2(c,2,'Midrange',X('lr',4,350),X('lr',4,3000));set2(c,3,'Tweeter',X('lr',4,3000),X());set2(c,4,'Sub',X(),X('lr',4,80),1);},[[3.5,5.5,8],true]]};
const set2=(c,n,name,hp,lp,mono)=>[0,1].forEach(k=>{c[n*2+k]=Object.assign(ch(`${name} ${'LR'[k]}`,k,true,mono),{xo:xoSet(hp,lp)});});
const off2=(c,n)=>[0,1].forEach(k=>{c[n*2+k]=ch(`Output ${n*2+k-1}`,k,false);});
function pinmap(){
  if(dev.live)return [...S().cs.flatMap(c=>c.pins.map(p=>[p,partName(c)])),...(dev.freePins??[]).map(p=>[p,'Free'])].sort((a,b)=>a[0]-b[0]);
  const u=new Map([[4,'S/PDIF input'],[12,'Control link, transmit'],[13,'Control link, receive'],[32,'I2S input'],[34,'I2S bit clock'],[35,'I2S word clock'],...BOARD.slots.map((p,i)=>[p,`DAC outputs ${i*2+1} and ${i*2+2}`])]);
  [...BOARD.free,...BOARD.adc].forEach(p=>u.set(p,'Free'));
  S().cs.forEach(c=>c.pins.forEach(p=>u.set(p,partName(c))));
  return [...u].sort((a,b)=>a[0]-b[0]);
}

/* ---------- 8. Curves ---------- */
let geo=null,R=12;
/* The graph's top. It grows with the largest gain, but only between gestures. The bottom is one and a half times as deep. */
const scale=()=>{const m=Math.max(9,...[cur,...cmp].flatMap(i=>C(i).bands.map(b=>GAINED.test(b.t)?Math.abs(b.g)+2:0)));return [12,18,24].find(r=>r>=m)??26;};
const FT=[[20,'20'],[50,'50'],[100,'100'],[200,'200'],[500,'500'],[1000,'1k'],[2000,'2k'],[5000,'5k'],[10000,'10k'],[20000,'20k']];
const xof=W=>f=>W*Math.log(Math.max(20,f)/20)/Math.log(1000);
function grid(W,H,x,y,hi,lo,st){let h='';
  for(let d=Math.ceil(lo/st)*st;d<hi;d+=st)h+=`<path d="M0 ${y(d).toFixed(1)}H${W}" class="${d?'gl':'gz'}"/>${y(d)>H-26?'':`<text x="8" y="${(y(d)-5).toFixed(1)}">${sg(d)} dB</text>`}`;
  for(const [f,t] of FT){const e=f===20?'start':f===20000?'end':'middle';if(W<420&&/^(50|200|2k|5k|20k)$/.test(t))continue;h+=`<path d="M${x(f).toFixed(1)} 0V${H-20}" class="gl"/><text x="${x(f)+(f===20?8:f===20000?-8:0)}" y="${H-6}" text-anchor="${e}">${t}</text>`;}return h;}
const curve=(fn,x,y,H)=>GRID.map(f=>x(f).toFixed(1)+' '+Math.max(-9,Math.min(H+9,y(fn(f)))).toFixed(1)).join('L');
/* The handles of the channel being tuned. A shelf has half its gain at its own frequency. */
const dots=()=>[...C(cur).bands.map(b=>({id:'b'+b.i,f:b.f,on:b.on,db:/^[lh]s/.test(b.t)?b.g/2:GAINED.test(b.t)?b.g:/^(lp|hp)/.test(b.t)?-3:0})),...C(cur).xo.map((x,n)=>({id:'x'+n,f:x.f,on:x.on,off:x.fam==='off',db:x.fam==='lr'?-6:-3})).filter(x=>!x.off)];
const doty=(d,g)=>Math.max(9,Math.min(g.H-29,g.y(d.db)));
function plot(){
  qa('svg[data-g]').forEach(fxplot);
  const v=$('plot');if(!v)return;const W=v.clientWidth,H=v.clientHeight;if(!W)return;
  const c=C(cur),eq=S().s.eq,x=xof(W),y=d=>(H-20)*(R-d)/(2.5*R);geo={x,y,W,H};
  let h=grid(W,H,x,y,R,-1.5*R,R/2);
  const b=sel[0]==='b'&&c.bands.find(b=>'b'+b.i===sel),xs=sel[0]==='x'&&c.xo[+sel.slice(1)],one=b?f=>biquad(b,f):xs&&xs.fam!=='off'?f=>xo(xs,f,xs.high):null;
  if(one)h+=`<path d="M0 ${y(0)}L${curve(one,x,y,H-20)}L${W} ${y(0)}Z" class="area"/>`;
  h+=`<path d="M${curve(f=>shape(c,f,eq),x,y,H)}L${W} ${H}L0 ${H}Z" class="area all"/>`;
  for(const i of cmp)h+=`<path d="M${curve(f=>shape(C(i),f,eq),x,y,H)}" class="cv cmp" style="stroke:${color(i)}"/>`;
  h+=`<path d="M${curve(f=>shape(c,f,eq),x,y,H)}" class="cv"/>`;
  for(const d of dots()){const px=x(d.f),py=doty(d,geo),r=d.id===sel?12:10;h+=d.id[0]==='x'?`<rect data-h="${d.id}" x="${(px-r).toFixed(1)}" y="${(py-r).toFixed(1)}" width="${2*r}" height="${2*r}" rx="5" class="${d.id===sel?'dot me':'dot'}${d.on?'':' no'}"/>`:`<circle data-h="${d.id}" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${r}" class="${d.id===sel?'dot me':'dot'}${d.on?'':' no'}"/>`;h+=`<text x="${px.toFixed(1)}" y="${(py+4.3).toFixed(1)}" class="dn${d.id===sel?' me':''}">${+d.id.slice(1)+1}</text>`;}
  v.innerHTML=h;
  $('read').textContent=b?`${TYPES[b.t]}, ${hz(b.f)}${GAINED.test(b.t)?`, ${sg(b.g)} dB`:''}${HASQ.test(b.t)?`, Q ${+b.q.toFixed(2)}`:''}`:xs&&xs.fam!=='off'?`${xs.high?'High-pass':'Low-pass'}, ${hz(xs.f)}`:where(cur);
}
/* Hearing curves of ISO 226:2003: frequency, exponent, level and threshold. */
const ISO=[[20,.532,-31.6,78.5],[25,.506,-27.2,68.7],[31.5,.48,-23,59.5],[40,.455,-19.1,51.1],[50,.432,-15.9,44],[63,.409,-13,37.5],[80,.387,-10.3,31.5],[100,.367,-8.1,26.5],[125,.349,-6.2,22.1],[160,.33,-4.5,17.9],[200,.315,-3.1,14.4],[250,.301,-2,11.4],[315,.288,-1.1,8.6],[400,.276,-.4,6.2],[500,.267,0,4.4],[630,.259,.3,3],[800,.253,.5,2.2],[1000,.25,0,2.4],[1250,.246,-2.7,3.5],[1600,.244,-4.1,1.7],[2000,.243,-1,-1.3],[2500,.243,1.7,-4.2],[3150,.243,2.5,-6],[4000,.242,1.2,-5.4],[5000,.242,-2.1,-1.5],[6300,.245,-7.1,6],[8000,.254,-11.2,12.6],[10000,.271,-10.7,13.9],[12500,.301,-3.1,12.3]];
const phon=([,a,L,T],n)=>10/a*Math.log10(4.47e-3*(10**(.025*n)-1.15)+(.4*10**((T+L)/10-9))**a)-L+94;
function fxplot(v){
  const W=v.clientWidth,H=v.clientHeight,k=v.dataset.g,f=S().s.fx[k];if(!W)return;
  const x=xof(W),[hi,lo,st]=k==='loud'?[30,-5,10]:[8,-34,10],y=d=>(H-20)*(hi-d)/(hi-lo),line=(p,c)=>`<path class="cv" d="M${p.map(([a,b])=>x(a).toFixed(1)+' '+Math.min(H-21,y(b)).toFixed(1)).join('L')}" style="stroke:${c}"/>`,key=(t,c,n)=>`<text x="${W-10}" y="${20+n*17}" text-anchor="end" style="fill:${c}">${t}</text>`;
  let h=grid(W,H,x,y,hi,lo,st);
  if(k==='loud'){const lv=Math.max(20,Math.min(90,f.ref+Math.max(-60,S().vol))),ref=Math.min(90,f.ref);
    h+=line(ISO.map(r=>[r[0],(r[0]>1000&&!f.treb)?0:Math.min(32,((phon(r,lv)-lv)-(phon(r,ref)-ref))*f.amt/100)]),'var(--acc)')+key(`Added at ${minus(+S().vol.toFixed(1))} dB volume`,'var(--acc)',0);}
  else{/* The bs2b crossfeed: a low-passed copy for the far ear, and a gentle treble lift for the near one. */
    const [fc,fd]=[[700,4.5],[700,6],[650,9.5],[f.f,f.feed]][f.pre],g=-5/6*fd-3,Gl=10**(g/20),Gh=1-10**((fd/6-3)/20),fh=fc*2**((g-20*Math.log10(Gh))/12);
    h+=line(GRID.map(q=>{const r=q/fh,d=1+r*r;return [q,20*Math.log10(Math.hypot(1-Gh/d,Gh*r/d))];}),'var(--acc)')+line(GRID.map(q=>[q,20*Math.log10(Gl/Math.hypot(1,q/fc))]),'var(--c4)')+key('Near ear','var(--acc)',2.2)+key('Far ear','var(--c4)',3.2);}
  v.innerHTML=h;
}
const fillin=e=>{const v=e.type==='range'?at(e):+get(e.dataset.p).toFixed(e.dataset.p.endsWith('.f')&&get(e.dataset.p)>=1000?0:2);if(+e.value!==v||e.value==='')e.value=v;if(e.type==='range')e.style.setProperty('--f',(100*(e.value-e.min)/(e.max-e.min)).toFixed(1)+'%');};
/* Puts the state into every field on screen, except the one in use. */
function sync(skip){
  qa('input[type=range][data-p],#main input[type=number][data-p],#top input[type=number][data-p]').forEach(e=>{if(e===skip||(e===document.activeElement&&e.type==='number'&&skip!==null))return;try{fillin(e);}catch{/* Its band is gone; the next draw removes it. */}});
  qa('[data-t]').forEach(e=>{try{e.textContent=FM[e.dataset.f](get(e.dataset.t));}catch{/* As above. */}});plot();turn();wires();
}
const live=sync;
function draw(){
  const a=document.activeElement,f=host.contains(a)&&(a.dataset.p||a.dataset.do||a.id)&&!a.closest('dialog')?a.dataset.p?`[data-p="${a.dataset.p}"][type="${a.type}"]`:a.dataset.do?`[data-do="${a.dataset.do}"][data-i="${a.dataset.i}"]`:'#'+a.id:'';
  if(cur>1&&!C(cur).on)cur=0;cmp=cmp.filter(i=>i!==cur&&(i<2||C(i).on));
  if(!dots().some(d=>d.id===sel))sel=dots()[0]?.id??'';
  R=scale();const sx=host.querySelector('[data-sc]')?.scrollLeft||0,link=(k,t)=>btn('go',k,ICON[k]+`<span>${t}</span>`,pg===k?'aria-current="page"':'');
  $('nav').innerHTML=`<b class="name">${esc(S().name)}</b>${NAV.map(([g,l])=>`<h3>${g}</h3>${l.map(p=>link(p[0],p[1])).join('')}`).join('')}<p class="dim">${esc(dev.info.audio)}</p>`;
  $('bar').innerHTML=`${more?`<div class="sheet">${NAV.flatMap(g=>g[1]).filter(p=>!BAR.includes(p[0])).map(p=>link(p[0],p[1])).join('')}</div>`:''}<div class="tabs">${BAR.map(k=>link(k,NAV.flatMap(g=>g[1]).find(p=>p[0]===k)[2]??TITLE(k))).join('')}${btn('more','',ICON.more+'<span>More</span>',`aria-expanded="${more}" ${BAR.includes(pg)?'':'aria-current="page"'}`)}</div>`;
  heads();$('main').className='p-'+pg;$('main').innerHTML=PG[pg]();const sc=host.querySelector('[data-sc]');if(sc)sc.scrollLeft=sx;sync(null);
  watch();
  S().cs.forEach(c=>$('l'+c.slot)?.classList.toggle('lit',lit(c)));
  if(f)host.querySelector(f)?.focus({preventScroll:true});
}

/* ---------- 8a. The analyzer: what the channel being tuned plays, in third-octave bands behind its curve ---------- */
let seen='';
/* Tells the device what to measure, only when that changes. It costs DSPi some work, so nothing is measured while nobody looks. */
function watch(){const ch=pg==='eq'&&rta&&!document.hidden?cur:null,avg=hears(cur)?1000:100,key=ch===null?'':ch+' '+avg;if(key===seen)return;seen=key;
  dev.analyze(ch,avg).catch(e=>{if(seen!==key)return;rta=false;seen='';toast(e.message);if(pg==='eq')draw();});}
let sm=[],hold=[],top=-12,low=0,st0=0,smc=-1;
function scope(t){const v=$('scope');if(!v)return;const W=v.clientWidth,H=v.clientHeight,q=Math.min(2,devicePixelRatio||1);if(!W)return;if(v.width!==Math.round(W*q)||v.height!==Math.round(H*q)){v.width=Math.round(W*q);v.height=Math.round(H*q);}
  const g=v.getContext('2d'),dt=Math.min(200,t-st0);st0=t;g.setTransform(q,0,0,q,0,0);g.clearRect(0,0,W,H);
  const s=rta?dev.spectrum(t/1000):null,msg=rta&&dev.taken?'Another app is using the analyzer. Switch it off and on here to take it back.':'';if($('rmsg').textContent!==msg)$('rmsg').textContent=msg;
  if(smc!==cur){smc=cur;sm=[];hold=[];}if(!s)return;
  const up=slow.matches?1:1-Math.exp(-dt/50),dn=slow.matches?1:1-Math.exp(-dt/160);
  s.db.forEach((d,k)=>{const a=sm[k]??-121;sm[k]=a+(d-a)*(d>a?up:dn);hold[k]=s.peak[k];});
  // The scale's top follows the music in steps of 12 dB: up at once, down after two quiet seconds.
  const m=Math.max(...hold.filter((_,k)=>dev.centres[k]>18)),want=Math.max(-48,Math.min(0,Math.ceil((m+4)/12)*12));if(want>=top){top=want;low=t;}else if(t-low>2000){top-=12;low=t;}
  const SPAN=72,B=H-20,y=d=>B*(top-d)/SPAN,x=xof(W);g.font='11px Saira,sans-serif';g.textAlign='right';
  dev.centres.forEach((f,k)=>{if(f<18||f>21000)return;const a=x(f*2**(-1/6)),b=Math.min(W,x(f*2**(1/6)))-1.5,h=Math.min(B,B-y(sm[k]));if(h>0){g.fillStyle='rgba(200,222,226,.15)';g.fillRect(a,B-h,b-a,h);}const p=y(hold[k]);if(p<B){g.fillStyle='rgba(214,232,235,.5)';g.fillRect(a,Math.max(0,p),b-a,1.5);}});
  g.fillStyle='#8b9ea3';for(const d of [top-12,top-36,top-60])g.fillText(minus(d)+(d===top-12?' dBFS':''),W-8,y(d)+4);
  if(m<top-SPAN)g.fillText('No signal',W-8,14);
}

/* ---------- 8b. What a control says, shows and does ---------- */
const partName=c=>c.name||PARTS[c.t][0],pageName=g=>g.label||NB0.get(g.n)?.[1]||`Setting ${g.n}`;
const part=slot=>S().cs.find(c=>c.slot===slot);
/* The channels a target mask can name, as [bit, page channel]: outputs, inputs, or both. */
const CHANS={1:[0,1,2,3,4,5,6,7].map(b=>[b,b+2]),2:[[0,0],[1,1]],3:[[0,0],[1,1],...[0,1,2,3,4,5,6,7].map(b=>[b+8,b+2])]};
const picked=(o,tg)=>CHANS[o].filter(([b])=>tg>>b&1).map(([,i])=>i);
/* Their names, with a linked pair as one. */
const chtxt=(o,tg)=>{const l=picked(o,tg),t=[...new Set(l.map(i=>l.includes(i^1)&&paired(i)?title(i):C(i).name))];return t.length>3?`${t.length} channels`:t.join(', ');};
/* The choices of a list setting: [value, name]. */
const choices=n=>n===7?S().sources.filter(x=>!x[2]):n===6?S().presets.map((p,i)=>[i,p?p.name:`Slot ${i+1}`]):n===52?S().macros.map((m,i)=>[i,m.name]).filter(m=>m[1]):(NB0.get(n)[4].l??[]).map((t,i)=>[i,t]);
const vtxt=(n,v)=>{const [,,,k,o]=NB.get(n);return k==='b'?(v?'on':'off'):k==='e'?((n===7?S().sources:choices(n)).find(c=>c[0]===v)?.[1]??v):`${minus(v)} ${o.u}`;};
function says(c){
  if(c.odd||(!BOX(c.t)&&!NB.has(c.n)))return 'Set up in another app, with something this page cannot show';
  if(c.t==='ir')return 'Receives remote buttons';if(c.t==='disp')return MODELS[c.model];
  if(c.t==='aux')return c.on?'On':'Off';if(c.t==='dim')return c.on?`On, ${c.lev} %`:'Off';
  const nn=NB.get(c.n),k=nn[3],a=c.a,w=(c.t==='btn'&&c.ev?EVT[c.ev]+': ':'')+(c.wait?`wait ${c.wait} ms, `:'');
  const l=nn[4].o?`${chtxt(nn[4].o,c.tg)}: ${nn[1].replace(/^(Output|Input) | of a channel$/g,'').toLowerCase()}`:nn[4].x?(part(c.tg)?partName(part(c.tg)):nn[1])+(nn[4].x===2?' brightness':''):nn[1];
  if(a===A.TRIG)return w+(c.n===8?'Clear the clipping warning':l);if(c.n===52)return w+(a===A.EQ?'Lit while running ':'Run ')+vtxt(52,c.val);
  if(a===A.SET)return `${w}${l} ${k==='b'?'':'to '}${vtxt(c.n,c.val)}`;if(a===A.EQ)return `${l} ${k==='b'?'':'is '}${vtxt(c.n,c.val)}`;if(a===A.ABOVE)return `${l} above ${vtxt(c.n,c.val)}`;
  if(a===A.INC||a===A.DEC)return `${w}${l} ${VERB(a,k).toLowerCase()}`;if(a===A.TOG)return `${w}${l} on or off`;if(a===A.MOM)return `${w}${l} while held`;if(a===A.ADJ)return `${l}, ${vtxt(c.n,c.lo)} to ${vtxt(c.n,c.hi)}`;return w+l;
}
const tryit=c=>/^(aux|dim)$/.test(c.t)?btn('auxt',c.slot,c.on?'Turn off':'Turn on'):dev.live?'':c.t==='enc'?`<button data-do="turn" data-i="${c.slot}:-1" aria-label="Turn left">${ICON.less}</button><button data-do="turn" data-i="${c.slot}:1" aria-label="Turn right">${ICON.add}</button>`:c.t==='btn'?btn('press',c.slot,c.a===A.MOM?'Hold':'Press'):c.t==='sw'?btn('press',c.slot,'Flip'):'';
/* What follows plays the controls on the simulated board; a real DSPi does this itself. */
let running=-1;
function val(n,tg){const o=NB.get(n)[4],s=S(),i=o.o?picked(o.o,tg)[0]??2:0;
  if(o.p)return get(o.p);if(o.k)return C(i)[o.k];if(o.lim)return s.lim[i-2][o.lim];if(o.x)return o.x===1?!!part(tg)?.on:part(tg)?.lev??0;
  return n===7?s.source:n===6?s.preset:n===9?!s.s.eq:n===52?running:n===29?s.source===1:n===31?s.source===0:n===51?-12:n===53?38:0;}
let lastp=1;
function setv(n,tg,v){const o=NB.get(n)[4],k=NB.get(n)[3];
  if(k==='b')v=!!v;if(k==='c')v=+Math.max(o.a,Math.min(o.b,v)).toFixed(2);
  if(o.p)put(o.p,v);else if(o.k)picked(o.o,tg).forEach(i=>put(`s.c.${i}.${o.k}`,v));
  else if(o.lim)picked(o.o,tg).forEach(i=>put(`lim.${i-2}.${o.lim}`,v));
  else if(o.x){if(part(tg))part(tg)[o.x===1?'on':'lev']=v;}
  else if(n===7)put('source',v);else if(n===9)put('s.eq',!v);
  else if(n===6&&S().presets[v]){if(v!==S().preset)lastp=S().preset;put('s',clone(S().presets[v].s));put('preset',v);}}
/* Does what a control would do, on the simulated board. dir: an encoder's direction. */
function fire(c,dir=1){
  const {n,a,tg}=c,[,,,k,o]=NB.get(n),v=val(n,tg);
  if(n===52)return run(c.val);
  if(a===A.TRIG){if(n===79)DO.save();else if(n===48){const p=S().presets[S().preset];if(p)put('s',clone(p.s));}else if(n===109)setv(6,0,lastp);return;}
  if(a===A.TOG||a===A.FOL||a===A.MOM)return setv(n,tg,!v);if(a===A.SET)return setv(n,tg,c.val);
  const d=(a===A.DEC?-1:a===A.INC?1:dir)*(c.rev?-1:1);
  if(k==='c')return setv(n,tg,v+d*(c.step||(o.u==='%'?5:1)));
  const z=choices(n).length;let x=v;for(let i=0;i<z;i++){x=(x+d+z)%z;if(n!==6||S().presets[x])break;}setv(n,tg,x);
}
async function run(i){const m=S().macros[i];if(!m||running>=0)return;running=i;
  for(const t of m.steps){if(t.wait)await new Promise(q=>setTimeout(q,t.wait));begin();fire(t);commit();}
  running=-1;draw();toast(m.steps.length?m.name+' done':m.name+' has no steps');}
const lit=c=>{if(c.t==='aux'||c.t==='dim')return c.on;const v=val(c.n,c.tg);return c.a===A.EQ?+v===+c.val:c.a===A.ABOVE?v>=c.val:c.a===A.LEVEL?v>NB.get(c.n)[4].a:false;};

/* ---------- 9. Actions ---------- */
const mine=()=>{const n=+sel.slice(1);return sel[0]==='x'?`xo.${n}`:`bands.${C(cur).bands.findIndex(b=>b.i===n)}`;};
const setBands=l=>put(`s.c.${cur}.bands`,l.sort((a,b)=>a.i-b.i));
function addBand(f,g){const c=C(cur),n=Array.from({length:BANDS},(_,i)=>i).find(i=>!c.bands.some(b=>b.i===i));if(n==null)return toast('All ten bands are in use');sel='b'+n;act(()=>setBands([...clone(c.bands),band('pk',f,g,1,n)]));}
const DO={
  go:k=>{pg=k;more=false;draw();$('main').scrollTop=0;if(k==='controls'&&dev.live&&dev.catalog)refresh();},more:()=>{more=!more;draw();},
  undo:()=>{if(undo.length){dev.restore(...undo.pop());pend=null;store();draw();toast('Undone');}},
  tog:p=>act(()=>put(p,!get(p))),put:x=>{const [p,v]=x.split(':');act(()=>put(p,/^(true|false)$/.test(v)?v==='true':+v));},
  ch:i=>{cur=+i;sel='';draw();const b=host.querySelector('.chan [aria-pressed=true]').parentNode,s=b.parentNode;s.scrollLeft=b.offsetLeft-s.offsetLeft-60;},cmp:i=>{i=+i;cmp=cmp.includes(i)?cmp.filter(j=>j!==i):[...cmp,i];draw();},pick:k=>{sel=k;draw();},
  addb:()=>{const f=[1000,100,3000,300,8000,50,500,5000,150,2000].find(f=>!C(cur).bands.some(b=>Math.abs(Math.log2(b.f/f))<.4))??1000;addBand(f,0);},
  addx:()=>{const c=C(cur),n=c.xo.findIndex(x=>x.fam==='off'),hi=!c.xo.some(x=>x.fam!=='off'&&x.high);sel='x'+n;act(()=>put(`s.c.${cur}.xo.${n}`,X('lr',4,hi?80:2000,hi)));},
  del:()=>act(()=>{const n=+sel.slice(1);if(sel[0]==='x')put(`s.c.${cur}.xo.${n}`,X());else setBands(clone(C(cur).bands).filter(b=>b.i!==n));},'Removed'),
  flat:()=>act(()=>{put(`s.c.${cur}.bands`,[]);if(cur>1)put(`s.c.${cur}.xo`,xoSet());},'All filters of this channel are removed'),
  copy:i=>{clip=clone(C(i));draw();toast(`Copied the filters of ${clip.name}`);},paste:i=>act(()=>{put(`s.c.${i}.bands`,clone(clip.bands));if(i>1&&clip.xo.length)put(`s.c.${i}.xo`,clone(clip.xo));},`Pasted the filters of ${clip.name}`),
  teststart:()=>runTest(),teststop:()=>dev.testStop().then(draw,e=>toast(e.message)),
  ttype:k=>{tst.type=k;if(dev.test.on)runTest();draw();},
  tout:i=>{i=+i;tst.outs=!tst.many?[i]:tst.outs.includes(i)?tst.outs.filter(j=>j!==i):[...tst.outs,i];if(dev.test.on)runTest();draw();},
  tsee:i=>{cur=+i;sel='';rta=true;DO.go('eq');},
  noise:i=>{if(hears(+i))return DO.teststop();Object.assign(tst,{type:'pink',outs:[+i],many:false});runTest();},
  step:d=>act(()=>put('vol',Math.max(-60,Math.min(0,S().vol+ +d)))),
  srcon:async n=>{n=+n;try{await dev.sourceOn(n,true);}catch(e){return toast(e.message);}act(()=>put('source',n),`${S().sources.find(x=>x[0]===n)[1]} is on${dev.wiring.pins[n]==null?'':` (GPIO ${dev.wiring.pins[n]})`}`);},
  i2sr:r=>job(dev.i2sRate(+r),`I2S runs at ${r/1000} kHz`),
  save:()=>S().presets[S().preset]?job(dev.presetSave(S().preset),'Saved'):DO.saveto(S().preset),
  load:i=>{const p=S().presets[i];if(!p)return DO.saveto(i);const go=()=>{undo=[];return job(dev.presetLoad(+i),`Loaded ${p.name}`);};return dirty()?ask(`<h2>Load ${esc(p.name)}?</h2><p>Changes you haven't saved will be lost.</p>`,'Load',go):go();},
  saveto:i=>ask(`<h2>Save to slot ${+i+1}</h2><label>Name<input type="text" id="pn" name="n" maxlength="31" required value="${esc(S().presets[i]?.name||'')}"></label>`,'Save',d=>job(dev.presetSave(+i,d.get('n').trim()||'Preset '+(+i+1)),'Saved')),
  ren:i=>{const p=S().presets[i];ask(`<h2>Rename preset</h2><label>Name<input type="text" id="pn" name="n" maxlength="31" required value="${esc(p.name)}"></label>`,'Rename',d=>job(dev.presetName(+i,d.get('n').trim()||p.name),'Renamed'));},
  fx:k=>{fx=k;draw();$('main').scrollTop=0;},fxdef:k=>act(()=>{const d=fx0()[k];d.on=S().s.fx[k].on;put('s.fx.'+k,d);},'Default settings are back'),
  // Both sides at half level each, so the sum is no louder than one side.
  route:x=>{const [i,k]=x.split(':');if(plays(+i)===k)return;act(()=>{const old=C(+i).mix,m=k==='none'?old.map(o=>({...o,on:false})):mixTo(+k,k==='both').map((o,n)=>({...o,inv:old[n].inv}));put(`s.c.${i}.mix`,m);});},
  fine:i=>{rt=rt===+i?-1:+i;draw();},
  direct:()=>act(()=>{for(let k=2;k<10;k++)put(`s.c.${k}.mix`,mixTo(k&1));},'Odd outputs play left, even outputs right'),
  ext:i=>opts.links[i][1](),
  lay:k=>act(()=>{const s=clone(S().s);LAY[k][1](s.c);s.link=s.link.map((l,i)=>i?true:l);dev.set('s',s);cur=0;cmp=[];},`${LAY[k][0]} layout set. Check it at low volume.`),
  reread:()=>{readErr='';reading=refresh();draw();},addc:()=>ctl(-1),editc:i=>ctl(+i),delc:i=>dropPart(+i),
  press:i=>act(()=>fire(part(+i))),turn:x=>{const [i,d]=x.split(':');act(()=>fire(part(+i),+d));},auxt:i=>change(()=>dev.setAux(part(+i),!part(+i).on)),
  runm:i=>dev.live?job(dev.runMacro(+i),`${S().macros[i].name} started`):run(+i),addm:()=>mac(S().macros.findIndex(m=>!m.name)),editm:i=>mac(+i),
  addir:()=>learn(),editir:i=>{const c=S().ir.find(c=>c.slot===+i);form(clone(c),'ir',`Remote button, ${esc(c.name)}`,d=>change(()=>dev.saveRemote(d),'Saved'),()=>change(()=>dev.removeRemote(+i),'Removed'));},delir:i=>change(()=>dev.removeRemote(+i),'Removed'),
  pgup:i=>{const l=[...S().pages];[l[i-1],l[i]]=[l[i],l[i-1]];setPages(l);},pgdel:i=>setPages(S().pages.filter((_,j)=>j!=i)),
  cpy:()=>{const t=$('bak');t.select();
    // A page served by the board itself is not https, where browsers leave out the clipboard.
    if(navigator.clipboard)navigator.clipboard.writeText(t.value).then(()=>toast('Copied'),()=>toast('Select the text and copy it'));else toast(document.execCommand('copy')?'Copied':'Select the text and copy it');},
  bkup:()=>saveBackup().catch(e=>{shut();toast(e.message);}),bkopen:()=>$('bkfile').click(),rest:()=>restore($('bak').value),
  reset:()=>act(()=>dev.replace(state0()),'Demo settings are back')
};
/* ---------- 9b. Backup ---------- */
let bktext='';
/* A dialog that stays until the work is done. */
function busy(head){const d=$('dlg');d.innerHTML=`<form method="dialog" class="wait"><h2>${head}</h2><p id="bkstep" role="status"></p><p class="dim">Keep this page open.</p></form>`;d.oncancel=e=>e.preventDefault();d.querySelector('form').onsubmit=e=>e.preventDefault();if(!d.open)d.showModal();return t=>{if($('bkstep'))$('bkstep').textContent=t+'\u2026';};}
function shut(){const d=$('dlg');d.oncancel=null;if(d.open)d.close();}
async function saveBackup(quiet){
  const {backup,notes}=dev.live?await dev.makeBackup(busy('Saving a backup')):{backup:S(),notes:[]};
  bktext=JSON.stringify(backup);
  // Where the demo is shown, pages may not save files.
  if(!dev.live){draw();$('bak').closest('details').open=true;$('bak').scrollIntoView({block:'center'});return toast('Here is the backup as text');}
  const a=document.createElement('a'),u=URL.createObjectURL(new Blob([bktext],{type:'application/json'})),now=new Date(),two=n=>String(n).padStart(2,'0');
  a.href=u;a.download=`dspi-${S().name.replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-|-$/g,'').toLowerCase()||'backup'}-${now.getFullYear()}-${two(now.getMonth()+1)}-${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}.json`;host.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);
  if(quiet)return notes;shut();draw();if(notes.length)told('Backup saved, with notes',notes);else toast('Backup saved');}
function told(head,notes){ask(`<h2>${head}</h2><ul class="list">${notes.map(n=>`<li>${esc(n)}.</li>`).join('')}</ul>`,'OK',()=>{});}
function restore(txt){
  let o=null;try{o=dev.live?dev.readBackup(txt):null;}catch(e){return toast(e.message);}
  if(!o){let old;try{const j=JSON.parse(txt);if(j.kind==='dspi-backup')return toast('That backup is from a real DSPi. The demo can\u2019t use it.');old=check(migrate(j));}catch{return toast('That is not a DSPi backup');}
    return act(()=>dev.replace(old),dev.live?'Sound settings and limiters restored':'Backup restored');}
  const same=o.serial===dev.info.serial,l=o.slots.map((p,i)=>p&&`${i+1} ${p.name}`).filter(Boolean),part=(k,t,x,on)=>`<label class="chk"><input type="checkbox" name="${k}" ${on?'checked':''}><span>${t}<small>${x}</small></span></label>`;
  ask(`<h2>Restore this backup?</h2><p>${esc(o.name)}, ${new Date(o.made).toLocaleString()}</p>${same?'':`<p class="warn">${ICON.warn}<span>It was made on another DSPi. Its pins and controls may not fit this one, so they are left out unless you tick them.</span></p>`}
<div class="bkw">${part('presets','Presets',l.length?`Replaces ${esc(l.join(', '))}. Other slots stay.`:'It has none, only the sound that was playing.',true)}${part('controls','Controls','Replaces all buttons, knobs, lights, macros and remote buttons.',same)}${part('device','Device settings','Name, pins, inputs, output types and limiters. The volume stays as it is now.',same)}</div>
<div class="bkw">${part('first','Save a backup of what is there now first','So you can go back.',true)}</div>`,'Restore',async f=>{
    const what=Object.fromEntries(['presets','controls','device'].map(k=>[k,f.has(k)]));if(!Object.values(what).some(Boolean))return toast('Nothing was ticked');
    try{if(f.has('first'))await saveBackup(true);const notes=await dev.restoreBackup(o,what,busy('Restoring'));catalog();shut();draw();if(notes.length)told('Restored, except',notes);else toast('Backup restored');}
    catch(e){shut();told('The restore stopped',[e.message.replace(/\.$/,''),'Check the presets and the volume. The sound may still be muted']);}});
}
function ask(html,ok,fn,extra=''){
  const d=$('dlg');d.innerHTML=`<form method="dialog">${html}<div class="row"><button type="button" id="dno">Cancel</button>${extra}<button class="go sp" id="dok">${ok}</button></div></form>`;
  $('dno').onclick=()=>d.close();d.querySelector('form').onsubmit=e=>{e.preventDefault();const f=new FormData(e.target);d.close();fn(f);};d.oncancel=null;d.showModal();
}
/* One editor for a wired part, a macro step and a remote button. */
function form(d,mode,head,ok,del,PINS={}){
  const fresh=d.fresh;delete d.fresh;
  const all=S().cs.filter(c=>mode!=='part'||c.slot!==d.slot),dl=$('dlg'),t0=()=>mode==='part'?d.t:mode==='step'?'step':'btn';
  /* Pins this board has already wired to something come last, with a note. */
  const spare=l=>[...l].sort((a,b)=>!!BOARD.wired[a]-!!BOARD.wired[b]||a-b),pinTxt=p=>p+(BOARD.wired[p]?` (${BOARD.wired[p]})`:'');
  const freeP=()=>{const p=PINS[d.t]??{free:[],shared:[]};return d.t==='btn'?[...p.free,...p.shared.filter(x=>all.every(c=>!c.pins.includes(x)||c.ev!==d.ev))]:p.free;};
  /* A display's bus takes an even pin for data and the next one for the clock. */
  const buses=()=>(PINS.disp?.free??[]).filter(p=>p%2===0&&PINS.disp.clock.includes(p+1)).map(p=>[p,p+1]).sort((a,b)=>!!(BOARD.wired[a[0]]||BOARD.wired[a[1]])-!!(BOARD.wired[b[0]]||BOARD.wired[b[1]]));
  const auxs=x=>all.filter(c=>c.t==='dim'||(x===1&&c.t==='aux')).map(c=>[c.slot,`${partName(c)}, GPIO ${c.pins[0]}`]);
  const sel=(l,k,o)=>`<label>${l}<select id="d-${k}" data-d="${k}">${o.map(([v,x])=>`<option value="${v}"${String(d[k])===String(v)?' selected':''}>${esc(x)}</option>`).join('')}</select></label>`;
  const inp=(l,k,a,b,u)=>`<label>${l}${u?`, ${u}`:''}<input type="number" step="any" inputmode="decimal" id="d-${k}" data-d="${k}" min="${a}" max="${b}" value="${d[k]}"></label>`;
  const chk=(l,k)=>`<label class="sw"><input type="checkbox" id="d-${k}" data-d="${k}" ${d[k]?'checked':''}>${l}</label>`;
  const nouns=()=>N.filter(n=>acts(t0(),n[0]).length&&(!n[4].x||auxs(n[4].x).length)&&(n[0]!==52||S().macros.some(m=>m.name))&&(![54,55,56].includes(n[0])||S().cs.some(c=>c.t==='disp')));
  const first=o=>{const l=CHANS[o].filter(([,i])=>i<2||C(i).on),[b,i]=l[0]??[0,2];return S().s.link[i>>1]?3<<(b&~1):1<<b;};
  function fix(k){
    if(k==='t')d.acc=d.t==='enc';
    if(BOX(d.t)&&mode==='part')return pins();
    if(!nouns().some(n=>n[0]===d.n)){d.n=nouns()[0][0];k='n';}
    const [,,,kd,o]=NB.get(d.n),as=acts(t0(),d.n);if(!as.includes(d.a)){d.a=as[0];k=k||'a';}
    if(k==='n'||k==='t'){d.lo=o.a??0;d.hi=o.b??0;d.step=0;d.val=kd==='c'?(o.a<0?Math.max(o.a,Math.min(o.b,o.b>0?0:-20)):Math.round((o.a+o.b)/2)):kd==='b'?1:choices(d.n)[0]?.[0]??0;d.tg=o.x?auxs(o.x)[0][0]:o.o?first(o.o):0;}
    if(mode==='part')pins();
  }
  function pins(){const n=PARTS[d.t][1],f=spare(freeP());
    if(d.t==='disp'){const q=buses();if(!q.some(p=>p[0]===d.pins[0]&&p[1]===d.pins[1]))d.pins=q[0]?[...q[0]]:[];return;}
    d.pins=d.pins.slice(0,n).map(p=>f.includes(p)?p:null);for(let j=0;j<n;j++)if(d.pins[j]==null)d.pins[j]=f.find(p=>!d.pins.includes(p));if(d.pins.some(p=>p==null))d.pins=[];}
  function body(){
    let h='';const box=mode==='part'&&BOX(d.t);
    if(mode==='part'){h+=sel('Part','t',Object.entries(PARTS).filter(([k])=>(!/ir|disp/.test(k)||!all.some(c=>c.t===k))&&(k===d.t||(k==='disp'?buses().length:PINS[k]?.free.length||(k==='btn'&&PINS.btn?.shared.length)))).map(([k,v])=>[k,v[0]]));if(d.t==='btn')h+=sel('When','ev',EVT.map((e,j)=>[j,e]));}
    if(!box){const [,,,kd,o]=NB.get(d.n),as=acts(t0(),d.n),g=[...new Set(nouns().map(n=>n[2]))];
      h+=`<label>${/led|pwm/.test(d.t)&&mode==='part'?'Shows':'Controls'}<select id="d-n" data-d="n">${g.map(q=>`<optgroup label="${q}">${nouns().filter(n=>n[2]===q).map(n=>`<option value="${n[0]}"${n[0]===d.n?' selected':''}>${n[1]}</option>`).join('')}</optgroup>`).join('')}</select></label>`;
      if(o.o)h+=`<fieldset><legend>${o.o===1?'Outputs':o.o===2?'Inputs':'Channels'}</legend>${CHANS[o.o].map(([b,i])=>`<label class="chk"><input type="checkbox" id="d-b${b}" data-d="tg" data-b="${b}" ${d.tg>>b&1?'checked':''}>${esc(C(i).name)}</label>`).join('')}</fieldset>`;if(o.x)h+=sel('Which one','tg',auxs(o.x));
      if(as.length>1)h+=sel('Action','a',as.map(a=>[a,VERB(a,kd)]));
      if([A.SET,A.EQ,A.ABOVE].includes(d.a))h+=kd==='c'?inp(d.a===A.ABOVE?'Light above':'Value','val',o.a,o.b,o.u):sel(d.n===52?'Which macro':d.a===A.EQ?'Light when it is':'Set to','val',kd==='b'?[[1,'On'],[0,'Off']]:choices(d.n));
      if([A.STEP,A.INC,A.DEC].includes(d.a)){if(kd==='c')h+=inp('Each step (0 for the usual)','step',0,o.log?4:40,o.log?'octaves':o.u);if(kd==='c'&&d.a!==A.STEP&&mode!=='step'&&!d.ev)h+=chk('Keep going while held','rep');if(kd==='e'&&d.n!==56)h+=chk('Start again after the last one','wrap');}
      if(d.a===A.ADJ||d.a===A.LEVEL)h+=inp('Lowest','lo',o.a,o.b,o.u)+inp('Highest','hi',o.a,o.b,o.u);
      if(mode==='step')h+=inp('Wait before this step','wait',0,60000,'ms');}
    if(mode==='part'){
      const f=spare(freeP());
      if(d.t==='disp')h+=sel('Model','model',MODELS.slice(1).map((m,j)=>[j+1,m]))+`<label>Pins, SDA and SCL<select id="d-pp" data-d="pp">${buses().map(p=>`<option${p[0]===d.pins[0]?' selected':''}>${p.join('/')}</option>`).join('')}</select></label>`;
      else h+=d.pins.map((v,j)=>`<label>${d.pins.length>1?'Pin '+'AB'[j]:'Pin'}<select id="d-p${j}" data-d="p${j}">${f.map(p=>`<option value="${p}"${p===v?' selected':''}>${pinTxt(p)}</option>`).join('')}</select></label>`).join('');
      if(!d.pins.length)h+='<p class="warn">No free pins for this part.</p>';
      if(/^(aux|dim)$/.test(d.t)){h+=sel('After power-on','boot',[[0,'Off'],[1,'On'],[2,'As it was last']]);if(d.t==='dim'&&d.boot<2)h+=inp('Brightness after power-on','blev',0,100,'%');}
      if(/^(dim|pwm)$/.test(d.t))h+=inp('Brightest','max',1,100,'%');
      if(/enc|pot/.test(d.t))h+=chk('Reverse direction','rev');if(d.t==='enc')h+=chk('Faster when spun quickly','acc');
      if(/btn|sw|led|pwm|aux|dim/.test(d.t))h+=chk(/btn|sw/.test(d.t)?'Wired to 3.3 V, not ground':'Active low','inv');
      h+=`<label>Name, optional<input type="text" id="d-name" data-d="name" maxlength="31" value="${esc(d.name)}"></label>`;}
    return h;}
  fix(fresh&&mode==='part'?'t':'');
  dl.innerHTML=`<form method="dialog"><h2>${head}</h2><div id="fb" style="display:grid;gap:14px">${body()}</div><p id="fe" role="alert" class="bad"></p><div class="row"><button type="button" id="dno">Cancel</button>${del?'<button type="button" id="ddel">Remove</button>':''}<button class="go sp" id="dok">Done</button></div></form>`;
  const read=e=>{const k=e.dataset.d;if(k==='pp')d.pins=e.value.split('/').map(Number);else if(/^p\d$/.test(k))d.pins[+k[1]]=+e.value;else if(k==='tg'&&e.dataset.b)d.tg=e.checked?d.tg|1<<e.dataset.b:d.tg&~(1<<e.dataset.b);else if(e.type==='number'){const v=Math.max(+e.min,Math.min(+e.max,+e.value||0));d[k]=v;}else d[k]=e.type==='checkbox'?e.checked:k==='t'||k==='name'?e.value:+e.value;return k;};
  $('fb').onchange=e=>{const k=read(e.target);if(k==='name')return;fix(k);const id=e.target.id;$('fb').innerHTML=body();$(id)?.focus();};
  $('dno').onclick=()=>dl.close();if(del)$('ddel').onclick=()=>{dl.close();del();};
  dl.querySelector('form').onsubmit=e=>{e.preventDefault();dl.querySelectorAll('input[data-d]').forEach(read);
    const er=mode==='part'&&!d.pins.length?'There is no free pin for this part.':new Set(d.pins).size<d.pins.length?'Pick two different pins.':(d.a===A.ADJ||d.a===A.LEVEL)&&!BOX(d.t)&&d.lo>=d.hi?'Lowest must be below highest.':!BOX(d.t)&&NB.get(d.n)[4].o&&!d.tg?'Choose at least one channel.':'';if(er){$('fe').textContent=er;return;}
    d.name=d.name.trim();dl.close();ok(d);};
  if(!dl.open)dl.showModal();
}
async function ctl(i){
  const cur=part(i),used=new Set(S().cs.map(c=>c.slot)),slot=cur?i:Array.from({length:MAXC},(_,k)=>k).find(k=>!used.has(k));let pins;
  try{pins=await dev.pinsFor(slot,Object.keys(PARTS));}catch(e){return toast(e.message);}
  form(cur?clone(cur):rec0('btn',{slot,fresh:true}),'part',cur?'Edit control':'Add control',d=>change(()=>dev.saveControl(d),cur?'Saved':'Added'),cur?()=>dropPart(i):null,pins);
}
/* Removing an output also removes what switches it. */
function dropPart(i){
  const uses=c=>!c.odd&&!BOX(c.t)&&NB.get(c.n)?.[4].x&&c.tg===i;
  return change(()=>dev.removeControls([...S().cs.filter(c=>c.slot!==i&&uses(c)).map(c=>c.slot),i],S().ir.filter(uses).map(c=>c.slot),S().macros.map((m,k)=>[k,m]).filter(([,m])=>m.steps.some(uses)).map(([k,m])=>[k,{...m,steps:m.steps.filter(t=>!uses(t))}])),'Control removed');
}
function setPages(l){const d=S().disp,home=l.indexOf(S().pages[d.home]);return change(()=>dev.saveDisplay(l,{...d,home:Math.max(0,home)}));}
/* Waits for a press on the remote, then asks what it should do. */
async function learn(){
  const stop=new AbortController(),d=$('dlg');
  d.innerHTML='<form method="dialog"><h2>Learn a button</h2><p role="status">Point the remote at the receiver and press the button once.</p><div class="row"><button id="dno">Cancel</button></div></form>';
  d.onclose=()=>stop.abort();d.showModal();
  let got,why='No button was received. Try again closer to the receiver.';try{got=await dev.learn(stop.signal);}catch(e){why=e.message;}
  d.onclose=null;const off=stop.signal.aborted;if(d.open)d.close();if(off&&!got)return;if(!got)return toast(why);
  const old=S().ir.find(c=>c.proto===got.proto&&c.code===got.code);if(old)return DO.editir(old.slot);
  const used=new Set(S().ir.map(c=>c.slot)),slot=Array.from({length:16},(_,k)=>k).find(k=>!used.has(k)),name=irName(got.proto,got.code);
  form(rec0('btn',{slot,...got,name}),'ir',`Remote button, ${name}`,c=>change(()=>dev.saveRemote(c),'Saved'));
}
/* The macro editor keeps a draft, so Cancel leaves the macro alone. */
function mac(i,m=clone(S().macros[i]),isNew=!S().macros[i].name){
  const d=$('dlg'),back=x=>mac(i,x,isNew);
  d.innerHTML=`<form method="dialog"><h2>${isNew?'Add':'Edit'} macro</h2><label>Name<input type="text" id="mn" maxlength="31" required value="${esc(m.name)}"></label><ul class="list">${m.steps.map((t,j)=>`<li><div>${esc(says(t))}</div>${t.odd?`<button type="button" data-x="${j}">Remove</button>`:`<button type="button" data-e="${j}">Edit</button>`}<button type="button" data-u="${j}" ${j?'':'disabled'} aria-label="Move step ${j+1} up">Up</button></li>`).join('')}</ul><button type="button" id="ma" ${m.steps.length>=MAXS?'disabled':''}>Add step</button><div class="row"><button type="button" id="dno">Cancel</button>${isNew?'':'<button type="button" id="ddel">Remove</button>'}<button class="go sp">Done</button></div></form>`;
  const nm=()=>{m.name=$('mn').value;};
  $('dno').onclick=()=>d.close();$('ma').onclick=()=>{nm();form(rec0('step',{fresh:true}),'step','Add step',t=>{m.steps.push(t);back(m);});};
  d.querySelectorAll('[data-e]').forEach(b=>b.onclick=()=>{nm();const j=+b.dataset.e;form(clone(m.steps[j]),'step','Edit step',t=>{m.steps[j]=t;back(m);},()=>{m.steps.splice(j,1);back(m);});});
  d.querySelectorAll('[data-x]').forEach(b=>b.onclick=()=>{nm();m.steps.splice(+b.dataset.x,1);back(m);});
  d.querySelectorAll('[data-u]').forEach(b=>b.onclick=()=>{nm();const j=+b.dataset.u;[m.steps[j-1],m.steps[j]]=[m.steps[j],m.steps[j-1]];back(m);});
  if(!isNew)$('ddel').onclick=()=>{d.close();const hit=c=>!BOX(c.t)&&!c.odd&&c.n===52&&c.val===i;change(()=>dev.removeControls(S().cs.filter(hit).map(c=>c.slot),S().ir.filter(hit).map(c=>c.slot),[[i,{name:'',steps:[]}]]),'Macro and its buttons removed');};
  d.querySelector('form').onsubmit=e=>{e.preventDefault();nm();m.name=m.name.trim();if(!m.name){$('mn').focus();return;}d.close();change(()=>dev.saveMacro(i,m),'Saved');};
  if(!d.open)d.showModal();
}

/* ---------- 10. Events ---------- */
const on=(t,f,o={})=>host.addEventListener(t,f,o),sig={signal:end.signal};
on('click',e=>{const b=e.target.closest('[data-do]');if(b)DO[b.dataset.do](b.dataset.i,b);else if(more&&!e.target.closest('#bar')){more=false;draw();}});
on('input',e=>{const t=e.target;if(t.type!=='range')return;if(t.dataset.lev){t.style.setProperty('--f',t.value+'%');return;}begin();const a=+t.dataset.a,b=+t.dataset.b;let v=+t.value;if(t.dataset.log){v=a*(b/a)**(v/1000);v=v>=100?Math.round(v):+v.toFixed(v<20?2:1);}put(t.dataset.p,v);fillin(t);sync(t);});
on('focusin',e=>{if(e.target.type==='number')e.target.select?.();});
on('focusout',()=>{if(held)setTimeout(()=>{if(held&&!pend&&!typing()){held=false;draw();}},50);});
on('keydown',e=>{if(e.key==='Enter'&&e.target.type==='number')e.target.blur();});
addEventListener('keydown',e=>{if($('dlg').open)return;if(e.key==='Escape'&&more){more=false;draw();}if((e.ctrlKey||e.metaKey)&&e.key==='z'&&!e.shiftKey&&!typing()){e.preventDefault();DO.undo();}},sig);
on('change',e=>{const t=e.target;if(t.closest('dialog'))return;
  if(t.id==='bkfile'){const f=t.files[0];t.value='';if(f)f.text().then(restore,()=>toast('That file can\u2019t be read'));return;}
  if(t.id==='bak'){bktext=t.value;return;}
  if(t.id==='pgadd'){if(t.value)setPages([...S().pages,{n:+t.value}]);return;}
  if('rta' in t.dataset){rta=t.checked;seen='';try{localStorage.setItem('dspi-analyzer',rta?'1':'0');}catch{/* As above. */}watch();return;}
  if('many' in t.dataset){tst.many=t.checked;fixOuts();if(dev.test.on)runTest();draw();return;}
  if(t.dataset.src){const n=+t.dataset.src,on=t.checked;job(dev.sourceOn(n,on),`${S().sources.find(x=>x[0]===n)[1]} is ${on?'on':'off'}`);return;}
  if(t.dataset.lev)return change(()=>dev.setAuxLevel(part(+t.dataset.lev),+t.value));
  if(t.dataset.disp){const v=Math.max(+t.min||0,Math.min(+t.max||99,+t.value||0));return change(()=>dev.saveDisplay(S().pages,{...S().disp,[t.dataset.disp]:v}));}
  // A Linkwitz transform keeps its new resonance where other bands keep their gain.
  if(t.id==='type')return act(()=>{const l=clone(C(cur).bands),b=l.find(b=>'b'+b.i===sel),v=t.value;if((v==='lt')!==(b.t==='lt')){if(v==='lt')b.f=Math.min(b.f,200);b.g=v==='lt'?+Math.max(10,b.f*.6).toFixed(1):0;}b.t=v;setBands(l);});
  if(t.id==='fam')return act(()=>{const x={...C(cur).xo[+sel.slice(1)],fam:t.value};if(!ORD[x.fam].includes(x.ord))x.ord=4;put(`s.c.${cur}.xo.${sel.slice(1)}`,x);});
  if(t.type==='range'){commit();draw();return;}
  const p=t.dataset.p;if(!p)return;let v;if(p.startsWith('link.')){const n=+p.slice(5);return act(()=>setLink(n,t.checked),t.checked?'The two channels now change together':'The two channels are separate now');}
  if(t.type==='checkbox')v=t.checked;
  else if(t.type==='number'){if(t.value===''||!isFinite(t.value))return draw();v=Math.max(+t.min,Math.min(+t.max,+t.value));}
  else if(t.type==='text')v=t.value.trim()||get(p);else v=t.dataset.c==='n'?+t.value:t.value;
  act(()=>put(p,v));});
/* Turning the dial: the finger's angle around the centre, counted from where it began. */
let spin=null;
const bear=e=>{const r=$('dial').getBoundingClientRect(),k=r.width/312;return Math.atan2(e.clientY-r.top-156*k,e.clientX-r.left-156*k)*180/Math.PI;};
on('touchstart',e=>{if(e.target.classList?.contains('hit'))e.preventDefault();},{passive:false});
on('pointerdown',e=>{if(spin||e.button||!e.target.classList?.contains('hit'))return;begin();spin={id:e.pointerId,a:bear(e),v:S().vol};e.target.setPointerCapture(e.pointerId);$('dial').classList.add('held');});
on('pointermove',e=>{if(spin?.id!==e.pointerId)return;const a=bear(e),d=((a-spin.a+540)%360)-180;spin.a=a;spin.v=Math.max(-60,Math.min(0,spin.v+d*60/270));const v=Math.round(spin.v*2)/2;if(v!==S().vol){put('vol',v);sync();}});
for(const n of ['pointerup','pointercancel'])on(n,e=>{if(spin?.id===e.pointerId){spin=null;commit();draw();}});
/* Dragging a handle: sideways is frequency, up and down is gain. The wheel over a band is its Q, and
   a double click on empty graph adds one. The plot itself takes the touch, because its handles are
   redrawn while they move and a removed element would lose the gesture. Touching a handle stops the
   page scrolling; elsewhere it scrolls. */
let drag=null,tap=[0,0,0],wt;
const spot=e=>{const r=$('plot').getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top];};
function near(e,reach=28){
  if(!geo||e.target?.id!=='plot')return '';const [x,y]=spot(e);let best='',d=reach;
  for(const h of dots()){const q=Math.hypot(geo.x(h.f)-x,doty(h,geo)-y)-(h.id===sel?4:0);if(q<d){d=q;best=h.id;}}return best;
}
/* Chooses a filter without redrawing the graph: a touch ends when the element it began on is replaced. */
function grab(i){sel=i;host.querySelector('.ed').innerHTML=editor();qa('.rows [data-do=pick]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.i===i));sync(null);}
const fq=x=>{const f=20*1000**Math.max(0,Math.min(1,x/geo.W));return f>=100?Math.round(f):+f.toFixed(1);},gn=(y,k=1)=>+Math.max(-24,Math.min(24,k*(R-y*2.5*R/(geo.H-20)))).toFixed(1);
on('touchstart',e=>{const t=e.touches[0];if(drag!==null||near({target:e.target,clientX:t.clientX,clientY:t.clientY}))e.preventDefault();},{passive:false});
on('pointerdown',e=>{if(drag!==null||e.button||e.target.id!=='plot')return;const i=near(e,e.pointerType==='mouse'?14:28),now=Date.now();
  if(!i){const [x,y]=spot(e);if(now-tap[0]<350&&Math.hypot(x-tap[1],y-tap[2])<24){tap[0]=0;addBand(fq(x),gn(y));}else tap=[now,x,y];return;}
  if(i!==sel)grab(i);begin();drag=e.pointerId;$('plot').setPointerCapture(drag);});
on('pointermove',e=>{
  if(drag===null){if(e.pointerType==='mouse'&&e.target.id==='plot')e.target.style.cursor=near(e,14)?'grab':'';return;}
  if(drag!==e.pointerId)return;const [x,y]=spot(e),p=`s.c.${cur}.${mine()}`,b=get(p);if(!b)return;
  put(p+'.f',fq(x));if(sel[0]==='b'&&GAINED.test(b.t))put(p+'.g',gn(y,/^[lh]s/.test(b.t)?2:1));sync();});
for(const n of ['pointerup','pointercancel'])on(n,e=>{if(drag===e.pointerId){drag=null;commit();draw();}});
on('wheel',e=>{const i=near(e,14);if(i[0]!=='b'||drag!==null)return;const j=C(cur).bands.findIndex(b=>'b'+b.i===i),b=C(cur).bands[j];if(!HASQ.test(b.t))return;e.preventDefault();if(i!==sel)grab(i);begin();put(`s.c.${cur}.bands.${j}.q`,+Math.max(.1,Math.min(20,b.q*1.08**(e.deltaY<0?1:-1))).toFixed(2));sync();clearTimeout(wt);wt=setTimeout(commit,400);},{passive:false});
$('dlg').addEventListener('close',()=>draw());
addEventListener('resize',()=>{plot();wires();},sig);document.fonts?.ready.then(()=>{if(!end.signal.aborted)wires();});
/* Meters */
const slow=matchMedia('(prefers-reduced-motion:reduce)');let last=0,raf=0;
const peak=new Map(),LEN=2*Math.PI*81*.75;
function tick(t){if(!slow.matches||t-last>600)scope(t);if(t-last>(slow.matches?600:66)){last=t;const l=dev.levels(t/1000),pc=d=>Math.max(0,Math.min(100,(d+60)/.6));
  if(l){qa('#main [data-m]').forEach(m=>{const i=m.dataset.m,d=l[i],p=peak.get(i);m.style.width=pc(d)+'%';m.className=d>-1?'hot':'';
      // The highest level of the last moment stays marked, then falls.
      if(!p||d>=p[0]||t-p[1]>1200)peak.set(i,p&&d<p[0]?[Math.max(d,p[0]-1.5),p[1]]:[d,t]);const u=m.nextElementSibling;if(u)u.style.left=`min(${pc(peak.get(i)[0])}%, 100% - 2px)`;});
    qa('#main [data-d]').forEach(n=>{const d=Math.max(...n.dataset.d.split(',').map(i=>l[i]));n.textContent=d<-60?'\u2013':minus(d.toFixed(1));n.classList.toggle('bad',d>-1);});
    if($('dl')){const d=Math.max(-90,...l.filter((_,i)=>i>1&&C(i).on));$('dl').style.strokeDashoffset=(1-pc(d)/100)*LEN;$('dl').classList.toggle('hot',d>-1);}}
  if($('tnow')){const T=dev.test,x=testText();if($('tnow').textContent!==x)$('tnow').textContent=x;qa('.touts button').forEach(b=>b.classList.toggle('live',!!T.on&&(T.type==='check'?T.ch===+b.dataset.i:!!T.outs?.includes(+b.dataset.i))));}
  qa('#main [data-l]').forEach(n=>{n.textContent=dev.load[n.dataset.l]+' %';const m=n.nextElementSibling?.firstChild;if(m)m.style.width=dev.load[n.dataset.l]+'%';});}raf=requestAnimationFrame(tick);}
const typing=()=>/^(number|text|textarea)$/.test(document.activeElement?.type)&&host.contains(document.activeElement);
if(opts.view){const d=opts.view;if(PG[d.pg])pg=d.pg;if(d.cur>=0&&d.cur<10)cur=d.cur;if(FX[d.fx])fx=d.fx;if(typeof d.sel==='string')sel=d.sel;if(Array.isArray(d.cmp))cmp=d.cmp.filter(i=>i>=0&&i<10);}
dev.onTest=()=>draw();document.addEventListener('visibilitychange',watch,sig);
draw();raf=requestAnimationFrame(tick);
return {
  view:()=>({pg,cur,sel,cmp,fx}),toast,
  /* Something else changed the device. A finger on a control or half-typed text is never taken away. */
  changed(reset){if(reset){undo=[];pend=null;}if(pend||typing()||$('dlg').open){held=true;sync();}else draw();},
  dispose(){end.abort();cancelAnimationFrame(raf);clearTimeout(tt);clearTimeout(wt);host.remove();}
};
}
