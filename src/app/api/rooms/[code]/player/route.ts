import { getHttpApi, roomsUnavailable } from "@/server/runtime";

/** POST /api/rooms/:code/player: what the player did (ended, paused, its position), from where it plays. */
export const POST = async (
  request: Request,
  context: { params: Promise<{ code: string }> },
) =>
  roomsUnavailable() ??
  getHttpApi().player(request, (await context.params).code);
