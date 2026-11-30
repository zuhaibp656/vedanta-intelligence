/**
 * micCapture.ts — 16 kHz 16-bit linear PCM microphone capture via AudioWorklet.
 * Includes ambient industrial noise gate while Vedanta Intelligence (VI) is speaking
 * so machinery hum never causes false barge-in, while human speech interrupts instantly.
 */
import workletUrl from './pcm-worklet.js?url';

export type PcmChunkCallback = (buf: ArrayBuffer) => void;

export interface MicStartOptions {
  shouldSuppressAmbient?: () => boolean;
}

export class MicCapture {
  private audioCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private muteGain: GainNode | null = null;
  private active = false;
  private enabled = false;
  private onChunkCallback: PcmChunkCallback | null = null;
  private shouldSuppressAmbient: (() => boolean) | null = null;
  private hotSpeechFrames = 0;

  private computeRms(buf: ArrayBuffer): number {
    const view = new Int16Array(buf);
    if (!view.length) return 0;
    let sumSq = 0;
    for (let i = 0; i < view.length; i += 2) {
      const norm = view[i] / 32768;
      sumSq += norm * norm;
    }
    return Math.sqrt(sumSq / Math.ceil(view.length / 2));
  }

  public async start(onChunk: PcmChunkCallback, opts?: MicStartOptions): Promise<void> {
    this.onChunkCallback = onChunk;
    this.shouldSuppressAmbient = opts?.shouldSuppressAmbient || null;
    this.hotSpeechFrames = 0;
    if (this.active) {
      this.enable(true);
      return;
    }

    try {
      this.mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audioCtx = new AudioCtx();
      if (this.audioCtx.state === 'suspended') {
        await this.audioCtx.resume();
      }

      await this.audioCtx.audioWorklet.addModule(workletUrl);

      this.source = this.audioCtx.createMediaStreamSource(this.mediaStream);
      this.workletNode = new AudioWorkletNode(this.audioCtx, 'pcm-worklet');

      this.workletNode.port.onmessage = (event: MessageEvent) => {
        if (!this.enabled || !this.onChunkCallback) return;
        if (event.data instanceof ArrayBuffer) {
          if (this.shouldSuppressAmbient && this.shouldSuppressAmbient()) {
            const rms = this.computeRms(event.data);
            if (rms >= 0.025) {
              this.hotSpeechFrames += 1;
            } else {
              this.hotSpeechFrames = Math.max(0, this.hotSpeechFrames - 1);
            }
            if (this.hotSpeechFrames < 2) {
              return;
            }
          } else {
            this.hotSpeechFrames = 0;
          }
          this.onChunkCallback(event.data);
        }
      };

      this.muteGain = this.audioCtx.createGain();
      this.muteGain.gain.value = 0;
      this.source.connect(this.workletNode);
      this.workletNode.connect(this.muteGain);
      this.muteGain.connect(this.audioCtx.destination);

      this.active = true;
      this.enable(true);
    } catch (err) {
      this.stop();
      throw err;
    }
  }

  public enable(on: boolean): void {
    this.enabled = !!on;
    if (this.workletNode) {
      this.workletNode.port.postMessage({ enabled: this.enabled });
    }
    if (this.audioCtx && this.enabled && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
  }

  public stop(): void {
    this.active = false;
    this.enabled = false;
    this.onChunkCallback = null;

    if (this.workletNode) {
      try {
        this.workletNode.port.postMessage({ enabled: false });
        this.workletNode.disconnect();
      } catch {}
      this.workletNode = null;
    }
    if (this.muteGain) {
      try {
        this.muteGain.disconnect();
      } catch {}
      this.muteGain = null;
    }
    if (this.source) {
      try {
        this.source.disconnect();
      } catch {}
      this.source = null;
    }
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((track) => track.stop());
      this.mediaStream = null;
    }
    if (this.audioCtx && this.audioCtx.state !== 'closed') {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
  }

  public isCapturing(): boolean {
    return this.active;
  }
}

export const micCapture = new MicCapture();
