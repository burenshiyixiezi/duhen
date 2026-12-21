// 导出 Excel：把筛选结果生成 .xlsx 并触发浏览器下载

import { buildXlsx } from './xlsx.js';
import { EXPORT_COLUMNS, buildExportRows } from './reading.js';

export function buildRecordsWorkbook(list) {
    return buildXlsx({
        sheetName: '阅读记录',
        columns: EXPORT_COLUMNS,
        rows: buildExportRows(list),
    });
}

export function safeFileBase(name) {
    return String(name || 'reading-records').replace(/[^a-zA-Z0-9_-]/g, '') || 'reading-records';
}

// 生成 xlsx 字节（Uint8Array），测试与下载共用
export function exportRecordsBytes(list) {
    return buildRecordsWorkbook(list);
}

// 生成并下载，返回文件名
export function downloadRecordsXlsx(list, fileBaseName) {
    const bytes = buildRecordsWorkbook(list);
    const blob = new Blob([bytes], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const fileName = safeFileBase(fileBaseName) + '.xlsx';
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    return fileName;
}
