(() => {
  "use strict";

  const CFG = window.MEMORY_WALL_CONFIG || {};
  const SUPABASE_URL = (CFG.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const SUPABASE_ANON_KEY = (CFG.SUPABASE_ANON_KEY || "").trim();
  const STORAGE_BUCKET = CFG.STORAGE_BUCKET || "memories";
  const TABLE_NAME = CFG.TABLE_NAME || "memories";
  const MAX_AUDIO_SECONDS = Number(CFG.MAX_AUDIO_SECONDS) || 120;
  const MAX_PHOTO_INPUT_BYTES = 12 * 1024 * 1024;
  const MAX_AUDIO_INPUT_BYTES = 8 * 1024 * 1024;
  const MAX_MESSAGE_LENGTH = 400;
  const MAX_NAME_LENGTH = 40;
  const NAME_STORAGE_KEY = "memory_wall_friend_name";
  const TINTS = ["peach", "lavender", "sage", "butter", "sky", "rose"];

  const isCloudConfigured = Boolean(
    SUPABASE_URL &&
      SUPABASE_ANON_KEY &&
      /^https:\/\//i.test(SUPABASE_URL) &&
      !SUPABASE_URL.includes("YOUR_PROJECT")
  );

  // DOM references
  const els = {
    wallTitle: document.getElementById("wall-title"),
    wallSubtitle: document.getElementById("wall-subtitle"),
    modeBadge: document.getElementById("mode-badge"),
    modeLabel: document.getElementById("mode-label"),
    shareBtn: document.getElementById("share-btn"),
    refreshBtn: document.getElementById("refresh-btn"),
    footerNote: document.getElementById("footer-note"),

    form: document.getElementById("memory-form"),
    nameInput: document.getElementById("friend-name"),
    messageInput: document.getElementById("memory-message"),
    charCount: document.getElementById("char-count"),
    formError: document.getElementById("form-error"),
    postBtn: document.getElementById("post-btn"),
    postBtnText: document.querySelector(".btn-post-text"),
    postSpinner: document.querySelector(".btn-spinner"),

    photoDropLabel: document.getElementById("photo-drop-label"),
    photoInput: document.getElementById("photo-input"),
    photoPreviewWrap: document.getElementById("photo-preview-wrap"),
    photoPreviewImg: document.getElementById("photo-preview-img"),
    photoMeta: document.getElementById("photo-meta"),
    removePhotoBtn: document.getElementById("remove-photo-btn"),

    recordBtn: document.getElementById("record-btn"),
    recordingPanel: document.getElementById("recording-panel"),
    recTimer: document.getElementById("rec-timer"),
    stopRecordBtn: document.getElementById("stop-record-btn"),
    audioUploadFallback: document.getElementById("audio-upload-fallback"),
    audioFileInput: document.getElementById("audio-file-input"),
    audioPreviewWrap: document.getElementById("audio-preview-wrap"),
    composerAudioPlayer: document.getElementById("composer-audio-player"),
    removeAudioBtn: document.getElementById("remove-audio-btn"),

    postCount: document.getElementById("post-count"),
    loadingState: document.getElementById("loading-state"),
    wall: document.getElementById("memory-wall"),
    emptyState: document.getElementById("empty-state"),

    lightbox: document.getElementById("lightbox"),
    lightboxImg: document.getElementById("lightbox-img"),
    lightboxCaption: document.getElementById("lightbox-caption"),
    lightboxClose: document.getElementById("lightbox-close"),

    toast: document.getElementById("toast"),
  };

  // State
  const state = {
    photoBlob: null,
    photoExt: "jpg",
    photoMime: "image/jpeg",
    photoPreviewUrl: null,

    audioBlob: null,
    audioExt: "webm",
    audioMime: "audio/webm",
    audioDuration: 0,
    audioPreviewUrl: null,

    mediaRecorder: null,
    mediaStream: null,
    recordChunks: [],
    recordStartTs: 0,
    recordTimerId: null,
    isRecording: false,
    isSubmitting: false,

    activeAudio: null,
    activePlayerEl: null,
    renderedObjectUrls: [],
    toastTimerId: null,
  };

  // Initialization
  function init() {
    if (CFG.WALL_TITLE) {
      els.wallTitle.textContent = CFG.WALL_TITLE;
      document.title = CFG.WALL_TITLE;
    }
    if (CFG.WALL_SUBTITLE) {
      els.wallSubtitle.textContent = CFG.WALL_SUBTITLE;
    }

    updateConnectionBadge();
    restoreSavedName();
    bindEvents();
    updateCharCount();

    if (!window.MediaRecorder || !navigator.mediaDevices?.getUserMedia) {
      els.recordBtn.classList.add("hidden");
      els.audioUploadFallback.classList.remove("hidden");
    }

    loadAndRenderMemories();
  }

  function updateConnectionBadge() {
    if (isCloudConfigured) {
      els.modeBadge.classList.add("is-online");
      els.modeLabel.textContent = "Shared online";
      els.modeBadge.title = "Connected to online cloud storage — everyone with the link sees the same wall.";
      els.footerNote.textContent = "Saved online for everyone with this link";
    } else {
      els.modeBadge.classList.remove("is-online");
      els.modeLabel.textContent = "Local preview";
      els.modeBadge.title = "Add Supabase keys in config.js to share posts online across devices.";
      els.footerNote.textContent = "Local preview (saved in this browser) • connect Supabase in config.js to share online";
    }
  }

  function restoreSavedName() {
    try {
      const saved = localStorage.getItem(NAME_STORAGE_KEY);
      if (saved) els.nameInput.value = saved;
    } catch {
      // Ignore storage errors
    }
  }

  function persistName(name) {
    try {
      localStorage.setItem(NAME_STORAGE_KEY, name);
    } catch {
      // Ignore storage errors
    }
  }

  function bindEvents() {
    els.form.addEventListener("submit", handleSubmit);
    els.messageInput.addEventListener("input", updateCharCount);
    els.nameInput.addEventListener("input", clearError);
    els.messageInput.addEventListener("input", clearError);

    els.photoInput.addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (file) handlePhotoSelected(file);
      els.photoInput.value = "";
    });
    els.removePhotoBtn.addEventListener("click", clearPhoto);

    // Drag and drop on the Add photo pill
    ["dragenter", "dragover"].forEach((evt) => {
      els.photoDropLabel.addEventListener(evt, (e) => {
        e.preventDefault();
        els.photoDropLabel.classList.add("is-dragover");
      });
    });
    ["dragleave", "drop"].forEach((evt) => {
      els.photoDropLabel.addEventListener(evt, (e) => {
        e.preventDefault();
        els.photoDropLabel.classList.remove("is-dragover");
      });
    });
    els.photoDropLabel.addEventListener("drop", (e) => {
      const file = e.dataTransfer?.files?.[0];
      if (file) handlePhotoSelected(file);
    });

    els.recordBtn.addEventListener("click", toggleRecording);
    els.stopRecordBtn.addEventListener("click", stopRecording);
    els.removeAudioBtn.addEventListener("click", clearAudio);

    els.audioFileInput.addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (file) handleAudioFileSelected(file);
      els.audioFileInput.value = "";
    });

    els.shareBtn.addEventListener("click", handleShare);
    els.refreshBtn.addEventListener("click", () => loadAndRenderMemories(true));

    // Lightbox
    els.lightboxClose.addEventListener("click", closeLightbox);
    els.lightbox.addEventListener("click", (e) => {
      if (e.target === els.lightbox) closeLightbox();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !els.lightbox.classList.contains("hidden")) {
        closeLightbox();
      }
    });
  }

  function updateCharCount() {
    const len = els.messageInput.value.length;
    els.charCount.textContent = `${len} / ${MAX_MESSAGE_LENGTH}`;
  }

  function showError(msg) {
    els.formError.textContent = msg;
    els.formError.classList.remove("hidden");
  }

  function clearError() {
    els.formError.textContent = "";
    els.formError.classList.add("hidden");
  }

  function showToast(msg) {
    clearTimeout(state.toastTimerId);
    els.toast.textContent = msg;
    els.toast.classList.remove("hidden");
    state.toastTimerId = setTimeout(() => {
      els.toast.classList.add("hidden");
    }, 2800);
  }

  // ---- Photo handling & lightweight client-side compression ----

  async function handlePhotoSelected(file) {
    clearError();
    if (!file.type.startsWith("image/")) {
      showError("Please pick an image file (JPG, PNG, WebP, or GIF).");
      return;
    }
    if (file.size > MAX_PHOTO_INPUT_BYTES) {
      showError("That photo is a bit large. Please choose one under 12 MB.");
      return;
    }

    try {
      const processed = await compressImageIfNeeded(file);
      clearPhoto();
      state.photoBlob = processed.blob;
      state.photoExt = processed.ext;
      state.photoMime = processed.mime;
      state.photoPreviewUrl = URL.createObjectURL(processed.blob);

      els.photoPreviewImg.src = state.photoPreviewUrl;
      els.photoMeta.textContent = `Ready to share • ${formatBytes(processed.blob.size)}`;
      els.photoPreviewWrap.classList.remove("hidden");
    } catch {
      showError("Could not read that photo. Please try another image.");
    }
  }

  async function compressImageIfNeeded(file) {
    // Keep small GIFs animated
    if (file.type === "image/gif" && file.size <= 4 * 1024 * 1024) {
      return { blob: file, ext: "gif", mime: "image/gif" };
    }

    const bitmapUrl = URL.createObjectURL(file);
    try {
      const img = await loadImage(bitmapUrl);
      const maxSide = 1400;
      let { naturalWidth: w, naturalHeight: h } = img;

      if (w <= maxSide && h <= maxSide && file.size <= 450 * 1024) {
        const ext = mimeToExt(file.type, "jpg");
        return { blob: file, ext, mime: file.type || "image/jpeg" };
      }

      if (w > h && w > maxSide) {
        h = Math.round((h * maxSide) / w);
        w = maxSide;
      } else if (h >= w && h > maxSide) {
        w = Math.round((w * maxSide) / h);
        h = maxSide;
      }

      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);

      const blob = await new Promise((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", 0.82)
      );
      if (!blob) throw new Error("Compression failed");
      return { blob, ext: "jpg", mime: "image/jpeg" };
    } finally {
      URL.revokeObjectURL(bitmapUrl);
    }
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  }

  function clearPhoto() {
    if (state.photoPreviewUrl) {
      URL.revokeObjectURL(state.photoPreviewUrl);
      state.photoPreviewUrl = null;
    }
    state.photoBlob = null;
    state.photoExt = "jpg";
    state.photoMime = "image/jpeg";
    els.photoPreviewImg.removeAttribute("src");
    els.photoMeta.textContent = "";
    els.photoPreviewWrap.classList.add("hidden");
  }

  // ---- Voice recording ----

  async function toggleRecording() {
    if (state.isRecording) {
      stopRecording();
      return;
    }
    await startRecording();
  }

  function chooseAudioMimeType() {
    if (typeof MediaRecorder === "undefined" || !MediaRecorder.isTypeSupported) {
      return "";
    }
    const candidates = [
      "audio/webm;codecs=opus",
      "audio/webm",
      "audio/mp4",
      "audio/ogg;codecs=opus",
      "audio/ogg",
    ];
    return candidates.find((type) => MediaRecorder.isTypeSupported(type)) || "";
  }

  async function startRecording() {
    clearError();
    stopActiveAudio();

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      els.audioUploadFallback.classList.remove("hidden");
      showError("Voice recording isn't supported in this browser. You can upload an audio clip instead.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = chooseAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      clearAudio();
      state.mediaStream = stream;
      state.mediaRecorder = recorder;
      state.recordChunks = [];
      state.recordStartTs = Date.now();
      state.isRecording = true;

      recorder.addEventListener("dataavailable", (e) => {
        if (e.data && e.data.size > 0) state.recordChunks.push(e.data);
      });

      recorder.addEventListener("stop", async () => {
        const elapsed = Math.max(1, Math.round((Date.now() - state.recordStartTs) / 1000));
        const finalMime = recorder.mimeType || mimeType || "audio/webm";
        const blob = new Blob(state.recordChunks, { type: finalMime });
        cleanupRecorderStream();
        state.isRecording = false;
        els.recordingPanel.classList.add("hidden");
        els.recordBtn.classList.remove("is-recording");
        els.recordBtn.querySelector("span").textContent = "Record voice";

        if (blob.size < 200) {
          showError("Recording was too short. Try again!");
          return;
        }
        setAudioAttachment(blob, finalMime, elapsed);
      });

      recorder.start();
      els.recordingPanel.classList.remove("hidden");
      els.recordBtn.classList.add("is-recording");
      els.recordBtn.querySelector("span").textContent = "Recording...";
      els.recTimer.textContent = "0:00";

      state.recordTimerId = setInterval(() => {
        const secs = Math.floor((Date.now() - state.recordStartTs) / 1000);
        els.recTimer.textContent = formatTime(secs);
        if (secs >= MAX_AUDIO_SECONDS) {
          stopRecording();
          showToast(`Max voice note length (${formatTime(MAX_AUDIO_SECONDS)}) reached.`);
        }
      }, 250);
    } catch (err) {
      cleanupRecorderStream();
      state.isRecording = false;
      els.audioUploadFallback.classList.remove("hidden");
      if (err && err.name === "NotAllowedError") {
        showError("Microphone permission was blocked. Allow mic access or upload an audio clip.");
      } else {
        showError("Couldn't start recording. You can upload an audio clip instead.");
      }
    }
  }

  function stopRecording() {
    if (state.mediaRecorder && state.mediaRecorder.state !== "inactive") {
      try {
        state.mediaRecorder.stop();
      } catch {
        cleanupRecorderStream();
      }
    } else {
      cleanupRecorderStream();
    }
  }

  function cleanupRecorderStream() {
    clearInterval(state.recordTimerId);
    state.recordTimerId = null;
    if (state.mediaStream) {
      state.mediaStream.getTracks().forEach((track) => track.stop());
      state.mediaStream = null;
    }
    state.mediaRecorder = null;
  }

  async function handleAudioFileSelected(file) {
    clearError();
    if (!file.type.startsWith("audio/")) {
      showError("Please select an audio file (MP3, M4A, WAV, or OGG).");
      return;
    }
    if (file.size > MAX_AUDIO_INPUT_BYTES) {
      showError("Please choose an audio clip smaller than 8 MB.");
      return;
    }
    const url = URL.createObjectURL(file);
    let dur = 0;
    try {
      dur = await probeAudioDuration(url);
    } catch {
      dur = 0;
    } finally {
      URL.revokeObjectURL(url);
    }
    setAudioAttachment(file, file.type || "audio/mpeg", Math.round(dur));
  }

  function probeAudioDuration(src) {
    return new Promise((resolve) => {
      const audio = document.createElement("audio");
      audio.preload = "metadata";
      audio.onloadedmetadata = () => {
        resolve(Number.isFinite(audio.duration) ? audio.duration : 0);
      };
      audio.onerror = () => resolve(0);
      audio.src = src;
    });
  }

  function setAudioAttachment(blob, mime, durationSec) {
    clearAudio();
    state.audioBlob = blob;
    state.audioMime = mime;
    state.audioExt = mimeToExt(mime, "webm");
    state.audioDuration = durationSec || 0;
    state.audioPreviewUrl = URL.createObjectURL(blob);

    els.composerAudioPlayer.replaceChildren(
      createVoicePlayer(state.audioPreviewUrl, state.audioDuration, "composer-preview", "Voice preview")
    );
    els.audioPreviewWrap.classList.remove("hidden");
  }

  function clearAudio() {
    if (state.activePlayerEl && els.composerAudioPlayer.contains(state.activePlayerEl)) {
      stopActiveAudio();
    }
    if (state.audioPreviewUrl) {
      URL.revokeObjectURL(state.audioPreviewUrl);
      state.audioPreviewUrl = null;
    }
    state.audioBlob = null;
    state.audioMime = "audio/webm";
    state.audioExt = "webm";
    state.audioDuration = 0;
    els.composerAudioPlayer.replaceChildren();
    els.audioPreviewWrap.classList.add("hidden");
  }

  // ---- Form submit ----

  async function handleSubmit(e) {
    e.preventDefault();
    if (state.isSubmitting) return;
    if (state.isRecording) {
      showError("Stop your voice recording first, then click Post.");
      return;
    }

    clearError();
    const name = els.nameInput.value.trim().slice(0, MAX_NAME_LENGTH);
    const message = els.messageInput.value.trim().slice(0, MAX_MESSAGE_LENGTH);

    if (!name) {
      showError("Please enter your name first.");
      els.nameInput.focus();
      return;
    }
    if (!message && !state.photoBlob && !state.audioBlob) {
      showError("Add a message, a photo, or a voice note to post.");
      els.messageInput.focus();
      return;
    }

    persistName(name);
    setSubmitting(true);

    try {
      const cardTint = pickTintForName(name);
      const created = isCloudConfigured
        ? await saveMemoryCloud({ name, message, cardTint })
        : await saveMemoryLocal({ name, message, cardTint });

      // Reset composer cleanly
      els.messageInput.value = "";
      updateCharCount();
      clearPhoto();
      clearAudio();

      await loadAndRenderMemories(false, created?.id);
      showToast("Posted to the wall!");
    } catch (err) {
      console.error(err);
      showError(
        err?.message || "Couldn't post your memory right now. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  }

  function setSubmitting(busy) {
    state.isSubmitting = busy;
    els.postBtn.disabled = busy;
    els.postBtnText.textContent = busy ? "Posting..." : "Post";
    els.postSpinner.classList.toggle("hidden", !busy);
  }

  // ---- Cloud backend (Supabase REST + Storage) ----

  function supabaseHeaders(extra = {}) {
    return {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      ...extra,
    };
  }

  async function uploadFileToSupabase(blob, ext, mime, prefix) {
    const id = generateId();
    const filePath = `${prefix}/${Date.now()}-${id}.${ext}`;
    const uploadUrl = `${SUPABASE_URL}/storage/v1/object/${encodeURIComponent(STORAGE_BUCKET)}/${filePath}`;
    // Strip codec suffixes like ";codecs=opus" so storage MIME checks accept the upload
    const baseMime = (mime || "application/octet-stream").split(";")[0].trim().toLowerCase();

    const res = await fetch(uploadUrl, {
      method: "POST",
      headers: supabaseHeaders({
        "Content-Type": baseMime,
        "x-upsert": "false",
      }),
      body: blob,
    });

    if (!res.ok) {
      const detail = await safeReadError(res);
      throw new Error(`Upload failed (${res.status}): ${detail}`);
    }

    return `${SUPABASE_URL}/storage/v1/object/public/${encodeURIComponent(STORAGE_BUCKET)}/${filePath}`;
  }

  async function saveMemoryCloud({ name, message, cardTint }) {
    let photoUrl = null;
    let audioUrl = null;

    if (state.photoBlob) {
      photoUrl = await uploadFileToSupabase(
        state.photoBlob,
        state.photoExt,
        state.photoMime,
        "photos"
      );
    }

    if (state.audioBlob) {
      audioUrl = await uploadFileToSupabase(
        state.audioBlob,
        state.audioExt,
        state.audioMime,
        "voices"
      );
    }

    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/${encodeURIComponent(TABLE_NAME)}`,
      {
        method: "POST",
        headers: supabaseHeaders({
          "Content-Type": "application/json",
          Prefer: "return=representation",
        }),
        body: JSON.stringify({
          name,
          message: message || null,
          photo_url: photoUrl,
          audio_url: audioUrl,
          audio_duration: state.audioDuration || null,
          card_tint: cardTint,
        }),
      }
    );

    if (!res.ok) {
      const detail = await safeReadError(res);
      throw new Error(`Couldn't save memory (${res.status}): ${detail}`);
    }

    const rows = await res.json();
    return Array.isArray(rows) ? rows[0] : rows;
  }

  async function fetchMemoriesCloud() {
    const url = `${SUPABASE_URL}/rest/v1/${encodeURIComponent(
      TABLE_NAME
    )}?select=*&order=created_at.desc&limit=200`;
    const res = await fetch(url, { headers: supabaseHeaders() });
    if (!res.ok) {
      const detail = await safeReadError(res);
      throw new Error(`Could not load online wall (${res.status}): ${detail}`);
    }
    return res.json();
  }

  async function safeReadError(res) {
    try {
      const data = await res.json();
      return data.message || data.error || res.statusText;
    } catch {
      return res.statusText || "unknown error";
    }
  }

  // ---- Local preview backend (IndexedDB with blob persistence) ----

  const IDB_NAME = "friends_memory_wall_local";
  const IDB_STORE = "memories";

  function openLocalDb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function saveMemoryLocal({ name, message, cardTint }) {
    const db = await openLocalDb();
    const record = {
      id: generateId(),
      name,
      message: message || null,
      photo_blob: state.photoBlob || null,
      audio_blob: state.audioBlob || null,
      audio_duration: state.audioDuration || null,
      card_tint: cardTint,
      created_at: new Date().toISOString(),
    };

    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(record);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return record;
  }

  async function fetchMemoriesLocal() {
    const db = await openLocalDb();
    const rows = await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    db.close();

    rows.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    const hydrated = rows.map((row) => {
      let photoUrl = null;
      let audioUrl = null;
      if (row.photo_blob instanceof Blob) {
        photoUrl = URL.createObjectURL(row.photo_blob);
        state.renderedObjectUrls.push(photoUrl);
      }
      if (row.audio_blob instanceof Blob) {
        audioUrl = URL.createObjectURL(row.audio_blob);
        state.renderedObjectUrls.push(audioUrl);
      }
      return {
        ...row,
        photo_url: photoUrl,
        audio_url: audioUrl,
      };
    });

    // Show gentle sample cards only in local preview mode
    return [...hydrated, ...buildSampleMemories()];
  }

  // ---- Sample cards for instant local preview ----

  let cachedChimeUrl = null;

  function buildSampleMemories() {
    const now = Date.now();
    return [
      {
        id: "sample-1",
        name: "Maya",
        message: "Golden hour picnic after finals — still smiling about how we forgot the forks and used pretzels instead.",
        photo_url: createPolaroidSvg({
          bgTop: "#ffe3d4",
          bgBottom: "#f9c6d1",
          hillA: "#e8b4be",
          hillB: "#c8d9c5",
          sunColor: "#fff4cc",
          caption: "park picnic",
        }),
        audio_url: null,
        audio_duration: null,
        card_tint: "peach",
        created_at: new Date(now - 1000 * 60 * 38).toISOString(),
        is_sample: true,
      },
      {
        id: "sample-2",
        name: "Leo",
        message: "Left you guys a tiny celebratory chime! Press play whenever you need a soft little boost.",
        photo_url: null,
        audio_url: getSampleChimeUrl(),
        audio_duration: 3,
        card_tint: "lavender",
        created_at: new Date(now - 1000 * 60 * 60 * 5).toISOString(),
        is_sample: true,
      },
      {
        id: "sample-3",
        name: "Hana",
        message: "Thank you all for being the easiest, warmest group of people to laugh with. Here's to a hundred more late-night tea runs.",
        photo_url: createPolaroidSvg({
          bgTop: "#e3f2fa",
          bgBottom: "#efe8fb",
          hillA: "#d3dff5",
          hillB: "#d6ebd9",
          sunColor: "#fff6d8",
          caption: "tea & stars",
        }),
        audio_url: null,
        audio_duration: null,
        card_tint: "sky",
        created_at: new Date(now - 1000 * 60 * 60 * 26).toISOString(),
        is_sample: true,
      },
    ];
  }

  function createPolaroidSvg({ bgTop, bgBottom, hillA, hillB, sunColor, caption }) {
    const safeCaption = caption.replace(/[<>&"']/g, "");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 420">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${bgTop}"/>
          <stop offset="100%" stop-color="${bgBottom}"/>
        </linearGradient>
      </defs>
      <rect width="600" height="420" fill="url(#sky)"/>
      <circle cx="430" cy="128" r="56" fill="${sunColor}" opacity="0.92"/>
      <g opacity="0.72" fill="#ffffff">
        <ellipse cx="145" cy="112" rx="48" ry="18"/>
        <ellipse cx="176" cy="100" rx="32" ry="18"/>
        <ellipse cx="122" cy="118" rx="30" ry="14"/>
      </g>
      <path d="M0 305 Q170 220 350 285 T600 250 L600 420 L0 420 Z" fill="${hillA}" opacity="0.88"/>
      <path d="M0 340 Q220 270 430 330 T600 300 L600 420 L0 420 Z" fill="${hillB}"/>
      <g fill="#ffffff" opacity="0.85">
        <circle cx="130" cy="210" r="3.5"/>
        <circle cx="290" cy="155" r="2.8"/>
        <circle cx="515" cy="185" r="3.2"/>
        <circle cx="235" cy="82" r="2.5"/>
      </g>
      <text x="300" y="388" text-anchor="middle" font-family="Nunito, Segoe UI, sans-serif" font-size="20" font-weight="700" fill="#5c4b4f" opacity="0.65">${safeCaption}</text>
    </svg>`;
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  }

  // Synthesizes a soft 3-second music-box WAV so the sample voice player actually works
  function getSampleChimeUrl() {
    if (cachedChimeUrl) return cachedChimeUrl;
    try {
      const sampleRate = 22050;
      const durationSec = 3.2;
      const numSamples = Math.floor(sampleRate * durationSec);
      const buffer = new ArrayBuffer(44 + numSamples * 2);
      const view = new DataView(buffer);

      const writeStr = (offset, str) => {
        for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
      };
      writeStr(0, "RIFF");
      view.setUint32(4, 36 + numSamples * 2, true);
      writeStr(8, "WAVE");
      writeStr(12, "fmt ");
      view.setUint32(16, 16, true);
      view.setUint16(20, 1, true);
      view.setUint16(22, 1, true);
      view.setUint32(24, sampleRate, true);
      view.setUint32(28, sampleRate * 2, true);
      view.setUint16(32, 2, true);
      view.setUint16(34, 16, true);
      writeStr(36, "data");
      view.setUint32(40, numSamples * 2, true);

      const notes = [
        { start: 0.05, freq: 523.25 }, // C5
        { start: 0.42, freq: 659.25 }, // E5
        { start: 0.78, freq: 783.99 }, // G5
        { start: 1.18, freq: 987.77 }, // B5
        { start: 1.65, freq: 1046.5 }, // C6
      ];

      for (let i = 0; i < numSamples; i++) {
        const t = i / sampleRate;
        let sample = 0;
        for (const n of notes) {
          const dt = t - n.start;
          if (dt >= 0 && dt < 1.5) {
            const env = Math.min(1, dt / 0.015) * Math.exp(-dt * 2.8);
            sample += (Math.sin(2 * Math.PI * n.freq * dt) + 0.2 * Math.sin(4 * Math.PI * n.freq * dt)) * env * 0.22;
          }
        }
        const clamped = Math.max(-1, Math.min(1, sample));
        view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
      }

      const blob = new Blob([buffer], { type: "audio/wav" });
      cachedChimeUrl = URL.createObjectURL(blob);
      return cachedChimeUrl;
    } catch {
      return null;
    }
  }

  // ---- Loading & rendering ----

  async function loadAndRenderMemories(isManualRefresh = false, highlightId = null) {
    if (isManualRefresh) {
      els.refreshBtn.classList.add("spinning");
    } else if (!els.wall.children.length) {
      els.loadingState.classList.remove("hidden");
    }

    stopActiveAudio();
    revokeRenderedUrls();

    try {
      const memories = isCloudConfigured
        ? await fetchMemoriesCloud()
        : await fetchMemoriesLocal();

      renderMemories(memories, highlightId);
      if (isManualRefresh) showToast("Wall refreshed");
    } catch (err) {
      console.error(err);
      els.wall.replaceChildren();
      els.emptyState.classList.remove("hidden");
      showError(err?.message || "Couldn't load memories right now.");
    } finally {
      els.loadingState.classList.add("hidden");
      els.refreshBtn.classList.remove("spinning");
    }
  }

  function revokeRenderedUrls() {
    for (const url of state.renderedObjectUrls) {
      URL.revokeObjectURL(url);
    }
    state.renderedObjectUrls = [];
  }

  function renderMemories(memories, highlightId = null) {
    const list = Array.isArray(memories) ? memories : [];
    const realCount = list.filter((m) => !m.is_sample).length;
    const countToDisplay = isCloudConfigured ? list.length : realCount;

    els.postCount.textContent = isCloudConfigured
      ? `${countToDisplay} ${countToDisplay === 1 ? "memory" : "memories"}`
      : realCount > 0
        ? `${realCount} ${realCount === 1 ? "your memory" : "your memories"}`
        : "3 sample memories";

    if (list.length === 0) {
      els.wall.replaceChildren();
      els.emptyState.classList.remove("hidden");
      return;
    }

    els.emptyState.classList.add("hidden");
    const frag = document.createDocumentFragment();

    list.forEach((memory, index) => {
      const card = buildMemoryCard(memory, index, memory.id === highlightId);
      frag.appendChild(card);
    });

    els.wall.replaceChildren(frag);
  }

  function buildMemoryCard(memory, index, isNew) {
    const card = document.createElement("article");
    const tint = TINTS.includes(memory.card_tint)
      ? memory.card_tint
      : pickTintForName(memory.name || "friend");
    const safePhoto = sanitizeMediaUrl(memory.photo_url, "image");
    const safeAudio = sanitizeMediaUrl(memory.audio_url, "audio");
    const hasMessage = Boolean(memory.message && memory.message.trim());

    card.className = `memory-card tint-${tint}`;
    if (safePhoto) card.classList.add("has-photo");
    if (!safePhoto && !safeAudio && hasMessage) card.classList.add("is-text-only");

    // Gentle alternating washi tape angle for photo cards
    const rot = ((index % 3) - 1) * 2.4 || -1.6;
    card.style.setProperty("--tape-rot", `${rot}deg`);
    if (isNew) {
      card.style.animationDuration = "0.5s";
    } else {
      card.style.animationDelay = `${Math.min(index * 45, 280)}ms`;
    }

    // Header
    const header = document.createElement("div");
    header.className = "card-header";

    const authorWrap = document.createElement("div");
    authorWrap.className = "author-wrap";

    const avatar = document.createElement("div");
    avatar.className = "avatar";
    avatar.textContent = getInitials(memory.name || "?");
    avatar.setAttribute("aria-hidden", "true");

    const authorMeta = document.createElement("div");
    authorMeta.className = "author-meta";

    const authorName = document.createElement("h3");
    authorName.className = "author-name";
    authorName.textContent = memory.name || "Anonymous";

    const timeEl = document.createElement("time");
    timeEl.className = "post-time";
    timeEl.dateTime = memory.created_at || "";
    timeEl.textContent = formatRelativeTime(memory.created_at);

    authorMeta.append(authorName, timeEl);
    authorWrap.append(avatar, authorMeta);
    header.appendChild(authorWrap);

    if (memory.is_sample) {
      const tag = document.createElement("span");
      tag.className = "sample-tag";
      tag.textContent = "Sample";
      header.appendChild(tag);
    }

    card.appendChild(header);

    // Photo
    if (safePhoto) {
      const photoBtn = document.createElement("button");
      photoBtn.type = "button";
      photoBtn.className = "card-photo-btn";
      photoBtn.setAttribute("aria-label", `View photo from ${memory.name || "friend"}`);

      const img = document.createElement("img");
      img.src = safePhoto;
      img.alt = memory.message
        ? `${memory.name}'s photo: ${memory.message.slice(0, 80)}`
        : `Memory shared by ${memory.name || "a friend"}`;
      img.loading = "lazy";

      photoBtn.appendChild(img);
      photoBtn.addEventListener("click", () => {
        openLightbox(safePhoto, memory.name, memory.message);
      });
      card.appendChild(photoBtn);
    }

    // Message
    if (hasMessage) {
      const p = document.createElement("p");
      p.className = "card-message";
      p.textContent = memory.message.trim();
      card.appendChild(p);
    }

    // Audio player
    if (safeAudio) {
      const player = createVoicePlayer(
        safeAudio,
        Number(memory.audio_duration) || 0,
        memory.id || `${memory.name}-${index}`,
        `Voice note from ${memory.name || "friend"}`
      );
      card.appendChild(player);
    }

    return card;
  }

  // ---- Cute Custom Audio Player ----

  function createVoicePlayer(src, knownDuration, seed, ariaLabel) {
    const wrapper = document.createElement("div");
    wrapper.className = "voice-player";

    const playBtn = document.createElement("button");
    playBtn.type = "button";
    playBtn.className = "voice-play-btn";
    playBtn.setAttribute("aria-label", `Play ${ariaLabel}`);
    playBtn.innerHTML = `
      <svg class="icon-play" viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
        <path d="M8 5.5v13l10.5-6.5L8 5.5z"/>
      </svg>
      <svg class="icon-pause" viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
        <rect x="7" y="5" width="4" height="14" rx="1.5"/>
        <rect x="13" y="5" width="4" height="14" rx="1.5"/>
      </svg>
    `;

    const body = document.createElement("div");
    body.className = "voice-body";

    const barsWrap = document.createElement("div");
    barsWrap.className = "voice-bars";
    barsWrap.setAttribute("role", "slider");
    barsWrap.setAttribute("aria-label", "Audio progress");
    barsWrap.setAttribute("aria-valuemin", "0");
    barsWrap.setAttribute("aria-valuemax", "100");
    barsWrap.setAttribute("aria-valuenow", "0");

    const barCount = 22;
    const heights = buildBarHeights(String(seed), barCount);
    const barEls = heights.map((h, i) => {
      const bar = document.createElement("span");
      bar.className = "voice-bar";
      bar.style.height = `${h}px`;
      bar.style.animationDelay = `${(i % 5) * 90}ms`;
      barsWrap.appendChild(bar);
      return bar;
    });

    const meta = document.createElement("div");
    meta.className = "voice-meta";
    const labelEl = document.createElement("span");
    labelEl.textContent = "Voice note";
    const timeEl = document.createElement("span");
    timeEl.textContent = knownDuration ? formatTime(knownDuration) : "0:00";
    meta.append(labelEl, timeEl);

    body.append(barsWrap, meta);
    wrapper.append(playBtn, body);

    const audio = new Audio();
    audio.preload = "metadata";
    audio.src = src;

    const getTotalDuration = () =>
      Number.isFinite(audio.duration) && audio.duration > 0
        ? audio.duration
        : knownDuration || 0;

    const syncProgress = () => {
      const total = getTotalDuration();
      const cur = audio.currentTime || 0;
      const ratio = total > 0 ? Math.min(1, cur / total) : 0;
      const filledCount = Math.round(ratio * barCount);

      barEls.forEach((b, i) => {
        b.classList.toggle("is-filled", i < filledCount);
      });
      barsWrap.setAttribute("aria-valuenow", String(Math.round(ratio * 100)));

      if (!audio.paused || cur > 0) {
        timeEl.textContent = total > 0 ? `${formatTime(cur)} / ${formatTime(total)}` : formatTime(cur);
      } else {
        timeEl.textContent = total > 0 ? formatTime(total) : "0:00";
      }
    };

    audio.addEventListener("loadedmetadata", syncProgress);
    audio.addEventListener("timeupdate", syncProgress);
    audio.addEventListener("ended", () => {
      wrapper.classList.remove("is-playing");
      playBtn.setAttribute("aria-label", `Play ${ariaLabel}`);
      audio.currentTime = 0;
      barEls.forEach((b) => b.classList.remove("is-filled"));
      const total = getTotalDuration();
      timeEl.textContent = total > 0 ? formatTime(total) : "0:00";
      if (state.activeAudio === audio) {
        state.activeAudio = null;
        state.activePlayerEl = null;
      }
    });

    playBtn.addEventListener("click", async () => {
      if (audio.paused) {
        stopActiveAudio();
        try {
          await audio.play();
          state.activeAudio = audio;
          state.activePlayerEl = wrapper;
          wrapper.classList.add("is-playing");
          playBtn.setAttribute("aria-label", `Pause ${ariaLabel}`);
        } catch {
          showToast("Couldn't play that audio clip.");
        }
      } else {
        audio.pause();
        wrapper.classList.remove("is-playing");
        playBtn.setAttribute("aria-label", `Play ${ariaLabel}`);
      }
    });

    barsWrap.addEventListener("click", (e) => {
      const total = getTotalDuration();
      if (!total) return;
      const rect = barsWrap.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      audio.currentTime = ratio * total;
      syncProgress();
    });

    return wrapper;
  }

  function stopActiveAudio() {
    if (state.activeAudio) {
      try {
        state.activeAudio.pause();
      } catch {
        // Ignore
      }
      state.activeAudio = null;
    }
    if (state.activePlayerEl) {
      state.activePlayerEl.classList.remove("is-playing");
      const btn = state.activePlayerEl.querySelector(".voice-play-btn");
      if (btn) {
        btn.setAttribute(
          "aria-label",
          btn.getAttribute("aria-label")?.replace(/^Pause /, "Play ") || "Play audio"
        );
      }
      state.activePlayerEl = null;
    }
  }

  // ---- Share & Lightbox ----

  async function handleShare() {
    const shareData = {
      title: els.wallTitle.textContent || "Friends Memory Wall",
      text: "Add a photo, note, or voice message to our memory wall!",
      url: window.location.href,
    };

    if (navigator.share && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) {
      try {
        await navigator.share(shareData);
        return;
      } catch {
        // Fall through to clipboard copy if user dismissed or unavailable
      }
    }

    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast("Link copied! Send it to your friends");
    } catch {
      showToast("Copy the URL from your address bar to share!");
    }
  }

  function openLightbox(src, author, caption) {
    els.lightboxImg.src = src;
    els.lightboxImg.alt = caption || `Photo by ${author || "friend"}`;
    els.lightboxCaption.textContent = caption
      ? `${author ? author + " — " : ""}${caption}`
      : author
        ? `Shared by ${author}`
        : "";
    els.lightbox.classList.remove("hidden");
    document.body.style.overflow = "hidden";
  }

  function closeLightbox() {
    els.lightbox.classList.add("hidden");
    els.lightboxImg.removeAttribute("src");
    document.body.style.overflow = "";
  }

  // ---- Helpers ----

  function sanitizeMediaUrl(url, kind) {
    if (!url || typeof url !== "string") return null;
    if (/^https?:\/\//i.test(url) || /^blob:/i.test(url)) return url;
    if (kind === "image" && /^data:image\/(svg\+xml|png|jpeg|webp|gif);/i.test(url)) return url;
    if (kind === "audio" && /^data:audio\/(wav|mpeg|mp4|webm|ogg);/i.test(url)) return url;
    return null;
  }

  function getInitials(name) {
    const parts = String(name).trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return "♥";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }

  function pickTintForName(name) {
    const str = String(name || "friend").toLowerCase();
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
    }
    return TINTS[hash % TINTS.length];
  }

  function buildBarHeights(seed, count) {
    let h = 2166136261;
    for (let i = 0; i < seed.length; i++) {
      h ^= seed.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    const bars = [];
    for (let i = 0; i < count; i++) {
      h ^= h << 13;
      h ^= h >>> 17;
      h ^= h << 5;
      const n = (h >>> 0) / 4294967295;
      const envelope = Math.sin((i / (count - 1)) * Math.PI);
      const px = Math.round(6 + (0.35 + 0.65 * envelope) * n * 16);
      bars.push(Math.max(5, Math.min(22, px)));
    }
    return bars;
  }

  function formatTime(totalSeconds) {
    const s = Math.max(0, Math.floor(Number(totalSeconds) || 0));
    const mins = Math.floor(s / 60);
    const secs = String(s % 60).padStart(2, "0");
    return `${mins}:${secs}`;
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function formatRelativeTime(iso) {
    if (!iso) return "";
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "";
    const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
    if (diffSec < 45) return "Just now";
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
    if (diffSec < 172800) return "Yesterday";
    return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  }

  function mimeToExt(mime, fallback) {
    const m = (mime || "").toLowerCase();
    if (m.includes("png")) return "png";
    if (m.includes("webp")) return "webp";
    if (m.includes("gif")) return "gif";
    if (m.includes("jpeg") || m.includes("jpg")) return "jpg";
    if (m.includes("mp4") || m.includes("m4a")) return "m4a";
    if (m.includes("mpeg") || m.includes("mp3")) return "mp3";
    if (m.includes("wav")) return "wav";
    if (m.includes("ogg")) return "ogg";
    if (m.includes("webm")) return "webm";
    return fallback;
  }

  function generateId() {
    if (window.crypto?.randomUUID) return window.crypto.randomUUID();
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  init();
})();
