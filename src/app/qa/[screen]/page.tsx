import { notFound } from "next/navigation";
import { Gallery } from "@/components/qa/gallery";

/** /qa/<screen>: the real screens with made-up parties, for QA screenshots. Never served in production. */
export default async function Page({ params }: PageProps<"/qa/[screen]">) {
  if (process.env.VERCEL_ENV === "production") notFound();
  const { screen } = await params;
  return <Gallery screen={screen} />;
}
