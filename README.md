# 心迹 DiaryMind

基于大模型的日记情感分析系统（本科毕业设计）。**本地优先**：日记默认只存在这台设备的浏览器里，
断网也能记录、检索和做基础情绪分析；登录并联网后才同步密文、才调用大模型。

## 进度

- [x] 工程骨架：Next.js 15 + TypeScript + App Router
- [x] 本地库：Dexie（IndexedDB），`diaries` / `analyses` / `vault` 三张表
- [x] 写日记 → 保存 → 立刻出情绪标签（六类 + 强度 1—5）
- [x] 本地规则引擎：词典匹配 + 否定修正 + 程度修正 + 事件抽取
- [x] 列表、删除、情绪分布条、输入时预判
- [x] 编辑：改完正文自动重跑分析，旧结果被替换
- [x] 四维检索：正文关键词 / 日期区间 / 情绪类别 / 事件标签
- [x] 单元测试（规则引擎 / 筛选 / 加解密 / AI 输出校验 / 建议 / 看板聚合 / 标注 CSV / 备份 / 同步合并）
- [x] 评估集标注手册与模板（`docs/annotation/`）
- [x] **主密码与加密**：PBKDF2（310000 次）派生主密钥，正文以 AES-GCM 密文落库，支持锁定/解锁与历史数据迁移
- [x] **AI 网关**：BFF 路由 + 输出 Schema 校验 + 一次修复重试 + 超时/格式异常降级；服务端二次脱敏与隐私拦截
- [x] **情绪建议**：六类模板 + 高风险求助路径（12356 / 120）+ 诊断与用药表述过滤
- [x] **情绪看板**：近 14 天趋势柱状图（柱高=平均强度、颜色=主导情绪）+ 当月日历热力图
- [x] **风险识别**：规则层关键词兜底，否定语境不误报，高风险只给求助信息不做分析
- [x] **评估集标注台**（`/annotate`）：粘贴/导入 CSV → 逐条标注 → 自动保存 → 导出 CSV
- [x] **数据导出与恢复**：JSON / Markdown 备份、从备份恢复、清空全部数据（FR-11）
- [x] **云同步**（Supabase）：邮箱注册/登录、正文与分析密文上行、增量合并、删除标记、新设备用主密码恢复
- [ ] 建议接入模型（当前为本地模板）

## 运行

```bash
npm install
npm run dev     # http://localhost:3000
npm test        # 单元测试
npm run build   # 类型检查 + 构建
```

标注台：<http://localhost:3000/annotate>（快捷键 1—6 选情绪、`s` 保存并下一条、`j`/`k` 翻页）

首次打开会让你**设置主密码**（至少 6 位），之后每次进入需要解锁。
之前存的明文日记会在设置密码时自动加密并清空明文。

### 启用 AI（可选）

不配密钥也能用：点「AI 增强」会提示未配置，并保留本地规则结果（基础模式）。

```bash
cp .env.example .env.local
# 编辑 .env.local，填入 AI_API_KEY
```

改完重启 `npm run dev`。没配 `AI_API_KEY` 时接口返回 `AI_NOT_CONFIGURED`，前端自动降级。

### 启用云同步（可选）

1. 在 <https://supabase.com> 建一个免费项目；
2. 项目 → SQL Editor → 粘贴执行 [`docs/supabase/schema.sql`](docs/supabase/schema.sql)（建 4 张表 + RLS）；
3. 项目 → Settings → API，把 URL 与 anon public key 填进 `.env.local`：

```
NEXT_PUBLIC_SUPABASE_URL=https://你的项目.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...
```

4. 重启 `npm run dev`。解锁后在「云同步」面板注册/登录，点「立即同步」。

云端只存密文（正文 AES-GCM 密文、分析结果加密 JSON、主密码盐与校验块），无法读取内容。
新设备在锁屏页点「已有云端备份？从云端恢复」，用同一账号 + 同一主密码即可解密恢复。

## 目录

```
app/                       页面与样式
components/
  DiaryApp.tsx             主界面容器 + 解锁门控
  LockScreen.tsx           设置/输入主密码
  SearchBar.tsx            四维检索
  DiaryItem.tsx            单条日记（含行内编辑）
lib/
  crypto/vault.ts          PBKDF2 派生、AES-GCM 加解密、校验块
  ai/schema.ts             模型输出的字段校验与证据核对
  ai/prompt.ts             提示词（角色/任务/示例/约束）
  ai/config.ts             模型接入配置（环境变量）
  ai/client.ts             客户端调用与降级
  suggestion/generate.ts   六类建议模板、高风险回应与安全过滤
  aggregate.ts             趋势序列与日历格聚合（纯函数）
  eval/csv.ts              CSV 解析/生成、字段映射（纯函数）
  eval/quota.ts            标注进度与各类配额
  sync/supabase.ts         Supabase Auth 会话与 PostgREST 请求
  sync/sync.ts             上传/拉取/合并（先加密再上行）
  sync/merge.ts            云端行 → 本地行、冲突判定（纯函数）
  privacy/redact.ts        手机号/证件/邮箱/链接脱敏
  db/schema.ts             Dexie 表结构（v2 增加 vault）
  db/repository.ts         增删改查（先加密再开事务）
  analysis/                词典与规则引擎
  search.ts                四维筛选（纯函数）
  types.ts                 DiaryRow（密文行）/ Diary（内存明文）
app/api/ai/analyze/route.ts  AI 网关：校验、限流位、调用、重试、降级
app/annotate/page.tsx        评估集标注台页面
tests/                     单元测试
docs/annotation/           评估集标注手册与模板
docs/supabase/schema.sql   云同步表结构与 RLS
```

## 加密设计（对齐《开发文档》4.1.2 / 4.7.1）

| 环节 | 做法 |
|---|---|
| 密钥派生 | 主密码 + 16 字节随机盐 → PBKDF2-SHA256（310000 次）→ AES-GCM 256 |
| 正文存储 | 每条记录独立 12 字节 iv，密文与 iv 以 base64 存 IndexedDB |
| 密码校验 | 加密固定串作为校验块，解锁时解密比对，密码错即失败 |
| 密钥生命周期 | 只存在于内存，锁定或刷新即丢失，不上传、不入库 |
| 代价 | 忘记主密码 = 数据不可恢复（授权页已明示） |

## 隐私

默认只在本机；开启 AI 时正文经脱敏后发往模型；开启云同步后上传的仍是密文，
服务端与管理员都无法解密。
