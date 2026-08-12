/**
 * DeepInfant V2 - Main Application Controller
 * Wires 2-Stage Pipeline UI, Audio Engine, Neural Classifier, Synthesizer, Decoder, and Charts
 */

document.addEventListener('DOMContentLoaded', () => {
    // Instantiate Modules
    const audioEngine = new AudioEngine();
    const spectrogramRenderer = new SpectrogramRenderer('spectrogram-canvas');
    const waveformRenderer = new WaveformRenderer('waveform-canvas');

    const crySynthesizer = new CrySynthesizer(audioEngine);
    const neuralModel = new DeepInfantModel();
    const filenameDecoder = new FilenameDecoder();
    const caregiverTips = new CaregiverTips();

    let lrChartInstance = null;
    let cryChartInstance = null;
    let currentSynthPreset = 'hungry';

    // 1. Navigation Tab Controller
    const navTabs = document.querySelectorAll('.nav-tab');
    const tabContents = document.querySelectorAll('.tab-content');

    navTabs.forEach(tab => {
        tab.addEventListener('click', () => {
            const targetTab = tab.getAttribute('data-tab');
            navTabs.forEach(t => t.classList.remove('active'));
            tabContents.forEach(c => c.classList.remove('active'));

            tab.classList.add('active');
            const targetEl = document.getElementById(targetTab);
            if (targetEl) targetEl.classList.add('active');

            // Render Tab Specific Dynamic Elements
            if (targetTab === 'caregiver-tab') {
                updateTipGuideDisplay('hungry');
                renderHistoryTableAndChart();
            }
        });
    });

    // 2. Neural Model Engine Switcher
    const modelSelect = document.getElementById('model-select');
    modelSelect.addEventListener('change', (e) => {
        neuralModel.setEngine(e.target.value);
        runTwoStagePipeline(audioEngine.telemetry, currentSynthPreset);
    });

    // 3. Audio Engine Callbacks & Mic Controls
    const btnMicToggle = document.getElementById('btn-mic-toggle');
    const micBtnText = document.getElementById('mic-btn-text');
    const btnStopAudio = document.getElementById('btn-stop-audio');
    const fileInput = document.getElementById('file-input');
    const gainControl = document.getElementById('gain-control');
    const visualizerPlaceholder = document.getElementById('visualizer-placeholder');
    const systemStatus = document.getElementById('system-status');

    btnMicToggle.addEventListener('click', async () => {
        if (!audioEngine.isRunning) {
            crySynthesizer.stop();
            const success = await audioEngine.startMicrophone();
            if (success) {
                micBtnText.textContent = 'Stop Recording';
                btnMicToggle.classList.replace('btn-primary', 'btn-danger');
                btnStopAudio.disabled = false;
                visualizerPlaceholder.classList.add('hidden');
                systemStatus.innerHTML = '<span class="status-dot online"></span><span class="status-label">Mic Active</span>';
            }
        } else {
            stopAllAudio();
        }
    });

    btnStopAudio.addEventListener('click', () => {
        stopAllAudio();
    });

    gainControl.addEventListener('input', (e) => {
        audioEngine.setGain(e.target.value);
    });

    fileInput.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        stopAllAudio();
        await audioEngine.init();

        const arrayBuffer = await file.arrayBuffer();
        const audioBuffer = await audioEngine.audioCtx.decodeAudioData(arrayBuffer);

        const source = audioEngine.audioCtx.createBufferSource();
        source.buffer = audioBuffer;
        source.loop = true;

        audioEngine.connectAudioNode(source);
        source.start(0);

        micBtnText.textContent = 'Start Mic Recording';
        btnMicToggle.classList.replace('btn-danger', 'btn-primary');
        btnStopAudio.disabled = false;
        visualizerPlaceholder.classList.add('hidden');
        systemStatus.innerHTML = '<span class="status-dot online"></span><span class="status-label">Playing Audio File</span>';

        // Auto parse filename if it matches iOS/Android conventions
        const decoded = filenameDecoder.parse(file.name);
        if (decoded && decoded.valid) {
            document.getElementById('filename-input').value = file.name;
            renderDecodedTagUI(decoded);
        }
    });

    function stopAllAudio() {
        audioEngine.stop();
        crySynthesizer.stop();
        micBtnText.textContent = 'Start Mic Recording';
        btnMicToggle.classList.replace('btn-danger', 'btn-primary');
        btnStopAudio.disabled = true;
        visualizerPlaceholder.classList.remove('hidden');
        systemStatus.innerHTML = '<span class="status-dot online"></span><span class="status-label">System Ready</span>';
        resetTwoStageUI();
    }

    // Audio Frame Processed & Telemetry Updates
    audioEngine.onFrameProcessed = (melBins, timeData) => {
        spectrogramRenderer.render(audioEngine.spectrogramHistory);
        waveformRenderer.render(timeData);
    };

    audioEngine.onTelemetryUpdate = (telemetry) => {
        // Update HUD Values
        document.getElementById('hud-pitch').textContent = telemetry.pitchHz ? `${telemetry.pitchHz} Hz` : '-- Hz';
        document.getElementById('hud-energy').textContent = `${telemetry.energyDb} dB`;
        document.getElementById('hud-centroid').textContent = telemetry.centroidHz ? `${telemetry.centroidHz} Hz` : '-- Hz';
        document.getElementById('hud-pauses').textContent = `${telemetry.pauseRatioPct}%`;

        // Execute Two-Stage Pipeline
        runTwoStagePipeline(telemetry, crySynthesizer.isPlaying ? currentSynthPreset : window.activePresetOverride);
    };

    // 4. TWO-STAGE PIPELINE CONTROLLER & UI RENDERER
    const probContainer = document.getElementById('probability-bars-list');
    renderProbabilityBarsSkeleton();

    function renderProbabilityBarsSkeleton() {
        probContainer.innerHTML = '';
        neuralModel.classes.forEach(c => {
            const row = document.createElement('div');
            row.className = 'prob-row';
            row.id = `prob-row-${c.id}`;
            row.innerHTML = `
                <div class="prob-label-group">
                    <span class="prob-icon" style="color: ${c.color}"><i class="fa-solid ${c.icon}"></i></span>
                    <span class="prob-name">${c.name}</span>
                </div>
                <div class="prob-bar-wrapper">
                    <div class="prob-bar-fill" id="bar-${c.id}" style="width: 0%; background: ${c.color}"></div>
                </div>
                <span class="prob-val" id="val-${c.id}">0%</span>
            `;
            probContainer.appendChild(row);
        });
    }

    function resetTwoStageUI() {
        const stage1Box = document.getElementById('stage1-status-box');
        stage1Box.className = 'stage-status-row';
        stage1Box.innerHTML = `<i class="fa-solid fa-circle-info"></i><span id="stage1-text">Awaiting audio input...</span>`;

        const heroBox = document.getElementById('top-prediction-banner');
        heroBox.className = 'hero-prediction';
        document.getElementById('hero-pred-title').textContent = 'Awaiting Audio Input...';
        document.getElementById('hero-pred-percent').textContent = '0% Confidence';
        document.getElementById('hero-pred-bar').style.width = '0%';
        document.getElementById('hero-pred-icon').innerHTML = `<i class="fa-solid fa-circle-question"></i>`;
        
        probContainer.classList.remove('disabled-state');
        neuralModel.classes.forEach(c => {
            document.getElementById(`bar-${c.id}`).style.width = '0%';
            document.getElementById(`val-${c.id}`).textContent = '0%';
        });
    }

    function runTwoStagePipeline(telemetry, activePreset) {
        const stage1Box = document.getElementById('stage1-status-box');
        const heroBox = document.getElementById('top-prediction-banner');
        const quickTipText = document.getElementById('quick-tip-text');

        // Show Analyzing Status briefly if input active
        if (audioEngine.isRunning || crySynthesizer.isPlaying || activePreset) {
            // STAGE 1: INFANT CRY DETECTION
            const stage1Res = neuralModel.detectInfantCry(telemetry, activePreset);

            if (!stage1Res.isInfantCry) {
                // STAGE 1 REJECTED (Non-infant sound detected)
                stage1Box.className = 'stage-status-row rejected';
                stage1Box.innerHTML = `<i class="fa-solid fa-circle-xmark"></i><span>${stage1Res.statusText}</span>`;

                heroBox.className = 'hero-prediction rejected-box';
                document.getElementById('hero-pred-title').textContent = 'No infant cry detected. Please provide a clear infant crying audio.';
                document.getElementById('hero-pred-percent').textContent = `Validation: ${stage1Res.confidencePct}% (Rejected)`;
                document.getElementById('hero-pred-bar').style.width = '0%';
                document.getElementById('hero-pred-icon').innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i>`;
                document.getElementById('inference-time').textContent = `Stage 1: Rejected (${stage1Res.reason})`;

                // Hide / Disable Stage 2 Probability Bars
                probContainer.classList.add('disabled-state');
                neuralModel.classes.forEach(c => {
                    document.getElementById(`bar-${c.id}`).style.width = '0%';
                    document.getElementById(`val-${c.id}`).textContent = '0%';
                });

                quickTipText.textContent = "Audio Rejected: The system detected adult speech, music, or background noise. Please record or upload authentic infant crying audio.";
                return;
            }

            // STAGE 1 PASSED (Infant cry confirmed!)
            stage1Box.className = 'stage-status-row validated';
            stage1Box.innerHTML = `<i class="fa-solid fa-circle-check"></i><span>Infant Cry Detected (${stage1Res.confidencePct}% Confidence)</span>`;

            // STAGE 2: INFANT NEED CLASSIFICATION (Only runs when Stage 1 passes!)
            const stage2Res = neuralModel.classifyNeed(telemetry, activePreset);

            heroBox.className = 'hero-prediction';
            probContainer.classList.remove('disabled-state');

            // Render Stage 2 Probabilities
            neuralModel.classes.forEach(c => {
                const pct = Math.round((stage2Res.probabilities[c.id] || 0) * 100);
                const barEl = document.getElementById(`bar-${c.id}`);
                const valEl = document.getElementById(`val-${c.id}`);
                if (barEl) barEl.style.width = `${pct}%`;
                if (valEl) valEl.textContent = `${pct}%`;
            });

            const topClass = stage2Res.topClass;
            document.getElementById('hero-pred-title').textContent = topClass.name;
            document.getElementById('hero-pred-percent').textContent = `${stage2Res.topConfidencePct}% Confidence`;
            document.getElementById('hero-pred-bar').style.width = `${stage2Res.topConfidencePct}%`;
            document.getElementById('hero-pred-bar').style.background = topClass.color;
            document.getElementById('hero-pred-icon').innerHTML = `<i class="fa-solid ${topClass.icon}" style="color:${topClass.color}"></i>`;
            document.getElementById('inference-time').textContent = `Latency: ${stage2Res.latencyMs}ms (${stage2Res.engine.name})`;

            const tipData = caregiverTips.getTip(topClass.id);
            quickTipText.textContent = tipData.quickTip;

            // Log Event to History (Throttle)
            if (stage2Res.topConfidencePct > 50 && (!window.lastLoggedTime || Date.now() - window.lastLoggedTime > 8000)) {
                window.lastLoggedTime = Date.now();
                caregiverTips.logEvent(stage2Res, telemetry.pitchHz);
                renderHistoryTableAndChart();
            }
        }
    }

    // 5. Cry Synthesizer & Test Suite UI Controls
    const presetButtons = document.querySelectorAll('#synth-presets-group .btn-preset');
    const synthPitch = document.getElementById('synth-pitch');
    const synthTempo = document.getElementById('synth-tempo');
    const synthIntensity = document.getElementById('synth-intensity');
    const synthHarshness = document.getElementById('synth-harshness');

    presetButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            presetButtons.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            window.activePresetOverride = null;
            currentSynthPreset = btn.getAttribute('data-class');
            crySynthesizer.setPreset(currentSynthPreset);

            synthPitch.value = crySynthesizer.params.basePitchHz;
            synthTempo.value = crySynthesizer.params.tempoSec;
            synthIntensity.value = crySynthesizer.params.intensityPct;
            synthHarshness.value = crySynthesizer.params.harshnessPct;

            document.getElementById('val-pitch').textContent = `${crySynthesizer.params.basePitchHz} Hz`;
            document.getElementById('val-tempo').textContent = `${crySynthesizer.params.tempoSec} s`;
            document.getElementById('val-intensity').textContent = `${crySynthesizer.params.intensityPct}%`;
            document.getElementById('val-harshness').textContent = `${crySynthesizer.params.harshnessPct}%`;

            if (crySynthesizer.isPlaying) {
                crySynthesizer.playSyntheticCry();
            }
        });
    });

    synthPitch.addEventListener('input', (e) => {
        crySynthesizer.params.basePitchHz = parseInt(e.target.value);
        document.getElementById('val-pitch').textContent = `${e.target.value} Hz`;
    });
    synthTempo.addEventListener('input', (e) => {
        crySynthesizer.params.tempoSec = parseFloat(e.target.value);
        document.getElementById('val-tempo').textContent = `${e.target.value} s`;
    });
    synthIntensity.addEventListener('input', (e) => {
        crySynthesizer.params.intensityPct = parseInt(e.target.value);
        document.getElementById('val-intensity').textContent = `${e.target.value}%`;
    });
    synthHarshness.addEventListener('input', (e) => {
        crySynthesizer.params.harshnessPct = parseInt(e.target.value);
        document.getElementById('val-harshness').textContent = `${e.target.value}%`;
    });

    document.getElementById('btn-play-synth').addEventListener('click', async () => {
        stopAllAudio();
        window.activePresetOverride = null;
        visualizerPlaceholder.classList.add('hidden');
        systemStatus.innerHTML = '<span class="status-dot online"></span><span class="status-label">Synthesizing Audio</span>';
        await crySynthesizer.playSyntheticCry();
    });

    document.getElementById('btn-stop-synth').addEventListener('click', () => {
        stopAllAudio();
    });

    // Comprehensive Test Suite Cards (Infant Cry vs Adult Speech / Child / Music / Noise)
    renderSampleCardsGrid();

    function renderSampleCardsGrid() {
        const sampleContainer = document.getElementById('sample-cards-list');
        sampleContainer.innerHTML = '';

        const sampleClips = [
            // INFANT CRY SAMPLES (Passes Stage 1)
            { title: 'Hungry Cry Sample', category: 'cry', classId: 'hungry', desc: '480Hz swooping infant cry', expect: 'STAGE 1: VALIDATED -> STAGE 2: Hungry' },
            { title: 'Colic Screech Sample', category: 'cry', classId: 'belly_pain', desc: '750Hz intense pitch screech', expect: 'STAGE 1: VALIDATED -> STAGE 2: Belly Pain' },
            { title: 'Burp Grunt Sample', category: 'cry', classId: 'burping', desc: '320Hz short guttural cry', expect: 'STAGE 1: VALIDATED -> STAGE 2: Needs Burping' },
            { title: 'Sleepy Whine Sample', category: 'cry', classId: 'tired', desc: '420-300Hz falling moan', expect: 'STAGE 1: VALIDATED -> STAGE 2: Tired' },

            // NON-CRY REJECTION SAMPLES (Fails Stage 1)
            { title: 'Adult Male Speech', category: 'non-cry', classId: 'adult_speech', desc: 'Low pitch male talking (F0 = 120Hz)', expect: 'STAGE 1: REJECTED ("No infant cry detected")' },
            { title: 'Adult Female Speech', category: 'non-cry', classId: 'adult_speech', desc: 'Female voice talking (F0 = 210Hz)', expect: 'STAGE 1: REJECTED ("No infant cry detected")' },
            { title: 'Child Speech / Talking', category: 'non-cry', classId: 'child_speech', desc: 'Young child talking (F0 = 250Hz)', expect: 'STAGE 1: REJECTED ("No infant cry detected")' },
            { title: 'Background Music / TV', category: 'non-cry', classId: 'music', desc: 'Instrumental music & TV dialogue', expect: 'STAGE 1: REJECTED ("No infant cry detected")' },
            { title: 'Background Noise / Clapping', category: 'non-cry', classId: 'noise', desc: 'Hand clapping & white noise', expect: 'STAGE 1: REJECTED ("No infant cry detected")' }
        ];

        sampleClips.forEach(s => {
            const isCry = s.category === 'cry';
            const card = document.createElement('div');
            card.className = `sample-card ${isCry ? '' : 'non-cry-card'}`;
            card.innerHTML = `
                <div class="sample-card-header">
                    <span class="sample-tag" style="background:${isCry ? '#10b98122' : '#ef444422'}; color:${isCry ? '#10b981' : '#ef4444'}">
                        <i class="fa-solid ${isCry ? 'fa-baby' : 'fa-user-slash'}"></i> ${isCry ? 'INFANT CRY' : 'NON-CRY REJECT'}
                    </span>
                    <i class="fa-solid fa-circle-play" style="color:${isCry ? 'var(--accent-cyan)' : 'var(--accent-red)'}; font-size:1.2rem;"></i>
                </div>
                <div class="sample-title">${s.title}</div>
                <div class="sample-desc">${s.desc}</div>
                <div style="font-size:0.7rem; color:${isCry ? 'var(--accent-green)' : '#fca5a5'}; margin-top:4px; font-weight:600;">${s.expect}</div>
            `;
            card.addEventListener('click', () => {
                stopAllAudio();
                window.activePresetOverride = s.classId;
                if (isCry) {
                    currentSynthPreset = s.classId;
                    crySynthesizer.setPreset(s.classId);
                    document.getElementById('btn-play-synth').click();
                } else {
                    // Simulate non-cry telemetry test
                    audioEngine.telemetry = {
                        pitchHz: s.classId === 'adult_speech' ? 140 : s.classId === 'child_speech' ? 240 : 0,
                        energyDb: -22,
                        centroidHz: s.classId === 'music' ? 600 : 800,
                        pauseRatioPct: 30
                    };
                    visualizerPlaceholder.classList.add('hidden');
                    systemStatus.innerHTML = `<span class="status-dot online"></span><span class="status-label">Testing: ${s.title}</span>`;
                    runTwoStagePipeline(audioEngine.telemetry, s.classId);
                }
            });
            sampleContainer.appendChild(card);
        });
    }

    // 6. Filename Tag Decoder UI Controls
    const filenameInput = document.getElementById('filename-input');
    const btnParseFilename = document.getElementById('btn-parse-filename');

    btnParseFilename.addEventListener('click', () => {
        const val = filenameInput.value;
        const decoded = filenameDecoder.parse(val);
        renderDecodedTagUI(decoded);
    });

    document.querySelectorAll('.btn-chip').forEach(chip => {
        chip.addEventListener('click', () => {
            const sample = chip.getAttribute('data-sample');
            filenameInput.value = sample;
            const decoded = filenameDecoder.parse(sample);
            renderDecodedTagUI(decoded);
        });
    });

    function renderDecodedTagUI(decoded) {
        const panel = document.getElementById('decoder-result-panel');
        if (!decoded || !decoded.valid) {
            alert(decoded ? decoded.error : 'Invalid filename format.');
            panel.classList.add('hidden');
            return;
        }

        panel.classList.remove('hidden');
        document.getElementById('res-os').textContent = decoded.os;
        document.getElementById('res-uuid').textContent = decoded.uuid;
        document.getElementById('res-time').textContent = decoded.formattedDate;
        document.getElementById('res-version').textContent = decoded.appVersion;
        document.getElementById('res-gender').textContent = decoded.gender;
        document.getElementById('res-age').textContent = decoded.ageCategory;
        document.getElementById('res-reason').textContent = decoded.reasonTag;
    }



    // 9. Caregiver Hub & Analytics
    const tipSelector = document.getElementById('tip-class-selector');
    tipSelector.addEventListener('change', (e) => {
        updateTipGuideDisplay(e.target.value);
    });

    function updateTipGuideDisplay(classId) {
        const tip = caregiverTips.getTip(classId);
        const container = document.getElementById('tip-detail-container');

        const stepsHtml = tip.steps.map(s => `<li>${s}</li>`).join('');
        container.innerHTML = `
            <div class="tip-header-row">
                <div class="tip-big-icon" style="background:${tip.color}22; color:${tip.color}">
                    <i class="fa-solid ${tip.icon}"></i>
                </div>
                <div>
                    <h3 class="tip-big-title" style="color:${tip.color}">${tip.title}</h3>
                    <p style="font-size:0.85rem; color:var(--text-secondary)">${tip.quickTip}</p>
                </div>
            </div>
            <div class="tip-section-title">Recommended Step-by-Step Caregiver Action Plan</div>
            <ol class="tip-steps-list">${stepsHtml}</ol>
        `;
    }

    // Soothing Noise Buttons
    const noiseButtons = document.querySelectorAll('.btn-noise');
    const btnStopNoise = document.getElementById('btn-stop-noise');
    const noiseStatusText = document.getElementById('noise-playing-text');

    noiseButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            const noiseType = btn.getAttribute('data-noise');
            noiseButtons.forEach(b => b.classList.remove('playing'));
            btn.classList.add('playing');
            caregiverTips.playNoise(noiseType);
            btnStopNoise.disabled = false;
            noiseStatusText.textContent = `Playing ${noiseType.toUpperCase()} Soothing Sound`;
        });
    });

    btnStopNoise.addEventListener('click', () => {
        caregiverTips.stopNoise();
        noiseButtons.forEach(b => b.classList.remove('playing'));
        btnStopNoise.disabled = true;
        noiseStatusText.textContent = 'Sound Machine Stopped';
    });

    // History Table & Analytics Chart
    document.getElementById('btn-clear-history').addEventListener('click', () => {
        caregiverTips.clearHistory();
        renderHistoryTableAndChart();
    });

    function renderHistoryTableAndChart() {
        const tableBody = document.querySelector('#history-table tbody');
        tableBody.innerHTML = '';

        if (caregiverTips.history.length === 0) {
            tableBody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:var(--text-muted)">No cry events logged yet. Start recording or playing synthesizer.</td></tr>';
        } else {
            caregiverTips.history.slice(0, 10).forEach(item => {
                const row = document.createElement('tr');
                row.innerHTML = `
                    <td>${item.timestamp}</td>
                    <td><strong>${item.reason}</strong></td>
                    <td><span class="badge badge-green">${item.confidencePct}%</span></td>
                    <td>${item.pitchHz} Hz</td>
                    <td>${item.engine}</td>
                `;
                tableBody.appendChild(row);
            });
        }

        // Render Analytics Bar Chart
        const chartCtx = document.getElementById('cry-chart');
        if (!chartCtx) return;
        if (cryChartInstance) cryChartInstance.destroy();

        const counts = {};
        neuralModel.classes.forEach(c => counts[c.name] = 0);
        caregiverTips.history.forEach(h => {
            if (counts[h.reason] !== undefined) counts[h.reason]++;
        });

        cryChartInstance = new Chart(chartCtx, {
            type: 'bar',
            data: {
                labels: Object.keys(counts),
                datasets: [{
                    label: 'Crying Event Count',
                    data: Object.values(counts),
                    backgroundColor: neuralModel.classes.map(c => c.color + 'aa'),
                    borderColor: neuralModel.classes.map(c => c.color),
                    borderWidth: 1.5
                }]
            },
            options: {
                responsive: true,
                plugins: {
                    legend: { display: false }
                },
                scales: {
                    x: { ticks: { color: '#94a3b8', font: { size: 10 } }, grid: { display: false } },
                    y: { ticks: { color: '#94a3b8', precision: 0 }, grid: { color: 'rgba(255,255,255,0.05)' } }
                }
            }
        });
    }


});
