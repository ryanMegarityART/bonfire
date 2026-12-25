import { getHttpApi, roomsUnavailable } from "@/server/runtime";

/** GET /api/rooms/:code?since=<version>: this browser's view of the party, or 204 when unchanged. */
export const GET = async (
  request: Request,
  context: { params: Promise<{ code: string }> },
) =>
  roomsUnavailable() ?? getHttpApi().view(request, (await context.params).code);
