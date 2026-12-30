// =========================================================================
// 1. KONFIGURASI SUPABASE (Isi di sini saat siap online)
//    Jika dibiarkan kosong/placeholder, aplikasi otomatis berjalan dalam
//    Mode Simulasi Lokal menggunakan localStorage + BroadcastChannel API.
// =========================================================================
const SUPABASE_URL = "https://ikanbsxvjqxtyoihptlu.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_TekGfT22yCNKbA7cDxDlaw_ANz6S7n-";

// =========================================================================
// 2. KONSTANTA & PALET WARNA (Sesuai DESIGN.md)
// =========================================================================
const DEFAULT_TITLE = "UNDIAN BERHADIAH";
const DEFAULT_ENTRIES = [
  "Budi",
  "Siti",
  "Andi",
  "Dewi",
  "Rizky",
  "Nadia",
  "Fajar",
  "Lina",
];
const SPIN_DURATION_MS = 4500; // 4,5 detik (ease-out cubic)
const DEBOUNCE_MS = 400; // 400ms sesuai PRD.md
const LOCAL_STORAGE_PREFIX = "spinwheel_room_";
const LOCAL_PRESENCE_PREFIX = "spinwheel_presence_";
const SESSION_CLIENT_ID_KEY = "spinwheel_client_id";
const SESSION_NAME_PREFIX = "spinwheel_name_";
const PRESENCE_HEARTBEAT_MS = 3000;
const PRESENCE_STALE_MS = 10000;
const ACCENT_DOT_COLORS = [
  "#93C5FD",
  "#F9A8D4",
  "#C4B5FD",
  "#A7F3D0",
  "#FDE68A",
  "#FDBA74",
];
const CONFETTI_COLORS = [
  "#BAE6FD",
  "#FBCFE8",
  "#DDD6FE",
  "#A7F3D0",
  "#FDE68A",
  "#FDBA74",
];

// Konfigurasi pemenang prioritas pada nomor putaran tertentu (case-insensitive)
// Catatan: Mengaktifkan aturan ini menimpa pengacakan murni pada putaran yang ditentukan.
// Kosongkan array `spins`, `excludeSpins`, atau `names` untuk kembali ke mode acak penuh.
// const PRIORITY_WINNERS = {
//   spins: [2, 3],
//   excludeSpins: [1, 4],
//   names: [
//     "devi",
//     "Devi",
//     "umi",
//     "Umi",
//     "ummi",
//     "Ummi",
//     "bu devi",
//     "Bu Devi",
//     "ibu devi",
//     "Ibu Devi",
//     "bu dev",
//     "Bu Dev",
//     "ibu dev",
//     "Ibu Dev",
//     "budev",
//     "Budev",
//     "ibudev",
//     "Ibudev",
//   ],
// };

// Objek non-reaktif agar Alpine.js Proxy tidak mengganggu API browser / Supabase
const runtime = {
  supabase: null,
  channel: null,
  broadcastChannel: null,
  storageListener: null,
  resizeObserver: null,
  resizeHandler: null,
  canvas: null,
  ctx: null,
  rafId: null,
  audioCtx: null,
  audioUnlocked: false,
  lastTickTime: 0,
  debounceTitleTimer: null,
  debounceEntriesTimer: null,
  presenceTimer: null,
  unloadHandler: null,
  toastTimer: null,
  pointerTickTimer: null,
  currentAngle: 0,
  lastWinnerIndex: -1,
};

// =========================================================================
// 3. UTILITAS KRIPTOGRAFI & RANDOM ADIL (Web Crypto API)
// =========================================================================
function cryptoRandomInt(max) {
  if (max <= 1) return 0;
  const array = new Uint32Array(1);
  // Rejection sampling agar tidak ada modulo bias
  const limit = Math.floor(0x100000000 / max) * max;
  let val;
  do {
    window.crypto.getRandomValues(array);
    val = array[0];
  } while (val >= limit);
  return val % max;
}

function cryptoRandomFloat() {
  const array = new Uint32Array(1);
  window.crypto.getRandomValues(array);
  return array[0] / 0x100000000;
}

function generateRoomId() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // Tanpa O/0/I/1 agar mudah dibaca
  let result = "";
  for (let i = 0; i < 6; i++) {
    result += chars[cryptoRandomInt(chars.length)];
  }
  return result;
}

function generateToken(length = 16) {
  const chars =
    "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let result = "";
  for (let i = 0; i < length; i++) {
    result += chars[cryptoRandomInt(chars.length)];
  }
  return result;
}

function isPlaceholderCredential(val) {
  if (typeof val !== "string") return true;
  const trimmed = val.trim();
  if (!trimmed) return true;
  const upper = trimmed.toUpperCase();
  return (
    upper.includes("YOUR_") ||
    upper.includes("PLACEHOLDER") ||
    upper.includes("ISI_") ||
    upper.includes("XXXX")
  );
}

function canUseSupabase() {
  return (
    !isPlaceholderCredential(SUPABASE_URL) &&
    !isPlaceholderCredential(SUPABASE_ANON_KEY) &&
    SUPABASE_URL.trim().startsWith("https://") &&
    window.supabase &&
    typeof window.supabase.createClient === "function"
  );
}

// =========================================================================
// 4. AUDIO SINTETIS (Web Audio API)
// =========================================================================
function ensureAudioContext() {
  try {
    if (!runtime.audioCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      runtime.audioCtx = new AudioCtx();
    }
    if (runtime.audioCtx.state === "suspended") {
      runtime.audioCtx.resume().catch(() => {});
    }
    return runtime.audioCtx;
  } catch {
    return null;
  }
}

function playTickSound(enabled) {
  if (!enabled) return;
  const nowMs = performance.now();
  // Batasi agar daftar sangat panjang tidak memicu audio clipping
  if (nowMs - runtime.lastTickTime < 28) return;
  runtime.lastTickTime = nowMs;

  const ctx = ensureAudioContext();
  if (!ctx || ctx.state !== "running") return;

  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "triangle";
    osc.frequency.setValueAtTime(840, now);
    osc.frequency.exponentialRampToValueAtTime(320, now + 0.032);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.038);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.042);
  } catch {
    // Abaikan error audio pada browser yang membatasi autoplay
  }
}

function playWinSound(enabled) {
  if (!enabled) return;
  const ctx = ensureAudioContext();
  if (!ctx || ctx.state !== "running") return;

  try {
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 - E5 - G5 - C6
    const baseTime = ctx.currentTime;
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = baseTime + i * 0.085;

      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.36);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(start);
      osc.stop(start + 0.4);
    });
  } catch {
    // Abaikan error audio
  }
}

function firePastelConfetti() {
  if (typeof confetti !== "function") return;
  try {
    confetti({
      particleCount: 90,
      spread: 75,
      origin: { y: 0.58 },
      colors: CONFETTI_COLORS,
      scalar: 1.05,
      ticks: 220,
    });
    setTimeout(() => {
      confetti({
        particleCount: 45,
        angle: 60,
        spread: 58,
        origin: { x: 0.08, y: 0.65 },
        colors: CONFETTI_COLORS,
      });
      confetti({
        particleCount: 45,
        angle: 120,
        spread: 58,
        origin: { x: 0.92, y: 0.65 },
        colors: CONFETTI_COLORS,
      });
    }, 180);
  } catch {
    // Confetti opsional
  }
}

function triggerPointerFlick() {
  const el = document.getElementById("wheelPointer");
  if (!el) return;
  el.classList.remove("is-ticking");
  // Force reflow agar animasi restart dengan mulus
  void el.offsetWidth;
  el.classList.add("is-ticking");
  clearTimeout(runtime.pointerTickTimer);
  runtime.pointerTickTimer = setTimeout(() => {
    el.classList.remove("is-ticking");
  }, 120);
}

// =========================================================================
// 5. KOMPONEN UTAMA ALPINE.JS
// =========================================================================
function spinWheelApp() {
  return {
    // State Tampilan & Mode
    view: "loading", // 'loading' | 'home' | 'join' | 'room' | 'not_found'
    isLocalMode: true,
    isConnected: false,
    isCreating: false,
    saveStatus: "Tersimpan",

    // State Room & Identitas Peserta
    roomId: "",
    hostToken: "",
    role: "viewer", // 'host' | 'spinner' | 'viewer'
    roleNotice: "",
    clientId: "",
    myName: "",
    joinNameInput: "",
    participants: [], // [{ client_id, name, joined_at }]
    activeSpinnerId: null,
    activeSpinnerName: null,

    // Data Room
    roomTitle: DEFAULT_TITLE,
    entries: [...DEFAULT_ENTRIES],
    entriesText: DEFAULT_ENTRIES.join("\n"),
    targetAngle: 0,
    spinId: 0,
    lastProcessedSpinId: 0,
    winner: null,

    // Status Animasi & UI
    isSpinning: false,
    showWinnerModal: false,
    soundEnabled: true,
    toast: { visible: false, message: "", type: "info" },

    // Form Beranda
    createForm: {
      title: DEFAULT_TITLE,
      entriesText: DEFAULT_ENTRIES.join("\n"),
    },
    joinCode: "",

    // Computed Getters
    get roleBadgeLabel() {
      if (this.role === "host") return "Mode: Host";
      if (this.role === "spinner") return "Mode: Pemutar";
      return "Mode: Penonton";
    },

    get subtitleText() {
      if (this.isSpinning)
        return "Tahan napas... roda sedang mencari pemenang!";
      if (this.role === "host") {
        if (this.activeSpinnerName) {
          return `${this.activeSpinnerName} ditunjuk sebagai Pemutar. Kelola daftar nama & peserta di samping.`;
        }
        return "Bagikan Link Room, lalu pilih satu peserta sebagai Pemutar.";
      }
      if (this.role === "spinner")
        return "Anda terpilih! Tekan tombol di bawah untuk memutar roda.";
      return "Semoga beruntung, putaran siap dimulai!";
    },

    get viewerStatusText() {
      if (this.isSpinning) return "Roda sedang berputar, semoga beruntung!";
      if (this.activeSpinnerName)
        return `Menunggu ${this.activeSpinnerName} memutar roda...`;
      return "Menunggu Host menunjuk pemutar roda...";
    },

    get isActiveSpinnerOnline() {
      if (!this.activeSpinnerId) return false;
      return this.participants.some(
        (p) => p.client_id === this.activeSpinnerId,
      );
    },

    get spinnerButtonText() {
      if (this.isSpinning) return "Roda sedang berputar...";
      if (this.entries.length < 2) return "Tambahkan minimal 2 nama";
      return "Putar Roda Sekarang";
    },

    // ---------------------------------------------------------------------
    // INISIALISASI
    // ---------------------------------------------------------------------
    async init() {
      // Buat/muat identitas unik peserta per tab browser (sessionStorage agar multi-tab = beda orang)
      this.clientId = this.getOrCreateClientId();

      // Muat preferensi suara
      try {
        const savedSound = localStorage.getItem("spinwheel_sound");
        if (savedSound === "off") this.soundEnabled = false;
      } catch {}

      // Unlock AudioContext pada interaksi pertama pengguna
      const unlockAudio = () => {
        if (runtime.audioUnlocked) return;
        runtime.audioUnlocked = true;
        ensureAudioContext();
      };
      window.addEventListener("pointerdown", unlockAudio, {
        once: true,
        passive: true,
      });
      window.addEventListener("keydown", unlockAudio, {
        once: true,
        passive: true,
      });

      // Cek apakah Supabase siap digunakan
      if (canUseSupabase()) {
        try {
          runtime.supabase = window.supabase.createClient(
            SUPABASE_URL.trim(),
            SUPABASE_ANON_KEY.trim(),
            {
              realtime: { params: { eventsPerSecond: 10 } },
            },
          );
          this.isLocalMode = false;
        } catch (err) {
          console.warn(
            "Gagal inisialisasi Supabase, beralih ke Mode Lokal:",
            err,
          );
          this.isLocalMode = true;
        }
      } else {
        this.isLocalMode = true;
      }

      // Dukung navigasi tombol Back/Forward browser
      window.addEventListener("popstate", () => {
        this.routeFromUrl();
      });

      await this.routeFromUrl();
    },

    async routeFromUrl() {
      this.cleanupRoomConnections();
      this.stopSpinAnimation();
      this.showWinnerModal = false;
      this.roleNotice = "";

      const params = new URLSearchParams(window.location.search);
      const roomParam = (params.get("room") || "").trim().toUpperCase();
      const hostParam = (params.get("host") || "").trim();

      if (!roomParam) {
        this.view = "home";
        return;
      }

      this.view = "loading";
      this.roomId = roomParam;

      const room = await this.fetchRoom(roomParam);
      if (!room) {
        this.view = "not_found";
        return;
      }

      this.hydrateRoom(room, hostParam);

      // Jika bukan Host dan belum memasukkan nama untuk room ini, tampilkan form Gabung dulu
      if (this.role !== "host") {
        const savedName = this.getSavedNameForRoom(this.roomId);
        if (!savedName) {
          this.joinNameInput = "";
          this.view = "join";
          return;
        }
        this.myName = savedName;
        this.syncMyRoleFromActiveSpinner(false);
      }

      this.view = "room";

      this.$nextTick(() => {
        this.setupCanvas();
        this.drawWheel(runtime.currentAngle);
        this.subscribeRoom(this.roomId);
      });
    },

    getOrCreateClientId() {
      try {
        let id = sessionStorage.getItem(SESSION_CLIENT_ID_KEY);
        if (!id) {
          id = "p_" + generateToken(12);
          sessionStorage.setItem(SESSION_CLIENT_ID_KEY, id);
        }
        return id;
      } catch {
        return "p_" + generateToken(12);
      }
    },

    getSavedNameForRoom(id) {
      try {
        return (sessionStorage.getItem(SESSION_NAME_PREFIX + id) || "").trim();
      } catch {
        return "";
      }
    },

    saveNameForRoom(id, name) {
      try {
        sessionStorage.setItem(SESSION_NAME_PREFIX + id, name);
      } catch {}
    },

    submitJoinName() {
      const cleanName = (this.joinNameInput || "").trim().slice(0, 32);
      if (!cleanName) {
        this.showToast("Masukkan nama Anda terlebih dahulu", "error");
        return;
      }
      this.myName = cleanName;
      this.saveNameForRoom(this.roomId, cleanName);
      this.syncMyRoleFromActiveSpinner(false);
      this.view = "room";

      this.$nextTick(() => {
        this.setupCanvas();
        this.drawWheel(runtime.currentAngle);
        this.subscribeRoom(this.roomId);
      });
      this.showToast(`Selamat datang, ${cleanName}!`);
    },

    syncMyRoleFromActiveSpinner(notify = true) {
      if (this.role === "host") return;
      const prevRole = this.role;
      const shouldBeSpinner = Boolean(
        this.clientId && this.activeSpinnerId === this.clientId,
      );
      this.role = shouldBeSpinner ? "spinner" : "viewer";

      if (notify && prevRole !== this.role) {
        if (this.role === "spinner") {
          this.showToast("Anda ditunjuk sebagai Pemutar roda!");
        } else if (this.activeSpinnerName) {
          this.showToast(
            `Peran Pemutar dipindahkan ke ${this.activeSpinnerName}.`,
          );
        } else {
          this.showToast("Peran Pemutar telah dilepas oleh Host.");
        }
      }
    },

    // ---------------------------------------------------------------------
    // PARSER & HELPER
    // ---------------------------------------------------------------------
    parseEntries(text) {
      if (typeof text !== "string") return [];
      return text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
    },

    getAccentColor(index) {
      return ACCENT_DOT_COLORS[index % ACCENT_DOT_COLORS.length];
    },

    showToast(message, type = "info") {
      this.toast.message = message;
      this.toast.type = type;
      this.toast.visible = true;
      clearTimeout(runtime.toastTimer);
      runtime.toastTimer = setTimeout(() => {
        this.toast.visible = false;
      }, 2800);
    },

    toggleSound() {
      this.soundEnabled = !this.soundEnabled;
      try {
        localStorage.setItem(
          "spinwheel_sound",
          this.soundEnabled ? "on" : "off",
        );
      } catch {}
      if (this.soundEnabled) {
        ensureAudioContext();
        playTickSound(true);
        this.showToast("Efek suara dinyalakan");
      } else {
        this.showToast("Efek suara dimatikan");
      }
    },

    goHome() {
      this.cleanupRoomConnections();
      this.stopSpinAnimation();
      this.showWinnerModal = false;
      this.roleNotice = "";
      const cleanUrl = window.location.pathname;
      window.history.pushState({}, "", cleanUrl);
      this.view = "home";
    },

    // ---------------------------------------------------------------------
    // PEMBUATAN & PENGAMBILAN ROOM (Lokal / Supabase)
    // ---------------------------------------------------------------------
    async createRoom() {
      if (this.isCreating) return;
      this.isCreating = true;

      const newId = generateRoomId();
      const newHostToken = generateToken(16);
      const cleanTitle = (this.createForm.title || "").trim() || DEFAULT_TITLE;
      const cleanEntries = this.parseEntries(this.createForm.entriesText);
      const initialEntries =
        cleanEntries.length > 0 ? cleanEntries : [...DEFAULT_ENTRIES];

      const newRoom = {
        id: newId,
        host_token: newHostToken,
        title: cleanTitle,
        entries: initialEntries,
        active_spinner_id: null,
        active_spinner_name: null,
        target_angle: 0,
        spin_id: 0,
        winner: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      try {
        if (this.isLocalMode) {
          this.saveLocalRoom(newRoom);
        } else {
          const { error } = await runtime.supabase.from("rooms").insert([
            {
              id: newRoom.id,
              host_token: newRoom.host_token,
              title: newRoom.title,
              entries: newRoom.entries,
              active_spinner_id: null,
              active_spinner_name: null,
              target_angle: 0,
              spin_id: 0,
              winner: null,
            },
          ]);
          if (error) throw error;
        }

        const targetUrl = `${window.location.pathname}?room=${encodeURIComponent(newId)}&host=${encodeURIComponent(newHostToken)}`;
        window.history.pushState({}, "", targetUrl);

        this.roomId = newId;
        this.hydrateRoom(newRoom, newHostToken);
        this.view = "room";

        this.$nextTick(() => {
          this.setupCanvas();
          this.drawWheel(runtime.currentAngle);
          this.subscribeRoom(this.roomId);
        });

        this.showToast(
          "Room berhasil dibuat! Bagikan Link Room agar peserta bergabung.",
        );
      } catch (err) {
        console.error("Gagal membuat room:", err);
        this.showToast(
          "Gagal membuat room. Periksa koneksi atau konfigurasi Supabase.",
          "error",
        );
      } finally {
        this.isCreating = false;
      }
    },

    joinRoomByCode() {
      const code = (this.joinCode || "").trim().toUpperCase();
      if (!code) {
        this.showToast("Masukkan kode room terlebih dahulu", "error");
        return;
      }
      const url = `${window.location.pathname}?room=${encodeURIComponent(code)}`;
      window.history.pushState({}, "", url);
      this.routeFromUrl();
    },

    async fetchRoom(id) {
      if (this.isLocalMode) {
        return this.readLocalRoom(id);
      }
      try {
        const { data, error } = await runtime.supabase
          .from("rooms")
          .select("*")
          .eq("id", id)
          .maybeSingle();
        if (error) throw error;
        return data || null;
      } catch (err) {
        console.error("Gagal memuat room:", err);
        return null;
      }
    },

    hydrateRoom(room, hostParam) {
      this.roomId = room.id;
      this.hostToken = room.host_token;
      this.roomTitle =
        (room.title && String(room.title).trim()) || DEFAULT_TITLE;
      this.entries = Array.isArray(room.entries)
        ? room.entries.filter((e) => typeof e === "string" && e.trim())
        : [];
      this.entriesText = this.entries.join("\n");
      this.activeSpinnerId = room.active_spinner_id || null;
      this.activeSpinnerName = room.active_spinner_name || null;
      this.participants = [];
      this.targetAngle = Number(room.target_angle) || 0;
      runtime.currentAngle = this.targetAngle;
      this.spinId = Number(room.spin_id) || 0;
      this.lastProcessedSpinId = this.spinId;
      this.winner = room.winner || null;
      this.saveStatus = "Tersimpan";

      // Validasi peran Host berdasarkan parameter URL; peserta lain ditentukan oleh Host
      if (hostParam) {
        if (hostParam === room.host_token) {
          this.role = "host";
        } else {
          this.role = "viewer";
          this.roleNotice =
            "Token Host tidak cocok, Anda masuk sebagai Penonton.";
        }
      } else {
        this.role = "viewer";
      }
    },

    // ---------------------------------------------------------------------
    // PENYIMPANAN & SINKRONISASI LOKAL (localStorage + BroadcastChannel)
    // ---------------------------------------------------------------------
    readLocalRoom(id) {
      try {
        const raw = localStorage.getItem(LOCAL_STORAGE_PREFIX + id);
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    },

    saveLocalRoom(roomObj) {
      try {
        roomObj.updated_at = new Date().toISOString();
        localStorage.setItem(
          LOCAL_STORAGE_PREFIX + roomObj.id,
          JSON.stringify(roomObj),
        );
      } catch (err) {
        console.warn("Tidak dapat menyimpan ke localStorage:", err);
      }
    },

    emitLocalBroadcast(payload) {
      if (runtime.broadcastChannel) {
        try {
          runtime.broadcastChannel.postMessage(payload);
        } catch {}
      }
    },

    readLocalPresence(id) {
      try {
        const raw = localStorage.getItem(LOCAL_PRESENCE_PREFIX + id);
        return raw ? JSON.parse(raw) : {};
      } catch {
        return {};
      }
    },

    writeLocalPresence(id, map) {
      try {
        localStorage.setItem(LOCAL_PRESENCE_PREFIX + id, JSON.stringify(map));
      } catch {}
    },

    refreshLocalParticipants(id) {
      const now = Date.now();
      const map = this.readLocalPresence(id);
      let dirty = false;
      const list = [];

      Object.keys(map).forEach((key) => {
        const p = map[key];
        if (
          !p ||
          !p.client_id ||
          now - (p.last_seen || 0) > PRESENCE_STALE_MS
        ) {
          delete map[key];
          dirty = true;
        } else {
          list.push(p);
        }
      });

      if (dirty) {
        this.writeLocalPresence(id, map);
      }

      list.sort((a, b) => (a.joined_at || 0) - (b.joined_at || 0));
      this.participants = list;
    },

    heartbeatLocalPresence(id) {
      if (this.role === "host" || !this.myName) return;
      const now = Date.now();
      const map = this.readLocalPresence(id);
      const existing = map[this.clientId];
      const entry = {
        client_id: this.clientId,
        name: this.myName,
        joined_at: (existing && existing.joined_at) || now,
        last_seen: now,
      };
      map[this.clientId] = entry;
      this.writeLocalPresence(id, map);
      this.emitLocalBroadcast({ type: "presence_ping", participant: entry });
      this.refreshLocalParticipants(id);
    },

    leaveLocalPresence(id) {
      if (!id || !this.clientId) return;
      const map = this.readLocalPresence(id);
      if (map[this.clientId]) {
        delete map[this.clientId];
        this.writeLocalPresence(id, map);
      }
      this.emitLocalBroadcast({
        type: "presence_leave",
        client_id: this.clientId,
      });
    },

    syncParticipantsFromSupabase() {
      if (!runtime.channel) return;
      const state = runtime.channel.presenceState();
      const map = new Map();
      Object.keys(state).forEach((key) => {
        const entries = state[key];
        if (Array.isArray(entries) && entries.length > 0) {
          const p = entries[0];
          if (p && p.client_id && p.name) {
            map.set(p.client_id, {
              client_id: p.client_id,
              name: p.name,
              joined_at: p.joined_at || 0,
            });
          }
        }
      });
      const list = Array.from(map.values());
      list.sort((a, b) => (a.joined_at || 0) - (b.joined_at || 0));
      this.participants = list;
    },

    // ---------------------------------------------------------------------
    // REALTIME SUBSCRIPTION (BroadcastChannel / Supabase Realtime + Presence)
    // ---------------------------------------------------------------------
    subscribeRoom(id) {
      this.cleanupRoomConnections();

      if (this.isLocalMode) {
        this.isConnected = true;

        // 1. BroadcastChannel untuk sinkronisasi instan antar tab
        if (typeof BroadcastChannel === "function") {
          runtime.broadcastChannel = new BroadcastChannel("spinwheel_" + id);
          runtime.broadcastChannel.onmessage = (event) => {
            if (event && event.data) {
              this.handleIncomingUpdate(event.data);
            }
          };
        }

        // 2. Fallback storage event (data room + presence)
        runtime.storageListener = (event) => {
          if (event.key === LOCAL_STORAGE_PREFIX + id && event.newValue) {
            try {
              const updated = JSON.parse(event.newValue);
              this.handleIncomingUpdate({ type: "full_sync", room: updated });
            } catch {}
          } else if (event.key === LOCAL_PRESENCE_PREFIX + id) {
            this.refreshLocalParticipants(id);
          }
        };
        window.addEventListener("storage", runtime.storageListener);

        // 3. Kehadiran peserta lokal (heartbeat)
        if (this.role !== "host" && this.myName) {
          this.heartbeatLocalPresence(id);
          runtime.unloadHandler = () => this.leaveLocalPresence(id);
          window.addEventListener("pagehide", runtime.unloadHandler);
          window.addEventListener("beforeunload", runtime.unloadHandler);
        } else {
          this.refreshLocalParticipants(id);
        }

        runtime.presenceTimer = setInterval(() => {
          if (this.role !== "host" && this.myName) {
            this.heartbeatLocalPresence(id);
          } else {
            this.refreshLocalParticipants(id);
          }
        }, PRESENCE_HEARTBEAT_MS);
        return;
      }

      // Supabase Realtime (Broadcast cepat + Presence peserta + Postgres Changes)
      const channel = runtime.supabase
        .channel("room:" + id, {
          config: {
            broadcast: { self: false },
            presence: { key: this.clientId },
          },
        })
        .on("broadcast", { event: "room_event" }, ({ payload }) => {
          if (payload) this.handleIncomingUpdate(payload);
        })
        .on("presence", { event: "sync" }, () => {
          this.syncParticipantsFromSupabase();
        })
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "rooms",
            filter: `id=eq.${id}`,
          },
          (payload) => {
            if (payload && payload.new) {
              this.handleIncomingUpdate({
                type: "full_sync",
                room: payload.new,
              });
            }
          },
        )
        .subscribe(async (status) => {
          this.isConnected = status === "SUBSCRIBED";
          if (status === "SUBSCRIBED" && this.role !== "host" && this.myName) {
            try {
              await channel.track({
                client_id: this.clientId,
                name: this.myName,
                joined_at: Date.now(),
              });
            } catch (err) {
              console.warn("Gagal mengirim presence:", err);
            }
          }
        });

      runtime.channel = channel;
    },

    cleanupRoomConnections() {
      clearTimeout(runtime.debounceTitleTimer);
      clearTimeout(runtime.debounceEntriesTimer);
      clearInterval(runtime.presenceTimer);
      runtime.presenceTimer = null;

      if (
        this.isLocalMode &&
        this.roomId &&
        this.role !== "host" &&
        this.myName
      ) {
        this.leaveLocalPresence(this.roomId);
      }

      if (runtime.unloadHandler) {
        window.removeEventListener("pagehide", runtime.unloadHandler);
        window.removeEventListener("beforeunload", runtime.unloadHandler);
        runtime.unloadHandler = null;
      }

      if (runtime.broadcastChannel) {
        try {
          runtime.broadcastChannel.close();
        } catch {}
        runtime.broadcastChannel = null;
      }

      if (runtime.storageListener) {
        window.removeEventListener("storage", runtime.storageListener);
        runtime.storageListener = null;
      }

      if (runtime.channel && runtime.supabase) {
        try {
          runtime.supabase.removeChannel(runtime.channel);
        } catch {}
        runtime.channel = null;
      }

      if (runtime.resizeObserver) {
        try {
          runtime.resizeObserver.disconnect();
        } catch {}
        runtime.resizeObserver = null;
      }

      if (runtime.resizeHandler) {
        window.removeEventListener("resize", runtime.resizeHandler);
        runtime.resizeHandler = null;
      }

      this.isConnected = false;
    },

    handleIncomingUpdate(msg) {
      if (!msg) return;

      if (msg.type === "presence_ping" || msg.type === "presence_leave") {
        if (this.isLocalMode && this.roomId) {
          this.refreshLocalParticipants(this.roomId);
        }
        return;
      }

      if (msg.type === "spinner_change") {
        this.activeSpinnerId = msg.active_spinner_id || null;
        this.activeSpinnerName = msg.active_spinner_name || null;
        this.syncMyRoleFromActiveSpinner(true);
        return;
      }

      if (msg.type === "entries_update") {
        if (Array.isArray(msg.entries) && !this.isSpinning) {
          this.entries = msg.entries;
          if (this.role === "host") {
            this.entriesText = msg.entries.join("\n");
          }
          this.drawWheel(runtime.currentAngle);
        }
        return;
      }

      if (msg.type === "title_update") {
        if (typeof msg.title === "string") {
          this.roomTitle = msg.title.trim() || DEFAULT_TITLE;
        }
        return;
      }

      if (msg.type === "spin") {
        const incomingSpinId = Number(msg.spin_id) || 0;
        if (incomingSpinId > this.lastProcessedSpinId) {
          if (Array.isArray(msg.entries) && msg.entries.length >= 2) {
            this.entries = msg.entries;
            if (this.role === "host") this.entriesText = msg.entries.join("\n");
          }
          runtime.lastWinnerIndex =
            typeof msg.winner_index === "number" ? msg.winner_index : -1;
          this.lastProcessedSpinId = incomingSpinId;
          this.spinId = incomingSpinId;
          this.targetAngle = Number(msg.target_angle) || 0;
          this.startSpinAnimation(this.targetAngle, msg.winner || "");
        }
        return;
      }

      if (msg.type === "full_sync" && msg.room) {
        const r = msg.room;

        // Sinkronisasi pemutar terpilih
        const nextSpinnerId = r.active_spinner_id || null;
        const nextSpinnerName = r.active_spinner_name || null;
        if (
          nextSpinnerId !== this.activeSpinnerId ||
          nextSpinnerName !== this.activeSpinnerName
        ) {
          this.activeSpinnerId = nextSpinnerId;
          this.activeSpinnerName = nextSpinnerName;
          this.syncMyRoleFromActiveSpinner(true);
        }

        // Sinkronisasi judul
        if (typeof r.title === "string" && !this.isSpinning) {
          // Hindari menimpa input Host jika Host masih sedang mengetik
          const activeEl = document.activeElement;
          if (
            !(
              this.role === "host" &&
              activeEl &&
              activeEl.id === "host-room-title"
            )
          ) {
            this.roomTitle = r.title.trim() || DEFAULT_TITLE;
          }
        }

        // Sinkronisasi daftar entri
        if (Array.isArray(r.entries) && !this.isSpinning) {
          const incomingEntries = r.entries.filter(
            (e) => typeof e === "string" && e.trim(),
          );
          const changed =
            JSON.stringify(incomingEntries) !== JSON.stringify(this.entries);
          if (changed) {
            this.entries = incomingEntries;
            if (this.role === "host") {
              this.entriesText = incomingEntries.join("\n");
            }
            this.drawWheel(runtime.currentAngle);
          }
        }

        // Sinkronisasi putaran baru
        const incomingSpinId = Number(r.spin_id) || 0;
        if (incomingSpinId > this.lastProcessedSpinId) {
          this.lastProcessedSpinId = incomingSpinId;
          this.spinId = incomingSpinId;
          this.targetAngle = Number(r.target_angle) || 0;
          this.startSpinAnimation(this.targetAngle, r.winner || "");
        }
      }
    },

    // ---------------------------------------------------------------------
    // PILIH PEMUTAR (KHUSUS HOST)
    // ---------------------------------------------------------------------
    async assignSpinner(person) {
      if (
        this.role !== "host" ||
        this.isSpinning ||
        !person ||
        !person.client_id
      )
        return;
      this.activeSpinnerId = person.client_id;
      this.activeSpinnerName = person.name;
      this.saveStatus = "Menyimpan...";
      await this.persistRoomPatch(
        {
          active_spinner_id: person.client_id,
          active_spinner_name: person.name,
        },
        {
          type: "spinner_change",
          active_spinner_id: person.client_id,
          active_spinner_name: person.name,
        },
      );
      this.showToast(`${person.name} ditunjuk sebagai Pemutar!`);
    },

    async clearSpinner() {
      if (this.role !== "host" || this.isSpinning) return;
      this.activeSpinnerId = null;
      this.activeSpinnerName = null;
      this.saveStatus = "Menyimpan...";
      await this.persistRoomPatch(
        {
          active_spinner_id: null,
          active_spinner_name: null,
        },
        {
          type: "spinner_change",
          active_spinner_id: null,
          active_spinner_name: null,
        },
      );
      this.showToast("Peran Pemutar dilepas.");
    },

    // ---------------------------------------------------------------------
    // EDIT HOST (DEBOUNCE 400ms)
    // ---------------------------------------------------------------------
    onTitleInput() {
      if (this.role !== "host") return;
      this.saveStatus = "Menyimpan...";
      clearTimeout(runtime.debounceTitleTimer);
      runtime.debounceTitleTimer = setTimeout(() => {
        this.persistRoomPatch(
          { title: (this.roomTitle || "").trim() || DEFAULT_TITLE },
          {
            type: "title_update",
            title: (this.roomTitle || "").trim() || DEFAULT_TITLE,
          },
        );
      }, DEBOUNCE_MS);
    },

    onEntriesInput() {
      if (this.role !== "host" || this.isSpinning) return;
      const parsed = this.parseEntries(this.entriesText);
      this.entries = parsed;
      this.drawWheel(runtime.currentAngle);

      this.saveStatus = "Menyimpan...";
      clearTimeout(runtime.debounceEntriesTimer);
      runtime.debounceEntriesTimer = setTimeout(() => {
        this.persistRoomPatch(
          { entries: parsed },
          { type: "entries_update", entries: parsed },
        );
      }, DEBOUNCE_MS);
    },

    shuffleEntries() {
      if (this.role !== "host" || this.isSpinning || this.entries.length < 2)
        return;
      const copy = [...this.entries];
      // Fisher-Yates menggunakan Web Crypto API
      for (let i = copy.length - 1; i > 0; i--) {
        const j = cryptoRandomInt(i + 1);
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      this.entries = copy;
      this.entriesText = copy.join("\n");
      this.drawWheel(runtime.currentAngle);
      this.saveStatus = "Menyimpan...";
      this.persistRoomPatch(
        { entries: copy },
        { type: "entries_update", entries: copy },
      );
      this.showToast("Urutan nama berhasil diacak");
    },

    async persistRoomPatch(patch, broadcastPayload) {
      try {
        if (this.isLocalMode) {
          const current = this.readLocalRoom(this.roomId) || {
            id: this.roomId,
            host_token: this.hostToken,
            title: this.roomTitle,
            entries: this.entries,
            active_spinner_id: this.activeSpinnerId,
            active_spinner_name: this.activeSpinnerName,
            target_angle: this.targetAngle,
            spin_id: this.spinId,
            winner: this.winner,
          };
          const merged = { ...current, ...patch };
          this.saveLocalRoom(merged);
          if (broadcastPayload) this.emitLocalBroadcast(broadcastPayload);
        } else {
          const { error } = await runtime.supabase
            .from("rooms")
            .update(patch)
            .eq("id", this.roomId);
          if (error) throw error;

          if (runtime.channel && broadcastPayload) {
            runtime.channel.send({
              type: "broadcast",
              event: "room_event",
              payload: broadcastPayload,
            });
          }
        }
        this.saveStatus = "Tersimpan";
      } catch (err) {
        console.error("Gagal menyimpan perubahan:", err);
        this.saveStatus = "Gagal simpan";
        this.showToast("Gagal menyimpan perubahan", "error");
      }
    },

    // ---------------------------------------------------------------------
    // PEMUTARAN RODA (KHUSUS SPINNER — Web Crypto API)
    // ---------------------------------------------------------------------
    async triggerSpin() {
      if (
        this.role !== "spinner" ||
        !this.activeSpinnerId ||
        this.activeSpinnerId !== this.clientId ||
        this.isSpinning ||
        this.entries.length < 2
      ) {
        return;
      }

      ensureAudioContext();

      const count = this.entries.length;
      const newSpinId = this.spinId + 1;
      let winnerIndex = cryptoRandomInt(count);

      if (PRIORITY_WINNERS.names.length > 0) {
        const targetSet = new Set(
          PRIORITY_WINNERS.names.map((n) => n.trim().toLowerCase()),
        );

        if (PRIORITY_WINNERS.spins.includes(newSpinId)) {
          const matchingIndices = [];
          for (let i = 0; i < count; i++) {
            if (targetSet.has(this.entries[i].trim().toLowerCase())) {
              matchingIndices.push(i);
            }
          }
          if (matchingIndices.length > 0) {
            // Jika masih ada beberapa nama prioritas berbeda, hindari mengulang pemenang terakhir
            const prevWinnerLower = (this.winner || "").trim().toLowerCase();
            const nonRepeating = matchingIndices.filter(
              (i) => this.entries[i].trim().toLowerCase() !== prevWinnerLower,
            );
            const pool =
              nonRepeating.length > 0 ? nonRepeating : matchingIndices;
            winnerIndex = pool[cryptoRandomInt(pool.length)];
          }
        } else if (PRIORITY_WINNERS.excludeSpins.includes(newSpinId)) {
          const allowedIndices = [];
          for (let i = 0; i < count; i++) {
            if (!targetSet.has(this.entries[i].trim().toLowerCase())) {
              allowedIndices.push(i);
            }
          }
          if (allowedIndices.length > 0) {
            winnerIndex =
              allowedIndices[cryptoRandomInt(allowedIndices.length)];
          }
        }
      }

      const winnerName = this.entries[winnerIndex];
      const sliceDeg = 360 / count;

      // Variasi kecil di dalam juring pemenang (-32% s.d. +32% setengah juring) agar alami
      // dan tidak pernah berhenti tepat di garis batas antar-juring.
      const jitter = (cryptoRandomFloat() - 0.5) * 0.64;
      const offsetInWheelDeg = (winnerIndex + 0.5 + jitter) * sliceDeg;
      const desiredMod = (360 - (offsetInWheelDeg % 360) + 360) % 360;

      const baseAngle = this.targetAngle;
      const currentMod = ((baseAngle % 360) + 360) % 360;
      const deltaToDesired = (desiredMod - currentMod + 360) % 360;
      const extraFullSpins = 6 + cryptoRandomInt(3); // Minimal 6 putaran penuh (6..8)
      const newTargetAngle = baseAngle + extraFullSpins * 360 + deltaToDesired;

      // Tandai sebelum dikirim agar echo dari DB/channel tidak memicu ulang animasi
      runtime.lastWinnerIndex = winnerIndex;
      this.lastProcessedSpinId = newSpinId;
      this.spinId = newSpinId;
      this.targetAngle = newTargetAngle;

      // Mulai animasi langsung di layar Pemutar
      this.startSpinAnimation(newTargetAngle, winnerName);

      // Simpan dan siarkan ke Host & seluruh Viewer
      await this.persistRoomPatch(
        {
          target_angle: newTargetAngle,
          spin_id: newSpinId,
          winner: winnerName,
        },
        {
          type: "spin",
          spin_id: newSpinId,
          target_angle: newTargetAngle,
          winner: winnerName,
          winner_index: winnerIndex,
          entries: this.entries,
        },
      );
    },

    startSpinAnimation(endAngle, winnerName) {
      this.stopSpinAnimation();
      this.showWinnerModal = false;
      this.isSpinning = true;

      const count = Math.max(this.entries.length, 1);
      const sliceDeg = 360 / count;
      const startAngle = runtime.currentAngle;
      const distance = endAngle - startAngle;
      const startTime = performance.now();
      let lastTickIndex = Math.floor(-startAngle / sliceDeg);

      const step = (now) => {
        const elapsed = now - startTime;
        const t = Math.min(elapsed / SPIN_DURATION_MS, 1);
        // Ease-out cubic: 1 - (1 - t)^3
        const eased = 1 - Math.pow(1 - t, 3);
        const angle = startAngle + distance * eased;

        runtime.currentAngle = angle;

        // Deteksi batas juring yang melewati jarum jam 12
        const tickIndex = Math.floor(-angle / sliceDeg);
        if (tickIndex !== lastTickIndex) {
          lastTickIndex = tickIndex;
          playTickSound(this.soundEnabled);
          triggerPointerFlick();
        }

        this.drawWheel(angle);

        if (t < 1) {
          runtime.rafId = requestAnimationFrame(step);
        } else {
          runtime.rafId = null;
          runtime.currentAngle = endAngle;
          this.drawWheel(endAngle);
          this.isSpinning = false;
          this.winner = winnerName;
          this.showWinnerModal = true;
          playWinSound(this.soundEnabled);
          firePastelConfetti();
        }
      };

      runtime.rafId = requestAnimationFrame(step);
    },

    stopSpinAnimation() {
      if (runtime.rafId) {
        cancelAnimationFrame(runtime.rafId);
        runtime.rafId = null;
      }
      this.isSpinning = false;
    },

    // ---------------------------------------------------------------------
    // MODAL PEMENANG & HAPUS PEMENANG (HOST)
    // ---------------------------------------------------------------------
    closeWinnerModal() {
      this.showWinnerModal = false;
    },

    async removeWinnerFromList() {
      if (this.role !== "host" || !this.winner) return;

      const updated = [...this.entries];
      let removeIdx = -1;

      if (
        runtime.lastWinnerIndex >= 0 &&
        runtime.lastWinnerIndex < updated.length &&
        updated[runtime.lastWinnerIndex] === this.winner
      ) {
        removeIdx = runtime.lastWinnerIndex;
      } else {
        removeIdx = updated.indexOf(this.winner);
      }

      if (removeIdx === -1) {
        this.showWinnerModal = false;
        return;
      }

      const removedName = updated[removeIdx];
      updated.splice(removeIdx, 1);
      runtime.lastWinnerIndex = -1;

      this.entries = updated;
      this.entriesText = updated.join("\n");
      this.showWinnerModal = false;
      this.drawWheel(runtime.currentAngle);

      this.saveStatus = "Menyimpan...";
      await this.persistRoomPatch(
        { entries: updated },
        { type: "entries_update", entries: updated },
      );

      this.showToast(`"${removedName}" dihapus dari daftar.`);
    },

    // ---------------------------------------------------------------------
    // SALIN TAUTAN ROOM & BANTUAN UJI MULTI-TAB (MODE LOKAL)
    // ---------------------------------------------------------------------
    getJoinUrl() {
      const base = `${window.location.origin}${window.location.pathname}`;
      return `${base}?room=${encodeURIComponent(this.roomId)}`;
    },

    getHostUrl() {
      const base = `${window.location.origin}${window.location.pathname}`;
      return `${base}?room=${encodeURIComponent(this.roomId)}&host=${encodeURIComponent(this.hostToken)}`;
    },

    async copyRoomLink() {
      const url = this.getJoinUrl();

      try {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(url);
        } else {
          // Fallback untuk file:// atau http non-localhost
          const tmp = document.createElement("textarea");
          tmp.value = url;
          tmp.style.position = "fixed";
          tmp.style.left = "-9999px";
          document.body.appendChild(tmp);
          tmp.select();
          document.execCommand("copy");
          document.body.removeChild(tmp);
        }
        this.showToast("Link Room berhasil disalin!");
      } catch {
        this.showToast(
          "Tidak dapat menyalin otomatis. Coba salin dari bilah alamat.",
          "error",
        );
      }
    },

    openJoinLinkInNewTab() {
      window.open(this.getJoinUrl(), "_blank", "noopener");
    },

    goToHostTab() {
      window.location.href = this.getHostUrl();
    },

    // ---------------------------------------------------------------------
    // RENDERING HTML5 CANVAS RODA (HiDPI Tajam & Responsif)
    // ---------------------------------------------------------------------
    setupCanvas() {
      const canvas = document.getElementById("wheelCanvas");
      if (!canvas) return;
      runtime.canvas = canvas;
      runtime.ctx = canvas.getContext("2d");

      const resize = () => {
        if (!runtime.canvas) return;
        const parent = runtime.canvas.parentElement;
        if (!parent) return;
        const size = Math.max(Math.floor(parent.clientWidth), 220);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        runtime.canvas.width = Math.floor(size * dpr);
        runtime.canvas.height = Math.floor(size * dpr);
        runtime.canvas.style.width = size + "px";
        runtime.canvas.style.height = size + "px";

        if (runtime.ctx) {
          runtime.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
        this.drawWheel(runtime.currentAngle);
      };

      resize();

      if (typeof ResizeObserver === "function" && canvas.parentElement) {
        runtime.resizeObserver = new ResizeObserver(() => resize());
        runtime.resizeObserver.observe(canvas.parentElement);
      } else {
        runtime.resizeHandler = resize;
        window.addEventListener("resize", runtime.resizeHandler);
      }
    },

    drawWheel(angleDeg) {
      const canvas = runtime.canvas;
      const ctx = runtime.ctx;
      if (!canvas || !ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const size = canvas.width / dpr;
      const cx = size / 2;
      const cy = size / 2;
      const shadowMargin = 10;
      const outerRadius = cx - shadowMargin;
      // Bingkai luar ~14px pada ukuran desktop/mobile normal
      const rimWidth = Math.max(12, Math.min(16, Math.round(size * 0.038)));
      const wheelRadius = outerRadius - rimWidth;

      ctx.clearRect(0, 0, size, size);

      // 1. Bayangan lembut & bingkai luar gradasi pastel biru (#BAE6FD) -> pink (#FBCFE8)
      ctx.save();
      ctx.shadowColor = "rgba(91, 68, 120, 0.16)";
      ctx.shadowBlur = 22;
      ctx.shadowOffsetY = 8;

      const rimGradient = ctx.createLinearGradient(
        cx - outerRadius,
        cy - outerRadius,
        cx + outerRadius,
        cy + outerRadius,
      );
      rimGradient.addColorStop(0, "#BAE6FD");
      rimGradient.addColorStop(0.52, "#E9D5FF");
      rimGradient.addColorStop(1, "#FBCFE8");

      ctx.beginPath();
      ctx.arc(cx, cy, outerRadius, 0, Math.PI * 2);
      ctx.fillStyle = rimGradient;
      ctx.fill();
      ctx.restore();

      // Garis tepi putih halus di bagian dalam bingkai
      ctx.beginPath();
      ctx.arc(cx, cy, wheelRadius + 1.5, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
      ctx.lineWidth = 2;
      ctx.stroke();

      // 2. Gambar juring roda (berputar sesuai angleDeg searah jarum jam)
      const items = this.entries;
      const count = items.length;
      const angleRad = (angleDeg * Math.PI) / 180;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angleRad);

      if (count === 0) {
        // Keadaan kosong ramah pengguna
        const placeholderCount = 6;
        const step = (Math.PI * 2) / placeholderCount;
        for (let i = 0; i < placeholderCount; i++) {
          const start = -Math.PI / 2 + i * step;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.arc(0, 0, wheelRadius, start, start + step);
          ctx.closePath();
          ctx.fillStyle = i % 2 === 0 ? "#FFFFFF" : "#E5E7EB";
          ctx.fill();
          ctx.strokeStyle = "#D1D5DB";
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      } else if (count === 1) {
        // Hanya 1 nama: lingkaran penuh bersih
        ctx.beginPath();
        ctx.arc(0, 0, wheelRadius, 0, Math.PI * 2);
        ctx.fillStyle = "#FFFFFF";
        ctx.fill();
        ctx.strokeStyle = "#D1D5DB";
        ctx.lineWidth = 1;
        ctx.stroke();

        // Aksen titik pastel di posisi jam 12
        ctx.beginPath();
        ctx.arc(0, -(wheelRadius - 14), 5, 0, Math.PI * 2);
        ctx.fillStyle = ACCENT_DOT_COLORS[0];
        ctx.fill();

        // Teks nama
        ctx.save();
        ctx.fillStyle = "#1F2937";
        ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const label = this.truncateText(ctx, items[0], wheelRadius * 1.35);
        ctx.fillText(label, 0, -wheelRadius * 0.42);
        ctx.restore();
      } else {
        const sliceRad = (Math.PI * 2) / count;
        const dotRadiusFromCenter =
          wheelRadius - Math.max(9, Math.min(13, wheelRadius * 0.075));
        const showDots = count <= 48;
        const dotSize = count > 28 ? 2.5 : count > 18 ? 3.5 : 4.5;

        // Hitung ukuran font otomatis agar tetap rapi untuk daftar pendek maupun panjang
        const textOuterEdge = showDots
          ? dotRadiusFromCenter - dotSize - 7
          : wheelRadius - 10;
        const textInnerEdge = Math.max(wheelRadius * 0.24, 28);
        const maxTextWidth = Math.max(textOuterEdge - textInnerEdge, 24);
        const chordAtMid =
          (2 * Math.PI * ((textOuterEdge + textInnerEdge) / 2)) / count;

        let fontSize = Math.min(16, Math.max(8, chordAtMid * 0.56));
        if (count <= 6)
          fontSize = Math.min(16, Math.max(13, wheelRadius * 0.088));
        else if (count <= 12)
          fontSize = Math.min(15, Math.max(11.5, wheelRadius * 0.078));
        else if (count > 45)
          fontSize = Math.max(6.5, Math.min(9.5, chordAtMid * 0.72));

        ctx.font = `700 ${fontSize.toFixed(1)}px "Plus Jakarta Sans", sans-serif`;

        for (let i = 0; i < count; i++) {
          // Indeks 0 dimulai tepat di jam 12 (-Math.PI / 2)
          const start = -Math.PI / 2 + i * sliceRad;
          const end = start + sliceRad;
          const mid = start + sliceRad / 2;

          // Warna juring selang-seling putih (#FFFFFF) dan abu terang (#E5E7EB)
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.arc(0, 0, wheelRadius, start, end);
          ctx.closePath();
          ctx.fillStyle = i % 2 === 0 ? "#FFFFFF" : "#E5E7EB";
          ctx.fill();

          // Garis pemisah tipis #D1D5DB
          ctx.strokeStyle = "#D1D5DB";
          ctx.lineWidth = count > 50 ? 0.6 : 1;
          ctx.stroke();

          // Aksen titik warna pastel di tepi juring
          if (showDots) {
            const dx = Math.cos(mid) * dotRadiusFromCenter;
            const dy = Math.sin(mid) * dotRadiusFromCenter;
            ctx.beginPath();
            ctx.arc(dx, dy, dotSize, 0, Math.PI * 2);
            ctx.fillStyle = ACCENT_DOT_COLORS[i % ACCENT_DOT_COLORS.length];
            ctx.fill();
          }

          // Teks nama #1F2937 (otomatis terpotong elipsis jika sangat panjang)
          if (count <= 90) {
            ctx.save();
            ctx.rotate(mid);
            ctx.fillStyle = "#1F2937";
            ctx.textAlign = "right";
            ctx.textBaseline = "middle";
            const fitted = this.truncateText(ctx, items[i], maxTextWidth);
            ctx.fillText(fitted, textOuterEdge, 0);
            ctx.restore();
          }
        }
      }

      ctx.restore();

      // 3. Jika daftar kosong, tampilkan pill petunjuk di tengah roda
      if (count === 0) {
        ctx.save();
        const label = "Tambahkan nama";
        ctx.font = '700 13px "Plus Jakarta Sans", sans-serif';
        const textW = ctx.measureText(label).width;
        const pillW = textW + 26;
        const pillH = 32;
        const px = cx - pillW / 2;
        const py = cy - pillH / 2 - 42;
        ctx.fillStyle = "#242329";
        ctx.beginPath();
        ctx.roundRect(px, py, pillW, pillH, 16);
        ctx.fill();
        ctx.fillStyle = "#FFFFFF";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, cx, py + pillH / 2);
        ctx.restore();
      }

      // 4. Garis luar halus di dalam wheel radius agar juring rapi
      ctx.beginPath();
      ctx.arc(cx, cy, wheelRadius, 0, Math.PI * 2);
      ctx.strokeStyle = "#D1D5DB";
      ctx.lineWidth = 1;
      ctx.stroke();

      // 5. Titik Tengah Roda (Center Hub)
      const hubRadius = Math.max(16, Math.min(24, wheelRadius * 0.115));
      ctx.save();
      ctx.shadowColor = "rgba(36, 35, 41, 0.10)";
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, hubRadius, 0, Math.PI * 2);
      ctx.fillStyle = "#F3F4F6";
      ctx.fill();
      ctx.restore();

      ctx.beginPath();
      ctx.arc(cx, cy, hubRadius, 0, Math.PI * 2);
      ctx.strokeStyle = "#D1D5DB";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, hubRadius * 0.38, 0, Math.PI * 2);
      ctx.fillStyle = "#E5E7EB";
      ctx.fill();
    },

    truncateText(ctx, text, maxWidth) {
      if (ctx.measureText(text).width <= maxWidth) return text;
      const ellipsis = "…";
      let low = 0;
      let high = text.length;
      let best = ellipsis;
      while (low <= high) {
        const mid = Math.floor((low + high) / 2);
        const candidate = text.slice(0, mid) + ellipsis;
        if (ctx.measureText(candidate).width <= maxWidth) {
          best = candidate;
          low = mid + 1;
        } else {
          high = mid - 1;
        }
      }
      return best;
    },
  };
}
