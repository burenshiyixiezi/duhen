// 个人资料的本地存储实现：昵称与头像都保存在当前设备，不上传服务器。

const PROFILE_KEY = 'duhen.profile.v1';

function readProfile() {
    let raw;
    try {
        raw = wx.getStorageSync(PROFILE_KEY);
    } catch (error) {
        raw = null;
    }
    if (!raw || typeof raw !== 'object') {
        return { nickname: '', avatarPath: '' };
    }
    return {
        nickname: typeof raw.nickname === 'string' ? raw.nickname : '',
        avatarPath: typeof raw.avatarPath === 'string' ? raw.avatarPath : '',
    };
}

function writeProfile(profile) {
    wx.setStorageSync(PROFILE_KEY, profile);
}

function errorMessage(error, fallback) {
    if (error && typeof error.message === 'string' && error.message) {
        return error.message;
    }
    return fallback;
}

function avatarExt(filePath) {
    const matched = /\.([a-zA-Z0-9]+)(?:\?.*)?$/.exec(String(filePath || ''));
    const ext = matched ? matched[1].toLowerCase() : '';
    if (ext === 'jpg' || ext === 'jpeg' || ext === 'png' || ext === 'webp') {
        return '.' + ext;
    }
    return '.jpg';
}

// 读取本机保存的昵称和头像
async function loadProfile() {
    try {
        const profile = readProfile();
        return {
            data: {
                nickname: profile.nickname,
                avatarPath: profile.avatarPath,
                avatarUrl: profile.avatarPath,
            },
            error: null,
        };
    } catch (error) {
        return { data: null, error: { message: errorMessage(error, '读取个人资料失败') } };
    }
}

// 把旧的本地头像文件删掉，避免越存越多；只删除本小程序数据目录里的文件
function removeSavedAvatar(filePath) {
    const path = String(filePath || '');
    const dataDir = (wx.env && wx.env.USER_DATA_PATH) || '';
    if (!path || !dataDir || path.indexOf(dataDir) !== 0) {
        return;
    }
    try {
        wx.getFileSystemManager().unlink({
            filePath: path,
            fail: () => {},
        });
    } catch (error) {
        // 删除旧头像失败不影响当前资料保存
    }
}

// 保存个人资料。传入 nickname 才会更新昵称；只传 avatarPath 时只更新头像。
async function saveProfile(input) {
    const hasNickname = !!input && typeof input.nickname === 'string';
    const nickname = hasNickname ? input.nickname.trim() : '';
    const avatarPath = input && typeof input.avatarPath === 'string' ? input.avatarPath : '';
    if (nickname.length > 30) {
        return { data: null, error: { message: '昵称最多 30 个字' } };
    }
    if (!nickname && !avatarPath) {
        return { data: null, error: { message: '请填写昵称或选择头像' } };
    }
    try {
        const current = readProfile();
        const next = {
            nickname: hasNickname ? nickname : current.nickname,
            avatarPath: avatarPath || current.avatarPath,
        };
        if (avatarPath && current.avatarPath && current.avatarPath !== avatarPath) {
            removeSavedAvatar(current.avatarPath);
        }
        writeProfile(next);
        return { data: { saved: true }, error: null };
    } catch (error) {
        return { data: null, error: { message: errorMessage(error, '保存资料失败，请重试') } };
    }
}

// 把 chooseAvatar 选到的临时图片复制到本地数据目录，返回可长期使用的本地路径
async function uploadAvatar(tempFilePath) {
    if (!tempFilePath) {
        return { data: null, error: { message: '没有选择头像图片' } };
    }
    const dataDir = (wx.env && wx.env.USER_DATA_PATH) || '';
    if (!dataDir) {
        return { data: null, error: { message: '当前环境无法保存头像，请重试' } };
    }
    const target = dataDir + '/avatar-' + Date.now() + '-' + Math.floor(Math.random() * 100000) + avatarExt(tempFilePath);
    return new Promise((resolve) => {
        try {
            wx.getFileSystemManager().saveFile({
                tempFilePath: tempFilePath,
                filePath: target,
                success: (res) => {
                    const savedPath = (res && res.savedFilePath) || target;
                    resolve({ data: { path: savedPath, avatarUrl: savedPath }, error: null });
                },
                fail: () => resolve({ data: null, error: { message: '头像保存失败，请重试' } }),
            });
        } catch (error) {
            resolve({ data: null, error: { message: errorMessage(error, '头像保存失败，请重试') } });
        }
    });
}

module.exports = { loadProfile, saveProfile, uploadAvatar, PROFILE_KEY };
