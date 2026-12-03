# 持仓知见

更新日期：2026-11-30（北京时间）

本机项目目录：`/Users/zrh/GitHub/Fundproject`；旧路径`/Users/zrh/codex/Fundproject`保留兼容链接。

持仓知见帮助基金持有人理解自己的组合：钱投向哪些公司、风险由哪些基金带来、基金在相同市场环境下有什么差别，以及哪些公开事件和讨论值得继续查阅。

## 正式产品与后台

- 网页：[https://rhzhang1007-sys.github.io/Fundproject/](https://rhzhang1007-sys.github.io/Fundproject/)
- GitHub代码和公开日更数据：[rhzhang1007-sys/Fundproject](https://github.com/rhzhang1007-sys/Fundproject)
- AI与帖子补读后台：[https://fundproject-api.onrender.com](https://fundproject-api.onrender.com)
- 后台健康状态：[https://fundproject-api.onrender.com/api/health](https://fundproject-api.onrender.com/api/health)

用户要求不代为上传TeamHub。老师需要链接时，由项目所有者自行提供上述正式网页地址。

## 产品页面

| 页面 | 用途 |
|---|---|
| 我的持仓 | 编辑基金金额，查看组合构成、股票图谱及单只基金/股票资料。首次打开载入9只基金、总额约50,000元；金额和个人资料保存在当前浏览器，可修改、删除或清空。 |
| 持仓分析 | 查看组合穿透、分散、风险、持有体验、基金经理和同类比较。数字由程序按公开数据和日期口径计算；AI负责解释结果。 |
| 事件时间轴 | 按基金或股票筛选相关新闻与公告，并运行AI摘要、影响分析或自定义提问。 |
| 公共资料库 | 检索基金、股票、报告、规则与公开来源。 |
| 帖子与评论 | 查看已采集的论坛帖子与评论，收藏内容、补读单帖或对象范围，再由内置AI分析。 |
| 我的资料库 | 查看自动保存的AI结果、笔记、收藏和分类。个人内容保存在本地浏览器。 |
| 使用手册 | 分步骤说明产品页面、操作和指标公式。 |

## AI与数据更新

- 默认AI经Render后台访问模型；用户也可在网页配置自选兼容模型。两者使用项目内置提示词。模型密钥保存在各自的安全配置中，不写入网页或公开仓库。
- GitHub Actions负责每日净值、指数、新闻/公告和论坛资料采集；按需AI分析不占用定时采集模型预算。
- 网页从GitHub Pages读取固定版本数据，并按需读取更新的公开分片。数据更新提交后，浏览器刷新或重新载入相关页面以读取新内容。
- 工作流成功表示程序正常完成；论坛等内容仍可能是`partial`。是否采齐以公开覆盖状态和采集健康记录为准。

## 核心目录

- `prototype/dist/`：网页主体和当前本地数据快照。
- `prototype/web-ai-server.mjs`及同目录服务：Render后台、AI请求和补读接口。
- `prototype/scripts/`：每日采集、数据适配、版本构建、发布和核验程序。
- `.github/workflows/`：每日任务、失败补跑、Pages发布和后台镜像检查。
- `output/公共数据包-2026-11-24/`：定时程序使用的公开资料输入与分片。
- `output/净值快照/`：净值历史、日更快照、因子和队列状态。
- `output/持仓知见-Pages发布包-当前/`：最近一次Pages构建副本；可由发布流程重新构建。
- `docs/`：数据、指标、AI表达、采集和部署规范。
- `output/交接给反重力-项目全貌与部署状态-2026-11-30.md`：完整项目handoff。
- `output/项目清理与迁移-2026-11-30/`：此次清理、保留和迁移记录。

## 本机运行

在项目根目录运行：

```sh
python3 prototype/serve.py
```

默认打开 `http://127.0.0.1:8765/`。本地网页运行不等于Render后台已启动，也不会替代GitHub Actions日更。

## 先读这些

1. [当前进度与执行口径](docs/当前进度与执行口径.md)
2. [反重力交接文档](output/交接给反重力-项目全貌与部署状态-2026-11-30.md)
3. [持仓研究指标v16](docs/持仓研究指标-v16.md)
4. [数据接口与计算规范](docs/分析数据接口与计算规范-v1.md)
5. [定时任务、补跑与数据状态](docs/日更触发与补跑-v21.md)
6. [Pages与后台部署操作](docs/免费部署操作步骤-v23.md)

`output/基金资料库当前版本.json`、`output/公开主档验证当前版本.json`和`output/网页参考资料当前版本.json`分别记录本地离线数据。它们不代表Pages线上版本；线上部署版本应查Pages中的`pages-data-index.json`。
