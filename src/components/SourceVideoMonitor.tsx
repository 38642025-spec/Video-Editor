import { useEffect, useRef, useState } from "react";
import { PresetVideo } from "../types";
import { Play, Pause, RefreshCw, Upload, Eye, Info } from "lucide-react";

interface SourceVideoMonitorProps {
  preset: PresetVideo;
  currentTime: number;
  isPlaying: boolean;
  onImportClick?: () => void;
  onTriggerPlayPause?: () => void;
}

export default function SourceVideoMonitor({
  preset,
  currentTime,
  isPlaying,
  onImportClick,
  onTriggerPlayPause,
}: SourceVideoMonitorProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [playInSync, setPlayInSync] = useState(true);
  const [isLocalPlaying, setIsLocalPlaying] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [localCurrentTime, setLocalCurrentTime] = useState(0);

  // Sync state to the local ref
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (playInSync) {
      // Direct time synchronization
      const drift = Math.abs(video.currentTime - currentTime);
      if (drift > 0.05) {
        video.currentTime = currentTime;
      }
      
      // Direct state synchronization
      if (isPlaying) {
        if (video.paused) {
          video.play().catch(() => {
            // Unmute to play if browser blocks autoplays
            video.muted = true;
            video.play().catch(() => {});
          });
        }
      } else {
        if (!video.paused) {
          video.pause();
        }
      }
    }
  }, [currentTime, isPlaying, playInSync, preset.videoUrl]);

  // Clean play video on mount or URL change
  useEffect(() => {
    setVideoError(false);
    const video = videoRef.current;
    if (video) {
      video.load();
      video.currentTime = playInSync ? currentTime : 0;
    }
  }, [preset.videoUrl]);

  const handleTimeUpdate = () => {
    if (videoRef.current) {
      setLocalCurrentTime(videoRef.current.currentTime);
    }
  };

  const toggleLocalPlay = () => {
    const video = videoRef.current;
    if (!video) return;

    if (playInSync) {
      // If synced, use the parent triggers to control both canvases in sync
      if (onTriggerPlayPause) {
        onTriggerPlayPause();
      }
    } else {
      if (video.paused) {
        video.play()
          .then(() => setIsLocalPlaying(true))
          .catch(() => {
            video.muted = true;
            video.play().then(() => setIsLocalPlaying(true));
          });
      } else {
        video.pause();
        setIsLocalPlaying(false);
      }
    }
  };

  const resetLocalVideo = () => {
    if (videoRef.current) {
      videoRef.current.currentTime = 0;
      setLocalCurrentTime(0);
      if (!playInSync) {
        videoRef.current.pause();
        setIsLocalPlaying(false);
      }
    }
  };

  const isLocalFile = preset.id.startsWith("local-");

  return (
    <div className="bg-[#111113] rounded-xl border border-[#2A2A2E] overflow-hidden flex flex-col h-full shadow-lg">
      {/* Frame header with cam monitor feel */}
      <div className="bg-[#161618] px-4 py-2.5 border-b border-[#2A2A2E] flex justify-between items-center shrink-0">
        <div className="flex items-center gap-2">
          <span className="relative flex h-2 w-2">
            <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${isPlaying || (!playInSync && isLocalPlaying) ? 'bg-red-500' : 'bg-green-500'}`} />
            <span className={`relative inline-flex rounded-full h-2 w-2 ${isPlaying || (!playInSync && isLocalPlaying) ? 'bg-red-500' : 'bg-green-500'}`} />
          </span>
          <span className="text-[10px] uppercase font-mono tracking-widest text-gray-300 font-bold">
            Uploaded Raw Source Stream Monitor
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {isLocalFile ? (
            <span className="text-[8px] bg-emerald-950 text-emerald-400 border border-emerald-900 px-1.5 py-0.5 rounded font-mono font-bold">
              LOCAL FILE INGESTED
            </span>
          ) : (
            <span className="text-[8px] bg-zinc-800 text-zinc-300 px-1.5 py-0.5 rounded font-mono">
              STOCK PRESET REEL
            </span>
          )}
        </div>
      </div>

      {/* Frame viewscreen area */}
      <div className="relative aspect-video w-full bg-[#050507] flex items-center justify-center overflow-hidden border-b border-[#2A2A2E]">
        {preset.videoUrl ? (
          <video
            ref={videoRef}
            src={preset.videoUrl}
            onTimeUpdate={handleTimeUpdate}
            onError={() => setVideoError(true)}
            onPlay={() => { if (!playInSync) setIsLocalPlaying(true); }}
            onPause={() => { if (!playInSync) setIsLocalPlaying(false); }}
            className="w-full h-full object-cover"
            playsInline
            muted={playInSync} // Muted when sync'd to avoid overlapping audio doubles
          />
        ) : (
          <div className="flex flex-col items-center justify-center p-6 text-center text-gray-500 gap-2 h-full">
            <Upload className="w-8 h-8 text-gray-600 animate-pulse" />
            <div className="text-xs font-mono font-bold text-gray-400">No Raw Stream Found</div>
            <p className="text-[10px] text-gray-600 max-w-xs leading-normal font-mono">
              Drag over a video or click Import Local Video to load a raw external asset file.
            </p>
          </div>
        )}

        {/* Cinematic hud markings overlay */}
        <div className="absolute inset-x-0 inset-y-0 pointer-events-none border border-inset border-white/5 m-2.5 z-10 flex flex-col justify-between">
          <div className="flex justify-between items-start text-[8px] font-mono text-white/40 p-1 bg-black/10 select-none">
            <span>[F: {playInSync ? "LNK_SYNC" : "MANUAL"}]</span>
            <span>RAW_REC ●</span>
          </div>
          <div className="flex justify-between items-end text-[8px] font-mono text-white/40 p-1 bg-black/10 select-none">
            <span>CH: A [MUTED]</span>
            <span>PCM 24bit</span>
          </div>
        </div>

        {/* Grid helper guideline overlays for raw monitor */}
        <div className="absolute inset-0 pointer-events-none grid grid-cols-3 grid-rows-3 opacity-15 select-none-all">
          <div className="border-r border-b border-dashed border-white" />
          <div className="border-r border-b border-dashed border-white" />
          <div className="border-b border-dashed border-white" />
          <div className="border-r border-b border-dashed border-white" />
          <div className="border-r border-b border-dashed border-white" />
          <div className="border-b border-dashed border-white" />
        </div>

        {/* Overlapping warning on CORS blocks or decoding drops */}
        {videoError && (
          <div className="absolute inset-0 bg-zinc-950/90 flex flex-col items-center justify-center p-4 text-center gap-2 z-20">
            <Info className="w-6 h-6 text-amber-500" />
            <span className="text-[10px] font-mono font-bold text-amber-400 uppercase">File Boundary Blocked</span>
            <p className="text-[9px] text-gray-500 leading-normal max-w-xs font-mono">
              HTML5 direct decode stream isolated by browser CORS box. Editing remains fully active via continuous procedural fallback!
            </p>
          </div>
        )}
      </div>

      {/* Control panel and telemetry tags of the raw video monitor */}
      <div className="p-3 bg-[#0C0C0E] flex flex-col gap-2.5 flex-1 justify-between select-none">
        
        {/* Direct playing controls for monitor */}
        <div className="flex items-center justify-between gap-3 text-xs font-mono">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleLocalPlay}
              disabled={!preset.videoUrl}
              className={`p-1.5 rounded-lg border transition-all text-[10px] font-mono font-bold flex items-center justify-center gap-1 cursor-pointer select-none active:scale-95 ${
                (!playInSync && isLocalPlaying) || (playInSync && isPlaying)
                  ? "bg-amber-500 text-black border-amber-600"
                  : "bg-[#18181A] text-gray-300 border-[#2A2A2E] hover:text-white"
              }`}
            >
              {(!playInSync && isLocalPlaying) || (playInSync && isPlaying) ? (
                <>
                  <Pause className="w-3 h-3 fill-current" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="w-3 h-3 fill-current" />
                  <span>Play</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={resetLocalVideo}
              disabled={!preset.videoUrl}
              className="p-1.5 rounded-lg bg-[#18181A] hover:bg-[#202022] text-gray-400 border border-[#2A2A2E] flex items-center justify-center active:scale-95"
              title="Reset playhead to frame 0"
            >
              <RefreshCw className="w-3 h-3" />
            </button>
          </div>

          {/* Sync mode toggle */}
          <button
            type="button"
            onClick={() => {
              setPlayInSync(!playInSync);
            }}
            className={`px-2.5 py-1.5 border rounded-lg text-[9px] font-mono font-bold cursor-pointer transition-colors active:scale-95 flex items-center gap-1 ${
              playInSync
                ? "bg-indigo-600/20 text-indigo-300 border-indigo-500/30"
                : "bg-zinc-900 border-zinc-800 text-gray-500 hover:text-gray-300"
            }`}
          >
            <Eye className="w-3 h-3" />
            <span>{playInSync ? "Synced with Canvas" : "Stand-alone Controls"}</span>
          </button>
        </div>

        {/* Telemetry info block */}
        <div className="bg-[#050507] rounded-lg border border-[#1A1A1E] p-2 flex flex-col gap-1.5 text-[9px] font-mono text-gray-500">
          <div className="flex justify-between items-center text-gray-400">
            <span className="font-bold flex items-center gap-1">
              <span className="w-1 h-1 bg-indigo-500 rounded-full" />
              File Title:
            </span>
            <span className="text-white max-w-[170px] truncate" title={preset.title}>
              {preset.title}
            </span>
          </div>

          <div className="flex justify-between items-center">
            <span>Raw Duration:</span>
            <span className="text-indigo-400 font-bold">{preset.duration}.00s</span>
          </div>

          <div className="flex justify-between items-center">
            <span>Playhead:</span>
            <span className="text-red-400 font-bold">
              {(playInSync ? currentTime : localCurrentTime).toFixed(2)}s
            </span>
          </div>

          {onImportClick && (
            <button
              type="button"
              onClick={onImportClick}
              className="mt-1 py-1 px-2.5 bg-[#18181A] hover:bg-[#202022] border border-[#2A2A2E] hover:border-indigo-500/30 text-[9px] font-bold tracking-wider text-gray-300 rounded hover:text-indigo-300 transition-colors flex items-center justify-center gap-1 active:scale-95 cursor-pointer leading-[1.1]"
            >
              <Upload className="w-2.5 h-2.5" />
              <span>Ingest Different Clip File</span>
            </button>
          )}
        </div>

      </div>
    </div>
  );
}
