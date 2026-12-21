// 配色主题：paper（原始暖纸）/ pink（浅粉）/ green（浅绿）/ blue（浅蓝）
// 页面通过根节点 class="theme-{{theme}}" 切换 WXSS 变量，这里负责持久化与原生栏颜色同步。
const STORAGE_KEY = 'reading-theme';
const DEFAULT_THEME = 'paper';

const THEMES = [
    { key: 'paper', name: '暖纸', style: '原味', preview: '#F6F1E7', swatch: '#2F5D50' },
    { key: 'pink', name: '浅粉', style: '甜蜜', preview: '#FDF1F4', swatch: '#AD4E6D' },
    { key: 'green', name: '浅绿', style: '古风', preview: '#EFF7F1', swatch: '#2E7D52' },
    { key: 'blue', name: '浅蓝', style: '手账', preview: '#EDF4FB', swatch: '#2D6F9E' },
];

const CHROME = {
    paper: { nav: '#F6F1E7', window: '#F6F1E7', tabBg: '#FFFDF8', tabColor: '#9C948A', tabOn: '#2F5D50' },
    pink: { nav: '#FDF1F4', window: '#FDF1F4', tabBg: '#FFFBFD', tabColor: '#B08D9A', tabOn: '#AD4E6D' },
    green: { nav: '#EFF7F1', window: '#EFF7F1', tabBg: '#FBFFFC', tabColor: '#93AC9B', tabOn: '#2E7D52' },
    blue: { nav: '#EDF4FB', window: '#EDF4FB', tabBg: '#FAFDFF', tabColor: '#93AAC0', tabOn: '#2D6F9E' },
};

function normalize(key) {
    return Object.prototype.hasOwnProperty.call(CHROME, key) ? key : DEFAULT_THEME;
}

function getTheme() {
    let stored = '';
    try {
        stored = wx.getStorageSync(STORAGE_KEY);
    } catch (error) {
        stored = '';
    }
    return normalize(stored);
}

function callWx(name, options) {
    try {
        if (typeof wx[name] === 'function') {
            wx[name](Object.assign({}, options, { fail: function () {} }));
        }
    } catch (error) {
        // 某些基础库或非 tabBar 页面不支持时静默忽略
    }
}

function applyChrome(key) {
    const theme = normalize(key);
    const chrome = CHROME[theme];
    callWx('setNavigationBarColor', {
        frontColor: '#000000',
        backgroundColor: chrome.nav,
        animation: { duration: 0, timingFunc: 'linear' },
    });
    callWx('setBackgroundColor', {
        backgroundColor: chrome.window,
        backgroundColorTop: chrome.window,
        backgroundColorBottom: chrome.window,
    });
    callWx('setTabBarStyle', {
        color: chrome.tabColor,
        selectedColor: chrome.tabOn,
        backgroundColor: chrome.tabBg,
        borderStyle: 'white',
    });
    return theme;
}

function setTheme(key) {
    const theme = normalize(key);
    try {
        wx.setStorageSync(STORAGE_KEY, theme);
    } catch (error) {
        // 存储不可用时仍允许本次会话内切换
    }
    applyChrome(theme);
    return theme;
}

module.exports = {
    THEMES,
    DEFAULT_THEME,
    getTheme,
    setTheme,
    applyChrome,
    normalize,
};
