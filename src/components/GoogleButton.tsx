// "Sign in with Google" via Google Identity Services. The script loads only when a button is shown,
// and the button only renders when the Worker has a GOOGLE_CLIENT_ID configured.
import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { configQuery } from '../lib/api';

interface Gsi {
  accounts: { id: {
    initialize(o: { client_id: string; callback: (r: { credential: string }) => void; ux_mode?: 'popup'; use_fedcm_for_prompt?: boolean }): void;
    renderButton(el: HTMLElement, o: Record<string, unknown>): void;
  } };
}
declare global { interface Window { google?: Gsi } }

let loading: Promise<Gsi> | null = null;
function loadGsi(): Promise<Gsi> {
  if (window.google?.accounts) return Promise.resolve(window.google);
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => (window.google ? resolve(window.google) : reject(new Error('Google sign-in failed to load')));
    s.onerror = () => { loading = null; reject(new Error('Google sign-in failed to load')); };
    document.head.append(s);
  });
  return loading;
}

export function useGoogleEnabled() {
  const { data } = useQuery(configQuery);
  return data?.googleClientId ?? null;
}

export function GoogleButton({ onCredential, text = 'signin_with' }: {
  onCredential: (credential: string) => void;
  text?: 'signin_with' | 'continue_with' | 'signup_with';
}) {
  const clientId = useGoogleEnabled();
  const el = useRef<HTMLDivElement>(null);
  const cb = useRef(onCredential);
  cb.current = onCredential;

  useEffect(() => {
    if (!clientId) return;
    let live = true;
    loadGsi().then((g) => {
      if (!live || !el.current) return;
      g.accounts.id.initialize({ client_id: clientId, callback: (r) => cb.current(r.credential), ux_mode: 'popup' });
      g.accounts.id.renderButton(el.current, { theme: 'outline', size: 'large', shape: 'rectangular', text, width: Math.min(320, el.current.clientWidth || 320) });
    }).catch(() => { /* blocked by an extension or offline: the button just doesn't appear */ });
    return () => { live = false; };
  }, [clientId, text]);

  if (!clientId) return null;
  return <div ref={el} className="min-h-11 w-full max-w-80" />;
}
