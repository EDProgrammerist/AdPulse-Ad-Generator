import type { ComponentProps } from "react";
import type { SignIn } from "@clerk/nextjs";
import styles from "./auth.module.css";

export const authAppearance = {
  options: {
    socialButtonsPlacement: "bottom",
    socialButtonsVariant: "blockButton",
    showOptionalFields: true,
  },
  elements: {
    rootBox: styles.clerkRoot,
    cardBox: styles.clerkCardBox,
    card: styles.clerkCard,
    main: styles.clerkMain,
    header: styles.clerkHeader,
    headerTitle: styles.clerkTitle,
    headerSubtitle: styles.clerkSubtitle,
    form: styles.clerkForm,
    formFieldInput: styles.clerkInput,
    formButtonPrimary: styles.clerkPrimary,
    socialButtons: styles.clerkSocialGrid,
    socialButtonsBlockButton: styles.clerkSocial,
    socialButtonsBlockButtonText: styles.clerkSocialText,
    dividerLine: styles.clerkDividerLine,
    footer: styles.clerkFooter,
    footerAction: styles.clerkFooterAction,
    footerActionText: styles.clerkFooterText,
    footerActionLink: styles.clerkFooterLink,
  },
} satisfies NonNullable<ComponentProps<typeof SignIn>["appearance"]>;
