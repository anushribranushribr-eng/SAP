/**
 * DeepInfant V2 - Pediatric Caregiver Intelligence & Soothing Sound Machine
 * Actionable care recommendations, white noise generator, and event logging
 */

class CaregiverTips {
    constructor() {
        this.tipsDatabase = {
            hungry: {
                title: 'Hungry Cry (Needs Feeding)',
                icon: 'fa-utensils',
                color: '#f59e0b',
                quickTip: 'Offer feeding immediately. Look for rooting, lip smacking, or hand-to-mouth cues.',
                steps: [
                    'Ensure a calm, low-distraction environment before latching or bottle feeding.',
                    'Check for early hunger cues: rooting reflex, turning head toward touch, or sucking on hands.',
                    'If bottle feeding, keep bottle angled at 45° to minimize swallowed air.',
                    'Pause mid-feed to burp before continuing if baby shows restlessness.'
                ]
            },
            belly_pain: {
                title: 'Belly Pain / Colic / Gas Discomfort',
                icon: 'fa-bolt',
                color: '#ef4444',
                quickTip: 'Try the "Tiger in the Tree" colic hold and gentle clockwise tummy massage.',
                steps: [
                    'Perform the "Tiger in the Tree" hold: Lay baby tummy-down on your forearm with their head resting in your palm.',
                    'Gentle Leg Bicycles: Lay baby on back and gently move legs in a pedaling motion toward abdomen to release trapped gas.',
                    'Clockwise Tummy Massage: Use warm hands to gently stroke tummy in clockwise circles following bowel direction.',
                    'Apply a warm (not hot) washcloth or water bottle wrapped in a towel over baby\'s abdomen.'
                ]
            },
            burping: {
                title: 'Needs Burping (Trapped Air)',
                icon: 'fa-wind',
                color: '#14b8a6',
                quickTip: 'Hold baby upright against shoulder and pat upper back gently with a cupped hand.',
                steps: [
                    'Over-the-Shoulder Position: Rest baby\'s chest on your upper shoulder while supporting bottom.',
                    'Lap Sit Position: Seat baby on your lap facing sideways, support chin/chest with palm, pat back with other hand.',
                    'Use rhythmic, upward rubbing motions alongside light cupped-hand patting on the mid-to-upper back.',
                    'Wait 2-3 minutes; if no burp occurs, change position or lay down briefly then try again.'
                ]
            },
            tired: {
                title: 'Tired / Overstimulated / Sleepy',
                icon: 'fa-bed',
                color: '#8b5cf6',
                quickTip: 'Dim lights, apply a snug swaddle, and play low white noise or shushing sound.',
                steps: [
                    'Reduce environmental stimuli: turn off TV, dim room lights, and minimize loud voices.',
                    'Apply Dr. Karp\'s 5 S\'s: Swaddle comfortably, Side/Stomach hold (while awake), Shushing, Swinging motion, Sucking (pacifier).',
                    'Turn on the built-in Infant Soothing Sound Machine (Pink Noise or Shushing).',
                    'Watch for eye rubbing, yawning, or jerky limb movements indicating sleepy window.'
                ]
            },
            discomfort: {
                title: 'General Discomfort (Diaper / Posture)',
                icon: 'fa-toilet-paper',
                color: '#ec4899',
                quickTip: 'Check diaper for wetness, inspect clothing tags/zippers, or shift baby\'s resting position.',
                steps: [
                    'Inspect diaper for wetness or soiled friction.',
                    'Check clothing for tight elastic bands, scratchy tags, or pinched skin/hair around fingers and toes.',
                    'Shift baby to a new comfortable position or offer gentle skin-to-skin contact.'
                ]
            },
            scared: {
                title: 'Scared / Sudden Startle Reflex',
                icon: 'fa-ghost',
                color: '#f97316',
                quickTip: 'Offer firm skin-to-skin chest contact and quiet, steady vocal reassurance.',
                steps: [
                    'Hold baby firmly against your chest to suppress Moro startle reflex.',
                    'Speak or sing in a low, soothing, monotone voice.',
                    'Ensure there are no sudden loud noises or bright flashing lights in the vicinity.'
                ]
            },
            cold_hot: {
                title: 'Temperature Discomfort (Cold / Overheated)',
                icon: 'fa-temperature-half',
                color: '#06b6d4',
                quickTip: 'Check temperature at the back of baby\'s neck or chest (hands/feet are normally cool).',
                steps: [
                    'Feel the back of baby\'s neck or chest. Damp/sweaty means overheated; cold skin means chilly.',
                    'Target ideal nursery room temperature: 68°F to 72°F (20°C to 22°C).',
                    'Add or remove a layer of breathable cotton clothing or swaddle wrap as needed.'
                ]
            },
            lonely: {
                title: 'Seeking Comfort / Emotional Bonding',
                icon: 'fa-hand-holding-heart',
                color: '#3b82f6',
                quickTip: 'Provide physical contact, gentle rocking, or hold baby in a sling/carrier.',
                steps: [
                    'Hold baby close so they can hear your heartbeat and feel body warmth.',
                    'Rock slowly in a rocking chair or gently sway side-to-side.',
                    'Make gentle eye contact and talk calmly.'
                ]
            }
        };

        // Sound Machine Web Audio synth
        this.noiseAudioCtx = null;
        this.activeNoiseNode = null;
        this.activeNoiseType = null;

        // History Storage
        this.history = JSON.parse(localStorage.getItem('deepinfant_history') || '[]');
    }

    getTip(classId) {
        return this.tipsDatabase[classId] || this.tipsDatabase['discomfort'];
    }

    logEvent(predictionResult, pitchHz) {
        const event = {
            timestamp: new Date().toLocaleTimeString(),
            fullDate: new Date().toLocaleDateString(),
            reason: predictionResult.topClass.name,
            classId: predictionResult.topClass.id,
            confidencePct: predictionResult.topConfidencePct,
            pitchHz: pitchHz || '--',
            engine: predictionResult.engine.name
        };

        this.history.unshift(event);
        if (this.history.length > 30) this.history.pop();
        localStorage.setItem('deepinfant_history', JSON.stringify(this.history));
        return event;
    }

    clearHistory() {
        this.history = [];
        localStorage.removeItem('deepinfant_history');
    }

    // Soothing Sound Machine Synthesizer
    playNoise(noiseType) {
        this.stopNoise();

        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        this.noiseAudioCtx = new AudioContextClass();
        const ctx = this.noiseAudioCtx;
        const now = ctx.currentTime;

        const masterNoiseGain = ctx.createGain();
        masterNoiseGain.gain.value = 0.4;
        masterNoiseGain.connect(ctx.destination);

        if (noiseType === 'womb') {
            // Heartbeat + Low hum
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(60, now);

            // Rhythmic heartbeat pulsing (60 BPM)
            const pulse = () => {
                if (this.noiseAudioCtx && this.noiseAudioCtx.state === 'running') {
                    const t = ctx.currentTime;
                    gain.gain.setValueAtTime(0.001, t);
                    gain.gain.exponentialRampToValueAtTime(0.8, t + 0.08);
                    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);

                    // Second beat (lub-dub)
                    gain.gain.setValueAtTime(0.001, t + 0.35);
                    gain.gain.exponentialRampToValueAtTime(0.5, t + 0.42);
                    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
                }
            };
            pulse();
            this.noiseInterval = setInterval(pulse, 1000);

            osc.connect(gain);
            gain.connect(masterNoiseGain);
            osc.start(now);
            this.activeNoiseNode = osc;

        } else if (noiseType === 'pink' || noiseType === 'rain' || noiseType === 'shush') {
            // Pink Noise Generator
            const bufferSize = ctx.sampleRate * 2;
            const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
            const output = noiseBuffer.getChannelData(0);

            let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
            for (let i = 0; i < bufferSize; i++) {
                const white = Math.random() * 2 - 1;
                b0 = 0.99886 * b0 + white * 0.0555179;
                b1 = 0.99332 * b1 + white * 0.0750759;
                b2 = 0.96900 * b2 + white * 0.1538520;
                b3 = 0.86650 * b3 + white * 0.3104856;
                b4 = 0.55000 * b4 + white * 0.5329522;
                b5 = -0.7616 * b5 - white * 0.0168980;
                output[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
                output[i] *= 0.11;
                b6 = white * 0.115926;
            }

            const noiseSource = ctx.createBufferSource();
            noiseSource.buffer = noiseBuffer;
            noiseSource.loop = true;

            const filter = ctx.createBiquadFilter();
            if (noiseType === 'rain') {
                filter.type = 'lowpass';
                filter.frequency.value = 1000;
            } else if (noiseType === 'shush') {
                filter.type = 'bandpass';
                filter.frequency.value = 1800;
                filter.Q.value = 1.2;
            } else {
                filter.type = 'lowpass';
                filter.frequency.value = 2500;
            }

            noiseSource.connect(filter);
            filter.connect(masterNoiseGain);
            noiseSource.start(now);
            this.activeNoiseNode = noiseSource;
        }

        this.activeNoiseType = noiseType;
    }

    stopNoise() {
        if (this.noiseInterval) {
            clearInterval(this.noiseInterval);
            this.noiseInterval = null;
        }
        if (this.activeNoiseNode) {
            try { this.activeNoiseNode.stop(); } catch (e) {}
            this.activeNoiseNode = null;
        }
        if (this.noiseAudioCtx) {
            try { this.noiseAudioCtx.close(); } catch (e) {}
            this.noiseAudioCtx = null;
        }
        this.activeNoiseType = null;
    }
}
