import { getHttpApi, roomsUnavailable } from "@/server/runtime";

/** POST /api/rooms/:code/screen: the host moves the music to the TV showing `{ code }`. */
export const POST = async (
  request: Request,
  context: { params: Promise<{ code: string }> },
) =>
  roomsUnavailable() ?? getHttpApi().link(request, (await context.params).code);
