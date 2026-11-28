const $ = (id) => document.getElementById(id);
const form = $("chatForm"), input = $("message"), conversation = $("conversation");
const welcome = $("welcome"), sendBtn = $("sendBtn"), dialog = $("setupDialog");

let me = { type: "user", remaining: 0 };
let chats = [];               // [{id, title, updated}]
let current = newChat();      // {id, title, messages:[{role, content}], updated}

function rid() { return Array.from(crypto.getRandomValues(new Uint8Array(9)), b => b.toString(16).padStart(2, "0")).join(""); }
function newChat() { return { id: rid(), title: "New chat", messages: [], updated: Date.now() }; }
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
const scrollEnd = () => window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });

// ---------- Storage: chats are saved on THIS device (localStorage). Use Save/Load backup to copy them. ----------
const ME_CACHE = "dax_me_cache";
const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const MAX_LOCAL_CHATS = 100;
// Guests keep their old key so existing chats stay; each account gets its own key on this device.
const chatsKey = () => me.type === "guest" ? "dax_ai_guest_chats_v1" : "dax_chats_v2:" + (me.email || "user");
const lsAll = () => { const a = lsGet(chatsKey(), []); return Array.isArray(a) ? a : []; };
function lsSave(arr) {
  try { localStorage.setItem(chatsKey(), JSON.stringify(arr.slice(0, MAX_LOCAL_CHATS))); return true; }
  catch { alert("This device's storage is full, so the chat could not be saved. Use Save backup, then delete some old chats."); return false; }
}

async function listChats() { return lsAll().map(({ id, title, updated }) => ({ id, title, updated })).sort((a, b) => b.updated - a.updated); }
async function loadChat(id) { return lsAll().find(c => c.id === id) || null; }
async function saveChat(chat) {
  chat.updated = Date.now();
  const all = lsAll().filter(c => c.id !== chat.id);
  all.unshift(chat); lsSave(all);
}
async function deleteChat(id) { lsSave(lsAll().filter(c => c.id !== id)); }
const saveChatSafe = saveChat;

// ---------- Backup: download all chats as a file, or load them back ----------
const isThumb = (s) => typeof s === "string" && s.length < 120000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s);
function cleanChat(c) {
  if (!c || typeof c.id !== "string" || !/^[a-zA-Z0-9_-]{6,40}$/.test(c.id) || !Array.isArray(c.messages)) return null;
  const messages = c.messages.filter(m => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .map(m => ({ role: m.role, content: m.content.slice(0, 20000), ...(isThumb(m.image) ? { image: m.image } : {}), ...(typeof m.fileName === "string" ? { fileName: m.fileName.slice(0, 100) } : {}) }));
  return { id: c.id, title: String(c.title || "Chat").slice(0, 80), updated: Number(c.updated) || Date.now(), messages };
}
function saveBackup() {
  const data = { app: "dax-ai", version: 2, exported: new Date().toISOString(), email: me.email || null, account: me.email ? lsGet("dax_account:" + me.email, null) : null, chats: lsAll() };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" }));
  const a = el("a"); a.href = url; a.download = `dax-ai-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  ["saveAllBtn", "backupSave"].forEach(id => { const b = $(id), t = b.textContent; b.textContent = "✓ Saved to your device"; setTimeout(() => { b.textContent = t; }, 2200); });
}
async function loadBackup(file) {
  try {
    const data = JSON.parse(await file.text());
    if (data?.app !== "dax-ai" || !Array.isArray(data.chats)) throw new Error("bad file");
    const acc = data.account;
    if (data.email && acc && /^[a-f0-9]{32}$/.test(acc.salt) && /^[a-f0-9]{128}$/.test(acc.hash))
      lsSet("dax_account:" + String(data.email).toLowerCase(), { salt: acc.salt, hash: acc.hash, created: acc.created });
    const byId = new Map(lsAll().map(c => [c.id, c]));
    let added = 0;
    for (const raw of data.chats) {
      const c = cleanChat(raw); if (!c) continue;
      const old = byId.get(c.id);
      if (!old || c.updated > old.updated) { byId.set(c.id, c); added++; }
    }
    lsSave([...byId.values()].sort((a, b) => b.updated - a.updated));
    await refreshList();
    alert(`Backup loaded. ${added} chat${added === 1 ? "" : "s"} added or updated.`);
  } catch { alert("That doesn't look like a Dax AI backup file."); }
}

// ---------- Rendering ----------
function renderList() {
  const list = $("chatList"); list.innerHTML = "";
  if (!chats.length) { list.appendChild(el("div", "chat-empty", "No saved chats yet.")); return; }
  chats.forEach(c => {
    const row = el("div", "chat-item" + (c.id === current.id ? " active" : ""));
    const open = el("button", "open", c.title); open.type = "button"; open.title = c.title;
    open.addEventListener("click", () => openChat(c.id));
    const del = el("button", "del", "✕"); del.type = "button"; del.setAttribute("aria-label", "Delete chat");
    del.addEventListener("click", async e => {
      e.stopPropagation();
      if (!confirm("Delete this chat?")) return;
      await deleteChat(c.id);
      if (c.id === current.id) { current = newChat(); renderConversation(); }
      await refreshList();
    });
    row.append(open, del); list.appendChild(row);
  });
}
async function refreshList() { chats = await listChats(); renderList(); }

function appendUser(text, image, fileName) {
  const t = el("article", "turn"), b = el("div", "user-bubble");
  if (fileName) b.appendChild(el("span", "file-tag", "📄 " + fileName));
  if (image) { const im = el("img"); im.src = image; im.alt = "Attached photo"; b.appendChild(im); }
  if (text) b.appendChild(document.createTextNode(text));
  t.appendChild(b); conversation.appendChild(t); return t;
}
function appendAnswer(turn, m) {
  const wrap = el("div");
  wrap.appendChild(el("div", "answer-label", "✳ DAX AI · ANSWER"));
  if (m.content) wrap.appendChild(el("div", "answer-content" + (m.error ? " error" : ""), m.content));
  if (m.warning) wrap.appendChild(el("div", "warning", m.warning));
  turn.appendChild(wrap);
}
function renderConversation() {
  conversation.innerHTML = "";
  welcome.hidden = current.messages.length > 0;
  for (let i = 0; i < current.messages.length; i++) {
    const m = current.messages[i];
    if (m.role === "user") { const t = appendUser(m.content, m.image, m.fileName); const n = current.messages[i + 1]; if (n && n.role === "assistant") { appendAnswer(t, n); i++; } }
    else { const t = el("article", "turn"); conversation.appendChild(t); appendAnswer(t, m); }
  }
  renderList();
  window.scrollTo(0, 0);
}
async function openChat(id) {
  const chat = await loadChat(id);
  if (!chat) return;
  current = chat; renderConversation();
  closeSidebar();
}

// ---------- Who / limits ----------
function renderWho() {
  const prefix = me.type === "guest" ? "Guest · " : "";
  $("whoText").textContent = `${prefix}${me.remaining} messages left today`;
  $("logoutBtn").textContent = me.type === "guest" ? "Sign up / Log in" : "Log out";
  $("whoEmail").textContent = me.email ? `Signed in as ${me.email}` : "";
}
// Keep a scrambled copy of the account on this device so it can be restored if the server forgets it.
async function rememberAccount() {
  if (me.type !== "user" || !me.email || !navigator.onLine) return;
  try { const r = await fetch("/api/account-record"); if (r.ok) lsSet("dax_account:" + me.email, await r.json()); } catch {}
}
async function loadMe() {
  try {
    const r = await fetch("/api/me");
    if (r.status === 401) { location.href = "/login"; return; }
    me = await r.json(); renderWho(); lsSet(ME_CACHE, me);
    if (me.email) $("whoText").title = me.email;
  } catch {
    const c = lsGet(ME_CACHE, null);
    if (c) { me = c; renderWho(); }
  }
}

async function checkHealth() {
  try {
    const r = await fetch("/api/health");
    if (r.status === 401) { location.href = "/login"; return; }
    const d = await r.json();
    const ready = Boolean(d.configured?.gemini);
    ["gemini"].forEach(key => { const e = $("dot-" + key); if (e) e.classList.toggle("ready", Boolean(d.configured?.[key])); });
    $("statusTitle").textContent = ready ? "Dax AI connected" : "AI not configured";
    $("statusText").textContent = ready ? "Gemini ready" : "Add your Gemini key to the server";
    document.querySelector(".status-light").classList.toggle("ready", ready);
  } catch {
    const off = !navigator.onLine;
    $("statusTitle").textContent = off ? "You're offline" : "Server not connected";
    $("statusText").textContent = off ? "Basic replies still work" : "Start the app server first";
  }
}

// ---------- Sending ----------
function textHistory() {
  return current.messages.slice(-10).map(m => ({ role: m.role, content: m.content }));
}

// ---------- Photos: shrink on this device, send to Gemini, keep a small thumbnail in the chat ----------
const PHOTO_DEFAULT = "Scan this photo.";
let pendingPhoto = null;   // { data: base64 JPEG, thumb: small data URL }
function setPhoto(p) { pendingPhoto = p || null; $("photoPreview").hidden = !p; if (p) $("photoThumb").src = p.thumb; }
function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("bad image")); };
    img.src = url;
  });
}
function scaleJpeg(img, maxSide, quality) {
  const w0 = img.naturalWidth, h0 = img.naturalHeight, k = Math.min(1, maxSide / Math.max(w0, h0));
  const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w0 * k)); c.height = Math.max(1, Math.round(h0 * k));
  const ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", quality);
}
async function preparePhoto(file) {
  if (!file.type.startsWith("image/")) throw new Error("not an image");
  const img = await loadImage(file);
  let full = scaleJpeg(img, 1280, 0.85);
  if (full.length > 3000000) full = scaleJpeg(img, 1024, 0.7);
  return { data: full.split(",")[1], thumb: scaleJpeg(img, 200, 0.7) };
}
async function onPhotoPicked(e) {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  try { setPhoto(await preparePhoto(f)); input.focus(); } catch { alert("Couldn't read that photo. Try a JPG or PNG."); }
}
$("photoInput").addEventListener("change", onPhotoPicked);
$("cameraInput").addEventListener("change", onPhotoPicked);

// ---------- Files: PDFs go to Gemini to read; text files are sent as text ----------
const FILE_DEFAULT = "Summarize this file.";
let pendingFile = null;   // { name, mimeType, data } for a PDF, or { name, text } for a text file
function setFile(f) { pendingFile = f || null; $("fileChip").hidden = !f; if (f) $("fileChipName").textContent = "📄 " + f.name; }
async function prepareFile(file) {
  const name = file.name.slice(0, 100);
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
    if (file.size > 2800000) throw new Error("That PDF is over 2.8 MB. Try a smaller one.");
    const data = await new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result).split(",")[1]); r.onerror = reject; r.readAsDataURL(file); });
    return { name, mimeType: "application/pdf", data };
  }
  if (file.size > 400000) throw new Error("Text files can be up to about 400 KB.");
  const text = await file.text();
  if (text.includes("\u0000")) throw new Error("That doesn't look like a PDF or text file.");
  return { name, text: text.slice(0, 40000) };
}
$("fileInput").addEventListener("change", async e => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  try { setFile(await prepareFile(f)); input.focus(); } catch (err) { alert(err.message || "Couldn't read that file."); }
});
$("fileRemove").addEventListener("click", () => setFile(null));

// ---------- The + menu ----------
const plusBtn = $("plusBtn"), plusMenu = $("plusMenu");
function setPlus(open) { plusMenu.hidden = !open; plusBtn.setAttribute("aria-expanded", String(open)); }
plusBtn.addEventListener("click", e => { e.stopPropagation(); setPlus(plusMenu.hidden); });
document.addEventListener("click", e => { if (!plusMenu.hidden && !plusMenu.contains(e.target)) setPlus(false); });
document.addEventListener("keydown", e => { if (e.key === "Escape") setPlus(false); });
plusMenu.addEventListener("click", e => {
  const b = e.target.closest("[data-act]"); if (!b) return;
  setPlus(false);
  const act = b.dataset.act;
  if (act === "photo") $("photoInput").click();
  else if (act === "camera") $("cameraInput").click();
  else if (act === "file") $("fileInput").click();
  else if (act === "research") { $("style").value = "research"; input.focus(); }
  else if (act === "template") { input.value = b.dataset.text.replace(/\\n/g, "\n"); input.dispatchEvent(new Event("input")); input.focus(); }
});
$("photoRemove").addEventListener("click", () => setPhoto(null));

async function offlineTurn(turn, text, photo, file) {
  const reply = { role: "assistant", content: window.daxOfflineReply(text, Boolean(photo || file)), warning: "Offline reply. Dax will answer fully once you're back online." };
  appendAnswer(turn, reply);
  current.messages.push({ role: "user", content: text, ...(photo ? { image: photo.thumb } : {}), ...(file ? { fileName: file.name } : {}) }, reply);
  if (current.title === "New chat") current.title = text.replace(/\s+/g, " ").slice(0, 40);
  await saveChatSafe(current);
  try { await refreshList(); } catch {}
  scrollEnd();
}

async function sendMessage(raw, photo, file) {
  const text = raw;
  if (!text.trim()) return;

  welcome.hidden = true;
  const turn = appendUser(text, photo?.thumb, file?.name);
  if (!navigator.onLine) { await offlineTurn(turn, text, photo, file); return; }
  const loading = el("div", "loading"); loading.innerHTML = "<span></span><span></span><span></span>";
  loading.appendChild(document.createTextNode(" Asking your AI team…"));
  turn.appendChild(loading); scrollEnd();
  sendBtn.disabled = true;

  const historyBefore = textHistory();
  try {
    const response = await fetch("/api/chat", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: text, style: $("style").value, history: historyBefore, image: photo ? { mimeType: "image/jpeg", data: photo.data } : undefined, file: file ? (file.text !== undefined ? { name: file.name, text: file.text } : { name: file.name, mimeType: file.mimeType, data: file.data }) : undefined })
    });
    if (response.status === 401) { location.href = "/login"; return; }
    const data = await response.json();
    loading.remove();
    const ok = response.ok && data.combined;
    if (!ok) {
      appendAnswer(turn, { content: data.error || `Request failed (${response.status}).`, error: true });
      input.value = [PHOTO_DEFAULT, FILE_DEFAULT].includes(raw) ? "" : raw; setPhoto(photo); setFile(file);   // let them retry; failed turns aren't saved
    } else {
      const reply = { role: "assistant", content: data.combined, warning: data.synthesisWarning || undefined };
      appendAnswer(turn, reply);
      current.messages.push({ role: "user", content: text, ...(photo ? { image: photo.thumb } : {}), ...(file ? { fileName: file.name } : {}) }, reply);
      if (current.title === "New chat") current.title = text.replace(/\s+/g, " ").slice(0, 40);
      me.remaining = data.remaining;
      renderWho();
      await saveChat(current);
      await refreshList();
    }
  } catch (e) {
    loading.remove();
    if (!navigator.onLine) { await offlineTurn(turn, text, photo, file); return; }
    appendAnswer(turn, { content: `Couldn't reach the app server. Make sure it is running, then try again. ${e.message}`, error: true });
    input.value = [PHOTO_DEFAULT, FILE_DEFAULT].includes(raw) ? "" : raw; setPhoto(photo); setFile(file);
  } finally {
    sendBtn.disabled = false; input.focus(); scrollEnd();
  }
}

form.addEventListener("submit", async e => {
  e.preventDefault();
  const message = input.value.trim(), photo = pendingPhoto, file = pendingFile;
  if ((!message && !photo && !file) || sendBtn.disabled) return;
  input.value = ""; input.style.height = "auto"; setPhoto(null); setFile(null);
  await sendMessage(message || (file ? FILE_DEFAULT : PHOTO_DEFAULT), photo, file);
});
input.addEventListener("input", () => { input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 180) + "px"; });
input.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey && !/Mobi|Android/i.test(navigator.userAgent)) { e.preventDefault(); form.requestSubmit(); } });
document.querySelectorAll("[data-prompt]").forEach(btn => btn.addEventListener("click", () => {
  input.value = btn.dataset.prompt; input.focus(); input.setSelectionRange(input.value.length, input.value.length);
}));
const settingsDialog = $("settingsDialog");
$("settingsBtn").addEventListener("click", () => { closeSidebar(); renderWho(); settingsDialog.showModal(); });
$("closeSettings").addEventListener("click", () => settingsDialog.close());
settingsDialog.addEventListener("click", e => { if (e.target === settingsDialog) settingsDialog.close(); });   // tap outside to close
$("setupBtn").addEventListener("click", () => { settingsDialog.close(); dialog.showModal(); });
$("closeDialog").addEventListener("click", () => dialog.close());
$("gotIt").addEventListener("click", () => dialog.close());
$("newChat").addEventListener("click", () => {
  current = newChat(); renderConversation(); input.value = "";
  closeSidebar();
});
// Chat switcher (mobile drawer): open with ☰, close with Cancel, tap outside, or Escape.
function setSidebar(open) {
  $("sidebar").classList.toggle("open", open);
  $("sidebarBackdrop").classList.toggle("show", open);
}
function closeSidebar() { setSidebar(false); }
$("mobileMenu").addEventListener("click", () => setSidebar(!$("sidebar").classList.contains("open")));
$("cancelMenu").addEventListener("click", closeSidebar);
$("sidebarBackdrop").addEventListener("click", closeSidebar);
document.addEventListener("keydown", e => { if (e.key === "Escape") closeSidebar(); });
$("logoutBtn").addEventListener("click", async () => { await fetch("/api/logout", { method: "POST" }); location.href = "/login"; });

// ---------- Welcome message (once per browser session) ----------
function showWelcome() {
  try { if (sessionStorage.getItem("dax_welcomed")) return; sessionStorage.setItem("dax_welcomed", "1"); } catch {}
  const hour = new Date().getHours();
  const greet = hour < 5 ? "Hello" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const name = me.email ? me.email.split("@")[0] : "";
  $("welcomeTitle").textContent = name ? `${greet}, ${name}! 👋` : `${greet}! 👋`;
  $("welcomeSub").textContent = me.type === "guest"
    ? `Welcome to Dax AI. You have ${me.remaining} free guest messages today. Your chats are saved on this device.`
    : `Welcome back to Dax AI. You have ${me.remaining} messages left today.`;
  const t = $("welcomeToast");
  const hide = () => { t.classList.remove("show"); setTimeout(() => { t.hidden = true; }, 300); };
  t.hidden = false;
  requestAnimationFrame(() => t.classList.add("show"));
  $("welcomeClose").addEventListener("click", hide);
  setTimeout(hide, 6000);
}

// ---------- Install (PWA) ----------
let deferredPrompt = null;
const installBtn = $("installBtn");
const isStandalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
if (!isStandalone) {
  if (isIOS) installBtn.hidden = false;
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); deferredPrompt = e; installBtn.hidden = false; });
}
installBtn.addEventListener("click", async () => {
  if (deferredPrompt) { deferredPrompt.prompt(); await deferredPrompt.userChoice; deferredPrompt = null; installBtn.hidden = true; }
  else if (isIOS) $("iosDialog").showModal();
});
$("closeIos").addEventListener("click", () => $("iosDialog").close());
window.addEventListener("appinstalled", () => { installBtn.hidden = true; });
if ("serviceWorker" in navigator) window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));

$("backupSave").addEventListener("click", saveBackup);
$("saveAllBtn").addEventListener("click", saveBackup);
$("backupLoad").addEventListener("click", () => $("backupFile").click());
$("backupFile").addEventListener("change", async e => { const f = e.target.files[0]; e.target.value = ""; if (f) await loadBackup(f); });
try { navigator.storage?.persist?.(); } catch {}   // asks the browser not to clear saved chats automatically

// ---------- Online / offline ----------
function updateOnline() {
  $("offlineBar").hidden = navigator.onLine;
  if (navigator.onLine) { checkHealth(); loadMe().then(rememberAccount); }
  else { $("statusTitle").textContent = "You're offline"; $("statusText").textContent = "Basic replies still work"; }
}
window.addEventListener("online", updateOnline);
window.addEventListener("offline", updateOnline);
$("offlineBar").hidden = navigator.onLine;

// ---------- Start ----------
(async () => { checkHealth(); await loadMe(); rememberAccount(); await refreshList(); renderConversation(); showWelcome(); })();
