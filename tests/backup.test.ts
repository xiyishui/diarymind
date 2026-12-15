import { describe, expect, it } from "vitest";
import { backupFileName, buildBackup, parseBackup, toMarkdown } from "@/lib/export/backup";
import type { Analysis, Diary } from "@/lib/types";

const diaries: Diary[] = [
  { id: "1", content: "今天加班到九点，很累", entryDate: "2026-12-14", createdAt: 1, updatedAt: 1, wordCount: 10 },
  { id: "2", content: "论文写完了，开心", entryDate: "2026-12-13", createdAt: 2, updatedAt: 2, wordCount: 8 },
];

const analyses: Analysis[] = [
  { id: "a1", diaryId: "1", emotion: "fatigue", intensity: 4, keywords: ["累"], triggers: ["加班"], source: "local", confidence: 0.5, createdAt: 1 },
  { id: "a2", diaryId: "2", emotion: "joy", intensity: 5, keywords: ["开心"], triggers: [], source: "ai", confidence: 0.8, createdAt: 2 },
];

describe("备份构建", () => {
  it("包含应用标记、版本与导出时间", () => {
    const b = buildBackup(diaries, analyses);
    expect(b.app).toBe("diarymind");
    expect(b.version).toBe(1);
    expect(Number.isNaN(Date.parse(b.exportedAt))).toBe(false);
    expect(b.diaries).toHaveLength(2);
    expect(b.analyses).toHaveLength(2);
  });

  it("文件名带日期", () => {
    const name = backupFileName(new Date(2026, 11, 15));
    expect(name).toBe("diarymind-backup-20261215.json");
  });
});

describe("备份解析", () => {
  it("构建后能原样解析回来", () => {
    const b = buildBackup(diaries, analyses);
    const back = parseBackup(JSON.stringify(b));
    expect(back.diaries).toHaveLength(2);
    expect(back.diaries[0].content).toBe(diaries[0].content);
    expect(back.analyses[0].emotion).toBe("fatigue");
  });

  it("不是 JSON 时报错", () => {
    expect(() => parseBackup("not json")).toThrow(/合法的 JSON/);
  });

  it("不是本应用的备份时报错", () => {
    expect(() => parseBackup(JSON.stringify({ app: "other", diaries: [] }))).toThrow(/本应用/);
  });

  it("缺少日记列表时报错", () => {
    expect(() => parseBackup(JSON.stringify({ app: "diarymind" }))).toThrow(/日记列表/);
  });

  it("单条日记缺字段时指出第几条", () => {
    const raw = JSON.stringify({
      app: "diarymind",
      version: 1,
      diaries: [{ id: "1", content: "ok", entryDate: "2026-12-14" }, { id: "2", entryDate: "2026-12-14" }],
      analyses: [],
    });
    expect(() => parseBackup(raw)).toThrow(/第 2 条/);
  });

  it("analyses 里不合法的条目会被过滤而不是整份失败", () => {
    const raw = JSON.stringify({
      app: "diarymind",
      version: 1,
      diaries: [{ id: "1", content: "ok", entryDate: "2026-12-14" }],
      analyses: [{ id: "bad" }, analyses[0]],
    });
    const back = parseBackup(raw);
    expect(back.analyses).toHaveLength(1);
    expect(back.analyses[0].id).toBe("a1");
  });
});

describe("Markdown 导出", () => {
  it("按日期升序、带情绪标签与来源", () => {
    const md = toMarkdown(diaries, analyses);
    const i13 = md.indexOf("2026-12-13");
    const i14 = md.indexOf("2026-12-14");
    expect(i13).toBeGreaterThan(-1);
    expect(i13).toBeLessThan(i14);
    expect(md).toContain("喜悦");
    expect(md).toContain("疲惫");
    expect(md).toContain("AI");
    expect(md).toContain("本地规则");
    expect(md).toContain("加班");
  });

  it("空数据也能生成正文", () => {
    const md = toMarkdown([], []);
    expect(md).toContain("日记数量：0");
  });
});
