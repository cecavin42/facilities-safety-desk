import { Suspense } from "react";
import { redirect } from "next/navigation";
import SafetyAssistant from "@/components/SafetyAssistant";
import { activeCatalog } from "@/lib/sources";
import { pageUser } from "@/lib/server-access";
import { isAdmin } from "@/lib/access";
import { claudeSettings } from "@/lib/assistant/claude-settings";
import { embeddingSettings } from "@/lib/assistant/embedding-settings";
import { configuredSemantic } from "@/lib/assistant/semantic-search";
import { meaningSearchGap, questionsMayBeSent } from "@/lib/assistant/semantic";
import type { Catalog } from "@/lib/source-types";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Safety assistant" };

// Who a question is sent to for search by meaning, or undefined while no
// question can be sent: switched off, or switched on with no active passage
// embedded yet. A partly built index still sends some questions (those whose
// passages are all embedded), so it keeps the notice (finding ux-206).
async function meaningSearch(catalog: Catalog) {
  const search = configuredSemantic();
  const settings = embeddingSettings();
  if (!search || !settings.on) return undefined;
  try {
    return (await questionsMayBeSent(catalog, search)) ? settings.provider : undefined;
  } catch {
    return undefined;
  }
}
// slow-path: for a Safety manager, how many active passages have no stored
// vector. While any is missing, search by meaning is held back for nearly
// every question (keyword search finds the passages); answers do not change.
async function meaningGap(catalog: Catalog) {
  const search = configuredSemantic();
  if (!search) return undefined;
  try {
    return await meaningSearchGap(catalog, search);
  } catch {
    return undefined;
  }
}
async function AssistantView() {
  if (!(await pageUser())) redirect("/sign-in");
  // The same signed-in person (pageUser is cached for the request). The page
  // needs only a sign-in; isAdmin decides only whether the manager line shows.
  const user = await pageUser();
  const catalog = await activeCatalog();
  return (
    <SafetyAssistant
      ownDocuments={catalog.documents.some((d) => d.origin === "upload")}
      aiWriting={claudeSettings().on}
      meaningSearch={await meaningSearch(catalog)}
      meaningGap={user && isAdmin(user) ? await meaningGap(catalog) : undefined}
      sources={catalog.documents.map(({ id, title, dated, url }) => ({
        id,
        title,
        dated,
        url,
      }))}
    />
  );
}
export default function AssistantPage() {
  return (
    <Suspense fallback={<p>Loading active sources…</p>}>
      <AssistantView />
    </Suspense>
  );
}
