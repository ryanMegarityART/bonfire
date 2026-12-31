import { LinkScreen } from "@/components/link/link-screen";

/** /link/:code: where a phone lands after scanning a TV's code. It moves the host's party to that TV. */
export default async function Page({ params }: PageProps<"/link/[code]">) {
  const { code } = await params;
  return <LinkScreen screenCode={code} />;
}
