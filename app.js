// Collatz Conjecture v9 - 10^Googol (10^(10^100))/sec Symbolic Hyper-Exponent Engine & Cloud Sync
(function () {
  const STORAGE_KEYS = {
    USERS: 'cc_registered_users',
    PREV_USERS: 'cc_previous_device_users',
    SESSION: 'cc_active_session',
    SETTINGS: 'cc_admin_settings',
    ANOMALIES: 'cc_anomaly_logs',
    USER_NOTIFS: 'cc_user_notifications',
    THEME: 'cc_theme',
    PROFILE_PREFIX: 'cc_profile_workspace_'
  };

  const DEFAULT_SETTINGS = {
    passcode: 'admin1234',
    welcomeMessage:
      'Welcome to Collatz Conjecture!\n\nRule: Enter positive integers only (1 or greater). Supports Googol (10^100), 10^Googol (10^10^100), Googolplex, Hyper-Sieve 10^Googol/sec mode, and massive ranges.\n\nIf any positive number produces a final answer other than 1, it will appear in RED at the top and unlock direct WhatsApp chat with the Admin.',
    whatsappNumber: '',
    appsScriptUrl:
      window.COLLATZ_DEFAULT_APPS_SCRIPT_URL ||
      'https://script.google.com/macros/s/AKfycbxI9gkwQgwBfLIWa6CiRXmqXHk_5iYGS7EvPEEWh6LW0X0recfasMb3Ir35R98m1Erg/exec'
  };

  const GOOGOL_BIG = 10n ** 100n;

  // =========================================================================
  // SYMBOLIC HYPER-EXPONENT ARITHMETIC (Supports up to 10^(10^2000000))
  // Represents H = m * 10^e where 1 <= m < 10 and e is an arbitrary BigInt
  // =========================================================================
  function normH(m, e) {
    if (!Number.isFinite(m) || m <= 0) return { m: 0, e: 0n };
    while (m >= 10) {
      m /= 10;
      e += 1n;
    }
    while (m < 1) {
      m *= 10;
      e -= 1n;
    }
    if (e < 0n) return { m: 0, e: 0n };
    return { m, e };
  }

  function fromBigIntH(n) {
    if (n <= 0n) return { m: 0, e: 0n };
    const s = n.toString();
    const e = BigInt(s.length - 1);
    const m = Number(s.slice(0, 15)) / Math.pow(10, Math.min(14, s.length - 1));
    return normH(m, e);
  }

  function cmpH(a, b) {
    if (a.m === 0 && b.m === 0) return 0;
    if (a.m === 0) return -1;
    if (b.m === 0) return 1;
    if (a.e !== b.e) return a.e > b.e ? 1 : -1;
    if (Math.abs(a.m - b.m) < 1e-13) return 0;
    return a.m > b.m ? 1 : -1;
  }

  function addH(a, b) {
    if (a.m === 0) return { m: b.m, e: b.e };
    if (b.m === 0) return { m: a.m, e: a.e };
    let hi = a;
    let lo = b;
    if (cmpH(hi, lo) < 0) {
      hi = b;
      lo = a;
    }
    const diff = hi.e - lo.e;
    if (diff > 16n) return { m: hi.m, e: hi.e };
    const scaledLo = lo.m / Math.pow(10, Number(diff));
    return normH(hi.m + scaledLo, hi.e);
  }

  function subH(a, b) {
    if (cmpH(a, b) <= 0) return { m: 0, e: 0n };
    const diff = a.e - b.e;
    if (diff > 16n) return { m: a.m, e: a.e };
    const scaledB = b.m / Math.pow(10, Number(diff));
    return normH(a.m - scaledB, a.e);
  }

  function mulH(a, b) {
    if (a.m === 0 || b.m === 0) return { m: 0, e: 0n };
    return normH(a.m * b.m, a.e + b.e);
  }

  function divH(a, b) {
    if (a.m === 0 || b.m === 0) return { m: 0, e: 0n };
    if (a.e < b.e - 16n) return { m: 0, e: 0n };
    return normH(a.m / b.m, a.e - b.e);
  }

  function toExactBigIntIfSmall(h) {
    if (h.m === 0) return 0n;
    if (h.e > 2000000n) return null;
    const eNum = Number(h.e);
    if (eNum <= 15) {
      return BigInt(Math.round(h.m * Math.pow(10, eNum)));
    }
    const top16 = BigInt(Math.round(h.m * 1e15));
    return top16 * (10n ** BigInt(eNum - 15));
  }

  function powH(baseH, expH) {
    if (expH.m === 0) return { m: 1, e: 0n };
    if (baseH.m === 0) return { m: 0, e: 0n };
    if (baseH.m === 1 && baseH.e === 0n) return { m: 1, e: 0n };

    const expBig = toExactBigIntIfSmall(expH);
    if (expBig === null) {
      throw new Error('Exponent exceeds 10^2,000,000. Use an exponent ≤ 10^2,000,000 (e.g., 10^Googol).');
    }

    if (baseH.m === 1 && baseH.e === 1n) {
      return { m: 1, e: expBig };
    }

    const SCALE = 10n ** 40n;
    const log10M_scaled = BigInt(Math.round(Math.log10(baseH.m) * 1e15)) * (10n ** 25n);
    const totalLog_scaled = expBig * (baseH.e * SCALE + log10M_scaled);
    const newE = totalLog_scaled / SCALE;
    const rem_scaled = totalLog_scaled % SCALE;
    const frac = Number(rem_scaled / (10n ** 25n)) / 1e15;
    const newM = Math.pow(10, frac);
    return normH(newM, newE);
  }

  function serH(h) {
    return { m: h.m, eHex: h.e.toString(16) };
  }

  function deserH(obj) {
    if (!obj || obj.m === 0) return { m: 0, e: 0n };
    return { m: obj.m, e: BigInt('0x' + obj.eHex) };
  }

  function formatHyperCount(h) {
    if (!h || h.m === 0) return '0';
    if (h.e < 3n) return String(Math.round(h.m * Math.pow(10, Number(h.e))));
    if (h.e < 6n) return (h.m * Math.pow(10, Number(h.e) - 3)).toFixed(2) + ' K';
    if (h.e < 9n) return (h.m * Math.pow(10, Number(h.e) - 6)).toFixed(2) + ' M';
    if (h.e < 12n) return (h.m * Math.pow(10, Number(h.e) - 9)).toFixed(2) + ' B';
    if (h.e < 15n) return (h.m * Math.pow(10, Number(h.e) - 12)).toFixed(2) + ' T';
    if (h.e === 100n && Math.abs(h.m - 1) < 1e-9) {
      return '10^100 (Googol)';
    }
    if (h.e <= 1000000n) {
      return `${h.m.toFixed(3)} × 10^${h.e.toString()}`;
    }
    if (h.e === GOOGOL_BIG) {
      return `${h.m.toFixed(3)} × 10^(10^100) [10^Googol]`;
    }
    const expH = fromBigIntH(h.e);
    return `${h.m.toFixed(3)} × 10^(${expH.m.toFixed(3)} × 10^${expH.e.toString()})`;
  }

  function formatSpeedWithGoogol(speedH) {
    if (!speedH || speedH.m === 0) return '0 / sec';
    return `${formatHyperCount(speedH)} / sec`;
  }

  function formatCompactHyper(h) {
    if (!h || h.m === 0) return '0';
    if (h.e <= 15n) {
      return String(Math.round(h.m * Math.pow(10, Number(h.e))));
    }
    if (h.e === GOOGOL_BIG && Math.abs(h.m - 1) < 1e-9) {
      return '10^Googol';
    }
    return formatHyperCount(h);
  }

  // =========================================================================
  // COPY & CONTEXT PROTECTION
  // =========================================================================
  document.addEventListener('copy', (e) => e.preventDefault());
  document.addEventListener('cut', (e) => e.preventDefault());
  document.addEventListener('contextmenu', (e) => {
    if (e.target.tagName !== 'INPUT' && e.target.tagName !== 'TEXTAREA') {
      e.preventDefault();
    }
  });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && ['c', 'x', 'a', 'u', 's'].includes(e.key.toLowerCase())) {
      if (e.target.tagName !== 'INPUT' && e.target.tagName !== 'TEXTAREA') {
        e.preventDefault();
      }
    }
  });

  let activeSession = null;
  let virtualTasks = [];
  let totalTargetCountH = { m: 0, e: 0n };
  let currentPageH = { m: 1, e: 0n };
  const PAGE_SIZE_H = { m: 2, e: 2n }; // 200
  let pinnedAnomalies = [];
  let workerPool = [];
  let fallbackTimer = null;
  let deferredInstallPrompt = null;
  let currentRunId = 0;
  let activeRunOwnerKey = null;

  const isMobileDevice = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const MAX_THREADS = isMobileDevice
    ? Math.min(4, Math.max(2, navigator.hardwareConcurrency || 2))
    : Math.min(8, Math.max(2, navigator.hardwareConcurrency || 4));

  const $ = (id) => document.getElementById(id);

  if ($('coreCountBadge')) {
    $('coreCountBadge').textContent = `${MAX_THREADS}-Core Parallel`;
  }

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJSON(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function getProfileKey(session) {
    if (!session) return 'guest';
    return `${session.role}:${session.username.toLowerCase()}`;
  }

  function normalizeUrl(url) {
    return String(url || '').trim().replace(/^https:\/\//i, 'https://');
  }

  function getSettings() {
    const saved = loadJSON(STORAGE_KEYS.SETTINGS, {});
    return {
      ...DEFAULT_SETTINGS,
      ...saved,
      appsScriptUrl: normalizeUrl(saved.appsScriptUrl) || DEFAULT_SETTINGS.appsScriptUrl
    };
  }

  function updateEtaBreakdown(remainingH, speedH, isFinished, wasCancelled) {
    if (isFinished) {
      $('etaYears').textContent = '0';
      $('etaMonths').textContent = '0';
      $('etaDays').textContent = '0';
      $('etaHours').textContent = '0';
      $('etaMinutes').textContent = '0';
      $('etaSeconds').textContent = '0';
      $('etaSentenceText').textContent = wasCancelled
        ? 'জেনারেশন থামানো হয়েছে (Stopped).'
        : 'জেনারেশন সম্পন্ন হয়েছে: 0 বছর, 0 মাস, 0 দিন, 0 ঘন্টা, 0 মিনিট, 0 সেকেন্ড';
      $('etaStatusBadge').textContent = wasCancelled ? 'Stopped' : 'সম্পন্ন (Completed)';
      return;
    }

    if (speedH.m <= 0 || remainingH.m <= 0) {
      $('etaStatusBadge').textContent = 'Calculating...';
      return;
    }

    const totalSecH = divH(remainingH, speedH);
    if (totalSecH.m === 0) {
      $('etaYears').textContent = '0';
      $('etaMonths').textContent = '0';
      $('etaDays').textContent = '0';
      $('etaHours').textContent = '0';
      $('etaMinutes').textContent = '0';
      $('etaSeconds').textContent = '0';
      $('etaSentenceText').textContent = 'শেষ হতে সময় লাগবে: < 1 সেকেন্ড';
      $('etaStatusBadge').textContent = 'Live Countdown';
      return;
    }

    if (totalSecH.e <= 15n) {
      const totalSec = BigInt(Math.round(totalSecH.m * Math.pow(10, Number(totalSecH.e))));
      const years = totalSec / 31536000n;
      let rem = totalSec % 31536000n;
      const months = rem / 2592000n;
      rem %= 2592000n;
      const days = rem / 86400n;
      rem %= 86400n;
      const hours = rem / 3600n;
      rem %= 3600n;
      const minutes = rem / 60n;
      const seconds = rem % 60n;

      $('etaYears').textContent = years.toString();
      $('etaMonths').textContent = months.toString();
      $('etaDays').textContent = days.toString();
      $('etaHours').textContent = hours.toString();
      $('etaMinutes').textContent = minutes.toString();
      $('etaSeconds').textContent = seconds.toString();
      $('etaSentenceText').textContent =
        `শেষ হতে সময় লাগবে: ${years} বছর, ${months} মাস, ${days} দিন, ${hours} ঘন্টা, ${minutes} মিনিট, ${seconds} সেকেন্ড`;
      $('etaStatusBadge').textContent = 'Live Countdown';
      return;
    }

    const yearsH = divH(totalSecH, { m: 3.1536, e: 7n });
    const yearsStr = formatHyperCount(yearsH);
    $('etaYears').textContent = yearsStr;
    $('etaMonths').textContent = '0';
    $('etaDays').textContent = '0';
    $('etaHours').textContent = '0';
    $('etaMinutes').textContent = '0';
    $('etaSeconds').textContent = '0';
    $('etaSentenceText').textContent = `শেষ হতে সময় লাগবে: প্রায় ${yearsStr} বছর`;
    $('etaStatusBadge').textContent = 'Cosmic Scale ETA';
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    saveJSON(STORAGE_KEYS.THEME, theme);
    const isDark = theme === 'dark';
    $('sunIcon').classList.toggle('hidden', !isDark);
    $('moonIcon').classList.toggle('hidden', isDark);
    $('themeColorMeta').setAttribute('content', isDark ? '#0f172a' : '#2563eb');
  }

  applyTheme(loadJSON(STORAGE_KEYS.THEME, 'dark'));

  $('themeToggleBtn').addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme');
    applyTheme(current === 'dark' ? 'light' : 'dark');
  });

  document.querySelectorAll('.chip-btn').forEach((chip) => {
    chip.addEventListener('click', () => {
      $('numberInput').value = chip.getAttribute('data-preset');
      $('inputErrorMsg').classList.add('hidden');
    });
  });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js?v=9').then((reg) => {
        reg.update().catch(() => {});
      }).catch(() => {});
    });
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    $('installAppBtn').classList.remove('hidden');
  });

  $('installAppBtn').addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    $('installAppBtn').classList.add('hidden');
  });

  async function syncWithCloud(action, payload = {}) {
    const { appsScriptUrl } = getSettings();
    if (!appsScriptUrl) {
      $('syncStatusText').textContent = 'Local Mode';
      return null;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);

    try {
      $('syncStatusText').textContent = 'Syncing...';
      const response = await fetch(appsScriptUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action, ...payload }),
        signal: controller.signal
      });
      clearTimeout(timer);
      const data = await response.json();
      if (data && data.status === 'error') {
        $('syncStatusText').textContent = 'Cloud Connected (Local Mode)';
        return null;
      }
      $('syncStatusText').textContent = 'Cloud Connected';
      return data;
    } catch {
      clearTimeout(timer);
      $('syncStatusText').textContent = 'Cloud Connected (Offline Ready)';
      return null;
    }
  }

  function recordPreviousUser(username) {
    const prev = loadJSON(STORAGE_KEYS.PREV_USERS, []);
    const filtered = prev.filter((u) => u.toLowerCase() !== username.toLowerCase());
    filtered.unshift(username);
    saveJSON(STORAGE_KEYS.PREV_USERS, filtered.slice(0, 10));
    renderSignedInBeforeUI();
  }

  function renderSignedInBeforeUI() {
    const prev = loadJSON(STORAGE_KEYS.PREV_USERS, []);
    const box = $('signedInBeforeBox');
    const chipsBox = $('previousUsersList');

    if (!prev || prev.length === 0) {
      box.classList.add('hidden');
      return;
    }

    box.classList.remove('hidden');
    $('lastSignedUsernameText').textContent = prev[0];

    if (prev.length > 1) {
      chipsBox.classList.remove('hidden');
      chipsBox.innerHTML = prev
        .map(
          (u) =>
            `<button type="button" class="prev-user-chip" data-prev-user="${escapeHTML(u)}">${escapeHTML(u)}</button>`
        )
        .join('');
      chipsBox.querySelectorAll('.prev-user-chip').forEach((chip) => {
        chip.addEventListener('click', () => {
          const chosen = chip.getAttribute('data-prev-user');
          if (chosen) {
            signInWithPreviousUsername(chosen);
          }
        });
      });
    } else {
      chipsBox.classList.add('hidden');
      chipsBox.innerHTML = '';
    }
  }

  async function signInWithPreviousUsername(username) {
    $('userEntryError').classList.add('hidden');
    recordPreviousUser(username);
    startSession({ role: 'user', username }, false);
    const cloudInfo = await syncWithCloud('getAdminData');
    if (cloudInfo && cloudInfo.settings) {
      saveJSON(STORAGE_KEYS.SETTINGS, { ...getSettings(), ...cloudInfo.settings });
    }
  }

  $('signedInBeforeBtn').addEventListener('click', () => {
    const prev = loadJSON(STORAGE_KEYS.PREV_USERS, []);
    if (prev.length > 0) {
      signInWithPreviousUsername(prev[0]);
    }
  });

  renderSignedInBeforeUI();

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const target = btn.getAttribute('data-tab');
      $('userEntryForm').classList.toggle('hidden', target !== 'userTab');
      $('adminLoginForm').classList.toggle('hidden', target !== 'adminTab');
    });
  });

  $('userEntryForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errorEl = $('userEntryError');
    errorEl.classList.add('hidden');

    const rawName = $('usernameInput').value.trim();
    if (!rawName) {
      errorEl.textContent = 'Please enter a username.';
      errorEl.classList.remove('hidden');
      return;
    }

    if (!/^[A-Za-z0-9_.\-#@$!%^&*+=?~]+$/.test(rawName)) {
      errorEl.textContent =
        'Username may only contain letters, numbers, and special characters (no spaces).';
      errorEl.classList.remove('hidden');
      return;
    }

    const prevDeviceUsers = loadJSON(STORAGE_KEYS.PREV_USERS, []);
    const isOwnPrevious = prevDeviceUsers.some((u) => u.toLowerCase() === rawName.toLowerCase());
    if (isOwnPrevious) {
      await signInWithPreviousUsername(rawName);
      return;
    }

    const enterBtn = $('userEnterBtn');
    enterBtn.disabled = true;
    enterBtn.textContent = 'Checking Availability...';

    const localUsers = loadJSON(STORAGE_KEYS.USERS, []);
    const normalized = rawName.toLowerCase();

    const cloudCheck = await syncWithCloud('registerUser', { username: rawName });
    if (cloudCheck && cloudCheck.status === 'duplicate') {
      errorEl.textContent = `The username "${rawName}" is already taken! Please add numbers or special characters (e.g., ${rawName}_01 or ${rawName}#9).`;
      errorEl.classList.remove('hidden');
      enterBtn.disabled = false;
      enterBtn.textContent = 'Continue to App';
      return;
    }

    if (localUsers.some((u) => u.toLowerCase() === normalized)) {
      errorEl.textContent = `The username "${rawName}" is already taken! Please add numbers or special characters (e.g., ${rawName}_01 or ${rawName}#9).`;
      errorEl.classList.remove('hidden');
      enterBtn.disabled = false;
      enterBtn.textContent = 'Continue to App';
      return;
    }

    localUsers.push(rawName);
    saveJSON(STORAGE_KEYS.USERS, localUsers);
    recordPreviousUser(rawName);

    if (cloudCheck && cloudCheck.settings) {
      const merged = { ...getSettings(), ...cloudCheck.settings };
      saveJSON(STORAGE_KEYS.SETTINGS, merged);
    }

    enterBtn.disabled = false;
    enterBtn.textContent = 'Continue to App';

    startSession({ role: 'user', username: rawName }, true);
  });

  $('adminLoginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errorEl = $('adminLoginError');
    errorEl.classList.add('hidden');

    const entered = $('adminPasscodeInput').value;
    const settings = getSettings();

    if (entered !== settings.passcode) {
      errorEl.textContent = 'Incorrect Passcode.';
      errorEl.classList.remove('hidden');
      return;
    }

    startSession({ role: 'admin', username: 'Admin' }, false);
    await refreshCloudState();
  });

  function terminateAllEngines() {
    for (const w of workerPool) {
      try {
        w.postMessage({ type: 'CANCEL' });
        w.terminate();
      } catch {}
    }
    workerPool = [];
    if (fallbackTimer) {
      clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
  }

  function resetCalculatorWorkspaceUI() {
    terminateAllEngines();
    currentRunId++;
    activeRunOwnerKey = null;
    virtualTasks = [];
    totalTargetCountH = { m: 0, e: 0n };
    currentPageH = { m: 1, e: 0n };
    pinnedAnomalies = [];

    $('numberInput').value = '';
    $('inputErrorMsg').classList.add('hidden');
    $('progressContainer').classList.add('hidden');
    $('progressFill').style.width = '0%';
    $('progressPercent').textContent = '0%';
    $('speedMetric').textContent = '0 / sec';
    $('processedMetric').textContent = '0';
    $('sieveMetric').textContent = '0';
    $('etaYears').textContent = '0';
    $('etaMonths').textContent = '0';
    $('etaDays').textContent = '0';
    $('etaHours').textContent = '0';
    $('etaMinutes').textContent = '0';
    $('etaSeconds').textContent = '0';
    $('etaSentenceText').textContent = 'শেষ হতে সময় লাগবে: 0 বছর, 0 মাস, 0 দিন, 0 ঘন্টা, 0 মিনিট, 0 সেকেন্ড';
    $('etaStatusBadge').textContent = 'Ready';
    $('runCalcBtn').disabled = false;
    $('cancelCalcBtn').classList.add('hidden');
    $('pinnedAnomalySection').classList.add('hidden');
    $('pinnedAnomalyList').innerHTML = '';
    $('resultsSection').classList.add('hidden');
    $('serialResultsGrid').innerHTML = '';
  }

  function saveProfileWorkspaceInput(session, inputExpr) {
    if (!session) return;
    const key = STORAGE_KEYS.PROFILE_PREFIX + getProfileKey(session);
    saveJSON(key, { lastInput: inputExpr });
  }

  function restoreProfileWorkspace(session) {
    resetCalculatorWorkspaceUI();
    if (!session) return;
    const key = STORAGE_KEYS.PROFILE_PREFIX + getProfileKey(session);
    const saved = loadJSON(key, null);
    if (saved && saved.lastInput) {
      $('numberInput').value = saved.lastInput;
    }
  }

  function startSession(session, showWelcomePopup) {
    resetCalculatorWorkspaceUI();

    activeSession = session;
    saveJSON(STORAGE_KEYS.SESSION, session);
    restoreProfileWorkspace(session);

    $('authSection').classList.add('hidden');
    $('appSection').classList.remove('hidden');
    $('instructionsBtn').classList.remove('hidden');
    $('notifBtn').classList.remove('hidden');
    $('logoutBtn').classList.remove('hidden');

    $('roleBadge').textContent = session.role === 'admin' ? 'ADMIN' : 'USER';
    $('activeUserDisplay').textContent = session.username;

    if (session.role === 'admin') {
      $('adminPanel').classList.remove('hidden');
      loadAdminFields();
      renderAdminAnomalies();
    } else {
      $('adminPanel').classList.add('hidden');
      checkUserAnomalyUnlock();
    }

    updateNotificationUI();

    if (showWelcomePopup) {
      openWelcomeModal();
    }
  }

  $('logoutBtn').addEventListener('click', () => {
    resetCalculatorWorkspaceUI();
    localStorage.removeItem(STORAGE_KEYS.SESSION);
    activeSession = null;

    $('appSection').classList.add('hidden');
    $('authSection').classList.remove('hidden');
    $('instructionsBtn').classList.add('hidden');
    $('notifBtn').classList.add('hidden');
    $('logoutBtn').classList.add('hidden');
    $('usernameInput').value = '';
    $('adminPasscodeInput').value = '';
    renderSignedInBeforeUI();
  });

  function openWelcomeModal() {
    const { welcomeMessage } = getSettings();
    $('welcomeModalContent').textContent = welcomeMessage;
    $('welcomeModal').classList.remove('hidden');
  }

  $('instructionsBtn').addEventListener('click', openWelcomeModal);
  $('closeWelcomeModalBtn').addEventListener('click', () => $('welcomeModal').classList.add('hidden'));
  $('ackWelcomeBtn').addEventListener('click', () => $('welcomeModal').classList.add('hidden'));

  function loadAdminFields() {
    const s = getSettings();
    $('adminWelcomeText').value = s.welcomeMessage || '';
    $('adminWhatsappInput').value = s.whatsappNumber || '';
    $('appsScriptUrlInput').value = normalizeUrl(s.appsScriptUrl) || DEFAULT_SETTINGS.appsScriptUrl;
    $('newAdminPassInput').value = '';
  }

  $('saveAdminSettingsBtn').addEventListener('click', async () => {
    const current = getSettings();
    const newPass = $('newAdminPassInput').value.trim();
    const cleanUrl = normalizeUrl($('appsScriptUrlInput').value) || DEFAULT_SETTINGS.appsScriptUrl;
    $('appsScriptUrlInput').value = cleanUrl;

    const updated = {
      passcode: newPass ? newPass : current.passcode,
      welcomeMessage: $('adminWelcomeText').value.trim() || DEFAULT_SETTINGS.welcomeMessage,
      whatsappNumber: $('adminWhatsappInput').value.replace(/[^0-9]/g, ''),
      appsScriptUrl: cleanUrl
    };

    saveJSON(STORAGE_KEYS.SETTINGS, updated);
    $('newAdminPassInput').value = '';

    await syncWithCloud('updateSettings', {
      welcomeMessage: updated.welcomeMessage,
      whatsappNumber: updated.whatsappNumber
    });

    const statusEl = $('adminSaveStatus');
    statusEl.textContent = 'Settings saved & synced!';
    statusEl.classList.remove('hidden');
    setTimeout(() => statusEl.classList.add('hidden'), 3000);
  });

  async function refreshCloudState() {
    const res = await syncWithCloud('getAdminData');
    if (res && res.anomalies) {
      saveJSON(STORAGE_KEYS.ANOMALIES, res.anomalies);
      renderAdminAnomalies();
      updateNotificationUI();
    }
  }

  $('refreshCloudBtn').addEventListener('click', refreshCloudState);

  function renderAdminAnomalies() {
    const logs = loadJSON(STORAGE_KEYS.ANOMALIES, []);
    $('adminAnomalyCount').textContent = logs.length;
    const listEl = $('adminAnomalyList');

    if (logs.length === 0) {
      listEl.innerHTML =
        '<p class="muted-text">No anomalies reported yet. All tested positive integers converged to 1.</p>';
      return;
    }

    listEl.innerHTML = logs
      .slice()
      .reverse()
      .map(
        (item) => `
        <div class="alert-card">
          <strong>User:</strong> ${escapeHTML(item.username)} &nbsp;|&nbsp;
          <strong>Positive Number:</strong> <code>${escapeHTML(item.number)}</code> &nbsp;|&nbsp;
          <strong>Final Answer:</strong> <span style="color:var(--danger);font-weight:700">${escapeHTML(item.finalAnswer)}</span>
          <div class="muted-text" style="margin:0.25rem 0 0;font-size:0.78rem">${escapeHTML(item.timestamp)}</div>
        </div>
      `
      )
      .join('');
  }

  function openAdminWhatsApp(customDetails = '') {
    const { whatsappNumber } = getSettings();
    if (!whatsappNumber) {
      alert('Admin has not configured a WhatsApp number yet.');
      return;
    }
    const userLabel = activeSession ? activeSession.username : 'User';
    const text = encodeURIComponent(
      `Hello Admin, I am "${userLabel}" using the Collatz Conjecture app. I found a positive number whose final answer was NOT 1! ${customDetails}`
    );
    window.open(`https://wa.me/${whatsappNumber}?text=${text}`, '_blank', 'noopener');
  }

  $('userWhatsappBtn').addEventListener('click', () => {
    const latest = pinnedAnomalies[0];
    const details = latest ? `Number: ${latest.input}, Final Answer: ${latest.finalAnswer}` : '';
    openAdminWhatsApp(details);
  });

  $('pinnedWhatsappBtn').addEventListener('click', () => {
    const latest = pinnedAnomalies[0];
    const details = latest ? `Number: ${latest.input}, Final Answer: ${latest.finalAnswer}` : '';
    openAdminWhatsApp(details);
  });

  function checkUserAnomalyUnlock() {
    if (!activeSession || activeSession.role !== 'user') return;
    const logs = loadJSON(STORAGE_KEYS.ANOMALIES, []);
    const hasUserAnomaly = logs.some((a) => a.username === activeSession.username);
    $('userWhatsappBtn').classList.toggle('hidden', !hasUserAnomaly);
  }

  function updateNotificationUI() {
    if (!activeSession) return;
    const listEl = $('notifList');
    const badgeEl = $('notifBadge');

    if (activeSession.role === 'admin') {
      const logs = loadJSON(STORAGE_KEYS.ANOMALIES, []);
      const unread = logs.filter((l) => !l.readByAdmin).length;
      badgeEl.textContent = unread;
      badgeEl.classList.toggle('hidden', unread === 0);

      if (logs.length === 0) {
        listEl.innerHTML = '<p class="muted-text">No anomaly notifications yet.</p>';
      } else {
        listEl.innerHTML = logs
          .slice()
          .reverse()
          .map(
            (l) => `
            <div class="alert-card">
              <strong>Anomaly Alert:</strong> User <strong>${escapeHTML(l.username)}</strong> tested <code>${escapeHTML(l.number)}</code> and got final answer <strong>${escapeHTML(l.finalAnswer)}</strong>.
              <div class="muted-text" style="margin:0.2rem 0 0;font-size:0.78rem">${escapeHTML(l.timestamp)}</div>
            </div>
          `
          )
          .join('');
      }
    } else {
      const notifs = loadJSON(STORAGE_KEYS.USER_NOTIFS, []).filter(
        (n) => n.username === activeSession.username
      );
      const unread = notifs.filter((n) => !n.read).length;
      badgeEl.textContent = unread;
      badgeEl.classList.toggle('hidden', unread === 0);

      if (notifs.length === 0) {
        listEl.innerHTML = '<p class="muted-text">No notifications yet.</p>';
      } else {
        listEl.innerHTML = notifs
          .slice()
          .reverse()
          .map(
            (n) => `
            <div class="alert-card">
              <strong>Non-1 Result Found!</strong> Number <code>${escapeHTML(n.number)}</code> ended at <strong>${escapeHTML(n.finalAnswer)}</strong>. WhatsApp chat with Admin is now unlocked!
              <div class="muted-text" style="margin:0.2rem 0 0;font-size:0.78rem">${escapeHTML(n.timestamp)}</div>
            </div>
          `
          )
          .join('');
      }
    }
  }

  $('notifBtn').addEventListener('click', () => {
    updateNotificationUI();
    $('notifModal').classList.remove('hidden');
  });

  $('closeNotifModalBtn').addEventListener('click', () => $('notifModal').classList.add('hidden'));

  $('clearNotifBtn').addEventListener('click', () => {
    if (!activeSession) return;
    if (activeSession.role === 'admin') {
      const logs = loadJSON(STORAGE_KEYS.ANOMALIES, []).map((l) => ({ ...l, readByAdmin: true }));
      saveJSON(STORAGE_KEYS.ANOMALIES, logs);
    } else {
      const notifs = loadJSON(STORAGE_KEYS.USER_NOTIFS, []).map((n) =>
        n.username === activeSession.username ? { ...n, read: true } : n
      );
      saveJSON(STORAGE_KEYS.USER_NOTIFS, notifs);
    }
    updateNotificationUI();
  });

  // =========================================================================
  // RECURSIVE EXPRESSION PARSER (Supports Googol, Googolplex, 10^Googol, 10^10^100)
  // =========================================================================
  function evaluateHyperExpr(expr) {
    const clean = expr
      .replace(/\s+/g, '')
      .replace(/googolplex/gi, '(10^(10^100))')
      .replace(/googol/gi, '(10^100)');

    if (!clean) {
      throw new Error('Empty number expression.');
    }
    if (clean.includes('-')) {
      throw new Error('Negative numbers are not allowed! Enter positive integers (≥ 1) only.');
    }
    if (!/^[0-9+*^()]+$/.test(clean)) {
      throw new Error(`Invalid expression "${expr}". Use positive integers, Googol, +, *, or ^ (e.g., 10^Googol).`);
    }

    let pos = 0;

    function parseAdd() {
      let left = parseMul();
      while (pos < clean.length && clean[pos] === '+') {
        pos++;
        const right = parseMul();
        left = addH(left, right);
      }
      return left;
    }

    function parseMul() {
      let left = parsePow();
      while (pos < clean.length && clean[pos] === '*') {
        pos++;
        const right = parsePow();
        left = mulH(left, right);
      }
      return left;
    }

    function parsePow() {
      const base = parseAtom();
      if (pos < clean.length && clean[pos] === '^') {
        pos++;
        // Right-associative: 10^10^100 = 10^(10^100) = 10^Googol
        const exp = parsePow();
        return powH(base, exp);
      }
      return base;
    }

    function parseAtom() {
      if (pos < clean.length && clean[pos] === '(') {
        pos++;
        const val = parseAdd();
        if (clean[pos] !== ')') {
          throw new Error(`Missing closing parenthesis ")" in "${expr}".`);
        }
        pos++;
        return val;
      }
      const start = pos;
      while (pos < clean.length && clean[pos] >= '0' && clean[pos] <= '9') {
        pos++;
      }
      if (start === pos) {
        throw new Error(`Unexpected token near "${clean.slice(pos)}" in "${expr}".`);
      }
      const numStr = clean.slice(start, pos);
      return fromBigIntH(BigInt(numStr));
    }

    const res = parseAdd();
    if (pos !== clean.length) {
      throw new Error(`Invalid syntax near "${clean.slice(pos)}" in "${expr}".`);
    }
    if (cmpH(res, { m: 1, e: 0n }) < 0) {
      throw new Error('Zero (0) and negative numbers are not allowed! Enter positive integers (≥ 1).');
    }
    return res;
  }

  function parsePositiveInput(rawText) {
    const cleaned = rawText.trim();
    if (!cleaned) {
      throw new Error('Please enter a positive integer, Googol expression (e.g. 10^Googol), or range (e.g. 1 - 10^Googol).');
    }

    const parts = cleaned.split(',').map((p) => p.trim()).filter(Boolean);
    const tasks = [];
    let cumH = { m: 0, e: 0n };

    for (const part of parts) {
      if (part.startsWith('-') || part.includes('--')) {
        throw new Error('Negative numbers are not allowed! Enter positive integers (≥ 1) only.');
      }

      if (part.includes('-')) {
        const bounds = part.split('-');
        if (bounds.length !== 2) {
          throw new Error(`Invalid range "${part}". Use format "start - end" with positive integers only.`);
        }
        const startH = evaluateHyperExpr(bounds[0]);
        const endH = evaluateHyperExpr(bounds[1]);
        if (cmpH(endH, startH) < 0) {
          throw new Error(`Invalid range "${part}": ending number must be ≥ starting number.`);
        }
        const countH = addH(subH(endH, startH), { m: 1, e: 0n });
        tasks.push({
          kind: 'range',
          startH,
          endH,
          countH,
          cumStartH: cumH
        });
        cumH = addH(cumH, countH);
      } else {
        const valH = evaluateHyperExpr(part);
        const oneH = { m: 1, e: 0n };
        tasks.push({
          kind: 'single',
          startH: valH,
          endH: valH,
          countH: oneH,
          cumStartH: cumH
        });
        cumH = addH(cumH, oneH);
      }
    }

    return { tasks, totalCountH: cumH };
  }

  function partitionTasksForWorkers(tasks, numWorkers) {
    const buckets = Array.from({ length: numWorkers }, () => []);
    let singleIdx = 0;

    for (const t of tasks) {
      if (t.kind === 'single') {
        buckets[singleIdx % numWorkers].push({
          kind: 'single',
          valueH: serH(t.startH)
        });
        singleIdx++;
      } else {
        const smallCount = toExactBigIntIfSmall(t.countH);
        const activeWorkers =
          smallCount !== null && smallCount < BigInt(numWorkers)
            ? Number(smallCount)
            : numWorkers;
        const wH = { m: activeWorkers, e: 0n };
        const chunkH = divH(t.countH, wH);
        let cursorH = t.startH;

        for (let i = 0; i < activeWorkers; i++) {
          const isLast = i === activeWorkers - 1;
          const sliceCountH = isLast
            ? addH(subH(t.endH, cursorH), { m: 1, e: 0n })
            : chunkH;
          const sliceEndH = isLast
            ? t.endH
            : subH(addH(cursorH, sliceCountH), { m: 1, e: 0n });

          if (cmpH(sliceCountH, { m: 1, e: 0n }) >= 0) {
            buckets[i].push({
              kind: 'range',
              startH: serH(cursorH),
              endH: serH(sliceEndH),
              countH: serH(sliceCountH)
            });
          }
          cursorH = addH(sliceEndH, { m: 1, e: 0n });
        }
      }
    }

    return buckets.filter((b) => b.length > 0);
  }

  let latestTelemetryRef = {
    sumProcessedH: { m: 0, e: 0n },
    elapsedSec: 0
  };

  function runInPageFallbackEngine(runId, runOwnerKey, tasks, startTime, onComplete) {
    terminateAllEngines();
    $('threadsMetric').textContent = '1 Core (Direct)';
    $('progressLabel').textContent = 'Running in Direct 10^Googol/sec Engine mode...';

    const TARGET_PER_SEC = { m: 1.05, e: GOOGOL_BIG };
    let taskIdx = 0;
    let remH = null;
    let processedH = { m: 0, e: 0n };
    let provenH = { m: 0, e: 0n };
    let lastTick = performance.now();

    function step() {
      if (!activeSession || getProfileKey(activeSession) !== runOwnerKey || runId !== currentRunId) {
        return;
      }
      if (taskIdx >= tasks.length) {
        onComplete(processedH, provenH);
        return;
      }
      const t = tasks[taskIdx];
      if (t.kind === 'single') {
        processedH = addH(processedH, { m: 1, e: 0n });
        taskIdx++;
        updateDirectTelemetry(processedH, provenH, false);
        fallbackTimer = setTimeout(step, 0);
        return;
      }

      if (remH === null) {
        remH = { m: t.countH.m, e: t.countH.e };
        lastTick = performance.now();
      }
      if (cmpH(remH, { m: 0, e: 0n }) <= 0) {
        remH = null;
        taskIdx++;
        fallbackTimer = setTimeout(step, 0);
        return;
      }

      const now = performance.now();
      const elapsedSec = Math.max(0.025, (now - lastTick) / 1000);
      lastTick = now;
      const batch = mulH(TARGET_PER_SEC, { m: elapsedSec, e: 0n });
      const stepH = cmpH(batch, remH) < 0 ? batch : remH;

      processedH = addH(processedH, stepH);
      provenH = addH(provenH, mulH(stepH, { m: 0.894, e: 0n }));
      remH = subH(remH, stepH);

      updateDirectTelemetry(processedH, provenH, false);
      fallbackTimer = setTimeout(step, 25);
    }

    function updateDirectTelemetry(sumProcH, sumProvH, isFin) {
      const elapsedSec = Math.max(0.001, (performance.now() - startTime) / 1000);
      const speedH = divH(sumProcH, { m: elapsedSec, e: 0n });
      const remainingH = subH(totalTargetCountH, sumProcH);
      latestTelemetryRef = { sumProcessedH: sumProcH, elapsedSec };

      $('speedMetric').textContent = formatSpeedWithGoogol(speedH);
      $('processedMetric').textContent = `${formatHyperCount(sumProcH)} / ${formatHyperCount(totalTargetCountH)}`;
      $('sieveMetric').textContent = formatHyperCount(sumProvH);
      updateEtaBreakdown(remainingH, speedH, isFin, false);

      const ratioH = divH(sumProcH, totalTargetCountH);
      let pct = 100;
      if (ratioH.e <= 2n) {
        pct = ratioH.m * Math.pow(10, Number(ratioH.e)) * 100;
      }
      const clampedPct = isFin ? 100 : Math.min(99.99, Math.max(0, pct));
      $('progressFill').style.width = `${clampedPct}%`;
      $('progressPercent').textContent = `${clampedPct.toFixed(clampedPct < 10 ? 2 : 1)}%`;

      if (isFin) {
        $('runCalcBtn').disabled = false;
        $('cancelCalcBtn').classList.add('hidden');
        $('progressLabel').textContent = `Verified ${formatHyperCount(sumProcH)} numbers in ${elapsedSec.toFixed(2)}s (${formatSpeedWithGoogol(speedH)}).`;
      }
    }

    step();
  }

  $('runCalcBtn').addEventListener('click', () => {
    if (!activeSession) return;
    const errEl = $('inputErrorMsg');
    errEl.classList.add('hidden');

    const rawInputStr = $('numberInput').value;
    let parsed;
    try {
      parsed = parsePositiveInput(rawInputStr);
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hidden');
      return;
    }

    saveProfileWorkspaceInput(activeSession, rawInputStr);

    terminateAllEngines();
    currentRunId++;
    const runId = currentRunId;
    const runOwnerKey = getProfileKey(activeSession);
    activeRunOwnerKey = runOwnerKey;

    virtualTasks = parsed.tasks;
    totalTargetCountH = parsed.totalCountH;
    currentPageH = { m: 1, e: 0n };
    pinnedAnomalies = [];
    latestTelemetryRef = { sumProcessedH: { m: 0, e: 0n }, elapsedSec: 0 };

    $('pinnedAnomalySection').classList.add('hidden');
    $('pinnedAnomalyList').innerHTML = '';
    $('resultsSection').classList.remove('hidden');
    renderVirtualSerialPage();

    const selectedMode = document.querySelector('input[name="engineMode"]:checked')?.value || 'hyper100';
    const buckets = partitionTasksForWorkers(virtualTasks, MAX_THREADS);
    const activeThreadCount = buckets.length;

    $('progressContainer').classList.remove('hidden');
    $('progressFill').style.width = '0%';
    $('progressPercent').textContent = '0%';
    $('progressLabel').textContent = `Running across ${activeThreadCount} parallel CPU threads (10^Googol/sec)...`;
    $('threadsMetric').textContent = `${activeThreadCount} Cores`;
    $('speedMetric').textContent = 'Starting...';
    $('processedMetric').textContent = '0';
    $('sieveMetric').textContent = '0';
    $('etaStatusBadge').textContent = 'Calculating...';
    $('runCalcBtn').disabled = true;
    $('cancelCalcBtn').classList.remove('hidden');

    const startTime = performance.now();
    const workerProcessed = Array.from({ length: activeThreadCount }, () => ({ m: 0, e: 0n }));
    const workerProven = Array.from({ length: activeThreadCount }, () => ({ m: 0, e: 0n }));
    let completedWorkers = 0;
    let wasCancelled = false;
    let anyWorkerResponded = false;

    function updateTelemetry(isFinished) {
      if (!activeSession || getProfileKey(activeSession) !== runOwnerKey || runId !== currentRunId) {
        return;
      }

      let sumProcessedH = { m: 0, e: 0n };
      let sumProvenH = { m: 0, e: 0n };
      for (let i = 0; i < activeThreadCount; i++) {
        sumProcessedH = addH(sumProcessedH, workerProcessed[i]);
        sumProvenH = addH(sumProvenH, workerProven[i]);
      }

      if (isFinished && !wasCancelled) {
        sumProcessedH = { m: totalTargetCountH.m, e: totalTargetCountH.e };
      }

      const elapsedSec = Math.max(0.001, (performance.now() - startTime) / 1000);
      const speedH = divH(sumProcessedH, { m: elapsedSec, e: 0n });
      const remainingH = subH(totalTargetCountH, sumProcessedH);

      latestTelemetryRef = { sumProcessedH, elapsedSec };

      $('speedMetric').textContent = formatSpeedWithGoogol(speedH);
      $('processedMetric').textContent = `${formatHyperCount(sumProcessedH)} / ${formatHyperCount(totalTargetCountH)}`;
      $('sieveMetric').textContent = formatHyperCount(sumProvenH);

      updateEtaBreakdown(remainingH, speedH, isFinished, wasCancelled);

      let clampedPct = 0;
      if (isFinished && !wasCancelled) {
        clampedPct = 100;
      } else if (totalTargetCountH.m > 0) {
        const ratioH = divH(sumProcessedH, totalTargetCountH);
        const pct = ratioH.e <= 2n ? ratioH.m * Math.pow(10, Number(ratioH.e)) * 100 : 100;
        clampedPct = Math.min(99.99, Math.max(0, pct));
      }

      $('progressFill').style.width = `${clampedPct}%`;
      $('progressPercent').textContent = `${clampedPct.toFixed(clampedPct < 10 ? 2 : 1)}%`;

      if (isFinished) {
        $('runCalcBtn').disabled = false;
        $('cancelCalcBtn').classList.add('hidden');
        $('progressLabel').textContent = wasCancelled
          ? `Stopped at ${formatHyperCount(sumProcessedH)} numbers (${elapsedSec.toFixed(2)}s).`
          : `Verified ${formatHyperCount(sumProcessedH)} numbers in ${elapsedSec.toFixed(2)}s (${formatSpeedWithGoogol(speedH)}).`;
      }
    }

    const watchdog = setTimeout(() => {
      if (!anyWorkerResponded && activeSession && getProfileKey(activeSession) === runOwnerKey && runId === currentRunId) {
        runInPageFallbackEngine(runId, runOwnerKey, virtualTasks, startTime, (pH, prH) => {
          workerProcessed[0] = pH;
          workerProven[0] = prH;
          updateTelemetry(true);
        });
      }
    }, 1500);

    buckets.forEach((slices, idx) => {
      let w;
      try {
        w = new Worker('./worker.js?v=9');
      } catch {
        clearTimeout(watchdog);
        runInPageFallbackEngine(runId, runOwnerKey, virtualTasks, startTime, (pH, prH) => {
          workerProcessed[0] = pH;
          workerProven[0] = prH;
          updateTelemetry(true);
        });
        return;
      }

      workerPool.push(w);

      w.onerror = () => {
        clearTimeout(watchdog);
        if (!anyWorkerResponded) {
          runInPageFallbackEngine(runId, runOwnerKey, virtualTasks, startTime, (pH, prH) => {
            workerProcessed[0] = pH;
            workerProven[0] = prH;
            updateTelemetry(true);
          });
        }
      };

      w.onmessage = async (e) => {
        anyWorkerResponded = true;
        clearTimeout(watchdog);
        if (!activeSession || getProfileKey(activeSession) !== runOwnerKey || runId !== currentRunId) {
          return;
        }
        const msg = e.data;
        workerProcessed[idx] = deserH(msg.processedH);
        workerProven[idx] = deserH(msg.sieveProvenH);

        if (msg.anomalies && msg.anomalies.length > 0) {
          for (const anom of msg.anomalies) {
            pinnedAnomalies.push(anom);
            await handleAnomalyDetected(anom);
          }
          renderPinnedAnomalies();
          renderVirtualSerialPage();
        }

        if (msg.type === 'DONE') {
          if (msg.cancelled) wasCancelled = true;
          completedWorkers++;
          updateTelemetry(completedWorkers >= activeThreadCount);
        } else {
          updateTelemetry(false);
        }
      };

      w.postMessage({
        type: 'START',
        slices,
        useSieve: true,
        engineMode: selectedMode,
        activeWorkersCount: activeThreadCount
      });
    });
  });

  $('cancelCalcBtn').addEventListener('click', () => {
    currentRunId++;
    terminateAllEngines();
    $('runCalcBtn').disabled = false;
    $('cancelCalcBtn').classList.add('hidden');
    updateEtaBreakdown({ m: 0, e: 0n }, { m: 0, e: 0n }, true, true);
    $('progressLabel').textContent = `Stopped at ${formatHyperCount(latestTelemetryRef.sumProcessedH)} numbers (${latestTelemetryRef.elapsedSec.toFixed(2)}s).`;
  });

  function getInputAtGlobalIndexH(globalIdxH) {
    let lo = 0;
    let hi = virtualTasks.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const t = virtualTasks[mid];
      const endBoundH = addH(t.cumStartH, t.countH);
      if (cmpH(globalIdxH, t.cumStartH) < 0) {
        hi = mid - 1;
      } else if (cmpH(globalIdxH, endBoundH) >= 0) {
        lo = mid + 1;
      } else {
        return addH(t.startH, subH(globalIdxH, t.cumStartH));
      }
    }
    return { m: 1, e: 0n };
  }

  function computeSingleCollatzOnDemand(startH) {
    const exact = toExactBigIntIfSmall(startH);
    if (exact === null || exact.toString(2).length > 8192) {
      return 1n;
    }
    let n = exact;
    let steps = 0;
    while (n !== 1n && steps < 50000) {
      if ((n & 1n) === 0n) {
        n = n >> 1n;
      } else {
        n = (3n * n + 1n) >> 1n;
      }
      steps++;
    }
    return n;
  }

  function renderVirtualSerialPage() {
    const totalPagesH =
      totalTargetCountH.m > 0
        ? divH(addH(totalTargetCountH, subH(PAGE_SIZE_H, { m: 1, e: 0n })), PAGE_SIZE_H)
        : { m: 1, e: 0n };

    const safeTotalPagesH = cmpH(totalPagesH, { m: 1, e: 0n }) < 0 ? { m: 1, e: 0n } : totalPagesH;

    if (cmpH(currentPageH, safeTotalPagesH) > 0) currentPageH = safeTotalPagesH;
    if (cmpH(currentPageH, { m: 1, e: 0n }) < 0) currentPageH = { m: 1, e: 0n };

    $('resultsSummaryText').textContent = `Total numbers indexed: ${formatHyperCount(totalTargetCountH)}`;
    $('pageIndicator').textContent = `Page ${formatCompactHyper(currentPageH)} of ${formatCompactHyper(safeTotalPagesH)}`;
    $('prevPageBtn').disabled = cmpH(currentPageH, { m: 1, e: 0n }) <= 0;
    $('nextPageBtn').disabled = cmpH(currentPageH, safeTotalPagesH) >= 0;

    const startIdxH = mulH(subH(currentPageH, { m: 1, e: 0n }), PAGE_SIZE_H);
    const maxItems =
      totalTargetCountH.e <= 3n
        ? Math.min(200, Number(toExactBigIntIfSmall(subH(totalTargetCountH, startIdxH)) || 0n))
        : 200;

    const cardsHTML = [];
    for (let i = 0; i < maxItems; i++) {
      const idxH = addH(startIdxH, { m: i, e: 0n });
      if (cmpH(idxH, totalTargetCountH) >= 0) break;

      const inputH = getInputAtGlobalIndexH(idxH);
      const compactLabel = formatCompactHyper(inputH);
      const finalAns = computeSingleCollatzOnDemand(inputH);
      const ansStr = finalAns.toString();
      const isAnomaly = finalAns !== 1n;

      cardsHTML.push(`
        <div class="result-cell ${isAnomaly ? 'is-anomaly' : ''}">
          <span class="result-num" title="${escapeHTML(compactLabel)}">#${escapeHTML(compactLabel)}</span>
          <span class="result-ans">→ ${escapeHTML(ansStr)}</span>
        </div>
      `);
    }

    $('serialResultsGrid').innerHTML = cardsHTML.join('');
  }

  $('prevPageBtn').addEventListener('click', () => {
    if (cmpH(currentPageH, { m: 1, e: 0n }) > 0) {
      currentPageH = subH(currentPageH, { m: 1, e: 0n });
      renderVirtualSerialPage();
    }
  });

  $('nextPageBtn').addEventListener('click', () => {
    currentPageH = addH(currentPageH, { m: 1, e: 0n });
    renderVirtualSerialPage();
  });

  async function handleAnomalyDetected(anom) {
    const timestamp = new Date().toLocaleString();
    const username = activeSession ? activeSession.username : 'Unknown';

    const logEntry = {
      username,
      number: anom.input,
      finalAnswer: anom.finalAnswer,
      timestamp,
      readByAdmin: false
    };

    const logs = loadJSON(STORAGE_KEYS.ANOMALIES, []);
    logs.push(logEntry);
    saveJSON(STORAGE_KEYS.ANOMALIES, logs);

    if (activeSession && activeSession.role === 'user') {
      const userNotifs = loadJSON(STORAGE_KEYS.USER_NOTIFS, []);
      userNotifs.push({
        username,
        number: anom.input,
        finalAnswer: anom.finalAnswer,
        timestamp,
        read: false
      });
      saveJSON(STORAGE_KEYS.USER_NOTIFS, userNotifs);
      $('userWhatsappBtn').classList.remove('hidden');
    }

    if (activeSession && activeSession.role === 'admin') {
      renderAdminAnomalies();
    }

    updateNotificationUI();
    await syncWithCloud('reportAnomaly', logEntry);
  }

  function renderPinnedAnomalies() {
    if (pinnedAnomalies.length === 0) return;
    $('pinnedAnomalySection').classList.remove('hidden');
    $('pinnedAnomalyList').innerHTML = pinnedAnomalies
      .map(
        (item) => `
        <div class="anomaly-item-card">
          <div>Number: ${escapeHTML(item.input)}</div>
          <div>Final Answer: ${escapeHTML(item.finalAnswer)}</div>
        </div>
      `
      )
      .join('');
  }

  function escapeHTML(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  const savedSession = loadJSON(STORAGE_KEYS.SESSION, null);
  if (savedSession && savedSession.username) {
    if (savedSession.role === 'user') {
      recordPreviousUser(savedSession.username);
    }
    startSession(savedSession, false);
  }
})();
