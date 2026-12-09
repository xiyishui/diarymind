# 心迹 DiaryMind

基于大模型的日记情感分析系统（本科毕业设计）。**本地优先**：日记默认只存在这台设备的浏览器里，
断网也能记录、检索和做基础情绪分析；登录并联网后才同步密文、才调用大模型。

## 今天做到哪了（2026-12-09）

- [x] 工程骨架：Next.js 15 + TypeScript + App Router
- [x] 本地库：Dexie（IndexedDB），`diaries` / `analyses` 两张表
- [x] 写日记 → 保存 → 立刻出情绪标签（六类 + 强度 1—5）
- [x] 本地规则引擎：词典匹配 + 否定修正 + 程度修正
- [x] 列表、删除、情绪分布条、输入时预判
- [ ] 编辑与检索（明天）
- [ ] 登录、加密、云端同步（第 2 周）
- [ ] AI 网关与降级（第 3 周）

## 运行

```bash
npm install
npm run dev
```

打开 <http://localhost:3000>。

## 目录

```
app/                 页面与样式
components/DiaryApp.tsx   主界面（客户端组件）
lib/types.ts         情绪类型与数据结构
lib/db/schema.ts     Dexie 表结构
lib/db/repository.ts 增删查
lib/analysis/        词典与规则引擎
```

## 设计对齐

情绪六类、强度 1—5、`source: local | ai` 的字段设计，与《开发文档》4.6 节一致，
后续接入大模型时只需新增一个 `source: "ai"` 的分析写入，界面无需改动。

## 隐私

正文只写入浏览器 IndexedDB，当前没有任何网络请求。第 2 周加入同步后，
上传的是客户端加密后的密文，服务端与管理员都无法解密。
