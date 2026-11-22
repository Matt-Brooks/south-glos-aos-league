import { routeGame, type GameParams } from "@/lib/game-route";

export default async function GameLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: GameParams;
}) {
  await routeGame(params);
  return children;
}
