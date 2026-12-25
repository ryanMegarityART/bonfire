import { getHttpApi, roomsUnavailable } from "@/server/runtime";

/** GET /api/rooms/:code/search?q=: songs matching the text, when the server has a search key. */
export const GET = async (
  request: Request,
  context: { params: Promise<{ code: string }> },
) =>
  roomsUnavailable() ??
  getHttpApi().search(request, (await context.params).code);
