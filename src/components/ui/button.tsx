import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2Icon } from "lucide-react";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex shrink-0 select-none items-center justify-center gap-2 rounded-xl border font-bold transition-[background-color,border-color,transform,box-shadow] duration-200 ease-out outline-none active:translate-y-px disabled:pointer-events-none [&:disabled:not([aria-busy])]:border-dashed [&:disabled:not([aria-busy])]:border-muted-foreground/50 [&:disabled:not([aria-busy])]:bg-transparent [&:disabled:not([aria-busy])]:text-muted-foreground [&:disabled:not([aria-busy])]:shadow-none aria-busy:opacity-80 focus-visible:ring-3 focus-visible:ring-ring/60 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-5",
  {
    variants: {
      variant: {
        /** Your action right now: the only coral button on screen. */
        primary:
          "border-transparent bg-primary text-primary-foreground shadow-md hover:bg-primary-light",
        /** Secondary actions: an outline on the dark ground. */
        outline:
          "border-border bg-surface text-foreground hover:border-secondary hover:bg-surface-raised",
        /** shadcn's name for the neutral button, used inside its components: same as outline. */
        default:
          "border-border bg-surface text-foreground hover:border-secondary hover:bg-surface-raised",
        ghost:
          "border-transparent bg-transparent text-muted-foreground hover:text-foreground",
        danger:
          "border-danger/40 bg-transparent text-danger hover:bg-danger/10",
      },
      size: {
        lg: "min-h-14 px-6 text-lg",
        md: "min-h-12 px-5 text-base",
        sm: "min-h-10 px-3 text-sm",
        icon: "size-12",
        "icon-sm": "size-10",
        default: "min-h-12 px-5 text-base",
      },
    },
    defaultVariants: { variant: "outline", size: "md" },
  },
);

/**
 * The app's button (Base UI). `primary` is reserved for the one action that is yours right now.
 * `pending` disables it and shows a spinner while its work runs. A disabled button that is not busy
 * becomes a dashed, see-through outline with readable muted text, so it never looks like a solid
 * secondary (`outline`) button, and is not a faded colour, which fails contrast on the dark ground.
 */
function Button({
  className,
  variant,
  size,
  pending = false,
  disabled,
  children,
  ...props
}: ButtonPrimitive.Props &
  VariantProps<typeof buttonVariants> & { pending?: boolean }) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      {...props}
    >
      {pending ? <Loader2Icon className="animate-spin" aria-hidden /> : null}
      {children}
    </ButtonPrimitive>
  );
}

export { Button, buttonVariants };
