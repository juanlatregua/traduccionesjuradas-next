import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

type Props = { searchParams?: Record<string, string | string[] | undefined> };

export default function AdminInboxRedirect({ searchParams }: Props) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(searchParams ?? {})) {
    if (typeof v === "string") qs.set(k, v);
    else if (Array.isArray(v)) v.forEach((x) => qs.append(k, x));
  }
  const s = qs.toString();
  redirect(`/zona-traductor/bandeja${s ? `?${s}` : ""}`);
}
