import { qrResponse } from "@/server/qr";

/** GET /api/qr?path=/room/KTBMRW: a QR code of a join or TV-link page on this site, as SVG. */
export const GET = (request: Request) => qrResponse(request);
