import QRCode from "qrcode";

/** The only pages a QR code may point at: a party's join page, and the page that links a TV. */
const ALLOWED =
  /^\/(room\/[BCDFGHJKMNPRSTVWXZ]{6}|link\/\d{6}(\?via=tv(&key=[\w-]{16})?)?)$/;

/**
 * GET /api/qr?path=/room/KTBMRW: an SVG QR code of that page on this site, for the TV page, which draws no
 * QR codes itself. Dark on white: some phone cameras cannot read inverted codes. 404 for any other path,
 * so it cannot be made to point anywhere else.
 */
export async function qrResponse(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const path = url.searchParams.get("path") ?? "";
  if (!ALLOWED.test(path))
    return Response.json(
      { error: { code: "bad-path", message: "No QR code for that." } },
      { status: 404 },
    );
  const svg = await QRCode.toString(`${url.origin}${path}`, {
    type: "svg",
    margin: 2,
    errorCorrectionLevel: "M",
  });
  return new Response(svg, {
    headers: {
      "Content-Type": "image/svg+xml",
      // Private: the code holds this site's address as the request gave it, so no shared cache keeps it.
      "Cache-Control": "private, max-age=3600",
    },
  });
}
