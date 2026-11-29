export function getSupportedAudioMimeType() {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/aac',
  ];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return '';
}

/**
 * Gravação contínua de áudio (MediaRecorder) sem reinícios:
 * mantém pausas, silêncios e mudanças de raciocínio intactos e só encerra ao tocar em Parar.
 */
export class VoiceRecorder {
  constructor({ onTick, onLevel }) {
    this.onTick = onTick || (() => {});
    this.onLevel = onLevel || (() => {});
    this.mediaRecorder = null;
    this.stream = null;
    this.chunks = [];
    this.timerId = null;
    this.rafId = null;
    this.audioCtx = null;
    this.analyser = null;
    this.startedAt = 0;
    this.cancelled = false;
  }

  async start() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error(
        'Seu navegador não liberou o microfone. Abra o app em HTTPS (ou localhost) e tente novamente.'
      );
    }

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch (err) {
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        throw new Error(
          'Permissão do microfone negada. Toque no cadeado do navegador para liberar o microfone.'
        );
      }
      if (err?.name === 'NotFoundError') {
        throw new Error('Nenhum microfone foi encontrado neste aparelho.');
      }
      throw new Error('Não foi possível iniciar o microfone agora.');
    }

    const mimeType = getSupportedAudioMimeType();
    // 24 kbps é nítido para voz falada e deixa o envio super leve e rápido
    const options = { audioBitsPerSecond: 24000 };
    if (mimeType) options.mimeType = mimeType;

    this.chunks = [];
    this.cancelled = false;
    this.mediaRecorder = new MediaRecorder(this.stream, options);
    this.mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        this.chunks.push(e.data);
      }
    };

    this.startedAt = Date.now();
    this.mediaRecorder.start(250);
    this.startTimer();
    this.startMeter();
  }

  startTimer() {
    this.onTick(0);
    this.timerId = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - this.startedAt) / 1000);
      this.onTick(elapsed);
    }, 250);
  }

  startMeter() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx || !this.stream) return;
      this.audioCtx = new AudioCtx();
      const source = this.audioCtx.createMediaStreamSource(this.stream);
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 256;
      source.connect(this.analyser);

      const data = new Uint8Array(this.analyser.frequencyBinCount);
      const loop = () => {
        if (!this.analyser) return;
        this.analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
          const v = (data[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / data.length);
        const level = Math.min(1, rms * 4.5);
        this.onLevel(level);
        this.rafId = requestAnimationFrame(loop);
      };
      this.rafId = requestAnimationFrame(loop);
    } catch {
      // Medidor visual é opcional
    }
  }

  cleanup() {
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
      this.analyser = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    this.onLevel(0);
  }

  cancel() {
    this.cancelled = true;
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try {
        this.mediaRecorder.stop();
      } catch {}
    }
    this.cleanup();
  }

  stop() {
    return new Promise((resolve, reject) => {
      if (!this.mediaRecorder) {
        this.cleanup();
        reject(new Error('Nenhuma gravação em andamento.'));
        return;
      }

      const recorder = this.mediaRecorder;
      const elapsedSec = (Date.now() - this.startedAt) / 1000;

      recorder.onstop = () => {
        const mime = recorder.mimeType || getSupportedAudioMimeType() || 'audio/webm';
        const blob = new Blob(this.chunks, { type: mime });
        this.cleanup();
        this.mediaRecorder = null;

        if (this.cancelled) {
          resolve(null);
          return;
        }
        if (elapsedSec < 0.7 || blob.size < 500) {
          reject(new Error('O áudio ficou muito curto. Tente falar por pelo menos 1 segundo.'));
          return;
        }
        resolve({ blob, mimeType: mime, durationSec: Math.round(elapsedSec) });
      };

      recorder.onerror = () => {
        this.cleanup();
        reject(new Error('Ocorreu um erro durante a gravação do áudio.'));
      };

      try {
        recorder.stop();
      } catch (err) {
        this.cleanup();
        reject(err);
      }
    });
  }
}
