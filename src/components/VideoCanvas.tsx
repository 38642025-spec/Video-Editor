import { useEffect, useRef, useState } from "react";
import { PresetVideo, CropState } from "../types";

interface VideoCanvasProps {
  preset: PresetVideo;
  currentTime: number;
  isPlaying: boolean;
  filter: string; // none, grayscale, sepia, vaporwave, cinematic, retro
  trimStart: number;
  trimEnd: number;
  onTimeUpdate: (time: number) => void;
  speed: number;
  volume: number;
  crop: CropState;
  showCropOverlay?: boolean;
  compareMode?: boolean;
  playbackMode: "real" | "simulation";
  brightness: number; // 50 to 150
  contrast: number; // 50 to 150
  saturation: number; // 0 to 200
}

export default function VideoCanvas({
  preset,
  currentTime,
  isPlaying,
  filter,
  trimStart,
  trimEnd,
  onTimeUpdate,
  speed,
  volume,
  crop,
  showCropOverlay = false,
  compareMode = false,
  playbackMode = "real",
  brightness = 100,
  contrast = 100,
  saturation = 100,
}: VideoCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const requestRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const [videoStatus, setVideoStatus] = useState<"loading" | "ready" | "stalled" | "error">("loading");

  // Synchronize dynamic parameters to refs to allow continuous buttery-smooth render cycles
  const currentTimeRef = useRef(currentTime);
  const filterRef = useRef(filter);
  const cropRef = useRef(crop);
  const showCropOverlayRef = useRef(showCropOverlay);
  const presetRef = useRef(preset);
  const compareModeRef = useRef(compareMode);
  const playbackModeRef = useRef(playbackMode);
  const brightnessRef = useRef(brightness);
  const contrastRef = useRef(contrast);
  const saturationRef = useRef(saturation);

  useEffect(() => { currentTimeRef.current = currentTime; }, [currentTime]);
  useEffect(() => { filterRef.current = filter; }, [filter]);
  useEffect(() => { cropRef.current = crop; }, [crop]);
  useEffect(() => { showCropOverlayRef.current = showCropOverlay; }, [showCropOverlay]);
  useEffect(() => { presetRef.current = preset; }, [preset]);
  useEffect(() => { compareModeRef.current = compareMode; }, [compareMode]);
  useEffect(() => { playbackModeRef.current = playbackMode; }, [playbackMode]);
  useEffect(() => { brightnessRef.current = brightness; }, [brightness]);
  useEffect(() => { contrastRef.current = contrast; }, [contrast]);
  useEffect(() => { saturationRef.current = saturation; }, [saturation]);

  const onTimeUpdateRef = useRef(onTimeUpdate);
  useEffect(() => {
    onTimeUpdateRef.current = onTimeUpdate;
  }, [onTimeUpdate]);

  // Reset status on URL changes; natural browser engine handles reload
  useEffect(() => {
    setVideoStatus("loading");
    const video = videoRef.current;
    if (video) {
      video.load();
      try {
        video.currentTime = currentTime;
      } catch (err) {
        // Safe playhead init guard
      }
    }
  }, [preset.videoUrl]);

  // Sync state variables to HTML5 Video for play/pause/speed/volume
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    // Sync volume dynamically
    video.volume = volume;

    // Sync speed dynamically
    if (video.playbackRate !== speed) {
      video.playbackRate = speed;
    }

    // Sync playback state
    if (isPlaying && playbackMode === "real" && videoStatus !== "error" && !video.error) {
      // Dynamic un-muting during user interaction
      video.muted = volume === 0;
      if (video.paused) {
        video.play().catch((err) => {
          console.warn("HTML5 playback start fails with active sound, falling back to muted play:", err);
          video.muted = true;
          video.play().catch(e => {
            console.warn("Complete play failure handled gracefully (simulation fallback active):", e);
          });
        });
      }
    } else {
      if (!video.paused) {
        try {
          video.pause();
        } catch (e) {
          // ignore potential pause exceptions on dead/unloaded media elements
        }
      }
    }
  }, [isPlaying, speed, volume, preset.videoUrl, playbackMode, videoStatus]);

  // Sync current time with sub-seconds tolerance (primarily for scrubbing)
  useEffect(() => {
    const video = videoRef.current;
    if (!video || playbackMode !== "real") return;

    if (!isPlaying) {
      const drift = Math.abs(video.currentTime - currentTime);
      if (drift > 0.02) {
        video.currentTime = currentTime;
      }
    }
  }, [currentTime, isPlaying, preset.videoUrl, playbackMode]);

  // Time-tracking synchronization loops (advances current program time)
  useEffect(() => {
    let lastStamp = performance.now();

    const updateTimeLoop = (now: number) => {
      const video = videoRef.current;
      const delta = ((now - lastStamp) / 1000) * speed;
      lastStamp = now;

      if (isPlaying) {
        let nextTime: number;

        if (video && playbackMode === "real" && preset.videoUrl) {
          // 1. REAL VIDEO MODE: The HTML5 video element is the ground truth
          if (video.paused) {
            video.play().catch((err) => {
              console.warn("HTML5 playback start failed in loop:", err);
            });
          }

          // Detect manual seeks by measuring drift between parent and video timeline
          const userSeekDrift = Math.abs(video.currentTime - currentTimeRef.current);
          if (userSeekDrift > 0.5) {
            video.currentTime = currentTimeRef.current;
            nextTime = currentTimeRef.current;
          } else {
            nextTime = video.currentTime;
          }

          // Loop or clamp inside the trimmed zone
          if (nextTime > trimEnd) {
            nextTime = trimStart;
            video.currentTime = trimStart;
          } else if (nextTime < trimStart) {
            nextTime = trimStart;
            video.currentTime = trimStart;
          }
        } else {
          // 2. SIMULATION/NO-VIDEO MODE: Rely on simulated continuous timeline
          if (typeof (updateTimeLoop as any).localTime !== "number" || Math.abs((updateTimeLoop as any).localTime - currentTimeRef.current) > 0.5) {
            (updateTimeLoop as any).localTime = currentTimeRef.current;
          }
          let tempTime = (updateTimeLoop as any).localTime + delta;

          if (tempTime > trimEnd) {
            tempTime = trimStart;
          } else if (tempTime < trimStart) {
            tempTime = trimStart;
          }

          (updateTimeLoop as any).localTime = tempTime;
          nextTime = tempTime;
        }

        // report current track time back up to maintain precise synchronized subtitle overlays
        onTimeUpdateRef.current(nextTime);
      } else {
        // Paused: ensure HTML5 video is paused as well
        if (video && playbackMode === "real" && preset.videoUrl && !video.paused) {
          video.pause();
        }
      }

      requestRef.current = requestAnimationFrame(updateTimeLoop);
    };

    requestRef.current = requestAnimationFrame(updateTimeLoop);
    return () => {
      if (requestRef.current) {
        cancelAnimationFrame(requestRef.current);
      }
    };
  }, [isPlaying, trimStart, trimEnd, speed, preset.videoUrl, playbackMode]);

  // Visual simulation renderer running on continuous optimized RAF loops
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let frameCount = 0;
    let renderId: number;

    const render = () => {
      frameCount++;
      const { width, height } = canvas;
      
      const currentPreset = presetRef.current;
      const currentTrackTime = currentTimeRef.current;
      const currentFilter = filterRef.current;
      const currentCrop = cropRef.current;
      const curShowCrop = showCropOverlayRef.current;
      const curCompare = compareModeRef.current;

      // Clear canvas with deep charcoal
      ctx.fillStyle = "#0e1117";
      ctx.fillRect(0, 0, width, height);

      if (curCompare) {
        // --- SPLIT-SCREEN COMPARISON MODE ENABLED ---
        
        // Render Original (Left aspect)
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, width / 2, height);
        ctx.clip();

        ctx.fillStyle = "#0c0d12";
        ctx.fillRect(0, 0, width / 2, height);

        // Raw original - no filters
        ctx.filter = "none";
        if (videoRef.current && currentPreset.videoUrl && videoRef.current.readyState >= 2 && playbackModeRef.current === "real") {
          ctx.drawImage(videoRef.current, 0, 0, width, height);
        } else if (currentPreset.id === "tech-vlog") {
          renderTechVlog(ctx, width, height, frameCount, currentTrackTime);
        } else if (currentPreset.id === "culinary-vlog") {
          renderCulinaryVlog(ctx, width, height, frameCount, currentTrackTime);
        } else {
          renderNatureDrone(ctx, width, height, frameCount, currentTrackTime);
        }

        // Draw HUD overlay frame lines for Left
        ctx.strokeStyle = "rgba(156, 163, 175, 0.2)";
        ctx.lineWidth = 1;
        ctx.strokeRect(6, 6, width - 12, height - 12);

        // Original label
        ctx.fillStyle = "rgba(0, 0, 0, 0.7)";
        ctx.fillRect(12, 12, 72, 16);
        ctx.fillStyle = "#9ca3af";
        ctx.font = "bold 8px monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("ORIGINAL RAW", 12 + 36, 20);

        ctx.restore();

        // Render Edited (Right aspect)
        ctx.save();
        ctx.beginPath();
        ctx.rect(width / 2, 0, width / 2, height);
        ctx.clip();

        ctx.fillStyle = "#0e1117";
        ctx.fillRect(width / 2, 0, width / 2, height);

        ctx.save();
        // Translate context relative to crop values
        const scaleX = 100 / Math.max(1, currentCrop.width);
        const scaleY = 100 / Math.max(1, currentCrop.height);
        const offsetX = -(currentCrop.x / 100) * width * scaleX;
        const offsetY = -(currentCrop.y / 100) * height * scaleY;
        ctx.translate(offsetX, offsetY);
        ctx.scale(scaleX, scaleY);

        // Set color corrections
        const bRight = brightnessRef.current;
        const cRight = contrastRef.current;
        const sRight = saturationRef.current;
        ctx.filter = `brightness(${bRight}%) contrast(${cRight}%) saturate(${sRight}%)`;

        if (videoRef.current && currentPreset.videoUrl && videoRef.current.readyState >= 2 && playbackModeRef.current === "real") {
          ctx.drawImage(videoRef.current, 0, 0, width, height);
        } else if (currentPreset.id === "tech-vlog") {
          renderTechVlog(ctx, width, height, frameCount, currentTrackTime);
        } else if (currentPreset.id === "culinary-vlog") {
          renderCulinaryVlog(ctx, width, height, frameCount, currentTrackTime);
        } else {
          renderNatureDrone(ctx, width, height, frameCount, currentTrackTime);
        }
        ctx.restore();

        // Apply filters only inside right edited side
        ctx.filter = "none";
        applyFilters(ctx, width, height, currentFilter, frameCount);

        // Draw Telemetry overlays and subtitles on right edited side
        drawVlogHud(ctx, width, height, frameCount, currentTrackTime, currentPreset);
        drawSubtitle(ctx, width, height, currentPreset, currentTrackTime);

        // Edited indicator label
        ctx.fillStyle = "rgba(99, 102, 241, 0.9)";
        ctx.fillRect(width / 2 + 12, 12, 68, 16);
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 8px monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("EDITED LIVE", width / 2 + 12 + 34, 20);

        ctx.restore();

        // Split-screen interface border dividers
        ctx.strokeStyle = "#6366f1";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(width / 2, 0);
        ctx.lineTo(width / 2, height);
        ctx.stroke();

        // Handle knob
        ctx.fillStyle = "#6366f1";
        ctx.beginPath();
        ctx.arc(width / 2, height / 2, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 9px Arial";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("⇄", width / 2, height / 2);

      } else {
        // --- NORMAL LIVE EDITED FEED PREVIEW ---
        ctx.save();
        
        const scaleX = 100 / Math.max(1, currentCrop.width);
        const scaleY = 100 / Math.max(1, currentCrop.height);
        const offsetX = -(currentCrop.x / 100) * width * scaleX;
        const offsetY = -(currentCrop.y / 100) * height * scaleY;
        ctx.translate(offsetX, offsetY);
        ctx.scale(scaleX, scaleY);

        // Set color corrections
        const bNormal = brightnessRef.current;
        const cNormal = contrastRef.current;
        const sNormal = saturationRef.current;
        ctx.filter = `brightness(${bNormal}%) contrast(${cNormal}%) saturate(${sNormal}%)`;

        if (videoRef.current && currentPreset.videoUrl && videoRef.current.readyState >= 2 && playbackModeRef.current === "real") {
          ctx.drawImage(videoRef.current, 0, 0, width, height);
        } else if (currentPreset.id === "tech-vlog") {
          renderTechVlog(ctx, width, height, frameCount, currentTrackTime);
        } else if (currentPreset.id === "culinary-vlog") {
          renderCulinaryVlog(ctx, width, height, frameCount, currentTrackTime);
        } else {
          renderNatureDrone(ctx, width, height, frameCount, currentTrackTime);
        }

        ctx.restore();

        ctx.filter = "none";
        applyFilters(ctx, width, height, currentFilter, frameCount);
        drawVlogHud(ctx, width, height, frameCount, currentTrackTime, currentPreset);
        drawSubtitle(ctx, width, height, currentPreset, currentTrackTime);
      }

      // Rule of Thirds camera preview gridlines overlay
      if (curShowCrop) {
        ctx.strokeStyle = "rgba(255, 255, 255, 0.45)";
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        
        ctx.beginPath();
        ctx.moveTo(width / 3, 0);
        ctx.lineTo(width / 3, height);
        ctx.moveTo((width * 2) / 3, 0);
        ctx.lineTo((width * 2) / 3, height);
        
        ctx.moveTo(0, height / 3);
        ctx.lineTo(width, height / 3);
        ctx.moveTo(0, (height * 2) / 3);
        ctx.lineTo(width, (height * 2) / 3);
        ctx.stroke();
        ctx.setLineDash([]);

        // Corners
        ctx.strokeStyle = "#ca8a04"; 
        ctx.lineWidth = 3;
        const cl = 15;
        
        ctx.beginPath();
        ctx.moveTo(10, 10 + cl); ctx.lineTo(10, 10); ctx.lineTo(10 + cl, 10);
        ctx.moveTo(width - 10, 10 + cl); ctx.lineTo(width - 10, 10); ctx.lineTo(width - 10 - cl, 10);
        ctx.moveTo(10, height - 10 - cl); ctx.lineTo(10, height - 10); ctx.lineTo(10 + cl, height - 10);
        ctx.moveTo(width - 10, height - 10 - cl); ctx.lineTo(width - 10, height - 10); ctx.lineTo(width - 10 - cl, height - 10);
        ctx.stroke();

        ctx.fillStyle = "rgba(0, 0, 0, 0.72)";
        ctx.fillRect(width / 2 - 60, height - 32, 120, 18);
        ctx.fillStyle = "#ca8a04";
        ctx.font = "bold 9px monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("ACTIVE CROP WORKSPACE", width / 2, height - 23);
      }

      renderId = requestAnimationFrame(render);
    };

    renderId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(renderId);
    };
  }, []);

  // 1. Tech Vlog (Cyberpunk blurs and network structures)
  const renderTechVlog = (
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    frame: number,
    time: number
  ) => {
    // Cyber background pulse
    const gradient = ctx.createRadialGradient(w / 2, h / 2, 50, w / 2, h / 2, w * 0.7);
    gradient.addColorStop(0, "#1c1236");
    gradient.addColorStop(1, "#070312");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);

    //Blinking circuit grids
    ctx.strokeStyle = "rgba(0, 242, 254, 0.08)";
    ctx.lineWidth = 1;
    const gridSize = 40;
    for (let x = 0; x < w; x += gridSize) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = frame % gridSize; y < h; y += gridSize) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Dynamic scanning green/cyan AI core brain circle in center
    const pulseRadius = 70 + Math.sin(frame * 0.05) * 8;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2 - 20, pulseRadius, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(0, 242, 254, 0.12)";
    ctx.fill();
    ctx.strokeStyle = "#00f2fe";
    ctx.lineWidth = 3;
    ctx.stroke();

    // Secondary orbits / gear arcs spinning
    ctx.beginPath();
    ctx.arc(w / 2, h / 2 - 20, pulseRadius + 30, (frame * 0.012) % (Math.PI * 2), ((frame * 0.012) + 3.5) % (Math.PI * 2));
    ctx.strokeStyle = "rgba(255, 0, 128, 0.75)";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Data flow spikes representing neural waves
    ctx.fillStyle = "#00f2fe";
    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI / 4) + (frame * 0.005);
      const spikeLen = 15 + Math.sin(frame * 0.1 + i) * 12;
      const startX = w / 2 + Math.cos(angle) * pulseRadius;
      const startY = (h / 2 - 20) + Math.sin(angle) * pulseRadius;
      const endX = w / 2 + Math.cos(angle) * (pulseRadius + spikeLen);
      const endY = (h / 2 - 20) + Math.sin(angle) * (pulseRadius + spikeLen);

      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(endX, endY);
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Floating matrix particles falling down
    const pCount = 20;
    for (let i = 0; i < pCount; i++) {
      const y = ((frame * (1 + i * 0.1)) % h);
      const x = (i * (w / pCount)) + Math.sin(frame * 0.02 + i) * 15;
      ctx.fillStyle = "rgba(16, 185, 129, 0.25)";
      ctx.font = "10px monospace";
      ctx.fillText((i % 2 === 0 ? "1" : "0"), x, y);
    }
  };

  // 2. Cooking Vlog (Warm rustic oven, steam animations)
  const renderCulinaryVlog = (
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    frame: number,
    time: number
  ) => {
    // Warm fire / masonry background glow
    const gradient = ctx.createLinearGradient(0, h, 0, 0);
    gradient.addColorStop(0, "#7c2d12"); // deep orange flame
    gradient.addColorStop(0.5, "#3c1004");
    gradient.addColorStop(1, "#1c0c08");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);

    // Golden honey bread baking in oven
    const breadW = 160;
    const breadH = 90;
    const breadX = w / 2 - breadW / 2;
    const breadY = h / 2 - breadH / 2;

    // Draw stone kiln aperture arch
    ctx.beginPath();
    ctx.arc(w / 2, h / 2 - 10, 110, Math.PI, 0);
    ctx.lineWidth = 14;
    ctx.strokeStyle = "rgba(120, 113, 108, 0.6)";
    ctx.stroke();

    // Rising baking glow inside loaf (dough rise expansion)
    const riseFactor = Math.min(1.0, time / 35); // fully brown at 35s
    const breadScale = 1.0 + riseFactor * 0.15;
    
    ctx.save();
    ctx.translate(w / 2, h / 2 - 10);
    ctx.scale(breadScale, breadScale);

    // Draw the bread loaf
    ctx.beginPath();
    ctx.roundRect(-breadW / 2, -breadH / 2, breadW, breadH, [40, 40, 15, 15]);
    const breadGradient = ctx.createLinearGradient(0, -breadH / 2, 0, breadH / 2);
    breadGradient.addColorStop(0, riseFactor > 0.6 ? "#78350f" : "#ca8a04"); // crisp golden brown
    breadGradient.addColorStop(0.7, "#ea580c");
    breadGradient.addColorStop(1, "#b45309");
    ctx.fillStyle = breadGradient;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#ca8a04";
    ctx.stroke();

    // Baked score marks on crust
    ctx.beginPath();
    ctx.moveTo(-45, -20);
    ctx.quadraticCurveTo(-15, -10, 15, -30);
    ctx.moveTo(-30, 0);
    ctx.quadraticCurveTo(5, 10, 35, -10);
    ctx.lineWidth = 5;
    ctx.strokeStyle = "rgba(254, 240, 138, 0.7)"; // creamy golden interior score
    ctx.stroke();

    ctx.restore();

    // Swirling transparent heat steam rising up
    ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
    ctx.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      const offset = i * (w / 4) + (w / 4);
      const swirlX = offset + Math.sin(frame * 0.02 + i) * 15;
      ctx.beginPath();
      ctx.moveTo(swirlX, h - 30);
      ctx.bezierCurveTo(swirlX - 30, h * 0.6, swirlX + 30, h * 0.3, swirlX, 30);
      ctx.stroke();
    }
  };

  // 3. Nature Drone (Panoramic gradients, gliding birds, mist)
  const renderNatureDrone = (
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    frame: number,
    time: number
  ) => {
    // Sky mountain sunset gradient
    const gradient = ctx.createLinearGradient(0, 0, 0, h);
    gradient.addColorStop(0, "#bae6fd"); // soft blue sky
    gradient.addColorStop(0.5, "#fdba74"); // golden hour
    gradient.addColorStop(1, "#134e4a"); // misty dark forest valley
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);

    // Layered mountain silhouettes (parallaxes forward)
    // Mountain set 1 (distant back)
    ctx.fillStyle = "rgba(19, 78, 74, 0.4)";
    ctx.beginPath();
    ctx.moveTo(0, h * 0.65);
    ctx.lineTo(w * 0.25, h * 0.4);
    ctx.lineTo(w * 0.6, h * 0.7);
    ctx.lineTo(w * 0.85, h * 0.35);
    ctx.lineTo(w, h * 0.65);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // Mist clouds floating between peaks
    const mistMove = (frame * 0.2) % (w + 200) - 100;
    ctx.fillStyle = "rgba(255, 255, 255, 0.2)";
    ctx.beginPath();
    ctx.ellipse(mistMove, h * 0.58, 120, 20, 0, 0, Math.PI * 2);
    ctx.ellipse(mistMove - 80, h * 0.62, 90, 14, 0, 0, Math.PI * 2);
    ctx.fill();

    // Mountain set 2 (bolder front)
    ctx.fillStyle = "rgba(11, 61, 58, 0.85)";
    ctx.beginPath();
    ctx.moveTo(0, h * 0.8);
    ctx.lineTo(w * 0.45, h * 0.48);
    ctx.lineTo(w * 0.75, h * 0.75);
    ctx.lineTo(w, h * 0.52);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // Gliding birds (flight arcing based on frame updates)
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.5;
    const birdX = (frame * 0.7) % (w + 100) - 50;
    const birdY = h * 0.25 + Math.sin(frame * 0.03) * 15;
    
    // Draw V-like simplified wings
    ctx.beginPath();
    ctx.moveTo(birdX - 8, birdY + 3);
    ctx.quadraticCurveTo(birdX - 4, birdY - 3, birdX, birdY + 2);
    ctx.quadraticCurveTo(birdX + 4, birdY - 3, birdX + 8, birdY + 3);
    ctx.stroke();

    const birdX2 = ((frame * 0.5) + 120) % (w + 100) - 50;
    const birdY2 = h * 0.18 + Math.cos(frame * 0.04) * 8;
    ctx.beginPath();
    ctx.moveTo(birdX2 - 6, birdY2 + 2);
    ctx.quadraticCurveTo(birdX2 - 3, birdY2 - 2, birdX2, birdY2 + 1);
    ctx.quadraticCurveTo(birdX2 + 3, birdY2 - 2, birdX2 + 6, birdY2 + 2);
    ctx.stroke();
  };

  // Modern Shading & Color Adjust Filters
  const applyFilters = (
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    f: string,
    frame: number
  ) => {
    if (f === "grayscale") {
      ctx.globalCompositeOperation = "color";
      ctx.fillStyle = "rgba(128, 128, 128, 1)";
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = "source-over";
    } else if (f === "sepia") {
      ctx.globalCompositeOperation = "color";
      ctx.fillStyle = "rgba(112, 66, 20, 0.65)";
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = "source-over";
      
      // Vintage sepia tint overlay
      ctx.fillStyle = "rgba(223, 191, 159, 0.15)";
      ctx.fillRect(0, 0, w, h);
    } else if (f === "vaporwave") {
      // Hot magenta and futuristic cyan glows
      ctx.fillStyle = "rgba(255, 0, 128, 0.12)";
      ctx.fillRect(0, 0, w, h);
      
      ctx.strokeStyle = "rgba(0, 242, 254, 0.18)";
      ctx.lineWidth = 4;
      ctx.strokeRect(4, 4, w - 8, h - 8);
    } else if (f === "cinematic") {
      // Dark cool cyan shadows, orange/gold midtones
      ctx.fillStyle = "rgba(14, 116, 144, 0.08)";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "rgba(249, 115, 22, 0.06)";
      ctx.fillRect(0, 0, w, h);
    } else if (f === "retro") {
      // Add heavy dynamic scanlines and flickering glitch grains
      ctx.fillStyle = "rgba(0, 0, 0, 0.1)";
      for (let y = 0; y < h; y += 4) {
        if ((y + frame) % 12 === 0) {
          ctx.fillRect(0, y, w, 1);
        }
      }
      
      // Random analog lines and grain particles
      if (Math.random() > 0.88) {
        ctx.fillStyle = "rgba(255, 255, 255, 0.15)";
        ctx.fillRect(Math.random() * w, 0, 2, h);
        
        ctx.strokeStyle = "rgba(255, 0, 0, 0.2)";
        ctx.strokeRect(Math.random() * 4 - 2, Math.random() * 4 - 2, w, h);
      }
    }
  };

  // Display Telemetry Variables overlay (HUD)
  const drawVlogHud = (
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    frame: number,
    time: number,
    activePreset: PresetVideo
  ) => {
    // Framed borders
    ctx.strokeStyle = "#374151";
    ctx.lineWidth = 2;
    ctx.strokeRect(10, 10, w - 20, h - 20);

    // AI Status Indicator Tag
    ctx.fillStyle = "rgba(0,0,0,0.6)";
    ctx.beginPath();
    ctx.roundRect(18, 18, 125, 24, [4]);
    ctx.fill();
    ctx.fillStyle = "#10b981"; // neon green
    ctx.beginPath();
    ctx.arc(28, 30, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#f3f4f6";
    ctx.font = "bold 10px monospace";
    ctx.fillText("AI ENGINE ACTIVE", 38, 33);

    // Timestamp tracker (human-readable)
    ctx.fillStyle = "rgba(0,0,0,0.6)";
    const stampW = 75;
    ctx.fillRect(w - 18 - stampW, 18, stampW, 24);
    ctx.fillStyle = "#ffffff";
    ctx.font = "11px monospace";
    ctx.fillText(`00:${time.toFixed(2).padStart(5, "0")}`, w - 18 - stampW + 8, 33);

    // Vignette shadows around margins
    const gradient = ctx.createRadialGradient(w / 2, h / 2, w * 0.4, w / 2, h / 2, w * 0.75);
    gradient.addColorStop(0, "rgba(0,0,0,0)");
    gradient.addColorStop(1, "rgba(0,0,0,0.4)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);

    // Render active telemetry text metrics on corner
    ctx.fillStyle = "rgba(156, 163, 175, 0.75)";
    ctx.font = "10px monospace";
    if (activePreset.id === "tech-vlog") {
      ctx.fillText("FPS: 60.0", 20, h * 0.85);
      ctx.fillText(`CORE_TEMP: ${(45.2 + Math.sin(frame * 0.01) * 1.5).toFixed(1)}°C`, 20, h * 0.85 + 13);
      ctx.fillText(`LUT: ${filter.toUpperCase()}`, 20, h * 0.85 + 26);
    } else if (activePreset.id === "culinary-vlog") {
      ctx.fillText("RECIPE: SLOW BREAD", 20, h * 0.85);
      ctx.fillText(`OVEN_HEAT: ${(220 + Math.sin(frame * 0.05) * 5).toFixed(0)}°C`, 20, h * 0.85 + 13);
      ctx.fillText(`LOOK: ${filter.toUpperCase()}`, 20, h * 0.85 + 26);
    } else {
      ctx.fillText("GPS: 46.5290° N", 20, h * 0.85);
      ctx.fillText(`ALTITUDE: ${(1420 + Math.cos(frame * 0.01) * 15).toFixed(0)}m`, 20, h * 0.85 + 13);
      ctx.fillText(`LENS: ${filter.toUpperCase()}`, 20, h * 0.85 + 26);
    }
  };

  // Center Subtitle render
  const drawSubtitle = (
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    activePreset: PresetVideo,
    time: number
  ) => {
    const subtitle = activePreset.subtitles.find((sub) => time >= sub.start && time <= sub.end);
    if (!subtitle) return;

    ctx.save();
    
    // Setup typography font size responsive to width
    ctx.font = `650 15px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    const text = subtitle.text;
    const paddingX = 16;
    const paddingY = 8;
    const textWidth = ctx.measureText(text).width;
    const textHeight = 16;

    // Draw dark background plate for safety/high-contrast accessibility
    ctx.fillStyle = "rgba(15, 23, 42, 0.82)";
    ctx.beginPath();
    ctx.roundRect(
      w / 2 - textWidth / 2 - paddingX,
      h - 52 - paddingY,
      textWidth + paddingX * 2,
      textHeight + paddingY * 2,
      [6]
    );
    ctx.fill();

    // Subtle drop shadow for premium aesthetic pairing
    ctx.shadowColor = "rgba(0, 0, 0, 1)";
    ctx.shadowBlur = 4;
    ctx.shadowOffsetX = 1;
    ctx.shadowOffsetY = 1;

    // Render text with bright golden/sun yellow accents
    ctx.fillStyle = "#ca8a04"; // golden yellow dot signifier
    ctx.fillText("●", w / 2 - textWidth / 2 - 4, h - 44);
    
    ctx.fillStyle = "#ffffff";
    ctx.shadowColor = "transparent"; // clean text shadow leak
    ctx.fillText(text, w / 2, h - 44);

    ctx.restore();
  };

  // Dynamic canvas bounding boxes mapping
  let canvasWidth = 640;
  let canvasHeight = 360;

  if (crop.aspectRatio === "9:16") {
    canvasWidth = 360;
    canvasHeight = 640;
  } else if (crop.aspectRatio === "1:1") {
    canvasWidth = 480;
    canvasHeight = 480;
  } else if (crop.aspectRatio === "4:3") {
    canvasWidth = 480;
    canvasHeight = 360;
  }

  const aspectClass = 
    crop.aspectRatio === "9:16" ? "aspect-[9/16] max-w-[280px]" :
    crop.aspectRatio === "1:1" ? "aspect-square max-w-[360px]" :
    crop.aspectRatio === "4:3" ? "aspect-[4/3] max-w-[420px]" :
    "aspect-video w-full";

  return (
    <div id="canvas-container" className={`relative mx-auto rounded-xl overflow-hidden border border-gray-800 shadow-2xl bg-black duration-200 transition-all ${aspectClass}`}>
      <canvas
        ref={canvasRef}
        width={canvasWidth}
        height={canvasHeight}
        className="w-full h-full object-cover"
        id="video-editor-viewscreen"
      />

      {/* Offscreen HTML5 Video Node to force standard GPU decoding by standard browser heuristic engines */}
      {preset.videoUrl && (
        <video
          ref={videoRef}
          src={preset.videoUrl}
          loop
          playsInline
          muted={volume === 0}
          onCanPlay={() => setVideoStatus("ready")}
          onWaiting={() => setVideoStatus("stalled")}
          onLoadedMetadata={() => {
            if (videoRef.current) {
              videoRef.current.currentTime = currentTime;
              setVideoStatus("ready");
            }
          }}
          onError={(e) => {
            console.warn("Active HTML5 video load issue: ", e);
            setVideoStatus("error");
          }}
          onLoadStart={() => setVideoStatus("loading")}
          className="absolute pointer-events-none"
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: "100%",
            height: "100%",
            zIndex: -10,
            opacity: 0.01,
          }}
        />
      )}

      {/* Elegant Glassmorphic Video State Overlay Badges */}
      {videoStatus === "error" && playbackMode === "real" && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 bg-[#310a0a]/90 backdrop-blur-md border border-rose-500/30 px-3 py-1.5 rounded-full flex items-center gap-2 text-[9px] font-mono text-rose-200 shadow-md pointer-events-none select-none whitespace-nowrap z-50 transition-all">
          <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-pulse" />
          <span>⚠️ STREAM OFFLINE (CORS SHIELDED) &mdash; CONTINUOUS PROCEDURAL ACTIVE 🎨</span>
        </div>
      )}
      {videoStatus === "stalled" && playbackMode === "real" && isPlaying && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 bg-[#2d1502]/90 backdrop-blur-md border border-amber-500/30 px-3 py-1.5 rounded-full flex items-center gap-2 text-[9px] font-mono text-amber-200 shadow-md pointer-events-none select-none whitespace-nowrap z-50 transition-all">
          <span className="w-2 h-2 rounded-full border border-amber-400 border-t-transparent animate-spin" />
          <span>⏳ INTERPOLATING DROPPED FRAMES &mdash; CONTINUOUS BACKPLATE ENGAGED ⚙️</span>
        </div>
      )}
      {videoStatus === "loading" && playbackMode === "real" && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 bg-[#0c1020]/90 backdrop-blur-md border border-[#3b82f6]/30 px-3 py-1.5 rounded-full flex items-center gap-2 text-[9px] font-mono text-[#93c5fd] shadow-md pointer-events-none select-none whitespace-nowrap z-50 transition-all">
          <span className="w-2 h-2 rounded-full border border-blue-400 border-t-transparent animate-spin" />
          <span>📡 DECODING FILE BOUNDARIES...</span>
        </div>
      )}
    </div>
  );
}
