// 读痕 · 仓库模式（Obsidian 风格）
//
// 把每条读书记录写成用户所选本地文件夹里的一个 Markdown 文件：
//   - 文件名：`记录日期 书名.md`
//   - 开头 `---` 之间是 YAML 属性（书名、类型、性向、进度、评价、记录日期……）
//   - 正文就是「有话要说」
// 这样文件夹可以直接用 Obsidian 打开、用 Git 管理、用网盘同步。
//
// 依赖浏览器的 File System Access API（桌面版 Chrome / Edge），
// 选过的文件夹句柄存在 IndexedDB 里，下次打开页面可以一键重新授权。
// 本文件不依赖其它模块，方便单独测试。

export const VAULT_DIR_NAME = '读痕';
export const GUIDE_FILE_NAME = '使用说明.md';

// 写进 frontmatter 的字段（顺序固定）
export const NOTE_FIELDS = [
    'id',
    'book_title',
    'book_type',
    'orientation',
    'progress',
    'rating',
    'read_date',
    'created_at',
    'updated_at',
];

// ---------- 能力检测 ----------

export function supportsVault() {
    return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
}

// ---------- 文件名 ----------

// 去掉文件名里不能用的字符，限制长度；书名可能带冒号、斜杠、引号等
export function sanitizeFileName(title) {
    let name = String(title == null ? '' : title)
        .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/^\.+|\.+$/g, '');
    const chars = Array.from(name);
    if (chars.length > 60) name = chars.slice(0, 60).join('').trim();
    return name || '未命名';
}

export function datePrefix(record) {
    const date = record && typeof record.read_date === 'string' ? record.read_date.slice(0, 10) : '';
    return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '未定日期';
}

export function baseFileName(record) {
    return datePrefix(record) + ' ' + sanitizeFileName(record && record.book_title);
}

// ---------- Markdown + YAML frontmatter ----------

function quoteYaml(value) {
    return JSON.stringify(String(value == null ? '' : value));
}

// 只解析读痕会写出的单行标量：双引号（JSON 兼容）、单引号、或裸值
function readYamlScalar(raw) {
    const text = String(raw == null ? '' : raw).trim();
    if (!text) return '';
    if (text[0] === '"') {
        try {
            return String(JSON.parse(text));
        } catch (error) {
            return text.replace(/^"+|"+$/g, '');
        }
    }
    if (text[0] === "'") {
        if (text.length >= 2 && text[text.length - 1] === "'") {
            return text.slice(1, -1).replace(/''/g, "'");
        }
        return text.slice(1);
    }
    if (text === 'null' || text === '~') return '';
    return text;
}

export function splitFrontmatter(text) {
    const source = String(text == null ? '' : text).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    if (source.slice(0, 4) !== '---\n') return null;
    const lines = source.slice(4).split('\n');
    for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i].trim();
        if (line === '---' || line === '...') {
            return { yamlLines: lines.slice(0, i), body: lines.slice(i + 1).join('\n') };
        }
    }
    return null;
}

// 解析一个 .md：已知字段进 fields；其它 frontmatter 行原样放进 extra（编辑时保留，不弄丢用户在 Obsidian 里加的属性）
// tags 由读痕自己生成，旧值不保留
export function parseNote(text) {
    const parts = splitFrontmatter(text);
    if (!parts) return null;
    const fields = {};
    const extra = [];
    let inTags = false;
    parts.yamlLines.forEach((line) => {
        const match = /^([A-Za-z_][A-Za-z0-9_]*)[ \t]*:[ \t]*(.*)$/.exec(line);
        if (match) {
            const key = match[1];
            inTags = key === 'tags';
            if (inTags) return;
            if (NOTE_FIELDS.indexOf(key) >= 0) {
                fields[key] = readYamlScalar(match[2]);
            } else {
                extra.push(line);
            }
            return;
        }
        // tags 的块状列表（  - 读痕）一起跳过
        if (inTags && (line.trim() === '' || /^[ \t]/.test(line) || /^-/.test(line))) return;
        inTags = false;
        extra.push(line);
    });
    let body = parts.body;
    if (body[0] === '\n') body = body.slice(1);
    return { fields, body: body.replace(/\s+$/, ''), extra };
}

// 根据记录生成 Obsidian 标签：读痕 + 类型 + 性向 + 进度 + 评价
export function buildTags(record) {
    const row = record || {};
    const values = ['读痕', row.book_type, row.orientation, row.progress, row.rating];
    const tags = [];
    values.forEach((value) => {
        const tag = String(value == null ? '' : value)
            .trim()
            .replace(/[^\p{L}\p{N}_/-]+/gu, '-')
            .replace(/^-+|-+$/g, '');
        if (tag && tags.indexOf(tag) < 0) tags.push(tag);
    });
    return tags;
}

// 生成一个 .md 文件的完整内容；extraLines 是原文件里保留下来的其它属性行
export function buildNote(record, extraLines) {
    const row = record || {};
    const lines = ['---'];
    NOTE_FIELDS.forEach((key) => {
        lines.push(key + ': ' + quoteYaml(row[key] == null ? '' : row[key]));
    });
    lines.push('tags: [' + buildTags(row).join(', ') + ']');
    (extraLines || []).forEach((line) => {
        if (String(line).trim()) lines.push(String(line));
    });
    lines.push('---');
    const body = String(row.comment == null ? '' : row.comment).replace(/\r\n?/g, '\n').replace(/\s+$/, '');
    return lines.join('\n') + '\n' + (body ? '\n' + body + '\n' : '');
}

export function isRecordNote(fields) {
    if (!fields || typeof fields !== 'object') return false;
    if (!String(fields.book_title || '').trim()) return false;
    return /^\d{4}-\d{2}-\d{2}/.test(String(fields.read_date || '').trim());
}

// 把解析结果变成记录对象；没有 id 的笔记（在 Obsidian 里手写的）用文件名当临时 id
export function recordFromNote(fileName, note) {
    if (!note || !isRecordNote(note.fields)) return null;
    const fields = note.fields;
    const rawId = String(fields.id == null ? '' : fields.id).trim();
    const id = /^\d+$/.test(rawId) ? Number(rawId) : 'file:' + fileName;
    return {
        id: id,
        book_title: String(fields.book_title || '').trim(),
        book_type: String(fields.book_type || '').trim(),
        orientation: String(fields.orientation || '').trim(),
        progress: String(fields.progress || '').trim(),
        rating: String(fields.rating || '').trim(),
        comment: note.body || '',
        read_date: String(fields.read_date || '').slice(0, 10),
        created_at: String(fields.created_at || ''),
        updated_at: String(fields.updated_at || ''),
    };
}

function maxNumericId(records) {
    let max = 0;
    (records || []).forEach((row) => {
        const value = Number(row && row.id);
        if (isFinite(value) && value > max) max = Math.floor(value);
    });
    return max;
}

// 写进仓库的说明文件，方便在 Obsidian 里直接看懂字段
export function buildGuide() {
    return [
        '# 读痕 · 仓库使用说明',
        '',
        '这个文件夹由「读痕」创建，用来保存读书记录。每条记录是一个 Markdown 文件，可以直接用 Obsidian、Typora 或任何文本编辑器打开。',
        '',
        '## 文件长什么样',
        '',
        '文件名是「记录日期 书名.md」，例如 `2026-12-21 红楼梦.md`。文件开头两个 `---` 之间是 YAML 属性，正文是「有话要说」：',
        '',
        '```markdown',
        '---',
        'id: "1"',
        'book_title: "红楼梦"',
        'book_type: "小说"',
        'orientation: "无cp"',
        'progress: "完结读完"',
        'rating: "神文"',
        'read_date: "2026-12-21"',
        'tags: [读痕, 小说, 无cp, 完结读完, 神文]',
        '---',
        '',
        '重读了一遍，还是最爱大观园里那些细碎日常。',
        '```',
        '',
        '## 字段说明',
        '',
        '| 字段 | 含义 | 可选值 |',
        '| --- | --- | --- |',
        '| book_title | 书名 | 文字 |',
        '| book_type | 类型 | 同人文 / 小说 |',
        '| orientation | 性向 | bg / bl / gl / gb / 无cp |',
        '| progress | 进度 | 完结读完 / 完结弃文 / 连载追更 / 连载弃文 |',
        '| rating | 评价 | 神文 / 推荐 / 一般 / 差评 / 极差 |',
        '| read_date | 记录日期 | YYYY-MM-DD |',
        '| tags | 标签（自动生成） | — |',
        '',
        '## 在 Obsidian 里用',
        '',
        '- 在 Obsidian 里把包含本文件夹的目录「打开文件夹作为仓库」，就能看到所有读书记录；',
        '- 在属性面板里可以直接改字段，正文可以直接写读后感；',
        '- 改完回到读痕网页点一下「刷新」；在 Obsidian 里新建一个带上面属性的笔记，也会被读痕读进来；',
        '- 本说明文件没有这些属性，不会被当成读书记录。',
        '',
        '## 注意',
        '',
        '- 每条记录需要 `book_title` 和 `read_date` 才会被读痕识别；',
        '- 在读痕里删除记录，等于删除对应的 Markdown 文件，请谨慎操作。',
        '',
    ].join('\n');
}

// ---------- 文件读写辅助 ----------

async function writeFileText(dir, name, text) {
    const handle = await dir.getFileHandle(name, { create: true });
    const writable = await handle.createWritable();
    await writable.write(text);
    await writable.close();
}

// ---------- 仓库 ----------

class Vault {
    constructor(handle) {
        this.handle = handle;
        this.name = (handle && handle.name) || '我的仓库';
        // 如果用户直接选了名叫「读痕」的文件夹，就不再套一层
        this.dirName = this.name === VAULT_DIR_NAME ? '' : VAULT_DIR_NAME;
        this.dir = null;
        this.index = new Map(); // String(id) -> { fileName, extra }
    }

    get displayPath() {
        return this.dirName ? this.name + ' / ' + this.dirName : this.name;
    }

    async open() {
        this.dir = this.dirName
            ? await this.handle.getDirectoryHandle(this.dirName, { create: true })
            : this.handle;
        await this.ensureGuide();
        return this;
    }

    async ensureGuide() {
        try {
            if (await this.exists(GUIDE_FILE_NAME)) return;
            await writeFileText(this.dir, GUIDE_FILE_NAME, buildGuide());
        } catch (error) {
            // 说明文件写不进去不影响正常使用
        }
    }

    async exists(name) {
        try {
            await this.dir.getFileHandle(name);
            return true;
        } catch (error) {
            return false;
        }
    }

    // 找一个不冲突的文件名；keepName 是当前记录自己的文件名，不算冲突
    async freeName(base, keepName) {
        const keep = keepName || '';
        let candidate = base + '.md';
        for (let i = 2; i <= 999; i += 1) {
            if (candidate === keep || !(await this.exists(candidate))) return candidate;
            candidate = base + ' (' + i + ').md';
        }
        return base + ' (' + Date.now() + ').md';
    }

    // 扫描仓库文件夹里的所有 .md，返回记录数组（未排序）
    async list() {
        const records = [];
        const index = new Map();
        for await (const entry of this.dir.values()) {
            if (!entry || entry.kind !== 'file' || !/\.md$/i.test(entry.name || '')) continue;
            let text = '';
            try {
                const file = await entry.getFile();
                text = await file.text();
            } catch (error) {
                continue;
            }
            const note = parseNote(text);
            const record = recordFromNote(entry.name, note);
            if (!record) continue;
            records.push(record);
            const key = String(record.id);
            // 两个文件写了同一个 id 时，后扫到的用文件名区分，避免互相覆盖
            if (index.has(key)) record.id = 'file:' + entry.name;
            index.set(String(record.id), { fileName: entry.name, extra: note.extra || [] });
        }
        this.index = index;
        return records;
    }

    async create(fields) {
        const existing = await this.list();
        const now = new Date().toISOString();
        const source = fields || {};
        const record = {
            id: maxNumericId(existing) + 1,
            book_title: String(source.book_title || '').trim(),
            book_type: String(source.book_type || ''),
            orientation: String(source.orientation || ''),
            progress: String(source.progress || ''),
            rating: String(source.rating || ''),
            comment: String(source.comment || '').slice(0, 1000),
            read_date: String(source.read_date || '').slice(0, 10),
            created_at: now,
            updated_at: now,
        };
        if (!record.book_title) throw new Error('请先填写书名');
        const fileName = await this.freeName(baseFileName(record));
        await writeFileText(this.dir, fileName, buildNote(record));
        this.index.set(String(record.id), { fileName: fileName, extra: [] });
        return record;
    }

    async update(id, patch) {
        const records = await this.list();
        const current = records.find((row) => String(row.id) === String(id));
        if (!current) throw new Error('这条记录不存在了');
        const entry = this.index.get(String(id));
        const source = patch || {};
        if (source.book_title !== undefined && !String(source.book_title).trim()) {
            throw new Error('请先填写书名');
        }
        const next = Object.assign({}, current, source);
        // 在 Obsidian 里手写的笔记没有数字 id，第一次编辑时补一个
        if (!/^\d+$/.test(String(next.id))) {
            next.id = maxNumericId(records) + 1;
            this.index.delete(String(current.id));
        }
        next.book_title = String(next.book_title || '').trim();
        next.comment = String(next.comment || '').slice(0, 1000);
        next.read_date = String(next.read_date || '').slice(0, 10);
        next.updated_at = new Date().toISOString();

        const targetName = await this.freeName(baseFileName(next), entry.fileName);
        // 先写新文件，成功后再删旧文件（书名或日期改了会改名）
        await writeFileText(this.dir, targetName, buildNote(next, entry.extra));
        if (targetName !== entry.fileName) {
            try {
                await this.dir.removeEntry(entry.fileName);
            } catch (error) {
                // 旧文件删不掉就留着，不阻断这次保存
            }
        }
        this.index.set(String(next.id), { fileName: targetName, extra: entry.extra });
        return next;
    }

    async remove(id) {
        const records = await this.list();
        if (!records.some((row) => String(row.id) === String(id))) {
            throw new Error('这条记录不存在了');
        }
        const entry = this.index.get(String(id));
        await this.dir.removeEntry(entry.fileName);
        this.index.delete(String(id));
        return { id: id };
    }

    // 只删除读痕识别出来的记录文件，不动说明文件和用户自己放的其他笔记
    async clear() {
        await this.list();
        const names = [];
        this.index.forEach((entry) => {
            if (names.indexOf(entry.fileName) < 0) names.push(entry.fileName);
        });
        for (const name of names) {
            try {
                await this.dir.removeEntry(name);
            } catch (error) {
                // 已经不存在了
            }
        }
        this.index = new Map();
        return names.length;
    }

    // 把浏览器本地（localStorage）里的记录导入仓库；书名 + 日期相同的视为重复
    async importRecords(rows) {
        const existing = await this.list();
        const seen = new Set(existing.map((row) => row.book_title + '\u0000' + row.read_date));
        let nextId = maxNumericId(existing) + 1;
        let imported = 0;
        let skipped = 0;
        const list = Array.isArray(rows) ? rows : [];
        for (const item of list) {
            const source = item || {};
            const now = new Date().toISOString();
            const record = {
                id: nextId,
                book_title: String(source.book_title || '').trim(),
                book_type: String(source.book_type || ''),
                orientation: String(source.orientation || ''),
                progress: String(source.progress || ''),
                rating: String(source.rating || ''),
                comment: String(source.comment || '').slice(0, 1000),
                read_date: String(source.read_date || '').slice(0, 10),
                created_at: String(source.created_at || now),
                updated_at: now,
            };
            if (!record.book_title || !/^\d{4}-\d{2}-\d{2}$/.test(record.read_date)) {
                skipped += 1;
                continue;
            }
            const key = record.book_title + '\u0000' + record.read_date;
            if (seen.has(key)) {
                skipped += 1;
                continue;
            }
            const fileName = await this.freeName(baseFileName(record));
            await writeFileText(this.dir, fileName, buildNote(record));
            this.index.set(String(record.id), { fileName: fileName, extra: [] });
            seen.add(key);
            nextId += 1;
            imported += 1;
        }
        return { imported: imported, skipped: skipped };
    }
}

export function createVault(handle) {
    return new Vault(handle);
}

// ---------- 授权 ----------

// request=false 只查询；request=true 申请授权（必须在用户点击里调用）
export async function vaultPermission(handle, request) {
    try {
        if (!handle) return 'denied';
        const fn = request ? handle.requestPermission : handle.queryPermission;
        if (typeof fn !== 'function') return 'granted';
        const value = await fn.call(handle, { mode: 'readwrite' });
        return value || 'denied';
    } catch (error) {
        return 'denied';
    }
}

// ---------- 记住选过的文件夹（IndexedDB 存句柄） ----------

const DB_NAME = 'duhen.vault.v1';
const STORE_NAME = 'handles';
const HANDLE_KEY = 'current';

function openDb() {
    return new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined') {
            reject(new Error('当前环境不支持 IndexedDB'));
            return;
        }
        let request;
        try {
            request = indexedDB.open(DB_NAME, 1);
        } catch (error) {
            reject(error);
            return;
        }
        request.onupgradeneeded = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error('IndexedDB 打开失败'));
        request.onblocked = () => reject(new Error('IndexedDB 被占用'));
    });
}

function withStore(mode, action) {
    return openDb().then((db) => new Promise((resolve, reject) => {
        let tx;
        try {
            tx = db.transaction(STORE_NAME, mode);
        } catch (error) {
            db.close();
            reject(error);
            return;
        }
        let result;
        tx.oncomplete = () => {
            db.close();
            resolve(result);
        };
        tx.onerror = () => {
            db.close();
            reject(tx.error || new Error('IndexedDB 读写失败'));
        };
        tx.onabort = () => {
            db.close();
            reject(tx.error || new Error('IndexedDB 事务中止'));
        };
        try {
            const request = action(tx.objectStore(STORE_NAME));
            if (request) request.onsuccess = () => { result = request.result; };
        } catch (error) {
            try { tx.abort(); } catch (ignored) { /* 忽略 */ }
            reject(error);
        }
    }));
}

export async function saveVaultHandle(handle) {
    try {
        await withStore('readwrite', (store) => store.put(handle, HANDLE_KEY));
        return true;
    } catch (error) {
        return false;
    }
}

export async function loadVaultHandle() {
    try {
        const value = await withStore('readonly', (store) => store.get(HANDLE_KEY));
        return value || null;
    } catch (error) {
        return null;
    }
}

export async function clearVaultHandle() {
    try {
        await withStore('readwrite', (store) => store.delete(HANDLE_KEY));
        return true;
    } catch (error) {
        return false;
    }
}
