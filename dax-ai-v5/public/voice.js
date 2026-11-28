// ---------- Voice chat (Gemini Live, via the server's /api/live proxy) ----------
(() => {
  const btn = $("voiceBtn"), overlay = $("voiceOverlay"), orb = $("voiceOrb");
  const statusEl = $("voiceStatus"), txEl = $("voiceTranscript"), endBtn = $("voiceEnd");
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!navigator.mediaDevices?.getUserMedia || !AC || !window.WebSocket) { btn.hidden = true; return; }

  const WORKLET = 'class P extends AudioWorkletProcessor{process(i){const c=i[0]&&i[0][0];if(c)this.port.postMessage(c.slice(0));return true}}registerProcessor("pcm-capture",P);';
  let ws, micStream, micCtx, micNode, playCtx, nextTime = 0, sources = new Set();
  let active = false, ready = false, turns = [], uBuf = "", aBuf = "", pending = [], pendingLen = 0;

  const setState = (cls, text) => { orb.className = "voice-orb " + cls; if (text) statusEl.textContent = text; };
  const b64 = (buf) => { let s = ""; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = (b) => { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };

  // Float32 at the mic's sample rate -> 16 kHz Int16 (averaging samples to avoid harsh aliasing)
  function toPcm16k(f, inRate) {
    const ratio = inRate / 16000, n = Math.floor(f.length / ratio), out = new Int16Array(n);
    for (let i = 0; i < n; i++) {
      const start = Math.floor(i * ratio), end = Math.max(start + 1, Math.min(f.length, Math.floor((i + 1) * ratio)));
      let sum = 0; for (let j = start; j < end; j++) sum += f[j];
      out[i] = Math.max(-1, Math.min(1, sum / (end - start))) * 0x7fff;
    }
    return out;
  }

  function renderTranscript() {
    const lines = [...turns.slice(-4)];
    if (uBuf.trim()) lines.push({ role: "user", content: uBuf.trim() });
    if (aBuf.trim()) lines.push({ role: "assistant", content: aBuf.trim() });
    txEl.innerHTML = "";
    lines.slice(-4).forEach(l => txEl.appendChild(el("div", l.role === "user" ? "u" : "a", (l.role === "user" ? "You: " : "Dax: ") + l.content)));
    txEl.scrollTop = txEl.scrollHeight;
  }
  function flush() {
    if (uBuf.trim()) turns.push({ role: "user", content: uBuf.trim() });
    if (aBuf.trim()) turns.push({ role: "assistant", content: aBuf.trim() });
    uBuf = aBuf = ""; renderTranscript();
  }

  function stopPlayback() {
    sources.forEach(s => { try { s.onended = null; s.stop(); } catch {} });
    sources.clear(); nextTime = 0;
  }
  function play(data) {
    const u8 = unb64(data), i16 = new Int16Array(u8.buffer, 0, u8.length >> 1), f = new Float32Array(i16.length);
    for (let i = 0; i < i16.length; i++) f[i] = i16[i] / 32768;
    const buf = playCtx.createBuffer(1, f.length, 24000); buf.copyToChannel(f, 0);
    const src = playCtx.createBufferSource(); src.buffer = buf; src.connect(playCtx.destination);
    const now = playCtx.currentTime; if (nextTime < now + 0.02) nextTime = now + 0.05;
    src.start(nextTime); nextTime += buf.duration;
    sources.add(src);
    src.onended = () => { sources.delete(src); if (!sources.size && active && ready) setState("listening", "Listening… go ahead and talk"); };
    setState("speaking", "Dax is speaking…");
  }

  async function startMic() {
    micCtx = new AC(); await micCtx.resume();
    const url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }));
    await micCtx.audioWorklet.addModule(url); URL.revokeObjectURL(url);
    const src = micCtx.createMediaStreamSource(micStream);
    micNode = new AudioWorkletNode(micCtx, "pcm-capture");
    const mute = micCtx.createGain(); mute.gain.value = 0;
    src.connect(micNode); micNode.connect(mute); mute.connect(micCtx.destination);
    micNode.port.onmessage = (e) => {
      if (!ready || !ws || ws.readyState !== 1) return;
      pending.push(e.data); pendingLen += e.data.length;
      if (pendingLen < micCtx.sampleRate * 0.1) return;            // send ~100 ms at a time
      const all = new Float32Array(pendingLen); let o = 0;
      for (const c of pending) { all.set(c, o); o += c.length; }
      pending = []; pendingLen = 0;
      const pcm = toPcm16k(all, micCtx.sampleRate);
      ws.send('{"realtimeInput":{"audio":{"mimeType":"audio/pcm;rate=16000","data":"' + b64(pcm.buffer) + '"}}}');
    };
  }

  function onMessage(ev) {
    let m; try { m = JSON.parse(ev.data); } catch { return; }
    if (m.dax?.error) return finish(m.dax.error);
    if (m.dax?.ended) return finish(m.dax.ended === "time" ? "Voice session time limit reached." : "");
    if (m.setupComplete) { ready = true; setState("listening", "Listening… go ahead and talk"); return; }
    const sc = m.serverContent; if (!sc) return;
    if (sc.interrupted) { stopPlayback(); flush(); setState("listening", "Listening…"); }
    for (const p of sc.modelTurn?.parts || []) if (p.inlineData?.data) play(p.inlineData.data);
    if (sc.inputTranscription?.text) { if (aBuf.trim()) flush(); uBuf += sc.inputTranscription.text; renderTranscript(); }
    if (sc.outputTranscription?.text) { if (uBuf.trim() && !aBuf) { turns.push({ role: "user", content: uBuf.trim() }); uBuf = ""; } aBuf += sc.outputTranscription.text; renderTranscript(); }
    if (sc.turnComplete) flush();
  }

  async function open() {
    if (active) return;
    if (!navigator.onLine) { alert("Voice chat needs an internet connection."); return; }
    if (me.remaining <= 0) { alert("You're out of messages for today."); return; }
    active = true; ready = false; turns = []; uBuf = aBuf = ""; pending = []; pendingLen = 0; txEl.innerHTML = "";
    endBtn.textContent = "End"; overlay.hidden = false; setState("connecting", "Connecting…");
    playCtx = new AC(); playCtx.resume();                         // created inside the tap so iOS allows audio
    try {
      micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
      await startMic();
    } catch (e) { return finish("Couldn't use the microphone. Allow mic access in your browser and try again."); }
    if (!active) return;
    ws = new WebSocket((location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/api/live");
    ws.onmessage = onMessage;
    ws.onerror = () => { if (active) finish("Couldn't connect to voice. Try again."); };
    ws.onclose = () => { if (active) finish(ready ? "" : "Voice disconnected before it started."); };
  }

  // Ends the call. With an error message the overlay stays open so it can be read.
  async function finish(errMsg) {
    if (!active) return;
    active = false; ready = false;
    try { ws.onclose = ws.onerror = null; ws.close(); } catch {}
    stopPlayback();
    try { micNode?.disconnect(); } catch {}
    micStream?.getTracks().forEach(t => t.stop());
    try { micCtx?.close(); } catch {} try { playCtx?.close(); } catch {}
    flush();
    if (errMsg) { setState("error", errMsg); endBtn.textContent = "Close"; }
    else overlay.hidden = true;
    if (turns.length) {
      current.messages.push(...turns);
      if (current.title === "New chat") { const first = turns.find(t => t.role === "user"); current.title = (first ? first.content : "Voice chat").replace(/\s+/g, " ").slice(0, 40); }
      try { await saveChat(current); await refreshList(); } catch {}
      renderConversation();
    }
    try { await loadMe(); } catch {}
  }

  btn.addEventListener("click", open);
  endBtn.addEventListener("click", () => { if (active) finish(""); else overlay.hidden = true; });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !overlay.hidden) { if (active) finish(""); else overlay.hidden = true; } });
})();
