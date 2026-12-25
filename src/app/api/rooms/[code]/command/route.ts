import { getHttpApi, roomsUnavailable } from "@/server/runtime";

/** POST /api/rooms/:code/command: vote, or (host only) start, pause, advance and remove. */
export const POST = async (
  request: Request,
  context: { params: Promise<{ code: string }> },
) =>
  roomsUnavailable() ??
  getHttpApi().command(request, (await context.params).code);
