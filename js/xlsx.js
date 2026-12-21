// 轻量 xlsx 生成器：纯 JS 组装 OpenXML + 无压缩 ZIP（stored），不依赖任何第三方库，
// 浏览器、小程序逻辑层与 Node 中均可运行。仅支持单工作表，字符串统一用 inlineStr 写入。

const CRC_TABLE = (function buildCrcTable() {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
        let c = n;
        for (let k = 0; k < 8; k += 1) {
            c = c & 1 ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        }
        table[n] = c >>> 0;
    }
    return table;
})();

function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i += 1) {
        crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
}

function utf8Encode(text) {
    const bytes = [];
    const source = String(text);
    for (let i = 0; i < source.length; i += 1) {
        let code = source.charCodeAt(i);
        if (code >= 0xd800 && code <= 0xdbff && i + 1 < source.length) {
            const next = source.charCodeAt(i + 1);
            if (next >= 0xdc00 && next <= 0xdfff) {
                code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
                i += 1;
            }
        }
        if (code < 0x80) {
            bytes.push(code);
        } else if (code < 0x800) {
            bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
        } else if (code < 0x10000) {
            bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
        } else {
            bytes.push(
                0xf0 | (code >> 18),
                0x80 | ((code >> 12) & 0x3f),
                0x80 | ((code >> 6) & 0x3f),
                0x80 | (code & 0x3f)
            );
        }
    }
    return new Uint8Array(bytes);
}

function escapeXml(text) {
    return String(text === null || text === undefined ? '' : text)
        .replace(/\r\n?/g, '\n')
        .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

function columnName(index) {
    let n = index + 1;
    let name = '';
    while (n > 0) {
        const rem = (n - 1) % 26;
        name = String.fromCharCode(65 + rem) + name;
        n = Math.floor((n - 1) / 26);
    }
    return name;
}

function estimateLines(text, width) {
    const lines = String(text === null || text === undefined ? '' : text).replace(/\r\n?/g, '\n').split('\n');
    let total = 0;
    lines.forEach((line) => {
        let units = 0;
        for (let i = 0; i < line.length; i += 1) {
            units += line.charCodeAt(i) > 0x2e7f ? 2 : 1;
        }
        total += Math.max(1, Math.ceil(units / Math.max(width - 1, 4)));
    });
    return total;
}

function buildStylesXml() {
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        '<fonts count="2">' +
        '<font><sz val="11"/><color rgb="FF24211D"/><name val="微软雅黑"/></font>' +
        '<font><b/><sz val="11"/><color rgb="FF1F3D35"/><name val="微软雅黑"/></font>' +
        '</fonts>' +
        '<fills count="3">' +
        '<fill><patternFill patternType="none"/></fill>' +
        '<fill><patternFill patternType="gray125"/></fill>' +
        '<fill><patternFill patternType="solid"><fgColor rgb="FFE4EEE9"/><bgColor indexed="64"/></patternFill></fill>' +
        '</fills>' +
        '<borders count="2">' +
        '<border><left/><right/><top/><bottom/><diagonal/></border>' +
        '<border><left style="thin"><color rgb="FFD8D2C4"/></left><right style="thin"><color rgb="FFD8D2C4"/></right>' +
        '<top style="thin"><color rgb="FFD8D2C4"/></top><bottom style="thin"><color rgb="FFD8D2C4"/></bottom><diagonal/></border>' +
        '</borders>' +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
        '<cellXfs count="3">' +
        '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1">' +
        '<alignment vertical="center" wrapText="1"/></xf>' +
        '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">' +
        '<alignment horizontal="center" vertical="center"/></xf>' +
        '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1">' +
        '<alignment vertical="top" wrapText="1"/></xf>' +
        '</cellXfs>' +
        '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
        '</styleSheet>'
    );
}

function buildWorksheetXml(columns, rows) {
    const totalCols = columns.length;
    const totalRows = rows.length + 1;
    const colCount = totalCols;
    const lastCol = columnName(colCount - 1);
    let colsXml = '';
    columns.forEach((column, index) => {
        colsXml += '<col min="' + (index + 1) + '" max="' + (index + 1) + '" width="' + (column.width || 12) + '" customWidth="1"/>';
    });

    let headerCells = '';
    columns.forEach((column, index) => {
        headerCells +=
            '<c r="' + columnName(index) + '1" t="inlineStr" s="1"><is><t>' + escapeXml(column.header) + '</t></is></c>';
    });
    let sheetData = '<row r="1" ht="24" customHeight="1">' + headerCells + '</row>';

    rows.forEach((row, rowIndex) => {
        const rowNumber = rowIndex + 2;
        let cells = '';
        let maxLines = 1;
        columns.forEach((column, columnIndex) => {
            const value = row[columnIndex];
            const ref = columnName(columnIndex) + rowNumber;
            const isNumber = typeof value === 'number' && isFinite(value);
            if (isNumber) {
                cells += '<c r="' + ref + '" s="' + (column.wrap ? 2 : 0) + '"><v>' + value + '</v></c>';
            } else {
                const text = value === null || value === undefined ? '' : String(value);
                if (text === '') {
                    cells += '<c r="' + ref + '" s="' + (column.wrap ? 2 : 0) + '"/>';
                } else {
                    cells +=
                        '<c r="' + ref + '" t="inlineStr" s="' + (column.wrap ? 2 : 0) + '"><is><t xml:space="preserve">' +
                        escapeXml(text) + '</t></is></c>';
                }
                if (column.wrap) {
                    maxLines = Math.max(maxLines, estimateLines(text, column.width || 12));
                }
            }
        });
        const height = Math.min(409, Math.max(22, maxLines * 17 + 6));
        sheetData += '<row r="' + rowNumber + '" ht="' + height + '" customHeight="1">' + cells + '</row>';
    });

    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        '<dimension ref="A1:' + lastCol + totalRows + '"/>' +
        '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
        '<sheetFormatPr defaultRowHeight="20"/>' +
        '<cols>' + colsXml + '</cols>' +
        '<sheetData>' + sheetData + '</sheetData>' +
        '<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>' +
        '</worksheet>'
    );
}

function buildZip(files) {
    const now = new Date();
    const dosTime = ((now.getHours() & 0x1f) << 11) | ((now.getMinutes() & 0x3f) << 5) | ((Math.floor(now.getSeconds() / 2)) & 0x1f);
    const dosDate = (((now.getFullYear() - 1980) & 0x7f) << 9) | (((now.getMonth() + 1) & 0x0f) << 5) | (now.getDate() & 0x1f);

    const parts = [];
    const centralParts = [];
    let offset = 0;

    files.forEach((file) => {
        const nameBytes = utf8Encode(file.name);
        const data = file.data;
        const crc = crc32(data);

        const local = new Uint8Array(30 + nameBytes.length);
        const lv = new DataView(local.buffer);
        lv.setUint32(0, 0x04034b50, true);
        lv.setUint16(4, 20, true);
        lv.setUint16(6, 0x0800, true);
        lv.setUint16(8, 0, true);
        lv.setUint16(10, dosTime, true);
        lv.setUint16(12, dosDate, true);
        lv.setUint32(14, crc, true);
        lv.setUint32(18, data.length, true);
        lv.setUint32(22, data.length, true);
        lv.setUint16(26, nameBytes.length, true);
        lv.setUint16(28, 0, true);
        local.set(nameBytes, 30);

        const central = new Uint8Array(46 + nameBytes.length);
        const cv = new DataView(central.buffer);
        cv.setUint32(0, 0x02014b50, true);
        cv.setUint16(4, 20, true);
        cv.setUint16(6, 20, true);
        cv.setUint16(8, 0x0800, true);
        cv.setUint16(10, 0, true);
        cv.setUint16(12, dosTime, true);
        cv.setUint16(14, dosDate, true);
        cv.setUint32(16, crc, true);
        cv.setUint32(20, data.length, true);
        cv.setUint32(24, data.length, true);
        cv.setUint16(28, nameBytes.length, true);
        cv.setUint32(42, offset, true);
        central.set(nameBytes, 46);

        parts.push(local, data);
        centralParts.push(central);
        offset += local.length + data.length;
    });

    const centralSize = centralParts.reduce((sum, item) => sum + item.length, 0);
    const end = new Uint8Array(22);
    const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);

    const out = new Uint8Array(offset + centralSize + end.length);
    let position = 0;
    parts.forEach((part) => {
        out.set(part, position);
        position += part.length;
    });
    centralParts.forEach((part) => {
        out.set(part, position);
        position += part.length;
    });
    out.set(end, position);
    return out;
}

function sanitizeSheetName(name) {
    const cleaned = String(name || 'Sheet1').replace(/[\[\]\*\?\/\\:]/g, ' ').trim();
    return (cleaned || 'Sheet1').slice(0, 31);
}

// options: { sheetName, columns: [{ header, width, wrap }], rows: [[...]] }
function buildXlsx(options) {
    const config = options || {};
    const columns = Array.isArray(config.columns) ? config.columns : [];
    const rows = Array.isArray(config.rows) ? config.rows : [];
    if (columns.length === 0) {
        throw new Error('导出列不能为空');
    }
    const sheetName = escapeXml(sanitizeSheetName(config.sheetName));

    const contentTypes =
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        '</Types>';

    const rootRels =
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>';

    const workbook =
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        '<sheets><sheet name="' + sheetName + '" sheetId="1" r:id="rId1"/></sheets>' +
        '</workbook>';

    const workbookRels =
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
        '</Relationships>';

    const files = [
        { name: '[Content_Types].xml', data: utf8Encode(contentTypes) },
        { name: '_rels/.rels', data: utf8Encode(rootRels) },
        { name: 'xl/workbook.xml', data: utf8Encode(workbook) },
        { name: 'xl/_rels/workbook.xml.rels', data: utf8Encode(workbookRels) },
        { name: 'xl/styles.xml', data: utf8Encode(buildStylesXml()) },
        { name: 'xl/worksheets/sheet1.xml', data: utf8Encode(buildWorksheetXml(columns, rows)) },
    ];
    return buildZip(files);
}

export { buildXlsx, crc32, utf8Encode };
