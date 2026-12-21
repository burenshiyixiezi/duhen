const { buildXlsx } = require('./xlsx');
const { EXPORT_COLUMNS, buildExportRows } = require('./reading');

function buildRecordsWorkbook(list) {
    return buildXlsx({
        sheetName: '阅读记录',
        columns: EXPORT_COLUMNS,
        rows: buildExportRows(list),
    });
}

// 把筛选结果写成 .xlsx 并调用微信文档预览（可转发、保存），返回 Promise
function exportRecordsToExcel(list, fileBaseName) {
    return new Promise((resolve, reject) => {
        let bytes;
        try {
            bytes = buildRecordsWorkbook(list);
        } catch (error) {
            reject(new Error((error && error.message) || '生成表格失败'));
            return;
        }
        const base = String(fileBaseName || 'reading-records').replace(/[^a-zA-Z0-9_-]/g, '') || 'reading-records';
        const fileName = base + '.xlsx';
        const filePath = wx.env.USER_DATA_PATH + '/' + fileName;
        const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
        wx.getFileSystemManager().writeFile({
            filePath: filePath,
            data: buffer,
            success() {
                wx.openDocument({
                    filePath: filePath,
                    fileType: 'xlsx',
                    showMenu: true,
                    success() {
                        resolve({ filePath: filePath, fileName: fileName });
                    },
                    fail(err) {
                        reject(new Error((err && err.errMsg) || '打开表格失败'));
                    },
                });
            },
            fail(err) {
                reject(new Error((err && err.errMsg) || '写入表格文件失败'));
            },
        });
    });
}

module.exports = { buildRecordsWorkbook, exportRecordsToExcel };
