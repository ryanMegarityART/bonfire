import { LinkScreen } from "@/components/link/link-screen";

/** /link/:code: where a phone lands after scanning a TV's code. It moves the host's party to that TV. */
export default async function Page({
  params,
  searchParams,
}: PageProps<"/link/[code]">) {
  const { code } = await params;
  // The TV's QR code adds ?via=tv and a key; a link sent by someone else usually has nothing.
  const { via, key } = await searchParams;
  return (
    <LinkScreen
      screenCode={code}
      fromTv={via === "tv"}
      screenKey={typeof key === "string" ? key : undefined}
    />
  );
}
