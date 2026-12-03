# GitHub Actions公开数据更新

更新时间：2026-11-30（北京时间）

GitHub Actions负责公开资料和日常数据任务。当前部署状态、工作流数量、时间安排及最近运行情况，以[当前进度与执行口径](当前进度与执行口径.md)、[日更触发与补跑v21](日更触发与补跑-v21.md)、`.github/workflows/`和GitHub Actions实际运行记录为准。旧运行记录中的“未上线”“暂停发布”状态只代表对应检查当时的状态。

## 当前职责

- `daily-nav.yml`：净值快照、观察数据与确定性因子。
- `daily-index.yml`：已配置指数增量。
- `daily-public-data.yml`：新闻、公告和公开市场事实。
- `global-forum.yml`与`forum-watchdog.yml`：论坛帖子与评论分批采集、续跑和补读检查。
- `publish-pages.yml`：GitHub Pages静态网页发布。
- `check-model.yml`、`check-container.yml`：模型连通或后台镜像检查。

网页当前已发布在GitHub Pages。公开数据工作流的成功状态不代表每个来源都完整；需同时查看coverage、health、日期和`partial`状态。定时触发可能延迟，补跑结果以Actions实际记录为准。

模型密钥只保存在GitHub Secrets或Render的私密环境配置中。私人组合、笔记、收藏与模型Key不得进入公开仓库。TeamHub由用户自行提供链接，Codex不上传、不修改。

详细数据流程见[日更触发与补跑v21](日更触发与补跑-v21.md)；Pages/Render部署见[免费部署操作步骤v23](免费部署操作步骤-v23.md)。
