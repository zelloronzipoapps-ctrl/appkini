/**
 * CAPTION - ASL Translation Script
 * Integrated with PeerJS, TensorFlow.js Handpose, and Web Speech API
 * Feature: Adaptive Dark/Light Mode
 */

// --- Variables ---
let localStream, peer, dataConn, handDetector, recognition;
let isSignOn = false, isVoiceOn = false, myPeerId = null;
let isMicMuted = false, isCamOff = false, isRecording = false;
let isSignToSpeechOn = false, lastSpokenGesture = "", lastSpeechTime = 0;
let sessionLog = [], voices = [];

// --- DOM Elements ---
const localVideo = document.getElementById('localVideo');
const remoteVideo = document.getElementById('remoteVideo');
const signCaption = document.getElementById('signCaption');       
const remoteSignCaption = document.getElementById('remoteSignCaption'); 
const speechCaption = document.getElementById('speechCaption');
const remoteSpeechCaption = document.getElementById('remoteSpeechCaption'); 
const distanceCaption = document.getElementById('distanceCaption'); 
const statusDiv = document.getElementById('status');
const canvas = document.getElementById('overlayCanvas');
const copyBtn = document.getElementById('copyIdBtn');
const chatLog = document.getElementById('chatLog');
const chatInput = document.getElementById('chatInput');
const remoteLoading = document.getElementById('remoteLoading');
const historyContent = document.getElementById('historyContent');
const voiceSelect = document.getElementById('voiceSelect');
const ctx = canvas.getContext('2d');

function updateStatus(msg) {
    if (statusDiv) statusDiv.textContent = msg;
    console.log(msg);
}

// --- THEME LOGIC (DARK/LIGHT MODE) ---
function initTheme() {
    const themeToggleBtn = document.getElementById('themeToggle');
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    
    // Check local storage or system preference
    const savedTheme = localStorage.getItem('caption-theme');
    const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const initialTheme = savedTheme || (systemDark ? 'dark' : 'light');
    
    applyTheme(initialTheme);

    if (themeToggleBtn) {
        themeToggleBtn.addEventListener('click', () => {
            const currentTheme = document.documentElement.getAttribute('data-theme');
            const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
            applyTheme(newTheme);
        });
    }

    function applyTheme(theme) {
        document.documentElement.setAttribute('data-theme', theme);
        localStorage.setItem('caption-theme', theme);
        if (themeToggleBtn) themeToggleBtn.textContent = theme === 'dark' ? "☀️ Light Mode" : "🌙 Dark Mode";
        if (metaTheme) metaTheme.setAttribute('content', theme === 'dark' ? '#0f172a' : '#1B4F97');
    }
}

// --- TRANSCRIPT & HISTORY LOGIC ---
function addToLog(sender, type, text) {
    const time = new Date().toLocaleTimeString();
    const entry = `[${time}] ${sender} (${type}): ${text}`;
    
    if (isRecording) sessionLog.push(entry);

    const entryEl = document.createElement('div');
    entryEl.style.cssText = "margin-bottom: 10px; border-bottom: 1px solid var(--border-color); padding-bottom: 8px;";
    
    // Dynamic coloring based on sender
    const isMe = sender === "You";
    const nameColor = isMe ? "var(--brand-blue)" : "#00D2FF";
    
    entryEl.innerHTML = `
        <small style="color:#888; display:block;">${time} | ${type}</small>
        <b style="color:${nameColor}">${sender}:</b> 
        <span style="color:var(--text-main)">${text}</span>
    `;
    
    if (historyContent) {
        historyContent.appendChild(entryEl);
        historyContent.scrollTop = historyContent.scrollHeight;
    }
}

function toggleHistory() {
    const overlay = document.getElementById('historyOverlay');
    overlay.style.display = (overlay.style.display === "flex") ? "none" : "flex";
}

// --- SIGN-TO-SPEECH ---
function loadVoices() {
    voices = window.speechSynthesis.getVoices();
    voiceSelect.innerHTML = voices
        .map((v, i) => `<option value="${i}">${v.name} (${v.lang})</option>`)
        .join('');
}
window.speechSynthesis.onvoiceschanged = loadVoices;

function speakGesture(gesture) {
    if (!isSignToSpeechOn || !gesture) return;
    const now = Date.now();
    if (gesture !== lastSpokenGesture || (now - lastSpeechTime > 2000)) {
        const utterance = new SpeechSynthesisUtterance(gesture);
        if (voices[voiceSelect.value]) utterance.voice = voices[voiceSelect.value];
        window.speechSynthesis.speak(utterance);
        lastSpokenGesture = gesture;
        lastSpeechTime = now;
    }
}

// --- PEERJS SETUP ---
function initPeer() {
    peer = new Peer(); 

    peer.on('open', (id) => {
        myPeerId = id;
        updateStatus("Your ID: " + id);
        if (copyBtn) copyBtn.style.display = "inline-block";
    });

    peer.on('connection', (conn) => {
        dataConn = conn;
        setupDataListeners();
        updateStatus("Data Connected!");
    });

    peer.on('call', (call) => {
        remoteLoading.style.display = "block";
        call.answer(localStream);
        call.on('stream', (remoteStream) => {
            remoteLoading.style.display = "none";
            remoteVideo.srcObject = remoteStream;
            updateStatus("Video Connected!");
            document.getElementById('endCall').disabled = false;
        });
    });

    peer.on('error', (err) => updateStatus("Connection Error: " + err.type));
}

function setupDataListeners() {
    dataConn.on('data', (data) => {
        if (data.type === 'sign') {
            remoteSignCaption.textContent = data.value;
            addToLog("Remote", "SIGN", data.value);
        }
        if (data.type === 'speech') {
            remoteSpeechCaption.textContent = data.value;
            addToLog("Remote", "SPEECH", data.value);
        }
        if (data.type === 'chat') {
            appendMessage("Remote", data.value);
            addToLog("Remote", "CHAT", data.value);
        }
    });
}

// --- CHAT LOGIC ---
function appendMessage(sender, text) {
    const msgEl = document.createElement('p');
    msgEl.style.margin = "5px 0";
    msgEl.style.fontSize = "14px";
    const color = sender === "You" ? "var(--brand-blue)" : "#00D2FF";
    msgEl.innerHTML = `<b style="color: ${color};">${sender}:</b> ${text}`;
    chatLog.appendChild(msgEl);
    chatLog.scrollTop = chatLog.scrollHeight;
}

function sendChatMessage() {
    const message = chatInput.value.trim();
    if (message && dataConn && dataConn.open) {
        dataConn.send({ type: 'chat', value: message });
        appendMessage("You", message);
        addToLog("You", "CHAT", message);
        chatInput.value = "";
    }
}

// --- VOICE (SPEECH TO TEXT) ---
function initSpeech() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return updateStatus("Voice not supported.");

    recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onresult = (event) => {
        let transcript = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
            transcript += event.results[i][0].transcript;
        }
        speechCaption.textContent = transcript;
        if (dataConn && dataConn.open) dataConn.send({ type: 'speech', value: transcript });
        
        if (event.results[event.results.length - 1].isFinal) {
            addToLog("You", "SPEECH", transcript);
        }
    };
    recognition.onend = () => { if (isVoiceOn) recognition.start(); };
}

// --- HAND DETECTION ---
async function initHandDetection() {
    updateStatus("Loading AI Engine...");
    const model = handPoseDetection.SupportedModels.MediaPipeHands;
    handDetector = await handPoseDetection.createDetector(model, { runtime: 'tfjs', modelType: 'full' });
    updateStatus("AI Active!");
}

async function detectHands() {
    if (!isSignOn || !handDetector || !localVideo) return;
    if (localVideo.readyState === 4) {
        if (canvas.width !== localVideo.videoWidth) {
            canvas.width = localVideo.videoWidth;
            canvas.height = localVideo.videoHeight;
        }
        const hands = await handDetector.estimateHands(localVideo);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        
        if (hands && hands.length > 0) {
            const keypoints = hands[0].keypoints;
            const xCoords = keypoints.map(k => k.x);
            const yCoords = keypoints.map(k => k.y);
            
            const minX = Math.min(...xCoords);
            const minY = Math.min(...yCoords);
            const handWidth = Math.max(...xCoords) - minX;
            const handHeight = Math.max(...yCoords) - minY;

            // Uses the CSS variable for the tracking color
            const brandBlue = getComputedStyle(document.documentElement).getPropertyValue('--brand-blue').trim();
            
            ctx.strokeStyle = brandBlue;
            ctx.lineWidth = 5;
            ctx.lineJoin = "round";
            ctx.strokeRect(minX - 15, minY - 15, handWidth + 30, handHeight + 30);

            const gesture = detectGesture(keypoints);
            if (gesture) {
                signCaption.textContent = gesture;
                if (dataConn && dataConn.open) dataConn.send({ type: 'sign', value: gesture });
                speakGesture(gesture);
                addToLog("You", "SIGN", gesture);

                ctx.fillStyle = brandBlue;
                ctx.font = "bold 40px system-ui";
                ctx.fillText(gesture, minX, minY - 40);
            }
        }
    }
    requestAnimationFrame(detectHands);
}

function detectGesture(posList) {
    if (posList.length < 21) return null;
    let fingers = [];
    const finger_dip = [6, 10, 14, 18], finger_pip = [7, 11, 15, 19], finger_tip = [8, 12, 16, 20];
    for (let i = 0; i < 4; i++) {
        if (posList[finger_tip[i]].y > posList[finger_dip[i]].y) fingers.push(0);
        else if (posList[finger_tip[i]].y < posList[finger_pip[i]].y) fingers.push(1);
        else fingers.push(0.5);
    }
    const countOnes = fingers.filter(f => f === 1).length;
    const countZeros = fingers.filter(f => f === 0).length;

    if (posList[4].y < posList[3].y && countZeros === 4) return "A";
    if (posList[3].x > posList[4].x && countOnes === 4) return "B";
    if (countOnes === 4) return "HI";
    if (countZeros === 3 && fingers[3] === 1) return "Y";
    return null;
}

// --- BUTTON HANDLERS ---
document.getElementById('toggleVoice').addEventListener('click', (e) => {
    isVoiceOn = !isVoiceOn;
    if (isVoiceOn) {
        if (!recognition) initSpeech();
        recognition.start();
        e.target.style.background = "var(--brand-blue)";
        e.target.style.color = "white";
    } else {
        if (recognition) recognition.stop();
        e.target.style.background = "";
        e.target.style.color = "";
    }
});

document.getElementById('toggleSign').addEventListener('click', (e) => {
    isSignOn = !isSignOn;
    if (isSignOn) {
        e.target.style.background = "var(--brand-blue)";
        e.target.style.color = "white";
        if (!handDetector) initHandDetection().then(() => detectHands());
        else detectHands();
    } else {
        e.target.style.background = "";
        e.target.style.color = "";
    }
});

// (Other button listeners remain the same as your provided code)
document.getElementById('toggleMic').addEventListener('click', (e) => {
    isMicMuted = !isMicMuted;
    localStream.getAudioTracks()[0].enabled = !isMicMuted;
    e.target.textContent = isMicMuted ? "🎙️ Unmute" : "🎙️ Mute";
});

document.getElementById('toggleCam').addEventListener('click', (e) => {
    isCamOff = !isCamOff;
    localStream.getVideoTracks()[0].enabled = !isCamOff;
    e.target.textContent = isCamOff ? "📷 Start Cam" : "📷 Stop Cam";
});

document.getElementById('recordSession').addEventListener('click', (e) => {
    isRecording = !isRecording;
    if (isRecording) {
        sessionLog = ["--- ASL SESSION TRANSCRIPT ---"];
        e.target.textContent = "⏹️ Stop & Save";
        e.target.classList.add('recording');
    } else {
        const blob = new Blob([sessionLog.join('\n')], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = `Transcript-${Date.now()}.txt`; a.click();
        e.target.textContent = "🔴 Record";
        e.target.classList.remove('recording');
    }
});

document.getElementById('viewHistory').addEventListener('click', toggleHistory);
document.getElementById('sendChat').addEventListener('click', sendChatMessage);
chatInput.addEventListener('keypress', (e) => { if (e.key === 'Enter') sendChatMessage(); });
document.getElementById('copyIdBtn').addEventListener('click', () => {
    navigator.clipboard.writeText(myPeerId);
    alert("Your ID has been copied to clipboard!");
});
document.getElementById('endCall').addEventListener('click', () => location.reload());

// --- INITIALIZE ---
async function startLocalVideo() {
    try {
        localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        localVideo.srcObject = localStream;
        initTheme(); // Initialize theme logic
        initPeer();
    } catch (e) { updateStatus("Camera Error: " + e.message); }
}

startLocalVideo();