import { HostScreen } from "@/components/host/host-screen";

/** /host/:code: the laptop or TV that plays the music. Its controls need the host's cookie. */
export default async function Page({ params }: PageProps<"/host/[code]">) {
  const { code } = await params;
  return <HostScreen code={code.toUpperCase()} />;
}
