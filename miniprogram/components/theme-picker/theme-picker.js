const { THEMES, setTheme, getTheme } = require('../../utils/theme');

Component({
    options: {
        styleIsolation: 'isolated',
    },

    properties: {
        theme: {
            type: String,
            value: 'paper',
        },
    },

    data: {
        open: false,
        themes: THEMES,
    },

    methods: {
        onToggle() {
            this.setData({ open: !this.data.open });
        },

        onClose() {
            if (this.data.open) {
                this.setData({ open: false });
            }
        },

        onPick(event) {
            const key = event.currentTarget.dataset.key;
            if (!key) {
                return;
            }
            const next = setTheme(key);
            this.setData({ open: false });
            this.triggerEvent('change', { theme: next });
        },

        // 菜单打开时阻止背后页面滚动
        noop() {},
    },
});
