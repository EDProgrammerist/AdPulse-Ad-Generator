import { Check, LoaderCircle } from "lucide-react";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import styles from "./ui.module.css";

type ButtonVariant = "primary" | "action" | "secondary" | "ghost";

type ButtonProps = ComponentProps<"button"> & {
  variant?: ButtonVariant;
  shape?: "field";
  busy?: boolean;
};

export function Button({ variant, shape, busy, disabled, children, className, ...props }: ButtonProps) {
  return (
    <button type="button" {...props} className={[styles.button, className].filter(Boolean).join(" ")} data-variant={variant} data-shape={shape}
      aria-busy={busy} disabled={disabled || busy}>
      {busy && <LoaderCircle className={styles.spinner} aria-hidden />}
      {children}
    </button>
  );
}

export function ButtonLink({ variant, className, ...props }: ComponentProps<typeof Link> & { variant?: ButtonVariant }) {
  return <Link {...props} className={[styles.button, className].filter(Boolean).join(" ")} data-variant={variant} />;
}

type IconButtonProps = ComponentProps<"button"> & { label: string };

export function IconButton({ label, children, className, ...props }: IconButtonProps) {
  return (
    <button type="button" {...props} className={[styles.iconButton, className].filter(Boolean).join(" ")} aria-label={label} title={label}>
      {children}
    </button>
  );
}

export function Badge({ children, tone }: {
  children: ReactNode;
  tone: "mint" | "neutral" | "outline" | "soft";
}) {
  return <span className={styles.badge} data-tone={tone}>{children}</span>;
}

export function ChoiceGroup({ label, name, options, initial, value, onValueChange }: {
  label: string;
  name: string;
  options: readonly string[];
  initial?: string;
  value?: string;
  onValueChange?: (value: string) => void;
}) {
  return (
    <fieldset className={styles.choices} aria-label={label}>
      {options.map(option => (
        <label key={option} className={styles.choice}>
          <input className="sr-only" type="radio" name={name} value={option}
            defaultChecked={initial === undefined ? undefined : option === initial}
            checked={value === undefined ? undefined : option === value}
            onChange={onValueChange && (() => onValueChange(option))} />
          <span>{option}</span>
        </label>
      ))}
    </fieldset>
  );
}

type FieldSlots = {
  label: string;
  icon: ReactNode;
  trailing?: ReactNode;
};

type FieldProps = FieldSlots & (
  | (ComponentProps<"input"> & { multiline?: false })
  | (ComponentProps<"textarea"> & { multiline: true })
);

export function Field(props: FieldProps) {
  if (props.multiline) {
    const { icon, trailing, label, multiline, ...textarea } = props;
    return (
      <div className={styles.field} data-composer={multiline}>
        {icon}
        <textarea {...textarea} aria-label={label} />
        {trailing}
      </div>
    );
  }

  const { icon, trailing, label, multiline, ...input } = props;
  return (
    <div className={styles.field} data-composer={multiline}>
      {icon}
      <input {...input} aria-label={label} />
      {trailing}
    </div>
  );
}

export function Checkbox({ children, ...props }: ComponentProps<"input">) {
  return (
    <label className={styles.checkbox}>
      <input {...props} className="sr-only" type="checkbox" />
      <span><Check aria-hidden /></span>
      {children}
    </label>
  );
}

export function NavItem({ children, className, ...props }: ComponentProps<"button">) {
  return <button type="button" {...props} className={[styles.navItem, className].filter(Boolean).join(" ")}>{children}</button>;
}
