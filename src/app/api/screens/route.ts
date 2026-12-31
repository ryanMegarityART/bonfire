import { getHttpApi, roomsUnavailable } from "@/server/runtime";

/** POST /api/screens: a new code for a TV to show, with the cookie that proves it is that TV. */
export const POST = async (request: Request) =>
  roomsUnavailable() ?? getHttpApi().pair(request);

/** GET /api/screens: whether this TV has been linked yet; once it has, it gets its player seat. */
export const GET = async (request: Request) =>
  roomsUnavailable() ?? getHttpApi().pairing(request);
