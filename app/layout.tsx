import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "心迹 DiaryMind",
  description: "本地优先的日记情感分析系统",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
