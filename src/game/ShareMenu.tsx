// One Share for the day: asks which to send, the video (for Stories, TikTok, Snapchat) or the text (for messages).
// A website can't see which app the player picks in the phone's share sheet, so the choice is made here first.
import { useEffect, useRef, useState } from 'react';
import { shareText } from '../lib/share';

export function ShareMenu({ text, onVideo, onClose }: { text: string; onVideo: () => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [status, setStatus] = useState<string | null>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);

  const sendText = async () => {
    const r = await shareText(text);
    if (r === 'cancelled') return;
    if (r === 'shared') return dialog.current?.close();
    setStatus(r === 'copied' ? 'Copied to the clipboard' : "Couldn't copy it");
    if (r === 'copied') setTimeout(() => dialog.current?.close(), 900);
  };

  const choice = 'grid w-full cursor-pointer gap-0.5 rounded-[2px] border-[1.5px] border-ink bg-transparent px-3 py-2.5 text-left text-ink hover:bg-ink hover:text-paper';
  return (
    <dialog ref={dialog} onClose={onClose} aria-label="Share today's edition"
      onClick={(e) => { if (e.target === dialog.current) dialog.current?.close(); }}
      className="m-auto w-[min(92vw,320px)] border border-ink bg-paper p-3 text-ink backdrop:bg-ink/60">
      <div className="grid gap-2">
        <div className="flex items-start justify-between gap-2">
          <p className="m-0 font-serif text-[17px] font-bold">Share today's edition</p>
          <button type="button" aria-label="Close" onClick={() => dialog.current?.close()}
            className="-mt-1.5 -mr-1.5 grid size-8 shrink-0 cursor-pointer place-items-center border-0 bg-transparent p-0 font-sans text-[22px] leading-none text-ink hover:text-press">×</button>
        </div>
        <button type="button" className={choice} onClick={onVideo}>
          <b className="font-sans text-[15px]">🎬 Video</b>
          <span className="font-sans text-[12.5px] opacity-75">For Stories, TikTok and Snapchat</span>
        </button>
        <button type="button" className={choice} onClick={sendText}>
          <b className="font-sans text-[15px]">💬 Text</b>
          <span className="font-sans text-[12.5px] opacity-75">For messages and group chats</span>
        </button>
        {status && <span role="status" className="font-sans text-[12.5px] font-semibold">{status}</span>}
      </div>
    </dialog>
  );
}
