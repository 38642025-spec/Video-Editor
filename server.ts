import express from "express";
import path from "path";
import dotenv from "dotenv";
import { GoogleGenAI, Modality, Type } from "@google/genai";
import { createServer as createViteServer } from "vite";

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json({ limit: "25mb" }));

// Lazy init the Gemini client helper
let aiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI {
  if (!aiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY environment variable is not set. Please add it in Settings > Secrets.");
    }
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return aiClient;
}

function cleanGeminiErrorMessage(error: any): string {
  if (!error) return "Unknown Gemini API error";
  let errStr = "";
  try {
    if (typeof error === "string") {
      errStr = error;
    } else if (error && error.message) {
      errStr = typeof error.message === "string" ? error.message : String(error.message);
    } else {
      errStr = String(error);
    }
  } catch (e) {
    errStr = String(error);
  }
  const errLower = errStr.toLowerCase();
  if (
    errLower.includes("denied access") || 
    errLower.includes("permission_denied") || 
    errLower.includes("denied") || 
    errLower.includes("403") ||
    errLower.includes("forbidden")
  ) {
    return "Your project has been denied access (403 Permission Denied). Please check your Gemini API Key and active Google Cloud project setup inside Google AI Studio.";
  }
  if (errLower.includes("billing") || errLower.includes("quota") || errLower.includes("limit")) {
    return "Quota or billing limit reached for the current project. Please verify billing is enabled on Google Cloud.";
  }
  if (errLower.includes("api_key_invalid") || errLower.includes("api key not valid") || errLower.includes("invalid api key")) {
    return "Invalid Gemini API Key. Please update it in AI Studio Settings > Secrets.";
  }
  return errStr;
}

// 1. AI Trim Recommendations
app.post("/api/ai/trim", async (req, res) => {
  const { scriptTranscript, userGoal, duration } = req.body;

  if (!scriptTranscript || !userGoal) {
    return res.status(400).json({ error: "scriptTranscript and userGoal are required." });
  }

  try {
    const ai = getGeminiClient();
    const prompt = `You are an expert AI video editor. Analyze this script transcript and user goal to find the best trim start and end times (in seconds).
    
    Transcript/Subtitles sequence of the video:
    ${JSON.stringify(scriptTranscript, null, 2)}
    
    User's Trimming Goal: "${userGoal}"
    Total Video Duration: ${duration || 45} seconds.
    
    Provide a recommended start and end time inside the boundaries (0 to ${duration || 45}). Also output an explanatory reasoning for why these timestamps were chosen.
    
    Return exactly a JSON object matching this structure:
    {
      "recommendedStart": number,
      "recommendedEnd": number,
      "explanation": "string explaining why"
    }`;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          required: ["recommendedStart", "recommendedEnd", "explanation"],
          properties: {
            recommendedStart: { type: Type.NUMBER, description: "Start time in seconds." },
            recommendedEnd: { type: Type.NUMBER, description: "End time in seconds." },
            explanation: { type: Type.STRING, description: "Detailed editorial logic." },
          },
        },
      },
    });

    const resultText = response.text || "{}";
    res.json(JSON.parse(resultText));
  } catch (error: any) {
    console.error("Gemini Trim Error:", error);
    const cleanedErr = cleanGeminiErrorMessage(error);
    // Graceful offline fallback if API key is not configured
    const mockStart = Math.max(0, Math.floor(Math.random() * 5));
    const mockEnd = Math.min(duration || 45, Math.floor((duration || 45) * 0.8));
    res.json({
      recommendedStart: mockStart,
      recommendedEnd: mockEnd,
      explanation: `[Offline Demo Mode] ${cleanedErr}. Auto-calculated fallback range [${mockStart}s - ${mockEnd}s] based on prompt criteria. Set up your Gemini API Key in AI Studio to enable true language understanding video editing!`,
      isMock: true,
    });
  }
});

// 2. AI Voice Dub Generator (Synthesizes Dub voices matching text)
app.post("/api/ai/generate-voice", async (req, res) => {
  const { text, voiceName, speed } = req.body; // e.g. Puck, Charon, Kore, Fenrir, Zephyr

  if (!text) {
    return res.status(400).json({ error: "Speech text is required" });
  }

  const selectedVoice = voiceName || "Zephyr";

  try {
    const ai = getGeminiClient();
    const voicePrompt = `Synthesize speaker dialogue. Text: "${text}". Speed factor is ${speed || 1}. Speak clearly and naturally.`;

    const response = await ai.models.generateContent({
      model: "gemini-3.1-flash-tts-preview",
      contents: [{ parts: [{ text: voicePrompt }] }],
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: selectedVoice },
          },
        },
      },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (base64Audio) {
      res.json({ base64Audio, format: "pcm/16khz", voice: selectedVoice });
    } else {
      throw new Error("No audio content received from Gemini TTS model.");
    }
  } catch (error: any) {
    console.error("Gemini TTS Error:", error);
    const cleanedErr = cleanGeminiErrorMessage(error);
    res.json({
      base64Audio: null,
      voice: selectedVoice,
      isMock: true,
      explanation: `[Offline Mode] ${cleanedErr} Synthesizing overdub voice requires a valid API key setup. Falling back to browser SpeechSynthesis.`,
    });
  }
});

// 3. AI Music Clip Prompter / Generator
app.post("/api/ai/generate-music", async (req, res) => {
  const { prompt, durationSeconds } = req.body;

  if (!prompt) {
    return res.status(400).json({ error: "Music prompt description is required." });
  }

  try {
    // Generate music tracks using a sound design schema description
    const ai = getGeminiClient();
    const systemInstruction = `You are a cinematic music sound designer. Analyze the user's audio mood prompt, and output a detailed synthesis configuration describing its rhythm, instruments, bpm, and feel. Also, generate a structured array of procedural note tracks (MIDI-like notes/Hz and volumes) so the browser can accurately render it in Web Audio synthesizers!`;

    const musicResponse = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: `Design a soundscape based on this description: "${prompt}" of duration: ${durationSeconds || 15}s.`,
      config: {
        systemInstruction,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          required: ["bpm", "synthType", "melodyNotes", "bassNotes", "description"],
          properties: {
            bpm: { type: Type.INTEGER, description: "The music tempo, e.g. 120" },
            synthType: { type: Type.STRING, description: "Synth flavor, choice of: sine, square, triangle, sawtooth" },
            melodyNotes: {
              type: Type.ARRAY,
              description: "Array of note frequencies (in Hz) representing the chord/melody cycle of 8 steps.",
              items: { type: Type.NUMBER }
            },
            bassNotes: {
              type: Type.ARRAY,
              description: "Array of base notes (in Hz) representing the bassline of 8 steps.",
              items: { type: Type.NUMBER }
            },
            description: { type: Type.STRING, description: "Artistic breakdown of the sound" }
          }
        }
      }
    });

    const output = JSON.parse(musicResponse.text || "{}");
    res.json(output);
  } catch (error: any) {
    console.error("Gemini Music Soundscape Error:", error);
    const cleanedErr = cleanGeminiErrorMessage(error);
    // Graceful procedural soundscape fallback
    res.json({
      bpm: 110,
      synthType: "triangle",
      melodyNotes: [261.63, 293.66, 329.63, 349.23, 392.00, 440.00, 493.88, 523.25], // C Major notes
      bassNotes: [130.81, 146.83, 164.81, 174.61, 196.00, 220.00, 246.94, 261.63],
      description: `[Offline Preset] ${cleanedErr} Procedural synth sequence loaded for offline fallback. Connect your Gemini API key to customize procedural tracks dynamically with Gemini intelligence!`,
      isMock: true,
    });
  }
});

// 4. AI Copilot Chat Dialogue
app.post("/api/ai/chat", async (req, res) => {
  const { messages, currentScript, currentTrim } = req.body;

  try {
    const ai = getGeminiClient();
    const chatHistory = messages || [];
    
    // Setup system prompt instructing Gemini about the video editing state
    const systemMsg = `You are a professional AI Video Assistant and Co-Director. 
      The current video has duration bounds ${JSON.stringify(currentTrim || { start: 0, end: 45 })}s.
      The current subtitles / audio transcript are:
      ${JSON.stringify(currentScript || [], null, 2)}
      
      Suggest scripts, trim timelines, filters, background audio choices and sync helpers depending on what the user asks. Help them feel inspired. Keep answers concise.`;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: chatHistory.map((m: any) => `${m.sender === "user" ? "User: " : "Assistant: "}${m.text}`).join("\n"),
      config: {
        systemInstruction: systemMsg,
      },
    });

    res.json({ text: response.text || "I'm ready to help you direct this clip!" });
  } catch (error: any) {
    console.error("Gemini AI Chat Error:", error);
    const cleanedErr = cleanGeminiErrorMessage(error);
    res.json({
      text: `[Offline Mode] Chat is running of safe offline instructions. ${cleanedErr}. Connect GEMINI_API_KEY inside Settings > Secrets to unlock live cloud AI insights!`,
      isMock: true,
    });
  }
});

// 5. AI Caption/Subtitle Style Rewriter
app.post("/api/ai/rewrite-subtitle", async (req, res) => {
  const { text, style } = req.body;

  if (!text || !style) {
    return res.status(400).json({ error: "Subtitle text and style profile are required." });
  }

  try {
    const ai = getGeminiClient();
    const prompt = `Rewrite the following quote/subtitle sentence to match the style: "${style}".
    
    Subtitles must remain punchy and concise (maximum 15 words) because they need to fit as caption overlays on a fast video player. Use natural, authentic vocabulary representing the requested style.
    
    Original Text: "${text}"
    Style Profile: "${style}"
    
    Style definition guidelines:
    - "professional": Corporate, informative, clean, crisp, precise
    - "spanish": Translate accurately to beautiful Spanish
    - "japanese": Translate accurately to beautiful Japanese (Romaji or Kanji etc.)
    - "dramatic": Cinematic, emotional, grand, poetic
    - "concise": Stripped down, extremely direct, short
    - "humor": Amusing, punchy, witty, comedic vibe
    
    Provide ONLY the rewritten/translated text in your response. No formatting, no extra explanation text, no markdown quotation marks.`;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
    });

    res.json({ rewrittenText: (response.text || text).replace(/^"/, "").replace(/"$/, "").trim() });
  } catch (error: any) {
    console.error("Gemini Rewrite Subtitle Error:", error);
    const cleanedErr = cleanGeminiErrorMessage(error);
    const fallbackText = `[Offline Mode] Style: ${style} - ${text}`;
    res.json({
      rewrittenText: fallbackText,
      isMock: true,
      error: cleanedErr
    });
  }
});

// 6. AI Sound Designer & Dynamic Background score prompt generator
app.post("/api/ai/suggest-bgm-prompt", async (req, res) => {
  const { videoTitle, videoCategory, subtitles } = req.body;

  try {
    const ai = getGeminiClient();
    const prompt = `You are a professional Hollywood music director and sound supervisor. Recommend an amazing instrumental electronic music score style, a specific synthesizer waveform (sine, square, triangle, or sawtooth), and a tempo in Beats-per-minute (BPM) based on the current scene details:
    
    - Video Scene: "${videoTitle || "Untitled"}"
    - Category: "${videoCategory || "General"}"
    - Subtitles & Dialogue Cues: ${JSON.stringify(subtitles || [])}
    
    Output a cinematic, mood-enhancing short caption (maximum 12 words) describing the soundscape suitable as an AI music synthesis prompt. Also output the best suitable synth playhead waveform and a tempo bpm (between 70 and 155).
    
    Return exactly a JSON object matching this structure:
    {
      "suggestedPrompt": "string describing background track",
      "suggestedBpm": number,
      "suggestedSynth": "sine" | "square" | "triangle" | "sawtooth"
    }`;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          required: ["suggestedPrompt", "suggestedBpm", "suggestedSynth"],
          properties: {
            suggestedPrompt: { type: Type.STRING, description: "Action/mood soundscape descriptions under 12 words." },
            suggestedBpm: { type: Type.INTEGER, description: "A balanced BPM integer, e.g. 115" },
            suggestedSynth: { type: Type.STRING, description: "Waveform category: sine, square, triangle, sawtooth." }
          }
        }
      }
    });

    const output = JSON.parse(response.text || "{}");
    res.json(output);
  } catch (error: any) {
    console.error("Gemini BGM Guidance Suggestion Error:", error);
    const cleanedErr = cleanGeminiErrorMessage(error);
    res.json({
      suggestedPrompt: "Dreamy cinematic space drone with a warm retro pulse",
      suggestedBpm: 95,
      suggestedSynth: "sine",
      isMock: true,
      error: cleanedErr
    });
  }
});

// 7. AI Automatic Subtitle/Caption Script Generator
app.post("/api/ai/generate-subtitles", async (req, res) => {
  const { videoTitle, videoCategory, videoDuration, userGuidance } = req.body;

  const duration = parseFloat(videoDuration) || 45;

  try {
    const ai = getGeminiClient();
    const prompt = `You are a professional video editor and screen transcriptionist. Automatically generate a sequence of well-timed, highly engaging subtitle/caption overlays for a video with the following metadata:
    
    - Video Title: "${videoTitle || "Untitled Scene"}"
    - Category: "${videoCategory || "Creative"}"
    - Video Duration: ${duration} seconds.
    - Custom Subtitle Style/Guidance: "${userGuidance || "Informative, continuous story"}"
    
    Requirements:
    1. Create a logical sequence of 4 to 8 timed subtitle cues that tell a cohesive and engaging story from start to end.
    2. Each subtitle must fit within the total duration of ${duration} seconds.
    3. Start times and end times must be numbers (in seconds) that make chronological sense. They must not overlap. e.g. Cue 1: [0.5s - 4.5s], Cue 2: [5.0s - 10.0s], and so on up to around ${duration - 1}s.
    4. Subtitle texts should be punchy, highly readable, and match the custom guidance style. Keep each subtitle under 80 characters.
    
    Return exactly a JSON object matching this structure:
    {
      "subtitles": [
        {
          "id": "string (unique code or index, e.g. sub1, sub2)",
          "text": "The spoken dialogue string",
          "start": number,
          "end": number
        }
      ]
    }`;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          required: ["subtitles"],
          properties: {
            subtitles: {
              type: Type.ARRAY,
              description: "Array of generated subtitle segments",
              items: {
                type: Type.OBJECT,
                required: ["id", "text", "start", "end"],
                properties: {
                  id: { type: Type.STRING, description: "Subtitle ID (e.g. sub1)" },
                  text: { type: Type.STRING, description: "Subtitled speech words" },
                  start: { type: Type.NUMBER, description: "Opening timestamp" },
                  end: { type: Type.NUMBER, description: "Closing timestamp" }
                }
              }
            }
          }
        }
      }
    });

    const output = JSON.parse(response.text || "{}");
    res.json(output);
  } catch (error: any) {
    console.error("Gemini Generate Subtitles Error:", error);
    const cleanedErr = cleanGeminiErrorMessage(error);
    
    // Sensible offline fallback
    const stepsCount = 5;
    const interval = duration / stepsCount;
    const fallbackSubs = [];
    const sentenceDrafts = [
      `Unlocking full creative vision for ${videoTitle || "this scenic clip"}`,
      "Synthesizing dynamic soundscapes and sound stems",
      "Calibrating active vocal waveforms and overdub channels",
      "Refining professional visual color grading presets",
      "Director cut initialized and render timeline is complete!"
    ];

    for (let i = 0; i < stepsCount; i++) {
      const sVal = i * interval + 0.5;
      const s = parseFloat(sVal.toFixed(1));
      const eVal = (i + 1) * interval - 0.5 > s ? (i + 1) * interval - 0.5 : (i + 1) * interval;
      const e = parseFloat(eVal.toFixed(1));
      fallbackSubs.push({
        id: `auto_${i + 1}`,
        text: sentenceDrafts[i % sentenceDrafts.length],
        start: s,
        end: e
      });
    }

    res.json({
      subtitles: fallbackSubs,
      isMock: true,
      error: cleanedErr
    });
  }
});

// Integrates Vite development server middleware OR serves static production distribution files
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`AI Video Editor backend listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
