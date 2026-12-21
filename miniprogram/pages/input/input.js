const { recordsStore } = require('../../utils/records');
const { loadProfile } = require('../../utils/profile');
const { todayString, isValidDateString } = require('../../utils/date');
const { getTheme, applyChrome } = require('../../utils/theme');
const {
    BOOK_TYPES,
    ORIENTATIONS,
    PROGRESS_OPTIONS,
    RATING_CHOICES,
    RATING_OPTIONS,
    COMMENT_MAX_LENGTH,
    TITLE_MAX_LENGTH,
} = require('../../utils/reading');

function emptyForm() {
    return {
        book_title: '',
        book_type: '',
        orientation: '',
        progress: '',
        rating: '',
        comment: '',
        read_date: todayString(),
    };
}

Page({
    data: {
        theme: 'paper',
        bookTypes: BOOK_TYPES,
        orientations: ORIENTATIONS,
        progressOptions: PROGRESS_OPTIONS,
        ratingChoices: RATING_CHOICES,
        form: emptyForm(),
        today: todayString(),
        commentLength: 0,
        commentMax: COMMENT_MAX_LENGTH,
        titleMax: TITLE_MAX_LENGTH,
        editingId: null,
        loadingRecord: false,
        saving: false,
        deleting: false,
        formError: '',
    },

    onShow() {
        const theme = getTheme();
        this.setData({ theme: theme, today: todayString() });
        applyChrome(theme);
        this.restore();
    },

    onThemeChange(event) {
        const theme = (event.detail && event.detail.theme) || getTheme();
        this.setData({ theme: theme });
    },

    async restore() {
        const app = getApp();
        const pendingId = app.globalData.editingRecordId;
        if (pendingId !== null && pendingId !== undefined && pendingId !== '') {
            app.globalData.editingRecordId = null;
            await this.loadRecordForEdit(pendingId);
        }
    },

    async loadRecordForEdit(id) {
        this.setData({ loadingRecord: true, formError: '', editingId: null });
        const result = await recordsStore.list();
        if (result.error) {
            this.setData({ loadingRecord: false, formError: result.error.message || '读取记录失败，请重试' });
            return;
        }
        const target = (result.data || []).find((item) => String(item.id) === String(id));
        if (!target) {
            this.setData({ loadingRecord: false, form: emptyForm(), commentLength: 0 });
            wx.showToast({ title: '这条记录不存在了', icon: 'none' });
            return;
        }
        const comment = target.comment || '';
        this.setData({
            loadingRecord: false,
            editingId: target.id,
            form: {
                book_title: target.book_title,
                book_type: target.book_type,
                orientation: target.orientation,
                progress: target.progress,
                rating: target.rating,
                comment: comment,
                read_date: target.read_date || todayString(),
            },
            commentLength: comment.length,
        });
    },

    pickField(field, value) {
        this.setData({ ['form.' + field]: value, formError: '' });
    },

    pickBookType(event) {
        this.pickField('book_type', event.currentTarget.dataset.value);
    },

    pickOrientation(event) {
        this.pickField('orientation', event.currentTarget.dataset.value);
    },

    pickProgress(event) {
        this.pickField('progress', event.currentTarget.dataset.value);
    },

    pickRating(event) {
        this.pickField('rating', event.currentTarget.dataset.value);
    },

    onTitleInput(event) {
        this.setData({ 'form.book_title': event.detail.value, formError: '' });
    },

    onCommentInput(event) {
        const value = String(event.detail.value || '').slice(0, COMMENT_MAX_LENGTH);
        this.setData({ 'form.comment': value, commentLength: value.length, formError: '' });
    },

    onDateChange(event) {
        const value = event.detail.value;
        if (isValidDateString(value)) {
            this.setData({ 'form.read_date': value, formError: '' });
        }
    },

    validate() {
        const form = this.data.form;
        const title = String(form.book_title || '').trim();
        if (!title) {
            return { error: '请先填写书名' };
        }
        if (title.length > TITLE_MAX_LENGTH) {
            return { error: '书名最多 ' + TITLE_MAX_LENGTH + ' 个字' };
        }
        if (BOOK_TYPES.indexOf(form.book_type) === -1) {
            return { error: '请选择类型' };
        }
        if (!ORIENTATIONS.some((item) => item.value === form.orientation)) {
            return { error: '请选择性向' };
        }
        if (PROGRESS_OPTIONS.indexOf(form.progress) === -1) {
            return { error: '请选择阅读进度' };
        }
        if (RATING_OPTIONS.indexOf(form.rating) === -1) {
            return { error: '请选择评价' };
        }
        const comment = String(form.comment || '');
        if (comment.length > COMMENT_MAX_LENGTH) {
            return { error: '有话要说最多 ' + COMMENT_MAX_LENGTH + ' 个字' };
        }
        const readDate = isValidDateString(form.read_date) ? form.read_date : todayString();
        return {
            error: '',
            payload: {
                book_title: title,
                book_type: form.book_type,
                orientation: form.orientation,
                progress: form.progress,
                rating: form.rating,
                comment: comment.trim(),
                read_date: readDate,
            },
        };
    },

    async onSubmit() {
        if (this.data.saving || this.data.deleting || this.data.loadingRecord) {
            return;
        }
        const checked = this.validate();
        if (checked.error) {
            this.setData({ formError: checked.error });
            wx.showToast({ title: checked.error, icon: 'none' });
            return;
        }
        const editing = this.data.editingId !== null && this.data.editingId !== undefined;
        this.setData({ saving: true, formError: '' });
        let result;
        try {
            if (editing) {
                result = await recordsStore.update(this.data.editingId, checked.payload);
            } else {
                let ownerName = null;
                try {
                    const profile = await loadProfile();
                    if (profile && profile.data && profile.data.nickname) {
                        ownerName = profile.data.nickname;
                    }
                } catch (error) {
                    ownerName = null;
                }
                result = await recordsStore.create(Object.assign({ owner_name: ownerName }, checked.payload));
            }
        } catch (error) {
            result = { data: null, error: { message: '保存失败，请重试' } };
        }
        if (!result || result.error || !result.data) {
            this.setData({
                saving: false,
                formError: (result && result.error && result.error.message) || '保存失败，请重试',
            });
            return;
        }
        this.setData({
            saving: false,
            editingId: null,
            form: emptyForm(),
            today: todayString(),
            commentLength: 0,
            formError: '',
        });
        wx.showToast({ title: editing ? '已保存修改' : '已收进书架', icon: 'success' });
    },

    onDelete() {
        if (this.data.deleting || this.data.saving) {
            return;
        }
        const id = this.data.editingId;
        if (id === null || id === undefined) {
            return;
        }
        wx.showModal({
            title: '删除这条记录？',
            content: '删除后无法恢复：' + (this.data.form.book_title || '这条记录'),
            confirmText: '删除',
            confirmColor: '#B5543F',
            success: (res) => {
                if (res.confirm) {
                    this.doDelete(id);
                }
            },
        });
    },

    async doDelete(id) {
        this.setData({ deleting: true, formError: '' });
        let result;
        try {
            result = await recordsStore.remove(id);
        } catch (error) {
            result = { data: null, error: { message: '删除失败，请重试' } };
        }
        if (!result || result.error) {
            this.setData({
                deleting: false,
                formError: (result && result.error && result.error.message) || '删除失败，请重试',
            });
            return;
        }
        this.setData({
            deleting: false,
            editingId: null,
            form: emptyForm(),
            today: todayString(),
            commentLength: 0,
            formError: '',
        });
        wx.showToast({ title: '已删除', icon: 'success' });
    },

    onCancelEdit() {
        this.setData({
            editingId: null,
            form: emptyForm(),
            today: todayString(),
            commentLength: 0,
            formError: '',
        });
    },

    onGoStats() {
        wx.switchTab({ url: '/pages/stats/stats' });
    },
});
