import { PresetVideo } from "./types";

export const PRESET_VIDEOS: PresetVideo[] = [
  {
    id: "tech-vlog",
    title: "AI Neural Core Launch Vlog",
    category: "Tech & Sci-Fi",
    duration: 30,
    videoUrl: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4",
    defaultMusicPrompt: "Fast techno industrial synth beat with glitchy drums and heavy arpeggiator",
    defaultMusicBPM: 125,
    subtitles: [
      {
        id: "t1",
        text: "Welcome back! Today we are unboxing the neural core implant prototype.",
        start: 0.5,
        end: 4.5,
      },
      {
        id: "t2",
        text: "The chassis light turns on, pulsing with warm cybernetic neon lines.",
        start: 5.5,
        end: 10.0,
      },
      {
        id: "t3",
        text: "Our AI systems are now fully initialized inside the primary server core.",
        start: 11.5,
        end: 16.5,
      },
      {
        id: "t4",
        text: "Let's execute a real-time voice-sync overlay and test our sub-bass response!",
        start: 18.0,
        end: 24.5,
      },
      {
        id: "t5",
        text: "Stay tuned for more neural hacks. Signing off from the silicon valley grid.",
        start: 25.5,
        end: 29.5,
      },
    ],
  },
  {
    id: "culinary-vlog",
    title: "The Rustic Stone Oven - Organic Honey Bread",
    category: "Culinary & Lifestyle",
    duration: 35,
    videoUrl: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4",
    defaultMusicPrompt: "Warm lofi acoustic guitar chords with organic vinyl crackle and soft piano keys",
    defaultMusicBPM: 82,
    subtitles: [
      {
        id: "c1",
        text: "First, let's sift the stone-ground wheat flour into our seasoned copper bowl.",
        start: 1.0,
        end: 5.5,
      },
      {
        id: "c2",
        text: "Drizzle with local wildflower honey and fold with slow, intentional sweeps.",
        start: 6.5,
        end: 11.5,
      },
      {
        id: "c3",
        text: "The golden crust has risen beautifully inside the warm pre-heated brick kiln.",
        start: 13.0,
        end: 18.5,
      },
      {
        id: "c4",
        text: "Listen to that crunch—crisp on the outside, light and comforting within.",
        start: 20.0,
        end: 25.5,
      },
      {
        id: "c5",
        text: "Warm bread, honey, and quiet moments. The ultimate weekend slow culinary ritual.",
        start: 27.0,
        end: 34.0,
      },
    ],
  },
  {
    id: "nature-drone",
    title: "Alpine Sanctuary - Serene Peak Retreat",
    category: "Travel & Nature",
    duration: 40,
    videoUrl: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/SubaruOutbackOnStreetAndDirt.mp4",
    defaultMusicPrompt: "Spacious healing ambient soundscapes with ethereal drone pads and crystalline harp",
    defaultMusicBPM: 65,
    subtitles: [
      {
        id: "n1",
        text: "Breathe in deeply as our camera ascends softly above the misty evergreen valley.",
        start: 1.0,
        end: 7.0,
      },
      {
        id: "n2",
        text: "Sunlight slowly pierces through the snowpeaks, reflecting off mirror-like lakes.",
        start: 8.5,
        end: 15.0,
      },
      {
        id: "n3",
        text: "No paved roads, no static city noise. Just the ancient quiet whispering in the winds.",
        start: 16.5,
        end: 24.5,
      },
      {
        id: "n4",
        text: "Find your inner silence here, completely synchronized with the glacial flow.",
        start: 26.0,
        end: 33.0,
      },
      {
        id: "n5",
        text: "Let go of the digital weight and exist in the vast mountain grandeur.",
        start: 34.5,
        end: 39.0,
      },
    ],
  },
];
