/**
 * liveClient.ts — Real-Time Bidirectional Gemini Live WebSocket Client for Vedanta Intelligence (VI).
 *  - Continuous 16 kHz PCM16 mic audio upstream + 24 kHz natural human neural voice downstream
 *  - Optional 1 FPS Live Camera Video streaming (toggled by user to control video token consumption)
 *  - Instant barge-in, live input & output captions, and live proposed_ticket staging
 */
import { audioPlayer } from './audioPlayer';
import { micCapture } from './micCapture';

export type LiveConnStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'resumed' | 'error';
export type LiveVoiceState = 'idle' | 'listening' | 'thinking' | 'speaking';

export interface LiveCallbacks {
  onStatus?: (status: LiveConnStatus, info?: { model?: string; message?: string }) => void;
  onVoiceState?: (v: LiveVoiceState) => void;
  onInputTranscript?: (delta: string) => void;
  onCaptionDelta?: (delta: string) => void;
  onTurnComplete?: (ev: { user_text: string; agent_text: string; language: string }) => void;
  onLanguageUpdate?: (language: string) => void;
  onProposedTicket?: (proposed: any) => void;
  onVisualBundle?: (bundle: any) => void;
  onInterrupted?: () => void;
  onError?: (message: string) => void;
  onVideoStreamChange?: (stream: MediaStream | null) => void;
}

export class VedantaLiveClient {
  private ws: WebSocket | null = null;
  private status: LiveConnStatus = 'disconnected';
  private voiceState: LiveVoiceState = 'idle';
  private cb: LiveCallbacks = {};
  private videoStream: MediaStream | null = null;
  private videoEl: HTMLVideoElement | null = null;
  private canvasEl: HTMLCanvasElement | null = null;
  private videoInterval: number | null = null;
  private activeSessionId = '';
  private authToken = '';

  public setCallbacks(cb: LiveCallbacks): void {
    this.cb = cb;
  }

  public getStatus(): LiveConnStatus {
    return this.status;
  }

  public isConnected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  public isVideoActive(): boolean {
    return this.videoStream !== null;
  }

  private setStatus(s: LiveConnStatus, info?: { model?: string; message?: string }): void {
    this.status = s;
    this.cb.onStatus?.(s, info);
  }

  private setVoiceState(v: LiveVoiceState): void {
    this.voiceState = v;
    this.cb.onVoiceState?.(v);
  }

  public async startLiveSession(sessionId: string, token: string): Promise<void> {
    this.activeSessionId = sessionId;
    this.authToken = token;
    audioPlayer.initContext();

    // Start mic capture immediately so browser gesture grants AudioContext + mic permission
    await micCapture.start(
      (chunk: ArrayBuffer) => {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(chunk);
        }
      },
      { shouldSuppressAmbient: () => audioPlayer.getIsPlaying() || this.voiceState === 'speaking' },
    );

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const params = new URLSearchParams();
    if (sessionId) params.set('session_id', sessionId);
    if (token) params.set('token', token);
    const url = `${proto}//${window.location.host}/ws/live?${params.toString()}`;

    this.setStatus('connecting');
    this.setVoiceState('listening');

    const sock = new WebSocket(url);
    sock.binaryType = 'arraybuffer';
    this.ws = sock;

    sock.onmessage = (ev: MessageEvent) => {
      if (this.ws !== sock) return;
      if (ev.data instanceof ArrayBuffer) {
        audioPlayer.playPcmChunk(ev.data);
        return;
      }
      try {
        const msg = JSON.parse(ev.data);
        this.handleJson(msg);
      } catch {}
    };

    sock.onclose = () => {
      if (this.ws !== sock) return;
      this.ws = null;
      micCapture.stop();
      this.stopLiveVideo();
      audioPlayer.interrupt();
      this.setStatus('disconnected');
      this.setVoiceState('idle');
    };

    sock.onerror = () => {
      if (this.ws !== sock) return;
      this.cb.onError?.('Live connection error — please try again.');
    };
  }

  private handleJson(msg: Record<string, any>): void {
    switch (msg.type) {
      case 'status':
        this.setStatus(msg.status as LiveConnStatus, { model: msg.model, message: msg.message });
        break;
      case 'voice_state':
        this.setVoiceState(msg.state as LiveVoiceState);
        break;
      case 'input_transcript':
        this.cb.onInputTranscript?.(msg.text || '');
        break;
      case 'caption_delta':
        this.cb.onCaptionDelta?.(msg.text || '');
        break;
      case 'turn_complete':
        this.cb.onTurnComplete?.({
          user_text: msg.user_text || '',
          agent_text: msg.agent_text || '',
          language: msg.language || 'English',
        });
        break;
      case 'language_update':
        if (msg.language) this.cb.onLanguageUpdate?.(msg.language);
        break;
      case 'proposed_ticket':
        if (msg.proposed_ticket) this.cb.onProposedTicket?.(msg.proposed_ticket);
        break;
      case 'visual_bundle':
        if (msg.bundle) this.cb.onVisualBundle?.(msg.bundle);
        break;
      case 'interrupted':
        audioPlayer.interrupt();
        this.cb.onInterrupted?.();
        break;
      case 'error':
        this.cb.onError?.(msg.message || 'Live voice error');
        break;
    }
  }

  public async toggleLiveVideo(enable: boolean): Promise<boolean> {
    if (!enable) {
      this.stopLiveVideo();
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'video_toggle', enabled: false }));
      }
      return false;
    }
    if (this.videoStream) return true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      this.videoStream = stream;
      const vid = document.createElement('video');
      vid.srcObject = stream;
      vid.muted = true;
      vid.playsInline = true;
      await vid.play().catch(() => {});
      this.videoEl = vid;
      this.canvasEl = document.createElement('canvas');

      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'video_toggle', enabled: true }));
      }
      this.cb.onVideoStreamChange?.(stream);

      // Stream 1 FPS JPEG frame to Gemini Live (cost-controlled video token rate)
      window.setTimeout(() => this.captureAndSendVideoFrame(), 250);
      this.videoInterval = window.setInterval(() => {
        this.captureAndSendVideoFrame();
      }, 1000);
      return true;
    } catch {
      this.stopLiveVideo();
      this.cb.onError?.('Camera unavailable or permission denied.');
      return false;
    }
  }

  private captureAndSendVideoFrame(): void {
    if (!this.videoStream || !this.videoEl || !this.canvasEl) return;
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const vw = this.videoEl.videoWidth;
    const vh = this.videoEl.videoHeight;
    if (!vw || !vh) return;
    const maxW = 640;
    const scale = Math.min(1, maxW / vw);
    const cw = Math.max(1, Math.round(vw * scale));
    const ch = Math.max(1, Math.round(vh * scale));
    this.canvasEl.width = cw;
    this.canvasEl.height = ch;
    const ctx = this.canvasEl.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(this.videoEl, 0, 0, cw, ch);
    const dataUrl = this.canvasEl.toDataURL('image/jpeg', 0.65);
    const b64 = dataUrl.split(',')[1] || '';
    if (b64) {
      this.ws.send(JSON.stringify({ type: 'video_frame', jpeg_b64: b64 }));
    }
  }

  public setLanguage(language: string): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'set_language', language }));
    }
  }

  public stopLiveVideo(): void {
    if (this.videoInterval !== null) {
      window.clearInterval(this.videoInterval);
      this.videoInterval = null;
    }
    if (this.videoStream) {
      this.videoStream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      this.videoStream = null;
    }
    if (this.videoEl) {
      this.videoEl.srcObject = null;
      this.videoEl = null;
    }
    this.canvasEl = null;
    this.cb.onVideoStreamChange?.(null);
  }

  public interrupt(): void {
    audioPlayer.interrupt();
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'interrupt' }));
    }
  }

  public stopLiveSession(): void {
    this.stopLiveVideo();
    micCapture.stop();
    audioPlayer.interrupt();
    if (this.ws) {
      try {
        this.ws.close();
      } catch {}
      this.ws = null;
    }
    this.setStatus('disconnected');
    this.setVoiceState('idle');
  }
}

export const vedantaLiveClient = new VedantaLiveClient();
