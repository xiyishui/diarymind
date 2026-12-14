import { getDB } from "@/lib/db/schema";
import type { EvalItem } from "@/lib/eval/csv";

/** 评估集条目按导入顺序展示，最新导入的排前面 */
export function listEvalItems(): Promise<EvalItem[]> {
  return getDB().evals.orderBy("createdAt").reverse().toArray();
}

export async function addEvalItems(items: EvalItem[]): Promise<number> {
  if (items.length === 0) return 0;
  await getDB().evals.bulkPut(items);
  return items.length;
}

export async function saveEvalItem(item: EvalItem): Promise<void> {
  await getDB().evals.put(item);
}

export async function deleteEvalItem(id: string): Promise<void> {
  await getDB().evals.delete(id);
}

export async function clearEvalItems(): Promise<void> {
  await getDB().evals.clear();
}
