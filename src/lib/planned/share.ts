import { formatDate } from "../format";

export interface ShareSeat {
  player: string;
  faction: string | null;
  cards: string[];
  listText: string;
}

export interface ShareDetails {
  scheduledOn: string;
  pointsLevel: number;
  handbookYear: string;
  battleplan: string | null;
  seats: ShareSeat[];
}

/**
 * The WhatsApp message for a revealed planned game: the game, its battleplan
 * (or that it isn't chosen yet) and both lists with their tactic cards.
 * `*bold*` is WhatsApp's own formatting.
 */
export function plannedShareText(details: ShareDetails, url: string): string {
  const [a, b] = details.seats;
  const lines = [
    `*${a.player} v ${b.player}*`,
    `${formatDate(details.scheduledOn)} · ${details.pointsLevel} points · General's Handbook ${details.handbookYear}`,
    `Battleplan: ${details.battleplan ?? "not chosen yet"}`,
    url,
  ];
  for (const seat of details.seats) {
    lines.push(
      "",
      `*${seat.player}*${seat.faction ? ` (${seat.faction})` : ""}`,
      `Battle tactics: ${seat.cards.length > 0 ? seat.cards.join(", ") : "not recorded"}`,
      "",
      seat.listText.trim(),
    );
  }
  return lines.join("\n");
}

export const whatsAppHref = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;
