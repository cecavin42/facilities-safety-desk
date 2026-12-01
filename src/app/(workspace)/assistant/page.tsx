import { Suspense } from "react";
import { redirect } from "next/navigation";
import SafetyAssistant from "@/components/SafetyAssistant";
import { activeCatalog } from "@/lib/sources";
import { pageUser } from "@/lib/server-access";
import { claudeSettings } from "@/lib/assistant/claude-settings";
import { embeddingSettings } from "@/lib/assistant/embedding-settings";
import { configuredSemantic } from "@/lib/assistant/semantic-search";
import { questionsMayBeSent } from "@/lib/assistant/semantic";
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
async function AssistantView() {
  if (!(await pageUser())) redirect("/sign-in");
  const catalog = await activeCatalog();
  return (
    <SafetyAssistant
      ownDocuments={catalog.documents.some((d) => d.origin === "upload")}
      aiWriting={claudeSettings().on}
      meaningSearch={await meaningSearch(catalog)}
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
