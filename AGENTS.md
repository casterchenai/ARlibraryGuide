# 唯一 Android 主线
只在 casterchenai/ARlibraryGuide 迭代道图书馆。不在门户、规划器或新仓库另写 APP。
开工先 git fetch origin --prune，核对 main、未合并 PR 和 dist 最新版本。PR #2 未合并时从其最新 head（feat/scene-video-chat-v04-20261219，已含 #1）继续；切勿从旧 main 或历史交接目录重建。若分叉或脏树冲突先停下确认。
每次递增 Manifest 版本、保留历史、同提交更新源码/测试/版本说明和签名 APK。签名不进仓库、不自动生成；保持 com.gddaojiao.shelfguide。node --test tools/test_upload_contract.mjs 后按 README 构建并校验。门户只保留一个下载入口，包与 SHA256 必须相同。仅在明确授权后合并、发布和部署。
数字条码保留前导零；SQL 架号不是现场事实。未经核验不指派位置；套书不拆。不要提交环境、借阅人、照片或现场台账。
