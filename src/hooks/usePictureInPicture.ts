import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

const AUTO_PIP_KEY = 'cinescape:pip:auto';

type DocumentPictureInPictureApi = {
  requestWindow?: (options?: {
    width?: number;
    height?: number;
    disallowReturnToOpener?: boolean;
    preferInitialWindowPlacement?: boolean;
  }) => Promise<Window>;
  window?: Window | null;
};

const pipApi = () => (window as unknown as { documentPictureInPicture?: DocumentPictureInPictureApi }).documentPictureInPicture;

/**
 * Document Picture-in-Picture wrapper shared by the movie and TV players.
 * Keeps one window at a time, puts the iframe back in its exact slot, and
 * offers a one-click prompt when the player scrolls out of view.
 */
export const usePictureInPicture = (
  iframeRef: RefObject<HTMLIFrameElement | null>,
  containerRef: RefObject<HTMLDivElement | null>
) => {
  const [isPipActive, setIsPipActive] = useState(false);
  const [isPipSupported, setIsPipSupported] = useState(false);
  const [autoPip, setAutoPipState] = useState(false);
  const [showAutoPrompt, setShowAutoPrompt] = useState(false);
  const pipWindowRef = useRef<Window | null>(null);
  const activeRef = useRef(false);
  const slotRef = useRef<{ parent: Node; next: Node | null } | null>(null);

  useEffect(() => {
    setIsPipSupported(Boolean(pipApi()?.requestWindow));
    try {
      setAutoPipState(window.localStorage.getItem(AUTO_PIP_KEY) === '1');
    } catch {
      setAutoPipState(false);
    }
  }, []);

  const restoreIframe = useCallback(() => {
    const iframe = iframeRef.current;
    const slot = slotRef.current;
    if (iframe && slot) {
      iframe.style.cssText = '';
      if (slot.next && slot.next.parentNode === slot.parent) slot.parent.insertBefore(iframe, slot.next);
      else slot.parent.appendChild(iframe);
    }
    slotRef.current = null;
    pipWindowRef.current = null;
    activeRef.current = false;
    setIsPipActive(false);
    setShowAutoPrompt(false);
  }, [iframeRef]);

  const enterPip = useCallback(async () => {
    const api = pipApi();
    const iframe = iframeRef.current;
    if (!api?.requestWindow || !iframe || pipWindowRef.current) return false;
    const parent = iframe.parentNode;
    if (!parent) return false;
    const next = iframe.nextSibling;
    try {
      const pipWindow = await api.requestWindow({
        width: 480,
        height: 270,
        disallowReturnToOpener: false,
        preferInitialWindowPlacement: false,
      });
      slotRef.current = { parent, next };
      pipWindowRef.current = pipWindow;
      activeRef.current = true;
      pipWindow.document.title = 'Cinescape · PiP Player';
      pipWindow.document.documentElement.style.cssText = 'margin:0;padding:0;height:100%;background:#000;';
      pipWindow.document.body.style.cssText = 'margin:0;padding:0;height:100vh;width:100vw;overflow:hidden;background:#000;';
      iframe.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0;max-width:none;max-height:none;background:#000;';
      pipWindow.document.body.appendChild(iframe);
      // The browser fires pagehide when the user closes the floating window.
      pipWindow.addEventListener('pagehide', restoreIframe, { once: true });
      setIsPipActive(true);
      setShowAutoPrompt(false);
      return true;
    } catch {
      slotRef.current = null;
      pipWindowRef.current = null;
      activeRef.current = false;
      setIsPipActive(false);
      return false;
    }
  }, [iframeRef, restoreIframe]);

  const exitPip = useCallback(() => {
    const pipWindow = pipWindowRef.current;
    if (pipWindow && !pipWindow.closed) {
      try {
        pipWindow.close();
      } catch {
        // ignore: window already gone
      }
    }
    restoreIframe();
  }, [restoreIframe]);

  const togglePip = useCallback(() => {
    if (activeRef.current) exitPip();
    else void enterPip();
  }, [enterPip, exitPip]);

  const setAutoPip = useCallback((value: boolean) => {
    setAutoPipState(value);
    try {
      window.localStorage.setItem(AUTO_PIP_KEY, value ? '1' : '0');
    } catch {
      // ignore: storage unavailable
    }
    if (!value) setShowAutoPrompt(false);
  }, []);

  useEffect(() => {
    if (!autoPip || !isPipSupported) {
      setShowAutoPrompt(false);
      return;
    }
    const container = containerRef.current;
    if (!container) return;
    const observer = new IntersectionObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      if (activeRef.current) {
        setShowAutoPrompt(false);
        return;
      }
      if (entry.intersectionRatio < 0.25) setShowAutoPrompt(true);
      else if (entry.intersectionRatio > 0.55) setShowAutoPrompt(false);
    }, { threshold: [0, 0.25, 0.55, 1] });
    observer.observe(container);
    return () => observer.disconnect();
  }, [autoPip, isPipSupported, containerRef]);

  useEffect(() => () => {
    const pipWindow = pipWindowRef.current;
    if (pipWindow && !pipWindow.closed) {
      try {
        pipWindow.close();
      } catch {
        // ignore
      }
    }
    restoreIframe();
  }, [restoreIframe]);

  return {
    isPipActive,
    isPipSupported,
    autoPip,
    setAutoPip,
    showAutoPrompt,
    togglePip,
    enterPip,
    exitPip,
  };
};
