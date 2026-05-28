import React, { useState, useEffect, useRef } from "react";
import {
  Play,
  Pause,
  Scissors,
  Volume2,
  VolumeX,
  Music,
  Mic,
  Sparkles,
  MessageSquare,
  Video,
  RefreshCw,
  Download,
  UploadCloud,
  ChevronRight,
  Trash2,
  Send,
  Check,
  Layers,
  Sliders,
  Sparkle,
  Radio,
  FileText,
  Square,
  Crop,
  Save,
  History,
  Clipboard,
  FileDown,
  Clock,
  Eye,
  Link
} from "lucide-react";
import { PRESET_VIDEOS } from "./data";
import {
  PresetVideo,
  VideoState,
  MusicTrackState,
  CopilotMessage,
  Subtitle,
  SavedProject
} from "./types";
import {
  getAudioContext,
  startUserRecording,
  loadAITTSVoice,
  playSubtitleVoice,
  startProceduralMusic,
  stopProceduralMusic,
  playEditorChime,
  stopAllActiveSounds,
  setProceduralMusicVolume,
  setVoiceVolume,
  updateAudioEngineStems
} from "./utils/audioEngine";
import VideoCanvas from "./components/VideoCanvas";
import SourceVideoMonitor from "./components/SourceVideoMonitor";

// Helper function to stringify JSON safely, avoiding cyclic/circular reference crashes
function sanitizeForJSON(val: any, visited = new WeakSet()): any {
  if (val === null || val === undefined) return val;
  if (typeof val !== "object") return val;
  if (typeof val === "function") return undefined;
  if (val instanceof Error) return { message: val.message, stack: val.stack };
  if (val instanceof Date) return val.toISOString();
  if (val instanceof RegExp) return val.toString();
  if (typeof Element !== "undefined" && (val instanceof Element || val instanceof Node)) return undefined;

  if (visited.has(val)) {
    return "[Circular]";
  }
  visited.add(val);

  if (Array.isArray(val)) {
    const arr: any[] = [];
    for (const item of val) {
      arr.push(sanitizeForJSON(item, visited));
    }
    return arr;
  }

  const clean: Record<string, any> = {};
  for (const key of Object.getOwnPropertyNames(val)) {
    try {
      const propVal = val[key];
      if (key.startsWith("_") || typeof propVal === "function") continue;
      clean[key] = sanitizeForJSON(propVal, visited);
    } catch (e) {
      // Ignore properties that throw on access
    }
  }
  return clean;
}

function safeStringify(obj: any, indent?: number): string {
  const seen = new WeakSet();
  try {
    return JSON.stringify(obj, (key, value) => {
      if (typeof value === "object" && value !== null) {
        if (seen.has(value)) {
          return undefined; // Strips cyclic references gracefully
        }
        seen.add(value);
      }
      return value;
    }, indent);
  } catch (err) {
    console.warn("safeStringify caught circular error, falling back to sanitizeForJSON:", err);
    try {
      const cleanObj = sanitizeForJSON(obj);
      return JSON.stringify(cleanObj, null, indent);
    } catch (innerErr) {
      console.error("Absolute safeStringify serialization fallback failed:", innerErr);
      return "{}";
    }
  }
}

export default function App() {
  // Preset Selection
  const [customPresets, setCustomPresets] = useState<PresetVideo[]>([]);
  const allPresets = [...PRESET_VIDEOS, ...customPresets];
  const [currentPreset, setCurrentPreset] = useState<PresetVideo>(PRESET_VIDEOS[0]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleVideoImport = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    // Secure local Object URL representation
    const url = URL.createObjectURL(file);
    showToast(`Decoding local video metadata for: ${file.name}...`);

    // Create a temporary video element to measure its actual duration asynchronously
    const tempVideo = document.createElement("video");
    tempVideo.src = url;
    tempVideo.onloadedmetadata = () => {
      const duration = Math.round(tempVideo.duration) || 15;
      
      const newPreset: PresetVideo = {
        id: `local-${Date.now()}`,
        title: file.name.substring(0, 24) + (file.name.length > 24 ? "..." : ""),
        category: "Local Upload",
        videoUrl: url,
        duration: duration,
        defaultMusicPrompt: "Smooth relaxing lofi study beat with warm guitar sweeps",
        defaultMusicBPM: 72,
        subtitles: [
          {
            id: `l-sub-${Date.now()}-1`,
            text: `Imported video file: "${file.name}". Start AI voice synthesizer sync!`,
            start: 0.5,
            end: Math.min(6.5, duration - 1)
          }
        ]
      };

      setCustomPresets((prev) => [...prev, newPreset]);
      setCurrentPreset(newPreset);
      showToast(`Success! Loaded "${file.name}" (${duration}s duration).`);
    };

    tempVideo.onerror = () => {
      showToast("Could not determine video metadata. Loading with 15s fallback.");
      const fallbackPreset: PresetVideo = {
        id: `local-${Date.now()}`,
        title: file.name,
        category: "Local Upload",
        videoUrl: url,
        duration: 15,
        defaultMusicPrompt: "Smooth relaxing lofi study beat with warm guitar sweeps",
        defaultMusicBPM: 72,
        subtitles: [
          {
            id: `l-sub-${Date.now()}-1`,
            text: `Imported video file: "${file.name}".`,
            start: 0.5,
            end: 14.0
          }
        ]
      };
      setCustomPresets((prev) => [...prev, fallbackPreset]);
      setCurrentPreset(fallbackPreset);
    };
  };

  // Main Editor State
  const [videoState, setVideoState] = useState<VideoState>({
    currentPresetId: PRESET_VIDEOS[0].id,
    currentTime: 0,
    isPlaying: false,
    trimStart: 0,
    trimEnd: PRESET_VIDEOS[0].duration,
    selectedFilter: "none",
    videoVolume: 0.6,
    selectedVoiceName: "Zephyr",
    speed: 1.0,
    crop: {
      aspectRatio: "16:9",
      x: 0,
      y: 0,
      width: 100,
      height: 100,
    },
  });

  // Music State
  const [musicState, setMusicState] = useState<MusicTrackState>({
    bpm: PRESET_VIDEOS[0].defaultMusicBPM,
    prompt: PRESET_VIDEOS[0].defaultMusicPrompt,
    synthType: "triangle",
    melodyNotes: [261.63, 293.66, 329.63, 349.23, 392.00, 440.00, 493.88, 523.25], // C Major
    bassNotes: [130.81, 146.83, 164.81, 174.61],
    volume: 0.25,
    isPlayingMusic: false,
    selectedStockTrack: "ambient",
  });

  // Custom User Loaded Sync Audio State
  const [customAudio, setCustomAudio] = useState<{
    url: string;
    name: string;
    volume: number;
    offset: number;
    loop: boolean;
    isMuted: boolean;
    duration: number;
    trimStart: number;
    trimEnd: number;
  } | null>(null);

  const [isDraggingAudio, setIsDraggingAudio] = useState(false);

  const handleAudioFile = (file: File) => {
    if (!file.type.startsWith("audio/")) {
      showToast("⚠️ Invalid file type. Please upload a valid audio track.");
      return;
    }
    const url = URL.createObjectURL(file);
    const tempAudio = new Audio(url);
    tempAudio.onloadedmetadata = () => {
      const dur = tempAudio.duration || 120;
      setCustomAudio({
        url,
        name: file.name,
        volume: 0.8,
        offset: 0,
        loop: false,
        isMuted: false,
        duration: dur,
        trimStart: 0,
        trimEnd: dur,
      });
    };
    tempAudio.onerror = () => {
      setCustomAudio({
        url,
        name: file.name,
        volume: 0.8,
        offset: 0,
        loop: false,
        isMuted: false,
        duration: 120,
        trimStart: 0,
        trimEnd: 120,
      });
    };
    showToast(`🎵 Custom audio loaded: ${file.name}. Sync it onto the timeline!`);
    playEditorChime("success");
  };

  const handleAudioDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingAudio(true);
  };

  const handleAudioDragLeave = () => {
    setIsDraggingAudio(false);
  };

  const handleAudioDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingAudio(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      handleAudioFile(file);
    }
  };

  // Dynamic Gemini Intelligence States
  const [selectedRewriterStyle, setSelectedRewriterStyle] = useState<string>("professional");
  const [isRewritingSubtitle, setIsRewritingSubtitle] = useState<boolean>(false);
  const [isSuggestingMusicPrompt, setIsSuggestingMusicPrompt] = useState<boolean>(false);

  // Active Left Rail Tab: "presets" | "music" | "dubbing" | "chat" | "saved" | "preview"
  const [activeTab, setActiveTab] = useState<"presets" | "music" | "dubbing" | "chat" | "saved" | "preview">("presets");

  // Active Center Photos App Editor Sub-Tab: "trim" | "adjust" | "filters" | "crop" | "audio"
  const [photosTab, setPhotosTab] = useState<"trim" | "adjust" | "filters" | "crop" | "audio">("trim");

  // Local Storage Saved Projects state
  const [savedProjects, setSavedProjects] = useState<SavedProject[]>([]);
  const [projectNameInput, setProjectNameInput] = useState("");

  // Populate Saved Projects on Mount
  useEffect(() => {
    const loaded = localStorage.getItem("vivid_ai_saved_projects");
    if (loaded) {
      try {
        setSavedProjects(JSON.parse(loaded));
      } catch (err) {
        console.error("Failed to parse saved projects from local storage:", err);
      }
    }
  }, []);

  // Visual Rule-of-Thirds Grid indicators toggle for high fidelity cropping layouts
  const [showCropGuideline, setShowCropGuideline] = useState(false);

  // Split comparison mode selector
  const [compareMode, setCompareMode] = useState(false);

  // Toggle state to display/hide the unedited live raw source video frame monitor
  const [showSourceFrame, setShowSourceFrame] = useState(true);

  // Video Editor States
  const [playbackMode, setPlaybackMode] = useState<"real" | "simulation">("real");
  const [brightness, setBrightness] = useState<number>(100);
  const [contrast, setContrast] = useState<number>(100);
  const [saturation, setSaturation] = useState<number>(100);

  // Voice & Music Audio Stem Separation State
  const [stemsState, setStemsState] = useState({
    isSeparated: false,
    isSeparating: false,
    progress: 0,
    logs: [] as string[],
    vocalsVolume: 1.0,
    pianoVolume: 1.0,
    bassVolume: 1.0,
    drumsVolume: 1.0,
    ambientVolume: 1.0,
    vocalsMuted: false,
    pianoMuted: false,
    bassMuted: false,
    drumsMuted: false,
    ambientMuted: false,
    vocalsSolo: false,
    pianoSolo: false,
    bassSolo: false,
    drumsSolo: false,
    ambientSolo: false,
  });

  // Gemini API Key billing/permissions error state
  const [geminiApiError, setGeminiApiError] = useState<string | null>(null);

  const checkGeminiResponseError = (data: any, status?: number) => {
    if (status === 403) {
      setGeminiApiError("403 PERMISSION_DENIED: Your backend project has been denied access. Check your Settings > Secrets values.");
      return;
    }
    if (!data) return;
    const errText = (data.error || data.explanation || data.description || data.text || "").toLowerCase();
    if (
      errText.includes("denied access") ||
      errText.includes("permission_denied") ||
      errText.includes("403") ||
      errText.includes("forbidden") ||
      errText.includes("restricted")
    ) {
      setGeminiApiError("403 PERMISSION_DENIED: Your backend project has been denied access. Check your Settings > Secrets values.");
    } else {
      setGeminiApiError(null);
    }
  };

  // Selection state for subtitles (e.g. for quick voice synchronizing)
  const [selectedSubId, setSelectedSubId] = useState<string>(PRESET_VIDEOS[0].subtitles[0].id);

  // Subtitles custom state array (stores active overrides, recording paths, or generated AI files)
  const [subtitles, setSubtitles] = useState<Subtitle[]>(PRESET_VIDEOS[0].subtitles);

  // Copilot messages
  const [chatMessages, setChatMessages] = useState<CopilotMessage[]>([
    {
      id: "init",
      sender: "assistant",
      text: "Welcome back, Director! I have preinstalled our deep neural multi-tracker. Feel free to ask me to analyze the transcript to auto-trim, compose a generative background score, or sync custom human/AI voice clones.",
      timestamp: new Date(),
    },
  ]);
  const [chatInput, setChatInput] = useState("");
  const [isTypingChat, setIsTypingChat] = useState(false);

  // AI Tool Loaders
  const [isTrimmingAI, setIsTrimmingAI] = useState(false);
  const [trimGoal, setTrimGoal] = useState("Make it short, snappy, and pack an emotional punch");
  const [isGeneratingTTS, setIsGeneratingTTS] = useState(false);
  const [isGeneratingMusic, setIsGeneratingMusic] = useState(false);
  const [isGeneratingAutoSubtitles, setIsGeneratingAutoSubtitles] = useState(false);
  const [autoSubtitlesGuidance, setAutoSubtitlesGuidance] = useState("");
  const [isCompilingResult, setIsCompilingResult] = useState(false);
  const [compileProgress, setCompileProgress] = useState(0);
  const [compileReport, setCompileReport] = useState<string[]>([]);
  
  // Custom Audio Recording States
  const [isRecordingMic, setIsRecordingMic] = useState(false);
  const [recordingSubtitleId, setRecordingSubtitleId] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  // Speech Detection & Video Volume Ducking Sub-system
  const [isVoiceDuckingActive, setIsVoiceDuckingActive] = useState(true);
  const [isUserSpeakingMic, setIsUserSpeakingMic] = useState(false);
  const [isLiveMicTalkover, setIsLiveMicTalkover] = useState(false);
  const [micVolumeLevel, setMicVolumeLevel] = useState(0); // scale 0-100 for volume meter overlays

  // Effect to continuously analyze voice activity from microphone (VAD holding gate)
  useEffect(() => {
    let activeStream: MediaStream | null = null;
    let audioContext: AudioContext | null = null;
    let sourceNode: MediaStreamAudioSourceNode | null = null;
    let analyserNode: AnalyserNode | null = null;
    let animationFrameId: number;

    const startAnalyzing = async (stream: MediaStream) => {
      try {
        const CtxClass = window.AudioContext || (window as any).webkitAudioContext;
        audioContext = new CtxClass();
        analyserNode = audioContext.createAnalyser();
        analyserNode.fftSize = 256;
        
        sourceNode = audioContext.createMediaStreamSource(stream);
        sourceNode.connect(analyserNode);

        const dataArray = new Uint8Array(analyserNode.frequencyBinCount);
        let silenceCount = 0;
        let lastSpeakingState = false;

        const checkVolume = () => {
          if (!analyserNode) return;
          analyserNode.getByteTimeDomainData(dataArray);

          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) {
            const val = (dataArray[i] - 128) / 128; // Normalize to sample spectrum -1..1
            sum += val * val;
          }
          const rms = Math.sqrt(sum / dataArray.length);
          
          // Multiply relative spectrum amplitude for a nice visual meter display rate
          setMicVolumeLevel(Math.min(100, Math.round(rms * 500)));

          // Voice detection threshold gate (0.018 - Room and background noise threshold, above is human speech)
          if (rms > 0.018) {
            silenceCount = 0;
            if (!lastSpeakingState) {
              lastSpeakingState = true;
              setIsUserSpeakingMic(true);
            }
          } else {
            silenceCount++;
            // Ducker hold threshold (~40 frames / 650ms) to ensure continuous speech doesn't trigger jittery audio pumping
            if (silenceCount > 40) {
              if (lastSpeakingState) {
                lastSpeakingState = false;
                setIsUserSpeakingMic(false);
              }
            }
          }

          animationFrameId = requestAnimationFrame(checkVolume);
        };

        checkVolume();
      } catch (err) {
        console.warn("Speech analyser block failure:", err);
      }
    };

    if (isRecordingMic && mediaRecorderRef.current && mediaRecorderRef.current.stream) {
      activeStream = mediaRecorderRef.current.stream;
      startAnalyzing(activeStream);
    } else if (isLiveMicTalkover) {
      navigator.mediaDevices.getUserMedia({ audio: true })
        .then((stream) => {
          activeStream = stream;
          startAnalyzing(stream);
        })
        .catch((err) => {
          console.error("Live Talkover permissions rejected by native browser constraints", err);
          setIsLiveMicTalkover(false);
          showToast("Microphone permissions required for Live Ducking Talk-over!");
        });
    } else {
      setIsUserSpeakingMic(false);
      setMicVolumeLevel(0);
    }

    return () => {
      if (animationFrameId) {
        cancelAnimationFrame(animationFrameId);
      }
      if (sourceNode) {
        try { sourceNode.disconnect(); } catch (e) {}
      }
      if (audioContext && audioContext.state !== "closed") {
        try { audioContext.close(); } catch (e) {}
      }
      if (isLiveMicTalkover && activeStream) {
        try { activeStream.getTracks().forEach((t) => t.stop()); } catch (e) {}
      }
    };
  }, [isRecordingMic, isLiveMicTalkover]);

  // Determine if a subtitle voiceover track is active right now
  const hasVoiceoverPlayingNow = videoState.isPlaying && subtitles.some(
    (sub) => videoState.currentTime >= sub.start && videoState.currentTime <= sub.end && (sub.customRecordUrl || sub.generatedTTSUrl)
  );

  // Combined indicator if speech overlays are actively broadcasting
  const isSpeechCurrentlyEmitted = isUserSpeakingMic || hasVoiceoverPlayingNow;

  // Dynamic multiplier (ducks volume down to 25% level when user/AI voice starts speaking)
  const activeDuckingMultiplier = isVoiceDuckingActive && isSpeechCurrentlyEmitted ? 0.25 : 1.0;

  // Responsive sidebar togglers
  const [isInspectorOpen, setIsInspectorOpen] = useState(true);
  const [isTimelineOpen, setIsTimelineOpen] = useState(true);

  useEffect(() => {
    // Auto collapse inspector panel on small screens for comfortable staging
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      setIsInspectorOpen(false);
    }
  }, []);

  // Toast / System Notification HUD banner
  const [notification, setNotification] = useState<string | null>(
    "Ready for video synchronization. Plug in your mic to test voiceovers!"
  );

  // Auto-switch subtitles state during playback
  useEffect(() => {
    setSubtitles(currentPreset.subtitles);
    setVideoState((prev) => ({
      ...prev,
      currentPresetId: currentPreset.id,
      currentTime: 0,
      trimStart: 0,
      trimEnd: currentPreset.duration,
    }));
    setSelectedSubId(currentPreset.subtitles[0]?.id || "");
    setMusicState((prev) => ({
      ...prev,
      bpm: currentPreset.defaultMusicBPM,
      prompt: currentPreset.defaultMusicPrompt,
    }));
    showToast(`Switched workspace to: ${currentPreset.title}`);
  }, [currentPreset]);

  // Sync Audio system playbacks with Video Timer
  useEffect(() => {
    if (videoState.isPlaying) {
      // If procedural music is enabled, start synthesizers
      if (musicState.isPlayingMusic) {
        startProceduralMusic(
          musicState.bpm,
          musicState.synthType,
          musicState.melodyNotes,
          musicState.bassNotes,
          musicState.volume * activeDuckingMultiplier
        );
      }
    } else {
      stopProceduralMusic();
      stopAllActiveSounds();
    }
  }, [videoState.isPlaying, musicState.isPlayingMusic, musicState.melodyNotes, musicState.bassNotes, musicState.bpm, musicState.volume, activeDuckingMultiplier]);

  // Dynamically sweep background music track volumes on speaking/ducking actions
  useEffect(() => {
    if (musicState.isPlayingMusic && videoState.isPlaying) {
      setProceduralMusicVolume(musicState.volume * activeDuckingMultiplier);
    }
  }, [musicState.isPlayingMusic, videoState.isPlaying, musicState.volume, activeDuckingMultiplier]);

  // Check and auto-trigger subtitle speech queues while video scrub playhead crosses them
  const lastActiveSubId = useRef<string>("");
  useEffect(() => {
    if (!videoState.isPlaying) return;
    
    const activeSub = subtitles.find(
      (sub) => videoState.currentTime >= sub.start && videoState.currentTime <= sub.end
    );

    if (activeSub && activeSub.id !== lastActiveSubId.current) {
      lastActiveSubId.current = activeSub.id;
      // Play either user recorded mic voiceover OR AI generated TTS if active!
      if (activeSub.customRecordUrl) {
        playSubtitleVoice(activeSub.id, activeSub.customRecordUrl, videoState.videoVolume);
        showToast(`🎙️ Playing custom voiceover: "${activeSub.text.substring(0, 30)}..."`);
      } else if (activeSub.generatedTTSUrl) {
        playSubtitleVoice(activeSub.id, activeSub.generatedTTSUrl, videoState.videoVolume);
        showToast(`🤖 Playing synthesized voice: "${activeSub.text.substring(0, 30)}..."`);
      }
    } else if (!activeSub) {
      lastActiveSubId.current = "";
    }
  }, [videoState.currentTime, videoState.isPlaying, subtitles, videoState.videoVolume]);

  // Global spacebar listener for playing/pausing clips
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Space" || e.key === " ") {
        // Prevent playing/pausing when typing in inputs/textareas
        const activeElement = document.activeElement;
        if (
          activeElement &&
          (activeElement.tagName === "INPUT" ||
            activeElement.tagName === "TEXTAREA" ||
            activeElement.getAttribute("contenteditable") === "true")
        ) {
          return;
        }
        
        e.preventDefault();
        getAudioContext(); // Awake browser Web Audio targets
        setVideoState(prev => ({ ...prev, isPlaying: !prev.isPlaying }));
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const customAudioRef = useRef<HTMLAudioElement | null>(null);

  // Sync custom audio instance options
  useEffect(() => {
    if (customAudio) {
      if (!customAudioRef.current) {
        customAudioRef.current = new Audio(customAudio.url);
      } else if (customAudioRef.current.src !== customAudio.url) {
        customAudioRef.current.pause();
        customAudioRef.current.src = customAudio.url;
      }
      customAudioRef.current.volume = customAudio.isMuted ? 0 : customAudio.volume * videoState.videoVolume;
      // We manually handle looping within the trimmed slice, so native loop is set to false
      customAudioRef.current.loop = false;
      customAudioRef.current.playbackRate = videoState.speed;
    } else {
      if (customAudioRef.current) {
        customAudioRef.current.pause();
        customAudioRef.current = null;
      }
    }
  }, [customAudio, videoState.videoVolume, videoState.speed]);

  // Sync custom audio actual playback (timing play/pause and precision seek positioning)
  useEffect(() => {
    const audio = customAudioRef.current;
    if (!audio || !customAudio) return;

    // Calculate timeline play time of custom audio relative to video currentTime
    const relativeTime = videoState.currentTime - customAudio.offset;
    const tStart = customAudio.trimStart ?? 0;
    const tEnd = customAudio.trimEnd ?? audio.duration ?? customAudio.duration ?? tStart + 10;
    const trimDuration = Math.max(0.1, tEnd - tStart);

    let desiredAudioTime = tStart;
    let shouldPlay = false;

    if (relativeTime >= 0) {
      if (customAudio.loop) {
        desiredAudioTime = tStart + (relativeTime % trimDuration);
        shouldPlay = true;
      } else if (relativeTime < trimDuration) {
        desiredAudioTime = tStart + relativeTime;
        shouldPlay = true;
      }
    }

    if (videoState.isPlaying) {
      if (shouldPlay) {
        // Prevent constant precision seek stuttering by checking threshold
        if (Math.abs(audio.currentTime - desiredAudioTime) > 0.2) {
          audio.currentTime = desiredAudioTime;
        }
        if (audio.paused) {
          audio.play().catch(e => console.warn("Failed to play user synced backup audio track:", e));
        }
      } else {
        if (!audio.paused) {
          audio.pause();
        }
      }
    } else {
      if (!audio.paused) {
        audio.pause();
      }
      if (shouldPlay) {
        if (Math.abs(audio.currentTime - desiredAudioTime) > 0.1) {
          audio.currentTime = desiredAudioTime;
        }
      } else {
        audio.currentTime = tStart;
      }
    }
  }, [videoState.isPlaying, videoState.currentTime, customAudio?.offset, customAudio?.loop, customAudio?.trimStart, customAudio?.trimEnd, !!customAudio]);

  // Cleanup custom audio node on unmount
  useEffect(() => {
    return () => {
      if (customAudioRef.current) {
        customAudioRef.current.pause();
        customAudioRef.current = null;
      }
    };
  }, []);

  // Stem gain calculation helpers (used in JSX and Web Audio updates)
  const isAnyStemSolo = stemsState.vocalsSolo || stemsState.pianoSolo || stemsState.bassSolo || stemsState.drumsSolo || stemsState.ambientSolo;
  
  const getStemActiveGain = (volume: number, muted: boolean, solo: boolean) => {
    if (!stemsState.isSeparated) return 1.0;
    if (isAnyStemSolo) {
      return solo && !muted ? volume : 0;
    }
    return muted ? 0 : volume;
  };

  const activeVocalsStemGain = getStemActiveGain(stemsState.vocalsVolume, stemsState.vocalsMuted, stemsState.vocalsSolo);
  const activePianoStemGain = getStemActiveGain(stemsState.pianoVolume, stemsState.pianoMuted, stemsState.pianoSolo);
  const activeBassStemGain = getStemActiveGain(stemsState.bassVolume, stemsState.bassMuted, stemsState.bassSolo);
  const activeDrumsStemGain = getStemActiveGain(stemsState.drumsVolume, stemsState.drumsMuted, stemsState.drumsSolo);
  const activeAmbientStemGain = getStemActiveGain(stemsState.ambientVolume, stemsState.ambientMuted, stemsState.ambientSolo);

  // Synchronize stem multipliers between React state and the Web Audio engine in real time
  useEffect(() => {
    updateAudioEngineStems({
      vocals: activeVocalsStemGain,
      piano: activePianoStemGain,
      bass: activeBassStemGain,
      drums: activeDrumsStemGain,
      ambient: activeAmbientStemGain
    });

    // Dynamically update active TTS voices audio context nodes as well if playing
    setVoiceVolume(videoState.voiceVolume * activeDuckingMultiplier * activeVocalsStemGain);
  }, [
    stemsState.isSeparated,
    activeVocalsStemGain,
    activePianoStemGain,
    activeBassStemGain,
    activeDrumsStemGain,
    activeAmbientStemGain,
    videoState.voiceVolume,
    activeDuckingMultiplier
  ]);

  // Simulated Multimodal Neural Stem Separator Core
  const runStemSeparationSimulation = () => {
    setStemsState(prev => ({
      ...prev,
      isSeparating: true,
      progress: 0,
      logs: [
        "Initializing AI Demolition Core...",
        "Reading multi-channel video audio stream frequency distribution..."
      ]
    }));
    playEditorChime("record");

    const steps = [
      { progress: 15, msg: "Applying High-Pass and Low-Pass filter sweeps to separate phase components..." },
      { progress: 35, msg: "Isolating Voice and Dialogue transients using spectral subtraction model..." },
      { progress: 55, msg: "Analyzing piano harmonics resonance with matrix factorization..." },
      { progress: 75, msg: "Isolating percussion drum transients & baseline frequencies (Sub-bass - 60Hz)..." },
      { progress: 90, msg: "Reassembling vocal soundwaves and instrument stem matrices into discrete soundboard gain sliders..." },
      { progress: 100, msg: "Extraction successful! 5-channel Multi-Stem Virtual Mixer unlocked." }
    ];

    steps.forEach((step, index) => {
      setTimeout(() => {
        setStemsState(prev => ({
          ...prev,
          progress: step.progress,
          logs: [...prev.logs, step.msg],
          isSeparated: step.progress === 100 ? true : prev.isSeparated,
          isSeparating: step.progress === 100 ? false : true,
        }));
        if (step.progress === 100) {
          showToast("✓ Stem Separation completed! 5-channel mixer unlocked.");
          playEditorChime("success");
        }
      }, (index + 1) * 750);
    });
  };

  const showToast = (msg: string) => {
    setNotification(msg);
    setTimeout(() => {
      setNotification((curr) => (curr === msg ? null : curr));
    }, 4500);
  };

  // Soundscape presets fallback definitions
  const selectStockMusicPreset = (presetName: string) => {
    let bpm = 110;
    let melody: number[] = [];
    let bass: number[] = [];
    let synthType: "sine" | "square" | "triangle" | "sawtooth" = "triangle";
    let promptText = "";

    switch (presetName) {
      case "ambient":
        bpm = 65;
        melody = [293.66, 329.63, 392.00, 440.00, 587.33, 493.88, 392.00, 293.66]; // Alpine crystal notes
        bass = [146.83, 196.00, 220.00, 146.83];
        synthType = "sine";
        promptText = "Ocean breeze drone pads with cinematic crystal bells";
        break;
      case "cyberpunk":
        bpm = 128;
        melody = [110.0, 110.0, 220.0, 165.0, 110.0, 130.81, 146.83, 165.0]; // Fast tension
        bass = [55.0, 55.0, 65.41, 73.42];
        synthType = "sawtooth";
        promptText = "High-octane neon cybernetic hacker beat with heavy synth harmonics";
        break;
      case "lofi":
        bpm = 80;
        melody = [261.63, 311.13, 392.00, 466.16, 349.23, 293.66, 392.00, 349.23]; // Chill jazz chords
        bass = [130.81, 155.56, 196.00, 174.61];
        synthType = "triangle";
        promptText = "Cozy vintage record scratches with warm retro rhodes keyboards";
        break;
      default:
        bpm = 110;
        melody = [261.63, 293.66, 329.63, 349.23, 392.00, 440.00, 493.88, 523.25];
        bass = [130.81, 146.83, 164.81, 196.00];
        synthType = "triangle";
        promptText = "Balanced cinematic arpeggiator";
    }

    setMusicState((prev) => ({
      ...prev,
      selectedStockTrack: presetName,
      bpm,
      melodyNotes: melody,
      bassNotes: bass,
      synthType,
      prompt: promptText,
    }));
    playEditorChime("success");
    showToast(`Loaded procedural MIDI hook: [${presetName.toUpperCase()}] at ${bpm} BPM`);
  };

  // 1. Trigger AI Smart Trim Recommendations
  const handleAISmartTrim = async () => {
    setIsTrimmingAI(true);
    playEditorChime("trim");
    showToast("Analyzing clips transcripts and goals using Gemini AI...");

    try {
      const response = await fetch("/api/ai/trim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: safeStringify({
          scriptTranscript: currentPreset.subtitles,
          userGoal: trimGoal,
          duration: currentPreset.duration,
        }),
      });
      const data = await response.json();
      checkGeminiResponseError(data, response.status);
      
      if (data.recommendedStart !== undefined && data.recommendedEnd !== undefined) {
        setVideoState((prev) => ({
          ...prev,
          trimStart: Math.max(0, data.recommendedStart),
          trimEnd: Math.min(currentPreset.duration, data.recommendedEnd),
          currentTime: Math.max(0, data.recommendedStart),
        }));
        
        // Push guidance to copilot Chat
        setChatMessages((prev) => [
          ...prev,
          {
            id: `trim-${Date.now()}`,
            sender: "assistant",
            text: `🎯 **AI Cut Recommendation Applied:** Moved bounds to [${data.recommendedStart}s - ${data.recommendedEnd}s].\n\n*Reasoning:* ${data.explanation}`,
            timestamp: new Date(),
          },
        ]);
        showToast("AI Smart Trim successfully calculated and applied!");
      }
    } catch (err) {
      console.error(err);
      showToast("Error executing Gemini AI clip trimming request.");
    } finally {
      setIsTrimmingAI(false);
    }
  };

  // Rewrite subtitle text according to requested style tone
  const handleRewriteSubtitle = async (subtitleId: string) => {
    const targetSub = subtitles.find(s => s.id === subtitleId);
    if (!targetSub) return;

    setIsRewritingSubtitle(true);
    showToast(`🤖 Rewriting cue in "${selectedRewriterStyle}" style...`);

    try {
      const response = await fetch("/api/ai/rewrite-subtitle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: safeStringify({
          text: targetSub.text,
          style: selectedRewriterStyle,
        }),
      });

      const data = await response.json();
      checkGeminiResponseError(data, response.status);
      if (data.rewrittenText) {
        setSubtitles(prev => prev.map(sub => {
          if (sub.id === subtitleId) {
            return {
              ...sub,
              text: data.rewrittenText,
              // Since dialogue has changed, clear previously synthesized voices
              generatedTTSUrl: undefined,
              generatedTTSBase64: undefined,
            };
          }
          return sub;
        }));
        showToast("✨ Subtitle text rewritten with Gemini intelligence!");
        playEditorChime("success");
      }
    } catch (err) {
      console.error("Failed to rewrite subtitle:", err);
      showToast("⚠️ Could not rewrite subtitle: Assistant Offline.");
    } finally {
      setIsRewritingSubtitle(false);
    }
  };

  // AI-powered dynamic subtitle/caption automated generation
  const handleAutoGenerateSubtitles = async () => {
    setIsGeneratingAutoSubtitles(true);
    showToast("🪄 Generating timed subtitle cues via Gemini...");

    try {
      const response = await fetch("/api/ai/generate-subtitles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: safeStringify({
          videoTitle: currentPreset.title,
          videoCategory: currentPreset.category,
          videoDuration: currentPreset.duration,
          userGuidance: autoSubtitlesGuidance,
        }),
      });

      const data = await response.json();
      checkGeminiResponseError(data, response.status);
      if (data.subtitles && Array.isArray(data.subtitles) && data.subtitles.length > 0) {
        setSubtitles(data.subtitles);
        setSelectedSubId(data.subtitles[0].id);
        showToast("✨ Timed subtitles completely auto-generated!");
        playEditorChime("success");
      } else {
        showToast("⚠️ Received empty response from subtitles generator.");
      }
    } catch (err) {
      console.error("Failed to generate subtitles:", err);
      showToast("⚠️ Subtitle auto-generation request failed.");
    } finally {
      setIsGeneratingAutoSubtitles(false);
    }
  };

  // Human-friendly interactive compiling simulation
  const handleSimulateCompilation = () => {
    setIsCompilingResult(true);
    setCompileProgress(0);
    setCompileReport(["Initializing Vivid Video Compilator engine..."]);
    
    const steps = [
      { progress: 15, msg: "Parsing active clip frames and duration limits..." },
      { progress: 30, msg: `Baking cinematic color grade matrix filter: [${videoState.selectedFilter.toUpperCase()}] (Brightness: ${brightness}%, Contrast: ${contrast}%, Saturation: ${saturation}%)` },
      { progress: 50, msg: `Overlaying ${subtitles.length} synchronized subtitle overlay timed tracks` },
      { progress: 65, msg: `Dubbing and blending vocal overlays onto stream: ${subtitles.filter(s => s.customRecordUrl || s.generatedTTSUrl).length} active speech tracks` },
      { progress: 80, msg: musicState.prompt ? `Fusing procedural background soundtrack score: "${musicState.prompt.substring(0, 30)}..." at ${musicState.bpm} BPM` : "No custom score prompt provided; carrying over original soundtrack" },
      { progress: 95, msg: stemsState.isSeparated ? "Applying 5-channel AI stem separations mixer gains" : "Applying default unified audio mix gains" },
      { progress: 100, msg: "🎉 Rendering complete! Final high-compliance H.264/AAC MP4 stream generated." }
    ];

    steps.forEach((step, idx) => {
      setTimeout(() => {
        setCompileProgress(step.progress);
        setCompileReport(prev => [...prev, step.msg]);
        if (step.progress === 100) {
          setIsCompilingResult(false);
          showToast("🎥 Composition Compiled! High fidelity preview successfully rendered.");
          playEditorChime("success");
        }
      }, (idx + 1) * 750);
    });
  };

  // Auto-Suggest an amazing soundtrack/BGM design based on active preset profile details
  const handleSuggestMusicPrompt = async () => {
    setIsSuggestingMusicPrompt(true);
    showToast("🪄 Sound Director designing ambient score parameters...");

    try {
      const response = await fetch("/api/ai/suggest-bgm-prompt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: safeStringify({
          videoTitle: currentPreset.title,
          videoCategory: currentPreset.category,
          subtitles: subtitles,
        }),
      });

      const data = await response.json();
      checkGeminiResponseError(data, response.status);
      if (data.suggestedPrompt) {
        setMusicState(prev => ({
          ...prev,
          prompt: data.suggestedPrompt,
          bpm: data.suggestedBpm || prev.bpm,
          synthType: (data.suggestedSynth as any) || prev.synthType,
        }));
        showToast("🎼 Dynamic score style parameters loaded! Press Synthesize Music to construct waveform.");
        playEditorChime("success");
      }
    } catch (err) {
      console.error("Failed to suggest bgm prompt:", err);
      showToast("⚠️ Could not design custom score suggestions.");
    } finally {
      setIsSuggestingMusicPrompt(false);
    }
  };

  // 2. Synthesize overdub voice using Gemini TTS Text-to-Speech modalities
  const handleAIVoiceSynthesize = async (subtitleId: string) => {
    const targetSub = subtitles.find(s => s.id === subtitleId);
    if (!targetSub) return;

    setIsGeneratingTTS(true);
    showToast(`Generating AI synthesized voice cloning for: "${targetSub.text.substring(0, 20)}..."`);

    try {
      const response = await fetch("/api/ai/generate-voice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: safeStringify({
          text: targetSub.text,
          voiceName: videoState.selectedVoiceName,
          speed: videoState.speed,
        }),
      });
      
      const data = await response.json();
      checkGeminiResponseError(data, response.status);
      
      if (data.base64Audio) {
        const decodedUrl = await loadAITTSVoice(subtitleId, data.base64Audio);
        
        // Update subtitles array state
        setSubtitles(prev => prev.map(sub => {
          if (sub.id === subtitleId) {
            return {
              ...sub,
              generatedTTSUrl: decodedUrl,
              generatedTTSBase64: data.base64Audio,
              voiceId: videoState.selectedVoiceName,
              customRecordUrl: undefined, // Clears custom override
            };
          }
          return sub;
        }));
        
        playEditorChime("success");
        showToast(`Successfully synthesized and loaded voice: ${videoState.selectedVoiceName}`);
      } else if (data.isMock) {
        // Safe Client-sides fallback using browser SpeechSynthesis API
        const utter = new SpeechSynthesisUtterance(targetSub.text);
        // Find best match in SpeechSynthesis Voices
        const systemVoices = window.speechSynthesis?.getVoices() || [];
        if (systemVoices.length > 0) {
          utter.voice = systemVoices[0];
        }
        utter.rate = videoState.speed;
        
        // Save dummy element signifier so UI registers it is synthesized!
        setSubtitles(prev => prev.map(sub => {
          if (sub.id === subtitleId) {
            return {
              ...sub,
              generatedTTSUrl: "speech-synthesis-mock", // Trigger fallback
              voiceId: videoState.selectedVoiceName + " (Browser Native)",
              customRecordUrl: undefined,
            };
          }
          return sub;
        }));

        window.speechSynthesis?.speak(utter);
        showToast(`[Local Fallback] Speak: "${targetSub.text.substring(0, 30)}..."`);
      }
    } catch (err) {
      console.error("Voice Generation failed", err);
      showToast("Could not generate voice stream using Gemini.");
    } finally {
      setIsGeneratingTTS(false);
    }
  };

  // 3. Compose new procedural background sound track using natural language
  const handleGenerateAIMusic = async () => {
    if (!musicState.prompt.trim()) return;

    setIsGeneratingMusic(true);
    showToast(`Composing custom procedural background track: "${musicState.prompt.substring(0, 30)}..."`);

    try {
      const response = await fetch("/api/ai/generate-music", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: safeStringify({
          prompt: musicState.prompt,
          durationSeconds: currentPreset.duration,
        }),
      });

      const data = await response.json();
      checkGeminiResponseError(data, response.status);

      if (data.melodyNotes && data.bassNotes) {
        setMusicState(prev => ({
          ...prev,
          bpm: data.bpm || 110,
          melodyNotes: data.melodyNotes,
          bassNotes: data.bassNotes,
          synthType: data.synthType || "sine",
          selectedStockTrack: "custom",
        }));

        setChatMessages(prev => [
          ...prev,
          {
            id: `music-${Date.now()}`,
            sender: "assistant",
            text: `🎵 **AI Composer Soundscape generated!**\n- **BPM**: ${data.bpm}\n- **Synth wave**: ${data.synthType}\n- **Flow**: ${data.description}`,
            timestamp: new Date(),
          }
        ]);
        playEditorChime("success");
        showToast("AI background chords generated successfully! Press Play to hear live.");
      }
    } catch (err) {
      console.error("Failed to generate AI music track", err);
      showToast("Error generating custom voice soundscapes.");
    } finally {
      setIsGeneratingMusic(false);
    }
  };

  // 4. Send Message to Co-director Copilot
  const handleSendCopilotChat = async () => {
    if (!chatInput.trim()) return;

    const userMsg: CopilotMessage = {
      id: `u-${Date.now()}`,
      sender: "user",
      text: chatInput,
      timestamp: new Date(),
    };

    setChatMessages((prev) => [...prev, userMsg]);
    setChatInput("");
    setIsTypingChat(true);

    try {
      const response = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: safeStringify({
          messages: [...chatMessages, userMsg],
          currentScript: subtitles,
          currentTrim: { start: videoState.trimStart, end: videoState.trimEnd },
        }),
      });

      const data = await response.json();
      checkGeminiResponseError(data, response.status);
      setChatMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          sender: "assistant",
          text: data.text || "I'm ready to render your cut!",
          timestamp: new Date(),
        },
      ]);
    } catch (err) {
      console.error(err);
      showToast("Failed to compile direct feedback.");
    } finally {
      setIsTypingChat(false);
    }
  };

  // 5. Native Microphonic Voice Sync Overdubbing
  const handleStartMicRecord = async (subtitleId: string) => {
    try {
      // Audio context initialization
      getAudioContext();
      
      const { mediaRecorder, chunks } = await startUserRecording();
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = chunks;
      
      setRecordingSubtitleId(subtitleId);
      setIsRecordingMic(true);
      playEditorChime("record");
      showToast("🗣️ Microphone recording active. Read carefully to overlay your vocal track!");
    } catch (err) {
      console.error("Microphone access failed", err);
      showToast("Error: Could not access microphone. Verify hardware permissions in index.html.");
    }
  };

  const handleStopMicRecord = () => {
    if (!mediaRecorderRef.current || !recordingSubtitleId) return;

    mediaRecorderRef.current.onstop = () => {
      const blob = new Blob(audioChunksRef.current, { type: "audio/webm;codecs=opus" });
      const recordUrl = URL.createObjectURL(blob);

      // Save to subtitles state
      setSubtitles(prev => prev.map(sub => {
        if (sub.id === recordingSubtitleId) {
          return {
            ...sub,
            customRecordUrl: recordUrl,
            generatedTTSUrl: undefined, // Clear synth fallback
          };
        }
        return sub;
      }));

      playEditorChime("success");
      showToast("🎉 Recording complete! Human voice synched perfectly to subtitle cue.");
      setRecordingSubtitleId(null);
      setIsRecordingMic(false);
    };

    mediaRecorderRef.current.stop();
    // Stop raw physical tracks
    mediaRecorderRef.current.stream.getTracks().forEach(track => track.stop());
  };

  const triggerManualPlaySubVoice = (sub: Subtitle) => {
    if (sub.customRecordUrl) {
      playSubtitleVoice(sub.id, sub.customRecordUrl, videoState.videoVolume);
    } else if (sub.generatedTTSUrl) {
      if (sub.generatedTTSUrl === "speech-synthesis-mock") {
        const utter = new SpeechSynthesisUtterance(sub.text);
        window.speechSynthesis?.speak(utter);
      } else {
        playSubtitleVoice(sub.id, sub.generatedTTSUrl, videoState.videoVolume);
      }
    } else {
      showToast("No personalized voiceover saved yet. Record or Synthesize above!");
    }
  };

  const deleteSubtitleVoiceOverride = (subId: string) => {
    setSubtitles(prev => prev.map(s => {
      if (s.id === subId) {
        return {
          ...s,
          customRecordUrl: undefined,
          generatedTTSUrl: undefined,
          generatedTTSBase64: undefined,
        };
      }
      return s;
    }));
    showToast("Cleared custom voiceover layer. Restored natural ambient stream.");
  };

  const triggerExportSimulation = () => {
    playEditorChime("success");
    // Show simulation summary file download complete or project ready
    const exportSummary = `AI VIDEO EXPORT SUMMARY\n\n` +
      `Title: ${currentPreset.title}\n` +
      `Filter Look: ${videoState.selectedFilter.toUpperCase()}\n` +
      `Trim Bounds: ${videoState.trimStart.toFixed(1)}s to ${videoState.trimEnd.toFixed(1)}s\n` +
      `AI Sync Track Options:\n` +
      subtitles.map(s => ` - Cue ${s.id}: ${s.customRecordUrl ? 'Human Recording' : s.generatedTTSUrl ? 'AI Dubbed (' + (s.voiceId || 'Speech') + ')' : 'System HUD Ambient'}`).join('\n') +
      `\nBackground score prompt: ${musicState.prompt}\n` +
      `BPM speed: ${musicState.bpm}`;

    const blob = new Blob([exportSummary], { type: "text/plain" });
    const u = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = u;
    a.download = `${currentPreset.id}-ai-final-cut.txt`;
    a.click();
    showToast("🎥 Project parsed! Render export log downloaded to your local device.");
  };

  // Save current workspace state to local storage
  const saveProjectToLocalStorage = (customName?: string) => {
    const textName = (customName || projectNameInput).trim() || `Cut - ${currentPreset.title} (${new Date().toLocaleTimeString()})`;
    
    const newPrj: SavedProject = {
      id: `saved-prj-${Date.now()}`,
      name: textName,
      timestamp: new Date().toLocaleString(),
      currentPreset,
      videoState: {
        ...videoState,
        isPlaying: false, // safe pause default on save/load
      },
      subtitles,
      musicState: {
        ...musicState,
        isPlayingMusic: false, // don't auto-start raw audio nodes upon load
      },
    };

    const updated = [newPrj, ...savedProjects];
    setSavedProjects(updated);
    localStorage.setItem("vivid_ai_saved_projects", safeStringify(updated));
    setProjectNameInput("");
    showToast(`💾 Saved composition "${textName}" directly to local storage!`);
    playEditorChime("success");
  };

  // Load selected workspace project
  const loadProjectFromLocalStorage = (project: SavedProject) => {
    const isCustomBlob = project.currentPreset.videoUrl?.startsWith("blob:");
    
    // Check if preset already in preset lists
    const exists = PRESET_VIDEOS.some(p => p.id === project.currentPreset.id) || customPresets.some(p => p.id === project.currentPreset.id);
    if (!exists) {
      setCustomPresets(prev => [...prev, project.currentPreset]);
    }

    setCurrentPreset(project.currentPreset);
    setVideoState({
      ...project.videoState,
      isPlaying: false,
    });
    setSubtitles(project.subtitles);
    setMusicState(project.musicState);
    
    if (isCustomBlob) {
      showToast(`⚡ Workspace restored: "${project.name}" (Drop/import your original file again to play video!)`);
    } else {
      showToast(`✨ Workspace fully restored: "${project.name}"`);
    }
    playEditorChime("success");
  };

  // Delete project from local storage
  const deleteProjectFromLocalStorage = (id: string) => {
    const updated = savedProjects.filter(p => p.id !== id);
    setSavedProjects(updated);
    localStorage.setItem("vivid_ai_saved_projects", safeStringify(updated));
    showToast("🗑️ Project removed from local storage.");
    playEditorChime("trim");
  };

  // Paste raw text string imported state directly
  const handleImportRawJSON = (jsonText: string) => {
    try {
      if (!jsonText.trim()) return;
      const parsed = JSON.parse(jsonText);
      if (!parsed.currentPreset || !parsed.videoState) {
        showToast("⚠️ Invalid project format inside object.");
        return;
      }
      
      const newPrj: SavedProject = {
        id: parsed.id || `saved-prj-imported-${Date.now()}`,
        name: parsed.name || `Imported Cut (${new Date().toLocaleTimeString()})`,
        timestamp: parsed.timestamp || new Date().toLocaleString(),
        currentPreset: parsed.currentPreset,
        videoState: parsed.videoState,
        subtitles: parsed.subtitles || parsed.currentPreset.subtitles,
        musicState: parsed.musicState || musicState,
      };

      const updated = [newPrj, ...savedProjects];
      setSavedProjects(updated);
      localStorage.setItem("vivid_ai_saved_projects", safeStringify(updated));
      showToast(`📥 Successfully loaded & saved state for "${newPrj.name}"!`);
      loadProjectFromLocalStorage(newPrj);
    } catch (err) {
      console.error(err);
      showToast("❌ Parsing failed. Ensure clipboard content is a valid exported state JSON.");
    }
  };

  return (
    <div id="app-root-container" className="flex flex-col h-screen w-full bg-[#0C0C0E] text-[#E0E0E0] font-sans overflow-hidden">
      
      {/* Top Navigation Bar */}
      <nav id="top-nav" className="h-14 border-b border-[#2A2A2E] flex items-center justify-between px-3 md:px-6 bg-[#161618] shrink-0 select-none">
        <div className="flex items-center gap-4 md:gap-8">
          <div className="flex items-center gap-1.5 md:gap-2">
            <div className="w-7 h-7 md:w-8 md:h-8 bg-indigo-600 rounded flex items-center justify-center shrink-0">
              <div className="w-3 h-3 md:w-3.5 md:h-3.5 bg-white rotate-45 rounded-xs"></div>
            </div>
            <span className="font-extrabold tracking-tight text-sm md:text-lg text-white">VIVID <span className="text-indigo-400 font-light">AI</span></span>
            <span className="hidden sm:inline-block text-[9px] uppercase bg-[#1D1D21] border border-[#2A2A2E] text-indigo-300 font-mono px-1.5 py-0.5 rounded ml-0.5">v4.0 PRO</span>
          </div>

          <div className="hidden md:flex items-center gap-5 text-xs font-semibold text-gray-400 uppercase tracking-wider">
            <button className={`hover:text-white transition-all duration-150 pb-1 mt-1 ${activeTab === 'presets' ? 'text-indigo-400 border-b-2 border-indigo-550' : ''}`} onClick={() => { setActiveTab("presets"); setIsInspectorOpen(true); }}>Workspace Studio</button>
            <button className={`hover:text-white transition-all duration-150 pb-1 mt-1 ${activeTab === 'dubbing' ? 'text-indigo-400 border-b-2 border-indigo-550' : ''}`} onClick={() => { setActiveTab("dubbing"); setIsInspectorOpen(true); }}>Vocal Sync</button>
            <button className={`hover:text-white transition-all duration-150 pb-1 mt-1 ${activeTab === 'stems' ? 'text-indigo-400 border-b-2 border-indigo-550' : ''}`} onClick={() => { setActiveTab("stems"); setIsInspectorOpen(true); }}>Stem Splitter 🎛️</button>
            <button className={`hover:text-white transition-all duration-150 pb-1 mt-1 ${activeTab === 'music' ? 'text-indigo-400 border-b-2 border-indigo-550' : ''}`} onClick={() => { setActiveTab("music"); setIsInspectorOpen(true); }}>Soundscape</button>
            <button className={`hover:text-white transition-all duration-150 pb-1 mt-1 ${activeTab === 'chat' ? 'text-indigo-400 border-b-2 border-indigo-550' : ''}`} onClick={() => { setActiveTab("chat"); setIsInspectorOpen(true); }}>Copilot Chat</button>
            <button className={`hover:text-white text-indigo-350 transition-all duration-150 pb-1 mt-1 ${activeTab === 'saved' ? 'text-purple-400 border-b-2 border-purple-550' : ''}`} onClick={() => { setActiveTab("saved"); setIsInspectorOpen(true); }}>Saved Cuts</button>
            <button className={`hover:text-white text-emerald-350 transition-all duration-150 pb-1 mt-1 ${activeTab === 'preview' ? 'text-emerald-400 border-b-2 border-emerald-550' : ''}`} onClick={() => { setActiveTab("preview"); setIsInspectorOpen(true); }}>Edited Preview 🎬</button>
          </div>
        </div>

        <div className="flex items-center gap-2 md:gap-4">
          <div className="hidden lg:block text-xs text-gray-400 font-mono bg-[#08080A] px-3 py-1.5 rounded border border-[#2A2A2E]">
            Active Cut: <span className="text-emerald-400 font-bold">{currentPreset.title}</span>
          </div>
          
          <button
            onClick={() => setIsInspectorOpen(!isInspectorOpen)}
            id="toggle-inspector-btn"
            className={`px-2.5 py-1.5 border rounded text-xs font-bold flex items-center gap-1.5 transition-all outline-none ${
              isInspectorOpen 
                ? "bg-indigo-950/40 border-indigo-500/50 text-indigo-300 hover:bg-indigo-900/30" 
                : "bg-[#1E1E22] border-[#2A2A2E] text-gray-300 hover:bg-[#27272C]"
            }`}
            title="Toggle Settings & AI Inspector (I)"
          >
            <Sliders className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{isInspectorOpen ? "Hide Panel" : "Configure Look"}</span>
            <span className="sm:hidden">Settings</span>
          </button>

          <button
            onClick={triggerExportSimulation}
            id="export-btn"
            className="px-2.5 sm:px-4 py-1.5 sm:py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded shadow-lg shadow-indigo-900/40 hover:shadow-indigo-800/60 active:scale-95 transition-all uppercase tracking-wider flex items-center gap-1 md:gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden xs:inline">Export</span>
            <span className="inline xs:hidden">Render</span>
          </button>
        </div>
      </nav>

      {/* Main Content Workspace Layout */}
      <div id="main-content-row" className="flex-1 flex flex-col lg:flex-row overflow-hidden min-h-0 relative">
        
        {/* Tool Rail (Left vertical bar selection on desktop, upper bar on mobile) */}
        <aside id="left-rail" className="w-full lg:w-16 h-12 lg:h-auto border-b lg:border-b-0 lg:border-r border-[#2A2A2E] flex lg:flex-col flex-row items-center justify-around lg:justify-start py-1 lg:py-6 gap-2 lg:gap-6 bg-[#111113] shrink-0 select-none">
          <button
            onClick={() => { setActiveTab("presets"); setIsInspectorOpen(true); }}
            id="rail-btn-presets"
            title="Video Presets"
            className={`w-10 h-10 lg:w-11 lg:h-11 rounded-xl flex items-center justify-center transition-all cursor-pointer relative ${
              activeTab === "presets"
                ? "bg-[#1D1D21] text-indigo-400 border border-indigo-500/40 shadow-inner"
                : "text-gray-500 hover:text-white hover:bg-gray-800/20"
            }`}
          >
            <Video className="w-4 h-4 lg:w-5 lg:h-5" />
            {activeTab === "presets" && <div className="absolute bottom-0 lg:bottom-auto right-2 lg:right-0 left-2 lg:left-auto top-auto lg:top-3 h-0.5 lg:h-auto lg:w-1 bg-indigo-500 rounded-t lg:rounded-l" />}
          </button>

          <button
            onClick={() => { setActiveTab("dubbing"); setIsInspectorOpen(true); }}
            id="rail-btn-dubbing"
            title="AI Voice Sync & Dubs"
            className={`w-10 h-10 lg:w-11 lg:h-11 rounded-xl flex items-center justify-center transition-all cursor-pointer relative ${
              activeTab === "dubbing"
                ? "bg-[#1D1D21] text-indigo-400 border border-indigo-500/40 shadow-inner"
                : "text-gray-500 hover:text-white hover:bg-gray-800/20"
            }`}
          >
            <Mic className="w-4 h-4 lg:w-5 lg:h-5" />
            {activeTab === "dubbing" && <div className="absolute bottom-0 lg:bottom-auto right-2 lg:right-0 left-2 lg:left-auto top-auto lg:top-3 h-0.5 lg:h-auto lg:w-1 bg-indigo-500 rounded-t lg:rounded-l" />}
          </button>

          <button
            onClick={() => { setActiveTab("stems"); setIsInspectorOpen(true); }}
            id="rail-btn-stems"
            title="AI Stem Splitter & Mixer"
            className={`w-10 h-10 lg:w-11 lg:h-11 rounded-xl flex items-center justify-center transition-all cursor-pointer relative ${
              activeTab === "stems"
                ? "bg-[#1D1D21] text-indigo-400 border border-indigo-500/40 shadow-inner"
                : "text-gray-500 hover:text-white hover:bg-gray-800/20"
            }`}
          >
            <Layers className="w-4 h-4 lg:w-5 lg:h-5 text-indigo-400" />
            {activeTab === "stems" && <div className="absolute bottom-0 lg:bottom-auto right-2 lg:right-0 left-2 lg:left-auto top-auto lg:top-3 h-0.5 lg:h-auto lg:w-1 bg-indigo-500 rounded-t lg:rounded-l" />}
          </button>

          <button
            onClick={() => { setActiveTab("music"); setIsInspectorOpen(true); }}
            id="rail-btn-music"
            title="Procedural Music Score"
            className={`w-10 h-10 lg:w-11 lg:h-11 rounded-xl flex items-center justify-center transition-all cursor-pointer relative ${
              activeTab === "music"
                ? "bg-[#1D1D21] text-indigo-400 border border-indigo-500/40 shadow-inner"
                : "text-gray-500 hover:text-white hover:bg-gray-800/20"
            }`}
          >
            <Music className="w-4 h-4 lg:w-5 lg:h-5" />
            {activeTab === "music" && <div className="absolute bottom-0 lg:bottom-auto right-2 lg:right-0 left-2 lg:left-auto top-auto lg:top-3 h-0.5 lg:h-auto lg:w-1 bg-indigo-500 rounded-t lg:rounded-l" />}
          </button>

          <button
            onClick={() => { setActiveTab("chat"); setIsInspectorOpen(true); }}
            id="rail-btn-chat"
            title="AI Director Copilot"
            className={`w-10 h-10 lg:w-11 lg:h-11 rounded-xl flex items-center justify-center transition-all cursor-pointer relative ${
              activeTab === "chat"
                ? "bg-[#1D1D21] text-indigo-400 border border-indigo-500/40 shadow-inner"
                : "text-gray-500 hover:text-white hover:bg-gray-800/20"
            }`}
          >
            <MessageSquare className="w-4 h-4 lg:w-5 lg:h-5" />
            {activeTab === "chat" && <div className="absolute bottom-0 lg:bottom-auto right-2 lg:right-0 left-2 lg:left-auto top-auto lg:top-3 h-0.5 lg:h-auto lg:w-1 bg-indigo-500 rounded-t lg:rounded-l text-indigo-400" />}
          </button>

          <button
            onClick={() => { setActiveTab("saved"); setIsInspectorOpen(true); }}
            id="rail-btn-saved"
            title="Saved Compositions (Local Storage)"
            className={`w-10 h-10 lg:w-11 lg:h-11 rounded-xl flex items-center justify-center transition-all cursor-pointer relative ${
              activeTab === "saved"
                ? "bg-[#1D1D21] text-[#A78BFA] border border-[#C084FC]/30 shadow-inner"
                : "text-gray-500 hover:text-white hover:bg-gray-800/20"
            }`}
          >
            <Save className="w-4 h-4 lg:w-5 lg:h-5" />
            {activeTab === "saved" && <div className="absolute bottom-0 lg:bottom-auto right-2 lg:right-0 left-2 lg:left-auto top-auto lg:top-3 h-0.5 lg:h-auto lg:w-1 bg-[#A78BFA] rounded-t lg:rounded-l" />}
          </button>

          <button
            onClick={() => { setActiveTab("preview"); setIsInspectorOpen(true); }}
            id="rail-btn-preview"
            title="Edited Video Preview"
            className={`w-10 h-10 lg:w-11 lg:h-11 rounded-xl flex items-center justify-center transition-all cursor-pointer relative ${
              activeTab === "preview"
                ? "bg-[#1D1D21] text-emerald-400 border border-emerald-500/40 shadow-inner"
                : "text-gray-500 hover:text-white hover:bg-gray-800/20"
            }`}
          >
            <Eye className="w-4 h-4 lg:w-5 lg:h-5" />
            {activeTab === "preview" && <div className="absolute bottom-0 lg:bottom-auto right-2 lg:right-0 left-2 lg:left-auto top-auto lg:top-3 h-0.5 lg:h-auto lg:w-1 bg-emerald-500 rounded-t lg:rounded-l" />}
          </button>

          <div className="hidden lg:block lg:flex-1" />

          {/* Miniature Web-audio status button indicator (hidden in mobile tab bar) */}
          <div className="hidden lg:flex flex-col items-center gap-2">
            <div className={`w-3 h-3 rounded-full ${videoState.isPlaying ? 'bg-amber-400' : 'bg-green-500'} animate-pulse`} title="Neural Clock Sync" />
            <span className="text-[8px] font-mono text-gray-600 block">CLOCK</span>
          </div>
        </aside>

        {/* Central Core Preview Monitor Column */}
        <section id="center-panel" className="flex-1 flex flex-col bg-[#08080A] overflow-y-auto p-4 md:p-6 pb-2 min-w-0">
          
          {/* Gemini API Key billing/permissions troubleshooting warning */}
          {geminiApiError && (
            <div id="gemini-billing-alert" className="mb-5 bg-red-950/25 border-l-4 border-red-500 p-4 rounded-r shadow-lg transition-all duration-300">
              <div className="flex items-start gap-3">
                <span className="text-base shrink-0 select-none">⚠️</span>
                <div className="flex-1">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-red-300">
                    Gemini API Access Restrained (403 Permission Denied)
                  </h3>
                  <p className="text-xs text-red-200/80 mt-1 leading-normal">
                    The active API key or parent Google Cloud project is restricted: <code className="bg-red-950/50 px-1 py-0.5 rounded font-mono text-[10px] text-red-400">Your project has been denied access</code>.
                  </p>
                  <p className="text-xs text-gray-300 mt-2 leading-relaxed">
                    To restore direct, highly precise multi-modal AI intelligence:
                  </p>
                  <ol className="list-decimal list-inside text-[11px] text-gray-400 mt-1 space-y-1">
                    <li>Open the <strong className="text-gray-200">Settings &gt; Secrets</strong> sidebar flow at the top right of Google AI Studio.</li>
                    <li>Update or verify the <code className="bg-gray-900/50 px-1.5 py-0.5 rounded font-mono text-[10px]">GEMINI_API_KEY</code> token config.</li>
                    <li>Make sure standard billing is enabled or select a billing-active project.</li>
                  </ol>
                  <div className="mt-3.5 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setGeminiApiError(null)}
                      className="text-[10px] font-mono font-bold text-gray-300 hover:text-white border border-gray-700 hover:border-gray-500 px-2.5 py-1 rounded transition-all cursor-pointer bg-red-950/40 active:scale-95"
                    >
                      Continue Offline (Demo Engaged)
                    </button>
                    <span className="text-xs text-amber-500/80 font-mono text-[10px] flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse"></span>
                      Local simulation fallback is safely operational
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Notification / Toast Alert banner */}
          {notification && (
            <div id="ai-status-alert" className="mb-4 bg-[#111113] border-l-4 border-indigo-500 px-4 py-3 rounded shadow-lg flex items-center justify-between transition-all duration-300">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-indigo-400 shrink-0" />
                <span className="text-xs text-indigo-100 font-mono tracking-wide">{notification}</span>
              </div>
              <button type="button" onClick={() => setNotification(null)} className="text-gray-500 hover:text-white text-xs px-2 select-none">×</button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-3">
              <h2 className="text-xs font-bold uppercase tracking-[0.15em] text-gray-400 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-indigo-500 animate-ping"></span>
                Live Program Output Feed
              </h2>
              {isVoiceDuckingActive && isSpeechCurrentlyEmitted && (
                <span className="flex items-center gap-1 bg-[#4F46E5]/20 text-[#C084FC] border border-[#C084FC]/30 rounded-full px-2 py-0.5 text-[9px] font-mono font-bold animate-pulse">
                  <Mic className="w-2.5 h-2.5 text-indigo-400 animate-bounce" />
                  🗣️ DUCKING ON: {Math.round(activeDuckingMultiplier * 100)}% Volume
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowSourceFrame(!showSourceFrame);
                  playEditorChime("trim");
                  showToast(!showSourceFrame ? "Original Source Frame active!" : "Original Source Frame hidden");
                }}
                className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-mono border transition-all cursor-pointer ${
                  showSourceFrame
                    ? "bg-indigo-600 border-indigo-500 text-white shadow shadow-indigo-950/50 font-bold"
                    : "bg-[#111113]/80 border-[#2A2A2E] text-gray-400 hover:text-white"
                }`}
                title="Toggle raw unedited uploaded/source video frame monitor"
              >
                <span>Source Monitor</span>
                <span className={`w-1.5 h-1.5 rounded-full ${showSourceFrame ? "bg-emerald-400 animate-pulse" : "bg-gray-600"}`} />
              </button>
              <button
                type="button"
                onClick={() => {
                  setCompareMode(!compareMode);
                  playEditorChime("trim");
                  showToast(!compareMode ? "Split-screen comparison active! (Original vs Edited)" : "Comparison deactivated");
                }}
                className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-mono border transition-all cursor-pointer ${
                  compareMode
                    ? "bg-indigo-600 border-indigo-500 text-white shadow shadow-indigo-950/50 font-bold"
                    : "bg-[#111113]/80 border-[#2A2A2E] text-gray-400 hover:text-white"
                }`}
                title="Toggle side-by-side comparison screen"
              >
                <span>Split Compare</span>
                <span className={`w-1.5 h-1.5 rounded-full ${compareMode ? "bg-emerald-400 animate-pulse" : "bg-gray-600"}`} />
              </button>
              <div className="flex items-center gap-2.5 bg-[#111113] py-1 px-3 rounded-full border border-[#2A2A2E] text-[10px] font-mono">
                <span className="text-gray-500">Duration: {currentPreset.duration}s</span>
                <span className="text-[#2A2A2E]">|</span>
                <span className="text-indigo-400">Trimmed: {(videoState.trimEnd - videoState.trimStart).toFixed(1)}s</span>
              </div>
            </div>
          </div>

          {/* Main Monitor Workspace (Grid layout displaying Edited Output and Raw Source Frame side-by-side on wide screens) */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
            {/* Left Column: Edited High Fidelity Canvas Output */}
            <div className={`${showSourceFrame ? "xl:col-span-7" : "xl:col-span-12"} flex flex-col gap-2`}>
              {showSourceFrame && (
                <div className="text-[10px] font-mono text-indigo-400 font-bold tracking-wider mb-1 flex items-center gap-1.5 select-none uppercase">
                  <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 animate-pulse" />
                  Edited Composition Canvas Output
                </div>
              )}
              <VideoCanvas
                preset={currentPreset}
                currentTime={videoState.currentTime}
                isPlaying={videoState.isPlaying}
                filter={videoState.selectedFilter}
                trimStart={videoState.trimStart}
                trimEnd={videoState.trimEnd}
                speed={videoState.speed}
                volume={videoState.videoVolume * activeDuckingMultiplier * activeVocalsStemGain}
                crop={videoState.crop}
                showCropOverlay={showCropGuideline}
                compareMode={compareMode}
                playbackMode={playbackMode}
                brightness={brightness}
                contrast={contrast}
                saturation={saturation}
                onTimeUpdate={(newTime) => {
                  setVideoState((prev) => ({
                    ...prev,
                    currentTime: Number(newTime.toFixed(4)),
                  }));
                }}
              />
            </div>

            {/* Right Column: Original Uploaded/Ingested Video Frame Monitor */}
            {showSourceFrame && (
              <div className="xl:col-span-5 flex flex-col gap-2">
                <div className="text-[10px] font-mono text-gray-400 font-bold tracking-wider mb-1 flex items-center gap-1.5 select-none uppercase">
                  <span className="w-1.5 h-1.5 rounded-full bg-orange-500 animate-pulse" />
                  Original Raw Ingested Source Frame
                </div>
                <SourceVideoMonitor
                  preset={currentPreset}
                  currentTime={videoState.currentTime}
                  isPlaying={videoState.isPlaying}
                  onImportClick={() => {
                    if (fileInputRef.current) {
                      fileInputRef.current.click();
                    }
                  }}
                  onTriggerPlayPause={() => {
                    setVideoState((prev) => ({
                      ...prev,
                      isPlaying: !prev.isPlaying,
                    }));
                  }}
                />
              </div>
            )}
          </div>

          {/* Photos-vibe Cinematic Filmstrip Timeline Trimmer Block */}
          <div id="photos-filmstrip-timeline" className="mt-4 bg-[#111113] rounded-xl border border-[#2A2A2E] p-4 flex flex-col gap-3 select-none">
            <div className="flex justify-between items-center text-xs font-mono">
              <span className="text-gray-400 font-bold tracking-widest uppercase text-[9px] flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse"></span>
                Cinematic Filmstrip Trimmer
              </span>
              <div className="flex items-center gap-2 bg-[#08080A] px-2 py-0.5 rounded border border-[#202022]">
                <span className="text-[9px] text-gray-500">Playhead Position:</span>
                <span className="text-red-400 font-bold font-mono text-[9px]">{videoState.currentTime.toFixed(2)}s</span>
              </div>
            </div>

            {/* Practical filmstrip container */}
            <div className="relative h-14 w-full rounded-lg bg-[#08080A] border border-[#202022] overflow-hidden select-none">
              {/* 1. Underlying Filmstrip Cell Track based on current selected preset */}
              <div className="absolute inset-0 flex h-full">
                {currentPreset.id === 'tech-vlog' ? (
                  Array.from({ length: 12 }).map((_, i) => (
                    <div key={i} className="flex-1 h-full bg-gradient-to-r from-[#170a2c] to-[#04081c] border-r border-gray-950/40 flex flex-col items-center justify-center p-1 relative overflow-hidden">
                      <div className="absolute top-1 text-[5px] font-mono text-cyan-500 opacity-25 select-none">CYBER_{i}</div>
                      <div className="w-1 h-1 rounded-full bg-cyan-400 opacity-15 mt-3 animate-pulse" />
                      <div className="absolute bottom-1 text-[5px] font-mono text-gray-600">00:{String(Math.round(i * (currentPreset.duration / 12))).padStart(2, "0")}</div>
                    </div>
                  ))
                ) : currentPreset.id === 'culinary-vlog' ? (
                  Array.from({ length: 12 }).map((_, i) => (
                    <div key={i} className="flex-1 h-full bg-gradient-to-r from-[#300e05] to-[#120401] border-r border-gray-950/40 flex flex-col items-center justify-center p-1 relative overflow-hidden">
                      <div className="absolute top-1 text-[5px] font-mono text-orange-500 opacity-25 select-none">BAKE_{i}</div>
                      <div className="w-1.5 h-0.5 bg-amber-500 opacity-15 rounded rotate-12 mt-3" />
                      <div className="absolute bottom-1 text-[5px] font-mono text-gray-600">00:{String(Math.round(i * (currentPreset.duration / 12))).padStart(2, "0")}</div>
                    </div>
                  ))
                ) : (
                  Array.from({ length: 12 }).map((_, i) => (
                    <div key={i} className="flex-1 h-full bg-gradient-to-r from-[#03241b] to-[#010906] border-r border-gray-950/40 flex flex-col items-center justify-center p-1 relative overflow-hidden">
                      <div className="absolute top-1 text-[5px] font-mono text-emerald-500 opacity-25 select-none font-mono">DRONE_{i}</div>
                      <div className="w-1 h-1 border border-emerald-400 opacity-20 rotate-45 mt-3" />
                      <div className="absolute bottom-1 text-[5px] font-mono text-gray-600">00:{String(Math.round(i * (currentPreset.duration / 12))).padStart(2, "0")}</div>
                    </div>
                  ))
                )}
              </div>

              {/* 2. Inactive Left Bound transparent dimming overlay */}
              <div 
                className="absolute left-0 top-0 bottom-0 bg-black/75 backdrop-blur-[0.5px] border-r-2 border-amber-500/95 z-10 transition-all duration-75"
                style={{ width: `${(videoState.trimStart / currentPreset.duration) * 100}%` }}
              />

              {/* 3. Inactive Right Bound transparent dimming overlay */}
              <div 
                className="absolute top-0 bottom-0 right-0 bg-black/75 backdrop-blur-[0.5px] border-l-2 border-amber-500/95 z-10 transition-all duration-75"
                style={{ left: `${(videoState.trimEnd / currentPreset.duration) * 100}%` }}
              />

              {/* 4. Highly visual active bounding highlights box */}
              <div 
                className="absolute top-0 bottom-0 border-y-2 border-amber-400 pointer-events-none z-10"
                style={{ 
                  left: `${(videoState.trimStart / currentPreset.duration) * 100}%`,
                  width: `${((videoState.trimEnd - videoState.trimStart) / currentPreset.duration) * 100}%` 
                }}
              >
                {/* Visual calipers signifiers */}
                <div className="absolute top-0 bottom-0 left-0 w-1 bg-amber-400" />
                <div className="absolute top-0 bottom-0 right-0 w-1 bg-amber-400" />
              </div>

              {/* 5. Smooth Red Playhead vertical needle overlay */}
              <div 
                className="absolute top-0 bottom-0 w-[2px] bg-[#ef4444] z-20 pointer-events-none shadow"
                style={{ left: `${(videoState.currentTime / currentPreset.duration) * 100}%` }}
              >
                {/* Glowing playhead needle anchor pin */}
                <div className="absolute -top-1 -left-[4px] w-2.5 h-2.5 rounded-full bg-red-500 border border-white shadow-md shadow-red-900/50" />
              </div>

              {/* 6. Coarse full-width click scrubber trigger track */}
              <input
                type="range"
                min="0"
                max={currentPreset.duration}
                step="0.05"
                value={videoState.currentTime}
                onChange={(e) => {
                  const targetTime = parseFloat(e.target.value);
                  setVideoState((prev) => ({
                    ...prev,
                    currentTime: targetTime,
                  }));
                }}
                className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize z-30"
                title="Slide playhead to scrub raw stream"
              />
            </div>

            {/* Sub-trim sliders and precision caliper edit buttons underneath */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-[#08080A] p-3 rounded-lg border border-[#202022]">
              <div className="flex flex-col gap-1">
                <div className="flex justify-between items-center text-[9px] font-mono text-gray-500">
                  <span className="flex items-center gap-1">
                    <span className="w-1.5 h-1.5 bg-amber-500 rounded-full" />
                    Caliper Start:
                  </span>
                  <span className="text-amber-400 font-bold font-mono">{videoState.trimStart.toFixed(1)}s</span>
                </div>
                <div className="flex items-center gap-2">
                  <button 
                    type="button"
                    onClick={() => {
                      setVideoState(prev => {
                        const nextVal = Math.max(0, prev.trimStart - 0.5);
                        return { ...prev, trimStart: nextVal, currentTime: Math.max(nextVal, prev.currentTime) };
                      });
                      playEditorChime("trim");
                    }} 
                    className="w-6.5 h-6.5 bg-[#1c1c1e] hover:bg-[#2c2c2e] text-gray-300 font-bold rounded border border-[#2a2a2c] flex items-center justify-center text-xs cursor-pointer select-none active:scale-95"
                    title="-0.5s"
                  >
                    -
                  </button>
                  <input
                    type="range"
                    min="0"
                    max={currentPreset.duration - 2}
                    step="0.5"
                    value={videoState.trimStart}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      setVideoState(prev => ({
                        ...prev,
                        trimStart: val,
                        currentTime: Math.max(val, prev.currentTime)
                      }));
                    }}
                    className="flex-1 accent-amber-500 w-full cursor-pointer h-1 rounded bg-zinc-800"
                    title="Fine trimmer start caliper"
                  />
                  <button 
                    type="button"
                    onClick={() => {
                      setVideoState(prev => {
                        const nextVal = Math.min(prev.trimEnd - 2, prev.trimStart + 0.5);
                        return { ...prev, trimStart: nextVal, currentTime: Math.max(nextVal, prev.currentTime) };
                      });
                      playEditorChime("trim");
                    }}
                    className="w-6.5 h-6.5 bg-[#1c1c1e] hover:bg-[#2c2c2e] text-gray-300 font-bold rounded border border-[#2a2a2c] flex items-center justify-center text-xs cursor-pointer select-none active:scale-95"
                    title="+0.5s"
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex justify-between items-center text-[9px] font-mono text-gray-500">
                  <span className="flex items-center gap-1">
                    <span className="w-1.5 h-1.5 bg-amber-500 rounded-full" />
                    Caliper End:
                  </span>
                  <span className="text-amber-400 font-bold font-mono">{videoState.trimEnd.toFixed(1)}s</span>
                </div>
                <div className="flex items-center gap-2">
                  <button 
                    type="button"
                    onClick={() => {
                      setVideoState(prev => {
                        const nextVal = Math.max(prev.trimStart + 2, prev.trimEnd - 0.5);
                        return { ...prev, trimEnd: nextVal, currentTime: Math.min(nextVal, prev.currentTime) };
                      });
                      playEditorChime("trim");
                    }} 
                    className="w-6.5 h-6.5 bg-[#1c1c1e] hover:bg-[#2c2c2e] text-gray-300 font-bold rounded border border-[#2a2a2c] flex items-center justify-center text-xs cursor-pointer select-none active:scale-95"
                    title="-0.5s"
                  >
                    -
                  </button>
                  <input
                    type="range"
                    min={videoState.trimStart + 2}
                    max={currentPreset.duration}
                    step="0.5"
                    value={videoState.trimEnd}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      setVideoState(prev => ({
                        ...prev,
                        trimEnd: val,
                        currentTime: Math.min(val, prev.currentTime)
                      }));
                    }}
                    className="flex-1 accent-amber-500 w-full cursor-pointer h-1 rounded bg-zinc-800"
                    title="Fine trimmer end caliper"
                  />
                  <button 
                    type="button"
                    onClick={() => {
                      setVideoState(prev => {
                        const nextVal = Math.min(currentPreset.duration, prev.trimEnd + 0.5);
                        return { ...prev, trimEnd: nextVal, currentTime: Math.min(nextVal, prev.currentTime) };
                      });
                      playEditorChime("trim");
                    }}
                    className="w-6.5 h-6.5 bg-[#1c1c1e] hover:bg-[#2c2c2e] text-gray-300 font-bold rounded border border-[#2a2a2c] flex items-center justify-center text-xs cursor-pointer select-none active:scale-95"
                    title="+0.5s"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Core Navigation Controls Panel & Mechanical Play buttons */}
          <div id="playback-console-new" className="mt-3 bg-[#111113] rounded-xl border border-[#2A2A2E] p-3 flex flex-col sm:flex-row items-center justify-between gap-3 select-none">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono text-indigo-400 bg-indigo-950/40 border border-indigo-900/40 px-2.5 py-1 rounded font-bold">
                00:{(Math.floor(videoState.currentTime)).toString().padStart(2, "0")}:{((videoState.currentTime % 1) * 100).toFixed(0).padStart(2, "0")}
              </span>
              <span className="text-xs text-gray-600">/</span>
              <span className="text-[10px] font-mono text-gray-400 bg-gray-950 px-2 py-1 rounded border border-gray-800">
                00:{Math.floor(currentPreset.duration).toString().padStart(2, "0")}:00
              </span>
            </div>

            {/* Circular key triggers */}
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setVideoState(prev => ({ ...prev, currentTime: prev.trimStart }));
                  playEditorChime("trim");
                  showToast("Jumped video playhead to start caliper");
                }}
                className="w-8 h-8 rounded-full bg-[#1c1c1e] hover:bg-[#28282c] border border-[#2a2a2e] flex items-center justify-center text-gray-400 hover:text-white cursor-pointer active:scale-90 transition-all text-[9px] font-mono font-bold"
                title="Rewind to Trim Start"
              >
                |◀
              </button>

              <button
                type="button"
                onClick={() => {
                  getAudioContext();
                  setVideoState(prev => ({ ...prev, isPlaying: !prev.isPlaying }));
                }}
                className={`w-10 h-10 rounded-full flex items-center justify-center transition-all cursor-pointer active:scale-95 border ${
                  videoState.isPlaying 
                    ? "bg-amber-500 border-amber-655 text-black hover:bg-amber-400" 
                    : "bg-indigo-600 border-indigo-700 text-white hover:bg-indigo-505"
                }`}
                title={videoState.isPlaying ? "Pause" : "Play (Spacebar)"}
              >
                {videoState.isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
              </button>

              <button
                type="button"
                onClick={() => {
                  setVideoState(prev => ({ ...prev, currentTime: prev.trimStart }));
                  showToast("Loop cycle fully restarted.");
                }}
                className="w-8 h-8 rounded-full bg-[#1c1c1e] hover:bg-[#28282c] border border-[#2a2a2e] flex items-center justify-center text-gray-400 hover:text-white cursor-pointer active:scale-90 transition-all"
                title="Reset Loop"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Quick Speed velocity badges */}
            <div className="flex items-center gap-1 bg-[#08080A] p-0.5 rounded border border-[#2A2A2E]">
              {[0.5, 1.0, 1.5, 2.0].map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => {
                    setVideoState(prev => ({ ...prev, speed: rate }));
                    showToast(`Velocity rate altered to: ${rate}x`);
                  }}
                  className={`px-2 py-0.5 rounded text-[9px] font-mono font-bold cursor-pointer transition-colors ${
                    videoState.speed === rate
                      ? "bg-indigo-600/30 text-indigo-300 border border-indigo-700/50"
                      : "text-gray-500 hover:text-gray-300"
                  }`}
                >
                  {rate}x
                </button>
              ))}
            </div>
          </div>

          {/* Subheader tab toggles matching native Photos tabs */}
          <div id="photos-tabs-selection" className="mt-4 border-b border-[#2A2A2E] bg-[#111113] p-1.5 rounded-t-xl flex items-center justify-around gap-1 font-sans select-none overflow-x-auto">
            <button
              type="button"
              onClick={() => { setPhotosTab("trim"); setActiveTab("presets"); }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap ${
                photosTab === "trim" 
                  ? "bg-[#1d1d21] text-amber-400 border border-[#3A3A3E] shadow-inner" 
                  : "text-gray-400 hover:text-white hover:bg-gray-800/10"
              }`}
            >
              <Scissors className="w-3 h-3" /> Trim 📹
            </button>
            
            <button
              type="button"
              onClick={() => { setPhotosTab("adjust"); }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap ${
                photosTab === "adjust" 
                  ? "bg-[#1d1d21] text-amber-400 border border-[#3A3A3E] shadow-inner" 
                  : "text-gray-400 hover:text-white hover:bg-gray-800/10"
              }`}
            >
              <Sliders className="w-3 h-3" /> Adjust 🎨
            </button>

            <button
              type="button"
              onClick={() => { setPhotosTab("filters"); }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap ${
                photosTab === "filters" 
                  ? "bg-[#1d1d21] text-amber-400 border border-[#3A3A3E] shadow-inner" 
                  : "text-gray-400 hover:text-white hover:bg-gray-800/10"
              }`}
            >
              <Sparkle className="w-3 h-3" /> Filters 🎬
            </button>

            <button
              type="button"
              onClick={() => { setPhotosTab("crop"); }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap ${
                photosTab === "crop" 
                  ? "bg-[#1d1d21] text-amber-400 border border-[#3A3A3E] shadow-inner" 
                  : "text-gray-400 hover:text-white hover:bg-gray-800/10"
              }`}
            >
              <Crop className="w-3 h-3" /> Crop ✂️
            </button>

            <button
              type="button"
              onClick={() => { setPhotosTab("audio"); }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap ${
                photosTab === "audio" 
                  ? "bg-[#1d1d21] text-amber-400 border border-[#3A3A3E] shadow-inner" 
                  : "text-gray-400 hover:text-white hover:bg-gray-800/10"
              }`}
            >
              <Music className="w-3 h-3" /> Dubs & Music 🎙️
            </button>
          </div>

          <div className="bg-[#111113] rounded-b-xl border border-t-0 border-[#2A2A2E] p-4 flex flex-col gap-4">
            {photosTab === "trim" && (
              <div className="flex flex-col gap-4 animate-fadeIn">
                <div className="flex justify-between items-center bg-zinc-950/40 border border-[#202022] p-2.5 rounded-lg">
                  <div>
                    <span className="block text-[11px] font-bold text-gray-300">💡 smart Trim auto-cutter</span>
                    <span className="block text-[9px] text-gray-500 mt-0.5">Let Gemini analyze vlogs to isolate the key highlighted action periods</span>
                  </div>
                  <span className="text-[10px] bg-indigo-950/40 text-indigo-300 border border-indigo-750/30 font-mono px-2 py-0.5 rounded font-bold">GEMINI 2.0</span>
                </div>
                
                <div className="flex flex-col sm:flex-row items-stretch gap-2">
                  <input
                    type="text"
                    value={trimGoal}
                    onChange={(e) => setTrimGoal(e.target.value)}
                    placeholder="E.g., zoom closely onto the culinary progress/drone climax peak..."
                    className="flex-1 bg-[#08080A] border border-[#2A2A2E] text-xs text-gray-300 px-3 py-2 rounded-lg outline-none focus:border-indigo-500 transition-colors"
                  />
                  <button
                    onClick={handleAISmartTrim}
                    disabled={isTrimmingAI}
                    className="py-2 px-4 bg-[#4f46e5] hover:bg-indigo-500 text-white text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 select-none whitespace-nowrap"
                  >
                    {isTrimmingAI ? (
                      <>
                        <RefreshCw className="w-3 h-3 animate-spin" />
                        AI Analysis...
                      </>
                    ) : (
                      <>
                        <Sparkle className="w-3 h-3" />
                        Execute Auto Trim
                      </>
                    )}
                  </button>
                </div>

                <div className="flex items-center justify-between p-2 rounded bg-zinc-950/30 border border-[#202022]">
                  <span className="text-[10px] font-mono text-gray-400">Main Video Volume Decibels:</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setVideoState(prev => ({ ...prev, videoVolume: prev.videoVolume === 0 ? 0.7 : 0 }))}
                      className="text-gray-400 hover:text-white"
                    >
                      {videoState.videoVolume === 0 ? <VolumeX className="w-4 h-4 text-rose-455" /> : <Volume2 className="w-4 h-4 text-cyan-455" />}
                    </button>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      value={videoState.videoVolume}
                      onChange={(e) => setVideoState(prev => ({ ...prev, videoVolume: parseFloat(e.target.value) }))}
                      className="w-32 h-1 bg-[#2A2A2E] rounded-lg appearance-none cursor-pointer accent-indigo-500"
                    />
                    <span className="text-[10px] font-mono min-w-[32px] text-right text-gray-400">{Math.round(videoState.videoVolume * 100)}%</span>
                  </div>
                </div>
              </div>
            )}

            {photosTab === "adjust" && (
              <div className="flex flex-col gap-4 animate-fadeIn">
                <div className="flex justify-between items-center">
                  <span className="text-[11px] font-bold text-gray-300">💡 precise Levels & Exposure Corrections</span>
                  <button
                    type="button"
                    onClick={() => {
                      setBrightness(100);
                      setContrast(100);
                      setSaturation(100);
                      showToast("Reset all visual levels to original 100%");
                    }}
                    className="text-[9px] font-mono uppercase bg-[#1d1d21] hover:bg-gray-850 text-gray-400 hover:text-white px-2.5 py-1 rounded border border-[#2a2a2e] cursor-pointer"
                  >
                    Reset Corrections
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="bg-[#08080A] p-2.5 rounded-lg border border-[#202022] flex flex-col gap-1">
                    <div className="flex justify-between text-[10px] font-mono text-gray-400">
                      <span>Brightness:</span>
                      <span className="text-amber-400 font-bold">{brightness}%</span>
                    </div>
                    <input
                      type="range"
                      min="50"
                      max="150"
                      step="1"
                      value={brightness}
                      onChange={(e) => setBrightness(parseInt(e.target.value))}
                      className="w-full accent-amber-500 cursor-pointer h-1 rounded"
                    />
                  </div>

                  <div className="bg-[#08080A] p-2.5 rounded-lg border border-[#202022] flex flex-col gap-1">
                    <div className="flex justify-between text-[10px] font-mono text-gray-400">
                      <span>Contrast:</span>
                      <span className="text-amber-400 font-bold">{contrast}%</span>
                    </div>
                    <input
                      type="range"
                      min="50"
                      max="150"
                      step="1"
                      value={contrast}
                      onChange={(e) => setContrast(parseInt(e.target.value))}
                      className="w-full accent-amber-500 cursor-pointer h-1 rounded"
                    />
                  </div>

                  <div className="bg-[#08080A] p-2.5 rounded-lg border border-[#202022] flex flex-col gap-1">
                    <div className="flex justify-between text-[10px] font-mono text-gray-400">
                      <span>Saturation:</span>
                      <span className="text-amber-400 font-bold">{saturation}%</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="200"
                      step="1"
                      value={saturation}
                      onChange={(e) => setSaturation(parseInt(e.target.value))}
                      className="w-full accent-amber-500 cursor-pointer h-1 rounded"
                    />
                  </div>
                </div>
              </div>
            )}

            {photosTab === "filters" && (
              <div className="flex flex-col gap-3 animate-fadeIn">
                <span className="text-[11px] font-bold text-gray-300">🎬 Cine grading presets</span>
                <div className="grid grid-cols-2 xs:grid-cols-3 sm:grid-cols-6 gap-2">
                  {[
                    { id: "none", name: "Original 1:1", color: "from-zinc-900 to-zinc-950" },
                    { id: "grayscale", name: "Analog Grain", color: "from-gray-500 to-gray-700" },
                    { id: "sepia", name: "Retro Sepia", color: "from-[#efd3b5] to-[#7c5b35]" },
                    { id: "vaporwave", name: "Neon Vapor", color: "from-pink-500 to-cyan-550" },
                    { id: "cinematic", name: "Epic Teal", color: "from-teal-600 to-orange-550" },
                    { id: "retro", name: "VHS Scan", color: "from-purple-800 to-yellow-650" },
                  ].map((filt) => (
                    <button
                      key={filt.id}
                      type="button"
                      onClick={() => {
                        setVideoState(prev => ({ ...prev, selectedFilter: filt.id }));
                        playEditorChime("trim");
                        showToast(`Cinema Look altered: ${filt.name}`);
                      }}
                      className={`relative aspect-[3/2] rounded-lg border text-left cursor-pointer transition-all overflow-hidden flex flex-col justify-end p-2 md:p-2.5 ${
                        videoState.selectedFilter === filt.id
                          ? "ring-2 ring-amber-400 border-transparent shadow shadow-amber-950/30"
                          : "border-[#2a2a2e] hover:border-gray-500 bg-[#08080A]"
                      }`}
                    >
                      <div className={`absolute inset-0 bg-gradient-to-br ${filt.color} opacity-40`} />
                      <span className="relative z-10 text-[9px] font-bold text-white tracking-tight leading-none uppercase truncate">{filt.name}</span>
                      {videoState.selectedFilter === filt.id && (
                        <span className="absolute top-1 right-1 text-[8px] bg-amber-400 text-black px-1 py-0.2 rounded font-mono font-bold">✔</span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {photosTab === "crop" && (
              <div className="flex flex-col gap-4 animate-fadeIn">
                <div className="flex justify-between items-center bg-zinc-950/30 border border-[#202022] p-2 rounded-lg">
                  <div>
                    <span className="block text-[11px] font-bold text-gray-300">✂ framing dimensions</span>
                    <span className="block text-[8px] text-gray-500 font-mono">Zoom Ratio: {(100 / videoState.crop.width).toFixed(1)}x ({Math.round(100 - videoState.crop.width)}% zoom)</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setVideoState(prev => ({
                        ...prev,
                        crop: { aspectRatio: "16:9", x: 0, y: 0, width: 100, height: 100 }
                      }));
                      setShowCropGuideline(false);
                      showToast(" Framing layout reverted to landscape original");
                    }}
                    className="text-[9px] font-mono bg-[#1d1d21] text-gray-400 px-2.5 py-1 rounded border border-[#2a2a2e] hover:text-white"
                  >
                    Reset Frame
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {/* Select Aspect Profile */}
                  <div className="bg-[#08080A] p-2.5 rounded-lg border border-[#202022] flex flex-col gap-1 justify-center">
                    <span className="text-[10px] font-mono text-gray-400 mb-1.5 block">Aspect Screen Ratio:</span>
                    <div className="grid grid-cols-4 gap-1.5">
                      {["16:9", "9:16", "1:1", "4:3"].map((ratio) => (
                        <button
                          key={ratio}
                          type="button"
                          onClick={() => {
                            setVideoState(prev => ({ ...prev, crop: { ...prev.crop, aspectRatio: ratio as any } }));
                            playEditorChime("trim");
                            showToast(`Screen ratio shifted: ${ratio}`);
                          }}
                          className={`py-1 rounded text-[9px] font-mono font-bold border transition-all ${
                            videoState.crop.aspectRatio === ratio
                              ? "bg-amber-400 border-amber-500 text-black"
                              : "bg-[#111113]/40 border-[#2A2A2E] text-gray-500 hover:text-white"
                          }`}
                        >
                          {ratio}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Zoom scale overlay */}
                  <div className="bg-[#08080A] p-2.5 rounded-lg border border-[#202022] flex flex-col gap-1 justify-center">
                    <span className="text-[10px] font-mono text-gray-400">Framing Magnify Zoom:</span>
                    <input
                      type="range"
                      min="20"
                      max="100"
                      step="1"
                      value={videoState.crop.width}
                      onChange={(e) => {
                        const size = parseInt(e.target.value);
                        setVideoState(prev => ({
                          ...prev,
                          crop: {
                            ...prev.crop,
                            width: size,
                            height: size,
                            x: Math.min(prev.crop.x, 100 - size),
                            y: Math.min(prev.crop.y, 100 - size)
                          }
                        }));
                      }}
                      className="w-full accent-amber-500 cursor-pointer h-1 rounded bg-zinc-800"
                    />
                  </div>

                  {/* Show crop Guidelines Grid toggle */}
                  <div className="bg-[#08080A] p-2.5 rounded-lg border border-[#202022] flex flex-col justify-center items-center gap-1.5">
                    <span className="text-[10px] font-mono text-gray-450 text-center">Rule-of-Thirds Grid:</span>
                    <button
                      type="button"
                      onClick={() => {
                        setShowCropGuideline(!showCropGuideline);
                        playEditorChime("trim");
                      }}
                      className={`text-[10px] font-mono font-bold px-4 py-1.5 rounded-lg border transition-all select-none cursor-pointer ${
                        showCropGuideline
                          ? "bg-amber-400 border-amber-500 text-black"
                          : "bg-[#1d1d21]/20 border-gray-800 text-gray-450 hover:text-white"
                      }`}
                    >
                      {showCropGuideline ? "● GRID GUIDES ON" : "○ GRID GUIDES OFF"}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {photosTab === "audio" && (
              <div className="flex flex-col gap-4 animate-fadeIn">
                <div className="bg-zinc-950/30 border border-[#202022] p-2.5 rounded-lg flex justify-between items-center whitespace-normal">
                  <div>
                    <span className="block text-[11px] font-bold text-[#E0E0E0]">🗣️ Caption voice sync & Soundscapes score desk</span>
                    <span className="block text-[8px] text-gray-500 mt-0.5 font-mono">Synchronizes overdub tracks, 5-channel dynamic mixers, and soundtrack scores</span>
                  </div>
                  <span className="text-[9px] bg-teal-950 text-teal-300 font-mono px-2 py-0.5 rounded border border-teal-800/20 font-bold uppercase shrink-0">AUDIO PANEL</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {/* Stem separation sliders */}
                  <div className="bg-[#08080A] p-3 rounded-lg border border-[#202022] flex flex-col gap-2">
                    <span className="text-[10px] uppercase tracking-widest text-[#a78bfa] font-bold block">🚨 Multi-Channel Stem separation:</span>
                    
                    {!stemsState.isSeparated && !stemsState.isSeparating ? (
                      <div className="flex flex-col gap-2 p-1.5 text-center">
                        <p className="text-[8px] text-gray-500 font-mono leading-normal">
                          Conjoined track: Voice overlaps instrumentals. Extract to split Voice and background score tracks independently.
                        </p>
                        <button
                          type="button"
                          onClick={runStemSeparationSimulation}
                          className="py-1.5 px-3 bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/30 hover:border-indigo-500 text-indigo-300 text-[10px] font-bold rounded-md transition-all cursor-pointer"
                        >
                          ⚡ Run Neural AI Stem Splitter
                        </button>
                      </div>
                    ) : stemsState.isSeparating ? (
                      <div className="flex flex-col gap-2 p-1">
                        <div className="flex justify-between text-[8px] font-mono text-gray-500">
                          <span>Splitting matrices:</span>
                          <span className="text-cyan-400 font-bold">{stemsState.progress}%</span>
                        </div>
                        <div className="w-full bg-zinc-950 h-1.5 rounded overflow-hidden">
                          <div className="bg-cyan-500 h-full transition-all duration-300" style={{ width: `${stemsState.progress}%` }} />
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-2 pt-1">
                        <div className="flex flex-col gap-1">
                          <div className="flex justify-between text-[10px] font-mono text-gray-500">
                            <span>🎙️ Vocals Stem Volume:</span>
                            <span>{Math.round(stemsState.vocalsVolume * 100)}%</span>
                          </div>
                          <input
                            type="range"
                            min="0"
                            max="2"
                            step="0.1"
                            value={stemsState.vocalsVolume}
                            onChange={(e) => setStemsState(prev => ({ ...prev, vocalsVolume: parseFloat(e.target.value) }))}
                            className="w-full accent-indigo-500 h-1 rounded"
                          />
                        </div>

                        <div className="flex flex-col gap-1">
                          <div className="flex justify-between text-[10px] font-mono text-gray-500">
                            <span>🎹 Instrumental Stem:</span>
                            <span>{Math.round(stemsState.pianoVolume * 100)}%</span>
                          </div>
                          <input
                            type="range"
                            min="0"
                            max="2"
                            step="0.1"
                            value={stemsState.pianoVolume}
                            onChange={(e) => setStemsState(prev => ({ ...prev, pianoVolume: parseFloat(e.target.value) }))}
                            className="w-full accent-indigo-500 h-1 rounded"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Ducking and active dialogue edit */}
                  <div className="bg-[#08080A] p-3 rounded-lg border border-[#202022] flex flex-col gap-2 justify-center">
                    <div className="flex justify-between items-center text-[9px] font-mono text-gray-500">
                      <span>⚡ Dialog smart Ducking level:</span>
                      <span className={isVoiceDuckingActive ? "text-emerald-400 font-bold" : "text-gray-500"}>
                        {isVoiceDuckingActive ? "Auto Ducks on Dialog" : "Ducking Off"}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setIsVoiceDuckingActive(!isVoiceDuckingActive);
                        playEditorChime("trim");
                        showToast(isVoiceDuckingActive ? "Smart ducking bypassed" : "Audio Auto-ducking armed!");
                      }}
                      className={`py-1.5 px-3 rounded-md text-[10px] font-bold border transition-all ${
                        isVoiceDuckingActive 
                          ? "bg-amber-400 border-amber-500 text-black shadow-md font-bold"
                          : "bg-[#161618] border-[#2A2A2E] text-gray-400 hover:bg-gray-800/20"
                      }`}
                    >
                      🗣️ {isVoiceDuckingActive ? "Smart Ducking Active" : "Enable Smart Ducking"}
                    </button>

                    <div className="flex flex-col gap-1">
                      <div className="flex justify-between text-[9px] font-mono text-gray-500">
                        <span>🎵 Soundtrack Scorer Level:</span>
                        <span>{Math.round(musicState.volume * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="1"
                        step="0.05"
                        value={musicState.volume}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          setMusicState(prev => ({ ...prev, volume: v }));
                          setProceduralMusicVolume(v);
                        }}
                        className="w-full accent-indigo-500 h-1 rounded"
                      />
                    </div>
                  </div>
                </div>

                {/* Subtitle timing cue custom visual text-editor matching Photos overlay titles */}
                {(() => {
                  const activeSubIndex = subtitles.findIndex(sub => videoState.currentTime >= sub.start && videoState.currentTime <= sub.end);
                  return activeSubIndex !== -1 ? (
                    <div className="bg-zinc-950/40 p-3 rounded-lg border border-zinc-800/80 mt-1">
                      <div className="flex justify-between items-center mb-1.5">
                        <span className="text-[9px] uppercase font-mono text-amber-500 font-bold flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping"></span>
                          Timeline Dialogue Title Cue #{activeSubIndex + 1} ({subtitles[activeSubIndex].start}s - {subtitles[activeSubIndex].end}s)
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            playSubtitleVoice(subtitles[activeSubIndex].id);
                            playEditorChime("success");
                            showToast("🗣️ Playing overdub synthesized speech");
                          }}
                          className="text-[8px] bg-indigo-950/40 hover:bg-indigo-900/50 border border-indigo-850 text-indigo-300 font-mono px-2 py-0.5 rounded cursor-pointer"
                        >
                          🔊 Play voice
                        </button>
                      </div>
                      <input
                        type="text"
                        value={subtitles[activeSubIndex].text}
                        onChange={(e) => {
                          const text = e.target.value;
                          setSubtitles(prev => {
                            const copy = [...prev];
                            copy[activeSubIndex] = { ...copy[activeSubIndex], text };
                            return copy;
                          });
                        }}
                        className="w-full bg-[#08080A] border border-[#2A2A2E] text-xs text-white p-2.5 rounded outline-none focus:border-amber-400 font-sans"
                        placeholder="Type overdub caption script text..."
                      />
                    </div>
                  ) : (
                    <div className="text-gray-500 text-[9px] font-mono p-4 text-center bg-zinc-950/20 rounded-lg border border-dashed border-[#202022] mt-1 select-none">
                      No dialog triggered at playhead {videoState.currentTime.toFixed(1)}s (Try seeking to {subtitles[0] ? subtitles[0].start : 1.0}s to edit dialogue overlays)
                    </div>
                  );
                })()}
              </div>
            )}
          </div>


        </section>

        {/* Dark Backdrop overlay shown on mobile when the Inspector sheet is open */}
        {isInspectorOpen && (
          <div 
            onClick={() => setIsInspectorOpen(false)} 
            className="fixed inset-0 z-30 bg-black/60 backdrop-blur-xs lg:hidden cursor-pointer"
          />
        )}

        {/* Configurations Dynamic Inspector Panel (Right Column) */}
        <aside 
          id="inspector-sidebar" 
          className={`fixed lg:relative top-14 lg:top-0 bottom-0 lg:bottom-auto right-0 z-40 bg-[#111113] border-l border-[#2A2A2E] flex flex-col shrink-0 transition-all duration-300 ease-in-out overflow-y-auto ${
            isInspectorOpen 
              ? "w-full sm:w-85 lg:w-80 translate-x-0 opacity-100" 
              : "w-full sm:w-85 lg:w-80 translate-x-full lg:translate-x-0 lg:w-0 lg:border-l-0 overflow-hidden pointer-events-none lg:pointer-events-auto opacity-0 lg:opacity-100"
          }`}
        >
          
          <div className="px-5 py-4 border-b border-[#2A2A2E] flex justify-between items-center bg-[#161618] shrink-0">
            <div>
              <h3 className="text-[11px] font-bold uppercase tracking-widest text-gray-400">AI Inspector Console</h3>
              <p className="text-[9px] text-gray-500 font-mono">Active Section: {activeTab.toUpperCase()}</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[9px] bg-indigo-950 text-indigo-300 font-bold px-2 py-1 rounded border border-indigo-700/40">NEURAL</span>
              <button 
                onClick={() => setIsInspectorOpen(false)} 
                className="lg:hidden text-gray-400 hover:text-white text-xl font-bold p-1 leading-none select-none"
                title="Dismiss Configurations"
              >
                ×
              </button>
            </div>
          </div>

          <div className="p-5 flex flex-col gap-6">

            {/* TAB SECTION 1: PRESET VLOG CLIPS SELECTION & TRIM */}
            {activeTab === "presets" && (
              <div className="flex flex-col gap-5 animate-fadeIn">
                
                {/* Import Custom Local Video File Section */}
                <div className="bg-[#0C0C0E] border border-dashed border-[#2A2A2E]/80 hover:border-indigo-500/50 p-4 rounded-xl transition-all duration-200 text-center relative group">
                  <input
                    type="file"
                    ref={fileInputRef}
                    onChange={handleVideoImport}
                    accept="video/mp4,video/webm,video/ogg,video/quicktime"
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                    title="Import your local video file"
                  />
                  <div className="flex flex-col items-center justify-center gap-2">
                    <div className="w-10 h-10 rounded-full bg-indigo-950/40 flex items-center justify-center border border-indigo-700/20 group-hover:scale-105 transition-transform duration-200">
                      <UploadCloud className="w-5 h-5 text-indigo-400 animate-pulse" />
                    </div>
                    <div>
                      <span className="block text-[11px] font-bold text-gray-200">Import Local Video</span>
                      <span className="block text-[9px] text-gray-500 font-mono mt-0.5">Drag here or click to choose video file</span>
                    </div>
                  </div>
                </div>

                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-gray-300 mb-2 flex items-center gap-1">
                    <Video className="w-3.5 h-3.5 text-indigo-400" />
                    Or Select Raw Video Base
                  </h4>
                  <div className="flex flex-col gap-2 max-h-56 overflow-y-auto pr-1">
                    {allPresets.map((vid) => (
                      <button
                        key={vid.id}
                        onClick={() => setCurrentPreset(vid)}
                        className={`p-3 rounded-lg border text-left cursor-pointer transition-all flex flex-col gap-1 shrink-0 ${
                          currentPreset.id === vid.id
                            ? "bg-[#1D1D21] border-indigo-500 text-white shadow-md shadow-indigo-950/20"
                            : "bg-[#08080A] border-[#2A2A2E] text-gray-400 hover:text-gray-200 hover:bg-[#111113]"
                        }`}
                      >
                        <div className="flex justify-between items-center">
                          <span className="font-bold text-xs truncate max-w-[140px]">{vid.title}</span>
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-indigo-950/20 text-indigo-300 font-mono shrink-0">{vid.category}</span>
                        </div>
                        <span className="text-[10px] text-gray-500 font-mono tracking-tighter">Raw length: {vid.duration}s • {vid.subtitles.length} triggers</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-4 border-t border-[#2A2A2E]">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-gray-300 mb-2 flex items-center gap-1 justify-between">
                    <span className="flex items-center gap-1">
                      <Scissors className="w-3.5 h-3.5 text-indigo-400" />
                      2. Sub-Clip Trimming
                    </span>
                    <span className="text-[10px] text-xs font-mono text-cyan-400">Bounds Override</span>
                  </h4>

                  {/* Manual trim slide dials */}
                  <div className="bg-[#08080A] p-3 rounded-lg border border-[#2A2A2E] flex flex-col gap-3">
                    <div>
                      <div className="flex justify-between text-[10px] font-mono text-gray-500 mb-1">
                        <span>Cut Start:</span>
                        <span className="text-indigo-400 font-bold">{videoState.trimStart.toFixed(1)}s</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max={currentPreset.duration - 2}
                        step="0.5"
                        value={videoState.trimStart}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          setVideoState(prev => ({
                            ...prev,
                            trimStart: val,
                            currentTime: Math.max(val, prev.currentTime)
                          }));
                        }}
                        className="w-full accent-indigo-500"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-[10px] font-mono text-gray-500 mb-1">
                        <span>Cut End:</span>
                        <span className="text-indigo-400 font-bold">{videoState.trimEnd.toFixed(1)}s</span>
                      </div>
                      <input
                        type="range"
                        min={videoState.trimStart + 2}
                        max={currentPreset.duration}
                        step="0.5"
                        value={videoState.trimEnd}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          setVideoState(prev => ({
                            ...prev,
                            trimEnd: val,
                            currentTime: Math.min(val, prev.currentTime)
                          }));
                        }}
                        className="w-full accent-indigo-400"
                      />
                    </div>
                  </div>
                </div>

                {/* AI Smart recommendation trim prompt trigger */}
                <div className="pt-3 border-t border-[#2A2A2E]">
                  <label className="text-[10px] uppercase tracking-widest text-indigo-400 font-bold block mb-2">💡 Gemini AI Smart Cut recommending</label>
                  <textarea
                    rows={2}
                    value={trimGoal}
                    onChange={(e) => setTrimGoal(e.target.value)}
                    placeholder="Enter what you want this video cut to focus on..."
                    className="w-full bg-[#08080A] border border-[#2A2A2E] text-xs text-gray-300 p-2.5 rounded-lg outline-none focus:border-indigo-500 transition-colors resize-none"
                  />
                  <button
                    onClick={handleAISmartTrim}
                    disabled={isTrimmingAI}
                    className="w-full mt-2 py-2 bg-indigo-600/35 hover:bg-indigo-600/50 border border-indigo-500/50 hover:border-indigo-500 px-3 text-[11px] font-bold tracking-wider text-indigo-200 rounded-lg flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isTrimmingAI ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        AI Re-Calculating...
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5" />
                        Execute AI Auto-Trim
                      </>
                    )}
                  </button>
                </div>

                {/* TAB SECTION 3: ASPECT RATIO & INTERACTIVE CROP SETTINGS */}
                <div className="pt-4 border-t border-[#2A2A2E]">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-gray-300 mb-2 flex items-center gap-1 justify-between">
                    <span className="flex items-center gap-1">
                      <Crop className="w-3.5 h-3.5 text-indigo-400" />
                      3. Aspect Ratio & Crop
                    </span>
                    <span className="text-[9px] bg-emerald-950 text-emerald-300 font-mono px-1.5 py-0.5 rounded border border-emerald-700/30">ZOOM PRESETS</span>
                  </h4>

                  <div className="flex flex-col gap-3 bg-[#08080A] p-3 rounded-lg border border-[#2A2A2E]">
                    {/* Aspect Ratio Shortcut Presets */}
                    <div className="grid grid-cols-2 gap-1.5">
                      {[
                        { ratio: "16:9", label: "16:9 Cinema", sub: "YouTube / Desktop" },
                        { ratio: "9:16", label: "9:16 vertical", sub: "TikTok / Mobilized" },
                        { ratio: "1:1", label: "1:1 Square", sub: "Instagram Grid" },
                        { ratio: "4:3", label: "4:3 Classic", sub: "Old Retro TV" },
                      ].map((item) => (
                        <button
                          key={item.ratio}
                          type="button"
                          onClick={() => {
                            setVideoState(prev => ({
                              ...prev,
                              crop: {
                                ...prev.crop,
                                aspectRatio: item.ratio as any
                              }
                            }));
                            playEditorChime("trim");
                            showToast(`Selected Aspect Ratio Profile: ${item.ratio}`);
                          }}
                          className={`p-2 rounded text-left border cursor-pointer transition-colors ${
                            videoState.crop.aspectRatio === item.ratio
                              ? "bg-indigo-600/20 border-indigo-500 text-indigo-200"
                              : "bg-[#111113]/40 border-[#2A2A2E] text-gray-400 hover:bg-[#111113] hover:text-gray-200"
                          }`}
                        >
                          <div className="text-[10px] font-bold">{item.label}</div>
                          <div className="text-[8px] text-gray-500 font-mono mt-0.5">{item.sub}</div>
                        </button>
                      ))}
                    </div>

                    {/* Viewfinder guideline trigger */}
                    <div className="flex items-center justify-between p-2 rounded bg-[#111113]/60 border border-[#2A2A2E]/50 mt-1 select-none">
                      <div className="flex flex-col">
                        <span className="text-[10px] font-bold text-gray-300">💡 Rule-of-Thirds Grid</span>
                        <span className="text-[8px] text-gray-500 font-mono">Displays framing guide viewport</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowCropGuideline(!showCropGuideline)}
                        className={`w-9 h-5 rounded-full transition-colors relative outline-none cursor-pointer ${
                          showCropGuideline ? "bg-indigo-600" : "bg-gray-800"
                        }`}
                      >
                        <div className={`w-3.5 h-3.5 rounded-full bg-white absolute top-0.75 transition-all duration-200 ${
                          showCropGuideline ? "right-1" : "left-1"
                        }`} />
                      </button>
                    </div>

                    {/* Crop Zooms and positional adjustments */}
                    <div className="mt-2 space-y-3 pt-2 border-t border-[#2A2A2E]/50">
                      <div>
                        <div className="flex justify-between text-[9px] font-mono text-gray-400 mb-1">
                          <span>Frame Zoom Magnitude:</span>
                          <span className="text-indigo-400 font-bold">
                            {(100 / videoState.crop.width).toFixed(1)}x ({Math.round(100 - videoState.crop.width)}% zoom)
                          </span>
                        </div>
                        <input
                          type="range"
                          min="20"
                          max="100"
                          step="1"
                          value={videoState.crop.width}
                          onChange={(e) => {
                            const size = parseInt(e.target.value);
                            setVideoState(prev => {
                              const maxX = Math.max(0, 100 - size);
                              const maxY = Math.max(0, 100 - size);
                              return {
                                ...prev,
                                crop: {
                                  ...prev.crop,
                                  width: size,
                                  height: size,
                                  x: Math.min(prev.crop.x, maxX),
                                  y: Math.min(prev.crop.y, maxY)
                                }
                              };
                            });
                          }}
                          className="w-full accent-indigo-500 cursor-pointer"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <div className="flex justify-between text-[9px] font-mono text-gray-400 mb-1">
                            <span>Center X Offset:</span>
                            <span className="text-gray-500 font-mono">{Math.round(videoState.crop.x)}%</span>
                          </div>
                          <input
                            type="range"
                            min="0"
                            max={Math.max(0, 100 - videoState.crop.width)}
                            step="1"
                            value={videoState.crop.x}
                            onChange={(e) => {
                              const xVal = parseInt(e.target.value);
                              setVideoState(prev => ({
                                ...prev,
                                crop: { ...prev.crop, x: xVal }
                              }));
                            }}
                            className="w-full accent-indigo-500 cursor-pointer"
                          />
                        </div>

                        <div>
                          <div className="flex justify-between text-[9px] font-mono text-gray-400 mb-1">
                            <span>Center Y Offset:</span>
                            <span className="text-gray-500 font-mono">{Math.round(videoState.crop.y)}%</span>
                          </div>
                          <input
                            type="range"
                            min="0"
                            max={Math.max(0, 100 - videoState.crop.height)}
                            step="1"
                            value={videoState.crop.y}
                            onChange={(e) => {
                              const yVal = parseInt(e.target.value);
                              setVideoState(prev => ({
                                ...prev,
                                crop: { ...prev.crop, y: yVal }
                              }));
                            }}
                            className="w-full accent-indigo-500 cursor-pointer"
                          />
                        </div>
                      </div>

                      {/* Revert and reset framing parameters */}
                      <button
                        type="button"
                        onClick={() => {
                          setVideoState(prev => ({
                            ...prev,
                            crop: {
                              aspectRatio: "16:9",
                              x: 0,
                              y: 0,
                              width: 100,
                              height: 100
                            }
                          }));
                          setShowCropGuideline(false);
                          showToast("Dynamic Framing settings completely reset.");
                        }}
                        className="w-full py-1 text-center bg-[#111113] hover:bg-gray-800/20 border border-[#2A2A2E]/60 text-[8px] text-gray-500 hover:text-white rounded font-mono transition-all cursor-pointer leading-none mt-1"
                      >
                        ↩ REVERT & RESET CROP OVERRIDES
                      </button>
                    </div>
                  </div>
                </div>

                {/* LUT Cinema Style selection UI */}
                <div className="pt-4 border-t border-[#2A2A2E]">
                  <label className="text-[10px] uppercase tracking-wider text-gray-300 font-bold mb- block">4. Apply Color Grading LUTs</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      { id: "none", name: "Original 1:1" },
                      { id: "grayscale", name: "Analog Grain" },
                      { id: "sepia", name: "Retro Sepia" },
                      { id: "vaporwave", name: "Neon Vaporwave" },
                      { id: "cinematic", name: "Epic Teal & Orange" },
                      { id: "retro", name: "VHS Scanlines" },
                    ].map((filt) => (
                      <button
                        key={filt.id}
                        onClick={() => {
                          setVideoState(prev => ({ ...prev, selectedFilter: filt.id }));
                          playEditorChime("trim");
                          showToast(`Applied cinematic style: ${filt.name}`);
                        }}
                        className={`py-2 px-2.5 rounded text-[10px] font-medium border text-left cursor-pointer transition-colors ${
                          videoState.selectedFilter === filt.id
                            ? "bg-indigo-600/20 border-indigo-500 text-indigo-200"
                            : "bg-[#08080A] border-[#2A2A2E] text-gray-400 hover:bg-[#111113]"
                        }`}
                      >
                        {filt.name}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 5. Playback Media Source Toggle */}
                <div className="pt-4 border-t border-[#2A2A2E]">
                  <label className="text-[10px] uppercase tracking-wider text-gray-300 font-bold mb-2 block">5. Media Playback Stream Source</label>
                  <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#08080A] rounded border border-[#2A2A2E]">
                    <button
                      type="button"
                      onClick={() => {
                        setPlaybackMode("real");
                        showToast("Switched to high-fidelity CORS MP4 film stream");
                      }}
                      className={`py-1.5 rounded text-[9px] font-mono font-bold text-center cursor-pointer transition-all flex items-center justify-center gap-1.5 ${
                        playbackMode === "real"
                          ? "bg-indigo-600/30 text-white border border-indigo-500/50 shadow-sm"
                          : "text-gray-500 hover:text-gray-300 border border-transparent"
                      }`}
                    >
                      <Video className="w-3.5 h-3.5" /> Real Clip 🎬
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPlaybackMode("simulation");
                        showToast("Switched to dynamic AI simulation math graph");
                      }}
                      className={`py-1.5 rounded text-[9px] font-mono font-bold text-center cursor-pointer transition-all flex items-center justify-center gap-1.5 ${
                        playbackMode === "simulation"
                          ? "bg-indigo-600/30 text-white border border-indigo-500/50 shadow-sm"
                          : "text-gray-500 hover:text-gray-300 border border-transparent"
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5" /> AI Procedural 🎨
                    </button>
                  </div>
                </div>

                {/* 6. Advanced Color Correction Desk */}
                <div className="pt-4 border-t border-[#2A2A2E]">
                  <div className="flex justify-between items-center mb-2">
                    <label className="text-[10px] uppercase tracking-wider text-gray-300 font-bold flex items-center gap-1.5">
                      <Sliders className="w-3.5 h-3.5 text-indigo-400" />
                      6. Precision Adjustments
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setBrightness(100);
                        setContrast(100);
                        setSaturation(100);
                        showToast("Reset all adjustment sliders to default.");
                      }}
                      className="text-[8px] font-mono px-1.5 py-0.5 rounded bg-zinc-950/40 border border-[#2A2A2E] text-gray-500 hover:text-white cursor-pointer"
                    >
                      Reset All
                    </button>
                  </div>

                  <div className="bg-[#08080A] p-3 rounded-lg border border-[#2A2A2E] flex flex-col gap-3">
                    <div>
                      <div className="flex justify-between text-[9px] font-mono text-gray-400 mb-1">
                        <span>Intensity (Brightness):</span>
                        <span className="text-indigo-400 font-bold">{brightness}%</span>
                      </div>
                      <input
                        type="range"
                        min="50"
                        max="150"
                        step="1"
                        value={brightness}
                        onChange={(e) => setBrightness(parseInt(e.target.value))}
                        className="w-full accent-indigo-500 cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-[9px] font-mono text-gray-400 mb-1">
                        <span>Midtone (Contrast):</span>
                        <span className="text-indigo-400 font-bold">{contrast}%</span>
                      </div>
                      <input
                        type="range"
                        min="50"
                        max="150"
                        step="1"
                        value={contrast}
                        onChange={(e) => setContrast(parseInt(e.target.value))}
                        className="w-full accent-indigo-500 cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-[9px] font-mono text-gray-400 mb-1">
                        <span>Chroma (Saturation):</span>
                        <span className="text-indigo-400 font-bold">{saturation}%</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="200"
                        step="2"
                        value={saturation}
                        onChange={(e) => setSaturation(parseInt(e.target.value))}
                        className="w-full accent-indigo-500 cursor-pointer"
                      />
                    </div>
                  </div>
                </div>

              </div>
            )}

            {/* TAB SECTION 2: AI VOICE OVER DUBBING & SYNCHRONIZING */}
            {activeTab === "dubbing" && (
              <div className="flex flex-col gap-5 animate-fadeIn">
                
                {/* Speech Dynamics & Smart Audio Ducking Box */}
                <div className="bg-[#121214] border border-[#2A2A2E] p-4 rounded-xl flex flex-col gap-3.5 relative overflow-hidden">
                  <div className="absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-teal-500/50 via-indigo-500/50 to-purple-500/50" />
                  
                  <div className="flex justify-between items-center">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[#A78BFA] flex items-center gap-1.5 font-sans">
                      <Mic className="w-3.5 h-3.5 text-indigo-400" />
                      Smart Audio Ducking
                    </h4>
                    
                    {/* Switch Toggle */}
                    <button
                      onClick={() => setIsVoiceDuckingActive(!isVoiceDuckingActive)}
                      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                        isVoiceDuckingActive ? 'bg-indigo-600' : 'bg-gray-800'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                          isVoiceDuckingActive ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  <p className="text-[10px] text-gray-400 leading-relaxed font-sans">
                    Automatically reduces video audios & synth music to <span className="text-indigo-400 font-bold">25%</span> while dialogue plays or when you talk into the microphone.
                  </p>

                  {/* Dynamic Status Notification */}
                  <div className={`p-2.5 rounded-lg border text-[10px] font-mono flex items-center justify-between transition-all ${
                    isSpeechCurrentlyEmitted && isVoiceDuckingActive
                      ? "bg-indigo-950/40 border-indigo-700/50 text-indigo-200"
                      : "bg-[#09090C] border-gray-950 text-gray-400"
                  }`}>
                    <div className="flex items-center gap-2">
                      <span className={`w-2 h-2 rounded-full ${
                        isSpeechCurrentlyEmitted && isVoiceDuckingActive ? "bg-indigo-400 animate-ping" : "bg-gray-750"
                      }`} />
                      <span>
                        {isSpeechCurrentlyEmitted && isVoiceDuckingActive
                          ? "🗣️ DUCKING ACTIVE (25% vol)"
                          : "🎥 VIDEO AUDIO FULL (100% vol)"
                        }
                      </span>
                    </div>
                    <span className="text-[9px] text-gray-500">
                      Factor: {(activeDuckingMultiplier * 100).toFixed(0)}%
                    </span>
                  </div>

                  {/* Interactive Live Mic Talk-Over */}
                  <div className="pt-2 border-t border-gray-800 flex flex-col gap-2">
                    <div className="flex justify-between items-center">
                      <span className="text-[9px] uppercase tracking-widest font-mono text-gray-500">Mic Talk-Over Preview</span>
                      <button
                        onClick={() => setIsLiveMicTalkover(!isLiveMicTalkover)}
                        className={`px-2 py-0.5 rounded text-[9px] font-bold border transition-all cursor-pointer ${
                          isLiveMicTalkover
                            ? "bg-purple-950/50 border-purple-500 text-purple-300 shadow"
                            : "bg-zinc-900 border-[#2A2A2E] text-gray-400 hover:text-white"
                        }`}
                      >
                        {isLiveMicTalkover ? "● Active" : "Start Live"}
                      </button>
                    </div>

                    {/* Volume Level bar Visualizer widget */}
                    {(isLiveMicTalkover || isRecordingMic) && (
                      <div className="flex flex-col gap-1 mt-1 animate-fadeIn">
                        <div className="flex justify-between text-[8px] font-mono text-gray-500">
                          <span>Voice Input Level:</span>
                          <span className={isUserSpeakingMic ? "text-emerald-400 font-bold animate-pulse" : ""}>
                            {isUserSpeakingMic ? "🗣️ SPEAKING DETECTED" : "Listening..."}
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-gray-950 rounded overflow-hidden relative border border-gray-900">
                          <div
                            className={`h-full transition-all duration-75 ${
                              isUserSpeakingMic ? "bg-emerald-500" : "bg-indigo-500"
                            }`}
                            style={{ width: `${micVolumeLevel}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    AI Natural Voice Selector
                  </h4>
                  <p className="text-[10px] text-gray-500 mt-1 mb-2.5">Choose your synthetic speaker character before generating.</p>
                  
                  <select
                    value={videoState.selectedVoiceName}
                    onChange={(e) => setVideoState(prev => ({ ...prev, selectedVoiceName: e.target.value }))}
                    className="w-full bg-[#08080A] border border-[#2A2A2E] rounded-lg px-3 py-2 text-xs text-gray-300 outline-none focus:border-indigo-500"
                  >
                    <option value="Zephyr">Zephyr (Bright, Tech & Marketing)</option>
                    <option value="Puck">Puck (Fast-paced, Chill Vlogger)</option>
                    <option value="Charon">Charon (Deep, Cinematic Narrative)</option>
                    <option value="Kore">Kore (Warm, Calm & Meditative)</option>
                    <option value="Fenrir">Fenrir (Authoritative, Bold Grid)</option>
                  </select>
                </div>

                <div className="pt-4 border-t border-[#2A2A2E] flex flex-col gap-2.5">
                  <div className="flex justify-between items-center">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-400 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      Gemini Auto-Captions
                    </h4>
                    <span className="text-[8px] bg-indigo-950 text-indigo-400 px-1 py-0.5 rounded font-mono font-bold tracking-wider">AUTOPILOT</span>
                  </div>
                  <p className="text-[10px] text-gray-500 leading-relaxed">
                    Auto-generate custom timed dialogue captions synchronizing your video category and goals using Gemini AI.
                  </p>
                  
                  <div className="flex flex-col gap-2">
                    <input
                      type="text"
                      placeholder="e.g. dramatic vlogger speech, tutorial narration..."
                      value={autoSubtitlesGuidance}
                      onChange={(e) => setAutoSubtitlesGuidance(e.target.value)}
                      className="w-full bg-[#08080A] border border-[#2A2A2E] rounded-lg px-2.5 py-1.5 text-xs text-gray-300 placeholder-gray-600 outline-none focus:border-indigo-500"
                    />
                    
                    <button
                      onClick={handleAutoGenerateSubtitles}
                      disabled={isGeneratingAutoSubtitles}
                      className="w-full py-2 bg-indigo-900/40 hover:bg-indigo-900/60 text-indigo-200 text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer border border-indigo-700/30 disabled:opacity-50 transition-all duration-150"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                      {isGeneratingAutoSubtitles ? "Generating Cues..." : "Auto-Generate Timed Subtitles"}
                    </button>
                  </div>
                </div>

                <div className="pt-4 border-t border-[#2A2A2E]">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-gray-300 mb-2">Track Cue Subtitles</h4>
                  <p className="text-[10px] text-gray-500 mb-3 block">Click custom subtitles below to record or generate dialogue.</p>
                  
                  <div className="flex flex-col gap-2 max-h-[300px] overflow-y-auto pr-1">
                    {subtitles.map((sub) => {
                      const isSelected = selectedSubId === sub.id;
                      return (
                        <div
                          key={sub.id}
                          onClick={() => setSelectedSubId(sub.id)}
                          className={`p-3 rounded-lg border text-left cursor-pointer transition-colors ${
                            isSelected
                              ? "bg-[#1D1D21] border-indigo-500/60"
                              : "bg-[#08080A] border-[#2A2A2E] hover:bg-[#111113]"
                          }`}
                        >
                          <div className="flex justify-between items-center mb-1">
                            <span className="font-mono text-[9px] text-[#4b5563]">Time: {sub.start}s - {sub.end}s</span>
                            {sub.customRecordUrl && <span className="text-[9px] text-amber-400 bg-amber-950/20 px-1 py-0.2 rounded font-mono">🎙️ Mic</span>}
                            {sub.generatedTTSUrl && <span className="text-[9px] text-cyan-400 bg-cyan-950/20 px-1 py-0.2 rounded font-mono">🤖 AI Sync</span>}
                          </div>
                          <p className="text-xs text-gray-200 line-clamp-2 italic">"{sub.text}"</p>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Subtitle Sync Action Panel */}
                {selectedSubId && (() => {
                  const sub = subtitles.find(s => s.id === selectedSubId);
                  if (!sub) return null;

                  return (
                    <div className="mt-2 p-3 bg-[#08080A] rounded-xl border border-[#2A2A2E] flex flex-col gap-3">
                      <div className="flex justify-between items-center">
                        <span className="text-[9px] uppercase font-mono tracking-wider text-indigo-400">Sync Controls: Sub {sub.id}</span>
                        {(sub.customRecordUrl || sub.generatedTTSUrl) && (
                          <button
                            onClick={() => deleteSubtitleVoiceOverride(sub.id)}
                            className="text-[9px] text-red-400 hover:text-red-300 flex items-center gap-0.5 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" /> Reset
                          </button>
                        )}
                      </div>
                      
                      {/* Active audio waveform test trigger */}
                      <button
                        onClick={() => triggerManualPlaySubVoice(sub)}
                        className={`w-full py-1.5 px-3 rounded text-xs font-semibold cursor-pointer flex items-center justify-center gap-1 ${
                          sub.customRecordUrl || sub.generatedTTSUrl
                            ? "bg-indigo-600/15 hover:bg-indigo-600/3D text-indigo-200 border border-indigo-600/40"
                            : "bg-gray-800/10 text-gray-500 border border-gray-800/20 cursor-not-allowed"
                        }`}
                        title="Test playback audio level of this cue channel"
                      >
                        <Play className="w-3 h-3" /> Play Sync Target Audio
                      </button>

                      {/* Microphonic Live Voice Synching */}
                      <div className="pt-2 border-t border-gray-900 flex flex-col gap-2">
                        <span className="text-[9px] font-mono text-gray-500">A2 Overlay: Human Recording Sync</span>
                        {isRecordingMic && recordingSubtitleId === sub.id ? (
                          <button
                            onClick={handleStopMicRecord}
                            className="py-2 px-3 bg-red-600 hover:bg-red-500 hover:shadow-lg hover:shadow-red-950/30 text-white text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer animate-pulse"
                          >
                            <Square className="w-3.5 h-3.5 fill-current" />
                            Stop Mic & Sync Audio
                          </button>
                        ) : (
                          <button
                            onClick={() => handleStartMicRecord(sub.id)}
                            className="py-2 px-3 bg-indigo-900/40 hover:bg-indigo-900/60 text-indigo-200 text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer border border-indigo-700/30"
                          >
                            <Mic className="w-3.5 h-3.5 text-indigo-400" />
                            Overdub with My Voice
                          </button>
                        )}
                      </div>

                      {/* Synthesized Voice Generation */}
                      <div className="pt-2 border-t border-gray-900">
                        <span className="text-[9px] font-mono text-gray-500">A2 Overlay: Gemini Node Dub synthesis</span>
                        <button
                          onClick={() => handleAIVoiceSynthesize(sub.id)}
                          disabled={isGeneratingTTS}
                          className="w-full mt-1 py-2 px-3 bg-emerald-900/40 hover:bg-emerald-800/60 text-emerald-200 text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer border border-emerald-700/30 disabled:opacity-50"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                          {isGeneratingTTS ? "Synthesizing AI Dub..." : "Generate AI Speaking Dub"}
                        </button>
                      </div>

                      {/* Subtitle Tone Rewriter / Style Redesigner */}
                      <div className="pt-2 border-t border-gray-900 flex flex-col gap-1.5">
                        <span className="text-[9px] font-mono text-gray-500">A2 Overlay: Gemini Caption Stylist</span>
                        <div className="flex gap-1.5 mt-0.5">
                          <select
                            value={selectedRewriterStyle}
                            onChange={(e) => setSelectedRewriterStyle(e.target.value)}
                            className="bg-[#111113] border border-[#2A2A2E] text-gray-300 text-[10px] rounded px-1.5 py-1 flex-1 cursor-pointer font-mono"
                          >
                            <option value="professional">🎓 Professional &amp; Crisp</option>
                            <option value="dramatic">🎬 Dramatic &amp; Epic</option>
                            <option value="humor">🎭 Witty &amp; Humorous</option>
                            <option value="concise">⚡ Short &amp; Concise</option>
                            <option value="spanish">🇪🇸 Translate to Spanish</option>
                            <option value="japanese">🇯🇵 Translate to Japanese</option>
                          </select>
                          <button
                            onClick={() => handleRewriteSubtitle(sub.id)}
                            disabled={isRewritingSubtitle}
                            className="px-2.5 py-1 bg-indigo-650/30 hover:bg-indigo-650/50 text-indigo-300 text-[10px] font-bold rounded cursor-pointer border border-indigo-500/30 disabled:opacity-50 transition-colors"
                          >
                            {isRewritingSubtitle ? "Rewriting..." : "Apply 🪄"}
                          </button>
                        </div>
                      </div>

                    </div>
                  );
                })()}

              </div>
            )}

            {/* TAB SECTION: AI AUDIO STEM SEPARATOR & MIXER */}
            {activeTab === "stems" && (
              <div className="flex flex-col gap-5 animate-fadeIn">
                
                {/* 1. Core Separator Trigger Panel */}
                <div className="bg-[#121214] border border-[#2A2A2E] p-4 rounded-xl flex flex-col gap-3 relative overflow-hidden" id="stem-core-panel">
                  <div className="absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-pink-500/50 via-indigo-500/50 to-cyan-500/50" />
                  
                  <div className="flex justify-between items-center">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[#A78BFA] flex items-center gap-1.5 font-sans">
                      <Layers className="w-3.5 h-3.5 text-indigo-400" />
                      Neural Stem Separator
                    </h4>
                    <span className="text-[9px] uppercase font-mono px-1.5 py-0.5 rounded bg-zinc-950/40 border border-[#2A2A2E] text-gray-500">
                      Spleeter Core v2
                    </span>
                  </div>

                  <p className="text-[10px] text-gray-400 leading-relaxed font-sans">
                    Decompose combined dialogue, voiceovers, and backing audio layers into isolated high-fidelity channels.
                  </p>

                  {!stemsState.isSeparated && !stemsState.isSeparating ? (
                    <div className="mt-1" id="stems-collapsed">
                      <div className="bg-black/30 p-3 rounded-lg border border-dashed border-[#2A2A2E] text-center mb-3">
                        <p className="text-[10px] text-gray-400 leading-normal">
                          Ready to split <strong className="text-gray-200">{currentPreset.title}</strong> audio track into separate voice & instrumental stems.
                        </p>
                      </div>
                      <button
                        type="button"
                        id="btn-trigger-stem-split"
                        onClick={runStemSeparationSimulation}
                        className="w-full py-2 px-4 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-lg shadow-lg hover:shadow-indigo-500/20 active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Sparkles className="w-4 h-4 text-amber-300 animate-pulse" />
                        Run AI Multi-Stem Separation
                      </button>
                    </div>
                  ) : stemsState.isSeparating ? (
                    <div className="mt-1 space-y-3" id="stems-separating-progress-box">
                      <div className="flex justify-between text-[10px] font-mono text-indigo-400">
                        <span>Isolating waveforms...</span>
                        <span className="font-bold">{stemsState.progress}%</span>
                      </div>
                      
                      <div className="h-2 w-full bg-zinc-950 rounded-full overflow-hidden border border-zinc-900">
                        <div 
                          className="h-full bg-gradient-to-r from-pink-500 via-indigo-500 to-cyan-500 transition-all duration-300 rounded-full"
                          style={{ width: `${stemsState.progress}%` }}
                        />
                      </div>

                      {/* AI Scrolling Logs */}
                      <div className="bg-black/80 rounded-lg p-2.5 border border-[#2A2A2E] max-h-[110px] overflow-y-auto font-mono text-[8px] text-gray-500 flex flex-col gap-1.5 animate-pulse">
                        {stemsState.logs.map((log, i) => (
                          <div key={i} className="flex gap-1.5 items-start">
                            <span className="text-indigo-500 shrink-0">🤖</span>
                            <span className="text-gray-400">{log}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="mt-1" id="stems-unlocked-box">
                      <div className="bg-indigo-950/20 p-2.5 rounded-lg border border-indigo-500/30 flex items-center justify-between mb-3 animate-fadeIn">
                        <div className="flex items-center gap-2">
                          <Check className="w-4 h-4 text-emerald-400" />
                          <span className="text-[10px] text-indigo-200 font-bold">5-Track Mixer Unlocked!</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setStemsState(prev => ({
                              ...prev,
                              isSeparated: false,
                              vocalsVolume: 1.0,
                              pianoVolume: 1.0,
                              bassVolume: 1.0,
                              drumsVolume: 1.0,
                              ambientVolume: 1.0,
                              vocalsMuted: false,
                              pianoMuted: false,
                              bassMuted: false,
                              drumsMuted: false,
                              ambientMuted: false,
                              vocalsSolo: false,
                              pianoSolo: false,
                              bassSolo: false,
                              drumsSolo: false,
                              ambientSolo: false,
                            }));
                            showToast("Reset audio mixer stems to original unified mix.");
                          }}
                          className="text-[9px] font-mono hover:text-white text-gray-500 transition-colors bg-zinc-950/40 border border-[#2A2A2E] px-2 py-0.5 rounded cursor-pointer"
                        >
                          Reset Mix
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* 2. Mixing Desk Board console */}
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-gray-300 mb-2 flex items-center gap-1.5">
                    <Sliders className="w-3.5 h-3.5 text-indigo-400" />
                    5-Channel Stem Mixer Soundboard
                  </h4>
                  <p className="text-[10px] text-gray-500 mb-3">Adjust individual faders, mute (M), or solo (S) to calibrate the acoustic breakdown.</p>
                  
                  <div className={`flex flex-col gap-3 p-3 bg-[#08080A] rounded-xl border ${stemsState.isSeparated ? 'border-zinc-800/95 text-white' : 'border-[#2A2A2E] opacity-50 select-none'}`}>
                    
                    {/* Stem row: Vocals */}
                    <div className="flex flex-col gap-1.5" id="stem-row-vocals">
                      <div className="flex justify-between items-center text-[10px] font-mono text-gray-400">
                        <span className="flex items-center gap-1.5">
                          <span>🗣️ Lead Vocals & Dialogue</span>
                          {stemsState.isSeparated && activeVocalsStemGain < 0.01 && <span className="text-[8px] bg-red-950 text-red-400 px-1 rounded">MUTED</span>}
                        </span>
                        <span className="font-bold text-indigo-400">{Math.round(stemsState.vocalsVolume * 100)}%</span>
                      </div>
                      
                      <div className="flex items-center gap-2">
                        <input
                          type="range"
                          min="0"
                          max="1.2"
                          step="0.05"
                          value={stemsState.vocalsVolume}
                          disabled={!stemsState.isSeparated}
                          onChange={(e) => setStemsState(prev => ({ ...prev, vocalsVolume: parseFloat(e.target.value) }))}
                          className="flex-1 accent-indigo-500 cursor-pointer h-1 bg-zinc-950 rounded-lg outline-none"
                        />
                        
                        {/* Mute Button */}
                        <button
                          type="button"
                          disabled={!stemsState.isSeparated}
                          onClick={() => setStemsState(prev => ({ ...prev, vocalsMuted: !prev.vocalsMuted }))}
                          className={`w-6 h-6 rounded font-bold text-[10px] transition-all cursor-pointer ${
                            stemsState.vocalsMuted 
                              ? "bg-red-600 text-white border border-red-500 shadow-md" 
                              : "bg-zinc-900 hover:bg-zinc-800 text-gray-500 border border-[#2A2A2E]"
                          }`}
                          title="Mute Vocals"
                        >
                          M
                        </button>

                        {/* Solo Button */}
                        <button
                          type="button"
                          disabled={!stemsState.isSeparated}
                          onClick={() => setStemsState(prev => ({ ...prev, vocalsSolo: !prev.vocalsSolo }))}
                          className={`w-6 h-6 rounded font-bold text-[10px] transition-all cursor-pointer ${
                            stemsState.vocalsSolo 
                              ? "bg-amber-500 text-black border border-amber-400 shadow-md" 
                              : "bg-zinc-900 hover:bg-zinc-800 text-gray-500 border border-[#2A2A2E]"
                          }`}
                          title="Solo Vocals"
                        >
                          S
                        </button>
                      </div>

                      {/* VU Meter visualization */}
                      <div className="h-1 w-full bg-zinc-950 rounded-full overflow-hidden relative">
                        <div 
                          className="h-full bg-emerald-500/80 rounded-full transition-all duration-150"
                          style={{
                            width: stemsState.isSeparated && videoState.isPlaying && activeVocalsStemGain > 0.01
                              ? `${Math.max(10, Math.min(100, (Math.sin(videoState.currentTime * 12) * 20 + 70) * activeVocalsStemGain))}%`
                              : "0%"
                          }}
                        />
                      </div>
                    </div>

                    {/* Stem row: Piano */}
                    <div className="flex flex-col gap-1.5 pt-2 border-t border-[#121215]" id="stem-row-piano">
                      <div className="flex justify-between items-center text-[10px] font-mono text-gray-400">
                        <span className="flex items-center gap-1.5">
                          <span>🎹 Melody & Soundboard Piano</span>
                          {stemsState.isSeparated && activePianoStemGain < 0.01 && <span className="text-[8px] bg-red-950 text-red-400 px-1 rounded">MUTED</span>}
                        </span>
                        <span className="font-bold text-indigo-400">{Math.round(stemsState.pianoVolume * 100)}%</span>
                      </div>
                      
                      <div className="flex items-center gap-2">
                        <input
                          type="range"
                          min="0"
                          max="1.2"
                          step="0.05"
                          value={stemsState.pianoVolume}
                          disabled={!stemsState.isSeparated}
                          onChange={(e) => setStemsState(prev => ({ ...prev, pianoVolume: parseFloat(e.target.value) }))}
                          className="flex-1 accent-indigo-500 cursor-pointer h-1 bg-zinc-950 rounded-lg outline-none"
                        />
                        
                        <button
                          type="button"
                          disabled={!stemsState.isSeparated}
                          onClick={() => setStemsState(prev => ({ ...prev, pianoMuted: !prev.pianoMuted }))}
                          className={`w-6 h-6 rounded font-bold text-[10px] transition-all cursor-pointer ${
                            stemsState.pianoMuted 
                              ? "bg-red-600 text-white border border-red-500" 
                              : "bg-zinc-900 hover:bg-zinc-800 text-gray-500 border border-[#2A2A2E]"
                          }`}
                          title="Mute Piano"
                        >
                          M
                        </button>

                        <button
                          type="button"
                          disabled={!stemsState.isSeparated}
                          onClick={() => setStemsState(prev => ({ ...prev, pianoSolo: !prev.pianoSolo }))}
                          className={`w-6 h-6 rounded font-bold text-[10px] transition-all cursor-pointer ${
                            stemsState.pianoSolo 
                              ? "bg-amber-500 text-black border border-amber-400" 
                              : "bg-zinc-900 hover:bg-zinc-800 text-gray-500 border border-[#2A2A2E]"
                          }`}
                          title="Solo Piano"
                        >
                          S
                        </button>
                      </div>

                      <div className="h-1 w-full bg-zinc-950 rounded-full overflow-hidden relative">
                        <div 
                          className="h-full bg-emerald-500/80 rounded-full transition-all duration-155"
                          style={{
                            width: stemsState.isSeparated && videoState.isPlaying && activePianoStemGain > 0.01
                              ? `${Math.max(10, Math.min(100, (Math.cos(videoState.currentTime * 15) * 35 + 60) * activePianoStemGain))}%`
                              : "0%"
                          }}
                        />
                      </div>
                    </div>

                    {/* Stem row: Bass */}
                    <div className="flex flex-col gap-1.5 pt-2 border-t border-[#121215]" id="stem-row-bass">
                      <div className="flex justify-between items-center text-[10px] font-mono text-gray-400">
                        <span className="flex items-center gap-1.5">
                          <span>🎸 Deep Sub-Bass Synth</span>
                          {stemsState.isSeparated && activeBassStemGain < 0.01 && <span className="text-[8px] bg-red-950 text-red-400 px-1 rounded">MUTED</span>}
                        </span>
                        <span className="font-bold text-indigo-400">{Math.round(stemsState.bassVolume * 100)}%</span>
                      </div>
                      
                      <div className="flex items-center gap-2">
                        <input
                          type="range"
                          min="0"
                          max="1.2"
                          step="0.05"
                          value={stemsState.bassVolume}
                          disabled={!stemsState.isSeparated}
                          onChange={(e) => setStemsState(prev => ({ ...prev, bassVolume: parseFloat(e.target.value) }))}
                          className="flex-1 accent-indigo-500 cursor-pointer h-1 bg-zinc-950 rounded-lg outline-none"
                        />
                        
                        <button
                          type="button"
                          disabled={!stemsState.isSeparated}
                          onClick={() => setStemsState(prev => ({ ...prev, bassMuted: !prev.bassMuted }))}
                          className={`w-6 h-6 rounded font-bold text-[10px] transition-all cursor-pointer ${
                            stemsState.bassMuted 
                              ? "bg-red-600 text-white border border-red-500" 
                              : "bg-zinc-900 hover:bg-zinc-800 text-gray-500 border border-[#2A2A2E]"
                          }`}
                          title="Mute Bass"
                        >
                          M
                        </button>

                        <button
                          type="button"
                          disabled={!stemsState.isSeparated}
                          onClick={() => setStemsState(prev => ({ ...prev, bassSolo: !prev.bassSolo }))}
                          className={`w-6 h-6 rounded font-bold text-[10px] transition-all cursor-pointer ${
                            stemsState.bassSolo 
                              ? "bg-amber-500 text-black border border-amber-400" 
                              : "bg-zinc-900 hover:bg-zinc-800 text-gray-500 border border-[#2A2A2E]"
                          }`}
                          title="Solo Bass"
                        >
                          S
                        </button>
                      </div>

                      <div className="h-1 w-full bg-zinc-950 rounded-full overflow-hidden relative">
                        <div 
                          className="h-full bg-emerald-500/80 rounded-full transition-all duration-140"
                          style={{
                            width: stemsState.isSeparated && videoState.isPlaying && activeBassStemGain > 0.01
                              ? `${Math.max(10, Math.min(100, (Math.sin(videoState.currentTime * 6) * 15 + 80) * activeBassStemGain))}%`
                              : "0%"
                          }}
                        />
                      </div>
                    </div>

                    {/* Stem row: Drums */}
                    <div className="flex flex-col gap-1.5 pt-2 border-t border-[#121215]" id="stem-row-drums">
                      <div className="flex justify-between items-center text-[10px] font-mono text-gray-400">
                        <span className="flex items-center gap-1.5">
                          <span>🥁 Rhythm Beats & Percussion</span>
                          {stemsState.isSeparated && activeDrumsStemGain < 0.01 && <span className="text-[8px] bg-red-950 text-red-400 px-1 rounded">MUTED</span>}
                        </span>
                        <span className="font-bold text-indigo-400">{Math.round(stemsState.drumsVolume * 100)}%</span>
                      </div>
                      
                      <div className="flex items-center gap-2">
                        <input
                          type="range"
                          min="0"
                          max="1.2"
                          step="0.05"
                          value={stemsState.drumsVolume}
                          disabled={!stemsState.isSeparated}
                          onChange={(e) => setStemsState(prev => ({ ...prev, drumsVolume: parseFloat(e.target.value) }))}
                          className="flex-1 accent-indigo-500 cursor-pointer h-1 bg-zinc-950 rounded-lg outline-none"
                        />
                        
                        <button
                          type="button"
                          disabled={!stemsState.isSeparated}
                          onClick={() => setStemsState(prev => ({ ...prev, drumsMuted: !prev.drumsMuted }))}
                          className={`w-6 h-6 rounded font-bold text-[10px] transition-all cursor-pointer ${
                            stemsState.drumsMuted 
                              ? "bg-red-600 text-white border border-red-500" 
                              : "bg-zinc-900 hover:bg-zinc-800 text-gray-500 border border-[#2A2A2E]"
                          }`}
                          title="Mute Drums"
                        >
                          M
                        </button>

                        <button
                          type="button"
                          disabled={!stemsState.isSeparated}
                          onClick={() => setStemsState(prev => ({ ...prev, drumsSolo: !prev.drumsSolo }))}
                          className={`w-6 h-6 rounded font-bold text-[10px] transition-all cursor-pointer ${
                            stemsState.drumsSolo 
                              ? "bg-amber-500 text-black border border-amber-400" 
                              : "bg-zinc-900 hover:bg-zinc-800 text-gray-500 border border-[#2A2A2E]"
                          }`}
                          title="Solo Drums"
                        >
                          S
                        </button>
                      </div>

                      <div className="h-1 w-full bg-zinc-950 rounded-full overflow-hidden relative">
                        <div 
                          className="h-full bg-emerald-500/80 rounded-full transition-all duration-100"
                          style={{
                            width: stemsState.isSeparated && videoState.isPlaying && activeDrumsStemGain > 0.01
                              ? `${(Math.floor(videoState.currentTime * 4) % 2 === 0 ? 85 : 15) * activeDrumsStemGain}%`
                              : "0%"
                          }}
                        />
                      </div>
                    </div>

                    {/* Stem row: Ambient */}
                    <div className="flex flex-col gap-1.5 pt-2 border-t border-[#121215]" id="stem-row-ambient">
                      <div className="flex justify-between items-center text-[10px] font-mono text-gray-400">
                        <span className="flex items-center gap-1.5">
                          <span>🌌 Pad Sweeps & Soundscape FX</span>
                          {stemsState.isSeparated && activeAmbientStemGain < 0.01 && <span className="text-[8px] bg-red-950 text-red-400 px-1 rounded">MUTED</span>}
                        </span>
                        <span className="font-bold text-indigo-400">{Math.round(stemsState.ambientVolume * 100)}%</span>
                      </div>
                      
                      <div className="flex items-center gap-2">
                        <input
                          type="range"
                          min="0"
                          max="1.2"
                          step="0.05"
                          value={stemsState.ambientVolume}
                          disabled={!stemsState.isSeparated}
                          onChange={(e) => setStemsState(prev => ({ ...prev, ambientVolume: parseFloat(e.target.value) }))}
                          className="flex-1 accent-indigo-500 cursor-pointer h-1 bg-zinc-950 rounded-lg outline-none"
                        />
                        
                        <button
                          type="button"
                          disabled={!stemsState.isSeparated}
                          onClick={() => setStemsState(prev => ({ ...prev, ambientMuted: !prev.ambientMuted }))}
                          className={`w-6 h-6 rounded font-bold text-[10px] transition-all cursor-pointer ${
                            stemsState.ambientMuted 
                              ? "bg-red-600 text-white border border-red-500" 
                              : "bg-zinc-900 hover:bg-zinc-800 text-gray-500 border border-[#2A2A2E]"
                          }`}
                          title="Mute Ambient"
                        >
                          M
                        </button>

                        <button
                          type="button"
                          disabled={!stemsState.isSeparated}
                          onClick={() => setStemsState(prev => ({ ...prev, ambientSolo: !prev.ambientSolo }))}
                          className={`w-6 h-6 rounded font-bold text-[10px] transition-all cursor-pointer ${
                            stemsState.ambientSolo 
                              ? "bg-amber-500 text-black border border-amber-400" 
                              : "bg-zinc-900 hover:bg-zinc-800 text-gray-500 border border-[#2A2A2E]"
                          }`}
                          title="Solo Ambient"
                        >
                          S
                        </button>
                      </div>

                      <div className="h-1 w-full bg-zinc-950 rounded-full overflow-hidden relative">
                        <div 
                          className="h-full bg-emerald-500/80 rounded-full transition-all duration-300"
                          style={{
                            width: stemsState.isSeparated && videoState.isPlaying && activeAmbientStemGain > 0.01
                              ? `${Math.max(10, Math.min(100, (Math.sin(videoState.currentTime * 1.5) * 40 + 50) * activeAmbientStemGain))}%`
                              : "0%"
                          }}
                        />
                      </div>
                    </div>

                  </div>
                  
                  {!stemsState.isSeparated && (
                    <div className="mt-2 text-[9px] text-gray-505 text-center italic">
                      🚧 Separation is offline. Run AI Separation above to enable mixer handles.
                    </div>
                  )}
                </div>

              </div>
            )}

            {/* TAB SECTION 3: AI PROCEDURAL MUSIC COMPOSER */}
            {activeTab === "music" && (
              <div className="flex flex-col gap-5 animate-fadeIn">
                
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-400 flex items-center gap-1">
                    <Music className="w-3.5 h-3.5" />
                    BGM Procedural Arpeggiator
                  </h4>
                  <p className="text-[10px] text-gray-500 mt-1 mb-3">Compose cinematic instrumental loops processed directly via client synthesizers.</p>

                  <div className="flex flex-col gap-2">
                    <label className="text-[9px] uppercase tracking-wider text-gray-500 font-mono">Stock Soundscape presets</label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {[
                        { id: "ambient", name: "Alpine Ambient" },
                        { id: "cyberpunk", name: "Neon Cyberpunk" },
                        { id: "lofi", name: "Warm Lofi" },
                      ].map(preset => (
                        <button
                          key={preset.id}
                          onClick={() => selectStockMusicPreset(preset.id)}
                          className={`py-2 px-3 rounded text-[10px] font-medium border text-left cursor-pointer transition-colors ${
                            musicState.selectedStockTrack === preset.id
                              ? "bg-[#1D1D21] border-indigo-500 text-indigo-300"
                              : "bg-[#08080A] border-[#2A2A2E] text-gray-400 hover:bg-[#111113]"
                          }`}
                        >
                          {preset.name}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Generative Prompt trigger */}
                <div className="pt-4 border-t border-[#2A2A2E]">
                  <div className="flex justify-between items-center mb-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-gray-300">Compose Custom Mood AI track</h4>
                    <button
                      onClick={handleSuggestMusicPrompt}
                      disabled={isSuggestingMusicPrompt}
                      className="text-[9px] text-[#A78BFA] font-bold flex items-center gap-1 hover:text-indigo-300 transition-colors cursor-pointer bg-indigo-950/20 px-1.5 py-0.5 rounded border border-indigo-900/30 disabled:opacity-50 font-mono"
                      title="Let Gemini design the prompt & score params"
                    >
                      <Sparkles className="w-2.5 h-2.5 animate-pulse text-indigo-400" />
                      {isSuggestingMusicPrompt ? "Analyzing..." : "🪄 Gemini recommend"}
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={musicState.prompt}
                    onChange={(e) => setMusicState(prev => ({ ...prev, prompt: e.target.value }))}
                    placeholder="Describe mood, instruments, rhythm details..."
                    className="w-full bg-[#08080A] border border-[#2A2A2E] text-xs text-gray-300 p-2.5 rounded-lg outline-none focus:border-indigo-500 transition-colors resize-none"
                  />
                  <button
                    onClick={handleGenerateAIMusic}
                    disabled={isGeneratingMusic || !musicState.prompt.trim()}
                    className="w-full mt-2 py-2 bg-indigo-600/30 hover:bg-indigo-600/50 border border-indigo-500/50 hover:border-indigo-500 px-3 text-[11px] font-bold tracking-wider text-indigo-100 rounded-lg flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isGeneratingMusic ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        AI Composing Notes...
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5" />
                        Synthesize AI Music Track
                      </>
                    )}
                  </button>
                </div>

                {/* Custom Synthesizer Parameters */}
                <div className="pt-4 border-t border-[#2A2A2E] bg-[#0c0c0e]/40 p-3 rounded-lg border border-gray-900">
                  <span className="text-[10px] uppercase font-mono text-indigo-400 font-bold block mb-2.5">🎛️ Synth Parameters Settings</span>
                  
                  <div className="flex flex-col gap-3">
                    <div>
                      <div className="flex justify-between text-[10px] font-mono text-gray-400">
                        <span>Tempo Beats:</span>
                        <span className="text-indigo-400 font-bold">{musicState.bpm} BPM</span>
                      </div>
                      <input
                        type="range"
                        min="50"
                        max="180"
                        value={musicState.bpm}
                        onChange={(e) => setMusicState(prev => ({ ...prev, bpm: parseInt(e.target.value) }))}
                        className="w-full accent-indigo-500"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-[10px] font-mono text-gray-400">
                        <span>Background Vol:</span>
                        <span className="text-indigo-400 font-bold">{(musicState.volume * 100).toFixed(0)}%</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="0.8"
                        step="0.05"
                        value={musicState.volume}
                        onChange={(e) => setMusicState(prev => ({ ...prev, volume: parseFloat(e.target.value) }))}
                        className="w-full accent-indigo-500"
                      />
                    </div>

                    <div>
                      <span className="text-[10px] text-gray-400 font-mono mb-1 block">Waveform Filter Osc:</span>
                      <div className="grid grid-cols-4 gap-1">
                        {(["sine", "square", "triangle", "sawtooth"] as const).map(wt => (
                          <button
                            key={wt}
                            onClick={() => {
                              setMusicState(prev => ({ ...prev, synthType: wt }));
                              playEditorChime("trim");
                            }}
                            className={`py-1 text-[9px] font-mono rounded border cursor-pointer capitalize text-center ${
                              musicState.synthType === wt
                                ? "bg-indigo-600/20 border-indigo-400 text-indigo-300"
                                : "bg-[#08080A] border-[#2A2A2E] text-gray-500"
                            }`}
                          >
                            {wt}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="pt-2 flex items-center justify-between border-t border-gray-900">
                      <span className="text-[10px] text-gray-400 font-mono">BGM Playback overlay:</span>
                      <button
                        onClick={() => {
                          getAudioContext(); // awake browser target
                          setMusicState(prev => ({ ...prev, isPlayingMusic: !prev.isPlayingMusic }));
                          showToast(musicState.isPlayingMusic ? "Muted procedural arpeggiator" : "Background procedural chords loop active!");
                        }}
                        className={`px-3 py-1 rounded text-xs font-bold cursor-pointer transition-colors ${
                          musicState.isPlayingMusic
                            ? "bg-amber-500 text-black hover:bg-amber-400"
                            : "bg-[#161618] text-gray-300 hover:text-white border border-[#2A2A2E]"
                        }`}
                      >
                        {musicState.isPlayingMusic ? "Stop Music Tracks" : "Synthesize Loop Live"}
                      </button>
                    </div>

                  </div>
                </div>

                {/* Custom User Audio Synchronizer Panel */}
                <div className="pt-4 border-t border-[#2A2A2E] flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-400 flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 animate-pulse" />
                      Custom Audio Synchronizer
                    </h4>
                  </div>
                  <p className="text-[10px] text-gray-500 leading-normal">
                    Import an external backing audio track, voice track, or sound effect and align it precisely with the video timeline.
                  </p>

                  {!customAudio ? (
                    /* Elegant Drag-n-Drop / Upload Zone */
                    <div
                      onDragOver={handleAudioDragOver}
                      onDragLeave={handleAudioDragLeave}
                      onDrop={handleAudioDrop}
                      className={`relative overflow-hidden cursor-pointer rounded-xl border-2 border-dashed p-4 transition-all text-center flex flex-col items-center justify-center gap-2 ${
                        isDraggingAudio
                          ? "border-indigo-500 bg-indigo-950/20 text-indigo-300 scale-[0.99]"
                          : "border-[#2A2A2E] hover:border-gray-700 bg-[#08080A]/80 hover:bg-[#111113]/80 text-gray-400"
                      }`}
                      onClick={() => {
                        const input = document.createElement("input");
                        input.type = "file";
                        input.accept = "audio/*";
                        input.onchange = (e: any) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            handleAudioFile(file);
                          }
                        };
                        input.click();
                      }}
                    >
                      <UploadCloud className="w-8 h-8 text-indigo-450 animate-pulse" />
                      <div>
                        <p className="text-[11px] font-bold text-gray-300">Drag & Drop Sync Audio</p>
                        <p className="text-[9px] text-gray-500 mt-1 font-mono">Supports MP3, WAV, M4A, OGG, &amp; AAC</p>
                      </div>
                      <span className="mt-1 text-[9px] font-mono px-2 py-0.5 rounded bg-zinc-900 border border-[#2A2A2E] text-indigo-300 hover:text-indigo-200">
                        Select Audio File
                      </span>
                    </div>
                  ) : (
                    /* Active Audio Synchronizer Controller Card */
                    <div className="bg-[#0c0c0e]/65 border border-indigo-500/25 p-3 rounded-lg flex flex-col gap-3 shadow-md">
                      {/* Title & Remove Button */}
                      <div className="flex items-center justify-between gap-2.5 pb-2.5 border-b border-[#2A2A2E]">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-5 h-5 rounded bg-indigo-650/20 text-indigo-400 flex items-center justify-center flex-shrink-0 animate-spin" style={{ animationDuration: '4s' }}>
                            <Music className="w-3 h-3" />
                          </div>
                          <div className="min-w-0">
                            <span className="text-[10px] font-bold text-indigo-100 block truncate font-mono" title={customAudio.name}>
                              {customAudio.name}
                            </span>
                            <span className="text-[8px] font-mono text-emerald-400 block uppercase">
                              🟢 Connected &amp; Realtime Synced
                            </span>
                          </div>
                        </div>
                        <button
                          onClick={() => {
                            setCustomAudio(null);
                            showToast("🗑️ Custom audio layer removed.");
                            playEditorChime("trim");
                          }}
                          className="p-1 rounded hover:bg-rose-950/40 text-gray-500 hover:text-rose-400 transition-colors cursor-pointer"
                          title="Remove custom audio track"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* Track Timing Offset Sync Sliders */}
                      <div className="flex flex-col gap-2.5">
                        <div>
                          <div className="flex justify-between text-[10px] font-mono text-gray-400">
                            <span className="flex items-center gap-1">
                              <Clock className="w-3 h-3 text-indigo-400" />
                              Timeline Start Offset:
                            </span>
                            <span className="text-indigo-400 font-bold font-mono">
                              {customAudio.offset.toFixed(1)}s
                            </span>
                          </div>
                          <p className="text-[8px] text-gray-500 mt-0.5">
                            Shift when the audio begins streaming relative to the video playhead.
                          </p>
                          <div className="mt-1 flex gap-2 items-center">
                            <input
                              type="range"
                              min="0"
                              max={Math.max(15, currentPreset.duration)}
                              step="0.1"
                              value={customAudio.offset}
                              onChange={(e) => {
                                setCustomAudio(prev => prev ? { ...prev, offset: parseFloat(e.target.value) } : null);
                              }}
                              className="flex-1 accent-indigo-500 cursor-pointer"
                            />
                            <button
                              onClick={() => {
                                setCustomAudio(prev => prev ? { ...prev, offset: parseFloat(videoState.currentTime.toFixed(1)) } : null);
                                showToast(`🎯 Synced audio offset to current playhead: ${videoState.currentTime.toFixed(1)}s`);
                              }}
                              className="px-2 py-0.5 rounded text-[8px] uppercase tracking-wider font-bold bg-[#1D1D21] hover:bg-indigo-600 hover:text-white border border-[#2A2A2E] text-indigo-300 transition-colors cursor-pointer"
                              title="Instantly match timeline playhead position"
                            >
                              Sync Playhead
                            </button>
                          </div>
                        </div>

                        {/* Custom Audio Trimming Section */}
                        <div className="pt-2 border-t border-[#2A2A2E]/30">
                          <div className="flex justify-between items-center text-[10px] font-mono mb-1.5">
                            <span className="flex items-center gap-1 text-gray-400">
                              <Scissors className="w-3 h-3 text-amber-500 animate-pulse" />
                              Audio Trim Slice Range:
                            </span>
                            <span className="text-amber-400 font-bold font-mono">
                              {customAudio.trimStart.toFixed(1)}s - {customAudio.trimEnd.toFixed(1)}s
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-2 bg-[#050507] p-2 rounded border border-[#2A2A2E]/30">
                            <div>
                              <span className="text-[8px] text-gray-500 font-mono block mb-1">Trim Start: {customAudio.trimStart.toFixed(1)}s</span>
                              <input
                                type="range"
                                min="0"
                                max={customAudio.duration || 60}
                                step="0.1"
                                value={customAudio.trimStart}
                                onChange={(e) => {
                                  const val = parseFloat(e.target.value);
                                  setCustomAudio(prev => {
                                    if (!prev) return null;
                                    const nextStart = Math.min(val, prev.trimEnd - 0.1);
                                    return { ...prev, trimStart: nextStart };
                                  });
                                }}
                                className="w-full accent-amber-500 cursor-pointer h-1"
                              />
                            </div>
                            <div>
                              <span className="text-[8px] text-gray-500 font-mono block mb-1">Trim End: {customAudio.trimEnd.toFixed(1)}s</span>
                              <input
                                type="range"
                                min="0.1"
                                max={customAudio.duration || 60}
                                step="0.1"
                                value={customAudio.trimEnd}
                                onChange={(e) => {
                                  const val = parseFloat(e.target.value);
                                  setCustomAudio(prev => {
                                    if (!prev) return null;
                                    const nextEnd = Math.max(val, prev.trimStart + 0.1);
                                    return { ...prev, trimEnd: nextEnd };
                                  });
                                }}
                                className="w-full accent-amber-500 cursor-pointer h-1"
                              />
                            </div>
                          </div>

                          <button
                            onClick={() => {
                              const videoTrimmableDuration = videoState.trimEnd - videoState.trimStart;
                              setCustomAudio(prev => {
                                if (!prev) return null;
                                const maxTrimEnd = Math.min(prev.duration, prev.trimStart + videoTrimmableDuration);
                                return {
                                  ...prev,
                                  offset: videoState.trimStart,
                                  trimEnd: maxTrimEnd,
                                };
                              });
                              showToast(`🎯 Auto-matched & aligned BGM start/trim to video's ${videoTrimmableDuration.toFixed(1)}s length!`);
                              playEditorChime("trim");
                            }}
                            className="mt-2 w-full py-1.5 bg-[#1a1510] hover:bg-[#2e2114] border border-amber-600/30 hover:border-amber-500/50 text-[9px] uppercase tracking-wider font-extrabold text-amber-400 rounded transition-all cursor-pointer flex items-center justify-center gap-1.5"
                          >
                            <Link className="w-3 h-3" />
                            Align &amp; Match Trim to Video Range
                          </button>
                        </div>

                        {/* Custom Audio Volume */}
                        <div>
                          <div className="flex justify-between text-[10px] font-mono text-gray-400">
                            <span>Track Volume Level:</span>
                            <span className="text-indigo-400 font-bold">
                              {(customAudio.volume * 100).toFixed(0)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min="0"
                            max="1.5"
                            step="0.05"
                            value={customAudio.volume}
                            onChange={(e) => {
                              setCustomAudio(prev => prev ? { ...prev, volume: parseFloat(e.target.value) } : null);
                            }}
                            className="w-full accent-indigo-500 cursor-pointer"
                          />
                        </div>

                        {/* Interactive Flags (Mute / Loop) */}
                        <div className="flex items-center justify-between text-[10px] font-mono pt-2 border-t border-[#2A2A2E]/50">
                          <span className="text-gray-400">Audio playback sync properties:</span>
                          <div className="flex gap-1.5">
                            <button
                              onClick={() => {
                                setCustomAudio(prev => prev ? { ...prev, isMuted: !prev.isMuted } : null);
                                showToast(customAudio.isMuted ? "Custom audio unmuted" : "Custom audio muted");
                              }}
                              className={`px-2 py-0.5 rounded text-[9px] font-bold border transition-colors cursor-pointer ${
                                customAudio.isMuted
                                  ? "bg-rose-950/45 text-rose-300 border-rose-800/40"
                                  : "bg-zinc-900 text-gray-400 border-[#2A2A2E] hover:text-white"
                              }`}
                            >
                              {customAudio.isMuted ? "Muted 🔇" : "Mute 🔊"}
                            </button>

                            <button
                              onClick={() => {
                                setCustomAudio(prev => prev ? { ...prev, loop: !prev.loop } : null);
                                showToast(customAudio.loop ? "Loop mode disabled" : "Loop mode activated");
                              }}
                              className={`px-2 py-0.5 rounded text-[9px] font-bold border transition-colors cursor-pointer ${
                                customAudio.loop
                                  ? "bg-indigo-950/45 text-indigo-300 border-indigo-800/40"
                                  : "bg-zinc-900 text-gray-400 border-[#2A2A2E] hover:text-white"
                              }`}
                            >
                              {customAudio.loop ? "Loops 🔁" : "Once ➡️"}
                            </button>
                          </div>
                        </div>

                        {/* Status sync indicator */}
                        <div className="bg-[#050507] border border-[#1a1a20]/40 rounded p-2 text-[9px] font-mono text-gray-500 leading-normal">
                          <div className="flex items-center justify-between text-gray-400 mb-1">
                            <span>Sync Status:</span>
                            <span className="text-emerald-400 font-bold uppercase">Ready &amp; Synced</span>
                          </div>
                          <div className="flex items-center justify-between text-gray-400 mb-1">
                            <span>Video Playhead:</span>
                            <span>{videoState.currentTime.toFixed(2)}s</span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span>Audio Playhead:</span>
                            <span className={videoState.currentTime >= customAudio.offset ? "text-indigo-300 font-bold" : "text-gray-600"}>
                              {videoState.currentTime >= customAudio.offset 
                                ? `${(videoState.currentTime - customAudio.offset).toFixed(2)}s` 
                                : "Paused (Awaiting offset)"}
                            </span>
                          </div>
                        </div>

                      </div>
                    </div>
                  )}
                </div>

              </div>
            )}

            {/* TAB SECTION 4: AI DIRECTOR COPILOT CHAT DIALOGUE */}
            {activeTab === "chat" && (
              <div className="flex flex-col h-[520px] bg-[#08080A] rounded-xl border border-[#2A2A2E] overflow-hidden animate-fadeIn">
                
                {/* Scrollable messages container */}
                <div className="flex-1 p-3.5 overflow-y-auto flex flex-col gap-3 font-mono text-xs">
                  {chatMessages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`p-2.5 rounded-lg border max-w-[90%] ${
                        msg.sender === "user"
                          ? "bg-indigo-950/25 border-indigo-700/40 text-indigo-200 self-end"
                          : "bg-[#111113] border-gray-800 text-gray-300 self-start"
                      }`}
                    >
                      <div className="text-[8px] uppercase font-bold text-gray-500 mb-1">
                        {msg.sender === "user" ? "Director (You)" : "Co-Director AI"}
                      </div>
                      <p className="whitespace-pre-line leading-relaxed">{msg.text}</p>
                    </div>
                  ))}
                  {isTypingChat && (
                    <div className="p-2.5 bg-[#111113] border border-gray-900 rounded-lg text-gray-500 self-start">
                      🤖 AI Co-Director is typing...
                    </div>
                  )}
                </div>

                {/* Input action toolbar */}
                <div className="p-2 border-t border-[#1D1D21] bg-[#111113] flex gap-1 items-center">
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleSendCopilotChat()}
                    placeholder="Ask AI to suggest video edits, hooks or templates..."
                    className="flex-1 bg-black text-xs text-gray-200 p-2 rounded outline-none border border-[#2A2A2E] focus:border-indigo-500"
                  />
                  <button
                    onClick={handleSendCopilotChat}
                    className="p-2 rounded bg-[#1D1D21] hover:bg-indigo-600 border border-[#2A2A2E] hover:border-indigo-500 text-gray-400 hover:text-white cursor-pointer transition-all"
                    title="Send to Co-Director"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </div>

              </div>
            )}

            {/* TAB SECTION 5: SAVED PROJECTS ON LOCAL STORAGE */}
            {activeTab === "saved" && (
              <div className="flex flex-col gap-5 animate-fadeIn">
                
                {/* Save Current State Box */}
                <div className="bg-[#0C0C0E] border border-[#2A2A2E] p-4 rounded-xl flex flex-col gap-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-300 flex items-center gap-1.5">
                    <Save className="w-4 h-4 text-indigo-400" />
                    Archive Active Cut
                  </h4>
                  <p className="text-[10px] text-gray-400 font-mono leading-relaxed">
                    Store all active trim edits, subtitle configurations, voice overrides and music tracks directly inside browser local storage.
                  </p>
                  
                  <div className="flex flex-col gap-2.5 mt-1">
                    <input
                      type="text"
                      value={projectNameInput}
                      onChange={(e) => setProjectNameInput(e.target.value)}
                      placeholder={`Project Name (e.g., My ${currentPreset.title})`}
                      className="bg-black text-xs text-gray-200 p-2 rounded outline-none border border-[#2A2A2E] focus:border-indigo-500 font-sans"
                    />
                    
                    <button
                      onClick={() => saveProjectToLocalStorage()}
                      className="w-full bg-[#4F46E5] hover:bg-indigo-500 text-white font-bold text-xs py-2 rounded transition-all cursor-pointer flex items-center justify-center gap-1.5 shadow-lg shadow-indigo-950/50"
                    >
                      <Save className="w-3.5 h-3.5" />
                      Save composition
                    </button>
                  </div>
                </div>

                {/* List of Saved Projects */}
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-gray-300 mb-2 flex items-center gap-1.5">
                    <History className="w-4 h-4 text-indigo-400 font-bold" />
                    Restore Points ({savedProjects.length})
                  </h4>
                  
                  {savedProjects.length === 0 ? (
                    <div className="bg-[#08080A] rounded-xl border border-dashed border-[#2A2A2E] p-5 text-center">
                      <Clock className="w-7 h-7 text-gray-600 mx-auto mb-2 animate-pulse" />
                      <span className="block text-xs font-bold text-gray-400">Database Empty</span>
                      <span className="block text-[10px] text-gray-500 mt-1">No saved cuts in localStorage. Define parameters and save above.</span>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2.5 max-h-[340px] overflow-y-auto pr-1">
                      {savedProjects.map((project) => (
                        <div
                          key={project.id}
                          className="bg-[#08080A] border border-[#2A2A2E] hover:border-[#3E3E44] p-3 rounded-lg flex flex-col gap-2 transition-all relative group"
                        >
                          <div className="flex justify-between items-start gap-1">
                            <div className="min-w-0 flex-1">
                              <span className="font-bold text-xs text-white truncate block" title={project.name}>
                                {project.name}
                              </span>
                              <span className="text-[8px] text-gray-500 block font-mono mt-0.5">
                                {project.timestamp}
                              </span>
                            </div>
                            
                            <button
                              onClick={() => deleteProjectFromLocalStorage(project.id)}
                              className="text-gray-500 hover:text-rose-400 p-1 rounded hover:bg-rose-950/20 transition-all cursor-pointer"
                              title="Delete permanently"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="bg-[#0c0c0e] p-2 rounded border border-gray-900 flex flex-col gap-1.5">
                            <div className="flex justify-between font-mono text-[9px] text-gray-400">
                              <span>Raw Base:</span>
                              <span className="text-gray-200 truncate max-w-[120px] font-bold">{project.currentPreset?.title}</span>
                            </div>
                            <div className="flex justify-between font-mono text-[9px] text-gray-400">
                              <span>Trim bounds:</span>
                              <span className="text-cyan-400 font-bold">{project.videoState?.trimStart?.toFixed(1)}s - {project.videoState?.trimEnd?.toFixed(1)}s</span>
                            </div>
                            <div className="flex justify-between font-mono text-[9px] text-gray-400">
                              <span>Look Layer:</span>
                              <span className="text-indigo-400 font-bold capitalize">{project.videoState?.selectedFilter || "None"}</span>
                            </div>
                          </div>

                          <button
                            onClick={() => loadProjectFromLocalStorage(project)}
                            className="w-full bg-indigo-950/40 hover:bg-indigo-900/40 border border-[#212124] text-indigo-300 font-bold text-xs py-1.5 rounded transition-colors cursor-pointer flex items-center justify-center gap-1 hover:border-indigo-400"
                          >
                            <RefreshCw className="w-3 h-3 animate-spin" style={{ animationDuration: '4s' }} />
                            Hydrate Workspace
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Clipboard Raw Transmit */}
                <div className="pt-4 border-t border-[#2A2A2E] flex flex-col gap-2.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-gray-300 flex items-center gap-1.5">
                    <FileDown className="w-4 h-4 text-indigo-400 font-bold" />
                    Transmit State (Clipboard JSON)
                  </h4>
                  <p className="text-[10px] text-gray-400 font-mono leading-relaxed">
                    Export or import the current workspace layout state instantly via a stringified JSON key-value configuration block.
                  </p>

                  <div className="flex gap-2">
                    <button
                      onClick={() => {
                        const currentProjectData = {
                          id: `composition-${Date.now()}`,
                          name: `Pasted Compo (${currentPreset.title})`,
                          timestamp: new Date().toLocaleString(),
                          currentPreset,
                          videoState,
                          subtitles,
                          musicState,
                        };
                        navigator.clipboard.writeText(safeStringify(currentProjectData, 2));
                        showToast("📋 Active configuration JSON copied to your clipboard!");
                        playEditorChime("success");
                      }}
                      className="flex-1 bg-zinc-900 hover:bg-zinc-800 text-gray-300 border border-zinc-800 hover:border-zinc-700 py-2 rounded text-xs font-bold font-mono transition-all cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <Clipboard className="w-3.5 h-3.5 text-indigo-400" />
                      Copy JSON
                    </button>

                    <button
                      onClick={async () => {
                        try {
                          const clipboardText = await navigator.clipboard.readText();
                          handleImportRawJSON(clipboardText);
                        } catch (err) {
                          showToast("📋 Browser blocked clipboard read. Please paste into the field below!");
                        }
                      }}
                      className="flex-1 bg-[#161618] hover:bg-indigo-950 border border-indigo-900 hover:border-indigo-400 text-indigo-300 py-2 rounded text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5 text-indigo-400" />
                      Paste JSON
                    </button>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <textarea
                      placeholder="Or paste Composition JSON block here..."
                      id="json-textarea-importer"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && e.ctrlKey) {
                          const val = (e.target as HTMLTextAreaElement).value;
                          handleImportRawJSON(val);
                          (e.target as HTMLTextAreaElement).value = "";
                        }
                      }}
                      className="w-full h-14 bg-black/60 text-[9px] font-mono text-gray-400 p-2 rounded border border-[#2A2A2E] placeholder-gray-600 outline-none focus:border-indigo-505 resize-none"
                    />
                    <span className="text-[8px] font-mono text-gray-600 block leading-tight">Ctrl+Enter to instantly submit raw JSON block.</span>
                  </div>
                </div>

              </div>
            )}

            {/* TAB SECTION 6: HIGH-FIDELITY EDITED VIDEO PREVIEW INTEGRATION */}
            {activeTab === "preview" && (
              <div className="flex flex-col gap-5 animate-fadeIn text-[#dedede]">
                
                {/* 1. Compilator Simulation Box */}
                <div className="bg-[#0C0C0E] border border-emerald-500/20 p-4 rounded-xl flex flex-col gap-3">
                  <div className="flex justify-between items-center">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-emerald-400" />
                      Dynamic Render Engine
                    </h4>
                    <span className="text-[8px] bg-emerald-950 text-emerald-400 px-1 py-0.5 rounded font-mono font-bold tracking-wider">COMPILATOR</span>
                  </div>
                  <p className="text-[10px] text-gray-400 font-mono leading-relaxed">
                    Compile your customized color grade presets, subtitle overlay tracks, and voice stem mixes into a high fidelity MP4 preview.
                  </p>

                  {isCompilingResult ? (
                    <div className="flex flex-col gap-2 mt-2">
                      <div className="flex justify-between text-[10px] font-mono text-emerald-400">
                        <span>Compiling project...</span>
                        <span>{compileProgress}%</span>
                      </div>
                      <div className="w-full bg-zinc-900 h-1.5 rounded-full overflow-hidden">
                        <div 
                          className="bg-emerald-500 h-full transition-all duration-300" 
                          style={{ width: `${compileProgress}%` }}
                        />
                      </div>
                      <div className="mt-2 text-[8px] font-mono text-gray-500 flex flex-col gap-1 max-h-24 overflow-y-auto pr-1 bg-black/40 p-2 rounded border border-zinc-900">
                        {compileReport.map((rep, idx) => (
                          <div key={idx} className="flex gap-1.5 items-start">
                            <span className="text-emerald-500">›</span>
                            <span>{rep}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <button
                      onClick={handleSimulateCompilation}
                      className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs py-2 rounded transition-all cursor-pointer flex items-center justify-center gap-1.5 shadow-lg shadow-emerald-900/30 border border-emerald-500/30 font-semibold"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Compile High-Fidelity Preview
                    </button>
                  )}
                  
                  {compileProgress === 100 && !isCompilingResult && (
                    <div className="mt-2 bg-emerald-950/20 border border-emerald-500/30 p-2.5 rounded text-[10px] text-emerald-300 font-mono flex items-center gap-2">
                      <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>Render complete! High quality preview buffer calibrated and synced.</span>
                    </div>
                  )}
                </div>

                {/* 2. Composition Information Matrix Card */}
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-gray-300 mb-2.5 flex items-center gap-1.5">
                    <Sliders className="w-3.5 h-3.5 text-emerald-400" />
                    Composition Elements
                  </h4>

                  <div className="bg-[#08080A] border border-[#2A2A2E] rounded-xl overflow-hidden divide-y divide-[#2A2A2E]/60">
                    
                    {/* Element 1: Preset video details */}
                    <div className="p-3 flex flex-col gap-1">
                      <span className="text-[9px] uppercase font-mono tracking-wider text-gray-500">Active Clip Base</span>
                      <div className="flex justify-between items-center">
                        <span className="text-xs font-bold text-gray-200">{currentPreset.title}</span>
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-850 text-gray-400 font-mono">{currentPreset.category}</span>
                      </div>
                      <span className="text-[10px] text-gray-400 font-mono mt-0.5">
                        Duration bounds: <span className="text-cyan-400 font-bold">{videoState.trimStart.toFixed(1)}s to {videoState.trimEnd.toFixed(1)}s</span> (Trimmed: <span className="text-[#818CF8] font-bold">{(videoState.trimEnd - videoState.trimStart).toFixed(1)}s</span>)
                      </span>
                    </div>

                    {/* Element 2: Cinematic Film Look & Adjustments */}
                    <div className="p-3 flex flex-col gap-1">
                      <span className="text-[9px] uppercase font-mono tracking-wider text-gray-500">Cinematic Grading</span>
                      <div className="flex justify-between items-center text-xs font-semibold">
                        <span className="text-gray-200 capitalize">Filter Look: <span className="text-indigo-400 font-bold">{videoState.selectedFilter || "Normal"}</span></span>
                        <span className="text-[10px] font-mono text-gray-500">Aspect Ratio: <span className="text-emerald-400 font-bold">{videoState.crop?.aspectRatio || "16:9"}</span></span>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 mt-1 text-[9px] font-mono bg-zinc-950 p-1.5 rounded border border-zinc-900/60 text-center text-gray-400">
                        <div>
                          <span className="block text-gray-600 font-bold">BRIGHTNESS</span>
                          <span className="text-indigo-300 font-bold">{brightness}%</span>
                        </div>
                        <div>
                          <span className="block text-gray-600 font-bold">CONTRAST</span>
                          <span className="text-indigo-300 font-bold">{contrast}%</span>
                        </div>
                        <div>
                          <span className="block text-gray-600 font-bold">SATURATION</span>
                          <span className="text-indigo-300 font-bold">{saturation}%</span>
                        </div>
                      </div>
                    </div>

                    {/* Element 3: Vocal Overdub tracks sync status */}
                    <div className="p-3 flex flex-col gap-1">
                      <span className="text-[9px] uppercase font-mono tracking-wider text-gray-500">Vocal Sync Overlay</span>
                      <div className="flex justify-between items-center text-xs font-semibold text-gray-200">
                        <span>Dialogue Cues ({subtitles.length})</span>
                        <span className="text-[9px] text-gray-500 font-mono">
                          {subtitles.filter(s => s.customRecordUrl).length} human • {subtitles.filter(s => s.generatedTTSUrl).length} model
                        </span>
                      </div>
                      <div className="max-h-24 overflow-y-auto mt-1 bg-zinc-950 p-1.5 rounded border border-zinc-900/60 flex flex-col gap-1">
                        {subtitles.map((sub, idx) => {
                          return (
                            <div key={sub.id} className="flex justify-between items-center text-[9px] font-mono py-0.5 border-b border-zinc-900 last:border-0">
                              <span className="text-gray-400 truncate max-w-[130px]" title={sub.text}>Cue {idx+1}: {sub.text}</span>
                              {sub.customRecordUrl ? (
                                <span className="text-amber-400 font-bold">Human Dub</span>
                              ) : sub.generatedTTSUrl ? (
                                <span className="text-[#818CF8] font-bold font-semibold">AI Dub ({sub.voiceId || "Speech"})</span>
                              ) : (
                                <span className="text-gray-600 font-semibold text-[8px]">Subtitle Only</span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Element 4: Stems splitting and audio mix levels */}
                    <div className="p-3 flex flex-col gap-1">
                      <span className="text-[9px] uppercase font-mono tracking-wider text-gray-500">Audio Stem Separations Mix</span>
                      <div className="flex justify-between items-center text-xs font-semibold">
                        <span className="text-gray-300">Mixer Status</span>
                        <span className="text-[9px] font-mono text-cyan-400">{stemsState.isSeparated ? "✓ Separated Stems Active" : "Original Consolidated Audio"}</span>
                      </div>
                      
                      {stemsState.isSeparated && (
                        <div className="flex flex-col gap-1 mt-1 font-mono text-[9px] text-gray-400 bg-zinc-950 p-1.5 rounded border border-zinc-900">
                          <div className="flex justify-between">
                            <span>Voiceover (Vocals) volume:</span>
                            <span className="text-[#34D399] font-bold">{(stemsState.vocalsVolume * 100).toFixed(0)}%</span>
                          </div>
                          <div className="flex justify-between">
                            <span>Beat/Drums volume:</span>
                            <span className="text-[#818CF8]">{(stemsState.drumsVolume * 100).toFixed(0)}%</span>
                          </div>
                          <div className="flex justify-between">
                            <span>Background melodies:</span>
                            <span className="text-[#818CF8]">{(stemsState.pianoVolume * 100).toFixed(0)}%</span>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Element 5: Background Procedural Soundtrack score */}
                    <div className="p-3 flex flex-col gap-1">
                      <span className="text-[9px] uppercase font-mono tracking-wider text-gray-500">Procedural Soundscape Loop</span>
                      <div className="flex flex-col gap-0.5">
                        <span className="text-xs font-semibold text-gray-200 truncate mt-0.5 block" title={musicState.prompt || "No prompt generated yet"}>
                          Prompt: <span className="text-[#818CF8] font-mono font-bold">"{musicState.prompt || "Default Cinematic Ambient Theme"}"</span>
                        </span>
                        <div className="flex justify-between text-[9px] font-mono text-gray-500 mt-1">
                          <span>Tempo: <span className="text-amber-400 font-bold">{musicState.bpm} BPM</span></span>
                          <span>Chords progression: <span className="text-cyan-400 font-bold">I - V - vi - IV</span></span>
                        </div>
                      </div>
                    </div>

                  </div>
                </div>

                {/* 3. Export Final Composition Elements */}
                <div className="border-[#2A2A2E] border-t pt-4 flex flex-col gap-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-gray-300 flex items-center gap-1.5">
                    <Download className="w-3.5 h-3.5 text-emerald-400" />
                    Exporter Matrix
                  </h4>

                  <button
                    onClick={() => {
                      const compositionSummary = {
                        compositionId: `c_${Date.now()}`,
                        generatorName: "Vivid AI Film Composition Studio",
                        compiledAt: new Date().toLocaleString(),
                        preset: {
                          title: currentPreset.title,
                          category: currentPreset.category,
                          originalDurationSeconds: currentPreset.duration,
                          trimStartSeconds: videoState.trimStart,
                          trimEndSeconds: videoState.trimEnd,
                        },
                        lookAndGrading: {
                          selectedFilterColor: videoState.selectedFilter,
                          brightnessPercent: brightness,
                          contrastPercent: contrast,
                          saturationPercent: saturation,
                          aspectRatio: videoState.crop?.aspectRatio,
                        },
                        audioConfiguration: {
                          stemsSeparated: stemsState.isSeparated,
                          duckingActive: isVoiceDuckingActive,
                          musicPrompt: musicState.prompt,
                          musicBpm: musicState.bpm,
                          mixerMasterGain: videoState.videoVolume,
                          customAudioTrack: customAudio ? {
                            name: customAudio.name,
                            offsetSeconds: customAudio.offset,
                            volume: customAudio.volume,
                            loopEnabled: customAudio.loop
                          } : null
                        },
                        timedSubtitlesCues: subtitles.map((s, idx) => ({
                          index: idx + 1,
                          text: s.text,
                          startSeconds: s.start,
                          endSeconds: s.end,
                          vocalEngine: s.customRecordUrl ? "Human Overdub" : s.generatedTTSUrl ? `Gemini Voice Cloning [${s.voiceId}]` : "Text-only Overlay"
                        }))
                      };

                      const blob = new Blob([safeStringify(compositionSummary, 2)], { type: "application/json" });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement("a");
                      a.href = url;
                      a.download = `${currentPreset.title.toLowerCase().replace(/\s+/g, "_")}_composition_report.json`;
                      document.body.appendChild(a);
                      a.click();
                      document.body.removeChild(a);
                      URL.revokeObjectURL(url);
                      showToast("📥 Exported detailed composition report JSON!");
                      playEditorChime("success");
                    }}
                    className="w-full py-2 bg-zinc-900 hover:bg-zinc-800 text-gray-300 hover:text-white border border-zinc-800 hover:border-zinc-700 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer font-semibold"
                  >
                    <FileText className="w-4 h-4 text-emerald-500" />
                    Download Composition JSON
                  </button>

                  <button
                    onClick={() => {
                      // SRT captor layout compilation
                      let srtContent = "";
                      subtitles.forEach((sub, idx) => {
                        const formatTime = (secs: number) => {
                          const h = Math.floor(secs / 3600).toString().padStart(2, "0");
                          const m = Math.floor((secs % 3600) / 60).toString().padStart(2, "0");
                          const s = Math.floor(secs % 60).toString().padStart(2, "0");
                          const ms = Math.floor((secs % 1) * 1000).toString().padStart(3, "0");
                          return `${h}:${m}:${s},${ms}`;
                        };
                        srtContent += `${idx + 1}\n`;
                        srtContent += `${formatTime(sub.start)} --> ${formatTime(sub.end)}\n`;
                        srtContent += `${sub.text}\n\n`;
                      });

                      const blob = new Blob([srtContent], { type: "text/srt" });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement("a");
                      a.href = url;
                      a.download = `${currentPreset.title.toLowerCase().replace(/\s+/g, "_")}_subtitles.srt`;
                      document.body.appendChild(a);
                      a.click();
                      document.body.removeChild(a);
                      URL.revokeObjectURL(url);
                      showToast("📥 Exported synchronized SRT captions track!");
                      playEditorChime("success");
                    }}
                    className="w-full py-2 bg-indigo-950/20 hover:bg-indigo-950/40 text-indigo-300 border border-indigo-900/40 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer font-semibold"
                  >
                    <Download className="w-3.5 h-3.5 text-indigo-400" />
                    Export Subtitles (.SRT)
                  </button>
                </div>

              </div>
            )}

          </div>

        </aside>

      </div>

      {/* Bottom Timeline Editing Multi-Tracks Area */}
      <div 
        id="timeline-console" 
        className={`transition-all duration-300 bg-[#111113] border-t border-[#2A2A2E] flex flex-col shrink-0 overflow-hidden ${
          isTimelineOpen ? "h-56" : "h-8"
        }`}
      >
        
        {/* Track Metadata and indicators */}
        <div id="timeline-ruler-toolbar" className="h-8 border-b border-[#2A2A2E] flex items-center justify-between px-3 md:px-4 bg-[#161618] font-mono text-[9px] tracking-wider shrink-0 select-none">
          <div className="hidden sm:flex gap-4">
            <span className="text-[#9ca3af] font-bold uppercase flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span> Audio Channels Ready
            </span>
            <span className="text-[#9ca3af] font-bold uppercase flex items-center gap-1">
              <span className="hidden md:inline-block w-1.5 h-1.5 rounded-full bg-cyan-400"></span> Client-side Web Audio synthesis active
            </span>
          </div>
          
          <div className="hidden lg:flex items-center gap-3">
            <span className="text-[#e2e8f0] font-bold">1 Sec Grid Lines</span>
            <span className="text-[#4b5563] font-bold">●</span>
            <span className="text-amber-500 uppercase">Trimmed Segment boundaries selected</span>
          </div>

          <button
            onClick={() => setIsTimelineOpen(!isTimelineOpen)}
            className="flex items-center gap-1.5 px-2.5 py-0.5 rounded text-[10px] bg-indigo-950/40 hover:bg-[#1E1E22] border border-indigo-700/30 text-indigo-300 hover:text-white transition-all cursor-pointer outline-none font-bold leading-none shrink-0"
          >
            <span>{isTimelineOpen ? "▼ Collapse Tracks" : "▲ Expand Multi-Track Timeline"}</span>
          </button>
        </div>

        {/* Parallel Multi-Track Rows and clips alignment */}
        <div id="timeline-grid-view" className="flex-1 flex overflow-y-auto">
          
          {/* Static Track descriptor panels on left */}
          <div className="w-28 border-r border-[#2A2A2E] flex flex-col text-[8.5px] uppercase tracking-tighter font-bold text-gray-500 bg-[#0e0e10] shrink-0 select-none">
            <div className="h-11 border-b border-[#1D1D21] flex items-center px-2.5 gap-1.5 text-white bg-indigo-950/20">
              <Video className="w-3.5 h-3.5 text-indigo-400" /> V1 Video
            </div>
            <div className="h-11 border-b border-[#1D1D21] flex items-center px-2.5 gap-1.5 text-[#9ca3af]">
              <FileText className="w-3.5 h-3.5 text-amber-500" /> Subtitle Capt
            </div>
            <div className="h-11 border-b border-[#1D1D21] flex items-center px-2.5 gap-1.5 text-[#9ca3af]">
              <Mic className="w-3.5 h-3.5 text-emerald-400" /> A1 Voice Over
            </div>
            <div className="h-11 flex items-center px-2.5 gap-1.5 text-[#9ca3af]">
              <Music className="w-3.5 h-3.5 text-cyan-400" /> A2 BG Synth
            </div>
          </div>

          {/* Dynamic horizontal space timeline */}
          <div
            id="clips-runway"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const clickX = e.clientX - rect.left;
              const ratio = clickX / rect.width;
              if (ratio >= 0 && ratio <= 1) {
                const targetTime = ratio * currentPreset.duration;
                setVideoState((prev) => ({
                  ...prev,
                  currentTime: Number(targetTime.toFixed(4)),
                }));
                showToast(`Jumped playhead to: ${targetTime.toFixed(1)}s`);
              }
            }}
            className="flex-1 relative bg-[url('data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNDAiIGhlaWdodD0iNDAiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PGcgc3Ryb2tlPSIjMUMxQzIwIiBmaWxsPSJub25lIj48cGF0aCBkPSJNMCAwdjQwaDQwVjB6Ii8+PC9nPjwvc3ZnPg==')] overflow-x-auto select-none min-w-0 cursor-pointer hover:bg-zinc-950/10 transition-colors"
          >
            
            {/* Playhead Marker syncing (percentage of total preset length) */}
            <div
              className="absolute top-0 bottom-0 w-[2px] bg-red-500 z-30 transition-all pointer-events-none duration-75"
              style={{
                left: `${(videoState.currentTime / currentPreset.duration) * 100}%`,
              }}
            >
              <div className="w-3 h-3 bg-red-500 absolute -top-1 -left-[5px] rotate-45 shadow-[0_0_8px_rgba(239,68,68,0.7)]" />
            </div>

            {/* Video track lane */}
            <div className="h-11 border-b border-[#1D1D21] flex items-center relative bg-black/40 min-w-[700px]">
              {/* Highlight active trimmed regions */}
              <div
                className="absolute inset-y-1 bg-indigo-600/20 border border-indigo-500/30 rounded-md flex items-center justify-between px-3 text-[9px] font-mono whitespace-nowrap text-indigo-300 pointer-events-none"
                style={{
                  left: `${(videoState.trimStart / currentPreset.duration) * 100}%`,
                  width: `${((videoState.trimEnd - videoState.trimStart) / currentPreset.duration) * 100}%`
                }}
              >
                <span>🍿 ACTIVE MAIN_CUT : {currentPreset.id.toUpperCase()}</span>
                <span className="text-indigo-400 font-bold">[{videoState.trimStart.toFixed(1)}s - {videoState.trimEnd.toFixed(1)}s]</span>
              </div>
            </div>

            {/* Subtitles Track level */}
            <div className="h-11 border-b border-[#1D1D21] flex items-center relative bg-black/10 min-w-[700px]">
              {subtitles.map((sub) => {
                const isSelected = selectedSubId === sub.id;
                return (
                  <div
                    key={sub.id}
                    onClick={(e) => {
                      e.stopPropagation(); // prevent triggering parent clips-runway seek
                      setSelectedSubId(sub.id);
                      showToast(`Selected cue segment ${sub.id}`);
                    }}
                    className={`absolute h-7 rounded-md flex items-center justify-center px-1.5 text-[9px] border hover:scale-102 transition-transform cursor-pointer overflow-hidden z-20 ${
                      isSelected
                        ? "bg-indigo-600/35 border-indigo-400 text-white font-semibold"
                        : "bg-[#111113] border-[#2A2A2E] text-gray-400"
                    }`}
                    style={{
                      left: `${(sub.start / currentPreset.duration) * 100}%`,
                      width: `${((sub.end - sub.start) / currentPreset.duration) * 100}%`,
                    }}
                    title={`Subtitle Sub-${sub.id}: ${sub.text}`}
                  >
                    <span className="truncate">"{sub.text}"</span>
                  </div>
                );
              })}
            </div>

            {/* Voices sync layer track (A1 Custom human Overdubbing or Model synthesizer paths) */}
            <div className="h-11 border-b border-[#1D1D21] flex items-center relative bg-black/25 min-w-[700px]">
              {subtitles.map((sub) => {
                if (!sub.customRecordUrl && !sub.generatedTTSUrl) return null;
                return (
                  <div
                    key={sub.id}
                    className={`absolute h-6 rounded flex items-center justify-between px-2 text-[8.5px] border ${
                      sub.customRecordUrl
                        ? "bg-emerald-900/20 border-[#10b981]/50 text-emerald-200"
                        : "bg-cyan-950/20 border-[#22d3ee]/50 text-cyan-200"
                    }`}
                    style={{
                      left: `${(sub.start / currentPreset.duration) * 100}%`,
                      width: `${((sub.end - sub.start) / currentPreset.duration) * 100}%`,
                    }}
                  >
                    <span className="flex items-center gap-1 font-mono">
                      {sub.customRecordUrl ? <Mic className="w-2.5 h-2.5" /> : <Sparkles className="w-2.5 h-2.5" />}
                      {sub.customRecordUrl ? "HUMAN_MIC" : "AI_DUB"}
                    </span>
                    <span className="opacity-70 font-bold">{sub.id}</span>
                  </div>
                );
              })}
            </div>

            {/* Background Music generator pulse lane */}
            <div className="h-11 flex items-center relative bg-black/35 min-w-[700px]">
              {musicState.isPlayingMusic ? (
                <div 
                  className="absolute inset-y-1 bg-cyan-950/20 border border-cyan-800/40 rounded-md flex items-center justify-between px-3 text-[9px] font-mono text-cyan-300 w-full"
                >
                  <div className="flex gap-1.5 items-center">
                    <Radio className="w-3 h-3 text-cyan-400 animate-pulse" />
                    <span>AUDIO COMPOSED BGM (LOOPS CHORDS PROCESSOR): "{musicState.prompt.substring(0, 40)}"</span>
                  </div>
                  <div className="flex gap-1">
                    {[1, 2, 3, 4, 3, 2, 5, 2, 4, 1, 3, 5, 2].map((h, i) => (
                      <div
                        key={i}
                        className="w-1.5 rounded-sm bg-cyan-400"
                        style={{
                          height: `${h * 15}%`,
                          animation: videoState.isPlaying ? `pulse ${0.3 + i * 0.05}s infinite alternate` : "none"
                        }}
                      />
                    ))}
                  </div>
                </div>
              ) : (
                <div className="absolute inset-0 flex items-center justify-center text-[9px] font-mono text-gray-600">
                  Background procedural music is muted. Switch "Synthesize Loop Live" on the Right music settings panel to trigger chords overlay.
                </div>
              )}
            </div>

          </div>

        </div>

      </div>

      {/* Footer Status Bar HUD bar */}
      <footer id="bottom-status" className="h-6 bg-[#08080A] border-t border-[#1D1D21] px-4 flex items-center justify-between shrink-0 font-mono">
        <div className="flex items-center gap-4 text-[9px] text-[#4b5563]">
          <span>Output Format: Sampled 48.0 kHz 24-bit PCM • Stereo mix</span>
          <span className="hidden sm:inline">|</span>
          <span className="hidden sm:inline">Active GPU Pipeline Canvas buffers: 3</span>
        </div>
        
        <div className="flex items-center gap-2">
          <span className="text-[9px] text-indigo-400 font-bold uppercase tracking-tight">AI Co-Director online</span>
          <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-inner" />
        </div>
      </footer>

    </div>
  );
}
