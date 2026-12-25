import { getHttpApi, roomsUnavailable } from "@/server/runtime";

/** POST /api/rooms: start a party; sets the host's cookie and returns their view. */
export const POST = (request: Request) =>
  roomsUnavailable() ?? getHttpApi().create(request);
