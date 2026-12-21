// 读痕网页版主逻辑：三个视图（记录 / 统计 / 我的）、表单、统计筛选、导出、主题、本地资料
import { todayString, isValidDateString, getRange, shiftAnchor } from './date.js';
import {
    BOOK_TYPES,
    ORIENTATIONS,
    PROGRESS_OPTIONS,
    RATING_OPTIONS,
    RATING_TONES,
    PROGRESS_FILTERS,
    COMMENT_MAX_LENGTH,
    decorateRecord,
    filterRecords,
    summarize,
} from './reading.js';
import {
    loadRecords,
    createRecord,
    updateRecord,
    deleteRecord,
    sortRecords,
    getProfile,
    saveProfile,
    clearRecords,
} from './store.js';
import {
    supportsVault,
    vaultPermission,
    createVault,
    loadVaultHandle,
    saveVaultHandle,
    clearVaultHandle,
} from './vault.js';
import { downloadRecordsXlsx } from './export.js';

const THEMES = ['paper', 'pink', 'green', 'blue'];
const THEME_COLORS = {
    paper: '#f6f1e7',
    pink: '#fdf1f4',
    green: '#eff7f1',
    blue: '#edf4fb',
};
const THEME_KEY = 'duhen.theme.v1';

const $ = (id) => document.getElementById(id);

const state = {
    view: 'record',
    period: 'day',
    anchor: todayString(),
    progressFilter: 'all',
    editingId: null,
    profile: getProfile(),
    toastTimer: 0,
    records: [],          // 当前展示的全部记录（本地模式来自 localStorage，仓库模式来自文件夹里的 .md）
    vault: null,          // 已连接并授权的仓库
    vaultHandle: null,    // 记住的文件夹句柄（可能还没授权）
    vaultPending: false,  // 有记住的仓库，但需要用户点一下重新授权
    vaultBusy: false,
};

// ---------- 小工具 ----------

function showToast(message) {
    const el = $('toast');
    el.textContent = message;
    el.classList.add('toast-on');
    window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(() => el.classList.remove('toast-on'), 2200);
}

function firstChar(text) {
    const chars = Array.from(String(text || '').trim());
    return chars.length ? chars[0] : '读';
}

function setError(id, message) {
    const el = $(id);
    el.textContent = message || '';
    el.hidden = !message;
}

// ---------- 数据层：本地存储 / 仓库模式共用一套入口 ----------

async function refreshRecords() {
    if (state.vault) {
        state.records = sortRecords(await state.vault.list());
    } else {
        state.records = loadRecords();
    }
}

async function createData(fields) {
    if (state.vault) {
        const record = await state.vault.create(fields);
        await refreshRecords();
        return record;
    }
    const record = createRecord(fields);
    state.records = loadRecords();
    return record;
}

async function updateData(id, fields) {
    if (state.vault) {
        const record = await state.vault.update(id, fields);
        await refreshRecords();
        return record;
    }
    const record = updateRecord(id, fields);
    state.records = loadRecords();
    return record;
}

async function deleteData(id) {
    if (state.vault) {
        const result = await state.vault.remove(id);
        await refreshRecords();
        return result;
    }
    const result = deleteRecord(id);
    state.records = loadRecords();
    return result;
}

// ---------- 仓库模式 ----------

// 打开仓库：建好「读痕」子文件夹、写入说明文件、扫描已有记录
async function openVault(handle) {
    const vault = createVault(handle);
    await vault.open();
    const records = sortRecords(await vault.list());
    state.vault = vault;
    state.vaultHandle = handle;
    state.vaultPending = false;
    state.records = records;
    await saveVaultHandle(handle);
    return vault;
}

// 页面打开时：如果之前记住过文件夹，授权还在就直接连上；不在就显示横幅等用户点一下
async function restoreVault() {
    if (!supportsVault()) return;
    const handle = await loadVaultHandle();
    if (!handle) return;
    const permission = await vaultPermission(handle, false);
    if (permission === 'granted') {
        try {
            await openVault(handle);
            return;
        } catch (error) {
            // 文件夹被删掉或移走了：清掉记住的句柄，回到本地模式
            await clearVaultHandle();
            state.vaultHandle = null;
            state.vaultPending = false;
            return;
        }
    }
    state.vaultHandle = handle;
    state.vaultPending = true;
}

// 在用户点击里调用：重新申请授权并打开已记住的仓库
async function reconnectVault() {
    if (!state.vaultHandle) return false;
    const permission = await vaultPermission(state.vaultHandle, true);
    if (permission !== 'granted') {
        showToast('没有获得文件夹授权');
        return false;
    }
    try {
        await openVault(state.vaultHandle);
        return true;
    } catch (error) {
        showToast('仓库打开失败：' + ((error && error.message) || '请重新选择文件夹'));
        return false;
    }
}

async function onVaultConnect() {
    if (!supportsVault()) {
        showToast('当前浏览器不支持连接本地文件夹');
        return;
    }
    if (state.vaultBusy) return;
    state.vaultBusy = true;
    let handle = null;
    try {
        handle = await window.showDirectoryPicker({ id: 'duhen-vault', mode: 'readwrite' });
    } catch (error) {
        state.vaultBusy = false;
        return; // 用户取消了选择
    }
    try {
        const vault = createVault(handle);
        await vault.open();
        let inVault = await vault.list();
        const local = loadRecords();

        // 仓库是空的、浏览器里有记录：问一句要不要写进去
        if (!inVault.length && local.length) {
            const wantImport = window.confirm('仓库里还没有读书记录，要把浏览器里现有的 ' + local.length + ' 条记录写进去吗？');
            if (wantImport) {
                const result = await vault.importRecords(local);
                if (result.imported) inVault = await vault.list();
            }
        }

        state.vault = vault;
        state.vaultHandle = handle;
        state.vaultPending = false;
        state.records = sortRecords(inVault);
        await saveVaultHandle(handle);
        showToast('已连接仓库，共 ' + state.records.length + ' 条记录');
    } catch (error) {
        showToast('连接仓库失败：' + ((error && error.message) || '请换一个文件夹试试'));
    } finally {
        state.vaultBusy = false;
        renderAll();
    }
}

async function onVaultReconnect() {
    if (state.vaultBusy) return;
    state.vaultBusy = true;
    const ready = await reconnectVault();
    state.vaultBusy = false;
    if (ready) showToast('已连接仓库，共 ' + state.records.length + ' 条记录');
    renderAll();
}

async function onVaultRefresh() {
    if (!state.vault) return;
    try {
        await refreshRecords();
    } catch (error) {
        showToast('读取仓库失败，请检查文件夹是否还在');
        return;
    }
    renderAll();
    showToast('已刷新，共 ' + state.records.length + ' 条记录');
}

async function onVaultImport() {
    if (!state.vault) return;
    const local = loadRecords();
    if (!local.length) {
        showToast('浏览器里没有可导入的记录');
        return;
    }
    try {
        const result = await state.vault.importRecords(local);
        await refreshRecords();
        renderAll();
        if (result.imported) {
            showToast('已导入 ' + result.imported + ' 条' + (result.skipped ? '，跳过重复 ' + result.skipped + ' 条' : ''));
        } else {
            showToast('浏览器里的记录在仓库里都已经有了');
        }
    } catch (error) {
        showToast('导入失败：' + ((error && error.message) || '请重试'));
    }
}

async function onVaultDisconnect() {
    if (!state.vault && !state.vaultPending) return;
    const ok = window.confirm('断开仓库？仓库里的 Markdown 文件不会被删除，页面会改用浏览器本地存储。');
    if (!ok) return;
    state.vault = null;
    state.vaultHandle = null;
    state.vaultPending = false;
    await clearVaultHandle();
    await refreshRecords();
    renderAll();
    showToast('已断开仓库');
}

function updateModeTexts() {
    const vault = state.vault;
    $('heroSub').textContent = vault
        ? '记录保存在仓库「' + vault.displayPath + '」的 Markdown 文件里，可用 Obsidian 打开查看。'
        : '你的读痕记录会保存在本机浏览器里，换设备前记得导出备份。';
    $('localNote').textContent = vault
        ? '记录以 Markdown 文件保存在你选择的仓库文件夹里，可用 Obsidian 打开，也可以用 Git 或网盘备份。'
        : '数据只保存在这台设备的浏览器里，换设备或清除浏览器数据会丢失。记得定期导出备份。';
    $('clearAllBtn').textContent = vault ? '清空仓库里的全部记录' : '清空全部记录';
}

function renderVaultBanner() {
    const pending = !state.vault && state.vaultPending;
    $('vaultBanner').hidden = !pending;
    if (pending) {
        $('vaultBannerText').textContent = '仓库「' + ((state.vaultHandle && state.vaultHandle.name) || '') + '」需要重新授权才能继续读写。';
    }
}

function renderVaultUI() {
    const supported = supportsVault();
    const connected = !!state.vault;
    const pending = !connected && state.vaultPending;

    $('vaultUnsupported').hidden = supported;
    $('vaultConnectBtn').hidden = !supported || connected;
    $('vaultReconnectBtn').hidden = !supported || connected || !pending;
    $('vaultRefreshBtn').hidden = !connected;
    $('vaultImportBtn').hidden = !connected;
    $('vaultDisconnectBtn').hidden = !(connected || pending);

    const statusEl = $('vaultStatus');
    if (connected) {
        statusEl.textContent = '已连接仓库「' + state.vault.displayPath + '」，共 ' + state.records.length + ' 条记录，每条记录是一个 Markdown 文件。';
    } else if (pending) {
        statusEl.textContent = '已记住仓库「' + ((state.vaultHandle && state.vaultHandle.name) || '') + '」，需要重新授权才能读写。';
    } else if (!supported) {
        statusEl.textContent = '当前浏览器不支持读写本地文件夹，记录只能保存在浏览器里。';
    } else {
        statusEl.textContent = '还没有连接仓库，记录只保存在浏览器里。';
    }

    if (connected) {
        const localCount = loadRecords().length;
        const importBtn = $('vaultImportBtn');
        importBtn.textContent = localCount ? '导入本地 ' + localCount + ' 条记录' : '浏览器里没有可导入的记录';
        importBtn.disabled = localCount === 0;
    }
}

function renderAll() {
    updateModeTexts();
    renderStats();
    renderProfile(); // 内部会一并刷新仓库横幅与仓库卡片
}

// ---------- 主题 ----------

function readTheme() {
    try {
        const saved = window.localStorage.getItem(THEME_KEY);
        return THEMES.indexOf(saved) >= 0 ? saved : 'paper';
    } catch (error) {
        return 'paper';
    }
}

function applyTheme(theme) {
    const next = THEMES.indexOf(theme) >= 0 ? theme : 'paper';
    THEMES.forEach((name) => document.body.classList.remove('theme-' + name));
    document.body.classList.add('theme-' + next);
    document.querySelectorAll('#themeDots .theme-dot').forEach((dot) => {
        const on = dot.dataset.theme === next;
        dot.classList.toggle('dot-on', on);
        dot.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', THEME_COLORS[next]);
    try {
        window.localStorage.setItem(THEME_KEY, next);
    } catch (error) {
        // 存不了主题也不影响使用
    }
}

// ---------- 选项胶囊 ----------

function buildChip(label, value, name, tone) {
    const wrap = document.createElement('label');
    wrap.className = 'chip' + (tone ? ' chip-' + tone : '');
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = name;
    input.value = value;
    const text = document.createElement('span');
    text.textContent = label;
    wrap.appendChild(input);
    wrap.appendChild(text);
    return wrap;
}

function renderOptions() {
    const typeBox = $('typeChips');
    BOOK_TYPES.forEach((value) => typeBox.appendChild(buildChip(value, value, 'book_type')));

    const orientationBox = $('orientationChips');
    ORIENTATIONS.forEach((item) => orientationBox.appendChild(buildChip(item.label, item.value, 'orientation')));

    const progressBox = $('progressChips');
    PROGRESS_OPTIONS.forEach((value) => progressBox.appendChild(buildChip(value, value, 'progress')));

    const ratingBox = $('ratingChips');
    RATING_OPTIONS.forEach((value) => ratingBox.appendChild(buildChip(value, value, 'rating', RATING_TONES[value])));

    const filterBox = $('filterRow');
    PROGRESS_FILTERS.forEach((item) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'filter-chip' + (item.value === state.progressFilter ? ' filter-on' : '');
        btn.dataset.filter = item.value;
        btn.textContent = item.label;
        filterBox.appendChild(btn);
    });
}

function getChecked(name) {
    const el = document.querySelector('input[name="' + name + '"]:checked');
    return el ? el.value : '';
}

function setChecked(name, value) {
    document.querySelectorAll('input[name="' + name + '"]').forEach((el) => {
        el.checked = el.value === value;
    });
}

// ---------- 记录表单 ----------

function updateCommentUI() {
    const box = $('comment');
    $('commentCount').textContent = String(box.value.length);
    box.style.height = 'auto';
    box.style.height = Math.min(Math.max(box.scrollHeight + 2, 64), 320) + 'px';
}

function syncDateLimit() {
    const input = $('readDate');
    input.max = todayString();
}

function resetForm() {
    state.editingId = null;
    $('recordForm').reset();
    syncDateLimit();
    $('readDate').value = todayString();
    updateCommentUI();
    setError('formError', '');
    $('editBanner').hidden = true;
    $('deleteBtn').hidden = true;
    $('submitBtn').textContent = '保存记录';
}

function fillForm(record) {
    $('bookTitle').value = record.book_title;
    setChecked('book_type', record.book_type);
    setChecked('orientation', record.orientation);
    setChecked('progress', record.progress);
    setChecked('rating', record.rating);
    syncDateLimit();
    $('readDate').value = record.read_date || todayString();
    $('comment').value = record.comment || '';
    updateCommentUI();
    setError('formError', '');
    $('editText').textContent = '正在编辑《' + record.book_title + '》';
    $('editBanner').hidden = false;
    $('deleteBtn').hidden = false;
    $('submitBtn').textContent = '更新记录';
}

function openEdit(id) {
    const record = state.records.find((item) => String(item.id) === String(id));
    if (!record) {
        showToast('这条记录不存在了');
        return;
    }
    state.editingId = record.id;
    fillForm(record);
    switchView('record');
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function validateForm() {
    const bookTitle = $('bookTitle').value.trim();
    if (!bookTitle) return { ok: false, message: '请填写书名' };
    const bookType = getChecked('book_type');
    if (!bookType) return { ok: false, message: '请选择类型' };
    const orientation = getChecked('orientation');
    if (!orientation) return { ok: false, message: '请选择性向' };
    const progress = getChecked('progress');
    if (!progress) return { ok: false, message: '请选择进度' };
    const rating = getChecked('rating');
    if (!rating) return { ok: false, message: '请选择评价' };
    const readDate = $('readDate').value;
    if (!isValidDateString(readDate)) return { ok: false, message: '请选择正确的记录日期' };
    const comment = $('comment').value.slice(0, COMMENT_MAX_LENGTH);
    return {
        ok: true,
        fields: {
            book_title: bookTitle,
            book_type: bookType,
            orientation: orientation,
            progress: progress,
            rating: rating,
            comment: comment,
            read_date: readDate,
        },
    };
}

async function onSubmit(event) {
    event.preventDefault();
    const result = validateForm();
    if (!result.ok) {
        setError('formError', result.message);
        return;
    }
    setError('formError', '');

    // 之前记住的仓库还没授权：借这次点击申请授权，然后直接存进仓库
    if (state.vaultPending) {
        const ready = await reconnectVault();
        if (!ready) {
            setError('formError', '仓库还没有授权：请先点页面顶部或「我的」里的「重新连接仓库」，再保存。');
            return;
        }
    }

    const wasEditing = state.editingId !== null;
    if (wasEditing && !state.records.some((row) => String(row.id) === String(state.editingId))) {
        setError('formError', '这条记录在仓库里找不到了，可能已被移动或删除。');
        return;
    }

    $('submitBtn').disabled = true;
    try {
        if (wasEditing) {
            await updateData(state.editingId, result.fields);
        } else {
            await createData(result.fields);
        }
    } catch (error) {
        $('submitBtn').disabled = false;
        setError('formError', (error && error.message) || '保存失败，请重试');
        return;
    }
    $('submitBtn').disabled = false;
    showToast(wasEditing ? '已更新' : '已保存');
    resetForm();
    if (wasEditing) {
        await switchView('stats');
    } else {
        $('bookTitle').focus();
    }
    renderAll();
}

async function onDelete() {
    if (state.editingId === null) return;
    const title = $('bookTitle').value.trim() || '这条记录';
    const message = state.vault
        ? '删除《' + title + '》？会同时删除仓库里的 Markdown 文件，无法恢复。'
        : '删除《' + title + '》？删除后无法恢复。';
    if (!window.confirm(message)) return;

    if (state.vaultPending) {
        const ready = await reconnectVault();
        if (!ready) {
            setError('formError', '仓库还没有授权：请先重新连接，再删除。');
            return;
        }
    }

    try {
        await deleteData(state.editingId);
    } catch (error) {
        setError('formError', (error && error.message) || '删除失败，请重试');
        return;
    }
    resetForm();
    showToast('已删除');
    await switchView('stats');
    renderAll();
}

// ---------- 统计 ----------

function renderStats() {
    const records = state.records.map(decorateRecord);
    const result = filterRecords(records, state.period, state.anchor, state.progressFilter);
    const range = result.range;
    const list = result.list;
    const summary = summarize(list);

    document.querySelectorAll('#periodSeg .seg-item').forEach((btn) => {
        const on = btn.dataset.period === state.period;
        btn.classList.toggle('seg-on', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    $('rangeLabel').textContent = range.label;
    $('sumTotal').textContent = String(summary.total);
    $('sumFinished').textContent = String(summary.finished);
    $('sumFollowing').textContent = String(summary.following);
    $('sumAbandoned').textContent = String(summary.abandoned);
    $('countText').textContent = '共 ' + list.length + ' 条';

    document.querySelectorAll('#filterRow .filter-chip').forEach((btn) => {
        const on = btn.dataset.filter === state.progressFilter;
        btn.classList.toggle('filter-on', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });

    renderList(list);
    $('emptyState').hidden = list.length > 0;
    $('recordList').hidden = list.length === 0;
    $('exportBtn').disabled = list.length === 0;
}

function makeTag(text, className) {
    const tag = document.createElement('span');
    tag.className = 'tag ' + className;
    tag.textContent = text;
    return tag;
}

function renderList(list) {
    const container = $('recordList');
    container.textContent = '';
    list.forEach((item) => {
        const card = document.createElement('article');
        card.className = 'record-card';
        card.tabIndex = 0;
        card.setAttribute('role', 'button');
        card.setAttribute('aria-label', '编辑《' + item.book_title + '》');

        const top = document.createElement('div');
        top.className = 'record-top';
        const title = document.createElement('h3');
        title.className = 'record-title';
        title.textContent = item.book_title;
        const date = document.createElement('span');
        date.className = 'record-date';
        date.textContent = item.read_date;
        top.appendChild(title);
        top.appendChild(date);
        card.appendChild(top);

        const tags = document.createElement('div');
        tags.className = 'tag-row';
        // 在 Obsidian 里手写的笔记可能缺某些字段，空标签就不显示了
        const tagDefs = [
            [item.book_type, 'tag-type'],
            [item.orientationLabel, 'tag-orientation'],
            [item.progress, 'tag-progress progress-' + item.progressTone],
            [item.rating, 'tag-rating rating-' + item.ratingTone],
        ];
        tagDefs.forEach((def) => {
            if (def[0]) tags.appendChild(makeTag(def[0], def[1]));
        });
        card.appendChild(tags);

        if (item.comment) {
            const comment = document.createElement('p');
            comment.className = 'record-comment';
            comment.textContent = item.comment;
            card.appendChild(comment);
        }

        card.addEventListener('click', () => openEdit(item.id));
        card.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                openEdit(item.id);
            }
        });
        container.appendChild(card);
    });
}

function onExport() {
    const records = state.records.map(decorateRecord);
    const result = filterRecords(records, state.period, state.anchor, state.progressFilter);
    if (!result.list.length) {
        showToast('这段时间没有可导出的记录');
        return;
    }
    try {
        downloadRecordsXlsx(result.list, 'reading-records-' + result.range.fileKey);
        showToast('已开始下载 Excel');
    } catch (error) {
        showToast('导出失败，请重试');
    }
}

// ---------- 我的 ----------

function renderProfile() {
    const records = state.records;
    const profile = state.profile;
    const hasAvatar = !!profile.avatar;

    $('profileName').textContent = profile.nickname || '还没有设置昵称';
    $('profileMeta').textContent = '书架里已有 ' + records.length + ' 本书';
    if (state.vault) {
        $('dataText').textContent = '共 ' + records.length + ' 条记录，保存在仓库「' + state.vault.displayPath + '」的 Markdown 文件里。';
    } else {
        $('dataText').textContent = '共 ' + records.length + ' 条记录，保存在这台设备的浏览器里。';
    }
    $('avatarImg').hidden = !hasAvatar;
    $('avatarFallback').hidden = hasAvatar;
    if (hasAvatar) {
        $('avatarImg').src = profile.avatar;
    } else {
        $('avatarFallback').textContent = firstChar(profile.nickname);
    }
    if (document.activeElement !== $('nicknameInput')) {
        $('nicknameInput').value = profile.nickname;
    }
    updateModeTexts();
    renderVaultBanner();
    renderVaultUI();
}

function resizeImageToDataUrl(file, size) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('读取图片失败'));
        reader.onload = () => {
            const img = new Image();
            img.onerror = () => reject(new Error('图片无法识别'));
            img.onload = () => {
                const width = img.naturalWidth || img.width;
                const height = img.naturalHeight || img.height;
                const side = Math.min(width, height);
                const canvas = document.createElement('canvas');
                canvas.width = size;
                canvas.height = size;
                const ctx = canvas.getContext('2d');
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, size, size);
                ctx.drawImage(img, (width - side) / 2, (height - side) / 2, side, side, 0, 0, size, size);
                resolve(canvas.toDataURL('image/jpeg', 0.86));
            };
            img.src = reader.result;
        };
        reader.readAsDataURL(file);
    });
}

function onAvatarChange(event) {
    const file = event.target.files && event.target.files[0];
    event.target.value = '';
    if (!file) return;
    if (file.type && file.type.indexOf('image/') !== 0) {
        showToast('请选择图片文件');
        return;
    }
    resizeImageToDataUrl(file, 256)
        .then((dataUrl) => {
            state.profile = saveProfile({ avatar: dataUrl });
            setError('profileError', '');
            renderProfile();
            showToast('头像已更新');
        })
        .catch(() => {
            showToast('头像处理失败，请换一张图片');
        });
}

function onSaveProfile() {
    try {
        state.profile = saveProfile({ nickname: $('nicknameInput').value });
        setError('profileError', '');
        renderProfile();
        showToast('资料已保存');
    } catch (error) {
        setError('profileError', (error && error.message) || '保存失败，请重试');
    }
}

function onExportAll() {
    const records = state.records.map(decorateRecord);
    if (!records.length) {
        showToast('还没有记录可以导出');
        return;
    }
    try {
        downloadRecordsXlsx(records, 'reading-records-all-' + todayString());
        showToast('已开始下载 Excel');
    } catch (error) {
        showToast('导出失败，请重试');
    }
}

async function onClearAll() {
    if (state.vaultPending) {
        const ready = await reconnectVault();
        if (!ready) {
            showToast('仓库还没有授权，请先重新连接');
            return;
        }
        renderAll();
    }
    const records = state.records;
    if (!records.length) {
        showToast('没有可清空的记录');
        return;
    }
    const message = state.vault
        ? '确定清空仓库里的全部 ' + records.length + ' 条记录吗？会删除「' + state.vault.displayPath + '」里对应的 Markdown 文件，无法恢复。'
        : '确定清空全部 ' + records.length + ' 条阅读记录吗？此操作无法恢复。';
    if (!window.confirm(message)) return;
    try {
        if (state.vault) await state.vault.clear();
        else clearRecords();
        await refreshRecords();
    } catch (error) {
        showToast('清空失败，请重试');
        return;
    }
    renderAll();
    showToast('已清空全部记录');
}

// ---------- 视图切换 ----------

async function switchView(view) {
    state.view = view;
    document.querySelectorAll('.view').forEach((section) => {
        section.hidden = section.id !== 'view-' + view;
    });
    document.querySelectorAll('#tabs .tab').forEach((btn) => {
        const on = btn.dataset.view === view;
        btn.classList.toggle('tab-on', on);
        btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    if ((view === 'stats' || view === 'me') && state.vault) {
        // 切页时重新扫一遍仓库，把在 Obsidian / 编辑器里做的改动读进来
        try {
            await refreshRecords();
        } catch (error) {
            showToast('读取仓库失败，请检查文件夹是否还在');
        }
    }
    if (view === 'stats') renderStats();
    if (view === 'me') renderProfile();
    window.scrollTo({ top: 0 });
}

// ---------- 事件绑定与启动 ----------

function bindEvents() {
    $('themeDots').addEventListener('click', (event) => {
        const dot = event.target.closest('.theme-dot');
        if (dot) applyTheme(dot.dataset.theme);
    });

    $('tabs').addEventListener('click', (event) => {
        const tab = event.target.closest('.tab');
        if (tab) switchView(tab.dataset.view);
    });

    $('recordForm').addEventListener('submit', onSubmit);
    $('comment').addEventListener('input', updateCommentUI);
    $('deleteBtn').addEventListener('click', onDelete);
    $('cancelEditBtn').addEventListener('click', () => {
        resetForm();
        showToast('已取消编辑');
    });

    $('periodSeg').addEventListener('click', (event) => {
        const btn = event.target.closest('.seg-item');
        if (!btn) return;
        state.period = btn.dataset.period;
        renderStats();
    });
    $('prevBtn').addEventListener('click', () => {
        state.anchor = shiftAnchor(state.period, state.anchor, -1);
        renderStats();
    });
    $('nextBtn').addEventListener('click', () => {
        state.anchor = shiftAnchor(state.period, state.anchor, 1);
        renderStats();
    });
    $('todayBtn').addEventListener('click', () => {
        state.anchor = todayString();
        renderStats();
    });
    $('filterRow').addEventListener('click', (event) => {
        const btn = event.target.closest('.filter-chip');
        if (!btn) return;
        state.progressFilter = btn.dataset.filter;
        renderStats();
    });
    $('exportBtn').addEventListener('click', onExport);
    $('fab').addEventListener('click', () => {
        resetForm();
        switchView('record');
        $('bookTitle').focus();
    });

    $('avatarInput').addEventListener('change', onAvatarChange);
    $('saveProfileBtn').addEventListener('click', onSaveProfile);
    $('exportAllBtn').addEventListener('click', onExportAll);
    $('clearAllBtn').addEventListener('click', onClearAll);

    $('vaultConnectBtn').addEventListener('click', onVaultConnect);
    $('vaultReconnectBtn').addEventListener('click', onVaultReconnect);
    $('vaultBannerBtn').addEventListener('click', onVaultReconnect);
    $('vaultRefreshBtn').addEventListener('click', onVaultRefresh);
    $('vaultImportBtn').addEventListener('click', onVaultImport);
    $('vaultDisconnectBtn').addEventListener('click', onVaultDisconnect);
}

async function init() {
    applyTheme(readTheme());
    renderOptions();
    state.records = loadRecords();
    resetForm();
    bindEvents();
    await switchView('record');
    renderAll();
    // 如果之前连接过仓库，尝试自动恢复；需要重新授权时由横幅提示
    await restoreVault();
    if (state.vault || state.vaultPending) renderAll();
}

init();
