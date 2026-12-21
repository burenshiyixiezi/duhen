const { recordsStore } = require('../../utils/records');
const { PERIODS, todayString, shiftAnchor } = require('../../utils/date');
const { PROGRESS_FILTERS, decorateRecord, filterRecords, summarize } = require('../../utils/reading');
const { exportRecordsToExcel } = require('../../utils/export');
const { getTheme, applyChrome } = require('../../utils/theme');

const EMPTY_SUMMARY = { total: 0, finished: 0, following: 0, abandoned: 0 };
const EMPTY_RANGE = { start: '', end: '', label: '', shortLabel: '', fileKey: '' };

Page({
    data: {
        theme: 'paper',
        periods: PERIODS,
        period: 'month',
        anchor: todayString(),
        progressFilters: PROGRESS_FILTERS,
        progressFilter: 'all',
        range: EMPTY_RANGE,
        records: [],
        list: [],
        summary: EMPTY_SUMMARY,
        showToday: false,
        loading: false,
        loaded: false,
        loadError: '',
        exporting: false,
    },

    onShow() {
        const theme = getTheme();
        this.setData({ theme: theme });
        applyChrome(theme);
        this.restore();
    },

    onThemeChange(event) {
        const theme = (event.detail && event.detail.theme) || getTheme();
        this.setData({ theme: theme });
    },

    restore() {
        this.loadRecords();
    },

    async loadRecords() {
        const requestId = (this.requestId || 0) + 1;
        this.requestId = requestId;
        this.setData({ loading: true, loadError: '' });
        let result;
        try {
            result = await recordsStore.list();
        } catch (error) {
            result = { data: null, error: { message: '读取记录失败，请重试' } };
        }
        if (requestId !== this.requestId) {
            return;
        }
        if (!result || result.error) {
            this.setData({
                loading: false,
                loadError: (result && result.error && result.error.message) || '读取记录失败，请稍后重试',
            });
            return;
        }
        const records = (result.data || []).map(decorateRecord);
        this.setData({ loading: false, loaded: true, records: records }, () => {
            this.applyFilter();
        });
    },

    applyFilter() {
        const filtered = filterRecords(this.data.records, this.data.period, this.data.anchor, this.data.progressFilter);
        const today = todayString();
        const inRange = today >= filtered.range.start && today <= filtered.range.end;
        this.setData({
            range: filtered.range,
            list: filtered.list,
            summary: summarize(filtered.list),
            showToday: !inRange,
        });
    },

    onPeriodTap(event) {
        const key = event.currentTarget.dataset.key;
        if (!key || key === this.data.period) {
            return;
        }
        this.setData({ period: key }, () => {
            this.applyFilter();
        });
    },

    onPrev() {
        const next = shiftAnchor(this.data.period, this.data.anchor, -1);
        this.setData({ anchor: next }, () => {
            this.applyFilter();
        });
    },

    onNext() {
        const next = shiftAnchor(this.data.period, this.data.anchor, 1);
        this.setData({ anchor: next }, () => {
            this.applyFilter();
        });
    },

    onToday() {
        this.setData({ anchor: todayString() }, () => {
            this.applyFilter();
        });
    },

    onFilterTap(event) {
        const value = event.currentTarget.dataset.value;
        if (!value || value === this.data.progressFilter) {
            return;
        }
        this.setData({ progressFilter: value }, () => {
            this.applyFilter();
        });
    },

    onRetry() {
        this.loadRecords();
    },

    onAddTap() {
        wx.switchTab({ url: '/pages/input/input' });
    },

    onCardTap(event) {
        const id = event.currentTarget.dataset.id;
        if (id === null || id === undefined || id === '') {
            return;
        }
        getApp().globalData.editingRecordId = id;
        wx.switchTab({ url: '/pages/input/input' });
    },

    async onExport() {
        if (this.data.exporting || this.data.loading) {
            return;
        }
        const list = this.data.list;
        if (!list.length) {
            wx.showToast({ title: '当前筛选下没有可导出的记录', icon: 'none' });
            return;
        }
        this.setData({ exporting: true });
        try {
            await exportRecordsToExcel(list, 'reading-records-' + (this.data.range.fileKey || 'export'));
            this.setData({ exporting: false });
        } catch (error) {
            this.setData({ exporting: false });
            wx.showModal({
                title: '导出没有完成',
                content: (error && error.message) || '生成表格失败，请重试',
                showCancel: false,
                confirmText: '知道了',
            });
        }
    },
});
