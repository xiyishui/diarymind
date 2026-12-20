import { describe, expect, it } from "vitest";
import { csvEscape, importCsv, parseCsv, toCsv, type EvalItem } from "@/lib/eval/csv";
import { progressOf, TARGET_PER_EMOTION, TARGET_TOTAL } from "@/lib/eval/quota";

describe("CSV 解析", () => {
  it("处理引号、引号内逗号与转义引号", () => {
    const rows = parseCsv('编号,正文\nE1,"a,b ""quoted"""\nE2,plain\n');
    expect(rows).toHaveLength(3);
    expect(rows[1][1]).toBe('a,b "quoted"');
    expect(rows[2][1]).toBe("plain");
  });

  it("忽略空行与 BOM", () => {
    const rows = parseCsv("\uFEFF编号,正文\n\nE1,内容\n\n");
    expect(rows).toHaveLength(2);
    expect(rows[0][0]).toBe("编号");
  });
});

describe("导入", () => {
  it("按表头映射字段", () => {
    const csv = [
      "编号,日期,来源,正文,主情绪,强度,事件标签,风险等级,标注人,复核人,备注",
      'E001,2026-11-02,公开语料,"今天加班，很累",疲惫,4,"加班开会、同事",none,张三,,',
      'E002,2026-11-03,自采,"有点担心明天",焦虑,3,,watch,张三,李四,可争议',
    ].join("\n");

    const { items, errors } = importCsv(csv);
    expect(errors).toHaveLength(0);
    expect(items).toHaveLength(2);
    expect(items[0].id).toBe("E001");
    expect(items[0].emotion).toBe("fatigue");
    expect(items[0].intensity).toBe(4);
    expect(items[0].triggers).toBe("加班开会、同事");
    expect(items[0].done).toBe(true);
    expect(items[1].emotion).toBe("anxiety");
    expect(items[1].risk).toBe("watch");
    expect(items[1].reviewer).toBe("李四");
  });

  it("没有表头时把每行第一列当正文并自动编号", () => {
    const { items } = importCsv("今天很开心\n\n明天要交论文\n");
    expect(items).toHaveLength(2);
    expect(items[0].id).toBe("E001");
    expect(items[0].text).toBe("今天很开心");
    expect(items[1].text).toBe("明天要交论文");
    expect(items[0].done).toBe(false);
  });

  it("不合法的主情绪会报错且不写入", () => {
    const csv = "编号,正文,主情绪\nE1,内容,开心\n";
    const { items, errors } = importCsv(csv);
    expect(errors).toHaveLength(1);
    expect(items[0].emotion).toBeUndefined();
  });

  it("兼容外部数据集的列名（日记正文 / 情绪标签）", () => {
    const csv = "编号,情绪标签,日记正文,字数（含标点）\n001,喜悦,今天很开心，晒了太阳。,12\n";
    const { items } = importCsv(csv);
    expect(items).toHaveLength(1);
    expect(items[0].text).toBe("今天很开心，晒了太阳。");
    expect(items[0].emotion).toBe("joy");
    // 外部数据只有情绪标签、没有强度，导入后仍算“未标完”
    expect(items[0].done).toBe(false);
  });

  it("空内容返回空结果", () => {
    expect(importCsv("").items).toHaveLength(0);
  });
});

describe("导出", () => {
  it("导出后可原样导回（往返一致）", () => {
    const items: EvalItem[] = [
      {
        id: "E001",
        text: '含"引号"与,逗号',
        date: "2026-12-13",
        source: "公开语料",
        emotion: "joy",
        intensity: 5,
        triggers: "论文、答辩",
        risk: "none",
        annotator: "WYY",
      },
      { id: "E002", text: "没有标注的一条", risk: "none" },
    ];

    const csv = toCsv(items);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    const back = importCsv(csv);
    expect(back.errors).toHaveLength(0);
    expect(back.items).toHaveLength(2);
    expect(back.items[0].text).toBe(items[0].text);
    expect(back.items[0].emotion).toBe("joy");
    expect(back.items[0].triggers).toBe("论文、答辩");
    expect(back.items[1].emotion).toBeUndefined();
    expect(back.items[1].done).toBe(false);
  });

  it("含逗号/引号的字段会被转义", () => {
    expect(csvEscape('a,b')).toBe('"a,b"');
    expect(csvEscape('say "hi"')).toBe('"say ""hi"""');
    expect(csvEscape("plain")).toBe("plain");
  });
});

describe("标注进度", () => {
  it("统计总数、已标注与各类数量", () => {
    const items: EvalItem[] = [
      { id: "1", text: "a", emotion: "joy" },
      { id: "2", text: "b", emotion: "joy" },
      { id: "3", text: "c", emotion: "anger" },
      { id: "4", text: "d" },
    ];
    const p = progressOf(items);
    expect(p.total).toBe(4);
    expect(p.done).toBe(3);
    expect(p.byEmotion.joy).toBe(2);
    expect(p.byEmotion.anger).toBe(1);
    expect(p.byEmotion.fatigue).toBe(0);
    expect(TARGET_TOTAL).toBe(300);
    expect(TARGET_PER_EMOTION).toBe(50);
  });

  it("缺得最多的一类会被提示出来", () => {
    const p = progressOf([{ id: "1", text: "a", emotion: "joy" }]);
    expect(p.needMost).not.toBe("joy");
  });
});
