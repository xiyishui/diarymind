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
- [x] 单元测试 28 条（规则引擎 / 筛选 / 加解密）
- [x] 评估集标注手册与模板（`docs/annotation/`）
- [x] **主密码与加密**：PBKDF2（310000 次）派生主密钥，正文以 AES-GCM 密文落库，支持锁定/解锁与历史数据迁移
- [ ] 登录、云端同步（第 2 周）
- [ ] AI 网关与降级（第 3 周）

## 运行

```bash
npm install
npm run dev     # http://localhost:3000
npm test        # 单元测试
npm run build   # 类型检查 + 构建
```

首次打开会让你**设置主密码**（至少 6 位），之后每次进入需要解锁。
之前存的明文日记会在设置密码时自动加密并清空明文。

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
  db/schema.ts             Dexie 表结构（v2 增加 vault）
  db/repository.ts         增删改查（先加密再开事务）
  analysis/                词典与规则引擎
  search.ts                四维筛选（纯函数）
  types.ts                 DiaryRow（密文行）/ Diary（内存明文）
tests/                     单元测试
docs/annotation/           评估集标注手册与模板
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

当前没有任何网络请求。下一步接上云端同步后，上传的仍是这段密文，
服务端与管理员都无法解密。
