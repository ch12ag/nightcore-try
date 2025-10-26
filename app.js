// Nightcore Video Generator - Main Application (updated to render actual media + audio in export)
class NightcoreGenerator {
    constructor() {
        this.mediaFile = null;
        this.mediaElement = null; // <img> or <video>
        this.audioFile = null;
        this.audioContext = null;
        this.audioSource = null; // AudioBufferSourceNode
        this.audioBuffer = null;
        this.analyser = null;
        this.frequencyData = null;
        this.isPlaying = false;
        this.isRecording = false;
        this.mediaRecorder = null;
        this.recordedChunks = [];
        this.particles = [];
        this.animationId = null;
        this.canvas = null;
        this.ctx = null;
        this.visualizerCanvas = null;
        this.visualizerCtx = null;
        this.startTime = 0;
        this.pausedTime = 0;
        this.currentTime = 0;
        this.duration = 0;
        this.audioDestination = null; // MediaStreamDestination for exporting audio

        // Settings with defaults
        this.settings = {
            audio: {
                speed: 135,
                pitch: 4,
                bassBoost: true,
                reverb: 20
            },
            visual: {
                animationIntensity: 75,
                colorShift: true,
                backgroundEffect: 'pulse'
            },
            effects: {
                particles: true,
                glow: true,
                waveform: true,
                particleCount: 150
            },
            export: {
                quality: '720',
                format: 'webm'
            }
        };

        this.init();
    }

    init() {
        this.setupCanvas();
        this.setupEventListeners();
        this.setupDropZones();
        this.setupSettingsPanel();
        this.initializeParticles();
        this.startAnimation();
    }

    setupCanvas() {
        this.canvas = document.getElementById('previewCanvas');
        this.ctx = this.canvas.getContext('2d');
        this.visualizerCanvas = document.getElementById('visualizerCanvas');
        this.visualizerCtx = this.visualizerCanvas.getContext('2d');

        // Set canvas size based on quality
        this.updateCanvasSize();
    }

    updateCanvasSize() {
        const quality = this.settings.export.quality;
        const dimensions = {
            '480': { width: 854, height: 480 },
            '720': { width: 1280, height: 720 },
            '1080': { width: 1920, height: 1080 }
        };

        const dim = dimensions[quality] || dimensions['720'];
        this.canvas.width = dim.width;
        this.canvas.height = dim.height;

        // Keep visualizer canvas width consistent (optional: scale height)
        if (this.visualizerCanvas) {
            this.visualizerCanvas.width = dim.width;
        }

        // Re-init particles to match new canvas size
        this.initializeParticles();
    }

    setupEventListeners() {
        // Tab switching
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.addEventListener('click', (e) => this.switchTab(e.target.dataset.tab));
        });

        // Settings sliders
        document.getElementById('speedSlider').addEventListener('input', (e) => {
            this.settings.audio.speed = parseInt(e.target.value);
            document.getElementById('speedValue').textContent = e.target.value + '%';
        });

        document.getElementById('pitchSlider').addEventListener('input', (e) => {
            this.settings.audio.pitch = parseInt(e.target.value);
            document.getElementById('pitchValue').textContent = '+' + e.target.value;
        });

        document.getElementById('reverbSlider').addEventListener('input', (e) => {
            this.settings.audio.reverb = parseInt(e.target.value);
            document.getElementById('reverbValue').textContent = e.target.value + '%';
        });

        document.getElementById('animationSlider').addEventListener('input', (e) => {
            this.settings.visual.animationIntensity = parseInt(e.target.value);
            document.getElementById('animationValue').textContent = e.target.value + '%';
        });

        document.getElementById('particleCount').addEventListener('input', (e) => {
            this.settings.effects.particleCount = parseInt(e.target.value);
            document.getElementById('particleCountValue').textContent = e.target.value;
            this.initializeParticles();
        });

        // Checkboxes
        document.getElementById('bassBoost').addEventListener('change', (e) => {
            this.settings.audio.bassBoost = e.target.checked;
        });

        document.getElementById('colorShift').addEventListener('change', (e) => {
            this.settings.visual.colorShift = e.target.checked;
        });

        document.getElementById('particleEffects').addEventListener('change', (e) => {
            this.settings.effects.particles = e.target.checked;
        });

        document.getElementById('glowEffects').addEventListener('change', (e) => {
            this.settings.effects.glow = e.target.checked;
        });

        document.getElementById('waveformOverlay').addEventListener('change', (e) => {
            this.settings.effects.waveform = e.target.checked;
        });

        // Background effect selector
        document.getElementById('backgroundEffect').addEventListener('change', (e) => {
            this.settings.visual.backgroundEffect = e.target.value;
        });

        // Control buttons
        document.getElementById('playPauseBtn').addEventListener('click', () => this.togglePlayPause());
        document.getElementById('generatePreviewBtn').addEventListener('click', () => this.generatePreview());
        document.getElementById('exportBtn').addEventListener('click', () => this.exportVideo());

        // Quality and format buttons
        document.querySelectorAll('.quality-btn').forEach(btn => {
            btn.addEventListener('click', (e) => this.selectQuality(e.target.dataset.quality));
        });

        document.querySelectorAll('.format-btn').forEach(btn => {
            btn.addEventListener('click', (e) => this.selectFormat(e.target.dataset.format));
        });

        // Progress bar
        document.getElementById('progressBar').addEventListener('input', (e) => {
            if (this.audioSource && this.duration > 0) {
                const seekTime = (e.target.value / 100) * this.duration;
                this.seekTo(seekTime);
            }
        });
    }

    setupDropZones() {
        const mediaDropZone = document.getElementById('mediaDropZone');
        const audioDropZone = document.getElementById('audioDropZone');
        const mediaInput = document.getElementById('mediaInput');
        const audioInput = document.getElementById('audioInput');

        // Media drop zone
        this.setupDropZone(mediaDropZone, mediaInput, (file) => this.handleMediaFile(file));

        // Audio drop zone
        this.setupDropZone(audioDropZone, audioInput, (file) => this.handleAudioFile(file));

        // File inputs
        mediaInput.addEventListener('change', (e) => {
            if (e.target.files[0]) this.handleMediaFile(e.target.files[0]);
        });

        audioInput.addEventListener('change', (e) => {
            if (e.target.files[0]) this.handleAudioFile(e.target.files[0]);
        });
    }

    setupDropZone(dropZone, input, handler) {
        dropZone.addEventListener('dragover', (e) => {
            e.preventDefault();
            dropZone.classList.add('drag-over');
        });

        dropZone.addEventListener('dragleave', () => {
            dropZone.classList.remove('drag-over');
        });

        dropZone.addEventListener('drop', (e) => {
            e.preventDefault();
            dropZone.classList.remove('drag-over');

            const files = e.dataTransfer.files;
            if (files.length > 0) {
                handler(files[0]);
            }
        });

        dropZone.addEventListener('click', () => input.click());
    }

    // Loads the actual image or video into `this.mediaElement`
    async handleMediaFile(file) {
        const supportedTypes = ['image/jpeg', 'image/png', 'image/gif', 'video/mp4', 'video/webm', 'video/quicktime'];

        if (!supportedTypes.includes(file.type)) {
            this.showStatus('Unsupported media file type', 'error');
            return;
        }

        this.mediaFile = file;
        const preview = document.getElementById('mediaPreview');
        preview.textContent = `Selected: ${file.name}`;
        preview.classList.add('active');

        // create element (video or image) and load it
        const url = URL.createObjectURL(file);

        // Clean up previous mediaElement
        if (this.mediaElement) {
            try { this.mediaElement.pause && this.mediaElement.pause(); } catch (e) {}
            if (this.mediaElement.src) URL.revokeObjectURL(this.mediaElement.src);
        }

        if (file.type.startsWith('video/')) {
            const vid = document.createElement('video');
            vid.src = url;
            vid.muted = true; // we will use uploaded audio as primary soundtrack
            vid.loop = true;
            vid.playsInline = true;
            vid.autoplay = true;
            vid.crossOrigin = 'anonymous';
            // Play when metadata loaded to avoid race
            vid.addEventListener('loadeddata', () => {
                // For sync display, we don't rely on play promises here
                vid.play().catch(()=>{ /* ignore autoplay block; user may need to interact */ });
            });
            this.mediaElement = vid;
        } else {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.src = url;
            this.mediaElement = img;
        }

        this.showStatus('Media file loaded successfully', 'success');
    }

    async handleAudioFile(file) {
        const supportedTypes = ['audio/mpeg', 'audio/wav', 'audio/mp4', 'audio/ogg', 'audio/flac'];

        if (!supportedTypes.includes(file.type)) {
            this.showStatus('Unsupported audio file type', 'error');
            return;
        }

        this.audioFile = file;
        const preview = document.getElementById('audioPreview');
        preview.textContent = `Selected: ${file.name}`;
        preview.classList.add('active');

        // Initialize audio context and load audio buffer
        await this.initializeAudio();
        this.showStatus('Audio file loaded successfully', 'success');
    }

    async initializeAudio() {
        try {
            if (!this.audioContext) {
                this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
            }

            if (this.audioContext.state === 'suspended') {
                await this.audioContext.resume();
            }

            // create a MediaStreamDestination for exporting audio later
            if (!this.audioDestination) {
                this.audioDestination = this.audioContext.createMediaStreamDestination();
            }

            const arrayBuffer = await this.audioFile.arrayBuffer();
            this.audioBuffer = await this.audioContext.decodeAudioData(arrayBuffer);
            this.duration = this.audioBuffer.duration;

            document.getElementById('durationDisplay').textContent = this.formatTime(this.duration);

            // Setup analyser
            this.analyser = this.audioContext.createAnalyser();
            this.analyser.fftSize = 256;
            this.frequencyData = new Uint8Array(this.analyser.frequencyBinCount);

        } catch (error) {
            console.error('Error initializing audio:', error);
            this.showStatus('Error loading audio file', 'error');
        }
    }

    setupSettingsPanel() {
        // Initialize all setting values
        document.getElementById('speedValue').textContent = this.settings.audio.speed + '%';
        document.getElementById('pitchValue').textContent = '+' + this.settings.audio.pitch;
        document.getElementById('reverbValue').textContent = this.settings.audio.reverb + '%';
        document.getElementById('animationValue').textContent = this.settings.visual.animationIntensity + '%';
        document.getElementById('particleCountValue').textContent = this.settings.effects.particleCount;
    }

    switchTab(tabName) {
        // Update tab buttons
        document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
        document.querySelector(`[data-tab="${tabName}"]`).classList.add('active');

        // Update tab content
        document.querySelectorAll('.tab-content').forEach(content => content.classList.remove('active'));
        document.getElementById(tabName + 'Tab').classList.add('active');
    }

    selectQuality(quality) {
        this.settings.export.quality = quality;
        document.querySelectorAll('.quality-btn').forEach(btn => btn.classList.remove('active'));
        document.querySelector(`[data-quality="${quality}"]`).classList.add('active');
        this.updateCanvasSize();
    }

    selectFormat(format) {
        this.settings.export.format = format;
        document.querySelectorAll('.format-btn').forEach(btn => btn.classList.remove('active'));
        document.querySelector(`[data-format="${format}"]`).classList.add('active');
    }

    initializeParticles() {
        this.particles = [];
        const count = this.settings.effects.particleCount;
        for (let i = 0; i < count; i++) {
            this.particles.push({
                x: Math.random() * this.canvas.width,
                y: Math.random() * this.canvas.height,
                vx: (Math.random() - 0.5) * 2,
                vy: (Math.random() - 0.5) * 2,
                size: Math.random() * 3 + 1,
                color: this.getRandomColor(),
                alpha: Math.random() * 0.8 + 0.2,
                life: Math.random() * 100 + 100
            });
        }
    }

    getRandomColor() {
        const colors = ['#8b5cf6', '#ec4899', '#06b6d4', '#10b981', '#f59e0b'];
        return colors[Math.floor(Math.random() * colors.length)];
    }

    async generatePreview() {
        if (!this.mediaFile || !this.audioFile) {
            this.showStatus('Please select both media and audio files', 'error');
            return;
        }

        // Ensure audio is ready
        await this.initializeAudio();

        // If video element exists, try to play it (user gesture may be required)
        if (this.mediaElement && this.mediaElement.tagName === 'VIDEO') {
            try { await this.mediaElement.play(); } catch(e) { /* autoplay may be blocked */ }
        }

        this.showStatus('Generating preview...', 'success');
    }

    async togglePlayPause() {
        if (!this.audioBuffer) {
            this.showStatus('Please load an audio file first', 'error');
            return;
        }

        if (this.isPlaying) {
            this.pauseAudio();
        } else {
            await this.playAudio();
        }
    }

    async playAudio() {
        try {
            // Stop existing source
            if (this.audioSource) {
                try { this.audioSource.stop(); } catch(e) {}
                this.audioSource.disconnect();
                this.audioSource = null;
            }

            // Create new source
            this.audioSource = this.audioContext.createBufferSource();
            this.audioSource.buffer = this.audioBuffer;

            // Playback speed (playbackRate changes tempo)
            this.audioSource.playbackRate.value = this.settings.audio.speed / 100;

            // Build audio effect chain: source -> bass? -> convolver? -> analyser -> destination & audioDestination
            let node = this.audioSource;

            if (this.settings.audio.bassBoost) {
                const bassFilter = this.audioContext.createBiquadFilter();
                bassFilter.type = 'lowshelf';
                bassFilter.frequency.value = 200;
                bassFilter.gain.value = 10;
                node.connect(bassFilter);
                node = bassFilter;
            }

            if (this.settings.audio.reverb > 0) {
                const convolver = this.audioContext.createConvolver();
                // Create simple impulse
                const length = Math.floor(this.audioContext.sampleRate * (this.settings.audio.reverb / 100));
                const impulse = this.audioContext.createBuffer(2, Math.max(1, length), this.audioContext.sampleRate);
                for (let c = 0; c < 2; c++) {
                    const data = impulse.getChannelData(c);
                    for (let i = 0; i < impulse.length; i++) {
                        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / impulse.length, 2);
                    }
                }
                convolver.buffer = impulse;
                node.connect(convolver);
                node = convolver;
            }

            // Connect to analyser
            node.connect(this.analyser);

            // Ensure analyser is connected to the audio context destination (hear sound) and to audioDestination (for export)
            try {
                this.analyser.connect(this.audioContext.destination);
            } catch (e) {
                // ignore if already connected
            }
            if (!this.audioDestination) {
                this.audioDestination = this.audioContext.createMediaStreamDestination();
            }
            try {
                this.analyser.connect(this.audioDestination);
            } catch (e) {
                // ignore if already connected
            }

            // Start playback
            this.audioSource.start(0, this.pausedTime || 0);
            this.startTime = this.audioContext.currentTime - (this.pausedTime || 0);
            this.isPlaying = true;

            document.getElementById('playPauseBtn').innerHTML = '<span class="btn-icon">⏸️</span>';

            this.audioSource.onended = () => {
                this.isPlaying = false;
                this.pausedTime = 0;
                document.getElementById('playPauseBtn').innerHTML = '<span class="btn-icon">▶️</span>';
            };
        } catch (error) {
            console.error('Error playing audio:', error);
            this.showStatus('Error playing audio', 'error');
        }
    }

    pauseAudio() {
        if (!this.isPlaying) return;
        if (this.audioSource) {
            try {
                this.audioSource.stop();
            } catch(e) {}
            this.pausedTime = this.audioContext.currentTime - this.startTime;
            this.isPlaying = false;
            document.getElementById('playPauseBtn').innerHTML = '<span class="btn-icon">▶️</span>';
        }
    }

    seekTo(time) {
        this.pausedTime = time;
        if (this.isPlaying) {
            this.pauseAudio();
            this.playAudio();
        }
    }

    startAnimation() {
        this.animate();
    }

    animate() {
        this.animationId = requestAnimationFrame(() => this.animate());

        // Update current time
        if (this.isPlaying && this.audioContext) {
            this.currentTime = this.audioContext.currentTime - this.startTime;
            document.getElementById('currentTimeDisplay').textContent = this.formatTime(this.currentTime);

            if (this.duration > 0) {
                const progress = Math.min((this.currentTime / this.duration) * 100, 100);
                document.getElementById('progressBar').value = progress;
            }
        }

        // Get frequency data for audio visualization
        if (this.analyser && this.frequencyData) {
            this.analyser.getByteFrequencyData(this.frequencyData);
        }

        this.render();
        this.renderVisualizer();
    }

    render() {
        const ctx = this.ctx;
        const canvas = this.canvas;

        // Clear canvas
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        // Render media (image/video)
        this.renderMedia();

        // Apply background effects AFTER drawing media if effect uses bass or transforms
        this.renderBackgroundEffects();

        // Render particles
        if (this.settings.effects.particles) {
            this.renderParticles();
        }

        // Render glow effects
        if (this.settings.effects.glow) {
            this.renderGlowEffects();
        }

        // Render waveform overlay
        if (this.settings.effects.waveform && this.frequencyData) {
            this.renderWaveform();
        }
    }

    renderBackgroundEffects() {
        // Some background effects transform canvas — keep simple to avoid drawing artifacts
        // For performance we won't re-draw from the canvas bitmap itself to avoid feedback loops.
        // Instead apply overlay visual effect (e.g., color shift) on top of media.
        if (!this.settings.visual.colorShift) return;

        const ctx = this.ctx;
        const canvas = this.canvas;
        ctx.save();
        const time = Date.now() * 0.001;
        const intensity = this.settings.visual.animationIntensity / 100;

        // subtle color overlay that shifts with time and bass
        let bassLevel = 0;
        if (this.frequencyData) {
            bassLevel = this.frequencyData.slice(0, 5).reduce((a, b) => a + b, 0) / (5 * 255);
        }

        const alpha = 0.04 + bassLevel * 0.15 * intensity;
        ctx.fillStyle = `rgba(${Math.floor(200 + Math.sin(time) * 50)}, ${Math.floor(50 + Math.cos(time) * 40)}, ${Math.floor(150 + Math.sin(time * 0.7) * 80)}, ${alpha})`;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.restore();
    }

    renderMedia() {
        const ctx = this.ctx;
        const canvas = this.canvas;

        if (!this.mediaElement) {
            // placeholder
            ctx.fillStyle = 'rgba(0,0,0,0.6)';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.fillStyle = '#fff';
            ctx.font = '28px Arial';
            ctx.textAlign = 'center';
            ctx.fillText('No media selected', canvas.width / 2, canvas.height / 2);
            return;
        }

        // Draw image or current video frame, preserving aspect ratio (cover)
        const el = this.mediaElement;

        // If video, ensure it's playing
        if (el.tagName === 'VIDEO') {
            if (el.readyState >= 2) {
                // draw video frame
                this.drawCover(el, ctx, canvas);
            }
        } else if (el.tagName === 'IMG' || el instanceof Image) {
            if (el.complete) {
                this.drawCover(el, ctx, canvas);
            }
        }
    }

    // drawCover: draw media to fill canvas while preserving aspect ratio (cover)
    drawCover(el, ctx, canvas) {
        const vw = el.videoWidth || el.naturalWidth;
        const vh = el.videoHeight || el.naturalHeight;
        if (!vw || !vh) return;

        const canvasRatio = canvas.width / canvas.height;
        const mediaRatio = vw / vh;
        let sx = 0, sy = 0, sWidth = vw, sHeight = vh;

        if (mediaRatio > canvasRatio) {
            // media is wider -> crop horizontally
            sWidth = vh * canvasRatio;
            sx = (vw - sWidth) / 2;
        } else {
            // media is taller -> crop vertically
            sHeight = vw / canvasRatio;
            sy = (vh - sHeight) / 2;
        }

        try {
            ctx.drawImage(el, sx, sy, sWidth, sHeight, 0, 0, canvas.width, canvas.height);
        } catch (e) {
            // Safari/older browsers might throw if element not ready
        }
    }

    renderParticles() {
        const ctx = this.ctx;
        const canvas = this.canvas;

        let bassLevel = 0;
        if (this.frequencyData) {
            bassLevel = this.frequencyData.slice(0, 5).reduce((a, b) => a + b, 0) / (5 * 255);
        }

        this.particles.forEach((particle, index) => {
            // Update
            particle.x += particle.vx * (1 + bassLevel);
            particle.y += particle.vy * (1 + bassLevel);
            particle.life--;

            // Wrap/bounce
            if (particle.x < -10) particle.x = canvas.width + 10;
            if (particle.x > canvas.width + 10) particle.x = -10;
            if (particle.y < -10) particle.y = canvas.height + 10;
            if (particle.y > canvas.height + 10) particle.y = -10;

            // Render
            ctx.save();
            ctx.globalAlpha = particle.alpha * Math.max(0.2, particle.life / 200);
            ctx.fillStyle = particle.color;
            ctx.beginPath();
            ctx.arc(particle.x, particle.y, particle.size * (1 + bassLevel * 2), 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();

            if (particle.life <= 0) {
                particle.x = Math.random() * canvas.width;
                particle.y = Math.random() * canvas.height;
                particle.life = Math.random() * 100 + 100;
                particle.color = this.getRandomColor();
            }
        });
    }

    renderGlowEffects() {
        const ctx = this.ctx;
        const canvas = this.canvas;

        let bassLevel = 0;
        if (this.frequencyData) {
            bassLevel = this.frequencyData.slice(0, 5).reduce((a, b) => a + b, 0) / (5 * 255);
        }

        const glowSize = 200 + bassLevel * 100;
        const gradient = ctx.createRadialGradient(
            canvas.width / 2, canvas.height / 2, 0,
            canvas.width / 2, canvas.height / 2, glowSize
        );

        gradient.addColorStop(0, `rgba(139, 92, 246, ${0.35 * bassLevel})`);
        gradient.addColorStop(0.5, `rgba(236, 72, 153, ${0.25 * bassLevel})`);
        gradient.addColorStop(1, 'rgba(6, 182, 212, 0)');

        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.restore();
    }

    renderWaveform() {
        const ctx = this.ctx;
        const canvas = this.canvas;
        if (!this.frequencyData) return;
        const barWidth = canvas.width / this.frequencyData.length;
        ctx.save();
        ctx.globalAlpha = 0.9;

        for (let i = 0; i < this.frequencyData.length; i++) {
            const barHeight = (this.frequencyData[i] / 255) * canvas.height * 0.25;
            const hue = (i / this.frequencyData.length) * 360;

            ctx.fillStyle = `hsl(${hue}, 100%, 50%)`;
            ctx.fillRect(i * barWidth, canvas.height - barHeight, barWidth - 1, barHeight);
        }

        ctx.restore();
    }

    renderVisualizer() {
        if (!this.frequencyData) return;

        const ctx = this.visualizerCtx;
        const canvas = this.visualizerCanvas;

        ctx.clearRect(0, 0, canvas.width, canvas.height);

        const barWidth = canvas.width / this.frequencyData.length;

        for (let i = 0; i < this.frequencyData.length; i++) {
            const barHeight = (this.frequencyData[i] / 255) * canvas.height;
            const hue = (i / this.frequencyData.length) * 360;

            ctx.fillStyle = `hsl(${hue}, 100%, 50%)`;
            ctx.fillRect(i * barWidth, canvas.height - barHeight, barWidth - 1, barHeight);
        }
    }

    // Export: combine canvas video + AudioContext audio stream into one MediaStream
    async exportVideo() {
        if (!this.mediaFile || !this.audioFile) {
            this.showStatus('Please select both media and audio files', 'error');
            return;
        }

        if (!this.audioContext) {
            await this.initializeAudio();
        }

        // Prepare UI
        this.isRecording = true;
        const exportBtn = document.getElementById('exportBtn');
        const exportProgress = document.getElementById('exportProgress');
        const progressFill = document.getElementById('progressFill');
        const progressText = document.getElementById('progressText');

        exportBtn.disabled = true;
        exportBtn.querySelector('.btn-text').textContent = 'Exporting...';
        exportBtn.querySelector('.loading-spinner') && exportBtn.querySelector('.loading-spinner').classList.remove('hidden');
        exportProgress.classList.remove('hidden');

        try {
            // Ensure video element is playing (so frames are available)
            if (this.mediaElement && this.mediaElement.tagName === 'VIDEO') {
                try { await this.mediaElement.play(); } catch(e) { /* ignore autoplay block */ }
            }

            // Start audio playback (so audioDestination has audio)
            await this.playAudio();

            // Canvas stream (video frames)
            const canvasStream = this.canvas.captureStream(60);

            // Audio stream from audioContext's destination (media stream destination)
            if (!this.audioDestination) {
                this.audioDestination = this.audioContext.createMediaStreamDestination();
                // If analyser exists, connect it
                if (this.analyser) {
                    try { this.analyser.connect(this.audioDestination); } catch(e) {}
                }
            }

            const audioTracks = this.audioDestination.stream.getAudioTracks();

            // Combine tracks
            const combined = new MediaStream();
            // add video tracks
            canvasStream.getVideoTracks().forEach(t => combined.addTrack(t));
            // add audio tracks
            audioTracks.forEach(t => combined.addTrack(t));

            // Set mime type
            const mimeType = this.settings.export.format === 'mp4'
                ? (MediaRecorder.isTypeSupported('video/mp4') ? 'video/mp4' : 'video/webm;codecs=vp9,opus')
                : (MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus') ? 'video/webm;codecs=vp9,opus' : 'video/webm');

            this.recordedChunks = [];
            this.mediaRecorder = new MediaRecorder(combined, { mimeType, videoBitsPerSecond: this.getVideoBitrate() });

            this.mediaRecorder.ondataavailable = (event) => {
                if (event.data && event.data.size > 0) {
                    this.recordedChunks.push(event.data);
                }
            };

            this.mediaRecorder.onstop = () => {
                // create blob and download
                const blob = new Blob(this.recordedChunks, { type: mimeType });
                this.downloadVideo(blob);

                // reset UI
                this.isRecording = false;
                exportBtn.disabled = false;
                exportBtn.querySelector('.btn-text').textContent = 'Export Video';
                exportBtn.querySelector('.loading-spinner') && exportBtn.querySelector('.loading-spinner').classList.add('hidden');
                exportProgress.classList.add('hidden');
                progressFill.style.width = '100%';
                progressText.textContent = 'Completed';
            };

            // Start recording
            this.mediaRecorder.start(250); // timeslice optional

            // Progress simulation: based on audio duration
            const duration = Math.max(3, Math.floor(this.duration || 5));
            let elapsed = 0;
            const step = 0.5;
            progressFill.style.width = '0%';
            progressText.textContent = 'Recording... 0%';

            const progressTimer = setInterval(() => {
                elapsed += step;
                const pct = Math.min(100, Math.round((elapsed / duration) * 100));
                progressFill.style.width = pct + '%';
                progressText.textContent = `Recording... ${pct}%`;

                if (elapsed >= duration) {
                    clearInterval(progressTimer);
                    try {
                        this.mediaRecorder.stop();
                    } catch (e) {
                        console.warn('Failed to stop mediaRecorder gracefully', e);
                    }
                    // stop audio playback
                    this.pauseAudio();
                }
            }, step * 1000);

        } catch (error) {
            console.error('Export error:', error);
            this.showStatus('Export failed: ' + (error.message || error), 'error');
            this.isRecording = false;

            exportBtn.disabled = false;
            exportBtn.querySelector('.btn-text').textContent = 'Export Video';
            exportBtn.querySelector('.loading-spinner') && exportBtn.querySelector('.loading-spinner').classList.add('hidden');
            document.getElementById('exportProgress').classList.add('hidden');
        }
    }

    getVideoBitrate() {
        const bitrateMap = {
            '480': 2000000,   // 2 Mbps
            '720': 5000000,   // 5 Mbps
            '1080': 8000000   // 8 Mbps
        };
        return bitrateMap[this.settings.export.quality] || 5000000;
    }

    downloadVideo(blob) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `nightcore-video-${Date.now()}.${this.settings.export.format}`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        this.showStatus('Video exported successfully!', 'success');
    }

    formatTime(seconds) {
        const mins = Math.floor(seconds / 60);
        const secs = Math.floor(seconds % 60);
        return `${mins}:${secs.toString().padStart(2, '0')}`;
    }

    showStatus(message, type = 'info') {
        const container = document.getElementById('statusContainer');
        if (!container) return;
        const statusDiv = document.createElement('div');
        statusDiv.className = `status-message ${type}`;
        statusDiv.textContent = message;

        container.appendChild(statusDiv);

        setTimeout(() => {
            statusDiv.remove();
        }, 5000);
    }
}

// Initialize the application when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    new NightcoreGenerator();
});
