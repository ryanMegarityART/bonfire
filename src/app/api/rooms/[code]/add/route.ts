import { getHttpApi, roomsUnavailable } from "@/server/runtime";

/** POST /api/rooms/:code/add { link }: add the song behind a pasted link. */
export const POST = async (
  request: Request,
  context: { params: Promise<{ code: string }> },
) =>
  roomsUnavailable() ?? getHttpApi().add(request, (await context.params).code);
