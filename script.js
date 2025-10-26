/* Nightcore Studio Script */

// Global state
timeoutLoopId = null;
let audioCtx;
let mediaRecorder;
let audioBuffer;
let animationFrameId;
let recordingStream;
let chunks = [];
let recording = false;
let proxyCanvas,
    proxyCtx;

// DOM Elements
const mediaInput = document.getElementById('mediaInput');
const audioInput = document.getElementById('audioInput');
const generateBtn = document.getElementById('generateBtn');
const exportBtn = document.getElementById('exportBtn');
const playBtn = document.getElementById('playBtn');
const pauseBtn = document.getElementById('pauseBtn');
const stopBtn = document.getElementById('stopBtn');
const progressContainer = document.getElementById('progressContainer');
const progressFill = document.getElementById('progressFill');
const progressText = document.getElementById('progressText');
const previewStatus = document.getElementById('previewStatus');
const mainCanvas = document.getElementById('mainCanvas');
const recordingCanvas = document.getElementById('recordingCanvas');
const errorModal = document.getElementById('errorModal');
const errorMessage = document.getElementById('errorMessage');
const errorOkBtn = document.getElementById('errorOkBtn');

const audioElement = document.getElementById('audioElement');

const ctx = mainCanvas.getContext('2d');

// Utility: Show Error Modal
function showError(message) {
    errorMessage.textContent = message;
    errorModal.style.display = 'flex';
}

function hideError() {
    errorModal.style.display = 'none';
}

errorOkBtn.addEventListener('click', hideError);
errorModal.querySelector('.close').addEventListener('click', hideError);

// Handle File Selections
mediaInput.addEventListener('change', (e) => {
    handleMediaFiles(e.target.files);
});

audioInput.addEventListener('change', (e) => {
    handleAudioFile(e.target.files[0]);
});

// Drag and Drop Handlers
function preventDefaults(e) {
    e.preventDefault();
    e.stopPropagation();
}

['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
    document.addEventListener(eventName, preventDefaults, false);
});

document.addEventListener('drop', (e) => {
    const dt = e.dataTransfer;
    const files = dt.files;
    if (files.length) {
        [...files].forEach(file => {
            if (file.type.startsWith('audio/')) {
                handleAudioFile(file);
            } else if (file.type.startsWith('image/') || file.type.startsWith('video/')) {
                handleMediaFiles([file]);
            }
        });
    }
});

function handleMediaFiles(files) {
    // Currently only takes first media file for preview
    const file = files[0];
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = url;
    img.onload = () => {
        ctx.drawImage(img, 0, 0, mainCanvas.width, mainCanvas.height);
        previewStatus.textContent = 'Media loaded: ' + file.name;
        generateBtn.disabled = false;
    };
    img.onerror = () => showError('Failed to load media file.');
}

async function handleAudioFile(file) {
    if (!file) return;
    try {
        if (!audioCtx) {
            audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        }
        if (audioCtx.state === 'suspended') {
            await audioCtx.resume();
        }
        const arrayBuffer = await file.arrayBuffer();
        audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
        previewStatus.textContent = 'Audio loaded: ' + file.name;
        playBtn.disabled = false;
        pauseBtn.disabled = false;
        stopBtn.disabled = false;
        generateBtn.disabled = false;
        exportBtn.disabled = false;
    } catch (err) {
        showError('Failed to load audio: ' + err.message);
    }
}

// Playback Controls
let sourceNode;
playBtn.addEventListener('click', () => {
    if (audioBuffer) {
        sourceNode = audioCtx.createBufferSource();
        sourceNode.buffer = audioBuffer;
        sourceNode.playbackRate.value = document.getElementById('speedSlider').value / 100;
        sourceNode.connect(audioCtx.destination);
        sourceNode.start();
        previewStatus.textContent = 'Playing...';
    }
});

pauseBtn.addEventListener('click', () => {
    if (audioCtx && audioCtx.state === 'running') {
        audioCtx.suspend();
        previewStatus.textContent = 'Paused.';
    }
});

stopBtn.addEventListener('click', () => {
    if (audioCtx && sourceNode) {
        sourceNode.stop();
        previewStatus.textContent = 'Stopped.';
    }
});

// Generate Preview with Visual Animations
function generatePreview() {
    if (!audioBuffer) {
        showError('Please upload an audio file first.');
        return;
    }
    if (animationFrameId) cancelAnimationFrame(animationFrameId);
    function draw(time) {
        ctx.clearRect(0, 0, mainCanvas.width, mainCanvas.height);
        // Simple waveform visualization placeholder
        const barWidth = 4;
        const barGap = 2;
        const bars = mainCanvas.width / (barWidth + barGap);
        ctx.fillStyle = '#c77dff';
        for (let i = 0; i < bars; i++) {
            const barHeight = Math.sin((i + time / 1000) * 0.05) * 100 + 100;
            ctx.fillRect(i * (barWidth + barGap), mainCanvas.height - barHeight, barWidth, barHeight);
        }
        animationFrameId = requestAnimationFrame(draw);
    }
    draw(0);
    previewStatus.textContent = 'Preview running...';
}

generateBtn.addEventListener('click', generatePreview);

// Export Video
exportBtn.addEventListener('click', async () => {
    if (recording) return;
    progressContainer.style.display = 'block';
    progressFill.style.width = '0%';
    progressText.textContent = 'Initializing...';

    proxyCanvas = mainCanvas.cloneNode(false);
    proxyCtx = proxyCanvas.getContext('2d');

    function proxyDraw() {
        proxyCtx.clearRect(0, 0, proxyCanvas.width, proxyCanvas.height);
        proxyCtx.drawImage(mainCanvas, 0, 0);
        proxyCanvasStreamTrack.requestFrame();
        if (recording) requestAnimationFrame(proxyDraw);
    }

    const proxyCanvasStreamTrack = proxyCanvas.captureStream(0).getVideoTracks()[0];
    recordingStream = new MediaStream([proxyCanvasStreamTrack]);

    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm';
    mediaRecorder = new MediaRecorder(recordingStream, { mimeType });

    mediaRecorder.ondataavailable = (e) => {
        chunks.push(e.data);
    };

    mediaRecorder.onstart = () => {
        recording = true;
        proxyDraw();
        progressText.textContent = 'Recording...';
    };

    mediaRecorder.onstop = async () => {
        recording = false;
        progressText.textContent = 'Processing...';
        const blob = new Blob(chunks, { type: mimeType });
        chunks = [];
        const url = URL.createObjectURL(blob);
        downloadFile(url, 'nightcore.webm');
        progressText.textContent = 'Done!';
        progressFill.style.width = '100%';
    };

    mediaRecorder.start();

    setTimeout(() => {
        mediaRecorder.stop();
    }, 5000); // Record 5s for demo purposes
});

function downloadFile(url, filename) {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
}
