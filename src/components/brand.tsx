import Image from "next/image";
import Link from "next/link";

/** The flame and the name, linking home. */
export function Brand() {
  return (
    <Link
      href="/"
      className="inline-flex min-h-11 items-center gap-2 text-xl font-bold"
    >
      <Image
        src="/bonfire_logo_only_transparent.png"
        alt=""
        width={36}
        height={36}
        priority
      />
      Bonfire
    </Link>
  );
}
