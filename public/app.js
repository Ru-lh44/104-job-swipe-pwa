(() => {
  'use strict';

  const STORAGE_KEYS = {
    SETTINGS: 'jobSwipe104_settings_v1',
    DEMO_DB: 'jobSwipe104_demoDb_v1',
    RETRY_QUEUE: 'jobSwipe104_retryQueue_v1',
  };

  const TAB_TITLES = {
    explore: '待審職缺',
    saved: '已收藏',
    skipped: '已略過',
    settings: '設定',
  };

  const DEMO_JOBS_SEED = [
    {
      jobNo: 'demo-8a101',
      title: '資深前端工程師（React / TypeScript）',
      company: '海風雲端科技有限公司',
      salary: '月薪 75,000 ~ 105,000 元',
      location: '台北市信義區',
      experience: '3年以上',
      education: '大學以上',
      updatedDate: '今天更新',
      summary: '負責 SaaS 數據儀表板與設計系統開發，重視效能最佳化、可維護性與自動化測試，支援混合辦公。',
      url: 'https://www.104.com.tw/jobs/search/',
      status: 'pending',
      searchKey: '前端工程師 - 雙北',
      fetchedAt: '2026-12-21T10:00:00Z',
      decidedAt: '',
      emailedAt: '',
    },
    {
      jobNo: 'demo-8a102',
      title: 'Web 產品工程師（Next.js / PWA）',
      company: '晨光數位互動股份有限公司',
      salary: '月薪 60,000 ~ 85,000 元',
      location: '台北市大安區',
      experience: '2年以上',
      education: '專科以上',
      updatedDate: '12/20',
      summary: '打造手機優先的電商與會員 PWA 體驗，熟悉 Core Web Vitals、Service Worker 與 REST / GraphQL 串接。',
      url: 'https://www.104.com.tw/jobs/search/',
      status: 'pending',
      searchKey: '前端工程師 - 雙北',
      fetchedAt: '2026-12-21T09:50:00Z',
      decidedAt: '',
      emailedAt: '',
    },
    {
      jobNo: 'demo-8a103',
      title: 'UI 工程師 / Design Engineer',
      company: '星軌軟體工作室',
      salary: '待遇面議（年薪保 14 個月）',
      location: '新北市板橋區',
      experience: '1年以上',
      education: '不拘',
      updatedDate: '12/19',
      summary: '與產品設計師緊密合作，實作流暢微互動、響應式排版與元件庫，歡迎重視細節的開發者。',
      url: 'https://www.104.com.tw/jobs/search/',
      status: 'pending',
      searchKey: '前端工程師 - 雙北',
      fetchedAt: '2026-12-21T09:40:00Z',
      decidedAt: '',
      emailedAt: '',
    },
    {
      jobNo: 'demo-8a104',
      title: '全端工程師（Node.js / Vue 3）',
      company: '藍鯨物流科技股份有限公司',
      salary: '月薪 68,000 ~ 92,000 元',
      location: '台北市內湖區',
      experience: '3年以上',
      education: '大學以上',
      updatedDate: '12/18',
      summary: '參與即時配送排程後台與司機端 Web App 開發，具備 PostgreSQL 與 Docker 實務經驗佳。',
      url: 'https://www.104.com.tw/jobs/search/',
      status: 'pending',
      searchKey: '前端工程師 - 雙北',
      fetchedAt: '2026-12-21T09:30:00Z',
      decidedAt: '',
      emailedAt: '',
    },
    {
      jobNo: 'demo-8a105',
      title: 'AI 應用前端開發工程師',
      company: '微光智慧股份有限公司',
      salary: '月薪 70,000 ~ 100,000 元',
      location: '台北市中山區',
      experience: '2年以上',
      education: '大學以上',
      updatedDate: '今天更新',
      summary: '開發對話式 AI 工具與文件協作介面，熟悉 Streaming UI、Markdown 渲染與前端狀態管理。',
      url: 'https://www.104.com.tw/jobs/search/',
      status: 'pending',
      searchKey: '前端工程師 - 雙北',
      fetchedAt: '2026-12-21T09:20:00Z',
      decidedAt: '',
      emailedAt: '',
    },
  ];

  const state = {
    tab: 'explore',
    savedFilter: 'unemailed',
    skippedQuery: '',
    pending: [],
    saved: [],
    skipped: [],
    configs: [],
    logs: [],
    undoStack: [],
    sessionSaved: 0,
    sessionSkipped: 0,
    settings: {
      apiUrl: '',
      apiToken: '',
      recipientEmail: '',
    },
    retryQueue: [],
    isFetching: false,
    abortFetch: false,
    toastTimer: null,
  };

  // ---------- Utility & Security ----------

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function sanitize104Url(rawUrl) {
    let u = String(rawUrl || '').trim();
    if (u.startsWith('//')) u = 'https:' + u;
    const isValid = /^https:\/\/([a-z0-9-]+\.)?104\.com\.tw(\/[^\s]*)?$/i.test(u);
    return isValid ? u : 'https://www.104.com.tw/jobs/search/';
  }

  function openExternalJob(url) {
    const safeUrl = sanitize104Url(url);
    window.open(safeUrl, '_blank', 'noopener,noreferrer');
  }

  function isLiveMode() {
    return Boolean(state.settings.apiUrl && state.settings.apiUrl.trim().startsWith('https://'));
  }

  function showToast(msg, duration = 2400) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => el.classList.add('hidden'), duration);
  }

  function formatShortDate(iso) {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return String(iso);
      return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    } catch {
      return String(iso);
    }
  }

  // ---------- Storage ----------

  function loadLocalSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.SETTINGS) || '{}');
      state.settings = { ...state.settings, ...saved };
      state.retryQueue = JSON.parse(localStorage.getItem(STORAGE_KEYS.RETRY_QUEUE) || '[]');
    } catch {
      state.retryQueue = [];
    }
  }

  function persistLocalSettings() {
    localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(state.settings));
  }

  function persistRetryQueue() {
    localStorage.setItem(STORAGE_KEYS.RETRY_QUEUE, JSON.stringify(state.retryQueue));
    renderSyncBanner();
  }

  function loadDemoDb() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.DEMO_DB);
      if (raw) return JSON.parse(raw);
    } catch {
      // fall through to seed
    }
    const seeded = {
      jobs: DEMO_JOBS_SEED.map((j) => ({ ...j })),
      configs: [
        {
          configId: 'cfg_demo_1',
          name: '前端工程師 - 雙北',
          keyword: '前端工程師',
          area: '6001001000,6001002000',
          exp: '1,3',
          salary: '50000-',
          updateDays: '7',
          sortBy: '15',
          updatedAt: new Date().toISOString(),
        },
      ],
      logs: [],
    };
    localStorage.setItem(STORAGE_KEYS.DEMO_DB, JSON.stringify(seeded));
    return seeded;
  }

  function saveDemoDb(db) {
    localStorage.setItem(STORAGE_KEYS.DEMO_DB, JSON.stringify(db));
  }

  function syncStateFromDemoDb(db) {
    state.pending = db.jobs.filter((j) => j.status === 'pending');
    state.saved = db.jobs
      .filter((j) => j.status === 'saved')
      .sort((a, b) => String(b.decidedAt || b.fetchedAt).localeCompare(String(a.decidedAt || a.fetchedAt)));
    state.skipped = db.jobs
      .filter((j) => j.status === 'skipped')
      .sort((a, b) => String(b.decidedAt || b.fetchedAt).localeCompare(String(a.decidedAt || a.fetchedAt)));
    state.configs = db.configs || [];
    state.logs = (db.logs || []).slice().sort((a, b) => String(b.sentAt).localeCompare(String(a.sentAt)));
  }

  // ---------- API Client ----------

  async function gasGet(action, params = {}) {
    const url = new URL(state.settings.apiUrl.trim());
    url.searchParams.set('action', action);
    if (state.settings.apiToken) url.searchParams.set('token', state.settings.apiToken.trim());
    Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, String(v)));
    const resp = await fetch(url.toString(), { method: 'GET' });
    const data = await resp.json();
    if (!data.ok) throw new Error(data.error || '後端回應失敗');
    return data;
  }

  async function gasPost(payload) {
    const body = { ...payload };
    if (state.settings.apiToken) body.token = state.settings.apiToken.trim();
    // 使用 text/plain 避開 GAS Web App CORS preflight 問題
    const resp = await fetch(state.settings.apiUrl.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
    });
    const data = await resp.json();
    if (!data.ok) throw new Error(data.error || '後端回應失敗');
    return data;
  }

  async function bootstrapData() {
    updateModeBadge();
    if (isLiveMode()) {
      try {
        const data = await gasGet('bootstrap', { limit: 150 });
        state.pending = data.pending || [];
        state.saved = data.saved || [];
        state.skipped = data.skipped || [];
        state.configs = data.configs || [];
        state.logs = data.logs || [];
        if (data.settings && data.settings.recipientEmail) {
          state.settings.recipientEmail = data.settings.recipientEmail;
          persistLocalSettings();
        }
        await flushRetryQueue(true);
      } catch (err) {
        showToast(`連線失敗：${err.message}`, 3500);
      }
    } else {
      syncStateFromDemoDb(loadDemoDb());
    }
    populateSettingsInputs();
    renderAll();
  }

  async function enqueueOrSyncStatus(jobNo, status, decidedAt) {
    if (!isLiveMode()) {
      const db = loadDemoDb();
      const target = db.jobs.find((j) => j.jobNo === jobNo);
      if (target) {
        target.status = status;
        target.decidedAt = status === 'pending' ? '' : decidedAt;
        saveDemoDb(db);
      }
      return;
    }

    state.retryQueue = state.retryQueue.filter((item) => item.jobNo !== jobNo);
    state.retryQueue.push({ jobNo, status, decidedAt });
    persistRetryQueue();
    await flushRetryQueue(true);
  }

  async function flushRetryQueue(silent = false) {
    if (!isLiveMode() || state.retryQueue.length === 0) return;
    const batch = state.retryQueue.slice();
    try {
      await gasPost({ action: 'updateStatus', updates: batch });
      state.retryQueue = state.retryQueue.filter(
        (q) => !batch.some((b) => b.jobNo === q.jobNo && b.decidedAt === q.decidedAt)
      );
      persistRetryQueue();
      if (!silent) showToast('已補送未同步的滑卡紀錄');
    } catch {
      renderSyncBanner();
      if (!silent) showToast('目前無法連線，紀錄暫存於本機');
    }
  }

  // ---------- Domain Actions ----------

  function decideTopCard(direction) {
    const top = state.pending[0];
    if (!top) return;
    const newStatus = direction === 'right' ? 'saved' : 'skipped';
    const decidedAt = new Date().toISOString();

    const cardEl = document.querySelector('.job-card.top');
    if (cardEl) {
      const tx = direction === 'right' ? window.innerWidth * 1.15 : -window.innerWidth * 1.15;
      const rot = direction === 'right' ? 22 : -22;
      cardEl.classList.remove('dragging');
      cardEl.style.transform = `translate3d(${tx}px, 24px, 0) rotate(${rot}deg)`;
      cardEl.style.opacity = '0';
    }

    // Optimistic state update
    state.pending.shift();
    const updatedJob = { ...top, status: newStatus, decidedAt };
    if (newStatus === 'saved') {
      state.saved.unshift(updatedJob);
      state.sessionSaved++;
    } else {
      state.skipped.unshift(updatedJob);
      state.sessionSkipped++;
    }
    state.undoStack.push({ job: top, status: newStatus });
    enqueueOrSyncStatus(top.jobNo, newStatus, decidedAt);

    setTimeout(() => renderAll(), cardEl ? 180 : 0);
  }

  function undoLastDecision() {
    const last = state.undoStack.pop();
    if (!last) return;
    const { job, status } = last;
    if (status === 'saved') {
      state.saved = state.saved.filter((j) => j.jobNo !== job.jobNo);
      state.sessionSaved = Math.max(0, state.sessionSaved - 1);
    } else {
      state.skipped = state.skipped.filter((j) => j.jobNo !== job.jobNo);
      state.sessionSkipped = Math.max(0, state.sessionSkipped - 1);
    }
    state.pending.unshift({ ...job, status: 'pending', decidedAt: '' });
    enqueueOrSyncStatus(job.jobNo, 'pending', '');
    showToast(`已復原：${job.title}`);
    renderAll();
  }

  function moveJobStatus(jobNo, targetStatus) {
    const findIn = (arr) => arr.find((j) => j.jobNo === jobNo);
    const job = findIn(state.saved) || findIn(state.skipped) || findIn(state.pending);
    if (!job) return;
    const decidedAt = targetStatus === 'pending' ? '' : new Date().toISOString();

    state.pending = state.pending.filter((j) => j.jobNo !== jobNo);
    state.saved = state.saved.filter((j) => j.jobNo !== jobNo);
    state.skipped = state.skipped.filter((j) => j.jobNo !== jobNo);

    const moved = { ...job, status: targetStatus, decidedAt };
    if (targetStatus === 'saved') state.saved.unshift(moved);
    else if (targetStatus === 'skipped') state.skipped.unshift(moved);
    else state.pending.unshift(moved);

    enqueueOrSyncStatus(jobNo, targetStatus, decidedAt);
    const labelMap = { saved: '已移至收藏清單', skipped: '已移至略過紀錄', pending: '已移回待審牌堆' };
    showToast(labelMap[targetStatus] || '已更新狀態');
    renderAll();
  }

  // ---------- Search & Paginated Fetch ----------

  function readCriteriaFromForm() {
    return {
      name: document.getElementById('cfgName').value.trim(),
      keyword: document.getElementById('cfgKeyword').value.trim(),
      area: document.getElementById('cfgArea').value,
      exp: document.getElementById('cfgExp').value,
      salary: document.getElementById('cfgSalary').value,
      updateDays: document.getElementById('cfgUpdateDays').value,
      sortBy: document.getElementById('cfgSortBy').value,
    };
  }

  function applyCriteriaToForm(cfg) {
    document.getElementById('cfgName').value = cfg.name || '';
    document.getElementById('cfgKeyword').value = cfg.keyword || '';
    document.getElementById('cfgArea').value = cfg.area || '';
    document.getElementById('cfgExp').value = cfg.exp || '';
    document.getElementById('cfgSalary').value = cfg.salary || '';
    document.getElementById('cfgUpdateDays').value = cfg.updateDays || '';
    document.getElementById('cfgSortBy').value = cfg.sortBy || '15';
  }

  async function saveSearchConfig() {
    const cfg = readCriteriaFromForm();
    if (!cfg.keyword) {
      showToast('請先輸入關鍵字');
      return;
    }
    if (!cfg.name) cfg.name = cfg.keyword;
    if (isLiveMode()) {
      try {
        const res = await gasPost({ action: 'saveConfig', config: cfg });
        state.configs = res.configs || [];
        showToast('搜尋預設已儲存至試算表');
      } catch (err) {
        showToast(`儲存失敗：${err.message}`);
        return;
      }
    } else {
      const db = loadDemoDb();
      cfg.configId = 'cfg_' + Date.now();
      cfg.updatedAt = new Date().toISOString();
      db.configs.unshift(cfg);
      saveDemoDb(db);
      state.configs = db.configs;
      showToast('搜尋預設已儲存（展示模式）');
    }
    renderConfigs();
  }

  async function deleteSearchConfig(configId) {
    if (isLiveMode()) {
      try {
        const res = await gasPost({ action: 'deleteConfig', configId });
        state.configs = res.configs || [];
      } catch (err) {
        showToast(`刪除失敗：${err.message}`);
        return;
      }
    } else {
      const db = loadDemoDb();
      db.configs = db.configs.filter((c) => c.configId !== configId);
      saveDemoDb(db);
      state.configs = db.configs;
    }
    renderConfigs();
  }

  async function startPaginatedFetch(e) {
    e.preventDefault();
    if (state.isFetching) return;
    const criteria = readCriteriaFromForm();
    if (!criteria.keyword) {
      showToast('請輸入搜尋關鍵字');
      return;
    }

    const progressBox = document.getElementById('fetchProgress');
    const statusText = document.getElementById('fetchStatusText');
    const metaText = document.getElementById('fetchMetaText');
    const fill = document.getElementById('fetchProgressFill');
    const btnStart = document.getElementById('btnStartFetch');

    state.isFetching = true;
    state.abortFetch = false;
    btnStart.disabled = true;
    progressBox.classList.remove('hidden');
    fill.style.width = '8%';

    let page = 1;
    let totalAdded = 0;
    let totalDup = 0;

    try {
      if (!isLiveMode()) {
        // 展示模式：模擬分頁抓取與去重
        statusText.textContent = '展示模式：模擬抓取第 1 / 2 頁...';
        fill.style.width = '50%';
        await new Promise((r) => setTimeout(r, 500));
        const db = loadDemoDb();
        const existing = new Set(db.jobs.map((j) => j.jobNo));
        const newDemo = {
          jobNo: 'demo-new-' + Date.now(),
          title: `${criteria.keyword} 專案開發工程師`,
          company: '展示測試科技股份有限公司',
          salary: '月薪 62,000 ~ 88,000 元',
          location: '台北市信義區',
          experience: '2年以上',
          education: '大學以上',
          updatedDate: '剛剛更新',
          summary: '這是展示模式模擬新增的職缺。再次執行抓取時不會重複產生相同的 jobNo。',
          url: 'https://www.104.com.tw/jobs/search/',
          status: 'pending',
          searchKey: criteria.name || criteria.keyword,
          fetchedAt: new Date().toISOString(),
          decidedAt: '',
          emailedAt: '',
        };
        if (!existing.has(newDemo.jobNo)) {
          db.jobs.unshift(newDemo);
          totalAdded++;
        }
        totalDup = DEMO_JOBS_SEED.filter((s) => existing.has(s.jobNo)).length;
        saveDemoDb(db);
        syncStateFromDemoDb(db);
        fill.style.width = '100%';
        statusText.textContent = '抓取完成（展示模式）';
        metaText.textContent = `已掃描 2 頁 · 新增 ${totalAdded} 筆 · 略過重複 ${totalDup} 筆`;
      } else {
        let hasMore = true;
        while (hasMore && !state.abortFetch) {
          statusText.textContent = `正在抓取第 ${page} 頁...`;
          const res = await gasPost({ action: 'fetchPage', criteria, page });
          totalAdded += res.addedCount || 0;
          totalDup += res.skippedDupCount || 0;
          if (Array.isArray(res.addedJobs) && res.addedJobs.length) {
            state.pending = [...res.addedJobs, ...state.pending];
          }
          const pct = res.totalPage ? Math.min(100, Math.round((page / res.totalPage) * 100)) : 50;
          fill.style.width = `${pct}%`;
          metaText.textContent = `已掃描 ${page}${res.totalPage ? ` / ${res.totalPage}` : ''} 頁 · 新增 ${totalAdded} 筆 · 略過重複 ${totalDup} 筆`;
          hasMore = Boolean(res.hasMore);
          page++;
        }
        statusText.textContent = state.abortFetch ? '已手動停止抓取' : '抓取完成';
      }
      renderAll();
      showToast(`更新完成：新增 ${totalAdded} 筆新職缺`);
    } catch (err) {
      statusText.textContent = `抓取中斷：${err.message}`;
      showToast(`抓取中斷：${err.message}`, 3600);
    } finally {
      state.isFetching = false;
      btnStart.disabled = false;
    }
  }

  // ---------- Gmail Export ----------

  function getUnemailedSaved() {
    return state.saved.filter((j) => !j.emailedAt);
  }

  function openExportModal() {
    const targets = getUnemailedSaved();
    const modal = document.getElementById('exportModal');
    const body = document.getElementById('exportModalBody');
    const confirmBtn = document.getElementById('btnConfirmExport');

    if (!targets.length) {
      body.innerHTML = '目前沒有「尚未寄出」的新收藏職缺。<br>請先到「探索」右滑收藏職缺。';
      confirmBtn.disabled = true;
    } else {
      const recipient = state.settings.recipientEmail || '尚未設定 Email';
      const dateStr = new Date().toISOString().slice(0, 10);
      body.innerHTML = `
        <div><strong>收件信箱：</strong>${escapeHtml(recipient)}</div>
        <div><strong>信件主旨：</strong>[104 職缺精選] ${escapeHtml(dateStr)} 共 ${targets.length} 筆收藏</div>
        <div style="margin-top:8px;color:#94a3b8;font-size:12px;">
          寄出後將自動標記為「已寄出」，避免重複塞滿您的 Gmail 信箱。
        </div>
      `;
      confirmBtn.disabled = !isLiveMode() ? false : !state.settings.recipientEmail;
    }
    modal.classList.remove('hidden');
  }

  async function confirmExportToGmail() {
    const modal = document.getElementById('exportModal');
    const confirmBtn = document.getElementById('btnConfirmExport');
    const targets = getUnemailedSaved();
    if (!targets.length) {
      modal.classList.add('hidden');
      return;
    }

    confirmBtn.disabled = true;
    try {
      if (!isLiveMode()) {
        const sentAt = new Date().toISOString();
        const db = loadDemoDb();
        const idSet = new Set(targets.map((t) => t.jobNo));
        db.jobs.forEach((j) => {
          if (idSet.has(j.jobNo)) j.emailedAt = sentAt;
        });
        db.logs.push({
          logId: 'log_' + Date.now(),
          sentAt,
          recipient: state.settings.recipientEmail || 'demo@gmail.com',
          count: String(targets.length),
          result: 'success',
          errorMessage: '展示模式模擬寄出',
        });
        saveDemoDb(db);
        syncStateFromDemoDb(db);
        showToast(`展示模式：已模擬寄出 ${targets.length} 筆收藏`);
      } else {
        const res = await gasPost({
          action: 'exportGmail',
          recipient: state.settings.recipientEmail,
          jobNos: targets.map((t) => t.jobNo),
        });
        const idSet = new Set(res.jobNos || []);
        state.saved.forEach((j) => {
          if (idSet.has(j.jobNo)) j.emailedAt = res.sentAt;
        });
        state.logs.unshift({
          logId: 'log_' + Date.now(),
          sentAt: res.sentAt,
          recipient: res.recipient,
          count: String(res.sentCount),
          result: 'success',
          errorMessage: '',
        });
        showToast(`已成功寄出 ${res.sentCount} 筆收藏至 Gmail`);
      }
      modal.classList.add('hidden');
      renderAll();
    } catch (err) {
      showToast(`寄信失敗：${err.message}`, 3600);
    } finally {
      confirmBtn.disabled = false;
    }
  }

  // ---------- Rendering ----------

  function updateModeBadge() {
    const badge = document.getElementById('modeBadge');
    if (isLiveMode()) {
      badge.textContent = '已連線';
      badge.classList.add('live');
    } else {
      badge.textContent = '展示中';
      badge.classList.remove('live');
    }
  }

  function renderSyncBanner() {
    const banner = document.getElementById('syncBanner');
    const text = document.getElementById('syncBannerText');
    if (isLiveMode() && state.retryQueue.length > 0) {
      text.textContent = `尚有 ${state.retryQueue.length} 筆滑卡紀錄待同步`;
      banner.classList.remove('hidden');
    } else {
      banner.classList.add('hidden');
    }
  }

  function renderBadges() {
    const pendingBadge = document.getElementById('badgePending');
    const savedBadge = document.getElementById('badgeSaved');
    const unemailed = getUnemailedSaved().length;

    if (state.pending.length > 0) {
      pendingBadge.textContent = state.pending.length > 99 ? '99+' : String(state.pending.length);
      pendingBadge.classList.remove('hidden');
    } else {
      pendingBadge.classList.add('hidden');
    }

    if (unemailed > 0) {
      savedBadge.textContent = unemailed > 99 ? '99+' : String(unemailed);
      savedBadge.classList.remove('hidden');
    } else {
      savedBadge.classList.add('hidden');
    }
  }

  function renderExplore() {
    const stage = document.getElementById('cardStage');
    const remainingLabel = document.getElementById('remainingLabel');
    const sessionStats = document.getElementById('sessionStats');
    const btnUndo = document.getElementById('btnUndo');
    const btnSkip = document.getElementById('btnSkip');
    const btnOpen = document.getElementById('btnOpen');
    const btnSave = document.getElementById('btnSave');

    remainingLabel.textContent = `${state.pending.length} 筆待審`;
    sessionStats.textContent = `收藏 ${state.sessionSaved} / 略過 ${state.sessionSkipped}`;
    btnUndo.disabled = state.undoStack.length === 0;

    const hasCards = state.pending.length > 0;
    btnSkip.disabled = !hasCards;
    btnOpen.disabled = !hasCards;
    btnSave.disabled = !hasCards;

    if (!hasCards) {
      const unemailedCount = getUnemailedSaved().length;
      stage.innerHTML = `
        <div class="empty-card">
          <h2>本批職缺已審閱完畢</h2>
          <p>本次收藏 <strong>${state.sessionSaved}</strong> 筆、略過 <strong>${state.sessionSkipped}</strong> 筆。<br>目前有 <strong>${unemailedCount}</strong> 筆收藏尚未寄出。</p>
          <div class="empty-actions">
            <button class="primary-btn" id="emptyExportBtn" type="button" ${unemailedCount === 0 ? 'disabled' : ''}>
              寄送收藏至 Gmail（${unemailedCount}）
            </button>
            <button class="secondary-btn" id="emptyGoSearchBtn" type="button">前往設定更新職缺</button>
          </div>
        </div>
      `;
      const exportBtn = document.getElementById('emptyExportBtn');
      if (exportBtn) exportBtn.addEventListener('click', openExportModal);
      const goSearchBtn = document.getElementById('emptyGoSearchBtn');
      if (goSearchBtn) goSearchBtn.addEventListener('click', () => switchTab('settings'));
      return;
    }

    const visible = state.pending.slice(0, 3).reverse();
    stage.innerHTML = visible
      .map((job, idx) => {
        const depth = visible.length - 1 - idx;
        const cls = depth === 0 ? 'job-card top' : `job-card depth-${depth}`;
        const specs = [job.location, job.experience, job.education]
          .filter(Boolean)
          .map((s) => escapeHtml(s))
          .join('<span class="spec-sep">·</span>');
        return `
          <article class="${cls}" data-job-no="${escapeHtml(job.jobNo)}">
            <div class="stamp save">收藏</div>
            <div class="stamp skip">略過</div>
            <div class="card-top">
              <div class="card-date-row">
                <span class="job-source">${escapeHtml(job.searchKey || '104 職缺')}</span>
                <span>${escapeHtml(job.updatedDate || '近期更新')}</span>
              </div>
              <h2 class="card-title">${escapeHtml(job.title)}</h2>
              <p class="card-company">${escapeHtml(job.company)}</p>
              <div class="salary-line">${escapeHtml(job.salary || '待遇面議')}</div>
              ${specs ? `<div class="spec-line">${specs}</div>` : ''}
              ${job.summary ? `<p class="card-summary">${escapeHtml(job.summary)}</p>` : ''}
            </div>
            <div class="card-footer-hint">
              <span>← 略過</span>
              <span>點擊查看 104 原頁</span>
              <span>收藏 →</span>
            </div>
          </article>
        `;
      })
      .join('');

    const topEl = stage.querySelector('.job-card.top');
    if (topEl) bindSwipeGestures(topEl, state.pending[0]);
  }

  function bindSwipeGestures(card, job) {
    let startX = 0;
    let startY = 0;
    let dx = 0;
    let dy = 0;
    let dragging = false;
    let startTime = 0;
    let pointerId = null;

    const saveStamp = card.querySelector('.stamp.save');
    const skipStamp = card.querySelector('.stamp.skip');

    card.addEventListener('pointerdown', (e) => {
      // 避開螢幕最邊緣 16px，避免與 iOS 返回手勢衝突
      if (e.clientX < 16 || e.clientX > window.innerWidth - 16) return;
      pointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      dx = 0;
      dy = 0;
      startTime = Date.now();
      dragging = true;
      card.classList.add('dragging');
      card.setPointerCapture(pointerId);
    });

    card.addEventListener('pointermove', (e) => {
      if (!dragging || e.pointerId !== pointerId) return;
      dx = e.clientX - startX;
      dy = e.clientY - startY;
      const rot = dx * 0.06;
      card.style.transform = `translate3d(${dx}px, ${dy * 0.35}px, 0) rotate(${rot}deg)`;
      const ratio = Math.min(1, Math.abs(dx) / 95);
      if (dx > 0) {
        saveStamp.style.opacity = String(ratio);
        skipStamp.style.opacity = '0';
      } else {
        skipStamp.style.opacity = String(ratio);
        saveStamp.style.opacity = '0';
      }
    });

    const endGesture = (e) => {
      if (!dragging || e.pointerId !== pointerId) return;
      dragging = false;
      card.classList.remove('dragging');
      const elapsed = Math.max(1, Date.now() - startTime);
      const velocity = Math.abs(dx) / elapsed;
      const isTap = Math.abs(dx) < 10 && Math.abs(dy) < 10;

      if (isTap) {
        card.style.transform = '';
        saveStamp.style.opacity = '0';
        skipStamp.style.opacity = '0';
        openExternalJob(job.url);
        return;
      }

      if (dx > 95 || (dx > 50 && velocity > 0.45)) {
        decideTopCard('right');
      } else if (dx < -95 || (dx < -50 && velocity > 0.45)) {
        decideTopCard('left');
      } else {
        card.style.transform = '';
        saveStamp.style.opacity = '0';
        skipStamp.style.opacity = '0';
      }
    };

    card.addEventListener('pointerup', endGesture);
    card.addEventListener('pointercancel', endGesture);
  }

  function renderSavedList() {
    const container = document.getElementById('savedList');
    const items =
      state.savedFilter === 'unemailed'
        ? state.saved.filter((j) => !j.emailedAt)
        : state.saved;

    const exportBtn = document.getElementById('btnOpenExportModal');
    const unemailedCount = getUnemailedSaved().length;
    exportBtn.textContent = unemailedCount > 0 ? `寄到 Gmail (${unemailedCount})` : '寄到 Gmail';

    if (!items.length) {
      container.classList.add('has-empty');
      container.innerHTML = `<div class="empty-card"><p>${
        state.savedFilter === 'unemailed' ? '目前沒有尚未寄出的收藏職缺。' : '尚未收藏任何職缺。'
      }</p></div>`;
      return;
    }
    container.classList.remove('has-empty');

    container.innerHTML = items
      .map(
        (j) => `
        <article class="list-item">
          <div class="list-item-header">
            <a class="list-item-title" href="${escapeHtml(sanitize104Url(j.url))}" target="_blank" rel="noopener noreferrer">${escapeHtml(j.title)}</a>
            ${j.emailedAt ? `<span class="emailed-chip">已寄出 ${escapeHtml(formatShortDate(j.emailedAt))}</span>` : ''}
          </div>
          <div class="list-item-sub">${escapeHtml(j.company)}</div>
          <div class="list-item-meta">
            <span class="list-item-salary">${escapeHtml(j.salary || '待遇面議')}</span>
            ${j.location ? `<span>· ${escapeHtml(j.location)}</span>` : ''}
            ${j.updatedDate ? `<span>· ${escapeHtml(j.updatedDate)}</span>` : ''}
          </div>
          <div class="list-item-actions">
            <button class="mini-btn" data-open-url="${escapeHtml(sanitize104Url(j.url))}" type="button">開啟 104</button>
            <button class="mini-btn danger" data-move-job="${escapeHtml(j.jobNo)}" data-target="skipped" type="button">取消收藏</button>
          </div>
        </article>
      `
      )
      .join('');
  }

  function renderSkippedList() {
    const container = document.getElementById('skippedList');
    const q = state.skippedQuery.trim().toLowerCase();
    const items = q
      ? state.skipped.filter(
          (j) =>
            j.title.toLowerCase().includes(q) ||
            j.company.toLowerCase().includes(q) ||
            (j.location || '').toLowerCase().includes(q)
        )
      : state.skipped;

    if (!items.length) {
      container.classList.add('has-empty');
      container.innerHTML = `<div class="empty-card"><p>${q ? '找不到符合條件的紀錄。' : '目前沒有已略過的職缺。'}</p></div>`;
      return;
    }
    container.classList.remove('has-empty');

    container.innerHTML = items
      .map(
        (j) => `
        <article class="list-item">
          <div class="list-item-header">
            <a class="list-item-title" href="${escapeHtml(sanitize104Url(j.url))}" target="_blank" rel="noopener noreferrer">${escapeHtml(j.title)}</a>
          </div>
          <div class="list-item-sub">${escapeHtml(j.company)}</div>
          <div class="list-item-meta">
            <span class="list-item-salary">${escapeHtml(j.salary || '待遇面議')}</span>
            ${j.location ? `<span>· ${escapeHtml(j.location)}</span>` : ''}
          </div>
          <div class="list-item-actions">
            <button class="mini-btn save" data-move-job="${escapeHtml(j.jobNo)}" data-target="saved" type="button">救回收藏</button>
            <button class="mini-btn" data-move-job="${escapeHtml(j.jobNo)}" data-target="pending" type="button">移回待審</button>
          </div>
        </article>
      `
      )
      .join('');
  }

  function renderConfigs() {
    const container = document.getElementById('savedConfigsContainer');
    if (!state.configs.length) {
      container.innerHTML = '';
      return;
    }
    container.innerHTML = state.configs
      .map(
        (c) => `
        <div class="config-chip">
          <span><strong>${escapeHtml(c.name || c.keyword)}</strong> · ${escapeHtml(c.keyword)}</span>
          <div style="display:flex;gap:6px;">
            <button class="mini-btn" data-load-cfg="${escapeHtml(c.configId)}" type="button">套用</button>
            <button class="mini-btn danger" data-del-cfg="${escapeHtml(c.configId)}" type="button">刪除</button>
          </div>
        </div>
      `
      )
      .join('');
  }

  function renderLogs() {
    const container = document.getElementById('exportLogsList');
    if (!state.logs.length) {
      container.innerHTML = '<div class="log-empty">尚無寄信紀錄</div>';
      return;
    }
    container.innerHTML = state.logs
      .map(
        (l) => `
        <div class="log-row">
          <span>${escapeHtml(formatShortDate(l.sentAt))} · ${escapeHtml(l.recipient)}</span>
          <span><strong>${escapeHtml(l.count)}</strong> 筆 · ${l.result === 'success' ? '已寄出' : '失敗'}</span>
        </div>
      `
      )
      .join('');
  }

  function populateSettingsInputs() {
    document.getElementById('settingEmail').value = state.settings.recipientEmail || '';
    document.getElementById('settingApiUrl').value = state.settings.apiUrl || '';
    document.getElementById('settingApiToken').value = state.settings.apiToken || '';
  }

  function renderAll() {
    updateModeBadge();
    renderSyncBanner();
    renderBadges();
    renderExplore();
    renderSavedList();
    renderSkippedList();
    renderConfigs();
    renderLogs();
  }

  // ---------- Navigation & Event Binding ----------

  function switchTab(tab) {
    state.tab = tab;
    document.getElementById('headerTitle').textContent = TAB_TITLES[tab] || '104 職缺滑卡';
    document.querySelectorAll('.tab-view').forEach((el) => {
      el.classList.toggle('active', el.id === `view-${tab}`);
    });
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tab);
    });
  }

  function bindEvents() {
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    document.getElementById('btnRefresh').addEventListener('click', () => {
      bootstrapData().then(() => showToast('已重新同步資料'));
    });

    document.getElementById('btnRetryQueue').addEventListener('click', () => flushRetryQueue(false));
    document.getElementById('btnUndo').addEventListener('click', undoLastDecision);
    document.getElementById('btnSkip').addEventListener('click', () => decideTopCard('left'));
    document.getElementById('btnSave').addEventListener('click', () => decideTopCard('right'));
    document.getElementById('btnOpen').addEventListener('click', () => {
      if (state.pending[0]) openExternalJob(state.pending[0].url);
    });

    // Saved filter
    document.querySelectorAll('[data-saved-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.savedFilter = btn.dataset.savedFilter;
        document.querySelectorAll('[data-saved-filter]').forEach((b) =>
          b.classList.toggle('active', b === btn)
        );
        renderSavedList();
      });
    });

    document.getElementById('btnOpenExportModal').addEventListener('click', openExportModal);
    document.getElementById('btnCancelExport').addEventListener('click', () => {
      document.getElementById('exportModal').classList.add('hidden');
    });
    document.getElementById('btnConfirmExport').addEventListener('click', confirmExportToGmail);

    // Skipped filter
    document.getElementById('skippedFilterInput').addEventListener('input', (e) => {
      state.skippedQuery = e.target.value;
      renderSkippedList();
    });

    // Delegated clicks for list items & configs
    document.body.addEventListener('click', (e) => {
      const openBtn = e.target.closest('[data-open-url]');
      if (openBtn) {
        openExternalJob(openBtn.dataset.openUrl);
        return;
      }
      const moveBtn = e.target.closest('[data-move-job]');
      if (moveBtn) {
        moveJobStatus(moveBtn.dataset.moveJob, moveBtn.dataset.target);
        return;
      }
      const loadCfgBtn = e.target.closest('[data-load-cfg]');
      if (loadCfgBtn) {
        const cfg = state.configs.find((c) => c.configId === loadCfgBtn.dataset.loadCfg);
        if (cfg) {
          applyCriteriaToForm(cfg);
          showToast(`已套用：${cfg.name || cfg.keyword}`);
        }
        return;
      }
      const delCfgBtn = e.target.closest('[data-del-cfg]');
      if (delCfgBtn) {
        deleteSearchConfig(delCfgBtn.dataset.delCfg);
      }
    });

    // Search form
    document.getElementById('searchForm').addEventListener('submit', startPaginatedFetch);
    document.getElementById('btnSaveConfig').addEventListener('click', saveSearchConfig);
    document.getElementById('btnStopFetch').addEventListener('click', () => {
      state.abortFetch = true;
    });

    // Connection settings
    document.getElementById('btnSaveSettings').addEventListener('click', async () => {
      state.settings.recipientEmail = document.getElementById('settingEmail').value.trim();
      state.settings.apiUrl = document.getElementById('settingApiUrl').value.trim();
      state.settings.apiToken = document.getElementById('settingApiToken').value.trim();
      persistLocalSettings();

      if (isLiveMode()) {
        try {
          await gasPost({
            action: 'saveSettings',
            settings: { recipientEmail: state.settings.recipientEmail },
          });
          showToast('已儲存設定並連線 Google Apps Script');
        } catch (err) {
          showToast(`設定已儲存，但連線失敗：${err.message}`, 3600);
        }
      } else {
        showToast('設定已儲存（目前為展示模式）');
      }
      await bootstrapData();
    });

    document.getElementById('btnResetDemo').addEventListener('click', () => {
      localStorage.removeItem(STORAGE_KEYS.DEMO_DB);
      state.undoStack = [];
      state.sessionSaved = 0;
      state.sessionSkipped = 0;
      if (!isLiveMode()) {
        syncStateFromDemoDb(loadDemoDb());
        renderAll();
        showToast('已重載展示職缺');
      } else {
        showToast('目前為連線模式，如需重載展示資料請先清空 Web App URL');
      }
    });

    // Keyboard shortcuts (for desktop preview)
    document.addEventListener('keydown', (e) => {
      if (state.tab !== 'explore') return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
      if (e.key === 'ArrowLeft') decideTopCard('left');
      else if (e.key === 'ArrowRight') decideTopCard('right');
      else if (e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey)) undoLastDecision();
    });

    // Service Worker registration
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => {});
      });
    }

    // Online retry hook
    window.addEventListener('online', () => flushRetryQueue(false));
  }

  // ---------- Init ----------
  loadLocalSettings();
  bindEvents();
  bootstrapData();
})();
