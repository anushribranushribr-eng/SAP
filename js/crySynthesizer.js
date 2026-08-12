/**
 * DeepInfant V2 - Web Audio Procedural Infant Cry Synthesizer
 * Generates synthetic acoustic signatures matching vocal tract physics for all 9 cry classes
 */

class CrySynthesizer {
    constructor(audioEngine) {
        this.audioEngine = audioEngine;
        this.activeOscillators = [];
        this.isPlaying = false;
        this.synthTimeout = null;

        // Default Synth Controls
        this.params = {
            basePitchHz: 480,
            tempoSec: 1.2,
            intensityPct: 75,
            harshnessPct: 20,
            selectedClass: 'hungry'
        };

        // Preset Profiles for all 9 classes
        this.profiles = {
            hungry: {
                basePitchHz: 480,
                tempoSec: 1.2,
                intensityPct: 75,
                harshnessPct: 15,
                pattern: 'rhythmic_swoop',
                desc: 'Rhythmic, repetitive cry swoops with periodic pause intervals.'
            },
            belly_pain: {
                basePitchHz: 750,
                tempoSec: 0.6,
                intensityPct: 95,
                harshnessPct: 60,
                pattern: 'intense_screech',
                desc: 'High-pitched, intense screeches with rapid vibrato and minimal pauses.'
            },
            burping: {
                basePitchHz: 320,
                tempoSec: 0.8,
                intensityPct: 65,
                harshnessPct: 45,
                pattern: 'choppy_grunt',
                desc: 'Short, choppy grunts with low pitch and guttural bursts.'
            },
            tired: {
                basePitchHz: 420,
                tempoSec: 1.8,
                intensityPct: 50,
                harshnessPct: 10,
                pattern: 'descending_moan',
                desc: 'Slow, whiny moan with declining pitch contour (420Hz -> 300Hz).'
            },
            discomfort: {
                basePitchHz: 520,
                tempoSec: 1.4,
                intensityPct: 70,
                harshnessPct: 30,
                pattern: 'intermittent_whine',
                desc: 'Irregular pitch shifts and varying acoustic energy.'
            },
            scared: {
                basePitchHz: 850,
                tempoSec: 0.4,
                intensityPct: 90,
                harshnessPct: 50,
                pattern: 'startle_burst',
                desc: 'Sharp, explosive high-frequency startle burst.'
            },
            cold_hot: {
                basePitchHz: 500,
                tempoSec: 1.5,
                intensityPct: 65,
                harshnessPct: 25,
                pattern: 'trembling_vibrato',
                desc: 'Continuous whiny cry with temperature-related pitch trembling.'
            },
            lonely: {
                basePitchHz: 440,
                tempoSec: 2.0,
                intensityPct: 40,
                harshnessPct: 5,
                pattern: 'low_call',
                desc: 'Mellow low-intensity calling moan.'
            }
        };
    }

    setPreset(className) {
        if (this.profiles[className]) {
            this.params.selectedClass = className;
            const p = this.profiles[className];
            this.params.basePitchHz = p.basePitchHz;
            this.params.tempoSec = p.tempoSec;
            this.params.intensityPct = p.intensityPct;
            this.params.harshnessPct = p.harshnessPct;
        }
    }

    async playSyntheticCry() {
        await this.audioEngine.init();
        this.stop();

        const ctx = this.audioEngine.audioCtx;
        this.isPlaying = true;

        // Master Gain Node connected to AudioEngine
        const masterSynthGain = ctx.createGain();
        masterSynthGain.gain.value = (this.params.intensityPct / 100) * 0.5;

        this.audioEngine.connectAudioNode(masterSynthGain);

        // Run synthesis cycle loop
        this.runSynthesisCycle(ctx, masterSynthGain);
    }

    runSynthesisCycle(ctx, masterGain) {
        if (!this.isPlaying) return;

        const now = ctx.currentTime;
        const dur = this.params.tempoSec;
        const pitch = this.params.basePitchHz;
        const harsh = this.params.harshnessPct / 100;
        const pattern = this.profiles[this.params.selectedClass]?.pattern || 'rhythmic_swoop';

        // 1. Primary Vocal Cord Oscillator (Formant Synthesis)
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const oscGain = ctx.createGain();

        osc1.type = 'sawtooth';
        osc2.type = 'sine';

        // Filter for Infant Vocal Tract Resonances (Formants ~1000Hz and ~2500Hz)
        const formantFilter = ctx.createBiquadFilter();
        formantFilter.type = 'bandpass';
        formantFilter.frequency.value = 1400;
        formantFilter.Q.value = 2.5;

        // 2. Pitch Envelope Contour according to cry pattern
        if (pattern === 'rhythmic_swoop') {
            // Swoop up then resolve down
            osc1.frequency.setValueAtTime(pitch * 0.9, now);
            osc1.frequency.exponentialRampToValueAtTime(pitch * 1.25, now + dur * 0.4);
            osc1.frequency.exponentialRampToValueAtTime(pitch * 0.95, now + dur);

            osc2.frequency.setValueAtTime(pitch * 1.8, now);
            osc2.frequency.exponentialRampToValueAtTime(pitch * 2.5, now + dur * 0.4);
        } else if (pattern === 'intense_screech') {
            // Rapid Vibrato screech
            osc1.frequency.setValueAtTime(pitch, now);
            osc1.frequency.linearRampToValueAtTime(pitch * 1.3, now + dur * 0.2);
            // Vibrato LFO
            const lfo = ctx.createOscillator();
            const lfoGain = ctx.createGain();
            lfo.frequency.value = 12; // 12Hz rapid vibrato
            lfoGain.gain.value = pitch * 0.15;
            lfo.connect(osc1.frequency);
            lfo.start(now);
            lfo.stop(now + dur);
        } else if (pattern === 'descending_moan') {
            // Slow falling pitch
            osc1.frequency.setValueAtTime(pitch, now);
            osc1.frequency.exponentialRampToValueAtTime(pitch * 0.65, now + dur * 0.8);
        } else if (pattern === 'choppy_grunt') {
            // Staccato burst
            osc1.frequency.setValueAtTime(pitch * 0.8, now);
            osc1.frequency.linearRampToValueAtTime(pitch * 1.1, now + dur * 0.3);
        } else {
            osc1.frequency.setValueAtTime(pitch, now);
        }

        // 3. Amplitude Envelope (Attack / Sustain / Release)
        oscGain.gain.setValueAtTime(0.001, now);
        oscGain.gain.linearRampToValueAtTime(0.6, now + dur * 0.2);
        oscGain.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.85);

        // 4. Vocal Friction / White Noise (Glottal turbulence)
        if (harsh > 0.05) {
            const bufferSize = ctx.sampleRate * dur;
            const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
            const output = noiseBuffer.getChannelData(0);
            for (let i = 0; i < bufferSize; i++) {
                output[i] = Math.random() * 2 - 1;
            }
            const whiteNoise = ctx.createBufferSource();
            whiteNoise.buffer = noiseBuffer;

            const noiseFilter = ctx.createBiquadFilter();
            noiseFilter.type = 'highpass';
            noiseFilter.frequency.value = 2000;

            const noiseGainNode = ctx.createGain();
            noiseGainNode.gain.setValueAtTime(harsh * 0.3, now);
            noiseGainNode.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.8);

            whiteNoise.connect(noiseFilter);
            noiseFilter.connect(noiseGainNode);
            noiseGainNode.connect(masterGain);

            whiteNoise.start(now);
            whiteNoise.stop(now + dur);
        }

        // Connect Nodes
        osc1.connect(formantFilter);
        osc2.connect(formantFilter);
        formantFilter.connect(oscGain);
        oscGain.connect(masterGain);

        osc1.start(now);
        osc2.start(now);
        osc1.stop(now + dur);
        osc2.stop(now + dur);

        // Schedule next burst after pause interval
        const pauseTimeMs = (dur + (pattern === 'intense_screech' ? 0.2 : 0.5)) * 1000;
        this.synthTimeout = setTimeout(() => {
            if (this.isPlaying) {
                this.runSynthesisCycle(ctx, masterGain);
            }
        }, pauseTimeMs);
    }

    stop() {
        this.isPlaying = false;
        if (this.synthTimeout) {
            clearTimeout(this.synthTimeout);
            this.synthTimeout = null;
        }
        if (this.audioEngine) {
            this.audioEngine.stop();
        }
    }
}
