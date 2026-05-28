export interface Subtitle {
  id: string;
  text: string;
  start: number; // in seconds
  end: number;   // in seconds
  voiceId?: string; // e.g. Puck, Kore
  customRecordUrl?: string; // Recorded blob URL if the user dubbed it themselves
  generatedTTSUrl?: string; // Synthesized base64 blob URL of Gemini TTS voice
  generatedTTSBase64?: string;
}

export interface PresetVideo {
  id: string;
  title: string;
  category: string;
  videoUrl?: string; // If actual video or fallback to procedural high-fidelity canvas simulation
  duration: number; // total duration in seconds
  subtitles: Subtitle[];
  defaultMusicPrompt: string;
  defaultMusicBPM: number;
}

export interface CropState {
  aspectRatio: "16:9" | "9:16" | "1:1" | "4:3" | "free";
  x: number; // percentage (0 - 100)
  y: number; // percentage (0 - 100)
  width: number; // percentage (0 - 100)
  height: number; // percentage (0 - 100)
}

export interface VideoState {
  currentPresetId: string;
  currentTime: number; // in seconds
  isPlaying: boolean;
  trimStart: number; // in seconds
  trimEnd: number;   // in seconds
  selectedFilter: string; // "none" | "grayscale" | "sepia" | "vaporwave" | "cinematic" | "retro"
  videoVolume: number; // 0 to 1
  selectedVoiceName: string; // e.g. Zephyr, Puck
  speed: number; // 0.5 to 2.0
  crop: CropState;
}

export interface MusicTrackState {
  bpm: number;
  prompt: string;
  synthType: "sine" | "square" | "triangle" | "sawtooth";
  melodyNotes: number[];
  bassNotes: number[];
  volume: number;
  isPlayingMusic: boolean;
  selectedStockTrack: string; // "custom" | "ambient" | "jazz" | "lofi" | "cyber"
}

export interface CopilotMessage {
  id: string;
  sender: "user" | "assistant";
  text: string;
  timestamp: Date;
}

export interface SavedProject {
  id: string;
  name: string;
  timestamp: string;
  currentPreset: PresetVideo;
  videoState: VideoState;
  subtitles: Subtitle[];
  musicState: MusicTrackState;
}

