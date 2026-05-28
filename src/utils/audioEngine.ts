let audioCtx: AudioContext | null = null;
let musicInterval: any = null;
let voiceBuffers: Map<string, AudioBuffer> = new Map();
let activeAudioNodes: AudioScheduledSourceNode[] = [];
let musicGainNode: GainNode | null = null;
let voiceGainNode: GainNode | null = null;
let videoSynthGainNode: GainNode | null = null;

export let stemGainSettings = {
  vocals: 1.0,
  piano: 1.0,
  bass: 1.0,
  drums: 1.0,
  ambient: 1.0,
};

export function updateAudioEngineStems(gains: { vocals: number; piano: number; bass: number; drums: number; ambient: number }) {
  stemGainSettings = { ...gains };
}

export function getAudioContext(): AudioContext {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume();
  }
  return audioCtx;
}

// 1. Mic Recording Helpers
export async function startUserRecording(): Promise<{ mediaRecorder: MediaRecorder; chunks: Blob[] }> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mediaRecorder = new MediaRecorder(stream);
  const chunks: Blob[] = [];
  mediaRecorder.ondataavailable = (e) => {
    if (e.data.size > 0) {
      chunks.push(e.data);
    }
  };
  mediaRecorder.start();
  return { mediaRecorder, chunks };
}

// 2. Decode base64 AI synthesized voice into playable AudioBuffer
export async function loadAITTSVoice(subtitleId: string, base64Data: string): Promise<string> {
  const ctx = getAudioContext();
  
  // Convert standard base64 to arrayBuffer
  const binaryString = window.atob(base64Data);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  
  try {
    // Decodes base64-derived buffer.
    // Standard Gemini TTS outputs encoded audio (like audio/wav or raw PCM).
    // If browser fail to decode directly with decodeAudioData, we'll save a safe Blob URL fallback too.
    const audioBuffer = await ctx.decodeAudioData(bytes.buffer);
    voiceBuffers.set(subtitleId, audioBuffer);
  } catch (err) {
    console.warn("Direct binary decode failed. Creating blob backup for native Audio element fallback.", err);
  }
  
  // Create a blob URL to return as fallback or direct element source
  const voiceBlob = new Blob([bytes], { type: "audio/wav" });
  return URL.createObjectURL(voiceBlob);
}

// 3. Play Subtitle Voiceover Layer (either recorded mic or synthesized TTS)
export function playSubtitleVoice(
  subtitleId: string,
  backupUrl?: string,
  volume: number = 0.8
) {
  const ctx = getAudioContext();
  stopAllActiveSounds();

  // Create customized voice gain channel
  if (!voiceGainNode) {
    voiceGainNode = ctx.createGain();
    voiceGainNode.connect(ctx.destination);
  }
  voiceGainNode.gain.setValueAtTime(volume, ctx.currentTime);

  const buffer = voiceBuffers.get(subtitleId);
  if (buffer) {
    const sourceNode = ctx.createBufferSource();
    sourceNode.buffer = buffer;
    sourceNode.connect(voiceGainNode);
    sourceNode.start(0);
    activeAudioNodes.push(sourceNode);
    console.log("Playing pre-decoded AudioBuffer for subtitle: ", subtitleId);
  } else if (backupUrl) {
    // Fallback using native HTML Audio element
    const audio = new Audio(backupUrl);
    audio.volume = volume;
    audio.play().catch(e => console.error("Native voice overlay playback failed", e));
  }
}

// 4. Live Procedural Background Music Synthesizer
// Loops a custom arpeggiated melodic & base pattern derived from Gemini instructions
export function startProceduralMusic(
  bpm: number,
  synthType: "sine" | "square" | "triangle" | "sawtooth",
  melodyNotes: number[],
  bassNotes: number[],
  volume: number = 0.3
) {
  const ctx = getAudioContext();
  stopProceduralMusic();

  if (!musicGainNode) {
    musicGainNode = ctx.createGain();
    musicGainNode.connect(ctx.destination);
  }
  // Safe low volume to not overpower vlogs
  musicGainNode.gain.setValueAtTime(volume, ctx.currentTime);

  const parsedBpm = bpm || 100;
  const beatDuration = 60 / parsedBpm; // seconds per beat
  const stepDuration = beatDuration / 2; // eighth notes

  let step = 0;
  
  // Custom synth arpeggiator scheduler
  const scheduleNextStep = () => {
    if (!audioCtx || audioCtx.state === "suspended") return;
    
    const time = ctx.currentTime;
    
    // Play melody note (Piano stem multiplier)
    const melodyIndex = step % melodyNotes.length;
    const melodyHz = melodyNotes[melodyIndex];
    if (melodyHz && melodyHz > 0) {
      const bMultiplier = stemGainSettings.piano;
      if (bMultiplier > 0.001) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        
        osc.type = synthType || "triangle";
        osc.frequency.setValueAtTime(melodyHz, time);
        
        // Plucky sound envelope
        gain.gain.setValueAtTime(volume * 0.4 * bMultiplier, time);
        gain.gain.exponentialRampToValueAtTime(0.0001, time + stepDuration * 0.95);
        
        osc.connect(gain);
        if (musicGainNode) gain.connect(musicGainNode);
        
        osc.start(time);
        osc.stop(time + stepDuration);
        activeAudioNodes.push(osc);
      }
    }

    // Play bass note (slower, on beat - Bass stem multiplier)
    if (step % 2 === 0) {
      const bassIndex = (step / 2) % bassNotes.length;
      const bassHz = bassNotes[bassIndex];
      if (bassHz && bassHz > 0) {
        const bMultiplier = stemGainSettings.bass;
        if (bMultiplier > 0.001) {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          
          osc.type = "sine"; // deep smooth sub bass
          osc.frequency.setValueAtTime(bassHz, time);
          
          gain.gain.setValueAtTime(volume * 0.6 * bMultiplier, time);
          gain.gain.exponentialRampToValueAtTime(0.0001, time + (stepDuration * 1.9));
          
          osc.connect(gain);
          if (musicGainNode) gain.connect(musicGainNode);
          
          osc.start(time);
          osc.stop(time + stepDuration * 2);
          activeAudioNodes.push(osc);
        }
      }
    }

    // Play subtle synthesized snare-like tick (Drums stem multiplier)
    if (step % 4 === 2) {
      const bMultiplier = stemGainSettings.drums;
      if (bMultiplier > 0.001) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(100, time); // low bump thump
        
        gain.gain.setValueAtTime(volume * 0.2 * bMultiplier, time);
        gain.gain.exponentialRampToValueAtTime(0.001, time + 0.1);
        
        osc.connect(gain);
        if (musicGainNode) gain.connect(musicGainNode);
        osc.start(time);
        osc.stop(time + 0.1);
        activeAudioNodes.push(osc);
      }
    }

    // Play ambient sweeping pad dyad chords (Ambient stem multiplier)
    if (step % 8 === 0) {
      const bMultiplier = stemGainSettings.ambient;
      if (bMultiplier > 0.001 && melodyNotes.length >= 2) {
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const gain = ctx.createGain();
        
        osc1.type = "sine";
        osc2.type = "sawtooth";
        
        const chordRoot = (melodyNotes[0] / 2) || 130.81;
        const chordFifth = (melodyNotes[4 % melodyNotes.length] / 2) || 196.00;
        
        osc1.frequency.setValueAtTime(chordRoot, time);
        osc2.frequency.setValueAtTime(chordFifth, time);
        
        gain.gain.setValueAtTime(volume * 0.15 * bMultiplier, time);
        gain.gain.exponentialRampToValueAtTime(0.0001, time + stepDuration * 7.5);
        
        osc1.connect(gain);
        osc2.connect(gain);
        if (musicGainNode) gain.connect(musicGainNode);
        
        osc1.start(time);
        osc2.start(time);
        osc1.stop(time + stepDuration * 8);
        osc2.stop(time + stepDuration * 8);
        activeAudioNodes.push(osc1, osc2);
      }
    }

    step++;
  };

  // Run scheduler interval
  musicInterval = setInterval(scheduleNextStep, stepDuration * 1000);
}

export function stopProceduralMusic() {
  if (musicInterval) {
    clearInterval(musicInterval);
    musicInterval = null;
  }
}

export function setProceduralMusicVolume(volume: number) {
  if (musicGainNode) {
    try {
      const ctx = getAudioContext();
      // Use linearRampToValueAtTime for a smooth professional 120ms fade transition
      musicGainNode.gain.linearRampToValueAtTime(volume, ctx.currentTime + 0.12);
    } catch (e) {
      console.warn("Could not sweep music gain", e);
    }
  }
}

export function setVoiceVolume(volume: number) {
  if (voiceGainNode) {
    try {
      const ctx = getAudioContext();
      voiceGainNode.gain.linearRampToValueAtTime(volume, ctx.currentTime + 0.08);
    } catch (e) {
      console.warn("Could not sweep voice gain", e);
    }
  }
}

// 5. Native synthesis clip effects sound generator (beep alerts / editor markers / transition chime)
export function playEditorChime(flavor: "success" | "trim" | "record") {
  const ctx = getAudioContext();
  const time = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  if (flavor === "success") {
    osc.frequency.setValueAtTime(523.25, time); // C5
    osc.frequency.setValueAtTime(659.25, time + 0.12); // E5
  } else if (flavor === "trim") {
    osc.frequency.setValueAtTime(440.00, time); // A4
    osc.frequency.setValueAtTime(349.23, time + 0.1); // F4
  } else {
    osc.frequency.setValueAtTime(587.33, time); // D5
    osc.frequency.setValueAtTime(293.66, time + 0.15); // D4
  }
  
  osc.type = "sine";
  gain.gain.setValueAtTime(0.15, time);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.3);
  
  osc.connect(gain);
  gain.connect(ctx.destination);
  
  osc.start(time);
  osc.stop(time + 0.3);
}

// 6. Stop all voices
export function stopAllActiveSounds() {
  activeAudioNodes.forEach((node) => {
    try {
      node.stop();
    } catch (e) {
      // already stopped
    }
  });
  activeAudioNodes = [];
}

// 7. Cleanup and shutdown
export function shutdownAudioEngine() {
  stopProceduralMusic();
  stopAllActiveSounds();
  if (audioCtx) {
    audioCtx.close();
    audioCtx = null;
  }
}
