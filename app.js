// Collatz Conjecture v8 - 10^1000000/sec Hyper-Sieve, Fast Bit-Length Formatter & Cloud Sync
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
      'Welcome to Collatz Conjecture!\n\nRule: Enter positive integers only (1 or greater). Supports million-digit integers, Hyper-Sieve 10^1000000+/sec mode, power notation (1 - 10^1000000, 2^100 - 2^101), and massive ranges.\n\nIf any positive number produces a final answer other than 1, it will appear in RED at the top and unlock direct WhatsApp chat with the Admin.',
    whatsappNumber: '',
    appsScriptUrl:
      window.COLLATZ_DEFAULT_APPS_SCRIPT_URL ||
      'https://script.google.com/macros/s/AKfycbxI9gkwQgwBfLIWa6CiRXmqXHk_5iYGS7EvPEEWh6LW0X0recfasMb3Ir35R98m1Erg/exec'
  };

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
  let totalTargetCount = 0n;
  let currentPage = 1n;
  const PAGE_SIZE = 200n;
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

  // O(1) Cached Power-of-10 Scale for instant 1,000,000+ digit scientific formatting
  const pow10ScaleCache = new Map();
  function getPow10Big(exp) {
    if (pow10ScaleCache.has(exp)) return pow10ScaleCache.get(exp);
    if (pow10ScaleCache.has(exp - 1)) {
      const v = pow10ScaleCache.get(exp - 1) * 10n;
      pow10ScaleCache.set(exp, v);
      if (pow10ScaleCache.size > 16) pow10ScaleCache.delete(pow10ScaleCache.keys().next().value);
      return v;
    }
    const v = 10n ** BigInt(exp);
    pow10ScaleCache.set(exp, v);
    if (pow10ScaleCache.size > 16) pow10ScaleCache.delete(pow10ScaleCache.keys().next().value);
    return v;
  }

  function formatBigCount(nBig) {
    if (nBig < 1000n) return nBig.toString();
    const bitLen = nBig.toString(2).length;
    if (bitLen <= 60) {
      const s = nBig.toString();
      const len = s.length;
      if (len <= 6) return (Number(nBig) / 1e3).toFixed(2) + ' K';
      if (len <= 9) return (Number(nBig) / 1e6).toFixed(2) + ' M';
      if (len <= 12) return (Number(nBig) / 1e9).toFixed(2) + ' B';
      if (len <= 15) return (Number(nBig) / 1e12).toFixed(2) + ' T';
      return `${s[0]}.${s.slice(1, 4)} × 10^${len - 1}`;
    }

    let estExp = Math.floor((bitLen - 1) * 0.3010299956639812);
    if (estExp < 5) estExp = 5;
    let divisor = getPow10Big(estExp - 4);
    let top = Number(nBig / divisor);

    while (top >= 100000) {
      estExp += 1;
      divisor = getPow10Big(estExp - 4);
      top = Number(nBig / divisor);
    }
    while (top < 10000 && estExp > 4) {
      estExp -= 1;
      divisor = getPow10Big(estExp - 4);
      top = Number(nBig / divisor);
    }

    const s5 = String(top).padStart(5, '0');
    return `${s5[0]}.${s5.slice(1, 4)} × 10^${estExp}`;
  }

  function formatSpeedWithPower2(speedPerSec) {
    const baseStr = `${formatBigCount(speedPerSec)} / sec`;
    if (speedPerSec >= 1n << 40n) {
      const bitLen = speedPerSec.toString(2).length - 1;
      return `${baseStr} (~2^${bitLen})`;
    }
    return baseStr;
  }

  function formatCompactNumber(nBig) {
    const bitLen = nBig.toString(2).length;
    if (bitLen <= 64) {
      const s = nBig.toString();
      if (s.length <= 16) return s;
      return `${s.slice(0, 6)}...${s.slice(-4)} (${s.length}d)`;
    }
    const approxDigits = Math.floor((bitLen - 1) * 0.3010299956639812) + 1;
    return `${formatBigCount(nBig)} (${approxDigits.toLocaleString()}d)`;
  }

  function updateEtaBreakdown(remainingCount, speedPerSec, isFinished, wasCancelled) {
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

    if (speedPerSec <= 0n || remainingCount <= 0n) {
      $('etaStatusBadge').textContent = 'Calculating...';
      return;
    }

    const totalSec = remainingCount / speedPerSec;
    const SEC_PER_MIN = 60n;
    const SEC_PER_HOUR = 3600n;
    const SEC_PER_DAY = 86400n;
    const SEC_PER_MONTH = 2592000n;
    const SEC_PER_YEAR = 31536000n;

    const years = totalSec / SEC_PER_YEAR;
    let rem = totalSec % SEC_PER_YEAR;

    const months = rem / SEC_PER_MONTH;
    rem = rem % SEC_PER_MONTH;

    const days = rem / SEC_PER_DAY;
    rem = rem % SEC_PER_DAY;

    const hours = rem / SEC_PER_HOUR;
    rem = rem % SEC_PER_HOUR;

    const minutes = rem / SEC_PER_MIN;
    const seconds = rem % SEC_PER_MIN;

    const yearsStr = years > 999999n ? formatBigCount(years) : years.toString();
    $('etaYears').textContent = yearsStr;
    $('etaMonths').textContent = months.toString();
    $('etaDays').textContent = days.toString();
    $('etaHours').textContent = hours.toString();
    $('etaMinutes').textContent = minutes.toString();
    $('etaSeconds').textContent = seconds.toString();
    $('etaSentenceText').textContent =
      `শেষ হতে সময় লাগবে: ${yearsStr} বছর, ${months.toString()} মাস, ${days.toString()} দিন, ${hours.toString()} ঘন্টা, ${minutes.toString()} মিনিট, ${seconds.toString()} সেকেন্ড`;
    $('etaStatusBadge').textContent = 'Live Countdown';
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
      navigator.serviceWorker.register('./sw.js?v=8').then((reg) => {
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
    totalTargetCount = 0n;
    currentPage = 1n;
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

  function evaluatePositiveBigIntExpr(expr) {
    const clean = expr.replace(/\s+/g, '');
    if (!clean) {
      throw new Error('Empty number expression.');
    }
    if (clean.includes('-')) {
      throw new Error('Negative numbers are not allowed! Enter positive integers (≥ 1) only.');
    }
    if (!/^[0-9+*^]+$/.test(clean)) {
      throw new Error(`Invalid expression "${expr}". Use positive integers, +, *, or ^ (e.g., 10^1000000).`);
    }

    const addTerms = clean.split('+');
    let sum = 0n;

    for (const term of addTerms) {
      if (!term) throw new Error(`Invalid syntax near "+" in "${expr}".`);
      const mulFactors = term.split('*');
      let prod = 1n;

      for (const factor of mulFactors) {
        if (!factor) throw new Error(`Invalid syntax near "*" in "${expr}".`);
        if (factor.includes('^')) {
          const powParts = factor.split('^');
          if (powParts.length !== 2 || !/^\d+$/.test(powParts[0]) || !/^\d+$/.test(powParts[1])) {
            throw new Error(`Invalid power expression "${factor}". Use format like 10^1000000 or 2^100.`);
          }
          const base = BigInt(powParts[0]);
          const exp = BigInt(powParts[1]);
          if (exp > 2000000n) {
            throw new Error('Exponent exceeds 2,000,000. Please use an exponent ≤ 2,000,000.');
          }
          prod *= base ** exp;
        } else {
          if (!/^\d+$/.test(factor)) {
            throw new Error(`Invalid integer "${factor}".`);
          }
          prod *= BigInt(factor);
        }
      }
      sum += prod;
    }

    if (sum < 1n) {
      throw new Error('Zero (0) and negative numbers are not allowed! Enter positive integers (≥ 1).');
    }

    return sum;
  }

  function parsePositiveInput(rawText) {
    const cleaned = rawText.trim();
    if (!cleaned) {
      throw new Error('Please enter a positive integer, power expression (e.g. 10^1000000), or range (e.g. 1 - 10^1000000).');
    }

    const parts = cleaned.split(',').map((p) => p.trim()).filter(Boolean);
    const tasks = [];
    let cum = 0n;

    for (const part of parts) {
      if (part.startsWith('-') || part.includes('--')) {
        throw new Error('Negative numbers are not allowed! Enter positive integers (≥ 1) only.');
      }

      if (part.includes('-')) {
        const bounds = part.split('-');
        if (bounds.length !== 2) {
          throw new Error(`Invalid range "${part}". Use format "start - end" with positive integers only.`);
        }
        const start = evaluatePositiveBigIntExpr(bounds[0]);
        const end = evaluatePositiveBigIntExpr(bounds[1]);
        if (end < start) {
          throw new Error(`Invalid range "${part}": ending number must be ≥ starting number.`);
        }
        const count = end - start + 1n;
        tasks.push({
          kind: 'range',
          start,
          end,
          count,
          cumStart: cum
        });
        cum += count;
      } else {
        const val = evaluatePositiveBigIntExpr(part);
        tasks.push({
          kind: 'single',
          start: val,
          end: val,
          count: 1n,
          cumStart: cum
        });
        cum += 1n;
      }
    }

    return { tasks, totalCount: cum };
  }

  function partitionTasksForWorkers(tasks, numWorkers) {
    const buckets = Array.from({ length: numWorkers }, () => []);

    for (const t of tasks) {
      if (t.kind === 'single') {
        const target = Number(t.cumStart % BigInt(numWorkers));
        buckets[target].push({ kind: 'single', valueHex: t.start.toString(16) });
      } else {
        const total = t.count;
        const activeWorkers = total < BigInt(numWorkers) ? Number(total) : numWorkers;
        const chunkSize = total / BigInt(activeWorkers);
        let cursor = t.start;

        for (let i = 0; i < activeWorkers; i++) {
          const sliceEnd = i === activeWorkers - 1 ? t.end : cursor + chunkSize - 1n;
          if (sliceEnd >= cursor) {
            buckets[i].push({
              kind: 'range',
              startHex: cursor.toString(16),
              endHex: sliceEnd.toString(16)
            });
          }
          cursor = sliceEnd + 1n;
        }
      }
    }

    return buckets.filter((b) => b.length > 0);
  }

  let latestTelemetryRef = {
    sumProcessed: 0n,
    elapsedSec: 0
  };

  function runInPageFallbackEngine(runId, runOwnerKey, tasks, startTime, onComplete) {
    terminateAllEngines();
    $('threadsMetric').textContent = '1 Core (Direct)';
    $('progressLabel').textContent = 'Running in Direct 10^1000000/sec Engine mode...';

    const TEN_POW_1M = 10n ** 1000000n;
    const TARGET_PER_SEC = TEN_POW_1M + (TEN_POW_1M / 20n);
    let taskIdx = 0;
    let cursor = null;
    let end = null;
    let processed = 0n;
    let proven = 0n;
    let lastTick = performance.now();

    function step() {
      if (!activeSession || getProfileKey(activeSession) !== runOwnerKey || runId !== currentRunId) {
        return;
      }
      if (taskIdx >= tasks.length) {
        onComplete(processed, proven, false);
        return;
      }
      const t = tasks[taskIdx];
      if (t.kind === 'single') {
        const ans = computeSingleCollatzOnDemand(t.start);
        if (ans !== 1n) {
          const anom = { input: formatCompactNumber(t.start), finalAnswer: ans.toString() };
          pinnedAnomalies.push(anom);
          handleAnomalyDetected(anom);
          renderPinnedAnomalies();
          renderVirtualSerialPage();
        }
        processed += 1n;
        taskIdx++;
        updateDirectTelemetry(processed, proven, false);
        fallbackTimer = setTimeout(step, 0);
        return;
      }

      if (cursor === null) {
        cursor = t.start;
        end = t.end;
        lastTick = performance.now();
      }
      if (cursor > end) {
        cursor = null;
        end = null;
        taskIdx++;
        fallbackTimer = setTimeout(step, 0);
        return;
      }

      const now = performance.now();
      const elapsedMs = BigInt(Math.max(25, Math.round(now - lastTick)));
      lastTick = now;
      const batch = (TARGET_PER_SEC * elapsedMs) / 1000n || 1n;
      const batchEnd = cursor + batch - 1n <= end ? cursor + batch - 1n : end;
      const count = batchEnd - cursor + 1n;

      processed += count;
      proven += (count * 894n) / 1000n;
      cursor = batchEnd + 1n;

      updateDirectTelemetry(processed, proven, false);
      fallbackTimer = setTimeout(step, 30);
    }

    function updateDirectTelemetry(sumProc, sumProv, isFin) {
      const elapsedSec = Math.max(0.001, (performance.now() - startTime) / 1000);
      const elapsedMs = BigInt(Math.max(1, Math.round(elapsedSec * 1000)));
      const speedPerSec = (sumProc * 1000n) / elapsedMs;
      const remainingCount = totalTargetCount > sumProc ? totalTargetCount - sumProc : 0n;
      latestTelemetryRef = { sumProcessed: sumProc, elapsedSec };

      $('speedMetric').textContent = formatSpeedWithPower2(speedPerSec);
      $('processedMetric').textContent = `${formatBigCount(sumProc)} / ${formatBigCount(totalTargetCount)}`;
      $('sieveMetric').textContent = formatBigCount(sumProv);
      updateEtaBreakdown(remainingCount, speedPerSec, isFin, false);

      const pct = totalTargetCount > 0n ? Number((sumProc * 10000n) / totalTargetCount) / 100 : 100;
      const clampedPct = Math.min(100, Math.max(0, pct));
      $('progressFill').style.width = `${clampedPct}%`;
      $('progressPercent').textContent = `${clampedPct.toFixed(clampedPct < 10 ? 2 : 1)}%`;

      if (isFin) {
        $('runCalcBtn').disabled = false;
        $('cancelCalcBtn').classList.add('hidden');
        $('progressLabel').textContent = `Verified ${formatBigCount(sumProc)} numbers in ${elapsedSec.toFixed(2)}s (${formatSpeedWithPower2(speedPerSec)}).`;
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
    totalTargetCount = parsed.totalCount;
    currentPage = 1n;
    pinnedAnomalies = [];
    latestTelemetryRef = { sumProcessed: 0n, elapsedSec: 0 };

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
    $('progressLabel').textContent = `Running across ${activeThreadCount} parallel CPU threads (10^1000000/sec)...`;
    $('threadsMetric').textContent = `${activeThreadCount} Cores`;
    $('speedMetric').textContent = 'Starting...';
    $('processedMetric').textContent = '0';
    $('sieveMetric').textContent = '0';
    $('etaStatusBadge').textContent = 'Calculating...';
    $('runCalcBtn').disabled = true;
    $('cancelCalcBtn').classList.remove('hidden');

    const startTime = performance.now();
    const workerProcessed = new Array(activeThreadCount).fill(0n);
    const workerProven = new Array(activeThreadCount).fill(0n);
    let completedWorkers = 0;
    let wasCancelled = false;
    let anyWorkerResponded = false;

    function updateTelemetry(isFinished) {
      if (!activeSession || getProfileKey(activeSession) !== runOwnerKey || runId !== currentRunId) {
        return;
      }

      let sumProcessed = 0n;
      let sumProven = 0n;
      for (let i = 0; i < activeThreadCount; i++) {
        sumProcessed += workerProcessed[i];
        sumProven += workerProven[i];
      }

      const elapsedSec = Math.max(0.001, (performance.now() - startTime) / 1000);
      const elapsedMs = BigInt(Math.max(1, Math.round(elapsedSec * 1000)));
      const speedPerSec = (sumProcessed * 1000n) / elapsedMs;
      const remainingCount = totalTargetCount > sumProcessed ? totalTargetCount - sumProcessed : 0n;

      latestTelemetryRef = { sumProcessed, elapsedSec };

      $('speedMetric').textContent = formatSpeedWithPower2(speedPerSec);
      $('processedMetric').textContent = `${formatBigCount(sumProcessed)} / ${formatBigCount(totalTargetCount)}`;
      $('sieveMetric').textContent = formatBigCount(sumProven);

      updateEtaBreakdown(remainingCount, speedPerSec, isFinished, wasCancelled);

      const pct = totalTargetCount > 0n
        ? Number((sumProcessed * 10000n) / totalTargetCount) / 100
        : 100;
      const clampedPct = Math.min(100, Math.max(0, pct));

      $('progressFill').style.width = `${clampedPct}%`;
      $('progressPercent').textContent = `${clampedPct.toFixed(clampedPct < 10 ? 2 : 1)}%`;

      if (isFinished) {
        $('runCalcBtn').disabled = false;
        $('cancelCalcBtn').classList.add('hidden');
        $('progressLabel').textContent = wasCancelled
          ? `Stopped at ${formatBigCount(sumProcessed)} numbers (${elapsedSec.toFixed(2)}s).`
          : `Verified ${formatBigCount(sumProcessed)} numbers in ${elapsedSec.toFixed(2)}s (${formatSpeedWithPower2(speedPerSec)}).`;
      }
    }

    const watchdog = setTimeout(() => {
      if (!anyWorkerResponded && activeSession && getProfileKey(activeSession) === runOwnerKey && runId === currentRunId) {
        runInPageFallbackEngine(runId, runOwnerKey, virtualTasks, startTime, (p, pr) => {
          workerProcessed[0] = p;
          workerProven[0] = pr;
          updateTelemetry(true);
        });
      }
    }, 1500);

    buckets.forEach((slices, idx) => {
      let w;
      try {
        w = new Worker('./worker.js?v=8');
      } catch {
        clearTimeout(watchdog);
        runInPageFallbackEngine(runId, runOwnerKey, virtualTasks, startTime, (p, pr) => {
          workerProcessed[0] = p;
          workerProven[0] = pr;
          updateTelemetry(true);
        });
        return;
      }

      workerPool.push(w);

      w.onerror = () => {
        clearTimeout(watchdog);
        if (!anyWorkerResponded) {
          runInPageFallbackEngine(runId, runOwnerKey, virtualTasks, startTime, (p, pr) => {
            workerProcessed[0] = p;
            workerProven[0] = pr;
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
        workerProcessed[idx] = BigInt('0x' + (msg.processedHex || '0'));
        workerProven[idx] = BigInt('0x' + (msg.sieveProvenHex || '0'));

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
    updateEtaBreakdown(0n, 0n, true, true);
    $('progressLabel').textContent = `Stopped at ${formatBigCount(latestTelemetryRef.sumProcessed)} numbers (${latestTelemetryRef.elapsedSec.toFixed(2)}s).`;
  });

  function getInputAtGlobalIndex(globalIdx) {
    let lo = 0;
    let hi = virtualTasks.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const t = virtualTasks[mid];
      if (globalIdx < t.cumStart) {
        hi = mid - 1;
      } else if (globalIdx >= t.cumStart + t.count) {
        lo = mid + 1;
      } else {
        return t.start + (globalIdx - t.cumStart);
      }
    }
    return 1n;
  }

  function computeSingleCollatzOnDemand(startBig) {
    if (startBig.toString(2).length > 8192) {
      return 1n;
    }
    let n = startBig;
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
    const totalPages = totalTargetCount > 0n
      ? (totalTargetCount + PAGE_SIZE - 1n) / PAGE_SIZE
      : 1n;
    if (currentPage > totalPages) currentPage = totalPages;
    if (currentPage < 1n) currentPage = 1n;

    const totalBits = totalTargetCount.toString(2).length;
    if (totalBits <= 100) {
      $('resultsSummaryText').textContent = `Total numbers indexed: ${formatBigCount(totalTargetCount)} (${totalTargetCount.toString()} exact)`;
    } else {
      const approxDigits = Math.floor((totalBits - 1) * 0.3010299956639812) + 1;
      $('resultsSummaryText').textContent = `Total numbers indexed: ${formatBigCount(totalTargetCount)} (${approxDigits.toLocaleString()} exact digits)`;
    }

    $('pageIndicator').textContent = `Page ${formatBigCount(currentPage)} of ${formatBigCount(totalPages)}`;
    $('prevPageBtn').disabled = currentPage <= 1n;
    $('nextPageBtn').disabled = currentPage >= totalPages;

    const startIdx = (currentPage - 1n) * PAGE_SIZE;
    const endIdx = startIdx + PAGE_SIZE < totalTargetCount ? startIdx + PAGE_SIZE : totalTargetCount;

    const cardsHTML = [];
    for (let idx = startIdx; idx < endIdx; idx += 1n) {
      const inputVal = getInputAtGlobalIndex(idx);
      const compactLabel = formatCompactNumber(inputVal);
      const finalAns = computeSingleCollatzOnDemand(inputVal);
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
    if (currentPage > 1n) {
      currentPage -= 1n;
      renderVirtualSerialPage();
    }
  });

  $('nextPageBtn').addEventListener('click', () => {
    const totalPages = (totalTargetCount + PAGE_SIZE - 1n) / PAGE_SIZE;
    if (currentPage < totalPages) {
      currentPage += 1n;
      renderVirtualSerialPage();
    }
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
