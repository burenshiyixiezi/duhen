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
    getProfile,
    saveProfile,
    clearRecords,
} from './store.js';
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
    const record = loadRecords().find((item) => String(item.id) === String(id));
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

function onSubmit(event) {
    event.preventDefault();
    const result = validateForm();
    if (!result.ok) {
        setError('formError', result.message);
        return;
    }
    setError('formError', '');
    const wasEditing = state.editingId !== null;
    try {
        if (wasEditing) {
            updateRecord(state.editingId, result.fields);
        } else {
            createRecord(result.fields);
        }
    } catch (error) {
        setError('formError', (error && error.message) || '保存失败，请重试');
        return;
    }
    showToast(wasEditing ? '已更新' : '已保存');
    resetForm();
    if (wasEditing) {
        switchView('stats');
    } else {
        $('bookTitle').focus();
    }
}

function onDelete() {
    if (state.editingId === null) return;
    const title = $('bookTitle').value.trim() || '这条记录';
    const ok = window.confirm('删除《' + title + '》？删除后无法恢复。');
    if (!ok) return;
    try {
        deleteRecord(state.editingId);
    } catch (error) {
        setError('formError', (error && error.message) || '删除失败，请重试');
        return;
    }
    resetForm();
    showToast('已删除');
    switchView('stats');
}

// ---------- 统计 ----------

function renderStats() {
    const records = loadRecords().map(decorateRecord);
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
        tags.appendChild(makeTag(item.book_type, 'tag-type'));
        tags.appendChild(makeTag(item.orientationLabel, 'tag-orientation'));
        tags.appendChild(makeTag(item.progress, 'tag-progress progress-' + item.progressTone));
        tags.appendChild(makeTag(item.rating, 'tag-rating rating-' + item.ratingTone));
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
    const records = loadRecords().map(decorateRecord);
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
    const records = loadRecords();
    const profile = state.profile;
    const hasAvatar = !!profile.avatar;

    $('profileName').textContent = profile.nickname || '还没有设置昵称';
    $('profileMeta').textContent = '书架里已有 ' + records.length + ' 本书';
    $('dataText').textContent = '共 ' + records.length + ' 条记录，保存在这台设备的浏览器里。';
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
    const records = loadRecords().map(decorateRecord);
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

function onClearAll() {
    const records = loadRecords();
    if (!records.length) {
        showToast('没有可清空的记录');
        return;
    }
    const ok = window.confirm('确定清空全部 ' + records.length + ' 条阅读记录吗？此操作无法恢复。');
    if (!ok) return;
    try {
        clearRecords();
    } catch (error) {
        showToast('清空失败，请重试');
        return;
    }
    renderProfile();
    renderStats();
    showToast('已清空全部记录');
}

// ---------- 视图切换 ----------

function switchView(view) {
    state.view = view;
    document.querySelectorAll('.view').forEach((section) => {
        section.hidden = section.id !== 'view-' + view;
    });
    document.querySelectorAll('#tabs .tab').forEach((btn) => {
        const on = btn.dataset.view === view;
        btn.classList.toggle('tab-on', on);
        btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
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
}

function init() {
    applyTheme(readTheme());
    renderOptions();
    resetForm();
    renderStats();
    renderProfile();
    bindEvents();
    switchView('record');
}

init();
