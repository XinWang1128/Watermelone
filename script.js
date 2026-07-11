const pages = [...document.querySelectorAll(".page")];
const app = document.querySelector("#app");
const waveformBars = [...document.querySelectorAll("#waveform span")];
const tapDots = [...document.querySelectorAll("#tapProgress span")];
const probabilityCard = document.querySelector("#probabilityCard");
const historyList = document.querySelector("#historyList");
const resultLabel = document.querySelector("#resultLabel");
const resultSummary = document.querySelector("#resultSummary");
const resultBadge = document.querySelector("#resultBadge");
const resultSlice = document.querySelector("#resultSlice");
const listenTitle = document.querySelector("#listenTitle");
const listenSubtitle = document.querySelector("#listenSubtitle");
const qualityText = document.querySelector("#qualityText");
const sweetnessStars = document.querySelector("#sweetnessStars");

const labels = [
  { key: "unripe", label: "偏生", className: "unripe" },
  { key: "ripe", label: "适熟", className: "ripe" },
  { key: "perfect", label: "完美", className: "perfect" },
  { key: "overripe_mealy", label: "过熟/粉化", className: "warn" },
  { key: "hollow_or_damaged", label: "空心/损伤", className: "risk" },
];

let audioContext;
let analyser;
let mediaStream;
let sourceNode;
let recorderNode;
let silentGain;
let recordingSamples = [];
let liveEnergy = [];
let rafId;
let recordingStartedAt = 0;
let currentResult = null;
let sweetness = 4;

function showPage(name) {
  pages.forEach((page) => {
    page.classList.toggle("active", page.dataset.page === name);
  });

  app.dataset.current = name;
  document.querySelector(".history-button").style.display = name === "home" ? "grid" : "none";

  if (name === "history") renderHistory();
}

async function startRecording() {
  stopRecording(false);
  showPage("listening");
  resetRecordingUi();

  if (!navigator.mediaDevices?.getUserMedia) {
    useDemoResult("当前浏览器不支持麦克风，已使用演示数据。");
    return;
  }

  try {
    mediaStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });

    audioContext = new AudioContext();
    await audioContext.resume();

    sourceNode = audioContext.createMediaStreamSource(mediaStream);
    analyser = audioContext.createAnalyser();
    analyser.fftSize = 1024;
    sourceNode.connect(analyser);

    recorderNode = audioContext.createScriptProcessor(2048, 1, 1);
    silentGain = audioContext.createGain();
    silentGain.gain.value = 0;
    sourceNode.connect(recorderNode);
    recorderNode.connect(silentGain);
    silentGain.connect(audioContext.destination);

    recordingSamples = [];
    liveEnergy = [];
    recordingStartedAt = performance.now();

    recorderNode.onaudioprocess = (event) => {
      const input = event.inputBuffer.getChannelData(0);
      recordingSamples.push(new Float32Array(input));
    };

    listenTitle.textContent = "正在听瓜";
    listenSubtitle.textContent = "请轻拍西瓜 2-3 次，系统会自动识别敲击声";
    qualityText.textContent = "正在监听敲击声";

    drawLiveAudio();

    window.clearTimeout(startRecording.timer);
    startRecording.timer = window.setTimeout(() => finishRecording(), 6500);
  } catch (error) {
    useDemoResult("无法使用麦克风，已使用演示数据。iPhone 需通过 HTTPS 打开。");
  }
}

function stopRecording(keepPage = true) {
  window.clearTimeout(startRecording.timer);
  cancelAnimationFrame(rafId);

  if (recorderNode) {
    recorderNode.disconnect();
    recorderNode.onaudioprocess = null;
    recorderNode = null;
  }

  if (silentGain) {
    silentGain.disconnect();
    silentGain = null;
  }

  if (sourceNode) {
    sourceNode.disconnect();
    sourceNode = null;
  }

  if (mediaStream) {
    mediaStream.getTracks().forEach((track) => track.stop());
    mediaStream = null;
  }

  if (audioContext) {
    audioContext.close();
    audioContext = null;
  }

  if (!keepPage) return;
}

function finishRecording() {
  const sampleRate = audioContext?.sampleRate || 44100;
  const samples = mergeSamples(recordingSamples);
  stopRecording();

  if (samples.length < sampleRate * 0.8) {
    useDemoResult("录音太短，已使用演示数据。");
    return;
  }

  const analysis = analyzeAudio(samples, sampleRate);
  currentResult = buildResult(analysis);
  saveHistory(currentResult);
  renderResult(currentResult);
  showPage("result");
}

function mergeSamples(chunks) {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const merged = new Float32Array(total);
  let offset = 0;

  chunks.forEach((chunk) => {
    merged.set(chunk, offset);
    offset += chunk.length;
  });

  return merged;
}

function drawLiveAudio() {
  if (!analyser) return;

  const data = new Uint8Array(analyser.fftSize);
  analyser.getByteTimeDomainData(data);

  let sum = 0;
  for (const value of data) {
    const normalized = (value - 128) / 128;
    sum += normalized * normalized;
  }

  const rms = Math.sqrt(sum / data.length);
  liveEnergy.push(rms);
  if (liveEnergy.length > 160) liveEnergy.shift();

  waveformBars.forEach((bar, index) => {
    const src = liveEnergy[Math.max(0, liveEnergy.length - 1 - index * 4)] || 0.02;
    const height = Math.max(12, Math.min(94, src * 420));
    bar.style.height = `${height}%`;
  });

  const taps = estimateTapCountFromEnergy(liveEnergy);
  updateTapProgress(taps);
  qualityText.textContent = taps > 0 ? `已识别 ${Math.min(taps, 5)} 次有效敲击` : "等待敲击声";

  rafId = requestAnimationFrame(drawLiveAudio);
}

function estimateTapCountFromEnergy(energy) {
  if (energy.length < 8) return 0;

  const baseline = median(energy) || 0.02;
  let count = 0;
  let cooldown = 0;

  energy.forEach((value) => {
    if (cooldown > 0) {
      cooldown -= 1;
      return;
    }

    if (value > Math.max(0.06, baseline * 3.8)) {
      count += 1;
      cooldown = 16;
    }
  });

  return count;
}

function updateTapProgress(count) {
  tapDots.forEach((dot, index) => {
    dot.classList.toggle("active", index < Math.min(count, tapDots.length));
  });
}

function analyzeAudio(samples, sampleRate) {
  const frameSize = Math.floor(sampleRate * 0.02);
  const hop = Math.floor(sampleRate * 0.01);
  const energies = [];

  for (let i = 0; i + frameSize < samples.length; i += hop) {
    let sum = 0;
    let peak = 0;
    for (let j = i; j < i + frameSize; j += 1) {
      const value = samples[j];
      sum += value * value;
      peak = Math.max(peak, Math.abs(value));
    }
    energies.push({ t: i / sampleRate, rms: Math.sqrt(sum / frameSize), peak });
  }

  const noise = median(energies.slice(0, Math.min(25, energies.length)).map((x) => x.rms)) || 0.004;
  const threshold = Math.max(0.035, noise * 5);
  const tapFrames = [];
  let cooldownUntil = -1;

  energies.forEach((frame, index) => {
    if (index < cooldownUntil) return;
    if (frame.rms > threshold) {
      tapFrames.push(index);
      cooldownUntil = index + 24;
    }
  });

  const taps = tapFrames.slice(0, 5).map((frameIndex) => {
    const start = Math.max(0, Math.floor(energies[frameIndex].t * sampleRate) - Math.floor(sampleRate * 0.03));
    const end = Math.min(samples.length, start + Math.floor(sampleRate * 0.55));
    const segment = samples.slice(start, end);
    return analyzeTap(segment, sampleRate);
  });

  const usableTaps = taps.length > 0 ? taps : [analyzeTap(samples.slice(0, Math.min(samples.length, sampleRate)), sampleRate)];
  const centroids = usableTaps.map((tap) => tap.centroid);
  const decays = usableTaps.map((tap) => tap.decayMs);
  const peaks = usableTaps.map((tap) => tap.peak);
  const consistency = 1 - Math.min(1, standardDeviation(centroids) / 900);
  const snr = 20 * Math.log10((Math.max(...peaks, 0.001) + 0.0001) / (noise + 0.0001));

  return {
    tapCount: usableTaps.length,
    centroid: average(centroids),
    decayMs: average(decays),
    consistency,
    snr,
    clipping: samples.filter((value) => Math.abs(value) > 0.98).length / samples.length,
  };
}

function analyzeTap(segment, sampleRate) {
  const n = Math.min(2048, segment.length);
  let weighted = 0;
  let total = 0;
  let peak = 0;

  for (let k = 4; k < 120; k += 1) {
    const freq = (k * sampleRate) / n;
    if (freq < 80 || freq > 2600) continue;

    let real = 0;
    let imag = 0;
    for (let i = 0; i < n; i += 2) {
      const angle = (2 * Math.PI * k * i) / n;
      real += segment[i] * Math.cos(angle);
      imag -= segment[i] * Math.sin(angle);
    }

    const mag = Math.sqrt(real * real + imag * imag);
    weighted += freq * mag;
    total += mag;
  }

  const centroid = total > 0 ? weighted / total : 600;

  const window = Math.max(64, Math.floor(sampleRate * 0.025));
  const env = [];
  for (let i = 0; i + window < segment.length; i += window) {
    let sum = 0;
    for (let j = i; j < i + window; j += 1) sum += segment[j] * segment[j];
    env.push(Math.sqrt(sum / window));
  }

  peak = Math.max(...env, 0.001);
  const limit = peak * 0.25;
  const decayIndex = env.findIndex((value, index) => index > 1 && value < limit);

  return {
    centroid,
    decayMs: decayIndex > 0 ? decayIndex * 25 : 520,
    peak,
  };
}

function buildResult(analysis) {
  const quality = clamp((analysis.snr - 6) / 18, 0.2, 1);
  const resonance = clamp(1 - Math.abs(analysis.centroid - 620) / 900, 0, 1);
  const decayIdeal = clamp(1 - Math.abs(analysis.decayMs - 360) / 420, 0, 1);
  const stability = clamp(analysis.consistency, 0, 1);
  const overSoft = clamp((260 - analysis.decayMs) / 220, 0, 1);
  const tooHard = clamp((analysis.centroid - 1050) / 850, 0, 1);
  const hollowRisk = clamp((0.55 - stability) * 1.6 + (analysis.clipping > 0.02 ? 0.2 : 0), 0, 1);

  const raw = {
    unripe: 0.18 + tooHard * 0.55,
    ripe: 0.34 + resonance * 0.28 + decayIdeal * 0.16,
    perfect: 0.12 + resonance * 0.28 + decayIdeal * 0.24 + stability * 0.24 + quality * 0.12,
    overripe_mealy: 0.08 + overSoft * 0.62,
    hollow_or_damaged: 0.05 + hollowRisk * 0.7,
  };

  if (analysis.tapCount < 2) {
    raw.perfect *= 0.55;
    raw.hollow_or_damaged += 0.12;
  }

  const probabilities = normalize(raw);
  const bestKey = Object.entries(probabilities).sort((a, b) => b[1] - a[1])[0][0];
  const confidence = Math.round(probabilities[bestKey] * 100);
  const best = labels.find((item) => item.key === bestKey);

  return {
    id: crypto.randomUUID?.() || String(Date.now()),
    createdAt: new Date().toISOString(),
    label: best.label,
    key: best.key,
    confidence,
    probabilities,
    analysis,
    summary: getSummary(best.key, confidence, analysis),
    feedback: null,
  };
}

function getSummary(key, confidence, analysis) {
  if (confidence < 45) return "这次声音信号不够稳定，建议换个位置再测一次。";
  if (key === "perfect") return "回响清晰，多次敲击稳定，内部质地信号理想。";
  if (key === "ripe") return "成熟度信号较好，建议结合地斑和重量判断。";
  if (key === "unripe") return "声音偏硬或偏尖，可能还没到理想成熟状态。";
  if (key === "overripe_mealy") return "声音衰减较快，可能存在粉化、沙化或过熟。";
  return "多次敲击差异较大，可能有空心或内部损伤风险。";
}

function renderResult(result) {
  resultLabel.textContent = result.confidence < 45 ? "不太确定" : result.label;
  resultSummary.textContent = result.summary;
  resultBadge.textContent = result.key === "hollow_or_damaged" ? "!" : "✓";
  resultSlice.className = `melon-slice ${result.key}`;

  probabilityCard.innerHTML = labels
    .map((item) => {
      const percent = Math.round(result.probabilities[item.key] * 100);
      return `
        <div class="probability-line ${item.className}">
          <span>${item.label}</span>
          <strong>${percent}%</strong>
          <i style="width: ${percent}%"></i>
        </div>
      `;
    })
    .join("");
}

function useDemoResult(message) {
  stopRecording();
  const demo = buildResult({
    tapCount: 3,
    centroid: 640,
    decayMs: 350,
    consistency: 0.82,
    snr: 16,
    clipping: 0,
  });
  demo.summary = message;
  currentResult = demo;
  saveHistory(currentResult);
  renderResult(currentResult);
  showPage("result");
}

function saveHistory(result) {
  const history = getHistory().filter((item) => item.id !== result.id);
  history.unshift(result);
  localStorage.setItem("watermelone.history", JSON.stringify(history.slice(0, 20)));
}

function getHistory() {
  try {
    return JSON.parse(localStorage.getItem("watermelone.history") || "[]");
  } catch {
    return [];
  }
}

function renderHistory() {
  const history = getHistory();

  if (history.length === 0) {
    historyList.innerHTML = `<article class="history-empty">还没有检测记录</article>`;
    return;
  }

  historyList.innerHTML = history
    .map((item) => {
      const date = new Date(item.createdAt);
      const time = `${date.getMonth() + 1}-${date.getDate()} ${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
      return `
        <article class="history-item" data-history-id="${item.id}">
          <strong>${item.label}</strong>
          <span>${time} · 置信度 ${item.confidence}%${item.feedback ? " · 已反馈" : " · 待反馈"}</span>
        </article>
      `;
    })
    .join("");
}

function submitFeedback() {
  if (!currentResult) return showPage("home");

  const actual = document.querySelector('[data-choice-group="actual"] .chip.selected')?.dataset.value || "完美";
  const texture = document.querySelector('[data-choice-group="texture"] .chip.selected')?.dataset.value || "脆";

  currentResult.feedback = { actual, texture, sweetness, submittedAt: new Date().toISOString() };
  saveHistory(currentResult);
  showPage("history");
}

function resetRecordingUi() {
  listenTitle.textContent = "准备录音";
  listenSubtitle.textContent = "请允许麦克风权限，然后轻拍西瓜 2-3 次";
  qualityText.textContent = "手机靠近西瓜 5-15 cm";
  updateTapProgress(0);
  waveformBars.forEach((bar, index) => {
    bar.style.height = `${20 + ((index * 13) % 58)}%`;
  });
}

function updateSweetness() {
  sweetness = sweetness >= 5 ? 1 : sweetness + 1;
  sweetnessStars.textContent = "★★★★★".slice(0, sweetness) + "☆☆☆☆☆".slice(0, 5 - sweetness);
}

function normalize(values) {
  const total = Object.values(values).reduce((sum, value) => sum + value, 0) || 1;
  return Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value / total]));
}

function average(values) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function standardDeviation(values) {
  const mean = average(values);
  return Math.sqrt(average(values.map((value) => (value - mean) ** 2)));
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

document.addEventListener("click", (event) => {
  const chip = event.target.closest(".chip");
  if (chip) {
    chip.parentElement.querySelectorAll(".chip").forEach((item) => item.classList.remove("selected"));
    chip.classList.add("selected");
    return;
  }

  const historyItem = event.target.closest("[data-history-id]");
  if (historyItem) {
    const selected = getHistory().find((item) => item.id === historyItem.dataset.historyId);
    if (selected) {
      currentResult = selected;
      renderResult(selected);
      showPage("result");
    }
    return;
  }

  const button = event.target.closest("[data-action]");
  if (!button) return;

  const action = button.dataset.action;

  if (action === "start") startRecording();
  if (action === "stop-recording") finishRecording();
  if (action === "result") showPage("result");
  if (action === "feedback") showPage("feedback");
  if (action === "history") showPage("history");
  if (action === "submit-feedback") submitFeedback();
  if (action === "rate") updateSweetness();
  if (action === "home" || action === "reset") {
    stopRecording();
    showPage("home");
  }
});

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("./service-worker.js").catch(() => {});
}

renderHistory();
