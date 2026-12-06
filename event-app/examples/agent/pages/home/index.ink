<script def>
{"target":"_blank"}
</script>
<script setup>
import wx from 'wx';
import { createBehavior, createBehaviorTool } from '../../lib/familiar/behavior.js';
import { createWeatherTool } from '../../lib/familiar/weather-voice.js';
import { createAgoraVoiceSession, createHttpVoiceBackend } from '../../lib/agora-aiui/voice.js';
import configuration from '../../configuration.js';
import { defaultPet } from '../../lib/familiar/pet.js';
import { drawPet } from '../../lib/familiar/renderer.js';
import { sceneFrame, idleFrame, sceneDuration } from '../../lib/familiar/scenes.js';
import { createRainWatch } from '../../lib/familiar/rain-watch.js';
import { createLiveHome } from '../../lib/familiar/live-home.js';
import { createFamiliarClient } from '../call/familiar.js';
export default {
 data:{voiceStatus:'',caption:'',rehearsal:!!configuration.rainRehearsal,rainPhase:'',rainNotice:'',rainStatus:'Rain watch: pair glasses to enable',name:defaultPet.name,date:'',clock:'',title:'Where shall we go?',message:'Nyangkku is here to help.',detail:'Weather · Walk to Sports Complex Station',mode:'home',busy:false,error:false,arrow:'',focus:0,pairCode:'',showPair:false,sync:'Connecting',foreground:false,width:320,height:180,displayWidth:448,displayHeight:230},
 onLoad(){
  this.pet=defaultPet;this.hidden=false;this.behavior=createBehavior();
  this.familiar=createFamiliarClient(configuration.backendURL,s=>{if(this.dead)return;this.pet=s.profile;this.paired=!!s.paired;if(this.rainWatch&&!this.hidden&&!configuration.rainRehearsal){if(this.paired)this.rainWatch.start();else this.rainWatch.stop();}this.setData({name:s.profile.name,pairCode:s.code,sync:s.status||''});});this.familiar.start();
  this.api=async(path,body,signal)=>{const auth=await this.familiar.authorization();const timeout=new AbortController();const cancel=()=>timeout.abort();signal?.addEventListener('abort',cancel,{once:true});const timer=setTimeout(cancel,18000);try{const r=await fetch(configuration.backendURL+'/api/'+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:auth},body:JSON.stringify(body),signal:timeout.signal});const data=await r.json();if(!r.ok)throw Error(data.error||'Cannot connect to the server.');return data;}finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel);}};
  this.rainWatch=createRainWatch({geo:configuration.rainRehearsal?{getCurrentPosition:ok=>ok({coords:{latitude:37.51234,longitude:127.059996,accuracy:5},timestamp:Date.now()})}:navigator.geolocation,api:configuration.rainRehearsal?async()=>({observedAt:Date.now(),rainExpectedAt:Date.now()+1800000,rainProbability:85,expectedRain:.8}):(...args)=>this.api(...args),storage:configuration.rainRehearsal?null:localStorage,
   onStatus:rainStatus=>{if(!this.dead&&!this.hidden)this.setData({rainStatus:configuration.rainRehearsal?'TEST FORECAST · not live weather':rainStatus});},
   onAlert:alert=>{if(this.dead||this.hidden||this.behavior.active)return;this.rainScene={kind:'rain',start:Date.now()};if(this.rainVoiceTimer!=null)clearTimeout(this.rainVoiceTimer);this.rainVoiceTimer=setTimeout(()=>{if(this.hidden||this.dead)return;this.setData({rainNotice:alert.message});if(this.voiceSessionId)void this.voiceBackend.speak({sessionId:this.voiceSessionId,text:alert.message}).catch(()=>this.setData({voiceStatus:'Rain notice: voice unavailable'}));},9400);this.setData({rainNotice:''});if(this.rainNoticeTimer!=null)clearTimeout(this.rainNoticeTimer);this.rainNoticeTimer=setTimeout(()=>{this.rainScene=null;if(!this.dead&&!this.hidden)this.setData({rainNotice:''});},sceneDuration('rain')*1000);}});
  this.live=createLiveHome({geo:navigator.geolocation,api:(...args)=>this.api(...args),onUpdate:patch=>{if(this.dead||this.hidden)return;if('scene' in patch){this.scene=patch.scene;delete patch.scene;}this.setData(patch);}});
  this.updateClock();this.clockTimer=setInterval(()=>this.updateClock(),10000);
 },
 onReady(){const w=Math.max(240,window.innerWidth-40),h=Math.max(160,window.innerHeight-136);this.setData({width:240,height:Math.round(240*h/w),displayWidth:w,displayHeight:h});this.renderTimer=setInterval(()=>this.draw(),100);},
 updateClock(){if(this.dead||this.hidden)return;const d=new Date(Date.now()+9*3600000);this.setData({date:['SUN','MON','TUE','WED','THU','FRI','SAT'][d.getUTCDay()]+' · '+(d.getUTCMonth()+1)+' / '+d.getUTCDate(),clock:String(d.getUTCHours()).padStart(2,'0')+':'+String(d.getUTCMinutes()).padStart(2,'0')});},
 draw(){if(this.dead||this.hidden)return;const ctx=wx.createCanvasContext('home-pet');if(!ctx)return;const scene=this.rainScene||this.scene;const event=this.behavior.frame()||(scene?sceneFrame(scene.kind,(Date.now()-scene.start)/1000):null);const active=event&&!event.done;if(this.rainScene&&event?.phase!==this.data.rainPhase)this.setData({rainPhase:event?.phase||''});if(active&&event.visible===false){ctx.clearRect(0,0,this.data.width,this.data.height);ctx.flush();return;}const frame=active?event:idleFrame(Date.now()/1000);const pet=active&&event.accessory?{...this.pet,appearance:{...this.pet.appearance,studio:{...this.pet.appearance.studio,acc:event.accessory}}}:this.pet;
  if(this.data.foreground!==frame.foreground)this.setData({foreground:frame.foreground});
  drawPet(ctx,pet,{width:this.data.width,height:this.data.height,time:Date.now()/1000,green:true,outline:false,umbrellaOpen:frame.umbrellaOpen,umbrellaRaise:frame.umbrellaRaise,matOpen:frame.matOpen,restAmount:frame.restAmount,zoom:frame.zoom,shift:frame.shift,lift:frame.lift,yaw:frame.yaw,state:this.wakeUntil>Date.now()&&!this.behavior.active?'listening':frame.state});ctx.flush();
 },
 home(){if(configuration.rainRehearsal){this.rainWatch.stop();if(this.rehearsalTimer!=null)clearTimeout(this.rehearsalTimer);this.rehearsalTimer=setTimeout(()=>this.rainWatch.start(),6000);}this.live.home();this.setData({focus:0});},
 weather(){this.setData({focus:1});void this.live.weather();},
 navigate(){this.setData({focus:2});this.live.stop();wx.navigateTo({url:'/pages/navigation/index',fail:()=>this.setData({error:true,message:'Cannot open navigation.'})});},
 togglePair(){this.setData({showPair:!this.data.showPair});},
 async talk(){
  if(this.voice){await this.endVoice();return;}
  if(this.voiceStarting)return;
  if(!this.paired){this.setData({showPair:!!this.data.pairCode,voiceStatus:'Connection required',caption:this.data.pairCode?'Enter this code in the companion app to enable voice.':'Waiting for the companion server. Please try again shortly.'});return;}
  this.voiceStarting=true;this.setData({voiceStatus:'Connecting…',caption:''});
  const backend=createHttpVoiceBackend({baseURL:configuration.backendURL,allowPrivateHttp:true,authorization:this.familiar.authorization});
  this.voiceBackend=backend;
  let sessionId;
  const voice=createAgoraVoiceSession({backend:{...backend,async createSession(options){const r=await backend.createSession({...options,captionMode:'relay'});if(r.captionMode==='relay')sessionId=r.id;return r;}},timeout:45000,microphoneMode:configuration.microphoneMode??'full-duplex',tools:[createBehaviorTool({controller:this.behavior,currentFrame:()=>{const s=this.rainScene||this.scene;return s?sceneFrame(s.kind,(Date.now()-s.start)/1000):idleFrame(Date.now()/1000);},onAction:()=>{this.rainScene=null;this.scene=null;if(this.rainVoiceTimer!=null)clearTimeout(this.rainVoiceTimer);if(this.rainNoticeTimer!=null)clearTimeout(this.rainNoticeTimer);this.setData({rainNotice:''});}}),createWeatherTool({geo:navigator.geolocation,api:this.api,onWeather:weather=>{if(this.dead||this.hidden)return;if(!this.behavior.active)this.scene={kind:weather.rainSoon?'rain':'sunny',start:Date.now()};this.setData({mode:'weather',title:Math.round(weather.temperature)+'°',message:weather.message,caption:'',busy:false});}})]});
  this.voice=voice;
  this.voiceUpdate=()=>{if(this.dead||this.hidden||this.voice!==voice)return;const state=voice.getState();this.setData({voiceStatus:state.error?'Voice unavailable':state.lifecycle==='running'?'Listening':state.lifecycle==='starting'?'Connecting…':'Tap Talk',...(state.error?{caption:state.error.message}:{})});};
  voice.addEventListener('statechange',this.voiceUpdate);
  try{await voice.start();if(this.voice!==voice||this.dead||this.hidden)return;this.voiceUpdate();this.voiceSessionId=sessionId;if(sessionId){this.captionController=new AbortController();void this.pollHomeCaptions(backend,sessionId,0,this.captionController.signal);}}catch{this.voiceUpdate();if(this.voice===voice){voice.removeEventListener('statechange',this.voiceUpdate);this.voice=null;}}finally{this.voiceStarting=false;}
 },
 async pollHomeCaptions(backend,sessionId,after,signal){
  if(signal.aborted)return;
  let delay=150;
  try{const frame=await backend.getCaptions({sessionId,after,signal});if(signal.aborted)return;after=frame.revision;const last=frame.messages.filter(m=>m.role==='assistant').pop();if(last)this.setData({caption:last.text.slice(-180)});}catch{if(signal.aborted)return;delay=1500;}
  this.captionRetry=setTimeout(()=>void this.pollHomeCaptions(backend,sessionId,after,signal),delay);
 },
 async endVoice(){this.voiceSessionId=null;if(this.rainVoiceTimer!=null)clearTimeout(this.rainVoiceTimer);this.captionController?.abort();if(this.captionRetry!=null)clearTimeout(this.captionRetry);const voice=this.voice;this.voice=null;if(voice){voice.removeEventListener('statechange',this.voiceUpdate);try{await voice.stop();}catch{}}if(!this.dead)this.setData({voiceStatus:'',caption:''});},
 onVoiceWakeup(event){event.preventDefault();this.wakeUntil=Date.now()+8000;this.setData({caption:"I'm listening."});if(!this.voice)void this.talk();},
 object(){this.live.stop();wx.navigateTo({url:'/pages/object/index',fail:()=>this.setData({error:true,message:'Cannot open object guide.'})});},
 activate(){[()=>this.home(),()=>this.weather(),()=>this.navigate(),()=>this.object()][this.data.focus]();},
 onKeyUp(e){if(e.code==='ArrowDown'||e.code==='ArrowRight'){e.preventDefault();this.setData({focus:(this.data.focus+1)%4});}else if(e.code==='ArrowUp'||e.code==='ArrowLeft'){e.preventDefault();this.setData({focus:(this.data.focus+3)%4});}else if(e.code==='Enter'){e.preventDefault();this.activate();}},
 onShow(){this.hidden=false;if(this.live)this.home();if(this.paired&&!configuration.rainRehearsal)this.rainWatch?.start();},
 onHide(){this.hidden=true;void this.endVoice();this.live?.stop();this.rainWatch?.stop();if(this.rehearsalTimer!=null)clearTimeout(this.rehearsalTimer);if(this.rainNoticeTimer!=null)clearTimeout(this.rainNoticeTimer);this.rainScene=null;this.setData({rainNotice:''});},
 onUnload(){this.dead=true;void this.endVoice();this.rainWatch?.stop();if(this.rehearsalTimer!=null)clearTimeout(this.rehearsalTimer);if(this.rainNoticeTimer!=null)clearTimeout(this.rainNoticeTimer);clearInterval(this.renderTimer);clearInterval(this.clockTimer);this.familiar?.stop();this.live?.stop();}
};
</script>
<page>
 <view class="screen">
  <view class="topbar"><view class="time"><text class="clock">{{clock}}</text><text class="date">{{date}}</text></view><text ink:if="{{voiceStatus}}" class="status">{{voiceStatus}}</text><text ink:elif="{{rehearsal}}" class="status">RAIN DEMO</text><text ink:elif="{{pairCode}}" class="status" catchtap="togglePair">Connect</text><text ink:else class="status">FAMILIAR</text></view>
  <view class="stage">
   <canvas id="home-pet" class="pet {{foreground?'front':'back'}}" width="{{width}}" height="{{height}}" style="width:{{displayWidth}}px;height:{{displayHeight}}px;"></canvas>
   <view ink:if="{{mode !== 'home' && !rainNotice}}" class="context"><text class="eyebrow">{{mode==='weather'?'WEATHER':'WALKING'}}</text><text class="title">{{title}}</text><text ink:if="{{arrow}}" class="arrow">{{arrow}}</text><text ink:if="{{mode==='navigation'}}" class="detail">{{detail}}</text></view>
   <view ink:if="{{showPair && pairCode}}" class="pair-card" catchtap="togglePair"><text class="eyebrow">CONNECT YOUR COMPANION</text><text class="pair-code">{{pairCode}}</text><text class="detail">Enter this code in the companion app.</text></view>
  </view>
  <view class="dialogue"><text class="speaker">{{name}}</text><text class="sentence">{{rainNotice || caption || (mode==='home'?"What can I help you with?":message)}}</text></view>
  <view class="dock"><text class="action {{focus===0?'selected':''}}" catchtap="home">Home</text><text class="action {{focus===1?'selected':''}}" catchtap="weather">Weather</text><text class="action {{focus===2?'selected':''}}" catchtap="navigate">Walk</text><text class="action {{focus===3?'selected':''}}" catchtap="object">Object</text></view>
 </view>
</page>
<style>
.screen{width:100%;height:100vh;box-sizing:border-box;background-color:#000;color:#40ff5e;padding:12px 20px;display:flex;flex-direction:column;overflow:hidden;}
.topbar{width:100%;height:62px;display:flex;flex-direction:row;justify-content:space-between;align-items:center;}
.time{gap:2px;}.clock{font-size:36px;line-height:40px;}.date{font-size:10px;color:rgba(64,255,94,0.6);}.status{font-size:11px;color:rgba(64,255,94,0.6);}
.stage{flex:1;position:relative;width:100%;}.pet{position:absolute;left:0;top:0;}.front{z-index:3;}.back{z-index:1;}
.context{position:absolute;left:0;top:18px;width:46%;z-index:2;gap:6px;}.eyebrow{font-size:10px;color:rgba(64,255,94,0.6);}.title{font-size:19px;line-height:24px;}.arrow{font-size:34px;line-height:38px;}.detail{font-size:11px;line-height:15px;color:rgba(64,255,94,0.65);}
.pair-card{position:absolute;left:0;top:12px;width:60%;padding:14px;background-color:#000;border-width:1px;border-style:solid;border-color:rgba(64,255,94,0.4);border-radius:8px;z-index:4;gap:8px;}.pair-code{font-size:28px;line-height:32px;}
.dialogue{width:100%;height:48px;z-index:2;gap:3px;}.speaker{font-size:10px;color:rgba(64,255,94,0.6);}.sentence{font-size:16px;line-height:21px;}
.dock{width:100%;height:28px;display:flex;flex-direction:row;justify-content:space-between;align-items:center;}.action{font-size:11px;color:rgba(64,255,94,0.45);padding:4px 8px;}.selected{color:#40ff5e;border-bottom-width:1px;border-bottom-style:solid;border-bottom-color:#40ff5e;}
</style>
