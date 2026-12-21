const { loadProfile, saveProfile, uploadAvatar } = require('../../utils/profile');
const { recordsStore } = require('../../utils/records');
const { getTheme, applyChrome } = require('../../utils/theme');

function firstChar(name) {
    const text = String(name || '').trim();
    if (!text) {
        return '书';
    }
    const chars = Array.from(text);
    return chars[0] || '书';
}

Page({
    data: {
        theme: 'paper',
        recordCount: 0,
        displayName: '书友',
        avatarText: '书',
        profile: { nickname: '', avatarPath: '', avatarUrl: '' },
        savingAvatar: false,
        savingProfile: false,
    },

    onShow() {
        const theme = getTheme();
        this.setData({ theme: theme });
        applyChrome(theme);
        this.refresh();
    },

    onThemeChange(event) {
        const theme = (event.detail && event.detail.theme) || getTheme();
        this.setData({ theme: theme });
    },

    async refresh() {
        const profileResult = await loadProfile();
        const profile = (profileResult && profileResult.data) || { nickname: '', avatarPath: '', avatarUrl: '' };
        if (profileResult && profileResult.error) {
            wx.showToast({ title: profileResult.error.message || '读取个人资料失败', icon: 'none' });
        }
        const displayName = profile.nickname || '书友';
        this.setData({
            profile: {
                nickname: profile.nickname || '',
                avatarPath: profile.avatarPath || '',
                avatarUrl: profile.avatarUrl || '',
            },
            displayName: displayName,
            avatarText: firstChar(displayName),
        });
        this.loadRecordCount();
    },

    async loadRecordCount() {
        try {
            const result = await recordsStore.list();
            if (result && !result.error && Array.isArray(result.data)) {
                this.setData({ recordCount: result.data.length });
            }
        } catch (error) {
            // 数量展示失败不影响资料展示
        }
    },

    async onChooseAvatar(event) {
        if (this.data.savingAvatar) {
            return;
        }
        const tempPath = event && event.detail && event.detail.avatarUrl;
        if (!tempPath) {
            return;
        }
        // 先把选到的图片显示出来，同时复制到本地数据目录长期保存
        this.setData({
            savingAvatar: true,
            profile: Object.assign({}, this.data.profile, { avatarUrl: tempPath }),
        });
        const result = await uploadAvatar(tempPath);
        if (!result || result.error) {
            this.setData({
                savingAvatar: false,
                profile: Object.assign({}, this.data.profile, { avatarUrl: this.data.profile.avatarPath || '' }),
            });
            wx.showToast({ title: '头像保存失败，请重试', icon: 'none' });
            return;
        }
        const nextProfile = Object.assign({}, this.data.profile, {
            avatarPath: result.data.path,
            avatarUrl: result.data.avatarUrl || tempPath,
        });
        this.setData({ savingAvatar: false, profile: nextProfile });
        // 选完头像立即把路径写入本地资料，避免忘记点「保存资料」导致头像丢失
        const saved = await saveProfile({ avatarPath: result.data.path });
        if (!saved || saved.error) {
            wx.showToast({ title: '头像已保存，请再点「保存资料」', icon: 'none' });
            return;
        }
        wx.showToast({ title: '头像已更换', icon: 'success' });
    },

    onAvatarError() {
        // 头像文件加载失败时回退显示已保存的头像路径
        const fallback = this.data.profile.avatarPath;
        if (fallback && this.data.profile.avatarUrl !== fallback) {
            this.setData({ 'profile.avatarUrl': fallback });
        }
    },

    onNicknameInput(event) {
        const value = String(event.detail.value || '').slice(0, 30);
        this.setData({ 'profile.nickname': value });
    },

    async onSaveProfile() {
        if (this.data.savingProfile || this.data.savingAvatar) {
            return;
        }
        const nickname = String(this.data.profile.nickname || '').trim();
        const avatarPath = this.data.profile.avatarPath || '';
        if (!nickname && !avatarPath) {
            wx.showToast({ title: '请填写昵称或选择头像', icon: 'none' });
            return;
        }
        this.setData({ savingProfile: true });
        const result = await saveProfile({ nickname: nickname, avatarPath: avatarPath });
        if (!result || result.error) {
            this.setData({ savingProfile: false });
            wx.showToast({ title: (result && result.error && result.error.message) || '保存失败，请重试', icon: 'none' });
            return;
        }
        const displayName = nickname || '书友';
        this.setData({
            savingProfile: false,
            displayName: displayName,
            avatarText: firstChar(displayName),
        });
        wx.showToast({ title: '资料已保存', icon: 'success' });
    },
});
