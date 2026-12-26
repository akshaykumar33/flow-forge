'use client';

import { toast } from 'sonner';
import { useCallback, useEffect, useRef, useState } from 'react';
import { MAX_FILE_BYTES, openDocument } from './document';
import { loadWorkspace, saveWorkspace } from './storage';
import { useEditor } from './store';

export type SaveStatus = 'saved' | 'unsaved' | 'unavailable';

const SAVE_DELAY_MS = 400;

/** Local storage, or undefined where the browser blocks it (reading the property can throw). */
function browserStorage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

/**
 * Restores the last session, then keeps it saved in this browser only. Returns whether the
 * latest work is stored, so the toolbar can tell the truth about it.
 */
export function useAutosave(): SaveStatus {
  const [status, setStatus] = useState<SaveStatus>('saved');

  useEffect(() => {
    const store = browserStorage();
    const saved = store && loadWorkspace(store);
    if (saved) useEditor.getState().restore(saved);
    // Runs after hydration, because the page is pre-rendered without a window.
    if (!saved?.theme && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      useEditor.getState().setTheme('ember');
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    const save = () => {
      clearTimeout(timer);
      timer = undefined;
      const { title, source, theme, icons, look, moving, decisions } = useEditor.getState();
      const ok =
        store !== undefined &&
        saveWorkspace(store, { title, source, theme, icons, look, moving, decisions });
      setStatus(ok ? 'saved' : 'unavailable');
    };
    const unsubscribe = useEditor.subscribe((now, before) => {
      if (
        now.title === before.title &&
        now.source === before.source &&
        now.theme === before.theme &&
        now.icons === before.icons &&
        now.look === before.look &&
        now.moving === before.moving &&
        now.decisions === before.decisions
      )
        return;
      setStatus('unsaved');
      clearTimeout(timer);
      timer = setTimeout(save, SAVE_DELAY_MS);
    });
    // Closing the tab within the delay must not lose the last keystrokes.
    const flush = () => timer !== undefined && save();
    window.addEventListener('pagehide', flush);
    return () => {
      flush();
      unsubscribe();
      window.removeEventListener('pagehide', flush);
    };
  }, []);

  return status;
}

export function useOpenFile(): (file: File) => Promise<void> {
  const latest = useRef(0);
  return useCallback(async (file: File) => {
    const request = ++latest.current;
    const { openSource } = useEditor.getState();
    if (file.size > MAX_FILE_BYTES) {
      toast.error(`${file.name} is too large to open.`);
      return;
    }
    try {
      const text = await file.text();
      // A second file picked while this one was still loading wins.
      if (request !== latest.current) return;
      const result = openDocument(file.name, text);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      openSource(file.name.replace(/\.[^.]+$/, ''), result.source, result.accepted);
      if (result.note) toast(result.note);
    } catch {
      toast.error(`${file.name} could not be read.`);
    }
  }, []);
}
