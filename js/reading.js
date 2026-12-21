// 读书记录的业务规则：选项常量、筛选排序、汇总、导出列
// 参考实现来自 miniprogram/utils/reading.js，改成浏览器可用的 ES Module。
// 你可以删掉函数体，按 tests.html 的断言自己重写。

import { getRange } from './date.js';

export const BOOK_TYPES = ['同人文', '小说'];

export const ORIENTATIONS = [
    { value: 'bg', label: 'BG' },
    { value: 'bl', label: 'BL' },
    { value: 'gl', label: 'GL' },
    { value: 'gb', label: 'GB' },
    { value: '无cp', label: '无CP' },
];

export const ORIENTATION_LABELS = {
    bg: 'BG',
    bl: 'BL',
    gl: 'GL',
    gb: 'GB',
    '无cp': '无CP',
};

export const PROGRESS_OPTIONS = ['完结读完', '完结弃文', '连载追更', '连载弃文'];

export const RATING_OPTIONS = ['神文', '推荐', '一般', '差评', '极差'];

export const PROGRESS_TONES = {
    完结读完: 'done',
    完结弃文: 'quit',
    连载追更: 'follow',
    连载弃文: 'drop',
};

export const RATING_TONES = {
    神文: 'god',
    推荐: 'good',
    一般: 'plain',
    差评: 'bad',
    极差: 'worst',
};

export const RATING_CHOICES = RATING_OPTIONS.map((value) => ({
    value: value,
    label: value,
    tone: RATING_TONES[value],
}));

export const COMMENT_MAX_LENGTH = 1000;
export const TITLE_MAX_LENGTH = 60;

export const PROGRESS_FILTERS = [{ value: 'all', label: '全部状态' }].concat(
    PROGRESS_OPTIONS.map((item) => ({ value: item, label: item }))
);

// 给一条记录补齐展示用字段（展示文案与色调）
export function decorateRecord(record) {
    const row = record || {};
    return {
        id: row.id,
        book_title: row.book_title || '',
        book_type: row.book_type || '',
        orientation: row.orientation || '',
        orientationLabel: ORIENTATION_LABELS[row.orientation] || row.orientation || '',
        progress: row.progress || '',
        progressTone: PROGRESS_TONES[row.progress] || 'plain',
        rating: row.rating || '',
        ratingTone: RATING_TONES[row.rating] || 'plain',
        comment: row.comment || '',
        read_date: row.read_date || '',
        created_at: row.created_at || '',
    };
}

// 按时间范围 + 状态筛选，按记录日期倒序（同日按 id 倒序）
// 返回 { range, list }，不修改传入数组
export function filterRecords(records, period, anchorStr, progressFilter) {
    const range = getRange(period, anchorStr);
    const wantedProgress = progressFilter && progressFilter !== 'all' ? progressFilter : '';
    const list = (records || [])
        .filter((item) => {
            if (!item || !item.read_date) return false;
            if (item.read_date < range.start || item.read_date > range.end) return false;
            if (wantedProgress && item.progress !== wantedProgress) return false;
            return true;
        })
        .sort((a, b) => {
            if (a.read_date !== b.read_date) return a.read_date < b.read_date ? 1 : -1;
            const na = Number(a.id);
            const nb = Number(b.id);
            if (isFinite(na) && isFinite(nb) && na !== nb) return nb - na;
            const sa = String(a.id);
            const sb = String(b.id);
            return sa < sb ? 1 : sa > sb ? -1 : 0;
        });
    return { range, list };
}

// 统计：总数、已读完、追更中、已弃（含完结弃文与连载弃文）
export function summarize(list) {
    let finished = 0;
    let following = 0;
    let abandoned = 0;
    (list || []).forEach((item) => {
        if (item.progress === '完结读完') finished += 1;
        else if (item.progress === '连载追更') following += 1;
        else abandoned += 1;
    });
    return { total: (list || []).length, finished, following, abandoned };
}

// 导出表格的列定义（同时用于 xlsx 生成）
export const EXPORT_COLUMNS = [
    { header: '序号', width: 7, wrap: false },
    { header: '书名', width: 30, wrap: true },
    { header: '类型', width: 10, wrap: false },
    { header: '性向', width: 8, wrap: false },
    { header: '进度', width: 14, wrap: false },
    { header: '评价', width: 10, wrap: false },
    { header: '有话要说', width: 52, wrap: true },
    { header: '记录日期', width: 14, wrap: false },
];

// 把筛选后的记录转成二维表（首行不是表头，序号从 1 开始）
export function buildExportRows(list) {
    return (list || []).map((item, index) => [
        index + 1,
        item.book_title || '',
        item.book_type || '',
        item.orientationLabel || ORIENTATION_LABELS[item.orientation] || item.orientation || '',
        item.progress || '',
        item.rating || '',
        item.comment || '',
        item.read_date || '',
    ]);
}
