// 浏览器本地存储：阅读记录与个人资料都存在 localStorage 里，不联网、不需要账号。
// 数据结构与小程序本地版保持一致，方便两边互换。

export const RECORDS_KEY = 'duhen.records.v1';
export const PROFILE_KEY = 'duhen.profile.v1';

const WRITABLE_FIELDS = ['book_title', 'book_type', 'orientation', 'progress', 'rating', 'comment', 'read_date'];

function readJson(key, fallback) {
    try {
        const raw = window.localStorage.getItem(key);
        if (!raw) return fallback;
        return JSON.parse(raw);
    } catch (error) {
        return fallback;
    }
}

function writeJson(key, value) {
    window.localStorage.setItem(key, JSON.stringify(value));
}

function normalizeRecord(row) {
    const source = row || {};
    return {
        id: source.id,
        book_title: source.book_title || '',
        book_type: source.book_type || '',
        orientation: source.orientation || '',
        progress: source.progress || '',
        rating: source.rating || '',
        comment: source.comment || '',
        read_date: typeof source.read_date === 'string' ? source.read_date.slice(0, 10) : '',
        created_at: source.created_at || '',
        updated_at: source.updated_at || '',
    };
}

function pickFields(payload) {
    const source = payload || {};
    const row = {};
    WRITABLE_FIELDS.forEach((field) => {
        if (Object.prototype.hasOwnProperty.call(source, field) && source[field] !== undefined) {
            row[field] = source[field];
        }
    });
    if (typeof row.book_title === 'string') row.book_title = row.book_title.trim();
    if (typeof row.comment === 'string') row.comment = row.comment.slice(0, 1000);
    return row;
}

// 记录日期倒序、同日按 id 倒序；id 不是数字时（仓库里手写的笔记）按字符串倒序
export function sortRecords(rows) {
    return rows.slice().sort((a, b) => {
        if (a.read_date !== b.read_date) {
            return a.read_date < b.read_date ? 1 : -1;
        }
        const na = Number(a.id);
        const nb = Number(b.id);
        if (isFinite(na) && isFinite(nb) && na !== nb) return nb - na;
        const sa = String(a.id);
        const sb = String(b.id);
        return sa < sb ? 1 : sa > sb ? -1 : 0;
    });
}

// 读取全部记录，按记录日期倒序、同日按 id 倒序
export function loadRecords() {
    const raw = readJson(RECORDS_KEY, []);
    if (!Array.isArray(raw)) return [];
    return sortRecords(raw.filter((item) => item && typeof item === 'object').map(normalizeRecord));
}

export function createRecord(payload) {
    const fields = pickFields(payload);
    if (!fields.book_title) {
        throw new Error('请先填写书名');
    }
    const rows = loadRecords();
    let maxId = 0;
    rows.forEach((row) => {
        const value = Number(row.id);
        if (isFinite(value) && value > maxId) maxId = value;
    });
    const now = new Date().toISOString();
    const record = Object.assign(
        {
            id: maxId + 1,
            book_title: '',
            book_type: '',
            orientation: '',
            progress: '',
            rating: '',
            comment: '',
            read_date: '',
            created_at: now,
            updated_at: now,
        },
        fields
    );
    rows.push(record);
    writeJson(RECORDS_KEY, rows);
    return normalizeRecord(record);
}

export function updateRecord(id, payload) {
    const rows = loadRecords();
    const index = rows.findIndex((row) => String(row.id) === String(id));
    if (index === -1) {
        throw new Error('这条记录不存在了');
    }
    const patch = pickFields(payload);
    if (patch.book_title !== undefined && !patch.book_title) {
        throw new Error('请先填写书名');
    }
    patch.updated_at = new Date().toISOString();
    rows[index] = Object.assign({}, rows[index], patch);
    writeJson(RECORDS_KEY, rows);
    return normalizeRecord(rows[index]);
}

export function deleteRecord(id) {
    const rows = loadRecords();
    const next = rows.filter((row) => String(row.id) !== String(id));
    if (next.length === rows.length) {
        throw new Error('这条记录不存在了');
    }
    writeJson(RECORDS_KEY, next);
    return { id: id };
}

// ---------- 个人资料 ----------

export function getProfile() {
    const raw = readJson(PROFILE_KEY, null);
    if (!raw || typeof raw !== 'object') {
        return { nickname: '', avatar: '' };
    }
    return {
        nickname: typeof raw.nickname === 'string' ? raw.nickname : '',
        avatar: typeof raw.avatar === 'string' ? raw.avatar : '',
    };
}

// 传入 nickname 才更新昵称；传入 avatar 才更新头像；不会互相覆盖
export function saveProfile(patch) {
    const input = patch || {};
    const hasNickname = typeof input.nickname === 'string';
    const nickname = hasNickname ? input.nickname.trim() : '';
    if (nickname.length > 30) {
        throw new Error('昵称最多 30 个字');
    }
    const current = getProfile();
    const next = {
        nickname: hasNickname ? nickname : current.nickname,
        avatar: typeof input.avatar === 'string' && input.avatar ? input.avatar : current.avatar,
    };
    writeJson(PROFILE_KEY, next);
    return next;
}

// 清空阅读记录（保留个人资料）
export function clearRecords() {
    window.localStorage.removeItem(RECORDS_KEY);
}
