import { ROLE_LABELS } from "@/lib/access";

// Catherine's suggestion in the team notes: Lipscomb addresses are Safety
// managers, personal addresses are Employees. The form says the suggestion in
// words; the role select stays at Employee until the administrator chooses,
// so an account is never made a Safety manager by default.
export const ADMIN_EMAIL_DOMAINS =["mail.lipscomb.edu", "lipscomb.edu"];
export function roleSuggestion(email: string) {
  const domain = email.trim().toLowerCase().split("@")[1] ?? "";
  return ADMIN_EMAIL_DOMAINS.includes(domain)
    ? `Suggested for this address: ${ROLE_LABELS.admin}. The role stays ${ROLE_LABELS.user} until you choose another.`
    : "";
}
