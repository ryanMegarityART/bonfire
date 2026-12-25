import { getHttpApi, roomsUnavailable } from "@/server/runtime";

/** POST /api/rooms/:code/join { name? }: join as a guest, or take back this browser's place. */
export const POST = async (
  request: Request,
  context: { params: Promise<{ code: string }> },
) =>
  roomsUnavailable() ?? getHttpApi().join(request, (await context.params).code);
