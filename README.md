# 道图书馆 · 0.14 内部试用（versionCode 14）

[签名测试包](dist/道图书馆-v0.14.apk) · SHA-256 `b4b711093a4efcc9f01f9e6c7accaf67a2414610f8e7af3d2497dd608a3b524e`

- 问排架 → ••• → 现场工作台：登录官网查书、登记批次、归套、测量、预留及复扫确认，现场权限由服务端判定。对话共享现场版和书目摘要，历史照片仍是线索。
- 找架 → 登记连续空位 → 带入现场工作台，复核层格、补格深和左右邻书。仅本机保存不写共享记录。台账显示已核左右格。依赖官网 /library/shelf-planning/field，登录失效返回后请重新核对尺寸。
- 19 项合同测试和 3D/平面模拟通过。需在真机核实相机、格签与登录回跳。旧离线找书和本机估算不作为正式上架依据。未替换正式 APK。

# 道图书馆 · 0.13 内部测试（versionCode 13）

[签名测试包](dist/道图书馆-v0.13.apk) · SHA-256 `8c147fd6fa3b7a3c0f4162fbfd54b99b74a22d8627289cbeac5a372b44d47108`

- 问排架：底部固定输入，通过「＋」添加馆藏码、照片、视频和书架。尺寸、共享与台账收进右上角「•••」。回车发送，Shift+Enter 换行。
- 拍摄：按浏览器实际开放的后摄及变焦能力尝试广角，保留完整视野。若没有 0.5×，点系统相机；系统不提供时可用手机原生相机拍照后导入对话。系统相机可用性取决于手机与运行容器。
- 应用内静音录制最多 5 分钟，接近容量上限或设备中断可提前停止；本地选片不超过 96 MiB。结束后确认「待发送」和预览帧，支持移除。每段最多取 12 帧，并非原视频存档，关闭会丢失未发送的预览；需原片请先用手机相机保存。系统录像可能录音，但对话不传声音。服务端需支持新版时长。
- 整柜：完整取景→锁定一张照片→左上、右上、右下、左下。点错可撤销，画面不全需重拍。这是照片标注，不是移动中的 AR 空间跟踪。
- 本机 node 18 项测试、模拟 3D/平面交互、连续录制超过 20 秒、签名对比通过。待真机核对具体镜头、系统拍照返回、方向、软键盘、分钟级视频和真实 AI 回执。未发布。

## 历史版本
### 道图书馆 · 统一版 0.12（versionCode 12）

[安装包](dist/道图书馆-v0.12.apk) · SHA-256 06ed795c64628d547d60daf8e3be9739ce197e2648e61600d3a1aa058ca24b6b

问排架 → ＋：可带文字添加一张照片或一段视频、扫描馆藏条码或 ISBN、选择柜层，或要求按柜层调取最新历史参考图（不是任意时间的图库）。仅把位置加入提问不会共享；共享需在附件区另选并确认。后摄切换和变焦依赖系统实际开放，卓易通未开放时请先用系统相机拍摄再从相册导入，仅供对话，不能替代实时锚定。

## 上一版本
### 道图书馆 · 统一版 0.11（versionCode 11）
[安装包](dist/道图书馆-v0.11.apk) · [全馆共享台账](docs/共享台账-v0.11.md) · SHA-256 7796872e3f321fbf4b7e487c0e9c20d25eae4b723a2ff1952af14471868a8a58

## 历史：道图书馆 · 统一版 0.10（versionCode 10）
[安装包](dist/道图书馆-v0.10.apk) · [实景锚定与模型诊断](docs/实景锚定-v0.10.md) · SHA-256 5a8767ddd68862525e80ccfaebd4e23ce580406670c7a696de4b7b4495608155

## 历史：道图书馆 · 统一版 0.9（versionCode 9）
[安装包](dist/道图书馆-v0.9.apk) · [采集向导](docs/采集向导-v0.9.md) · SHA-256 091bd5641fb61672baa5c02f3f424ff91f27d21a7a801b95256fd8197037f7a2

## 历史：道图书馆 · 统一版 0.8（versionCode 8）
[安装包](dist/道图书馆-v0.8.apk) · [Blender 导航和 AI 试排](docs/导航试排-v0.8.md) · SHA-256 e211be88f2e5648274770da5152a8c02f7044756e9245001ff7637e8c6269968

## 历史：道图书馆 · 统一版 0.7（versionCode 7）
[安装包](dist/道图书馆-v0.7.apk) · [排架助手与离线资料更新](docs/排架助手-v0.7.md) · SHA-256 e9b11ee37560bd4fc02a72a521d1f514b81932d828600e8c4fc1be36d768cec0

## 历史：道图书馆 · v0.6 手机实测分支
[验收与构建说明](docs/手机实测-v0.6.md) · 同一找架签名、versionCode 6。只交付测试，门户和正式下载仍为 v0.5。不要把测试包自动发布。

## 历史版本 v0.5（versionCode 5）
唯一源码仓库 casterchenai/ARlibraryGuide。先读 [AGENTS.md](AGENTS.md) 和 [评审与验收](docs/统一评审-v0.5.md)。
[安装包](dist/道图书馆-v0.5.apk) · SHA-256 bb282c8deda5584df0bcc973dfa6495d1aef20a9da790589869dd8e433b04a7e

Windows 设置 ANDROID_SDK_ROOT（SDK 34、build-tools 34.0.0）、JAVA_HOME（JDK17）、LIBRARY_ANDROID_KEYSTORE（原找架调试签名，仓库外）。执行 node --test tools/test_upload_contract.mjs 和 python tools/build_android_apk.py。须在新版 WebView 验证授权/录像/回执/导出后再考虑发布。旧版资料仅作历史参考。

## 历史版本
> **v0.4待验收交付，未上线。** 新增桌面短视频画面采集与文字对话，见[视频对话说明](docs/视频对话-v0.4.md)。仅安装APK不代表服务器新功能已经部署；门户目前仍提供v0.3。

> v0.3 新增省道协 HTTPS 拍照同步，详见 [上传说明](docs/上传同步-v0.3.md)。安装包：`dist/道图找架-v0.3.apk`（内部调试签名）。下方局域网说明仅适用于旧v0.2。

# ARlibraryGuide · 道图找架

广东道教学院图书馆 **Android 找架 + 3D 书架补拍** 原型（MVP 0.2）。

- APK：`dist/道图找架-v0.2.apk`
- 源码：`app/`（Android WebView 壳 + HTML/JS/Three.js）
- 交接文档：[docs/交接文档.md](docs/交接文档.md)

## 截图

![3D 书架补拍](docs/screenshots/3d.png)
![书架正面层](docs/screenshots/focus.png)
![按层拍照上传](docs/screenshots/capture.png)

## 功能

1. **扫 ISBN 找架**：相机识别 EAN-13，查馆藏分类，推荐大区/优先架，显示相机叠加指引。
2. **3D 书架补拍**：67 架 3D 布局，缺层照片的书架金色发光；点击书架镜头进入正面，缺照片的层闪烁；点击层拍照并上传。
3. **进度统计**：顶部显示总层数、已补、还缺；上传后层变绿并更新进度。
4. **上传服务器设置**：手机与电脑同一 Wi-Fi，填电脑 IP，照片上传到书架规划服务。

## 安装

1. 把 `dist/道图找架-v0.2.apk` 传到安卓手机；
2. 允许“安装未知来源应用”；
3. 安装后授权相机；
4. 3D 补拍前，在「说明」页填上传服务器地址（如 `http://192.168.110.20:8788`；电脑端需以 `--host 0.0.0.0` 启动并放行 8788）。

最低 Android 7.0。当前使用调试签名，仅内部使用。

## 3D 补拍流程

1. 底部点「书架」→ 看到 67 架 3D 布局；
2. 金色发光的书架 = 还缺层照片；顶部有“还缺 N 层”文字；
3. 点书架 → 镜头进入该架正面；
4. 金色闪烁的层 = 需要补拍；层号 1 在最上面；
5. 点该层 → 相机取景 → 「拍照并上传」；
6. 上传成功后该层显示 ✓，金色发光消失；
7. 点右上「全景」返回总览。

## 本地开发

需要 JDK 17、Android SDK Platform 34、Build Tools 34.0.0。

```bat
set JAVA_HOME=D:\path\to\jdk17
set ANDROID_SDK_ROOT=D:\path\to\android-sdk
python tools\build_android_apk.py
```

构建脚本会生成 `build/` 和 `dist/道图找架-v0.2.apk`。

## 数据

`app/assets/www/data/`：

- `catalog.json`：ISBN → 书名/分类
- `zones.json`：分类 → 推荐大区/优先架
- `shelves.json`：67 架坐标、旋转、层数
- `photo-status.json`：整架/层照片初始状态

布局变化后：

```bat
python tools\generate_shelves.py --state ..\shelf-planner\data\state.json --photos ..\shelf-planner\data\photos\index.json
```

## 已知边界

- 不是 ARCore 空间锚定导航，当前是相机叠加 + 架区/步骤指引；
- 推荐到“区/架”，精确到层/格需补录后更新；
- 只覆盖有 ISBN 的书（约 10,000 个唯一 ISBN）；
- 3D 补拍照片先上传到电脑端书架规划服务，再由电脑端汇总提交。

详细架构、接口、测试清单见 [docs/交接文档.md](docs/交接文档.md)。
