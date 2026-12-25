/** Thrown by `readTextLimited` when a body is bigger than allowed. */
export class TooLargeError extends Error {
  constructor(readonly maxBytes: number) {
    super(`body is larger than the limit of ${maxBytes} bytes`);
    this.name = "TooLargeError";
  }
}

/**
 * Reads a request or response body as UTF-8, at most `maxBytes`. Refuses up front when Content-Length
 * says it is bigger, and stops reading (rather than buffering it all) when an unannounced one runs over.
 * Throws TooLargeError.
 */
export async function readTextLimited(
  message: Pick<Request, "headers" | "body">,
  maxBytes: number,
): Promise<string> {
  if (Number(message.headers.get("content-length")) > maxBytes)
    throw new TooLargeError(maxBytes);
  if (!message.body) return "";
  const reader = message.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new TooLargeError(maxBytes);
    }
    text += decoder.decode(value, { stream: true });
  }
}
