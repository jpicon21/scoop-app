// Makes the share video. Where the browser can encode video itself (WebCodecs: current Safari, Chrome, Edge), every
// frame is drawn and encoded as fast as the device goes and written to an MP4 (mp4-muxer), so a 7.5 s video takes a
// second or two. Elsewhere, and on a device too slow to draw it faster than real time, it plays in real time on the
// canvas and MediaRecorder captures it: MP4 where that browser can make one, else WebM, which plays and saves but
// Instagram and TikTok turn away.
import { loadFonts, type VideoData } from './pages';
import { DURATION, createScene } from './scene';

/** Full HD, upright: what Stories, TikTok and Snapchat show at. */
export const SIZE = { w: 1080, h: 1920 };
export interface Clip { file: File; url: string; mp4: boolean }

const TYPES = ['video/mp4;codecs=avc1.42E028', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
/** The best format this browser records, or null when it can't record a canvas at all. */
export function recordingType(): string | null {
  if (typeof MediaRecorder === 'undefined' || !('captureStream' in HTMLCanvasElement.prototype)) return null;
  return TYPES.find((t) => MediaRecorder.isTypeSupported(t)) ?? null;
}

const FPS = 30, BITRATE = 12_000_000;
/** Frames drawn before deciding whether this device is fast enough for the fast path. */
const TRIAL = 15;
/** H.264 at 1080×1920 needs level 4; Baseline first (plays everywhere), then Main and High. */
const CODECS = ['avc1.420028', 'avc1.4d0028', 'avc1.640028'];

/** The encoder settings this browser accepts for the fast path, or null (then the real-time recorder is used). */
async function encoderConfig(): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') return null;
  for (const codec of CODECS) {
    const config: VideoEncoderConfig = { codec, width: SIZE.w, height: SIZE.h, bitrate: BITRATE, framerate: FPS };
    try { if ((await VideoEncoder.isConfigSupported(config)).supported) return config; } catch { /* try the next */ }
  }
  return null;
}

type Scene = ReturnType<typeof createScene>;

/** Draws and encodes every frame as fast as the device goes. Null if stopped; throws if the encoder fails. */
async function renderFast(canvas: HTMLCanvasElement, scene: Scene, config: VideoEncoderConfig, signal: AbortSignal, onProgress?: (k: number) => void): Promise<Clip | null> {
  const { Muxer, ArrayBufferTarget } = await import('mp4-muxer');
  const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: 'avc', width: SIZE.w, height: SIZE.h, frameRate: FPS }, fastStart: 'in-memory' });
  let failed: Error | null = null;
  const encoder = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => { failed = e; } });
  encoder.configure(config);
  try {
    const frames = Math.round(DURATION * FPS) + 5; // a beat on the last frame, so it isn't cut short
    let t0 = 0;
    for (let i = 0; i < frames; i++) {
      if (signal.aborted) return null;
      if (failed) throw failed;
      // A device that can't keep up with real time (no graphics card: every frame is drawn in software) would take
      // longer this way than recording it as it plays, which just skips frames. Checked once, half a second in,
      // timed from the second frame (the first also compiles the shaders).
      if (i === 1) t0 = performance.now();
      if (i === TRIAL + 1 && performance.now() - t0 > (TRIAL / FPS) * 1000) throw new Error('too slow to render ahead of real time');
      scene.frame(Math.min(i / FPS, DURATION));
      const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
      encoder.encode(frame, { keyFrame: i % FPS === 0 });
      frame.close();
      onProgress?.((i + 1) / frames);
      // let the encoder catch up, and the page draw its progress
      if (encoder.encodeQueueSize > 4 || i % 8 === 7) await new Promise((r) => setTimeout(r));
      while (encoder.encodeQueueSize > 8 && !failed && !signal.aborted) await new Promise((r) => setTimeout(r, 4));
    }
    await encoder.flush();
    if (failed) throw failed;
    if (signal.aborted) return null;
    muxer.finalize();
    const file = new File([muxer.target.buffer], 'daily-scoop.mp4', { type: 'video/mp4' });
    return { file, url: URL.createObjectURL(file), mp4: true };
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
}

/** Whether this browser can make the video at all (either way). */
export function canMakeVideo(): boolean {
  return typeof VideoEncoder !== 'undefined' || recordingType() != null;
}

/**
 * Plays the video on `canvas`. With `record`, resolves to the clip once it has played through; without, loops
 * until `signal` aborts (a preview) and resolves to null.
 */
export async function play(canvas: HTMLCanvasElement, data: VideoData, opts: { record: boolean; signal: AbortSignal; onProgress?: (k: number) => void }): Promise<Clip | null> {
  canvas.width = SIZE.w; canvas.height = SIZE.h;
  await loadFonts();
  // Closed (or, in development, React's second mount) while the fonts loaded: a scene made now would be disposed
  // at once, and disposing it takes the canvas's WebGL context with it, breaking the scene that replaced it.
  if (opts.signal.aborted) return null;
  const config = opts.record ? await encoderConfig() : null;
  if (opts.signal.aborted) return null;
  const scene = createScene(canvas, data);
  if (config) {
    try {
      const clip = await renderFast(canvas, scene, config, opts.signal, opts.onProgress);
      if (clip || opts.signal.aborted) { scene.dispose(); return clip; }
    } catch { /* the encoder gave up: record it in real time instead */ }
    opts.onProgress?.(0);
  }
  const type = opts.record ? recordingType() : null;
  if (opts.record && !type) { scene.dispose(); throw new Error('This browser cannot record video.'); }

  let recorder: MediaRecorder | null = null;
  const chunks: Blob[] = [];
  if (type) {
    recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: type, videoBitsPerSecond: BITRATE });
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  }
  scene.frame(0);
  recorder?.start();

  try {
    await new Promise<void>((done) => {
      const t0 = performance.now();
      const tick = () => {
        if (opts.signal.aborted) return done();
        const t = (performance.now() - t0) / 1000;
        if (opts.record) {
          scene.frame(Math.min(t, DURATION));
          opts.onProgress?.(Math.min(1, t / DURATION));
          if (t >= DURATION + 0.15) return done(); // a beat on the last frame, so it isn't cut short
        } else {
          scene.frame(t % (DURATION + 1.2)); // hold the end a moment, then again
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    if (!recorder || opts.signal.aborted) { if (recorder && recorder.state !== 'inactive') recorder.stop(); return null; }
    const stopped = new Promise<void>((r) => { recorder!.onstop = () => r(); });
    recorder.stop();
    await stopped;
    const mp4 = type!.startsWith('video/mp4');
    const file = new File(chunks, `daily-scoop.${mp4 ? 'mp4' : 'webm'}`, { type: mp4 ? 'video/mp4' : 'video/webm' });
    if (!file.size) throw new Error("This browser couldn't make the video."); // never hand over an empty file
    return { file, url: URL.createObjectURL(file), mp4 };
  } finally {
    scene.dispose();
  }
}
