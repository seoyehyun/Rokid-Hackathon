<script def>
{ "widget": { "family": "1x2" } }
</script>
<script setup>
import wx from 'wx';
import { defaultPet } from '../../lib/familiar/pet.js';
import { drawPet } from '../../lib/familiar/renderer.js';
import { sceneFrame } from '../../lib/familiar/scenes.js';
export default {
  data: { name: defaultPet.name, message: 'Right here with you.', detail: 'Tap to preview motion', preview: false },
  onCreate(options) {
    this.pet = defaultPet;
    try { this.pet = JSON.parse(localStorage.getItem('familiar-profile')) || defaultPet; } catch {}
    if(!this.pet?.appearance?.studio) this.pet=defaultPet;
    this.setData({name:this.pet.name});
    this.overlay = options.kind === 'rain' || options.kind === 'left' || options.kind === 'right';
    if(this.overlay) this.begin(options.kind);
  },
  onAttach() { this.started=Date.now(); this.timer=setInterval(()=>this.draw(),100); },
  onDetach() { clearInterval(this.timer); this.timer=null; },
  onDestroy() { clearInterval(this.timer); },
  begin(kind) { this.scene={kind,start:Date.now()}; this.setData({preview:true,message:'',detail:'Demo · not live weather or navigation'}); },
  preview() { this.turn=(this.turn || 0)+1; this.begin(this.turn%2?'rain':'right'); },
  draw() {
    const ctx=wx.createCanvasContext('companion'); if(!ctx) return;
    const now=Date.now(), event=this.scene?sceneFrame(this.scene.kind,(now-this.scene.start)/1000):null;
    if(event?.done) { this.scene=null; this.setData({message:'Right here with you.',detail:'Tap to preview motion',preview:false}); if(this.overlay){window.close();return;} }
    const scene=event?.done?null:event;
    const pet=scene?.accessory&&this.pet.appearance.studio?{...this.pet,appearance:{...this.pet.appearance,studio:{...this.pet.appearance.studio,acc:scene.accessory}}}:this.pet;
    drawPet(ctx,pet,{width:200,height:130,time:(now-this.started)/1000,green:true,zoom:scene?.zoom || 1,shift:scene?.shift || 0});ctx.flush();
    if(scene) this.setData({message:(scene.arrow || '')+' '+scene.message});
  }
};
</script>
<widget><view class="companion" bindtap="preview"><canvas id="companion" width="200" height="130" class="pet"></canvas><view class="copy"><text class="name">{{name}}</text><text class="message">{{message}}</text><text class="detail">{{detail}}</text></view></view></widget>
<style>
.companion {width:100%;height:100%;display:flex;flex-direction:row;align-items:center;background-color:#000;color:#40ff5e;padding:4px;}
.pet {width:44%;height:100%;flex-shrink:0;}
.copy {flex:1;gap:5px;padding:8px;}
.name {font-size:17px;font-weight:600;}
.message {font-size:15px;line-height:20px;}
.detail {font-size:11px;color:rgba(64,255,94,0.72);}
</style>
