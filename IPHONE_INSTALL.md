# iPhone 安装教程

本项目初版是一个轻量 PWA Web App。优点是包体小、可离线缓存、不需要先上架 App Store；缺点是必须通过 HTTPS 地址打开后，iPhone 才能正常使用麦克风并添加到主屏幕。

## 1. 本地预览

在电脑上直接打开：

```text
C:\Users\24634\Documents\Watermelone\prototype\index.html
```

这适合看 UI 和交互效果。

注意：`file://` 本地页面在 iPhone 上不能作为正式安装方式，麦克风权限也可能不可用。

## 2. iPhone 正式安装条件

必须满足：

- 页面通过 HTTPS 访问。
- 使用 Safari 打开。
- 用户允许麦克风权限。
- 添加到主屏幕后，从主屏幕图标打开。

推荐部署方式：

- GitHub Pages
- Cloudflare Pages
- Netlify
- Vercel
- 任何支持 HTTPS 静态网页托管的服务

部署目录就是：

```text
prototype
```

需要包含这些文件：

```text
index.html
styles.css
script.js
manifest.webmanifest
service-worker.js
assets/watermelon-slice.png
```

## 3. iPhone 安装步骤

1. 把 `prototype` 目录部署到 HTTPS 网站。
2. 在 iPhone 上用 Safari 打开这个网址。
3. 点击 Safari 底部的分享按钮。
4. 选择“添加到主屏幕”。
5. 名称填写“保熟吗”。
6. 点击“添加”。
7. 从主屏幕打开“保熟吗”。
8. 第一次点击“听瓜测试”时，允许麦克风权限。

## 4. 使用步骤

1. 打开“保熟吗”。
2. 点击“听瓜测试”。
3. 手机麦克风靠近西瓜 5-15 cm。
4. 用手指关节轻拍西瓜 2-3 次。
5. 点击“停止并分析”，或等待自动分析。
6. 查看 5 类概率结果：
   - 偏生
   - 适熟
   - 完美
   - 过熟/粉化
   - 空心/损伤
7. 切开后提交反馈，帮助后续优化。

## 5. 当前算法说明

当前版本使用轻量端侧算法，不上传音频、不依赖云端推理。

主要分析：

- 敲击能量峰值
- 有效敲击次数
- 声音衰减时间
- 简化频谱质心
- 多次敲击稳定性
- 信噪比
- 削波风险

结果是参考判断，不是绝对测糖度。

## 6. 常见问题

### 麦克风打不开

常见原因：

- 不是 HTTPS 地址。
- 不是 Safari 打开。
- iPhone 系统禁用了 Safari 麦克风权限。
- 页面是 `file://` 本地文件。

解决：

- 用 HTTPS 部署地址重新打开。
- 到 iPhone 设置里允许 Safari 使用麦克风。

### 添加到主屏幕后打不开麦克风

先在 Safari 中打开网站并允许麦克风，再添加到主屏幕。

### 结果不准

初版是轻量规则算法，需要真实切开反馈继续优化。建议结合黄地斑、重量、瓜皮光泽一起判断。

