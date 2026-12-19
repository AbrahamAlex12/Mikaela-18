// Original generative instrumental. No audio file, account, or external service.
export class Music {
  constructor(){this.context=null;this.enabled=false;this.timer=null;this.index=0;}
  async toggle(){
    if(!this.context){
      const Context=window.AudioContext||window.webkitAudioContext;
      if(!Context) throw new Error('Audio indisponible');
      this.context=new Context();this.master=this.context.createGain();this.master.gain.value=0;
      const compressor=this.context.createDynamicsCompressor();compressor.threshold.value=-20;compressor.ratio.value=3;
      this.master.connect(compressor);compressor.connect(this.context.destination);
      const length=Math.floor(this.context.sampleRate*3.5),impulse=this.context.createBuffer(2,length,this.context.sampleRate);
      for(let ch=0;ch<2;ch++){const a=impulse.getChannelData(ch);for(let i=0;i<length;i++)a[i]=(Math.random()*2-1)*Math.pow(1-i/length,3);}
      this.reverb=this.context.createConvolver();this.reverb.buffer=impulse;const wet=this.context.createGain();wet.gain.value=.3;this.reverb.connect(wet);wet.connect(this.master);
    }
    // Unlock Web Audio on Safari/iOS by starting a silent buffer in the gesture.
    if(this.context.state==='suspended'){
      const unlock=this.context.createBufferSource();unlock.buffer=this.context.createBuffer(1,1,this.context.sampleRate);unlock.connect(this.context.destination);unlock.start(0);
    }
    await this.context.resume();this.enabled=!this.enabled;
    this.master.gain.cancelScheduledValues(this.context.currentTime);this.master.gain.setTargetAtTime(this.enabled?.28:0,this.context.currentTime,.45);
    if(this.enabled){this.schedule();this.timer=setInterval(()=>this.schedule(),2200);}else clearInterval(this.timer);
    return this.enabled;
  }
  note(frequency,time,duration=3.3,volume=.13){
    const c=this.context,osc=c.createOscillator(),overtone=c.createOscillator(),gain=c.createGain(),filter=c.createBiquadFilter();
    osc.type='sine';osc.frequency.value=frequency;overtone.type='sine';overtone.frequency.value=frequency*2.001;
    const overtoneGain=c.createGain();overtoneGain.gain.value=.17;osc.connect(gain);overtone.connect(overtoneGain);overtoneGain.connect(gain);
    filter.type='lowpass';filter.frequency.value=1800;gain.connect(filter);filter.connect(this.master);filter.connect(this.reverb);
    gain.gain.setValueAtTime(0,time);gain.gain.linearRampToValueAtTime(volume,time+.012);gain.gain.exponentialRampToValueAtTime(.0001,time+duration);
    osc.start(time);overtone.start(time);osc.stop(time+duration+.1);overtone.stop(time+duration+.1);
  }
  schedule(){if(!this.enabled)return;const chords=[[146.83,220,293.66,349.23],[130.81,196,261.63,329.63],[174.61,220,261.63,349.23],[130.81,196,293.66,392]];const c=chords[this.index++%4],time=this.context.currentTime+.05;this.note(c[0]/2,time,5,.14);[0,2,1,3].forEach((n,i)=>this.note(c[n]*2,time+i*.52,3.8,.11));}
  async suspend(){if(this.context&&this.enabled)await this.context.suspend();}
  async resume(){if(this.context&&this.enabled)await this.context.resume();}
}

// Native media playback is more reliable on mobile Safari than decoding a full track in Web Audio.
export class RecordedTrack {
  constructor(loadBytes){
    this.loadBytes=loadBytes;
    this.audio=new Audio();this.audio.loop=true;this.audio.preload='auto';
    this.audio.setAttribute('playsinline','');this.audio.volume=1;
  }
  get playing(){return !this.audio.paused;}
  get duration(){return Number.isFinite(this.audio.duration)?this.audio.duration:0;}
  get time(){return this.audio.currentTime||0;}
  preload(){
    this.loading??=this.loadBytes().then(bytes=>{
      this.audio.src=URL.createObjectURL(new Blob([bytes],{type:'audio/mp4'}));
      this.audio.load();
    }).catch(error=>{this.loading=null;throw error;});
    return this.loading;
  }
  async prepare(){if(!this.audio.src)await this.preload();return true;}
  play(){return this.audio.play();}
  pause(){this.audio.pause();}
}
