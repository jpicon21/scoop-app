// The share video's dialog: makes the video out of sight behind a progress bar, shows it when it's ready, then Share or Save. Loaded only when
// a player asks for a video, so the 3D library isn't part of the app's first load.
import { useEffect, useRef, useState } from 'react';
import { Button } from '../components/ui';
import type { VideoData } from './pages';
import { canMakeVideo, play, type Clip } from './record';

export default function VideoDialog({ data, text, onClose }: { data: VideoData; text: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  const [clip, setClip] = useState<Clip | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const canRecord = canMakeVideo();

  useEffect(() => { dialog.current?.showModal(); }, []);
  // Record once on opening; where the browser can't record, just play it.
  useEffect(() => {
    const stop = new AbortController();
    let made: Clip | null = null;
    play(canvas.current!, data, { record: canRecord, signal: stop.signal, onProgress: setProgress })
      .then((c) => {
        if (!c) return;
        made = c;
        if (stop.signal.aborted) URL.revokeObjectURL(c.url); else setClip(c);
      })
      .catch((e) => { if (!stop.signal.aborted) setError(String((e as Error).message ?? e)); });
    return () => { stop.abort(); if (made) URL.revokeObjectURL(made.url); };
  }, [data, canRecord]);

  const save = () => {
    if (!clip) return;
    const a = document.createElement('a');
    a.href = clip.url; a.download = clip.file.name;
    a.click();
    setNote('Saved');
  };
  const share = async () => {
    if (!clip) return;
    if (navigator.canShare?.({ files: [clip.file] })) {
      try { await navigator.share({ files: [clip.file], text }); return; } catch (e) {
        if ((e as Error).name === 'AbortError') return;
      }
    }
    save();
  };

  return (
    <dialog ref={dialog} onClose={onClose} aria-label="Share video"
      className="m-auto w-[min(92vw,360px)] border border-ink bg-paper p-3 text-ink backdrop:bg-ink/60">
      <div className="grid gap-3">
        <div className="relative mx-auto aspect-[9/16] w-full max-h-[62vh] max-w-[calc(62vh*9/16)] overflow-hidden border border-ink bg-bg">
          {/* the video is made out of sight (the canvas is drawn on, never shown); a progress bar until it's ready, then the clip, looping */}
          <canvas ref={canvas} aria-hidden className="pointer-events-none absolute inset-0 size-full opacity-0" />
          {clip ? <video src={clip.url} className="absolute inset-0 size-full" autoPlay loop muted playsInline />
            : !error && canRecord && (
              <div role="status" className="absolute inset-0 grid place-content-center justify-items-center gap-3 px-6 text-center">
                <p className="m-0 font-display text-[22px] leading-tight font-black">Printing your edition…</p>
                <div className="h-1.5 w-40 overflow-hidden border border-ink bg-paper" aria-hidden>
                  <div className="h-full bg-press" style={{ width: `${Math.round(progress * 100)}%` }} />
                </div>
                <p className="m-0 font-sans text-[12px] text-mute tabular-nums">{Math.round(progress * 100)}%</p>
              </div>
            )}
        </div>
        {error ? <p role="alert" className="m-0 font-sans text-sm text-press">{error}</p>
          : !canRecord ? <p className="m-0 font-sans text-sm text-mute">This browser can't save the video. Open The Daily Scoop in Safari or Chrome to share it.</p>
          : clip && !clip.mp4 ? <p className="m-0 font-sans text-sm text-mute">Saved as WebM here. Instagram and TikTok need MP4: make it on an iPhone or in a current Chrome.</p>
          : null}
        <div className="flex gap-2">
          <Button tone="primary" className="flex-1" disabled={!clip} onClick={share}>Share video</Button>
          <Button disabled={!clip} onClick={save}>{note ?? 'Save'}</Button>
          <Button onClick={() => dialog.current?.close()}>Close</Button>
        </div>
      </div>
    </dialog>
  );
}
