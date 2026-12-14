import type { Metadata } from "next";
import AnnotateApp from "@/components/AnnotateApp";

export const metadata: Metadata = {
  title: "评估集标注 · 心迹 DiaryMind",
};

export default function Page() {
  return (
    <main>
      <AnnotateApp />
    </main>
  );
}
