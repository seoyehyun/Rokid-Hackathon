<script setup>
import wx from 'wx';
import configuration from '../../configuration.js';
import { defaultPet } from '../../lib/familiar/pet.js';
import { drawPet } from '../../lib/familiar/renderer.js';
import { sceneFrame, idleFrame } from '../../lib/familiar/scenes.js';
import { createRainWatch } from '../../lib/familiar/rain-watch.js';
import { createLiveHome } from '../../lib/familiar/live-home.js';
import { createFamiliarClient } from '../call/familiar.js';
export default {
 data:{rainNotice:'',rainStatus:'Rain watch: pair glasses to enable',name:defaultPet.name,clock:'',title:'Where shall we go?',message:'Nyangkku is here to help.',detail:'Weather · Walk to Sports Complex Station',mode:'home',busy:false,error:false,arrow:'',focus:0,pairCode:'',sync:'Connecting',foreground:false,width:320,height:180,displayWidth:448,displayHeight:230},
 onLoad(){
  this.pet=defaultPet;this.hidden=false;
  this.familiar=createFamiliarClient(configuration.backendURL,s=>{if(this.dead)return;this.pet=s.profile;this.paired=!!s.paired;if(this.rainWatch&&!this.hidden){if(this.paired)this.rainWatch.start();else this.rainWatch.stop();}this.setData({name:s.profile.name,pairCode:s.code,sync:s.status||''});});this.familiar.start();
  this.api=async(path,body,signal)=>{const auth=await this.familiar.authorization();const timeout=new AbortController();const cancel=()=>timeout.abort();signal?.addEventListener('abort',cancel,{once:true});const timer=setTimeout(cancel,18000);try{const r=await fetch(configuration.backendURL+'/api/'+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:auth},body:JSON.stringify(body),signal:timeout.signal});const data=await r.json();if(!r.ok)throw Error(data.error||'Cannot connect to the server.');return data;}finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel);}};
  this.rainWatch=createRainWatch({geo:navigator.geolocation,api:(...args)=>this.api(...args),storage:localStorage,
   onStatus:rainStatus=>{if(!this.dead&&!this.hidden)this.setData({rainStatus});},
   onAlert:alert=>{if(this.dead||this.hidden)return;this.rainScene={kind:'rain',start:Date.now()};this.setData({rainNotice:alert.message});clearTimeout(this.rainNoticeTimer);this.rainNoticeTimer=setTimeout(()=>{this.rainScene=null;if(!this.dead&&!this.hidden)this.setData({rainNotice:''});},9000);}});
  this.live=createLiveHome({geo:navigator.geolocation,api:(...args)=>this.api(...args),onUpdate:patch=>{if(this.dead||this.hidden)return;if('scene' in patch){this.scene=patch.scene;delete patch.scene;}this.setData(patch);}});
  this.updateClock();this.clockTimer=setInterval(()=>this.updateClock(),10000);
 },
 onReady(){const w=Math.max(240,window.innerWidth-32),h=Math.max(160,window.innerHeight-100);this.setData({width:320,height:Math.round(320*h/w),displayWidth:w,displayHeight:h});this.renderTimer=setInterval(()=>this.draw(),150);},
 updateClock(){if(this.dead||this.hidden)return;const d=new Date(Date.now()+9*3600000);this.setData({clock:String(d.getUTCHours()).padStart(2,'0')+':'+String(d.getUTCMinutes()).padStart(2,'0')});},
 draw(){if(this.dead||this.hidden)return;const ctx=wx.createCanvasContext('home-pet');if(!ctx)return;const scene=this.rainScene||this.scene;const event=scene?sceneFrame(scene.kind,(Date.now()-scene.start)/1000):null;const active=event&&!event.done;const frame=active?event:idleFrame(Date.now()/1000);const pet=active&&event.accessory?{...this.pet,appearance:{...this.pet.appearance,studio:{...this.pet.appearance.studio,acc:event.accessory}}}:this.pet;
  if(this.data.foreground!==frame.foreground)this.setData({foreground:frame.foreground});
  drawPet(ctx,pet,{width:this.data.width,height:this.data.height,time:Date.now()/1000,green:true,outline:false,zoom:frame.zoom,shift:frame.shift,lift:frame.lift,yaw:frame.yaw,state:frame.state});ctx.flush();
 },
 home(){this.live.home();this.setData({focus:0});},
 weather(){this.setData({focus:1});void this.live.weather();},
 navigate(){this.setData({focus:2});void this.live.navigate();},
 talk(){this.live.stop();wx.navigateTo({url:'/pages/call/index',fail:()=>this.setData({error:true,message:'Cannot open the conversation screen.'})});},
 activate(){[()=>this.home(),()=>this.weather(),()=>this.navigate(),()=>this.talk()][this.data.focus]();},
 onKeyUp(e){if(e.code==='ArrowDown'||e.code==='ArrowRight'){e.preventDefault();this.setData({focus:(this.data.focus+1)%4});}else if(e.code==='ArrowUp'||e.code==='ArrowLeft'){e.preventDefault();this.setData({focus:(this.data.focus+3)%4});}else if(e.code==='Enter'){e.preventDefault();this.activate();}},
 onShow(){this.hidden=false;if(this.live)this.home();if(this.paired)this.rainWatch?.start();},
 onHide(){this.hidden=true;this.live?.stop();this.rainWatch?.stop();clearTimeout(this.rainNoticeTimer);this.rainScene=null;this.setData({rainNotice:''});},
 onUnload(){this.dead=true;this.rainWatch?.stop();clearTimeout(this.rainNoticeTimer);clearInterval(this.renderTimer);clearInterval(this.clockTimer);this.familiar?.stop();this.live?.stop();}
};
</script>
<page><view class="screen"><view class="hud"><text>FAMILIAR</text><text>{{name}} by your side</text></view><view class="content"><canvas id="home-pet" class="pet {{foreground?'front':'back'}}" width="{{width}}" height="{{height}}" style="width:{{displayWidth}}px;height:{{displayHeight}}px;"></canvas><view class="info"><text ink:if="{{mode === 'home'}}" class="clock">{{clock}}</text><text class="title">{{title}}</text><text ink:if="{{arrow}}" class="arrow">{{arrow}}</text><text class="message">{{message}}</text><text class="detail">{{detail}}</text><text class="detail">{{rainStatus}}</text><text ink:if="{{pairCode}}" class="pair">Pairing code {{pairCode}}</text><text ink:elif="{{mode === 'home'}}" class="detail">{{sync}}</text></view><view ink:if="{{rainNotice}}" class="rain-notice"><text>{{rainNotice}}</text></view></view><view class="dock"><view class="button {{focus===0?'selected':''}}" catchtap="home"><text>Home</text></view><view class="button {{focus===1?'selected':''}}" catchtap="weather"><text>{{busy && mode==='weather'?'Checking':'Weather'}}</text></view><view class="button {{focus===2?'selected':''}}" catchtap="navigate"><text>{{busy && mode==='navigation'?'Checking':'Navigate'}}</text></view><view class="button {{focus===3?'selected':''}}" catchtap="talk"><text>Talk</text></view></view></view></page>
<style>
.screen{width:100%;height:100vh;background-color:#000;color:#40ff5e;padding:12px 16px;display:flex;flex-direction:column;}
.hud{display:flex;flex-direction:row;justify-content:space-between;width:100%;height:22px;font-size:12px;color:rgba(64,255,94,0.72);}
.rain-notice{position:absolute;top:0;left:0;width:95%;z-index:2;font-size:15px;line-height:19px;color:#40ff5e;}
.content{flex:1;position:relative;min-height:0;width:100%;justify-content:center;}
.pet{position:absolute;left:0;top:0;}
.info{width:60%;gap:7px;z-index:2;}
.front{z-index:3;}.back{z-index:1;}
.clock{font-size:35px;line-height:38px;}.title{font-size:18px;line-height:22px;}.message{font-size:15px;line-height:20px;}.detail{font-size:11px;line-height:15px;color:rgba(64,255,94,0.72);}.pair{font-size:15px;}.arrow{font-size:28px;line-height:30px;}
.dock{width:100%;height:35px;border-top-width:1px;border-top-style:solid;border-top-color:rgba(64,255,94,0.24);display:flex;flex-direction:row;justify-content:space-between;padding-top:6px;}
.button{padding:3px 12px;font-size:14px;color:rgba(64,255,94,0.72);border-radius:4px;border-width:1px;border-style:solid;border-color:transparent;}.selected{color:#40ff5e;border-color:rgba(64,255,94,0.72);}
</style>
