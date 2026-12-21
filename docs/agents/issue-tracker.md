# GitHub Issues

工单和需求规格都存放在 `Trekker-one/ai-agent-scaffold-hyz`，使用 `gh` 操作。
每次会话首次建单前，运行 `gh repo view --json nameWithOwner` 核对目标仓库。
如果目标不符，先向用户确认。

## 工单操作

- 发布用 `gh issue create --title "标题" --body-file -`，从标准输入读取正文。
- 读取用 `gh issue view <编号> --json number,title,body,labels,comments`。
- 查询用 `gh issue list --state open`，可加 `--label` 筛选。
- 评论用 `gh issue comment <编号> --body "说明"`。关闭前先评论，再用 `gh issue close <编号>`。
- 标签用 `gh issue edit <编号> --add-label <标签>` 或 `--remove-label <标签>`。
- 建单时用 `--parent <父单号>` 和 `--blocked-by <依赖单号>`。
  已有工单用 `gh issue edit` 的 `--add-sub-issue` 和 `--add-blocked-by`。
  若原生关系不可用，在子单正文顶部写 `Part of #<父单号>` 和 `Blocked by: #<依赖单号>`。
  所有依赖单关闭后才解除阻塞。

## PR 分流

**PRs as a request surface: no.**

外部 PR 默认不进入工单分流队列。遇到单独的编号，先用 `gh pr view` 判断是否为 PR。

## Wayfinder

- 用 `wayfinder:map` 标记主单，记录 Notes、Decisions so far 和 Fog。
- 子单按类型标记 `wayfinder:research`、`wayfinder:prototype`、`wayfinder:grilling` 或 `wayfinder:task`。
  若无法关联子单，在主单的任务列表中链接子单。
- 按主单顺序选第一个未关闭、无人认领且无阻塞的子单，先用 `gh issue edit <编号> --add-assignee @me` 认领。
- 将答案作为评论发到子单，关闭子单，再把摘要和链接补到主单的 `## Decisions so far`。
