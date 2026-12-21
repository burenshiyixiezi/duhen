// 阅读记录的本地存储实现：数据只保存在当前设备的微信本地存储中，不联网、不需要登录。
// 读写接口与云端版保持一致（list / create / update / remove），页面代码无需感知存储方式。

const STORAGE_KEY = 'duhen.records.v1';

const COLUMNS = [
    'id',
    'owner_name',
    'book_title',
    'book_type',
    'orientation',
    'progress',
    'rating',
    'comment',
    'read_date',
    'created_at',
];

const WRITABLE_FIELDS = ['book_title', 'book_type', 'orientation', 'progress', 'rating', 'comment', 'read_date', 'owner_name'];

function normalizeRow(row) {
    const source = row || {};
    return {
        id: source.id,
        owner_name: source.owner_name || '',
        book_title: source.book_title || '',
        book_type: source.book_type || '',
        orientation: source.orientation || '',
        progress: source.progress || '',
        rating: source.rating || '',
        comment: source.comment || '',
        read_date: typeof source.read_date === 'string' ? source.read_date.slice(0, 10) : '',
        created_at: source.created_at || '',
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
    return row;
}

function readAll() {
    let raw;
    try {
        raw = wx.getStorageSync(STORAGE_KEY);
    } catch (error) {
        return [];
    }
    if (!Array.isArray(raw)) {
        return [];
    }
    return raw.filter((item) => item && typeof item === 'object').map(normalizeRow);
}

function writeAll(rows) {
    wx.setStorageSync(STORAGE_KEY, rows);
}

function sortRows(rows) {
    return rows.slice().sort((a, b) => {
        if (a.read_date !== b.read_date) {
            return a.read_date < b.read_date ? 1 : -1;
        }
        return Number(b.id) - Number(a.id);
    });
}

async function list() {
    try {
        return { data: sortRows(readAll()), error: null };
    } catch (error) {
        return { data: null, error: { message: '读取记录失败，请重试' } };
    }
}

async function create(payload) {
    const fields = pickFields(payload);
    if (!fields.book_title) {
        return { data: null, error: { message: '请先填写书名' } };
    }
    try {
        const rows = readAll();
        let maxId = 0;
        rows.forEach((row) => {
            const value = Number(row.id);
            if (isFinite(value) && value > maxId) {
                maxId = value;
            }
        });
        const now = new Date().toISOString();
        const record = Object.assign(
            {
                id: maxId + 1,
                owner_name: '',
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
        writeAll(rows);
        return { data: normalizeRow(record), error: null };
    } catch (error) {
        return { data: null, error: { message: '保存失败，请重试' } };
    }
}

async function update(id, payload) {
    try {
        const rows = readAll();
        const index = rows.findIndex((row) => String(row.id) === String(id));
        if (index === -1) {
            return { data: null, error: { message: '这条记录不存在了' } };
        }
        const patch = pickFields(payload);
        patch.updated_at = new Date().toISOString();
        rows[index] = Object.assign({}, rows[index], patch);
        writeAll(rows);
        return { data: normalizeRow(rows[index]), error: null };
    } catch (error) {
        return { data: null, error: { message: '保存失败，请重试' } };
    }
}

async function remove(id) {
    try {
        const rows = readAll();
        const index = rows.findIndex((row) => String(row.id) === String(id));
        if (index === -1) {
            return { data: null, error: { message: '这条记录不存在了' } };
        }
        rows.splice(index, 1);
        writeAll(rows);
        return { data: { id: id }, error: null };
    } catch (error) {
        return { data: null, error: { message: '删除失败，请重试' } };
    }
}

const recordsStore = { list, create, update, remove };

module.exports = { recordsStore, STORAGE_KEY, COLUMNS };
