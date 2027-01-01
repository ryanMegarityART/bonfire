import { ConfirmButton } from "@/components/ui/confirm-button";

/** Ends the party for everyone, after asking. */
export function EndParty({
  onEnd,
  className,
}: {
  /** Resolves to a message for the host, or null when the party has ended. */
  onEnd: () => Promise<string | null>;
  className?: string;
}) {
  return (
    <ConfirmButton
      title="End the party?"
      description="The music stops, everyone leaves, and the queue is gone for good."
      confirmLabel="End party"
      onConfirm={onEnd}
      className={className}
    >
      End party
    </ConfirmButton>
  );
}
