# GitHub Actions 公开数据更新

更新时间：2026-12-20（北京时间）

GitHub Actions 负责公开资料和日常数据任务，Render 负责默认 AI 与按需补读，Pages 负责静态网页发布。三者职责分离。

## 当前工作流职责（`.github/workflows/`）

- `daily-nav.yml`：每日净值快照、观察数据与确定性因子（约北京时间 05:10）。
- `daily-index.yml`：已配置市场指数增量更新（约北京时间 05:20）。
- `daily-public-data.yml`：新闻、公告和公开市场事实采集（约北京时间 05:30）。
- `global-forum.yml` 与 `forum-watchdog.yml`：论坛帖子与评论分批采集、自动续跑与看护补跑。已启用 **Plan A 冷热分层**（配置文件 `prototype/config/public-updates.json`、调度脚本 `prototype/scripts/global_forum.py`），优先保障核心热点基金讨论更新，长尾对象按批轮转，减少无效股吧抓取阻塞。
- `publish-pages.yml`：构建并发布 GitHub Pages 静态网页（`prototype/scripts/prepare_v08_public_site.py`）。
- `check-model.yml`、`check-container.yml`：模型连通性与后台容器镜像检查。

## 运行核查要点

1. GitHub 定时触发可能受云端调度队列影响而延迟，属平台正常现象；必要时可在 Actions 页面手动触发 `Run workflow` 补跑。
2. 工作流显示绿色成功只代表脚本正常退出，不代表所有外部数据源完整无缺；需同时核查 `prototype/dist/data/v10/coverage.json`、论坛健康记录、更新日期及 `partial` 标记。
3. 新数据提交到远端 `main` 后，网页端会在刷新或重新读取对应分片时获取最新内容。

## 安全与边界

- 模型密钥仅保存在 GitHub Secrets 或 Render 环境变量中，绝不写入代码、日志或公开数据包。
- 私人持仓、笔记、收藏不进入公开仓库；TeamHub 由用户自行管理，不通过 Actions 上传。
- 部署与环境变量重建步骤见 [免费部署操作步骤-v23](免费部署操作步骤-v23.md)。
