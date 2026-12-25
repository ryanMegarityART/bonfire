import { GuestScreen } from "@/components/room/guest-screen";

/** /room/:code: a guest's phone, where the QR code leads. */
export default async function Page({ params }: PageProps<"/room/[code]">) {
  const { code } = await params;
  return <GuestScreen code={code.toUpperCase()} />;
}
