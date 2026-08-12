/**
 * DeepInfant V2 - Web Audio & Spectrogram Engine
 * Real-time STFT, Log-Mel Spectrogram Generator, & Acoustic Feature Extractor
 */

class AudioEngine {
    constructor() {
        this.audioCtx = null;
        this.analyser = null;
        this.microphoneStream = null;
        this.sourceNode = null;
        this.gainNode = null;

        this.isRunning = false;
        this.fftSize = 2048; // n_fft = 2048
        this.hopSize = 512;  // n_hop = 512
        this.nMels = 128;    // 128 mel frequency bins
        this.sampleRate = 16000;

        // Spectrogram Canvas history buffer
        this.spectrogramHistory = [];
        this.maxSpectrogramCols = 200;

        // Telemetry state
        this.telemetry = {
            pitchHz: 0,
            energyDb: -100,
            centroidHz: 0,
            pauseRatioPct: 0
        };

        // Callbacks
        this.onTelemetryUpdate = null;
        this.onFrameProcessed = null;
    }

    async init() {
        if (!this.audioCtx) {
            const AudioContextClass = window.AudioContext || window.webkitAudioContext;
            this.audioCtx = new AudioContextClass();
        }
        if (this.audioCtx.state === 'suspended') {
            await this.audioCtx.resume();
        }
    }

    async startMicrophone() {
        await this.init();
        this.stop(); // Stop any active stream

        try {
            this.microphoneStream = await navigator.mediaDevices.getUserMedia({
                audio: {
                    echoCancellation: true,
                    noiseSuppression: false,
                    autoGainControl: false
                }
            });

            this.sourceNode = this.audioCtx.createMediaStreamSource(this.microphoneStream);
            this.setupNodes();
            this.isRunning = true;
            this.processLoop();
            return true;
        } catch (err) {
            console.error('Microphone Access Error:', err);
            alert('Microphone access is required for live audio analysis: ' + err.message);
            return false;
        }
    }

    connectAudioNode(node) {
        this.stop();
        this.setupNodes();
        node.connect(this.gainNode);
        this.isRunning = true;
        this.processLoop();
    }

    setupNodes() {
        this.gainNode = this.audioCtx.createGain();
        this.gainNode.gain.value = 1.5;

        this.analyser = this.audioCtx.createAnalyser();
        this.analyser.fftSize = this.fftSize;
        this.analyser.smoothingTimeConstant = 0.4;

        if (this.sourceNode) {
            this.sourceNode.connect(this.gainNode);
        }
        this.gainNode.connect(this.analyser);
    }

    setGain(val) {
        if (this.gainNode) {
            this.gainNode.gain.value = parseFloat(val);
        }
    }

    stop() {
        this.isRunning = false;
        if (this.microphoneStream) {
            this.microphoneStream.getTracks().forEach(track => track.stop());
            this.microphoneStream = null;
        }
        if (this.sourceNode) {
            try { this.sourceNode.disconnect(); } catch (e) {}
            this.sourceNode = null;
        }
    }

    processLoop() {
        if (!this.isRunning || !this.analyser) return;

        const bufferLength = this.analyser.frequencyBinCount; // 1024
        const freqData = new Uint8Array(bufferLength);
        const timeData = new Float32Array(this.fftSize);

        this.analyser.getByteFrequencyData(freqData);
        this.analyser.getFloatTimeDomainData(timeData);

        // 1. Calculate Mel Spectrogram Column (128 bins)
        const melBins = this.computeLogMelColumn(freqData, bufferLength);
        this.spectrogramHistory.push(melBins);
        if (this.spectrogramHistory.length > this.maxSpectrogramCols) {
            this.spectrogramHistory.shift();
        }

        // 2. Acoustic Feature Telemetry
        this.telemetry.pitchHz = this.autoCorrelatePitch(timeData, this.audioCtx.sampleRate);
        this.telemetry.energyDb = this.calculateRmsDb(timeData);
        this.telemetry.centroidHz = this.calculateSpectralCentroid(freqData, this.audioCtx.sampleRate);
        this.telemetry.pauseRatioPct = this.telemetry.energyDb < -45 ? 85 : Math.max(5, 100 - (this.telemetry.energyDb + 45) * 2);

        if (this.onTelemetryUpdate) {
            this.onTelemetryUpdate(this.telemetry);
        }
        if (this.onFrameProcessed) {
            this.onFrameProcessed(melBins, timeData);
        }

        requestAnimationFrame(() => this.processLoop());
    }

    /**
     * Map 1024 FFT linear frequency bins to 128 Mel-scale bins
     */
    computeLogMelColumn(freqData, bufferLength) {
        const melColumn = new Float32Array(this.nMels);
        const sr = this.audioCtx ? this.audioCtx.sampleRate : 16000;
        const maxFreq = sr / 2;

        const hzToMel = (hz) => 2595 * Math.log10(1 + hz / 700);
        const melToHz = (mel) => 700 * (Math.pow(10, mel / 2595) - 1);

        const maxMel = hzToMel(maxFreq);
        const melStep = maxMel / (this.nMels + 1);

        for (let i = 0; i < this.nMels; i++) {
            const startHz = melToHz(i * melStep);
            const endHz = melToHz((i + 2) * melStep);

            const startBin = Math.floor((startHz / maxFreq) * bufferLength);
            const endBin = Math.min(bufferLength - 1, Math.ceil((endHz / maxFreq) * bufferLength));

            let sum = 0;
            let count = 0;
            for (let b = startBin; b <= endBin; b++) {
                sum += freqData[b];
                count++;
            }
            const avgPower = count > 0 ? sum / count : 0;
            // Log-Mel scaling (S' = log(S + eps))
            melColumn[i] = Math.log(avgPower + 1) / Math.log(256);
        }
        return melColumn;
    }

    /**
     * Autocorrelation Pitch Detection for Fundamental Frequency F0
     */
    autoCorrelatePitch(buf, sampleRate) {
        let SIZE = buf.length;
        let rms = 0;
        for (let i = 0; i < SIZE; i++) {
            rms += buf[i] * buf[i];
        }
        rms = Math.sqrt(rms / SIZE);
        if (rms < 0.01) return 0; // Too quiet

        let r1 = 0, r2 = SIZE - 1, thres = 0.2;
        for (let i = 0; i < SIZE / 2; i++) {
            if (Math.abs(buf[i]) < thres) { r1 = i; break; }
        }
        for (let i = 1; i < SIZE / 2; i++) {
            if (Math.abs(buf[SIZE - i]) < thres) { r2 = SIZE - i; break; }
        }

        buf = buf.slice(r1, r2);
        SIZE = buf.length;

        const c = new Float32Array(SIZE);
        for (let i = 0; i < SIZE; i++) {
            for (let j = 0; j < SIZE - i; j++) {
                c[i] = c[i] + buf[j] * buf[j + i];
            }
        }

        let d = 0;
        while (c[d] > c[d + 1]) d++;
        let maxval = -1, maxpos = -1;
        for (let i = d; i < SIZE; i++) {
            if (c[i] > maxval) {
                maxval = c[i];
                maxpos = i;
            }
        }
        let T0 = maxpos;
        return Math.round(sampleRate / T0);
    }

    calculateRmsDb(buf) {
        let sum = 0;
        for (let i = 0; i < buf.length; i++) {
            sum += buf[i] * buf[i];
        }
        const rms = Math.sqrt(sum / buf.length);
        if (rms === 0) return -100;
        return Math.round(20 * Math.log10(rms));
    }

    calculateSpectralCentroid(freqData, sampleRate) {
        let num = 0;
        let den = 0;
        const nyquist = sampleRate / 2;
        const binHz = nyquist / freqData.length;

        for (let i = 0; i < freqData.length; i++) {
            const freq = i * binHz;
            const mag = freqData[i];
            num += freq * mag;
            den += mag;
        }
        return den === 0 ? 0 : Math.round(num / den);
    }
}

// Canvas Renderers for Spectrogram & Waveform
class SpectrogramRenderer {
    constructor(canvasId) {
        this.canvas = document.getElementById(canvasId);
        this.ctx = this.canvas.getContext('2d');
    }

    render(history) {
        if (!this.canvas) return;
        const width = this.canvas.width;
        const height = this.canvas.height;
        this.ctx.clearRect(0, 0, width, height);

        if (!history || history.length === 0) return;

        const colWidth = width / history.length;
        const nMels = history[0].length;
        const binHeight = height / nMels;

        for (let x = 0; x < history.length; x++) {
            const column = history[x];
            for (let y = 0; y < nMels; y++) {
                const val = column[y]; // 0 to 1
                this.ctx.fillStyle = this.getThermalColor(val);
                // Draw bottom-up (higher frequencies at top)
                this.ctx.fillRect(x * colWidth, height - (y + 1) * binHeight, colWidth + 1, binHeight + 1);
            }
        }
    }

    /**
     * Map normalized 0-1 magnitude to inferno/plasma thermal color palette
     */
    getThermalColor(val) {
        if (val < 0.1) return '#020408';
        if (val < 0.3) return `rgb(${Math.floor(val * 400)}, 0, ${Math.floor(val * 800)})`; // Dark purple
        if (val < 0.6) return `rgb(${Math.floor(val * 350)}, 0, ${Math.floor(255 - val * 200)})`; // Magenta/Pink
        if (val < 0.85) return `rgb(255, ${Math.floor((val - 0.6) * 900)}, 0)`; // Amber/Orange
        return `rgb(255, 255, ${Math.floor((val - 0.85) * 1700)})`; // Glowing White/Yellow
    }
}

class WaveformRenderer {
    constructor(canvasId) {
        this.canvas = document.getElementById(canvasId);
        this.ctx = this.canvas.getContext('2d');
    }

    render(timeData) {
        if (!this.canvas || !timeData) return;
        const width = this.canvas.width;
        const height = this.canvas.height;

        this.ctx.fillStyle = '#050912';
        this.ctx.fillRect(0, 0, width, height);

        this.ctx.lineWidth = 2;
        this.ctx.strokeStyle = '#00f2fe';
        this.ctx.beginPath();

        const sliceWidth = width / timeData.length;
        let x = 0;

        for (let i = 0; i < timeData.length; i++) {
            const v = timeData[i];
            const y = (v + 1) * (height / 2);

            if (i === 0) {
                this.ctx.moveTo(x, y);
            } else {
                this.ctx.lineTo(x, y);
            }
            x += sliceWidth;
        }

        this.ctx.lineTo(width, height / 2);
        this.ctx.stroke();
    }
}
