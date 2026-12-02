import fs from "node:fs";
import path from "node:path";
import { GameClient } from "@/components/GameClient";

function resolveLoadingImageSrc(): string {
  const publicDir = path.join(process.cwd(), "public");
  if (fs.existsSync(path.join(publicDir, "cs2-loading.png"))) {
    return "/cs2-loading.png";
  }
  if (fs.existsSync(path.join(publicDir, "cs2-loading.jpg"))) {
    return "/cs2-loading.jpg";
  }
  return "/cs2-loading.jpg";
}

export default function HomePage() {
  const loadingImageSrc = resolveLoadingImageSrc();
  return <GameClient loadingImageSrc={loadingImageSrc} />;
}
