# 心迹 DiaryMind

基于大模型的日记情感分析系统（本科毕业设计）。**本地优先**：日记默认只存在这台设备的浏览器里，
断网也能记录、检索和做基础情绪分析；登录并联网后才同步密文、才调用大模型。

## 进度

- [x] 工程骨架：Next.js 15 + TypeScript + App Router
- [x] 本地库：Dexie（IndexedDB），`diaries` / `analyses` 两张表
- [x] 写日记 → 保存 → 立刻出情绪标签（六类 + 强度 1—5）
- [x] 本地规则引擎：词典匹配 + 否定修正 + 程度修正 + 事件抽取
- [x] 列表、删除、情绪分布条、输入时预判
- [x] **编辑**：改完正文自动重跑分析，旧结果被替换
- [x] **四维检索**：正文关键词 / 日期区间 / 情绪类别 / 事件标签
- [x] 单元测试 19 条（规则引擎 + 筛选逻辑）
- [x] 评估集标注手册与模板（`docs/annotation/`）
- [ ] 登录、加密、云端同步（第 2 周）
- [ ] AI 网关与降级（第 3 周）

## 运行

```bash
npm install
npm run dev     # http://localhost:3000
npm test        # 单元测试
npm run build   # 类型检查 + 构建
```

## 目录

```
app/                       页面与样式
components/
  DiaryApp.tsx             主界面容器
  SearchBar.tsx            四维检索
  DiaryItem.tsx            单条日记（含行内编辑）
lib/
  types.ts                 情绪类型与数据结构
  db/schema.ts             Dexie 表结构
  db/repository.ts         增删改查（事务）
  analysis/lexicon.ts      六类种子词表
  analysis/analyze.ts      规则引擎与事件抽取
  search.ts                四维筛选（纯函数）
tests/                     单元测试
docs/annotation/           评估集标注手册与模板
```

## 设计对齐

情绪六类、强度 1—5、`source: local | ai` 的字段设计，与《开发文档》4.6 节一致。
后续接入大模型时只需新增一个 `source: "ai"` 的分析写入，界面无需改动。

## 隐私

正文只写入浏览器 IndexedDB，当前没有任何网络请求。第 2 周加入同步后，
上传的是客户端加密后的密文，服务端与管理员都无法解密。
