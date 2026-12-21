// 日期区间工具：日 / 周 / 月 / 年
// 参考实现来自 miniprogram/utils/date.js，改成浏览器可用的 ES Module。
// 你可以删掉函数体，按 tests.html 的断言自己重写。

export const WEEKDAY_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export const PERIODS = [
    { key: 'day', label: '日', unit: '日' },
    { key: 'week', label: '周', unit: '周' },
    { key: 'month', label: '月', unit: '月' },
    { key: 'year', label: '年度', unit: '年' },
];

function pad2(value) {
    return value < 10 ? '0' + value : '' + value;
}

export function formatDate(date) {
    return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
}

export function isValidDateString(text) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(text || ''))) {
        return false;
    }
    const parts = String(text).split('-');
    const date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return formatDate(date) === text;
}

export function parseDate(text) {
    if (!isValidDateString(text)) {
        return new Date();
    }
    const parts = String(text).split('-');
    return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
}

export function todayString() {
    return formatDate(new Date());
}

export function addDays(date, days) {
    const next = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    next.setDate(next.getDate() + days);
    return next;
}

function lastDayOfMonth(year, monthIndex) {
    return new Date(year, monthIndex + 1, 0).getDate();
}

function startOfWeek(date) {
    const weekday = date.getDay();
    return addDays(date, -((weekday + 6) % 7));
}

function weekRangeLabel(start, end) {
    const sy = start.getFullYear();
    const sm = start.getMonth() + 1;
    const sd = start.getDate();
    const ey = end.getFullYear();
    const em = end.getMonth() + 1;
    const ed = end.getDate();
    if (sy !== ey) {
        return sy + '年' + sm + '月' + sd + '日 - ' + ey + '年' + em + '月' + ed + '日';
    }
    if (sm !== em) {
        return sy + '年' + sm + '月' + sd + '日 - ' + em + '月' + ed + '日';
    }
    return sy + '年' + sm + '月' + sd + '日 - ' + ed + '日';
}

// 根据周期与锚点日期计算闭区间 [start, end]（YYYY-MM-DD）与展示文案
// period: 'day' | 'week' | 'month' | 'year'；anchorStr: 'YYYY-MM-DD'（缺省为今天）
export function getRange(period, anchorStr) {
    const anchor = parseDate(anchorStr || todayString());
    const year = anchor.getFullYear();
    const monthIndex = anchor.getMonth();
    const month = monthIndex + 1;
    const day = anchor.getDate();

    if (period === 'week') {
        const start = startOfWeek(anchor);
        const end = addDays(start, 6);
        return {
            period: 'week',
            start: formatDate(start),
            end: formatDate(end),
            label: weekRangeLabel(start, end),
            shortLabel: start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear()
                ? (start.getMonth() + 1) + '月' + start.getDate() + '日-' + end.getDate() + '日'
                : (start.getMonth() + 1) + '月' + start.getDate() + '日-' + (end.getMonth() + 1) + '月' + end.getDate() + '日',
            fileKey: formatDate(start) + '_' + formatDate(end),
        };
    }
    if (period === 'month') {
        const start = new Date(year, monthIndex, 1);
        const end = new Date(year, monthIndex, lastDayOfMonth(year, monthIndex));
        return {
            period: 'month',
            start: formatDate(start),
            end: formatDate(end),
            label: year + '年' + month + '月',
            shortLabel: year + '-' + pad2(month),
            fileKey: year + '-' + pad2(month),
        };
    }
    if (period === 'year') {
        return {
            period: 'year',
            start: year + '-01-01',
            end: year + '-12-31',
            label: year + '年',
            shortLabel: '' + year,
            fileKey: '' + year,
        };
    }
    return {
        period: 'day',
        start: formatDate(anchor),
        end: formatDate(anchor),
        label: year + '年' + month + '月' + day + '日 ' + WEEKDAY_NAMES[anchor.getDay()],
        shortLabel: formatDate(anchor),
        fileKey: formatDate(anchor),
    };
}

// 按周期前后翻页：delta 为正向后、为负向前，返回新的锚点日期
export function shiftAnchor(period, anchorStr, delta) {
    const anchor = parseDate(anchorStr || todayString());
    if (period === 'week') {
        return formatDate(addDays(anchor, 7 * delta));
    }
    if (period === 'month') {
        const total = anchor.getFullYear() * 12 + anchor.getMonth() + delta;
        const year = Math.floor(total / 12);
        const monthIndex = ((total % 12) + 12) % 12;
        const day = Math.min(anchor.getDate(), lastDayOfMonth(year, monthIndex));
        return formatDate(new Date(year, monthIndex, day));
    }
    if (period === 'year') {
        const year = anchor.getFullYear() + delta;
        const day = Math.min(anchor.getDate(), lastDayOfMonth(year, anchor.getMonth()));
        return formatDate(new Date(year, anchor.getMonth(), day));
    }
    return formatDate(addDays(anchor, delta));
}

export function withinRange(dateStr, start, end) {
    return dateStr >= start && dateStr <= end;
}

export function formatDisplayDate(dateStr) {
    if (!isValidDateString(dateStr)) {
        return '';
    }
    const date = parseDate(dateStr);
    return date.getMonth() + 1 + '月' + date.getDate() + '日';
}
