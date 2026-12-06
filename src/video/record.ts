// Records the share video: plays the scene in real time on a canvas and captures it with MediaRecorder.
// MP4 where the browser can make one (Safari, recent Chrome), which is what Instagram and TikTok take; WebM
// otherwise, which plays and saves but those apps turn away.
import { loadFonts, type VideoData } from './pages';
import { DURATION, createScene } from './scene';

export const SIZE = { w: 720, h: 1280 };
export interface Clip { file: File; url: string; mp4: boolean }

const TYPES = ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
/** The best format this browser records, or null when it can't record a canvas at all. */
export function recordingType(): string | null {
  if (typeof MediaRecorder === 'undefined' || !('captureStream' in HTMLCanvasElement.prototype)) return null;
  return TYPES.find((t) => MediaRecorder.isTypeSupported(t)) ?? null;
}

/**
 * Plays the video on `canvas`. With `record`, resolves to the clip once it has played through; without, loops
 * until `signal` aborts (a preview) and resolves to null.
 */
export async function play(canvas: HTMLCanvasElement, data: VideoData, opts: { record: boolean; signal: AbortSignal; onProgress?: (k: number) => void }): Promise<Clip | null> {
  canvas.width = SIZE.w; canvas.height = SIZE.h;
  await loadFonts();
  const scene = createScene(canvas, data);
  const type = opts.record ? recordingType() : null;
  if (opts.record && !type) { scene.dispose(); throw new Error('This browser cannot record video.'); }

  let recorder: MediaRecorder | null = null;
  const chunks: Blob[] = [];
  if (type) {
    recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: type, videoBitsPerSecond: 6_000_000 });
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
    return { file, url: URL.createObjectURL(file), mp4 };
  } finally {
    scene.dispose();
  }
}
